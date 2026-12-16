// Eigener Körper in der Ego-Ansicht: Rumpf, Hüfte und zwei Beine mit Laufzyklus und Bodenanpassung
import * as THREE from 'three';
import { skinSurface } from './rig.js';
import { height } from './regions.js';
import { clamp } from './noise.js';

const V = THREE.Vector3, V3 = V, C = (h) => new THREE.Color(h);
const FAB = C(0x8a8070), FAB2 = C(0x6e6558), LEA = C(0x4a403a), ORG = C(0xb35a30), PAD = C(0x3a332e), SOLE = C(0x201c1a);
const P = (a, b, ra, rb, c) => ({ a, b, ra, rb: rb ?? ra, c, bone: 0, name: 'x' });
const geo = (prims) => { const g = skinSurface(prims, 1, 0.012, 0.03, 1); g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); return g; };
const Zq = new V3(), Xq = new V3(), Yq = new V3(), M = new THREE.Matrix4();
function quat(dir, hint, out) {
  Zq.copy(dir).normalize(); Xq.copy(hint).addScaledVector(Zq, -hint.dot(Zq)); if (Xq.lengthSq() < 1e-6) Xq.set(1, 0, 0); Xq.normalize();
  Yq.crossVectors(Zq, Xq); M.makeBasis(Xq, Yq, Zq); return out.setFromRotationMatrix(M);
}
const FWD = new V3(0, 0, 1), UPV = new V3(0, 1, 0), DOWN = new V3(0, -1, 0);

export class PlayerBody {
  constructor(scene) {
    this.g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02, emissive: 0x3c352c });
    const mk = (prims) => { const m = new THREE.Mesh(geo(prims), mat); m.castShadow = true; m.frustumCulled = false; return m; };
    const tz = -0.14, pz = -0.05, HZ = -0.04, HY = 0.93;
    this.torso = mk([
      P([-0.09, 0.97, pz], [0.09, 0.97, pz], 0.115, 0.115, FAB2), P([-0.1, 1.04, pz], [0.1, 1.04, pz], 0.105, 0.105, LEA),
      P([0, 1.08, pz], [0, 1.28, tz], 0.115, 0.13, FAB),
      P([-0.12, 1.4, tz], [0.12, 1.4, tz], 0.1, 0.1, FAB), P([0, 1.28, tz], [0, 1.4, tz], 0.13, 0.12, FAB),
      P([-0.2, 1.5, tz], [0.2, 1.5, tz], 0.065, 0.065, FAB2), P([0, 1.5, tz], [0, 1.57, tz - 0.01], 0.055, 0.045, FAB2),
      P([-0.17, 1.14, pz + 0.1], [-0.07, 1.14, pz + 0.1], 0.035, 0.035, LEA), P([0.07, 1.14, pz + 0.1], [0.17, 1.14, pz + 0.1], 0.035, 0.035, LEA),
      P([-0.1, 1.34, tz + 0.085], [0.1, 1.34, tz + 0.085], 0.025, 0.025, ORG),
      P([0, 1.04, pz + 0.105], [0, 1.04, pz + 0.105], 0.02, 0.02, ORG),
    ]);
    this.g.add(this.torso);
    const thighG = geo([P([0, 0.04, 0], [0, -0.43, 0], 0.1, 0.07, FAB), P([0, -0.43, 0], [0, -0.43, 0], 0.072, 0.072, FAB)]);
    const shinG = geo([P([0, 0, 0], [0, -0.3, 0], 0.07, 0.054, FAB), P([0, 0.0, 0.05], [0, -0.05, 0.055], 0.066, 0.066, PAD), P([0, -0.26, 0], [0, -0.42, 0], 0.064, 0.058, LEA)]);
    const footG = geo([P([0, 0, 0], [0, -0.035, 0.1], 0.056, 0.058, LEA), P([0, -0.035, 0.1], [0, -0.055, 0.19], 0.058, 0.048, LEA), P([0, -0.075, -0.015], [0, -0.087, 0.195], 0.022, 0.027, SOLE)]);
    this.legs = [1, -1].map((d) => {
      const parts = [thighG, shinG, footG].map((gg) => { const m = new THREE.Mesh(gg, mat); m.castShadow = true; m.frustumCulled = false; this.g.add(m); return m; });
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
