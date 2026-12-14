// Gebaute Strukturen (Weltzustand)
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { height } from './regions.js';

const M = (color, metalness = 0.3, roughness = 0.65, extra) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
export const mats = { hull: M(0xc2b8a6), dark: M(0x2b292b, 0.6, 0.5), orange: M(0xa9502a, 0.15, 0.7), cell: M(0x1c2740, 0.8, 0.2),
  cloth: M(0x6d6254, 0, 0.95, { side: THREE.DoubleSide }), lamp: M(0x3a1c08, 0, 0.4, { emissive: 0xd8823a, emissiveIntensity: 1.4 }) };
export const add = (p, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; p.add(m); return m;
};
export const box = (w, h, d) => new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.15);
export const cyl = (a, b, h, s = 16) => new THREE.CylinderGeometry(a, b, h, s);

export const BUILDINGS = {
  lager: { name: 'Lager', r: 1.6, make(g) {
    add(g, new THREE.CylinderGeometry(1.5, 1.5, 3, 20, 1, true, -Math.PI / 2, Math.PI), mats.cloth, 0, 0, 0, -Math.PI / 2);
    for (const z of [-1.5, 0, 1.5]) add(g, new THREE.TorusGeometry(1.52, 0.05, 6, 24, Math.PI), mats.dark, 0, 0, z);
    add(g, box(1, 0.18, 2.2), mats.orange, 0, 0.12, -0.2);
    add(g, cyl(0.35, 0.45, 0.25), mats.dark, 0, 0.12, 2.6);
    add(g, new THREE.IcosahedronGeometry(0.2, 1), mats.lamp, 0, 0.36, 2.6);
    const l = new THREE.PointLight(0xffa255, 14, 16, 1.7); l.position.set(0, 1, 2.6); g.add(l);
  } },
};

export function createBase(scene, G) {
  const built = [];
  function spawn(s) {
    const g = new THREE.Group();
    BUILDINGS[s.t].make(g, s);
    g.position.set(s.x, height(s.x, s.z), s.z); g.rotation.y = s.yaw; scene.add(g);
    built.push({ s, g });
  }
  const api = {
    built,
    load() { built.splice(0).forEach((b) => scene.remove(b.g)); G.save.structures.forEach(spawn); },
    near(type, x, z, r) { return built.find((b) => b.s.t === type && Math.hypot(b.s.x - x, b.s.z - z) < r)?.s; },
    place(type) {
      const d = BUILDINGS[type].r + 2.5, p = G.p;
      const x = p.pos.x - Math.sin(p.yaw) * d, z = p.pos.z - Math.cos(p.yaw) * d;
      const h = height(x, z);
      if (Math.abs(height(x + 2, z) - h) > 1.3 || Math.abs(height(x, z + 2) - h) > 1.3) { G.toast('Untergrund zu steil'); return false; }
      if (built.some((b) => Math.hypot(b.s.x - x, b.s.z - z) < BUILDINGS[type].r + BUILDINGS[b.s.t].r)) { G.toast('Kein Platz'); return false; }
      const s = { t: type, x, z, yaw: p.yaw };
      G.save.structures.push(s); spawn(s); G.sfx.gather(); G.toast(BUILDINGS[type].name + ' errichtet');
      return true;
    },
    colliders() { return built.filter((b) => b.s.t !== 'lager').map((b) => ({ x: b.s.x, z: b.s.z, r: BUILDINGS[b.s.t].r * 0.8, top: height(b.s.x, b.s.z) + 2.5 })); },
  };
  return api;
}
