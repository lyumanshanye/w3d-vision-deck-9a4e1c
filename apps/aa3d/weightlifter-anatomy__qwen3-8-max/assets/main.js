import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Rig } from './rig.js';
import { buildSkeleton, BONE_INFO } from './bones.js';
import { MuscleSystem } from './muscles.js';
import { MUSCLES, ROLE_COLOR } from './muscle-data.js';
import { buildOrgans, ORGAN_INFO } from './organs.js';
import { buildSkin } from './skin.js';
import { buildBarbell, loadBar, buildRack, buildBenchStation, buildPlatform, buildDumbbellRack } from './equipment.js';
import { Lifter, indexWork, ARM_REACH } from './motion.js';
import { EXERCISES, EX_ORDER } from './exercises.js';
import * as CORE from './core.js';

const clamp=(v,a,b)=>v<a?a:(v>b?b:v);
const lerp=(a,b,t)=>a+(b-a)*t;
const D2R=Math.PI/180;

// ------------------------------------------------------------------ renderer
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({canvas, antialias:false, alpha:false, powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, 1.35));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.setClearColor(0x000000,0);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xefe6d2, 7.5, 22);

const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 60);
camera.position.set(2.5,1.55,3.1);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping=true; controls.dampingFactor=0.075;
controls.minDistance=0.9; controls.maxDistance=9;
controls.maxPolarAngle=Math.PI*0.92;
controls.target.set(0,1.05,0);

// ------------------------------------------------------------------ lighting
const hemi=new THREE.HemisphereLight(0xfff6e6, 0x6b5a44, 1.15); scene.add(hemi);
const key=new THREE.DirectionalLight(0xfff2dd, 1.55); key.position.set(2.6,4.2,3.2); scene.add(key);
const fill=new THREE.DirectionalLight(0xdfe8ff, 0.55); fill.position.set(-3.4,2.0,1.6); scene.add(fill);
const rim=new THREE.DirectionalLight(0xffe6c0, 0.75); rim.position.set(-1.2,2.6,-3.6); scene.add(rim);
const amb=new THREE.AmbientLight(0xffffff,0.22); scene.add(amb);

// ------------------------------------------------------------------ materials
const texMuscle=CORE.makeMuscleTexture(), texBone=CORE.makeBoneTexture(), texSkin=CORE.makeSkinTexture();
const texRubber=CORE.makeRubberTexture(), texKnurl=CORE.makeKnurlTexture(), texFloor=CORE.makeFloorTexture();
const organTex=(c)=>CORE.makeOrganTexture(c);

const M = {
  supMerged:new THREE.MeshPhongMaterial({color:0xffffff, vertexColors:true, specular:0x55261f, shininess:14, map:texMuscle}),
  deepMerged:new THREE.MeshPhongMaterial({color:0xffffff, vertexColors:true, specular:0x44201c, shininess:10, map:texMuscle}),
  tendon:new THREE.MeshPhongMaterial({color:0xd8cbb2, specular:0x332a20, shininess:22}),
  tendon:new THREE.MeshPhongMaterial({color:0xd8cbb2, specular:0x332a20, shininess:22}),
  bone: new THREE.MeshPhongMaterial({color:0xf0e7d0, specular:0x6b6152, shininess:26, map:texBone}),
  skin: new THREE.MeshPhongMaterial({color:0xc98f6d, specular:0x3a2a22, shininess:14, map:texSkin}),
  eyeWhite:new THREE.MeshPhongMaterial({color:0xf2ece4,specular:0x999999,shininess:60}),
  eye:  new THREE.MeshPhongMaterial({color:0x4a6b52,specular:0xffffff,shininess:90}),
  hair: new THREE.MeshPhongMaterial({color:0x3b2a20,specular:0x221a14,shininess:8}),
  mouth:new THREE.MeshPhongMaterial({color:0x8c4a44,specular:0x221111,shininess:20}),
  cloth:new THREE.MeshPhongMaterial({color:0x2c3550,specular:0x111111,shininess:6}),
  clothDark:new THREE.MeshPhongMaterial({color:0x1b2136,specular:0x111111,shininess:6}),
  belt: new THREE.MeshPhongMaterial({color:0x5a3a22,specular:0x221108,shininess:18}),
  shoe: new THREE.MeshPhongMaterial({color:0xe8e2d6,specular:0x333333,shininess:26}),
  shoeSole:new THREE.MeshPhongMaterial({color:0x9e2b25,specular:0x221111,shininess:10}),
  shoeAccent:new THREE.MeshPhongMaterial({color:0x2b2b2b,specular:0x222222,shininess:14}),
  organ:new THREE.MeshPhongMaterial({color:0xa8505c,specular:0x442222,shininess:34,map:organTex('#a8505c')}),
  lung:new THREE.MeshPhongMaterial({color:0xd99aa2,specular:0x553333,shininess:26,transparent:true,opacity:0.96,map:organTex('#d99aa2')}),
  heart:new THREE.MeshPhongMaterial({color:0x8e2b32,specular:0x662222,shininess:40,map:organTex('#8e2b32')}),
  liver:new THREE.MeshPhongMaterial({color:0x7a3b30,specular:0x442211,shininess:44,map:organTex('#7a3b30')}),
  diaphragm:new THREE.MeshPhongMaterial({color:0xb06a5e,specular:0x442222,shininess:22,side:THREE.DoubleSide,map:organTex('#b06a5e')}),
  adrenal:new THREE.MeshPhongMaterial({color:0xd9a441,specular:0x443311,shininess:30}),
  brain:new THREE.MeshPhongMaterial({color:0xd9b7a8,specular:0x554444,shininess:30,map:organTex('#d9b7a8')}),
  chrome:new THREE.MeshStandardMaterial({color:0xcfd3d8,metalness:0.95,roughness:0.24}),
  knurl:new THREE.MeshStandardMaterial({color:0xb9bcc0,metalness:0.9,roughness:0.42,map:texKnurl}),
  steelDark:new THREE.MeshStandardMaterial({color:0x3b3f45,metalness:0.7,roughness:0.5}),
  plate:new THREE.MeshStandardMaterial({color:0x2a2c2e,metalness:0.15,roughness:0.82,map:texRubber}),
  rackSteel:new THREE.MeshStandardMaterial({color:0x24303c,metalness:0.6,roughness:0.55}),
  rubber:new THREE.MeshStandardMaterial({color:0x1c1d1e,metalness:0.05,roughness:0.95,map:texRubber}),
  wood:new THREE.MeshStandardMaterial({color:0xb08a5c,metalness:0.0,roughness:0.85}),
  pad:new THREE.MeshStandardMaterial({color:0x2a2f3a,metalness:0.05,roughness:0.9}),
  floor:new THREE.MeshStandardMaterial({color:0xd8ccb2,metalness:0.0,roughness:0.96,map:texFloor}),
};
const organMats={organ:M.organ,lung:M.lung,heart:M.heart,liver:M.liver,diaphragm:M.diaphragm,
  adrenal:M.adrenal,brain:M.brain,intestine:M.organ.clone(),colon:M.organ.clone(),
  stomach:M.organ.clone(),spleen:M.organ.clone(),kidney:M.organ.clone(),bladder:M.organ.clone(),
  trachea:M.organ.clone(),aorta:M.heart.clone()};
organMats.intestine.color.setHex(0xc07a72); organMats.colon.color.setHex(0xb08a6a);
organMats.stomach.color.setHex(0xc08a76); organMats.spleen.color.setHex(0x8a4550);
organMats.kidney.color.setHex(0x96503f); organMats.bladder.color.setHex(0xd8c07a);
organMats.trachea.color.setHex(0xd8cbb2);

// ------------------------------------------------------------------ build rig
const rig = new Rig();
scene.add(rig.root);

indexWork(MUSCLES);
const lifter = new Lifter(rig);

const boneMeshes = buildSkeleton(rig, M.bone);
const muscleSys = new MuscleSystem(rig, MUSCLES, {supMerged:M.supMerged, deepMerged:M.deepMerged});
scene.add(muscleSys.supGroup, muscleSys.deepGroup);
const organMeshes = buildOrgans(rig, organMats);
const skin = buildSkin(rig, M);
scene.add(skin.group);

// ------------------------------------------------------------------ equipment
const equip=new THREE.Group(); scene.add(equip);
const platform=buildPlatform(M); equip.add(platform);
const rack=buildRack(M); equip.add(rack);
const benchStation=buildBenchStation(M); equip.add(benchStation);
const dbRack=buildDumbbellRack(M); dbRack.position.set(-2.0,0,-0.6); dbRack.rotation.y=0.5; equip.add(dbRack);
const barbell=buildBarbell(M); scene.add(barbell);
// contact shadow
const shTex=CORE.makeShadowTexture();
const shadow=new THREE.Mesh(new THREE.PlaneGeometry(2.6,2.6),
  new THREE.MeshBasicMaterial({map:shTex,transparent:true,depthWrite:false,opacity:0.55}));
shadow.rotation.x=-Math.PI/2; shadow.position.y=0.004; shadow.renderOrder=-1; scene.add(shadow);
// backdrop cyclorama
{
  const g=new THREE.CylinderGeometry(11,11,12,32,1,true);
  const m=new THREE.MeshBasicMaterial({color:0xf2e9d6,side:THREE.BackSide,fog:false});
  const cyc=new THREE.Mesh(g,m); cyc.position.y=4.4; scene.add(cyc);
}

// ------------------------------------------------------------------ layers
const LAYERS={
  normal:      {label:'Surface (normal view)', skin:1.00, sup:0.00, deep:0.00, bone:0.00, organ:0.00, equip:1.0},
  superficial: {label:'Superficial muscles',   skin:0.00, sup:1.00, deep:0.00, bone:0.16, organ:0.00, equip:1.0},
  deep:        {label:'Deep muscles',          skin:0.05, sup:0.10, deep:1.00, bone:0.42, organ:0.00, equip:1.0},
  skeleton:    {label:'Skeleton',              skin:0.045,sup:0.00, deep:0.00, bone:1.00, organ:0.00, equip:1.0},
  organs:      {label:'Internal organs',       skin:0.075,sup:0.00, deep:0.00, bone:0.24, organ:1.00, equip:1.0},
};
const layerState={skin:1,sup:0,deep:0,bone:0,organ:0};
let currentLayer='superficial';

const ALL_BONE_MATS = boneMeshes.map(m=>m.material);
const ALL_ORGAN_MATS= organMeshes.map(m=>m.material);
const ALL_SKIN_MATS = skin.meshes.map(m=>m.material);
const EQUIP_MATS=[];
equip.traverse(o=>{ if(o.isMesh) EQUIP_MATS.push(o.material); });
const BAR_MATS=[]; barbell.traverse(o=>{ if(o.isMesh) BAR_MATS.push(o.material); });

function applyLayerOpacities(){
  const setMat=(arr,o)=>{ for(const m of arr){ m.opacity=o; m.transparent=o<0.995; m.depthWrite=o>0.92; m.visible=o>0.004; } };
  setMat(ALL_SKIN_MATS, layerState.skin);
  for(const m of skin.meshes) m.visible = layerState.skin>0.004;
  for(const k of ['sup','deep']){
    const o = k==='deep'? layerState.deep : layerState.sup;
    const m=muscleSys.layerMeshes[k].material;
    m.opacity=o; m.transparent=o<0.995; m.depthWrite=o>0.92;
    muscleSys.layerMeshes[k].mesh.visible=o>0.004;
  }
  setMat(ALL_BONE_MATS, layerState.bone);
  setMat(ALL_ORGAN_MATS, layerState.organ);

}
function setLayer(name, instant){
  if(!LAYERS[name]) return;
  currentLayer=name;
  const L=LAYERS[name];
  if(instant){ layerState.skin=L.skin;layerState.sup=L.sup;layerState.deep=L.deep;layerState.bone=L.bone;layerState.organ=L.organ; applyLayerOpacities(); }
  else targetLayer=Object.assign({},L);
  const want = name==='normal'? {muscle:false,bone:false,organ:false}
             : name==='skeleton'? {muscle:false,bone:true,organ:false}
             : name==='organs'? {muscle:false,bone:false,organ:true}
             : {muscle:true,bone:false,organ:false};
  Object.assign(labelToggles,want); syncToggles();
  document.querySelectorAll('.layer-btn').forEach(b=>b.classList.toggle('active', b.dataset.layer===name));
  const info=document.getElementById('layerInfo'); if(info) info.textContent=L.label;
}
let targetLayer=null;
function tickLayerFade(dt){
  if(!targetLayer) return;
  let done=true;
  for(const k of ['skin','sup','deep','bone','organ']){
    const d=targetLayer[k]-layerState[k];
    if(Math.abs(d)>0.004){ layerState[k]+=d*Math.min(1,dt*7); done=false; } else layerState[k]=targetLayer[k];
  }
  applyLayerOpacities();
  if(done) targetLayer=null;
}

// ------------------------------------------------------------------ labels
const labelHost=document.getElementById('labels');
const svgNS='http://www.w3.org/2000/svg';
const leaderSvg=document.getElementById('leaders');
const POOL=46;
const pool=[];
for(let i=0;i<POOL;i++){
  const el=document.createElement('div'); el.className='lbl'; el.style.display='none';
  const dot=document.createElementNS(svgNS,'circle'); dot.setAttribute('r','2.6'); dot.setAttribute('class','ldot');
  const line=document.createElementNS(svgNS,'path'); line.setAttribute('class','lline');
  leaderSvg.appendChild(line); leaderSvg.appendChild(dot);
  labelHost.appendChild(el);
  pool.push({el,dot,line,used:false});
}
const labelToggles={muscle:true,bone:false,organ:false};
let labelsMaster=true;

const STRUCT=[];   // labelable structures
function addStruct(s){ STRUCT.push(s); }
for(const inst of muscleSys.instances){
  const big=inst.lofts.reduce((a,b)=>a.rMax>b.rMax?a:b);
  addStruct({kind:'muscle', id:inst.id, base:inst.base, side:inst.side, name:inst.name, latin:inst.def.latin,
    layer:inst.layer, inst, anchorObj:big.mid, get pos(){return big.mid;}, hint:big.hintKey, hintBone:big.hintBone,
    info:inst.def, prio: inst.layer==='deep'?4:6});
}
{
  const seen={};
  for(const m of boneMeshes){
    const id=m.userData.id; const key=id+'|'+(m.userData.side||'');
    const c=new THREE.Vector3();
    const rec={kind:'bone', id:id+(m.userData.side?'.'+m.userData.side:''), base:id, side:m.userData.side||'center',
      name:BONE_INFO[id].name+(m.userData.side==='L'?' · left':m.userData.side==='R'?' · right':''),
      latin:BONE_INFO[id].latin, layer:'bone', mesh:m, hintBone:m.parent,
      info:{note:BONE_INFO[id].note}, prio:3, center:c};
    m.userData.struct=rec;
    if(!seen[key]){ seen[key]=rec; rec.meshes=[m]; addStruct(rec); } else { seen[key].meshes.push(m); }
  }
}
for(const m of organMeshes){
  const id=m.userData.id;
  const rec={kind:'organ', id:id+(m.userData.side?'.'+m.userData.side:''), base:id, side:m.userData.side||'center',
    name:ORGAN_INFO[id].name+(m.userData.side==='L'?' · left':m.userData.side==='R'?' · right':''),
    latin:ORGAN_INFO[id].latin, layer:'organ', mesh:m, hintBone:m.parent,
    info:{note:ORGAN_INFO[id].note}, prio:5, center:new THREE.Vector3()};
  m.userData.struct=rec;
  addStruct(rec);
}
const byId={}; for(const s of STRUCT) (byId[s.id]=byId[s.id]||[]).push(s);

const _wp=new THREE.Vector3(), _ax1=new THREE.Vector3(), _ax2=new THREE.Vector3(), _cam=new THREE.Vector3();
function structWorldPos(s,out){
  if(s.kind==='muscle'){ const b=s.inst.lofts[0]; out.copy(b.mid); return out; }
  out.copy(s.mesh.position); s.mesh.parent.localToWorld(out);
  if(s.meshes&&s.meshes.length>1){ for(let i=1;i<s.meshes.length;i++){ _wp.copy(s.meshes[i].position); s.meshes[i].parent.localToWorld(_wp); out.add(_wp).multiplyScalar(0.5); } }
  return out;
}
function structFacing(s,out){
  // direction away from the body's central axis (pelvis->chest line)
  structWorldPos(s,_ax1);
  rig.joints.pelvis.getWorldPosition(_ax2);
  const c=rig.joints.chest.getWorldPosition(new THREE.Vector3());
  const axis=c.sub(_ax2); const L2=axis.lengthSq()||1e-6;
  let t=(_ax1.clone().sub(_ax2).dot(axis))/L2; t=clamp(t,-0.4,1.4);
  const proj=_ax2.clone().addScaledVector(axis,t);
  out.subVectors(_ax1,proj);
  if(out.lengthSq()<1e-8){
    const h=s.hint||'ant';
    out.set(h==='post'?0:0, 0, h==='post'?-1:1);
    if(s.hintBone) out.applyQuaternion(s.hintBone.getWorldQuaternion(new THREE.Quaternion()));
    if(s.side==='R'&&(h==='lat')) out.x*=-1;
  }
  return out.normalize();
}

let W=960,H=540;
const placed=[];
let safeL=8, safeR=9999;
function measureSafe(){
  const lp=document.getElementById('leftPanel'), rp=document.getElementById('rightPanel');
  safeL=8; safeR=W-8;
  if(lp&&lp.offsetParent){ safeL=Math.max(safeL, lp.offsetLeft+lp.offsetWidth+8); }
  if(rp&&rp.offsetParent){ safeR=Math.min(safeR, rp.offsetLeft-8); }
}
function updateLabels(){
  measureSafe();
  placed.length=0;
  for(const p of pool){ p.used=false; p.el.style.display='none'; p.line.setAttribute('d',''); p.dot.setAttribute('r','0'); }
  if(!labelsMaster){ return; }
  camera.getWorldDirection(_cam);
  const cands=[];
  const layerKind = currentLayer==='normal'? null : currentLayer;
  for(const s of STRUCT){
    const on = (s.kind==='muscle' && labelToggles.muscle && (layerState.sup>0.5||layerState.deep>0.5) &&
                 ((s.layer==='deep')=== (currentLayer==='deep'))) ||
               (s.kind==='bone' && labelToggles.bone && layerState.bone>0.28) ||
               (s.kind==='organ' && labelToggles.organ && layerState.organ>0.5);
    if(!on) continue;
    structWorldPos(s,_wp);
    const dist=_wp.distanceTo(camera.position);
    if(dist>9) continue;
    // facing test
    structFacing(s,_ax1);
    const toCam=_ax2.copy(camera.position).sub(_wp).normalize();
    const facing=_ax1.dot(toCam);
    if(facing < -0.05 && s.id!==selectedId) continue;
    const v=_wp.clone().project(camera);
    if(v.z>1||v.z<-1) continue;
    const sx=(v.x*0.5+0.5)*W, sy=(-v.y*0.5+0.5)*H;
    if(!isFinite(sx)||!isFinite(sy)) continue;
    if(sx<safeL-40||sx>safeR+40||sy<-20||sy>H+20) continue;
    let prio=s.prio*10 - dist;
    if(s.id===selectedId) prio+=10000;
    if(s.kind==='muscle'){ const a=lifter.activation[s.base]||0; prio+=a*120; if(a<0.06 && currentLayer!=='deep') prio-=40; }
    cands.push({s,sx,sy,prio,dist});
  }
  cands.sort((a,b)=>b.prio-a.prio);
  let n=0;
  const MAXL = window.innerWidth<900? 10 : 17;
  for(const c of cands){
    if(n>=MAXL) break;
    const p=pool[n];
    const txt = c.s.name;
    if(p.el.textContent!==txt){ p.el.textContent=txt; p._w=0; }
    p.el.style.display='block';
    p.el.classList.toggle('sel', c.s.id===selectedId);
    p.el.classList.toggle('act', c.s.kind==='muscle' && (lifter.activation[c.s.base]||0)>0.45);
    p.el.classList.toggle('k-'+c.s.kind,true);
    if(!p._w){ p._w=p.el.offsetWidth||90; p._h=p.el.offsetHeight||18; }
    const w=p._w, h=p._h;
    // candidate offsets
    let best=null;
    const DIRS=[[1,0],[-1,0],[1,-1],[-1,-1],[1,1],[-1,1],[0,-1],[0,1]];
    for(const dist of [26,52,84,118]){
      for(const d of DIRS){
        const bx=c.sx+d[0]*dist, by=c.sy+d[1]*dist*0.62;
        const x=clamp(d[0]>0?bx:bx-w, safeL, Math.max(safeL,safeR-w)), y=clamp(by-h/2, 52, H-96);
        let ok=true;
        for(const r of placed){ if(x<r.x+r.w+5&&x+w+5>r.x&&y<r.y+r.h+4&&y+h+4>r.y){ok=false;break;} }
        if(ok){ best={x,y}; break; }
      }
      if(best) break;
    }
    if(!best){ p.el.style.display='none'; continue; }
    placed.push({x:best.x,y:best.y,w,h});
    p.el.style.transform=`translate(${best.x.toFixed(1)}px,${best.y.toFixed(1)}px)`;
    const ax=clamp(c.sx,0,W), ay=clamp(c.sy,0,H);
    if(!isFinite(ax)||!isFinite(ay)){ p.el.style.display='none'; continue; }
    const ex=best.x+(c.sx<best.x?0:w), ey=best.y+h/2;
    const mx=(ax+ex)/2, my=(ay+ey)/2 - (ey>ay? 8:-8);
    p.line.setAttribute('d',`M${ax.toFixed(1)},${ay.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`);
    p.line.setAttribute('class','lline'+(c.s.id===selectedId?' sel':''));
    p.dot.setAttribute('cx',ax.toFixed(1)); p.dot.setAttribute('cy',ay.toFixed(1)); p.dot.setAttribute('r','2.6');
    p.dot.setAttribute('class','ldot k-'+c.s.kind+(c.s.id===selectedId?' sel':''));
    p.used=true; n++;
  }
}

// ------------------------------------------------------------------ colours
const _c1=new THREE.Color(), _c2=new THREE.Color(), _c3=new THREE.Color();
const BASE_SUP=new THREE.Color(0x9c3a30), BASE_DEEP=new THREE.Color(0x80332e), BASE_TENDON=new THREE.Color(0xd8cbb2);
const SELECT_COL=new THREE.Color(0xfff0b8);
let selectedId=null, hoveredId=null, colorsDirty=true;
function refreshMuscleColors(){
  const selBase = selectedId? selectedId.split('.')[0] : null;
  const hovBase = hoveredId? hoveredId.split('.')[0] : null;
  for(const inst of muscleSys.instances){
    const a=clamp(lifter.activation[inst.base]||0,0,1);
    const def=inst.def;
    const role=(lifter.ex.work[inst.base]||{}).role||'inactive';
    const rc=_c2.setHex(ROLE_COLOR[role]!==undefined?ROLE_COLOR[role]:0x8a6f6a);
    const base=def.isTendon?BASE_TENDON:(def.layer==='deep'?BASE_DEEP:BASE_SUP);
    _c1.copy(base).lerp(rc, 0.10+0.52*Math.pow(a,0.8));
    _c1.multiplyScalar(0.88+0.55*Math.pow(a,1.4));
    if(inst.base===selBase) _c1.lerp(SELECT_COL,0.50);
    else if(inst.base===hovBase) _c1.lerp(SELECT_COL,0.22);
    const t=inst.tint||(inst.tint=new THREE.Color(1,1,1));
    if(Math.abs(t.r-_c1.r)+Math.abs(t.g-_c1.g)+Math.abs(t.b-_c1.b)>0.003){
      t.copy(_c1); colorsDirty=true;
    }
  }
}
function refreshBoneColors(){
  for(const m of boneMeshes){
    const sel = selectedId && (m.userData.id===selectedId || selectedId.startsWith(m.userData.id+(m.userData.side?'.'+m.userData.side:'')));
    const hov = hoveredId && m.userData.id===hoveredId.split('.')[0];
    if(sel){ m.material.color.setHex(0xffe9a8); m.material.emissive.setHex(0x5a4415); }
    else if(hov){ m.material.color.setHex(0xfff6dc); m.material.emissive.setHex(0x2a2410); }
    else { m.material.color.setHex(0xf0e7d0); m.material.emissive.setHex(0x000000); }
  }
  for(const m of organMeshes){
    const sel = selectedId && selectedId.split('.')[0]===m.userData.id;
    const hov = hoveredId && hoveredId.split('.')[0]===m.userData.id;
    if(sel) m.material.emissive.setHex(0x6a4a18);
    else if(hov) m.material.emissive.setHex(0x3a2a10);
    else m.material.emissive.setHex(0x000000);
  }
}

// ------------------------------------------------------------------ selection
const raycaster=new THREE.Raycaster();
const pointer=new THREE.Vector2();
function pickables(){
  const arr=[];
  if(layerState.sup>0.35) arr.push(muscleSys.supMesh);
  if(layerState.deep>0.35) arr.push(muscleSys.deepMesh);
  if(layerState.bone>0.3) arr.push(...boneMeshes);
  if(layerState.organ>0.4) arr.push(...organMeshes);
  return arr;
}
function pick(ev){
  const r=renderer.domElement.getBoundingClientRect();
  pointer.x=((ev.clientX-r.left)/r.width)*2-1;
  pointer.y=-((ev.clientY-r.top)/r.height)*2+1;
  raycaster.setFromCamera(pointer,camera);
  raycaster.firstHitOnly=false;
  const hits=raycaster.intersectObjects(pickables(),false);
  for(const h of hits){
    const ud=h.object.userData;
    if(ud.kind==='muscleLayer'){
      const b=ud.layerMesh.bundleAtTri(h.faceIndex);
      if(b&&b.inst) return b.inst.id;
      continue;
    }
    if(ud.kind==='bone') return ud.id+(ud.side?'.'+ud.side:'');
    if(ud.kind==='organ') return ud.id+(ud.side?'.'+ud.side:'');
  }
  return null;
}
function select(id){
  selectedId=id;
  refreshBoneColors(); refreshMuscleColors(); renderInfoCard(); renderWorkingList();
  document.querySelectorAll('.srow').forEach(el=>el.classList.toggle('sel', el.dataset.id===id));
}

// ------------------------------------------------------------------ UI
const $=(s)=>document.querySelector(s);
const ui={
  exList:$('#exList'), layerList:$('#layerList'), speed:$('#speed'), speedVal:$('#speedVal'),
  play:$('#play'), rep:$('#rep'), phase:$('#phase'), phaseKind:$('#phaseKind'),
  exName:$('#exName'), exLoad:$('#exLoad'), exTempo:$('#exTempo'),
  timeline:$('#timeline'), tFill:$('#tFill'), tHead:$('#tHead'),
  info:$('#infoCard'), working:$('#workingList'),
  breath:$('#breathBar'), brace:$('#braceBar'), breathTxt:$('#breathTxt'),
  hint:$('#hint'), caption:$('#caption'), fps:$('#fps'),
  search:$('#search'), structList:$('#structList'),
};
function buildExerciseUI(){
  ui.exList.innerHTML='';
  for(const id of EX_ORDER){
    const ex=EXERCISES[id];
    const b=document.createElement('button');
    b.className='ex-btn'; b.dataset.ex=id;
    b.innerHTML=`<span class="ex-ico" data-i="${id}"></span><span class="ex-tx"><b>${ex.label}</b><i>${ex.load} · ${ex.tempo}</i></span>`;
    b.onclick=()=>{ setExercise(id); endIntro(); };
    ui.exList.appendChild(b);
  }
}
function buildLayerUI(){
  ui.layerList.innerHTML='';
  const order=['normal','superficial','deep','skeleton','organs'];
  const ico={normal:'◍',superficial:'✚',deep:'❖',skeleton:'☠',organs:'❦'};
  for(const id of order){
    const b=document.createElement('button');
    b.className='layer-btn'; b.dataset.layer=id;
    b.innerHTML=`<span class="li">${ico[id]}</span><span>${LAYERS[id].label}</span>`;
    b.onclick=()=>{ setLayer(id); endIntro(); };
    ui.layerList.appendChild(b);
  }
}
function setExercise(id){
  const ex=EXERCISES[id]; if(!ex) return;
  lifter.setExercise(id);
  document.querySelectorAll('.ex-btn').forEach(b=>b.classList.toggle('active',b.dataset.ex===id));
  ui.exName.textContent=ex.label; ui.exLoad.textContent=ex.load; ui.exTempo.textContent=ex.tempo;
  const kg={'squat':100,'deadlift':140,'bench':80,'ohp':50,'curl':40}[id]||60;
  loadBar(barbell,kg,M);
  rack.visible = (id==='squat'||id==='ohp');
  benchStation.visible = (id==='bench');
  dbRack.visible = (id==='curl');
  platform.visible = true;
  // camera framing
  camGoal.target.set(...ex.camera.target); camGoal.dist=ex.camera.dist; camGoal.az=ex.camera.az; camGoal.pol=ex.camera.pol;
  camGoal.active=true; camGoal.t=0;
  renderWorkingList();
  buildTimeline();
}
const camGoal={active:false,t:0,target:new THREE.Vector3(),dist:3.4,az:0.55,pol:1.35,
  fromT:new THREE.Vector3(),fromSph:new THREE.Spherical()};
function startCamGoal(){
  camGoal.fromT.copy(controls.target);
  camGoal.fromSph.setFromVector3(camera.position.clone().sub(controls.target));
  camGoal.t=0; camGoal.active=true;
}
function tickCamGoal(dt){
  if(!camGoal.active) return;
  camGoal.t=Math.min(1,camGoal.t+dt*1.4);
  const e=camGoal.t<0.5?2*camGoal.t*camGoal.t:1-Math.pow(-2*camGoal.t+2,2)/2;
  controls.target.lerpVectors(camGoal.fromT,camGoal.target,e);
  const sph=new THREE.Spherical(camGoal.dist, camGoal.pol, camGoal.az);
  sph.radius=lerp(camGoal.fromSph.radius,camGoal.dist,e);
  sph.theta=lerp(camGoal.fromSph.theta,camGoal.az,e);
  sph.phi=lerp(camGoal.fromSph.phi,camGoal.pol,e);
  camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
  if(camGoal.t>=1) camGoal.active=false;
}
function buildTimeline(){
  const ex=lifter.ex;
  ui.timeline.innerHTML='';
  for(const p of ex.phases){
    const seg=document.createElement('div');
    seg.className='tseg k-'+p[3];
    seg.style.left=(p[0]*100)+'%'; seg.style.width=((p[1]-p[0])*100)+'%';
    seg.title=p[2];
    const lab=document.createElement('span'); lab.textContent=p[2].split(' ')[0];
    seg.appendChild(lab);
    ui.timeline.appendChild(seg);
  }
  const head=document.createElement('div'); head.className='thead'; ui.timeline.appendChild(head); ui.tHead=head;
}
function renderInfoCard(){
  const id=selectedId;
  if(!id){ ui.info.innerHTML=`<div class="empty">Click any structure in the scene — or a row in the index — to identify it.<br><br>
      <span class="tip">Drag to orbit · scroll to zoom · right-drag to pan</span></div>`; return; }
  const list=byId[id]||byId[id.split('.')[0]]||[];
  const s=list[0];
  if(!s){ ui.info.innerHTML='<div class="empty">—</div>'; return; }
  const work=(lifter.ex.work[s.base]||{});
  const act=lifter.activation[s.base]||0;
  const rows=[];
  rows.push(`<h3>${s.name}</h3><div class="lat">${s.info.latin||s.latin||''}</div>`);
  rows.push(`<div class="tags"><span class="tag k-${s.kind}">${s.kind}</span>${work.role?`<span class="tag role" style="--rc:#${(ROLE_COLOR[work.role]||0x888888).toString(16).padStart(6,'0')}">${work.role}</span>`:''}</div>`);
  if(s.info.origin) rows.push(`<dl><dt>Origin</dt><dd>${s.info.origin}</dd><dt>Insertion</dt><dd>${s.info.insertion}</dd><dt>Action</dt><dd>${s.info.action}</dd><dt>Innervation</dt><dd>${s.info.nerve}</dd></dl>`);
  else if(s.info.note) rows.push(`<dl><dt>Note</dt><dd>${s.info.note}</dd></dl>`);
  if(s.kind==='muscle'){
    rows.push(`<div class="act-row"><span>Activation now</span><div class="bar"><i style="width:${(act*100).toFixed(0)}%"></i></div><b>${(act*100).toFixed(0)}%</b></div>`);
    rows.push(`<div class="act-row"><span>Length vs rest</span><div class="bar len"><i style="width:${clamp((s.inst.contraction||1)*50,4,96).toFixed(0)}%"></i></div><b>×${(s.inst.contraction||1).toFixed(2)}</b></div>`);
    rows.push(`<div class="phase-note">${work.c!==undefined?`Concentric ${Math.round(work.c*100)}% · Eccentric ${Math.round(work.e*100)}%`:''}</div>`);
  }
  ui.info.innerHTML=rows.join('');
}
function renderWorkingList(){
  const ex=lifter.ex;
  const rows=[];
  const ids=Object.keys(ex.work||{});
  ids.sort((a,b)=>{
    const wa=ex.work[a],wb=ex.work[b];
    const sa=Math.max(wa.c,wa.e), sb=Math.max(wb.c,wb.e);
    return sb-sa;
  });
  const fam={};
  for(const id of ids){ const d=MUSCLES.find(m=>m.id===id); if(d) fam[id]=d; }
  ui.working.innerHTML='';
  for(const id of ids.slice(0,26)){
    const w=ex.work[id]; const d=fam[id]; if(!d) continue;
    const el=document.createElement('div');
    el.className='wrow'; el.dataset.id=id;
    const act=lifter.activation[id]||0;
    el.innerHTML=`<span class="wdot" style="background:#${(ROLE_COLOR[w.role]||0x888888).toString(16).padStart(6,'0')}"></span>
      <span class="wn">${d.name}</span>
      <span class="wr">${w.role}</span>
      <span class="wbar"><i style="width:${(act*100).toFixed(0)}%"></i></span>
      <span class="wv">${Math.round(act*100)}</span>`;
    el.onclick=()=>{ select(d.side==='both'? id+'.L' : id); focusOn(id); endIntro(); };
    ui.working.appendChild(el);
  }
}
function focusOn(baseId){
  const list=(byId[baseId+'.L']||byId[baseId+'.R']||byId[baseId]||[]);
  if(!list.length) return;
  const s=list[0];
  const p=new THREE.Vector3(); structWorldPos(s,p);
  camGoal.target.copy(p); camGoal.active=true; camGoal.t=0.35;
  camGoal.fromT.copy(controls.target);
  camGoal.fromSph.setFromVector3(camera.position.clone().sub(controls.target));
  camGoal.dist=clamp(camera.position.distanceTo(p)*0.72,1.1,3.2);
  camGoal.az=camGoal.fromSph.theta; camGoal.pol=camGoal.fromSph.phi;
}
function renderStructIndex(filter=''){
  const f=filter.trim().toLowerCase();
  const groups=[['muscle','Muscles'],['bone','Bones'],['organ','Organs']];
  ui.structList.innerHTML='';
  for(const [kind,title] of groups){
    const items=STRUCT.filter(s=>s.kind===kind && (s.side!=='R') && (!f || s.name.toLowerCase().includes(f) || (s.latin||'').toLowerCase().includes(f)));
    if(!items.length) continue;
    const h=document.createElement('div'); h.className='grp'; h.textContent=title; ui.structList.appendChild(h);
    for(const s of items){
      const el=document.createElement('div'); el.className='srow'; el.dataset.id=s.id;
      el.textContent=s.name;
      if(s.id===selectedId) el.classList.add('sel');
      el.onmouseenter=()=>{hoveredId=s.id; refreshMuscleColors(); refreshBoneColors();};
      el.onmouseleave=()=>{hoveredId=null; refreshMuscleColors(); refreshBoneColors();};
      el.onclick=()=>{ select(s.id); focusOn(s.base); endIntro(); };
      ui.structList.appendChild(el);
    }
  }
}

// ------------------------------------------------------------------ events
let userInteracted=false;
function endIntro(){ intro.active=false; ui.caption.classList.remove('show'); }
renderer.domElement.addEventListener('pointerdown',()=>{ userInteracted=true; camGoal.active=false; focusCanvas(); });
renderer.domElement.addEventListener('wheel',()=>{ userInteracted=true; camGoal.active=false; },{passive:true});
let downPos=null;
renderer.domElement.addEventListener('pointerdown',e=>{ downPos={x:e.clientX,y:e.clientY,t:performance.now()}; });
renderer.domElement.addEventListener('pointerup',e=>{
  if(!downPos) return;
  const dx=e.clientX-downPos.x, dy=e.clientY-downPos.y;
  if(Math.hypot(dx,dy)<5 && performance.now()-downPos.t<600){
    const id=pick(e);
    if(id){ select(id); endIntro(); }
    else { select(null); }
  }
  downPos=null;
});
renderer.domElement.addEventListener('pointermove',e=>{
  if(e.buttons) return;
  const id=pick(e);
  if(id!==hoveredId){ hoveredId=id; refreshMuscleColors(); refreshBoneColors();
    renderer.domElement.style.cursor=id?'pointer':'grab'; }
});

function focusCanvas(){ const c=renderer.domElement; c.tabIndex=0; c.focus({preventScroll:true}); ui.hint.classList.add('gone'); }

window.addEventListener('keydown',e=>{
  focusCanvas(); endIntro();
  const k=e.key.toLowerCase();
  if(k===' '){ e.preventDefault(); togglePlay(); }
  else if(k==='1') setLayer('normal');
  else if(k==='2') setLayer('superficial');
  else if(k==='3') setLayer('deep');
  else if(k==='4') setLayer('skeleton');
  else if(k==='5') setLayer('organs');
  else if(k==='l'){ labelsMaster=!labelsMaster; syncToggles(); }
  else if(k==='m'){ labelToggles.muscle=!labelToggles.muscle; syncToggles(); }
  else if(k==='b'){ labelToggles.bone=!labelToggles.bone; syncToggles(); }
  else if(k==='o'){ labelToggles.organ=!labelToggles.organ; syncToggles(); }
  else if(k==='r'){ startCamGoal(); setExercise(lifter.ex.id); }
  else if(k==='arrowright'||k==='arrowleft'){
    const i=EX_ORDER.indexOf(lifter.ex.id);
    setExercise(EX_ORDER[(i+(k==='arrowright'?1:EX_ORDER.length-1))%EX_ORDER.length]);
  }
  else if(k==='+'||k==='='){ setSpeed(lifter.speed*1.25); }
  else if(k==='-'){ setSpeed(lifter.speed/1.25); }
});
function togglePlay(){ lifter.playing=!lifter.playing; ui.play.classList.toggle('paused',!lifter.playing);
  ui.play.innerHTML=lifter.playing?ICON_PAUSE:ICON_PLAY; }
const ICON_PLAY='<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
const ICON_PAUSE='<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';
function setSpeed(v){ v=clamp(v,0.15,2.5); lifter.speed=v; ui.speed.value=v; ui.speedVal.textContent=v.toFixed(2)+'×'; }
function syncToggles(){
  document.getElementById('tgLabels').checked=labelsMaster;
  document.getElementById('tgMus').checked=labelToggles.muscle;
  document.getElementById('tgBone').checked=labelToggles.bone;
  document.getElementById('tgOrgan').checked=labelToggles.organ;
}
function wireUI(){
  ui.play.innerHTML=ICON_PAUSE;
  ui.play.onclick=()=>{ togglePlay(); endIntro(); };
  ui.speed.oninput=()=>{ setSpeed(parseFloat(ui.speed.value)); endIntro(); };
  document.getElementById('tgLabels').onchange=(e)=>{labelsMaster=e.target.checked;endIntro();};
  document.getElementById('tgMus').onchange=(e)=>{labelToggles.muscle=e.target.checked;endIntro();};
  document.getElementById('tgBone').onchange=(e)=>{labelToggles.bone=e.target.checked;endIntro();};
  document.getElementById('tgOrgan').onchange=(e)=>{labelToggles.organ=e.target.checked;endIntro();};
  document.getElementById('tgOrbit').onchange=(e)=>{autoOrbit=e.target.checked;endIntro();};
  document.getElementById('btnReset').onclick=()=>{ startCamGoal(); setExercise(lifter.ex.id); endIntro(); };
  document.getElementById('btnIntro').onclick=()=>{ startIntro(); };
  ui.search.oninput=()=>renderStructIndex(ui.search.value);
  // timeline scrubbing
  const scrub=(e)=>{
    const r=ui.timeline.getBoundingClientRect();
    lifter.u=clamp((e.clientX-r.left)/r.width,0,0.999);
    endIntro();
  };
  ui.timeline.addEventListener('pointerdown',e=>{ scrub(e); ui.timeline.setPointerCapture(e.pointerId);
    const mv=(ev)=>scrub(ev); const up=()=>{window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);};
    window.addEventListener('pointermove',mv); window.addEventListener('pointerup',up); });
  syncToggles();
}
let autoOrbit=false;

// ------------------------------------------------------------------ intro
const intro={active:true,t:0,stage:0,repsAtStart:1};
function startIntro(){
  intro.active=true; intro.t=0; intro.stage=0;
  setExercise('squat'); setLayer('superficial',true);
  lifter.rep=1; lifter.u=0; lifter.playing=true;
  ui.play.innerHTML=ICON_PAUSE; ui.play.classList.remove('paused');
  setSpeed(1.0);
  camGoal.active=false;
  showCaption('Back squat · superficial musculature — three repetitions',5200);
}
function showCaption(text,ms){
  ui.caption.innerHTML=text; ui.caption.classList.add('show');
  clearTimeout(showCaption._t);
  showCaption._t=setTimeout(()=>ui.caption.classList.remove('show'),ms);
}
function tickIntro(dt){
  if(!intro.active) return;
  intro.t+=dt;
  if(intro.stage===0 && lifter.rep>=4){
    intro.stage=1;
    setLayer('skeleton');
    showCaption('The same lift with the skeleton revealed beneath',5200);
  } else if(intro.stage===1 && intro.t>7.5){
    intro.stage=2;
    showCaption('Your turn — switch views, pick a structure, change the lift',6000);
  } else if(intro.stage===2 && intro.t>14){ intro.active=false; ui.caption.classList.remove('show'); }
  if(userInteracted && intro.stage>=1){ /* let user take over */ }
}

// ------------------------------------------------------------------ loop
let last=performance.now(), t0=last, frame=0, fpsAcc=0, fpsN=0, fps=60, labelAcc=0;
const PT={step:0,mus:0,skin:0,lab:0,ren:0,raf:0,n:0};
window.__perf=()=>({PT:Object.assign({},PT,{}),stats:{calls:renderer.info.render.calls,tris:renderer.info.render.triangles},pr:renderer.getPixelRatio()});
const _sph=new THREE.Spherical();
let heartPhase=0;
function animate(now){
  requestAnimationFrame(animate);
  const dt=Math.min(0.05,(now-last)/1000); last=now;
  const t=(now-t0)/1000;
  frame++;
  fpsAcc+=dt; fpsN++;
  if(fpsAcc>0.5){ fps=fpsN/fpsAcc; fpsAcc=0; fpsN=0; if(ui.fps) ui.fps.textContent=fps.toFixed(0)+' fps'; adaptiveQuality(fps); }

  let _t=performance.now();
  lifter.step(dt);
  lifter.assemble();
  rig.update();
  PT.step+=performance.now()-_t; _t=performance.now();

  // joint angle telemetry used by the skin profile
  const st={elbowAng:{},kneeAng:{},ankleAng:{},grip:{}};
  measureJoints(st);
  for(const s of ['L','R']){
    st.grip[s]=lifter._pose?lifter._pose.arm[s].grip:0.6;
    st.kneeAng[s]=(lifter.telemetry['knee'+s]||0);
  }
  rig._jaw=lifter._pose?lifter._pose.jaw:0;
  rig.breath=lifter.breath; rig.brace=lifter.brace;

  refreshMuscleColors();
  muscleSys.update(lifter.activation, colorsDirty); colorsDirty=false;
  PT.mus+=performance.now()-_t; _t=performance.now();
  skin.update(st);
  PT.skin+=performance.now()-_t; _t=performance.now();

  // organs: heart beat + breathing already driven by rig scale
  heartPhase+=dt*(1.05+1.5*lifter.brace+0.6*clamp(lifter.activation['diaphragm']||0,0,1))*Math.PI*2*(0.9+0.5*lifter.speed);
  if(rig.heart){ const b=1+0.055*Math.max(0,Math.sin(heartPhase))+0.03*Math.max(0,Math.sin(heartPhase*2+1.1));
    rig.heart.scale.setScalar(b); }
  const br=lifter.breath;
  if(rig.lungs){ for(const l of rig.lungs) l.scale.set(1+br*0.055,1+br*0.075,1+br*0.06); }
  if(rig.diaphragm) rig.diaphragm.position.y=-0.086-br*0.026+lifter.brace*0.006;

  // barbell follows the solved bar pose
  barbell.position.copy(lifter.barPos);
  barbell.quaternion.copy(lifter.barQuat);
  shadow.position.x=lerp(shadow.position.x,lifter.barPos.x*0.2,0.2);
  shadow.scale.setScalar(lifter.ex.supine?0.85:1.0);


  // camera
  if(autoOrbit && !camGoal.active){
    _sph.setFromVector3(camera.position.clone().sub(controls.target));
    _sph.theta+=dt*0.16;
    camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(_sph));
  }
  tickCamGoal(dt);
  controls.update();

  // UI
  ui.rep.textContent=String(lifter.rep).padStart(2,'0');
  ui.phase.textContent=lifter.phase;
  ui.phaseKind.textContent=lifter.phaseKind;
  ui.phaseKind.className='pk k-'+lifter.phaseKind;
  if(ui.tHead) ui.tHead.style.left=(lifter.u*100).toFixed(2)+'%';
  ui.breath.style.width=(lifter.breath*100).toFixed(0)+'%';
  ui.brace.style.width=(lifter.brace*100).toFixed(0)+'%';
  ui.breathTxt.textContent=lifter.breath>0.62?'inhale · brace':(lifter.breath<0.32?'exhale':'hold');
  tickLayerFade(dt);
  tickIntro(dt);

  labelAcc+=dt;
  if(labelAcc>1/34){ labelAcc=0; updateLabels(); PT.lab+=performance.now()-_t; }
  _t=performance.now();
  if(frame%20===0){ renderWorkingList(); if(selectedId) renderInfoCard(); }

  renderer.render(scene,camera);
  PT.ren+=performance.now()-_t; PT.raf+=dt*1000; PT.n++;

  window.__SCENE_STATE__ = {
    frame, t:+t.toFixed(3), fps:+fps.toFixed(1),
    lifter:{ exercise:lifter.ex.id, phase:lifter.phaseKind, rep:lifter.rep,
             phaseLabel:lifter.phase, u:+lifter.u.toFixed(4), speed:lifter.speed,
             playing:lifter.playing, breath:+lifter.breath.toFixed(3), brace:+lifter.brace.toFixed(3) },
    view:{ layer:currentLayer, labels:labelsMaster, selected:selectedId,
           labelSystems:{muscles:labelToggles.muscle,bones:labelToggles.bone,organs:labelToggles.organ},
           labelCount:placed.length },
    bar:{y:+lifter.barPos.y.toFixed(3), z:+lifter.barPos.z.toFixed(3)},
  };
}
function measureJoints(st){
  const q1=new THREE.Quaternion(),q2=new THREE.Quaternion();
  for(const s of ['L','R']){
    rig.joints['elb'+s].getWorldQuaternion(q1); rig.joints['sh'+s].getWorldQuaternion(q2);
    st.elbowAng[s]=2*Math.acos(clamp(Math.abs(q1.dot(q2)),0,1))/D2R;
    rig.joints['ankle'+s].getWorldQuaternion(q1); rig.joints['knee'+s].getWorldQuaternion(q2);
    st.ankleAng[s]=2*Math.acos(clamp(Math.abs(q1.dot(q2)),0,1))/D2R;
  }
}
const _bs=new THREE.Sphere();
function updateMuscleBounds(){
  for(const inst of muscleSys.instances){
    for(let i=0;i<inst.lofts.length;i++){
      const l=inst.lofts[i]; const g=l.geom;
      if(!g.boundingSphere) g.boundingSphere=new THREE.Sphere();
      g.boundingSphere.center.copy(l.mid);
      g.boundingSphere.radius=l.length*0.62+l.rMaxEstimate||0.2;
    }
  }
}
let qualityLevel=1;
function adaptiveQuality(f){
  if(f<16 && qualityLevel>0){ qualityLevel--; applyQuality(); }
  else if(f>45 && qualityLevel<2){ qualityLevel++; applyQuality(); }
}
function applyQuality(){
  renderer.setPixelRatio([0.8,1.0,1.35][qualityLevel]);
  resize();
}
// ------------------------------------------------------------------ resize
function resize(){
  const w=renderer.domElement.clientWidth||window.innerWidth;
  const h=renderer.domElement.clientHeight||window.innerHeight;
  W=w;H=h;
  renderer.setSize(w,h,false);
  camera.aspect=w/h; camera.updateProjectionMatrix();
  leaderSvg.setAttribute('viewBox',`0 0 ${w} ${h}`);
  leaderSvg.setAttribute('width',w); leaderSvg.setAttribute('height',h);
}
window.addEventListener('resize',resize);

// ------------------------------------------------------------------ debug hook
window.__APP={renderer,scene,camera,controls,rig,lifter,muscleSys,skin,barbell,
  setLayer:(l)=>setLayer(l,true), setExercise, select, EX_ORDER,
  get stats(){return {calls:renderer.info.render.calls, tris:renderer.info.render.triangles,
    progs:renderer.info.programs?renderer.info.programs.length:0};},
  cam:(x,y,z,tx,ty,tz)=>{camera.position.set(x,y,z);controls.target.set(tx,ty,tz);controls.update();camGoal.active=false;}};

// ------------------------------------------------------------------ boot
buildExerciseUI(); buildLayerUI(); wireUI();
setExercise('squat');
renderStructIndex('');
setLayer('superficial',true);
// calibrate rest lengths in the neutral standing pose
{
  const p=rig.defaultPose();
  rig.applyPose(p);
  const ft={L:new THREE.Vector3(0.155,0.0755,-0.04),R:new THREE.Vector3(-0.155,0.0755,-0.04)};
  rig.solveLegs(p,ft); rig.applyPose(p); rig.solveLegs(p,ft); rig.update();
  muscleSys.calibrate(); skin.calibrate();
  for(const inst of muscleSys.instances) for(const l of inst.lofts) l.rMaxEstimate=l.loft?0:0;
}
// estimate max radius for bounding spheres
for(const inst of muscleSys.instances){
  let mx=0; for(const b of inst.def.bundles) mx=Math.max(mx,b.r||0);
  for(const l of inst.lofts) l.rMaxEstimate=mx*1.6+0.02;
}
resize();
requestAnimationFrame(animate);
showCaption('Back squat · superficial musculature — three repetitions',5200);
document.getElementById('loading').classList.add('gone');
