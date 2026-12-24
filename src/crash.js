import * as THREE from 'three';
import { height } from './regions.js';
import { clamp, lerp, smooth } from './noise.js';

// Absturz-Cutscene vor dem Aufwachen: Sturz durch die Atmosphäre → Cockpit → Kapselauswurf → Aufschlag.
export const CRASH_END = 12.4;
const $ = (id) => document.getElementById(id);
const M = (c, r = 0.6, m = 0.4) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });

function buildShip() {
  const g = new THREE.Group(), hull = M(0x9a948a), burnt = M(0x2b2522, 0.9, 0.2), orange = M(0xa4502a, 0.7, 0.2);
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); g.add(o); return o; };
  const X = Math.PI / 2;   // Längsachse = z, Nase bei +z
  add(new THREE.CylinderGeometry(2.2, 2.4, 9, 20), hull, 0, 0, 0, X);
  add(new THREE.ConeGeometry(2.2, 4, 20), burnt, 0, 0, 6.5, X);
  add(new THREE.CylinderGeometry(2.42, 2.42, 1, 20, 1, true), orange, 0, 0, -1.5, X);
  add(new THREE.CylinderGeometry(1.4, 1.9, 1.6, 16), burnt, 0, 0, -5.2, X);
  add(new THREE.BoxGeometry(13, 0.25, 3), hull, 0, -0.4, -2.2);
  add(new THREE.BoxGeometry(0.25, 3.6, 2.4), orange, 0, 2.8, -3.4);
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.7, 0.9, 3.4, 12), burnt, s * 4.2, -0.9, -2.6, X);
  return g;
}

export function createCrash(scene, G, podObj) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);

  let S = null;
  const start = new THREE.Vector3(-330, 260, 190), hit = new THREE.Vector3(22, 0, -34);
  const at = (t, out) => {   // Flugbahn, wird zum Ende hin schneller und steiler
    const u = clamp(t / 10.4), k = u * 0.55 + u * u * 0.45;
    return out.set(lerp(start.x, hit.x, k), lerp(start.y, hit.y, k * k * 0.35 + k * 0.65), lerp(start.z, hit.z, k));
  };
  const v = new THREE.Vector3(), w = new THREE.Vector3(), look = new THREE.Vector3();

  function puff(pos, col, size, life, vx, vy, vz, grow, add = false) {
    const s = S.pool[S.n++ % S.pool.length], m = s.spr.material;
    s.spr.position.copy(pos); s.t = 0; s.life = life; s.size = size; s.grow = grow; s.v.set(vx, vy, vz);
    m.color.setHex(col); m.blending = add ? THREE.AdditiveBlending : THREE.NormalBlending; s.spr.visible = true;
  }
  const rnd = (a) => (Math.random() - 0.5) * a;

  function begin() {
    hit.y = height(hit.x, hit.z);
    const root = new THREE.Group(), ship = buildShip(), pod = podObj.clone(true);
    pod.visible = false; root.add(ship, pod);
    const pool = [];
    for (let i = 0; i < 220; i++) {
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
      spr.visible = false; root.add(spr); pool.push({ spr, t: 0, life: 0, size: 1, grow: 1, v: new THREE.Vector3() });
    }
    scene.add(root); podObj.visible = false;
    S = { t: 0, root, ship, pod, pool, n: 0, emit: 0, boom: false, eject: false, podFrom: new THREE.Vector3() };
    $('crash').hidden = false; $('crash').className = ''; $('crashFlash').style.opacity = 0;
  }

  function end() {
    if (!S) return;
    scene.remove(S.root); S.pool.forEach((s) => s.spr.material.dispose()); podObj.visible = true;
    $('crash').hidden = true; $('sub').style.opacity = 0; $('c').style.filter = '';
    G.sfx.engine(0); S = null;
  }

  // Liefert false, sobald die Szene vorbei ist
  function frame(dt, cam) {
    const t = (S.t += dt), { ship, pod } = S;
    const cockpit = t > 4.4 && t < 7.4, ground = t >= 7.4;
    at(t, ship.position); at(t + 0.15, w); ship.lookAt(w);
    ship.rotateZ(Math.sin(t * 1.7) * 0.25 + smooth(3, 10, t) * t * 0.5);
    ship.visible = !cockpit && !S.boom;

    // Feuer und Rauch
    S.emit += dt;
    while (S.emit > 0.028 && !S.boom) {
      S.emit -= 0.028;
      if (!cockpit) {
        v.set(rnd(3), rnd(3), -5 + rnd(2)).applyQuaternion(ship.quaternion).add(ship.position);
        puff(v, Math.random() < 0.5 ? 0xff8a30 : 0xffc060, 4.5, 0.35, rnd(4), rnd(4), rnd(4), 1.6, true);
        puff(v, 0x3a3028, 4, 2.6, rnd(3), 2 + rnd(2), rnd(3), 3.5);
      }
    }
    if (ground && !S.eject && t > 8.3) { S.eject = true; S.podFrom.copy(ship.position); pod.visible = true; G.sfx.vent(); }
    if (S.eject) {
      const k = clamp((t - 8.3) / 3.2);
      pod.position.set(lerp(S.podFrom.x, 0, k), lerp(S.podFrom.y, height(0, -8) + 0.55, k) + Math.sin(k * Math.PI) * 18, lerp(S.podFrom.z, -8, k));
      pod.rotation.set(-0.12 + (1 - k) * 5, 0.25 + (1 - k) * 3, 0.3);
      if (k < 1 && Math.random() < dt * 30) puff(pod.position, 0x8a7a6a, 1.4, 1.2, rnd(1), 1, rnd(1), 2.5);
    }
    if (t > 10.4 && !S.boom) {
      S.boom = true;
      G.sfx.shatter(false, 8); G.sfx.land(); G.sfx.hurt();
      for (let i = 0; i < 60; i++) { v.set(hit.x + rnd(6), hit.y + 1, hit.z + rnd(6)); const a = Math.random() * 7, s = 6 + Math.random() * 22; puff(v, i % 3 ? 0xb8895a : 0x3a2c22, 6, 3, Math.cos(a) * s, 2 + Math.random() * 12, Math.sin(a) * s, 3.2); }
      for (let i = 0; i < 30; i++) { v.set(hit.x + rnd(4), hit.y + 2, hit.z + rnd(4)); puff(v, i % 2 ? 0xff7a20 : 0xffb050, 7, 0.9, rnd(26), Math.random() * 20, rnd(26), 2.4, true); }
    }
    for (const s of S.pool) {
      if (!s.spr.visible) continue;
      if ((s.t += dt) > s.life) { s.spr.visible = false; continue; }
      const k = s.t / s.life;
      s.spr.position.addScaledVector(s.v, dt); s.v.multiplyScalar(Math.exp(-dt * 1.4));
      s.spr.scale.setScalar(s.size * (1 + s.grow * k)); s.spr.material.opacity = (1 - k) * 0.85;
    }

    // Kamera
    const shake = cockpit ? 0.05 : S.boom ? 0.09 * (1 - smooth(10.4, 12, t)) : 0.006;
    let fov = 62;
    if (!cockpit && !ground) {
      const k = smooth(0, 4.4, t);
      cam.position.set(ship.position.x + lerp(46, 14, k), ship.position.y + lerp(10, 6, k), ship.position.z + lerp(40, 20, k));
      look.copy(ship.position);
    } else if (cockpit) {
      fov = 80;
      cam.position.copy(ship.position);
      at(t + 2.2, look); look.y -= 30 * smooth(5.5, 7.4, t); look.x += Math.sin(t * 2.3) * 14; look.y += Math.sin(t * 3.1) * 9;
    } else {
      cam.position.set(46, height(46, 34) + 2, 34);
      look.copy(S.boom ? v.set(hit.x, hit.y + 5, hit.z) : ship.position);
      fov = S.boom ? 68 : Math.round(lerp(26, 55, smooth(7.4, 10.4, t)));
    }
    cam.lookAt(look);
    cam.rotateZ(cockpit ? Math.sin(t * 2.1) * 0.22 : 0);
    cam.rotateX((Math.random() - 0.5) * shake); cam.rotateY((Math.random() - 0.5) * shake);
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }

    // Einblendungen
    $('crash').className = cockpit ? 'cockpit' : '';
    const alt = Math.max(0, Math.round((ship.position.y - hit.y) * 12));
    if (cockpit) $('crashWarn').textContent = (t < 6 ? 'HITZESCHILD VERSAGT' : 'NOTAUSSTIEG VORBEREITEN') + ` · HÖHE ${alt} m`;
    const line = t < 0.6 ? '' : t < 4.4 ? '„Mayday, Mayday. Hier Landemodul Sieben, wir verlieren die Kontrolle!“' : t < 7.4 ? '„Festhalten! Ich sprenge die Kapsel ab!“' : t < 10.4 ? '„… hört mich jemand?“' : '';
    $('sub').textContent = line; $('sub').style.opacity = line ? 1 : 0;
    $('crashFlash').style.opacity = t > 10.4 ? Math.max(0, 1 - (t - 10.4) * 2.5) : 0;
    $('fade').style.opacity = Math.max(1 - t * 1.4, smooth(11.2, 12.3, t));
    G.sfx.engine(S.boom ? 0 : 0.35 + 0.65 * smooth(0, 10, t), cockpit);
    return t < CRASH_END;
  }
  return { begin, end, frame, get on() { return !!S; } };
}
