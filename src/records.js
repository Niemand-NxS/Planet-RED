// Statistiken, Bestzeiten, Tagesherausforderung und Spielstand-Code (alles lokal)
const KEY = 'planet-red-records';
const read = () => { try { return { times: [], days: {}, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return { times: [], days: {} }; } };
const write = (r) => { try { localStorage.setItem(KEY, JSON.stringify(r)); } catch {} };
const CHALLENGES = [
  { id: 'kills', name: 'Erlege 8 Kreaturen', goal: 8 },
  { id: 'harvested', name: 'Verwerte 5 Kadaver', goal: 5 },
  { id: 'dist', name: 'Lege 3 km zu Fuß zurück', goal: 3000 },
  { id: 'crates', name: 'Öffne 4 Kisten', goal: 4 },
];
const today = () => new Date().toLocaleDateString('sv');
const fmt = (s) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function createRecords(G) {
  const value = (id) => (id === 'dist' ? G.save.dist : G.stats[id]);
  const current = () => {
    const date = today();
    const c = CHALLENGES[[...date].reduce((a, ch) => a + ch.charCodeAt(0), 0) % CHALLENGES.length];
    if (G.save.daily?.date !== date) G.save.daily = { date, id: c.id, start: value(c.id), done: false };
    return { ...c, have: Math.min(c.goal, Math.max(0, value(c.id) - G.save.daily.start)) };
  };
  let t = 0;
  return {
    update(dt) {
      if ((t -= dt) > 0) return;
      t = 1;
      const c = current();
      if (!G.save.daily.done && c.have >= c.goal) {
        G.save.daily.done = true;
        const r = read(); r.days[G.save.daily.date] = true; write(r);
        G.save.inv.kristall = (G.save.inv.kristall || 0) + 2;
        G.banner('Herausforderung erfüllt', '2× Energiekristall');
      }
    },
    contact() { const r = read(); r.times.push({ play: Math.round(G.save.play), day: G.save.contact.day, date: today() }); r.times.sort((a, b) => a.play - b.play); r.times.length = Math.min(r.times.length, 10); write(r); },
    sections() {
      const r = read(), s = G.stats, c = current(), row = (name, info) => ({ name, info: String(info) });
      return [
        { head: 'Heutige Herausforderung', rows: [row(c.name, G.save.daily.done ? 'Erfüllt' : `${Math.floor(c.have)} / ${c.goal} · Belohnung 2× Energiekristall`), row('Erfüllte Tage', Object.keys(r.days).length)] },
        { head: 'Diese Expedition', rows: [row('Spielzeit', fmt(G.save.play)), row('Zurückgelegt', (G.save.dist / 1000).toFixed(2) + ' km'),
          row('Erlegt / Bosse', `${s.kills} / ${s.bosses}`), row('Verwertet / Kisten', `${s.harvested} / ${s.crates}`), row('Orte entdeckt', G.save.visited.length), row('Zusammenbrüche', s.deaths)] },
        { head: 'Bestzeiten bis zum Kontakt (dieses Gerät)', rows: r.times.length ? r.times.map((e, i) => row(`${i + 1}. ${fmt(e.play)}`, `Tag ${e.day} · ${e.date}`)) : [row('Noch kein Kontakt', 'Baue die Kommunikationsanlage.')] },
      ];
    },
  };
}
export const encode = (save) => btoa(unescape(encodeURIComponent(JSON.stringify(save))));
export function decode(code) {
  const s = JSON.parse(decodeURIComponent(escape(atob(code.trim()))));
  const nums = ['x', 'z', 'yaw', 'pitch', 'time', 'day', 'energy', 'dist', 'hp'];
  if (!s || nums.some((k) => !Number.isFinite(s[k])) || !s.inv || !s.stats || !Array.isArray(s.structures)) throw new Error('ungültig');
  return s;
}
