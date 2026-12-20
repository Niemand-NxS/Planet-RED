// Skelett-Rigs: verschmolzene Körperoberfläche (SDF) mit Knochen-Gewichten, Schritt-IK mit festem Fußpunkt,
// Knochen-Hitboxen. Alle Maße in Einheiten der Art (+z vorwärts), skaliert über die Gruppe.
import * as THREE from 'three';
import { skinTex, burnt } from './skin.js';
import { noise, clamp, lerp, smooth } from './noise.js';
import { height } from './regions.js';

const V3 = THREE.Vector3;
const col = (h, m = 1) => new THREE.Color(h).multiplyScalar(m);
const X = new V3(), Y = new V3(), Z = new V3(), M4 = new THREE.Matrix4();
function quatZX(z, xh, out) {
  Z.copy(z).normalize(); X.copy(xh).addScaledVector(Z, -xh.dot(Z));
  if (X.lengthSq() < 1e-6) X.set(0, 1, 0).addScaledVector(Z, -Z.y);
  X.normalize(); Y.crossVectors(Z, X); M4.makeBasis(X, Y, Z); return out.setFromRotationMatrix(M4);
}
function quatZY(z, yh, out) {
  Z.copy(z).normalize(); Y.copy(yh).addScaledVector(Z, -yh.dot(Z));
  if (Y.lengthSq() < 1e-6) Y.set(1, 0, 0);
  Y.normalize(); X.crossVectors(Y, Z); M4.makeBasis(X, Y, Z); return out.setFromRotationMatrix(M4);
}

// ---------- Oberfläche (Surface Nets über Kapsel-SDF) mit Knochengewichten ----------
function skinSurface(prims, nb, cell, blend, sigma = 0.05) {
  const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (const p of prims) {
    const r = Math.max(p.ra, p.rb) + blend + cell * 2; p.lo = []; p.hi = [];
    for (let k = 0; k < 3; k++) {
      p.lo[k] = Math.min(p.a[k], p.b[k]) - r; p.hi[k] = Math.max(p.a[k], p.b[k]) + r;
      lo[k] = Math.min(lo[k], p.lo[k]); hi[k] = Math.max(hi[k], p.hi[k]);
    }
  }
  const n = lo.map((v, k) => Math.ceil((hi[k] - v) / cell) + 1);
  const dist = (p, x, y, z) => {
    const bx = p.b[0] - p.a[0], by = p.b[1] - p.a[1], bz = p.b[2] - p.a[2], l = bx * bx + by * by + bz * bz;
    let t = l ? ((x - p.a[0]) * bx + (y - p.a[1]) * by + (z - p.a[2]) * bz) / l : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = x - p.a[0] - bx * t, dy = y - p.a[1] - by * t, dz = z - p.a[2] - bz * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - (p.ra + (p.rb - p.ra) * t);
  };
  const field = new Float32Array(n[0] * n[1] * n[2]);
  const at = (i, j, k) => (k * n[1] + j) * n[0] + i;
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
    const x = lo[0] + i * cell, y = lo[1] + j * cell, z = lo[2] + k * cell;
    let d = 1;
    for (const p of prims) {
      const ex = Math.max(p.lo[0] - x, 0, x - p.hi[0]), ey = Math.max(p.lo[1] - y, 0, y - p.hi[1]), ez = Math.max(p.lo[2] - z, 0, z - p.hi[2]);
      if (Math.sqrt(ex * ex + ey * ey + ez * ez) > d + blend) continue;
      const e = dist(p, x, y, z), h = Math.max(blend - Math.abs(d - e), 0) / blend;
      d = Math.min(d, e) - h * h * blend * 0.25;
    }
    field[at(i, j, k)] = d;
  }
  const vid = new Int32Array(field.length).fill(-1), pos = [], colr = [], sIdx = [], sW = [], idx = [];
  const bd = new Float32Array(nb), tmp = new THREE.Color();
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
    bd.fill(9);
    let best = null, bdist = 9;
    for (const p of prims) { const d = dist(p, x, y, z); if (d < bd[p.bone]) bd[p.bone] = d; if (d < bdist) { bdist = d; best = p; } }
    let b1 = 0, d1 = 9, b2 = -1, d2 = 9;
    for (let b = 0; b < nb; b++) { const d = bd[b]; if (d < d1) { b2 = b1; d2 = d1; b1 = b; d1 = d; } else if (d < d2) { b2 = b; d2 = d; } }
    let w2 = b2 >= 0 ? Math.exp(-(d2 - d1) / sigma) : 0; if (w2 < 0.04) w2 = 0;
    const w1 = 1 / (1 + w2);
    sIdx.push(b1, w2 ? b2 : b1, 0, 0); sW.push(w1, w2 ? 1 - w1 : 0, 0, 0);
    tmp.copy(best.c).multiplyScalar(0.88 + noise(x * 3.1 + z, y * 3.1 - z) * 0.24);
    colr.push(tmp.r, tmp.g, tmp.b);
  }
  for (let a = 0; a < 3; a++) {
    const e = (a + 1) % 3, f = (a + 2) % 3, o = [0, 0, 0];
    for (o[a] = 0; o[a] < n[a] - 1; o[a]++) for (o[e] = 1; o[e] < n[e] - 1; o[e]++) for (o[f] = 1; o[f] < n[f] - 1; o[f]++) {
      const q = [...o]; q[a]++;
      const inside = field[at(...o)] < 0;
      if (inside === field[at(...q)] < 0) continue;
      const g = (de, df) => { const r = [...o]; r[e] -= de; r[f] -= df; return vid[at(...r)]; };
      const v0 = g(1, 1), v1 = g(0, 1), v2 = g(0, 0), v3 = g(1, 0);
      if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) continue;
      if (inside) idx.push(v0, v1, v2, v0, v2, v3); else idx.push(v0, v2, v1, v0, v3, v2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sW, 4));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  for (let i = 0; i < pos.length / 3; i++) { // Bauch heller, Rücken verkohlter
    const ny = nrm.getY(i), k = ny < -0.25 ? 1.14 : ny > 0.5 ? 0.86 : 1;
    colr[i * 3] *= k; colr[i * 3 + 1] *= k; colr[i * 3 + 2] *= k;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  return geo;
}
export { skinSurface };

// ---------- Haut-Material: dreiachsige Brandhaut-Textur im Ruhe-Raum + Bump ----------
function patchSkin(m) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.bumpTex = { value: skinTex().bumpMap };
    sh.uniforms.bumpK = { value: m.userData.bumpK ?? 0.1 };
    m.userData.u = sh.uniforms;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRP; varying vec3 vRN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRP = position; vRN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vRP; varying vec3 vRN; uniform sampler2D bumpTex; uniform float bumpK; float skinH = 0.0;
vec3 skinBump(vec3 sp, vec3 N, vec2 dH) {
  vec3 sx = dFdx(sp), sy = dFdy(sp); vec3 R1 = cross(sy, N), R2 = cross(N, sx); float fDet = dot(sx, R1);
  vec3 g = sign(fDet) * (dH.x * R1 + dH.y * R2); return normalize(abs(fDet) * N - g);
}`)
      .replace('#include <map_fragment>', `
vec3 tw = pow(abs(normalize(vRN)), vec3(4.0)); tw /= (tw.x + tw.y + tw.z);
vec3 tp = vRP * 0.9;
diffuseColor *= texture2D(map, tp.zy) * tw.x + texture2D(map, tp.xz) * tw.y + texture2D(map, tp.xy) * tw.z;
skinH = texture2D(bumpTex, tp.zy).r * tw.x + texture2D(bumpTex, tp.xz).r * tw.y + texture2D(bumpTex, tp.xy).r * tw.z;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = skinBump(-vViewPosition, normal, vec2(dFdx(skinH), dFdy(skinH)) * bumpK);');
  };
}
function skinMaterial(scale) {
  const m = new THREE.MeshStandardMaterial({ map: skinTex().map, vertexColors: true, roughness: 0.6, metalness: 0 });
  m.userData.bumpK = 0.03 * scale; patchSkin(m); return m;
}

const GEO = {
  ball: new THREE.SphereGeometry(1, 14, 10), spike: new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0),
  plate: new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), shard: new THREE.OctahedronGeometry(1),
  disc: new THREE.CircleGeometry(1, 20),
};
const MATS = {};
const mat = (k) => MATS[k] ||= ({
  eye: () => new THREE.MeshStandardMaterial({ color: 0x1a0c04, emissive: 0xd8802c, emissiveIntensity: 1.1, roughness: 0.3 }),
  tooth: () => new THREE.MeshStandardMaterial({ color: 0xa08c78, roughness: 0.5 }),
  claw: () => new THREE.MeshStandardMaterial({ color: 0x2a2220, roughness: 0.45 }),
  horn: () => new THREE.MeshStandardMaterial({ color: 0x4a3a32, roughness: 0.6 }),
  crystal: () => new THREE.MeshStandardMaterial({ color: 0x2a1a16, roughness: 0.3, metalness: 0.25 }),
  core: () => burnt(0xff7060, { emissive: 0x4a0a06, roughness: 0.3 }),
  mouth: () => new THREE.MeshStandardMaterial({ color: 0x3a0e0a, roughness: 0.8, side: THREE.DoubleSide }),
  plate: () => burnt(0xb89888, { roughness: 0.7 }),
})[k]();

// ---------- Vorlage ----------
class Tpl {
  constructor() { this.bones = []; this.idx = {}; this.prims = []; this.decor = []; this.legs = []; this.extraHits = []; }
  bone(name, parent, x, y, z) { this.idx[name] = this.bones.length; this.bones.push({ name, parent, rest: new V3(x, y, z) }); }
  cap(bone, a, b, ra, rb, c) { this.prims.push({ bone: this.idx[bone], a, b, ra, rb: rb ?? ra, c, name: bone }); }
  ball(bone, p, r, c) { this.cap(bone, p, p, r, r, c); }
  deco(bone, kind, p, s, rot, m) { this.decor.push({ bone: this.idx[bone], kind, p, s: Array.isArray(s) ? s : [s, s, s], rot: rot || [0, 0, 0], m }); }
}
const hitMul = (S, mul, name) => (/^L\d/.test(name) ? mul.leg ?? 0.7 : /^(head|jaw)/.test(name) ? mul.head ?? 1.5 : /^neck/.test(name) ? mul.neck ?? 1 : /^tail/.test(name) ? mul.tail ?? 0.8 : mul.body ?? 1);

function ik(hip, tgt, L1, L2, pole, knee, ank) {
  const d = Y.copy(tgt).sub(hip), len = d.length() || 1e-3, dist = clamp(len, Math.abs(L1 - L2) + 0.02, L1 + L2 - 0.005);
  d.multiplyScalar(1 / len);
  ank.copy(hip).addScaledVector(d, dist);
  const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const p = Z.copy(pole).addScaledVector(d, -pole.dot(d)); if (p.lengthSq() < 1e-6) p.set(0, 1, 0); p.normalize();
  knee.copy(hip).addScaledVector(d, a).addScaledVector(p, h);
}

// ---------- Vierbeiner / Insekt (allgemein) ----------
function quad(S, o) {
  const T = new Tpl(), skin = col(S.color), acc = col(S.accent), H = o.H;
  T.cfg = o; T.S = S;
  T.bone('root', null, 0, H, 0);
  const cy = H + (o.chestY || 0);
  T.bone('chest', 'root', 0, cy, o.chest[0]);
  const J = [new V3(0, cy, o.chest[0])], R = [o.chest[1] * 0.7];
  let prev = 'chest';
  o.neck.forEach(([dy, dz, r], i) => {
    const p = J[i].clone().add(new V3(0, dy, dz)); J.push(p); R.push(r);
    const nm = i === o.neck.length - 1 ? 'head' : 'neck' + (i + 1);
    T.bone(nm, prev, p.x, p.y, p.z); prev = nm;
  });
  const names = ['chest', ...o.neck.map((_, i) => (i === o.neck.length - 1 ? 'head' : 'neck' + (i + 1)))];
  // Rumpf
  const rz = o.rump[0], rr = o.rump[1];
  T.ball('root', [0, H, rz], rr, skin);
  T.cap('root', [0, H, rz], [0, cy, o.chest[0]], o.mid, o.mid, skin);
  T.ball('chest', [0, cy, o.chest[0]], o.chest[1], skin);
  if (o.hump) T.ball('root', o.hump.p, o.hump.r, skin);
  if (o.shoulder) T.ball('chest', o.shoulder.p, o.shoulder.r, acc);
  // Hals
  for (let i = 0; i < names.length - 1; i++) T.cap(names[i], J[i].toArray(), J[i + 1].toArray(), R[i], R[i + 1], i % 2 ? acc : skin);
  // Kopf + Kiefer
  const hp = J[J.length - 1], hd = o.head;
  T.cap('head', hp.toArray(), [hp.x, hp.y - 0.01, hp.z + hd.len * 0.55], hd.r, hd.r * 0.82, acc);
  T.cap('head', [hp.x, hp.y - 0.01, hp.z + hd.len * 0.5], [hp.x, hp.y - 0.02, hp.z + hd.len], hd.r * 0.8, hd.r * 0.5, acc);
  T.bone('jaw', 'head', hp.x, hp.y - hd.r * 0.45, hp.z + hd.len * 0.12);
  T.cap('jaw', [hp.x, hp.y - hd.r * 0.45, hp.z + hd.len * 0.12], [hp.x, hp.y - hd.r * 0.55, hp.z + hd.len * 0.95], hd.r * 0.42, hd.r * 0.26, acc);
  for (const d of [-1, 1]) {
    T.deco('head', 'ball', [d * hd.r * 0.78, hp.y + hd.r * 0.42, hp.z + hd.len * 0.38], hd.r * 0.17, null, 'eye');
    for (let k = 0; k < 4; k++) {
      const z = hp.z + hd.len * (0.45 + k * 0.14);
      T.deco('head', 'spike', [d * hd.r * 0.42, hp.y - hd.r * 0.28, z], [hd.r * 0.09, hd.r * 0.5, hd.r * 0.09], [Math.PI, 0, 0], 'tooth');
      T.deco('jaw', 'spike', [d * hd.r * 0.36, hp.y - hd.r * 0.62, z - 0.02], [hd.r * 0.08, hd.r * 0.42, hd.r * 0.08], null, 'tooth');
    }
  }
  if (o.horns) for (const d of o.horns.sides || [-1, 1]) T.deco('head', 'spike', [d * hd.r * 0.7, hp.y + hd.r * 0.5, hp.z + hd.len * 0.1], [hd.r * 0.28, o.horns.len, hd.r * 0.28], [-0.5, 0, -d * 0.7], 'horn');
  // Schwanz
  const tl = o.tail; let tp = new V3(0, H + (tl.y || 0), rz - rr * 0.65), tprev = 'root';
  for (let i = 0; i < tl.n; i++) {
    const nm = 'tail' + (i + 1), nx = tp.clone().add(new V3(0, (tl.dy ?? -0.02) * (i + 1) * (i > 1 ? -0.6 : 1), -tl.len));
    T.bone(nm, tprev, tp.x, tp.y, tp.z);
    const r0 = tl.r * Math.pow(tl.taper ?? 0.72, i), r1 = tl.r * Math.pow(tl.taper ?? 0.72, i + 1);
    T.cap(nm, tp.toArray(), nx.toArray(), r0, r1, i % 2 ? acc : skin);
    tprev = nm; tp = nx;
  }
  if (o.club) { T.ball('tail' + tl.n, tp.toArray(), o.club, acc); for (let k = 0; k < 6; k++) { const a = k * 1.047; T.deco('tail' + tl.n, 'spike', [Math.cos(a) * o.club * 0.8, tp.y + Math.sin(a) * o.club * 0.8, tp.z], [o.club * 0.2, o.club * 0.9, o.club * 0.2], [0, 0, a - Math.PI / 2], 'horn'); } }
  // Schwachpunkt am Hinterleib
  const cp = [0, H + 0.08, rz - rr * 0.92], cr = o.core;
  T.deco('root', 'ball', cp, cr, null, 'core'); T.core = true;
  T.extraHits.push({ bone: 'root', a: cp, b: cp, r: cr * 1.25, m: 2.5 });
  // Beine
  const rows = [...new Set(o.pairs.map((p) => p.z))].sort((a, b) => b - a);
  o.pairs.forEach((p, pi) => {
    for (const sx of [-1, 1]) {
      const id = 'L' + pi + (sx > 0 ? 'R' : 'L'), hip = new V3(sx * p.x, H + p.hy, p.z);
      const fz = p.z + (p.fz || 0), ankle = new V3(sx * p.out, p.ankleH, fz), toe = new V3(sx * p.out, 0.03, fz + p.foot);
      const pole = new V3(p.pole[0] * sx, p.pole[1], p.pole[2]), knee = new V3(), ak = new V3();
      ik(hip, ankle, p.L1, p.L2, pole, knee, ak);
      const [r1, r2, r3, r4] = p.r;
      T.bone(id + 'a', null, hip.x, hip.y, hip.z); T.bone(id + 'b', null, knee.x, knee.y, knee.z); T.bone(id + 'c', null, ak.x, ak.y, ak.z);
      T.cap(id + 'a', hip.toArray(), knee.toArray(), r1, r2, i2(pi) ? acc : skin);
      T.cap(id + 'b', knee.toArray(), ak.toArray(), r2, r3, skin);
      T.cap(id + 'c', ak.toArray(), toe.toArray(), r3, r4, acc);
      for (let k = -1; k <= 1; k++) T.deco(id + 'c', 'spike', [toe.x + k * r4 * 0.8, toe.y, toe.z + r4 * 0.4], [r4 * 0.3, r4 * 1.6, r4 * 0.3], [Math.PI / 2 + 0.25, 0, k * 0.2], 'claw');
      T.legs.push({
        names: [id + 'a', id + 'b', id + 'c'], attach: p.attach, hipRel: hip.clone(), L1: p.L1, L2: p.L2, pole, ankleH: p.ankleH, foot: p.foot,
        home: [sx * p.out, fz], side: sx, row: rows.indexOf(p.z), group: (rows.indexOf(p.z) + (sx > 0 ? 1 : 0)) % 2, front: p.attach === 'chest' || p.z === rows[0],
        stride: p.stride, liftH: p.lift, rest: [knee.clone().sub(hip), ak.clone().sub(knee), toe.clone().sub(ak)],
      });
    }
  });
  for (const l of T.legs) l.hipRel.sub(T.bones[T.idx[l.attach]].rest);
  o.extras?.(T, { skin, acc, H, rz, rr, cy, hp });
  return finish(T, S, o.mul || {}, o.cell || 0.052, o.legColor);
}
const i2 = (i) => i % 2 === 0;

// ---------- Wurm ----------
function worm(S, mother) {
  const T = new Tpl(), skin = col(S.color), acc = col(S.accent), N = 11, sp = 0.55;
  T.cfg = { worm: true }; T.S = S;
  for (let i = 0; i < N; i++) T.bone('w' + i, null, 0, 0, -i * sp);
  const rad = (i) => (mother ? 0.7 : 0.62) - i * 0.03;
  for (let i = 0; i < N; i++) {
    const p = [0, 0, -i * sp], q = [0, 0, -(i + 1) * sp];
    T.ball('w' + i, p, rad(i), i % 2 ? acc : skin);
    if (i < N - 1) T.cap('w' + i, p, q, rad(i) * 0.86, rad(i + 1) * 0.86, skin);
    for (let k = 0; k < (mother ? 5 : 4); k++) {
      const a = 0.4 + k * (Math.PI - 0.8) / ((mother ? 5 : 4) - 1);
      T.deco('w' + i, 'spike', [Math.cos(a) * rad(i) * 0.9, Math.sin(a) * rad(i) * 0.9, -i * sp], [rad(i) * 0.1, rad(i) * (mother ? 0.7 : 0.5), rad(i) * 0.1], [0, 0, a - Math.PI / 2], 'horn');
    }
  }
  const r0 = rad(0);
  // Maul: dunkler Schlund vorn am Kopf, zwei Zahnkränze (öffnen sich beim Angriff, siehe setWorm)
  T.r0 = r0;
  T.deco('w0', 'disc', [0, 0, r0 * 0.93], [r0 * 0.46, r0 * 0.46, 1], null, 'mouth'); T.decor[T.decor.length - 1].maw = { disc: true };
  const tooth = (a, rr, len, wd, inw) => {
    const z = Math.sqrt(Math.max(0.05, r0 * r0 - rr * rr)) * 0.96;
    T.deco('w0', 'spike', [Math.cos(a) * rr, Math.sin(a) * rr, z], [wd, len, wd], null, 'tooth');
    T.decor[T.decor.length - 1].maw = { a, rr, z, inw };
  };
  for (let k = 0; k < 16; k++) tooth(k * 0.3927 + 0.1, r0 * 0.5, r0 * 0.5, r0 * 0.065, 0.5);
  for (let k = 0; k < 10; k++) tooth(k * 0.6283 + 0.3, r0 * 0.3, r0 * 0.34, r0 * 0.05, 0.6);
  T.deco('w0', 'ball', [0, 0, r0 * 0.8], r0 * 0.2, null, 'core'); T.core = true;
  T.extraHits.push({ bone: 'w0', a: [0, 0, r0 * 0.7], b: [0, 0, r0 * 0.7], r: r0 * 0.3, m: 2.5 });
  return finish(T, S, { head: 2.2, body: 0.8 }, 0.06, null, 9);
}

function finish(T, S, mul, cell, _lc, forceR) {
  T.inv = T.bones.map((b) => new THREE.Matrix4().makeTranslation(-b.rest.x, -b.rest.y, -b.rest.z));
  T.geo = skinSurface(T.prims, T.bones.length, cell, cell * 2.6);
  T.geo.computeBoundingSphere();
  T.hits = [];
  for (const p of T.prims) {
    const r = Math.max(p.ra, p.rb); if (r < 0.035) continue;
    const rest = T.bones[p.bone].rest, nm = p.name;
    T.hits.push({ bi: p.bone, a: new V3(...p.a).sub(rest), b: new V3(...p.b).sub(rest), r: r * 0.95, m: hitMul(S, mul, nm) });
  }
  for (const h of T.extraHits) { const rest = T.bones[T.idx[h.bone]].rest; T.hits.push({ bi: T.idx[h.bone], a: new V3(...h.a).sub(rest), b: new V3(...h.b).sub(rest), r: h.r, m: h.m }); }
  let R = 0; for (const p of T.prims) R = Math.max(R, Math.hypot(p.a[0], p.a[1] - T.bones[0].rest.y, p.a[2]) + p.ra, Math.hypot(p.b[0], p.b[1] - T.bones[0].rest.y, p.b[2]) + p.rb);
  T.R = forceR || R + 0.6;
  for (const l of T.legs) {
    l.q0 = l.rest.map((d) => quatZX(d, l.pole, new THREE.Quaternion()).invert());
  }
  return T;
}

const UPY = new V3(0, 1, 0);
const TPL = {};
export function template(id, S) {
  if (TPL[id]) return TPL[id];
  const sp = SP[id];
  return (TPL[id] = sp.worm ? worm(S, id === 'mother') : quad(S, sp));
}

// Arten (Einheiten; +z vorwärts)
const leg = (o) => ({ attach: 'root', stride: 0.22, lift: 0.14, ...o });
const SP = {
  skitter: {
    H: 0.4, rump: [-0.5, 0.27], chest: [0.42, 0.22], mid: 0.2, neck: [[0.0, 0.24, 0.1]], head: { r: 0.15, len: 0.36 }, tail: { n: 3, len: 0.3, r: 0.1, dy: -0.01 }, core: 0.13, cell: 0.036,
    pairs: [leg({ z: 0.38, x: 0.17, hy: -0.07, out: 0.6, fz: 0.12, ankleH: 0.03, L1: 0.42, L2: 0.52, r: [0.06, 0.04, 0.03, 0.026], pole: [0.7, 1, 0.1], foot: 0.1, attach: 'chest', stride: 0.2, lift: 0.18 }),
      leg({ z: 0.0, x: 0.2, hy: -0.07, out: 0.68, fz: 0, ankleH: 0.03, L1: 0.42, L2: 0.52, r: [0.06, 0.04, 0.03, 0.026], pole: [0.7, 1, 0], foot: 0.1, stride: 0.2, lift: 0.18 }),
      leg({ z: -0.4, x: 0.18, hy: -0.07, out: 0.62, fz: -0.12, ankleH: 0.03, L1: 0.42, L2: 0.52, r: [0.06, 0.04, 0.03, 0.026], pole: [0.7, 1, -0.1], foot: 0.1, stride: 0.2, lift: 0.18 })],
    extras(T, e) { for (let i = 0; i < 4; i++) T.deco('root', 'spike', [0, e.H + 0.24, 0.2 - i * 0.3], [0.04, 0.16, 0.04], [-0.3, 0, 0], 'horn'); for (const d of [-1, 1]) T.deco('head', 'spike', [d * 0.05, e.hp.y - 0.04, e.hp.z + 0.34], [0.02, 0.15, 0.02], [Math.PI / 2, 0, d * 0.35], 'tooth'); },
  },
  grazer: {
    H: 0.95, rump: [-0.45, 0.34], chest: [0.38, 0.35], mid: 0.32, hump: { p: [0, 1.22, -0.1], r: 0.3 }, neck: [[0.22, 0.28, 0.16], [0.24, 0.22, 0.13], [0.04, 0.15, 0.11]], head: { r: 0.13, len: 0.32 }, tail: { n: 2, len: 0.3, r: 0.08 }, core: 0.16,
    pairs: [leg({ z: 0.38, x: 0.18, hy: -0.12, out: 0.22, ankleH: 0.09, L1: 0.5, L2: 0.52, r: [0.12, 0.08, 0.06, 0.07], pole: [0.1, 0.2, 1], foot: 0.13, attach: 'chest', stride: 0.28, lift: 0.18 }),
      leg({ z: -0.45, x: 0.18, hy: -0.12, out: 0.22, ankleH: 0.09, L1: 0.5, L2: 0.52, r: [0.14, 0.08, 0.06, 0.07], pole: [0.1, 0.2, -1], foot: 0.13, stride: 0.28, lift: 0.18 })],
  },
  tank: {
    H: 0.7, rump: [-0.5, 0.5], chest: [0.42, 0.46], mid: 0.48, neck: [[-0.06, 0.3, 0.2]], head: { r: 0.2, len: 0.38 }, tail: { n: 3, len: 0.38, r: 0.2, dy: -0.01 }, club: 0.3, core: 0.22, mul: { head: 0.4, body: 0.35, neck: 0.6, tail: 0.6, leg: 0.5 },
    pairs: [leg({ z: 0.42, x: 0.4, hy: -0.1, out: 0.5, ankleH: 0.1, L1: 0.3, L2: 0.33, r: [0.15, 0.11, 0.1, 0.12], pole: [1, 0.3, 0.4], foot: 0.16, attach: 'chest', stride: 0.2, lift: 0.1 }),
      leg({ z: -0.5, x: 0.4, hy: -0.1, out: 0.52, ankleH: 0.1, L1: 0.3, L2: 0.33, r: [0.17, 0.12, 0.1, 0.12], pole: [1, 0.3, -0.4], foot: 0.16, stride: 0.2, lift: 0.1 })],
    extras(T, e) {
      for (let i = 0; i < 5; i++) { const z = 0.5 - i * 0.28, ch = z > 0.1; T.deco(ch ? 'chest' : 'root', 'plate', [0, e.H + 0.46 - Math.abs(z) * 0.1, z], [0.52, 0.22, 0.2], [-0.1, 0, 0], 'plate'); }
      for (let i = 0; i < 5; i++) T.deco(i < 2 ? 'chest' : 'root', 'spike', [0, e.H + 0.62, 0.5 - i * 0.28], [0.07, 0.32, 0.07], [-0.4, 0, 0], 'horn');
    },
  },
  night: {
    H: 0.78, chestY: 0.06, rump: [-0.5, 0.2], chest: [0.36, 0.25], mid: 0.15, neck: [[0.08, 0.3, 0.13], [-0.04, 0.28, 0.11]], head: { r: 0.12, len: 0.44 }, tail: { n: 4, len: 0.32, r: 0.08, dy: -0.01 }, core: 0.13, mul: { head: 1.5, leg: 0.7 },
    pairs: [leg({ z: 0.36, x: 0.14, hy: -0.05, out: 0.17, ankleH: 0.06, L1: 0.44, L2: 0.47, r: [0.09, 0.055, 0.04, 0.045], pole: [0.2, 0.1, 1], foot: 0.14, attach: 'chest', stride: 0.3, lift: 0.2 }),
      leg({ z: -0.5, x: 0.13, hy: -0.05, out: 0.16, ankleH: 0.06, L1: 0.44, L2: 0.47, r: [0.1, 0.055, 0.04, 0.045], pole: [0.2, 0.1, -1], foot: 0.14, stride: 0.3, lift: 0.2 })],
    extras(T, e) { for (let i = 0; i < 7; i++) T.deco(i < 3 ? 'chest' : 'root', 'spike', [0, e.cy + 0.2 - i * 0.02, 0.4 - i * 0.18], [0.04, 0.3 - i * 0.02, 0.04], [-0.9, 0, 0], 'horn'); },
  },
  koloss: {
    H: 1.12, chestY: 0.08, rump: [-0.55, 0.52], chest: [0.5, 0.66], mid: 0.55, shoulder: { p: [0, 1.55, 0.3], r: 0.4 }, neck: [[0.02, 0.36, 0.3]], head: { r: 0.3, len: 0.56 }, tail: { n: 3, len: 0.48, r: 0.26 }, core: 0.24,
    horns: { len: 0.55 }, mul: { head: 1.5, body: 1, leg: 0.6 },
    pairs: [leg({ z: 0.5, x: 0.42, hy: -0.12, out: 0.5, ankleH: 0.12, L1: 0.55, L2: 0.6, r: [0.24, 0.17, 0.13, 0.15], pole: [0.5, 0.2, 1], foot: 0.2, attach: 'chest', stride: 0.3, lift: 0.14 }),
      leg({ z: -0.55, x: 0.42, hy: -0.12, out: 0.5, ankleH: 0.12, L1: 0.55, L2: 0.6, r: [0.26, 0.18, 0.13, 0.15], pole: [0.5, 0.2, -1], foot: 0.2, stride: 0.3, lift: 0.14 })],
    extras(T, e) { for (let i = 0; i < 8; i++) T.deco(i < 4 ? 'chest' : 'root', 'shard', [(noise(i, 1) - 0.5) * 0.5, e.H + 0.9 - i * 0.02, 0.7 - i * 0.2], [0.09, 0.4, 0.09], [noise(i, 4) - 0.5, 0, noise(i, 5) - 0.5], 'crystal'); },
  },
  worm: { worm: true }, mother: { worm: true },
};
SP.larva = SP.skitter;
SP.brood = {
  ...SP.tank, mul: { head: 0.7, body: 0.45, neck: 0.8, tail: 0.6, leg: 0.6 },
  extras(T, e) {
    SP.tank.extras(T, e);
    for (let k = 0; k < 6; k++) { const sd = k % 2 ? 1 : -1; T.deco('root', 'ball', [sd * 0.27, e.H + 0.36, -0.1 - Math.floor(k / 2) * 0.23], 0.13 + (k % 3) * 0.015, null, 'core'); }
  },
};

// ---------- Instanz ----------
const tA = new V3(), tB = new V3(), tC = new V3(), tK = new V3(), tN = new V3(), tG = new V3(), tD = new V3(), tQ = new THREE.Quaternion(), mA = new THREE.Matrix4();
const UP = new V3(0, 1, 0);
function segDist2(p, a, b) {
  tD.copy(b).sub(a); const l = tD.lengthSq();
  let t = l ? tG.copy(p).sub(a).dot(tD) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  return tG.copy(a).addScaledVector(tD, t).distanceToSquared(p);
}

export class Rig {
  constructor(T, c, G) {
    this.T = T; this.c = c; this.G = G; this.clock = Math.random() * 20; this.v = 0; this.cycle = 0; this.frozen = false; this.dd = 0;
    this.py = 0; this.pitch = 0; this.roll = 0; this.look = 0; this.graze = 0; this.gseed = Math.random() * 100;
    const g = c.g;
    this.bones = T.bones.map((b) => { const o = new THREE.Bone(); o.name = b.name; return o; });
    this.loc = T.bones.map((b) => (b.parent ? b.rest.clone().sub(T.bones[T.idx[b.parent]].rest) : b.rest.clone()));
    T.bones.forEach((b, i) => { (b.parent ? this.bones[T.idx[b.parent]] : g).add(this.bones[i]); this.bones[i].position.copy(this.loc[i]); });
    this.mat = skinMaterial(c.scale);
    this.mesh = new THREE.SkinnedMesh(T.geo, this.mat);
    this.mesh.bind(new THREE.Skeleton(this.bones, T.inv), new THREE.Matrix4());
    this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    g.add(this.mesh);
    this.core = null;
    const addDecor = (d) => {
      const m = new THREE.Mesh(GEO[d.kind], mat(d.m)), b = this.bones[d.bone];
      m.position.copy(new V3(...d.p).sub(T.bones[d.bone].rest)); m.scale.set(...d.s); m.rotation.set(...d.rot); m.castShadow = true;
      b.add(m); return m;
    };
    this.maw = [];
    for (const d of T.decor) { const m = addDecor(d); if (d.m === 'core') this.core = m; if (d.maw) this.maw.push({ m, ...d.maw }); }
    if ((c.elite || c.S.boss) && !T.cfg.worm) {
      const H = T.cfg.H, rr = T.cfg.rump[1];
      for (let i = 0; i < 9; i++) addDecor({ bone: T.idx.root, kind: 'shard', p: [(noise(i, 1) - 0.5) * rr * 1.2, H + rr * 0.85, (noise(i, 3) - 0.6) * 1.1], s: [0.06, 0.26, 0.06], rot: [noise(i, 4) - 0.5, 0, noise(i, 5) - 0.5], m: 'crystal' });
    }
    this.legs = T.legs.map((d) => ({ d, bi: d.names.map((n) => T.idx[n]), fx: 0, fz: 0, step: null, lift: 0, extra: 0 }));
    this.rootI = T.idx.root; this.chestI = T.idx.chest;
    this.side = c.side;
    for (const k of ['head', 'jaw', 'neck1', 'neck2', 'tail1', 'tail2', 'tail3', 'tail4', 'chest', 'root']) this[k] = this.bones[T.idx[k]];
    this.tails = [1, 2, 3, 4].map((i) => this.bones[T.idx['tail' + i]]).filter(Boolean);
  }
  // Weltposition -> lokal (Einheiten)
  gr(c, wx, wz) { return (height(wx, wz) - c.y) / c.scale; }
  init(c) {
    c.g.position.set(c.x, c.y, c.z); c.g.rotation.y = c.yaw; c.g.scale.setScalar(c.scale);
    if (this.T.cfg.worm) return;
    const cos = Math.cos(c.yaw), sin = Math.sin(c.yaw), s = c.scale;
    for (const L of this.legs) { L.fx = c.x + (L.d.home[0] * cos + L.d.home[1] * sin) * s; L.fz = c.z + (-L.d.home[0] * sin + L.d.home[1] * cos) * s; }
    this.update(c, 0, 0, null);
  }
  gMat(bone, out) { out.copy(bone.matrix); let p = bone.parent; while (p && p !== this.c.g) { out.premultiply(p.matrix); p = p.parent; } return out; }

  update(c, dt, speed, pp) {
    if (this.frozen) return;
    const T = this.T, s = c.scale, S = c.S, g = c.g, dead = c.dead;
    this.clock += dt;
    if (pp) { const dd = Math.hypot(pp.x - c.x, pp.z - c.z); this.mesh.castShadow = dd < 55 + s * 14; }
    const t = this.clock, f = c.flinch || 0;
    this.mat.emissive.setRGB(f * 0.5, f * 0.14, f * 0.05);
    const cos = Math.cos(c.yaw), sin = Math.sin(c.yaw);
    const v = (this.v = lerp(this.v, speed / s, 1 - Math.exp(-dt * 6)));
    const mv = clamp(speed / (S.speed * 0.5));
    this.cycle += dt * (2.5 + clamp(v, 0, 8) * 1.6);
    if (dead) this.dd = Math.min(1, this.dd + dt / 1.3);
    const e = 1 - Math.pow(1 - this.dd, 3);
    // --- Füße ---
    const stepping = [false, false];
    for (const L of this.legs) if (L.step) stepping[L.d.group] = true;
    const dBase = 0.13 + 0.12 * Math.sqrt(s);
    for (const L of this.legs) {
      const d = L.d, lead = clamp(v, 0, 6) * 0.05, hx = d.home[0], hz = d.home[1] + lead;
      const th = d.stride * (0.45 + clamp(v / (2.2 * (d.L1 + d.L2)), 0, 1));
      const dx = (L.fx - c.x) / s, dz = (L.fz - c.z) / s, lx = dx * cos - dz * sin, lz = dx * sin + dz * cos;
      if (!L.step && !dead) {
        const dev = Math.hypot((lx - hx) * 2.6, lz - hz);
        if ((dev > th && (!stepping[1 - d.group] || v > 3.5)) || dev > th * 1.8) {
          const dur = clamp(Math.max(dBase * 0.9, 0.9 * th / Math.max(v, 0.3)), 0.09, 0.5) * (S.boss ? 1.1 : 1), tz = hz + v * dur * 0.75 + th * 0.3 * clamp(v / 1.5);
          L.step = { t: 0, dur, x0: L.fx, z0: L.fz, x1: c.x + (hx * cos + tz * sin) * s, z1: c.z + (-hx * sin + tz * cos) * s };
          stepping[d.group] = true;
        }
      }
      if (L.step) {
        const st = L.step; st.t += dt / st.dur;
        const u = Math.min(st.t, 1), k = u * u * (3 - 2 * u);
        L.fx = lerp(st.x0, st.x1, k); L.fz = lerp(st.z0, st.z1, k); L.lift = Math.sin(Math.PI * u) * d.liftH;
        if (st.t >= 1) { L.step = null; L.lift = 0; if (s >= 1.8 && dist2(c, this.G) < 120) this.G?.dust?.(L.fx, height(L.fx, L.fz) + 0.2, L.fz, 2, 1.2); if (s >= 1 && dist2(c, this.G) < 110) this.G?.prints?.claw(L.fx, L.fz, c.yaw + Math.PI, Math.min(s, 3)); }
      }
    }
    // --- Körperlage aus den Füßen ---
    let sum = 0, fS = 0, fN = 0, rS = 0, rN = 0, lS = 0, lN = 0, pS = 0, pN = 0, zF = 0, zR = 0;
    for (const L of this.legs) {
      const y = this.gr(c, L.fx, L.fz) + L.lift * 0.5; sum += y;
      if (L.d.attach === 'chest') { fS += y; fN++; zF = L.d.home[1]; } else { rS += y; rN++; zR = L.d.home[1]; }
      if (L.d.side > 0) { pS += y; pN++; } else { lS += y; lN++; }
    }
    const nL = this.legs.length, meanY = sum / nL;
    const pitchT = fN && rN ? clamp(Math.atan2(fS / fN - rS / rN, Math.max(0.3, zF - zR)), -0.5, 0.5) : 0;
    const rollT = pN && lN ? clamp(Math.atan2(pS / pN - lS / lN, 2 * Math.abs(this.legs[0].d.home[0])), -0.35, 0.35) : 0;
    const k8 = 1 - Math.exp(-dt * 8);
    this.pitch = lerp(this.pitch, pitchT, k8); this.roll = lerp(this.roll, rollT, k8); this.py = lerp(this.py, meanY, k8);
    // --- Ausdruck ---
    const wd = S.boss ? 0.5 : 0.26;
    const rear = Math.max(c.wind > 0 ? smooth(0, 1, 1 - c.wind / wd) : 0, c.rearAmt || 0);
    const lp = c.lunge > 0 ? 1 - c.lunge / 0.35 : 0, thrust = c.lunge > 0 ? Math.sin(Math.PI * lp) : 0;
    const angry = c.alert > 0 && c.target ? 1 : 0;
    let ang = 0;
    if (pp) { const dx = pp.x - c.x, dz = pp.z - c.z; ang = clamp(Math.atan2(dx * cos - dz * sin, dx * sin + dz * cos), -1, 1); }
    const lookT = angry && pp ? ang : Math.sin(t * 0.37 + this.gseed) * 0.35;
    this.look = lerp(this.look, lookT, 1 - Math.exp(-dt * (angry ? 7 : 2)));
    const idle = speed < 0.1 && !angry && !dead;
    const grazeT = S.temper === 'prey' && idle ? (Math.sin(t * 0.35 + this.gseed) > 0.2 ? 1 : 0) : 0;
    this.graze = lerp(this.graze, grazeT, 1 - Math.exp(-dt * 2));
    const stalk = S.stalk && angry ? 0.3 : 0;
    const L0 = this.look;
    // --- Knochen (FK) ---
    const root = this.root, chest = this.chest;
    root.position.copy(this.loc[this.rootI]);
    root.position.y += lerp(this.py + Math.abs(Math.sin(this.cycle)) * 0.012 * mv, T.cfg.rump[1] * 0.85 - T.cfg.H + this.py * 0.2, e) + (f ? -0.02 * f : 0);
    root.position.z += 0.22 * thrust - 0.06 * rear - 0.07 * f;
    root.rotation.set(-this.pitch - 0.1 * rear + 0.14 * thrust + 0.08 * f, Math.sin(this.cycle) * 0.035 * mv, this.roll + this.side * 1.25 * e);
    chest.position.copy(this.loc[this.chestI]); chest.position.y += Math.sin(t * 1.7) * 0.006 * (1 - e);
    chest.rotation.set(0.05 * thrust, -Math.sin(this.cycle) * 0.05 * mv, 0);
    const nk = [this.neck1, this.neck2].filter(Boolean), neckN = nk.length + 1;
    const dn = (-0.5 * rear + 0.55 * thrust - 0.4 * f + stalk + this.graze * 0.75 + e * 0.5) / neckN;
    for (const b of nk) b.rotation.set(dn, L0 * 0.34, 0);
    this.head.rotation.set(dn + this.graze * 0.2 + (angry && !stalk ? -0.1 : 0), L0 * 0.34, Math.sin(t * 0.8 + this.gseed) * 0.03);
    const jaw = 0.06 + angry * 0.16 + 0.5 * rear + 0.9 * Math.sin(Math.PI * clamp(lp * 1.3)) * (c.lunge > 0 ? 1 : 0) + e * 0.55 + (S.temper === 'prey' ? 0.02 * Math.sin(t * 2.5) * this.graze : 0);
    this.jaw.rotation.set(jaw, 0, 0);
    this.tails.forEach((b, i) => {
      b.position.copy(this.loc[T.idx['tail' + (i + 1)]]);
      b.rotation.set(0.04 * Math.sin(t * 1.3 + i) + e * 0.25, Math.sin(this.cycle * 0.5 + i * 0.9) * (0.08 + 0.22 * mv) + Math.sin(t * 0.9 + i) * 0.05 + (c.flinch ? c.flinch * 0.3 : 0), 0);
    });
    g.updateMatrixWorld(true);
    // --- Beine (IK) ---
    this.gMat(root, mA); const mRoot = mA.clone(); this.gMat(chest, mA); const mChest = mA.clone();
    for (const L of this.legs) {
      const d = L.d, hip = tA.copy(d.hipRel).applyMatrix4(d.attach === 'chest' ? mChest : mRoot);
      const front = d.attach === 'chest';
      L.extra = lerp(L.extra, S.boss && front ? 0.95 * rear + (c.lunge > 0 ? 0.95 * (1 - lp) : 0) : 0, 1 - Math.exp(-dt * 14));
      const gy = this.gr(c, L.fx, L.fz);
      const lx = ((L.fx - c.x) / s) * cos - ((L.fz - c.z) / s) * sin, lz = ((L.fx - c.x) / s) * sin + ((L.fz - c.z) / s) * cos;
      const ank = tB.set(lx, gy + d.ankleH + L.lift + L.extra, lz);
      if (e > 0) { tK.set(hip.x + d.side * 0.25, Math.max(gy + 0.06, hip.y - 0.3), hip.z + 0.1 * (front ? 1 : -1)); ank.lerp(tK, e); }
      const knee = tC, ak = tK;
      ik(hip, ank, d.L1, d.L2, d.pole, knee, ak);
      const toe = tN.set(ak.x, ak.y - d.ankleH + 0.03 + L.lift * 0.35 + L.extra * 0.5, ak.z + d.foot);
      const [ia, ib, ic] = L.bi;
      this.setBone(ia, hip, tD.copy(knee).sub(hip), d.pole, d.q0[0]);
      this.setBone(ib, knee, tD.copy(ak).sub(knee), d.pole, d.q0[1]);
      this.setBone(ic, ak, tD.copy(toe).sub(ak), d.pole, d.q0[2]);
    }
    g.updateMatrixWorld(true);
    if (dead && this.dd >= 1) { this.frozen = true; this.mat.emissive.setRGB(0, 0, 0); }
  }
  setBone(i, pos, dir, hint, q0inv) { const b = this.bones[i]; b.position.copy(pos); quatZX(dir, hint, tQ); b.quaternion.copy(tQ).multiply(q0inv); }

  // Grabschlund / Dünenmutter: Kette aus Knochen entlang einer Kurve (Meter relativ zum Ursprung)
  setWorm(c, P) {
    const s = c.scale, n = P.length;
    for (let i = 0; i < n; i++) {
      const b = this.bones[i]; b.position.set(P[i].x / s, P[i].y / s, P[i].z / s);
      const a = P[Math.max(i - 1, 0)], z = P[Math.min(i + 1, n - 1)];
      tD.set(a.x - z.x, a.y - z.y, a.z - z.z); if (tD.lengthSq() < 1e-8) tD.set(0, 0, 1);
      quatZY(tD, UP, tQ); b.quaternion.copy(tQ);
    }
    // Maul öffnen/schließen
    const o = c.mawOpen || 0, r0 = this.T.r0;
    for (const t of this.maw) {
      if (t.disc) { const k = r0 * 0.46 * (1 + o * 0.4); t.m.scale.set(k, k, 1); continue; }
      const rr = t.rr * (1 + o * 0.7), tilt = t.inw * (1 - o * 1.6);
      t.m.position.set(Math.cos(t.a) * rr, Math.sin(t.a) * rr, t.z - o * r0 * 0.08);
      tD.set(-Math.cos(t.a) * tilt, -Math.sin(t.a) * tilt, 1).normalize();
      t.m.quaternion.setFromUnitVectors(UPY, tD);
    }
    this.mat.emissive.setRGB((c.flinch || 0) * 0.5, (c.flinch || 0) * 0.14, (c.flinch || 0) * 0.05);
    c.g.updateMatrixWorld(true);
  }

  // Trefferprüfung: Multiplikator des nächstliegenden Knochen-Volumens, 0 = daneben
  test(c, p, last) {
    if (c.dead) return 0;
    const s = c.scale, R = this.T.R * s;
    if ((p.x - c.x) ** 2 + (p.z - c.z) ** 2 + (p.y - c.y - R * 0.4) ** 2 > R * R) return 0;
    const pts = last ? [p, tN.copy(p).add(last).multiplyScalar(0.5), last] : [p];
    const worm = this.T.cfg.worm;
    let best = 0, bn = 1;
    for (const h of this.T.hits) {
      const bm = this.bones[h.bi].matrixWorld, a = tA.copy(h.a).applyMatrix4(bm), b = tB.copy(h.b).applyMatrix4(bm), r = Math.max(h.r * s, 0.17);
      if (worm && a.y + r * 0.5 < height(a.x, a.z)) continue;
      for (const q of pts) { const n = Math.sqrt(segDist2(q, a, b)) / r; if (n < bn) { bn = n; best = h.m; } }
    }
    return best;
  }
  dispose() { this.mat.dispose(); }
}
const dist2 = (c, G) => (G?.camPos ? (c.x - G.camPos.x) ** 2 + (c.z - G.camPos.z) ** 2 : 0);
