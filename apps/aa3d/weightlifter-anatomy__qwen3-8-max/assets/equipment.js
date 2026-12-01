// equipment.js - barbell, plates, power rack, bench, platform (merged for few draw calls)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRubberTexture, makeKnurlTexture, makeFloorTexture } from './core.js';

function mergeP(parts){ const g=mergeGeometries(parts.filter(Boolean),false); g.computeBoundingSphere(); return g; }
class Collect{
  constructor(){ this.by=new Map(); }
  add(mat,geo){ if(!geo||!mat) return; if(!this.by.has(mat)) this.by.set(mat,[]); this.by.get(mat).push(geo); }
  build(parent,name){ const out=[]; for(const [mat,parts] of this.by){ const m=new THREE.Mesh(mergeP(parts),mat); m.name=name; parent.add(m); out.push(m); } return out; }
}
function box(w,h,d,x,y,z){ const g=new THREE.BoxGeometry(w,h,d); g.translate(x,y,z); return g; }
function cylX(r,len,x,y,z,seg=12){ const g=new THREE.CylinderGeometry(r,r,len,seg); g.rotateZ(Math.PI/2); g.translate(x,y,z); return g; }
function cylZ(r,len,x,y,z,seg=12){ const g=new THREE.CylinderGeometry(r,r,len,seg); g.rotateX(Math.PI/2); g.translate(x,y,z); return g; }
function torY(r,t,x,y,z,seg=18,rs=5){ const g=new THREE.TorusGeometry(r,t,rs,seg); g.rotateY(Math.PI/2); g.translate(x,y,z); return g; }

export function buildBarbell(mats){
  const g=new THREE.Group(); g.name='barbell';
  const shaft=new THREE.Mesh(new THREE.CylinderGeometry(0.0139,0.0139,1.32,14,1,false), mats.knurl);
  shaft.rotation.z=Math.PI/2; g.add(shaft);
  const C=new Collect();
  for(const s of [1,-1]){
    C.add(mats.chrome, cylX(0.0249,0.405,s*(0.66+0.2025),0,0,14));
    C.add(mats.steelDark, cylX(0.0285,0.022,s*0.665,0,0,14));
    C.add(mats.chrome, cylX(0.0245,0.02,s*(0.66+0.415),0,0,12));
    C.add(mats.steelDark, torY(0.0145,0.0012,s*0.30,0,0));
    C.add(mats.steelDark, torY(0.0145,0.0012,s*0.46,0,0));
  }
  C.build(g,'barBody');
  const plates=new THREE.Group(); g.add(plates);
  g.userData.plates=plates;
  return g;
}
const PLATE_SPECS={
  25:{r:0.225,t:0.028,c:0x9e2b25}, 20:{r:0.225,t:0.024,c:0x2f4f7a},
  15:{r:0.195,t:0.022,c:0xc9a227}, 10:{r:0.170,t:0.020,c:0x3d7a4a},
  5:{r:0.140,t:0.017,c:0xd8d8d8},  2.5:{r:0.115,t:0.014,c:0x2b2b2b},
};
export function loadBar(bar, totalKg, mats){
  const plates=bar.userData.plates;
  while(plates.children.length){ const c=plates.children.pop(); plates.remove(c); }
  const barKg=20;
  let perSide=(totalKg-barKg)/2;
  const list=[];
  for(const kg of [25,20,15,10,5,2.5]){ while(perSide>=kg-1e-6 && list.length<6){ list.push(kg); perSide-=kg; } }
  for(const s of [1,-1]){
    const byColor=new Map();
    let x=s*0.685;
    for(const kg of list){
      const sp=PLATE_SPECS[kg];
      const parts=[];
      const body=new THREE.CylinderGeometry(sp.r,sp.r,sp.t,24,1,false); body.rotateZ(Math.PI/2); body.translate(x+s*sp.t/2,0,0); parts.push(body);
      const hub=new THREE.CylinderGeometry(sp.r*0.30,sp.r*0.30,sp.t*1.06,12); hub.rotateZ(Math.PI/2); hub.translate(x+s*sp.t/2,0,0); parts.push(hub);
      parts.push(torY(sp.r*0.80,sp.r*0.035,x+s*sp.t/2,0,0,20,5));
      const gm=mergeP(parts);
      if(!byColor.has(sp.c)) byColor.set(sp.c,[]);
      byColor.get(sp.c).push(gm);
      x+=s*(sp.t+0.002);
    }
    if(!byColor.has(0x222222)) byColor.set(0x222222,[]);
    byColor.get(0x222222).push(cylX(0.038,0.026,x+s*0.014,0,0,12));
    for(const [c,parts] of byColor){
      const m=new THREE.Mesh(mergeP(parts), mats.plate.clone());
      m.material.color.setHex(c);
      m.castShadow=false;
      plates.add(m);
    }
  }
  return list.reduce((a,b)=>a+b,0)*2+barKg;
}

export function buildRack(mats){
  const g=new THREE.Group(); g.name='rack';
  const C=new Collect();
  const post=(x,z,h=2.10)=>{
    C.add(mats.rackSteel, box(0.075,h,0.075,x,h/2,z));
    for(let i=0;i<14;i++) C.add(mats.steelDark, cylX(0.008,0.078,x,0.55+i*0.10,z,6));
  };
  post(-0.66,-0.24); post(0.66,-0.24); post(-0.66,0.24); post(0.66,0.24);
  C.add(mats.rackSteel, box(1.40,0.075,0.075,0,2.06,-0.24));
  C.add(mats.rackSteel, box(1.40,0.075,0.075,0,2.06,0.24));
  C.add(mats.rackSteel, box(0.075,0.075,0.56,-0.66,2.06,0));
  C.add(mats.rackSteel, box(0.075,0.075,0.56,0.66,2.06,0));
  C.add(mats.rackSteel, box(1.40,0.06,0.06,0,0.10,-0.24));
  C.add(mats.rackSteel, box(1.40,0.06,0.06,0,0.10,0.24));
  for(const s of [1,-1]){
    C.add(mats.steelDark, box(0.055,0.055,0.13,s*0.615,1.385,-0.02));
    C.add(mats.steelDark, box(0.055,0.055,0.03,s*0.615,1.425,0.045));
    C.add(mats.rackSteel, box(0.05,0.30,0.05,s*0.615,1.26,-0.06));
    C.add(mats.rubber, box(0.10,0.035,0.52,s*0.60,0.62,-0.02));
    C.add(mats.chrome, cylZ(0.024,0.34,s*0.66,0.42,-0.40,10));
    for(let i=0;i<2;i++) C.add(mats.plate, cylZ(0.195,0.022,s*0.66,0.42,-0.34-i*0.026,20));
  }
  C.build(g,'rack');
  return g;
}

export function buildBenchStation(mats){
  const g=new THREE.Group(); g.name='benchStation';
  const C=new Collect(); const top=0.44;
  C.add(mats.pad, box(0.29,0.055,1.16,0,top-0.028,0.06));
  const padTop=new THREE.CylinderGeometry(0.145,0.145,1.16,10,1,false,0,Math.PI);
  padTop.rotateX(Math.PI/2); padTop.rotateZ(Math.PI); padTop.scale(1,1,0.32); padTop.translate(0,top-0.001,0.06);
  C.add(mats.pad,padTop);
  C.add(mats.rackSteel, box(0.075,0.06,1.02,0,top-0.085,0.06));
  for(const z of [-0.36,0.48]){
    C.add(mats.rackSteel, box(0.06,top-0.11,0.06,0,(top-0.11)/2,z));
    C.add(mats.steelDark, box(0.42,0.035,0.07,0,0.018,z));
  }
  for(const s of [1,-1]){
    C.add(mats.rackSteel, box(0.07,1.30,0.07,s*0.60,0.65,-0.52));
    C.add(mats.steelDark, box(0.05,0.05,0.12,s*0.60,1.16,-0.46));
    C.add(mats.steelDark, box(0.05,0.06,0.028,s*0.60,1.20,-0.405));
    C.add(mats.steelDark, box(0.10,0.04,0.60,s*0.60,0.02,-0.52));
  }
  C.add(mats.rackSteel, box(1.28,0.06,0.06,0,1.28,-0.52));
  C.build(g,'benchStation');
  g.position.z=-0.10;
  return g;
}

export function buildPlatform(mats){
  const g=new THREE.Group(); g.name='platform';
  const C=new Collect();
  C.add(mats.wood, box(3.0,0.05,3.0,0,-0.026,0));
  C.add(mats.rubber, box(1.5,0.052,3.0,0,-0.025,0));
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(26,26), mats.floor);
  floor.rotation.x=-Math.PI/2; floor.position.y=-0.052; g.add(floor);
  C.build(g,'platform');
  return g;
}

export function buildDumbbellRack(mats){
  const g=new THREE.Group(); g.name='dbRack';
  const C=new Collect();
  C.add(mats.rackSteel, box(1.1,0.06,0.42,0,0.52,0));
  for(const x of [-0.5,0.5]) C.add(mats.rackSteel, box(0.05,0.52,0.42,x,0.26,0));
  for(let i=0;i<4;i++){
    const x=-0.36+i*0.24; const kg=[10,12,14,16][i]; const r=0.055+kg*0.0022;
    for(const s of [1,-1]) C.add(mats.plate, cylX(r,0.055,x+s*0.11,0.62,0,10));
    C.add(mats.chrome, cylX(0.016,0.30,x,0.62,0,8));
  }
  C.build(g,'dbRack');
  return g;
}
