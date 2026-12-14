// Fortschritt: Werkbank-Verbesserungen und Schussmodi
import { relicBonus } from './activities.js';

export const UPGRADES = [
  { id: 'backpack', name: 'Größerer Rucksack', max: 2, info: '+20 Plätze', cost: { schrott: 4, panzer: 2 } },
  { id: 'suit', name: 'Schutzanzug', max: 3, info: 'Weniger Schaden, bessere Isolierung', cost: { panzer: 4, schrott: 3 } },
  { id: 'cap', name: 'Solarspeicher', max: 2, info: '+150 Energiekapazität', cost: { kristall: 2, schaltkreis: 2 } },
  { id: 'charge', name: 'Kollektoren', max: 2, info: 'Lädt 50 % schneller', cost: { kristall: 2, schrott: 4 } },
  { id: 'weapon', name: 'Fokuslinse', max: 3, info: '+25 % Schaden', cost: { kristall: 3, schaltkreis: 1 } },
  { id: 'streu', name: 'Modus: Streuschuss', max: 1, info: 'Sechs Projektile auf kurze Distanz', cost: { kristall: 2, schaltkreis: 3 }, plans: 1 },
  { id: 'lanze', name: 'Modus: Sonnenlanze', max: 1, info: 'Durchschlägt mehrere Ziele', cost: { kristall: 5, schaltkreis: 4 }, plans: 3 },
  { id: 'scanner', name: 'Scanner reparieren', max: 2, info: 'Mehr Reichweite, benennt Signale und Kreaturen', cost: { schaltkreis: 3, schrott: 2 } },
  { id: 'extract', name: 'Extraktionssystem', max: 2, info: 'Schneller, mehr Ausbeute', cost: { schaltkreis: 2, druese: 2 } },
];
export const MODES = { puls: 'Puls', streu: 'Streuschuss', lanze: 'Sonnenlanze' };

export function createUpgrades(G) {
  const apply = () => {
    G.weapon.max = 500 + (G.up.cap || 0) * 150 + relicBonus(G.save, 'cap') * 60;
    G.weapon.rate = 1 + (G.up.charge || 0) * 0.5;
    if (G.weapon.mode !== 'puls' && !G.up[G.weapon.mode]) G.weapon.mode = 'puls';
  };
  const costFor = (u) => Object.fromEntries(Object.entries(u.cost).map(([k, v]) => [k, v * ((G.up[u.id] || 0) + 1)]));
  return {
    apply,
    cycle() {
      const list = Object.keys(MODES).filter((m) => m === 'puls' || G.up[m]);
      G.weapon.mode = list[(list.indexOf(G.weapon.mode) + 1) % list.length];
      G.toast(list.length > 1 ? MODES[G.weapon.mode] : 'Weitere Modi an der Werkbank freischalten');
    },
    open() {
      G.panel.show(() => ({
        title: 'Werkbank', note: `Bauplandaten: ${G.save.blueprints.length}`,
        sections: [{ rows: UPGRADES.map((u) => {
          const lvl = G.up[u.id] || 0, cost = costFor(u), full = lvl >= u.max, need = Math.max(u.plans || 0, lvl);
          const locked = G.save.blueprints.length < need;
          return { name: u.name + (u.max > 1 ? ` ${lvl}/${u.max}` : ''), info: full ? 'Vollständig' : `${u.info} · ${G.costText(cost)}${locked ? ` · braucht ${need} Bauplandaten` : ''}`,
            action: full ? null : 'Bauen', disabled: locked || !G.have(cost),
            run: () => { G.pay(cost); G.up[u.id] = lvl + 1; apply(); G.sfx.read(); G.persist(); } };
        }) }],
      }));
    },
  };
}
