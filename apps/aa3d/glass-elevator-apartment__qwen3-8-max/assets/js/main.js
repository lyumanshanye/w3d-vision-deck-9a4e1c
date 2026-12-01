import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { buildMaterials } from './materials.js';
import { buildBuilding } from './building.js';
import { buildElevator } from './elevator.js';
import { buildFurniture } from './furniture.js';
import { createPeople } from './people.js';
import { Controller } from './controller.js';
import { partInfo } from './parts.js';
import * as L from './layout.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(0.5);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = false;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.98;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc8d4dc, 90, 260);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 500);
camera.position.set(-34, 20, -32);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(-3, 13.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.52;
controls.minDistance = 2;
controls.maxDistance = 130;
controls.autoRotateSpeed = 0.55;

// ---------------- lights & environment ----------------
const sun = new THREE.DirectionalLight(0xfff1dc, 2.1);
sun.position.set(-42, 52, -34);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
const sc = sun.shadow.camera;
sc.left = -40; sc.right = 40; sc.top = 46; sc.bottom = -14; sc.near = 10; sc.far = 160;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
sun.target.position.set(-2, 10, 0);
scene.add(new THREE.HemisphereLight(0xcfe0f2, 0x77685a, 0.55));
const fill = new THREE.DirectionalLight(0xdfe9f5, 0.5);
fill.position.set(20, 26, -40);
scene.add(fill);

const M = buildMaterials();

// ---------------- selection registry ----------------
const registered = [];
const pickMeshes = [];
export const rootOf = new WeakMap();
function register(obj, id) {
  if (!obj) return;
  obj.userData.partId = id;
  registered.push(obj);
  obj.traverse((o) => { if (o.isMesh) { rootOf.set(o, obj); pickMeshes.push(o); } });
}

// ---------------- world ----------------
const ctrl = new Controller(L.FLOORS);
const building = buildBuilding(M, () => {});
scene.add(building.group);
const elev = buildElevator(M, register);
scene.add(elev.group);

// zone proxies (invisible pick boxes for building areas)
const proxyMeshes = [];
{
  const geo = new THREE.BoxGeometry(1, 1, 1);
  for (const p of building.proxies) {
    const m = new THREE.Mesh(geo, M.probe);
    const c = p.box.getCenter(new THREE.Vector3()), s = p.box.getSize(new THREE.Vector3());
    m.position.copy(c); m.scale.copy(s);
    const id = p.id.replace(/[0-9]+$/g, (mm) => mm);
    m.userData.partId = p.id.startsWith('apt') ? 'apt' : (p.id.startsWith('core') ? 'core' : id.replace(/[0-9]+$/, ''));
    m.userData.proxyName = p.id;
    proxyMeshes.push(m);
    scene.add(m);
  }
}
// register a few static building meshes for picking
building.group.traverse((o) => {
  if (o.isMesh && o.userData.bucketKey === 'shaftGlass') register(o, 'glazing');
});

let people = null;
let furniture = null;

// ---------------- labels ----------------
const labelDefs = [
  ['sheave', 'Drive sheave', () => elev.machinePos, 0],
  ['machine', 'Machine + brake', () => elev.machinePos.clone().add(new THREE.Vector3(0, -0.1, 1.5)), 0],
  ['gov', 'Overspeed governor', () => new THREE.Vector3(L.GOV_X, L.GOV_Y, L.GOV_Z), 0],
  ['govRope', 'Governor rope', () => new THREE.Vector3(L.GOV_X, (L.GOV_Y + L.TEN_Y) / 2, L.GOV_ROPE_Z[0]), 0],
  ['tension', 'Tension sheave', () => new THREE.Vector3(L.GOV_X, L.TEN_Y, L.GOV_Z), 46],
  ['buffers', 'Buffers', () => new THREE.Vector3(-9.8, L.PIT_Y + 0.5, L.CAR_RAIL_Z), 24],
  ['cw', 'Counterweight', () => new THREE.Vector3(L.CW_X0 - 0.2, L.cwBottomFor(ctrl.pos) + 1.2, -6.6), 0],
  ['ropes', 'Hoist ropes', () => new THREE.Vector3(-10.5, Math.min(25, ctrl.pos + 6), -6.45), 0],
  ['rails', 'Guide rails', () => new THREE.Vector3(L.CAR_RAIL_X[1], 8.5, L.CAR_RAIL_Z), 0],
  ['carCab', 'Glass car', () => new THREE.Vector3(-9.8, ctrl.pos + 1.3, -6.0), -26],
  ['safetyGear', 'Safety gear', () => new THREE.Vector3(-9.8, ctrl.pos + 0.2, -6.0), 0],
  ['controller', 'VVVF controller', () => new THREE.Vector3(-8.4, 26.6, -6.45), 0],
  ['beams', 'Machine beams', () => new THREE.Vector3(-10.1, L.BEAM_Y, -7.6), 0],
  ['cable', 'Travelling cable', () => new THREE.Vector3(-8.5, THREE.MathUtils.clamp(ctrl.pos - 2, 1.5, 11), -6.5), -46],
];
const labelEls = {};
for (const [id, text] of labelDefs) {
  const d = document.createElement('div');
  d.className = 'lbl'; d.textContent = text;
  $('labels').appendChild(d);
  labelEls[id] = d;
}
let labelsOn = true;

// ---------------- highlight ----------------
const hlBox = new THREE.BoxHelper(new THREE.Object3D(), 0x35e0ff);
hlBox.visible = false;
scene.add(hlBox);
let selected = null;   // {obj, id}
const hlTarget = new THREE.Object3D();

function select(obj, id) {
  selected = obj ? { obj, id } : null;
  if (!obj) { hlBox.visible = false; $('info').classList.remove('on'); return; }
  const [name, cat, text] = partInfo(id);
  $('infoName').textContent = name;
  $('infoCat').textContent = cat;
  $('infoText').textContent = text;
  $('info').classList.add('on');
  hlBox.visible = true;
  hlBox.setFromObject(obj);
}

// ---------------- picking ----------------
const ray = new THREE.Raycaster();
const ptr = new THREE.Vector2();
let hoverBtn = null;
function pickAt(cx, cy) {
  ptr.x = (cx / innerWidth) * 2 - 1;
  ptr.y = -(cy / innerHeight) * 2 + 1;
  ray.setFromCamera(ptr, camera);
  const hitsBtn = ray.intersectObjects(pickMeshes.filter((m) => m.userData.type), false);
  if (hitsBtn.length) return { btn: hitsBtn[0].object };
  const hits = ray.intersectObjects(pickMeshes, false);
  let fallback = null, opaque = null;
  for (const h of hits) {
    const root = rootOf.get(h.object) || h.object;
    if (!root.userData.partId) continue;
    if (!fallback) fallback = { obj: root, id: root.userData.partId, d: h.distance };
    const mat = h.object.material;
    if (!(mat && mat.transparent)) { opaque = { obj: root, id: root.userData.partId, d: h.distance }; break; }
  }
  const prox = ray.intersectObjects(proxyMeshes, false);
  const pH = prox[0] ? { obj: prox[0].object, id: prox[0].object.userData.partId, d: prox[0].distance } : null;
  if (opaque && (!pH || opaque.d < pH.d)) return opaque;
  if (pH) return pH;
  if (fallback) return fallback;
  return null;
}

renderer.domElement.addEventListener('pointermove', (e) => {
  if (e.buttons) return;
  const r = pickAt(e.clientX, e.clientY);
  const tip = $('tip');
  if (r && r.btn) {
    const u = r.btn.userData;
    tip.textContent = u.type === 'car' ? `Car call: floor ${u.floor}` : u.type === 'hall' ? `Landing ${u.floor}: ${u.dir}` : u.type === 'doorOpen' ? 'Door open' : u.type === 'doorClose' ? 'Door close' : '';
    tip.style.display = 'block'; tip.style.left = (e.clientX + 14) + 'px'; tip.style.top = (e.clientY + 10) + 'px';
    renderer.domElement.style.cursor = 'pointer';
    hoverBtn = r.btn;
  } else if (r && r.id) {
    const [name] = partInfo(r.id);
    tip.textContent = name; tip.style.display = 'block';
    tip.style.left = (e.clientX + 14) + 'px'; tip.style.top = (e.clientY + 10) + 'px';
    renderer.domElement.style.cursor = 'crosshair';
    hoverBtn = null;
  } else { tip.style.display = 'none'; renderer.domElement.style.cursor = 'grab'; hoverBtn = null; }
});
let downXY = null;
renderer.domElement.addEventListener('pointerdown', (e) => { downXY = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downXY) return;
  const moved = Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]);
  downXY = null;
  if (moved > 6) return;
  const r = pickAt(e.clientX, e.clientY);
  if (r && r.btn) { pressButton(r.btn); return; }
  if (r && r.id) select(r.obj, r.id);
  else select(null);
});

function pressButton(btn) {
  const u = btn.userData;
  if (u.type === 'car') callCar(u.floor);
  else if (u.type === 'hall') callHall(u.floor, u.dir);
  else if (u.type === 'doorOpen') ctrl.holdOpen = 4;
  else if (u.type === 'doorClose') { if (ctrl.mode === 'door' && ctrl.doorPhase === 'open') { ctrl.doorPhase = 'closing'; ctrl.doorT = 0; } }
  userTakeover();
}
function callCar(f) { ctrl.requestCar(f); flash($('b-car-' + f)); }
function callHall(f, d) { ctrl.requestHall(f, d); flash($('b-hall-' + f + '-' + d)); if (people) people.spawnWaiting(f, d, 1 + Math.floor(Math.random() * L.FLOORS)); }
function flash(el) { if (!el) return; el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 350); }

// ---------------- camera modes ----------------
const MODES = {
  outside: { pos: new THREE.Vector3(-34, 20, -32), tgt: new THREE.Vector3(-3, 13.5, 0) },
  machine: { pos: new THREE.Vector3(-17.5, 32.0, -14.5), tgt: new THREE.Vector3(-10.3, 28.6, -6.5) },
  cw: { pos: new THREE.Vector3(-14.5, 14, -12), tgt: new THREE.Vector3(-11.3, 12, -6.6), follow: 'cw' },
  pit: { pos: new THREE.Vector3(-15.0, 1.4, -12.6), tgt: new THREE.Vector3(-10.4, -1.0, -6.6) },
  chase: { pos: new THREE.Vector3(-17.5, 7.6, -15.5), tgt: new THREE.Vector3(-9.8, 6, -6.0), follow: 'car' },
  ride: { pos: null, tgt: null },
};
let mode = 'outside';
let camBlend = 0;
let camFrom = { p: new THREE.Vector3(), t: new THREE.Vector3() };
let rideYaw = Math.PI, ridePitch = -0.05;
function setMode(m) {
  mode = m;
  document.querySelectorAll('.cam').forEach((b) => b.classList.toggle('on', b.dataset.mode === m));
  camFrom.p.copy(camera.position); camFrom.t.copy(controls.target);
  camBlend = 0;
  controls.enabled = m !== 'ride';
  if (m !== 'outside') controls.autoRotate = false;
  if (m === 'ride') { rideYaw = 0.35; ridePitch = -0.05; }
  $('ridelook').style.display = m === 'ride' ? 'block' : 'none';
}
function goCam(m) {
  setMode(m);
  const md = MODES[m];
  if (md && md.pos) { camera.position.copy(md.pos); controls.target.copy(md.tgt); camBlend = 1; controls.update(); }
}
document.querySelectorAll('.cam').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

addEventListener('ev-clear-select', () => select(null));
let dragLook = false, lx = 0, ly = 0;
renderer.domElement.addEventListener('pointerdown', (e) => { if (mode === 'ride') { dragLook = true; lx = e.clientX; ly = e.clientY; } });
addEventListener('pointerup', () => { dragLook = false; });
addEventListener('pointermove', (e) => {
  if (mode === 'ride' && dragLook) {
    rideYaw -= (e.clientX - lx) * 0.004;
    ridePitch = clamp(ridePitch - (e.clientY - ly) * 0.003, -1.2, 1.2);
    lx = e.clientX; ly = e.clientY;
  }
});

// ---------------- UI wiring ----------------
for (let f = 1; f <= L.FLOORS; f++) {
  $('b-car-' + f).addEventListener('click', () => { callCar(f); userTakeover(); });
  const up = $('b-hall-' + f + '-up'), dn = $('b-hall-' + f + '-down');
  if (up) up.addEventListener('click', () => { callHall(f, 'up'); userTakeover(); });
  if (dn) dn.addEventListener('click', () => { callHall(f, 'down'); userTakeover(); });
}
$('t-labels').addEventListener('click', (e) => { labelsOn = !labelsOn; e.target.classList.toggle('on', labelsOn); });
let ghost = false;
$('t-ghost').addEventListener('click', (e) => {
  ghost = !ghost; e.target.classList.toggle('on', ghost);
  for (const k of ['concrete', 'plaster', 'brick', 'woodFloor', 'tiles', 'marble', 'furniture']) {
    const m = M[k];
    m.transparent = ghost; m.opacity = ghost ? 0.16 : 1; m.depthWrite = !ghost; m.needsUpdate = true;
  }
});
let ridersOn = true;
$('t-people').addEventListener('click', (e) => { ridersOn = !ridersOn; e.target.classList.toggle('on', ridersOn); });
let simMult = 1;
$('simSpeed').addEventListener('input', (e) => { simMult = parseFloat(e.target.value); $('simSpeedV').textContent = simMult.toFixed(2) + '×'; });
$('replay').addEventListener('click', () => startIntro());
$('takeover').addEventListener('click', () => userTakeover(true));

let introActive = false, introT = 0, introIdx = 0;
const INTRO = [
  [1.2, () => { callHall(1, 'up'); }, 'Landing 1 ▸ UP called — a resident waits at the lobby doors'],
  [8.0, () => { callHall(4, 'up'); }, 'Landing 4 ▸ UP called while the car climbs'],
  [15.0, () => { callHall(7, 'up'); }, 'Landing 7 ▸ UP called — still ahead, so it stays in the up sweep'],
  [24.0, () => { callHall(3, 'down'); }, 'Landing 3 ▸ DOWN called — it will be served on the way back down'],
  [31.0, () => { callCar(9); }, 'Car call 9 registered from inside the cab'],
  [38.0, () => { callHall(6, 'down'); }, 'Landing 6 ▸ DOWN joins the down sweep'],
  [46.0, () => {}, 'Demo complete — the car is yours. Press any button.'],
];
function startIntro() {
  introActive = true; introT = 0; introIdx = 0;
  $('intro').classList.add('on');
  $('takeover').style.display = '';
  if (mode === 'outside') controls.autoRotate = true;
}
function userTakeover(force) {
  if (introActive || force) {
    introActive = false;
    $('intro').classList.remove('on');
    $('takeover').style.display = 'none';
    controls.autoRotate = false;
  }
}
addEventListener('keydown', (e) => {
  const n = parseInt(e.key, 10);
  if (n >= 1 && n <= 9) { callCar(n); userTakeover(); }
});

// ---------------- state probe ----------------
let frame = 0;
const t0 = performance.now();

// ---------------- boot ----------------
const loaderOverlay = $('loading');
Promise.all([
  new HDRLoader().loadAsync('./assets/sky.hdr'),
  buildFurniture(M),
  createPeople(scene, elev.car, { onCarCall: (f) => ctrl.requestCar(f) }),
]).then(([hdr, furn, ppl]) => {
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = hdr;
  scene.background = hdr;
  scene.backgroundIntensity = 1.0;
  furniture = furn; scene.add(furn);
  people = ppl;
  // opening situation: one rider already aboard heading up
  ppl.spawnRider(1, 5, 0);
  ppl.spawnRider(1, 6, 1);
  startIntro();
  loaderOverlay.style.display = 'none';
  renderer.shadowMap.needsUpdate = true;
}).catch((err) => {
  console.error(err);
  loaderOverlay.textContent = 'Failed to load: ' + err.message;
});

// ---------------- loop ----------------
let lastT = performance.now();
let shadowTimer = 0;
let fpsAcc = 0, fpsN = 0, prLevel = 0.5;
const _v = new THREE.Vector3();

function tick() {
  requestAnimationFrame(tick);
  const now = performance.now();
  const nowDelta = (now - lastT) / 1000;
  const dtRaw = Math.min(nowDelta, 0.12);
  lastT = now;
  const dt = dtRaw * simMult;
  frame++;
  const t = (performance.now() - t0) / 1000;

  if (introActive) {
    introT += dt;
    if (mode === 'outside') {
      const k2 = Math.min(1, introT / 40);
      const th = -2.62 + 0.26 * k2, ph = 1.30 + 0.125 * k2, rr = 46;
      camera.position.set(
        controls.target.x + rr * Math.sin(ph) * Math.sin(th),
        controls.target.y + rr * Math.cos(ph),
        controls.target.z + rr * Math.sin(ph) * Math.cos(th));
      camera.lookAt(controls.target);
    }
    while (introIdx < INTRO.length && introT >= INTRO[introIdx][0]) {
      INTRO[introIdx][1]();
      $('introText').textContent = INTRO[introIdx][2];
      $('introStep').textContent = `stop plan ${introIdx + 1}/${INTRO.length}`;
      introIdx++;
      if (introIdx >= INTRO.length) setTimeout(() => { if (introActive) userTakeover(true); }, 6000);
    }
  }

  ctrl.update(dt);
  if (people && ridersOn) people.update(dt, ctrl);
  else if (people) people.update(0, ctrl);
  elev.update(ctrl, dt);

  // visibility of people when toggled off
  if (people) for (const p of people.people) p.obj.visible = ridersOn;

  // ---- cameras ----
  camBlend = Math.min(1, camBlend + dtRaw * 1.4);
  const k = 1 - Math.pow(1 - camBlend, 3);
  if (mode === 'ride') {
    const cp = elev.car.position;
    camera.position.set(cp.x + 0.15, cp.y + 1.55, cp.z + 0.42);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(ridePitch, rideYaw, 0, 'YXZ'));
    camera.quaternion.slerp(q, 0.35);
  } else {
    const md = MODES[mode];
    if (md.follow) {
      const tgt = md.follow === 'cw'
        ? _v.set(L.CW_CX, L.cwBottomFor(ctrl.pos) + 1.3, -6.6)
        : _v.set(-9.8, ctrl.pos + 1.2, -6.0);
      const delta = new THREE.Vector3().subVectors(tgt, controls.target);
      if (camBlend >= 1) { controls.target.add(delta); camera.position.add(delta); }
      else { controls.target.lerp(tgt, k); camera.position.lerpVectors(camFrom.p, md.pos.clone().add(delta), k); }
    } else if (camBlend < 1) {
      camera.position.lerpVectors(camFrom.p, md.pos, k);
      controls.target.lerpVectors(camFrom.t, md.tgt, k);
    }
    controls.update();
  }

  // ---- highlight box follows ----
  if (selected) {
    hlBox.setFromObject(selected.obj);
    hlBox.visible = true;
  }

  // ---- labels ----
  if ((labelsOn || selected) && frame % 2 === 0) {
    for (const [id, text, fn, dy] of labelDefs) {
      const el = labelEls[id];
      const show = labelsOn || (selected && selected.id === id);
      if (!show) { el.style.display = 'none'; continue; }
      const p = fn();
      const wd = p.distanceTo(camera.position);
      p.project(camera);
      if (wd > 45) { el.style.display = 'none'; continue; }
      if (p.z > 1 || p.z < -1) { el.style.display = 'none'; continue; }
      el.style.display = 'block';
      el.style.left = ((p.x * 0.5 + 0.5) * innerWidth) + 'px';
      el.style.top = ((-p.y * 0.5 + 0.5) * innerHeight + (dy || 0)) + 'px';
    }
  } else for (const id in labelEls) labelEls[id].style.display = 'none';

  // ---- HUD ----
  if (frame % 3 === 0) updateHUD();

  // ---- shadows: refresh while anything moves ----
  shadowTimer -= dtRaw;
  if (shadowTimer <= 0 && (Math.abs(ctrl.vel) > 0.01 || ctrl.doors !== 'closed')) {
    renderer.shadowMap.needsUpdate = true;
    shadowTimer = 0.45;
  }

  renderer.render(scene, camera);

  // adaptive resolution
  fpsAcc += nowDelta; fpsN++;
  if (fpsAcc > 2.5) {
    const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
    if (fps < 11 && prLevel > 0.45) { prLevel = Math.max(0.45, prLevel - 0.05); renderer.setPixelRatio(prLevel); }
    else if (fps > 30 && prLevel < 0.6) { prLevel = Math.min(0.6, prLevel + 0.05); renderer.setPixelRatio(prLevel); }
  }

  window.__SCENE_STATE__ = {
    frame, t,
    elevator: {
      floor: ctrl.floor,
      positionM: +ctrl.pos.toFixed(3),
      speedMs: +Math.abs(ctrl.vel).toFixed(3),
      direction: ctrl.mode === 'run' ? ctrl.dir : (ctrl.vel > 0.01 ? 'up' : ctrl.vel < -0.01 ? 'down' : 'idle'),
      doors: ctrl.doors,
      queue: ctrl.queue(),
    },
    camera: mode,
    calls: { car: [...ctrl.carCalls].sort(), up: [...ctrl.hallUp].sort(), down: [...ctrl.hallDown].sort() },
  };
}

const hudCache = {};
function setTxt(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function updateHUD() {
  setTxt('hFloor', String(ctrl.floor));
  const dirSym = ctrl.mode === 'run' ? (ctrl.dir === 'up' ? '▲' : '▼') : '•';
  setTxt('hDir', dirSym + ' ' + (ctrl.mode === 'run' ? ctrl.dir.toUpperCase() : 'IDLE'));
  setTxt('hDoors', ctrl.doors.toUpperCase() + (ctrl.doors === 'opening' || ctrl.doors === 'closing' ? ' ' + Math.round(ctrl.doorF * 100) + '%' : ''));
  setTxt('hSpeed', Math.abs(ctrl.vel).toFixed(2) + ' m/s');
  setTxt('hPos', ctrl.pos.toFixed(2) + ' m');
  setTxt('hLoad', (450 + (people ? people.riders() : 0) * 75) + ' kg');
  setTxt('hRope', (Math.abs(ctrl.vel)).toFixed(2) + ' m/s');
  setTxt('hRpm', Math.round(Math.abs(ctrl.vel) / L.SHEAVE_R / (2 * Math.PI) * 60) + ' rpm');
  setTxt('hMotor', Math.round(Math.abs(ctrl.vel) / L.SHEAVE_R / (2 * Math.PI) * 60 * 32) + ' rpm');
  setTxt('hBrake', Math.abs(ctrl.vel) < 0.02 && ctrl.mode !== 'run' ? 'SET (holding)' : 'RELEASED');
  setTxt('hTrips', String(ctrl.trips));
  const q = ctrl.queue();
  setTxt('hQueue', q.length ? q.join(' → ') : '—');
  setTxt('hCarCalls', [...ctrl.carCalls].sort((a, b) => a - b).join(', ') || '—');
  setTxt('hUp', [...ctrl.hallUp].sort((a, b) => a - b).join(', ') || '—');
  setTxt('hDown', [...ctrl.hallDown].sort((a, b) => a - b).join(', ') || '—');
  // button lamps in HTML panel
  for (let f = 1; f <= L.FLOORS; f++) {
    const cb = $('b-car-' + f);
    cb.classList.toggle('lit', ctrl.carCalls.has(f));
    const up = $('b-hall-' + f + '-up'); if (up) up.classList.toggle('lit', ctrl.hallUp.has(f));
    const dn = $('b-hall-' + f + '-down'); if (dn) dn.classList.toggle('lit', ctrl.hallDown.has(f));
  }
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

window.__DBG = { renderer, scene, camera, ctrl, elev, controls, proxyMeshes, pickAt, goCam, setMode, get people(){return people;}, takeover: () => userTakeover(true), dbgPick: (x, y) => { ptr.x = (x / innerWidth) * 2 - 1; ptr.y = -(y / innerHeight) * 2 + 1; ray.setFromCamera(ptr, camera); const h = ray.intersectObjects(pickMeshes, false).slice(0, 6); return h.map((i) => ({ id: (rootOf.get(i.object) || i.object).userData.partId || i.object.name, d: +i.distance.toFixed(2), p: [i.point.x, i.point.y, i.point.z].map((v) => +v.toFixed(2)) })); }, look: (p, t) => { setMode("outside"); camera.position.set(p[0], p[1], p[2]); controls.target.set(t[0], t[1], t[2]); camBlend = 1; controls.update(); } };
tick();
