// Dynamisches Wetter: Sandsturm, Hitzewelle, Kälteeinbruch, Glutlicht
import * as THREE from 'three';
import { clamp } from './noise.js';

const NAMES = { klar: '', sturm: 'Sandsturm', hitze: 'Hitzewelle', frost: 'Kälteeinbruch', glut: 'Glutlicht' };

export function createWeather(scene, G) {
  const N = 1400, BOX = 36;
  const pos = new Float32Array(N * 6), base = Array.from({ length: N }, () => [Math.random() * BOX, Math.random() * 14, Math.random() * BOX, 0.6 + Math.random()]);
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xc79a70, transparent: true, opacity: 0 }));
  dust.frustumCulled = false; scene.add(dust);
  // Glutlicht: wehende Schleier hoch am Himmel
  const uni = { t: { value: 0 }, a: { value: 0 } };
  const veil = new THREE.Mesh(new THREE.CylinderGeometry(900, 900, 420, 96, 1, true), new THREE.ShaderMaterial({
    uniforms: uni, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float t,a;varying vec2 u;
void main(){float x=u.x*6.2831;float w=sin(x*7.+t*.3+sin(x*3.-t*.17)*2.)*.5+.5;float band=smoothstep(0.,.35,u.y)*smoothstep(1.,.45,u.y);
float rays=.6+.4*sin(x*61.+sin(x*13.+t*.5)*3.);gl_FragColor=vec4(vec3(.55,.27,.14)*w*w*band*rays*a*.55,1.);}`,
  }));
  scene.add(veil);
  const w = { kind: 'klar', power: 0, left: 150, goal: 0, sun: 1, fog: 1,
    reset() { this.kind = 'klar'; this.power = this.goal = 0; this.left = 120 + Math.random() * 180; },
    set(kind, dur = 90) { this.kind = kind; this.goal = 1; this.left = dur; if (NAMES[kind]) G.banner(NAMES[kind], kind === 'sturm' ? 'Such Schutz' : kind === 'glut' ? 'Die Kollektoren laden doppelt' : ''); },
    update(dt, t, cam, elev) {
      this.left -= dt;
      if (this.left < 0) {
        if (this.goal) { this.goal = 0; this.left = 25; }
        else if (this.power < 0.02) {
          const r = Math.random(), night = elev < 0;
          if (this.kind !== 'klar') this.reset();
          else this.set(r < 0.45 ? 'sturm' : r < 0.93 ? (night ? 'frost' : 'hitze') : 'glut', 60 + Math.random() * 90);
        }
      }
      this.power += clamp(this.goal - this.power, -dt / 20, dt / 12);
      const storm = this.kind === 'sturm' ? this.power : 0;
      this.fog = 1 + storm * 9;
      this.sun = this.kind === 'glut' ? 1 + this.power : 1 - storm * 0.88;
      dust.material.opacity = storm * 0.55;
      dust.visible = storm > 0.01;
      if (dust.visible) {
        const mod = (v, m) => ((v % m) + m) % m;
        for (let i = 0; i < N; i++) {
          const b = base[i];
          const x = cam.x + mod(b[0] + t * 24 * b[3] - cam.x, BOX) - BOX / 2;
          const z = cam.z + mod(b[2] + t * 8 * b[3] - cam.z, BOX) - BOX / 2;
          const y = cam.y - 3 + mod(b[1] - t * 0.8, 14) * 0.7;
          pos.set([x, y, z, x + 0.55, y - 0.03, z + 0.18], i * 6);
        }
        geo.attributes.position.needsUpdate = true;
      }
      uni.t.value = t; uni.a.value = this.kind === 'glut' ? this.power : 0;
      veil.visible = uni.a.value > 0.01; veil.position.set(cam.x, cam.y + 260, cam.z);
    } };
  return w;
}
