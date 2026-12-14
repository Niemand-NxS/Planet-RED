// Lagerkiste, Generator-Ladung und Kontakt zur Crew
export function createComms(G) {
  const SIGNAL = 150;
  let calling = null, wave = 0;
  const openStore = () => G.panel.show(() => {
    const move = (from, to, k, limit) => { const n = Math.min(from[k], limit); from[k] -= n; to[k] = (to[k] || 0) + n; };
    const rows = (from, label, fn) => Object.entries(from).filter(([, n]) => n > 0).map(([k, n]) => ({ name: `${G.ITEMS[k]} ×${n}`, action: label, run: () => fn(k) }));
    return { title: 'Ressourcenlager', note: `Rucksack frei: ${G.space()}`, sections: [
      { head: 'Im Rucksack', rows: rows(G.save.inv, 'Einlagern', (k) => move(G.save.inv, G.save.store, k, Infinity)) },
      { head: 'Im Lager', rows: rows(G.save.store, 'Nehmen', (k) => move(G.save.store, G.save.inv, k, G.space())) },
    ] };
  });
  const near = (t, r) => G.base.near(t, G.p.pos.x, G.p.pos.z, r);
  G.interactions.push(() => near('lagerkiste', 3) ? { label: 'Lager öffnen', run: openStore } : null);
  G.interactions.push(() => near('schlafmodul', 4) ? { label: 'Schlafen', hold: 1, run: () => { G.sleep(); G.persist(); } } : null);
  G.interactions.push(() => {
    const a = near('antenne', 4.5);
    if (!a || calling) return null;
    if (G.save.contact) return { label: 'Crew anfunken', run: () => G.message('Orbit', ['„Wir haben dich auf dem Schirm. Das Ersatzmodul braucht noch Zeit. Bleib am Leben."']) };
    if (!G.base.near('generator', a.x, a.z, 30)) return { label: 'Antenne ohne Strom: Generator in der Nähe bauen', run: () => {} };
    return { label: 'Signal senden', hold: 2.5, run: () => { calling = { a, left: SIGNAL }; wave = 5; G.banner('Signal läuft', 'Verteidige die Antenne'); } };
  });
  G.message = (title, lines) => { G.sfx.read(); G.panel.show(() => ({ title, sections: [{ rows: lines.map((l) => ({ name: '', info: l })) }] })); };

  return {
    reset() { calling = null; },
    update(dt, sun) {
      // Generator: tagsüber laden, nachts aus dem Speicher abgeben
      const gen = near('generator', 8);
      if (gen && G.weapon.energy < G.weapon.max) {
        gen.bank ??= 300;
        const give = Math.min(20 * dt, gen.bank);
        G.weapon.energy = Math.min(G.weapon.max, G.weapon.energy + give); gen.bank -= give;
      }
      if (G.sky.sunDir.y > 0.1) for (const s of G.save.structures) if (s.t === 'generator') s.bank = Math.min(1500, (s.bank ?? 300) + dt * 8 * G.sky.sunDir.y);
      if (!calling) return;
      const d = Math.hypot(G.p.pos.x - calling.a.x, G.p.pos.z - calling.a.z);
      if (d > 45) { calling = null; G.toast('Signal abgebrochen: zu weit von der Antenne'); return; }
      calling.left -= dt;
      $status(`Signal ${Math.round((1 - calling.left / SIGNAL) * 100)} %`);
      if ((wave -= dt) < 0) {
        wave = 28;
        const a = Math.random() * 6.28;
        for (let i = 0; i < 3; i++) { const c = G.eco.add(i === 2 && calling.left < 70 ? 'tank' : 'skitter', calling.a.x + Math.cos(a) * 45 + i * 3, calling.a.z + Math.sin(a) * 45); c.target = 'player'; c.alert = 60; c.homeX = calling.a.x; c.homeZ = calling.a.z; }
      }
      if (calling.left <= 0) {
        calling = null; $status('');
        G.save.contact = { day: G.save.day, play: G.save.play };
        G.onContact?.(); G.persist();
        G.message('Verbindung steht', [
          '„… hörst du uns? Wir dachten, die Kapsel wäre verglüht."',
          '„Wir haben jetzt deine Position. Das zweite Landemodul muss erst umgebaut werden. Halte deinen Außenposten."',
          `Kontakt hergestellt an Tag ${G.save.day}, nach ${Math.round(G.save.play / 60)} Minuten Spielzeit. Du kannst weiter erkunden.`,
        ]);
      }
    },
    get calling() { return calling; },
  };
  function $status(t) { document.getElementById('signal').textContent = t; }
}
