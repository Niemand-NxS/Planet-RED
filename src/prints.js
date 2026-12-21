// Fußabdrücke im Sand: Spieler und große Kreaturen hinterlassen Spuren, die langsam verwehen
import * as THREE from 'three';
import { height } from './regions.js';

function tex(draw) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 128); x.fillStyle = '#5b3f2a'; draw(x);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
const boot = (x) => {            // runde Stiefelsohle, leichtes Profil
  x.beginPath(); x.ellipse(32, 46, 24, 36, 0, 0, 7); x.fill();                 // Ballen/Spitze
  x.beginPath(); x.ellipse(32, 98, 19, 24, 0, 0, 7); x.fill();                 // Ferse
  x.fillStyle = '#fff'; x.fillRect(8, 76, 48, 4); for (let i = 0; i < 3; i++) x.fillRect(18, 28 + i * 12, 28, 2);
};
const claw = (x) => {            // drei Krallenzehen und Ballen
  x.beginPath(); x.ellipse(32, 84, 16, 20, 0, 0, 7); x.fill();
  for (const [px, py, a] of [[14, 44, -0.35], [32, 32, 0], [50, 44, 0.35]]) { x.save(); x.translate(px, py); x.rotate(a); x.beginPath(); x.ellipse(0, 0, 7, 22, 0, 0, 7); x.fill(); x.restore(); }
};

function pool(scene, n, texture, life) {
  const mat = new THREE.MeshBasicMaterial({ map: texture, blending: THREE.MultiplyBlending, transparent: true, premultipliedAlpha: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, fog: false, toneMapped: false });
  // Instanzfarbe = Stärke: nur die Sohle wird abgedunkelt, der Rest bleibt weiß (kein graues Rechteck)
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vec3(1.0), diffuseColor.rgb, clamp((1.0 - vColor.r) / 0.7, 0.0, 1.0));'); };
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const im = new THREE.InstancedMesh(geo, mat, n); im.frustumCulled = false; im.renderOrder = 2;
  const age = new Float32Array(n).fill(1e9), m = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), nn = new THREE.Vector3(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), col = new THREE.Color();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < n; i++) { im.setMatrixAt(i, zero); im.setColorAt(i, col.setScalar(1)); }
  scene.add(im);
  let next = 0;
  return {
    mat,
    add(x, z, yaw, w, l, strength = 1) {
      const k = next++ % n, y = height(x, z);
      nn.set(height(x - 0.25, z) - height(x + 0.25, z), 0.5, height(x, z - 0.25) - height(x, z + 0.25)).normalize();
      q.setFromUnitVectors(up, nn); q2.setFromAxisAngle(up, yaw); q.multiply(q2);
      im.setMatrixAt(k, m.compose(pos.set(x, y + 0.025, z), q, sc.set(w, 1, l)));
      age[k] = -strength; im.instanceMatrix.needsUpdate = true;
    },
    update(dt) {
      let dirty = false;
      for (let k = 0; k < n; k++) {
        const a = age[k]; if (a >= 1e8) continue;
        const s = a < 0 ? -a : 1, t = (a < 0 ? 0 : a) / life;
        age[k] = (a < 0 ? 0 : a) + dt; dirty = true;
        if (t >= 1) { age[k] = 1e9; im.setMatrixAt(k, zero); continue; }
        // dunkel -> verwischt -> weiß (= keine Wirkung beim Multiplizieren)
        im.setColorAt(k, col.setScalar(1 - s * 0.7 * (1 - t) * (1 - t)));
      }
      if (dirty) im.instanceColor.needsUpdate = true;
    },
  };
}

export function createPrints(scene, G) {
  const feet = pool(scene, 110, tex(boot), 120), claws = pool(scene, 90, tex(claw), 140);
  let acc = 0, side = 1, lx = null, lz = null;
  return {
    claw(x, z, yaw, size) { claws.add(x, z, yaw, 0.3 * size, 0.55 * size, 0.9); },
    update(dt, p, move, day) {
      // Helligkeit: im Dunkeln weniger sichtbar (Multiplikation wirkt ohnehin auf das schon dunkle Bild)
      feet.update(dt); claws.update(dt);
      if (G.bike?.riding || G.cave?.active || G.indoors?.() || !p.ground) { lx = null; return; }
      if (lx === null) { lx = p.pos.x; lz = p.pos.z; return; }
      const d = Math.hypot(p.pos.x - lx, p.pos.z - lz); lx = p.pos.x; lz = p.pos.z;
      if (d > 3) return;
      acc += d;
      const stride = move > 7 ? 1.25 : 0.82;
      if (acc >= stride && move > 0.8) {
        acc = 0; side = -side;
        const hd = p.yaw, px = Math.cos(hd) * 0.12 * side, pz = -Math.sin(hd) * 0.12 * side;
        feet.add(p.pos.x + px, p.pos.z + pz, hd, 0.19, 0.3, move > 7 ? 0.45 : 0.38);
      }
    },
  };
}
