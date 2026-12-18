// Chunk-Streaming mit LOD, Gelände-Shader und Objekte je Region
import * as THREE from 'three';
import { height, color, weights, CAVE } from './regions.js';
import { hash, noise, fbm } from './noise.js';
import { poisNear } from './poi.js';

export const CHUNK = 128;

function terrainMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;varying vec3 vN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;vN=normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vW;varying vec3 vN;
float h21(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float detail(vec2 p){float w=vn(p*.21)*5.;return sin(dot(p,vec2(2.9,1.2))+w)*.035+vn(p*2.3)*.05+vn(p*9.)*.012;}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float cd=length(vW-cameraPosition);
float g=vn(vW.xz*14.)*.6+vn(vW.xz*3.1)*.4;
diffuseColor.rgb*=mix(1.,.82+.36*g,exp(-cd*.035));
diffuseColor.rgb*=.9+.2*vn(vW.xz*.045+vec2(vW.y*.11,0.));
float steep=1.-smoothstep(.55,.85,vN.y);
diffuseColor.rgb*=1.-steep*.3*vn(vec2(vW.y*1.3,(vW.x+vW.z)*.08));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
float fade=exp(-length(vW-cameraPosition)*.022);
if(fade>.02){float e=.06;float d0=detail(vW.xz);
vec3 bump=vec3(-(detail(vW.xz+vec2(e,0.))-d0)/e,0.,-(detail(vW.xz+vec2(0.,e))-d0)/e);
normal=normalize(normal+(viewMatrix*vec4(bump*fade*.9,0.)).xyz);}`);
  };
  return m;
}

function buildTerrain(cx, cz, seg) {
  const step = CHUNK / seg, n = seg + 1, x0 = cx * CHUNK, z0 = cz * CHUNK;
  const H = new Float32Array((n + 2) * (n + 2));
  for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++)
    H[(j + 1) * (n + 2) + i + 1] = height(x0 + i * step, z0 + j * step);
  const at = (i, j) => H[(j + 1) * (n + 2) + i + 1];
  const pos = [], nor = [], col = [], idx = [], c = [0, 0, 0];
  const v = new THREE.Vector3();
  const push = (i, j, drop) => {
    const x = x0 + i * step, z = z0 + j * step, h = at(i, j);
    v.set(at(i - 1, j) - at(i + 1, j), 2 * step, at(i, j - 1) - at(i, j + 1)).normalize();
    color(x, z, h, v.y, c);
    pos.push(x, h - drop, z); nor.push(v.x, v.y, v.z); col.push(c[0], c[1], c[2]);
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) push(i, j, 0);
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) {
    const a = j * n + i, b = a + 1, d = a + n, e = d + 1;
    idx.push(a, d, b, b, d, e);
  }
  // Schürzen gegen LOD-Spalten
  const edges = [[(k) => [k, 0], false], [(k) => [k, seg], true], [(k) => [0, k], true], [(k) => [seg, k], false]];
  for (const [f, flip] of edges) {
    const base = pos.length / 3;
    for (let k = 0; k < n; k++) push(...f(k), step * 1.5 + 2);
    for (let k = 0; k < seg; k++) {
      const [i1, j1] = f(k), [i2, j2] = f(k + 1);
      const a = j1 * n + i1, b = j2 * n + i2, s = base + k, t = s + 1;
      if (flip) idx.push(a, s, b, b, s, t); else idx.push(a, b, s, b, t, s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

// ---------- Objekte ----------
function displace(g, amp, freq, seed) {
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + (fbm(v.x * freq + seed + v.y * 1.7, v.z * freq - v.y * 1.3, 3) - 0.5) * amp;
    v.multiplyScalar(k); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
function makeProps() {
  const rock = displace(new THREE.IcosahedronGeometry(1, 3), 1.2, 1.6, 4);
  const crystal = new THREE.LatheGeometry([[0, -0.3], [0.34, 0], [0.3, 2.1], [0, 3]].map((a) => new THREE.Vector2(...a)), 6).toNonIndexed();
  crystal.computeVertexNormals();
  const trunk = new THREE.CylinderGeometry(0.42, 0.75, 6, 11, 8);
  { const p = trunk.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.22 * Math.sin(a * 7 + y * 0.8) + 0.25 * (noise(a * 3, y * 2) - 0.5);
      p.setXYZ(i, p.getX(i) * k + Math.sin(y * 0.6) * 0.35, y + (y > 2.9 ? noise(a * 5, 1) * 1.4 : 0) + 2.6, p.getZ(i) * k);
    } trunk.computeVertexNormals(); }
  const rib = new THREE.TorusGeometry(5, 0.38, 8, 28, Math.PI * 0.72);
  const pillar = displace(new THREE.BoxGeometry(1.4, 7, 1.4, 3, 12, 3).translate(0, 3, 0), 0.08, 1.4, 9);
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, ...o });
  return {
    rock: { geo: rock, mat: M(0xffffff, { flatShading: true }) },
    crystal: { geo: crystal, mat: M(0xdbe8ec, { roughness: 0.06, metalness: 0.15, flatShading: true, emissive: 0x3a4550 }) },
    trunk: { geo: trunk, mat: M(0x8f775f) },
    rib: { geo: rib, mat: M(0xcdbfa5) },
    pillar: { geo: pillar, mat: M(0x2c292d, { roughness: 0.55, metalness: 0.35 }) },
  };
}
const ROCK_TINT = [0xa87448, 0x8a3a26, 0x9d948e, 0x2e2826, 0xcfc9bf, 0x8d7862];

export class World {
  constructor(scene) {
    this.scene = scene;
    this.chunks = new Map();
    this.colliders = new Map();
    this.mat = terrainMaterial();
    this.props = makeProps();
    this.radius = 11;
    this.queue = [];
    this.last = '';
    this.broken = new Set();
    this.damage = new Map();
    this.targets = new Map();
  }
  wanted(px, pz) {
    const cx = Math.floor(px / CHUNK), cz = Math.floor(pz / CHUNK), list = [];
    for (let i = -this.radius; i <= this.radius; i++) for (let j = -this.radius; j <= this.radius; j++) {
      const d = Math.hypot(i, j);
      if (d > this.radius + 0.5) continue;
      const lod = d < 1.6 ? 64 : d < 3.2 ? 32 : d < 6.5 ? 16 : 8;
      list.push({ key: cx + i + ',' + (cz + j), cx: cx + i, cz: cz + j, lod, d });
    }
    return list.sort((a, b) => a.d - b.d);
  }
  update(px, pz, budget = 7) {
    const here = Math.floor(px / CHUNK) + ',' + Math.floor(pz / CHUNK) + ',' + this.radius;
    if (here !== this.last) {
      this.last = here;
      const list = this.wanted(px, pz), keys = new Set(list.map((l) => l.key));
      for (const [k, c] of this.chunks) if (!keys.has(k)) this.remove(k, c);
      this.queue = list.filter((l) => this.chunks.get(l.key)?.lod !== l.lod);
    }
    const t = performance.now();
    while (this.queue.length && performance.now() - t < budget) this.build(this.queue.shift());
  }
  remove(k, c) {
    this.scene.remove(c.group);
    c.group.children.forEach((m) => (m.isInstancedMesh ? m.dispose() : m.geometry.dispose()));
    this.chunks.delete(k); this.colliders.delete(k); this.targets.delete(k);
  }
  build({ key, cx, cz, lod }) {
    const old = this.chunks.get(key);
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(buildTerrain(cx, cz, lod), this.mat);
    mesh.receiveShadow = true; mesh.castShadow = lod >= 32;
    group.add(mesh);
    if (lod >= 16) this.scatter(cx, cz, lod, group, key);
    if (old) this.remove(key, old);
    this.scene.add(group);
    this.chunks.set(key, { group, lod });
  }
  scatter(cx, cz, lod, group, key) {
    const lists = {}, cols = [], targets = [];
    const q = new THREE.Quaternion(), e = new THREE.Euler(), tint = new THREE.Color();
    let serial = 0, lastId = '';
    const add = (type, x, y, z, sx, sy, sz, rx, ry, rz, c) => {
      q.setFromEuler(e.set(rx, ry, rz));
      const list = (lists[type] ||= []), id = (lastId = key + ':' + serial++);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
      if (this.broken.has(id)) { list.push({ m: new THREE.Matrix4().makeScale(0, 0, 0), c }); return; }
      list.push({ m, c });
      // Trefferpunkte für Geschosse
      const t = { id, type, idx: list.length - 1, x, y, z, size: Math.max(sx, sz), pts: null };
      if (type === 'rock') Object.assign(t, { r: sx * 1.05, h: sy * 1.1, y: y - sy * 0.4, hp: sx < 0.5 ? 1 : sx < 1.5 ? 3 : sx < 3 ? 7 : 16, tint: c?.getHex() });
      else if (type === 'crystal') Object.assign(t, { r: sx * 0.5 + 0.3, h: sy * 3, hp: sx < 1.3 ? 1 : sx < 3 ? 3 : 6, tint: 0xd5e4ea });
      else if (type === 'trunk') Object.assign(t, { r: sx * 0.75, h: sy * 6, hp: 3 + sx * 2, tint: 0x8f775f });
      else if (type === 'pillar') Object.assign(t, { r: sx * 0.95, h: sy * 6.5, hp: 4 + sx * 3, tint: 0x3a3438 });
      else Object.assign(t, { r: sx * 0.6, h: sy * 4, hp: 5, tint: 0xcdbfa5, pts: Array.from({ length: 9 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.283) * 5, Math.sin(i * 0.283) * 5, 0).applyMatrix4(m)) });
      targets.push(t);
    };
    for (let i = 0; i < 46; i++) {
      const r = (s) => hash(cx * 97 + i, cz * 89 - i, 100 + s);
      const x = (cx + r(1)) * CHUNK, z = (cz + r(2)) * CHUNK;
      if (Math.hypot(x, z) < 40 || poisNear(x, z, 30).length) continue;
      if (x > CAVE.x0 - 40 && x < CAVE.x1 + 40 && z > CAVE.z0 - 40 && z < CAVE.z1 + 40) continue;
      const w = weights(x, z);
      let reg = 0, acc = 0; const pick = r(3);
      for (let k = 0; k < w.length; k++) { acc += w[k]; if (pick <= acc) { reg = k; break; } }
      const y = height(x, z), big = r(4) > 0.93, a = r(5) * 6.28;
      if (reg === 2 && r(6) < 0.6) {
        const s = big ? 3 + r(7) * 6 : 0.4 + r(7) * 1.3, n = big ? 6 : 3;
        for (let k = 0; k < n; k++) {
          const ss = s * (k ? 0.35 + r(10 + k) * 0.4 : 1);
          add('crystal', x + (k ? Math.cos(k * 2.3) * s * 0.5 : 0), y, z + (k ? Math.sin(k * 2.3) * s * 0.5 : 0), ss, ss * (0.8 + r(20 + k)), ss,
            (r(30 + k) - 0.5) * 0.9, a + k, (r(40 + k) - 0.5) * 0.9);
        }
        if (big) cols.push({ x, z, r: s * 0.55, top: y + s * 3, id: key + ':' + (serial - 6) });
      } else if (reg === 5 && r(6) < 0.45) {
        if (r(8) > 0.9) {
          const s = 1 + r(7) * 1.8;
          for (let k = 0; k < 5; k++) add('rib', x + Math.sin(a) * k * 3.2 * s, height(x + Math.sin(a) * k * 3.2 * s, z + Math.cos(a) * k * 3.2 * s) - s, z + Math.cos(a) * k * 3.2 * s,
            s * (1 - k * 0.09), s * (1 - k * 0.09), s, 0, a, 0.45);
        } else {
          const s = big ? 2.2 + r(7) * 1.5 : 0.6 + r(7);
          add('trunk', x, y - 0.5 * s, z, s, s, s, (r(9) - 0.5) * 0.3, a, (r(11) - 0.5) * 0.3);
          cols.push({ x, z, r: 0.65 * s, top: y + 7 * s, id: lastId });
        }
      } else if (reg === 3 && r(6) < 0.14) {
        const s = 0.8 + r(7) * 1.6;
        add('pillar', x, y - r(8) * 3 * s, z, s, s * (0.5 + r(9)), s, (r(10) - 0.5) * 0.25, a, (r(11) - 0.5) * 0.25);
        cols.push({ x, z, r: s * 0.85, top: y + 6 * s, id: lastId });
      } else {
        if (reg === 0 && r(6) > 0.3) continue;
        if (reg === 4 && r(6) > 0.2) continue;
        const s = big ? 2.5 + r(7) * (reg === 1 ? 6 : 3.5) : 0.15 + r(7) * r(7) * 1.2;
        const sy = s * (0.45 + r(8) * 0.6);
        tint.setHex(ROCK_TINT[reg]).multiplyScalar(0.8 + r(9) * 0.4);
        add('rock', x, y + sy * 0.15, z, s, sy, s * (0.7 + r(10) * 0.6), (r(11) - 0.5) * 0.4, a, (r(12) - 0.5) * 0.4, tint.clone());
        if (s > 0.38) cols.push({ x, z, r: s * 0.8, top: y + sy * 0.9, id: lastId });
      }
    }
    for (const type in lists) {
      const p = this.props[type], im = new THREE.InstancedMesh(p.geo, p.mat, lists[type].length);
      lists[type].forEach((o, i) => { im.setMatrixAt(i, o.m); if (o.c) im.setColorAt(i, o.c); });
      im.castShadow = lod >= 32; im.receiveShadow = true;
      im.computeBoundingSphere();
      group.add(im);
      (group.userData.byType ||= {})[type] = im;
    }
    this.colliders.set(key, cols.filter((c) => !this.broken.has(c.id)));
    this.targets.set(key, targets);
  }
  // Geschoss trifft ein Objekt: beschädigen, ggf. zerbrechen
  shoot(p, power, only) {
    const cx = Math.floor(p.x / CHUNK), cz = Math.floor(p.z / CHUNK);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const key = cx + i + ',' + (cz + j);
      for (const t of this.targets.get(key) || []) {
        if (this.broken.has(t.id) || (only && t.id !== only)) continue;
        const hit = only ? true : t.pts ? t.pts.some((q) => q.distanceToSquared(p) < t.r * t.r)
          : p.y > t.y - 0.2 && p.y < t.y + t.h && (p.x - t.x) ** 2 + (p.z - t.z) ** 2 < t.r * t.r;
        if (!hit) continue;
        const dmg = (this.damage.get(t.id) || 0) + 1 + power * 7;
        this.damage.set(t.id, dmg);
        if (dmg < t.hp) return { t, broken: false };
        this.broken.add(t.id);
        const im = this.chunks.get(key)?.group.userData.byType[t.type];
        if (im) { im.setMatrixAt(t.idx, new THREE.Matrix4().makeScale(0, 0, 0)); im.instanceMatrix.needsUpdate = true; }
        const cols = this.colliders.get(key), at = cols.findIndex((c) => c.id === t.id);
        if (at >= 0) cols.splice(at, 1);
        return { t, broken: true };
      }
    }
    return null;
  }
  near(x, z) {
    const out = [], cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = this.colliders.get(cx + i + ',' + (cz + j));
      if (l) out.push(...l);
    }
    return out;
  }
}
