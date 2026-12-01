// The Achaean camp on the Bronze-Age beach: beached galleys, huts, stake wall, fires.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const _ni = g => g.index ? g.toNonIndexed() : g;
const mergeGeos = (list, groups) => mergeGeometries(list.map(_ni), groups);
import { shoreX, heightAt } from './geo.js';
import { tex, sailTex, flameTex, smokeTex, glowTex, thatchTex } from './textures.js';
import { mulberry32, clamp } from './utils.js';
import { MATS } from './army.js';
function paint(g, hex, mul=1){ const c=new THREE.Color(hex); const n=g.attributes.position.count;
  const a=new Float32Array(n*3); for(let i=0;i<n;i++){a[i*3]=c.r*mul;a[i*3+1]=c.g*mul;a[i*3+2]=c.b*mul;}
  g.setAttribute('color', new THREE.BufferAttribute(a,3)); return g; }

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
const V = new THREE.Vector3(), Sc = new THREE.Vector3();
const ZERO = new THREE.Matrix4().set(0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,1);

function hullGeometry(){
  const NL=18, NS=7, L=22, D=1.55;
  const pos=[], uv=[], idx=[];
  for(let i=0;i<=NL;i++){
    const t=i/NL;
    const w = 1.65*Math.pow(Math.sin(Math.PI*clamp(t,0.02,0.98)), 0.55);
    const sheer = 1.55*Math.pow(Math.abs(2*t-1), 3.2);
    for(let j=0;j<=NS;j++){
      const a = Math.PI*j/NS;
      const x = -Math.cos(a)*w;
      const y = -Math.sin(a)*D*(0.55+0.45*Math.sin(Math.PI*t)) + sheer;
      const z = (t-0.5)*L;
      pos.push(x,y,z); uv.push(t*6, j/NS*2);
    }
  }
  for(let i=0;i<NL;i++) for(let j=0;j<NS;j++){
    const a=i*(NS+1)+j, b=a+1, c=a+NS+1, d=c+1;
    idx.push(a,b,c, b,d,c);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function bx(w,h,d,x,y,z,rx=0,ry=0,rz=0){
  const g=new THREE.BoxGeometry(w,h,d);
  if(rx||ry||rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx,ry,rz)));
  g.translate(x,y,z); return g;
}
function cyl(rt,rb,h,x,y,z,seg=7,rx=0,ry=0,rz=0){
  const g=new THREE.CylinderGeometry(rt,rb,h,seg);
  if(rx||ry||rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx,ry,rz)));
  g.translate(x,y,z); return g;
}

export function buildCamp(scene){
  const HULL=0x241a12, STEM=0x2b2119, MAST=0x8a6a3c, SAIL=0xd9cba6, THATCH=0x8a7440, WALLC=0xb9a888;
  const woodMat = MATS.org;
  const darkMat = MATS.org;
  const sailMat = MATS.orgD;
  const thatchMat = MATS.org;

  const hull = paint(hullGeometry(), HULL);
  const stems = mergeGeos([
    paint(bx(0.22,2.6,0.3, 0,2.1,-11.4, -0.5), STEM), paint(bx(0.22,2.6,0.3, 0,2.1,11.4, 0.5), STEM),
    paint(bx(0.3,0.35,23, 0,-1.45,0), STEM), paint(bx(2.2,0.16,5.5, 0,1.5,9.2), MAST)
  ]);
  const mastDown = mergeGeos([ paint(cyl(0.11,0.15,9.5, 0,1.75,1.5, 7, Math.PI/2), MAST), paint(bx(7.5,0.12,0.12, 0,1.95,4.6), MAST, 0.8) ]);
  const mastUp = mergeGeos([ paint(cyl(0.11,0.16,9.5, 0,6.2,0.4, 7), MAST), paint(bx(8.0,0.14,0.14, 0,10.2,0.4), MAST, 0.8) ]);
  const sailG = paint(new THREE.PlaneGeometry(7.4,4.6).translate(0,7.6,0.45), SAIL);
  const beachedGeo = mergeGeos([hull, stems, mastDown]);
  const sailGeo = mergeGeos([hull, stems, mastUp, sailG]);

  const CAP_B=130, CAP_S=110;
  const beached = new THREE.InstancedMesh(beachedGeo, woodMat, CAP_B);
  const sailing = new THREE.InstancedMesh(sailGeo, sailMat, CAP_S);
  for(const im of [beached, sailing]){
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.castShadow = false; im.receiveShadow = true; im.frustumCulled=false;
    for(let i=0;i<im.count;i++) im.setMatrixAt(i, ZERO);
    scene.add(im);
  }
  const rng = mulberry32(4242);
  const hcol=[new THREE.Color(1,1,1), new THREE.Color(0.8,0.75,0.7), new THREE.Color(1.2,1.05,0.9), new THREE.Color(0.7,0.8,0.85)];
  for(let i=0;i<CAP_B;i++) beached.setColorAt(i, hcol[i%4]);
  for(let i=0;i<CAP_S;i++) sailing.setColorAt(i, hcol[i%4]);
  beached.instanceColor.needsUpdate = sailing.instanceColor.needsUpdate = true;

  // beached positions along the Bronze-Age shore
  const beach = [];
  for(let row=0; row<3; row++){
    const off = 16 + row*15;
    for(let s=-250; s<330; s+=8.6){
      const z = s + (rng()-0.5)*3;
      const sx = shoreX(z) + off + (rng()-0.5)*4;
      const y = heightAt(sx, z);
      if(y > 4.2 || y < -0.4) continue;
      beach.push({x:sx, z, y: y+1.35, ry: Math.PI/2 + (rng()-0.5)*0.16, s: 0.9+rng()*0.25});
    }
  }
  // huts behind the ships
  const hutGeo = mergeGeos([
    paint(bx(4.4,2.3,3.4, 0,1.15,0), WALLC),
    paint(bx(4.8,0.2,3.8, 0,2.4,0), THATCH, 0.8),
    paint(bx(4.6,0.16,2.5, 0,3.0,-0.75, 0.55), THATCH),
    paint(bx(4.6,0.16,2.5, 0,3.0,0.75, -0.55), THATCH)
  ]);
  const huts=[];
  for(let i=0;i<170;i++){
    const z = -260 + rng()*600;
    const x = shoreX(z) + 62 + rng()*95;
    const y = heightAt(x,z);
    if(y<1.0||y>6) continue;
    huts.push([x,y,z, rng()*Math.PI*2, 0.8+rng()*0.5]);
  }
  const hutMesh = new THREE.InstancedMesh(hutGeo, thatchMat, huts.length);
  huts.forEach((h,i)=>{ Q.setFromEuler(E.set(0,h[3],0)); M.compose(V.set(h[0],h[1]-0.15,h[2]),Q,Sc.set(h[4],h[4],h[4])); hutMesh.setMatrixAt(i,M); });
  hutMesh.instanceMatrix.needsUpdate=true; hutMesh.receiveShadow=true; scene.add(hutMesh);

  // stake wall (the Achaean ditch-and-palisade of Iliad XII)
  const stakeGeo = paint(cyl(0.09,0.13,2.6, 0,1.1,0, 5, 0.12), 0x3a2c1c);
  const stakes=[];
  for(let s=-300; s<360; s+=1.5){
    if(Math.abs(s-40)<9) continue;               // gate gap
    const z=s, x=shoreX(z)+170;
    const y=heightAt(x,z);
    stakes.push([x,y,z, (rng()-0.5)*0.2]);
  }
  const stakeMesh = new THREE.InstancedMesh(stakeGeo, darkMat, stakes.length);
  stakes.forEach((h,i)=>{ Q.setFromEuler(E.set(h[3],0,h[3]*1.3)); M.compose(V.set(h[0],h[1]-0.3,h[2]),Q,Sc.set(1,1,1)); stakeMesh.setMatrixAt(i,M); });
  stakeMesh.instanceMatrix.needsUpdate=true; scene.add(stakeMesh);

  // cradle logs under hulls
  const logGeo = paint(cyl(0.14,0.14,4.2, 0,0,0, 6, 0, 0, Math.PI/2), 0x4a3524);
  const logs = new THREE.InstancedMesh(logGeo, darkMat, Math.min(400, beach.length*2));
  let li=0;
  for(let i=0;i<beach.length && li+1<logs.count;i+=1){
    const b=beach[i];
    for(const dz of [-4.5, 4.5]){
      Q.setFromEuler(E.set(0,b.ry,0));
      M.compose(V.set(b.x+Math.cos(b.ry)*dz*0.2, b.y-1.3, b.z+dz), Q, Sc.set(1,1,1));
      logs.setMatrixAt(li++, M);
    }
  }
  for(let i=li;i<logs.count;i++) logs.setMatrixAt(i, ZERO);
  logs.instanceMatrix.needsUpdate=true; scene.add(logs);

  const camp = { beached, sailing, beach, huts, logs, fleet:{mode:'beached', t:0} };

  camp.setFleet = (mode)=>{ camp.fleet.mode = mode; camp.fleet.t = 0; };

  camp.update = (dt, t)=>{
    camp.fleet.t += dt;
    const ft = camp.fleet.t;
    const mode = camp.fleet.mode;
    // beached ships
    let bi=0;
    logs.visible = (mode==='beached' || mode==='siege');
    if(mode==='beached' || mode==='siege'){
      for(const b of beach){ if(bi>=CAP_B) break;
        Q.setFromEuler(E.set((b.s-1)*0.2, b.ry, 0.03*Math.sin(b.x)));
        M.compose(V.set(b.x,b.y,b.z), Q, Sc.set(b.s,b.s,b.s));
        beached.setMatrixAt(bi++, M);
      }
    }
    beached.count = Math.max(1,bi);
    beached.instanceMatrix.needsUpdate = true;
    // fleet at sea
    let si=0;
    if(mode==='sailing' || mode==='returning'){
      const dirn = mode==='sailing' ? 1 : -1;
      const n = 70;
      for(let i=0;i<n;i++){
        const col = i%7, row = (i/7)|0;
        const z = -260 + col*95 + Math.sin(i*3.1)*30;
        let x;
        if(mode==='sailing') x = shoreX(z) - 60 - row*40 - ft*3.2*dirn;
        else x = shoreX(z) - 900 + row*30 + ft*7.5;
        if(x < -2600 || x > shoreX(z)+40) continue;
        const y = 0.35 + Math.sin(t*1.2+i)*0.12;
        const ry = mode==='sailing' ? -Math.PI/2 : Math.PI/2;
        Q.setFromEuler(E.set(Math.sin(t*0.9+i)*0.03, ry + (mode==='sailing'?0.25:-0.2), Math.sin(t*1.1+i*2)*0.04));
        M.compose(V.set(x,y,z), Q, Sc.set(1,1,1));
        sailing.setMatrixAt(si++, M);
      }
    }
    sailing.count = Math.max(1,si);
    sailing.instanceMatrix.needsUpdate = true;
  };
  return camp;
}

// ---------- fire / smoke billboard system -----------------------------------
export function createFireSystem(scene, cap=240){
  const flameT = flameTex(), smokeT = smokeTex(), glowT = glowTex();
  const fGeo = new THREE.PlaneGeometry(1,1);
  const flames = new THREE.InstancedMesh(fGeo, new THREE.MeshBasicMaterial({
    map:flameT, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, fog:true }), cap);
  const smokes = new THREE.InstancedMesh(fGeo, new THREE.MeshBasicMaterial({
    map:smokeT, transparent:true, depthWrite:false, opacity:0.6, fog:true }), cap);
  const glows = new THREE.InstancedMesh(fGeo, new THREE.MeshBasicMaterial({
    map:glowT, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, fog:true }), cap);
  for(const im of [flames, smokes, glows]){
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled=false; im.renderOrder=5;
    for(let i=0;i<cap;i++) im.setMatrixAt(i, ZERO);
    scene.add(im);
  }
  const em = [];   // emitters: {x,y,z,s,lit}
  const puffs = [];
  const sys = { emitters: em, flames, smokes, glows,
    clear(){ em.length=0; puffs.length=0; },
    add(x,y,z,s=1, lit=false){ em.push({x,y,z,s,lit}); return em.length-1; },
    setLit(i, lit){ if(em[i]) em[i].lit = lit; },
    update(dt, t, camera, night){
      let fi=0, gi=0;
      for(let i=0;i<em.length;i++){
        const e = em[i];
        if(!e.lit) continue;
        const fl = 0.85+0.3*Math.sin(t*11+i*2.7)+0.15*Math.sin(t*23+i);
        Q.copy(camera.quaternion);
        M.compose(V.set(e.x, e.y+e.s*0.62*fl, e.z), Q, Sc.set(e.s*1.25*fl, e.s*1.5*fl, 1));
        flames.setMatrixAt(fi, M); flames.setColorAt(fi, new THREE.Color(1, 0.72+0.2*Math.sin(t*9+i), 0.35));
        fi++;
        M.compose(V.set(e.x, e.y+e.s*0.3, e.z), Q, Sc.set(e.s*3.4, e.s*3.4, 1));
        glows.setMatrixAt(gi++, M);
        // smoke puffs
        if(puffs.length < 110 && Math.random() < dt*1.1){
          puffs.push({x:e.x+(Math.random()-0.5)*e.s*0.5, y:e.y+e.s, z:e.z+(Math.random()-0.5)*e.s*0.5,
                      life:0, max:6+Math.random()*5, s:e.s*(1.2+Math.random()), vx:(Math.random()-0.5)*0.5, vz:(Math.random()-0.5)*0.5});
        }
      }
      flames.count=Math.max(1,fi); glows.count=Math.max(1,gi);
      if(flames.instanceColor) flames.instanceColor.needsUpdate = true;
      let pi=0;
      for(let k=puffs.length-1;k>=0;k--){
        const p=puffs[k]; p.life+=dt;
        if(p.life>p.max){ puffs.splice(k,1); continue; }
        p.y += dt*1.6; p.x += p.vx*dt + Math.sin(t*0.7+p.y*0.2)*dt*0.4; p.z += p.vz*dt;
        const f=p.life/p.max;
        Q.copy(camera.quaternion);
        M.compose(V.set(p.x,p.y,p.z), Q, Sc.set(p.s*(1+f*3.2), p.s*(1+f*3.2), 1));
        smokes.setMatrixAt(pi, M);
        smokes.setColorAt(pi, new THREE.Color().setScalar(0.16+0.30*(1-f)));
        pi++;
        if(pi>=cap) break;
      }
      smokes.count=Math.max(1,pi);
      if(smokes.instanceColor) smokes.instanceColor.needsUpdate = true;
      flames.instanceMatrix.needsUpdate = smokes.instanceMatrix.needsUpdate = glows.instanceMatrix.needsUpdate = true;
    }
  };
  return sys;
}
