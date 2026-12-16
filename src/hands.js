// Anatomische Handschuh-Hände: verschmolzene Glieder als eine durchgehende Oberfläche (Surface Nets)
import * as THREE from 'three';
import { noise } from './noise.js';

const C = (h) => new THREE.Color(h);
const PALM = C(0x4a3f36), BACK = C(0x6b6258), PAD = C(0x2c2623), SEAM = C(0x1c1917);

// prim: [ax,ay,az, bx,by,bz, ra, rb, farbe]
export function chain(out, pts, r0, r1, color, tip) {
  const n = pts.length - 1;
  for (let i = 0; i < n; i++) {
    const ra = r0 + (r1 - r0) * (i / n), rb = r0 + (r1 - r0) * ((i + 1) / n);
    out.push([...pts[i], ...pts[i + 1], ra, rb, tip && i === n - 1 ? tip : color]);
    if (i) out.push([...pts[i], ...pts[i], ra * 1.09, ra * 1.09, color]); // Gelenkwulst
  }
}
export function surface(prims, cell = 0.0021, blend = 0.0055) {
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (const p of prims) for (let k = 0; k < 3; k++) {
    const r = Math.max(p[6], p[7]) + 0.008;
    lo[k] = Math.min(lo[k], p[k] - r, p[k + 3] - r); hi[k] = Math.max(hi[k], p[k] + r, p[k + 3] + r);
  }
  const n = lo.map((v, k) => Math.ceil((hi[k] - v) / cell) + 1);
  const dist = (p, x, y, z) => {
    const bx = p[3] - p[0], by = p[4] - p[1], bz = p[5] - p[2], l = bx * bx + by * by + bz * bz;
    let t = l ? ((x - p[0]) * bx + (y - p[1]) * by + (z - p[2]) * bz) / l : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = x - p[0] - bx * t, dy = y - p[1] - by * t, dz = z - p[2] - bz * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - (p[6] + (p[7] - p[6]) * t);
  };
  const field = new Float32Array(n[0] * n[1] * n[2]);
  const at = (i, j, k) => (k * n[1] + j) * n[0] + i;
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
    const x = lo[0] + i * cell, y = lo[1] + j * cell, z = lo[2] + k * cell;
    let d = 1;
    for (const p of prims) {
      const e = dist(p, x, y, z), h = Math.max(blend - Math.abs(d - e), 0) / blend;
      d = Math.min(d, e) - h * h * blend * 0.25;
    }
    field[at(i, j, k)] = d;
  }
  const vid = new Int32Array(field.length).fill(-1), pos = [], col = [], idx = [], tmp = new THREE.Color();
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0;
    for (let a = 0; a < 3; a++) for (let u = 0; u < 2; u++) for (let v = 0; v < 2; v++) {
      const o = [i, j, k], e = (a + 1) % 3, f = (a + 2) % 3;
      o[e] += u; o[f] += v;
      const q = [...o]; q[a]++;
      const d0 = field[at(...o)], d1 = field[at(...q)];
      if (d0 < 0 === d1 < 0) continue;
      const t = d0 / (d0 - d1);
      sx += o[0] + (a === 0 ? t : 0); sy += o[1] + (a === 1 ? t : 0); sz += o[2] + (a === 2 ? t : 0); c++;
    }
    if (!c) continue;
    const x = lo[0] + (sx / c) * cell, y = lo[1] + (sy / c) * cell, z = lo[2] + (sz / c) * cell;
    vid[at(i, j, k)] = pos.length / 3; pos.push(x, y, z);
    let a = 9, b = 9, best = null;
    for (const p of prims) { const d = dist(p, x, y, z); if (d < a) { b = a; a = d; best = p; } else if (d < b) b = d; }
    tmp.copy(best[8]);
    if (b - a < 0.0012) tmp.lerp(SEAM, 0.45); // Nähte zwischen den Gliedern
    tmp.multiplyScalar(0.82 + noise(x * 900, (y + z) * 900) * 0.36);
    col.push(tmp.r, tmp.g, tmp.b);
  }
  for (let a = 0; a < 3; a++) {
    const e = (a + 1) % 3, f = (a + 2) % 3;
    const o = [0, 0, 0];
    for (o[a] = 0; o[a] < n[a] - 1; o[a]++) for (o[e] = 1; o[e] < n[e] - 1; o[e]++) for (o[f] = 1; o[f] < n[f] - 1; o[f]++) {
      const q = [...o]; q[a]++;
      const inside = field[at(...o)] < 0;
      if (inside === field[at(...q)] < 0) continue;
      const g = (de, df) => { const r = [...o]; r[e] -= de; r[f] -= df; return vid[at(...r)]; };
      const v0 = g(1, 1), v1 = g(0, 1), v2 = g(0, 0), v3 = g(1, 0);
      if (inside) idx.push(v0, v1, v2, v0, v2, v3); else idx.push(v0, v2, v1, v0, v3, v2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function sleeve(parent, from, to, mat, cuffMat) {
  const a = new THREE.Vector3(...from), d = new THREE.Vector3(...to).sub(a), len = d.length();
  const geo = new THREE.CylinderGeometry(0.058, 0.033, len, 28, 40, true).translate(0, len / 2, 0);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), an = Math.atan2(z, x);
    const fold = 1 + 0.045 * Math.sin(y * 95 + Math.sin(an * 2) * 2.4) * Math.max(0, 1 - y / (len * 0.6)) + 0.05 * (noise(an * 2, y * 30) - 0.5);
    p.setXYZ(i, x * fold, y, z * fold);
  }
  geo.computeVertexNormals();
  const g = new THREE.Group(); g.position.copy(a); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); parent.add(g);
  g.add(new THREE.Mesh(geo, mat));
  for (const [y, r, w] of [[0.004, 0.035, 0.022], [0.05, 0.039, 0.006]]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.97, w, 28, 1, true), cuffMat); c.position.y = y; g.add(c);
  }
}

export function buildHands(gun) {
  const glove = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05, envMapIntensity: 0.35 });
  const fabric = new THREE.MeshStandardMaterial({ color: 0x554e44, roughness: 0.95, side: THREE.DoubleSide, envMapIntensity: 0.3 });
  const cuff = new THREE.MeshStandardMaterial({ color: 0x8c4426, roughness: 0.7, side: THREE.DoubleSide, envMapIntensity: 0.3 });

  // Rechte Hand am Griff
  const R = [], wristR = [0.036, -0.112, 0.205];
  const gz = (y) => 0.14 + (-0.095 - y) * 0.3;
  for (let k = 0; k < 3; k++) {
    const y = -0.077 - k * 0.021, z = gz(y), s = 1 - k * 0.07;
    const kn = [0.03, y + 0.002, z - 0.006];
    chain(R, [kn, [0.024, y, z - 0.035], [-0.004, y - 0.003, z - 0.038], [-0.022, y - 0.004, z - 0.019]], 0.0112 * s, 0.0084 * s, PALM, PAD);
    chain(R, [wristR, kn], 0.022, 0.0125 * s, BACK);
  }
  const ik = [0.03, -0.054, gz(-0.054) - 0.006];
  chain(R, [ik, [0.028, -0.052, 0.098], [0.015, -0.058, 0.082], [0.001, -0.061, 0.081]], 0.0115, 0.0082, PALM, PAD);
  chain(R, [wristR, ik], 0.022, 0.0132, BACK);
  chain(R, [wristR, [0.008, -0.066, 0.186], [-0.022, -0.05, 0.166], [-0.029, -0.046, 0.126]], 0.021, 0.0095, PALM, PAD);
  chain(R, [wristR, [0.056, -0.138, 0.238]], 0.029, 0.031, BACK);
  gun.add(new THREE.Mesh(surface(R), glove));
  sleeve(gun, [0.053, -0.134, 0.232], [0.2, -0.3, 0.5], fabric, cuff);

  // Linke Hand stützt den Lauf
  const L = [], wristL = [-0.047, -0.094, -0.078];
  for (let i = 0; i < 4; i++) {
    const z = -0.172 + i * 0.0235, s = i === 3 ? 0.86 : i === 0 ? 0.93 : 1;
    const kn = [-0.026, -0.071, z];
    chain(L, [kn, [0.006, -0.071, z - 0.003], [0.031, -0.058, z - 0.004], [0.034, -0.033, z - 0.004]], 0.0112 * s, 0.0083 * s, PALM, PAD);
    chain(L, [wristL, kn], 0.022, 0.0125 * s, BACK);
  }
  chain(L, [wristL, [-0.042, -0.061, -0.098], [-0.037, -0.043, -0.127], [-0.033, -0.033, -0.155]], 0.019, 0.0093, PALM, PAD);
  chain(L, [wristL, [-0.072, -0.113, -0.052]], 0.028, 0.031, BACK);
  gun.add(new THREE.Mesh(surface(L), glove));
  sleeve(gun, [-0.068, -0.11, -0.056], [-0.31, -0.3, 0.28], fabric, cuff);
}

// Entspannte Hände ohne Waffe: lockere Finger, Handgelenk am Ursprung, Finger zeigen nach -z
function relaxedHand(d) {
  const P = [], W = [0, 0, 0];
  const lens = [[0.042, 0.026, 0.021], [0.046, 0.029, 0.022], [0.043, 0.027, 0.021], [0.034, 0.021, 0.018]];
  for (let i = 0; i < 4; i++) {
    const base = 0.55 + i * 0.05, K = [d * (-0.03 + i * 0.02), -0.004 * i, -0.082], pts = [K];
    let cur = K, th = base;
    for (let k = 0; k < 3; k++) {
      cur = [cur[0] + d * (i - 1.5) * 0.001, cur[1] - Math.sin(th) * lens[i][k], cur[2] - Math.cos(th) * lens[i][k]];
      pts.push(cur); th += k ? 0.45 : 0.5;
    }
    const s = i === 3 ? 0.88 : 1;
    chain(P, pts, 0.0112 * s, 0.0084 * s, PALM, PAD);
    chain(P, [W, K], 0.022, 0.0125 * s, BACK);
  }
  chain(P, [[d * -0.026, -0.012, -0.03], [d * -0.05, -0.024, -0.058], [d * -0.058, -0.036, -0.088]], 0.0165, 0.0095, PALM, PAD);
  chain(P, [W, [d * -0.026, -0.012, -0.03]], 0.021, 0.0165, BACK);
  chain(P, [[0, 0.004, 0.05], W], 0.03, 0.027, BACK);
  return P;
}
export function buildRelaxed() {
  const glove = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05, envMapIntensity: 0.35 });
  const fabric = new THREE.MeshStandardMaterial({ color: 0x554e44, roughness: 0.95, side: THREE.DoubleSide, envMapIntensity: 0.3 });
  const cuff = new THREE.MeshStandardMaterial({ color: 0x8c4426, roughness: 0.7, side: THREE.DoubleSide, envMapIntensity: 0.3 });
  const root = new THREE.Group(), hands = [];
  for (const d of [1, -1]) {
    const h = new THREE.Group(), inner = new THREE.Group();
    inner.add(new THREE.Mesh(surface(relaxedHand(d)), glove));
    sleeve(inner, [0, 0.004, 0.045], [0, 0.004, 0.45], fabric, cuff);
    h.add(inner); h.userData = { d, inner }; root.add(h); hands.push(h);
  }
  root.userData.hands = hands;
  return root;
}
