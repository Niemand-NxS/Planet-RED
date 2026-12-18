// Wächter der drei Antennenteile: Podest mit Teil, Boss-Fähigkeiten, Brutnest mit schlüpfenden Eiern
import * as THREE from 'three';
import { height } from './regions.js';
import { CHAMBER } from './cave.js';

const rnd = (a, b) => a + Math.random() * (b - a);
export const SITES = [
  { part: 'antennenkern', boss: 'koloss', x: -2350, z: 180, label: 'Antennenkern' },
  { part: 'verstaerker', boss: 'brood', x: 2330, z: 2260, label: 'Verstärker' },
  { part: 'phasenplatte', boss: null, x: CHAMBER.x, z: CHAMBER.z, label: 'Phasenplatte' },
];
const M = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.3, ...extra });
const metal = M(0x8d8880, { metalness: 0.7, roughness: 0.4 }), stoneM = M(0x4a4248, { roughness: 0.8, metalness: 0.1 });
const glow = M(0xd9a05a, { emissive: 0xd9822e, emissiveIntensity: 1.3, roughness: 0.3 });

export function partModel(part) {
  const g = new THREE.Group();
  if (part === 'antennenkern') {
    g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 1), glow));
    for (const r of [0.42, 0.55]) { const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.025, 6, 32), metal); t.rotation.set(r * 4, r * 3, 0); g.add(t); }
  } else if (part === 'phasenplatte') {
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.45), metal)); const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.3), glow); s.position.y = 0.04; g.add(s);
  } else {
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.5, 12), metal));
    for (let i = 0; i < 6; i++) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.4, 0.2), glow); f.position.set(Math.cos(i * 1.047) * 0.22, 0, Math.sin(i * 1.047) * 0.22); f.rotation.y = -i * 1.047; g.add(f); }
  }
  return g;
}

export function createBosses(G) {
  const scene = G.scene, S = () => G.save;
  const pedestals = new Map();
  const eggs = [], waves = [], shots = [], pools = [];
  let eggsOn = false, armed = false, bossName = '';
  const eggGeo = new THREE.SphereGeometry(1, 18, 14);
  const ringGeo = new THREE.RingGeometry(0.93, 1, 56); ringGeo.rotateX(-Math.PI / 2);
  const shardGeo = new THREE.OctahedronGeometry(0.28, 0); shardGeo.scale(0.6, 0.6, 2.6);
  const globGeo = new THREE.SphereGeometry(0.4, 12, 10);
  const shardM = M(0xb89870, { emissive: 0x7a4418, emissiveIntensity: 0.8 }), globM = M(0x9a9040, { emissive: 0x3a3a10, emissiveIntensity: 0.6, roughness: 0.3 });
  const poolGeo = new THREE.CircleGeometry(1, 28); poolGeo.rotateX(-Math.PI / 2);
  const poolM = new THREE.MeshBasicMaterial({ color: 0x6a6a22, transparent: true, opacity: 0.55, depthWrite: false });
  const bar = document.getElementById('bossbar'), barN = document.getElementById('bossn'), barF = document.getElementById('bossf');

  function pedestal(site) {
    const g = new THREE.Group(), y = height(site.x, site.z);
    g.position.set(site.x, y, site.z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 0.7, 10), stoneM); base.position.y = 0.35; base.castShadow = true; g.add(base);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.12, 10), metal); top.position.y = 0.76; g.add(top);
    const part = partModel(site.part); part.position.y = 1.5; g.add(part);
    scene.add(g);
    return { g, part, site };
  }

  // ---------- Eier ----------
  function spawnEggs(site) {
    for (let i = 0; i < 30; i++) {
      const a = i * 2.399 + rnd(-0.2, 0.2), d = 8.5 + Math.sqrt(i / 30) * 15 + rnd(-1, 1), x = site.x + Math.cos(a) * d, z = site.z + Math.sin(a) * d, size = rnd(0.45, 0.75);
      const mat = M(0xc2ab8a, { roughness: 0.4, metalness: 0.05, emissive: 0x3a1206, emissiveIntensity: 0.5 });
      const m = new THREE.Mesh(eggGeo, mat); m.scale.set(size, size * 1.35, size); const y = height(x, z) + size * 1.1;
      m.position.set(x, y, z); m.rotation.set(rnd(-0.15, 0.15), rnd(0, 6), rnd(-0.15, 0.15)); m.castShadow = true; scene.add(m);
      eggs.push({ m, mat, x, z, y, r: size * 1.2, hp: 36, t: Infinity, size });
    }
    eggsOn = true; armed = false;
  }
  function clearEggs() { for (const e of eggs) { scene.remove(e.m); e.mat.dispose(); } eggs.length = 0; eggsOn = false; armed = false; }
  function arm() { if (armed) return; armed = true; for (const e of eggs) if (e.t === Infinity) e.t = rnd(6, 55); G.toast('Die Eier beginnen zu zittern'); }
  const larvae = () => G.eco.list.filter((c) => c.id === 'larva' && !c.dead).length;
  function hatch(e) {
    scene.remove(e.m); e.mat.dispose(); eggs.splice(eggs.indexOf(e), 1);
    G.dust(e.x, e.y, e.z, 14, 1.4); G.sfx.creature(0.6);
    const c = G.eco.add('larva', e.x, e.z); c.target = 'player'; c.alert = 25; c.homeX = e.x; c.homeZ = e.z; c.cool = 0.8;
  }
  function brutruf(c) {
    G.toast('Die Brutmutter ruft – die Eier brechen auf!'); G.shake(1); G.sfx.creature(c.scale, true);
    arm();
    const idle = eggs.filter((e) => e.t > 4); idle.sort(() => Math.random() - 0.5);
    for (const e of idle.slice(0, 10)) e.t = rnd(0.6, 3.6);
  }

  // ---------- Fähigkeiten ----------
  function ring(x, z, y, max, speed, dmg) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xc9945a, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(x, y + 0.35, z); scene.add(m); waves.push({ x, z, y, r: 1, max, speed, dmg, hit: false, m, puff: 0 });
  }
  function fire(kind, c, tx, ty, tz, dmg) {
    const ox = c.x, oy = c.y + c.scale * 0.85, oz = c.z, dx = tx - ox, dy = ty - oy, dz = tz - oz, d = Math.hypot(dx, dy, dz) || 1;
    const m = new THREE.Mesh(kind === 'shard' ? shardGeo : globGeo, kind === 'shard' ? shardM : globM); m.position.set(ox, oy, oz); scene.add(m);
    const sp = kind === 'shard' ? 26 : Math.min(30, d * 0.9 + 8), t = d / sp;
    const s = { m, kind, x: ox, y: oy, z: oz, vx: dx / d * sp, vz: dz / d * sp, vy: kind === 'shard' ? dy / d * sp : dy / t * 1 + 0.5 * 14 * t, life: 5, dmg };
    shots.push(s); if (kind === 'shard') m.lookAt(ox + s.vx, oy + s.vy, oz + s.vz);
  }

  function boss(c, dt, p) {
    const S = c.S, dx = p.pos.x - c.x, dz = p.pos.z - c.z, dist = Math.hypot(dx, dz);
    const b = (c.bs ||= { slam: rnd(3, 5), ranged: rnd(4, 7), fire: 0, p1: false, p2: false });
    const aggro = c.target === 'player' && dist < 130;
    if (b.fire > 0) {
      b.fire -= dt; c.rearAmt = Math.min(1, 1 - b.fire / 0.9) ** 0.8;
      if (b.fire <= 0) {
        c.rearAmt = 0; c.lunge = 0.35;
        ring(c.x, c.z, c.y, 12 + c.scale * 1.8, 17, S.dmg * 0.9); G.effects?.ground({ x: c.x + dx / (dist || 1) * c.scale, z: c.z + dz / (dist || 1) * c.scale }, 0.9); G.shake(0.7);
      }
    } else if (c.rearAmt) c.rearAmt = Math.max(0, c.rearAmt - dt * 3);
    if (c.dead) { c.rearAmt = 0; return; }
    if (!aggro) return;
    b.slam -= dt; b.ranged -= dt;
    if (b.slam <= 0 && b.fire <= 0 && dist < 10 + c.scale * 2.2) { b.fire = 0.9; b.slam = rnd(6.5, 9); }
    if (b.ranged <= 0 && b.fire <= 0 && dist > 9 && dist < 80) {
      b.ranged = rnd(5.5, 8);
      const ty = p.pos.y + 1.1;
      if (c.id === 'koloss') for (const a of [-0.2, 0, 0.2]) { const ca = Math.cos(a), sa = Math.sin(a); fire('shard', c, c.x + (dx * ca - dz * sa), ty, c.z + (dx * sa + dz * ca), 14); }
      else if (c.id === 'brood') { fire('glob', c, p.pos.x + p.vx * 0.6, p.pos.y, p.pos.z + p.vz * 0.6, 14); G.toast('Giftspucke!'); }
    }
    if (c.id === 'brood') {
      const f = c.hp / c.maxHp;
      if (f < 0.66 && !b.p1) { b.p1 = true; brutruf(c); }
      if (f < 0.33 && !b.p2) { b.p2 = true; brutruf(c); }
    }
  }

  // ---------- Zeitschritt ----------
  function update(dt) {
    const p = G.p, px = p.pos.x, pz = p.pos.z;
    for (const st of SITES) {
      const d = Math.hypot(px - st.x, pz - st.z);
      const owned = S().parts.includes(st.part);
      if (d < 280 && !owned && !pedestals.has(st.part)) pedestals.set(st.part, pedestal(st));
      if ((d > 360 || owned) && pedestals.has(st.part)) { const pd = pedestals.get(st.part); scene.remove(pd.g); pd.g.traverse((m) => m.geometry?.dispose?.()); pedestals.delete(st.part); }
      const pd = pedestals.get(st.part);
      if (pd) { pd.part.rotation.y += dt * 0.9; pd.part.position.y = 1.5 + Math.sin(performance.now() / 700) * 0.08; }
      if (st.boss === 'brood') {
        const dead = S().bosses.includes('brood');
        if (d < 230 && !dead && !eggsOn) spawnEggs(st);
        if ((d > 330 || dead) && eggsOn) clearEggs();
        if (eggsOn && d < 34) arm();
      }
    }
    // Eier
    const t = performance.now() / 1000;
    for (let i = eggs.length - 1; i >= 0; i--) {
      const e = eggs[i];
      if (armed && e.t !== Infinity) {
        e.t -= dt;
        if (e.t < 2) { const k = 1 - e.t / 2; e.m.rotation.z += Math.sin(t * 40 + i) * 0.03 * k; e.mat.emissiveIntensity = 0.5 + k * 2.2; }
        if (e.t <= 0) { if (larvae() >= 12) e.t = 1.5; else hatch(e); }
      } else e.mat.emissiveIntensity = 0.45 + Math.sin(t * 1.6 + i) * 0.15;
    }
    // Bosse
    let shown = null;
    for (const c of G.eco.list) if (c.S.boss) { boss(c, dt, p); const d = Math.hypot(px - c.x, pz - c.z); if (!c.dead && c.target === 'player' && d < 140) shown = c; }
    if (shown) { if (bossName !== shown.S.name) { bossName = shown.S.name; barN.textContent = bossName; } barF.style.width = (100 * shown.hp / shown.maxHp) + '%'; bar.hidden = false; } else bar.hidden = true;
    // Druckwellen
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i]; w.r += w.speed * dt; w.m.scale.set(w.r, 1, w.r); w.m.material.opacity = 0.8 * (1 - w.r / w.max);
      if ((w.puff -= dt) < 0) { w.puff = 0.05; for (let k = 0; k < 5; k++) { const a = Math.random() * 6.283; G.dust(w.x + Math.cos(a) * w.r, height(w.x + Math.cos(a) * w.r, w.z + Math.sin(a) * w.r) + 0.3, w.z + Math.sin(a) * w.r, 2, 0.8); } }
      if (!w.hit && G.grounded() && Math.abs(Math.hypot(px - w.x, pz - w.z) - w.r) < 2.6) { w.hit = true; G.hurt(w.dmg, w.x, w.z); G.shake(1); }
      if (w.r >= w.max) { scene.remove(w.m); w.m.material.dispose(); waves.splice(i, 1); }
    }
    // Geschosse
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i]; s.life -= dt;
      if (s.kind === 'glob') s.vy -= 14 * dt;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.m.position.set(s.x, s.y, s.z);
      let gone = s.life <= 0;
      if (Math.hypot(px - s.x, pz - s.z) < 1 && Math.abs(p.pos.y + 1 - s.y) < 1.3) { G.hurt(s.dmg, s.x - s.vx, s.z - s.vz); gone = true; }
      else if (s.y < height(s.x, s.z) + 0.15) {
        gone = true; G.dust(s.x, s.y, s.z, 10, 1);
        if (s.kind === 'glob') { const m = new THREE.Mesh(poolGeo, poolM); m.position.set(s.x, height(s.x, s.z) + 0.06, s.z); m.scale.setScalar(2.6); scene.add(m); pools.push({ m, x: s.x, z: s.z, t: 7, hurt: 0 }); }
      }
      if (gone) { scene.remove(s.m); shots.splice(i, 1); }
    }
    for (let i = pools.length - 1; i >= 0; i--) {
      const q = pools[i]; q.t -= dt; q.hurt -= dt;
      if (q.hurt <= 0 && Math.hypot(px - q.x, pz - q.z) < 2.6 && p.pos.y - height(q.x, q.z) < 1.4) { q.hurt = 0.6; G.hurt(5, q.x, q.z); }
      if (q.t <= 0) { scene.remove(q.m); pools.splice(i, 1); } else q.m.material.opacity = 0.55;
    }
  }

  // Schuss auf ein Ei
  function hit(pos, power, last) {
    for (const e of eggs) {
      const a = last || pos, abx = pos.x - a.x, aby = pos.y - a.y, abz = pos.z - a.z, l2 = abx * abx + aby * aby + abz * abz || 1e-6;
      const t = Math.max(0, Math.min(1, ((e.x - a.x) * abx + (e.y - a.y) * aby + (e.z - a.z) * abz) / l2));
      const d = Math.hypot(a.x + abx * t - e.x, a.y + aby * t - e.y, a.z + abz * t - e.z);
      if (d > e.r) continue;
      e.hp -= 14 + power * 75; e.mat.emissiveIntensity = 2;
      if (e.hp <= 0) { scene.remove(e.m); e.mat.dispose(); eggs.splice(eggs.indexOf(e), 1); G.dust(e.x, e.y, e.z, 16, 1.3); G.sfx.gather(); }
      return true;
    }
    return false;
  }

  G.interactions.push(() => {
    const p = G.p.pos;
    for (const [part, pd] of pedestals) {
      if (Math.hypot(pd.g.position.x - p.x, pd.g.position.z - p.z) > 2.8) continue;
      const st = pd.site;
      if (st.boss && !S().bosses.includes(st.boss)) return { label: 'Versiegelt – besiege zuerst den Wächter', run: () => G.toast('Das Teil ist unter dem Griff des Wächters. Besiege ihn.') };
      return { label: `${st.label} bergen`, hold: 1.2, run: () => {
        if (!S().parts.includes(part)) S().parts.push(part);
        G.banner(G.ITEMS[part], `Antennenteil ${S().parts.length}/3`); G.sfx.read(); G.persist();
      } };
    }
    return null;
  });

  return { update, hit, eggs, pedestals, sites: SITES };
}
