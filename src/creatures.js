// Ökosystem: prozedurale Kreaturen mit IK-Beinen, Verhalten, Nester, Jagd, Bosse
import * as THREE from 'three';
import { height, weights } from './regions.js';
import { clamp, lerp, noise, smooth } from './noise.js';
import { sfx } from './audio.js';
import { Rig, template } from './rig.js';
import { poisNear } from './poi.js';

export const SPECIES = {
  skitter: { name: 'Sandläufer', hp: 30, speed: 7.5, dmg: 6, reach: 1.6, size: 0.55, legs: 3, color: 0xffdcc8, accent: 0xb08c80, sight: 38, pack: [3, 5], when: 'day', temper: 'hunter', loot: { gewebe: 1, fluessigkeit: 1 } },
  grazer: { name: 'Salzweider', hp: 70, speed: 6, dmg: 8, reach: 2, size: 1.2, legs: 2, color: 0xffe4d6, accent: 0xc09488, sight: 45, pack: [2, 4], when: 'day', temper: 'prey', hump: 1, loot: { gewebe: 3, fluessigkeit: 3 } },
  tank: { name: 'Panzerrücken', hp: 220, speed: 4.2, dmg: 22, reach: 3.2, size: 2, legs: 3, color: 0xe0c0b0, accent: 0x947870, sight: 30, pack: [1, 1], when: 'any', temper: 'territory', armor: 1, loot: { gewebe: 4, panzer: 3, fluessigkeit: 2 } },
  night: { name: 'Schattenpirscher', hp: 80, speed: 9, dmg: 17, reach: 2.2, size: 1.1, legs: 2, color: 0x9a807c, accent: 0x6a5250, sight: 60, pack: [1, 2], when: 'night', temper: 'hunter', stalk: 1, loot: { gewebe: 2, druese: 1, kristall: 1 } },
  worm: { name: 'Grabschlund', hp: 160, speed: 6.5, dmg: 28, reach: 3.5, size: 1.5, color: 0xffc0b0, accent: 0xa86a60, sight: 55, pack: [1, 1], when: 'any', temper: 'burrow', loot: { fluessigkeit: 5, druese: 1, gewebe: 2 } },
  koloss: { name: 'Der Aschenkoloss', hp: 1600, speed: 4.6, dmg: 34, reach: 8, size: 5.5, legs: 3, color: 0xb89890, accent: 0x806660, sight: 90, pack: [1, 1], when: 'any', temper: 'territory', armor: 1, boss: 1, loot: { panzer: 10, kristall: 8, druese: 4, gewebe: 8 } },
  mother: { name: 'Die Dünenmutter', hp: 1300, speed: 8, dmg: 36, reach: 7, size: 4, color: 0xf0a290, accent: 0x7c4a42, sight: 110, pack: [1, 1], when: 'any', temper: 'burrow', boss: 1, loot: { fluessigkeit: 14, kristall: 8, druese: 5 } },
  brood: { name: 'Die Brutmutter', hp: 1500, speed: 5.8, dmg: 30, reach: 6, size: 4.2, legs: 3, color: 0xc79a82, accent: 0x7a3a30, sight: 120, pack: [1, 1], when: 'any', temper: 'territory', armor: 1, boss: 1, loot: { fluessigkeit: 10, kristall: 6, druese: 6, gewebe: 8 } },
  larva: { name: 'Brutling', hp: 26, speed: 8.5, dmg: 7, reach: 1.4, size: 0.55, legs: 3, color: 0xd9b8a0, accent: 0x8a5a4a, sight: 90, pack: [1, 1], when: 'any', temper: 'hunter', loot: { gewebe: 1 } },
};
export const BOSSES = [{ id: 'koloss', x: -2350, z: 180 }, { id: 'mother', x: 620, z: 980 }, { id: 'brood', x: 2330, z: 2260 }];
const NEST_SPOTS = [[190, -170, 'skitter'], [-330, 260, 'tank']];

export const warm = (G, i = 0) => { const ids = Object.keys(SPECIES); if (i < ids.length) setTimeout(() => { template(ids[i], SPECIES[ids[i]]); warm(G, i + 1); }, 60); };

class Creature {
  constructor(id, x, z, elite, scene, G) {
    const S = SPECIES[id];
    Object.assign(this, { id, S, elite, x, z, homeX: x, homeZ: z, yaw: Math.random() * 6.28, state: 'idle', timer: Math.random() * 4, cool: 0, walk: 0, dead: false, deadT: 0, extracted: false, alert: 0, emerge: 0, wind: 0, lunge: 0, flinch: 0, side: Math.random() < 0.5 ? -1 : 1 });
    this.worm = S.temper === 'burrow';
    this.scale = S.size * (elite ? 1.35 : 1);
    this.maxHp = this.hp = S.hp * (elite ? 2.2 : 1);
    this.y = height(x, z);
    this.g = new THREE.Group();
    this.rig = new Rig(template(id, S), this, G);
    this.core = this.rig.core;
    this.rig.init(this);
    scene.add(this.g);
  }
  // Treffer in Weltkoordinaten (last = vorheriger Punkt des Geschosses)
  test(p, last) { return this.rig.test(this, p, last); }
  dispose(scene) { scene.remove(this.g); this.rig.dispose(); }
}

export class Ecosystem {
  constructor(scene, G) {
    this.scene = scene; this.G = G; this.list = []; this.spawnT = 5; this.noises = [];
    this.fx = [];
  }
  noise(x, z, r) { this.noises.push({ x, z, r }); }
  add(id, x, z, elite = false) { const c = new Creature(id, x, z, elite, this.scene, this.G); this.list.push(c); return c; }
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
  hit(p, power, last) {
    for (const c of this.list) {
      const m = c.test(p, last);
      if (!m) continue;
      const dmg = (14 + power * 75) * m * (c.id === 'night' && power > 0.5 ? 1.6 : 1) * (this.G.up.weapon ? 1 + this.G.up.weapon * 0.25 : 1);
      this.damage(c, dmg, true);
      return m >= 1.5 ? 2 : 1;
    }
    return 0;
  }
  damage(c, dmg, byPlayer) {
    if (c.dead) return;
    c.hp -= dmg; c.alert = 12; c.flinch = 1;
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
    if ((this.spawnT -= dt) < 0) { this.spawnT = 4; if (!G.cave?.active) this.spawn(pp.x, pp.z, night); }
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
        const sight = safe || (G.cave?.active && !G.cave.los(c.x, c.z, pp.x, pp.z)) ? 0 : S.sight * (night && S.when !== 'night' ? 0.6 : 1) * (storm ? 0.5 : 1) * (night && S.stalk ? 1.3 : 1);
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
              if (c.wind > 0) {
                c.wind -= dt;
                if (c.wind <= 0) {
                  c.wind = 0; c.lunge = 0.35; sfx.creature(c.scale);
                  if (P) { if (Math.abs(pp.y - c.y) < c.scale * 2 + 1) G.hurt(S.dmg * (c.elite ? 1.4 : 1), c.x, c.z); }
                  else this.damage(c.target, S.dmg * 3, false);
                }
              } else if (c.cool <= 0 && (!c.worm || c.emerge > 0.7)) { c.wind = S.boss ? 0.5 : 0.26; c.cool = S.boss ? 2.6 : 1.3; }
              // Bosse: Bodenwelle, der man durch Springen ausweicht
              if (S.boss && P && c.cool <= 0.02 && G.grounded()) G.hurt(10, c.x, c.z);
            } else c.wind = 0;
          }
        }
        if (tx === null) {
          if (c.timer < 0) { c.timer = 3 + Math.random() * 6; c.wx = c.homeX + Math.random() * 40 - 20; c.wz = c.homeZ + Math.random() * 40 - 20; c.moving = Math.random() < 0.6; }
          if (c.moving && c.wx !== undefined && Math.hypot(c.wx - c.x, c.wz - c.z) > 2) { tx = c.wx; tz = c.wz; speed = S.speed * 0.25; }
        }
        if (Math.random() < dt * 0.04) sfx.creature(c.scale, false, clamp(1 - dist / 160) * 0.6);
        if (c.worm) speed *= clamp(1 - c.emerge * 1.6, 0, 1);            // aufgerichtet bleibt er stehen
        if (speed > 0) {
          let diff = Math.atan2(tx - c.x, tz - c.z) - c.yaw;
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          c.yaw += clamp(diff, -dt * 4, dt * 4);
          const nx = c.x + Math.sin(c.yaw) * speed * dt, nz = c.z + Math.cos(c.yaw) * speed * dt;
          if (c.worm || height(nx, nz) - c.y < speed * dt * 1.5 + 0.05) { c.x = nx; c.z = nz; } else c.yaw += dt * 3;
          if (G.cave?.active) G.cave.push(c, 0.45 + c.scale * 0.3);
          c.walk = (c.walk + (speed * dt) / (c.scale * 1.9)) % 1;
        } else if (tx !== null) {
          let diff = Math.atan2(tx - c.x, tz - c.z) - c.yaw; diff = Math.atan2(Math.sin(diff), Math.cos(diff)); c.yaw += clamp(diff, -dt * 5, dt * 5);
        }
      }
      if (!c.dead) this.collide(c);
      c.y = height(c.x, c.z);
      c.g.position.set(c.x, c.y, c.z);
      c.flinch = Math.max(0, c.flinch - dt * 4); c.lunge = Math.max(0, c.lunge - dt);
      if (c.worm) this.animateWorm(c, dt, dist, speed);
      else { c.g.rotation.y = c.yaw; if (dist < 200) c.rig.update(c, dt, c.dead ? 0 : speed, pp); }
      if (c.core) c.core.visible = !c.extracted;
    }
    this.separate(dt, pp);
    this.noises.length = 0;
  }
  // Gegner laufen nicht ineinander: Körper schieben sich auseinander (schwere weichen weniger), Leichen blockieren ebenfalls
  separate(dt, pp) {
    const L = this.list.filter((c) => !c.worm && Math.hypot(c.x - pp.x, c.z - pp.z) < 90);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j];
      if (a.dead && b.dead) continue;
      const min = (a.scale + b.scale) * 0.62, dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 1e-3, nx = d2 > 1e-6 ? dx / d : Math.cos(i), nz = d2 > 1e-6 ? dz / d : Math.sin(i), o = Math.min(min - d, 1.5);
      const wa = a.dead ? 0 : 1 / (a.scale * a.scale + 0.2), wb = b.dead ? 0 : 1 / (b.scale * b.scale + 0.2), w = wa + wb || 1;
      const k = Math.min(1, dt * 12 + 0.25);
      a.x -= nx * o * (wa / w) * k; a.z -= nz * o * (wa / w) * k; b.x += nx * o * (wb / w) * k; b.z += nz * o * (wb / w) * k;
    }
  }
  // Felsen, Wände und Bauten blockieren; sichere Höhlen bleiben komplett verschlossen
  collide(c) {
    const push = (x, z, min) => {
      const dx = c.x - x, dz = c.z - z, d = Math.hypot(dx, dz);
      if (d < min && d > 1e-4) { c.x = x + (dx / d) * min; c.z = z + (dz / d) * min; c.yaw += (dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw) > 0 ? 1 : -1) * 0.06; }
    };
    if (!c.worm) for (const o of this.G.world.near(c.x, c.z)) if (o.r < 8) push(o.x, o.z, o.r + Math.min(c.scale * 0.6, 2.2));
    for (const q of poisNear(c.x, c.z, 24)) if (q.type === 'hoehle') push(q.x, q.z, 13 + c.scale * 0.8);
  }
  animateWorm(c, dt, dist, speed) {
    const s = c.scale, N = 11, seg = s * 0.55;
    const up = !c.dead && c.target && dist < c.S.reach + s * 3;
    c.emerge = c.dead ? lerp(c.emerge, 0.3, 1 - Math.exp(-dt * 1.5)) : clamp(c.emerge + (up ? dt * 1.4 : -dt * 0.6));
    const E = smooth(0, 1, c.emerge);
    c.clock = (c.clock || 0) + dt;
    c.ph = (c.ph || 0) + dt * 0.5 + speed * dt / s * 1.5;                // Wellenphase wandert mit der Strecke
    if (c.dead) c.dk = Math.min(1, (c.dk || 0) + dt / 2.4);
    const dk = c.dk || 0;
    // Maul: offen beim Ausholen/Zuschnappen, leicht offen beim Aufrichten
    const mTarget = c.dead ? 0.15 : c.wind > 0 || c.lunge > 0 ? 1 : E * 0.3 + (c.target ? 0.1 : 0);
    c.mawOpen = lerp(c.mawOpen || 0, mTarget, 1 - Math.exp(-dt * (mTarget > (c.mawOpen || 0) ? 14 : 5)));
    // Spur des Kopfes: der Körper folgt dem Weg, den der Kopf genommen hat
    const tr = c.trail ||= [];
    if (tr.length && Math.hypot(c.x - tr[0].x, c.z - tr[0].z) > seg * 6) tr.length = 0;
    if (!tr.length || Math.hypot(c.x - tr[0].x, c.z - tr[0].z) > seg * 0.3) { tr.unshift({ x: c.x, z: c.z }); if (tr.length > 48) tr.pop(); }
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), P = c.pts ||= Array.from({ length: N }, () => new THREE.Vector3());
    const at = (d, out) => {            // Punkt in Entfernung d hinter dem Kopf auf der Spur
      let px = c.x, pz = c.z, rem = d;
      for (let k = 0; k < tr.length; k++) {
        const q = tr[k], l = Math.hypot(q.x - px, q.z - pz);
        if (l >= rem && l > 1e-6) { out.x = px + (q.x - px) * rem / l; out.z = pz + (q.z - pz) * rem / l; return; }
        rem -= l; px = q.x; pz = q.z;
      }
      const dx = tr.length > 1 ? px - tr[tr.length - 2].x : -fx, dz = tr.length > 1 ? pz - tr[tr.length - 2].z : -fz, dl = Math.hypot(dx, dz) || 1;
      out.x = px + dx / dl * rem; out.z = pz + dz / dl * rem;
    };
    const q = this._q ||= { x: 0, z: 0 }, px = -fz, pz = fx;            // Querrichtung
    const wind = c.wind > 0 ? 1 - c.wind / (c.S.boss ? 0.5 : 0.26) : 0;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), g = P[i];
      at(i * seg * (1 - E * 0.45), q);
      // Lebendpose
      const slither = Math.sin(c.ph * 2 - i * 0.8) * s * 0.2 * (1 - E) + Math.sin(c.clock * 1.1 + i * 0.4) * s * 0.12 * E * (1 - t * 0.5);
      let ax = q.x - c.x + px * slither, az = q.z - c.z + pz * slither;
      const arc = Math.sin(clamp(1 - t * 0.9) * 1.9) * s * 4 * E * (1 + wind * 0.25 - Math.sin(Math.PI * (c.lunge > 0 ? 1 - c.lunge / 0.35 : 0)) * 0.2);
      const hump = (1 - E) * (Math.sin(c.ph * 2 - i * 0.9) * s * 0.45 - s * 0.7);
      let ay = height(c.x + ax, c.z + az) - c.y + arc + hump - E * t * s + Math.sin(c.clock * 1.7 - i * 0.5) * s * 0.06 * E;
      if (c.lunge > 0) { const k = Math.sin(Math.PI * (1 - c.lunge / 0.35)) * s * 1.6 * (1 - t); ax += fx * k; az += fz * k; }
      if (dk > 0) {
        // Sterben: kurzes Zucken, dann sackt der Körper von oben her auf den Boden
        const th = Math.max(0, 1 - dk / 0.55) * Math.sin(c.clock * 13 - i * 0.9) * s * 0.35;
        const kk = smooth(0, 1, clamp(dk * 1.3 - t * 0.25 - 0.12));
        const dx = -fx * i * s * 0.6 + px * Math.sin(i * 0.8 + 1) * s * 0.35 * kk, dz = -fz * i * s * 0.6 + pz * Math.sin(i * 0.8 + 1) * s * 0.35 * kk;
        const dy = height(c.x + dx, c.z + dz) - c.y + s * (0.52 - i * 0.025);
        ax = lerp(ax, dx, kk) + px * th; az = lerp(az, dz, kk) + pz * th; ay = lerp(ay, dy, kk);
      }
      g.set(ax, ay, az);
    }
    c.g.rotation.y = 0;
    if (dist < 220) c.rig.setWorm(c, P);
    if (!c.dead && speed > 0 && c.emerge < 0.5 && dist < 130 && Math.random() < dt * 25) this.G.dust(c.x, c.y + 0.3, c.z, 3, 3);
  }
}
