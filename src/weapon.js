// Solarwaffe: Viewmodel, Animationen, Ladung, Hitze, Geschosse
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { height } from './regions.js';
import { clamp, lerp, smooth } from './noise.js';
import { sfx } from './audio.js';
import { buildHands, buildRelaxed } from './hands.js';
import { buildPistol } from './pistol.js';
import { buildTorch } from './torch.js';

export class Weapon {
  constructor(renderer, scene) {
    this.world3 = scene;
    this.energy = 500; this.heat = 0; this.charge = 0; this.cool = 0; this.venting = 0;
    this.max = 500; this.rate = 1; this.mode = 'puls';
    this.holstered = false; this.stow = 0;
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
    this.gun = new THREE.Group();
    buildPistol(this);
    buildHands(this.gun);
    this.scene.add(this.gun);
    this.torch = buildTorch(this); this.scene.add(this.torch.g); this.torchOn = 0; this.torchShow = 0;
    this.relaxed = buildRelaxed(); this.relaxed.visible = false; this.scene.add(this.relaxed);
  }
  vent() { if (this.venting <= 0 && this.heat > 0.15) { this.venting = 1.5; this.charge = 0; sfx.vent(); } }
  fire(cam, power) {
    if (this.venting > 0 || this.cool > 0 || this.stow > 0.05) return false;
    const cost = (3 + power * 20) * (this.mode === 'streu' ? 2.2 : this.mode === 'lanze' ? 1.6 : 1);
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
      s.last ||= p.clone();
      for (let k = 0; k < steps && !hit; k++) {
        s.last.copy(p);
        p.addScaledVector(s.vel, dt / steps);
        const got = this.onHit?.(p, s);
        if (got) { this.burstAt(p, 14, 5); sfx.hit(got > 1); if (!s.lance) hit = true; }
        if (!hit && this.onObject?.(p, s)) { hit = !s.lance; continue; }
        hit = hit || p.y < height(p.x, p.z) || false;
        if (!hit) {
          // Hindernis getroffen: das zugehörige Objekt nimmt Schaden
          const c = cols.find((c) => p.y < c.top && (p.x - c.x) ** 2 + (p.z - c.z) ** 2 < c.r * c.r);
          if (c) { hit = true; if (c.id) this.onObject?.(p, s, c.id); }
        }
      }
      if (hit) { if (!s.solidHit && p.y < height(p.x, p.z) + 0.3) this.onGround?.(p, s.power); else this.burstAt(p, 14 + s.power * 40, 6 + s.power * 8); sfx.impact(clamp(1 - p.distanceTo(this.lastCam) / 120) * (0.5 + s.power)); }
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
    this.energy = clamp(this.energy + sun * 12 * this.rate * (this.holstered ? 1.3 : 1) * dt, 0, this.max);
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
    this.ready = lerp(this.ready ?? 0, this.aiming || this.cool > -0.35 ? 1 : 0, 1 - Math.exp(-dt * 12));
    const run = smooth(6.5, 9, move) * (1 - this.ready);
    const narrow = cam.aspect < 1;
    const shake = this.charge * 0.0025;
    this.stow = clamp(this.stow + (this.holstered ? dt : -dt) * 2.8);
    const st = smooth(0, 1, this.stow);
    this.gun.visible = this.stow < 0.98;
    this.rdown = lerp(this.rdown ?? 0, smooth(0.2, 0.65, -cam.rotation.x), 1 - Math.exp(-dt * 9));
    const iw = this.introW || 0;
    if (iw > 0) this.rdown = 1;
    this.relaxed.visible = this.stow > 0.03 && this.rdown > 0.02;
    if (this.relaxed.visible) {
      const a = iw > 0 ? iw : smooth(0.0, 1, this.stow) * this.rdown, sw = Math.sin(this.bob) * clamp(move / 9);
      this.relaxed.userData.hands.forEach((h) => {
        const d = h.userData.d, ph = sw * d;
        h.position.set(d * (narrow ? 0.085 : 0.2) + this.sway.x * 0.8 + d * run * 0.01, -0.215 - (1 - a) * 0.42 - Math.abs(Math.cos(this.bob)) * amp * 0.9 + this.sway.y + Math.sin(t * 1.3 + d) * 0.0025, -0.4 + ph * 0.07 * (1 + run * 0.6));
        h.visible = !(d < 0 && this.torchShow > 0.3);
        h.rotation.set(0.5 - ph * 0.22 * (1 + run) + (1 - a) * 0.5, -d * 0.1 + this.sway.x, 0);
        h.userData.inner.rotation.z = -d * 1.1;
        h.userData.mesh.visible = !(iw > 0.02); h.userData.flat.visible = iw > 0.02;
        if (iw > 0) {   // Hände bleiben flach auf dem Boden, während die Kamera sich hebt
          const th = cam.rotation.x, e = this.introEye || 0.6, f = 0.5 - 0.14 * smooth(7.4, 9.4, this.introT || 0), c = Math.cos(th), s = Math.sin(th);
          const shake = Math.sin(t * 9 + d) * 0.004 * smooth(7.4, 8.2, this.introT || 0) * (1 - smooth(9.4, 10.4, this.introT || 0));
          h.position.set(d * 0.19 + shake, -f * s - e * c - (1 - iw) * 0.35, -(f * c - e * s));
          h.rotation.set(-th + 0.12, -d * 0.12, 0);
          h.userData.inner.rotation.z = -d * 0.06;
        }
      });
    }
    this.gun.position.set(
      (narrow ? 0.07 : 0.135) + Math.sin(this.bob) * amp + this.sway.x + (Math.random() - 0.5) * shake,
      -0.118 - Math.abs(Math.cos(this.bob)) * amp + this.sway.y + Math.sin(t * 1.4) * 0.0028 - v * 0.04 - run * 0.02,
      -0.5 + this.kick * 0.05);
    this.gun.position.y -= st * 0.42; this.gun.position.x += st * 0.14;
    this.gun.rotation.set(this.kick * 0.09 + v * 0.35 + this.sway.y - run * 0.12, this.sway.x * 1.6 + 0.09 + run * 0.35, -v * 0.6 + this.sway.x);
    this.gun.rotation.x -= st * 1.0; this.gun.rotation.z -= st * 0.6;
    this.torch.update(dt, t, this, narrow, move, run);
    this.vanes.forEach((p) => { p.rotation.z = p.userData.s * lerp(-1.55, -0.75, Math.max(this.open, v)); });
    const e = this.energy / this.max;
    this.coreMat.emissiveIntensity = 0.08 + e * 0.75 + this.charge * 1.8 + (this.charging ? Math.sin(t * 5) * 0.12 : 0);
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
