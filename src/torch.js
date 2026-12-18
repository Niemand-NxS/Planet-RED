// Fackel in der linken Hand: Holzschaft mit Lederwicklung, Eisenkorb, harzgetränkter Stoffkopf, Flammenschichten und Funken
import * as THREE from 'three';
import { chain, surface, sleeve, PALM, BACK, PAD } from './hands.js';
import { noise, fbm, clamp, lerp } from './noise.js';

function woodTex() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const x = c.getContext('2d'), img = x.createImageData(64, 256);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 64; i++) {
    const v = 0.55 + (fbm(i / 5, j / 38, 3) - 0.5) * 0.8 + (noise(i * 2, j / 3) - 0.5) * 0.2;
    img.data.set([v * 120, v * 84, v * 52, 255], (j * 64 + i) * 4);
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const flameMat = (c0, c1, a) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { uT: { value: 0 }, uA: { value: a }, uC0: { value: new THREE.Color(c0) }, uC1: { value: new THREE.Color(c1) }, uK: { value: 1 }, uSeed: { value: Math.random() * 10 } },
  vertexShader: `uniform float uT, uSeed; varying vec2 vUv; varying float vH;
    void main(){ vUv = uv; vH = position.y;
      float h = clamp(position.y / 0.16, 0.0, 1.0);
      vec3 p = position;
      p.x += sin(uT * 7.0 + h * 5.0 + uSeed) * 0.007 * h * h + sin(uT * 13.0 + uSeed * 2.0) * 0.003 * h;
      p.z += cos(uT * 6.0 + h * 4.0 + uSeed) * 0.007 * h * h;
      p.y *= 1.0 + sin(uT * 17.0 + uSeed) * 0.07;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
  fragmentShader: `uniform vec3 uC0, uC1; uniform float uA, uK, uT, uSeed; varying vec2 vUv; varying float vH;
    void main(){ float h = clamp(vH / 0.16, 0.0, 1.0);
      float n = sin(vUv.x * 18.0 + uT * 9.0 + h * 8.0 + uSeed) * 0.5 + 0.5;
      float a = (1.0 - smoothstep(0.35, 1.0, h + (n - 0.5) * 0.25)) * smoothstep(0.0, 0.12, h) * uA * uK;
      gl_FragColor = vec4(mix(uC0, uC1, h), a); }`,
});

function glowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,200,120,1)'); g.addColorStop(0.35, 'rgba(255,130,40,.45)'); g.addColorStop(1, 'rgba(255,90,10,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
}

export function buildTorch(w) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const wood = new THREE.MeshStandardMaterial({ map: woodTex(), roughness: 0.85, metalness: 0, envMapIntensity: 0.3 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x2b1b12, roughness: 0.9, envMapIntensity: 0.2 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2a2a2d, roughness: 0.55, metalness: 0.9, envMapIntensity: 0.5 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x1b120a, roughness: 1, emissive: 0xff5a14, emissiveIntensity: 0.35, envMapIntensity: 0.1 });
  const resin = new THREE.MeshStandardMaterial({ color: 0x120a04, roughness: 0.25, metalness: 0.1, emissive: 0x8a2a06, emissiveIntensity: 0.25 });
  const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };

  // Schaft: leicht konisch, mit Maserung
  add(new THREE.CylinderGeometry(0.0155, 0.0185, 0.34, 20), wood, 0, 0, 0);
  // Lederwicklung im Griffbereich (schräg gewickelte Ringe) + Endkappe
  for (let i = 0; i < 9; i++) { const r = add(new THREE.TorusGeometry(0.0192, 0.0024, 8, 20), leather, 0, -0.1 + i * 0.0085, 0); r.rotation.set(Math.PI / 2 + 0.12, 0, 0); }
  add(new THREE.CylinderGeometry(0.0188, 0.0188, 0.082, 20, 1, true), leather, 0, -0.063, 0).scale.set(0.99, 1, 0.99);
  add(new THREE.CylinderGeometry(0.02, 0.016, 0.012, 20), iron, 0, -0.172, 0);
  add(new THREE.SphereGeometry(0.0145, 14, 10), iron, 0, -0.178, 0).scale.y = 0.6;
  // Eisenband unter dem Kopf
  add(new THREE.TorusGeometry(0.0172, 0.0032, 8, 24), iron, 0, 0.076, 0).rotation.x = Math.PI / 2;
  add(new THREE.TorusGeometry(0.0168, 0.0022, 8, 24), iron, 0, 0.088, 0).rotation.x = Math.PI / 2;
  // Eisenkorb: vier Spangen, die sich zum Kopf hin öffnen
  const bent = (a) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(Math.cos(a) * 0.015, 0.086, Math.sin(a) * 0.015), new THREE.Vector3(Math.cos(a) * 0.021, 0.108, Math.sin(a) * 0.021),
    new THREE.Vector3(Math.cos(a) * 0.033, 0.134, Math.sin(a) * 0.033), new THREE.Vector3(Math.cos(a) * 0.038, 0.158, Math.sin(a) * 0.038)]), 10, 0.0026, 6);
  for (let k = 0; k < 5; k++) add(bent((k / 5) * Math.PI * 2 + 0.3), iron, 0, 0, 0);
  add(new THREE.TorusGeometry(0.0345, 0.0022, 8, 28), iron, 0, 0.134, 0).rotation.x = Math.PI / 2;
  // Stoffkopf: ungleichmäßig gewickelt, mit Harz getränkt
  const headG = new THREE.IcosahedronGeometry(0.036, 3); headG.scale(1, 1.35, 1);
  const hp = headG.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i), n = 1 + (fbm(x * 90 + y * 40, z * 90 + y * 70, 3) - 0.5) * 0.34 + Math.sin(y * 150) * 0.03;
    hp.setXYZ(i, x * n, y * n, z * n);
  }
  headG.computeVertexNormals();
  add(headG, cloth, 0, 0.128, 0);
  // Harzstreifen laufen am Kopf herunter, Wickelschnüre
  for (let k = 0; k < 7; k++) {
    const a = k * 0.9 + 0.4, d = add(new THREE.CapsuleGeometry(0.0042, 0.02 + noise(k, 2) * 0.02, 4, 8), resin, Math.cos(a) * 0.0335, 0.108 - noise(k, 5) * 0.012, Math.sin(a) * 0.0335);
    d.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
  }
  for (let i = 0; i < 4; i++) { const r = add(new THREE.TorusGeometry(0.034 - Math.abs(i - 1.5) * 0.004, 0.0018, 6, 24), leather, 0, 0.108 + i * 0.019, 0); r.rotation.x = Math.PI / 2; }
  // Glutnest oben
  const coal = add(new THREE.SphereGeometry(0.026, 12, 8), new THREE.MeshBasicMaterial({ color: 0xd8581a, transparent: true, opacity: 0.55 }), 0, 0.158, 0); coal.scale.y = 0.45;

  // Flammen: drei ineinanderliegende Tropfenkörper
  const drop = (r, h) => { const pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push(new THREE.Vector2(Math.sin(Math.PI * Math.pow(t, 0.62)) * r * (1 - t * 0.15), t * h)); } return new THREE.LatheGeometry(pts, 14); };
  const flames = [[0.03, 0.15, 0xff3d08, 0xffb040, 0.85], [0.021, 0.12, 0xff7a10, 0xffe070, 0.9], [0.011, 0.075, 0xffc860, 0xfffbe0, 0.95]].map(([r, h, c0, c1, a], i) => {
    const m = add(drop(r, h), flameMat(c0, c1, a), 0, 0.152, 0); m.renderOrder = 5 + i; return m;
  });
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.75 }));
  glow.position.set(0, 0.2, 0); glow.scale.setScalar(0.34); glow.renderOrder = 9; body.add(glow);
  // Funken
  const N = 18, sp = new Float32Array(N * 3), sd = [];
  for (let i = 0; i < N; i++) sd.push({ t: Math.random() * 2, x: 0, z: 0, s: 0.04 + Math.random() * 0.05, w: Math.random() * 6 });
  const sg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const sparks = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffb050, size: 0.0045, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); sparks.frustumCulled = false; body.add(sparks);
  // Licht im Viewmodel, damit Hand und Waffe von der Fackel beleuchtet werden
  const light = new THREE.PointLight(0xff8a3a, 0, 2.2, 2); body.add(light); light.position.set(0, 0.27, 0.06);

  // Linke Hand fest um den Schaft (Körpersystem = Schaft, y entlang Schaft)
  const L = [], r0 = 0.0285, rot = (a, y, r = r0) => [Math.cos(a) * r, y, Math.sin(a) * r];
  const W = [-0.062, -0.158, 0.052];
  for (let i = 0; i < 4; i++) {
    const y = -0.03 - i * 0.0215, s = i === 3 ? 0.86 : i === 0 ? 0.95 : 1, kn = rot(Math.PI * 0.93, y + 0.004, 0.033);
    chain(L, [kn, rot(Math.PI * 1.2, y), rot(Math.PI * 1.55, y - 0.002), rot(Math.PI * 1.9, y - 0.004), rot(Math.PI * 2.13, y - 0.003, 0.027)], 0.0112 * s, 0.0084 * s, PALM, PAD);
    chain(L, [W, kn], 0.022, 0.0125 * s, BACK);
  }
  chain(L, [W, [-0.06, -0.1, 0.05], [-0.042, -0.05, 0.036], [-0.012, -0.012, 0.031], [0.016, 0.004, 0.027]], 0.02, 0.0098, PALM, PAD);
  chain(L, [W, [-0.058, -0.045, 0.012]], 0.03, 0.032, BACK);
  body.add(new THREE.Mesh(surface(L), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05, envMapIntensity: 0.35 })));
  sleeve(body, [W[0] - 0.006, W[1] - 0.004, W[2] + 0.006], [-0.16, -0.46, 0.46],
    new THREE.MeshStandardMaterial({ color: 0x554e44, roughness: 0.95, side: THREE.DoubleSide, envMapIntensity: 0.3 }),
    new THREE.MeshStandardMaterial({ color: 0x8c4426, roughness: 0.7, side: THREE.DoubleSide, envMapIntensity: 0.3 }));

  g.visible = false;
  const tmp = new THREE.Vector3();
  return {
    g, light,
    update(dt, t, w, narrow, move, run) {
      const target = w.torchOn > 0.02 ? 1 : 0;
      w.torchShow = lerp(w.torchShow, target, 1 - Math.exp(-dt * 3.2));
      const sh = w.torchShow; g.visible = sh > 0.01;
      if (!g.visible) return;
      const on = w.torchOn, fl = 0.9 + Math.sin(t * 23) * 0.05 + Math.sin(t * 9.1) * 0.05 + (noise(t * 6, 1) - 0.5) * 0.12;
      const amp = clamp(move / 9) * 0.016;
      g.position.set((narrow ? -0.1 : -0.17) + Math.sin(w.bob * 0.5 + 1.3) * amp * 0.8 + w.sway.x * 0.8,
        -0.075 - (1 - sh) * 0.5 - Math.abs(Math.cos(w.bob + 0.6)) * amp + w.sway.y * 0.8 + Math.sin(t * 1.1) * 0.003 - run * 0.02, -0.46 + (1 - sh) * 0.1);
      g.rotation.set(-0.3 + w.sway.y * 0.6 - run * 0.08, -0.12 + w.sway.x, -0.2 - w.sway.x * 0.8);
      for (const f of flames) { f.material.uniforms.uT.value = t; f.material.uniforms.uK.value = on * fl; f.scale.set(1, 0.55 + on * 0.45, 1); }
      cloth.emissiveIntensity = 0.05 + on * (0.18 + fl * 0.1);
      glow.material.opacity = 0.4 * on * fl; glow.scale.setScalar(0.3 + fl * 0.05);
      light.intensity = 0.2 * on * fl;
      sparks.visible = on > 0.1;
      for (let i = 0; i < N; i++) {
        const s = sd[i]; s.t += dt * (0.7 + s.s * 6);
        if (s.t > 1.6) { s.t = 0; s.x = (Math.random() - 0.5) * 0.03; s.z = (Math.random() - 0.5) * 0.03; s.w = Math.random() * 6; }
        sp[i * 3] = s.x + Math.sin(s.t * 4 + s.w) * 0.012 * s.t; sp[i * 3 + 1] = 0.17 + s.t * s.s * 3.2; sp[i * 3 + 2] = s.z + Math.cos(s.t * 3 + s.w) * 0.01 * s.t;
      }
      sg.attributes.position.needsUpdate = true;
      // Flammenposition (Kamerakoordinaten) für das Weltlicht
      body.updateWorldMatrix(true, false);
      w.flameCam = (w.flameCam || new THREE.Vector3()).copy(tmp.set(0, 0.2, 0.0).applyMatrix4(body.matrixWorld));
    },
  };
}
