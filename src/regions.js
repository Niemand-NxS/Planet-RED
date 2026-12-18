// Regionen: Zellen auf grobem Raster, weich überblendet. Höhe + Farbe je Region.
import { noise, fbm, hash, smooth, lerp, clamp } from './noise.js';
import { poisNear, TYPES } from './poi.js';

export const CELL = 2200;
const rgb = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]
  .map((c) => Math.pow(c, 2.2)); // linear
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function dunes(x, z) {
  const w = fbm(x / 420, z / 420, 3) * 260;
  const p = (x * 0.92 + z * 0.38 + w) / 190;
  const f = p - Math.floor(p);
  // asymmetrisch: flache Luvseite, steile Leeseite
  const ridge = f < 0.72 ? smooth(0, 0.72, f) : 1 - smooth(0.72, 1, f);
  const amp = 4 + 26 * fbm(x / 700 + 9, z / 700, 3);
  return ridge * amp + noise(x / 47, z / 47) * 1.6 + fbm(x / 900, z / 900, 3) * 24;
}

export const REGIONS = [
  { name: 'Sandmeer', fog: rgb(0xd9b58c), density: 1.0,
    height: dunes,
    color: (x, z, h, ny) => mix(rgb(0xc98f57), rgb(0xe0b478), clamp(noise(x / 160, z / 160) * 0.7 + (h - 14) / 60)) },
  { name: 'Roter Canyon', fog: rgb(0xc98a6c), density: 1.0,
    height: (x, z) => {
      const wx = x + fbm(x / 300, z / 300, 3) * 220, wz = z + fbm(x / 300 + 31, z / 300, 3) * 220;
      const n = Math.abs(fbm(wx / 520, wz / 520, 4) - 0.5) * 2;
      const wall = smooth(0.07, 0.34, n) * 78;
      const step = 13, t = wall / step, ft = t - Math.floor(t);
      const terr = (Math.floor(t) + smooth(0.45, 0.85, ft)) * step;
      return terr - 12 + noise(x / 26, z / 26) * 2.2;
    },
    color: (x, z, h, ny) => {
      const s = noise(h / 3.1, fbm(x / 200, z / 200, 2) * 2);
      let c = mix(rgb(0x7e2f1f), rgb(0xc0603a), s);
      c = mix(c, rgb(0xd69a68), smooth(0.55, 0.9, noise(h / 7.3, 3.5)) * 0.7);
      return mix(c, rgb(0xb4653f), smooth(0.9, 0.99, ny) * 0.7);
    } },
  { name: 'Kristallwüste', fog: rgb(0xc2bfc8), density: 0.9,
    height: (x, z) => fbm(x / 260, z / 260, 4) * 30 + noise(x / 31, z / 31) * 1.2,
    color: (x, z) => mix(rgb(0xa99a93), rgb(0xd5ccc8), fbm(x / 90, z / 90, 3)) },
  { name: 'Schwarzes Ödland', fog: rgb(0x6f625c), density: 1.6,
    height: (x, z) => {
      const r = 1 - Math.abs(noise(x / 180, z / 180) * 2 - 1);
      return fbm(x / 340, z / 340, 4) * 40 + r * r * r * 16 + noise(x / 14, z / 14) * 1.1;
    },
    color: (x, z, h, ny) => mix(mix(rgb(0x1f1b1c), rgb(0x3f3533), fbm(x / 70, z / 70, 3)), rgb(0x5a3a2c), smooth(0.62, 0.8, fbm(x / 240 + 5, z / 240, 3))) },
  { name: 'Salzebenen', fog: rgb(0xdcd8d2), density: 0.7,
    height: (x, z) => 4 + fbm(x / 500, z / 500, 3) * 5 + smooth(0.72, 0.9, fbm(x / 130 + 3, z / 130, 3)) * -4,
    color: (x, z) => {
      // Polygonrisse
      const s = 9, px = x / s, pz = z / s, ix = Math.floor(px), iz = Math.floor(pz);
      let a = 9, b = 9;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const d = Math.hypot(ix + i + hash(ix + i, iz + j, 5) - px, iz + j + hash(ix + i, iz + j, 6) - pz);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      const c = mix(rgb(0xd8d2c8), rgb(0xf0ece4), fbm(x / 60, z / 60, 2));
      return mix(rgb(0xa89a8a), c, smooth(0.02, 0.16, b - a));
    } },
  { name: 'Versteinertes Land', fog: rgb(0xbda58c), density: 1.1,
    height: (x, z) => {
      const b = fbm(x / 380, z / 380, 4) * 34;
      const k = smooth(0.6, 0.72, noise(x / 95, z / 95)) * 9;
      return b + k + noise(x / 18, z / 18) * 0.9;
    },
    color: (x, z, h, ny) => mix(mix(rgb(0x8c7a66), rgb(0xb3a088), fbm(x / 80, z / 80, 3)), rgb(0x6b5a4c), smooth(0.93, 0.7, ny)) },
];

// Feste Anordnung rund um den Start, außen prozedural
const FIXED = { '0,0': 0, '1,0': 1, '0,-1': 2, '-1,0': 3, '0,1': 4, '1,1': 5, '-1,-1': 0, '1,-1': 1, '-1,1': 3 };
export function cellType(i, j) {
  return FIXED[i + ',' + j] ?? Math.floor(hash(i, j, 11) * REGIONS.length);
}

const W = new Float64Array(REGIONS.length);
export function weights(x, z) {
  const wx = x + (fbm(x / 600, z / 600, 3) - 0.5) * 700;
  const wz = z + (fbm(x / 600 + 17, z / 600, 3) - 0.5) * 700;
  const ci = Math.round(wx / CELL), cj = Math.round(wz / CELL);
  W.fill(0);
  let sum = 0;
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
    const d = Math.max(Math.abs(wx - i * CELL), Math.abs(wz - j * CELL));
    const w = smooth(CELL * 0.64, CELL * 0.36, d);
    if (w > 0) { W[cellType(i, j)] += w; sum += w; }
  }
  for (let k = 0; k < W.length; k++) W[k] /= sum || 1;
  return W;
}

function raw(x, z) {
  const w = weights(x, z);
  let h = 0;
  for (let k = 0; k < REGIONS.length; k++) if (w[k] > 0.001) h += w[k] * REGIONS[k].height(x, z);
  // ebener Absturzplatz am Start
  const d = Math.hypot(x, z);
  if (d < 45) h = lerp(14, h, smooth(10, 45, d));
  return h;
}

// Orte ebnen ihren Bauplatz ein; unterirdische Anlagen heben eine Grube samt Rampe aus
const padH = new Map();
// Das Höhlenlabyrinth liegt weit außerhalb der Karte auf einem flachen Feld
export const CAVE = { x0: 9000, z0: 9180, x1: 9090, z1: 9270, y: 30 };
export function height(x, z) {
  if (x > CAVE.x0 && x < CAVE.x1 && z > CAVE.z0 && z < CAVE.z1) return CAVE.y;
  let h = raw(x, z);
  for (const q of poisNear(x, z, 48)) {
    const dx = x - q.x, dz = z - q.z, bunker = q.type === 'anlage', R = TYPES[q.type].pad;
    const d = Math.hypot(dx, bunker ? dz - 4 : dz);
    if (d > R + 18) continue;
    let base = padH.get(q.id);
    if (base === undefined) padH.set(q.id, (base = raw(q.x, q.z + (bunker ? 22 : 0))));
    h = lerp(base, h, smooth(R, R + 18, d));
    if (bunker && Math.abs(dx) < 7 && dz > -14 && dz < 16) {
      const floor = base - 6 * (dz < 0 ? 1 : 1 - dz / 16);
      if (Math.abs(dx) < (dz < 0 ? 7 : 4.2)) h = Math.min(h, floor);
    }
  }
  return h;
}

export function color(x, z, h, ny, out) {
  const w = Array.from(weights(x, z));
  out[0] = out[1] = out[2] = 0;
  for (let k = 0; k < REGIONS.length; k++) if (w[k] > 0.001) {
    const c = REGIONS[k].color(x, z, h, ny);
    out[0] += c[0] * w[k]; out[1] += c[1] * w[k]; out[2] += c[2] * w[k];
  }
  return out;
}
