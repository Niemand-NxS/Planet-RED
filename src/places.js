// Sichtbare Orte, Kisten, Logbücher, Höhlen, Anlagen und Scanner
import * as THREE from 'three';
import { height } from './regions.js';
import { hash, noise } from './noise.js';
import { poisNear, TYPES } from './poi.js';
import { add, box, cyl, mats } from './base.js';

const M = (color, metalness, roughness, extra) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
const rockMat = M(0x6b4a38, 0, 0.95, { flatShading: true, side: THREE.DoubleSide });
const stone = M(0x3a3438, 0.3, 0.55, { flatShading: true });
const rune = M(0x2a1a10, 0, 0.5, { emissive: 0x9a5a28 });
const concrete = M(0x6f675e, 0.15, 0.85);
const crystal = M(0xd9bc94, 0.3, 0.15, { flatShading: true, emissive: 0x4a2c10 });
const water = M(0x4b6066, 0.6, 0.12);

export const LOGS = [
  'Vermessungstag 12. Der Sand bewegt sich gegen den Wind. Irgendetwas Großes gräbt unter dem Lager.',
  'Die Kreaturen speichern Wasser in eigenen Organen. Ohne sie wäre hier niemand länger als zwei Tage am Leben.',
  'Die schwarzen Säulen sind älter als das Gestein um sie herum. Jemand hat sie gesetzt.',
  'Wir haben die Nachtjäger unterschätzt. Sie halten Abstand, bis man ihnen den Rücken zudreht. Ein starker Fokusschuss wirft sie zurück.',
  'Unter den Salzebenen liegt Wasser. Viel Wasser. Die Weider wissen, wo.',
  'Funkstille seit dem Sturm. Ein Verstärker allein reicht nicht: Kern, Phasenplatte und Verstärker müssen zusammen an eine Antenne.',
  'Die Ruinen zeigen alle denselben Himmel: einen Ring, eine Welt, ein Licht, das fällt. War es ein Schiff?',
  'Panzerrücken sind vorne fast unverwundbar. Der Sack am Hinterleib nicht.',
  'Der Aschenkoloss schläft nicht. Springt, wenn er stampft.',
  'Letzter Eintrag. Wir gehen nach unten. Oben ist der Planet, unten ist es wenigstens still.',
];

function crate(g, x, y, z, ry) {
  const c = new THREE.Group(); c.position.set(x, y, z); c.rotation.y = ry; g.add(c);
  add(c, box(1.1, 0.6, 0.7), mats.hull, 0, 0.3, 0);
  add(c, box(1.14, 0.1, 0.74), mats.orange, 0, 0.45, 0);
  c.userData.lid = add(c, box(1.1, 0.14, 0.7), mats.dark, 0, 0.66, 0);
  return c;
}
function terminal(g, x, y, z) {
  add(g, box(0.5, 1.1, 0.35), mats.dark, x, y + 0.55, z);
  add(g, box(0.42, 0.3, 0.05), mats.lamp, x, y + 0.95, z + 0.19, -0.3);
}
function rockDome(g, R, seed) {
  // Kuppel mit Eingang nach +z
  const geo = new THREE.SphereGeometry(R, 40, 18, Math.PI / 2 + 0.42, Math.PI * 2 - 0.84, 0, Math.PI / 2 + 0.05);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(1 + (noise(v.x * 0.33 + seed, v.z * 0.33 + v.y * 0.41) - 0.4) * 0.34);
    v.y *= 0.72; p.setXYZ(i, v.x, v.y, v.z);
  }
  const m = add(g, geo.toNonIndexed(), rockMat, 0, 0, 0);
  m.geometry.computeVertexNormals();
}

const BUILD = {
  wrack(g, r) {
    const hull = new THREE.CylinderGeometry(3.4, 4.2, 20, 18, 4, true, 0.5, 5.2);
    add(g, hull, M(0xb5ab9b, 0.55, 0.45, { side: THREE.DoubleSide }), 0, 1.6, -2, Math.PI / 2 - 0.12, 0, 0.5);
    for (let i = 0; i < 6; i++) add(g, new THREE.TorusGeometry(3.7, 0.18, 6, 28, 4.6), mats.dark, 0, 1.6 + i * 0.1 - 0.6, -10 + i * 3.2, 0, 0, 0.4);
    add(g, cyl(1.5, 2.2, 3.5), mats.dark, -1.5, 1.6, -13.5, Math.PI / 2);
    add(g, box(9, 0.3, 4), mats.hull, 7.5, 1.4, -4, 0.15, 0.4, -0.35);
    for (let i = 0; i < 18; i++) add(g, box(0.4 + r(i) * 1.8, 0.1, 0.3 + r(i + 30) * 1.2), i % 3 ? mats.dark : mats.orange, (r(i + 60) - 0.5) * 30, 0.1, (r(i + 90) - 0.5) * 30, r(i + 1) - 0.5, r(i + 2) * 6, 0);
    return { crates: [[3.5, 5], [-4.5, 2]], term: [1.5, 7], walls: [[0, -2, 3.6], [0, -8, 3.6]] };
  },
  station(g) {
    const walls = [];
    for (const [x, z, R] of [[-6, -3, 4.2], [6, -4, 3.4], [1, -10, 3]]) {
      add(g, cyl(R, R * 1.05, 2.4, 10), mats.hull, x, 1.2, z);
      add(g, new THREE.SphereGeometry(R, 10, 6, 0, 6.29, 0, Math.PI / 2), mats.dark, x, 2.4, z);
      add(g, cyl(R * 1.07, R * 1.07, 0.25, 10), mats.orange, x, 2, z);
      add(g, box(1.2, 1.9, 0.2), mats.dark, x, 0.95, z + R);
      add(g, box(0.6, 0.12, 0.08), mats.lamp, x, 2.2, z + R + 0.1);
      walls.push([x, z, R]);
    }
    add(g, cyl(0.08, 0.14, 11, 8), mats.dark, 0, 5.5, -3);
    add(g, new THREE.SphereGeometry(1.4, 20, 8, 0, 6.29, 0, 1), mats.hull, 0, 9.5, -3, -0.8, 0, 0.3);
    for (let i = 0; i < 4; i++) add(g, box(2.4, 0.08, 1.4), mats.cell, -7 + i * 4.6, 0.9, 7, -0.5);
    return { crates: [[-2, 3], [4, 2]], term: [-6, 3], walls };
  },
  ruine(g, r) {
    const walls = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.283, x = Math.cos(a) * 12, z = Math.sin(a) * 12, h = 3 + r(i) * 8;
      add(g, box(1.6, h, 1.1), stone, x, h / 2 - 0.2, z, (r(i + 20) - 0.5) * 0.12, -a + Math.PI / 2, (r(i + 40) - 0.5) * 0.14);
      add(g, box(0.12, h * 0.55, 0.05), rune, x - Math.cos(a) * 0.62, h * 0.45, z - Math.sin(a) * 0.62, 0, -a + Math.PI / 2);
      walls.push([x, z, 1]);
    }
    add(g, new THREE.TorusGeometry(5, 0.55, 6, 40), stone, 0, 4.2, -3, 0.12);
    add(g, new THREE.TorusGeometry(5, 0.09, 6, 60), rune, 0, 4.2, -2.4, 0.12);
    add(g, cyl(3.2, 3.8, 0.7, 8), stone, 0, 0.2, 0);
    return { crates: [[5, 4]], term: [0, 1], termY: 0.55, walls };
  },
  hoehle(g, r, seed) {
    rockDome(g, 11, seed);
    // Schlafplatz
    add(g, box(1.1, 0.14, 2.3), M(0x6d5340, 0, 0.95), -1.6, 0.08, -6);
    add(g, box(0.8, 0.2, 0.45), mats.cloth, -1.6, 0.2, -6.9);
    for (let i = 0; i < 7; i++) { const a = r(i) * 6.28, d = 6 + r(i + 9) * 2.5; if (Math.sin(a) > 0.7) continue; add(g, new THREE.OctahedronGeometry(1), crystal, Math.cos(a) * d, 0.4, Math.sin(a) * d, r(i + 3) - 0.5, a, r(i + 5) - 0.5).scale.set(0.25, 0.7 + r(i), 0.25); }
    const l = new THREE.PointLight(0xffb070, 30, 20, 1.6); l.position.set(0, 3, -2); g.add(l);
    return { crates: [[-4, -5]], term: [4, -5], dome: 11, mine: [[5.5, 2]] };
  },
  nest(g, r, seed) {
    const out = BUILD.hoehle(g, r, seed + 7);
    for (let i = 0; i < 14; i++) add(g, new THREE.SphereGeometry(0.35 + r(i + 40) * 0.4, 10, 8), M(0xc9a982, 0.1, 0.5, { emissive: 0x2a1204 }), (r(i + 50) - 0.5) * 9, 0.3, -3 - r(i + 70) * 5).scale.y = 1.35;
    return { ...out, crates: [[-5, -4], [3, -7]], term: null, guard: true };
  },
  feld(g, r) {
    const mine = [];
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26, d = 2 + r(i) * 5, x = Math.cos(a) * d, z = Math.sin(a) * d;
      for (let k = 0; k < 4; k++) add(g, new THREE.OctahedronGeometry(1), crystal, x + (r(i * 4 + k) - 0.5) * 1.4, 0.5, z + (r(i * 4 + k + 30) - 0.5) * 1.4, r(k) - 0.5, k, r(k + i) - 0.5).scale.set(0.25, 0.6 + r(i + k) * 0.9, 0.25);
      mine.push([x, z]);
    }
    return { crates: [], mine };
  },
  anlage(g) {
    // Grube x∈[-7,7], z∈[-14,0]; Rampe von z=0 bis z=16 (siehe Gelände)
    const F = -6;
    for (const s of [-1, 1]) add(g, box(1.2, 7.4, 16), concrete, s * 7.3, F + 3.5, -7);
    add(g, box(15.8, 7.4, 1.2), concrete, 0, F + 3.5, -14.6);
    add(g, box(16, 0.7, 15), concrete, 0, 0.5, -7.6);
    for (const s of [-1, 1]) { add(g, box(0.8, 3, 17), concrete, s * 4.4, -1.4, 8); add(g, box(0.9, 0.3, 17), mats.orange, s * 4.4, 0.25, 8); }
    for (let i = 0; i < 4; i++) { add(g, box(12, 0.1, 0.3), mats.lamp, 0, 0.1, -2.5 - i * 3.5); add(g, box(1.6, 2.6, 0.8), mats.dark, i % 2 ? -5.8 : 5.8, F + 1.3, -3 - i * 3); }
    const l = new THREE.PointLight(0xffc184, 60, 24, 1.5); l.position.set(0, F + 4, -7); g.add(l);
    return { crates: [[-4, -11], [4, -11], [-4, -4]], term: [1.5, -13], floor: F, walls: [[-7.6, -2, 1], [-7.6, -6, 1], [-7.6, -10, 1], [-7.6, -14, 1], [7.6, -2, 1], [7.6, -6, 1], [7.6, -10, 1], [7.6, -14, 1]] };
  },
};

export function createPlaces(scene, G) {
  const live = new Map();
  const done = (id) => G.save.looted.includes(id);
  let timer = 0, ping = 0, marks = [];

  function spawn(poi) {
    const g = new THREE.Group();
    const seed = Math.abs(Math.floor(poi.x * 7 + poi.z * 13));
    const r = (i) => hash(seed, i, 555);
    const info = BUILD[poi.type](g, r, seed % 97);
    const y = height(poi.x, poi.z + (poi.type === 'anlage' ? 22 : 0));
    const base = poi.type === 'anlage' ? y : height(poi.x, poi.z);
    g.position.set(poi.x, base, poi.z); scene.add(g);
    const fy = info.floor || 0;
    const crates = info.crates.map(([x, z], i) => {
      const id = poi.id + ':' + i, m = crate(g, x, fy, z, r(i + 200) * 3);
      if (done(id)) m.userData.lid.rotation.x = -0.9;
      return { id, x: poi.x + x, z: poi.z + z, y: base + fy, m };
    });
    let term = null;
    if (info.term) { terminal(g, info.term[0], fy + (info.termY || 0), info.term[1]); term = { x: poi.x + info.term[0], z: poi.z + info.term[1], y: base + fy, log: seed % LOGS.length }; }
    const mine = (info.mine || []).map(([x, z], i) => ({ id: poi.id + ':m' + i, x: poi.x + x, z: poi.z + z }));
    const walls = (info.walls || []).map(([x, z, R]) => ({ x: poi.x + x, z: poi.z + z, r: R, top: base + 6 }));
    if (info.dome) for (let a = 0; a < 6.28; a += 0.14) {
      if (Math.abs(a - Math.PI / 2) < 0.52) continue;
      walls.push({ x: poi.x + Math.cos(a) * info.dome, z: poi.z + Math.sin(a) * info.dome, r: 1.1, top: base + 6 });
    }
    g.traverse((m) => { if (m.isMesh) m.receiveShadow = true; });
    const place = { poi, g, info, base, crates, term, mine, walls };
    live.set(poi.id, place);
    if (info.guard && !done(poi.id + ':guard')) for (let i = 0; i < 4; i++) { const c = G.eco.add(i ? 'skitter' : 'night', poi.x + i * 2 - 3, poi.z + 13 + i, !i); c.homeX = poi.x; c.homeZ = poi.z + 4; }
  }
  function despawn(id, p) {
    scene.remove(p.g);
    p.g.traverse((m) => m.geometry?.dispose());
    live.delete(id);
  }

  function loot(c, place) {
    G.save.looted.push(c.id); c.m.userData.lid.rotation.x = -0.9; G.sfx.gather(); G.save.stats.crates++;
    const seed = Math.abs(Math.floor(c.x * 3 + c.z * 11));
    const got = [], give = (k, n) => { n = Math.min(n, G.space()); if (n > 0) { G.save.inv[k] = (G.save.inv[k] || 0) + n; got.push(n + '× ' + G.ITEMS[k]); } };
    give('schrott', 2 + (seed % 3));
    give('schaltkreis', 1 + (seed % 2));
    if (seed % 3 === 0) give('ration', 1);
    if (seed % 4 === 1) give('wasser', 1);
    if (['station', 'anlage', 'ruine', 'wrack'].includes(place.poi.type) && !G.save.blueprints.includes(place.poi.id)) {
      G.save.blueprints.push(place.poi.id); got.push('Bauplandaten');
    }
    const part = place.poi.part;
    if (part && !G.save.parts.includes(part)) { G.save.parts.push(part); G.banner(G.ITEMS[part], `Antennenteil ${G.save.parts.length}/3`); }
    G.toast(got.join(' · ') || 'Rucksack voll'); G.persist();
  }

  G.interactions.push(() => {
    const p = G.p.pos;
    for (const pl of live.values()) {
      for (const c of pl.crates) if (!done(c.id) && Math.hypot(c.x - p.x, c.z - p.z) < 2.2 && Math.abs(c.y - p.y) < 2.5) return { label: 'Kiste öffnen', hold: 0.8, run: () => loot(c, pl) };
      const t = pl.term;
      if (t && Math.hypot(t.x - p.x, t.z - p.z) < 2 && Math.abs(t.y - p.y) < 2.5) return { label: 'Aufzeichnung lesen', run: () => {
        if (!G.save.logs.includes(t.log)) G.save.logs.push(t.log);
        G.sfx.read(); G.panel.show(() => ({ title: TYPES[pl.poi.type].name, note: `${G.save.logs.length}/${LOGS.length} Funde`, sections: [{ rows: [{ name: 'Aufzeichnung', info: LOGS[t.log] }] }] })); } };
      for (const m of pl.mine) if (G.save.mined[m.id] !== G.save.day && Math.hypot(m.x - p.x, m.z - p.z) < 2.2) return { label: 'Kristalle abbauen', hold: 2.2, run: () => {
        const n = Math.min(2, G.space()); if (!n) return G.toast('Rucksack voll');
        G.save.mined[m.id] = G.save.day; G.save.inv.kristall = (G.save.inv.kristall || 0) + n; G.sfx.gather(); G.toast(n + '× Energiekristall'); } };
    }
    return null;
  });

  // Wasserlöcher in den Salzebenen (ein Zapfen pro Tag)
  const wells = [[-140, 2260], [260, 2040], [40, 2520], [430, 2440]].map(([x, z], i) => {
    const g = new THREE.Group(); g.position.set(x, height(x, z) + 0.05, z); scene.add(g);
    add(g, new THREE.CircleGeometry(3, 32), water, 0, 0.05, 0, -Math.PI / 2);
    add(g, new THREE.TorusGeometry(3.1, 0.35, 6, 32), M(0xe8e2d8, 0, 0.9), 0, 0, 0, Math.PI / 2);
    return { id: 'well' + i, x, z };
  });
  G.interactions.push(() => {
    const w = wells.find((v) => G.save.mined[v.id] !== G.save.day && Math.hypot(v.x - G.p.pos.x, v.z - G.p.pos.z) < 4);
    return w ? { label: 'Wasser schöpfen', hold: 2, run: () => { const n = Math.min(4, G.space()); if (!n) return G.toast('Rucksack voll'); G.save.mined[w.id] = G.save.day; G.save.inv.fluessigkeit = (G.save.inv.fluessigkeit || 0) + n; G.sfx.gather(); G.toast(n + '× Flüssigkeitsorgan-Füllung'); } } : null;
  });

  return {
    live,
    reset() { [...live].forEach(([id, p]) => despawn(id, p)); marks = []; },
    update(dt) {
      const p = G.p.pos;
      if ((timer -= dt) <= 0) {
        timer = 0.5;
        const want = poisNear(p.x, p.z, 520), ids = new Set(want.map((w) => w.id));
        for (const w of want) if (!live.has(w.id)) spawn(w);
        for (const [id, pl] of live) {
          if (!ids.has(id)) { despawn(id, pl); continue; }
          if (!G.save.visited.includes(id) && Math.hypot(pl.poi.x - p.x, pl.poi.z - p.z) < 30) { G.save.visited.push(id); G.banner(TYPES[pl.poi.type].name, 'Ort entdeckt'); }
        }
      }
      ping -= dt;
    },
    // Monsterhöhlen sind nicht sicher
    safeCave() { const p = G.p.pos; return poisNear(p.x, p.z, 16).find((q) => q.type === 'hoehle' && Math.hypot(p.x - q.x, p.z - q.z) < 11.5) || null; },
    walls() { const o = []; for (const pl of live.values()) o.push(...pl.walls); return o; },
    indoors() {
      const p = G.p.pos;
      for (const pl of live.values()) {
        const dx = p.x - pl.poi.x, dz = p.z - pl.poi.z;
        if (pl.info.dome && Math.hypot(dx, dz) < pl.info.dome - 0.5) return true;
        if (pl.info.floor && Math.abs(dx) < 7 && dz < 0 && dz > -14 && p.y < pl.base - 2) return true;
      }
      return false;
    },
    scan() {
      if (ping > 8) return;
      ping = 20;
      const lvl = G.up.scanner || 0, range = [260, 600, 1400][lvl], p = G.p.pos;
      marks = poisNear(p.x, p.z, range).filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < range)
        .map((q) => ({ x: q.x, z: q.z, name: lvl ? TYPES[q.type].name : 'Signal', done: G.save.visited.includes(q.id), part: q.part }));
      marks.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
      marks = marks.slice(0, 5);
      if (lvl) for (const c of G.eco.list) if (!c.dead && marks.length < 9 && Math.hypot(c.x - p.x, c.z - p.z) < range / 2) marks.push({ x: c.x, z: c.z, name: c.S.name, foe: true });
      // Antennenteile: grobe Fernpeilung funktioniert immer
      for (const [part, x, z] of [['antennenkern', -2250, -90], ['phasenplatte', 120, -2150], ['verstaerker', 2250, 2150]])
        if (!G.save.parts.includes(part) && !marks.some((m) => m.part === part)) marks.push({ x, z, name: 'Fernsignal: ' + G.ITEMS[part], part });
      G.sfx.read(); G.toast(marks.length ? `${marks.length} Signale auf dem Kompass` : 'Keine Signale in Reichweite');
    },
    marks: () => (ping > 0 ? marks : []),
  };
}
