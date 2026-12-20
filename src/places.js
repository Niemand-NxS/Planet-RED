// Sichtbare Orte, Kisten, Logbücher, Höhlen, Anlagen und Scanner
import * as THREE from 'three';
import { height } from './regions.js';
import { hash } from './noise.js';
import { poisNear, TYPES } from './poi.js';
import { add, box, mats } from './base.js';
import { BUILD } from './structures.js';
import { merge } from './kit.js';

const M = (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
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

// Kiste: Korpus auf Kufen, Eckpfosten, Klappdeckel mit Scharnier hinten (keine deckungsgleichen Flächen)
const crateMat = M(0xb3a88f, 0.35, 0.65);
function crate(g, x, y, z, ry) {
  const c = new THREE.Group(); c.position.set(x, y, z); c.rotation.y = ry; g.add(c);
  add(c, box(0.98, 0.42, 0.6), crateMat, 0, 0.29, 0);
  for (const sz of [-0.2, 0.2]) add(c, box(1.04, 0.08, 0.1), mats.dark, 0, 0.04, sz);
  for (const sx of [-0.47, 0.47]) for (const sz of [-0.27, 0.27]) add(c, box(0.1, 0.44, 0.1), mats.dark, sx, 0.29, sz);
  add(c, box(0.46, 0.12, 0.03), mats.orange, 0, 0.3, 0.31);
  add(c, box(0.12, 0.09, 0.05), mats.dark, 0, 0.47, 0.31);
  const lid = new THREE.Group(); lid.position.set(0, 0.5, -0.3); c.add(lid);
  add(lid, box(1.04, 0.1, 0.64), mats.dark, 0, 0.0, 0.3);
  add(lid, box(0.5, 0.05, 0.1), mats.orange, 0, 0.06, 0.3);
  c.userData.lid = lid;
  return c;
}
// E-Plakette: flache Tafel, liegt auf dem Boden; Bildschirm glimmt gedämpft, bis sie gelesen wurde
const plateMat = M(0x2b292b, 0.6, 0.5);
function plaque(g, x, y, z, ry, read) {
  const c = new THREE.Group(); c.position.set(x, y, z); c.rotation.y = ry; g.add(c);
  add(c, box(0.5, 0.04, 0.34), plateMat, 0, 0.02, 0);
  add(c, box(0.5, 0.045, 0.05), mats.orange, 0, 0.0225, 0.2);
  const lamp = mats.lamp.clone(); lamp.emissiveIntensity = read ? 0.15 : 0.9;
  const scr = add(c, new THREE.PlaneGeometry(0.4, 0.24), lamp, 0, 0.0415, -0.02, -Math.PI / 2);
  scr.castShadow = false; c.userData.lamp = lamp;
  return c;
}
export function createPlaces(scene, G) {
  const live = new Map();
  const done = (id) => G.save.looted.includes(id);
  let timer = 0, ping = 0, marks = [];

  function spawn(poi) {
    const g = new THREE.Group();
    const seed = Math.abs(Math.floor(poi.x * 7 + poi.z * 13));
    const r = (i) => hash(seed, i, 555);
    const info = BUILD[poi.type](g, r, seed % 97, poi);
    const y = height(poi.x, poi.z + (poi.type === 'anlage' ? 22 : 0));
    const base = poi.type === 'anlage' ? y : height(poi.x, poi.z);
    g.position.set(poi.x, base, poi.z); scene.add(g);
    merge(g);
    const fy = info.floor || 0;
    // Kisten und Plakette so setzen, dass sie nichts durchdringen: Abstand zu Wänden, Kuppelring, Kristallen und untereinander
    const obst = (info.walls || []).map(([x, z, R]) => [x, z, R]);
    for (const [x, z] of info.mine || []) obst.push([x, z, 1.1]);
    if (info.dome) for (let a = 0; a < 6.28; a += 0.14) obst.push([Math.cos(a) * info.dome, Math.sin(a) * info.dome, 1.1]);
    const free = (x, z, rr) => {
      const ok = (px, pz) => obst.every(([ox, oz, R]) => Math.hypot(px - ox, pz - oz) >= R + rr);
      if (ok(x, z)) { obst.push([x, z, rr]); return [x, z]; }
      for (let i = 1; i < 90; i++) { const a = i * 2.4, d = 0.45 * Math.sqrt(i) * 1.4; const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (ok(px, pz)) { obst.push([px, pz, rr]); return [px, pz]; } }
      obst.push([x, z, rr]); return [x, z];
    };
    // Bodenhöhe: im Freien folgt alles dem Gelände (kleinster Wert unter der Grundfläche, damit nichts schwebt)
    const gy = (x, z, rad) => info.floor != null || poi.type === 'anlage' ? fy : Math.min(height(poi.x + x, poi.z + z), height(poi.x + x + rad, poi.z + z), height(poi.x + x - rad, poi.z + z), height(poi.x + x, poi.z + z + rad), height(poi.x + x, poi.z + z - rad)) - base;
    const cpos = info.crates.map(([x, z]) => free(x, z, 0.62));
    const crates = cpos.map(([x, z], i) => {
      const id = poi.id + ':' + i, ly = gy(x, z, 0.5), m = crate(g, x, ly, z, r(i + 200) * 3);
      if (done(id)) m.userData.lid.rotation.x = -1.8;
      return { id, x: poi.x + x, z: poi.z + z, y: base + ly, m };
    });
    let term = null, tpos = null;
    if (info.term) {
      tpos = free(info.term[0], info.term[1], 0.42);
      const ly = info.termY != null ? fy + info.termY : gy(tpos[0], tpos[1], 0.3), log = seed % LOGS.length, rd = G.save.logs.includes(log);
      const m = plaque(g, tpos[0], ly + 0.01, tpos[1], r(300) * 6, rd);
      term = { x: poi.x + tpos[0], z: poi.z + tpos[1], y: base + ly, log, m };
    }
    const mine = (info.mine || []).map(([x, z], i) => ({ id: poi.id + ':m' + i, x: poi.x + x, z: poi.z + z }));
    const walls = (info.walls || []).map(([x, z, R, H]) => ({ x: poi.x + x, z: poi.z + z, r: R, top: H != null ? base + fy + H : base + 6 }));
    for (const c of crates) walls.push({ x: c.x, z: c.z, r: 0.55, top: c.y + 0.62 });
    if (info.dome) for (let a = 0; a < 6.28; a += 0.14) {
      if (Math.abs(a - Math.PI / 2) < 0.52) continue;
      walls.push({ x: poi.x + Math.cos(a) * info.dome, z: poi.z + Math.sin(a) * info.dome, r: 1.1, top: base + 6 });
    }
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
    G.save.looted.push(c.id); c.m.userData.lid.rotation.x = -1.8; G.sfx.gather(); G.save.stats.crates++;
    const seed = Math.abs(Math.floor(c.x * 3 + c.z * 11));
    const got = [], give = (k, n) => { n = Math.min(n, G.space()); if (n > 0) { G.save.inv[k] = (G.save.inv[k] || 0) + n; got.push(n + '× ' + G.ITEMS[k]); } };
    give('schrott', 2 + (seed % 3));
    give('schaltkreis', 1 + (seed % 2));
    if (seed % 3 === 0) give('ration', 1);
    if (seed % 4 === 1) give('wasser', 1);
    if (['station', 'anlage', 'ruine', 'wrack'].includes(place.poi.type) && !G.save.blueprints.includes(place.poi.id)) {
      G.save.blueprints.push(place.poi.id); got.push('Bauplandaten');
    }
    const part = null; // Antennenteile gibt es nur bei Bossen und im Höhlenlabyrinth
    if (part && !G.save.parts.includes(part)) { G.save.parts.push(part); G.banner(G.ITEMS[part], `Antennenteil ${G.save.parts.length}/3`); }
    G.toast(got.join(' · ') || 'Rucksack voll'); G.persist();
  }

  G.interactions.push(() => {
    const p = G.p.pos;
    for (const pl of live.values()) {
      for (const c of pl.crates) if (!done(c.id) && Math.hypot(c.x - p.x, c.z - p.z) < 2.2 && Math.abs(c.y - p.y) < 2.5) return { label: 'Kiste öffnen', hold: 0.8, run: () => loot(c, pl) };
      const t = pl.term;
      if (t && Math.hypot(t.x - p.x, t.z - p.z) < 1.8 && Math.abs(t.y - p.y) < 2.5) return { label: 'E-Plakette lesen', run: () => {
        t.m.userData.lamp.emissiveIntensity = 0.15;
        if (!G.save.logs.includes(t.log)) G.save.logs.push(t.log);
        G.sfx.read(); G.panel.show(() => ({ title: TYPES[pl.poi.type].name, note: `${G.save.logs.length}/${LOGS.length} Funde`, sections: [{ rows: [{ name: 'E-Plakette', info: LOGS[t.log] }] }] })); } };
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
        timer = 0.25;
        const want = poisNear(p.x, p.z, 520), ids = new Set(want.map((w) => w.id));
        const miss = want.filter((w) => !live.has(w.id)).sort((a, c) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(c.x - p.x, c.z - p.z));
        if (miss.length) spawn(miss[0]); // pro Tick nur ein Ort, damit beim schnellen Fahren nichts ruckelt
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
      for (const [part, x, z] of [['antennenkern', -2350, 180], ['phasenplatte', 120, -2150], ['verstaerker', 2330, 2260]])
        if (!G.save.parts.includes(part) && !marks.some((m) => m.part === part)) marks.push({ x, z, name: 'Fernsignal: ' + G.ITEMS[part], part });
      G.sfx.read(); G.toast(marks.length ? `${marks.length} Signale auf dem Kompass` : 'Keine Signale in Reichweite');
    },
    marks: () => (ping > 0 ? marks : []),
  };
}
