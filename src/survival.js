// Überleben: Hunger, Durst, Temperatur, Rucksack, Crafting, Lager, Schlaf
import { weights } from './regions.js';
import { clamp, lerp } from './noise.js';
import { DAY_SECONDS } from './sky.js';
import { BUILDINGS } from './base.js';
import { relicBonus } from './activities.js';

export const USE = {
  pilz: { info: 'Selbst gezüchtet. Sättigt und erfrischt etwas.', verb: 'Essen', run: (s) => { s.hunger = Math.min(100, s.hunger + 22); s.thirst = Math.min(100, s.thirst + 6); } },
  ration: { info: 'Gegart. Stillt Hunger deutlich.', verb: 'Essen', run: (s) => { s.hunger = Math.min(100, s.hunger + 38); } },
  wasser: { info: 'Gefiltert. Löscht Durst deutlich.', verb: 'Trinken', run: (s) => { s.thirst = Math.min(100, s.thirst + 45); } },
  medkit: { info: 'Stellt Vitalwert wieder her.', verb: 'Anwenden', run: (s) => { s.hp = Math.min(100, s.hp + 55); } },
  thermo: { info: '6 Minuten Schutz vor Hitze und Kälte.', verb: 'Anlegen', run: (s) => { s.thermo = 360; } },
  gewebe: { info: 'Roh essbar, schadet leicht.', verb: 'Roh essen', run: (s) => { s.hunger = Math.min(100, s.hunger + 12); s.hp -= 4; } },
  fluessigkeit: { info: 'Ungefiltert trinkbar.', verb: 'Trinken', run: (s) => { s.thirst = Math.min(100, s.thirst + 14); } },
};
export const RECIPES = [
  { out: 'mine', n: 2, cost: { kristall: 1, schrott: 2 } },
  { out: 'ration', n: 1, cost: { gewebe: 2 } },
  { out: 'wasser', n: 1, cost: { fluessigkeit: 2 } },
  { out: 'medkit', n: 1, cost: { druese: 1, gewebe: 1 } },
  { out: 'thermo', n: 1, cost: { panzer: 1, druese: 1 } },
  { out: 'lagerkit', n: 1, cost: { panzer: 2, fluessigkeit: 1 } },
];
const BASE_TEMP = [34, 31, 30, 22, 33, 27]; // Tagesspitze je Region

export function createSurvival(G) {
  Object.assign(G.ITEMS, { ration: 'Ration', wasser: 'Wasser', medkit: 'Medipack', thermo: 'Thermofutter', pilz: 'Pilz', mine: 'Sonnenmine', lagerkit: 'Lagerpaket' });
  const inv = () => G.save.inv;
  const count = () => Object.values(inv()).reduce((a, b) => a + b, 0);
  G.capacity = () => 30 + (G.up.backpack || 0) * 20 + relicBonus(G.save, 'bag') * 6;
  G.space = () => Math.max(0, G.capacity() - count());
  G.have = (cost) => Object.entries(cost).every(([k, v]) => (inv()[k] || 0) >= v);
  G.pay = (cost) => { for (const [k, v] of Object.entries(cost)) inv()[k] -= v; };
  G.costText = (cost) => Object.entries(cost).map(([k, v]) => `${v}× ${G.ITEMS[k]} (${inv()[k] || 0})`).join(', ');
  G.canHeal = () => G.save.hunger > 30 && G.save.thirst > 30;

  const openBag = () => G.panel.show(() => ({
    title: 'Rucksack', note: `${count()} / ${G.capacity()} Plätze`,
    sections: [
      { rows: Object.entries(inv()).filter(([, n]) => n > 0).map(([k, n]) => ({
        name: `${G.ITEMS[k] || k} ×${n}`, info: USE[k]?.info || (k === 'lagerkit' ? 'Errichtet hier ein Lager zum Schlafen und Kochen.' : k === 'mine' ? 'Explodiert, wenn eine Kreatur nahe kommt. Taste G.' : 'Baumaterial'),
        action: USE[k]?.verb || (k === 'lagerkit' ? 'Aufbauen' : k === 'mine' ? 'Legen' : null),
        run: () => {
          if (k === 'lagerkit') { if (!G.build('lager')) return; inv()[k]--; G.panel.close(); return; }
          if (k === 'mine') { G.activities.layMine(); G.panel.close(); return; }
          inv()[k]--; USE[k].run(G.save); G.sfx.gather();
        },
      })) },
      { head: 'Außenposten', rows: Object.entries(BUILDINGS).filter(([, b]) => b.cost).map(([id, b]) => ({
        name: b.name, info: `${b.info} · ${G.costText(b.cost)}`, action: 'Errichten', disabled: !G.have(b.cost),
        run: () => { if (G.build(id)) G.panel.close(); },
      })) },
      { head: 'Herstellen', rows: RECIPES.map((r) => ({
        name: G.ITEMS[r.out], info: G.costText(r.cost), action: 'Bauen', disabled: !G.have(r.cost) || (r.out === 'ration' && !G.nearFire()),
        ...(r.out === 'ration' && !G.nearFire() ? { info: G.costText(r.cost) + ' · nur an einem Lager' } : {}),
        run: () => { G.pay(r.cost); inv()[r.out] = (inv()[r.out] || 0) + r.n; G.sfx.gather(); },
      })) },
    ],
  }));
  G.openBag = openBag;

  G.sleep = () => {
    const s = G.save;
    if (G.eco.list.some((c) => !c.dead && c.target === 'player')) return G.toast('Nicht sicher genug zum Schlafen');
    // bis zum nächsten Morgen oder Abend
    const target = s.time > 0.27 && s.time < 0.72 ? 0.78 : 0.27;
    if (target < s.time) s.day++;
    const hours = (((target - s.time) + 1) % 1) * 24;
    s.time = target; s.hunger = Math.max(5, s.hunger - hours * 1.6); s.thirst = Math.max(5, s.thirst - hours * 2);
    s.hp = Math.min(100, s.hp + hours * 6); s.temp = 37; s.slept = true; G.weather.reset();
    G.fade(); G.toast(`${Math.round(hours)} Stunden geschlafen`);
  };

  let warn = 0;
  return function update(dt, sun, moving) {
    const s = G.save, p = G.p.pos, w = weights(p.x, p.z), wx = G.weather;
    const elev = G.sky.sunDir.y;
    let amb = BASE_TEMP.reduce((a, t, i) => a + t * w[i], 0);
    amb = lerp(amb - 34, amb + 8, clamp(elev * 1.6 + 0.3));
    amb += wx.kind === 'hitze' ? 14 * wx.power : wx.kind === 'frost' ? -18 * wx.power : wx.kind === 'sturm' ? -5 * wx.power : 0;
    if (sun < 0.05 && elev > 0) amb -= 6;
    const sheltered = G.sheltered();
    if (sheltered) amb = lerp(amb, 22, 0.8);
    G.ambient = amb;
    const insul = 1 - Math.min(0.85, (G.up.suit || 0) * 0.22 + (s.thermo > 0 ? 0.55 : 0) + (G.nearFire() ? 0.6 : 0));
    const off = amb > 32 ? (amb - 32) * 0.19 : amb < 6 ? (amb - 6) * 0.19 : 0;
    s.temp += (37 + off * insul - s.temp) * (1 - Math.exp(-dt / 45));
    s.thermo = Math.max(0, s.thermo - dt);
    const day = DAY_SECONDS / 960;
    s.hunger = Math.max(0, s.hunger - dt * (moving > 7 ? 0.09 : 0.055) * (G.set?.need ?? 1) / day);
    s.thirst = Math.max(0, s.thirst - dt * (0.085 + (s.temp > 38 ? 0.08 : 0) + (moving > 7 ? 0.04 : 0)) * (G.set?.need ?? 1) / day);
    let dmg = 0;
    if (s.hunger <= 0) dmg += 0.5;
    if (s.thirst <= 0) dmg += 0.9;
    if (s.temp < 34.5 || s.temp > 40) dmg += 0.8;
    if (dmg) { s.hp -= dmg * dt; if (s.hp <= 0) G.hurt(1); }
    if ((warn -= dt) < 0) {
      const t = s.thirst < 20 ? 'Du hast starken Durst' : s.hunger < 20 ? 'Du hast starken Hunger' : s.temp < 35.2 ? 'Du unterkühlst' : s.temp > 39.3 ? 'Du überhitzt' : null;
      if (t) { G.toast(t); warn = 25; }
    }
  };
}
