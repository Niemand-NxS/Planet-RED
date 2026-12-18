// Die Orte der Welt. Koordinaten von Kisten, Terminals und Wänden bestimmen das Spielgeschehen.
import * as THREE from 'three';
import { noise, fbm } from './noise.js';
import { add, box, cyl, mats } from './base.js';
import { detail } from './kit.js';

const M = (color, metalness, roughness, extra) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
const hull = detail('metal', 0xb8ad9a), hullDark = detail('metal', 0x55504c), orange = detail('metal', 0xa9502a);
const iron = M(0x2a2826, 0.75, 0.55), glass = M(0x0c1118, 0.95, 0.08), windowLit = M(0x2a1808, 0, 0.3, { emissive: 0xc98a48 });
const rockMat = detail('rock', 0x7a5440, { side: THREE.DoubleSide }), rockDark = detail('rock', 0x4e372c, { flatShading: true });
const stone = detail('stone', 0x4a4248, { roughness: 0.6, metalness: 0.2 }), rune = M(0x2a1a10, 0, 0.5, { emissive: 0x7a4418 });
const concrete = detail('stone', 0x8a8076), crystal = M(0xd9bc94, 0.3, 0.12, { flatShading: true, emissive: 0x3a220c });
const egg = M(0xb89a78, 0.1, 0.35, { emissive: 0x2a1204 }), flesh = M(0x5a2a22, 0, 0.5), bone = M(0xc7b99e, 0, 0.8);

const V = (a) => new THREE.Vector3(...a);
// Stab zwischen zwei Punkten
function strut(g, mat, a, b, r = 0.06, r2 = r) {
  const va = V(a), d = V(b).sub(va), m = add(g, new THREE.CylinderGeometry(r2, r, d.length(), 7), mat, 0, 0, 0);
  m.position.copy(va).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V([0, 1, 0]), d.normalize());
  return m;
}
const cable = (g, pts, r = 0.05, mat = iron) => add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V)), 24, r, 6), mat, 0, 0, 0);
function rock(g, x, y, z, s, seed, mat = rockDark, sy = 0.7) {
  const geo = new THREE.IcosahedronGeometry(1, 3), p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + (fbm(v.x * 1.6 + seed, v.z * 1.6 + v.y * 2, 3) - 0.5) * 0.9); p.setXYZ(i, v.x, v.y, v.z); }
  geo.computeVertexNormals();
  add(g, geo, mat, x, y, z, 0, seed, 0).scale.set(s, s * sy, s);
}
// Rumpfsegment mit ausgefranster Bruchkante
function hullShell(g, r1, r2, len, seed, x, y, z, rz = 0) {
  const geo = new THREE.CylinderGeometry(r1, r2, len, 36, 8, true, 0.62, 4.95), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const py = p.getY(i), a = Math.atan2(p.getX(i), p.getZ(i));
    if (Math.abs(py) > len / 2 - 0.1) p.setY(i, py + (noise(a * 4 + seed, py) - 0.5) * 3.4);
  }
  geo.computeVertexNormals();
  const grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.set(Math.PI / 2 - 0.1, 0, rz); g.add(grp);
  const outer = add(grp, geo, hull, 0, 0, 0);
  const inner = add(grp, geo.clone(), M(0x1c1a19, 0.5, 0.7, { side: THREE.DoubleSide }), 0, 0, 0); inner.scale.set(0.94, 1, 0.94);
  for (let i = 0; i <= 4; i++) add(grp, new THREE.TorusGeometry((r1 + r2) / 2 * 0.99, 0.11, 6, 36, 4.95), iron, 0, -len / 2 + (i * len) / 4, 0, Math.PI / 2, 0, -Math.PI / 2 + 0.62);
  grp.updateMatrix();
  for (const m of [outer, inner, ...grp.children.filter((c) => c !== outer && c !== inner)]) { m.updateMatrix(); m.applyMatrix4(grp.matrix); g.add(m); }
  g.remove(grp);
}

function dome(g, R, seed) {
  // Außen- und Innenschale mit Eingang nach +z
  for (const [scale, amp, mat] of [[1, 0.34, rockMat], [1.13, 0.5, rockMat]]) {
    const geo = new THREE.SphereGeometry(R * scale, 72, 30, Math.PI / 2 + 0.42, Math.PI * 2 - 0.84, 0, Math.PI / 2 + 0.05);
    const p = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = noise(v.x * 0.33 / scale + seed, v.z * 0.33 / scale + v.y * 0.41) - 0.4, f = fbm(v.x * 0.9 + seed, v.z * 0.9 - v.y, 3) - 0.5;
      v.multiplyScalar(1 + n * amp + f * 0.12);
      v.y *= 0.72; p.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    add(g, geo, mat, 0, 0, 0);
  }
  // Felsportal
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    const a = Math.PI / 2 + s * (0.46 + i * 0.015), d = R * (1.07 - i * 0.008);
    rock(g, Math.cos(a) * d * (1 - i * 0.05), 0.4 + i * 1.35, Math.sin(a) * d, 1.7 - i * 0.17, seed + i * s, rockDark, 0.9);
  }
  for (let i = -2; i <= 2; i++) rock(g, i * 1.7, R * 0.66 - Math.abs(i) * 0.35, R * 0.86, 1.5, seed + i * 3, rockDark, 0.6);
  for (let i = 0; i < 16; i++) {
    const a = i * 0.41 + 2.1, d = R * (1.15 + noise(i, seed) * 0.35);
    rock(g, Math.cos(a) * d, 0, Math.sin(a) * d, 0.5 + noise(i, 4) * 1.6, seed + i);
  }
}

export const BUILD = {
  wrack(g, r) {
    hullShell(g, 3.5, 4.1, 9, 1, 0, 1.7, -7.5, 0.5);
    hullShell(g, 3.1, 3.5, 7, 5, 0.8, 1.2, 3 - 3.4, 0.32);
    // Cockpit
    add(g, new THREE.SphereGeometry(3.5, 24, 14, 0, 6.29, 0, Math.PI / 2), hull, 0, 2.2, -12.2, -Math.PI / 2 - 0.1);
    for (let i = -2; i <= 2; i++) add(g, box(1, 0.7, 0.25), glass, i * 1.05, 4.1 - Math.abs(i) * 0.2, -14.2 + Math.abs(i) * 0.35, -0.6, -i * 0.25);
    // Triebwerke
    for (const [x, y] of [[-2.2, 3.4], [2.3, 1.2]]) {
      add(g, new THREE.CylinderGeometry(1.1, 1.5, 2.6, 20, 1, true), hullDark, x, y, -2.8, Math.PI / 2);
      for (let i = 0; i < 4; i++) add(g, new THREE.TorusGeometry(1.14 + i * 0.1, 0.07, 6, 24), iron, x, y, -3.8 + i * 0.7);
      add(g, cyl(0.5, 0.8, 1.6), iron, x, y, -3.2, Math.PI / 2);
    }
    // Flügel mit Holmen, einer abgerissen
    add(g, box(10, 0.28, 3.6), hull, 8, 1.9, -7, 0.1, 0.25, -0.22);
    add(g, box(3.5, 0.3, 0.8), orange, 12, 1.05, -6.1, 0.1, 0.25, -0.22);
    add(g, box(6.5, 0.25, 3), hullDark, -9, 0.35, 4, 0.08, -0.9, 0.06);
    for (let i = 0; i < 4; i++) strut(g, iron, [3.2, 2.2, -9 + i * 1.3], [8 + i * 0.6, 1.8, -8 + i], 0.09);
    for (let i = 0; i < 9; i++) cable(g, [[(r(i) - 0.5) * 5, 3.2 + r(i + 1), -3 + r(i + 2) * 2], [(r(i + 3) - 0.5) * 7, 1.2, -1 + r(i + 4) * 3], [(r(i + 5) - 0.5) * 9, 0.05, 1 + r(i + 6) * 4]], 0.035 + r(i) * 0.04, i % 3 ? iron : orange);
    for (let i = 0; i < 46; i++) add(g, box(0.25 + r(i) * 1.5, 0.07, 0.2 + r(i + 30) * 0.9), [hull, hullDark, orange][i % 3], (r(i + 60) - 0.5) * 34, 0.08 + r(i + 7) * 0.2, (r(i + 90) - 0.5) * 34, r(i + 1) - 0.5, r(i + 2) * 6, r(i + 3) - 0.5);
    for (let i = 0; i < 7; i++) rock(g, -4 - r(i) * 2, -0.3, -12 + i * 2.6, 1 + r(i + 4), i, rockDark, 0.45);
    return { crates: [[3.5, 5], [-4.5, 2]], term: [1.5, 7], walls: [[0, -10, 3.6], [0, -7, 3.6], [0, -4, 3.6], [0.8, -1.5, 3.2], [0.8, 1.5, 3.2], [0, -12.6, 3.3], [5.5, -7, 1.6, 2.6], [8, -7, 1.8, 2.6], [10.5, -6.6, 1.6, 2], [-9, 4, 1.7, 1.4], [-11.5, 4.3, 1.2, 1.2],
      ...Array.from({ length: 7 }, (_, i) => [-5, -12 + i * 2.6, 1.4, 2.2])] };
  },

  station(g) {
    const walls = [];
    for (const [x, z, R] of [[-6, -3, 4.2], [6, -4, 3.4], [1, -10, 3]]) {
      add(g, cyl(R * 1.08, R * 1.15, 0.45, 24), concrete, x, 0.1, z);
      add(g, cyl(R, R, 2.3, 24), hull, x, 1.45, z);
      add(g, new THREE.SphereGeometry(R, 24, 10, 0, 6.29, 0, Math.PI / 2), hull, x, 2.6, z).scale.y = 0.62;
      add(g, cyl(R * 1.05, R * 1.05, 0.22, 24), orange, x, 2.55, z);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.283;
        strut(g, iron, [x + Math.cos(a) * R * 1.03, 0.2, z + Math.sin(a) * R * 1.03], [x + Math.cos(a) * R * 1.03, 2.6, z + Math.sin(a) * R * 1.03], 0.09);
        if (i % 12 !== 3) add(g, box(0.75, 0.42, 0.1), i % 4 ? glass : windowLit, x + Math.cos(a + 0.26) * R, 1.85, z + Math.sin(a + 0.26) * R, 0, -a - 0.26 + Math.PI / 2);
      }
      add(g, box(1.7, 2.25, 0.3), iron, x, 1.3, z + R);
      add(g, box(1.3, 1.95, 0.36), hullDark, x, 1.2, z + R);
      add(g, box(0.05, 1.9, 0.4), iron, x, 1.2, z + R);
      add(g, box(1.9, 0.12, 0.9), hull, x, 0.22, z + R + 0.5);
      add(g, box(0.55, 0.1, 0.08), windowLit, x, 2.35, z + R + 0.2);
      add(g, box(1.1, 0.5, 1.1), hullDark, x - R * 0.3, 2.6 + R * 0.58, z);
      walls.push([x, z, R]);
    }
    // Verbindungsröhren und Leitungen
    for (const [a, b] of [[[-6, -3], [1, -10]], [[6, -4], [1, -10]]]) {
      strut(g, hullDark, [a[0], 1.2, a[1]], [b[0], 1.2, b[1]], 0.85);
      for (let t = 0.2; t < 0.85; t += 0.13) walls.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 1.0, 2.2]);
      for (let i = 1; i < 5; i++) { const t = i / 5, p = [a[0] + (b[0] - a[0]) * t, 1.2, a[1] + (b[1] - a[1]) * t]; add(g, new THREE.TorusGeometry(0.9, 0.08, 6, 20), iron, ...p, 0, Math.atan2(b[0] - a[0], b[1] - a[1])); }
    }
    walls.push([0, -3, 1.2, 12]);
    cable(g, [[-2.6, 0.3, -1], [0, 0.15, 1.5], [3, 0.3, -1.5]], 0.14);
    cable(g, [[-10, 0.2, -2], [-11.5, 0.15, 3], [-7, 0.8, 7]], 0.09);
    // Gittermast
    const leg = (i, y) => [Math.cos(i * 2.094) * (0.9 - y * 0.065), y, -3 + Math.sin(i * 2.094) * (0.9 - y * 0.065)];
    for (let i = 0; i < 3; i++) {
      strut(g, iron, leg(i, 0), leg(i, 11.5), 0.08, 0.05);
      for (let y = 0; y < 10; y += 1.45) { strut(g, iron, leg(i, y), leg(i + 1, y + 1.45), 0.03); strut(g, iron, leg(i, y), leg(i + 1, y), 0.03); }
    }
    add(g, new THREE.SphereGeometry(1.6, 28, 10, 0, 6.29, 0, 0.95), hull, 0, 9.4, -2.3, -0.8, 0, 0.3).material.side = THREE.DoubleSide;
    strut(g, iron, [0, 8.5, -2.6], [0.3, 9.6, -1.3], 0.05);
    add(g, new THREE.SphereGeometry(0.16, 10, 8), windowLit, 0, 11.7, -3);
    // Solarfelder, Tank, Geländer
    for (let i = 0; i < 4; i++) {
      const x = -7 + i * 4.6;
      add(g, box(2.5, 0.09, 1.5), iron, x, 1, 7, -0.55);
      for (let c = 0; c < 4; c++) add(g, box(0.56, 0.04, 1.36), mats.cell, x - 0.9 + c * 0.6, 1.055, 7.035, -0.55);
      strut(g, iron, [x, 0, 7], [x, 0.95, 7], 0.08);
    }
    add(g, new THREE.CapsuleGeometry(1.1, 2.4, 8, 18), orange, 11, 1.25, 1, Math.PI / 2);
    for (const z of [0, 2]) add(g, box(1.6, 0.5, 0.3), iron, 11, 0.25, z);
    for (let i = 0; i < 4; i++) walls.push([-7 + i * 4.6, 7, 1.4, 1.5]);
    walls.push([9.6, 1, 1.2, 2.6], [11, 1, 1.3, 2.6], [12.4, 1, 1.2, 2.6]);
    return { crates: [[-2, 3], [4, 2]], term: [-6, 3], walls };
  },

  ruine(g, r) {
    const walls = [];
    for (let i = 0; i < 4; i++) add(g, cyl(16 - i * 0.01 - i * 3.4, 16.4 - i * 3.4, 0.22, 8), stone, 0, -0.06 + i * 0.13 - (i === 0 ? 0.04 : 0), 0, 0, Math.PI / 8);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.283, x = Math.cos(a) * 12, z = Math.sin(a) * 12, broken = r(i + 5) < 0.35, h = broken ? 2.2 + r(i) * 2.5 : 8 + r(i) * 2.5, ry = -a + Math.PI / 2;
      add(g, box(2.3, 0.6, 1.9), stone, x, 0.3, z, 0, ry);
      add(g, box(1.8, 0.4, 1.45), stone, x, 0.75, z, 0, ry);
      const col = add(g, new THREE.CylinderGeometry(0.55, 0.78, h, 6, 6), stone, x, 0.9 + h / 2, z, 0, ry);
      if (broken) { const p = col.geometry.attributes.position; for (let k = 0; k < p.count; k++) if (p.getY(k) > h / 2 - 0.1) p.setY(k, p.getY(k) + (noise(p.getX(k) * 5 + i, p.getZ(k) * 5) - 0.5) * 1.6); col.geometry.computeVertexNormals(); }
      else {
        add(g, box(1.7, 0.45, 1.5), stone, x, h + 1.1, z, 0, ry);
        add(g, new THREE.ConeGeometry(0.7, 1.5, 4), stone, x, h + 2.05, z, 0, ry + 0.78);
      }
      add(g, box(0.09, h * 0.7, 0.05), rune, x - Math.cos(a) * 0.68, 0.9 + h * 0.45, z - Math.sin(a) * 0.68, 0, ry);
      for (let k = 0; k < 3; k++) add(g, box(0.42, 0.07, 0.05), rune, x - Math.cos(a) * 0.69, 2 + k * 0.55, z - Math.sin(a) * 0.69, 0, ry);
      if (broken) for (let k = 0; k < 3; k++) add(g, new THREE.CylinderGeometry(0.6, 0.62, 1.2 + r(k), 6), stone, x * (0.82 - k * 0.11), 0.5, z * (0.82 - k * 0.11), Math.PI / 2, r(i + k) * 3, 0);
      walls.push([x, z, 1.25, broken ? 3 : 10]);
    }
    // gebrochener Ringbogen über dem Altar
    for (let i = 0; i < 17; i++) {
      if (i === 6 || i === 7) continue;
      const a = (i / 20) * 6.283 - 0.9;
      add(g, box(1.5, 1.05, 1), stone, Math.cos(a) * 5, 4.6 + Math.sin(a) * 5, -3, 0, 0, a + Math.PI / 2);
      add(g, box(0.85, 0.09, 0.05), rune, Math.cos(a) * 5, 4.6 + Math.sin(a) * 5, -2.48, 0, 0, a + Math.PI / 2);
    }
    for (let i = 0; i < 3; i++) add(g, cyl(3.4 - i * 0.7, 3.7 - i * 0.7, 0.24, 8), stone, 0, 0.1 + i * 0.17, 0);
    for (let i = 0; i < 8; i++) { const a = i * 0.785; add(g, box(0.08, 0.05, 2), rune, Math.cos(a) * 4.6, 0.33, Math.sin(a) * 4.6, 0, -a + Math.PI / 2); }
    return { crates: [[5, 4]], term: [0, 1], termY: 0.55, walls };
  },

  hoehle(g, r, seed) {
    dome(g, 11, seed);
    for (let i = 0; i < 34; i++) {
      const a = r(i) * 6.28, d = 1.5 + r(i + 40) * 6, len = 0.5 + r(i + 80) * 1.9, y = 0.72 * Math.sqrt(Math.max(0, 121 - d * d)) * 0.93;
      if (y - len < 3) continue;
      add(g, new THREE.ConeGeometry(0.14 + len * 0.13, len, 7), rockDark, Math.cos(a) * d, y - len / 2 + 0.25, Math.sin(a) * d, Math.PI);
    }
    for (let i = 0; i < 18; i++) {
      const a = r(i + 120) * 6.28, d = 8 + r(i + 140) * 1.4;
      if (Math.sin(a) > 0.6) continue;
      add(g, new THREE.ConeGeometry(0.3, 0.6 + r(i) * 1.6, 7), rockDark, Math.cos(a) * d, 0.4, Math.sin(a) * d);
      rock(g, Math.cos(a) * d * 0.97, 0, Math.sin(a) * d * 0.97, 0.4 + r(i + 3) * 0.6, i);
    }
    for (let i = 0; i < 9; i++) {
      const a = r(i + 200) * 6.28, d = 7.6 + r(i + 210);
      if (Math.sin(a) > 0.6) continue;
      for (let k = 0; k < 3; k++) add(g, new THREE.CylinderGeometry(0, 0.16, 0.6 + r(i + k) * 0.9, 6), crystal, Math.cos(a) * d + k * 0.22 - 0.2, 0.3, Math.sin(a) * d, (r(i + k) - 0.5), 0, (r(k + i + 9) - 0.5));
    }
    // Schlafplatz mit Feuerstelle
    add(g, box(1.1, 0.14, 2.3), M(0x6d5340, 0, 0.95), -1.6, 0.08, -6);
    add(g, box(0.8, 0.2, 0.45), mats.cloth, -1.6, 0.2, -6.9);
    for (let i = 0; i < 9; i++) rock(g, 0.4 + Math.cos(i * 0.7) * 0.6, 0.05, -5.6 + Math.sin(i * 0.7) * 0.6, 0.18, i);
    add(g, new THREE.IcosahedronGeometry(0.2, 1), mats.lamp, 0.4, 0.14, -5.6);
    const l = new THREE.PointLight(0xffb070, 34, 22, 1.6); l.position.set(0, 3, -3); g.add(l);
    return { crates: [[-4, -5]], term: [4, -5], dome: 11, mine: [[5.5, 2]] };
  },

  nest(g, r, seed) {
    const out = BUILD.hoehle(g, r, seed + 7);
    for (let i = 0; i < 30; i++) {
      const x = (r(i + 50) - 0.5) * 10, z = -2 - r(i + 70) * 6.5, s = 0.25 + r(i + 40) * 0.5;
      add(g, new THREE.SphereGeometry(s, 14, 10), egg, x, s * 0.9, z, (r(i) - 0.5) * 0.4, 0, (r(i + 1) - 0.5) * 0.4).scale.y = 1.4;
      add(g, new THREE.TorusGeometry(s * 0.95, s * 0.22, 6, 14), flesh, x, 0.1, z, Math.PI / 2);
    }
    for (let i = 0; i < 14; i++) {
      const a = r(i + 300) * 6.28, d = 7.5 + r(i + 310);
      if (Math.sin(a) > 0.55) continue;
      cable(g, [[Math.cos(a) * d, 0.1, Math.sin(a) * d], [Math.cos(a) * d * 0.7, 2.5 + r(i) * 2, Math.sin(a) * d * 0.7], [Math.cos(a + 0.7) * d, 4 + r(i + 2), Math.sin(a + 0.7) * d]], 0.05 + r(i) * 0.07, flesh);
    }
    for (let i = 0; i < 7; i++) add(g, new THREE.TorusGeometry(0.8 + r(i) * 0.5, 0.09, 6, 16, 3.2), bone, (r(i + 400) - 0.5) * 6, 0, 11 + r(i + 410) * 5, 0, r(i) * 6, 0);
    return { ...out, crates: [[-5, -4], [3, -7]], term: null, guard: true };
  },

  // Wächterstätte: Nest der Brutmutter (n1) oder Kolosshöhle (k1). Eier und Podest kommen dynamisch aus bosses.js
  arena(g, r, seed, poi) {
    const walls = [];
    if (poi.id === 'n1') {
      const prof = [[0, -0.08], [3.4, -0.08], [3.9, 0.3], [4.9, 0.95], [5.7, 0.9], [6.5, 0.35], [7.2, 0.0]].map((q) => new THREE.Vector2(...q));
      add(g, new THREE.LatheGeometry(prof, 40), flesh, 0, 0, 0);
      for (let i = 0; i < 26; i++) { const a = i * 0.2417 + r(i) * 0.1, d = 5.2 + r(i + 20) * 1.0; add(g, new THREE.TorusGeometry(0.5 + r(i + 40) * 0.5, 0.1, 6, 12, 3.1), bone, Math.cos(a) * d, 0.5, Math.sin(a) * d, r(i) * 1.5, r(i + 60) * 6, 0); }
      for (let i = 0; i < 14; i++) { const a = r(i + 200) * 6.28, d = 9 + r(i + 210) * 14; add(g, new THREE.CylinderGeometry(0.03, 0.22, 1.6 + r(i) * 1.8, 6), bone, Math.cos(a) * d, 0.6, Math.sin(a) * d, (r(i) - 0.5) * 0.5, 0, (r(i + 5) - 0.5) * 0.5); }
    } else {
      for (let i = 0; i < 9; i++) {
        const a = i * 0.698 + r(i) * 0.2, d = 17 + r(i + 30) * 2, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 3 + r(i + 50) * 5;
        add(g, new THREE.CylinderGeometry(0.9, 1.15, h, 8), stone, x, h / 2 - 0.2, z, 0, r(i) * 6, (r(i + 9) - 0.5) * 0.12);
        walls.push([x, z, 1.2]);
        if (i % 2) rock(g, x * 1.12, 0, z * 1.12, 1.2 + r(i), i, rockDark, 0.6);
      }
      for (let i = 0; i < 6; i++) { const a = r(i + 300) * 6.28, d = 6 + r(i + 310) * 9; add(g, new THREE.TorusGeometry(0.9 + r(i) * 0.6, 0.12, 6, 14, 3.4), bone, Math.cos(a) * d, 0.1, Math.sin(a) * d, Math.PI / 2 * r(i), r(i) * 6, 0); }
      for (let i = 0; i < 5; i++) { const a = i * 1.257, d = 10; const w = 0.35; const prism = new THREE.LatheGeometry([[0, 0], [w, 0.1], [w * 0.85, 2.4], [0, 3]].map((q) => new THREE.Vector2(...q)), 6); add(g, prism, crystal, Math.cos(a) * d, 0, Math.sin(a) * d, (r(i) - 0.5) * 0.3, i, 0); }
    }
    return { crates: [], term: null, walls };
  },

  feld(g, r) {
    const mine = [];
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26, d = 2 + r(i) * 5, x = Math.cos(a) * d, z = Math.sin(a) * d;
      for (let k = 0; k < 7; k++) {
        const h = 0.6 + r(i * 7 + k) * (k ? 1.2 : 2.4), w = 0.12 + h * 0.09;
        const prism = new THREE.LatheGeometry([[0, 0], [w, 0.1], [w * 0.85, h], [0, h + w * 2]].map((p) => new THREE.Vector2(...p)), 6);
        add(g, prism, crystal, x + (r(i * 4 + k) - 0.5) * 1.4, 0, z + (r(i * 4 + k + 30) - 0.5) * 1.4, (r(k) - 0.5) * (k ? 0.9 : 0.2), k, (r(k + i) - 0.5) * (k ? 0.9 : 0.2));
      }
      rock(g, x, -0.1, z, 1.2, i, rockDark, 0.3);
      mine.push([x, z]);
    }
    return { crates: [], mine, walls: mine.map(([x, z]) => [x, z, 1.1, 1.3]) };
  },

  anlage(g) {
    // Grube x∈[-7,7], z∈[-14,0]; Rampe von z=0 bis z=16 (siehe Gelände)
    const F = -6;
    for (const s of [-1, 1]) {
      add(g, box(1.2, 7.4, 16), concrete, s * 7.3, F + 3.5, -7);
      for (let i = 0; i < 4; i++) add(g, box(0.5, 6.6, 0.7), hullDark, s * 6.55, F + 3.3, -1.2 - i * 4.1);
      for (const [y, rad] of [[F + 5.2, 0.16], [F + 4.7, 0.09]]) strut(g, y > F + 5 ? orange : iron, [s * 6.5, y, -0.5], [s * 6.5, y, -13.8], rad);
    }
    add(g, box(15.8, 7.4, 1.2), concrete, 0, F + 3.5, -14.6);
    add(g, box(16, 0.7, 15), concrete, 0, 0.5, -7.6);
    for (let i = 0; i < 5; i++) add(g, box(13.6, 0.45, 0.4), iron, 0, -0.05, -1.6 - i * 3);
    // Portal mit Warnstreifen
    add(g, box(16.4, 1.3, 0.8), hullDark, 0, 0.75, 0.1);
    for (let i = 0; i < 20; i++) add(g, box(0.34, 0.95, 0.06), i % 2 ? orange : iron, -7.2 + i * 0.76, 0.7, 0.53, 0, 0, 0.5);
    // Rampenwände mit Geländer
    for (const s of [-1, 1]) {
      add(g, box(0.8, 3, 17), concrete, s * 4.4, -1.4, 8);
      add(g, box(0.9, 0.18, 17), hullDark, s * 4.4, 0.2, 8);
      for (let i = 0; i < 9; i++) strut(g, iron, [s * 4.4, 0.25, i * 2], [s * 4.4, 1.25, i * 2], 0.05);
      strut(g, orange, [s * 4.4, 1.25, 0], [s * 4.4, 1.25, 16], 0.06);
    }
    // Bodengitter, Deckenlampen, Geräteschränke mit Lämpchen
    for (let i = 0; i < 15; i++) add(g, box(3, 0.04, 0.12), iron, 0, F + 0.04, -0.8 - i * 0.55);
    for (let i = 0; i < 4; i++) {
      add(g, box(5, 0.12, 0.35), mats.lamp, 0, 0.08, -2.5 - i * 3.5);
      const x = i % 2 ? -5.8 : 5.8, z = -3 - i * 3, d = -Math.sign(x);
      add(g, box(0.9, 2.7, 1.5), hullDark, x, F + 1.35, z);
      for (let k = 0; k < 7; k++) { add(g, box(0.05, 0.22, 1.25), iron, x + d * 0.46, F + 0.45 + k * 0.33, z); if (k % 2) add(g, box(0.02, 0.05, 0.09), windowLit, x + d * 0.5, F + 0.45 + k * 0.33, z + 0.4); }
      cable(g, [[x, F + 2.7, z], [x + d * 0.4, F + 4.6, z - 0.6], [x * 1.1, -0.2, z - 1]], 0.05);
    }
    // Konsole an der Rückwand
    add(g, box(5, 1, 0.9), hullDark, 0, F + 0.5, -13.6);
    for (let i = -1; i <= 1; i++) add(g, box(1.3, 0.9, 0.08), glass, i * 1.5, F + 2, -13.95);
    for (let i = 0; i < 8; i++) add(g, box(0.16, 0.04, 0.16), windowLit, -1.8 + i * 0.5, F + 1.02, -13.3);
    const l = new THREE.PointLight(0xffc184, 60, 24, 1.5); l.position.set(0, F + 4, -7); g.add(l);
    return { crates: [[-4, -11], [4, -11], [-4, -4]], term: [1.5, -13], floor: F, walls: [[-7.6, -2, 1], [-7.6, -6, 1], [-7.6, -10, 1], [-7.6, -14, 1], [7.6, -2, 1], [7.6, -6, 1], [7.6, -10, 1], [7.6, -14, 1],
      ...[0, 1, 2, 3].map((i) => [i % 2 ? -5.8 : 5.8, -3 - i * 3, 0.9, 2.7]), [-2, -13.6, 0.9, 1.3], [0, -13.6, 0.9, 1.3], [2, -13.6, 0.9, 1.3]] };
  },
};
