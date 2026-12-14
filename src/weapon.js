// Solarwaffe: Viewmodel, Animationen, Ladung, Hitze, Geschosse
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { height } from './regions.js';
import { clamp, lerp, smooth } from './noise.js';
import { sfx } from './audio.js';

export class Weapon {
  constructor(renderer, scene) {
    this.world3 = scene;
    this.energy = 55; this.heat = 0; this.charge = 0; this.cool = 0; this.venting = 0;
    this.max = 100; this.rate = 1; this.mode = 'puls';
    this.kick = 0; this.sway = new THREE.Vector2(); this.open = 0; this.bob = 0;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.01, 10);
    this.scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    this.sunL = new THREE.DirectionalLight(0xffffff, 2);
    this.amb = new THREE.HemisphereLight(0xffffff, 0x664433, 0.5);
    this.scene.add(this.sunL, this.amb);
    this.build();
    this.shots = []; this.sparks = [];
    this.shotGeo = new THREE.SphereGeometry(1, 10, 8);
    this.shotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.1, 1.3) });
    this.light = new THREE.PointLight(0xffa850, 0, 28, 1.6);
    scene.add(this.light);
    const n = 400;
    this.sparkPos = new Float32Array(n * 3).fill(-9999);
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    this.sparkPts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xf2c48a, size: 0.16 }));
    this.sparkPts.frustumCulled = false;
    scene.add(this.sparkPts);
    this.si = 0;
  }
  build() {
    const M = (color, metalness, roughness) => new THREE.MeshStandardMaterial({ color, metalness, roughness, envMapIntensity: 0.55 });
    const shell = M(0xb9ae9c, 0.35, 0.48), dark = M(0x26262a, 0.75, 0.38), brass = M(0xa9813f, 0.95, 0.3),
      cell = M(0x1c2740, 0.8, 0.18), glove = M(0x34302c, 0.1, 0.85), suit = M(0x565046, 0.05, 0.95);
    this.gun = new THREE.Group();
    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = this.gun) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m;
    };
    const B = (w, h, d, r = 0.008) => new RoundedBoxGeometry(w, h, d, 3, r);
    const C = (a, b, l, s = 24) => new THREE.CylinderGeometry(a, b, l, s).rotateX(Math.PI / 2);
    // Gehäuse
    add(B(0.09, 0.075, 0.2, 0.02), shell, 0, 0, 0.09);
    add(B(0.094, 0.022, 0.21), dark, 0, -0.035, 0.09);
    add(B(0.075, 0.06, 0.13, 0.018), shell, 0, -0.008, 0.245, 0.12);
    add(B(0.035, 0.11, 0.05, 0.012), dark, 0, -0.095, 0.14, -0.3);
    add(B(0.05, 0.03, 0.2), dark, 0, -0.04, -0.14);
    // Lauf
    add(C(0.02, 0.024, 0.3), dark, 0, 0, -0.2);
    for (let i = 0; i < 5; i++) add(new THREE.TorusGeometry(0.029, 0.0055, 8, 28), i % 2 ? dark : brass, 0, 0, -0.16 - i * 0.045);
    add(C(0.034, 0.029, 0.05), shell, 0, 0, -0.375);
    add(C(0.016, 0.016, 0.012), M(0x0a0806, 0.2, 0.9), 0, 0, -0.398);
    for (const s of [-1, 1]) {
      add(B(0.006, 0.012, 0.27, 0.002), brass, s * 0.032, 0.022, -0.22);
      for (let i = 0; i < 4; i++) add(B(0.004, 0.028, 0.012, 0.001), dark, s * 0.047, 0.004, 0.11 + i * 0.022);
    }
    // Solarkern im Käfig
    this.coreMat = new THREE.MeshStandardMaterial({ color: 0x3a1c08, emissive: 0xff9a3c, roughness: 0.25 });
    this.core = add(new THREE.IcosahedronGeometry(0.027, 2), this.coreMat, 0, 0.062, -0.015);
    this.rings = [0, 1].map((i) => add(new THREE.TorusGeometry(0.037 + i * 0.006, 0.0028, 6, 40), brass, 0, 0.062, -0.015));
    add(B(0.07, 0.012, 0.07), dark, 0, 0.035, -0.015);
    // Ausklappbare Kollektoren
    this.vanes = [-1, 1].map((s) => {
      const p = new THREE.Group(); p.position.set(s * 0.045, 0.03, 0.04); this.gun.add(p);
      add(B(0.062, 0.005, 0.15, 0.002), brass, s * 0.031, 0, 0, 0, 0, 0, p);
      for (let i = 0; i < 4; i++) add(B(0.052, 0.003, 0.031, 0.001), cell, s * 0.031, 0.0035, -0.054 + i * 0.036, 0, 0, 0, p);
      p.userData.s = s; return p;
    });
    // Anzeige: 8 Energiesegmente
    this.segs = Array.from({ length: 8 }, (_, i) => add(B(0.004, 0.009, 0.015, 0.001),
      new THREE.MeshStandardMaterial({ color: 0x1a120a, emissive: 0xd98a3a }), -0.047, 0.022, 0.175 - i * 0.02));
    // Hände
    const limb = (mat, r, a, b) => {
      const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va);
      const m = add(new THREE.CapsuleGeometry(r, d.length(), 6, 14), mat, 0, 0, 0);
      m.position.copy(va).addScaledVector(d, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    };
    limb(glove, 0.033, [0.012, -0.085, 0.14], [0.035, -0.12, 0.2]);
    limb(suit, 0.048, [0.045, -0.13, 0.23], [0.17, -0.27, 0.5]);
    limb(M(0xa4502a, 0.1, 0.8), 0.051, [0.075, -0.163, 0.295], [0.092, -0.182, 0.33]);
    limb(glove, 0.014, [0.022, -0.07, 0.11], [-0.018, -0.065, 0.105]);
    limb(glove, 0.031, [-0.015, -0.075, -0.13], [-0.06, -0.11, -0.08]);
    for (let i = 0; i < 4; i++) limb(glove, 0.0105, [-0.035, -0.066, -0.17 + i * 0.024], [0.032, -0.054, -0.17 + i * 0.024]);
    limb(suit, 0.045, [-0.08, -0.125, -0.06], [-0.3, -0.31, 0.3]);
    this.scene.add(this.gun);
    this.muzzle = new THREE.Object3D(); this.muzzle.position.z = -0.41; this.gun.add(this.muzzle);
  }
  vent() { if (this.venting <= 0 && this.heat > 0.15) { this.venting = 1.5; this.charge = 0; sfx.vent(); } }
  fire(cam, power) {
    if (this.venting > 0 || this.cool > 0) return false;
    const cost = (4 + power * 26) * (this.mode === 'streu' ? 2.2 : this.mode === 'lanze' ? 1.6 : 1);
    if (this.energy < cost - 0.01) { sfx.empty(); this.cool = 0.25; return false; }
    this.energy -= cost;
    this.heat += 0.1 + power * 0.4;
    this.cool = 0.17 + power * 0.5;
    this.kick = 1 + power * 2;
    sfx.shot(power);
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const start = new THREE.Vector3(0.14, -0.1, -0.8).applyQuaternion(cam.quaternion).add(cam.position);
    const aim = cam.position.clone().addScaledVector(dir, 90).sub(start).normalize();
    const n = this.mode === 'streu' ? 6 : 1, lance = this.mode === 'lanze';
    for (let i = 0; i < n; i++) {
      const v = aim.clone();
      if (n > 1) v.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.09)).normalize();
      const size = (0.07 + power * 0.22) * (n > 1 ? 0.6 : lance ? 0.7 : 1);
      const mesh = new THREE.Mesh(this.shotGeo, this.shotMat);
      mesh.position.copy(start);
      mesh.scale.set(size, size, size * (lance ? 30 : 7));
      mesh.lookAt(start.clone().add(v));
      this.world3.add(mesh);
      this.shots.push({ mesh, vel: v.multiplyScalar(lance ? 260 : 150 - power * 50), life: n > 1 ? 0.45 : 2.5, power: n > 1 ? power * 0.4 : power, lance, seen: new Set() });
    }
    if (this.heat >= 1) { this.heat = 1; this.vent(); }
    return true;
  }
  burstAt(p, n, speed) {
    for (let i = 0; i < n; i++) {
      const k = this.si++ % 400;
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9, Math.random() - 0.5).multiplyScalar(speed);
      this.sparks[k] = { p: p.clone(), v, life: 0.5 + Math.random() * 0.8 };
    }
  }
  updateShots(dt, world) {
    let lit = null;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i], p = s.mesh.position;
      s.life -= dt;
      const cols = world.near(p.x, p.z), steps = Math.ceil(s.vel.length() * dt / 0.45);
      let hit = false;
      for (let k = 0; k < steps && !hit; k++) {
        p.addScaledVector(s.vel, dt / steps);
        const got = this.onHit?.(p, s);
        if (got) { this.burstAt(p, 14, 5); sfx.hit(got > 1); if (!s.lance) hit = true; }
        hit = hit || p.y < height(p.x, p.z) || cols.some((c) => p.y < c.top && (p.x - c.x) ** 2 + (p.z - c.z) ** 2 < c.r * c.r);
      }
      if (hit) { this.burstAt(p, 24 + s.power * 80, 6 + s.power * 10); sfx.impact(clamp(1 - p.distanceTo(this.lastCam) / 120) * (0.5 + s.power)); }
      if (hit || s.life <= 0) { this.world3.remove(s.mesh); this.shots.splice(i, 1); } else lit = s;
    }
    if (lit) { this.light.position.copy(lit.mesh.position); this.light.intensity = 40 + lit.power * 160; }
    else this.light.intensity *= Math.exp(-dt * 9);
    this.sparks.forEach((s, k) => {
      if (!s) return;
      s.life -= dt; s.v.y -= 12 * dt; s.p.addScaledVector(s.v, dt);
      if (s.life <= 0) { s.p.y = -9999; this.sparks[k] = null; }
      this.sparkPos.set([s.p.x, s.p.y, s.p.z], k * 3);
    });
    this.sparkPts.geometry.attributes.position.needsUpdate = true;
  }
  // sun: 0..1 direkte Einstrahlung
  update(dt, t, cam, world, sun, move, look, sky) {
    this.lastCam = cam.position;
    this.cool -= dt;
    this.charging = sun > 0.05 && this.energy < this.max;
    this.energy = clamp(this.energy + sun * 2.4 * this.rate * dt, 0, this.max);
    this.heat = Math.max(0, this.heat - dt * (this.venting > 0 ? 0.7 : 0.1));
    this.venting -= dt;
    this.updateShots(dt, world);
    this.open = lerp(this.open, sun > 0.05 && this.venting <= 0 && this.charge === 0 ? 1 : 0, 1 - Math.exp(-dt * 4));
    this.kick *= Math.exp(-dt * 11);
    this.sway.x = lerp(this.sway.x, clamp(-look.x * 0.0009, -0.05, 0.05), 1 - Math.exp(-dt * 9));
    this.sway.y = lerp(this.sway.y, clamp(look.y * 0.0009, -0.04, 0.04), 1 - Math.exp(-dt * 9));
    this.bob += dt * move * 1.55;
    const amp = clamp(move / 9) * 0.014;
    const v = this.venting > 0 ? Math.sin(clamp(1 - this.venting / 1.5) * Math.PI) : 0;
    const run = smooth(6.5, 9, move);
    const narrow = cam.aspect < 1;
    const shake = this.charge * 0.0025;
    this.gun.position.set(
      (narrow ? 0.1 : 0.2) + Math.sin(this.bob) * amp + this.sway.x + (Math.random() - 0.5) * shake,
      -0.165 - Math.abs(Math.cos(this.bob)) * amp + this.sway.y + Math.sin(t * 1.4) * 0.0028 - v * 0.04 - run * 0.02,
      -0.6 + this.kick * 0.045);
    this.gun.rotation.set(this.kick * 0.09 + v * 0.35 + this.sway.y - run * 0.12, this.sway.x * 1.6 + 0.04 + run * 0.35, -v * 0.6 + this.sway.x);
    this.vanes.forEach((p) => { p.rotation.z = p.userData.s * lerp(-1.25, 0.12, Math.max(this.open, v)); });
    const e = this.energy / this.max;
    this.coreMat.emissiveIntensity = 0.1 + e * 1.3 + this.charge * 2.2 + (this.charging ? Math.sin(t * 5) * 0.2 : 0);
    this.core.scale.setScalar(0.75 + e * 0.25 + this.charge * 0.25);
    this.rings[0].rotation.set(t * (0.5 + this.charge * 9), t * 0.3, 0);
    this.rings[1].rotation.set(0, t * (0.7 + this.charge * 7), t * 0.4);
    this.segs.forEach((s, i) => { s.material.emissiveIntensity = e * 8 > i + 0.3 ? 1.1 : 0; });
    // Licht der Spielwelt in Kamerakoordinaten übernehmen
    const inv = cam.quaternion.clone().invert();
    this.sunL.position.copy(sky.sun.position).sub(sky.sun.target.position).normalize().applyQuaternion(inv);
    this.sunL.color.copy(sky.sun.color); this.sunL.intensity = sky.sun.intensity * (sun > 0 || sky.day < 0.3 ? 0.75 : 0.2);
    this.amb.color.copy(sky.hemi.color); this.amb.groundColor.copy(sky.hemi.groundColor);
    this.amb.intensity = sky.hemi.intensity * 0.7;
    this.scene.environmentIntensity = 0.12 + sky.day * 0.55;
  }
}
