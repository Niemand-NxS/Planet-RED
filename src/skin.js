// Prozedurale Brandhaut: verkohlte Kruste, aufgeplatzte Risse, rohe und vernarbte Stellen
import * as THREE from 'three';
import { noise, fbm, smooth, lerp, hash } from './noise.js';

const S = 512;
function paint() {
  const col = document.createElement('canvas'), bump = document.createElement('canvas');
  col.width = col.height = bump.width = bump.height = S;
  const cc = col.getContext('2d'), bc = bump.getContext('2d');
  const ci = cc.createImageData(S, S), bi = bc.createImageData(S, S);
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const CELL = 34, N = Math.ceil(S / CELL);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // verzerrtes Zellmuster für Krustenrisse (kachelbar)
    const wx = x + (fbm(x / 23, y / 23, 3) - 0.5) * 30, wy = y + (fbm(x / 23 + 40, y / 23, 3) - 0.5) * 30;
    const px = wx / CELL, py = wy / CELL, ix = Math.floor(px), iy = Math.floor(py);
    let a = 9, b = 9;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const hx = (((ix + i) % N) + N) % N, hy = (((iy + j) % N) + N) % N;
      const d = Math.hypot(ix + i + hash(hx, hy, 70) - px, iy + j + hash(hx, hy, 71) - py);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    const edge = b - a, open = fbm(x / 80 + 9, y / 80, 3);
    const crack = 1 - smooth(0.02, 0.09 + smooth(0.45, 0.75, open) * 0.22, edge);
    const skin = fbm(x / 46, y / 46, 4), grain = noise(x / 3.2, y / 3.2);
    let c = mix([112, 62, 46], [160, 98, 76], smooth(0.35, 0.7, skin));               // verbrannte Haut
    c = mix(c, [34, 24, 21], smooth(0.5, 0.62, fbm(x / 60 + 31, y / 60, 4)));          // Kohle
    c = mix(c, [176, 112, 98], smooth(0.62, 0.7, fbm(x / 38, y / 38 + 17, 3)));        // Narbengewebe
    c = mix(c, [118, 26, 20], crack);                                                  // rohes Fleisch
    c = mix(c, [58, 8, 8], crack * smooth(0.6, 1, crack) * 0.6);
    const blister = smooth(0.72, 0.8, noise(x / 11 + 3, y / 11)) * (1 - crack);
    c = mix(c, [186, 128, 104], blister * 0.65);
    const k = 1.08 + grain * 0.4, i4 = (y * S + x) * 4;
    ci.data.set([c[0] * k, c[1] * k, c[2] * k, 255], i4);
    const h = (1 - crack) * 150 + skin * 50 + blister * 55 + grain * 30;
    bi.data.set([h, h, h, 255], i4);
  }
  cc.putImageData(ci, 0, 0); bc.putImageData(bi, 0, 0);
  const map = new THREE.CanvasTexture(col), bumpMap = new THREE.CanvasTexture(bump);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, bumpMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
  return { map, bumpMap };
}

let tex;
export function skinTex() { tex ||= paint(); return tex; }
const cache = new Map();
// tint färbt die gemeinsame Hauttextur je Art ein
export function burnt(tint, o = {}) {
  tex ||= paint();
  const k = tint + JSON.stringify(o);
  if (!cache.has(k)) cache.set(k, new THREE.MeshStandardMaterial({ color: tint, map: tex.map, bumpMap: tex.bumpMap, bumpScale: 3, roughness: 0.58, ...o }));
  return cache.get(k);
}

// Unregelmäßige, geschwollene Körperform
export function lumpy(geo, amp, freq) {
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm(v.x * freq + v.y * 1.3, v.z * freq - v.y * 0.9, 3) - 0.5;
    v.multiplyScalar(1 + n * amp); p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}
