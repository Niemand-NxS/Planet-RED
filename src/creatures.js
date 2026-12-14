// Ökosystem: prozedurale Kreaturen mit IK-Beinen, Verhalten, Nester, Jagd, Bosse
import * as THREE from 'three';
import { height, weights } from './regions.js';
import { clamp, lerp, noise } from './noise.js';
import { sfx } from './audio.js';
import { burnt, lumpy } from './skin.js';
import { poisNear } from './poi.js';

export const SPECIES = {
  skitter: { name: 'Sandläufer', hp: 30, speed: 7.5, dmg: 6, reach: 1.6, size: 0.55, legs: 3, color: 0xffdcc8, accent: 0xb08c80, sight: 38, pack: [3, 5], when: 'day', temper: 'hunter', loot: { gewebe: 1, fluessigkeit: 1 } },
  grazer: { name: 'Salzweider', hp: 70, speed: 6, dmg: 8, reach: 2, size: 1.2, legs: 2, color: 0xffe4d6, accent: 0xc09488, sight: 45, pack: [2, 4], when: 'day', temper: 'prey', hump: 1, loot: { gewebe: 3, fluessigkeit: 3 } },
  tank: { name: 'Panzerrücken', hp: 220, speed: 4.2, dmg: 22, reach: 3.2, size: 2, legs: 3, color: 0xe0c0b0, accent: 0x947870, sight: 30, pack: [1, 1], when: 'any', temper: 'territory', armor: 1, loot: { gewebe: 4, panzer: 3, fluessigkeit: 2 } },
  night: { name: 'Schattenpirscher', hp: 80, speed: 9, dmg: 17, reach: 2.2, size: 1.1, legs: 2, color: 0x9a807c, accent: 0x6a5250, sight: 60, pack: [1, 2], when: 'night', temper: 'hunter', stalk: 1, loot: { gewebe: 2, druese: 1, kristall: 1 } },
  worm: { name: 'Grabschlund', hp: 160, speed: 6.5, dmg: 28, reach: 3.5, size: 1.5, color: 0xffc0b0, accent: 0xa86a60, sight: 55, pack: [1, 1], when: 'any', temper: 'burrow', loot: { fluessigkeit: 5, druese: 1, gewebe: 2 } },
  koloss: { name: 'Der Aschenkoloss', hp: 1600, speed: 4.6, dmg: 34, reach: 8, size: 5.5, legs: 3, color: 0xb89890, accent: 0x806660, sight: 90, pack: [1, 1], when: 'any', temper: 'territory', armor: 1, boss: 1, loot: { panzer: 10, kristall: 8, druese: 4, gewebe: 8 } },
  mother: { name: 'Die Dünenmutter', hp: 1300, speed: 8, dmg: 36, reach: 7, size: 4, color: 0xf0a290, accent: 0x7c4a42, sight: 110, pack: [1, 1], when: 'any', temper: 'burrow', boss: 1, loot: { fluessigkeit: 14, kristall: 8, druese: 5 } },
};
export const BOSSES = [{ id: 'koloss', x: -2350, z: 180 }, { id: 'mother', x: 620, z: 980 }];
const NEST_SPOTS = [[190, -170, 'skitter'], [-330, 260, 'tank']];

const geo = {
  ball: lumpy(new THREE.SphereGeometry(1, 28, 20), 0.34, 2.1),
  bone: lumpy(new THREE.CylinderGeometry(0.6, 1, 1, 10, 6), 0.3, 3.5).translate(0, 0.5, 0).rotateX(Math.PI / 2),
  plate: lumpy(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), 0.3, 2.6),
  spike: new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0),
  shard: new THREE.OctahedronGeometry(1),
};
const matCache = new Map();
function mat(color, o = {}) {
  const k = color + JSON.stringify(o);
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.75, flatShading: true, ...o }));
  return matCache.get(k);
}
const UP = new THREE.Vector3(0, 1, 0), tA = new THREE.Vector3(), tB = new THREE.Vector3(), tC = new THREE.Vector3();

class Creature {
  constructor(id, x, z, elite, scene) {
    const S = SPECIES[id];
    Object.assign(this, { id, S, elite, x, z, homeX: x, homeZ: z, yaw: Math.random() * 6.28, state: 'idle', timer: Math.random() * 4, cool: 0, walk: 0, dead: false, deadT: 0, extracted: false, alert: 0, emerge: 0 });
    this.scale = S.size * (elite ? 1.35 : 1);
    this.maxHp = this.hp = S.hp * (elite ? 2.2 : 1);
    this.y = height(x, z);
    this.g = new THREE.Group();
    this.body = new THREE.Group(); this.g.add(this.body);
    this.hits = []; this.legs = [];
    this.build();
    this.g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    scene.add(this.g);
  }
  part(geom, m, x, y, z, sx, sy, sz, parent = this.body) {
    const o = new THREE.Mesh(geom, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); parent.add(o); return o;
  }
  build() {
    const S = this.S, s = this.scale, skin = burnt(S.color), acc = burnt(S.accent, { roughness: 0.75 });
    const eye = mat(0x1a0c04, { emissive: 0xc8752c, emissiveIntensity: 0.9 });
    const crystal = mat(0x2a1a16, { roughness: 0.35, metalness: 0.2 });
    if (S.temper === 'burrow') {
      this.segs = Array.from({ length: 11 }, (_, i) => {
        const g = new THREE.Group(); this.g.add(g);
        const r = s * (0.75 - i * 0.035);
        this.part(geo.ball, i % 2 ? skin : acc, 0, 0, 0, r, r, r, g);
        for (let k = 0; k < 6; k++) { const a = k * 1.047; const sp = this.part(geo.spike, acc, Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85, 0, r * 0.12, r * 0.5, r * 0.12, g); sp.rotation.z = a - Math.PI / 2; }
        return g;
      });
      const head = this.segs[0];
      for (let k = 0; k < 7; k++) { const a = k * 0.898; const t = this.part(geo.spike, mat(0x8c7664), Math.cos(a) * s * 0.5, Math.sin(a) * s * 0.5, s * 0.55, s * 0.11, s * 0.7, s * 0.11, head); t.rotation.set(Math.PI / 2 - Math.sin(a) * 0.45, 0, Math.cos(a) * -0.45); }
      this.core = this.part(geo.ball, burnt(0xff7060, { emissive: 0x3a0804, roughness: 0.3 }), 0, 0, s * 0.62, s * 0.3, s * 0.3, s * 0.2, head);
      this.mound = new THREE.Mesh(geo.plate, mat(0xb08058)); this.mound.scale.set(s * 1.4, s * 0.7, s * 1.4); this.g.parent; 
      return;
    }
    const hip = s * 0.85;
    this.hip = hip;
    this.part(geo.ball, skin, 0, hip, 0, s * 0.55, s * 0.42, s * 0.85);
    this.part(geo.ball, skin, 0, hip + s * 0.05, -s * 0.55, s * 0.45, s * 0.38, s * 0.5);
    const head = this.part(geo.ball, acc, 0, hip + s * 0.1, s * 0.98, s * 0.32, s * 0.26, s * 0.36);
    this.head = head;
    for (const d of [-1, 1]) {
      this.part(geo.ball, eye, d * s * 0.17, hip + s * 0.19, s * 1.24, s * 0.055, s * 0.055, s * 0.055);
      const jaw = this.part(geo.spike, mat(0x8c7664), d * s * 0.17, hip - s * 0.02, s * 1.18, s * 0.07, s * 0.45, s * 0.07); jaw.rotation.set(Math.PI / 2 + 0.2, 0, d * 0.25);
    }
    if (S.armor) {
      for (let i = 0; i < 4; i++) this.part(geo.plate, acc, 0, hip + s * 0.14, s * (0.55 - i * 0.38), s * (0.66 - i * 0.02), s * 0.55, s * 0.34).rotation.x = -0.25;
      for (let i = 0; i < 4; i++) this.part(geo.spike, mat(0x4a3a32), 0, hip + s * 0.62, s * (0.45 - i * 0.36), s * 0.08, s * 0.4, s * 0.08).rotation.x = -0.5;
    }
    if (S.hump) this.part(geo.ball, burnt(0xffd0c4), 0, hip + s * 0.34, -s * 0.2, s * 0.4, s * 0.38, s * 0.5);
    if (S.stalk) for (let i = 0; i < 7; i++) this.part(geo.spike, acc, 0, hip + s * 0.34, s * (0.6 - i * 0.22), s * 0.05, s * (0.55 - i * 0.04), s * 0.05).rotation.x = -1;
    // Schwachpunkt am Hinterleib
    this.core = this.part(geo.ball, burnt(0xff7060, { emissive: 0x3a0804, roughness: 0.3 }), 0, hip + s * 0.1, -s * 1.02, s * 0.24, s * 0.24, s * 0.24);
    if (this.elite || S.boss) for (let i = 0; i < 9; i++) { const c = this.part(geo.shard, crystal, (noise(i, 1) - 0.5) * s * 0.7, hip + s * (0.45 + noise(i, 2) * 0.25), (noise(i, 3) - 0.6) * s, s * 0.08, s * 0.3, s * 0.08); c.rotation.set(noise(i, 4) - 0.5, 0, noise(i, 5) - 0.5); }
    this.hits = [
      { p: [0, hip, -s * 1.02], r: s * 0.34, m: 2.5 },
      { p: [0, hip + s * 0.1, s * 0.98], r: s * 0.38, m: S.armor ? 0.35 : 1.5 },
      { p: [0, hip, 0.1 * s], r: s * 0.7, m: S.armor ? 0.35 : 1 },
      { p: [0, hip, -s * 0.5], r: s * 0.5, m: S.armor ? 0.6 : 1 },
    ];
    const n = S.legs;
    for (let i = 0; i < n; i++) for (const d of [-1, 1]) {
      const z = n === 1 ? 0 : lerp(0.55, -0.6, i / (n - 1)) * s;
      this.legs.push({
        hip: new THREE.Vector3(d * s * 0.42, hip - s * 0.05, z), rest: new THREE.Vector3(d * s * 1.12, 0, z * 1.55),
        phase: (i + (d > 0 ? 1 : 0)) % 2 ? 0.5 : 0,
        a: this.part(geo.bone, acc, 0, 0, 0, s * 0.13, s * 0.13, 1, this.g),
        b: this.part(geo.bone, skin, 0, 0, 0, s * 0.09, s * 0.09, 1, this.g),
        k: this.part(geo.ball, skin, 0, 0, 0, s * 0.13, s * 0.13, s * 0.13, this.g),
      });
    }
  }
  animateLegs(speed, dead) {
    const s = this.scale, L = s * 0.92;
    const cos = Math.cos(this.yaw), sin = Math.sin(this.yaw);
    for (const l of this.legs) {
      const c = (this.walk + l.phase) % 1, stride = clamp(speed / 3) * s * 0.55;
      const swing = c < 0.5 ? lerp(-1, 1, c * 2) : lerp(1, -1, (c - 0.5) * 2);
      const lift = c < 0.5 ? Math.sin(c * 2 * Math.PI) * s * 0.35 * clamp(speed / 2) : 0;
      const fx = l.rest.x, fz = l.rest.z + swing * stride;
      const wx = this.x + fx * cos + fz * sin, wz = this.z - fx * sin + fz * cos;
      const foot = tA.set(fx, clamp(height(wx, wz) - this.y, -s, s) + lift, fz);
      if (dead) foot.set(fx * 0.55, s * 0.5, fz * 0.6);
      const hip = tB.copy(l.hip); if (dead) hip.y = s * 0.3;
      const mid = tC.copy(hip).add(foot).multiplyScalar(0.5);
      const d = hip.distanceTo(foot), h = Math.sqrt(Math.max(0, L * L - (d * d) / 4));
      mid.y += h; mid.x += Math.sign(fx) * h * 0.25;
      l.k.position.copy(mid);
      this.bone(l.a, hip, mid); this.bone(l.b, mid, foot);
    }
  }
  bone(m, a, b) { m.position.copy(a); m.scale.z = a.distanceTo(b); m.lookAt(this.g.localToWorld(b.clone())); }
  // Treffer in Weltkoordinaten
  test(p) {
    if (this.dead) return 0;
    if (this.segs) {
      if (this.emerge < 0.35) return 0;
      for (let i = 0; i < this.segs.length; i++) {
        const q = this.segs[i].position, r = this.scale * (0.85 - i * 0.035);
        if ((p.x - this.x - q.x) ** 2 + (p.y - this.y - q.y) ** 2 + (p.z - this.z - q.z) ** 2 < r * r) return i === 0 ? 2.2 : 0.8;
      }
      return 0;
    }
    const cos = Math.cos(this.yaw), sin = Math.sin(this.yaw), dx = p.x - this.x, dz = p.z - this.z;
    const lx = dx * cos - dz * sin, lz = dx * sin + dz * cos, ly = p.y - this.y;
    for (const h of this.hits) if ((lx - h.p[0]) ** 2 + (ly - h.p[1]) ** 2 + (lz - h.p[2]) ** 2 < h.r * h.r) return h.m;
    return 0;
  }
  dispose(scene) { scene.remove(this.g); }
}

export class Ecosystem {
  constructor(scene, G) {
    this.scene = scene; this.G = G; this.list = []; this.spawnT = 5; this.noises = [];
    this.fx = [];
  }
  noise(x, z, r) { this.noises.push({ x, z, r }); }
  add(id, x, z, elite = false) { const c = new Creature(id, x, z, elite, this.scene); this.list.push(c); return c; }
  clear() { this.list.forEach((c) => c.dispose(this.scene)); this.list = []; }
  spawn(px, pz, night) {
    const G = this.G;
    // Bosse und Nester an festen Orten
    for (const b of BOSSES) if (!G.save.bosses.includes(b.id) && Math.hypot(px - b.x, pz - b.z) < 260 && !this.list.some((c) => c.id === b.id)) this.add(b.id, b.x, b.z);
    for (const [x, z, id] of NEST_SPOTS) if (Math.hypot(px - x, pz - z) < 200 && !this.list.some((c) => c.homeX === x && c.homeZ === z)) {
      for (let i = 0; i < (id === 'skitter' ? 4 : 1); i++) { const c = this.add(id, x + i * 2, z - i * 2); c.homeX = x; c.homeZ = z; c.nest = true; }
    }
    if (this.list.filter((c) => !c.dead).length >= (night ? 9 : 7)) return;
    if (Math.random() > 0.5) return; // die Welt bleibt meist leer
    const a = Math.random() * 6.28, d = 100 + Math.random() * 90, x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
    if (Math.hypot(x, z) < 110) return;
    const w = weights(x, z), r = w.indexOf(Math.max(...w));
    const table = [['worm', 'skitter', 'skitter', 'grazer'], ['tank', 'skitter', 'skitter'], ['grazer', 'tank', 'skitter'], ['tank', 'worm', 'skitter'], ['grazer', 'grazer', 'worm'], ['grazer', 'tank', 'skitter']][r];
    let id = table[Math.floor(Math.random() * table.length)];
    if (night && Math.random() < 0.55) id = 'night';
    if (SPECIES[id].when === 'day' && night) return;
    const [lo, hi] = SPECIES[id].pack, n = lo + Math.floor(Math.random() * (hi - lo + 1));
    const elite = Math.random() < (r === 3 ? 0.14 : 0.05);
    for (let i = 0; i < n; i++) this.add(id, x + Math.random() * 8 - 4, z + Math.random() * 8 - 4, elite && i === 0);
  }
  // Geschoss-Treffer
  hit(p, power) {
    for (const c of this.list) {
      const m = c.test(p);
      if (!m) continue;
      const dmg = (14 + power * 75) * m * (c.id === 'night' && power > 0.5 ? 1.6 : 1) * (this.G.up.weapon ? 1 + this.G.up.weapon * 0.25 : 1);
      this.damage(c, dmg, true);
      return m >= 1.5 ? 2 : 1;
    }
    return 0;
  }
  damage(c, dmg, byPlayer) {
    if (c.dead) return;
    c.hp -= dmg; c.alert = 12;
    if (byPlayer && c.S.temper !== 'prey') c.target = 'player';
    if (byPlayer && c.S.temper === 'prey') c.state = 'flee';
    if (c.hp <= 0) {
      c.dead = true; c.hp = 0; sfx.creature(c.scale, true);
      if (byPlayer) { this.G.stats.kills++; this.G.onKill?.(c); if (c.S.boss) { this.G.save.bosses.push(c.id); this.G.banner(c.S.name, 'Bezwungen'); this.G.stats.bosses++; } }
    }
  }
  nearestCorpse(x, z) {
    let best = null, bd = 1e9;
    for (const c of this.list) if (c.dead && !c.extracted) { const d = Math.hypot(c.x - x, c.z - z) - c.scale * 1.4; if (d < 2.5 && d < bd) { bd = d; best = c; } }
    return best;
  }
  update(dt, pp, night, playerNoise, storm) {
    const G = this.G;
    if ((this.spawnT -= dt) < 0) { this.spawnT = 4; this.spawn(pp.x, pp.z, night); }
    const safe = G.safeCave?.();
    if (playerNoise && !safe) this.noise(pp.x, pp.z, playerNoise);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i], S = c.S;
      const dx = pp.x - c.x, dz = pp.z - c.z, dist = Math.hypot(dx, dz);
      if (c.dead) c.deadT += dt;
      if (dist > (S.boss || c.job ? 420 : 300) || c.deadT > 180) { c.dispose(this.scene); this.list.splice(i, 1); continue; }
      c.alert -= dt; c.cool -= dt; c.timer -= dt;
      for (const n of this.noises) if (!c.dead && S.temper !== 'prey' && Math.hypot(c.x - n.x, c.z - n.z) < n.r * (S.temper === 'burrow' ? 1.5 : 1)) { c.alert = Math.max(c.alert, 6); c.target = 'player'; }
      let tx = null, tz = null, speed = 0;
      if (safe && c.target === 'player') { c.target = null; c.alert = 0; }
      if (!c.dead) {
        const sight = safe ? 0 : S.sight * (night && S.when !== 'night' ? 0.6 : 1) * (storm ? 0.5 : 1) * (night && S.stalk ? 1.3 : 1);
        if (S.temper === 'prey') {
          const threat = this.list.find((o) => o !== c && !o.dead && o.S.temper === 'hunter' && Math.hypot(o.x - c.x, o.z - c.z) < 25);
          if (dist < 14 || c.state === 'flee' || threat) {
            const fx = threat ? threat.x : pp.x, fz = threat ? threat.z : pp.z;
            tx = c.x * 2 - fx; tz = c.z * 2 - fz; speed = S.speed;
            if (dist > 70 && !threat) c.state = 'idle';
          }
        } else {
          const home = Math.hypot(pp.x - c.homeX, pp.z - c.homeZ);
          if (!safe && dist < sight && (S.temper !== 'territory' || home < sight * 1.4)) { c.target = 'player'; c.alert = 6; }
          if (c.alert <= 0) c.target = null;
          // Jäger reißen Beute
          if (!c.target && S.temper === 'hunter') c.target = this.list.find((o) => !o.dead && o.S.temper === 'prey' && Math.hypot(o.x - c.x, o.z - c.z) < 45) || null;
          if (c.target === 'player' || (c.target && !c.target.dead)) {
            const P = c.target === 'player';
            tx = P ? pp.x : c.target.x; tz = P ? pp.z : c.target.z; speed = S.speed;
            const d = Math.hypot(tx - c.x, tz - c.z);
            if (S.stalk && P && d > 9 && d < 30) { speed = S.speed * 0.35; }
            if (S.temper === 'territory' && Math.hypot(c.x - c.homeX, c.z - c.homeZ) > 60 + c.scale * 6) { tx = c.homeX; tz = c.homeZ; c.target = null; c.alert = 0; }
            else if (d < S.reach + c.scale * 0.5) {
              speed = 0;
              if (c.cool <= 0 && (!c.segs || c.emerge > 0.7)) {
                c.cool = S.boss ? 2.6 : 1.3; c.lunge = 0.35; sfx.creature(c.scale);
                if (P) { if (Math.abs(pp.y - c.y) < c.scale * 2 + 1) G.hurt(S.dmg * (c.elite ? 1.4 : 1), c.x, c.z); }
                else this.damage(c.target, S.dmg * 3, false);
              }
              // Bosse: Bodenwelle, der man durch Springen ausweicht
              if (S.boss && P && c.cool <= 0.02 && G.grounded()) G.hurt(10, c.x, c.z);
            }
          }
        }
        if (tx === null) {
          if (c.timer < 0) { c.timer = 3 + Math.random() * 6; c.wx = c.homeX + Math.random() * 40 - 20; c.wz = c.homeZ + Math.random() * 40 - 20; c.moving = Math.random() < 0.6; }
          if (c.moving && c.wx !== undefined && Math.hypot(c.wx - c.x, c.wz - c.z) > 2) { tx = c.wx; tz = c.wz; speed = S.speed * 0.25; }
        }
        if (Math.random() < dt * 0.04) sfx.creature(c.scale, false, clamp(1 - dist / 160) * 0.6);
        if (speed > 0) {
          let diff = Math.atan2(tx - c.x, tz - c.z) - c.yaw;
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          c.yaw += clamp(diff, -dt * 4, dt * 4);
          const nx = c.x + Math.sin(c.yaw) * speed * dt, nz = c.z + Math.cos(c.yaw) * speed * dt;
          if (c.segs || height(nx, nz) - c.y < speed * dt * 1.5 + 0.05) { c.x = nx; c.z = nz; } else c.yaw += dt * 3;
          c.walk = (c.walk + (speed * dt) / (c.scale * 1.9)) % 1;
        } else if (tx !== null) {
          let diff = Math.atan2(tx - c.x, tz - c.z) - c.yaw; diff = Math.atan2(Math.sin(diff), Math.cos(diff)); c.yaw += clamp(diff, -dt * 5, dt * 5);
        }
      }
      if (!c.dead) this.collide(c);
      c.y = height(c.x, c.z);
      c.g.position.set(c.x, c.y, c.z);
      if (c.segs) this.animateWorm(c, dt, dist, speed);
      else {
        c.g.rotation.y = c.yaw;
        c.lunge = Math.max(0, (c.lunge || 0) - dt);
        c.body.position.z = Math.sin((c.lunge / 0.35) * Math.PI) * c.scale * 0.5;
        c.body.position.y = c.dead ? -Math.min(c.deadT * 2, 1) * c.scale * 0.6 : Math.sin(c.walk * 12.56) * 0.04 * c.scale;
        c.body.rotation.z = c.dead ? Math.min(c.deadT * 2, 1) * 0.35 : 0;
        c.g.updateMatrixWorld();
        if (dist < 110) c.animateLegs(speed, c.dead);
      }
      if (c.core) c.core.visible = !c.extracted;
    }
    this.noises.length = 0;
  }
  // Felsen, Wände und Bauten blockieren; sichere Höhlen bleiben komplett verschlossen
  collide(c) {
    const push = (x, z, min) => {
      const dx = c.x - x, dz = c.z - z, d = Math.hypot(dx, dz);
      if (d < min && d > 1e-4) { c.x = x + (dx / d) * min; c.z = z + (dz / d) * min; c.yaw += (dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw) > 0 ? 1 : -1) * 0.06; }
    };
    if (!c.segs) for (const o of this.G.world.near(c.x, c.z)) if (o.r < 8) push(o.x, o.z, o.r + Math.min(c.scale * 0.6, 2.2));
    for (const q of poisNear(c.x, c.z, 24)) if (q.type === 'hoehle') push(q.x, q.z, 13 + c.scale * 0.8);
  }
  animateWorm(c, dt, dist, speed) {
    const s = c.scale, up = !c.dead && c.target && dist < c.S.reach + s * 3;
    c.emerge = c.dead ? 0.5 : clamp(c.emerge + (up ? dt * 1.6 : -dt * 0.7));
    c.clock = (c.clock || 0) + dt;
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    c.segs.forEach((g, i) => {
      const t = i / 10;
      if (c.dead) g.position.set(-fx * i * s * 0.62, height(c.x - fx * i * s * 0.62, c.z - fz * i * s * 0.62) - c.y + s * 0.3, -fz * i * s * 0.62);
      else {
        const e = c.emerge;
        const arc = Math.sin(clamp(1 - t * 0.9) * 1.9) * s * 4 * e;
        const hump = (1 - e) * (Math.sin(c.clock * 6 - i * 0.9) * s * 0.55 - s * 0.75);
        g.position.set(-fx * i * s * 0.55 * (1 - e * 0.5) + Math.sin(c.clock * 2 + i * 0.5) * s * 0.12, arc + hump - e * t * s, -fz * i * s * 0.55 * (1 - e * 0.5));
      }
      g.rotation.set(c.dead ? 0 : c.emerge * 0.5 * (1 - t), c.yaw, 0, 'YXZ');
    });
    if (!c.dead && speed > 0 && c.emerge < 0.5 && dist < 130 && Math.random() < dt * 25) this.G.dust(c.x, c.y + 0.3, c.z, 3, 3);
  }
}
