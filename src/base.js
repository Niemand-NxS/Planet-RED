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
  generator: { name: 'Solargenerator', r: 1.8, cost: { schrott: 5, schaltkreis: 2, kristall: 1 }, info: 'Speichert Sonnenstrom, lädt die Waffe auch nachts. Versorgt Geschütz und Antenne.', make(g) {
    add(g, box(1.4, 0.9, 1), mats.hull, 0, 0.45, 0); add(g, box(1.45, 0.14, 1.05), mats.orange, 0, 0.75, 0);
    add(g, cyl(0.07, 0.09, 1.6), mats.dark, 0, 1.6, 0);
    for (const s of [-1, 1]) add(g, box(1.6, 0.06, 1.1), mats.cell, s * 0.86, 2.35, 0, -0.5, 0, s * 0.06);
  } },
  lagerkiste: { name: 'Ressourcenlager', r: 1.2, cost: { schrott: 4 }, info: 'Lagert Vorräte außerhalb des Rucksacks.', make(g) {
    for (const [x, y] of [[-0.55, 0.35], [0.55, 0.35], [0, 1.02]]) { add(g, box(1, 0.66, 0.8), mats.hull, x, y, 0); add(g, box(1.03, 0.1, 0.83), mats.dark, x, y + 0.1, 0); }
  } },
  schlafmodul: { name: 'Schlafmodul', r: 2.2, cost: { schrott: 6, panzer: 4 }, info: 'Geschlossener Schutzraum gegen Wetter. Rücksetzpunkt.', make(g) {
    add(g, cyl(1.3, 1.3, 2.8, 14), mats.hull, 0, 1.2, 0, 0, 0, Math.PI / 2);
    for (const x of [-1.1, 0, 1.1]) add(g, new THREE.TorusGeometry(1.32, 0.08, 6, 24), mats.dark, x, 1.2, 0, 0, Math.PI / 2);
    add(g, box(0.9, 1.5, 0.15), mats.dark, 0, 0.85, 1.28); add(g, box(0.5, 0.1, 0.06), mats.lamp, 0, 1.75, 1.33);
  } },
  werkbank: { name: 'Werkbank', r: 1.3, cost: { schrott: 5, schaltkreis: 1 }, info: 'Verbesserungen auch fern der Kapsel.', make(g) {
    add(g, box(2, 0.12, 0.9), mats.hull, 0, 0.95, 0);
    for (const x of [-0.85, 0.85]) add(g, box(0.14, 0.95, 0.8), mats.dark, x, 0.47, 0);
    add(g, box(0.5, 0.3, 0.3), mats.orange, -0.5, 1.16, 0); add(g, cyl(0.04, 0.04, 0.9), mats.dark, 0.7, 1.4, -0.2, 0, 0, 0.5); add(g, box(0.2, 0.08, 0.2), mats.lamp, 0.48, 1.8, -0.2);
  } },
  geschuetz: { name: 'Verteidigungsgeschütz', r: 1, cost: { schrott: 5, schaltkreis: 3, kristall: 2 }, info: 'Schießt auf Kreaturen. Braucht einen Generator in 30 m.', make(g) {
    add(g, cyl(0.5, 0.75, 0.5, 8), mats.dark, 0, 0.25, 0); add(g, cyl(0.16, 0.2, 1), mats.hull, 0, 0.9, 0);
    const head = new THREE.Group(); head.name = 'head'; head.position.y = 1.55; g.add(head);
    add(head, box(0.6, 0.4, 0.7), mats.hull, 0, 0, 0); add(head, cyl(0.07, 0.09, 1), mats.dark, 0, 0, 0.75, Math.PI / 2);
    add(head, new THREE.IcosahedronGeometry(0.14, 1), mats.lamp, 0, 0.28, -0.1);
  } },
  beet: { name: 'Zuchtbeet', r: 1.5, cost: { schrott: 3, fluessigkeit: 3 }, info: 'Liefert jeden Tag essbare Pilze.', make(g) {
    add(g, box(2.2, 0.35, 1.2), mats.dark, 0, 0.18, 0); add(g, box(2, 0.1, 1), M(0x4a2e1e, 0, 1), 0, 0.38, 0);
    const cap = M(0xd8c3a4, 0, 0.7);
    for (let i = 0; i < 14; i++) { const x = -0.85 + (i % 7) * 0.28, z = i < 7 ? -0.24 : 0.24, h = 0.14 + ((i * 7) % 5) * 0.035;
      add(g, cyl(0.025, 0.035, h, 6), mats.hull, x, 0.42 + h / 2, z); add(g, new THREE.SphereGeometry(0.09, 10, 6, 0, 6.29, 0, Math.PI / 2), cap, x, 0.42 + h, z); }
  } },
  antenne: { name: 'Kommunikationsanlage', r: 2.4, cost: { schrott: 10, schaltkreis: 5, antennenkern: 1, phasenplatte: 1, verstaerker: 1 }, info: 'Stellt den Kontakt zur Crew her. Braucht einen Generator in 30 m.', make(g) {
    for (let i = 0; i < 3; i++) { const a = i * 2.094; add(g, cyl(0.07, 0.1, 6.4), mats.dark, Math.cos(a) * 0.9, 3, Math.sin(a) * 0.9, Math.sin(a) * 0.29, 0, -Math.cos(a) * 0.29); }
    for (const y of [2, 4]) add(g, new THREE.TorusGeometry(0.9 - y * 0.13, 0.05, 6, 3), mats.orange, 0, y, 0, Math.PI / 2);
    add(g, new THREE.SphereGeometry(2.2, 28, 10, 0, 6.29, 0, 0.95), mats.cloth, 0, 8, 0, Math.PI + 0.5);
    add(g, cyl(0.04, 0.04, 2), mats.dark, 0, 6.8, 0.5, 0.5); add(g, new THREE.IcosahedronGeometry(0.22, 1), mats.lamp, 0, 6.2, 0);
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
      const cost = BUILDINGS[type].cost;
      if (cost && !G.have(cost)) { G.toast('Material fehlt'); return false; }
      if (built.some((b) => Math.hypot(b.s.x - x, b.s.z - z) < BUILDINGS[type].r + BUILDINGS[b.s.t].r)) { G.toast('Kein Platz'); return false; }
      const s = { t: type, x, z, yaw: p.yaw };
      if (cost) G.pay(cost);
      G.save.structures.push(s); spawn(s); G.sfx.gather(); G.toast(BUILDINGS[type].name + ' errichtet');
      return true;
    },
    cooldown: 0,
    update(dt) {
      for (const b of built) {
        if (b.s.t !== 'geschuetz' || !api.near('generator', b.s.x, b.s.z, 30)) continue;
        b.cd = (b.cd || 0) - dt;
        const t = G.eco.list.find((c) => !c.dead && c.S.temper !== 'prey' && Math.hypot(c.x - b.s.x, c.z - b.s.z) < 34);
        if (!t) continue;
        const head = b.g.getObjectByName('head');
        head.rotation.y = Math.atan2(t.x - b.s.x, t.z - b.s.z) - b.s.yaw;
        if (b.cd <= 0) {
          b.cd = 1.1; G.eco.damage(t, 16, true);
          for (let i = 1; i < 14; i++) G.dust(b.s.x + (t.x - b.s.x) * i / 14, b.g.position.y + 1.6 + (t.y + t.scale - b.g.position.y - 1.6) * i / 14, b.s.z + (t.z - b.s.z) * i / 14, 1, 0.3);
          G.sfx.shot(0);
        }
      }
    },
    colliders() { return built.filter((b) => b.s.t !== 'lager').map((b) => ({ x: b.s.x, z: b.s.z, r: BUILDINGS[b.s.t].r * 0.8, top: height(b.s.x, b.s.z) + 2.5 })); },
  };
  return api;
}
