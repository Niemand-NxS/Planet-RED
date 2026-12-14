// Meteoriteneinschläge, Artefakte, Sonnenminen, Zuchtbeete
import * as THREE from 'three';
import { height } from './regions.js';
import { add } from './base.js';
import { poisNear } from './poi.js';

const RELICS = [[70, 120], [-420, -340], [610, -420], [-90, 760], [1500, -120], [2350, -500], [-200, -1850], [-1850, 420], [350, 2350], [1900, 1800]];
const BONUS = [['cap', 'Akku +60'], ['bag', 'Rucksack +6'], ['speed', 'Lauftempo +3 %']];
export const relicBonus = (save, kind) => (save.artifacts || []).filter((i) => BONUS[i % 3][0] === kind).length;

const rockM = new THREE.MeshStandardMaterial({ color: 0x241c1a, roughness: 0.55, metalness: 0.5, flatShading: true });
const emberM = new THREE.MeshStandardMaterial({ color: 0x3a1a0c, emissive: 0x8a3410, roughness: 0.6, flatShading: true });
const relicM = new THREE.MeshStandardMaterial({ color: 0x2b2830, roughness: 0.25, metalness: 0.8, flatShading: true });
const inlayM = new THREE.MeshStandardMaterial({ color: 0xc9a46a, roughness: 0.3, metalness: 0.9, emissive: 0x3a2408 });

export function createActivities(scene, G) {
  const relics = RELICS.map(([x, z], i) => {
    const g = new THREE.Group(); g.position.set(x, height(x, z), z); scene.add(g);
    add(g, new THREE.CylinderGeometry(0.7, 0.9, 0.35, 7), rockM, 0, 0.15, 0);
    const core = add(g, new THREE.OctahedronGeometry(0.32), relicM, 0, 1.2, 0); core.scale.y = 1.6;
    const ring = add(g, new THREE.TorusGeometry(0.52, 0.035, 6, 32), inlayM, 0, 1.2, 0);
    return { i, x, z, g, core, ring };
  });
  let meteor = null, timer = 100, t = 0;
  const mines = [];

  function startMeteor() {
    const p = G.p.pos, a = Math.random() * 6.28, d = 130 + Math.random() * 200;
    const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    if (poisNear(x, z, 40).length) return;
    const g = new THREE.Group(); scene.add(g);
    add(g, new THREE.IcosahedronGeometry(1.7, 1), emberM, 0, 0, 0);
    meteor = { x, z, y: height(x, z), g, fall: 4, life: 360 };
    g.position.set(x + 140, meteor.y + 260, z - 90);
    G.banner('Meteorit', 'Ein Einschlag in der Nähe'); G.sfx.vent();
  }
  function land() {
    const m = meteor;
    m.g.position.set(m.x, m.y + 0.5, m.z);
    for (let i = 0; i < 16; i++) {
      const a = i * 0.393, r = 3 + (i % 3) * 0.9, x = Math.cos(a) * r, z = Math.sin(a) * r;
      add(m.g, new THREE.IcosahedronGeometry(0.4 + (i % 4) * 0.22, 0), i % 5 ? rockM : emberM, x, height(m.x + x, m.z + z) - m.y - 0.4, z, i, i * 2, 0);
    }
    G.dust(m.x, m.y + 2, m.z, 200, 22); G.sfx.impact(1); G.shake(0.5);
    for (let i = 0; i < 3; i++) { const c = G.eco.add('skitter', m.x + 12 + i * 2, m.z - 8); c.homeX = m.x; c.homeZ = m.z; }
  }

  G.interactions.push(() => {
    const p = G.p.pos;
    const r = relics.find((v) => !G.save.artifacts.includes(v.i) && Math.hypot(v.x - p.x, v.z - p.z) < 2.6);
    if (r) return { label: 'Artefakt bergen', hold: 1.2, run: () => {
      G.save.artifacts.push(r.i); G.upgrades.apply(); G.sfx.read(); G.banner(`Artefakt ${G.save.artifacts.length}/10`, BONUS[r.i % 3][1]); G.persist(); } };
    if (meteor && meteor.fall <= 0 && Math.hypot(meteor.x - p.x, meteor.z - p.z) < 4) return { label: 'Meteorit abbauen', hold: 2.5, run: () => {
      for (const [k, n] of [['kristall', 4], ['schrott', 3], ['schaltkreis', 1]]) { const g = Math.min(n, G.space()); if (g > 0) G.save.inv[k] = (G.save.inv[k] || 0) + g; }
      G.sfx.gather(); G.toast('Meteoritengestein geborgen'); scene.remove(meteor.g); meteor = null; G.persist(); } };
    const bed = G.base.near('beet', p.x, p.z, 3);
    if (bed && bed.picked !== G.save.day) return { label: 'Pilze ernten', hold: 1.2, run: () => {
      const n = Math.min(3, G.space()); if (!n) return G.toast('Rucksack voll');
      bed.picked = G.save.day; G.save.inv.pilz = (G.save.inv.pilz || 0) + n; G.sfx.gather(); G.toast(n + '× Pilz'); G.persist(); } };
    return null;
  });

  return {
    reset() { if (meteor) scene.remove(meteor.g); meteor = null; mines.splice(0).forEach((m) => scene.remove(m.g)); timer = 100; },
    layMine() {
      if (!(G.save.inv.mine > 0)) return G.toast('Keine Sonnenmine: im Rucksack herstellen');
      G.save.inv.mine--;
      const p = G.p, x = p.pos.x - Math.sin(p.yaw) * 2, z = p.pos.z - Math.cos(p.yaw) * 2;
      const g = new THREE.Group(); g.position.set(x, height(x, z), z); scene.add(g);
      add(g, new THREE.CylinderGeometry(0.4, 0.5, 0.18, 10), rockM, 0, 0.1, 0); add(g, new THREE.IcosahedronGeometry(0.16, 1), emberM, 0, 0.26, 0);
      mines.push({ x, z, g, arm: 1.5 }); G.toast('Sonnenmine scharf'); G.sfx.gather();
    },
    marks() {
      const out = [];
      if (meteor) out.push({ x: meteor.x, z: meteor.z, name: 'Meteorit', part: 'meteor' });
      if (G.up.scanner) for (const r of relics) if (!G.save.artifacts.includes(r.i) && Math.hypot(r.x - G.p.pos.x, r.z - G.p.pos.z) < 700) out.push({ x: r.x, z: r.z, name: 'Artefakt', part: 'relic' + r.i });
      return out;
    },
    update(dt) {
      t += dt;
      for (const r of relics) {
        r.g.visible = !G.save.artifacts.includes(r.i);
        r.core.rotation.y = t * 0.6; r.core.position.y = 1.2 + Math.sin(t * 1.3 + r.i) * 0.12; r.ring.position.y = r.core.position.y; r.ring.rotation.set(t * 0.4 + r.i, t * 0.3, 0);
      }
      if (!meteor && (timer -= dt) <= 0) { timer = 240 + Math.random() * 180; startMeteor(); }
      if (meteor) {
        if (meteor.fall > 0) {
          meteor.fall -= dt;
          const k = Math.max(0, meteor.fall / 4);
          meteor.g.position.set(meteor.x + 140 * k, meteor.y + 0.5 + 260 * k, meteor.z - 90 * k);
          meteor.g.rotation.x += dt * 5;
          G.dust(meteor.g.position.x, meteor.g.position.y, meteor.g.position.z, 4, 5);
          if (meteor.fall <= 0) land();
        } else {
          if (Math.random() < dt * 6) G.dust(meteor.x, meteor.y + 1.5, meteor.z, 2, 3);
          if ((meteor.life -= dt) <= 0) { scene.remove(meteor.g); meteor = null; }
        }
      }
      for (let i = mines.length - 1; i >= 0; i--) {
        const m = mines[i];
        if ((m.arm -= dt) > 0 || !G.eco.list.some((c) => !c.dead && Math.hypot(c.x - m.x, c.z - m.z) < 2 + c.scale)) continue;
        for (const c of G.eco.list) if (!c.dead && Math.hypot(c.x - m.x, c.z - m.z) < 6 + c.scale) G.eco.damage(c, 130, true);
        G.dust(m.x, m.g.position.y + 0.5, m.z, 150, 18); G.sfx.impact(1); G.shake(0.3);
        scene.remove(m.g); mines.splice(i, 1);
      }
    },
  };
}
