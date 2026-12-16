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
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.02, emissive: 0x1c1814 });
    const mk = (prims) => { const m = new THREE.Mesh(geo(prims), mat); m.castShadow = true; m.frustumCulled = false; return m; };
    const tz = -0.3;
    this.torso = mk([
      P([-0.1, 0.99, tz], [0.1, 0.99, tz], 0.1, 0.1, FAB2), P([-0.12, 1.04, tz], [0.12, 1.04, tz], 0.095, 0.095, LEA),
      P([-0.09, 1.1, tz], [-0.1, 1.24, tz], 0.115, 0.12, FAB), P([0.09, 1.1, tz], [0.1, 1.24, tz], 0.115, 0.12, FAB),
      P([-0.17, 1.12, tz + 0.1], [-0.08, 1.12, tz + 0.1], 0.04, 0.04, LEA), P([0.08, 1.12, tz + 0.1], [0.17, 1.12, tz + 0.1], 0.04, 0.04, LEA),
      P([0, 1.04, tz + 0.1], [0, 1.04, tz + 0.1], 0.022, 0.022, ORG),
    ]);
    this.g.add(this.torso);
    const thighG = geo([P([0, 0.02, 0], [0, -0.46, 0], 0.092, 0.066, FAB), P([0, 0, 0], [0, 0, 0], 0.1, 0.1, FAB)]);
    const shinG = geo([P([0, 0, 0], [0, -0.32, 0], 0.066, 0.056, FAB), P([0, 0, 0.045], [0, -0.04, 0.05], 0.07, 0.07, PAD), P([0, -0.3, 0], [0, -0.44, 0], 0.07, 0.06, LEA)]);
    const footG = geo([P([0, 0, 0], [0, -0.04, 0.12], 0.058, 0.052, LEA), P([0, -0.04, 0.12], [0, -0.06, 0.2], 0.052, 0.046, LEA), P([0, -0.075, -0.02], [0, -0.085, 0.2], 0.022, 0.026, SOLE)]);
    this.legs = [1, -1].map((d) => {
      const parts = [thighG, shinG, footG].map((gg) => { const m = new THREE.Mesh(gg, mat); m.castShadow = true; m.frustumCulled = false; this.g.add(m); return m; });
      return { d, parts, hip: new V3(d * 0.1, 0.96, -0.3), q0: [quat(DOWN, FWD, new THREE.Quaternion()).invert(), quat(DOWN, FWD, new THREE.Quaternion()).invert(), quat(new V3(0, 0, 1), UPV, new THREE.Quaternion()).invert()] };
    });
    this.ph = 0; this.amp = 0; this.air = 0;
    scene.add(this.g);
  }
  update(dt, p, move, camera) {
    const g = this.g; g.position.copy(p.pos); g.rotation.y = p.yaw + Math.PI;
    const yb = p.yaw + Math.PI, cos = Math.cos(yb), sin = Math.sin(yb);
    // leicht mit dem Blick nach vorn/hinten kippen, damit der Rumpf nie in die Kamera ragt
    const target = clamp(move / 5.5, 0, 1.3);
    this.amp += (target - this.amp) * (1 - Math.exp(-dt * 9));
    this.air += ((p.ground ? 0 : 1) - this.air) * (1 - Math.exp(-dt * 12));
    this.ph += move * dt * 2.4;
    const L1 = 0.46, L2 = 0.44, ankH = 0.085;
    const hipW = new V3(), knee = new V3(), ank = new V3(), toe = new V3(), tmp = new V3(), pole = new V3(0, 0, 1), q = new THREE.Quaternion();
    for (const L of this.legs) {
      const a = this.ph + (L.d > 0 ? 0 : Math.PI);
      let z = Math.cos(a) * 0.3 * this.amp, lift = Math.max(0, -Math.sin(a)) * 0.17 * this.amp;
      z += this.air * 0.14; lift += this.air * (0.22 - (L.d > 0 ? 0 : 0.08));
      const x = L.d * 0.1, zz = L.hip.z + z;
      const wx = p.pos.x + x * cos + zz * sin, wz = p.pos.z - x * sin + zz * cos;
      const gy = clamp(height(wx, wz) - p.pos.y, -0.5, 0.45) * (1 - this.air);
      hipW.copy(L.hip);
      ank.set(x, gy + ankH + lift, zz);
      const d = tmp.copy(ank).sub(hipW), len = d.length(), dist = clamp(len, 0.06, L1 + L2 - 0.004);
      d.multiplyScalar(1 / len); ank.copy(hipW).addScaledVector(d, dist);
      const aa = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, L1 * L1 - aa * aa));
      knee.copy(hipW).addScaledVector(d, aa).addScaledVector(pole.clone().addScaledVector(d, -d.dot(pole)).normalize(), h);
      toe.set(ank.x, ank.y - ankH + 0.03 + lift * 0.3, ank.z + 0.2);
      const [A, B, F] = L.parts;
      A.position.copy(hipW); quat(tmp.copy(knee).sub(hipW), FWD, q); A.quaternion.copy(q).multiply(L.q0[0]);
      B.position.copy(knee); quat(tmp.copy(ank).sub(knee), FWD, q); B.quaternion.copy(q).multiply(L.q0[1]);
      F.position.copy(ank); quat(tmp.copy(toe).sub(ank), UPV, q); F.quaternion.copy(q).multiply(L.q0[2]);
    }
  }
}
