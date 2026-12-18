// Das Höhlenlabyrinth unter der Forschungsstation: Dunkelheit, Harz zum Entzünden, Wächter, das Teil in der Endkammer
import * as THREE from 'three';
import { CAVE, height } from './regions.js';
import { add, box } from './base.js';
import { detail, merge } from './kit.js';

export const N = 11, C = 6, T = 0.45, WH = 4.6;
const OX = CAVE.x0 + 7, OZ = CAVE.z0 + 7;
export const cellX = (i) => OX + i * C + C / 2, cellZ = (j) => OZ + j * C + C / 2;
export const CHAMBER = { x: OX + (N - 1) * C, z: OZ + (N - 1) * C };
export const STATION = { x: 120, z: -2150, bait: [121, -2144.5] };

function seeded(seed) { let s = seed; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Perfektes Labyrinth (DFS) plus ein paar zusätzliche Durchgänge
function generate() {
  const rnd = seeded(11);
  const vw = Array.from({ length: N + 1 }, () => Array(N).fill(true)), hw = Array.from({ length: N }, () => Array(N + 1).fill(true));
  const seen = Array.from({ length: N }, () => Array(N).fill(false)), stack = [[0, 0]]; seen[0][0] = true;
  while (stack.length) {
    const [i, j] = stack[stack.length - 1], nb = [];
    if (i > 0 && !seen[i - 1][j]) nb.push([i - 1, j, 'l']); if (i < N - 1 && !seen[i + 1][j]) nb.push([i + 1, j, 'r']);
    if (j > 0 && !seen[i][j - 1]) nb.push([i, j - 1, 'u']); if (j < N - 1 && !seen[i][j + 1]) nb.push([i, j + 1, 'd']);
    if (!nb.length) { stack.pop(); continue; }
    const [a, b, d] = nb[Math.floor(rnd() * nb.length)];
    if (d === 'l') vw[i][j] = false; if (d === 'r') vw[i + 1][j] = false; if (d === 'u') hw[i][j] = false; if (d === 'd') hw[i][j + 1] = false;
    seen[a][b] = true; stack.push([a, b]);
  }
  for (let k = 0; k < 12; k++) { const i = 1 + Math.floor(rnd() * (N - 2)), j = Math.floor(rnd() * N); if (k % 2) vw[i][j] = false; else hw[j][i] = false; }
  // Endkammer 2x2 öffnen
  hw[N - 2][N - 1] = false; hw[N - 1][N - 1] = false; vw[N - 1][N - 2] = false; vw[N - 1][N - 1] = false; hw[N - 2][N - 2] = false; vw[N - 2][N - 2] = false;
  return { vw, hw };
}
const open = (m, i, j, d) => d === 0 ? !m.vw[i][j] : d === 1 ? !m.vw[i + 1][j] : d === 2 ? !m.hw[i][j] : !m.hw[i][j + 1];
function solve(m) {
  const prev = new Map([[0, -1]]), q = [[0, 0]];
  while (q.length) { const [i, j] = q.shift(); for (const [d, di, dj] of [[0, -1, 0], [1, 1, 0], [2, 0, -1], [3, 0, 1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= N || b >= N || !open(m, i, j, d) || prev.has(a + b * N)) continue; prev.set(a + b * N, i + j * N); q.push([a, b]); } }
  const path = []; for (let k = (N - 1) + (N - 1) * N; k !== -1; k = prev.get(k)) path.push([k % N, Math.floor(k / N)]);
  return path.reverse();
}

export function createCave(G) {
  const scene = G.scene;
  const torch = new THREE.PointLight(0xffa04a, 0, 30, 1.3); torch.castShadow = false; scene.add(torch);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.13, 8), new THREE.MeshBasicMaterial({ color: 0xffb060 })); flame.visible = false; scene.add(flame);
  const state = { active: false, built: false, group: null, rects: [], torchT: 0, lit: false, resin: [], path: [], t: 0, shaft: null };
  const rock = detail('rock', 0x5b463a, { side: THREE.DoubleSide }), dark = detail('rock', 0x2a201a);
  const resinM = new THREE.MeshStandardMaterial({ color: 0x3a2410, roughness: 0.35, metalness: 0.1 });
  const emberM = new THREE.MeshStandardMaterial({ color: 0x331208, emissive: 0xc8561a, emissiveIntensity: 1.1 });

  function build() {
    const m = generate(), g = new THREE.Group(), rects = [];
    const wall = (cx, cz, hx, hz) => { add(g, box(hx * 2, WH, hz * 2), rock, cx, CAVE.y + WH / 2, cz); rects.push({ x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz }); };
    for (let i = 0; i <= N; i++) for (let j = 0; j < N; j++) if (m.vw[i][j]) wall(OX + i * C, OZ + j * C + C / 2, T, C / 2 + T);
    for (let j = 0; j <= N; j++) for (let i = 0; i < N; i++) if (m.hw[i][j]) wall(OX + i * C + C / 2, OZ + j * C, C / 2 + T, T);
    const W = N * C + 6, fl = new THREE.Mesh(new THREE.PlaneGeometry(W, W), dark); fl.rotation.x = -Math.PI / 2; fl.position.set(OX + N * C / 2, CAVE.y + 0.03, OZ + N * C / 2); g.add(fl);
    const ce = new THREE.Mesh(new THREE.PlaneGeometry(W, W), dark); ce.rotation.x = Math.PI / 2; ce.position.set(OX + N * C / 2, CAVE.y + WH, OZ + N * C / 2); ce.material.side = THREE.DoubleSide; g.add(ce);
    const rnd = seeded(5);
    for (let k = 0; k < 90; k++) { const i = Math.floor(rnd() * N), j = Math.floor(rnd() * N), h = 0.5 + rnd() * 1.3; add(g, new THREE.ConeGeometry(0.12 + rnd() * 0.14, h, 6), rock, cellX(i) + (rnd() - 0.5) * 3.5, CAVE.y + WH - h / 2, cellZ(j) + (rnd() - 0.5) * 3.5, Math.PI); }
    for (let k = 0; k < 60; k++) { const i = Math.floor(rnd() * N), j = Math.floor(rnd() * N), h = 0.3 + rnd() * 0.9; add(g, new THREE.ConeGeometry(0.12 + rnd() * 0.18, h, 6), rock, cellX(i) + (rnd() - 0.5) * 3.5, CAVE.y + h / 2, cellZ(j) + (rnd() - 0.5) * 3.5); }
    merge(g);
    scene.add(g);
    state.group = g; state.rects = rects; state.built = true; state.path = solve(m);
    // Harz: das Erste liegt nahe am Start (glimmt schwach), weitere entlang des Wegs
    state.resin = [];
    const P = state.path;
    for (const [k, first] of [[Math.min(4, P.length - 1), true], [Math.floor(P.length * 0.35)], [Math.floor(P.length * 0.62)], [Math.floor(P.length * 0.85)]]) {
      const [i, j] = P[k], x = cellX(i) + (first ? 1.6 : -1.5), z = cellZ(j) + 1.4, rg = new THREE.Group(); rg.position.set(x, CAVE.y, z);
      for (let q = 0; q < 4; q++) { const l = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16 + q * 0.03, 1), resinM); l.position.set((q - 1.5) * 0.2, 0.14, (q % 2) * 0.14); l.scale.y = 0.7; rg.add(l); }
      const em = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), emberM); em.position.set(0, 0.3, 0.05); rg.add(em);
      scene.add(rg); state.resin.push({ x, z, first: !!first, taken: false, g: rg });
    }
    // Schacht in der Endkammer
    const sx = CHAMBER.x + 2.5, sz = CHAMBER.z + 2.5, sg = new THREE.Group(); sg.position.set(sx, CAVE.y, sz);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.6, WH, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xd8b078, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide })); beam.position.y = WH / 2; sg.add(beam);
    for (let q = 0; q < 5; q++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.12), resinM); s.position.set(1.0, 0.7 + q * 0.85, 0); sg.add(s); }
    scene.add(sg); state.shaft = { x: sx, z: sz, g: sg };
  }

  // Kreis gegen Rechtecke
  function push(o, r) {
    for (let it = 0; it < 2; it++) for (const q of state.rects) {
      if (o.x < q.x0 - r || o.x > q.x1 + r || o.z < q.z0 - r || o.z > q.z1 + r) continue;
      const cx = Math.max(q.x0, Math.min(o.x, q.x1)), cz = Math.max(q.z0, Math.min(o.z, q.z1));
      let dx = o.x - cx, dz = o.z - cz, d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d < 1e-5) { const l = o.x - q.x0, rr = q.x1 - o.x, u = o.z - q.z0, dd = q.z1 - o.z, m = Math.min(l, rr, u, dd); if (m === l) o.x = q.x0 - r; else if (m === rr) o.x = q.x1 + r; else if (m === u) o.z = q.z0 - r; else o.z = q.z1 + r; continue; }
      o.x = cx + dx / d * r; o.z = cz + dz / d * r;
    }
  }
  function los(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    for (const q of state.rects) {
      let t0 = 0, t1 = 1;
      for (const [p, d, lo, hi] of [[ax, dx, q.x0, q.x1], [az, dz, q.z0, q.z1]]) {
        if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { t0 = 2; break; } continue; }
        let a = (lo - p) / d, b = (hi - p) / d; if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) break;
      }
      if (t0 <= t1) return false;
    }
    return true;
  }

  function spawnFoes() {
    const P = state.path, at = (f) => P[Math.min(P.length - 1, Math.floor(P.length * f))];
    const groups = [[0.28, ['skitter', 'skitter']], [0.5, ['night']], [0.7, ['skitter', 'skitter', 'night']], [0.93, ['night', 'night']]];
    for (const [f, ids] of groups) {
      const [i, j] = at(f);
      ids.forEach((id, k) => { const c = G.eco.add(id, cellX(i) + k * 1.4 - 1, cellZ(j) + (k % 2) * 1.5); c.homeX = cellX(i); c.homeZ = cellZ(j); c.cave = true; });
    }
  }

  function enter() {
    if (!state.built) build();
    state.group.visible = true; state.active = true; state.torchT = 0; state.lit = false;
    for (const r of state.resin) { r.taken = false; r.g.visible = true; }
    G.eco.clear();
    const p = G.p; p.pos.set(cellX(0), CAVE.y, cellZ(0)); p.vx = p.vz = p.vy = 0; p.ground = true; p.yaw = Math.PI; p.pitch = 0.3;
    // Blick Richtung Ausgang des Startfelds
    const nx = state.path[1]; if (nx) p.yaw = Math.atan2(-(nx[0] - 0), -(nx[1] - 0)) + Math.PI;
    spawnFoes();
  }
  function exit() {
    state.active = false; torch.intensity = 0; flame.visible = false; state.lit = false; state.torchT = 0;
    if (state.group) state.group.visible = false;
    for (const r of state.resin) r.g.visible = false;
    G.eco.clear();
    const p = G.p, x = STATION.x, z = STATION.z + 20;
    p.pos.set(x, height(x, z), z); p.vx = p.vz = p.vy = 0; p.ground = true; p.yaw = 0; p.pitch = 0;
  }
  const light = (n = 0) => { state.lit = true; state.torchT = Math.max(state.torchT, 0) + n; };

  G.interactions.push(() => {
    if (!state.active) return null;
    const p = G.p.pos;
    for (const r of state.resin) if (!r.taken && Math.hypot(r.x - p.x, r.z - p.z) < 2.2) {
      return state.lit || !r.first
        ? { label: 'Harz sammeln (Fackel verlängern)', hold: 0.8, run: () => { r.taken = true; r.g.visible = false; light(r.first ? 360 : 240); G.toast('Die Fackel brennt länger'); G.sfx.gather(); } }
        : { label: 'Harz mit der Solarwaffe entzünden', hold: 0.9, run: () => { r.taken = true; r.g.visible = false; light(360); G.banner('Feuer', 'Das Harz brennt – deine Fackel'); G.sfx.read(); } };
    }
    const s = state.shaft;
    if (s && Math.hypot(s.x - p.x, s.z - p.z) < 3) return { label: G.save.parts.includes('phasenplatte') ? 'Aus dem Schacht klettern' : 'Hochklettern (das Teil fehlt noch)', hold: 1.4, run: () => { exit(); G.fadeIn?.(); G.persist(); } };
    return null;
  });

  return {
    state, enter, exit, push, los,
    get active() { return state.active; },
    update(dt, camera) {
      if (!state.active) return;
      state.t += dt;
      if (state.lit) {
        state.torchT -= dt;
        if (state.torchT <= 0) { state.lit = false; G.toast('Die Fackel ist erloschen'); }
        else if (state.torchT < 25 && Math.floor(state.torchT * 2) % 8 === 0) G.toast('Die Fackel flackert – such neues Harz');
      }
      const on = state.lit ? Math.min(1, state.torchT / 4) : 0, fl = 0.9 + Math.sin(state.t * 23) * 0.05 + Math.sin(state.t * 9.1) * 0.05;
      torch.intensity = 16 * on * fl; torch.position.copy(camera.position).add(new THREE.Vector3(0, 0.2, 0));
      flame.visible = on > 0.02; if (flame.visible) { const v = new THREE.Vector3(-0.38, -0.12, -0.9).applyMatrix4(camera.matrixWorld); flame.position.copy(v); flame.scale.set(1, 0.8 + fl * 0.4, 1); }
      for (const r of state.resin) if (!r.taken) r.g.children[4].scale.setScalar(1 + Math.sin(state.t * 3 + r.x) * 0.25);
    },
    // Licht und Nebel der Höhle (nach dem Himmel setzen)
    apply(sky) {
      if (!state.active) return;
      sky.sun.intensity = 0; sky.hemi.intensity = state.lit ? 0.25 : 0.05;
      if (scene.fog) { scene.fog.color.setHex(0x050302); scene.fog.density = state.lit ? 0.035 : 0.3; }
    },
  };
}
