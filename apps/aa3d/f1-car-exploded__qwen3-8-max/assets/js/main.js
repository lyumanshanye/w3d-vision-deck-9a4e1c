// ---------------------------------------------------------------------------
// F1 2026 interactive technical demonstrator - application core
// Regulation packs: 2026 (default, current season) and 2025 (previous
// ground-effect generation) - every component, label and limit follows the
// selected pack.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { buildCar } from './car.js';
import { buildTrack, buildScenery, solveLap } from './track.js';
import { makeCarModel, makeSim } from './sim.js';
import { glowTexture, clamp, lerp, damp, easeInOut, smooth } from './util.js';

const $ = id => document.getElementById(id);

const REGS = {
  2026: {
    year: 2026, mass: 768, rearRollR: 0.348, mguK: 350, mguH: false,
    esPerLap: 8.5, fuel: 70, activeAero: true, drs: false,
    tyreBand: '#e0312e', width: 1.90, wheelbase: 3.40,
    title: '2026 FIA Formula One Technical Regulations',
  },
  2025: {
    year: 2025, mass: 798, rearRollR: 0.352, mguK: 120, mguH: true,
    esPerLap: 4.0, fuel: 110, activeAero: false, drs: true,
    tyreBand: '#e6c419', width: 2.00, wheelbase: 3.60,
    title: '2025 FIA Formula One Technical Regulations',
  },
};
let currentReg = 2026;

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.0));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = false;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('scene').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc2d6e4, 900, 5200);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.06, 12000);
camera.position.set(8, 3, 14);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enabled = false;

// ---------------------------------------------------------------- lights
const hemiRef = new THREE.HemisphereLight(0xc4dcee, 0x59615a, 1.35);
scene.add(hemiRef);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.7);
sun.position.set(60, 90, 30);
sun.castShadow = false;
sun.shadow.mapSize.set(1024, 1024);
const sc = sun.shadow.camera;
sc.left = -8; sc.right = 8; sc.top = 8; sc.bottom = -8; sc.near = 20; sc.far = 260;
sun.shadow.bias = -0.0009;
scene.add(sun, sun.target);
const studioFill = new THREE.DirectionalLight(0xdfeaff, 1.1);
studioFill.position.set(-30, 40, -25);
studioFill.visible = false;
scene.add(studioFill);

// ---------------------------------------------------------------- textures
const texLoader = new THREE.TextureLoader();
function loadTex(p, srgb = true) {
  const t = texLoader.load(p);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const asphalt = {
  color: loadTex('./assets/track/asphalt_color.jpg'),
};
asphalt.color.repeat.set(2, 1);

// environment
new HDRLoader().load('./assets/sky_day.hdr', h => {
  h.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(h).texture;
  skyTex = h; skyFog = new THREE.Color(0xc2d6e4);
  if (UI.mode !== 'studio') scene.background = h;
  pmrem.dispose();
  $('loader').classList.add('gone');
});
setTimeout(() => $('loader').classList.add('gone'), 7000);

// ---------------------------------------------------------------- circuit
const track = buildTrack(asphalt);
scene.add(track.group);
scene.add(buildScenery(track, [], []));

// studio technical bay
const STUDIO = new THREE.Vector3(2600, 0, 2600);
const studio = new THREE.Group();
studio.position.copy(STUDIO);
{
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000),
    new THREE.MeshLambertMaterial({ color: 0x0e1116 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.06;
  studio.add(ground);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 13, 0.4, 64),
    new THREE.MeshStandardMaterial({ color: 0x171b21, roughness: 0.4, metalness: 0.4 }));
  disc.position.y = -0.2; disc.receiveShadow = true;
  studio.add(disc);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(11.2, 0.05, 8, 96),
    new THREE.MeshBasicMaterial({ color: 0x19e3c4 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.012; studio.add(ring);
  const grid = new THREE.GridHelper(24, 24, 0x2c3644, 0x1a212b);
  grid.position.y = 0.014; studio.add(grid);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + 0.5;
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(6, 3.2),
      new THREE.MeshBasicMaterial({ color: 0xdfeaf2 }));
    panel.position.set(Math.cos(a) * 13, 5, Math.sin(a) * 13);
    panel.lookAt(0, 2.5, 0);
    studio.add(panel);
  }
}
studio.visible = false;
scene.add(studio);

// ---------------------------------------------------------------- car rigs
const carRig = new THREE.Group();
scene.add(carRig);
const PACKS = {};
function ensurePack(year) {
  if (PACKS[year]) return PACKS[year];
  const reg = REGS[year];
  const car = buildCar(reg);
  const model = makeCarModel(reg);
  const lap = solveLap(track.S, track.N, track.L, model);
  const sim = makeSim(model, track, lap);
  sim.pos.copy(track.S[0].p); sim.heading = track.S[0].heading;
  car.root.visible = year === currentReg;
  carRig.add(car.root);
  PACKS[year] = { reg, car, model, lap, sim };
  buildPartUI(PACKS[year]);
  return PACKS[year];
}
ensurePack(2026);
let A = PACKS[2026];

// contact shadow blob
const blobPivot = new THREE.Group();
const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 6.2),
  new THREE.MeshBasicMaterial({ map: glowTexture(128, [10, 10, 10]), transparent: true, opacity: 0.6, depthWrite: false }));
blob.rotation.x = -Math.PI / 2; blob.position.y = 0.035;
blobPivot.add(blob); scene.add(blobPivot);

// ---------------------------------------------------------------- energy flows
class Flow {
  constructor(colorA, colorB) {
    this.mat = new THREE.LineBasicMaterial({ color: colorA, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(14 * 3), 3));
    this.line = new THREE.Line(g, this.mat);
    this.line.frustumCulled = false;
    this.line.renderOrder = 20;
    scene.add(this.line);
    this.packets = [];
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(64, [120, 255, 220]), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
      s.scale.setScalar(0.15);
      s.renderOrder = 21;
      this.packets.push(s); scene.add(s);
    }
    this.colA = new THREE.Color(colorA); this.colB = new THREE.Color(colorB);
    this.t = Math.random();
  }
  setVisible(v) { this.line.visible = v; this.packets.forEach(p => p.visible = v); }
  update(a, b, amount, dt, lift = 0.12) {
    if (!this.line.visible) return;
    const pa = a.getWorldPosition(new THREE.Vector3());
    const pb = b.getWorldPosition(new THREE.Vector3());
    const mid = pa.clone().add(pb).multiplyScalar(0.5); mid.y += lift;
    const pos = this.line.geometry.attributes.position;
    for (let i = 0; i < 14; i++) {
      const t = i / 13, it = 1 - t;
      pos.setXYZ(i, it * it * pa.x + 2 * it * t * mid.x + t * t * pb.x,
        it * it * pa.y + 2 * it * t * mid.y + t * t * pb.y,
        it * it * pa.z + 2 * it * t * mid.z + t * t * pb.z);
    }
    pos.needsUpdate = true;
    const mag = clamp(Math.abs(amount), 0, 1);
    this.mat.opacity = mag * 0.8;
    this.mat.color.copy(amount >= 0 ? this.colA : this.colB);
    this.t = (this.t + dt * (0.35 + mag * 1.4) * (amount >= 0 ? 1 : -1) + 1) % 1;
    for (let i = 0; i < this.packets.length; i++) {
      let t = (this.t + i / 4) % 1; if (amount < 0) t = 1 - t;
      const it = 1 - t;
      this.packets[i].position.set(it * it * pa.x + 2 * it * t * mid.x + t * t * pb.x,
        it * it * pa.y + 2 * it * t * mid.y + t * t * pb.y,
        it * it * pa.z + 2 * it * t * mid.z + t * t * pb.z);
      this.packets[i].material.opacity = mag * 0.85;
      this.packets[i].material.color.copy(this.mat.color);
    }
  }
}
const flows = {
  esMguk: new Flow(0x25f0c8, 0xffb03a),
  mgukIce: new Flow(0x25f0c8, 0x59d8ff),
  fuelIce: new Flow(0x8ef05a, 0x8ef05a),
  iceTurbo: new Flow(0xff7a2a, 0xff7a2a),
  turboEs: new Flow(0xffd23a, 0xffd23a),
};

// ---------------------------------------------------------------- UI state
const UI = {
  mode: 'lap', cam: 'chase', explode: 0, explodeTarget: 0,
  speed: 1, paused: false, selected: null, isolate: false, labels: true,
  drive: false, studioMix: 0, intro: true, introT: 0, slowmo: false, userCam: false, xray: true,
};
window.UI = UI;

function buildPartUI(pack) {
  for (const p of pack.car.parts) {
    const d = document.createElement('div');
    d.className = 'plabel';
    d.innerHTML = `<span class="dot"></span>${p.label}`;
    d.addEventListener('pointerdown', e => { e.stopPropagation(); selectPart(p.id); });
    document.getElementById('labels').appendChild(d);
    p.el = d;
    const b = document.createElement('button');
    b.className = 'partRow'; b.textContent = p.label; b.dataset.id = p.id;
    b.addEventListener('click', () => selectPart(p.id, true));
    b.addEventListener('mouseenter', () => hoverPart(p.id));
    b.addEventListener('mouseleave', () => hoverPart(null));
    p.row = b;
  }
}
function refreshPartsList() {
  const list = $('partsList');
  list.innerHTML = '';
  for (const p of A.car.parts) list.appendChild(p.row);
  for (const p of A.car.parts) p.row.classList.toggle('sel', p.id === UI.selected);
  $('partCount').textContent = `${A.car.parts.length} parts`;
}
refreshPartsList();

let hoverId = null;
function hoverPart(id) {
  hoverId = id;
  for (const p of A.car.parts) p.row.classList.toggle('hover', p.id === id);
}
function selectPart(id, focus) {
  UI.selected = (UI.selected === id) ? null : id;
  for (const p of A.car.parts) p.row.classList.toggle('sel', p.id === UI.selected);
  $('partCount').textContent = `${A.car.parts.length} parts`;
  const p = A.car.parts.find(x => x.id === UI.selected);
  if (p) {
    $('partTitle').textContent = p.label;
    $('partDesc').textContent = p.desc;
    $('partCard').classList.add('on');
    if (focus && UI.mode === 'studio') UI.cam = 'part';
  } else $('partCard').classList.remove('on');
  applyIsolate();
}
window.selectPart = selectPart;

const ghostMat = new THREE.MeshBasicMaterial({ color: 0x3fa8bd, transparent: true, opacity: 0.05, depthWrite: false });
const PU_SET = ['ice', 'turbo', 'mguk', 'es', 'fuelcell', 'exhaust', 'ce'];
function applyIsolate() {
  const puFocus = UI.cam === 'pu' && UI.mode === 'studio';
  for (const pack of Object.values(PACKS)) for (const p of pack.car.parts) {
    const ghosted = (UI.isolate && UI.selected && p.id !== UI.selected) || (puFocus && !PU_SET.includes(p.id));
    p.group.traverse(o => {
      if (!o.isMesh) return;
      if (ghosted) {
        if (!o.userData.origMat) o.userData.origMat = o.material;
        o.material = ghostMat;
      } else if (o.userData.origMat) { o.material = o.userData.origMat; o.userData.origMat = null; }
    });
  }
}

function setReg(year) {
  if (year === currentReg) return;
  const keep = { s: A.sim.s, v: A.sim.v, soc: A.sim.soc };
  A.car.root.visible = false;
  currentReg = year;
  A = ensurePack(year);
  mapBase = null;
  A.car.root.visible = true;
  A.sim.s = keep.s; A.sim.v = keep.v; A.sim.soc = keep.soc;
  UI.selected = null; applyIsolate();
  refreshPartsList();
  $('regTitle').textContent = A.reg.title;
  $('regBadge').textContent = `${year} SPEC`;
  $('regSel').value = String(year);
  document.documentElement.dataset.reg = String(year);
  $('partCard').classList.remove('on');
  flows.turboEs.setVisible(A.reg.mguH);
}
window.setReg = setReg;

// ---------------------------------------------------------------- explode
function updateExplode(dt) {
  UI.explode = damp(UI.explode, UI.explodeTarget, 3.0, dt);
  if (Math.abs(UI.explode - UI.explodeTarget) < 0.0015) UI.explode = UI.explodeTarget;
  for (const p of A.car.parts) {
    const k = easeInOut(clamp((UI.explode - p.t0) / Math.max(1e-4, p.t1 - p.t0), 0, 1));
    p.group.position.copy(p.basePos).addScaledVector(p.offset, k);
    p.k = k;
  }
  const sl = document.getElementById('rngExplode');
  if (Math.abs(parseFloat(sl.value) - UI.explodeTarget) > 0.005) {
    sl.value = UI.explodeTarget;
    document.getElementById('explodeVal').textContent = `${Math.round(UI.explodeTarget * 100)}%`;
  }
}

// ---------------------------------------------------------------- cameras
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion();
const carFwd = new THREE.Vector3();
function placeCamera(dt) {
  carFwd.set(Math.sin(A.sim.heading), 0, Math.cos(A.sim.heading));
  if (UI.mode === 'studio') carFwd.set(0, 0, 1);
  const target = tmpV.copy(carRig.position); target.y += 0.55;
  const sim = A.sim;
  switch (UI.cam) {
    case 'chase': {
      const p = target.clone().addScaledVector(carFwd, -(6.2 + sim.v * 0.035));
      p.y = carRig.position.y + 2.0 + sim.v * 0.012;
      camera.position.lerp(p, 1 - Math.exp(-6 * dt));
      camera.lookAt(target.clone().addScaledVector(carFwd, 6 + sim.v * 0.12));
      camera.fov = 55 + sim.v * 0.14; break;
    }
    case 'onboard': {
      camera.position.copy(carRig.localToWorld(new THREE.Vector3(0, 1.04, -0.16)));
      camera.up.set(0, 1, 0);
      camera.lookAt(carRig.localToWorld(new THREE.Vector3(0, 0.70, 7.0)));
      camera.rotateZ(clamp(-sim.latG * 0.006, -0.06, 0.06));
      camera.fov = 70; break;
    }
    case 'cockpit': {
      camera.position.copy(carRig.localToWorld(new THREE.Vector3(0, 0.88, 0.02)));
      camera.up.set(0, 1, 0);
      camera.lookAt(carRig.localToWorld(new THREE.Vector3(sim.steer * 1.4, 0.66, 7.0)));
      camera.rotateZ(clamp(-sim.latG * 0.010, -0.10, 0.10));
      camera.fov = 74; break;
    }
    case 'trackside': {
      const si = Math.round((((A.sim.s + 70) % track.L) / track.L) * track.N) % track.N;
      const s = track.S[si];
      const nx = -s.tan.z, nz = s.tan.x;
      const want = new THREE.Vector3(s.p.x + nx * 8, s.p.y + 1.4, s.p.z + nz * 8);
      camera.position.lerp(want, 1 - Math.exp(-3 * dt));
      camera.lookAt(carRig.position.x, carRig.position.y + 0.4, carRig.position.z);
      camera.fov = 40; break;
    }
    case 'pu': {
      const g = A.car.pu.groups;
      const c = new THREE.Vector3()
        .addScaledVector(g.ice.getWorldPosition(new THREE.Vector3()), 0.55)
        .addScaledVector(g.turbo.getWorldPosition(new THREE.Vector3()), 0.25)
        .addScaledVector(g.mguk.getWorldPosition(new THREE.Vector3()), 0.20);
      const d = 1.25 + UI.explode * 0.95;
      camera.position.lerp(c.clone().add(new THREE.Vector3(0.62, 0.42, 0.86).normalize().multiplyScalar(d)), 1 - Math.exp(-4 * dt));
      camera.lookAt(c);
      camera.fov = 45; break;
    }
    case 'part': {
      const p = A.car.parts.find(x => x.id === UI.selected);
      if (!p) { UI.cam = 'orbit'; break; }
      const box = new THREE.Box3().setFromObject(p.group);
      const c = box.getCenter(new THREE.Vector3());
      const r = Math.max(1.5, box.getSize(new THREE.Vector3()).length() * 0.95);
      camera.position.lerp(c.clone().add(new THREE.Vector3(0.8, 0.45, 1).normalize().multiplyScalar(r)), 1 - Math.exp(-4 * dt));
      camera.lookAt(c);
      camera.fov = 42; break;
    }
    case 'orbit': {
      if (!controls.enabled) {
        controls.target.copy(target);
        camera.position.copy(target.clone().add(new THREE.Vector3(5.5, 3.2, 7.5)));
      }
      controls.enabled = true;
      const d = target.clone().sub(controls.target);
      if (d.length() > 1.5) { camera.position.add(d); controls.target.copy(target); }
      else controls.target.lerp(target, 0.25);
      controls.update();
      return;
    }
  }
  controls.enabled = false;
  camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------- minimap
const hudMap = $('map');
const mapCtx = hudMap.getContext('2d');
let mapBase = null;
function buildMapBase() {
  const w = hudMap.width, h = hudMap.height;
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const s of track.S) { minX = Math.min(minX, s.p.x); maxX = Math.max(maxX, s.p.x); minZ = Math.min(minZ, s.p.z); maxZ = Math.max(maxZ, s.p.z); }
  const pad = 12, scl = Math.min((w - pad * 2) / (maxX - minX), (h - pad * 2) / (maxZ - minZ));
  const ox = (w - (maxX - minX) * scl) / 2 - minX * scl, oz = (h - (maxZ - minZ) * scl) / 2 - minZ * scl;
  const toXY = (x, z) => [x * scl + ox, z * scl + oz];
  const off = document.createElement('canvas'); off.width = w; off.height = h;
  const o = off.getContext('2d');
  o.lineJoin = 'round'; o.lineCap = 'round';
  const path = () => { o.beginPath(); track.S.forEach((s, i) => { const [x, y] = toXY(s.p.x, s.p.z); i ? o.lineTo(x, y) : o.moveTo(x, y); }); o.closePath(); };
  o.strokeStyle = '#414c59'; o.lineWidth = 8; path(); o.stroke();
  o.strokeStyle = '#141920'; o.lineWidth = 5.5; path(); o.stroke();
  const zone = (zs, col) => {
    o.strokeStyle = col; o.lineWidth = 2.2;
    for (const [a, b] of zs) {
      o.beginPath();
      const i0 = Math.round(a / track.L * track.N), i1 = Math.round(b / track.L * track.N);
      for (let i = i0; i <= i1; i++) {
        const q = track.S[((i % track.N) + track.N) % track.N];
        const [x, y] = toXY(q.p.x, q.p.z);
        i === i0 ? o.moveTo(x, y) : o.lineTo(x, y);
      }
      o.stroke();
    }
  };
  zone(A.lap.xZones, '#19e3c4');
  zone(A.lap.brakeZones, '#ff4d3d');
  mapBase = { toXY, off };
}
function drawMap() {
  if (!mapBase) buildMapBase();
  mapCtx.clearRect(0, 0, hudMap.width, hudMap.height);
  mapCtx.drawImage(mapBase.off, 0, 0);
  const [x, y] = mapBase.toXY(A.sim.pos.x, A.sim.pos.z);
  mapCtx.fillStyle = '#fff';
  mapCtx.beginPath(); mapCtx.arc(x, y, 3.6, 0, 6.283); mapCtx.fill();
  mapCtx.strokeStyle = '#19e3c4'; mapCtx.lineWidth = 1.5;
  mapCtx.beginPath(); mapCtx.arc(x, y, 6, 0, 6.283); mapCtx.stroke();
}

// ---------------------------------------------------------------- HUD
const hud = {};
['rpmBar', 'gear', 'speed', 'thrBar', 'brkBar', 'ersBar', 'ersTxt', 'socBar', 'socTxt',
  'turbo', 'boost', 'latG', 'lonG', 'lapTime', 'lapNo', 'fuel', 'gdot', 'modeTag', 'iceKw',
  'tyFL', 'tyFR', 'tyRL', 'tyRR', 'bkFL', 'bkFR', 'bkRL', 'bkRR'].forEach(k => hud[k] = $(k));
hud.shift = [...document.querySelectorAll('.shift')];
const fmtTime = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}.${String(Math.floor((t % 1) * 1000)).padStart(3, '0')}`;
let hudTick = 0;
function updateHUD() {
  const sim = A.sim, M = A.model;
  hud.speed.textContent = Math.round(sim.v * 3.6);
  hud.gear.textContent = sim.gear < 0 ? 'N' : sim.gear + 1;
  const rf = clamp((sim.rpm - 3500) / (M.REV_LIMIT - 3500), 0, 1);
  hud.rpmBar.style.transform = `scaleX(${rf.toFixed(3)})`;
  const lim = sim.rpm > M.REV_LIMIT - 200;
  const lit = Math.floor(rf * hud.shift.length);
  for (let i = 0; i < hud.shift.length; i++) {
    hud.shift[i].classList.toggle('on', i < lit || lim);
    hud.shift[i].classList.toggle('flash', lim && (hudTick & 4));
  }
  hud.thrBar.style.transform = `scaleX(${sim.throttle.toFixed(3)})`;
  hud.brkBar.style.transform = `scaleX(${sim.brake.toFixed(3)})`;
  const e = sim.ersKw / A.reg.mguK;
  hud.ersBar.style.transform = `scaleX(${Math.min(1, Math.abs(e)).toFixed(3)})`;
  hud.ersBar.style.background = e >= 0 ? 'linear-gradient(90deg,#0fd6b0,#7dfce4)' : 'linear-gradient(90deg,#ff9a2a,#ffd23a)';
  hud.ersTxt.textContent = `${sim.ersKw >= 0 ? 'DEPLOY' : 'HARVEST'} ${Math.abs(Math.round(sim.ersKw))} kW`;
  hud.socBar.style.transform = `scaleX(${sim.soc.toFixed(3)})`;
  hud.socTxt.textContent = `${Math.round(sim.soc * 100)}%`;
  hud.turbo.textContent = `${Math.round(sim.turboRpm / 1000)}k rpm`;
  if (hud.iceKw) hud.iceKw.textContent = `${Math.round(sim.iceKw)} kW`;
  hud.boost.textContent = `boost ${sim.boost.toFixed(2)} bar`;
  hud.latG.textContent = `${sim.latG >= 0 ? '+' : ''}${sim.latG.toFixed(1)}`;
  hud.lonG.textContent = `${sim.lonG >= 0 ? '+' : ''}${sim.lonG.toFixed(1)}`;
  hud.lapTime.textContent = fmtTime(sim.lapTime);
  hud.lapNo.textContent = sim.lap;
  hud.fuel.textContent = `${sim.fuel.toFixed(1)} kg`;
  const ty = [hud.tyFL, hud.tyFR, hud.tyRL, hud.tyRR], bk = [hud.bkFL, hud.bkFR, hud.bkRL, hud.bkRR];
  for (let i = 0; i < 4; i++) {
    ty[i].textContent = `${Math.round(sim.tyreTemp[i])}°C`;
    ty[i].style.color = sim.tyreTemp[i] > 108 ? '#ff8a5c' : sim.tyreTemp[i] < 72 ? '#7fb2ff' : '#9df5c9';
    const bt = sim.brakeTemp[i];
    bk[i].textContent = `${Math.round(bt)}°C`;
    bk[i].style.color = bt > 700 ? '#ff5a2a' : bt > 450 ? '#ffb03a' : '#93a1ae';
  }
  hud.gdot.style.transform = `translate(${clamp(sim.latG / 6, -1, 1) * 33}px, ${-clamp(sim.lonG / 6, -1, 1) * 33}px)`;
  const lab = sim.xmode ? (A.reg.activeAero ? 'X-MODE · low drag' : 'DRS OPEN') : (A.reg.activeAero ? 'Z-MODE · downforce' : 'DRS CLOSED');
  hud.modeTag.textContent = lab;
  hud.modeTag.classList.toggle('x', !!sim.xmode);
  drawMap();
}

// ---------------------------------------------------------------- labels
function updateLabels() {
  const showAll = UI.labels && UI.mode === 'studio' && UI.explode > 0.3;
  const puFocus = UI.cam === 'pu' && UI.mode === 'studio';
  for (const p of A.car.parts) {
    const el = p.el;
    const ghosted = (UI.isolate && UI.selected && p.id !== UI.selected) || (puFocus && !PU_SET.includes(p.id));
    const vis = (showAll && !ghosted && (p.k || 0) > 0.45) || (UI.selected === p.id && UI.mode === 'studio');
    if (!vis) { el.style.display = 'none'; continue; }
    p.group.getWorldPosition(tmpV); tmpV.y += 0.3;
    tmpV2.copy(tmpV).project(camera);
    if (tmpV2.z > 1 || tmpV2.z < -1) { el.style.display = 'none'; continue; }
    el.style.display = 'flex';
    el.style.left = `${((tmpV2.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px`;
    el.style.top = `${((-tmpV2.y * 0.5 + 0.5) * innerHeight).toFixed(1)}px`;
    el.classList.toggle('sel', UI.selected === p.id);
  }
  // hide labels of the inactive pack
  for (const pack of Object.values(PACKS)) if (pack !== A)
    for (const p of pack.car.parts) p.el.style.display = 'none';
}

// ---------------------------------------------------------------- per-frame car updates
function updateXray() {
  const on = UI.xray && UI.mode === 'studio';
  for (const pack of Object.values(PACKS))
    for (const msh of pack.car.pu.shellMeshes) msh.visible = !on;
}
function updateBrakeGlow() {
  for (let i = 0; i < 4; i++) {
    const mat = A.car.brakeDiscs[i];
    const t = A.sim.brakeTemp[i];
    const k = clamp((t - 520) / 460, 0, 1);
    mat.emissiveIntensity = k * 2.6;
    mat.emissive.setRGB(1.0, 0.20 + 0.42 * k, 0.04 + 0.10 * k);
  }
}
function updateAero(dt) {
  const sim = A.sim;
  sim.drs = damp(sim.drs, sim.xTarget, 7, dt);
  const k = sim.drs;
  const reg = A.reg;
  A.car.wingFlaps.front.rotation.x = reg.activeAero ? -0.40 * k : 0;
  A.car.wingFlaps.rear.rotation.x = -0.58 * k;
  A.car.steeringWheel.rotation.z = sim.steer * 0.9;
}
function updateWheels(dt) {
  const sim = A.sim;
  for (const w of A.car.wheels) {
    const r = w.front ? A.model.rearR - 0.013 : A.model.rearR;
    w.spin.rotation.x -= (sim.v / r) * dt;
    if (w.front) w.group.rotation.y = sim.steer * 0.42;
  }
  for (let i = 0; i < 4; i++) {
    const d = A.car.discMeshes[i];
    d.userData.spin = (d.userData.spin || 0) - (sim.v / A.model.rearR) * dt;
    d.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), d.userData.spin);
    d.quaternion.multiply(tmpQ2.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
  }
}

// ---------------------------------------------------------------- intro
const INTRO = [
  { t: 0, cam: 'chase', txt: 'Assembled car on a flying lap — Circuit de Rivazza (stylised original circuit)' },
  { t: 8, cam: 'onboard', txt: 'Onboard halo cam: active aero in Z-mode, MGU-K deploying from the energy store' },
  { t: 15, cam: 'chase', txt: 'Braking zone: carbon-carbon discs glowing, MGU-K harvesting into the ES' },
  { t: 22, cam: 'orbit', studio: true, txt: 'Pausing into the technical bay…' },
  { t: 25, cam: 'orbit', txt: 'Exploded view: every assembly slides out along its real build axis, staged so nothing collides' },
  { t: 37, cam: 'pu', txt: 'Power unit in slow motion: crankshaft, pistons, valve train, turbo and energy flow' },
  { t: 49, cam: 'orbit', txt: 'Your turn — pick and isolate parts, change playback speed, switch regulation pack, or drive it' },
];
function updateIntro(dt) {
  if (!UI.intro) return;
  UI.introT += dt;
  let idx = 0;
  for (let i = 0; i < INTRO.length; i++) if (UI.introT >= INTRO[i].t) idx = i;
  const step = INTRO[idx];
  if (!UI.userCam && UI.cam !== step.cam) UI.cam = step.cam;
  if (step.studio && UI.mode !== 'studio') setMode('studio');
  if (idx >= 4 && UI.mode === 'studio') UI.explodeTarget = 1;
  if (idx >= 4 && !UI.slowmo) { UI.slowmo = true; $('btnSlow').classList.add('on'); }
  $('caption').textContent = step.txt;
  $('caption').classList.add('on');
  if (UI.introT > INTRO[INTRO.length - 1].t + 7) endIntro();
}
function endIntro() { UI.intro = false; $('caption').classList.remove('on'); }

// ---------------------------------------------------------------- modes
let skyTex = null, skyFog = null;
function setMode(mode) {
  UI.mode = mode;
  const studioMode = mode === 'studio';
  if (studioMode) {
    scene.background = new THREE.Color(0x0b1016);
    scene.fog.color.set(0x0b1016);
    scene.fog.near = 60; scene.fog.far = 260;
  } else if (skyTex) {
    scene.background = skyTex;
    scene.fog.color.copy(skyFog);
    scene.fog.near = 900; scene.fog.far = 5200;
  }
  studio.visible = studioMode;
  studioFill.visible = studioMode;
  hemiRef.intensity = studioMode ? 2.0 : 1.35;
  $('explodeRow').classList.toggle('on', studioMode);
  UI.drive = false; syncDrive();
  if (!studioMode) {
    UI.explodeTarget = 0;
    UI.selected = null; applyIsolate();
    $('partCard').classList.remove('on');
    UI.slowmo = false; $('btnSlow').classList.remove('on');
  } else {
    UI.slowmo = true; $('btnSlow').classList.add('on');
  }
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
}

const rigQ = new THREE.Quaternion(), rigP = new THREE.Vector3();
function updateRig(dt) {
  UI.studioMix = damp(UI.studioMix, UI.mode === 'studio' ? 1 : 0, 2.4, dt);
  const m = smooth(clamp(UI.studioMix, 0, 1));
  tmpQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), A.sim.heading);
  tmpV.set(A.sim.pos.x, A.sim.pos.y, A.sim.pos.z);
  rigQ.identity().slerp(tmpQ, 1 - m);
  rigP.copy(STUDIO).lerp(tmpV, 1 - m);
  carRig.position.copy(rigP);
  carRig.quaternion.copy(rigQ);
  sun.position.set(carRig.position.x + 45, 95, carRig.position.z + 25);
  sun.target.position.copy(carRig.position);
  if (m > 0.5) { blobPivot.position.set(STUDIO.x, 0.0, STUDIO.z); blobPivot.rotation.y = 0; blob.material.opacity = 0.5; }
  else { blobPivot.position.set(A.sim.pos.x, A.sim.pos.y, A.sim.pos.z); blobPivot.rotation.y = A.sim.heading; blob.material.opacity = 0.6; }
}

// ---------------------------------------------------------------- inputs
const keys = {};
addEventListener('keydown', e => {
  if (!UI.drive) $('hint').classList.add('gone');
  if (e.repeat) { keys[e.code] = true; return; }
  keys[e.code] = true;
  switch (e.code) {
    case 'Space': UI.paused = !UI.paused; syncUI(); e.preventDefault(); break;
    case 'KeyE': UI.explodeTarget = UI.explodeTarget > 0.5 ? 0 : 1; if (UI.explodeTarget > 0.5) setMode('studio'); syncUI(); break;
    case 'KeyL': UI.labels = !UI.labels; syncUI(); break;
    case 'KeyI': UI.isolate = !UI.isolate; applyIsolate(); syncUI(); break;
    case 'Digit1': UI.cam = 'chase'; UI.userCam = true; break;
    case 'Digit2': UI.cam = 'onboard'; UI.userCam = true; break;
    case 'Digit3': UI.cam = 'cockpit'; UI.userCam = true; break;
    case 'Digit4': UI.cam = 'trackside'; UI.userCam = true; break;
    case 'Digit5': UI.cam = 'orbit'; UI.userCam = true; applyIsolate(); break;
    case 'Digit6': UI.cam = 'pu'; UI.userCam = true; applyIsolate(); break;
    case 'KeyR': endIntro(); setMode('lap'); UI.cam = 'chase'; UI.drive = false; syncDrive(); break;
  }
});
addEventListener('keyup', e => { keys[e.code] = false; });

const ray = new THREE.Raycaster();
renderer.domElement.addEventListener('pointerdown', e => {
  $('hint').classList.add('gone');
  if (UI.mode !== 'studio') return;
  ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
  const hits = ray.intersectObjects(A.car.root.children, true);
  if (hits.length) {
    let o = hits[0].object;
    while (o && !o.userData.partId) o = o.parent;
    if (o) selectPart(o.userData.partId);
  }
});

function syncUI() {
  $('btnPlay').classList.toggle('on', !UI.paused);
  $('btnLabels').classList.toggle('on', UI.labels);
  $('btnXray').classList.toggle('on', UI.xray);
  $('btnIso').classList.toggle('on', UI.isolate);
  $('speedVal').textContent = `${UI.speed.toFixed(2)}×`;
  $('explodeVal').textContent = `${Math.round(UI.explodeTarget * 100)}%`;
  $('rngExplode').value = UI.explodeTarget;
}
function syncDrive() { $('btnDrive').classList.toggle('on', UI.drive); $('hint').classList.toggle('gone', !UI.drive); }

// ---------------------------------------------------------------- loop
let last = performance.now(), frames = 0;
const t0 = performance.now();
let crankAngle = 0, turboAngle = 0, lastCam = '';
function loop() {
  requestAnimationFrame(loop);
  const now = performance.now();
  const dtWall = Math.min(0.5, (now - last) / 1000);
  const dtReal = Math.min(0.05, dtWall);
  last = now;
  frames++;
  const t = (now - t0) / 1000;

  updateIntro(dtWall);
  if (UI.cam !== lastCam) { applyIsolate(); lastCam = UI.cam; }
  const sim = A.sim;
  sim.studio = UI.mode === 'studio';
  const dt = UI.paused ? 0 : dtReal * UI.speed * (UI.slowmo ? 0.06 : 1);

  const inputs = {
    throttle: UI.drive ? (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) : 0,
    brake: UI.drive ? (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0) : 0,
    steer: UI.drive ? clamp((keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) - (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0), -1, 1) : 0,
    xmode: keys['KeyZ'] ? 1 : undefined,
  };
  sim.manual = UI.drive && UI.mode === 'lap';
  sim.override = !!keys['KeyX'];
  sim.update(dt, inputs);

  crankAngle += sim.rpm / 60 * 2 * Math.PI * dt;
  turboAngle += sim.turboRpm / 60 * 2 * Math.PI * dt * 0.02;   // shown at 1/50 true speed
  A.car.update({ crankAngle, turboAngle });

  updateExplode(dtWall);
  updateRig(dtWall);
  updateWheels(dt);
  updateAero(dtWall);
  updateXray();
  updateBrakeGlow();

  const a = A.car.pu.anchors;
  const ersN = sim.ersKw / A.reg.mguK;
  flows.esMguk.update(a.es, a.mguk, -ersN, dtWall);
  flows.mgukIce.update(a.mguk, a.ice, ersN > 0 ? Math.max(0.3, ersN) : 0, dtWall);
  flows.fuelIce.update(a.fuelcell, a.ice, sim.throttle * 0.75, dtWall, 0.28);
  flows.iceTurbo.update(a.ice, a.turbo, sim.throttle * 0.9, dtWall, 0.1);
  if (A.reg.mguH) flows.turboEs.update(a.turbo, a.es, 0.45, dtWall, 0.22);

  adaptRes(dtWall);
  placeCamera(dtWall);
  updateHUD();
  updateLabels();
  hudTick++;
  renderer.render(scene, camera);

  window.__SCENE_STATE__ = {
    frame: frames, t,
    car: {
      rpm: Math.round(sim.rpm), gear: sim.gear + 1, speedKmh: +(sim.v * 3.6).toFixed(1),
      throttle: +sim.throttle.toFixed(3), brake: +sim.brake.toFixed(3),
      ersKw: Math.round(sim.ersKw), lateralG: +sim.latG.toFixed(2),
    },
    view: { exploded: UI.mode === 'studio' && UI.explode > 0.5, selectedPart: UI.selected },
  };
}

// ---------------------------------------------------------------- wiring
function wire() {
  document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => {
    endIntro();
    setMode(b.dataset.mode);
    UI.cam = b.dataset.mode === 'studio' ? (UI.explodeTarget > 0.4 ? 'orbit' : 'pu') : 'chase';
    UI.userCam = true;
    if (b.dataset.mode === 'lap') { UI.drive = false; syncDrive(); }
  }));
  document.querySelectorAll('[data-cam]').forEach(b => b.addEventListener('click', () => {
    UI.cam = b.dataset.cam; UI.userCam = true; endIntro(); applyIsolate();
  }));
  $('btnPlay').addEventListener('click', () => { UI.paused = !UI.paused; syncUI(); });
  $('btnSlow').addEventListener('click', () => { UI.slowmo = !UI.slowmo; $('btnSlow').classList.toggle('on', UI.slowmo); });
  $('btnLabels').addEventListener('click', () => { UI.labels = !UI.labels; syncUI(); });
  $('btnIso').addEventListener('click', () => { UI.isolate = !UI.isolate; applyIsolate(); syncUI(); });
  $('btnXray').addEventListener('click', () => { UI.xray = !UI.xray; $('btnXray').classList.toggle('on', UI.xray); });
  $('btnDrive').addEventListener('click', () => {
    UI.drive = !UI.drive; endIntro();
    if (UI.drive) { setMode('lap'); UI.cam = 'cockpit'; }
    syncDrive();
  });
  $('btnExplode').addEventListener('click', () => {
    UI.explodeTarget = UI.explodeTarget > 0.5 ? 0 : 1;
    if (UI.explodeTarget > 0.5) setMode('studio'); else setMode('studio');
    syncUI();
  });
  $('rngSpeed').addEventListener('input', e => { UI.speed = parseFloat(e.target.value); syncUI(); });
  $('rngExplode').addEventListener('input', e => {
    UI.explodeTarget = parseFloat(e.target.value);
    if (UI.explodeTarget > 0.15) setMode('studio');
    syncUI();
  });
  $('btnNotes').addEventListener('click', () => $('notes').classList.toggle('on'));
  $('btnSkip').addEventListener('click', () => { endIntro(); UI.userCam = true; UI.cam = 'chase'; });
  $('btnXmode').addEventListener('click', () => { A.sim.xTarget = A.sim.xTarget ? 0 : 1; });
  $('regSel').addEventListener('change', e => setReg(parseInt(e.target.value, 10)));
  syncUI(); syncDrive();
}
wire();
flows.turboEs.setVisible(false);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// adaptive resolution: keep software WebGL interactive
let resScale = 0.8, fpsAcc = 0, fpsN = 0, fpsTimer = 0;
function adaptRes(dtReal) {
  fpsAcc += 1 / Math.max(dtReal, 1e-4); fpsN++; fpsTimer += dtReal;
  if (fpsTimer > 1.0) {
    const fps = fpsAcc / fpsN;
    fpsAcc = 0; fpsN = 0; fpsTimer = 0;
    if (fps < 9) resScale = Math.max(0.45, resScale * 0.72);
    else if (fps < 14 && resScale > 0.5) resScale = Math.max(0.45, resScale - 0.12);
    else if (fps > 26 && resScale < 1) resScale = Math.min(1, resScale + 0.08);
    renderer.setSize(Math.round(innerWidth * resScale), Math.round(innerHeight * resScale), false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
  }
}
setMode('lap');
window.__DBG = { scene, renderer, track, PACKS, get A(){return A;}, UI, camera,
  setExplode(t){ UI.explode = t; UI.explodeTarget = t; updateExplode(0.016); },
  adaptInfo(){ return [resScale, fpsTimer, fpsN, renderer.domElement.width]; },
  overlapReport(){
    const rep = [];
    for (let t = 0; t <= 1.001; t += 0.1) {
      UI.explode = t; UI.explodeTarget = t; updateExplode(0.016);
      carRig.updateMatrixWorld(true);
      const boxes = A.car.parts.map(p => ({ id: p.id, b: new THREE.Box3().setFromObject(p.group) }));
      const hits = [];
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i].b, b = boxes[j].b;
        const ix = Math.min(a.max.x, b.max.x) - Math.max(a.min.x, b.min.x);
        const iy = Math.min(a.max.y, b.max.y) - Math.max(a.min.y, b.min.y);
        const iz = Math.min(a.max.z, b.max.z) - Math.max(a.min.z, b.min.z);
        if (ix > 0.02 && iy > 0.02 && iz > 0.02) hits.push([boxes[i].id, boxes[j].id, +(ix * iy * iz).toFixed(3)]);
      }
      rep.push([+t.toFixed(1), hits]);
    }
    return rep;
  } };
loop();
