import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './utils.js';
import { cloudTex } from './textures.js';

const VERT = `
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 mv = modelViewMatrix * vec4(position,1.0);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
varying vec3 vDir;
uniform vec3 uSunDir, uSunColor, uZenith, uHorizon, uGround;
uniform float uNight, uTime, uCloud;
uniform sampler2D uCloudTex;
float hash3(vec3 p){ p = fract(p*0.3183099+vec3(0.1,0.2,0.3)); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noise3(vec3 p){
  vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm3(vec3 p){ float s=0.0,a=0.5; for(int i=0;i<3;i++){ s+=a*noise3(p); p*=2.07; a*=0.5;} return s; }
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h,0.0,1.0), 0.42));
  col = mix(col, uGround, smoothstep(0.0,-0.10,h));
  float sd = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunColor * (pow(sd, 1200.0)*6.0 + pow(sd, 32.0)*0.30 + pow(sd, 4.0)*0.10);
  col += uSunColor * 0.22 * pow(max(1.0-abs(h),0.0), 9.0) * clamp(1.2-abs(uSunDir.y)*2.4, 0.0, 1.0);
  if(uNight > 0.01 && h > -0.06){
    vec3 p = d*220.0;
    float st = hash3(floor(p));
    float tw = smoothstep(0.9975, 1.0, st);
    col += vec3(0.9,0.93,1.0)*tw*uNight*(0.55+0.45*sin(uTime*1.7+st*60.0))*smoothstep(-0.03,0.18,h);
    // milky way band
    float mw = fbm3(d*3.0+vec3(11.0));
    col += vec3(0.30,0.32,0.42)*uNight*0.10*smoothstep(0.55,0.8,mw)*smoothstep(0.0,0.25,h);
  }
  float cu = atan(d.x, -d.z)/6.2831853 + 0.5 + uTime*0.0012;
  float cv = acos(clamp(d.y*0.85, -1.0, 1.0))/3.14159265;
  float cl = texture2D(uCloudTex, vec2(cu, cv*1.6-0.25)).a;
  cl = smoothstep(0.15,0.75,cl)*smoothstep(0.015,0.20,h)*uCloud;
  vec3 ccol = mix(uHorizon*1.02, vec3(0.93,0.92,0.90), clamp(uSunDir.y*2.2,0.0,1.0));
  ccol += uSunColor*0.30*pow(sd,6.0);
  ccol *= mix(0.25, 1.0, clamp(uSunDir.y*3.0+0.35,0.0,1.0));
  col = mix(col, ccol, cl*0.8);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky(scene){
  const uni = {
    uSunDir:{value:new THREE.Vector3(0.4,0.6,-0.3)},
    uSunColor:{value:new THREE.Color(1,0.9,0.7)},
    uZenith:{value:new THREE.Color(0.22,0.38,0.66)},
    uHorizon:{value:new THREE.Color(0.75,0.8,0.82)},
    uGround:{value:new THREE.Color(0.32,0.28,0.22)},
    uNight:{value:0}, uTime:{value:0}, uCloud:{value:0.6}, uCloudTex:{value:cloudTex()}
  };
  const mat = new THREE.ShaderMaterial({vertexShader:VERT, fragmentShader:FRAG, uniforms:uni,
    side:THREE.BackSide, depthWrite:false, fog:false});
  const dome = new THREE.Mesh(new THREE.SphereGeometry(6500, 40, 14, 0, Math.PI*2, 0, Math.PI*0.56), mat);
  dome.frustumCulled = false; dome.renderOrder = -10;
  scene.add(dome);

  const sun  = new THREE.DirectionalLight(0xfff0d0, 3.0);
  const moon = new THREE.DirectionalLight(0x9fb6d8, 0.0);
  const hemi = new THREE.HemisphereLight(0x9db8d6, 0x6b5a3c, 0.55);
  scene.add(sun, sun.target, moon, moon.target, hemi);

  const api = { dome, sun, moon, hemi, uni, fog: null, envRT: null, pmrem: null, lastEnvHour: -99 };
  api.setFog = (f)=>{ api.fog = f; };
  return api;
}

export function sunDirection(hour, out){
  const h = ((hour%24)+24)%24;
  let el, az;
  if(h >= 5.5 && h <= 18.5){ const t=(h-5.5)/13*Math.PI; el = Math.sin(t)*1.08; az = (90 + (h-5.5)/13*180)*Math.PI/180; }
  else { const hn = h>18.5 ? h-18.5 : h+5.5; const t=hn/11*Math.PI; el = -Math.sin(t)*0.9; az = (90 + hn/11*180)*Math.PI/180; }
  out.set(Math.sin(az)*Math.cos(el), Math.sin(el), -Math.cos(az)*Math.cos(el));
  return out;
}

const C = (r,g,b)=>new THREE.Color(r,g,b);
const SKY = {
  dayZen:C(0.16,0.34,0.66), dayHor:C(0.72,0.79,0.84),
  goldZen:C(0.20,0.26,0.48), goldHor:C(0.95,0.55,0.25),
  duskZen:C(0.07,0.09,0.22), duskHor:C(0.42,0.20,0.16),
  nightZen:C(0.012,0.020,0.052), nightHor:C(0.045,0.062,0.105),
  sunDay:C(1.0,0.96,0.86), sunGold:C(1.0,0.55,0.22), moon:C(0.62,0.70,0.86),
  gDay:C(0.42,0.36,0.26), gNight:C(0.05,0.05,0.06)
};
const _tmp = new THREE.Color(), _tmp2 = new THREE.Color();

export function updateSky(api, hour, time){
  const dir = sunDirection(hour, _v1);
  const el = dir.y;
  api.uni.uSunDir.value.copy(dir);
  api.uni.uTime.value = time;
  const day = smoothstep(-0.10, 0.22, el);
  const gold = smoothstep(0.30, 0.02, Math.abs(el)) * (el > -0.25 ? 1 : 0);
  const night = 1 - smoothstep(-0.16, 0.02, el);
  // zenith / horizon
  _tmp.copy(SKY.nightZen).lerp(SKY.dayZen, day);
  _tmp.lerp(SKY.goldZen, gold*0.5*(1-day*0.4));
  api.uni.uZenith.value.copy(_tmp);
  _tmp.copy(SKY.nightHor).lerp(SKY.dayHor, day);
  _tmp2.copy(SKY.goldHor); _tmp.lerp(_tmp2, gold*0.85);
  api.uni.uHorizon.value.copy(_tmp);
  _tmp.copy(SKY.gNight).lerp(SKY.gDay, day);
  api.uni.uGround.value.copy(_tmp);
  // sun light
  _tmp.copy(SKY.sunGold).lerp(SKY.sunDay, smoothstep(0.05,0.42,el));
  api.sun.color.copy(_tmp);
  api.sun.intensity = 2.5*smoothstep(-0.06, 0.16, el);
  api.sun.position.copy(dir).multiplyScalar(1500);
  api.sun.target.position.set(0,0,0);
  // moon (opposite side of sky at night)
  const mel = -el;
  api.moon.intensity = 1.15*smoothstep(0.02,0.25,mel)*night;
  api.moon.position.set(-dir.x*1200, Math.max(0.25,mel)*1200, -dir.z*1200);
  // hemisphere
  api.hemi.intensity = lerp(0.30, 0.50, day) + gold*0.05;
  api.hemi.color.copy(_tmp2.copy(SKY.nightHor).lerp(SKY.dayHor, day));
  api.hemi.groundColor.copy(_tmp2.copy(SKY.gNight).lerp(SKY.gDay, day));
  api.uni.uNight.value = night;
  if(api.fog){
    api.fog.color.copy(api.uni.uHorizon.value).multiplyScalar(lerp(0.55,1.0,day));
    api.fog.density = lerp(0.00062, 0.00040, day);
  }
  return { day, night, gold, dir };
}
const _v1 = new THREE.Vector3();

// small equirect gradient for image-based reflections on bronze & water
export function buildEnvTexture(hour){
  const w=64, hgt=32;
  const data = new Float32Array(w*hgt*4);
  const dir = sunDirection(hour, new THREE.Vector3());
  const day = smoothstep(-0.10, 0.22, dir.y);
  const gold = smoothstep(0.30, 0.02, Math.abs(dir.y)) * (dir.y > -0.25 ? 1 : 0);
  const zen = new THREE.Color().copy(SKY.nightZen).lerp(SKY.dayZen, day);
  const hor = new THREE.Color().copy(SKY.nightHor).lerp(SKY.dayHor, day).lerp(SKY.goldHor, gold*0.85);
  const sc  = new THREE.Color().copy(SKY.sunGold).lerp(SKY.sunDay, smoothstep(0.03,0.35,dir.y));
  const v = new THREE.Vector3();
  for(let y=0;y<hgt;y++){
    const phi = (y+0.5)/hgt*Math.PI;           // 0 top
    for(let x=0;x<w;x++){
      const th = (x+0.5)/w*Math.PI*2;
      v.set(Math.sin(phi)*Math.sin(th), Math.cos(phi), -Math.sin(phi)*Math.cos(th));
      const t = Math.pow(clamp(v.y,0,1),0.42);
      const c = _tmp.copy(hor).lerp(zen, t);
      if(v.y<0) c.multiplyScalar(0.35);
      const sd = Math.max(v.dot(dir),0);
      c.r += sc.r*(Math.pow(sd,60)*2.0+Math.pow(sd,6)*0.25);
      c.g += sc.g*(Math.pow(sd,60)*2.0+Math.pow(sd,6)*0.25);
      c.b += sc.b*(Math.pow(sd,60)*2.0+Math.pow(sd,6)*0.25);
      const i=(y*w+x)*4;
      data[i]=c.r; data[i+1]=c.g; data[i+2]=c.b; data[i+3]=1;
    }
  }
  const t = new THREE.DataTexture(data, w, hgt, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.needsUpdate = true;
  return t;
}
