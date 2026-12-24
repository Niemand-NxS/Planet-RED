// Absturzstelle: Rettungskapsel und Trümmerspur des Landemoduls
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { height } from './regions.js';
import { hash } from './noise.js';

export function buildSite(scene) {
  const M = (color, metalness, roughness, extra) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
  const hull = M(0xc9c0b0, 0.45, 0.5), dark = M(0x2a282a, 0.6, 0.55), burnt = M(0x3b3029, 0.5, 0.8), orange = M(0xb4521f, 0.2, 0.65);
  const add = (p, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
    m.castShadow = m.receiveShadow = true; p.add(m); return m;
  };
  const pod = new THREE.Group();
  const prof = [[0, -2.2], [1.25, -2], [1.65, -1.1], [1.55, 0.5], [1.05, 1.7], [0.55, 2.2], [0, 2.3]].map((a) => new THREE.Vector2(...a));
  add(pod, new THREE.LatheGeometry(prof, 36), hull, 0, 0, 0);
  for (const [y, r] of [[-1.15, 1.66], [0.45, 1.58], [1.7, 1.08]]) add(pod, new THREE.TorusGeometry(r, 0.07, 8, 48), dark, 0, y, 0, Math.PI / 2);
  add(pod, new THREE.CylinderGeometry(1.66, 1.64, 0.4, 36, 1, true), orange, 0, -0.55, 0);
  add(pod, new THREE.TorusGeometry(0.62, 0.11, 10, 40), dark, 0, 0.35, 1.5, -0.08);
  add(pod, new THREE.CircleGeometry(0.62, 40), M(0x0d1014, 0.9, 0.1), 0, 0.35, 1.52, -0.08);
  add(pod, new THREE.CylinderGeometry(0.03, 0.05, 1.6, 8), dark, 0.3, 2.8, 0, 0, 0, -0.5);
  pod.position.set(0, height(0, -8) + 0.55, -8); pod.rotation.set(-0.12, 0.25, 0.3);
  scene.add(pod);
  add(pod, new RoundedBoxGeometry(1.1, 1.7, 0.12, 3, 0.05), hull, 1.9, -0.9, 1.1, -1.2, 0.5, 0.4);
  // Sandwall um die Kapsel
  const mound = add(scene, new THREE.SphereGeometry(1, 40, 16, 0, 6.29, 0, Math.PI / 2), M(0xc4925c, 0, 1), 0.2, height(0, -8) - 0.25, -8.3);
  mound.scale.set(3.6, 0.9, 3.2); mound.castShadow = false;
  // Trümmerspur zeigt nach Nordosten
  for (let i = 0; i < 46; i++) {
    const r = (s) => hash(i, s, 900), d = 9 + i * 4.2 + r(1) * 7;
    const x = d * 0.62 + (r(2) - 0.5) * (6 + i * 0.7), z = -8 - d * 0.78 + (r(3) - 0.5) * (6 + i * 0.7);
    const big = i % 11 === 10;
    add(scene, new RoundedBoxGeometry(0.4 + r(4) * (big ? 5 : 1.4), 0.06 + r(5) * 0.2, 0.3 + r(6) * (big ? 3 : 1), 2, 0.03),
      [hull, burnt, burnt, dark][Math.floor(r(7) * 4)], x, height(x, z) + 0.1, z, (r(8) - 0.5) * 1.2, r(9) * 6.3, (r(10) - 0.5) * 1.2);
  }
  const colliders = [{ x: 0, z: -8, r: 2.3, top: height(0, -8) + 3 }];
  for (let i = 10; i < 46; i += 11) {
    const r = (s) => hash(i, s, 900), d = 9 + i * 4.2 + r(1) * 7;
    const x = d * 0.62 + (r(2) - 0.5) * (6 + i * 0.7), z = -8 - d * 0.78 + (r(3) - 0.5) * (6 + i * 0.7);
    colliders.push({ x, z, r: 1.4 + r(4) * 1.4, top: height(x, z) + 0.9 });
  }
  return { pod: pod.position, podObj: pod, colliders };
}
