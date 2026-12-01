// bones.js - procedural skeleton geometry, each bone parented to its rig joint
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tubeFromPoints, catmullPoints, profile, triPrism } from './core.js';

const V=(x,y,z)=>new THREE.Vector3(x,y,z);
const UP=new THREE.Vector3(0,1,0);
function orient(a,b,r0,r1,seg=10){
  const d=a.distanceTo(b); if(d<1e-6) return null;
  const g=new THREE.CylinderGeometry(r0,r1,d,seg,1,false);
  const q=new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).divideScalar(d));
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1,1,1)));
  return g;
}
function sph(r,p,sx=1,sy=1,sz=1,seg=14,rings=10){
  const g=new THREE.SphereGeometry(r,seg,rings); g.scale(sx,sy,sz); g.translate(p.x,p.y,p.z); return g;
}
function bx(w,h,d,p,rx=0,ry=0,rz=0){
  const g=new THREE.BoxGeometry(w,h,d);
  if(rx||ry||rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx,ry,rz)));
  g.translate(p.x,p.y,p.z); return g;
}
function tor(r,t,p,axis='x',arc=Math.PI*2,rot=0,seg=14,rs=6){
  const g=new THREE.TorusGeometry(r,t,rs,seg,arc);
  if(axis==='x') g.rotateX(Math.PI/2); else if(axis==='z') g.rotateZ(Math.PI/2);
  g.rotateY(rot); g.translate(p.x,p.y,p.z); return g;
}
function merge(parts){
  const list=parts.filter(Boolean);
  const g=mergeGeometries(list,false);
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}
function loft(curve, div, radFn, opts){
  const pts=catmullPoints(curve,div);
  return tubeFromPoints(pts, profile(pts.length,(t)=>radFn(t)), opts||{radial:8});
}

// ------------------------------------------------------------------ vertebra
function vertebra(kind,s=1){
  const p=[];
  const bodyR = kind==='lumbar'?0.020*s:(kind==='thoracic'?0.016*s:0.0135*s);
  const bodyH = kind==='lumbar'?0.026*s:(kind==='thoracic'?0.022*s:0.018*s);
  p.push(new THREE.CylinderGeometry(bodyR*0.94,bodyR,bodyH,12,1,false).translate(0,0,0.008*s));
  p.push(bx(0.030*s,0.012*s,0.014*s,V(0,0,-0.010*s)));
  const spLen = kind==='lumbar'?0.030:(kind==='thoracic'?0.036:0.020);
  const drop  = kind==='thoracic'? -0.022 : -0.006;
  p.push(orient(V(0,0.004*s,-0.018*s), V(0,drop*s,-(0.018+spLen)*s), 0.0078*s,0.0034*s,7));
  for(const sd of [1,-1]){
    p.push(orient(V(sd*0.012*s,0,-0.012*s), V(sd*0.031*s,-0.002*s,-0.019*s), 0.0062*s,0.0028*s,6));
    p.push(sph(0.0062*s, V(sd*0.011*s, 0.013*s, -0.020*s),1,1.3,1,8,6));
    p.push(sph(0.0058*s, V(sd*0.011*s,-0.013*s, -0.022*s),1,1.3,1,8,6));
  }
  if(kind==='thoracic') for(const sd of [1,-1]) p.push(sph(0.007*s,V(sd*bodyR*0.96,0.005*s,0.002*s),0.5,1,1,8,6));
  return merge(p);
}

// ------------------------------------------------------------------ skull
function skull(){
  const p=[];
  const cr=new THREE.SphereGeometry(0.088,22,16); cr.scale(0.86,1.0,1.02); cr.translate(0,0.108,-0.006); p.push(cr);
  p.push(sph(0.062,V(0,0.112,0.048),1.05,0.72,0.72,16,10));
  for(const s of [1,-1]){
    p.push(sph(0.052,V(s*0.058,0.100,-0.012),0.42,0.86,0.9,12,10));
    p.push(sph(0.021,V(s*0.055,0.066,0.048),0.9,0.8,1.0,10,8));
    p.push(tor(0.030,0.0062,V(s*0.052,0.066,0.010),'y',Math.PI*0.85,s>0?-0.30:0.30,10,5));
    p.push(tor(0.0235,0.0060,V(s*0.033,0.080,0.060),'z',Math.PI*2,0,14,6));
    p.push(sph(0.013,V(s*0.042,0.008,-0.024),1,1.3,1,8,6));
  }
  p.push(sph(0.072,V(0,0.132,-0.042),1.0,0.86,0.9,16,12));
  p.push(sph(0.052,V(0,0.048,0.048),0.92,0.72,0.86,14,10));
  p.push(orient(V(0,0.092,0.070),V(0,0.044,0.084),0.010,0.014,8));
  p.push(bx(0.020,0.030,0.012,V(0,0.040,0.070)));
  p.push(tor(0.037,0.0075,V(0,0.014,0.030),'y',Math.PI*0.92,0,16,6));
  for(let i=0;i<8;i++){ const a=(-0.46+i*0.132); p.push(bx(0.0085,0.013,0.009,V(Math.sin(a)*0.037,0.000,0.030+Math.cos(a)*0.037),0,a,0)); }
  p.push(tor(0.021,0.008,V(0,-0.002,-0.012),'y',Math.PI*2,0,12,6));
  return merge(p);
}
function mandible(){
  const p=[];
  const curve=[V(-0.040,-0.002,-0.028),V(-0.038,-0.020,0.012),V(-0.022,-0.028,0.048),V(0,-0.030,0.060),
               V(0.022,-0.028,0.048),V(0.038,-0.020,0.012),V(0.040,-0.002,-0.028)];
  const pts=catmullPoints(curve,7);
  p.push(tubeFromPoints(pts, profile(pts.length,t=>0.0090-0.0026*Math.abs(t-0.5)*2+0.0014),{radial:8}));
  for(const s of [1,-1]){
    p.push(orient(V(s*0.040,-0.002,-0.028),V(s*0.042,0.030,-0.030),0.0105,0.0080,8));
    p.push(sph(0.0105,V(s*0.042,0.034,-0.030),1,1,1.2,8,6));
    p.push(orient(V(s*0.040,0.026,-0.030),V(s*0.032,0.032,0.004),0.0070,0.0038,6));
  }
  for(let i=0;i<8;i++){ const a=(-0.44+i*0.126); p.push(bx(0.008,0.012,0.0085,V(Math.sin(a)*0.036,0.004,0.030+Math.cos(a)*0.036),0,a,0)); }
  return merge(p);
}

// ------------------------------------------------------------------ long bones
function femur(s){
  const p=[];
  p.push(sph(0.0258,V(0,0.002,0),1.0,1.0,1.0,16,12));
  p.push(orient(V(s*0.010,-0.008,-0.002),V(s*0.030,-0.050,-0.004),0.0160,0.0195,10));
  p.push(sph(0.026,V(s*0.048,-0.034,-0.010),0.70,1.10,0.88,12,10));
  p.push(sph(0.014,V(s*-0.028,-0.078,-0.014),1,1.2,1,8,6));
  const shaft=[V(s*0.030,-0.055,-0.002),V(s*0.024,-0.13,0.006),V(s*0.016,-0.22,0.008),
               V(s*0.009,-0.31,0.004),V(s*0.004,-0.385,-0.002)];
  p.push(loft(shaft,7,t=>0.0200-0.0050*t+0.0040*t*t*t,{radial:10}));
  const la=[V(s*0.006,-0.14,-0.026),V(s*0.005,-0.24,-0.030),V(s*0.006,-0.34,-0.026)];
  p.push(loft(la,5,t=>0.0040+0.0038*Math.sin(Math.PI*t),{radial:6}));
  p.push(sph(0.0315,V(s*-0.030,-0.418,-0.006),0.86,1.02,1.06,14,12));
  p.push(sph(0.0295,V(s*0.030,-0.418,-0.006),0.86,1.02,1.06,14,12));
  p.push(sph(0.026,V(0,-0.410,0.008),1.5,0.82,1.0,12,10));
  p.push(sph(0.012,V(s*-0.046,-0.392,0.000),0.6,1,1,8,6));
  p.push(sph(0.012,V(s*0.046,-0.392,0.000),0.6,1,1,8,6));
  return merge(p);
}
function tibiaFibula(s){
  const p=[];
  p.push(sph(0.030,V(s*-0.026,-0.012,0),1.0,0.62,1.05,12,10));
  p.push(sph(0.028,V(s*0.026,-0.012,0),1.0,0.62,1.05,12,10));
  const sh=[V(0,-0.030,0.004),V(s*0.002,-0.12,0.012),V(s*-0.002,-0.24,0.006),V(s*-0.012,-0.36,0.000),V(s*-0.022,-0.402,-0.002)];
  p.push(loft(sh,7,t=>0.0220-0.0110*t,{radial:3,flat:1.30}));
  p.push(sph(0.013,V(s*-0.028,-0.398,-0.002),0.9,1.5,0.9,10,8));
  p.push(sph(0.013,V(0,-0.056,0.040),1.4,0.95,1.0,10,8));
  const fb=[V(s*0.038,-0.030,-0.010),V(s*0.034,-0.14,-0.014),V(s*0.032,-0.28,-0.010),V(s*0.033,-0.38,-0.006)];
  p.push(loft(fb,6,t=>0.0064-0.0016*t,{radial:6}));
  p.push(sph(0.0090,V(s*0.038,-0.030,-0.010),1,1.3,1,8,6));
  p.push(sph(0.0095,V(s*0.034,-0.398,-0.008),0.8,1.7,0.8,8,6));
  return merge(p);
}
function humerus(s){
  const p=[];
  p.push(sph(0.0248,V(s*-0.006,-0.006,0.002),1,1,1,16,12));
  p.push(sph(0.017,V(s*0.028,-0.036,0.004),0.9,1.15,1.0,10,8));
  p.push(sph(0.013,V(s*0.006,-0.050,0.024),0.9,1.1,0.9,10,8));
  p.push(orient(V(s*0.014,-0.030,0.000),V(s*0.012,-0.100,0.006),0.0175,0.0155,10));
  const sh=[V(s*0.012,-0.100,0.004),V(s*0.010,-0.170,0.002),V(s*0.006,-0.235,-0.002),V(s*0.002,-0.276,-0.004)];
  p.push(loft(sh,6,t=>0.0148-0.0020*t+0.0040*t*t,{radial:9,flat:1.10}));
  p.push(sph(0.010,V(s*0.030,-0.150,0.000),0.7,1.3,1.0,8,6));
  p.push(sph(0.017,V(s*-0.010,-0.283,-0.002),1.1,0.92,1.0,12,10));
  p.push(sph(0.0135,V(s*0.016,-0.283,-0.002),1.0,0.92,1.0,10,8));
  p.push(sph(0.011,V(s*-0.027,-0.281,0.000),0.7,1.0,1.0,8,6));
  p.push(sph(0.0105,V(s*0.030,-0.281,-0.004),0.7,1.0,1.0,8,6));
  return merge(p);
}
function ulna(s){
  const p=[];
  p.push(sph(0.0125,V(s*0.002,0.010,-0.024),0.9,1.0,1.1,10,8));
  p.push(orient(V(s*0.000,0.006,-0.020),V(s*-0.002,-0.026,0.006),0.0125,0.0105,9));
  p.push(sph(0.0098,V(s*-0.004,-0.028,0.010),1,0.8,1,8,6));
  const sh=[V(s*-0.002,-0.020,0.000),V(s*-0.002,-0.12,-0.008),V(s*0.000,-0.22,-0.010),V(s*0.004,-0.246,-0.010)];
  p.push(loft(sh,6,t=>0.0094-0.0052*t,{radial:7}));
  p.push(sph(0.0062,V(s*0.005,-0.250,-0.011),1,1.2,1,8,6));
  return merge(p);
}
function radius(s){
  const p=[];
  p.push(sph(0.0112,V(s*0.024,-0.012,0.000),1,0.55,1,10,8));
  p.push(orient(V(s*0.024,-0.014,0.000),V(s*0.016,-0.042,0.008),0.0075,0.0095,8));
  p.push(sph(0.0088,V(s*0.015,-0.042,0.009),1,1.1,1,8,6));
  const sh=[V(s*0.016,-0.042,0.008),V(s*0.020,-0.130,0.006),V(s*0.023,-0.210,0.003),V(s*0.025,-0.242,0.001)];
  p.push(loft(sh,6,t=>0.0082+0.0058*t,{radial:8,flat:1.2}));
  p.push(sph(0.011,V(s*0.026,-0.244,0.001),1.0,0.8,0.9,10,8));
  p.push(sph(0.006,V(s*0.029,-0.250,0.002),0.9,1.3,0.9,8,6));
  return merge(p);
}
function clavicle(s){
  const c=[V(s*-0.024,0.014,0.050),V(s*0.030,0.028,0.056),V(s*0.090,0.020,0.028),V(s*0.122,-0.012,-0.020)];
  return loft(c,8,t=>0.0092-0.0036*Math.pow(t,1.4)+0.0020*Math.sin(Math.PI*t),{radial:8});
}
function scapula(s){
  const p=[];
  const A=V(s*-0.036,-0.104,-0.022), B=V(s*-0.046,0.050,-0.030), C=V(s*0.046,0.020,0.044);
  p.push(triPrism(A,B,C,0.008));
  p.push(orient(V(s*-0.040,0.012,-0.032),V(s*0.016,0.008,-0.006),0.0075,0.0088,7));
  p.push(orient(V(s*0.016,0.008,-0.006),V(s*0.048,0.020,0.040),0.0088,0.0070,7));
  p.push(bx(0.028,0.009,0.022,V(s*0.050,0.021,0.048)));
  p.push(orient(V(s*0.028,0.000,0.030),V(s*0.048,-0.004,0.060),0.0075,0.0055,7));
  p.push(sph(0.0078,V(s*0.049,-0.004,0.062),1,1,1,8,6));
  p.push(sph(0.017,V(s*0.052,0.014,0.012),0.55,1.0,0.9,10,8));
  p.push(orient(A,B,0.0065,0.0050,6));
  p.push(orient(A,C,0.0058,0.0040,6));
  return merge(p);
}
function pelvisHalf(s){
  const p=[];
  const wing=new THREE.SphereGeometry(0.110,18,14,0,Math.PI*2,0,Math.PI*0.60);
  wing.scale(0.38,1.0,0.92); wing.rotateZ(s*-0.20); wing.rotateY(s*0.10);
  wing.translate(s*0.084,0.028,-0.014); p.push(wing);
  const crest=[V(s*0.030,0.088,-0.070),V(s*0.088,0.112,-0.048),V(s*0.134,0.106,0.006),V(s*0.118,0.076,0.052),V(s*0.104,0.058,0.062)];
  p.push(loft(crest,7,t=>0.0082-0.0020*t,{radial:7}));
  const ac=new THREE.SphereGeometry(0.030,14,10,0,Math.PI*2,0,Math.PI*0.60);
  ac.rotateZ(s*Math.PI/2); ac.translate(s*0.086,-0.058,0.000); p.push(ac);
  p.push(tor(0.0295,0.0058,V(s*0.090,-0.058,0.000),'x',Math.PI*2,0,14,6));
  const ring=[V(s*0.086,-0.072,-0.010),V(s*0.070,-0.112,-0.030),V(s*0.052,-0.118,0.006),
              V(s*0.046,-0.098,0.046),V(s*0.030,-0.080,0.070),V(s*0.020,-0.070,0.076)];
  p.push(loft(ring,7,t=>0.0130-0.0048*t,{radial:8}));
  p.push(sph(0.022,V(s*0.054,-0.116,-0.046),1.1,0.85,1.2,12,10));
  p.push(bx(0.017,0.028,0.020,V(s*0.008,-0.074,0.078)));
  p.push(sph(0.030,V(s*0.042,0.036,-0.076),0.8,1.0,0.9,12,10));
  return merge(p);
}
function sacrum(){
  const p=[];
  const c=[V(0,0.098,-0.076),V(0,0.050,-0.086),V(0,0.000,-0.088),V(0,-0.040,-0.080),V(0,-0.070,-0.062)];
  p.push(loft(c,7,t=>0.036-0.022*t,{radial:10,flat:0.60}));
  for(let i=0;i<4;i++) for(const s of [1,-1]) p.push(sph(0.005,V(s*0.016,0.060-i*0.028,-0.084),1,1,0.5,6,5));
  const cc=[V(0,-0.070,-0.062),V(0,-0.092,-0.078),V(0,-0.108,-0.086)];
  p.push(loft(cc,4,t=>0.0088-0.0058*t,{radial:6}));
  return merge(p);
}
function ribCage(){
  const p=[];
  for(let i=0;i<12;i++){
    const level = 0.158 - i*0.0245;
    const len   = [0.115,0.155,0.185,0.205,0.218,0.226,0.228,0.222,0.208,0.185,0.150,0.115][i];
    const dropF = [0.020,0.030,0.055,0.080,0.105,0.125,0.145,0.160,0.172,0.176,0.170,0.155][i];
    const antZ  = [0.055,0.075,0.095,0.105,0.110,0.112,0.112,0.108,0.100,0.088,0.070,0.050][i];
    for(const s of [1,-1]){
      const c=[V(s*0.024,level,-0.056),
               V(s*(0.030+len*0.34),level-0.006,-0.050),
               V(s*(0.030+len*0.72),level-dropF*0.42,-0.012),
               V(s*(0.030+len*0.92),level-dropF*0.78,antZ*0.55),
               V(s*(0.030+len*0.70),level-dropF,antZ)];
      p.push(loft(c,9,t=>0.0064-0.0022*t+0.0016*Math.sin(Math.PI*Math.min(1,t*1.4)),{radial:6}));
      if(i<10){
        const stX = 0.016 + (i<7? i*0.0018 : (9-i)*0.0022);
        const stY = 0.100 - i*0.0235;
        const cg=[V(s*(0.030+len*0.70),level-dropF,antZ), V(s*stX*1.75,stY+0.006,antZ*1.03), V(s*stX,stY,0.104)];
        p.push(loft(cg,5,t=>0.0058-0.0014*t,{radial:6}));
      }
    }
  }
  const st=[V(0,0.116,0.096),V(0,0.076,0.108),V(0,0.020,0.110),V(0,-0.030,0.104),V(0,-0.058,0.098)];
  p.push(loft(st,6,t=>0.0170-0.0060*t,{radial:8,flat:0.40}));
  p.push(bx(0.032,0.016,0.013,V(0,0.116,0.096)));
  p.push(orient(V(0,-0.058,0.098),V(0,-0.080,0.092),0.0060,0.0024,6));
  return merge(p);
}
function footBones(s){
  const p=[];
  p.push(sph(0.021,V(0,-0.018,0.004),1.0,0.75,1.15,12,10));
  p.push(sph(0.026,V(0,-0.038,-0.042),0.85,0.85,1.25,12,10));
  p.push(orient(V(0,-0.030,-0.020),V(0,-0.048,-0.056),0.018,0.014,8));
  p.push(sph(0.014,V(s*-0.012,-0.050,0.044),1.1,0.8,1,10,8));
  p.push(sph(0.015,V(s*0.026,-0.052,0.044),1,0.8,1,10,8));
  for(let i=0;i<3;i++) p.push(sph(0.011,V(s*(-0.018+i*0.014),-0.056,0.068),1.2,0.8,1,8,6));
  for(let i=0;i<5;i++){
    const x0=s*(-0.020+i*0.0135), x1=s*(-0.022+i*0.0155);
    const z0=0.088, z1=0.132-i*0.006;
    p.push(orient(V(x0,-0.060,z0),V(x1,-0.064,z1),0.0058,0.0068,6));
    p.push(sph(0.0072,V(x1,-0.064,z1),1,0.9,1,8,6));
  }
  for(let i=0;i<5;i++){
    const x1=s*(-0.022+i*0.0155), z1=0.132-i*0.006;
    const L=(i===0?0.030:0.024-i*0.0025);
    const a=V(x1,-0.064,z1), b=V(x1*1.02,-0.068,z1+L*0.60), c=V(x1*1.04,-0.071,z1+L);
    p.push(orient(a,b,0.0052,0.0048,6)); p.push(orient(b,c,0.0046,0.0038,6));
    p.push(sph(0.0048,c,1,0.9,1,6,5));
  }
  return merge(p);
}
function carpals(s){
  const p=[];
  for(let i=0;i<8;i++){
    const a=i/8*Math.PI*2;
    p.push(sph(0.0074,V(s*(0.002+Math.cos(a)*0.013),0.004+Math.sin(a)*0.009,-0.002+Math.sin(a*2)*0.005),1,1,1,7,5));
  }
  const mcp=[[-0.020,-0.044],[-0.006,-0.050],[0.008,-0.050],[0.021,-0.046]];
  const mch=[[-0.022,-0.098],[-0.007,-0.108],[0.008,-0.110],[0.022,-0.102]];
  for(let i=0;i<4;i++){
    p.push(orient(V(s*mcp[i][0],mcp[i][1],0.000),V(s*mch[i][0],mch[i][1],0.004),0.0052,0.0058,6));
    p.push(sph(0.0062,V(s*mch[i][0],mch[i][1],0.004),1,1,1,7,5));
  }
  p.push(orient(V(s*0.016,-0.020,0.004),V(s*0.030,-0.052,0.020),0.0058,0.0055,6));
  return merge(p);
}
function fingerBones(s,curl){
  const p=[];
  const mch=[[-0.022,-0.098],[-0.007,-0.108],[0.008,-0.110],[0.022,-0.102]];
  for(let i=0;i<4;i++){
    let cur=V(s*mch[i][0],mch[i][1],0.004);
    let dir=V(s*0.001,-1,0.03).normalize();
    const len=[0.026,0.030,0.024,0.020][i];
    for(let k=0;k<3;k++){
      const L=len*[1,0.62,0.48][k];
      dir=dir.clone().applyAxisAngle(new THREE.Vector3(1,0,0), -curl*0.62).normalize();
      const nxt=cur.clone().addScaledVector(dir,L);
      p.push(orient(cur,nxt,0.0048-k*0.0007,0.0042-k*0.0007,5));
      p.push(sph(0.0046-k*0.0006,nxt,1,1,1,6,5));
      cur=nxt;
    }
  }
  let cur=V(s*0.030,-0.052,0.020), dir=V(s*0.15,-1,0.35).normalize();
  for(let k=0;k<2;k++){
    dir=dir.clone().applyAxisAngle(new THREE.Vector3(1,0,0), -curl*0.35).normalize();
    const nxt=cur.clone().addScaledVector(dir,0.026);
    p.push(orient(cur,nxt,0.0052,0.0045,5)); p.push(sph(0.0049,nxt,1,1,1,6,5)); cur=nxt;
  }
  return merge(p);
}

export const BONE_INFO = {
  skull:{name:'Skull',latin:'Cranium',note:'Frontal, parietal, temporal, occipital and sphenoid bones fused into a protective case for the brain. The head extends back to let the bar clear the face at the top of a press.'},
  mandible:{name:'Mandible',latin:'Mandibula',note:'Lower jaw — the only freely movable skull bone. Lifters clench it to brace the neck during maximal effort.'},
  hyoid:{name:'Hyoid bone',latin:'Os hyoideum',note:'Floating bone of the anterior neck; anchor for the tongue and infrahyoid muscles that stiffen the airway during the Valsalva manoeuvre.'},
  cspine:{name:'Cervical vertebrae',latin:'Vertebrae cervicales C1–C7',note:'Seven small neck vertebrae. They keep the gaze level while the trunk leans forward under the bar.'},
  tspine:{name:'Thoracic vertebrae',latin:'Vertebrae thoracicae T1–T12',note:'Twelve vertebrae, each articulating with a pair of ribs. They extend, not flex, when the lifter "proud chest" braces.'},
  lspine:{name:'Lumbar vertebrae',latin:'Vertebrae lumbales L1–L5',note:'The largest vertebrae. Erector spinae and abdominal pressure hold them neutral while the hips and knees move.'},
  sacrum:{name:'Sacrum & coccyx',latin:'Os sacrum · os coccygis',note:'Five fused sacral vertebrae plus the coccyx, wedged between the hip bones; carries the whole spinal load into the pelvis.'},
  ribs:{name:'Rib cage',latin:'Costae I–XII',note:'Twelve pairs of ribs. Inhalation lifts them in a bucket-handle arc, widening the chest; the brace then holds that volume.'},
  sternum:{name:'Sternum',latin:'Sternum',note:'Manubrium, body and xiphoid process. In the bench press the bar descends toward the lower sternum / upper abdomen.'},
  clavicle:{name:'Clavicle',latin:'Clavicula',note:'The strut between sternum and scapula. It rotates posteriorly as the arm is elevated overhead in the press.'},
  scapula:{name:'Scapula',latin:'Scapula',note:'Shoulder blade floating on the thorax. It upwardly rotates roughly 1° for every 2° of arm elevation (scapulohumeral rhythm).'},
  humerus:{name:'Humerus',latin:'Humerus',note:'Upper arm bone: head in the glenoid fossa above, trochlea and capitulum at the elbow below. It is the lever the deltoid and rotator cuff steer.'},
  radius:{name:'Radius',latin:'Radius',note:'Lateral forearm bone. It crosses over the ulna during pronation — the motion that turns the grip over the bar.'},
  ulna:{name:'Ulna',latin:'Ulna',note:'Medial forearm bone; the olecranon hooks the trochlea to form the elbow hinge, and triceps pulls on its tip.'},
  hand:{name:'Hand bones',latin:'Ossa manus',note:'Eight carpals, five metacarpals and fourteen phalanges per hand. Flexor tendons close the grip and the thumb locks the bar.'},
  pelvis:{name:'Hip bone',latin:'Os coxae (ilium · ischium · pubis)',note:'One bone from three fused parts. It rotates about the hip joints — anterior tilt deepens the squat, posterior tilt finishes the deadlift lockout.'},
  femur:{name:'Femur',latin:'Femur',note:'The longest and strongest bone. Its shaft angle to the tibia sets the knee track; the greater trochanter anchors gluteus medius and minimus.'},
  patella:{name:'Patella',latin:'Patella',note:'Sesamoid bone inside the quadriceps tendon. It holds the tendon off the joint axis, improving the quadriceps leverage by up to 30%.'},
  tibia:{name:'Tibia & fibula',latin:'Tibia · fibula',note:'The tibia takes nearly all lower-leg load; the fibula is a lateral stabiliser and origin for the peroneal muscles.'},
  foot:{name:'Foot bones',latin:'Ossa pedis',note:'26 bones per foot forming three arches. Tripod contact — heel, first and fifth metatarsal heads — is maintained throughout every lift.'},
};

export function buildSkeleton(rig, material){
  const J=rig.joints, out=[];
  const mk=(id,parent,geo,pos)=>{
    const m=new THREE.Mesh(geo, material.clone());
    if(pos) m.position.copy(pos);
    m.userData={kind:'bone',id:id,...BONE_INFO[id]};
    parent.add(m); out.push(m); return m;
  };
  mk('skull',J.head,skull());
  mk('mandible',J.jaw,mandible());
  mk('hyoid',J.neck,sph(0.010,V(0,-0.010,0.044),2.4,0.5,0.7,8,6));
  const vcol={};
  const vadd=(id,parent,geo,pos)=>{ const k=id+'@'+parent.name; (vcol[k]=vcol[k]||{id,parent,parts:[]});
    geo.translate(pos.x,pos.y,pos.z); vcol[k].parts.push(geo); };
  for(let i=0;i<5;i++) vadd('cspine',J.neck,vertebra('cervical',0.95),V(0,0.050-i*0.0235,-0.004));
  vadd('cspine',J.head,vertebra('cervical',0.95),V(0,-0.010,0.000));
  [['chest',4,0.000],['spine3',4,-0.002],['spine2',4,-0.004]].forEach(([jn,count,y0])=>{
    for(let i=0;i<count;i++) vadd('tspine',J[jn],vertebra('thoracic',1.0),V(0,y0-i*0.0255,-0.006));
  });
  for(let i=0;i<3;i++) vadd('lspine',J.spine2,vertebra('lumbar',1.0),V(0,-0.030-i*0.031,-0.004));
  for(let i=0;i<2;i++) vadd('lspine',J.spine1,vertebra('lumbar',1.02),V(0,-0.020-i*0.032,-0.004));
  for(const k in vcol){ const c=vcol[k]; mk(c.id,c.parent,merge(c.parts)); }
  mk('sacrum',J.pelvis,sacrum());
  mk('ribs',rig.ribcage,ribCage());
  const fingerNodes={};
  for(const s of ['L','R']){
    const sd = s==='L'?1:-1;
    mk('pelvis',J.pelvis,pelvisHalf(sd)).userData.side=s;
    mk('clavicle',J['clav'+s],clavicle(sd));
    mk('scapula',J['scap'+s],scapula(sd));
    mk('humerus',J['sh'+s],humerus(sd));
    mk('ulna',J['elb'+s],ulna(sd));
    mk('radius',J['pron'+s],radius(sd));
    mk('hand',J['hand'+s],carpals(sd));
    const fn=new THREE.Object3D(); J['hand'+s].add(fn);
    const fm=new THREE.Mesh(fingerBones(sd,0), material.clone());
    fm.userData={kind:'bone',id:'hand',...BONE_INFO.hand,side:s}; fn.add(fm); out.push(fm);
    fingerNodes[s]={node:fn,mesh:fm,sd};
    mk('femur',J['hip'+s],femur(sd));
    mk('patella',J['pat'+s],sph(0.0215,V(0,0,0),0.62,1.05,0.92,12,10));
    mk('tibia',J['knee'+s],tibiaFibula(sd));
    mk('foot',J['ankle'+s],footBones(sd));
  }
  rig.handCtrl = {
    L:(g)=>{ fingerNodes.L.node.rotation.x=-g*1.05; rebuildFingers('L',g); },
    R:(g)=>{ fingerNodes.R.node.rotation.x=-g*1.05; rebuildFingers('R',g); }
  };
  let lastG={L:0,R:0};
  function rebuildFingers(s,g){
    if(Math.abs(lastG[s]-g)<0.05) return;
    lastG[s]=g;
    const fn=fingerNodes[s];
    fn.mesh.geometry.dispose();
    fn.mesh.geometry=fingerBones(fn.sd,g);
  }
  return out;
}
