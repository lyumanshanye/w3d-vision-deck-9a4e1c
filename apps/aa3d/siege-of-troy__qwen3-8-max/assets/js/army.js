// Late Bronze Age warriors: instanced, procedurally animated, vertex-coloured so that
// every part is a single draw call (the software renderer is draw-call bound).
// Achaean kit: boar's-tusk helmet, bronze greaves, ox-hide / round shield, long ash spear.
// Trojan kit: crested bronze helmet, round shield with boss, thrusting spear, composite bow.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const _ni = g => g.index ? g.toNonIndexed() : g;
const mergeGeos = (list, groups) => mergeGeometries(list.map(_ni), groups);
import { heightAt } from './geo.js';
import { mulberry32, clamp } from './utils.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
const V = new THREE.Vector3(), V2 = new THREE.Vector3(), Sc = new THREE.Vector3();
const ZERO = new THREE.Matrix4().set(0,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,1);

function paint(g, r, gg, b){
  const n = g.attributes.position.count;
  const arr = new Float32Array(n*3);
  for(let i=0;i<n;i++){ arr[i*3]=r; arr[i*3+1]=gg; arr[i*3+2]=b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr,3));
  return g;
}
const PC = (g, hex, mul=1)=>{ const c = new THREE.Color(hex); return paint(g, c.r*mul, c.g*mul, c.b*mul); };

export const MATS = {};
function initMats(){
  if(MATS.org) return MATS;
  MATS.org  = new THREE.MeshLambertMaterial({vertexColors:true});
  MATS.brz  = new THREE.MeshStandardMaterial({vertexColors:true, metalness:0.8, roughness:0.33});
  MATS.orgD = new THREE.MeshLambertMaterial({vertexColors:true, side:THREE.DoubleSide});
  return MATS;
}
function bx(w,h,d,x,y,z,rx=0,ry=0,rz=0){
  const g = new THREE.BoxGeometry(w,h,d);
  if(rx||ry||rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx,ry,rz)));
  g.translate(x,y,z); return g;
}
function cyl(rt,rb,h,x,y,z,seg=8,rx=0,rz=0){
  const g = new THREE.CylinderGeometry(rt,rb,h,seg);
  if(rx||rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx,0,rz)));
  g.translate(x,y,z); return g;
}
const SKIN=0xc08b60, CLOTH_G=0xd8cdb4, CLOTH_T=0x9c2f2a, BRONZE=0xc9922f, WOOD=0x6d4a26,
      HIDE=0x8a5a2c, CRESTG=0x8f1d18, CRESTT=0x232a35, TUSK=0xe8e0cc, DARK=0x33261a;

// ---- soldier part geometry (each part: one material, colours baked) ----------
function soldierParts(fac, kind){
  const greek = fac==='greek';
  const cloth = greek?CLOTH_G:CLOTH_T;
  const torso = mergeGeos([
    PC(bx(0.46,0.55,0.28, 0,0.30,0), cloth),
    PC(bx(0.54,0.16,0.32, 0,0.60,0), cloth, 0.9),
    PC(cyl(0.30,0.36,0.42, 0,-0.16,0, 8), cloth, 0.85),
    greek ? PC(bx(0.40,0.34,0.24, 0,0.42,0), BRONZE) : PC(bx(0.44,0.30,0.26, 0,0.40,0), HIDE)
  ]);
  const head = mergeGeos([
    PC(new THREE.SphereGeometry(0.135,7,5).translate(0,0.14,0), SKIN),
    greek ? PC(bx(0.30,0.05,0.24, 0,0.20,0), TUSK) : PC(bx(0.10,0.12,0.05, 0,0.12,0.13), BRONZE),
    greek ? PC(bx(0.26,0.05,0.22, 0,0.26,0), TUSK, 0.92) : PC(bx(0.06,0.05,0.16, 0,0.30,0.10), BRONZE),
    PC(bx(0.20,0.05,0.18, 0,0.32,0), greek?TUSK:BRONZE, 0.85),
    PC(bx(0.03,0.16,0.28, 0,0.44,0), greek?CRESTG:CRESTT)
  ]);
  const helm = mergeGeos([
    PC(new THREE.ConeGeometry(greek?0.165:0.16, greek?0.24:0.30, 7).translate(0, greek?0.30:0.32, 0), BRONZE),
    PC(bx(0.10,0.10,0.05, 0,0.12,0.13), BRONZE, 0.9)
  ]);
  const shield = greek
    ? PC(new THREE.SphereGeometry(0.42,8,6).scale(1,1.25,0.28).translate(0,-0.42,0.16), HIDE)
    : mergeGeos([ PC(cyl(0.36,0.36,0.06, 0,-0.45,0.14, 9, Math.PI/2), BRONZE),
                  PC(new THREE.SphereGeometry(0.10,6,4).translate(0,-0.45,0.20), BRONZE, 1.2) ]);
  const armL = mergeGeos([
    PC(bx(0.13,0.34,0.15, 0,-0.17,0), cloth),
    PC(bx(0.11,0.30,0.13, 0,-0.48,0.02), SKIN),
    ...(greek ? [ PC(bx(0.13,0.26,0.15, 0,-0.66,0.03), BRONZE) ] : []),
    shield
  ]);
  const weapon = kind==='bow'
    ? mergeGeos([ PC(new THREE.TorusGeometry(0.55,0.02,4,9,Math.PI*0.9).rotateZ(Math.PI*0.55).translate(0,-0.5,0.18), WOOD),
                  PC(cyl(0.008,0.008,1.0, 0,-0.5,0.18, 4, 0, Math.PI/2), TUSK, 0.8) ])
    : mergeGeos([ PC(cyl(0.022,0.028,2.7, 0,-0.35,0.10, 5), WOOD),
                  PC(new THREE.ConeGeometry(0.05,0.26,5).rotateX(Math.PI).translate(0,-1.78,0.10), BRONZE) ]);
  const armR = mergeGeos([
    PC(bx(0.13,0.34,0.15, 0,-0.17,0), cloth),
    PC(bx(0.11,0.30,0.13, 0,-0.48,0.02), SKIN),
    weapon
  ]);
  const leg = ()=> mergeGeos([
    PC(bx(0.17,0.5,0.2, 0,-0.25,0), cloth, 0.9),
    PC(bx(0.15,0.42,0.17, 0,-0.68,0.02), SKIN),
    greek ? PC(bx(0.16,0.34,0.18, 0,-0.62,0.05), BRONZE) : PC(bx(0.16,0.2,0.18, 0,-0.8,0.04), cloth, 0.7),
    PC(bx(0.15,0.09,0.28, 0,-0.9,0.08), DARK)
  ]);
  return { torso, head, helm, armL, armR, legL: leg(), legR: leg() };
}
const PIV = {
  torso:[0,0.85,0], head:[0,1.47,0], helm:[0,1.47,0], armL:[-0.31,1.38,0], armR:[0.31,1.38,0],
  legL:[-0.13,0.86,0], legR:[0.13,0.86,0]
};
const PARTS = ['torso','head','helm','armL','armR','legL','legR'];
const PART_MAT = { torso:'org', head:'org', helm:'brz', armL:'org', armR:'org', legL:'org', legR:'org' };

// ---- cheap static soldier (crowds, wall guards): one draw call ---------------
function staticSoldier(fac, pose){
  const greek = fac==='greek';
  const cloth = greek?CLOTH_G:CLOTH_T;
  const p = [];
  p.push(PC(bx(0.17,0.86,0.2, -0.13,0.43,0), cloth, 0.9), PC(bx(0.17,0.86,0.2, 0.13,0.43,0), cloth, 0.9));
  p.push(PC(bx(0.46,0.62,0.28, 0,1.16,0), cloth), PC(cyl(0.30,0.36,0.42, 0,0.69,0, 8), cloth, 0.85),
         PC(bx(0.54,0.16,0.32, 0,1.45,0), cloth, 0.95));
  p.push(PC(new THREE.SphereGeometry(0.135,7,5).translate(0,1.61,0), SKIN));
  p.push(PC(new THREE.ConeGeometry(greek?0.165:0.16, greek?0.24:0.30, 7).translate(0, greek?1.77:1.79, 0), BRONZE));
  p.push(PC(bx(0.03,0.16,0.26, 0,1.92,0), greek?CRESTG:CRESTT));
  const sh = greek ? (y,z)=>PC(new THREE.SphereGeometry(0.40,8,6).scale(1,1.2,0.26).translate(-0.42,y,z), HIDE)
                   : (y,z)=>PC(cyl(0.34,0.34,0.06, -0.42,y,z, 9, Math.PI/2), BRONZE);
  if(pose==='arch'){
    p.push(PC(new THREE.TorusGeometry(0.5,0.02,4,9,Math.PI*0.9).rotateZ(Math.PI*0.55).translate(-0.34,1.30,0.28), WOOD));
    p.push(PC(bx(0.12,0.6,0.14, -0.30,1.30,0.10, 0,0,-1.25), cloth), PC(bx(0.12,0.6,0.14, 0.30,1.30,0.05, 0,0,1.15), cloth));
    p.push(sh(1.05,0.20));
  } else if(pose==='cheer'){
    p.push(PC(bx(0.12,0.66,0.14, -0.34,1.66,0, 0,0,0.35), cloth), PC(bx(0.12,0.66,0.14, 0.34,1.66,0, 0,0,-0.35), cloth));
    p.push(sh(1.85,0.10));
  } else {
    p.push(PC(bx(0.12,0.62,0.14, -0.32,1.16,0.06, 0.25), cloth), PC(bx(0.12,0.62,0.14, 0.32,1.20,0.10, -0.2), cloth));
    p.push(sh(1.02,0.22));
    p.push(PC(cyl(0.022,0.028,2.6, 0.36,1.35,0.10, 5, 0.18), WOOD),
           PC(new THREE.ConeGeometry(0.05,0.24,5).rotateX(Math.PI).translate(0.13,0.16,0.02), BRONZE));
  }
  return mergeGeos(p);
}

export function createArmy(scene){
  initMats();
  const A = { soldiers:[], units:[], chariots:[], arrows:[], clashes:[], kitN:{}, staticN:{},
              meshes:{}, arrowMesh:null, time:0 };
  const kits = {}, statics = {};
  function kit(fac, kind){
    const key = fac+':'+kind;
    if(kits[key]) return kits[key];
    const P = soldierParts(fac, kind);
    const meshes = {};
    for(const pn of PARTS){
      const im = new THREE.InstancedMesh(P[pn], MATS[PART_MAT[pn]], 258);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.castShadow = false; im.frustumCulled = false; im.count = 0;
      for(let i=0;i<258;i++) im.setMatrixAt(i, ZERO);
      scene.add(im); meshes[pn] = im;
    }
    // per-instance cloth tint (multiplies the baked vertex colours)
    const rng = mulberry32(fac==='greek'?55:66);
    const pal = fac==='greek'
      ? [new THREE.Color(1,1,1), new THREE.Color(0.80,0.42,0.34), new THREE.Color(0.85,0.72,0.42), new THREE.Color(0.92,0.88,0.78)]
      : [new THREE.Color(1,1,1), new THREE.Color(0.72,0.40,0.36), new THREE.Color(0.45,0.52,0.78), new THREE.Color(0.82,0.70,0.48)];
    for(const pn of ['torso','armL','armR','legL','legR']){
      for(let i=0;i<258;i++) meshes[pn].setColorAt(i, pal[(rng()*pal.length)|0]);
      meshes[pn].instanceColor.needsUpdate = true;
    }
    kits[key] = meshes; return meshes;
  }
  function staticKit(fac, pose){
    const key = fac+':'+pose;
    if(statics[key]) return statics[key];
    const im = new THREE.InstancedMesh(staticSoldier(fac, pose), MATS.org, 240);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.castShadow = false; im.frustumCulled = false; im.count = 0;
    for(let i=0;i<240;i++) im.setMatrixAt(i, ZERO);
    scene.add(im); statics[key] = im;
    const rng2 = mulberry32(fac==='greek'?77:88);
    const pal2 = fac==='greek'
      ? [new THREE.Color(1,1,1), new THREE.Color(0.80,0.42,0.34), new THREE.Color(0.85,0.72,0.42)]
      : [new THREE.Color(1,1,1), new THREE.Color(0.72,0.40,0.36), new THREE.Color(0.45,0.52,0.78)];
    for(let i=0;i<240;i++) im.setColorAt(i, pal2[(rng2()*pal2.length)|0]);
    im.instanceColor.needsUpdate = true;
    return im;
  }
  A.kits = kits; A.statics = statics;
  // fake contact shadows: one instanced disc draw for every warrior
  const discGeo = new THREE.CircleGeometry(0.5, 10);
  discGeo.rotateX(-Math.PI/2);
  const discMat = new THREE.MeshBasicMaterial({color:0x14100a, transparent:true, opacity:0.38, depthWrite:false});
  const discs = new THREE.InstancedMesh(discGeo, discMat, 760);
  discs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  discs.frustumCulled=false; discs.count=0; discs.renderOrder=2;
  for(let i=0;i<760;i++) discs.setMatrixAt(i, ZERO);
  scene.add(discs); A.discs = discs;
  // unit banners: read formations at a distance
  const banGeo = {};
  for(const fac of ['greek','trojan']){
    const col = fac==='greek' ? 0x9e2b22 : 0x27406b;
    banGeo[fac] = mergeGeos([ PC(cyl(0.035,0.045,4.6, 0,2.3,0, 5), WOOD),
                              PC(new THREE.PlaneGeometry(1.0,1.3).translate(0.5,3.9,0), col),
                              PC(new THREE.PlaneGeometry(1.0,1.3).translate(0.5,3.9,0).rotateY(Math.PI), col) ]);
  }
  const banners = {};
  for(const fac of ['greek','trojan']){
    const im = new THREE.InstancedMesh(banGeo[fac], MATS.orgD, 26);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled=false; im.count=0; im.castShadow=false;
    for(let i=0;i<26;i++) im.setMatrixAt(i, ZERO);
    scene.add(im); banners[fac]=im;
  }
  A.banners = banners; A.bannerN = {greek:0, trojan:0};

  // arrows
  const arrowGeo = mergeGeos([ PC(cyl(0.012,0.012,0.8,0,0,0,4), WOOD), PC(new THREE.ConeGeometry(0.03,0.12,5).translate(0,0.45,0), 0x8a8a8a) ]);
  const arrowMesh = new THREE.InstancedMesh(arrowGeo, MATS.org, 260);
  arrowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  arrowMesh.frustumCulled = false; arrowMesh.count = 0;
  for(let i=0;i<260;i++) arrowMesh.setMatrixAt(i, ZERO);
  scene.add(arrowMesh); A.arrowMesh = arrowMesh;

  function addUnit(cfg){
    const { fac, kind='spear', count=10, form='phalanx', spacing=1.0, x=0, z=0, face=0, y=null } = cfg;
    const unit = { fac, kind, form, static: !!cfg.static, pose: cfg.pose || (kind==='bow'?'arch':'stand'),
                   soldiers:[], pos:new THREE.Vector3(x, y??heightAt(x,z), z),
                   face, y, route:null, move:0, order:'hold', speed: cfg.speed??1.7, name:cfg.name||'' };
    if(!unit.static) kit(fac, kind); else staticKit(fac, unit.pose);
    const rng = mulberry32((cfg.seed||1)*7919);
    for(let i=0;i<count;i++){
      let ox=0, oz=0;
      if(form==='phalanx'){ const cols=cfg.cols||Math.ceil(Math.sqrt(count*2)); const r=(i/cols)|0, c=i%cols;
        ox=(c-(cols-1)/2)*spacing; oz=r*spacing*1.15; }
      else if(form==='line'){ ox=(i-(count-1)/2)*spacing; }
      else if(form==='wall'){ ox=(i-(count-1)/2)*spacing; oz=(i%2)*0.9; }
      else { const a=rng()*Math.PI*2, r=Math.sqrt(rng())*(cfg.radius||8); ox=Math.cos(a)*r; oz=Math.sin(a)*r; }
      const kk = fac+':'+kind;
      let ii = 0, si = -1;
      if(unit.static){ const sk = fac+':'+unit.pose; A.staticN[sk]=(A.staticN[sk]||0); si = A.staticN[sk];
        if(si>=240) continue; A.staticN[sk] = si+1; statics[sk].count = si+1; }
      else { A.kitN[kk]=(A.kitN[kk]||0); ii = A.kitN[kk]; if(ii>=258) continue; A.kitN[kk]=ii+1;
        for(const pn of PARTS) kits[kk][pn].count = ii+1; }
      const s = { fac, kind, unit, i: ii, si, ui:i, gi:A.soldiers.length, off:new THREE.Vector3(ox,0,oz), pos:new THREE.Vector3(),
                  face: face+(rng()-0.5)*0.3, st:'idle', dead:false, hidden:cfg.hidden||false,
                  deadT:0, ph: rng()*10, mv:0, tgt:new THREE.Vector3() };
      unit.soldiers.push(s); A.soldiers.push(s);
    }
    if((form==='phalanx'||form==='line') && count>=8 && A.bannerN[fac] < 26){
      unit.banner = A.bannerN[fac]++;
    }
    A.units.push(unit);
    return unit;
  }
  function setRoute(unit, kf){ unit.route = kf; }
  function setFixed(unit, list){ unit.fixed = list; }
  function unitAt(unit, t, out){
    const r = unit.route;
    if(!r || r.length===0) return out.copy(unit.pos);
    if(t <= r[0].t) { out.copy(r[0]); return out; }
    for(let i=0;i<r.length-1;i++){
      if(t >= r[i].t && t <= r[i+1].t){
        const f = (t-r[i].t)/Math.max(0.001, r[i+1].t-r[i].t);
        const e = f*f*(3-2*f);
        out.set(THREE.MathUtils.lerp(r[i].x, r[i+1].x, e), 0, THREE.MathUtils.lerp(r[i].z, r[i+1].z, e));
        out.face = r[i].face!==undefined && r[i+1].face!==undefined ? THREE.MathUtils.lerp(r[i].face, r[i+1].face, e) : (r[i+1].face ?? unit.face);
        return out;
      }
    }
    const L = r[r.length-1]; out.set(L.x,0,L.z); out.face = L.face ?? unit.face; return out;
  }

  // ---------------- chariots (vertex coloured, 5 draws) ----------------
  function buildChariotGeos(){
    const cab = mergeGeos([
      PC(bx(1.15,0.10,0.75, 0,0.95,0), 0x7a4f24), PC(bx(1.15,0.75,0.08, 0,1.35,-0.34), 0x8a5a2c),
      PC(bx(0.08,0.75,0.7, -0.55,1.35,0), 0x7a4f24), PC(bx(0.08,0.75,0.7, 0.55,1.35,0), 0x7a4f24),
      PC(bx(1.15,0.16,0.10, 0,1.72,-0.34), BRONZE) ]);
    const wheel = mergeGeos([
      PC(new THREE.TorusGeometry(0.52,0.05,5,12), 0x5c3d1c), PC(bx(0.05,1.0,0.07, 0,0,0), 0x5c3d1c),
      PC(bx(0.07,0.05,1.0, 0,0,0), 0x5c3d1c), PC(cyl(0.09,0.09,0.16,0,0,0,6,0,Math.PI/2), BRONZE) ]);
    wheel.rotateY(Math.PI/2);
    const pole = mergeGeos([ PC(cyl(0.05,0.06,2.6, 0,0.9,-1.6, 6, Math.PI/2), 0x6d4a26), PC(bx(1.5,0.07,0.07, 0,0.95,-2.85), 0x6d4a26) ]);
    const hbody = mergeGeos([
      PC(bx(0.46,0.5,1.35, 0,1.35,0), 0x5a4632), PC(bx(0.3,0.62,0.3, 0,1.72,-0.78, 0.5), 0x5a4632),
      PC(bx(0.2,0.24,0.5, 0,1.98,-1.02, 0.35), 0x4a3826), PC(bx(0.16,0.16,0.5, 0,1.42,0.78, -0.4), 0x3a2c1c) ]);
    const hleg = mergeGeos([ PC(bx(0.11,0.72,0.13, 0,-0.36,0), 0x4a3826), PC(bx(0.09,0.66,0.11, 0,-1.0,0.03), 0x4a3826) ]);
    return {cab, wheel, pole, hbody, hleg};
  }
  const CG = buildChariotGeos();
  const CHCAP = 18;
  const chMesh = {};
  for(const k of ['cab','wheel','pole','hbody','hleg']){
    const cap = CHCAP * (k==='wheel'?2 : k==='hbody'?2 : k==='hleg'?8 : 1);
    const im = new THREE.InstancedMesh(CG[k], MATS.org, cap);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.castShadow = false; im.frustumCulled = false; im.count = 0;
    for(let i=0;i<cap;i++) im.setMatrixAt(i, ZERO);
    scene.add(im); chMesh[k]=im;
  }
  A.chMesh = chMesh;
  function addChariot(cfg){
    const ch = { fac:cfg.fac, pos:new THREE.Vector3(cfg.x,0,cfg.z), face:cfg.face||0, speed:0,
                 wheel:0, route:cfg.route||null, active:true, legPh: Math.random()*6, idx:A.chariots.length };
    A.chariots.push(ch);
    return ch;
  }

  function volley(from, to, n, speed=42){
    if(!to || !from) return;
    const alive = to.soldiers.filter(s=>!s.dead && !s.hidden);
    if(!alive.length) return;
    const shooters = from.soldiers.filter(s=>!s.dead && !s.hidden);
    for(let k=0;k<n && shooters.length;k++){
      const s = shooters[(Math.random()*shooters.length)|0];
      const t0 = alive[(Math.random()*alive.length)|0];
      const p0 = s.pos.clone().add(new THREE.Vector3(0,1.5,0));
      const p1 = t0.pos.clone().add(new THREE.Vector3((Math.random()-0.5)*2.4, 0.4+Math.random()*1.2, (Math.random()-0.5)*2.4));
      const d = p0.distanceTo(p1);
      const dur = clamp(d/speed, 0.5, 4.0);
      A.arrows.push({p0, p1, t:0, dur, apex: 3 + d*0.12, unit:to, lethal: Math.random()<0.16});
    }
    if(A.arrows.length>240) A.arrows.splice(0, A.arrows.length-240);
  }
  function clash(a, b, rate){ A.clashes.push({a, b, rate, acc:0}); }
  function kill(s){ if(s.dead) return; s.dead = true; s.deadT = 0; s.st='dead'; }

  const slot = new THREE.Vector3();
  function update(dt, t){
    A.time = t;
    for(const u of A.units){
      if(u.route){
        const p = unitAt(u, t, V2);
        const dx = p.x-u.pos.x, dz = p.z-u.pos.z;
        const d = Math.hypot(dx,dz);
        u.move = clamp(d/(dt*u.speed+0.0001), 0, 1.6);
        u.pos.x = p.x; u.pos.z = p.z;
        if(p.face!==undefined) u.face = p.face;
        u.pos.y = u.y ?? heightAt(u.pos.x, u.pos.z);
      } else u.move = 0;
    }
    for(const c of A.clashes){
      c.acc += dt*c.rate;
      while(c.acc > 1){
        c.acc -= 1;
        const pool = (Math.random()<0.5?c.a:c.b).soldiers.filter(s=>!s.dead && !s.hidden);
        if(pool.length) kill(pool[(Math.random()*pool.length)|0]);
      }
    }
    for(const s of A.soldiers){
      if(s.dead){ s.deadT += dt; continue; }
      if(s.hidden) continue;
      const u = s.unit;
      if(u.fixed){
        const f = u.fixed[s.ui % u.fixed.length];
        slot.set(f.x, f.y, f.z); s.tgtFace = f.face;
      } else {
        const cf = Math.cos(u.face), sf = Math.sin(u.face);
        slot.set(u.pos.x + s.off.x*cf + s.off.z*sf, 0, u.pos.z - s.off.x*sf + s.off.z*cf);
        slot.y = u.y ?? heightAt(slot.x, slot.z);
      }
      s.tgt.copy(slot);
      const dx = slot.x-s.pos.x, dz = slot.z-s.pos.z;
      const d = Math.hypot(dx,dz);
      if(s.pos.x===0 && s.pos.z===0 && s.pos.y===0){ s.pos.copy(slot); s.face=u.face; }
      else if(d > 0.12){
        const sp = u.speed * (u.move>0.6?1.6:1.0);
        const step = Math.min(d, sp*dt);
        s.pos.x += dx/d*step; s.pos.z += dz/d*step;
        s.mv = clamp(step/(dt*1.7+1e-6), 0, 1.8);
        s.face = Math.atan2(dx, dz);
      } else {
        s.mv *= 0.9;
        if(s.tgtFace!==undefined){
          let df = s.tgtFace - s.face;
          while(df>Math.PI) df-=Math.PI*2; while(df<-Math.PI) df+=Math.PI*2;
          s.face += df*Math.min(1, dt*4);
        }
      }
      s.pos.y = slot.y;
    }
    writeSoldiers();
    writeBanners();
    writeChariots(dt, t);
    writeArrows(dt);
  }

  function pose(s, t){
    const mv = s.mv, ph = t*7.2 + s.ph;
    const sw = Math.sin(ph), sw2 = Math.sin(ph+Math.PI);
    let torso=0, head=0, aL=0, aR=0, lL=0, lR=0, dy=0;
    switch(s.st){
      case 'march':
        lL = sw*0.62*mv; lR = sw2*0.62*mv;
        aL = -0.85 + sw2*0.12*mv; aR = -1.35 + sw*0.10*mv;
        dy = Math.abs(Math.cos(ph))*0.05*mv; torso = 0.06*mv;
        break;
      case 'fight': {
        const f = Math.sin(t*5.1+s.ph);
        aR = -1.55 + f*0.55; aL = -1.15 - f*0.15;
        torso = 0.16*f; lL = 0.35; lR = -0.35;
        break; }
      case 'shoot': {
        const c = (t*0.45 + s.ph*0.13)%1;
        const draw = c<0.55 ? c/0.55 : 1-(c-0.55)/0.45;
        aR = -1.5 + draw*0.85; aL = -1.55; torso = -0.05;
        break; }
      case 'cheer':
        aL = -2.7 + Math.sin(t*6+s.ph)*0.25; aR = -2.7 + Math.cos(t*5+s.ph)*0.25;
        dy = Math.abs(Math.sin(t*3+s.ph))*0.08;
        break;
      case 'pull':
        torso = 0.5; aL = -1.5+Math.sin(ph)*0.12; aR = -1.5+Math.sin(ph+2)*0.12;
        lL = sw*0.5*mv; lR = sw2*0.5*mv;
        break;
      case 'ride':
        lL = 1.15; lR = 1.15; aL = -1.25; aR = -1.0 + Math.sin(t*2+s.ph)*0.06; torso=0.1;
        break;
      default:
        aL = -0.5 + Math.sin(t*1.3+s.ph)*0.05; aR = -1.3 + Math.sin(t*1.1+s.ph)*0.05;
        lL = 0.03*Math.sin(t*1.2+s.ph); lR = -lL;
    }
    return [torso, head, aL, aR, lL, lR, dy];
  }

  const _b = new THREE.Matrix4(), _t = new THREE.Matrix4(), _r = new THREE.Matrix4(), _m = new THREE.Matrix4();
  let sunXZ = {x:0.4, z:0.3};
  A.setSunDir = (x,z)=>{ sunXZ.x=x; sunXZ.z=z; };
  function writeSoldiers(){
    const t = A.time;
    for(const s of A.soldiers){
      if(s.unit.static){
        const im = statics[s.fac+':'+s.unit.pose];
        if(!im) continue;
        if(s.hidden){ im.setMatrixAt(s.si, ZERO); continue; }
        if(s.dead){
          Q.setFromEuler(E.set(0, s.face, 1.52));
          M.compose(V.set(s.pos.x, s.pos.y+0.2, s.pos.z), Q, Sc.set(1,1,1));
        } else {
          const bob = (s.st==='cheer') ? Math.abs(Math.sin(t*3+s.ph))*0.12 : Math.sin(t*1.4+s.ph)*0.02;
          Q.setFromEuler(E.set(0, s.face + (s.st==='fight'?Math.sin(t*4+s.ph)*0.2:0), 0));
          M.compose(V.set(s.pos.x, s.pos.y+bob, s.pos.z), Q, Sc.set(1,1,1));
        }
        im.setMatrixAt(s.si, M);
        continue;
      }
      const k = A.kits[s.fac+':'+s.kind];
      if(!k) continue;
      if(s.hidden){ for(const pn of PARTS) k[pn].setMatrixAt(s.i, ZERO); continue; }
      let P, dy=0, deadZ=0, yaw=0;
      if(s.dead){ P=[0,0,0,0,0,0]; deadZ=1.52; dy=0.22; yaw=Math.sin(s.ph*13)*0.7; }
      else { P = pose(s, t); dy = P[6]; }
      _b.makeRotationY(s.face+yaw); _b.setPosition(s.pos.x, s.pos.y+dy, s.pos.z);
      for(let kk=0;kk<PARTS.length;kk++){
        const pn = PARTS[kk], piv = PIV[pn];
        _t.makeTranslation(piv[0], piv[1], piv[2]);
        if(s.dead) _r.makeRotationFromEuler(E.set(0.15*Math.sin(s.ph), 0, deadZ));
        else _r.makeRotationX(P[kk]);
        _m.copy(_b).multiply(_t).multiply(_r);
        k[pn].setMatrixAt(s.i, _m);
      }
    }
    for(const key in kits) for(const pn of PARTS) kits[key][pn].instanceMatrix.needsUpdate = true;
    for(const key in statics) statics[key].instanceMatrix.needsUpdate = true;
    // contact shadows
    let di=0;
    for(const s of A.soldiers){
      if(s.hidden || s.gi>=760) continue;
      const sc = s.dead ? 1.5 : (s.unit.static? 0.85 : 0.8);
      const ox = s.dead ? 0 : -sunXZ.x*0.35, oz = s.dead ? 0 : -sunXZ.z*0.35;
      Q.setFromEuler(E.set(0, s.face, 0));
      M.compose(V.set(s.pos.x+ox, s.pos.y+0.04, s.pos.z+oz), Q, Sc.set(sc,1,sc*1.25));
      A.discs.setMatrixAt(di++, M);
    }
    A.discs.count = di;
    A.discs.instanceMatrix.needsUpdate = true;
  }

  function writeBanners(){
    const seen = {greek:0, trojan:0};
    for(const u of A.units){
      if(u.banner===undefined) continue;
      const alive = u.soldiers.some(s=>!s.dead && !s.hidden);
      const im = A.banners[u.fac];
      const idx = seen[u.fac]++;
      if(!alive || idx>=26){ if(idx<26) im.setMatrixAt(idx, ZERO); continue; }
      Q.setFromEuler(E.set(0, u.face, 0));
      M.compose(V.set(u.pos.x, u.pos.y, u.pos.z), Q, Sc.set(1,1,1));
      im.setMatrixAt(u.banner, M);
    }
    for(const fac of ['greek','trojan']){
      A.banners[fac].count = 26;
      for(let i=seen[fac];i<26;i++) A.banners[fac].setMatrixAt(i, ZERO);
      A.banners[fac].instanceMatrix.needsUpdate = true;
    }
  }
  function writeChariots(dt, t){
    const cm = chMesh;
    let wi=0, hi=0, li=0, ci=0, pi=0;
    for(const ch of A.chariots){
      if(ch.route){
        const p = unitAt(ch, t, V2);
        const dx=p.x-ch.pos.x, dz=p.z-ch.pos.z; const d=Math.hypot(dx,dz);
        ch.speed = d>0.2 ? Math.min(d/Math.max(dt,1e-4), 9) : 0;
        if(d>0.2) ch.face = Math.atan2(dx,dz);
        ch.pos.x=p.x; ch.pos.z=p.z;
      } else ch.speed = 0;
      ch.pos.y = heightAt(ch.pos.x, ch.pos.z);
      ch.wheel += ch.speed*dt/0.52;
      ch.legPh += dt*(3+ch.speed*1.5);
      const base = M.makeRotationY(ch.face).setPosition(ch.pos.x, ch.pos.y, ch.pos.z);
      const lm = new THREE.Matrix4();
      lm.makeTranslation(0,0,0.35); cm.cab.setMatrixAt(ci++, _m.copy(base).multiply(lm));
      lm.makeRotationX(ch.wheel);
      const wl = new THREE.Matrix4().makeTranslation(-0.62,0.52,0.35).multiply(lm);
      cm.wheel.setMatrixAt(wi++, _m.copy(base).multiply(wl));
      const wr = new THREE.Matrix4().makeTranslation(0.62,0.52,0.35).multiply(lm);
      cm.wheel.setMatrixAt(wi++, _m.copy(base).multiply(wr));
      cm.pole.setMatrixAt(pi++, base);
      for(const side of [-0.42, 0.42]){
        const bob = Math.sin(ch.legPh*2)*0.05*clamp(ch.speed/6,0,1);
        const hb = new THREE.Matrix4(); hb.makeTranslation(side, bob, -1.9);
        cm.hbody.setMatrixAt(hi++, _m.copy(base).multiply(hb));
        for(const lp of [[-0.16,-0.55],[0.16,-0.55],[-0.16,0.55],[0.16,0.55]]){
          const g = ch.speed>0.5 ? Math.sin(ch.legPh*2 + (lp[1]>0?Math.PI:0) + (lp[0]>0?0.6:0)) * 0.7*clamp(ch.speed/6,0.15,1) : 0;
          const ll = new THREE.Matrix4().makeTranslation(side+lp[0], 1.32+bob, -1.9+lp[1]);
          ll.multiply(new THREE.Matrix4().makeRotationX(g));
          cm.hleg.setMatrixAt(li++, _m.copy(base).multiply(ll));
        }
      }
    }
    cm.cab.count=Math.max(0,ci); cm.wheel.count=Math.max(0,wi); cm.pole.count=Math.max(0,pi);
    cm.hbody.count=Math.max(0,hi); cm.hleg.count=Math.max(0,li);
    for(const k in cm) cm[k].instanceMatrix.needsUpdate = true;
  }

  function writeArrows(dt){
    const im = arrowMesh;
    let i=0;
    for(let k=A.arrows.length-1;k>=0;k--){
      const a = A.arrows[k];
      a.t += dt;
      const f = a.t/a.dur;
      if(f>=1){
        if(a.lethal){
          const pool = a.unit.soldiers.filter(s=>!s.dead && !s.hidden);
          if(pool.length && Math.random()<0.5) kill(pool[(Math.random()*pool.length)|0]);
        }
        A.arrows.splice(k,1); continue;
      }
      const x = THREE.MathUtils.lerp(a.p0.x, a.p1.x, f);
      const z = THREE.MathUtils.lerp(a.p0.z, a.p1.z, f);
      const y = THREE.MathUtils.lerp(a.p0.y, a.p1.y, f) + Math.sin(f*Math.PI)*a.apex;
      const nx = (a.p1.x-a.p0.x), nz=(a.p1.z-a.p0.z);
      const ny = (a.p1.y-a.p0.y) + Math.PI*a.apex*Math.cos(f*Math.PI);
      const L = Math.hypot(nx,ny,nz)||1;
      V2.set(nx/L, ny/L, nz/L);
      Q.setFromUnitVectors(new THREE.Vector3(0,1,0), V2);
      M.compose(V.set(x,y,z), Q, Sc.set(1,1,1));
      if(i<260) im.setMatrixAt(i++, M);
    }
    im.count = i;
    im.instanceMatrix.needsUpdate = true;
  }

  function counts(){
    let g=0, tr=0;
    for(const s of A.soldiers){ if(s.dead) continue; if(s.fac==='greek') g++; else tr++; }
    return {greek:g, trojan:tr};
  }

  A.reset = ()=>{
    A.soldiers.length=0; A.units.length=0; A.kitN={}; A.staticN={};
    A.chariots.length=0; A.arrows.length=0; A.clashes.length=0;
    for(const key in kits) for(const pn of PARTS){ const im=kits[key][pn];
      for(let i=0;i<im.count;i++) im.setMatrixAt(i, ZERO); im.count=0; im.instanceMatrix.needsUpdate=true; }
    for(const key in statics){ const im=statics[key];
      for(let i=0;i<im.count;i++) im.setMatrixAt(i, ZERO); im.count=0; im.instanceMatrix.needsUpdate=true; }
    for(const k in chMesh){ const im=chMesh[k]; for(let i=0;i<im.count;i++) im.setMatrixAt(i, ZERO); im.count=0; im.instanceMatrix.needsUpdate=true; }
    A.bannerN = {greek:0, trojan:0};
    for(const fac of ['greek','trojan']){ const im=A.banners[fac]; for(let i=0;i<26;i++) im.setMatrixAt(i, ZERO); im.instanceMatrix.needsUpdate=true; }
    for(let i=0;i<arrowMesh.count;i++) arrowMesh.setMatrixAt(i, ZERO);
    arrowMesh.count=0; arrowMesh.instanceMatrix.needsUpdate = true;
    for(let i=0;i<discs.count;i++) discs.setMatrixAt(i, ZERO);
    discs.count=0; discs.instanceMatrix.needsUpdate = true;
  };
  A.setOrder = (unit, st)=>{ for(const s of unit.soldiers) if(!s.dead) s.st = st; };
  A.addUnit = addUnit; A.setRoute = setRoute; A.setFixed = setFixed;
  A.addChariot = addChariot; A.volley = volley; A.clash = clash; A.kill = kill;
  A.update = update; A.counts = counts; A.unitAt = unitAt;
  return A;
}
