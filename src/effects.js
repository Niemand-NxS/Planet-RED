// Reaktionen der Umgebung: Sandfontänen, Staubwolken, Brandspuren, fliegende Splitter
import * as THREE from 'three';
import { height, color } from './regions.js';

function particles(scene, n, soft) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), dat = new Float32Array(n * 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('tint', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('dat', new THREE.BufferAttribute(dat, 2)); // Größe, Deckkraft
  const uni = { px: { value: 600 }, light: { value: 1 } };
  const pts = new THREE.Points(geo, new THREE.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false,
    vertexShader: 'attribute vec3 tint;attribute vec2 dat;uniform float px;varying vec3 c;varying float a;void main(){c=tint;a=dat.y;vec4 m=modelViewMatrix*vec4(position,1.);gl_PointSize=min(dat.x*px/max(.1,-m.z),900.);gl_Position=projectionMatrix*m;}',
    fragmentShader: `uniform float light;varying vec3 c;varying float a;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){vec2 q=gl_PointCoord-.5;float r=length(q)*2.;${soft ? 'float al=smoothstep(1.,.15,r)*(.55+.9*n(gl_PointCoord*5.+a*9.))*a;' : 'float al=step(r,1.)*a;'}
if(al<.01)discard;gl_FragColor=vec4(c*light,al);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
  }));
  pts.frustumCulled = false; scene.add(pts);
  const list = new Array(n).fill(null);
  let next = 0;
  return {
    uni,
    emit(p) { const k = next++ % n; list[k] = p; if (p.g > 0 && p.gy === undefined) p.gy = height(p.x, p.z) - 0.05; col.set(p.color, k * 3); geo.attributes.tint.needsUpdate = true; },
    update(dt) {
      for (let k = 0; k < n; k++) {
        const p = list[k];
        if (!p) continue;
        p.age += dt;
        p.vy -= p.g * dt;
        const d = Math.exp(-p.drag * dt); p.vx *= d; p.vz *= d; p.vy *= d;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const t = p.age / p.life;
        if (t >= 1 || (p.g > 0 && p.vy < 0 && p.y < p.gy)) { list[k] = null; dat[k * 2 + 1] = 0; continue; }
        pos[k * 3] = p.x; pos[k * 3 + 1] = p.y; pos[k * 3 + 2] = p.z;
        dat[k * 2] = p.size * (1 + p.grow * Math.sqrt(t));
        dat[k * 2 + 1] = p.alpha * (1 - t) * Math.min(1, p.age * 18);
      }
      geo.attributes.position.needsUpdate = geo.attributes.dat.needsUpdate = true;
    },
  };
}

function shards(scene, n, geo, mat) {
  const im = new THREE.InstancedMesh(geo, mat, n);
  im.frustumCulled = false; im.castShadow = true;
  const list = new Array(n).fill(null), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0), c = new THREE.Color();
  for (let i = 0; i < n; i++) { im.setMatrixAt(i, zero); im.setColorAt(i, c.set(1, 1, 1)); }
  scene.add(im);
  let next = 0;
  return {
    emit(p, hex) { const k = next++ % n; list[k] = p; im.setColorAt(k, c.setHex(hex).multiplyScalar(0.75 + Math.random() * 0.5)); im.instanceColor.needsUpdate = true; },
    update(dt) {
      let dirty = false;
      for (let k = 0; k < n; k++) {
        const p = list[k];
        if (!p) continue;
        dirty = true;
        p.life -= dt;
        if (p.life <= 0) { list[k] = null; im.setMatrixAt(k, zero); continue; }
        if (!p.rest) {
          p.vy -= 16 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.wx * dt; p.ry += p.wy * dt;
          const g = height(p.x, p.z) + p.size * 0.3;
          if (p.y < g) {
            p.y = g; p.vy = -p.vy * 0.28; p.vx *= 0.55; p.vz *= 0.55; p.wx *= 0.5; p.wy *= 0.5;
            if (p.vy < 1) p.rest = true;
          }
        }
        const k2 = Math.min(1, p.life * 0.7) * p.size;
        m.compose(v.set(p.x, p.y, p.z), q.setFromEuler(e.set(p.rx, p.ry, 0)), s.set(k2, k2 * p.long, k2));
        im.setMatrixAt(k, m);
      }
      if (dirty) im.instanceMatrix.needsUpdate = true;
    },
  };
}

export function createEffects(scene, G) {
  const dust = particles(scene, 420, true), grains = particles(scene, 1600, false);
  const stone = shards(scene, 260, new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }));
  const glass = shards(scene, 220, new THREE.OctahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.05, metalness: 0.2, flatShading: true, emissive: 0x2a3138 }));
  // Brandspuren, die sich dem Gelände anschmiegen
  const scorchGeo = () => { const g = new THREE.CircleGeometry(1, 24, 0, Math.PI * 2); g.rotateX(-Math.PI / 2); return g; };
  const marks = Array.from({ length: 24 }, () => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(14,8,5,.85)'); gr.addColorStop(0.45, 'rgba(40,20,10,.6)'); gr.addColorStop(0.7, 'rgba(90,55,30,.22)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    const m = new THREE.Mesh(scorchGeo(), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
    m.visible = false; m.frustumCulled = false; scene.add(m);
    return { m, life: 0 };
  });
  let nextMark = 0;
  const rnd = (a) => (Math.random() - 0.5) * a;
  // Weit entfernte Einschläge brauchen kaum Partikel: 1 nahe, bis 0.1 bei 220 m+
  const detail = (p) => { const d = Math.hypot(p.x - G.camera.position.x, p.z - G.camera.position.z); return d < 35 ? 1 : Math.max(0.1, 1 - (d - 35) / 185); };
  const cnt = (n, lod) => Math.max(lod < 0.5 ? 3 : 6, Math.round(n * lod));

  function scorch(x, z, r, flat) {
    const d = marks[nextMark++ % marks.length], p = d.m.geometry.attributes.position, base = d.m.geometry.userData.base ||= p.array.slice(), h0 = height(x, z);
    for (let i = 0; i < p.count; i++) {
      const lx = base[i * 3] * r, lz = base[i * 3 + 2] * r;
      p.setXYZ(i, lx, flat ? 0.04 : height(x + lx, z + lz) - h0 + 0.04, lz);
    }
    p.needsUpdate = true;
    d.m.position.set(x, h0, z); d.m.visible = true; d.life = 30;
  }
  const puff = (x, y, z, col, size, vy, life, alpha, spread) => dust.emit({ x: x + rnd(spread), y: y + rnd(spread * 0.3), z: z + rnd(spread), vx: rnd(spread * 2.4), vy, vz: rnd(spread * 2.4), g: 0, drag: 1.8, size, grow: 2.4, age: 0, life, alpha, color: col });
  const grain = (x, y, z, col, speed, up) => {
    const a = Math.random() * 6.283, h = Math.random() * speed * 0.55, k = 0.7 + Math.random() * 0.6;
    grains.emit({ x, y, z, vx: Math.cos(a) * h, vy: up * (0.35 + Math.random() * 0.75), vz: Math.sin(a) * h, g: 14, drag: 0.25, size: 0.035 + Math.random() * 0.07, grow: 0, age: 0, life: 2.5, alpha: 1, color: [col[0] * k, col[1] * k, col[2] * k] });
  };
  const chip = (pool, p, hex, size, speed, long = 1) => pool.emit({ x: p.x + rnd(size * 3), y: p.y + rnd(size * 3), z: p.z + rnd(size * 3), vx: rnd(speed), vy: Math.random() * speed * 0.8, vz: rnd(speed), rx: rnd(6), ry: rnd(6), wx: rnd(16), wy: rnd(16), size: size * (0.5 + Math.random()), long, life: 5 + Math.random() * 6 }, hex);

  return {
    // Einschlag in den Boden
    ground(p, power) {
      const y = height(p.x, p.z), c = color(p.x, p.z, y, 1, [0, 0, 0]).map((v) => Math.min(1, v * 1.15));
      const lod = detail(p), s = (0.55 + power * 2.2) * (1 + (1 - lod) * 0.9);
      for (let i = 0, n = cnt(60 + power * 260, lod); i < n; i++) grain(p.x + rnd(s * 0.5), y + 0.1, p.z + rnd(s * 0.5), c, 6 + power * 9, 6 + power * 9);
      for (let i = 0, n = cnt(9 + power * 22, lod); i < n; i++) puff(p.x, y + 0.2, p.z, c, s * (0.6 + Math.random() * 0.6), 0.6 + Math.random() * (2.5 + power * 4), 1.1 + Math.random() * (1 + power * 1.5), 0.55, s);
      // flacher Ring, der nach außen läuft
      if (lod > 0.3) for (let i = 0, n = lod > 0.6 ? 14 : 7; i < n; i++) { const a = i * (6.283 / (lod > 0.6 ? 14 : 7)); dust.emit({ x: p.x, y: y + 0.25, z: p.z, vx: Math.cos(a) * (4 + power * 9), vy: 0.4, vz: Math.sin(a) * (4 + power * 9), g: 0, drag: 3, size: s * 0.6, grow: 2, age: 0, life: 0.9 + power, alpha: 0.45, color: c }); }
      if (power > 0.4 && lod > 0.4) for (let i = 0, n = cnt(6 + power * 10, lod); i < n; i++) chip(stone, { x: p.x, y: y + 0.2, z: p.z }, 0x9a7050, 0.07, 9);
      if (lod > 0.15) scorch(p.x, p.z, 0.6 + power * 2, lod < 0.6);
    },
    // Treffer auf etwas Festes
    solid(p, hex, power, broken, type, size = 1) {
      const c = new THREE.Color(hex).toArray(), pool = type === 'crystal' ? glass : stone, lod = detail(p);
      for (let i = 0, n = cnt(14, lod); i < n; i++) grain(p.x, p.y, p.z, c, 7, 5);
      for (let i = 0, n = cnt(3 + power * 4, lod); i < n; i++) puff(p.x, p.y, p.z, c, (0.45 + power) * (1 + (1 - lod) * 0.9), 0.7, 0.8, 0.45, 0.5);
      if (lod > 0.3) for (let i = 0, n = cnt(4 + power * 8, lod); i < n; i++) chip(pool, p, hex, 0.05 + power * 0.05, 7, type === 'crystal' ? 2.2 : 1);
      if (!broken) return;
      const n = Math.max(6, Math.round(Math.min(70, 14 + size * 16) * Math.max(0.25, lod)));
      for (let i = 0; i < n; i++) chip(pool, { x: broken.x + rnd(size), y: broken.y + Math.random() * broken.h, z: broken.z + rnd(size) }, hex, 0.07 + size * 0.09, 5 + size * 2, type === 'crystal' ? 2.6 : type === 'trunk' ? 2 : 1);
      for (let i = 0, nn = cnt(6 + size * 4, lod); i < nn; i++) puff(broken.x, broken.y + Math.random() * broken.h * 0.6, broken.z, c, 0.7 + size * 0.6, 0.5, 1.6, 0.4, size);
    },
    update(dt, sky) {
      dust.uni.light.value = grains.uni.light.value = 0.18 + sky.day * 0.95;
      dust.uni.px.value = grains.uni.px.value = G.pixelHeight() * 0.66;
      dust.update(dt); grains.update(dt); stone.update(dt); glass.update(dt);
      for (const d of marks) if (d.m.visible) { d.life -= dt; d.m.material.opacity = Math.min(1, d.life / 8); if (d.life <= 0) d.m.visible = false; }
    },
  };
}
