// Solarkarabiner (zweihändig): aus Seitenprofilen extrudiert, Energiekern bündig im Schlitten
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { noise, fbm } from './noise.js';

// Gebrauchsspuren: feine Kratzer und Flecken für Rauheit und Relief
function wear() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'), img = x.createImageData(256, 256);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const v = 150 + (fbm(i / 30, j / 30, 3) - 0.5) * 150 + (noise(i / 1.5, j / 1.5) - 0.5) * 50;
    img.data.set([v, v, v, 255], (j * 256 + i) * 4);
  }
  x.putImageData(img, 0, 0);
  x.strokeStyle = 'rgba(60,60,60,.55)';
  for (let k = 0; k < 90; k++) { const a = noise(k, 3) * 256, b = noise(k * 1.7, 9) * 256; x.lineWidth = 0.7; x.beginPath(); x.moveTo(a, b); x.lineTo(a + 8 + noise(k, 5) * 30, b + (noise(k, 7) - 0.5) * 10); x.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(9, 9);
  return t;
}

// Profil in der Seitenansicht (z, y), Breite entlang x
function profile(pts, width, bevel = 0.0025, hole) {
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(...p)));
  if (hole) shape.holes.push(new THREE.Path(hole.map((p) => new THREE.Vector2(...p))));
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 8 });
  return g.rotateY(-Math.PI / 2).translate(width / 2 - bevel, 0, 0);
}

export function buildPistol(w) {
  const tex = wear();
  const M = (color, metalness, roughness, o) => new THREE.MeshStandardMaterial({ color, metalness, roughness, roughnessMap: tex, bumpMap: tex, bumpScale: 0.35, envMapIntensity: 0.7, ...o });
  const steel = M(0x4a4a4e, 0.92, 0.55), edge = M(0x8a8780, 0.95, 0.42), black = M(0x151517, 0.6, 0.62),
    frame = M(0x857660, 0.25, 0.8), rubber = M(0x1c1b1a, 0, 1.0), brass = M(0x9a7436, 0.95, 0.45), cell = M(0x17213a, 0.85, 0.3);
  const gun = w.gun;
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, parent = gun) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; parent.add(m); return m;
  };
  const B = (a, b, c, r = 0.0012) => new RoundedBoxGeometry(a, b, c, 2, Math.min(r, a / 2.1, b / 2.1, c / 2.1));
  const Cz = (r, l, s = 24) => new THREE.CylinderGeometry(r, r, l, s).rotateX(Math.PI / 2);
  const Cx = (r, l, s = 14) => new THREE.CylinderGeometry(r, r, l, s).rotateZ(Math.PI / 2);

  // Schlitten
  add(profile([[-0.262, -0.012], [0.178, -0.012], [0.19, 0], [0.186, 0.025], [0.172, 0.034], [-0.246, 0.034], [-0.264, 0.018]], 0.044, 0.006), steel);
  add(B(0.026, 0.004, 0.4), black, 0, 0.0335, -0.035);
  // Griffstück mit Abzugsbügel
  add(profile([[-0.102, -0.012], [0.18, -0.012], [0.2, -0.027], [0.172, -0.047], [0.183, -0.152], [0.181, -0.164], [0.13, -0.166], [0.127, -0.152], [0.108, -0.05], [0.06, -0.042], [-0.09, -0.038], [-0.104, -0.027]], 0.035, 0.005), frame);
  add(profile([[0.042, -0.036], [0.118, -0.04], [0.122, -0.087], [0.058, -0.089], [0.044, -0.072]], 0.012, 0.0025,
    [[0.05, -0.043], [0.108, -0.047], [0.112, -0.079], [0.062, -0.081], [0.052, -0.068]]), frame);
  add(profile([[0.083, -0.04], [0.092, -0.04], [0.086, -0.058], [0.09, -0.072], [0.084, -0.073], [0.078, -0.058]], 0.007, 0.0015), brass);
  // Vorderschaft mit Griffflächen für die zweite Hand
  add(profile([[-0.232, -0.01], [-0.055, -0.01], [-0.05, -0.04], [-0.07, -0.056], [-0.214, -0.056], [-0.236, -0.038]], 0.048, 0.008), frame);
  add(profile([[-0.21, -0.022], [-0.075, -0.022], [-0.08, -0.046], [-0.204, -0.046]], 0.052, 0.004), rubber);
  for (let i = 0; i < 9; i++) add(B(0.0532, 0.02, 0.0028), black, 0, -0.034, -0.196 + i * 0.0138, 0.18);
  // Schulterstütze mit Kolbenkappe
  add(profile([[0.176, 0.022], [0.3, 0.014], [0.338, 0.006], [0.352, -0.092], [0.328, -0.1], [0.262, -0.046], [0.176, -0.028]], 0.036, 0.006), frame);
  add(profile([[0.215, 0.0], [0.3, -0.004], [0.312, -0.056], [0.272, -0.032]], 0.04, 0.003), black);
  add(profile([[0.338, 0.01], [0.356, 0.006], [0.37, -0.09], [0.35, -0.096]], 0.04, 0.004), rubber);
  for (const z of [0.19, 0.3]) add(Cx(0.0042, 0.038), edge, 0, -0.012, z);

  // Griffschalen mit Rillen, Magazinboden
  add(profile([[0.119, -0.056], [0.163, -0.053], [0.173, -0.148], [0.134, -0.15]], 0.04, 0.004), rubber);
  for (let i = 0; i < 9; i++) add(B(0.0415, 0.0022, 0.032), black, 0, -0.066 - i * 0.0092, 0.1405 + i * 0.0017, -0.12);
  add(B(0.039, 0.009, 0.056), black, 0, -0.168, 0.155, -0.03);
  // Spannrillen, Stifte, Schrauben, Hahn
  for (let i = 0; i < 7; i++) add(B(0.0455, 0.032, 0.0028), black, 0, 0.011, 0.134 + i * 0.0068, 0.22);
  for (let i = 0; i < 4; i++) add(B(0.0455, 0.024, 0.0026), black, 0, 0.008, -0.246 + i * 0.0068, 0.22);
  for (const [y, z] of [[-0.027, 0.02], [-0.027, 0.13], [-0.062, 0.141], [-0.135, 0.156]]) {
    add(Cx(0.0042, y < -0.05 ? 0.0425 : 0.037), edge, 0, y, z);
    add(B(y < -0.05 ? 0.0428 : 0.0373, 0.0012, 0.006), black, 0, y, z, 0.7);
  }
  add(profile([[0.186, 0.004], [0.202, 0.016], [0.199, 0.022], [0.184, 0.016]], 0.009), black);
  // Schiene unter dem Lauf, Sicherungshebel
  for (let i = 0; i < 5; i++) add(B(0.02, 0.005, 0.006), black, 0, -0.059, -0.19 + i * 0.03);
  add(B(0.004, 0.006, 0.022), edge, -0.0195, -0.019, 0.112, 0.15);
  // Kimme und Korn
  add(B(0.004, 0.011, 0.01), black, 0, 0.041, -0.242);
  for (const s of [-1, 1]) add(B(0.007, 0.01, 0.01), black, s * 0.0075, 0.04, 0.168);
  // Mündung
  add(Cz(0.0125, 0.016), edge, 0, 0.011, -0.272);
  add(Cz(0.016, 0.024), black, 0, 0.011, -0.29);
  add(Cz(0.0075, 0.002), M(0x050403, 0.2, 1), 0, 0.011, -0.303);
  add(Cz(0.006, 0.05), black, 0, -0.02, -0.25);

  // Energiekern: bündig eingelassen, seitlich und oben durch Sichtfenster zu sehen
  w.coreMat = new THREE.MeshStandardMaterial({ color: 0x2a1406, emissive: 0xe8862e, roughness: 0.15, metalness: 0.2 });
  w.core = add(B(0.0446, 0.013, 0.112, 0.004), w.coreMat, 0, 0.008, 0.001);
  add(B(0.011, 0.002, 0.112, 0.001), w.coreMat, 0, 0.0358, 0.001);
  for (const y of [0.0165, -0.0005]) add(B(0.0458, 0.0035, 0.12), edge, 0, y, 0.001);
  for (let i = 0; i < 9; i++) add(B(0.0456, 0.016, 0.0028), steel, 0, 0.008, -0.055 + i * 0.014);
  for (const z of [-0.057, 0.059]) add(B(0.014, 0.0035, 0.004), edge, 0, 0.0362, z);
  w.rings = [];
  // Flache Kollektoren: liegen an und spreizen sich nur leicht beim Laden
  w.vanes = [-1, 1].map((s) => {
    const p = new THREE.Group(); p.position.set(s * 0.0232, 0.028, -0.155); gun.add(p);
    add(B(0.022, 0.0022, 0.092), brass, s * 0.011, 0, 0, 0, p);
    for (let i = 0; i < 5; i++) add(B(0.018, 0.0012, 0.0155), cell, s * 0.011, 0.0016, -0.034 + i * 0.017, 0, p);
    p.userData.s = s; return p;
  });
  // Ladeanzeige hinten links
  w.segs = Array.from({ length: 8 }, (_, i) => add(B(0.0016, 0.006, 0.004), new THREE.MeshStandardMaterial({ color: 0x140e08, emissive: 0xc97c32 }), -0.0226, 0.024, 0.121 - i * 0.0065));

  w.muzzle = new THREE.Object3D(); w.muzzle.position.set(0, 0.011, -0.31); gun.add(w.muzzle);
}
