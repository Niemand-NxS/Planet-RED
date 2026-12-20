// Zielführung (Hauptziel + Markierung), Logbuch und wiederholbare Aufträge
import * as THREE from 'three';
import { height } from './regions.js';
import { poisNear, TYPES, FIXED } from './poi.js';
import { BUILDINGS } from './base.js';
import { SPECIES } from './creatures.js';

const $ = (id) => document.getElementById(id);
const PARTS = [['antennenkern', 'k1', 'beim Aschenkoloss im Schwarzen Ödland (Westen)'], ['phasenplatte', 's1', 'in der Station in der Kristallwüste (Norden)'], ['verstaerker', 'n1', 'im Brutnest der Brutmutter im versteinerten Land (Südosten)']];
const spot = (id) => FIXED.find((f) => f.id === id);
const HUNTS = ['skitter', 'skitter', 'grazer', 'tank', 'night', 'worm'];
const rnd = (a) => a[Math.floor(Math.random() * a.length)];

export function createQuests(G, pod) {
  const s = () => G.save;
  const have = (cost) => Object.entries(cost).map(([k, v]) => `${G.ITEMS[k]} ${Math.min(v, s().inv[k] || 0)}/${v}`).join(' · ');
  const built = (t) => s().structures.some((x) => x.t === t);

  // Hauptziele: erledigt, sobald die Bedingung stimmt
  const STEPS = [
    { name: 'Finde heraus, was passiert ist', hint: () => 'Geh zur Rettungskapsel und lies das Bordlog.', done: () => s().log, at: () => pod },
    { name: 'Durchsuche die Trümmer', hint: () => 'Öffne eine Kiste am Wrack nordöstlich der Kapsel.', done: () => s().stats.crates > 0, at: () => spot('w0') },
    { name: 'Beschaffe Nahrung und Wasser', hint: () => 'Erlege eine Kreatur, geh zum Kadaver und halte E.', done: () => s().stats.harvested > 0 },
    { name: 'Sichere dir einen Schlafplatz', hint: () => 'Schlaf in der Höhle westlich. Kreaturen kommen dort nicht hinein.', done: () => s().slept, at: () => spot('h0') },
    { name: 'Verbessere deine Ausrüstung', hint: () => 'Werkbank an der Kapsel. Material liegt in Kisten und Kadavern.', done: () => Object.keys(s().up).length > 0, at: () => pod },
    { name: 'Birg das Schwebe-Bike', hint: () => 'Südwestlich der Kapsel ragt Metall aus den Dünen. E halten, um es freizuschaufeln.', done: () => (s().bike?.dug || 0) >= 5, at: () => ({ x: -240, z: 260 }) },
    ...PARTS.map(([part, poi, where]) => ({ name: `Antennenteil: ${{ antennenkern: 'Antennenkern', phasenplatte: 'Phasenplatte', verstaerker: 'Verstärker' }[part]}`, hint: () => poi === 's1' ? `Liegt ${where}. Der Boden dort ist nicht stabil – nimm etwas mit, das brennt.` : `Liegt ${where}. Besiege den Wächter und birg das Teil.`, done: () => s().parts.includes(part), at: () => spot(poi) })),
    { name: 'Errichte einen Solargenerator', hint: () => `Rucksack (I) → Außenposten. ${have(BUILDINGS.generator.cost)}`, done: () => built('generator') || s().contact },
    { name: 'Errichte die Kommunikationsanlage', hint: () => `Nah am Generator. ${have(BUILDINGS.antenne.cost)}`, done: () => built('antenne') || s().contact },
    { name: 'Rufe deine Crew', hint: () => 'An der Antenne „Signal senden" halten und die Anlage verteidigen.', done: () => !!s().contact, at: () => s().structures.find((x) => x.t === 'antenne') },
  ];
  const current = () => STEPS.find((st) => !st.done());

  // ---------- Aufträge ----------
  function makeJob(used) {
    const uid = Date.now().toString(36) + Math.floor(Math.random() * 1e4);
    const kind = rnd(['hunt', 'explore', 'elite', 'harvest'].filter((k) => !used.includes(k)));
    const reward = rnd([{ schrott: 5, schaltkreis: 2 }, { kristall: 3, schrott: 2 }, { ration: 2, wasser: 2 }, { panzer: 3, druese: 2 }, { schaltkreis: 3, mine: 2 }]);
    const p = G.p.pos;
    if (kind === 'hunt') { const sp = rnd(HUNTS), need = sp === 'skitter' ? 6 : 2; return { uid, kind, sp, need, have: 0, reward }; }
    if (kind === 'harvest') return { uid, kind, need: 3, start: s().stats.harvested, reward };
    if (kind === 'explore') {
      const open = poisNear(p.x, p.z, 1600).filter((q) => !s().visited.includes(q.id) && Math.hypot(q.x - p.x, q.z - p.z) > 180);
      if (open.length) { const q = rnd(open.slice(0, 12)); return { uid, kind, poi: q.id, type: q.type, x: q.x, z: q.z, reward }; }
    }
    const a = Math.random() * 6.28, d = 260 + Math.random() * 240;
    return { uid, kind: 'elite', sp: rnd(['tank', 'night', 'skitter', 'worm']), x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d, reward: { kristall: 4, schaltkreis: 3 } };
  }
  const fill = () => { s().jobs ||= []; while (s().jobs.length < 3) s().jobs.push(makeJob(s().jobs.map((j) => j.kind))); };
  const jobName = (j) => j.kind === 'hunt' ? `Jage ${j.need}× ${SPECIES[j.sp].name}` : j.kind === 'harvest' ? 'Verwerte 3 Kadaver'
    : j.kind === 'explore' ? `Erkunde: ${TYPES[j.type].name}` : `Kopfjagd: Alter ${SPECIES[j.sp].name}`;
  const progress = (j) => j.kind === 'hunt' ? `${j.have}/${j.need}` : j.kind === 'harvest' ? `${Math.min(3, s().stats.harvested - j.start)}/3`
    : `${Math.round(Math.hypot(j.x - G.p.pos.x, j.z - G.p.pos.z))} m entfernt`;
  const complete = (j) => j.kind === 'hunt' ? j.have >= j.need : j.kind === 'harvest' ? s().stats.harvested - j.start >= 3 : j.kind === 'explore' ? s().visited.includes(j.poi) : j.done;

  const tracked = () => s().jobs?.find((j) => j.uid === s().track);
  function target() {
    const j = tracked();
    if (j) return j.x !== undefined ? { x: j.x, z: j.z, name: jobName(j) } : null;
    const st = current(), t = st?.at?.();
    return t ? { x: t.x, z: t.z, name: st.name } : null;
  }

  const open = () => G.panel.show(() => {
    fill();
    const cur = current(), t = tracked();
    return { title: 'Logbuch', note: `Artefakte ${s().artifacts.length}/10`, sections: [
      { head: 'Aufträge (Belohnung sofort)', rows: s().jobs.map((j) => ({
        name: jobName(j), info: `${progress(j)} · Lohn: ${Object.entries(j.reward).map(([k, v]) => v + '× ' + G.ITEMS[k]).join(', ')}`,
        action: t === j ? 'Wird verfolgt' : 'Verfolgen', disabled: t === j, run: () => { s().track = j.uid; G.toast('Auftrag wird verfolgt'); } })) },
      { head: 'Weg nach Hause', rows: [
        ...(t ? [{ name: 'Hauptziel', info: 'Wieder anzeigen', action: 'Verfolgen', run: () => { s().track = null; } }] : []),
        ...STEPS.map((st) => ({ name: (st.done() ? '✓ ' : st === cur ? '➤ ' : '○ ') + st.name, info: st === cur ? st.hint() : '' }))] },
      { head: 'Außerdem', rows: [
        ...(s().log ? [{ name: 'Bordlog der Kapsel', info: 'Noch einmal lesen', action: 'Öffnen', run: () => { G.panel.close(); G.readLog(); } }] : []),
        { name: 'Meteoriten', info: 'Einschläge bringen Kristalle und Schrott. Folge dem Stern auf dem Kompass, bevor sie erkalten.' },
        { name: 'Artefakte', info: 'Zehn fremde Steine. Jeder stärkt Akku, Rucksack oder Lauftempo dauerhaft.' },
        { name: 'Außenposten', info: 'Zuchtbeet für Nahrung, Geschütz, Schlafmodul, Lager. Sonnenminen legst du mit G.' },
        { name: 'Bosse', info: 'Aschenkoloss im Westen, Brutmutter im Südosten, Dünenmutter im Süden.' },
      ] },
    ] };
  });

  G.onKill = (c) => {
    for (const j of s().jobs || []) {
      if (j.kind === 'hunt' && j.sp === c.id) j.have++;
      if (j.kind === 'elite' && c.job === j.uid) j.done = true;
    }
  };

  const mark = $('mark'), v = new THREE.Vector3();
  let t = 0;
  return {
    open, target,
    update(dt) {
      if ((t -= dt) <= 0) {
        t = 0.5; fill();
        s().jobs.forEach((j, i) => {
          // Kopfjagd-Ziel erscheint erst in der Nähe
          if (j.kind === 'elite' && !j.done && Math.hypot(j.x - G.p.pos.x, j.z - G.p.pos.z) < 190 && !G.eco.list.some((c) => c.job === j.uid)) {
            const c = G.eco.add(j.sp, j.x, j.z, true); c.job = j.uid;
          }
          if (!complete(j)) return;
          for (const [k, n] of Object.entries(j.reward)) { const g = Math.min(n, G.space()); if (g > 0) s().inv[k] = (s().inv[k] || 0) + g; }
          s().stats.jobs = (s().stats.jobs || 0) + 1;
          G.banner('Auftrag erfüllt', jobName(j)); G.sfx.read();
          if (s().track === j.uid) s().track = null;
          s().jobs.splice(i, 1); fill(); G.persist();
        });
        const j = tracked(), st = current();
        $('qName').textContent = j ? jobName(j) : st ? st.name : 'Freie Erkundung';
        $('qHint').textContent = j ? progress(j) : st ? st.hint() : 'Aufträge, Artefakte und Bosse warten. Logbuch: J';
      }
    },
    // Markierung im Bild
    draw(camera) {
      const g = target();
      if (!g) return (mark.hidden = true);
      const d = Math.hypot(g.x - camera.position.x, g.z - camera.position.z);
      if (d < 7) return (mark.hidden = true);
      v.set(g.x, Math.max(height(g.x, g.z) + 3, camera.position.y - d * 0.05), g.z).project(camera);
      const behind = v.z > 1;
      let x = v.x, y = v.y;
      if (behind) { x = x > 0 ? -1 : 1; y = 0; }
      x = Math.max(-0.9, Math.min(0.9, x)); y = Math.max(-0.6, Math.min(0.62, y));
      mark.hidden = false;
      mark.style.left = (x + 1) * 50 + '%'; mark.style.top = (1 - y) * 50 + '%';
      $('markD').textContent = d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km';
    },
  };
}
