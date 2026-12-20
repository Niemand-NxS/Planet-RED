// Schwebe-Bike: halb im Sand vergraben, wird freigelegt, dann fahrbar (Akku lädt in der Sonne)
import * as THREE from 'three';
import { height, color } from './regions.js';
import { fbm, noise, clamp, lerp } from './noise.js';
import { sfx } from './audio.js';

export const BIKE_SPOT = { x: -240, z: 260 };
export const DIGS = 5;
const SEAT = new THREE.Vector3(0, 1.38, 0.22);

function grain() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), im = x.createImageData(128, 128);
  for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
    const v = 0.78 + (fbm(i / 9, j / 9, 3) - 0.5) * 0.5 + (noise(i * 1.7, j * 1.7) - 0.5) * 0.18 + (noise(i / 2, j * 9) > 0.93 ? -0.25 : 0);
    im.data.set([v * 255, v * 255, v * 255, 255], (j * 128 + i) * 4);
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function cellTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#1b222b'; x.fillRect(0, 0, 64, 64); x.strokeStyle = '#3d4b5a'; x.lineWidth = 2;
  for (let i = 0; i <= 64; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 64); x.moveTo(0, i); x.lineTo(64, i); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function buildModel() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const map = grain();
  const rust = new THREE.MeshStandardMaterial({ color: 0xb06a3c, map, roughness: 0.6, metalness: 0.5, envMapIntensity: 0.6 });
  const bone = new THREE.MeshStandardMaterial({ color: 0xcfc2a8, map, roughness: 0.55, metalness: 0.3, envMapIntensity: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2b2825, roughness: 0.5, metalness: 0.75, envMapIntensity: 0.6 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x151313, roughness: 0.9 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x3a2417, roughness: 0.85 });
  const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };

  // Rumpf: Seitenprofil (x = nach vorn), extrudiert, leicht verbeult
  const s = new THREE.Shape();
  s.moveTo(-1.0, 0.3); s.lineTo(-1.1, 0.62); s.quadraticCurveTo(-1.02, 0.84, -0.78, 0.82); s.lineTo(-0.55, 0.65); s.lineTo(0.22, 0.66);
  s.quadraticCurveTo(0.55, 0.82, 0.82, 0.74); s.quadraticCurveTo(1.16, 0.64, 1.22, 0.45); s.quadraticCurveTo(1.2, 0.3, 0.9, 0.24);
  s.lineTo(-0.4, 0.2); s.quadraticCurveTo(-0.9, 0.2, -1.0, 0.3);
  const hullG = new THREE.ExtrudeGeometry(s, { depth: 0.36, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.08, bevelSegments: 4, curveSegments: 16 });
  hullG.translate(0, 0, -0.18); hullG.rotateY(Math.PI / 2);
  const hp = hullG.attributes.position;
  for (let i = 0; i < hp.count; i++) { const n = (fbm(hp.getX(i) * 5 + 3, hp.getZ(i) * 5 + hp.getY(i) * 3, 3) - 0.5) * 0.035; hp.setXYZ(i, hp.getX(i) + n, hp.getY(i) + n * 0.6, hp.getZ(i) + n); }
  hullG.computeVertexNormals();
  add(hullG, rust, 0, 0, 0);
  // Knochenfarbene Zierstreifen und Panzerplatte an der Nase
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.012, 0.055, 1.35), bone, sx * 0.272, 0.5, -0.1);
  add(new THREE.BoxGeometry(0.34, 0.03, 0.5), bone, 0, 0.8, -0.78).rotation.x = 0.28;
  // Unterboden, Seitenpods mit Lüftungsschlitzen
  add(new THREE.BoxGeometry(0.52, 0.13, 1.9), dark, 0, 0.19, 0.05);
  for (const sx of [-1, 1]) {
    add(new THREE.BoxGeometry(0.15, 0.2, 0.95), rust, sx * 0.33, 0.34, 0.12);
    for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(0.012, 0.13, 0.03), dark, sx * 0.41, 0.34, -0.2 + i * 0.1);
  }
  // Sitz
  const seat = add(new THREE.CapsuleGeometry(0.12, 0.62, 6, 14), leather, 0, 0.7, 0.18); seat.rotation.x = Math.PI / 2; seat.scale.set(1.3, 1, 0.55);
  // Lenker, Griffe, Anzeige, Scheibe
  add(new THREE.CylinderGeometry(0.014, 0.018, 0.24, 10), dark, 0, 0.88, -0.5);
  add(new THREE.CylinderGeometry(0.014, 0.014, 0.74, 10), dark, 0, 0.99, -0.5).rotation.z = Math.PI / 2;
  const grips = [];
  for (const sx of [-1, 1]) { const gr = add(new THREE.CylinderGeometry(0.02, 0.02, 0.15, 10), rubber, sx * 0.33, 0.99, -0.5); gr.rotation.z = Math.PI / 2; grips.push(gr); add(new THREE.BoxGeometry(0.012, 0.012, 0.1), dark, sx * 0.3, 0.97, -0.56); }
  const gauge = add(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 18), dark, 0, 1.02, -0.56); gauge.rotation.x = -1.1;
  const gl = add(new THREE.CircleGeometry(0.04, 18), new THREE.MeshBasicMaterial({ color: 0xffa24a, transparent: true, opacity: 0.55 }), 0, 1.0, -0.54); gl.rotation.x = -1.1 - Math.PI / 2 + Math.PI; gl.position.set(0, 1.025, -0.545); gl.rotation.set(-1.1 + Math.PI / 2 * 0 - Math.PI / 2 + Math.PI, 0, 0); gl.visible = false;
  const glass = add(new THREE.CylinderGeometry(0.42, 0.42, 0.24, 20, 1, true, Math.PI * 0.7, Math.PI * 0.6), new THREE.MeshStandardMaterial({ color: 0x4a3420, transparent: true, opacity: 0.38, roughness: 0.1, metalness: 0.2, side: THREE.DoubleSide }), 0, 1.0, -0.2);
  glass.rotation.y = Math.PI; glass.scale.set(1, 1, 1); glass.position.set(0, 1.0, -0.2 - 0.0);
  glass.rotation.x = -0.3;
  // Hände auf den Griffen (Handschuh + Ärmel), nur in der Ich-Ansicht relevant
  const glove = new THREE.MeshStandardMaterial({ color: 0x2c2520, roughness: 0.85 }), sleeve = new THREE.MeshStandardMaterial({ color: 0x554e44, roughness: 0.95 }), cuff = new THREE.MeshStandardMaterial({ color: 0x8c4426, roughness: 0.7 });
  const hands = new THREE.Group(); body.add(hands); hands.visible = false;
  for (const sx of [-1, 1]) {
    const h = add(new THREE.SphereGeometry(0.048, 12, 10), glove, sx * 0.33, 1.0, -0.5, hands); h.scale.set(1.15, 0.9, 1.35);
    const fa = new THREE.Vector3(sx * 0.27, 1.13, 0.05), hand = new THREE.Vector3(sx * 0.33, 1.015, -0.47), mid = fa.clone().lerp(hand, 0.18);
    const len = fa.distanceTo(hand), arm = add(new THREE.CylinderGeometry(0.042, 0.036, len, 12), sleeve, 0, 0, 0, hands);
    arm.position.copy(hand).lerp(fa, 0.5); arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), fa.clone().sub(hand).normalize());
    const cf = add(new THREE.CylinderGeometry(0.046, 0.046, 0.03, 12), cuff, 0, 0, 0, hands); cf.position.copy(hand).lerp(fa, 0.14); cf.quaternion.copy(arm.quaternion);
    void mid;
  }
  // Schwebedüsen unten (warm glühend) vorn und hinten
  const pads = [];
  for (const [sx, z] of [[-1, -0.72], [1, -0.72], [-1, 0.72], [1, 0.72]]) {
    const ring = add(new THREE.TorusGeometry(0.17, 0.03, 8, 20), dark, sx * 0.3, 0.17, z); ring.rotation.x = Math.PI / 2;
    const d = add(new THREE.CircleGeometry(0.155, 20), new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), sx * 0.3, 0.15, z); d.rotation.x = Math.PI / 2; pads.push(d);
  }
  // Heckgebläse mit rotierenden Schaufeln
  const duct = add(new THREE.CylinderGeometry(0.23, 0.23, 0.2, 22, 1, true), dark, 0, 0.58, 1.06); duct.rotation.x = Math.PI / 2; duct.material = dark.clone(); duct.material.side = THREE.DoubleSide;
  const fan = new THREE.Group(); fan.position.set(0, 0.58, 1.06); body.add(fan);
  for (let i = 0; i < 8; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.012, 0.07), dark); b.position.set(Math.cos(i / 8 * 6.283) * 0.11, Math.sin(i / 8 * 6.283) * 0.11, 0); b.rotation.z = i / 8 * 6.283; b.rotation.x = 0.5; fan.add(b); }
  add(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 10), rust, 0, 0, 0, fan).rotation.x = Math.PI / 2;
  // Solarpaneel auf dem Heck, Antenne
  add(new THREE.BoxGeometry(0.36, 0.014, 0.4), new THREE.MeshStandardMaterial({ map: cellTex(), roughness: 0.35, metalness: 0.4 }), 0, 0.855, 0.76).rotation.x = -0.12;
  const ant = add(new THREE.CylinderGeometry(0.004, 0.007, 0.7, 6), dark, 0.2, 1.1, 0.92); ant.rotation.z = -0.1; ant.rotation.x = 0.15;
  // Kleine Details: Tankdeckel, Kabelbündel
  add(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 14), dark, 0.0, 0.8, -0.05);
  // Markierungsfahne: hoher Mast mit orangefarbenem Tuch, nur am geparkten Bike
  const flag = new THREE.Group(); flag.position.set(0.22, 0.8, 0.92); body.add(flag);
  add(new THREE.CylinderGeometry(0.012, 0.016, 4.2, 6), dark, 0, 2.1, 0, flag);
  const cl = add(new THREE.PlaneGeometry(0.9, 0.55, 6, 1), new THREE.MeshStandardMaterial({ color: 0xd9692a, roughness: 0.9, side: THREE.DoubleSide }), 0.45, 3.85, 0, flag);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.1, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; shadow.scale.set(0.6, 1.1, 1); g.add(shadow);
  g.traverse((o) => { o.castShadow = false; });
  return { g, body, fan, pads, hands, shadow, flag, cloth: cl };
}

export function createBike(G) {
  const scene = G.scene, p = G.p;
  const sv = () => (G.save.bike ||= { dug: 0, charge: 100, seen: false, x: BIKE_SPOT.x, z: BIKE_SPOT.z, yaw: 0.6 });
  const st = { riding: false, speed: 0, model: null, mound: null, dugVis: -1, t: 0, dustT: 0, anim: 0, pos: new THREE.Vector3() };
  const hud = document.getElementById('bikehud'), bar = document.getElementById('bikeB'), vEl = document.getElementById('bikeV');

  function sand(x, z) { const o = [0, 0, 0]; color(x, z, height(x, z), 1, o); return new THREE.Color(o[0], o[1], o[2]); }
  function buildMound(x, z) {
    const geo = new THREE.SphereGeometry(1, 36, 18), pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const X = pos.getX(i), Y = pos.getY(i), Z = pos.getZ(i);
      const n = 1 + (fbm(X * 3 + 7, Z * 3 + 2, 3) - 0.5) * 0.4;
      pos.setXYZ(i, X * n, Math.max(Y, -0.15) * (0.9 + 0.2 * n), Z * n);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: sand(x, z).multiplyScalar(1.05), roughness: 1, flatShading: false }));
    m.receiveShadow = true; return m;
  }
  function ensure() {
    const b = sv();
    if (!st.model) { st.model = buildModel(); scene.add(st.model.g); }
    if (b.dug < DIGS && !st.mound) { st.mound = buildMound(b.x, b.z); scene.add(st.mound); st.dugVis = -1; }
  }
  function remove() {
    if (st.model) { scene.remove(st.model.g); st.model = null; }
    if (st.mound) { scene.remove(st.mound); st.mound = null; }
  }
  const dist = () => Math.hypot(p.pos.x - sv().x, p.pos.z - sv().z);

  // Pose des geparkten Bikes (Grabstand, Mulde im Sand)
  function layout(dt) {
    const b = sv(), m = st.model; if (!m) return;
    const g = height(b.x, b.z), k = 1 - Math.exp(-dt * 6);
    const d = b.dug / DIGS;
    st.anim = st.dugVis < 0 ? d : lerp(st.anim, d, k); st.dugVis = d;
    const a = st.anim, bury = 1 - a;
    m.g.position.set(b.x, g - bury * 0.48 + 0.06, b.z);
    m.g.rotation.set(0, b.yaw, 0);
    m.body.rotation.set(-0.24 * bury, 0, 0.3 * bury);
    m.shadow.visible = a > 0.95; m.shadow.position.y = 0.03 - (m.g.position.y - g);
    for (const f of m.pads) f.material.opacity = 0;
    m.hands.visible = false; m.flag.visible = true;
    if (st.mound) {
      st.mound.position.set(b.x, g - 0.1, b.z); st.mound.rotation.y = b.yaw;
      st.mound.scale.set(lerp(1.75, 2.4, a), lerp(0.58, 0.05, a), lerp(1.35, 1.9, a));
      if (b.dug >= DIGS && a > 0.985) { scene.remove(st.mound); st.mound = null; }
    }
  }

  function mount() {
    const b = sv(); if (st.riding || G.cave.active || b.dug < DIGS) return;
    st.riding = true; st.speed = 0; p.vx = p.vz = 0; p.yaw = b.yaw; G.onRide?.(true);
    G.banner('Schwebe-Bike', 'W Gas · Shift Boost · E absteigen');
  }
  function dismount() {
    if (!st.riding) return;
    const b = sv(); st.riding = false; G.onRide?.(false);
    b.x = p.pos.x; b.z = p.pos.z; b.yaw = p.yaw;
    const side = p.yaw + Math.PI / 2; p.pos.x += Math.sin(side) * -1.4 * -1; p.pos.z += Math.cos(side) * -1.4 * -1;
    p.vx = p.vz = 0; p.pos.y = height(p.pos.x, p.pos.z); p.ground = true; st.speed = 0; sfx.engine(0);
    if (st.model) layout(0);
  }

  G.interactions.unshift(() => st.riding ? { label: 'Absteigen', run: dismount } : null);
  G.interactions.unshift(() => {
    const b = sv(); if (st.riding || G.cave.active || dist() > 3.8) return null;
    if (b.dug < DIGS) return { label: `Sand wegschaufeln ${b.dug}/${DIGS}`, hold: 1.1, run: () => { b.dug++; G.dust(b.x + (Math.random() - 0.5) * 2, height(b.x, b.z) + 0.4, b.z + (Math.random() - 0.5) * 2, 30, 2); sfx.gather(); G.shake(0.06); if (b.dug >= DIGS) G.banner('Schwebe-Bike freigelegt', 'Akku lädt in der Sonne'); } };
    return { label: 'Aufsteigen', run: mount };
  });

    return {
    get riding() { return st.riding; }, get speed() { return st.speed; }, mount, dismount,
    maxSpeed(boost) { const c = sv().charge; return c <= 0.2 ? 3.2 : boost ? 64 : 40; },
    seat: SEAT,
    marks: () => (st.riding || dist() < 6 ? [] : [{ x: sv().x, z: sv().z, name: 'Schwebe-Bike', bike: true }]),
    update(dt) {
      const b = sv(); st.t += dt;
      const d = dist();
      if (!st.model && d < 280) ensure();
      else if (st.model && d > 400 && !st.riding) remove();
      if (!b.seen && b.dug < DIGS && d < 45) { b.seen = true; G.toast('Etwas Metallisches ragt aus dem Sand …'); }
      const day = (G.sun?.() ?? 0) > 0.15;
      if (!st.riding) { if (day) b.charge = Math.min(100, b.charge + dt * 1.3); layout(dt); }
      if (!st.model) return;
      const m = st.model, bd = m.body;
      if (m.flag.visible) { const cp = m.cloth.geometry.attributes.position; for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin(st.t * 4 + cp.getX(i) * 6) * 0.07 * (cp.getX(i) + 0.45)); cp.needsUpdate = true; }
      if (st.riding) {
        const sp = Math.hypot(p.vx, p.vz); st.speed = sp;
        const boost = G.boosting;
        b.charge = Math.max(0, b.charge - dt * (sp > 1 ? 0.55 + sp / 40 + (boost ? 3.2 : 0) : 0.05));
        const yaw = p.yaw, fx = -Math.sin(yaw), fz = -Math.cos(yaw), g = height(p.pos.x, p.pos.z);
        const hF = height(p.pos.x + fx * 1.2, p.pos.z + fz * 1.2), hB = height(p.pos.x - fx * 1.2, p.pos.z - fz * 1.2);
        const side = p.vx * Math.cos(yaw) - p.vz * Math.sin(yaw);
        m.g.position.set(p.pos.x, p.pos.y, p.pos.z); m.g.rotation.set(0, yaw, 0);
        bd.rotation.x = lerp(bd.rotation.x, Math.atan2(hF - hB, 2.4) * 0.9 + Math.sin(st.t * 3) * 0.004, 1 - Math.exp(-dt * 8));
        bd.rotation.z = lerp(bd.rotation.z, clamp(-side * 0.018, -0.3, 0.3), 1 - Math.exp(-dt * 6));
        m.shadow.visible = true; m.shadow.position.y = g - p.pos.y + 0.03;
        const lvl = clamp(sp / 44), on = b.charge > 0.2 ? 1 : 0.1;
        for (const f of m.pads) f.material.opacity = (0.35 + lvl * 0.55 + (boost ? 0.2 : 0)) * on * (0.85 + Math.random() * 0.15);
        m.hands.visible = true; m.flag.visible = false; m.fan.rotation.z += dt * (10 + sp * 2.2) * on;
        if ((st.sndT = (st.sndT || 0) - dt) < 0) { st.sndT = 0.12; sfx.engine(lvl * on + 0.12 * on, boost); }
        b.x = p.pos.x; b.z = p.pos.z; b.yaw = yaw;
        // Staub unter den Düsen
        if (sp > 2 && (st.dustT -= dt) < 0) { st.dustT = 0.06; G.dust(p.pos.x - fx * 0.9, g + 0.15, p.pos.z - fz * 0.9, 2, 0.8 + lvl); }
        // Rammen: Kreaturen vor dem Bike werden getroffen
        if (sp > 14) for (const c of G.eco.list) {
          if (c.dead || c.hitBike > st.t) continue;
          const dx = c.x - p.pos.x, dz = c.z - p.pos.z, r = 1.6 + (c.scale || 1) * 0.5;
          if (dx * dx + dz * dz < r * r && (dx * fx + dz * fz) > 0) {
            c.hitBike = st.t + 1; G.eco.damage(c, 18 + sp * 2.2, true); G.shake(0.5);
            p.vx *= 0.55; p.vz *= 0.55; const l = Math.hypot(dx, dz) || 1; c.x += dx / l * 1.5; c.z += dz / l * 1.5;
            G.hurt?.(3 + sp * 0.12, c.x, c.z);
          }
        }
        if (b.charge <= 0 && !st.empty) { st.empty = true; G.toast('Akku leer – im Sonnenlicht laden'); }
        if (b.charge > 3) st.empty = false;
      }
      // HUD
      const show = st.riding;
      if (hud) { hud.classList.toggle('on', show); if (show) { bar.style.width = b.charge + '%'; bar.classList.toggle('low', b.charge < 15); vEl.textContent = Math.round(st.speed * 3.6) + ' km/h'; } }
    },
  };
}
