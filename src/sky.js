// Tag-Nacht-Zyklus: Himmel, Sonne, Monde, Sterne, Licht, Nebel, Schiff im Orbit
import * as THREE from 'three';
import { smooth, lerp, clamp } from './noise.js';
import { REGIONS, weights } from './regions.js';

export const DAY_SECONDS = 960;

export class Sky {
  constructor(scene) {
    this.sunDir = new THREE.Vector3();
    this.uni = {
      sunDir: { value: this.sunDir }, top: { value: new THREE.Color() }, hor: { value: new THREE.Color() },
      sunCol: { value: new THREE.Color() }, night: { value: 0 }, time: { value: 0 },
    };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
      uniforms: this.uni, side: THREE.BackSide, depthWrite: false, depthTest: false,
      vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p;}',
      fragmentShader: `
uniform vec3 sunDir,top,hor,sunCol;uniform float night,time;varying vec3 d;
float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
// Kugel am Himmel (Planet/Mond), beleuchtet von der Sonne
vec4 body(vec3 r,vec3 c,float rad){vec3 ax=normalize(cross(vec3(0,1,0),c)),ay=cross(c,ax);
vec2 q=vec2(dot(r,ax),dot(r,ay))/rad;float l=length(q);if(l>1.||dot(r,c)<0.)return vec4(0);
vec3 nn=normalize(q.x*ax+q.y*ay-sqrt(1.-l*l)*c);float li=smoothstep(-.05,.6,dot(nn,sunDir));
return vec4(vec3(li),smoothstep(1.,.985,l));}
void main(){vec3 r=normalize(d);float y=max(r.y,0.);
vec3 col=mix(hor,top,pow(y,.55));
float s=max(dot(r,sunDir),0.);
col+=sunCol*(pow(s,6.)*.18+pow(s,90.)*.5)*(1.-night);
col+=sunCol*smoothstep(.99955,.99975,s)*14.*smoothstep(-.03,.02,r.y);
if(night>.01){vec3 p=r*260.;float st=step(.9965,h(floor(p)))*smoothstep(.5,.1,length(fract(p)-.5));
float band=exp(-pow(dot(r,normalize(vec3(.5,.35,.8)))*4.,2.));
col+=night*smoothstep(0.,.15,r.y)*(vec3(st)*(.6+.4*sin(time*2.+h(floor(p))*40.))+band*n(r*9.)*n(r*31.)*vec3(.09,.075,.1));}
vec3 pc=normalize(vec3(-.55,.34,-.76));vec4 pl=body(r,pc,.2);
vec3 surf=mix(vec3(.55,.33,.27),vec3(.75,.6,.48),n(vec3(r.x*9.,r.y*55.,r.z*9.)));
col=mix(col,col*(1.-.35*night)+surf*pl.x*(.16+.3*night),pl.w*smoothstep(0.,.12,r.y));
vec3 rn=normalize(vec3(.2,1.,.35));float t=dot(pc,rn)/dot(r,rn);vec3 hit=r*t-pc;float rr=length(hit)/.2;
if(t>0.&&rr>1.35&&rr<2.3&&!(pl.w>0.&&t>1.))col+=vec3(.5,.38,.3)*(.08+.12*night)*(.5+.5*sin(rr*38.))*smoothstep(0.,.1,r.y);
vec4 mo=body(r,normalize(vec3(.7,.52,.3)),.035);col=mix(col,col+vec3(.55,.56,.6)*mo.x*(.25+.6*night),mo.w);
gl_FragColor=vec4(col,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    }));
    this.dome.renderOrder = -10; this.dome.frustumCulled = false;
    scene.add(this.dome);

    // Das Mutterschiff: heller Punkt, der langsam den Himmel quert
    this.ship = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)),
      new THREE.PointsMaterial({ color: 0xe8e2d6, size: 3, sizeAttenuation: false, fog: false }));
    this.ship.frustumCulled = false;
    scene.add(this.ship);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -70; c.right = c.top = 70; c.near = 1; c.far = 500;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.6;
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x885533, 0.8);
    scene.add(this.sun, this.sun.target, this.hemi);
    scene.fog = this.fog = new THREE.FogExp2(0xd9b58c, 0.0016);
    this.tmp = new THREE.Color(); this.regionFog = new THREE.Color(); this.density = 1;
  }
  // t: 0..1 (0 = Mitternacht)
  update(t, camPos, elapsed, dt, fogScale) {
    const a = (t - 0.25) * Math.PI * 2;
    this.sunDir.set(Math.cos(a), Math.sin(a) * 0.93, Math.sin(a) * 0.36 + 0.12).normalize();
    const el = this.sunDir.y;
    const day = smooth(-0.08, 0.28, el), dusk = smooth(-0.14, 0.02, el) * (1 - smooth(0.05, 0.38, el));
    this.night = 1 - smooth(-0.16, 0.06, el);
    this.day = day;

    const w = weights(camPos.x, camPos.z);
    let r = 0, g = 0, b = 0, dens = 0;
    for (let i = 0; i < REGIONS.length; i++) {
      r += REGIONS[i].fog[0] * w[i]; g += REGIONS[i].fog[1] * w[i]; b += REGIONS[i].fog[2] * w[i]; dens += REGIONS[i].density * w[i];
    }
    const k = 1 - Math.exp(-dt * 0.8);
    this.regionFog.lerp(this.tmp.setRGB(r, g, b), k || 1);
    this.density = lerp(this.density, dens, k);

    const u = this.uni;
    u.hor.value.setRGB(0.012, 0.014, 0.03).lerp(this.regionFog, day).lerp(this.tmp.setRGB(0.75, 0.24, 0.1), dusk * 0.65);
    u.top.value.setRGB(0.003, 0.004, 0.012).lerp(this.tmp.setRGB(0.19, 0.2, 0.3).lerp(this.regionFog, 0.22), day);
    u.sunCol.value.setRGB(1, 0.42, 0.18).lerp(this.tmp.setRGB(1, 0.9, 0.72), smooth(0.05, 0.45, el));
    u.night.value = this.night; u.time.value = elapsed;
    this.fog.color.copy(u.hor.value);
    this.fog.density = 0.00135 * this.density * fogScale;

    // Nachts übernimmt das Mondlicht
    const moon = el < -0.04;
    const dir = moon ? this.tmpV || (this.tmpV = new THREE.Vector3(0.7, 0.52, 0.3).normalize()) : this.sunDir;
    this.sun.color.copy(moon ? this.tmp.setRGB(0.45, 0.52, 0.75) : u.sunCol.value);
    this.sun.intensity = moon ? 0.5 * this.night : 3.4 * smooth(-0.04, 0.2, el);
    // Schattenkamera auf Texelraster, sonst flimmert es
    const s = 140 / this.sun.shadow.mapSize.x;
    const px = Math.round(camPos.x / s) * s, pz = Math.round(camPos.z / s) * s;
    this.sun.target.position.set(px, camPos.y - 2, pz);
    this.sun.position.set(px + dir.x * 220, camPos.y + Math.max(dir.y, 0.08) * 220, pz + dir.z * 220);
    this.hemi.color.copy(u.top.value).lerp(u.hor.value, 0.5);
    this.hemi.groundColor.copy(this.fog.color).multiplyScalar(0.55);
    this.hemi.intensity = lerp(3.2, 1.15, day);

    const sa = elapsed * 0.004 + 1.1;
    this.ship.position.set(camPos.x + Math.cos(sa) * 900, camPos.y + 900 + Math.sin(sa * 2) * 200, camPos.z + Math.sin(sa) * 900);
    this.ship.visible = this.night > 0.2 || dusk > 0.2;
  }
}
