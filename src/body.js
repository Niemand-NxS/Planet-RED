// Eigener Körper in der Ego-Ansicht: Rumpf, Hüfte und zwei Beine mit Laufzyklus und Bodenanpassung
import * as THREE from 'three';
import { height } from './regions.js';
import { clamp } from './noise.js';

const V = THREE.Vector3, V3 = V, C = (h) => new THREE.Color(h);
const Zq = new V3(), Xq = new V3(), Yq = new V3(), M = new THREE.Matrix4();
function quat(dir, hint, out) {
  Zq.copy(dir).normalize(); Xq.copy(hint).addScaledVector(Zq, -hint.dot(Zq)); if (Xq.lengthSq() < 1e-6) Xq.set(1, 0, 0); Xq.normalize();
  Yq.crossVectors(Zq, Xq); M.makeBasis(Xq, Yq, Zq); return out.setFromRotationMatrix(M);
}
const FWD = new V3(0, 0, 1), UPV = new V3(0, 1, 0), DOWN = new V3(0, -1, 0);

const MAT = (c, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0.02 });
const JACKET = MAT(0x8a8470), PANTS = MAT(0x6a645a), LEATHER = MAT(0x2f2a26, 0.7), BOOT = MAT(0x25211f, 0.7), SOLE_M = MAT(0x141211), ORANGE = MAT(0xb35a30, 0.7), SKIN = MAT(0x6b5f55);
const mesh = (g, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; o.frustumCulled = false; return o; };
const SPH = new THREE.SphereGeometry(1, 20, 14);
const cyl = (rt, rb, len, seg = 18) => new THREE.CylinderGeometry(rt, rb, len, seg, 1).translate(0, -len / 2, 0);

export class PlayerBody {
  constructor(scene) {
    this.g = new THREE.Group();
    const tz = -0.14, pz = -0.05, HZ = -0.04, HY = 0.93;
    const T = this.torso = new THREE.Group(); this.g.add(T);
    // Becken, Gürtel, Rumpf, Brust, Schultern, Hals
    T.add(mesh(SPH, PANTS, 0, 0.98, pz, 0.2, 0.14, 0.14));
    T.add(mesh(new THREE.CylinderGeometry(0.155, 0.15, 0.06, 24), LEATHER, 0, 1.06, pz - 0.005, 1, 1, 0.8));
    T.add(mesh(new THREE.BoxGeometry(0.05, 0.04, 0.02), ORANGE, 0, 1.06, pz + 0.105));
    const U = this.upper = new THREE.Group(); T.add(U); // Oberkörper im Ego-Blick unsichtbar (kein Clipping), wirft aber Schatten (siehe ghost)
    const belly = new THREE.CylinderGeometry(0.2, 0.18, 0.3, 24).translate(0, 0.15, 0);
    const bel = mesh(belly, JACKET, 0, 1.08, (pz + tz) / 2, 1, 1, 0.78); bel.rotation.x = -0.12; U.add(bel);
    U.add(mesh(SPH, JACKET, 0, 1.34, tz, 0.235, 0.19, 0.14));
    U.add(mesh(new THREE.BoxGeometry(0.34, 0.035, 0.02), ORANGE, 0, 1.31, tz + 0.115));
    for (const d of [-1, 1]) { U.add(mesh(SPH, JACKET, d * 0.25, 1.44, tz, 0.09, 0.09, 0.09)); U.add(mesh(SPH, PANTS, d * 0.11, 1.18, pz + 0.105, 0.05, 0.045, 0.03)); }
    U.add(mesh(cyl(0.05, 0.055, 0.1), SKIN, 0, 1.58, tz - 0.01));
    U.add(mesh(new THREE.TorusGeometry(0.06, 0.016, 8, 20), ORANGE, 0, 1.49, tz - 0.01).rotateX(Math.PI / 2));
    // Arme, Kopf und Helm: nur für den Schatten
    for (const d of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(d * 0.27, 1.44, tz); arm.rotation.x = -0.35 - (d > 0 ? 0.5 : 0); arm.rotation.z = d * 0.08;
      arm.add(mesh(cyl(0.062, 0.05, 0.3), JACKET), mesh(SPH, JACKET, 0, -0.3, 0, 0.052, 0.052, 0.052));
      const fa = new THREE.Group(); fa.position.y = -0.3; fa.rotation.x = -0.5; fa.add(mesh(cyl(0.05, 0.042, 0.27), JACKET), mesh(SPH, SKIN, 0, -0.29, 0, 0.05, 0.05, 0.055)); arm.add(fa); U.add(arm);
    }
    U.add(mesh(SPH, SKIN, 0, 1.72, tz - 0.01, 0.105, 0.125, 0.115));
    U.add(mesh(SPH, JACKET, 0, 1.74, tz - 0.01, 0.125, 0.14, 0.135));
    T.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.colorWrite = false; o.material.depthWrite = false; } });
    this.mk = () => {
      const th = new THREE.Group(); th.add(mesh(cyl(0.108, 0.075, 0.43), PANTS), mesh(SPH, PANTS, 0, -0.43, 0, 0.076, 0.076, 0.076));
      const sh = new THREE.Group(); sh.add(mesh(cyl(0.075, 0.056, 0.3), PANTS), mesh(SPH, LEATHER, 0, -0.03, 0.05, 0.08, 0.085, 0.06), mesh(cyl(0.06, 0.066, 0.14), BOOT, 0, -0.29, 0), mesh(SPH, BOOT, 0, -0.43, 0, 0.066, 0.066, 0.066));
      const ft = new THREE.Group(); ft.add(mesh(new THREE.CapsuleGeometry(0.05, 0.11, 6, 14).rotateX(Math.PI / 2), BOOT, 0, -0.04, 0.085), mesh(new THREE.BoxGeometry(0.1, 0.025, 0.23), SOLE_M, 0, -0.085, 0.085));
      return [th, sh, ft];
    };
    this.legs = [1, -1].map((d) => {
      const parts = this.mk(); parts.forEach((p) => this.g.add(p));
      return { d, parts, hip: new V3(d * 0.09, HY, HZ), q0: [quat(DOWN, FWD, new THREE.Quaternion()).invert(), quat(DOWN, FWD, new THREE.Quaternion()).invert(), quat(new V3(0, 0, 1), UPV, new THREE.Quaternion()).invert()] };
    });
    this.ph = 0; this.amp = 0; this.air = 0;
    scene.add(this.g);
  }
  update(dt, p, move, camera) {
    const g = this.g; g.position.copy(p.pos); g.rotation.y = p.yaw + Math.PI;
    const yb = p.yaw + Math.PI, cos = Math.cos(yb), sin = Math.sin(yb);
    // Bewegungsrichtung im Körperraum: Füße gehen immer gegen die Laufrichtung zurück (rückwärts, seitwärts, vorwärts)
    const vl = p.vx * Math.sin(yb) + p.vz * Math.cos(yb), vx = p.vx * Math.cos(yb) - p.vz * Math.sin(yb), vm = Math.hypot(vl, vx);
    if (vm > 0.3) { this.dz = (this.dz ?? 1) + (vl / vm - (this.dz ?? 1)) * (1 - Math.exp(-dt * 10)); this.dx = (this.dx ?? 0) + (vx / vm - (this.dx ?? 0)) * (1 - Math.exp(-dt * 10)); const n = Math.hypot(this.dx, this.dz) || 1; this.dx /= n; this.dz /= n; }
    this.dx ??= 0; this.dz ??= 1;
    const target = clamp(move / 5.5, 0, 1.3);
    this.amp += (target - this.amp) * (1 - Math.exp(-dt * 9));
    this.air += ((p.ground ? 0 : 1) - this.air) * (1 - Math.exp(-dt * 12));
    const L1 = 0.43, L2 = 0.42, ankH = 0.085, duty = 0.56;
    const A = clamp(0.1 + 0.07 * move, 0, 0.46) * (move > 0.3 ? 1 : 0);
    if (move > 0.3) this.ph = (this.ph + dt * Math.min(3.4, (duty * move) / (2 * A))) % 1;
    const hipW = new V3(), knee = new V3(), ank = new V3(), toe = new V3(), tmp = new V3(), pole = new V3(0, 0, 1), q = new THREE.Quaternion();
    this.settle = (this.settle ?? 0) + ((move > 0.3 ? 0 : 1) - (this.settle ?? 0)) * (1 - Math.exp(-dt * 8));
    for (const L of this.legs) {
      const u = (this.ph + (L.d > 0 ? 0 : 0.5)) % 1;
      let z, lift = 0, toeUp = 0;
      if (u < duty) { z = A - (2 * A * u) / duty; toeUp = -0.02 * (u / duty); }
      else { const s2 = (u - duty) / (1 - duty), e = s2 * s2 * (3 - 2 * s2); z = -A + 2 * A * e; lift = Math.sin(Math.PI * s2) * (0.04 + 0.1 * clamp(move / 5)); toeUp = 0.05 * Math.sin(Math.PI * s2) - 0.03 * s2; }
      z *= 1 - this.settle; lift *= 1 - this.settle;
      lift += this.air * (0.2 - (L.d > 0 ? 0 : 0.08));
      const x = L.d * 0.09 + this.dx * z, zz = L.hip.z + this.dz * z + this.air * 0.14;
      const wx = p.pos.x + x * cos + zz * sin, wz = p.pos.z - x * sin + zz * cos;
      const gy = clamp(height(wx, wz) - p.pos.y, -0.5, 0.45) * (1 - this.air);
      hipW.copy(L.hip);
      ank.set(x, gy + ankH + lift, zz);
      const d = tmp.copy(ank).sub(hipW), len = d.length(), dist = clamp(len, 0.06, L1 + L2 - 0.004);
      d.multiplyScalar(1 / len); ank.copy(hipW).addScaledVector(d, dist);
      const aa = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, L1 * L1 - aa * aa));
      knee.copy(hipW).addScaledVector(d, aa).addScaledVector(pole.clone().addScaledVector(d, -d.dot(pole)).normalize(), h);
      toe.set(ank.x, ank.y - ankH + 0.03 + toeUp + lift * 0.2, ank.z + 0.19);
      const [PA, PB, PF] = L.parts;
      PA.position.copy(hipW); quat(tmp.copy(knee).sub(hipW), FWD, q); PA.quaternion.copy(q).multiply(L.q0[0]);
      PB.position.copy(knee); quat(tmp.copy(ank).sub(knee), FWD, q); PB.quaternion.copy(q).multiply(L.q0[1]);
      PF.position.copy(ank); quat(tmp.copy(toe).sub(ank), UPV, q); PF.quaternion.copy(q).multiply(L.q0[2]);
    }
  }
}
