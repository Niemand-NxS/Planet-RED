import * as THREE from 'three';
import { World } from './world.js';
import { Sky, DAY_SECONDS } from './sky.js';
import { Weapon } from './weapon.js';
import { buildSite } from './site.js';
import { height, weights, REGIONS } from './regions.js';
import { poisNear, TYPES } from './poi.js';
import { createCrash } from './crash.js';
import { clamp, lerp, smooth } from './noise.js';
import { initAudio, updateAudio, sfx, setVolume } from './audio.js';
import * as cloud from './cloud.js';
import { createStation } from './station.js';
import { createBosses, partModel } from './bosses.js';
import { createCave, STATION } from './cave.js';
import { createBike } from './bike.js';
import { createPrints } from './prints.js';
import { Ecosystem, warm } from './creatures.js';
import { PlayerBody } from './body.js';
import { createPanel } from './panel.js';
import { createSurvival } from './survival.js';
import { createWeather } from './weather.js';
import { createBase } from './base.js';
import { createPlaces } from './places.js';
import { createComms } from './comms.js';
import { createEffects } from './effects.js';
import { createQuests } from './quests.js';
import { createActivities, relicBonus } from './activities.js';
import { createRecords, encode, decode } from './records.js';
import { createUpgrades, MODES } from './upgrades.js';

const $ = (id) => document.getElementById(id);
const touch = matchMedia('(pointer: coarse)').matches;
document.body.classList.toggle('touch', touch);

const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.autoClear = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(74, 1, 0.1, 4000);
camera.rotation.order = 'YXZ';
const world = new World(scene), sky = new Sky(scene), weapon = new Weapon(renderer, scene), site = buildSite(scene);
const baseNear = world.near.bind(world);
world.near = (x, z) => baseNear(x, z).concat(site.colliders, G.base?.colliders() || [], G.places?.walls() || []);

// ---------- Speichern ----------
const SLOTKEY = (n) => 'planet-red-save-' + n;   // Slot 1 = alter Spielstand
let slot = (() => { try { return Math.min(cloud.SLOTS, Math.max(1, +localStorage.getItem('planet-red-slot') || 1)); } catch { return 1; } })();
const SDEF = { fov: 74, sens: 1, inv: false, vol: 0.7, bobAmt: 1, fps: false, expo: 1, visor: true, shake: 1, cross: true, dmg: 1, need: 1, res: 1 };
const S = (() => { try { return { ...SDEF, ...JSON.parse(localStorage.getItem('planet-red-settings')) }; } catch { return { ...SDEF }; } })();
if (S.bob === false) S.bobAmt = 0; delete S.bob;
const saveSettings = () => { try { localStorage.setItem('planet-red-settings', JSON.stringify(S)); } catch {} };
const fresh = () => ({ x: 0, z: 0, yaw: 0, pitch: 0, time: 0.33, day: 1, energy: 500, dist: 0, seen: [0], log: false,
  store: {}, contact: null, play: 0, artifacts: [], jobs: [], track: null, slept: false, looted: [], visited: [], map: [], logs: [], blueprints: [], parts: [], mined: {}, hp: 100, hunger: 90, thirst: 85, temp: 37, thermo: 0, structures: [], inv: { ration: 2, wasser: 2 }, bosses: [], up: {}, stats: { kills: 0, bosses: 0, deaths: 0, harvested: 0, crates: 0 } });
function rawSlot(n) { try { return JSON.parse(localStorage.getItem(SLOTKEY(n))); } catch { return null; } }
function load(n = slot) { try { const f = fresh(), s = { ...f, ...JSON.parse(localStorage.getItem(SLOTKEY(n))) }; s.stats = { ...f.stats, ...s.stats }; return s; } catch { return fresh(); } }
let save = load();
if (save.gun === undefined) save.gun = !!(save.intro || save.dist > 5 || save.log);
if (!save.akku2) { save.akku2 = true; save.energy = 500 + (save.up?.cap || 0) * 150; }
let quality = (() => { try { return localStorage.getItem('planet-red-q'); } catch { return null; } })() || (touch ? 'mittel' : 'hoch');

const p = { pos: new THREE.Vector3(), vy: 0, vx: 0, vz: 0, ground: true, yaw: 0, pitch: 0, stepAcc: 0 };
export const ITEMS = { gewebe: 'Gewebe', fluessigkeit: 'Flüssigkeitsorgan', panzer: 'Panzerplatte', kristall: 'Energiekristall', druese: 'Drüse' };
const G = { get save() { return save; }, get stats() { return save.stats; }, get up() { return save.up; }, scene, camera, world, sky, weapon, p, ITEMS, sfx,
  hurt, grounded: () => p.ground, banner: (a, b) => showBanner(a, b), toast, interactions: [] };
const eco = new Ecosystem(scene, G);
G.eco = eco;
const pbody = new PlayerBody(scene);
setTimeout(() => warm(G), 1500);
G.dust = (x, y, z, n, s) => weapon.burstAt(new THREE.Vector3(x, y, z), n, s);
weapon.onHit = (pos, s) => { if (s.seen.has('hit') && !s.lance) return 0; for (const c of eco.list) if (!s.seen.has(c) && c.test(pos, s.last)) { s.seen.add(c); return eco.hit(pos, s.power, s.last); } return G.bosses.hit(pos, s.power, s.last) ? 1 : 0; };

let toastT = 0, hurtT = 0;
function toast(text) { $('toast').textContent = text; $('toast').style.opacity = 1; toastT = 3; }
function hurt(dmg, fx, fz) {
  if (!running || dead || G.safeCave?.()) return;
  save.hp -= dmg * S.dmg * (1 - (save.up.suit || 0) * 0.18); hurtT = 0.7; sfx.hurt();
  if (fx !== undefined) { const d = Math.hypot(p.pos.x - fx, p.pos.z - fz) || 1; p.vx += ((p.pos.x - fx) / d) * 6; p.vz += ((p.pos.z - fz) / d) * 6; }
  if (save.hp <= 0) die();
}
let dead = null, hudYaw = 0, hudPitch = 0, hudX = 0, hudY = 0, hudSX = 0, hudSY = 0;
function die() {
  if (dead) return;
  G.bike.dismount();
  const s = save, cause = s.thirst <= 0 ? 'Verdurstet' : s.hunger <= 0 ? 'Verhungert' : s.temp < 34.5 ? 'Erfroren' : s.temp > 40 ? 'Hitzschlag' : 'Von Kreaturen überwältigt';
  dead = { t: 0, pit: p.pitch, roll: 0, rdy: false, side: Math.random() < 0.5 ? -1 : 1 };
  weapon.scene.visible = false; s.hp = 0; fireHeld = focusHeld = false; chargeT = 0; holding = null; sfx.hurt();
  $('dWhy').textContent = cause;
  $('dSt').innerHTML = [['Tag', s.day], ['Strecke', (s.dist / 1000).toFixed(1) + ' km'], ['Kreaturen besiegt', s.stats.kills], ['Wächter besiegt', s.bosses.length + ' / 3'], ['Antennenteile', s.parts.length + ' / 3'], ['Tode bisher', s.stats.deaths + 1], ['Verlust', '40 % des Rucksacks']].map(([a, b]) => `<b>${a}</b><span>${b}</span>`).join('');
}
function respawn() {
  dead = null; weapon.scene.visible = true; $('death').classList.remove('on', 'rdy'); $('c').style.filter = ''; $('hud').style.opacity = '';
  if (G.cave.active) G.cave.exit();
  save.stats.deaths++; G.onDeath?.();
  for (const k in save.inv) save.inv[k] = Math.floor(save.inv[k] * 0.6);
  const s = G.respawn?.() || { x: 0, z: 6, label: 'an der Kapsel' };
  p.pos.set(s.x, height(s.x, s.z), s.z); p.vx = p.vz = p.vy = 0; save.hp = 70; eco.clear(); G.comms.reset(); $('signal').textContent = ''; persist();
  showBanner('Zusammengebrochen', 'Du erwachst ' + s.label);
}
function deathFrame(dt) {
  const t = (dead.t += dt);
  dead.roll = lerp(0, 0.9 * dead.side, smooth(0, 1.1, t)); dead.pit = lerp(dead.pit, 0.35, Math.min(1, dt * 3));
  $('c').style.filter = `grayscale(${smooth(0.3, 2.2, t).toFixed(2)}) brightness(${(1 - 0.35 * smooth(0.5, 3, t)).toFixed(2)})`;
  $('hud').style.opacity = String(1 - smooth(0.2, 1.4, t));
  if (t > 1.3) $('death').classList.add('on');
  if (t > 3.2 && !dead.rdy) { dead.rdy = true; $('death').classList.add('rdy'); }
  return lerp(1.7, 0.32, smooth(0, 1.1, t));
}
const wake = () => { if (dead?.rdy) respawn(); };
addEventListener('keydown', (e) => { if (dead && ['Enter', 'Space'].includes(e.code)) { e.preventDefault(); wake(); } });
addEventListener('pointerdown', wake);

// Extraktion: Kadaver verwerten
G.interactions.push(() => {
  const c = eco.nearestCorpse(p.pos.x, p.pos.z);
  if (!c) return null;
  return { label: c.S.name + ' extrahieren', hold: 1.8 / (1 + (save.up.extract || 0) * 0.7), run() {
    const got = [];
    for (const [k, v] of Object.entries(c.S.loot)) {
      let n = v * (c.elite ? 2 : 1) + (save.up.extract || 0);
      n = Math.min(n, G.space ? G.space() : 99);
      if (n > 0) { save.inv[k] = (save.inv[k] || 0) + n; got.push(n + '× ' + ITEMS[k]); }
    }
    if (c.elite && !c.S.boss) save.inv.kristall = (save.inv.kristall || 0) + 1;
    c.extracted = true; save.stats.harvested++; sfx.gather(); toast(got.join(' · ') || 'Rucksack voll'); persist();
  } };
});
let fadeV = 0;
G.fade = () => (fadeV = 1);
G.panel = createPanel(() => { running = false; keys.clear(); fireHeld = focusHeld = false; holding = null; document.exitPointerLock?.(); },
  () => { if (!$('menu').hidden) return; running = true; persist(); if (!touch) $('c').requestPointerLock?.()?.catch?.(() => {}); });
G.base = createBase(scene, G);
G.weather = createWeather(scene, G);
G.build = (t) => G.base.place(t);
G.nearFire = () => !!(G.base.near('lager', p.pos.x, p.pos.z, 7) || G.base.near('schlafmodul', p.pos.x, p.pos.z, 7));
G.sheltered = () => !!(G.base.near('lager', p.pos.x, p.pos.z, 3) || G.base.near('schlafmodul', p.pos.x, p.pos.z, 4) || G.indoors?.());
G.respawn = () => { const c = [...save.structures].reverse().find((s) => s.t === 'schlafmodul' || s.t === 'lager'); return c ? { x: c.x + 3, z: c.z, label: 'in deinem letzten Unterschlupf' } : null; };
const survive = createSurvival(G);
G.persist = () => persist();
Object.assign(G.ITEMS, { schrott: 'Schrott', schaltkreis: 'Schaltkreis', antennenkern: 'Antennenkern', phasenplatte: 'Phasenplatte', verstaerker: 'Signalverstärker' });
G.places = createPlaces(scene, G);
G.indoors = () => G.places.indoors();
G.safeCave = () => G.places.safeCave();
G.upgrades = createUpgrades(G);
G.comms = createComms(G);
G.interactions.push(() => G.safeCave() ? { label: sky.sunDir.y < 0.1 ? 'Bis zum Morgen schlafen' : 'Bis zum Abend rasten', hold: 1, run: () => { G.sleep(); persist(); } } : null);
G.records = createRecords(G);
G.pixelHeight = () => renderer.domElement.height;
const effects = createEffects(scene, G); G.effects = effects;
weapon.onGround = (pos, power) => {
  effects.ground(pos, power);
  const d = pos.distanceTo(camera.position);
  if (d < 12 && power > 0.3) G.shake((1 - d / 12) * power * 0.6);
};
weapon.onObject = (pos, s, id) => {
  const r = world.shoot(pos, s.power, id);
  if (!r) return false;
  const { t, broken } = r;
  s.solidHit = true;
  effects.solid(pos, t.tint ?? 0x9a7050, s.power, broken && t, t.type, t.size);
  if (broken) {
    sfx.shatter(t.type === 'crystal', t.size);
    // große Kristalle hinterlassen manchmal etwas Brauchbares
    if (t.type === 'crystal' && t.size > 2.5 && G.space() > 0) { save.inv.kristall = (save.inv.kristall || 0) + 1; toast('1× Energiekristall'); }
  }
  return true;
};
let shakeT = 0;
G.shake = (v) => (shakeT = Math.max(shakeT, v));
G.activities = createActivities(scene, G);
G.quests = createQuests(G, { x: 0, z: -8 });
G.bosses = createBosses(G);
G.cave = createCave(G);
G.sun = () => sky.sunDir.y;
G.onRide = (on) => { document.body.classList.toggle('riding', on); pbody.g.visible = !on; weapon.scene.visible = !on; if (on) weapon.holstered = true; };
G.bike = createBike(G);
G.prints = createPrints(scene, G);
const holster = () => { if (!running) return; if (!save.gun) { if (!intro && !cut && !dead) toast('Du hast keine Waffe — such in der Kapsel'); return; } weapon.holstered = !weapon.holstered; chargeT = 0; toast(weapon.holstered ? 'Waffe weggepackt · schneller unterwegs' : 'Waffe gezogen'); };
G.onContact = () => G.records.contact();
G.interactions.push(() => (save.log && Math.hypot(p.pos.x - site.pod.x, p.pos.z - site.pod.z) < 6.5) || G.base.near('werkbank', p.pos.x, p.pos.z, 3.5) ? { label: 'Werkbank benutzen', run: () => G.upgrades.open() } : null);
G.interactions.push(() => G.base.near('lager', p.pos.x, p.pos.z, 4) ? { label: 'Schlafen', hold: 1, run: () => { G.sleep(); persist(); } } : null);
function apply(s) {
  p.pos.set(s.x, height(s.x, s.z), s.z); p.yaw = s.yaw; p.pitch = Math.max(s.pitch, -0.8); p.vx = p.vz = p.vy = 0;
  weapon.energy = s.energy;
}
function persist() {
  Object.assign(save, { x: p.pos.x, z: p.pos.z, yaw: p.yaw, pitch: p.pitch, energy: weapon.energy, savedAt: Date.now() });
  if (G.cave?.active) { save.x = STATION.x; save.z = STATION.z + 20; save.yaw = 0; save.pitch = 0; } // Spielstand liegt an der Oberfläche
  try { localStorage.setItem(SLOTKEY(slot), JSON.stringify(save)); localStorage.setItem('planet-red-slot', slot); } catch {}
  if (cloud.account() && Date.now() - lastPush > 45000) pushCloud();
}
let lastPush = 0, cloudMsg = '';
function pushCloud() {
  lastPush = Date.now(); const n = slot;
  return cloud.put(n, save).then(() => { cloudMsg = ''; }, (e) => { cloudMsg = e.message; lastPush = Date.now() - 30000; });
}
apply(save); G.base.load(); G.upgrades.apply(); weapon.energy = save.energy;

function setQuality(q) {
  quality = q;
  const c = { niedrig: [1, 7, 0], mittel: [1.25, 9, 1024], hoch: [1.75, 12, 2048] }[q];
  renderer.setPixelRatio(Math.min(devicePixelRatio, c[0]) * S.res);
  world.radius = c[1];
  sky.sun.castShadow = c[2] > 0;
  if (c[2]) { sky.sun.shadow.mapSize.set(c[2], c[2]); sky.sun.shadow.map?.dispose(); sky.sun.shadow.map = null; }
  try { localStorage.setItem('planet-red-q', q); } catch {}
  document.querySelectorAll('[data-q]').forEach((b) => b.classList.toggle('on', b.dataset.q === q));
  resize();
}
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = weapon.camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix(); weapon.camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
setQuality(quality);
const applySet = () => { renderer.toneMappingExposure = S.expo; $('cross').style.display = S.cross ? '' : 'none'; setVolume(S.vol); $('fpsb').hidden = !S.fps; document.body.classList.toggle('novisor', !S.visor); };
G.set = S;

// ---------- Eingabe ----------
const keys = new Set(), look = { x: 0, y: 0 }, stick = { x: 0, y: 0 };
let cheatSpeed = 1;
let running = false, fireHeld = false, focusHeld = false, fireQueued = false, jumpQueued = false;
function turn(dx, dy, s) {
  if (crashing || intro || cut || dead) return;
  s *= S.sens; p.yaw -= dx * s; p.pitch = clamp(p.pitch - dy * s * (S.inv ? -1 : 1), -0.8, 1.5);
  look.x += dx; look.y += dy;
}
// ---------- Einsturz an der Forschungsstation ----------
let cut = null, bait = null;
const CUT_LINES = [[6.9, '… Dunkel.'], [8.6, 'Staub in der Luft. Ich brauche Licht. Etwas, das brennt.']];
const crackM = new THREE.MeshBasicMaterial({ color: 0x0a0604 });
function baitCheck() {
  if (crashing || cut || intro || G.cave.active || save.parts.includes('phasenplatte')) { if (bait && !cut && (G.cave.active || save.parts.includes('phasenplatte'))) { scene.remove(bait); bait = null; } return; }
  const [bx, bz] = STATION.bait, d = Math.hypot(p.pos.x - bx, p.pos.z - bz);
  if (d < 160 && !bait) { bait = partModel('phasenplatte'); bait.position.set(bx, height(bx, bz) + 0.8, bz); bait.scale.setScalar(1.6); scene.add(bait); }
  if (d > 240 && bait) { scene.remove(bait); bait = null; }
  if (bait) { bait.rotation.y += 0.01; bait.position.y = height(bx, bz) + 0.8 + Math.sin(performance.now() / 600) * 0.06; }
  if (d < 11 && bait && running && p.ground) startCut();
}
function startCut() {
  G.bike.dismount();
  const [bx, bz] = STATION.bait;
  cut = { t: 0, bx, bz, by: height(bx, bz), pit: 0, roll: 0, yawOff: 0, entered: false, line: -1, disc: new THREE.Mesh(new THREE.CircleGeometry(1, 32), crackM) };
  cut.disc.rotation.x = -Math.PI / 2; cut.disc.position.set(bx, cut.by + 0.05, bz); cut.disc.scale.setScalar(0.01); scene.add(cut.disc);
  weapon.scene.visible = false; pbody.g.visible = false; $('hud').hidden = true; $('lids').classList.add('on');
  $('lids').children[0].style.height = $('lids').children[1].style.height = '0%'; cut.pit = p.pitch;
}
function endCut() {
  cut = null; $('lids').classList.remove('on'); $('sub').style.opacity = 0; $('c').style.filter = '';
  $('hud').hidden = false; weapon.introW = 0; weapon.holstered = !save.gun; weapon.scene.visible = true; pbody.g.visible = true; persist();
}
const angD = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
function cutFrame(dt) {
  const t = (cut.t += dt), lids = $('lids').children, set = (o) => (lids[0].style.height = lids[1].style.height = 50 * (1 - o) + '%');
  let eye = 1.7;
  if (!cut.entered) {
    const dx = cut.bx - p.pos.x, dz = cut.bz - p.pos.z, ty = Math.atan2(-dx, -dz);
    if (t < 3.8) { p.yaw += angD(p.yaw, ty) * Math.min(1, dt * 3); cut.pit = lerp(cut.pit, -0.5, Math.min(1, dt * 3)); }
    G.shake(Math.min(1.1, 0.15 + t * 0.3));
    if (t > 0.8 && t < 4.4 && Math.random() < dt * 14) { const a = Math.random() * 6.28, d = 1.5 + Math.random() * 6; G.dust(cut.bx + Math.cos(a) * d, cut.by + 0.2, cut.bz + Math.sin(a) * d, 3, 1.3); }
    if (t > 1.6 && Math.floor(t * 3) !== Math.floor((t - dt) * 3)) effects.ground({ x: cut.bx + (Math.random() - 0.5) * 6, z: cut.bz + (Math.random() - 0.5) * 6 }, 0.5);
    cut.disc.scale.setScalar(Math.max(0.01, Math.min(12, (t - 1.6) * 3.4)));
    if (t > 3.2 && bait) { bait.position.y -= dt * 4.5; bait.rotation.z += dt * 3; }
    if (t > 3.8) { const k = smooth(3.8, 5.1, t); eye = lerp(1.7, -2.6, k); cut.pit = lerp(cut.pit, 1.1, Math.min(1, dt * 3)); cut.roll = k * 0.55; cut.yawOff = Math.sin(t * 9) * 0.03; }
    if (t > 4.7) set(1 - smooth(4.7, 5.4, t));
    if (t > 5.5) {
      cut.entered = true; scene.remove(cut.disc); if (bait) { scene.remove(bait); bait = null; }
      G.cave.enter(); G.persist?.(); cut.pit = 1.15; cut.roll = 0; cut.yawOff = 0; cut.t = 0;
      $('c').style.filter = 'blur(10px)';
    }
    return eye;
  }
  // Aufwachen in der Höhle
  const k = smooth(2.2, 5.2, t);
  eye = lerp(0.3, 1.7, k); cut.pit = lerp(1.15, 0.12, k); cut.yawOff = Math.sin(t * 0.5) * 0.1 * (1 - k); cut.roll = Math.sin(t * 0.7) * 0.08 * (1 - k);
  set(smooth(0.6, 2.6, t)); $('c').style.filter = `blur(${(10 * (1 - smooth(1, 4.5, t))).toFixed(1)}px)`;
  G.shake(Math.max(0, 0.5 - t * 0.2));
  const li = CUT_LINES.reduce((r, l, i) => (t + 6.9 - 0 >= l[0] && t >= l[0] - 6.9 ? i : r), -1);
  if (li !== cut.line) { cut.line = li; $('sub').textContent = li >= 0 ? CUT_LINES[li][1] : ''; $('sub').style.opacity = li >= 0 ? 1 : 0; }
  if (t > 8.4) $('sub').style.opacity = 0;
  if (t > 9) endCut();
  return eye;
}

const station = createStation();
$('skip').onclick = () => (crashing ? endCrash() : endIntro());
let started = false, intro = null;
const IN_LINES = [[1.8, '… atmen.'], [4.4, 'Alles dreht sich. Sand im Mund.'], [7.8, 'Das Landemodul ist zerstört. Die Crew kann mich nicht hören.'], [11.6, 'Aufstehen. Zuerst zur Kapsel.']];
const IN_END = 14.5;
const EYES = [[0, 0], [1.4, 0], [2.2, 0.28], [2.7, 0.28], [3.0, 0], [3.8, 0], [4.6, 0.6], [5.4, 0.6], [5.8, 0.05], [6.3, 0.05], [7.3, 1], [999, 1]];
const eyeOpen = (t) => { for (let i = 1; i < EYES.length; i++) if (t <= EYES[i][0]) { const [a, b] = [EYES[i - 1], EYES[i]], k = smooth(a[0], b[0], t); return lerp(a[1], b[1], k); } return 1; };
let crashFx = null, crashing = false;
function beginCrash() {
  crashFx ||= createCrash(scene, G, site.podObj);
  crashing = true; crashFx.begin();
  $('hud').hidden = true; weapon.scene.visible = false; pbody.g.visible = false; $('skip').style.opacity = 1;
}
function endCrash() {
  if (!crashing) return;
  crashing = false; crashFx.end(); camera.fov = S.fov; camera.updateProjectionMatrix(); weapon.scene.visible = true;
  fadeV = 0; $('fade').style.opacity = 0; beginIntro();
}
function beginIntro() {
  intro = { t: 0, line: -1, pitch0: p.pitch };
  $('lids').classList.add('on'); $('hud').hidden = true; weapon.holstered = true; weapon.introW = 0; pbody.g.visible = false; $('skip').style.opacity = 1;
  setTimeout(() => { if ($('skip')) $('skip').style.opacity = 0; }, 6000);
}
function endIntro() {
  if (!intro) return;
  intro = null; save.intro = true;
  $('lids').classList.remove('on'); $('sub').style.opacity = 0; $('skip').style.opacity = 0; $('c').style.filter = '';
  $('hud').hidden = false; weapon.introW = 0; weapon.holstered = !save.gun; weapon.scene.visible = true; pbody.g.visible = true; persist();
}
function start() {
  initAudio(); running = true;
  $('menu').hidden = true;
  if (!touch) $('c').requestPointerLock?.()?.catch?.(() => {});
  if (started) { $('hud').hidden = false; return; }
  started = true;
  if (save.dist > 5) save.intro = true;
  if (!save.intro) beginCrash(); else { $('hud').hidden = false; fadeV = 1; }
}
function pause() {
  if (!running) return;
  running = false; persist(); keys.clear(); fireHeld = focusHeld = false;
  $('menu').hidden = false; menuInfo(); if (cloud.account()) pushCloud();
}
$('start').onclick = start;
$('bStats').onclick = () => G.panel.show(() => ({ title: 'Statistik', sections: G.records.sections() }));
const fmtT = (s) => { s = Math.floor(s || 0); return Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ' h'; };
const sumLocal = (n) => { const r = n === slot ? save : rawSlot(n); return r && (r.dist > 5 || r.play > 30) ? `Tag ${r.day} · ${fmtT(r.play)} Spielzeit` : 'leer'; };
let cloudInfo = {}, cloudBusy = '';
function menuInfo() {
  const a = cloud.account();
  $('slotinfo').textContent = `Slot ${slot} · Tag ${save.day} · ` + (a ? `HUB-Konto ${a.name}` + (cloudMsg ? ' (' + cloudMsg + ')' : ' · Cloud verbunden') : 'nur lokal gespeichert');
  $('start').textContent = save.dist > 5 ? (running ? 'Weiter' : 'Fortsetzen') : 'Aufwachen';
}
function resetWorld() {
  if (save.dist > 5) save.intro = true;
  apply(save); eco.clear(); G.places.reset(); G.comms.reset(); G.activities.reset(); G.base.load(); G.upgrades.apply(); G.weather.reset(); weapon.energy = save.energy;
  if (!save.akku2) { save.akku2 = true; save.energy = 500 + (save.up?.cap || 0) * 150; weapon.energy = save.energy; }
  persist(); menuInfo();
}
async function openSlot(n, forceFresh) {
  if (n !== slot) { persist(); if (cloud.account()) await pushCloud(); }
  cloudBusy = 'Lade …'; G.panel.redraw();
  let data = null;
  try {
    const loc = forceFresh ? null : rawSlot(n);
    let c = cloudInfo[n];
    if (cloud.account() && !forceFresh && !c) { cloudInfo = { ...cloudInfo, ...(await cloud.list()) }; c = cloudInfo[n]; }
    if (c && (!loc || c.t > (loc.savedAt || 0) + 1000)) data = await cloud.get(n);
    else if (loc) data = loc;
  } catch (e) { cloudMsg = e.message; data = rawSlot(n); }
  cloudBusy = '';
  slot = n; save = { ...fresh(), ...(data || {}) }; save.stats = { ...fresh().stats, ...save.stats };
  if (!data) { save.akku2 = true; }
  resetWorld(); G.panel.redraw();
  toast(`Slot ${n} geladen`);
}
async function refreshCloud() {
  if (!cloud.account()) { cloudInfo = {}; return; }
  try { cloudInfo = await cloud.list(); cloudMsg = ''; } catch (e) { cloudMsg = e.message; }
  menuInfo(); G.panel.redraw();
}
function slotPanel() {
  refreshCloud();
  G.panel.show(() => {
    const a = cloud.account();
    const rows = [];
    for (let n = 1; n <= cloud.SLOTS; n++) {
      const c = cloudInfo[n];
      rows.push({
        name: `Slot ${n}${n === slot ? ' · aktiv' : ''}`,
        info: `${sumLocal(n)}` + (a ? ` · Cloud: ${c ? `Tag ${c.day} · ${new Date(c.t).toLocaleString('de')}` : 'leer'}` : ''),
        actions: [
          { label: n === slot ? 'Zurück' : 'Laden', disabled: !!cloudBusy, run: () => n === slot ? G.panel.close() : openSlot(n) },
          { label: 'Löschen', disabled: !!cloudBusy, run: async () => {
            if (!confirm(`Slot ${n} wirklich löschen${a ? ' (auch in der Cloud)' : ''}?`)) return;
            try { localStorage.removeItem(SLOTKEY(n)); } catch {}
            if (a) { try { await cloud.remove(n); delete cloudInfo[n]; } catch (e) { cloudMsg = e.message; } }
            if (n === slot) { await openSlot(n, true); } else G.panel.redraw();
          } },
        ],
      });
    }
    const acc = a
      ? [{ name: `HUB-Konto: ${a.name}`, info: cloudMsg || 'Spielstände werden automatisch in der Cloud gesichert und sind auf jedem Gerät verfügbar.', actions: [
          { label: 'Jetzt sichern', run: () => { persist(); pushCloud().then(refreshCloud); } },
          { label: 'Abmelden', run: () => { cloud.logout(); cloudInfo = {}; cloudMsg = ''; menuInfo(); } }] }]
      : [{ name: 'Nicht angemeldet', info: 'Mit deinem NxS-HUB-Konto werden bis zu 3 Spielstände in der Cloud gespeichert.', actions: [
          { label: 'Anmelden', run: async () => {
            const u = prompt('HUB-Benutzername:'); if (!u) return; const pw = prompt('Passwort:'); if (!pw) return;
            try { await cloud.login(u.trim(), pw); cloudMsg = ''; await pushCloud(); await refreshCloud(); toast('Angemeldet als ' + cloud.account().name); } catch (e) { alert(e.message); }
          } },
          { label: 'HUB öffnen', run: () => window.open(cloud.HUB_URL, '_blank') }] }];
    return { title: 'Spielstände', note: cloudBusy || (a ? 'Cloud aktiv' : 'Nur lokal'), sections: [
      { head: 'Slots', rows },
      { head: 'HUB-Konto', rows: acc },
      { head: 'Übertragen', rows: [
        { name: 'Code kopieren', info: 'Legt den aktuellen Spielstand in die Zwischenablage.', action: 'Kopieren', run: () => { persist(); const c = encode(save); navigator.clipboard?.writeText(c).then(() => toast('Kopiert'), () => prompt('Code kopieren:', c)) ?? prompt('Code kopieren:', c); } },
        { name: 'Code laden', info: 'Ersetzt den Spielstand im aktiven Slot.', action: 'Einfügen', run: () => {
          const c = prompt('Spielstand-Code einfügen:'); if (!c) return;
          try { save = { ...fresh(), ...decode(c) }; resetWorld(); G.panel.close(); } catch { alert('Der Code ist ungültig.'); } } },
      ] },
    ] };
  });
}
$('bSlots').onclick = slotPanel;
const cyc = (arr, v) => arr[(arr.findIndex((x) => x === v) + 1) % arr.length];
function settingsPanel() {
  const sl = (key, min, max, step, fmt, after) => ({ min, max, step, value: S[key], fmt, set: (v) => { S[key] = v; after?.(); saveSettings(); } });
  const pct = (v) => Math.round(v * 100) + ' %', xf = (v) => v.toFixed(2).replace(/0$/, '') + '×';
  G.panel.show(() => ({ title: 'Einstellungen', note: 'Wird automatisch gespeichert', sections: [
    { head: 'Grafik & Anzeige', rows: [
      { name: 'Grafikqualität', info: 'Auflösung, Sichtweite und Schatten. Niedrig hilft auf schwachen Geräten.', action: { niedrig: 'Niedrig', mittel: 'Mittel', hoch: 'Hoch' }[quality], run: () => setQuality(cyc(['niedrig', 'mittel', 'hoch'], quality)) },
      { name: 'Render-Auflösung', info: 'Unter 100 % läuft das Spiel flüssiger, wirkt aber weicher.', slider: sl('res', 0.5, 1, 0.05, pct, () => setQuality(quality)) },
      { name: 'Sichtfeld', info: 'Größerer Wert zeigt mehr von der Umgebung.', slider: sl('fov', 55, 110, 1, (v) => v + '°') },
      { name: 'Helligkeit', info: 'Gesamthelligkeit der Welt.', slider: sl('expo', 0.6, 1.6, 0.05, pct, applySet) },
      { name: 'Fadenkreuz', info: 'Der Punkt in der Bildmitte.', action: S.cross ? 'An' : 'Aus', run: () => { S.cross = !S.cross; applySet(); saveSettings(); } },
      { name: 'Helm-Visier', info: 'Glasrand und leicht gewölbte Anzeige wie in einem Helm. Aus = flaches HUD.', action: S.visor ? 'An' : 'Aus', run: () => { S.visor = !S.visor; applySet(); saveSettings(); } },
      { name: 'FPS-Anzeige', info: 'Zeigt die Bildrate oben links.', action: S.fps ? 'An' : 'Aus', run: () => { S.fps = !S.fps; applySet(); saveSettings(); } },
    ] },
    { head: 'Steuerung & Gefühl', rows: [
      { name: 'Empfindlichkeit', info: 'Maus und Touch beim Umschauen.', slider: sl('sens', 0.2, 3, 0.05, xf) },
      { name: 'Y-Achse umkehren', info: 'Maus nach oben = nach unten schauen.', action: S.inv ? 'An' : 'Aus', run: () => { S.inv = !S.inv; saveSettings(); } },
      { name: 'Kopfwippen', info: 'Stärke beim Laufen. 0 %, wenn dir schwindelig wird.', slider: sl('bobAmt', 0, 1.5, 0.1, pct) },
      { name: 'Bildschirmwackeln', info: 'Stärke bei Explosionen, Treffern und Bossen.', slider: sl('shake', 0, 1.5, 0.1, pct) },
    ] },
    { head: 'Ton', rows: [
      { name: 'Lautstärke', info: 'Gesamtlautstärke von Wind, Waffe und Kreaturen.', slider: sl('vol', 0, 1, 0.05, pct, () => setVolume(S.vol)) },
    ] },
    { head: 'Schwierigkeit', rows: [
      { name: 'Schaden durch Gegner', info: 'Wie hart dich Kreaturen und Wächter treffen.', slider: sl('dmg', 0.25, 2.5, 0.05, xf) },
      { name: 'Hunger & Durst', info: 'Wie schnell Nahrung und Wasser sinken.', slider: sl('need', 0.25, 2.5, 0.05, xf) },
    ] },
    { head: 'Zurücksetzen', rows: [
      { name: 'Standardwerte', info: 'Setzt nur diese Einstellungen zurück, nicht den Spielstand.', action: 'Zurücksetzen', run: () => { Object.assign(S, SDEF); setQuality(quality); applySet(); saveSettings(); } },
    ] },
  ] }));
}
$('bSet').onclick = settingsPanel;
$('bStats').onclick = () => G.panel.show(() => ({ title: 'Statistik', sections: G.records.sections() }));
applySet();
// Cloud-Stand beim Start abgleichen: ist er neuer als der lokale, wird er geladen (nur im Menü, nie mitten im Spiel)
if (cloud.account()) cloud.list().then((l) => { cloudInfo = l; const c = l[slot]; if (c && !running && c.t > (save.savedAt || 0) + 1000) openSlot(slot); else { menuInfo(); } }).catch(() => {});
document.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => setQuality(b.dataset.q)));
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && !touch) pause(); });
addEventListener('keydown', (e) => {
  if (crashing && running) { if (['Escape', 'Space', 'Enter'].includes(e.code)) { e.preventDefault(); endCrash(); } return; }
  if (intro && running) { if (['Escape', 'Space', 'Enter'].includes(e.code)) { e.preventDefault(); endIntro(); } return; }
  if (bigOpen) { if (['KeyM', 'Escape', 'Tab'].includes(e.code)) { e.preventDefault(); closeMap(); } return; }
  if (G.panel.open) { if (['KeyI', 'KeyJ', 'Tab', 'Escape'].includes(e.code)) { e.preventDefault(); G.panel.close(); } return; }
  if (e.code === 'Escape' || e.code === 'KeyP') pause();
  if (!running) return;
  if (e.code === 'KeyM' && !e.repeat) { e.preventDefault(); return openMap(); }
  if (e.code === 'KeyI' || e.code === 'Tab') { e.preventDefault(); return G.openBag(); }
  keys.add(e.code);
  if (e.code === 'Space') { jumpQueued = true; e.preventDefault(); }
  if (e.code === 'KeyR') weapon.vent();
  if (e.code === 'KeyQ') G.places.scan();
  if (e.code === 'KeyV') G.upgrades.cycle();
  if (e.code === 'KeyH' && !e.repeat) holster();
  if (e.code === 'KeyG' && !e.repeat) G.activities.layMine();
  if (e.code === 'KeyJ') G.quests.open();
  if (e.code === 'KeyE' && !e.repeat) interact(true);
});
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'KeyE') interact(false); });
addEventListener('mousemove', (e) => { if (running && !touch && (document.pointerLockElement || e.buttons & 1)) turn(e.movementX, e.movementY, 0.0022); });
$('c').addEventListener('mousedown', (e) => {
  if (!running || touch) return;
  if (!document.pointerLockElement) $('c').requestPointerLock?.()?.catch?.(() => {});
  if (e.button === 0) { fireHeld = true; fireQueued = true; }
  if (e.button === 2) focusHeld = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) fireHeld = false; if (e.button === 2) focusHeld = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => document.hidden && pause());

// Touch: links laufen, rechts umsehen, zwei Knöpfe + Sprung
const fingers = new Map();
$('c').addEventListener('pointerdown', (e) => {
  if (!running || !touch) return;
  $('c').setPointerCapture(e.pointerId);
  const move = e.clientX < innerWidth * 0.42 && ![...fingers.values()].some((f) => f.move);
  fingers.set(e.pointerId, { move, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
  if (move) { const s = $('stick'); s.style.display = 'block'; s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; s.firstElementChild.style.transform = ''; }
});
$('c').addEventListener('pointermove', (e) => {
  const f = fingers.get(e.pointerId); if (!f) return;
  if (f.move) {
    let dx = (e.clientX - f.sx) / 55, dy = (e.clientY - f.sy) / 55; const l = Math.hypot(dx, dy);
    if (l > 1) { dx /= l; dy /= l; }
    stick.x = dx; stick.y = dy;
    $('stick').firstElementChild.style.transform = `translate(${dx * 40}px,${dy * 40}px)`;
  } else turn(e.clientX - f.x, e.clientY - f.y, 0.0055);
  f.x = e.clientX; f.y = e.clientY;
});
const up = (e) => { const f = fingers.get(e.pointerId); if (f?.move) { stick.x = stick.y = 0; $('stick').style.display = 'none'; } fingers.delete(e.pointerId); };
$('c').addEventListener('pointerup', up); $('c').addEventListener('pointercancel', up);
const hold = (id, on, off) => {
  const el = $(id);
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); on(); });
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, () => off?.());
};
hold('bFire', () => { fireHeld = true; fireQueued = true; }, () => (fireHeld = false));
hold('bFocus', () => (focusHeld = true), () => (focusHeld = false));
hold('bJump', () => (jumpQueued = true));
$('bPause').onclick = pause;
$('comp').onclick = () => touch && running && G.places.scan();
$('gun').onclick = () => touch && running && G.upgrades.cycle();
$('bHolster').onclick = holster;
$('quest').onclick = () => running && G.quests.open();
addEventListener('wheel', holster, { passive: true });
$('bBag').onclick = () => running && G.openBag();
let tapped = false;
hold('prompt', () => { const a = findAction(); if (a && !a.hold) tapped = true; else interact(true); }, () => {
  interact(false);
  if (tapped) { tapped = false; setTimeout(() => interact(true), 60); }
});

// ---------- Interaktion ----------
let logAt = 0;
G.readLog = () => { sfx.read(); $('log').hidden = false; logAt = performance.now(); save.log = true; persist(); };
G.interactions.unshift(() => !save.gun && Math.hypot(p.pos.x - site.pod.x, p.pos.z - site.pod.z) < 6.5 ? { label: 'Solarwaffe aus dem Notfallfach nehmen', run: () => { save.gun = true; weapon.holstered = false; document.body.classList.remove('nogun'); sfx.read?.(); G.banner?.('Solarwaffe gefunden', 'Notfallfach der Kapsel'); persist(); } } : null);
G.interactions.push(() => !save.log && Math.hypot(p.pos.x - site.pod.x, p.pos.z - site.pod.z) < 6.5 ? { label: 'Bordlog lesen', run: G.readLog } : null);
let current = null, holding = null, holdT = 0;
const findAction = () => { for (const f of G.interactions) { const a = f(); if (a) return a; } return null; };
function interact(down) {
  if (!down) { holding = null; return; }
  if (!$('log').hidden) { $('log').hidden = true; return; }
  const a = findAction();
  if (!a) return;
  if (a.hold) { holding = a; holdT = 0; } else a.run();
}
// Schutz, damit der öffnende Fingertipp das Log nicht sofort wieder schließt
$('log').onclick = () => { if (performance.now() - logAt > 500) $('log').hidden = true; };
function updateAction(dt) {
  current = findAction();
  if (holding) {
    if (!current || current.label !== holding.label) holding = null;
    else if ((holdT += dt) >= holding.hold) { current.run(); holding = null; }
  }
  $('prompt').hidden = !current || !$('log').hidden;
  if (current) { $('pLabel').textContent = current.label + (touch ? '' : current.hold ? ' (E halten)' : ' (E)'); $('pBar').style.width = holding ? (holdT / holding.hold) * 100 + '%' : '0'; }
}

// ---------- Spieler ----------
function movePlayer(dt) {
  let f = -stick.y, s = stick.x;
  if (crashing || intro || cut || dead) { f = s = 0; jumpQueued = false; }
  const rd = G.bike.riding; if (rd) jumpQueued = false;
  if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) s += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) s -= 1;
  const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; }
  const sprint = (keys.has('ShiftLeft') || (touch && l > 0.98)) && f > 0.5 && (!focusHeld || weapon.holstered);
  G.boosting = rd && sprint && save.bike.charge > 0.2;
  const speed = rd ? G.bike.maxSpeed(G.boosting) * (f < -0.1 ? 0.35 : 1) : (sprint ? 9.2 : focusHeld && !weapon.holstered ? 3 : 5.2) * (weapon.holstered ? 1.18 : 1) * (1 + relicBonus(save, 'speed') * 0.03) * cheatSpeed;
  const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  const sd = rd ? 0.3 : 1;
  const tx = (-sin * f + cos * s * sd) * speed, tz = (-cos * f - sin * s * sd) * speed;
  const k = 1 - Math.exp(-dt * (rd ? (f > 0.1 ? 1.7 : 0.7) : p.ground ? 10 : 1.5));
  p.vx = lerp(p.vx, tx, k); p.vz = lerp(p.vz, tz, k);
  let nx = p.pos.x + p.vx * dt, nz = p.pos.z + p.vz * dt;
  // Steilwände blockieren: entlang der Wand gleiten
  const climb = (x, z) => (height(x, z) - p.pos.y) / (Math.hypot(x - p.pos.x, z - p.pos.z) || 1);
  if (p.ground && climb(nx, nz) > 1.15) {
    if (climb(nx, p.pos.z) <= 1.15) nz = p.pos.z; else if (climb(p.pos.x, nz) <= 1.15) nx = p.pos.x; else { nx = p.pos.x; nz = p.pos.z; }
  }
  if (G.cave.active) { const o = { x: nx, z: nz }; G.cave.push(o, 0.4); nx = o.x; nz = o.z; }
  for (const c of world.near(nx, nz)) {
    if (p.pos.y > c.top - 0.4) continue;
    const dx = nx - c.x, dz = nz - c.z, d = Math.hypot(dx, dz), m = c.r + 0.4;
    if (d < m && d > 1e-4) { nx = c.x + (dx / d) * m; nz = c.z + (dz / d) * m; }
  }
  const moved = Math.hypot(nx - p.pos.x, nz - p.pos.z);
  p.pos.x = nx; p.pos.z = nz; if (!rd) save.dist += moved;
  const g = height(nx, nz);
  if (rd) { const ty = g + 0.4, hv = p.pos.y > ty ? lerp(p.pos.y, ty, 1 - Math.exp(-dt * 3.5)) : ty; p.pos.y = hv; p.ground = true; p.vy = 0; return 0; }
  if (jumpQueued && p.ground) { p.vy = 6.4; p.ground = false; }
  jumpQueued = false;
  if (p.ground) {
    if (p.pos.y - g > 0.3 + moved * 1.3) p.ground = false; else p.pos.y = g;
  }
  if (!p.ground) {
    p.vy -= 14 * dt; p.pos.y += p.vy * dt;
    if (p.pos.y <= g) { if (p.vy < -5) sfx.land(); p.pos.y = g; p.vy = 0; p.ground = true; }
  }
  const real = moved / dt;
  if (p.ground) { p.stepAcc += moved; if (p.stepAcc > (sprint ? 2.5 : 1.9)) { p.stepAcc = 0; sfx.step(sprint); } }
  return p.ground ? real : 0;
}

// Sonnenstrahl gegen Gelände und Felsen prüfen
function sunExposure() {
  const d = sky.sunDir;
  if (d.y < 0.02) return 0;
  const cols = world.near(p.pos.x, p.pos.z);
  for (let t = 1.5; t < 320; t += 1 + t * 0.08) {
    const x = p.pos.x + d.x * t, y = p.pos.y + 1.4 + d.y * t, z = p.pos.z + d.z * t;
    if (height(x, z) > y) return 0;
    if (t < 50 && cols.some((c) => y < c.top && (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r)) return 0;
  }
  return clamp(d.y * 2.2);
}

// ---------- HUD ----------


// ---------- Weltkarte ----------
const CELL = 60, MAPW = 3300, MPX = 10, MCELLS = 6;
const keyOf = (cx, cz) => (cx + 512) * 1024 + (cz + 512);
let seen = null, seenN = -1, mapT = 0, bigOpen = false, mapCache = null, painted = new Set(), mapPois = null;
let seenSrc = null;
const seenSet = () => { if (!save.map) save.map = []; if (!seen || seenSrc !== save.map) { seen = new Set(save.map); seenSrc = save.map; painted = new Set(); mapCache = null; } return seen; };
function markSeen(dt) {
  if ((mapT -= dt) > 0 || G.cave.active) return; mapT = 0.5;
  const s = seenSet(), c0x = Math.floor(p.pos.x / CELL), c0z = Math.floor(p.pos.z / CELL), r = G.bike.riding ? 3 : 2;
  for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
    if (i * i + j * j > r * r + 1) continue;
    const k = keyOf(c0x + i, c0z + j); if (!s.has(k)) { s.add(k); save.map.push(k); }
  }
}
function paintCell(k) {
  if (painted.has(k)) return; painted.add(k);
  const cx = Math.floor(k / 1024) - 512, cz = (k % 1024) - 512;
  const im = mapCache.getContext('2d'), id = im.createImageData(MCELLS, MCELLS), d = id.data;
  for (let j = 0; j < MCELLS; j++) for (let i = 0; i < MCELLS; i++) {
    const x = cx * CELL + (i + 0.5) * MPX, z = cz * CELL + (j + 0.5) * MPX, h = height(x, z);
    const s = clamp((h - height(x + MPX, z + MPX)) * 0.06, -0.5, 0.5), a = clamp((h + 10) / 80, 0, 1), q = (j * MCELLS + i) * 4;
    d[q] = 150 + a * 40 + s * 150; d[q + 1] = 105 + a * 26 + s * 110; d[q + 2] = 62 + a * 12 + s * 70; d[q + 3] = 255;
  }
  im.putImageData(id, Math.floor((cx * CELL + MAPW) / MPX), Math.floor((cz * CELL + MAPW) / MPX));
}
const bm = { x: 0, z: 0, mpp: 6, drag: null, mx: -1, my: -1 };
function bigDraw() {
  if (!bigOpen) return;
  const cv = $('bigC'), ctx = cv.getContext('2d'), w = cv.width, h = cv.height, s = seenSet();
  if (!mapCache) { mapCache = document.createElement('canvas'); mapCache.width = mapCache.height = (MAPW * 2) / MPX; }
  let n = 0; for (const k of s) if (!painted.has(k)) { paintCell(k); if (++n > 60) break; }
  ctx.fillStyle = '#1d140d'; ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = bm.mpp > 8;
  const X = (x) => (x - bm.x) / bm.mpp + w / 2, Z = (z) => (z - bm.z) / bm.mpp + h / 2;
  ctx.drawImage(mapCache, X(-MAPW), Z(-MAPW), (MAPW * 2) / bm.mpp, (MAPW * 2) / bm.mpp);
  ctx.strokeStyle = 'rgba(232,200,150,.12)'; ctx.lineWidth = 1; ctx.beginPath();
  for (let g = -MAPW; g <= MAPW; g += 500) { ctx.moveTo(X(g), 0); ctx.lineTo(X(g), h); ctx.moveTo(0, Z(g)); ctx.lineTo(w, Z(g)); }
  ctx.stroke();
  const items = [];
  const add = (x, z, col, r, name, sh) => { const sx = X(x), sy = Z(z); if (sx < -10 || sy < -10 || sx > w + 10 || sy > h + 10) return; items.push({ sx, sy, name }); ctx.fillStyle = col; ctx.strokeStyle = '#1d140d'; ctx.lineWidth = 1.5; ctx.beginPath(); if (sh === 'sq') ctx.rect(sx - r, sy - r, r * 2, r * 2); else if (sh === 'dia') { ctx.moveTo(sx, sy - r - 1); ctx.lineTo(sx + r + 1, sy); ctx.lineTo(sx, sy + r + 1); ctx.lineTo(sx - r - 1, sy); ctx.closePath(); } else ctx.arc(sx, sy, r, 0, 7); ctx.fill(); ctx.stroke(); };
  add(site.pod.x, site.pod.z, '#d8d0c0', 5, 'Rettungskapsel', 'sq');
  for (const q of mapPois || []) add(q.x, q.z, q.vis ? '#d89a5a' : '#8a6a48', 4, q.vis ? q.name : 'Unerforschter Ort', 'dia');
  for (const mk of G.bike.marks()) add(mk.x, mk.z, '#e8a04a', 5, mk.name, 'sq');
  const goal = G.quests.target(); if (goal) add(goal.x, goal.z, '#f0c060', 6, goal.name || 'Ziel', 'dia');
  const px = X(p.pos.x), py = Z(p.pos.z); ctx.save(); ctx.translate(px, py); ctx.rotate(-p.yaw + Math.PI);
  ctx.fillStyle = '#2a1c10'; ctx.strokeStyle = '#f4e4c8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 9); ctx.lineTo(6, -7); ctx.lineTo(0, -3); ctx.lineTo(-6, -7); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.fillStyle = 'rgba(244,228,200,.8)'; ctx.font = '12px sans-serif'; ctx.fillText('N', w - 22, 20);
  let best = null, bd = 14; for (const it of items) { const dd = Math.hypot(it.sx - bm.mx, it.sy - bm.my); if (dd < bd) { bd = dd; best = it; } }
  $('bigTip').textContent = best ? best.name : '';
  $('bigInfo').textContent = `${s.size} Gebiete erkundet · ${Math.round(bm.mpp * 100)} m/100 px`;
  requestAnimationFrame(bigDraw);
}
function openMap() {
  if (!running || bigOpen || crashing || intro || cut || dead) return;
  bigOpen = true; running = false; keys.clear(); fireHeld = focusHeld = false; holding = null; document.exitPointerLock?.();
  const s = seenSet();
  mapPois = poisNear(p.pos.x, p.pos.z, 2600).filter((q) => s.has(keyOf(Math.floor(q.x / CELL), Math.floor(q.z / CELL)))).map((q) => ({ x: q.x, z: q.z, name: TYPES[q.type].name, vis: save.visited.includes(q.id) }));
  bm.x = p.pos.x; bm.z = p.pos.z; bm.mpp = 6;
  $('bigmap').hidden = false; sizeMap(); requestAnimationFrame(bigDraw);
}
function closeMap() { if (!bigOpen) return; bigOpen = false; $('bigmap').hidden = true; running = true; persist(); if (!touch) $('c').requestPointerLock?.()?.catch?.(() => {}); }
function sizeMap() { const r = $('bigC').getBoundingClientRect(); $('bigC').width = Math.max(200, Math.round(r.width)); $('bigC').height = Math.max(150, Math.round(r.height)); }
addEventListener('resize', () => bigOpen && sizeMap());
$('mini').onclick = openMap; $('bigClose').onclick = closeMap;
$('bigZin').onclick = () => (bm.mpp = Math.max(1.5, bm.mpp / 1.5)); $('bigZout').onclick = () => (bm.mpp = Math.min(30, bm.mpp * 1.5));
$('bigHome').onclick = () => { bm.x = p.pos.x; bm.z = p.pos.z; };
$('bigC').addEventListener('wheel', (e) => { e.preventDefault(); bm.mpp = clamp(bm.mpp * (e.deltaY > 0 ? 1.15 : 1 / 1.15), 1.5, 30); }, { passive: false });
$('bigC').addEventListener('pointerdown', (e) => { $('bigC').setPointerCapture(e.pointerId); bm.drag = { x: e.clientX, y: e.clientY }; });
$('bigC').addEventListener('pointermove', (e) => {
  const r = $('bigC').getBoundingClientRect(); bm.mx = (e.clientX - r.left) * ($('bigC').width / r.width); bm.my = (e.clientY - r.top) * ($('bigC').height / r.height);
  if (bm.drag) { bm.x -= (e.clientX - bm.drag.x) * bm.mpp * ($('bigC').width / r.width); bm.z -= (e.clientY - bm.drag.y) * bm.mpp * ($('bigC').height / r.height); bm.drag = { x: e.clientX, y: e.clientY }; }
});
$('bigC').addEventListener('pointerup', () => (bm.drag = null));
// ---------- Minimap ----------
const miniC = $('miniC'), mctx = miniC.getContext('2d'), terr = document.createElement('canvas'); terr.width = terr.height = 44;
const tctx = terr.getContext('2d'), timg = tctx.createImageData(44, 44);
let tX = 1e9, tZ = 1e9, tR = 0, tAge = 0;
function mini(dt, marks) {
  markSeen(dt);
  const hide = G.cave.active || (G.indoors?.() ?? false);
  $('mini').style.display = hide ? 'none' : '';
  if (hide) return;
  const R = G.bike.riding ? 300 : 130, S2 = 112;
  tAge += dt;
  if (tR !== R || (tAge > 0.8 && Math.hypot(p.pos.x - tX, p.pos.z - tZ) > R * 0.08) || Math.hypot(p.pos.x - tX, p.pos.z - tZ) > R * 0.4) {
    tX = p.pos.x; tZ = p.pos.z; tR = R; tAge = 0;
    const d = new Uint8ClampedArray(timg.data.buffer), st = (R * 2) / 44;
    for (let j = 0; j < 44; j++) for (let i = 0; i < 44; i++) {
      const x = tX - R + (i + 0.5) * st, z = tZ - R + (j + 0.5) * st, h = height(x, z);
      const s = clamp((h - height(x + st, z + st)) * 0.07, -0.5, 0.5), a = clamp((h + 10) / 80, 0, 1), k = (j * 44 + i) * 4;
      d[k] = 150 + a * 40 + s * 150; d[k + 1] = 105 + a * 26 + s * 110; d[k + 2] = 62 + a * 12 + s * 70; d[k + 3] = 255;
    }
    tctx.putImageData(timg, 0, 0);
  }
  const c = S2 / 2, sc = c / R;
  mctx.clearRect(0, 0, S2, S2);
  mctx.save(); mctx.translate(c, c); mctx.rotate(p.yaw);
  mctx.imageSmoothingEnabled = true;
  mctx.drawImage(terr, (tX - p.pos.x - R) * sc, (tZ - p.pos.z - R) * sc, R * 2 * sc, R * 2 * sc);
  mctx.restore();
  const put = (x, z, col, r, sq) => {
    const dx = x - p.pos.x, dz = z - p.pos.z, sx = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw), sy = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw);
    let l = Math.hypot(sx, sy) * sc; const k = l > c - 6 ? (c - 6) / l : 1;
    mctx.fillStyle = col; mctx.beginPath();
    if (sq) mctx.rect(c + sx * sc * k - r, c + sy * sc * k - r, r * 2, r * 2); else mctx.arc(c + sx * sc * k, c + sy * sc * k, r, 0, 7);
    mctx.fill();
  };
  put(site.pod.x, site.pod.z, '#d8d0c0', 3, true);
  for (const mk of marks) put(mk.x, mk.z, mk.goal ? '#f0c060' : mk.bike ? '#e8a04a' : mk.foe ? '#c0442c' : mk.part ? '#9ac0a0' : '#d89a5a', mk.goal ? 4 : 3, !!mk.bike);
  mctx.fillStyle = '#2a1c10'; mctx.strokeStyle = '#f4e4c8'; mctx.lineWidth = 1.5;
  mctx.beginPath(); mctx.moveTo(c, c - 7); mctx.lineTo(c + 5, c + 5); mctx.lineTo(c, c + 2); mctx.lineTo(c - 5, c + 5); mctx.closePath(); mctx.fill(); mctx.stroke();
}
let inCave = false, banner = 0, region = -1, sunVal = 0, sunTimer = 0, hudTimer = 0;
function showBanner(title, sub) { $('bTitle').textContent = title; $('bSub').textContent = sub; $('banner').classList.add('on'); banner = 4.5; }
const compass = $('strip');
const marksEl = Array.from({ length: 16 }, () => { const e = document.createElement('span'); e.className = 'sig'; compass.appendChild(e); return e; });
const MARKS = [['N', 0], ['NO', 45], ['O', 90], ['SO', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315], ['▲', null]].map(([t, a]) => {
  const e = document.createElement('span'); e.textContent = t; if (a === null) e.className = 'pod'; compass.appendChild(e); return { e, a };
});
function hud(dt) {
  if ((banner -= dt) < 0) $('banner').classList.remove('on');
  const head = ((-p.yaw * 180 / Math.PI) % 360 + 360) % 360;
  const podA = Math.atan2(site.pod.x - p.pos.x, -(site.pod.z - p.pos.z)) * 180 / Math.PI;
  for (const m of MARKS) {
    const diff = (((m.a ?? podA) - head) % 360 + 540) % 360 - 180;
    m.e.style.display = Math.abs(diff) < 62 ? '' : 'none';
    m.e.style.left = 50 + diff / 1.3 + '%';
  }
  const goal = G.quests.target();
  const marks = [...(goal ? [{ ...goal, goal: true }] : []), ...G.bike.marks(), ...G.activities.marks(), ...G.places.marks()];
  let nearest = '';
  marksEl.forEach((el, i) => {
    const m = marks[i];
    if (!m) return (el.style.display = 'none');
    const a = Math.atan2(m.x - p.pos.x, -(m.z - p.pos.z)) * 180 / Math.PI, diff = ((a - head) % 360 + 540) % 360 - 180;
    const d = Math.round(Math.hypot(m.x - p.pos.x, m.z - p.pos.z));
    el.style.display = Math.abs(diff) < 62 ? '' : 'none';
    el.style.left = 50 + diff / 1.3 + '%';
    el.classList.toggle('goal', !!m.goal);
    el.textContent = m.goal ? '★' : m.bike ? '◈' : m.foe ? '•' : m.part ? '✦' : m.done ? '◇' : '◆';
    el.classList.toggle('foe', !!m.foe);
    if (Math.abs(diff) < 6 && !nearest) nearest = `${m.name} · ${d} m`;
  });
  $('target').textContent = nearest;
  mini(dt, marks);
  if ((hudTimer -= dt) > 0) return;
  $('mode').textContent = MODES[weapon.mode];
  hudTimer = 0.12;
  $('energy').style.width = (weapon.energy / weapon.max) * 100 + '%';
  $('heat').style.width = weapon.heat * 100 + '%';
  $('state').textContent = weapon.venting > 0 ? 'Entlüften …' : sunVal > 0.05 ? (weapon.energy >= weapon.max - 0.5 ? 'Voll geladen' : 'Lädt in der Sonne') : sky.sunDir.y > 0.02 ? 'Im Schatten' : 'Nacht – nur Speicher';
  const m = Math.floor(save.time * 1440);
  $('clock').textContent = `Tag ${save.day} · ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const w = weights(p.pos.x, p.pos.z);
  const top = w.indexOf(Math.max(...w));
  if (w[top] > 0.62 && top !== region) {
    const isNew = !save.seen.includes(top);
    if (isNew) save.seen.push(top);
    if (region >= 0 || isNew) showBanner(REGIONS[top].name, isNew ? 'Neue Region entdeckt' : '');
    region = top;
  }
  const d = Math.hypot(p.pos.x, p.pos.z + 8);
  $('dist').textContent = d > 30 ? `Kapsel ${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'}` : '';
  $('hp').style.width = Math.max(0, save.hp) + '%';
  $('hunger').style.width = save.hunger + '%'; $('thirst').style.width = save.thirst + '%';
  $('temp').textContent = `Körper ${save.temp.toFixed(1)} °C · Luft ${Math.round(G.ambient ?? 20)} °C`;
  $('solar').classList.toggle('dim', weapon.energy / weapon.max > 0.2 && weapon.heat < 0.6);
  G.hud?.();
  $('stats').textContent = `Tag ${save.day} · ${(save.dist / 1000).toFixed(2)} km gelaufen · ${save.seen.length}/${REGIONS.length} Regionen`;
}

// ---------- Schleife ----------
let last = performance.now(), elapsed = 0, saveT = 0, chargeT = 0, fps = 60, fpsT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.max(0, Math.min((now - last) / 1000, 0.05)); last = now; elapsed += dt;
  fps = lerp(fps, 1 / Math.max(dt, 1e-3), 0.05);
  if (S.fps && (fpsT += dt) > 0.5) { fpsT = 0; $('fpsb').textContent = Math.round(fps) + ' FPS'; }
  let move = 0;
  if (running) {
    save.time += dt / DAY_SECONDS;
    if (save.time >= 1) { save.time -= 1; save.day++; }
    move = movePlayer(dt);
    if (focusHeld && !weapon.holstered && weapon.venting <= 0 && weapon.cool <= 0 && weapon.energy >= 8) {
      chargeT = Math.min(1, chargeT + dt / 1.2);
    } else {
      if (chargeT > 0.25 && !focusHeld) weapon.fire(camera, Math.min(chargeT, (weapon.energy - 3) / 20));
      chargeT = 0;
    }
    weapon.charge = chargeT; weapon.aiming = fireHeld || fireQueued || focusHeld;
    if (crashing || intro || cut || dead || G.bike.riding) { fireQueued = false; fireHeld = false; focusHeld = false; chargeT = 0; }
    if (!save.gun) { if (fireQueued && !crashing && !intro && !cut && !dead) toast('Du hast keine Waffe — such in der Kapsel'); weapon.holstered = true; fireQueued = false; fireHeld = false; focusHeld = false; chargeT = 0; weapon.charge = 0; weapon.aiming = false; }
    if (weapon.holstered && fireQueued) weapon.holstered = false;
    else if (!focusHeld && (fireQueued || fireHeld)) weapon.fire(camera, 0);
    fireQueued = false;
    const run = move > 7;
    eco.update(dt, p.pos, sky.sunDir.y < -0.03, fireQueued || weapon.cool > 0.1 ? 90 : run ? 34 : 0, G.storm);
    survive(dt, sunVal, move);
    G.places.update(dt); G.bosses.update(dt); baitCheck(); G.bike.update(dt);
    G.activities.update(dt);
    G.quests.update(dt);
    const cave = !!G.safeCave();
    if (cave && !inCave) showBanner('Sichere Höhle', 'Hier kannst du schlafen');
    inCave = cave;
    G.comms.update(dt, sunVal);
    G.records.update(dt);
    G.base.update(dt);
    save.play = (save.play || 0) + dt;
    G.weather.update(dt, elapsed, camera.position, sky.sunDir.y);
    G.storm = G.weather.kind === 'sturm' && G.weather.power > 0.4;
    G.update?.(dt, sunVal);
    updateAction(dt);
    if (!dead && save.hp < 100 && (G.canHeal?.() ?? true)) save.hp = Math.min(100, save.hp + dt * 0.5);
    if ((saveT += dt) > 8) { saveT = 0; persist(); }
  }
  if ((toastT -= dt) < 0) $('toast').style.opacity = 0;
  hurtT = Math.max(0, hurtT - dt);
  fadeV = Math.max(0, fadeV - dt * 0.6); $('fade').style.opacity = fadeV;
  $('vign').style.opacity = Math.max(hurtT, save.hp < 30 ? 0.35 : 0);
  let eyeH = 1.7;
  if (intro) {
    const t = (intro.t += dt), up = smooth(8.4, 12.6, t);
    eyeH = 0.28 + 0.32 * smooth(5.6, 7.4, t) + 0.4 * smooth(7.4, 9.4, t) + 0.7 * smooth(9.4, 12.6, t);
    $('lids').children[0].style.height = $('lids').children[1].style.height = (50 * (1 - eyeOpen(t))) + '%';
    $('c').style.filter = `blur(${(9 * (1 - smooth(2.5, 9, t))).toFixed(1)}px) brightness(${(0.65 + 0.35 * smooth(1, 9, t)).toFixed(2)})`;
    const li = IN_LINES.reduce((r, l, i) => (t >= l[0] ? i : r), -1);
    weapon.introW = smooth(6.4, 7.4, t) * (1 - smooth(10.6, 12.4, t)); weapon.introEye = eyeH; weapon.introT = t;
    if (li !== intro.line) { intro.line = li; $('sub').textContent = li >= 0 ? IN_LINES[li][1] : ''; $('sub').style.opacity = li >= 0 ? 1 : 0; }
    if (t > IN_END - 1.2) $('sub').style.opacity = 0;
    if (t > IN_END) endIntro();
  }
  if (cut) eyeH = cutFrame(dt);
  if (G.bike.riding) eyeH = G.bike.seat.y + Math.sin(performance.now() / 400) * 0.01;
  if (dead) eyeH = deathFrame(dt);
  const seatZ = G.bike.riding ? G.bike.seat.z : 0;
  camera.position.set(p.pos.x + Math.sin(p.yaw) * seatZ, p.pos.y + eyeH + (p.ground ? Math.sin(weapon.bob * 2) * clamp(move / 9) * 0.035 * S.bobAmt : 0), p.pos.z + Math.cos(p.yaw) * seatZ);
  shakeT = Math.max(0, shakeT - dt);
  p.pitch = Math.max(p.pitch, -0.8);
  if (intro) { const t = intro.t, up = smooth(9.4, 12.6, t); camera.rotation.set(lerp(lerp(1.05 + Math.sin(t * 0.5) * 0.05, -0.75 + Math.sin(t * 1.1) * 0.02, smooth(5.6, 7.4, t)), intro.pitch0, up), p.yaw + Math.sin(t * 0.4) * 0.12 * (1 - up), Math.sin(t * 0.7) * 0.1 * (1 - up)); } else if (cut) { camera.rotation.set(cut.pit, p.yaw + cut.yawOff, cut.roll); } else if (dead) { camera.rotation.set(dead.pit, p.yaw, dead.roll); } else camera.rotation.set(p.pitch + weapon.kick * 0.012 + (Math.random() - 0.5) * shakeT * 0.08 * S.shake, p.yaw + (Math.random() - 0.5) * shakeT * 0.08 * S.shake, 0);
  if (crashing && !crashFx.frame(running ? dt : 0, camera)) endCrash();
  if (window.__cam) { camera.position.copy(window.__cam.p); camera.lookAt(window.__cam.t); }
  const fov = crashing ? camera.fov : S.fov - chargeT * 10 + (move > 7.5 ? 6 : 0) + (G.bike.riding ? Math.min(16, G.bike.speed * 0.45) : 0);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = lerp(camera.fov, fov, 1 - Math.exp(-dt * 8)); camera.updateProjectionMatrix(); }

  { const dy = Math.atan2(Math.sin(p.yaw - hudYaw), Math.cos(p.yaw - hudYaw)), dp = p.pitch - hudPitch; hudYaw = p.yaw; hudPitch = p.pitch;
    const k = 1 - Math.exp(-dt * 7), tx = clamp(dy / Math.max(dt, 0.008) * 2.2, -9, 9), ty = clamp(dp / Math.max(dt, 0.008) * 2.2, -6, 6);
    hudX = lerp(hudX, S.visor ? tx : 0, k); hudY = lerp(hudY, S.visor ? ty : 0, k);
    if (Math.abs(hudX - hudSX) + Math.abs(hudY - hudSY) > 0.25) { hudSX = hudX; hudSY = hudY; const hs = $('hud').style; hs.setProperty('--hx', hudX.toFixed(1) + 'px'); hs.setProperty('--hy', hudY.toFixed(1) + 'px'); } }
  pbody.update(dt, p, move, camera);
  G.prints.update(dt, p, move, sky.day);
  world.update(p.pos.x, p.pos.z, world.chunks.size < 40 ? 24 : G.bike.riding ? 10 : 6);
  sky.update(save.time, camera.position, elapsed, running ? dt : 0, (12 / world.radius) * G.weather.fog);
  G.cave.update(dt, camera); G.cave.apply(sky);
  sky.sun.intensity *= G.weather.kind === 'sturm' ? 1 - G.weather.power * 0.75 : 1;
  if ((sunTimer -= dt) < 0) { sunTimer = 0.2; sunVal = G.places.indoors() ? 0 : sunExposure() * (G.weather?.sun ?? 1); }
  if (G.places.indoors()) { sky.hemi.intensity *= 0.3; sky.sun.intensity *= 0.3; }
  effects.update(running ? dt : 0, sky);
  weapon.update(running ? dt : 0, elapsed, camera, world, sunVal, move, look, sky);
  look.x = look.y = 0;
  updateAudio(elapsed, p.pos.y, chargeT);
  if (running) { hud(dt); camera.updateMatrixWorld(); G.quests.draw(camera); }
  document.body.classList.toggle('nogun', !save.gun);
  $('cross').hidden = weapon.holstered;

  if (!started) { station.update(dt); station.render(renderer); return; }
  renderer.clear();
  renderer.render(scene, camera);
  renderer.clearDepth();
  renderer.render(weapon.scene, weapon.camera);
}
requestAnimationFrame(frame);
menuInfo();

// ---------- Admin-Cheats (nur sichtbar für HUB-Admins) ----------
try {
  if (window.NXS_NET && window.NXS_NET.addCheat) {
    const F = { god: false, nrg: false, need: false };
    setInterval(() => {
      try {
        if (F.god && !dead) save.hp = 100;
        if (F.nrg) { weapon.energy = weapon.max; weapon.heat = 0; }
        if (F.need) { save.hunger = 100; save.thirst = 100; save.temp = 37; }
      } catch (e) { /* egal */ }
    }, 30);
    const add = (c) => window.NXS_NET.addCheat(Object.assign({ group: 'Dieses Spiel' }, c));
    add({ name: 'Unverwundbar', type: 'toggle', run: (v) => { F.god = !!v; } });
    add({ name: 'Unendlich Waffenenergie', type: 'toggle', run: (v) => { F.nrg = !!v; } });
    add({ name: 'Hunger, Durst, Temperatur halten', type: 'toggle', run: (v) => { F.need = !!v; } });
    add({ name: 'Heilen und stärken', type: 'button', run: () => { if (dead) return; save.hp = 100; save.hunger = 100; save.thirst = 100; save.temp = 37; } });
    add({ name: '+5 Rohstoffe (alle)', type: 'button', run: () => { for (const k of ['gewebe', 'fluessigkeit', 'panzer', 'kristall', 'druese', 'schrott', 'schaltkreis']) save.inv[k] = (save.inv[k] || 0) + 5; save.inv.medkit = (save.inv.medkit || 0) + 2; persist(); } });
    add({ name: 'Zur Absturzkapsel teleportieren', type: 'button', run: () => { if (dead) return; p.pos.set(0, height(0, 6), 6); p.vx = p.vz = p.vy = 0; } });
    add({ name: 'Geschwindigkeit', type: 'number', min: 1, max: 5, step: 0.5, get: () => cheatSpeed, run: (v) => { cheatSpeed = +v || 1; } });
  }
} catch (e) { /* Cheats optional */ }

window.__pr = { G, eco, p, camera, pbody, get save() { return save; }, world, weapon, renderer, start, get fps() { return fps; }, get sun() { return sunVal; },
  tp(x, z, yaw = 0, time) { p.pos.set(x, height(x, z), z); p.yaw = yaw; if (time !== undefined) save.time = time; } };
