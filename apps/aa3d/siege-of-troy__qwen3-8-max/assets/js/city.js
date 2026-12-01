// The citadel of Hisarlik (Troy VI fortifications, reused in VIIa) + lower town.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const _ni = g => g.index ? g.toNonIndexed() : g;
const mergeGeos = (list, groups) => mergeGeometries(list.map(_ni), groups);
import { CITADEL, GATE_EDGES, BREACH_EDGE, TOWER_VERTS, GREAT_TOWER, PLATEAU, edgeMid,
         heightAt, distToCitadel } from './geo.js';
import { tex, thatchTex } from './textures.js';
import { mulberry32, clamp, smoothstep } from './utils.js';

export const WALL_TOP = PLATEAU + 8.6;     // stone wall ~8.6 m high on the tell (battered faces)
export const WALK_Y   = WALL_TOP;

const stoneMat = () => new THREE.MeshLambertMaterial({
  map: tex('./assets/textures/stone_color.jpg', {srgb:true}),
  normalMap: tex('./assets/textures/stone_normal.jpg'),
  normalScale: new THREE.Vector2(0.9,0.9)
});

// sweep a cross-section profile [[offset,height],...] along a 2D path
function sweep(path, profile, closed, uvS=2.6){
  const n = path.length;
  const norms = [];
  const cx = path.reduce((s,p)=>s+p[0],0)/n, cz = path.reduce((s,p)=>s+p[1],0)/n;
  const edgeN = [];
  const m = closed ? n : n-1;
  for(let i=0;i<m;i++){
    const a=path[i], b=path[(i+1)%n];
    let dx=b[0]-a[0], dz=b[1]-a[1]; const L=Math.hypot(dx,dz); dx/=L; dz/=L;
    let nx=-dz, nz=dx;
    const mx=(a[0]+b[0])/2-cx, mz=(a[1]+b[1])/2-cz;
    if(nx*mx+nz*mz < 0){ nx=-nx; nz=-nz; }
    edgeN.push([nx,nz]);
  }
  for(let i=0;i<n;i++){
    if(closed){
      const a=edgeN[(i-1+n)%n], b=edgeN[i];
      let nx=a[0]+b[0], nz=a[1]+b[1]; const L=Math.hypot(nx,nz)||1; nx/=L; nz/=L;
      const dot=Math.max(0.45, nx*a[0]+nz*a[1]);
      norms.push([nx/dot, nz/dot]);
    } else {
      const a=edgeN[Math.max(0,i-1)], b=edgeN[Math.min(m-1,i)];
      let nx=a[0]+b[0], nz=a[1]+b[1]; const L=Math.hypot(nx,nz)||1;
      norms.push([nx/L, nz/L]);
    }
  }
  const P = profile.length;
  const pos=[], uvs=[], idx=[];
  let arc=0;
  const arcs=[0];
  for(let i=1;i<n;i++){ arcs.push(arcs[i-1]+Math.hypot(path[i][0]-path[i-1][0], path[i][1]-path[i-1][1])); }
  for(let i=0;i<n;i++){
    for(let k=0;k<P;k++){
      const o=profile[k][0], y=profile[k][1];
      pos.push(path[i][0]+norms[i][0]*o, y, path[i][1]+norms[i][1]*o);
      uvs.push(arcs[i]/uvS, y/uvS);
    }
  }
  const rows = closed ? n : n-1;
  for(let i=0;i<rows;i++){
    const i2=(i+1)%n;
    for(let k=0;k<P-1;k++){
      const a=i*P+k, b=i*P+k+1, c=i2*P+k, d=i2*P+k+1;
      idx.push(a,c,b, b,c,d);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs,2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function box(w,h,d,x,y,z,ry=0){
  const g=new THREE.BoxGeometry(w,h,d);
  const m=new THREE.Matrix4().compose(new THREE.Vector3(x,y,z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0,ry,0)), new THREE.Vector3(1,1,1));
  g.applyMatrix4(m);
  // simple box UVs in metres
  return g;
}

export function buildCity(scene){
  const mats = {
    stone: stoneMat(),
    plaster: new THREE.MeshLambertMaterial({ map: tex('./assets/textures/plaster_color.jpg',{srgb:true}), normalMap: tex('./assets/textures/plaster_normal.jpg') }),
    wood: new THREE.MeshLambertMaterial({ map: tex('./assets/textures/wood_color.jpg',{srgb:true}), normalMap: tex('./assets/textures/wood_normal.jpg') }),
    thatch: new THREE.MeshLambertMaterial({ map: thatchTex() }),
    dark: new THREE.MeshLambertMaterial({ color: 0x4a3a28 })
  };
  mats.plaster.color.setRGB(1.0,0.93,0.8);
  const city = new THREE.Group(); city.name='city'; scene.add(city);

  const n = CITADEL.length;
  const y0 = PLATEAU - 2.5, HT = WALL_TOP;
  const WALL_PROF = [[2.5,y0],[0.0,HT],[-3.2,HT],[-4.6,y0]];
  const PAR_PROF  = [[-0.1,HT],[0.75,HT],[0.75,HT+1.35],[-0.1,HT+1.35]];

  const gateEdges = Object.values(GATE_EDGES);
  const runs = [];
  // runs of intact wall between gate gaps
  const isGap = (e)=> gateEdges.includes(e) || e===BREACH_EDGE;
  let cur = null;
  for(let e=0; e<n; e++){
    if(isGap(e)){ if(cur && cur.length>1) runs.push(cur); cur=null; continue; }
    if(!cur) cur=[CITADEL[e]];
    cur.push(CITADEL[(e+1)%n]);
  }
  if(cur && cur.length>1){
    runs.push(cur);
  }
  // merge last with first when the loop wraps through a non-gap boundary
  if(runs.length>1 && !isGap(n-1)){
    const last=runs.pop(), first=runs.shift();
    runs.unshift(last.concat(first.slice(1)));
  }
  const wallGeos = runs.map(r=>sweep(r, WALL_PROF, false));
  const parGeos  = runs.map(r=>sweep(r, PAR_PROF, false));
  // breach variant: a jagged stub pair (intact edge hidden when the Horse is taken in)
  const breachEdgePts = [CITADEL[BREACH_EDGE], CITADEL[(BREACH_EDGE+1)%n]];
  const intactBreach = sweep(breachEdgePts, WALL_PROF, false);
  const intactBreachPar = sweep(breachEdgePts, PAR_PROF, false);

  // towers (square, battered, with a fighting platform — Troy VI bastions/towers)
  const towerGeos=[], towerTops=[];
  const rng = mulberry32(7);
  for(const vi of TOWER_VERTS){
    const v = CITADEL[vi];
    const cx0=0, cz0=0;
    let nx=v[0]-cx0, nz=v[1]-cz0; const L=Math.hypot(nx,nz); nx/=L; nz/=L;
    const great = vi===GREAT_TOWER;
    const s = great ? 6.5 : 4.8;
    const px = v[0]+nx*2.2, pz = v[1]+nz*2.2;
    const tx=-nz, tz=nx;
    const top = HT + (great?4.4:3.4);
    const loop = [
      [px+nx*s+tx*s, pz+nz*s+tz*s],
      [px+nx*s-tx*s, pz+nz*s-tz*s],
      [px-nx*s*0.7-tx*s, pz-nz*s*0.7-tz*s],
      [px-nx*s*0.7+tx*s, pz-nz*s*0.7+tz*s]
    ];
    towerGeos.push(sweep(loop, [[1.8,y0],[0.0,top],[-2.4,top],[-3.4,y0]], true));
    towerGeos.push(sweep(loop, [[-0.1,top],[0.7,top],[0.7,top+1.3],[-0.1,top+1.3]], true));
    towerGeos.push(box(s*2-1.0, 0.5, s*2-1.0, px, top-0.2, pz, Math.atan2(nx,nz)));
    towerTops.push({x:px, y:top+1.3, z:pz, s, great});
  }

  // gates: jambs + lintel + doors + outer ramp
  const gates = {};
  const gateGeos = [];
  const rampGeos = [];
  for(const [name, ei] of Object.entries(GATE_EDGES)){
    const [mx,mz,ang] = edgeMid(ei);
    const a=CITADEL[ei], b=CITADEL[(ei+1)%n];
    let dx=b[0]-a[0], dz=b[1]-a[1]; const gapLen=Math.hypot(dx,dz); dx/=gapLen; dz/=gapLen;
    let nx=-dz, nz=dx; if(nx*mx+nz*mz<0){ nx=-nx; nz=-nz; }
    const pw = 4.6;                                   // passage width
    const jl = (gapLen-pw)/2;
    const ry = Math.atan2(dx,dz);
    for(const sgn of [-1,1]){
      const off = sgn*(pw/2 + jl/2);
      gateGeos.push(box(jl, HT+1.4-y0, 7.0, mx+dx*off, (y0+HT+1.4)/2, mz+dz*off, ry));
    }
    gateGeos.push(box(pw, HT+1.4-(y0+6.6), 7.0, mx, (y0+6.6+HT+1.4)/2, mz, ry));
    // ramp out to the plain / up into the citadel
    const g0 = heightAt(mx+nx*8, mz+nz*8);
    const rampLen = (PLATEAU - g0)/Math.tan(0.30) ;
    rampGeos.push(box(6.0, 0.5, rampLen+10, mx+nx*(rampLen/2+3), (PLATEAU+g0)/2-0.2, mz+nz*(rampLen/2+3), Math.atan2(nx,nz)));
    rampGeos.push(box(5.0, 0.5, 26, mx-nx*10, PLATEAU-0.25, mz-nz*10, Math.atan2(nx,nz)));
    // doors
    const dg = new THREE.Group(); dg.position.set(mx,0,mz); dg.rotation.y = ry;
    const dmat = mats.wood;
    const dl = new THREE.Mesh(new THREE.BoxGeometry(pw/2, 4.2, 0.35), dmat);
    dl.geometry.translate(pw/4, 2.1, 0);
    dl.position.set(-pw/2, y0+2.5+0.0, 0);
    const dr = new THREE.Mesh(new THREE.BoxGeometry(pw/2, 4.2, 0.35), dmat);
    dr.geometry.translate(-pw/4, 2.1, 0);
    dr.position.set(pw/2, y0+2.5, 0);
    dl.castShadow = dr.castShadow = true;
    dg.add(dl, dr);
    city.add(dg);
    gates[name] = { group: dg, doors:[dl,dr], pos:new THREE.Vector3(mx, PLATEAU, mz),
                    out: new THREE.Vector3(nx,0,nz), dir: new THREE.Vector3(dx,0,dz), open:0, target:0 };
  }

  // breach rubble (epic: the wall opened to drag the Horse inside)
  const breachGroup = new THREE.Group();
  const rockGeo = new THREE.ConeGeometry(0.9, 1.5, 5);
  const rubble = new THREE.InstancedMesh(rockGeo, mats.stone, 90);
  const rr = mulberry32(31);
  const [bx0,bz0] = CITADEL[BREACH_EDGE], [bx1,bz1] = CITADEL[(BREACH_EDGE+1)%n];
  let bdx=bx1-bx0, bdz=bz1-bz0; const bL=Math.hypot(bdx,bdz); bdx/=bL; bdz/=bL;
  let bnx=-bdz, bnz=bdx; { const mx2=(bx0+bx1)/2, mz2=(bz0+bz1)/2; if(bnx*mx2+bnz*mz2<0){bnx=-bnx;bnz=-bnz;} }
  const M=new THREE.Matrix4(), Q=new THREE.Quaternion(), E=new THREE.Euler(), V=new THREE.Vector3(), Sc=new THREE.Vector3();
  for(let i=0;i<90;i++){
    const t = rr();
    const along = (t-0.5)*bL*0.95;
    const out = (rr()-0.5)*16 - 2;
    const x = (bx0+bx1)/2 + bdx*along + bnx*out;
    const z = (bz0+bz1)/2 + bdz*along + bnz*out;
    const y = PLATEAU - 1.5 + Math.max(0, 3.4*(1-Math.abs(t-0.5)*2.4)) * rr()*0.8 + rr()*0.6;
    Q.setFromEuler(E.set(rr()*3, rr()*3, rr()*3));
    const s = 0.6+rr()*1.5;
    M.compose(V.set(x,y,z), Q, Sc.set(s, s*0.8, s));
    rubble.setMatrixAt(i, M);
  }
  rubble.instanceMatrix.needsUpdate = true;
  rubble.castShadow = rubble.receiveShadow = true;
  breachGroup.add(rubble);
  city.add(breachGroup);

  const wallMesh = new THREE.Mesh(mergeGeos(wallGeos.concat(parGeos)), mats.stone);
  const towerMesh = new THREE.Mesh(mergeGeos(towerGeos), mats.stone);
  const gateMesh = new THREE.Mesh(mergeGeos(gateGeos), mats.stone);
  const rampMesh = new THREE.Mesh(mergeGeos(rampGeos), mats.stone);
  const breachIntact = new THREE.Mesh(mergeGeos([intactBreach, intactBreachPar]), mats.stone);
  for(const m of [wallMesh, towerMesh, gateMesh, rampMesh, breachIntact]){ m.castShadow=true; m.receiveShadow=true; city.add(m); }

  // merlons along wall walk & towers
  const merlonGeo = new THREE.BoxGeometry(1.0, 0.85, 0.55);
  const merlons = [];
  const pushMerlons = (path, y, closed)=>{
    let arc=0;
    const pts=[path[0]];
    for(let i=1;i<path.length;i++){ arc+=Math.hypot(path[i][0]-path[i-1][0], path[i][1]-path[i-1][1]); pts.push(path[i]); }
    let acc=0, seg=0, carry=0;
    for(let i=0;i<path.length-1;i++){
      const a=path[i], b=path[i+1];
      const L=Math.hypot(b[0]-a[0], b[1]-a[1]);
      let dx=(b[0]-a[0])/L, dz=(b[1]-a[1])/L;
      let nx=-dz, nz=dx; const mx=(a[0]+b[0])/2, mz=(a[1]+b[1])/2;
      if(nx*mx+nz*mz<0){nx=-nx;nz=-nz;}
      for(let d=2.4-carry; d<L; d+=2.4){
        const x=a[0]+dx*d+nx*0.32, z=a[1]+dz*d+nz*0.32;
        merlons.push([x,y,z, Math.atan2(dx,dz)]);
      }
      carry = (carry+L)%2.4;
    }
  };
  for(const r of runs) pushMerlons(r, HT+1.35, false);
  for(const t of towerTops){
    const s=t.s;
    const loop=[[t.x+s,t.z+s],[t.x-s,t.z+s],[t.x-s,t.z-s],[t.x+s,t.z-s],[t.x+s,t.z+s]];
    pushMerlons(loop, t.y, false);
  }
  const merlonMesh = new THREE.InstancedMesh(merlonGeo, mats.stone, merlons.length);
  merlons.forEach((m,i)=>{
    Q.setFromEuler(E.set(0,m[3],0));
    M.compose(V.set(m[0],m[1],m[2]), Q, Sc.set(1,1,1));
    merlonMesh.setMatrixAt(i,M);
  });
  merlonMesh.instanceMatrix.needsUpdate=true;
  merlonMesh.castShadow=true;
  city.add(merlonMesh);

  // ---- citadel interior: megarons, terraces, pithoi -------------------------
  const palaceGeos=[], roofGeos=[], woodGeos=[];
  // simpler explicit megaron builder
  function buildMegaron(x,z,w,d,ry, lift=0){
    const geos=[], roofs=[], woods=[];
    const cy=PLATEAU+lift, h=4.4, t=0.8;
    const tr = (g)=>{ g.applyMatrix4(new THREE.Matrix4().makeRotationY(ry)); g.applyMatrix4(new THREE.Matrix4().makeTranslation(x,cy,z)); return g; };
    geos.push(tr(box(w+1.4,1.0,d+1.4, 0,-0.3,0)));
    geos.push(tr(box(w,h,t, 0,h/2,-d/2+t/2)));                       // back wall
    geos.push(tr(box(t,h,d, -w/2+t/2,h/2,0)));                       // side walls
    geos.push(tr(box(t,h,d,  w/2-t/2,h/2,0)));
    geos.push(tr(box((w-4)/2-0.6, h, t, -(w/4+0.5+0.3)+0.0, h/2, d/2-t/2)));
    geos.push(tr(box((w-4)/2-0.6, h, t,  (w/4+0.5+0.3), h/2, d/2-t/2)));
    geos.push(tr(box(4.6, h-3.0, t, 0, h-((h-3.0)/2), d/2-t/2)));    // lintel over door
    for(const sx of [-1,1]) woods.push(tr(box(0.5,h,0.5, sx*(w/2-2.2), h/2, d/2+0.9))); // porch columns
    for(const sx of [-1,1]) for(const sz of [-1,1]) woods.push(tr(box(0.45,h,0.45, sx*(w/2-3.4), h/2, sz*(d/2-3.4))));
    woods.push(tr(box(w-2, 0.35, 0.5, 0, h+0.1, -d/2+0.4)));         // wall plates
    const rise = d*0.28;
    for(const sz of [-1,1]){
      const r = box(w+0.8, 0.3, Math.hypot(d/2+0.6, rise), 0, h+rise/2+0.15, sz*(d/4+0.15));
      r.applyMatrix4(new THREE.Matrix4().makeRotationX(sz*Math.atan2(rise, d/2+0.4)));
      roofs.push(tr(r));
    }
    roofs.push(tr(box(w+0.9, 0.35, 0.6, 0, h+rise+0.2, 0)));
    return {geos, roofs, woods, hearth: tr(box(2.2,0.3,2.2, 0,0.15,0))};
  }
  const mg1 = buildMegaron(16,-16, 24, 15, -0.35, 2.4);   // royal megaron on the upper terrace
  const mg2 = buildMegaron(-22, 4, 15, 10, 0.5, 0);
  const mg3 = buildMegaron(-2, 34, 12, 9, -0.2, 0);       // stone house (cf. House VI F)
  palaceGeos.push(...mg1.geos, ...mg2.geos, ...mg3.geos, mg1.hearth);
  roofGeos.push(...mg1.roofs, ...mg2.roofs, ...mg3.roofs);
  woodGeos.push(...mg1.woods, ...mg2.woods, ...mg3.woods);
  // terraces
  palaceGeos.push(sweep(CITADEL.map(p=>[p[0]*0.62,p[1]*0.62]), [[1.2,PLATEAU-0.4],[-0.6,PLATEAU+2.4],[-1.6,PLATEAU-0.4]], true, 2.2));
  const palaceMesh = new THREE.Mesh(mergeGeos(palaceGeos), mats.stone);
  const roofMesh = new THREE.Mesh(mergeGeos(roofGeos), mats.thatch);
  const woodMesh = new THREE.Mesh(mergeGeos(woodGeos), mats.wood);
  for(const m of [palaceMesh, roofMesh, woodMesh]){ m.castShadow=true; m.receiveShadow=true; city.add(m); }

  // pithoi (storage jars) along the palace court
  const jarPts=[]; for(let i=0;i<=8;i++){ const t=i/8; jarPts.push(new THREE.Vector2(0.55*Math.sin(t*2.6)+0.25, t*1.5)); }
  const jarGeo = new THREE.LatheGeometry(jarPts, 10);
  const jars = new THREE.InstancedMesh(jarGeo, mats.plaster, 26);
  const jr = mulberry32(91);
  for(let i=0;i<26;i++){
    const a = -0.6 + (i%13)*0.16, row = Math.floor(i/13);
    Q.setFromEuler(E.set(0, jr()*3, 0));
    M.compose(V.set(6+a*8+row*1.6, PLATEAU+2.4+0.7, -30+row*1.8+ (i%13)*0.35), Q, Sc.set(1,1,1));
    jars.setMatrixAt(i,M);
  }
  jars.instanceMatrix.needsUpdate=true; jars.castShadow=true; city.add(jars);

  // ---- lower town -----------------------------------------------------------
  const WP = 0xc9b692, RP = 0x8a7440, RP2 = 0x6d5a34;
  const pcol = (g,hex,mul=1)=>{ const c=new THREE.Color(hex); const n=g.attributes.position.count;
    const a=new Float32Array(n*3); for(let i=0;i<n;i++){a[i*3]=c.r*mul;a[i*3+1]=c.g*mul;a[i*3+2]=c.b*mul;}
    g.setAttribute('color', new THREE.BufferAttribute(a,3)); return g; };
  function houseGeo(gabled){
    const parts=[];
    const w=6+jr0()*4, d=5+jr0()*3, h=2.9+jr0()*0.8;
    parts.push(pcol(box(w,h,d, 0,h/2,0), WP, 0.9+jr0()*0.2));
    parts.push(pcol(box(w+0.5,0.35,d+0.5, 0,h+0.15,0), RP2));
    if(gabled){
      const rise=1.5;
      for(const sz of [-1,1]){
        const r=box(w+0.7,0.22,Math.hypot(d/2+0.4,rise), 0,h+rise/2+0.3, sz*(d/4));
        r.applyMatrix4(new THREE.Matrix4().makeRotationX(sz*Math.atan2(rise,d/2+0.3)));
        parts.push(pcol(r, RP));
      }
    } else {
      parts.push(pcol(box(w+0.4,0.5,0.3, 0,h+0.5, d/2+0.1), WP));
      parts.push(pcol(box(w+0.4,0.5,0.3, 0,h+0.5, -d/2-0.1), WP));
      parts.push(pcol(box(0.3,0.5,d+0.4, w/2+0.1, h+0.5, 0), WP));
      parts.push(pcol(box(0.3,0.5,d+0.4, -w/2-0.1, h+0.5, 0), WP));
    }
    return mergeGeos(parts);
  }
  const houseMat = new THREE.MeshLambertMaterial({vertexColors:true});
  const jr0 = mulberry32(5);
  const hA = houseGeo(false), hB = houseGeo(true);
  const spots=[];
  const tr = mulberry32(77);
  for(let i=0;i<900 && spots.length<250;i++){
    const a = -0.32*Math.PI + tr()*1.05*Math.PI, r = 118 + tr()*235;
    const x = Math.cos(a)*r*1.05, z = Math.sin(a)*r*0.95 + 30;
    if(distToCitadel(x,z) < 12) continue;
    const y = heightAt(x,z);
    if(y < 1.2 || y > 6.5) continue;
    if(Math.hypot(x+150, z+300) < 90) continue;       // keep the Scamander bank clear
    spots.push([x,y,z, Math.atan2(-x,-z)+ (tr()-0.5)*0.7]);
  }
  const mkHouses = (geo, filter)=>{
    const list = spots.filter(filter);
    const im = new THREE.InstancedMesh(geo, houseMat, list.length);
    list.forEach((s,i)=>{
      Q.setFromEuler(E.set(0,s[3],0));
      const sc = 0.85+((i*37)%10)/28;
      M.compose(V.set(s[0],s[1]-0.2,s[2]), Q, Sc.set(sc,sc,sc));
      im.setMatrixAt(i,M);
    });
    im.instanceMatrix.needsUpdate=true; im.castShadow=true; im.receiveShadow=true;
    city.add(im); return im;
  };
  const housesA = mkHouses(hA, (s,i)=> i%2===0);
  const housesB = mkHouses(hB, (s,i)=> i%2===1);

  // trees: cypress + olive on the plain and hillsides
  const cyp = mergeGeos([ new THREE.CylinderGeometry(0.14,0.2,1.6,5).translate(0,0.8,0),
                                new THREE.ConeGeometry(1.0,5.2,6).translate(0,4.0,0) ]);
  const oliv = mergeGeos([ new THREE.CylinderGeometry(0.18,0.3,1.4,5).translate(0,0.7,0),
                                 new THREE.SphereGeometry(1.7,6,4).translate(0,2.6,0) ]);
  const leafA = new THREE.MeshLambertMaterial({color:0x3f5a2a});
  const leafB = new THREE.MeshLambertMaterial({color:0x6a7442});
  const treeSpots=[];
  const tr2 = mulberry32(1234);
  for(let i=0;i<700 && treeSpots.length<280;i++){
    const x=-1400+tr2()*2600, z=-1600+tr2()*3200;
    if(distToCitadel(x,z) < 60) continue;
    const y=heightAt(x,z);
    if(y<1.0 || y>40) continue;
    const near = Math.hypot(x,z-30);
    if(near<360 && tr2()<0.75) continue;      // town & fields
    treeSpots.push([x,y,z, 0.7+tr2()*0.9, tr2()*3]);
  }
  const mkTrees=(geo,mat,filter)=>{
    const list=treeSpots.filter(filter);
    const im=new THREE.InstancedMesh(geo,mat,list.length);
    list.forEach((s,i)=>{ Q.setFromEuler(E.set(0,s[4],0)); M.compose(V.set(s[0],s[1]-0.2,s[2]),Q,Sc.set(s[3],s[3],s[3])); im.setMatrixAt(i,M); });
    im.instanceMatrix.needsUpdate=true; city.add(im); return im;
  };
  mkTrees(cyp, leafA, (s,i)=>i%2===0);
  mkTrees(oliv, leafB, (s,i)=>i%2===1);

  // wall-walk sample points for defenders & cameras
  const walkPts=[];
  for(const r of runs){
    for(let i=0;i<r.length-1;i++){
      const a=r[i], b=r[i+1];
      const L=Math.hypot(b[0]-a[0],b[1]-a[1]);
      let dx=(b[0]-a[0])/L, dz=(b[1]-a[1])/L;
      let nx=-dz, nz=dx; const mx=(a[0]+b[0])/2, mz=(a[1]+b[1])/2;
      if(nx*mx+nz*mz<0){nx=-nx;nz=-nz;}
      for(let d=2;d<L-1;d+=4.5){
        walkPts.push({x:a[0]+dx*d-nx*1.2, z:a[1]+dz*d-nz*1.2, y:WALK_Y+0.05,
                      nx, nz, ang:Math.atan2(dx,dz)});
      }
    }
  }

  return { city, gates, towerTops, walkPts, breachGroup, breachIntact, mats,
           wallMesh, towerMesh, housesA, housesB, WALK_Y,
           setBreach(open){ breachIntact.visible = !open; breachGroup.visible = open; } };
}
