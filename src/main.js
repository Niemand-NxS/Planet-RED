import * as THREE from 'three';
import { World } from './world.js';
import { Sky, DAY_SECONDS } from './sky.js';
import { Weapon } from './weapon.js';
import { buildSite } from './site.js';
import { height, weights, REGIONS } from './regions.js';
import { clamp, lerp } from './noise.js';
import { initAudio, updateAudio, sfx } from './audio.js';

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
world.near = (x, z) => baseNear(x, z).concat(site.colliders);

// ---------- Speichern ----------
const KEY = 'planet-red-save-1';
const fresh = () => ({ x: 0, z: 0, yaw: 0, pitch: 0, time: 0.33, day: 1, energy: 55, dist: 0, seen: [0], log: false });
function load() { try { return { ...fresh(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return fresh(); } }
let save = load();
let quality = (() => { try { return localStorage.getItem('planet-red-q'); } catch { return null; } })() || (touch ? 'mittel' : 'hoch');

const p = { pos: new THREE.Vector3(), vy: 0, vx: 0, vz: 0, ground: true, yaw: 0, pitch: 0, stepAcc: 0 };
function apply(s) {
  p.pos.set(s.x, height(s.x, s.z), s.z); p.yaw = s.yaw; p.pitch = s.pitch; p.vx = p.vz = p.vy = 0;
  weapon.energy = s.energy;
}
function persist() {
  Object.assign(save, { x: p.pos.x, z: p.pos.z, yaw: p.yaw, pitch: p.pitch, energy: weapon.energy });
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch {}
}
apply(save);

function setQuality(q) {
  quality = q;
  const c = { niedrig: [1, 7, 0], mittel: [1.25, 9, 1024], hoch: [1.75, 12, 2048] }[q];
  renderer.setPixelRatio(Math.min(devicePixelRatio, c[0]));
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

// ---------- Eingabe ----------
const keys = new Set(), look = { x: 0, y: 0 }, stick = { x: 0, y: 0 };
let running = false, fireHeld = false, focusHeld = false, fireQueued = false, jumpQueued = false;
function turn(dx, dy, s) {
  p.yaw -= dx * s; p.pitch = clamp(p.pitch - dy * s, -1.5, 1.5);
  look.x += dx; look.y += dy;
}
function start() {
  initAudio(); running = true;
  $('menu').hidden = true; $('hud').hidden = false;
  if (!touch) $('c').requestPointerLock?.()?.catch?.(() => {});
}
function pause() {
  if (!running) return;
  running = false; persist(); keys.clear(); fireHeld = focusHeld = false;
  $('menu').hidden = false; $('start').textContent = 'Weiter';
}
$('start').onclick = start;
$('new').onclick = () => {
  if ($('new').dataset.sure) { save = fresh(); apply(save); persist(); $('new').textContent = 'Neu stranden'; delete $('new').dataset.sure; start(); }
  else { $('new').dataset.sure = 1; $('new').textContent = 'Spielstand löschen? Nochmal tippen'; }
};
document.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => setQuality(b.dataset.q)));
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && !touch) pause(); });
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' || e.code === 'KeyP') pause();
  if (!running) return;
  keys.add(e.code);
  if (e.code === 'Space') { jumpQueued = true; e.preventDefault(); }
  if (e.code === 'KeyR') weapon.vent();
  if (e.code === 'KeyE') interact();
});
addEventListener('keyup', (e) => keys.delete(e.code));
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
$('prompt').onclick = () => interact();

// ---------- Kapsel ----------
const nearPod = () => Math.hypot(p.pos.x - site.pod.x, p.pos.z - site.pod.z) < 5.5;
function interact() {
  if (!$('log').hidden) { $('log').hidden = true; return; }
  if (!nearPod()) return;
  sfx.read(); $('log').hidden = false; save.log = true; persist();
}
$('log').onclick = () => ($('log').hidden = true);

// ---------- Spieler ----------
function movePlayer(dt) {
  let f = -stick.y, s = stick.x;
  if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) s += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) s -= 1;
  const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; }
  const sprint = (keys.has('ShiftLeft') || (touch && l > 0.98)) && f > 0.5 && !focusHeld;
  const speed = sprint ? 9.2 : focusHeld ? 3 : 5.2;
  const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  const tx = (-sin * f + cos * s) * speed, tz = (-cos * f - sin * s) * speed;
  const k = 1 - Math.exp(-dt * (p.ground ? 10 : 1.5));
  p.vx = lerp(p.vx, tx, k); p.vz = lerp(p.vz, tz, k);
  let nx = p.pos.x + p.vx * dt, nz = p.pos.z + p.vz * dt;
  // Steilwände blockieren: entlang der Wand gleiten
  const climb = (x, z) => (height(x, z) - p.pos.y) / (Math.hypot(x - p.pos.x, z - p.pos.z) || 1);
  if (p.ground && climb(nx, nz) > 1.15) {
    if (climb(nx, p.pos.z) <= 1.15) nz = p.pos.z; else if (climb(p.pos.x, nz) <= 1.15) nx = p.pos.x; else { nx = p.pos.x; nz = p.pos.z; }
  }
  for (const c of world.near(nx, nz)) {
    if (p.pos.y > c.top - 0.4) continue;
    const dx = nx - c.x, dz = nz - c.z, d = Math.hypot(dx, dz), m = c.r + 0.4;
    if (d < m && d > 1e-4) { nx = c.x + (dx / d) * m; nz = c.z + (dz / d) * m; }
  }
  const moved = Math.hypot(nx - p.pos.x, nz - p.pos.z);
  p.pos.x = nx; p.pos.z = nz; save.dist += moved;
  const g = height(nx, nz);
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
let banner = 0, region = -1, sunVal = 0, sunTimer = 0, hudTimer = 0;
function showBanner(title, sub) { $('bTitle').textContent = title; $('bSub').textContent = sub; $('banner').classList.add('on'); banner = 4.5; }
const compass = $('strip');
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
  if ((hudTimer -= dt) > 0) return;
  hudTimer = 0.12;
  $('energy').style.width = weapon.energy + '%';
  $('heat').style.width = weapon.heat * 100 + '%';
  $('state').textContent = weapon.venting > 0 ? 'Entlüften …' : sunVal > 0.05 ? (weapon.energy >= 99.5 ? 'Voll geladen' : 'Lädt in der Sonne') : sky.sunDir.y > 0.02 ? 'Im Schatten' : 'Nacht – nur Speicher';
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
  $('prompt').hidden = !nearPod() || !$('log').hidden;
  $('stats').textContent = `Tag ${save.day} · ${(save.dist / 1000).toFixed(2)} km gelaufen · ${save.seen.length}/${REGIONS.length} Regionen`;
}

// ---------- Schleife ----------
let last = performance.now(), elapsed = 0, saveT = 0, chargeT = 0, fps = 60;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05); last = now; elapsed += dt;
  fps = lerp(fps, 1 / Math.max(dt, 1e-3), 0.05);
  let move = 0;
  if (running) {
    save.time += dt / DAY_SECONDS;
    if (save.time >= 1) { save.time -= 1; save.day++; }
    move = movePlayer(dt);
    if (focusHeld && weapon.venting <= 0 && weapon.cool <= 0 && weapon.energy >= 8) {
      chargeT = Math.min(1, chargeT + dt / 1.2);
    } else {
      if (chargeT > 0.25 && !focusHeld) weapon.fire(camera, Math.min(chargeT, (weapon.energy - 4) / 26));
      chargeT = 0;
    }
    weapon.charge = chargeT;
    if (!focusHeld && (fireQueued || fireHeld)) weapon.fire(camera, 0);
    fireQueued = false;
    if ((saveT += dt) > 8) { saveT = 0; persist(); }
  }
  camera.position.set(p.pos.x, p.pos.y + 1.7 + (p.ground ? Math.sin(weapon.bob * 2) * clamp(move / 9) * 0.035 : 0), p.pos.z);
  camera.rotation.set(p.pitch + weapon.kick * 0.012, p.yaw, 0);
  const fov = 74 - chargeT * 10 + (move > 7.5 ? 6 : 0);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = lerp(camera.fov, fov, 1 - Math.exp(-dt * 8)); camera.updateProjectionMatrix(); }

  world.update(p.pos.x, p.pos.z, world.chunks.size < 40 ? 24 : 6);
  sky.update(save.time, camera.position, elapsed, running ? dt : 0, 12 / world.radius);
  if ((sunTimer -= dt) < 0) { sunTimer = 0.2; sunVal = sunExposure(); }
  weapon.update(running ? dt : 0, elapsed, camera, world, sunVal, move, look, sky);
  look.x = look.y = 0;
  updateAudio(elapsed, p.pos.y, chargeT);
  if (running) hud(dt);

  renderer.clear();
  renderer.render(scene, camera);
  renderer.clearDepth();
  renderer.render(weapon.scene, weapon.camera);
}
requestAnimationFrame(frame);
if (save.dist > 5) $('start').textContent = 'Fortsetzen';

window.__pr = { p, save, world, weapon, renderer, start, get fps() { return fps; }, get sun() { return sunVal; },
  tp(x, z, yaw = 0, time) { p.pos.set(x, height(x, z), z); p.yaw = yaw; if (time !== undefined) save.time = time; } };
