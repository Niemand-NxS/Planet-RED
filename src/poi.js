// Deterministische Orte (reine Daten, damit auch das Gelände sie kennt)
import { hash } from './noise.js';

const CELL = 420;
export const TYPES = {
  wrack: { name: 'Abgestürztes Raumschiff', pad: 16 },
  station: { name: 'Forschungsstation', pad: 17 },
  ruine: { name: 'Fremde Ruine', pad: 18 },
  hoehle: { name: 'Höhle', pad: 16 },
  nest: { name: 'Monsterhöhle', pad: 16 },
  feld: { name: 'Ressourcenfeld', pad: 10 },
  anlage: { name: 'Unterirdische Anlage', pad: 24 },
  arena: { name: 'Wächterstätte', pad: 36 },
};
// Orte mit den drei Antennenteilen + erste Ziele in Startnähe
export const FIXED = [
  { id: 'w0', type: 'wrack', x: 150, z: -235 },
  { id: 'h0', type: 'hoehle', x: -200, z: -110 },
  { id: 'a0', type: 'anlage', x: 330, z: 230 },
  { id: 's1', type: 'station', x: 120, z: -2150, part: 'phasenplatte' },
  { id: 'w1', type: 'wrack', x: -2250, z: -90 },
  { id: 'a1', type: 'anlage', x: 2250, z: 2150 },
  { id: 'k1', type: 'arena', x: -2350, z: 180, part: 'antennenkern' },
  { id: 'n1', type: 'arena', x: 2330, z: 2260, part: 'verstaerker' },
];
const cache = new Map();
function cell(i, j) {
  const key = i + ',' + j;
  let v = cache.get(key);
  if (v !== undefined) return v;
  v = null;
  if (hash(i, j, 300) < 0.68) {
    const x = (i + 0.2 + hash(i, j, 301) * 0.6) * CELL, z = (j + 0.2 + hash(i, j, 302) * 0.6) * CELL;
    if (Math.hypot(x, z) > 380 && !FIXED.some((f) => Math.hypot(f.x - x, f.z - z) < 90)) {
      const t = ['wrack', 'station', 'ruine', 'hoehle', 'hoehle', 'hoehle', 'hoehle', 'nest', 'feld', 'feld', 'anlage'][Math.floor(hash(i, j, 303) * 11)];
      v = { id: 'c' + key, type: t, x, z };
    }
  }
  cache.set(key, v);
  return v;
}
export function poisNear(x, z, r) {
  const out = FIXED.filter((f) => Math.abs(f.x - x) < r && Math.abs(f.z - z) < r);
  for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
    for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
      const p = cell(i, j);
      if (p && Math.abs(p.x - x) < r && Math.abs(p.z - z) < r) out.push(p);
    }
  return out;
}
