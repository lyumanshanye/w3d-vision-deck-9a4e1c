import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { buildTerrain } from './terrain.js';
import { buildCity, WALL_TOP } from './city.js';
import { buildCamp, createFireSystem } from './camp.js';
import { createArmy } from './army.js';
import { buildHorse } from './horse.js';
import { createSky, updateSky, buildEnvTexture, sunDirection } from './sky.js';
import { PHASES, enterPhase, updatePhase } from './phases.js';
import { heightAt, shoreX, CITADEL, SCAMANDER } from './geo.js';
import { fmtHour, clamp } from './utils.js';
import { INFO, buildUI } from './ui.js';

const state = {
  frame:0, t:0, phaseIdx:0, phaseT:0, hour:9.2, playing:true, speed:1,
  horseInsideWalls:false, night:0, view:'fly', labels:true, shadows:true
};
window.__SCENE_STATE__ = { frame:0, t:0, siege:{phase:'assault', hour:9.2, horseInsideWalls:false}, troops:{trojan:0, greek:0} };

const appEl = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({antialias:false, powerPreference:'high-performance', logarithmicDepthBuffer:false});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, 1.0)*0.5);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.98;
renderer.domElement.className = 'webgl';
appEl.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer({element: document.getElementById('labels')});
labelRenderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xb9c4c9, 0.00042);
const camera = new THREE.PerspectiveCamera(55, window.innerWidth/window.innerHeight, 2.0, 12000);
camera.position.set(-1250, 120, -520);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.06;
controls.maxPolarAngle = Math.PI*0.495;
controls.minDistance = 4; controls.maxDistance = 3200;
controls.target.set(0, 20, 0);
controls.enabled = false;

const sky = createSky(scene);
sky.setFog(scene.fog);
sky.pmrem = new THREE.PMREMGenerator(renderer);

const loadFill = document.getElementById('loadFill');
const loadTxt = document.getElementById('loadTxt');
const steps = ['raising the tell of Hisarlık…','laying the cyclopean wall…','beaching the black ships…',
  'arming the Achaeans…','harnessing the horses…','carving the Horse of wood…','lighting the plain…'];
let stepI = 0;
function tick(msg){ stepI++; loadFill.style.width = Math.min(100, stepI/steps.length*100)+'%'; if(msg) loadTxt.textContent = msg; }

tick(steps[0]);
const terrain = buildTerrain(scene);
tick(steps[1]);
const city = buildCity(scene);
tick(steps[2]);
const camp = buildCamp(scene);
tick(steps[3]);
const army = createArmy(scene);
const fires = createFireSystem(scene, 260);
tick(steps[4]);
const horse = buildHorse(scene);
tick(steps[5]);

// sun shadow
sky.sun.castShadow = true;
sky.sun.shadow.mapSize.set(1024, 1024);
const sc = sky.sun.shadow.camera;
sc.left=-420; sc.right=420; sc.top=400; sc.bottom=-400; sc.near=400; sc.far=3000;
sky.sun.shadow.bias = -0.0006; sky.sun.shadow.normalBias = 0.5;
sc.updateProjectionMatrix();

// ---------------- labels ----------------
const labelDefs = [
  ['Scaean Gate', 'west gate of the circuit', -95*0.8-6, WALL_TOP+2, 2*0.8, ''],
  ['Great Tower', 'Troy VI bastion', 76, WALL_TOP+6, 8, ''],
  ['South Gate', 'ramped gate, paved street', 0, WALL_TOP+2, 76, ''],
  ['Palace megaron', 'Troy VI / VIIa', 16, 28, -16, ''],
  ['Lower town', 'houses & workshops', -40, 6, 210, ''],
  ['Defensive ditch', 'rock-cut, c. 1300 BC', -140, 2, 380, ''],
  ['Scamander', 'Karamenderes çayı', -300, 2, -315, ''],
  ['Simois', 'confluence north of Troy', 300, 2, -430, ''],
  ['Bronze-Age shore', 'bay of the Scamander', shoreX(150)+30, 1.5, 150, ''],
  ['Achaean camp', 'ship-station (Iliad)', shoreX(-60)+80, 4, -60, ''],
  ['Trojan Horse', 'epic tradition only', -168, 8, -30, 'epic'],
  ['The tell', 'Hisarlık mound', 40, 24, 40, '']
];
const labels = [];
for(const [name, sub, x, y, z, cls] of labelDefs){
  const div = document.createElement('div');
  div.className = 'lbl' + (cls?' '+cls:'');
  div.innerHTML = name + (sub?`<small>${sub}</small>`:'');
  const o = new CSS2DObject(div);
  o.position.set(x,y,z);
  o.center.set(0.5, 1);
  scene.add(o); labels.push(o);
}
const horseLabel = labels[labels.length-2];

// ---------------- phase / context ----------------
const ctx = {
  A: army, city, camp, horse, fires, scene, state,
  volleys: [], firePlan: null, hiddenUnit: null,
  setFleetOnce(m){ if(ctx._fleet!==m){ ctx._fleet=m; camp.setFleet(m); } },
};
ctx.horse.setRouteOnce = (kf)=>{
  const key = JSON.stringify(kf);
  if(ctx._hkey!==key){ ctx._hkey=key; horse.route = kf; }
};

let phaseIdx = 0;
function setPhase(i, keepHour){
  phaseIdx = ((i%PHASES.length)+PHASES.length)%PHASES.length;
  state.phaseIdx = phaseIdx; state.phaseT = 0;
  ctx._fleet = null; ctx._hkey = null;
  enterPhase(ctx, phaseIdx);
  const P = PHASES[phaseIdx];
  if(!keepHour){ state.hour = P.hour; hourInput.value = String(P.hour); }
  document.getElementById('phaseTitle').textContent = P.title;
  document.getElementById('phaseDesc').textContent = P.desc;
  for(const b of document.querySelectorAll('.pbtn')) b.classList.toggle('on', +b.dataset.i===phaseIdx);
  uiSetStory();
  if(P.view && P.view!==state.view) setView(P.view, true);
  if(phaseIdx===0 && firstLoad) startIntro();
}

// ---------------- camera views ----------------
const VIEWS = {
  fly:    {p:[-1250,120,-520], t:[-200,20,0]},
  walls:  {p:[-72.5, WALL_TOP+1.8, 10], t:[-520,4,55]},
  plain:  {p:[-430,7.5,150], t:[-150,16,25]},
  camp:   {p:[shoreX(-80)+30,7,-160], t:[shoreX(60)+90,4,90]},
  above:  {p:[430,560,-560], t:[-60,10,20]},
  free:   null
};
let camTween = null;
function setView(v, instant){
  state.view = v;
  for(const b of document.querySelectorAll('.vbtn')) b.classList.toggle('on', b.dataset.v===v);
  if(v==='fly'){ startIntro(); return; }
  const d = VIEWS[v]; if(!d) { controls.enabled = true; return; }
  controls.enabled = false;
  camTween = { t:0, dur: instant?1.6:2.4,
    fp: camera.position.clone(), tp: new THREE.Vector3(...d.p),
    ft: controls.target.clone(), tt: new THREE.Vector3(...d.t) };
}
let intro = null, firstLoad = true;
function startIntro(){
  intro = { t:0, dur:17 };
  controls.enabled = false;
  camTween = null;
}
const introCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-1500, 150, -700),
  new THREE.Vector3(-1050, 60, -380),
  new THREE.Vector3(-760, 22, -120),
  new THREE.Vector3(-520, 12, 60),
  new THREE.Vector3(-330, 16, 90),
  new THREE.Vector3(-215, 30, 60),
  new THREE.Vector3(-150, 42, 20)
]);
const introLook = new THREE.CatmullRomCurve3([
  new THREE.Vector3(-700, 10, -200),
  new THREE.Vector3(-600, 8, -60),
  new THREE.Vector3(-400, 12, 40),
  new THREE.Vector3(-200, 20, 40),
  new THREE.Vector3(-90, 26, 20),
  new THREE.Vector3(-60, 28, 10),
  new THREE.Vector3(-30, 26, 0)
]);
function endIntro(){
  intro = null; firstLoad = false;
  controls.enabled = true;
  controls.target.set(-40, 24, 10);
  controls.update();
  setView('free', true);
  document.querySelectorAll('.vbtn').forEach(b=>b.classList.toggle('on', b.dataset.v==='free'));
}

// ---------------- UI ----------------
const hourInput = document.getElementById('hour');
const hourTxt = document.getElementById('hourTxt');
function uiSetStory(){ /* handled in ui.js */ if(window.__uiSetStory) window.__uiSetStory(phaseIdx); }
buildUI({
  state, PHASES, setPhase, setView, hourInput,
  onHour(v){ state.hour = v; },
  onPlay(p){ state.playing = p; },
  onSpeed(s){ state.speed = s; },
  onLabels(b){ state.labels = b; for(const l of labels) l.visible = b; },
  onShadows(b){ state.shadows = b; renderer.shadowMap.enabled = b; sky.sun.castShadow = b;
    scene.traverse(o=>{ if(o.material) o.material.needsUpdate = true; }); },
  info: INFO
});
hourInput.addEventListener('input', ()=>{ state.hour = parseFloat(hourInput.value); });

// keyboard
const hint = document.getElementById('hint');
function dismissHint(){ hint.classList.add('gone'); }
const onFirstPointer = ()=>{
  dismissHint();
  if(intro) endIntro();
  try{ window.focus(); }catch(e){}
};
window.addEventListener('pointerdown', onFirstPointer, {once:false});
window.addEventListener('click', onFirstPointer, {once:false});
renderer.domElement.addEventListener('pointerdown', ()=>{
  if(camTween){ camTween = null; controls.enabled = true; }
});
window.addEventListener('keydown', (e)=>{
  dismissHint();
  if(intro) endIntro();
  if(e.code==='Space'){ state.playing=!state.playing; document.getElementById('btnPlay').textContent = state.playing?'❚ pause':'► play'; e.preventDefault(); }
  else if(e.key>='1' && e.key<='5') setPhase(+e.key-1);
  else if(e.key==='v'||e.key==='V'){ const order=['walls','plain','camp','above','free']; setView(order[(order.indexOf(state.view)+1+order.length)%order.length]); }
  else if(e.key==='l'||e.key==='L'){ state.labels=!state.labels; for(const l of labels) l.visible=state.labels; document.getElementById('btnLabels').classList.toggle('on', state.labels); }
  else if(e.key==='['){ state.hour=(state.hour+23.5)%24; hourInput.value=state.hour; }
  else if(e.key===']'){ state.hour=(state.hour+0.5)%24; hourInput.value=state.hour; }
});

// ---------------- minimap ----------------
const mm = document.getElementById('minimap').getContext('2d');
function drawMinimap(){
  const W=210, H=190;
  const wx0=-1500, wx1=700, wz0=-900, wz1=900;
  const X=x=>(x-wx0)/(wx1-wx0)*W, Z=z=>(z-wz0)/(wz1-wz0)*H;
  mm.clearRect(0,0,W,H);
  mm.fillStyle='#101418'; mm.fillRect(0,0,W,H);
  // sea
  mm.fillStyle='#12333c';
  mm.beginPath(); mm.moveTo(0,0);
  for(let z=wz0;z<=wz1;z+=60) mm.lineTo(X(shoreX(z)), Z(z));
  mm.lineTo(0,H); mm.closePath(); mm.fill();
  // plain
  mm.fillStyle='#2c2a1c'; mm.beginPath(); mm.moveTo(X(shoreX(wz0)),0);
  for(let z=wz0;z<=wz1;z+=60) mm.lineTo(X(shoreX(z)), Z(z));
  mm.lineTo(W,H); mm.lineTo(W,0); mm.closePath(); mm.fill();
  // river
  mm.strokeStyle='#2f5f6b'; mm.lineWidth=2; mm.beginPath();
  SCAMANDER.forEach((p,i)=> i?mm.lineTo(X(p[0]),Z(p[1])):mm.moveTo(X(p[0]),Z(p[1]))); mm.stroke();
  // ditch
  mm.strokeStyle='#4a4433'; mm.lineWidth=1.5; mm.beginPath(); mm.arc(X(0),Z(0), (400)/(wx1-wx0)*W, 0.15, Math.PI-0.15); mm.stroke();
  // citadel
  mm.strokeStyle='#c9a227'; mm.lineWidth=1.6; mm.beginPath();
  CITADEL.forEach((p,i)=> i?mm.lineTo(X(p[0]),Z(p[1])):mm.moveTo(X(p[0]),Z(p[1]))); mm.closePath(); mm.stroke();
  // camp
  mm.fillStyle='#7a6a4a';
  for(let z=-250;z<330;z+=24){ mm.fillRect(X(shoreX(z)+40)-1, Z(z)-1, 3,3); }
  // troops
  for(const s of army.soldiers){
    if(s.dead||s.hidden) continue;
    mm.fillStyle = s.fac==='greek' ? '#d8b25a' : '#c0563c';
    mm.fillRect(X(s.pos.x)-1, Z(s.pos.z)-1, 2,2);
  }
  // horse
  if(horse.visible){ mm.fillStyle='#e8d9a8'; mm.fillRect(X(horse.pos.x)-2, Z(horse.pos.z)-2, 5,5); }
  // camera
  mm.fillStyle='#ffffff';
  const cx=X(camera.position.x), cz=Z(camera.position.z);
  mm.beginPath(); mm.arc(cx,cz,2.4,0,7); mm.fill();
  const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
  mm.strokeStyle='rgba(255,255,255,0.7)'; mm.lineWidth=1;
  mm.beginPath(); mm.moveTo(cx,cz); mm.lineTo(cx+dir.x*16, cz+dir.z*16); mm.stroke();
}

// ---------------- main loop ----------------
let _last = performance.now();
let fpsAcc=0, fpsN=0, fpsShow=0, slowFrames=0, degraded=0;
const _sun = new THREE.Vector3();
let envHour = -99;

function frame(){
  requestAnimationFrame(frame);
  const _now = performance.now(); const rawDt = (_now-_last)/1000; const dtRaw = Math.min(rawDt, 0.05); _last = _now;
  const dt = state.playing ? dtRaw*state.speed : 0;
  state.t += dtRaw; state.frame++;
  state.phaseT += dt;

  updatePhase(ctx, phaseIdx, state.phaseT, dt);
  // gates
  for(const g of Object.values(city.gates)){
    g.open += (g.target-g.open)*Math.min(1, dtRaw*2.2);
    g.doors[0].rotation.y = -g.open*1.85;
    g.doors[1].rotation.y =  g.open*1.85;
  }
  army.update(dt, state.phaseT);
  horse.update(dt, state.phaseT);
  camp.update(dt, state.phaseT);
  terrain.update(dt, state.t);

  // sky & light
  const sk = updateSky(sky, state.hour, state.t);
  state.night = sk.night;
  army.setSunDir(sk.dir.x, sk.dir.z);
  sky.dome.position.copy(camera.position);
  if(Math.abs(state.hour-envHour) > 0.99){
    envHour = Math.round(state.hour);
    const t = buildEnvTexture(envHour);
    const rt = sky.pmrem.fromEquirectangular(t);
    if(sky.envRT) sky.envRT.dispose();
    sky.envRT = rt; scene.environment = rt.texture;
    t.dispose();
  }
  // water tint by time of day
  terrain.water.material.color.setRGB(0.045+0.02*sk.day, 0.16+0.09*sk.day, 0.19+0.09*sk.day);
  renderer.setClearColor(scene.fog.color, 1);
  fires.update(dtRaw, state.t, camera, sk.night);

  // horse label follows + distance fade for all labels
  horseLabel.position.set(horse.pos.x, horse.pos.y+8.5, horse.pos.z);
  horseLabel.visible = state.labels && horse.visible;
  if(state.frame % 6 === 0){
    for(const l of labels){
      if(!state.labels){ l.visible=false; continue; }
      const d = camera.position.distanceTo(l.position);
      l.visible = d < 700;
      l.element.style.opacity = d>520 ? '0.25' : '1';
    }
  }

  // camera
  if(intro){
    intro.t += rawDt;
    const f = clamp(intro.t/intro.dur, 0, 1);
    const e = f*f*(3-2*f);
    const p = introCurve.getPointAt(e);
    const l = introLook.getPointAt(Math.min(1, e*1.12));
    camera.position.copy(p);
    camera.lookAt(l);
    if(f>=1) endIntro();
  } else if(camTween){
    camTween.t += rawDt;
    const f = clamp(camTween.t/camTween.dur,0,1);
    const e = f*f*(3-2*f);
    camera.position.lerpVectors(camTween.fp, camTween.tp, e);
    controls.target.lerpVectors(camTween.ft, camTween.tt, e);
    camera.lookAt(controls.target);
    if(f>=1){ camTween=null; controls.enabled=true; controls.update(); }
  } else if(controls.enabled){
    controls.update();
  }

  if(state.frame % 4 === 0) labelRenderer.render(scene, camera);
  renderer.render(scene, camera);

  // stats + probe
  const c = army.counts();
  fpsAcc += rawDt; fpsN++;
  if(fpsAcc > 0.5){ fpsShow = Math.round(fpsN/fpsAcc); fpsAcc=0; fpsN=0;
    document.getElementById('stFps').textContent = fpsShow+' fps';
    document.getElementById('stGreek').textContent = c.greek;
    document.getElementById('stTrojan').textContent = c.trojan;
    document.getElementById('stPhase').textContent = PHASES[phaseIdx].num+' · '+fmtHour(state.hour);
    drawMinimap();
  }
  if(rawDt > 0.16){ slowFrames++; } else slowFrames = Math.max(0, slowFrames-2);
  if(slowFrames > 70 && degraded===0){
    degraded=1; renderer.setPixelRatio(0.42); sky.sun.castShadow=false; renderer.shadowMap.enabled=false;
    scene.traverse(o=>{ if(o.material) o.material.needsUpdate=true; });
    document.getElementById('btnShadow').classList.remove('on');
  } else if(slowFrames > 150 && degraded===1){
    degraded=2; renderer.setPixelRatio(0.35);
  }
  hourTxt.textContent = fmtHour(state.hour);
  window.__DBG = { sky, state, scene, renderer, terrain };
  window.__DBG = { sky, state, scene, renderer, terrain, army, city, horse, camera, controls };
  window.__SCENE_STATE__ = {
    frame: state.frame, t: +state.t.toFixed(2),
    siege: { phase: PHASES[phaseIdx].id, hour: +state.hour.toFixed(2), horseInsideWalls: !!state.horseInsideWalls },
    troops: { trojan: c.trojan, greek: c.greek }
  };
}

window.addEventListener('resize', ()=>{
  camera.aspect = window.innerWidth/window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  labelRenderer.setSize(window.innerWidth, window.innerHeight);
});

// go
setPhase(0);
state.hour = PHASES[0].hour; hourInput.value = String(state.hour);
tick(steps[6]);
setTimeout(()=>{ document.getElementById('loading').classList.add('done'); }, 350);
frame();
