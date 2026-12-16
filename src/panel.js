// Gemeinsames Overlay für Rucksack, Werkbank und Meldungen
const $ = (id) => document.getElementById(id);
export function createPanel(onOpen, onClose) {
  let render = null;
  const draw = () => {
    const { title, note, sections } = render();
    $('pTitle').textContent = title; $('pNote').textContent = note || '';
    const body = $('pBody'); body.textContent = '';
    for (const s of sections) {
      if (s.head) { const h = document.createElement('h3'); h.textContent = s.head; body.appendChild(h); }
      for (const r of s.rows) {
        const row = document.createElement('div'); row.className = 'item';
        const t = document.createElement('div'); const b = document.createElement('b'); b.textContent = r.name;
        const i = document.createElement('small'); i.textContent = r.info || ''; t.append(b, i); row.appendChild(t);
        for (const a of r.actions || (r.action ? [{ label: r.action, run: r.run, disabled: r.disabled }] : [])) {
          const btn = document.createElement('button'); btn.textContent = a.label; btn.disabled = !!a.disabled;
          btn.onclick = () => { a.run(); if (render) draw(); }; row.appendChild(btn);
        }
        body.appendChild(row);
      }
    }
  };
  const api = {
    get open() { return !!render; },
    show(fn) { render = fn; $('panel').hidden = false; draw(); onOpen(); },
    redraw() { if (render) draw(); },
    close() { if (!render) return; render = null; $('panel').hidden = true; onClose(); },
  };
  $('pClose').onclick = () => api.close();
  return api;
}
