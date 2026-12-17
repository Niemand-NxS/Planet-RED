// Menühintergrund: Blick aus dem Fenster der Raumstation auf den Wüstenplaneten
import * as THREE from 'three';
import { fbm, clamp, smooth } from './noise.js';

function planetTextures() {
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), img = x.createImageData(W, H), d = img.data;
  const cl = document.createElement('canvas'); cl.width = 512; cl.height = 256;
  const cx = cl.getContext('2d'), ci = cx.createImageData(512, 256), cd = ci.data;
  const col = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const RUST = [92, 40, 26], OCHRE = [176, 98, 56], SAND = [214, 158, 100], SALT = [232, 222, 204], ASH = [44, 36, 34];
  const sph = (u, v, k) => { const lo = u * 6.2832, la = (v - 0.5) * 3.1416; return [Math.cos(lo) * Math.cos(la) * k + la * 1.3, Math.sin(lo) * Math.cos(la) * k + la * 0.9]; };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / W, v = j / H, [a, b] = sph(u, v, 3.2);
    const h = fbm(a, b, 5), r = Math.abs(fbm(a * 2.2 + 9, b * 2.2 + 4, 3) - 0.5);
    let c3 = h < 0.46 ? col(RUST, OCHRE, smooth(0.28, 0.46, h)) : col(OCHRE, SAND, smooth(0.46, 0.66, h));
    const salt = smooth(0.66, 0.74, fbm(a * 1.4 + 20, b * 1.4 - 7, 4)); c3 = col(c3, SALT, salt * 0.9);
    const ash = smooth(0.64, 0.72, fbm(a * 1.1 - 13, b * 1.1 + 31, 4)); c3 = col(c3, ASH, ash * 0.85);
    const can = 1 - smooth(0.0, 0.012, r); c3 = col(c3, RUST.map((q) => q * 0.6), can * 0.4);
    const pole = smooth(0.82, 0.97, Math.abs(v - 0.5) * 2); c3 = col(c3, SALT, pole * 0.7);
    const k = (j * W + i) * 4; d[k] = c3[0]; d[k + 1] = c3[1]; d[k + 2] = c3[2]; d[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 512; i++) {
    const [a, b] = sph(i / 512, j / 256, 2.6);
    const w = smooth(0.52, 0.78, fbm(a * 1.8 + 50, b * 2.6 - 20, 5));
    const k = (j * 512 + i) * 4; cd[k] = 226; cd[k + 1] = 178; cd[k + 2] = 132; cd[k + 3] = w * 150;
  }
  cx.putImageData(ci, 0, 0);
  const t1 = new THREE.CanvasTexture(c), t2 = new THREE.CanvasTexture(cl);
  for (const t of [t1, t2]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = THREE.RepeatWrapping; }
  return [t1, t2];
}

function panelTex(lines) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const x = c.getContext('2d'); x.fillStyle = '#14100d'; x.fillRect(0, 0, 256, 128);
  x.strokeStyle = '#7a4a2a'; x.lineWidth = 2; x.strokeRect(3, 3, 250, 122);
  x.font = '13px monospace'; x.fillStyle = '#d99a62';
  lines.forEach((l, i) => x.fillText(l, 12, 26 + i * 22));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createStation() {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(52, 1.6, 0.1, 1200);
  const sun = new THREE.DirectionalLight(0xfff0dc, 3.2); sun.position.set(-70, 36, 30); scene.add(sun);
  scene.add(new THREE.AmbientLight(0x3a3540, 1.4));

  // Sterne
  const sp = new Float32Array(2400 * 3);
  for (let i = 0; i < 2400; i++) { const a = Math.random() * 6.283, e = Math.acos(2 * Math.random() - 1); sp.set([Math.sin(e) * Math.cos(a) * 600, Math.cos(e) * 600, Math.sin(e) * Math.sin(a) * 600], i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  scene.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xf0e8e0, size: 1.5, sizeAttenuation: false, fog: false })));

  // Planet
  const [tx, tc] = planetTextures();
  const planet = new THREE.Group(); planet.position.set(22, -80, -104); scene.add(planet);
  const R = 75;
  const surf = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), new THREE.MeshStandardMaterial({ map: tx, bumpMap: tx, bumpScale: 1.2, roughness: 1 }));
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(R * 1.012, 80, 48), new THREE.MeshStandardMaterial({ map: tc, transparent: true, depthWrite: false, roughness: 1 }));
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(R * 1.06, 64, 48), new THREE.ShaderMaterial({
    transparent: true, side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { sun: { value: sun.position.clone().normalize() } },
    vertexShader: 'varying vec3 n; varying vec3 v; void main(){ n = normalize(normalMatrix*normal); vec4 p = modelViewMatrix*vec4(position,1.); v = normalize(-p.xyz); gl_Position = projectionMatrix*p; }',
    fragmentShader: 'varying vec3 n; varying vec3 v; void main(){ float f = pow(clamp(dot(n, v) * 1.0, 0., 1.), 2.2); gl_FragColor = vec4(vec3(0.95,0.50,0.26) * f * 0.55, f); }',
  }));
  const rim = new THREE.Mesh(new THREE.SphereGeometry(R * 1.018, 64, 48), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 n; varying vec3 v; void main(){ n = normalize(normalMatrix*normal); vec4 p = modelViewMatrix*vec4(position,1.); v = normalize(-p.xyz); gl_Position = projectionMatrix*p; }',
    fragmentShader: 'varying vec3 n; varying vec3 v; void main(){ float f = pow(1. - clamp(dot(n, v), 0., 1.), 3.); gl_FragColor = vec4(vec3(0.90,0.52,0.30) * f * 0.5, f); }',
  }));
  planet.add(surf, clouds, rim, atmo);
  planet.rotation.z = 0.25;

  // Außen: Solarausleger der Station
  const arm = new THREE.Group(); arm.position.set(4, 1.6, -16); scene.add(arm);
  const metal = new THREE.MeshStandardMaterial({ color: 0x8d8880, metalness: 0.6, roughness: 0.45 });
  const cell = new THREE.MeshStandardMaterial({ color: 0x4a5878, metalness: 0.5, roughness: 0.35 });
  const mk = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); arm.add(o); return o; };
  mk(new THREE.BoxGeometry(0.12, 0.12, 7), metal, 0, 0, 0);
  for (const z of [-2.2, 0, 2.2]) { mk(new THREE.BoxGeometry(2.6, 0.04, 1.8), cell, 0, 0.18, z); mk(new THREE.BoxGeometry(2.6, 0.04, 1.8), cell, 0, -0.18, z).rotation.x = 0; }
  arm.rotation.set(0.15, -0.5, 0.1);

  // Innen: Fensterrahmen, Konsole
  const wall = new THREE.Shape(); wall.moveTo(-6, -4); wall.lineTo(6, -4); wall.lineTo(6, 4); wall.lineTo(-6, 4); wall.lineTo(-6, -4);
  const hole = new THREE.Path(), hw = 1.02, hh = 0.56, hr = 0.14;
  hole.moveTo(-hw + hr, -hh); hole.lineTo(hw - hr, -hh); hole.quadraticCurveTo(hw, -hh, hw, -hh + hr); hole.lineTo(hw, hh - hr); hole.quadraticCurveTo(hw, hh, hw - hr, hh);
  hole.lineTo(-hw + hr, hh); hole.quadraticCurveTo(-hw, hh, -hw, hh - hr); hole.lineTo(-hw, -hh + hr); hole.quadraticCurveTo(-hw, -hh, -hw + hr, -hh);
  wall.holes.push(hole);
  const inner = new THREE.MeshStandardMaterial({ color: 0x3b3835, metalness: 0.5, roughness: 0.65 });
  const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(wall, { depth: 0.22, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 }), inner);
  frame.position.z = -1.3; scene.add(frame);
  const lite = new THREE.PointLight(0xffb070, 2.2, 6); lite.position.set(0, 0.2, 0.4); scene.add(lite);
  // Strebe und Nieten
  const strut = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.2, 0.1), inner); strut.position.set(0.62, 0, -1.2); scene.add(strut);
  const rivet = new THREE.SphereGeometry(0.014, 6, 4), rm = new THREE.MeshStandardMaterial({ color: 0x6a665f, metalness: 0.7, roughness: 0.4 });
  for (let i = 0; i < 26; i++) { const t = i / 26 * 6.283; for (const k of [1.18, 1.34]) { const r = new THREE.Mesh(rivet, rm); r.position.set(Math.cos(t) * hw * k * 1.05, Math.sin(t) * hh * k * 1.12, -1.07); scene.add(r); } }
  // Konsole unten mit gedämpften Anzeigen
  const desk = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.35, 0.9), inner); desk.position.set(0, -0.78, -0.55); desk.rotation.x = -0.22; scene.add(desk);
  const scr = [['ORBIT  412 KM', 'SCAN  ROTER PLANET', 'KAPSEL: ---'], ['CREW  4 / 4', 'FUNK  AUSGEFALLEN', 'TAG 01'], ['WETTER  STAUB', 'LUFT  42 C', 'KERN  OK']];
  scr.forEach((l, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.31), new THREE.MeshBasicMaterial({ map: panelTex(l), color: 0xb89a82 })); m.position.set(-0.8 + i * 0.8, -0.64, -0.2); m.rotation.x = -0.75; scene.add(m); });
  let t = 0, mx = 0, my = 0;
  addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; });
  return {
    scene, camera,
    update(dt) {
      t += dt;
      surf.rotation.y += dt * 0.006; clouds.rotation.y += dt * 0.012; arm.rotation.z = 0.1 + Math.sin(t * 0.15) * 0.05; arm.rotation.y -= dt * 0.01;
      camera.position.set(mx * 0.12 + Math.sin(t * 0.21) * 0.03, -my * 0.06 + Math.sin(t * 0.17) * 0.02, 0.1);
      camera.lookAt(0, -0.02, -3);
      lite.intensity = 2.0 + Math.sin(t * 0.7) * 0.08;
    },
    render(renderer) { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.clear(); renderer.render(scene, camera); },
  };
}
