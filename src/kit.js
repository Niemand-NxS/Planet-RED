// Baukasten für Strukturen: Materialien mit Weltraum-Details im Shader, Zusammenfassen zu wenigen Zeichenaufrufen
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const NOISE = `varying vec3 kP;varying vec3 kN;
float kh(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float kn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(kh(i),kh(i+vec3(1,0,0)),f.x),mix(kh(i+vec3(0,1,0)),kh(i+vec3(1,1,0)),f.x),f.y),mix(mix(kh(i+vec3(0,0,1)),kh(i+vec3(1,0,1)),f.x),mix(kh(i+vec3(0,1,1)),kh(i+vec3(1,1,1)),f.x),f.y),f.z);}
float kf(vec3 p){return kn(p)*.55+kn(p*2.3)*.3+kn(p*5.7)*.15;}
float kline(float v,float w){float d=abs(fract(v)-.5);return smoothstep(.5-w,.5,d);}`;

// Farbe c und Höhe hh (für das Relief) je Oberflächenart
const KIND = {
  metal: `vec3 ax=abs(kN);vec2 uv=ax.y>ax.x&&ax.y>ax.z?kP.xz:ax.x>ax.z?kP.zy:kP.xy;
float row=floor(uv.y/1.15);vec2 pv=vec2((uv.x+kh(vec3(row,1.,2.))*3.)/1.7,uv.y/1.15);
float seam=max(kline(pv.x,.014),kline(pv.y,.02));vec2 f=fract(pv);
float rivet=smoothstep(.035,.015,length((min(f,1.-f)-vec2(.055,.085))*vec2(1.7,1.15)));
float grime=smoothstep(.45,.75,kf(kP*.9)),streak=smoothstep(.55,.85,kn(vec3(uv.x*7.,uv.y*.45,3.)));
c*=.88+.24*kh(vec3(floor(pv),5.));c*=1.-seam*.55;c=mix(c,c*vec3(.55,.42,.32),grime*.75);c*=1.-streak*.3*(1.-ax.y);
c=mix(c,vec3(.36,.17,.08),smoothstep(.68,.8,kf(kP*2.1+7.))*.7);c+=rivet*.08;hh=-seam*.02+rivet*.012+kn(kP*14.)*.003;`,
  rock: `float band=kn(vec3(kP.y*2.2+kn(kP*.35)*3.,0.,0.)),big=kf(kP*.55),fine=kf(kP*3.5);
c*=.62+.55*band;c*=.75+.5*big;c=mix(c,c*vec3(1.35,1.1,.85),smoothstep(.55,.75,fine));
float crack=smoothstep(.035,0.,abs(kn(kP*1.3)-.5));c*=1.-crack*.18;hh=big*.22+band*.09+fine*.05-crack*.025;`,
  stone: `vec3 ax=abs(kN);vec2 uv=ax.x>ax.z?kP.zy:kP.xy;float row=floor(uv.y/.85);
float joint=max(kline((uv.x+mod(row,2.)*.7)/1.4,.012),kline(uv.y/.85,.02))*(1.-step(.7,ax.y));
float fine=kf(kP*4.);c*=.75+.5*kf(kP*.8);c*=.9+.2*fine;c*=1.-joint*.5;
float pit=smoothstep(.72,.82,kn(kP*6.));c*=1.-pit*.35;hh=fine*.035-joint*.03-pit*.02;`,
};

const cache = new Map();
export function detail(kind, color, o = {}) {
  const key = kind + color + JSON.stringify(o);
  if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness: kind === 'metal' ? 0.5 : 0.92, metalness: kind === 'metal' ? 0.55 : 0.05, ...o });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 kP;varying vec3 kN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nkP=(modelMatrix*vec4(position,1.)).xyz;kN=normalize(mat3(modelMatrix)*normal);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
float hh=0.;vec3 c=diffuseColor.rgb;{${KIND[kind]}}
float sand=smoothstep(.72,.97,kN.y)*smoothstep(.38,.68,kf(kP*.7+11.));
diffuseColor.rgb=mix(c,vec3(.55,.34,.17),sand*.8);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);float dx=dFdx(hh),dy=dFdy(hh);
vec3 r1=cross(sy,normal),r2=cross(normal,sx);float det=dot(sx,r1);
if(abs(det)>1e-9)normal=normalize(abs(det)*normal-sign(det)*(dx*r1+dy*r2));}`);
  };
  m.customProgramCacheKey = () => 'kit-' + kind;
  cache.set(key, m);
  return m;
}

// Alle direkten Meshes einer Gruppe nach Material zusammenfassen
export function merge(group) {
  const by = new Map();
  for (const m of [...group.children]) {
    if (!m.isMesh) continue;
    m.updateMatrix();
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(m.matrix);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!by.has(m.material)) by.set(m.material, []);
    by.get(m.material).push(g);
    m.geometry.dispose(); group.remove(m);
  }
  for (const [mat, list] of by) {
    const mesh = new THREE.Mesh(mergeGeometries(list), mat);
    list.forEach((g) => g.dispose());
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
}
