import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildBasilica, buildPart2, MAXW } from './basilica.js';
import { hyparRulings, hyperboloidRulings, helicoidRulings, starSection, textSprite, V3 } from './geo.js';
import { makeSky, sunDirection, dayFactors } from './sky.js';

const $ = id => document.getElementById(id);
const app = {};

/* ---------------------------------------------------------------- renderer */
const QP = new URLSearchParams(location.search);
const PR_OUT = [0.4, 0.5, 0.62, parseFloat(QP.get('pr') || '0.75')];
const PR_IN = [0.34, 0.42, 0.52, parseFloat(QP.get('pri') || '0.62')];
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(PR_OUT[3]);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = QP.get('shadow') !== '0';
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.type = [THREE.BasicShadowMap,THREE.PCFShadowMap][parseInt(QP.get('sht')||'0')];
renderer.toneMapping = [0,1,2,3,4,5,6][parseInt(QP.get('tm')||'2')];
renderer.toneMappingExposure = 1.05;
renderer.localClippingEnabled = true;
document.getElementById('app').appendChild(renderer.domElement);
renderer.domElement.tabIndex = 0;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfd8e2, 260, 1300);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 3200);
camera.position.set(110, 60, 150);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.maxPolarAngle = Math.PI * 0.52;
controls.minDistance = 1.5;
controls.maxDistance = 700;
controls.target.set(0, 40, 8);

/* ---------------------------------------------------------------- lights */
const sun = new THREE.DirectionalLight(0xfff0d8, 3);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
const sc = sun.shadow.camera;
sc.left = -120; sc.right = 120; sc.top = 140; sc.bottom = -60; sc.near = 50; sc.far = 900;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xbcd2ee, 0x6b6154, 0.7);
scene.add(hemi);
const altarLight = new THREE.PointLight(0xffb066, 0, 60, 1.8);
altarLight.position.set(0, 8, -14);
scene.add(altarLight);
const naveLight = new THREE.PointLight(0xffd9a8, 0, 70, 1.6);
naveLight.position.set(0, 20, 24);
scene.add(naveLight);

const sky = makeSky();
scene.add(sky.mesh);

/* ---------------------------------------------------------------- state */
const S = {
  view: 'intro', hour: 8.2, playing: false, mode: 'current',
  surface: null, selected: null, frame: 0, t0: performance.now(),
  intro: true, introT: 0, quality: 3,
};

window.__DBG = { renderer, scene, camera, controls, S, sun, hemi, get ctx() { return ctx; } };
/* ---------------------------------------------------------------- shafts */
function shaftTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 256);
  const g2 = x.createLinearGradient(0, 0, 64, 0);
  g2.addColorStop(0, 'rgba(0,0,0,1)'); g2.addColorStop(0.5, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,1)');
  x.globalCompositeOperation = 'destination-out';
  x.fillStyle = g2; x.fillRect(0, 0, 64, 256);
  const t = new THREE.CanvasTexture(c);
  return t;
}
const shaftTex = shaftTexture();
const shafts = [];
for (let i = 0; i < 10; i++) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: shaftTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, opacity: 0 }));
  m.visible = false; m.frustumCulled = false; m.renderOrder = 5;
  scene.add(m); shafts.push(m);
}

/* ---------------------------------------------------------------- build */
let ctx = null;
const kindColor = { warm: new THREE.Color(0xff8a3a), cool: new THREE.Color(0x3f8fd6), roseWarm: new THREE.Color(0xffb066), roseCool: new THREE.Color(0x66a0ff) };

async function init() {
  ctx = await buildBasilica({ detail: 1 });
  await buildPart2(ctx, { detail: 1 });
  scene.add(ctx.root);
  setupModes();
  setupViews();
  setupInspector();
  setupLab();
  updateSun(S.hour);
  $('loading').style.display = 'none';
  startIntro();
  renderer.domElement.focus();
}

/* ---------------------------------------------------------------- sun / glass */
function updateSun(hour) {
  const { toSun, el } = sunDirection(hour);
  const { day, golden } = dayFactors(el);
  const travel = toSun.clone().negate();
  sun.position.copy(toSun).multiplyScalar(500);
  sun.target.position.set(0, 20, 0);
  sun.intensity = 3.4 * day;
  sun.color.setHSL(0.09 + 0.05 * (1 - golden), 0.55 * golden + 0.15, 0.55 + 0.35 * day);
  hemi.intensity = 0.14 + 0.55 * day;
  hemi.color.setHSL(0.58, 0.35, 0.35 + 0.4 * day);
  hemi.groundColor.setHSL(0.09, 0.25, 0.16 + 0.2 * day);
  shadowDirty = true;
  sky.uni.uSun.value.copy(toSun);
  sky.uni.uNight.value = 1 - day;
  sky.uni.uZenith.value.setHSL(0.6, 0.55, 0.10 + 0.42 * day);
  sky.uni.uHorizon.value.setHSL(0.08 + 0.06 * day, 0.35 + 0.4 * golden, 0.25 + 0.5 * day - 0.1 * golden);
  sky.uni.uSunCol.value.setHSL(0.08, 0.7, 0.5 + 0.2 * day);
  scene.fog.color.copy(sky.uni.uHorizon.value);
  renderer.toneMappingExposure = 0.85 + 0.35 * day;
  altarLight.intensity = (1 - day) * 26;
  naveLight.intensity = (1 - day) * 14;

  const U = ctx.U;
  U.uSunDir.value.copy(travel);
  const beams = [];
  ctx.windows.forEach((w, i) => {
    const facing = Math.max(0, w.dir.dot(toSun));
    const inten = w.beam ? Math.pow(facing, 1.4) * day * 4.4 : 0;
    if (i < MAXW) {
      U.uWinPos.value[i].copy(w.pos);
      U.uWinDir.value[i].copy(w.dir);
      U.uWinCol.value[i].copy(kindColor[w.kind]);
      U.uWinRad.value[i] = Math.min(w.w, w.h) * 0.55;
      U.uWinInt.value[i] = inten;
    }
    w.facing = facing; w.day = day;
    if (w.beam) beams.push({ w, inten });
  });
  for (let i = ctx.windows.length; i < MAXW; i++) U.uWinInt.value[i] = 0;
  for (const gm of ctx.glassMeshes) {
    if (!gm || !gm.userData.winList) continue;
    gm.userData.winList.forEach((w, i) => {
      const b = 0.22 + 2.6 * Math.pow(w.facing || 0, 1.4) * day + 0.35 * day;
      gm.setColorAt(i, tmpCol.setRGB(b, b, b));
    });
    gm.instanceColor.needsUpdate = true;
  }
  ctx.M.oculus.color.setRGB(0.95 * (0.2 + 1.25 * day), 0.93 * (0.2 + 1.25 * day), 0.82 * (0.2 + 1.25 * day));
  S.beams = beams.sort((a, b) => b.inten - a.inten);
  const hh = Math.floor(hour), mm = Math.floor((hour - hh) * 60);
  $('clock').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const phase = day < 0.15 ? 'night' : golden > 0.5 ? (hour < 12 ? 'sunrise' : 'sunset') : 'daylight';
  $('phase').textContent = phase;
}
const tmpCol = new THREE.Color();
let shadowDirty = true, lastShadow = 0;

function updateShafts() {
  const beams = (S.beams || []).slice(0, shafts.length);
  const camDir = new THREE.Vector3();
  camera.getWorldDirection(camDir);
  shafts.forEach((m, i) => {
    const b = beams[i];
    const inside = Math.abs(camera.position.x) < 34 && Math.abs(camera.position.z) < 50 && camera.position.y < 45;
    if (!b || b.inten < 0.5 || !inside || S.quality < 1) { m.visible = false; return; }
    const d = ctx.U.uSunDir.value;
    const L = 34;
    const center = b.w.pos.clone().addScaledVector(d, L * 0.45);
    m.position.copy(center);
    const y = d.clone().normalize();
    const z = camera.position.clone().sub(center);
    z.addScaledVector(y, -z.dot(y));
    if (z.lengthSq() < 1e-6) z.set(0, 0, 1);
    z.normalize();
    const x = new THREE.Vector3().crossVectors(y, z).normalize();
    m.matrixAutoUpdate = false;
    m.matrix.makeBasis(x, y, z);
    m.matrix.scale(new THREE.Vector3(b.w.w * 1.5, L, 1));
    m.matrix.setPosition(center);
    m.matrixWorldNeedsUpdate = true;
    m.material.opacity = Math.min(0.34, b.inten * 0.09);
    m.material.color.copy(kindColor[b.w.kind]).lerp(tmpCol.setRGB(1, 1, 1), 0.55);
    m.visible = true;
  });
}

/* ---------------------------------------------------------------- views */
const VIEWS = {};
function setupViews() {
  Object.assign(VIEWS, {
    exterior: { pos: [128, 68, 158], tgt: [0, 56, 4], label: 'Exterior — the complete project' },
    nativity: { pos: [92, 22, 30], tgt: [35, 20, 0], label: 'Nativity facade — dense, organic sculpture' },
    passion: { pos: [-92, 20, 16], tgt: [-35, 20, 0], label: 'Passion facade — angular and austere' },
    glory: { pos: [10, 34, 128], tgt: [0, 34, 48], label: 'Glory facade (planned)' },
    interior: { pos: [0, 2.1, 45], tgt: [0, 16, -8], label: 'Nave from floor level' },
    lookup: { pos: [0, 1.9, 27], tgt: [0, 46, 20], label: 'Looking up through the branching forest' },
    branches: { pos: [2.5, 4.5, 17.5], tgt: [7.5, 30, 22.5], label: 'Branches and curved junctions' },
    vaults: { pos: [0, 7, 31], tgt: [0, 42, 22], label: 'Hyperboloid vaults and oculi' },
    apse: { pos: [0, 3, 6], tgt: [0, 26, -18], label: 'Apse — the Mary tower vault' },
    tower: { pos: [56, 66, 26], tgt: [33, 56, -3.5], label: 'Apostle tower — spiral stair section', tower: 1 },
    lab: { pos: [55, 12, 96], tgt: [55, 10, 78], label: 'Geometry lab' },
  });
}
function setView(name, instant = false) {
  const v = VIEWS[name];
  if (!v) return;
  S.view = name;
  S.intro = false;
  $('caption').textContent = v.label;
  // tower section handling
  const towerView = !!v.tower;
  ctx.stairs.forEach(s => { s.mesh.visible = towerView; });
  const cut = ctx.towersMeta.find(t => t.kind === 'apostle' && t.x > 0 && Math.abs(t.z + 3.5) < 1);
  if (cut) {
    for (const mat of [cut.shellMat, cut.pinMat]) {
      mat.clippingPlanes = towerView ? [app.clipPlane] : null;
      mat.clipShadows = towerView;
      mat.side = towerView ? THREE.DoubleSide : THREE.FrontSide;
      mat.needsUpdate = true;
    }
    if (towerView) app.clipPlane.constant = cut.z;
  }
  if (instant) {
    camera.position.set(...v.pos);
    controls.target.set(...v.tgt);
    controls.update();
  } else {
    flyTo(v.pos, v.tgt, 1.6);
  }
  document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === name));
}
let fly = null;
function flyTo(pos, tgt, dur = 1.6) {
  fly = { p0: camera.position.clone(), t0: controls.target.clone(), p1: V3(...pos), t1: V3(...tgt), t: 0, dur };
}

/* ---------------------------------------------------------------- intro */
let introPath = null;
function startIntro() {
  const P = [
    [96, 26, 44], [84, 22, 18], [66, 18, -12],
    [-40, 26, -30], [-78, 24, 8], [-60, 16, 4],
    [-38, 8, 0], [-16, 4.5, 0], [-2, 3.2, 8], [0, 2.4, 26],
  ];
  const Tg = [
    [34, 26, 0], [35, 24, -2], [10, 30, -6],
    [-20, 26, -4], [-34, 22, 0], [-34, 14, 0],
    [-10, 10, 2], [0, 12, 6], [0, 20, 6], [0, 46, 20],
  ];
  introPath = {
    p: new THREE.CatmullRomCurve3(P.map(a => V3(...a))),
    t: new THREE.CatmullRomCurve3(Tg.map(a => V3(...a))),
    dur: 30,
  };
  S.intro = true; S.introT = 0;
  $('caption').textContent = 'Nativity facade (1894–1926) — Gaudí’s organic, sculpture-covered east front';
}
const introCaptions = [
  [0.0, 'Nativity facade (1894–1926) — Gaudí’s organic, sculpture-covered east front'],
  [0.30, 'Passion facade (1954–2000) — Subirachs’ austere, angular west front'],
  [0.55, 'Entering through the transept portal…'],
  [0.72, 'The nave: a forest of branching columns under hyperboloid vaults'],
  [0.86, 'Looking up — light changes through the stained glass as the day turns'],
];
function introTick(dt, realDt) {
  S.introT += realDt;
  const u = Math.min(1, S.introT / introPath.dur);
  const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
  camera.position.copy(introPath.p.getPointAt(e));
  controls.target.copy(introPath.t.getPointAt(e));
  camera.lookAt(controls.target);
  S.hour = 8.0 + u * 9.0;
  $('hour').value = S.hour;
  updateSun(S.hour);
  for (let i = introCaptions.length - 1; i >= 0; i--) {
    if (u >= introCaptions[i][0]) { $('caption').textContent = introCaptions[i][1]; break; }
  }
  if (u >= 1) {
    S.intro = false; S.view = 'lookup';
    $('caption').textContent = VIEWS.lookup.label;
    controls.update();
    document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === 'lookup'));
  }
}

/* ---------------------------------------------------------------- modes */
function setupModes() {
  app.clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
  setMode(S.mode);
}
function setMode(m) {
  S.mode = m;
  for (const p of ctx.planned) {
    p.mesh.material = m === 'complete' ? p.solidMat : ctx.M.ghost;
    if (p.wire) p.wire.visible = m !== 'complete';
  }
  for (const u of ctx.underConstr) u.material = m === 'complete' ? ctx.M.stone : ctx.M.amber;
  ctx.cranes.visible = m === 'current';
  shadowDirty = true;
  $('modeBadge').textContent = m === 'complete'
    ? 'RECONSTRUCTION · complete project — all 18 towers as designed'
    : 'RECONSTRUCTION · built to today + ghosted planned work';
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
}

/* ---------------------------------------------------------------- inspector */
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let hoverSprite = null, lastRay = 0, pointerInside = false;
const overlay = new THREE.Group();
scene.add(overlay);
const SURFACES = {
  'hypar-vault-panel': {
    title: 'Hyperbolic paraboloid vault panel',
    eq: 'z = (x²/a² − y²/b²)  ·  doubly ruled',
    text: 'Each ceiling bay is a ruled saddle: every point lies on two straight lines of the surface. Gaudí built these vaults from straight generators, and the curved groins appear where neighbouring saddles intersect.',
  },
  'hyperboloid-vault': {
    title: 'Hyperboloid of one sheet (vault oculus / apse)',
    eq: 'x²/a² + z²/a² − y²/c² = 1  ·  doubly ruled',
    text: 'The light wells and the apse dome are hyperboloids: a straight line swept around a skew axis. Two families of straight rods generate the whole surface — the “defining lines” you can switch on.',
  },
  'branching-column': {
    title: 'Branching tree column',
    eq: 'star polygon section + helical twist, fractal branches',
    text: 'The column trunk is a star-shaped section (two interlocking polygons) that twists as it rises, then divides like a tree into branches that meet the vault nodes. Sections change from star to circle with height.',
  },
  'tower-paraboloid': {
    title: 'Tower spire — paraboloid of revolution',
    eq: 'y = H·(1 − r²/R²)',
    text: 'Every spire is a paraboloid: the solid of revolution of a parabola, the shape of a hanging chain inverted. Window slits are cut through the shell; a helicoid stair winds inside.',
  },
  'spiral-stair-helicoid': {
    title: 'Spiral stair — helicoid',
    eq: 'r(θ, s) = (s·cosθ, k·θ, s·sinθ)  ·  ruled',
    text: 'The tower stairs are helicoids, ruled by horizontal straight lines radiating from the newel — one of Gaudí’s favourite ruled surfaces.',
  },
  'nativity-sculpture': {
    title: 'Nativity facade sculpture',
    eq: 'organic, dense, cast from life',
    text: 'Dense accretions of figures, foliage and rock, modelled from casts of real plants and people. Rounded, continuous, warm sandstone — the opposite of the Passion front.',
  },
  'passion-facade-sculpture': {
    title: 'Passion facade relief',
    eq: 'angular, chiselled, austere',
    text: 'Subirachs’ relief planes are hard-edged and bare: inclined bone-like columns, flat chiselled panels and sharp shadows. No ornament, only geometry.',
  },
  'stained-glass-warm': {
    title: 'Stained glass — warm (sunrise / Nativity side)',
    eq: 'reds, oranges, golds',
    text: 'The east glazing is warm: at morning the sun drives red-gold pools across the columns and floor.',
  },
  'stained-glass-cool': {
    title: 'Stained glass — cool (sunset / Passion side)',
    eq: 'blues, greens, violets',
    text: 'The west glazing is cool: in the afternoon and evening blue-green light washes the nave.',
  },
  'rose-window-warm': { title: 'Rose window (east)', eq: 'radial glazed wheel', text: 'Twelve-fold radial glazing over the Nativity transept.' },
  'rose-window-cool': { title: 'Rose window (west)', eq: 'radial glazed wheel', text: 'Cool radial glazing over the Passion transept.' },
  'nave-floor': { title: 'Nave floor', eq: 'stone paving', text: 'Simple stone paving that catches the coloured light pools from the clerestory and aisle windows.' },
  'aisle-wall': { title: 'Aisle wall with lancets', eq: 'parabolic-arched openings', text: 'Openings are parabolic (catenary) arches — the inverted hanging-chain profile Gaudí derived from weights.' },
  'nativity-facade': { title: 'Nativity transept front', eq: '', text: 'East front with the four built apostle towers.' },
  'passion-facade': { title: 'Passion transept front', eq: '', text: 'West front with its four built apostle towers.' },
  'glory-facade': { title: 'Glory facade (planned)', eq: '', text: 'The great south entrance, still to be completed with four more apostle towers.' },
  'plaza-paving': { title: 'Plaza', eq: '', text: 'Ground plane for scale.' },
};
function setupInspector() {
  hoverSprite = textSprite('', { px: 34 });
  hoverSprite.visible = false;
  scene.add(hoverSprite);
  renderer.domElement.addEventListener('pointermove', e => {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    pointerInside = true;
  });
  renderer.domElement.addEventListener('pointerleave', () => { pointerInside = false; S.surface = null; hoverSprite.visible = false; });
  renderer.domElement.addEventListener('click', () => {
    if (S.surface) selectSurface(S.surface, S.surfaceInfo);
  });
}
function raycastSurfaces() {
  if (!pointerInside) { S.surface = null; hoverSprite.visible = false; return; }
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(ctx.inspect, false);
  if (hits.length) {
    const h = hits[0];
    S.surface = h.object.userData.surface;
    S.surfaceInfo = h.object.userData.info;
    hoverSprite.visible = true;
    hoverSprite.position.copy(h.point).addScaledVector(camera.position.clone().sub(h.point).normalize(), 0.6);
    if (hoverSprite.userData.txt !== S.surface) {
      const ns = textSprite(labelFor(S.surface), { px: 34 });
      ns.position.copy(hoverSprite.position);
      scene.remove(hoverSprite);
      hoverSprite = ns; scene.add(hoverSprite);
      hoverSprite.userData.txt = S.surface;
    }
  } else { S.surface = null; hoverSprite.visible = false; }
}
function labelFor(name) {
  const s = SURFACES[name];
  return s ? s.title : name;
}
function clearOverlay() {
  overlay.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  overlay.clear();
}
function lineGeo(pts, color) {
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 }));
}
function selectSurface(name, info) {
  S.selected = { name, info };
  clearOverlay();
  const showA = $('chkA').checked, showB = $('chkB').checked, showM = $('chkM').checked;
  const mk = (pts, col) => { const l = lineGeo(pts, col); l.renderOrder = 30; overlay.add(l); return l; };
  if (name === 'hypar-vault-panel' && info?.bay) {
    const b = info.bay;
    if (showA) mk(hyparRulings(b, 1, 11), 0xff9040);
    if (showB) mk(hyparRulings(b, 2, 11), 0x40d0ff);
    if (showM) {
      const ring = [];
      for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2; ring.push(V3(info.params.cx + Math.cos(a) * info.params.holeR, info.params.hC, info.params.cz + Math.sin(a) * info.params.holeR)); }
      mk(flatPairs(ring), 0xffe066);
    }
  } else if (name === 'hyperboloid-vault' && info?.params) {
    const pr = info.params;
    if (showA) mk(hyperboloidRulings(pr, 1, 18), 0xff9040);
    if (showB) mk(hyperboloidRulings(pr, 2, 18), 0x40d0ff);
    if (showM) {
      const ring = [];
      for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2; ring.push(V3(pr.cx + Math.cos(a) * pr.rw, pr.hC + pr.yc, pr.cz + Math.sin(a) * pr.rw)); }
      mk(flatPairs(ring), 0xffe066);
      mk([V3(pr.cx, pr.hC - 2, pr.cz), V3(pr.cx, pr.hC + pr.collarH + 3, pr.cz)], 0xffffff);
    }
  } else if (name === 'hyperboloid-vault' && info?.apse) {
    const a = 12, c = 9;
    const pts1 = [], pts2 = [];
    for (let i = 0; i < 24; i++) {
      const th0 = Math.PI + (i / 24) * Math.PI;
      const y0 = 30, y1 = 50;
      const r0 = a * Math.sqrt(1 + ((y0 - 40) / c) ** 2), r1 = a * Math.sqrt(1 + ((y1 - 40) / c) ** 2);
      pts1.push(V3(Math.cos(th0) * r0, y0, -10 + Math.sin(th0) * r0), V3(Math.cos(th0 + 0.8) * r1, y1, -10 + Math.sin(th0 + 0.8) * r1));
      pts2.push(V3(Math.cos(th0) * r0, y0, -10 + Math.sin(th0) * r0), V3(Math.cos(th0 - 0.8) * r1, y1, -10 + Math.sin(th0 - 0.8) * r1));
    }
    if (showA) mk(pts1, 0xff9040);
    if (showB) mk(pts2, 0x40d0ff);
  } else if (name === 'branching-column' && info) {
    const { x, z, trunkH, vaultH, type } = info;
    if (showM) {
      mk([V3(x, 0, z), V3(x, vaultH + 2, z)], 0xffffff);
      for (const h of [2, trunkH * 0.5, trunkH]) {
        const sec = starSection(type === 'D' ? 8 : type === 'C' || type === 'F' || type === 'H' ? 5 : 6, 1.6, 0.28);
        const ring = sec.map(p => V3(x + p.x, h, z + p.y)); ring.push(ring[0].clone());
        mk(flatPairs(ring), 0xffe066);
      }
    }
    if (showA) {
      const pts = [];
      for (let k = 0; k < 4; k++) {
        const a = k / 4 * Math.PI * 2 + Math.PI / 4;
        pts.push(V3(x, trunkH, z), V3(x + Math.cos(a) * 5.3, vaultH - 0.3, z + Math.sin(a) * 5.3));
      }
      mk(pts, 0xff9040);
    }
  } else if (name === 'tower-paraboloid' && info) {
    const { x, z, H, kind } = info;
    const y0 = kind === 'apostle' ? 26 : kind === 'jesus' ? 56 : kind === 'mary' ? 48 : 56;
    const R = kind === 'apostle' ? 4.1 : kind === 'jesus' ? 9 : kind === 'mary' ? 5 : 5.4;
    if (showM) {
      const mer = [];
      for (let i = 0; i <= 30; i++) {
        const t = i / 30;
        mer.push(V3(x + R * Math.sqrt(Math.max(0, 1 - t * t * 0.985)), y0 + t * (H - 7 - y0), z));
      }
      mk(flatPairs(mer), 0xffe066);
      mk([V3(x, y0 - 4, z), V3(x, H + 4, z)], 0xffffff);
    }
    if (showA) {
      const pts = [];
      for (const t of [0.2, 0.5, 0.8]) {
        const y = y0 + t * (H - 7 - y0), r = R * Math.sqrt(Math.max(0, 1 - t * t * 0.985));
        const ring = [];
        for (let i = 0; i <= 32; i++) { const a = i / 32 * Math.PI * 2; ring.push(V3(x + Math.cos(a) * r, y, z + Math.sin(a) * r)); }
        pts.push(...flatPairs(ring));
      }
      mk(pts, 0xff9040);
    }
  } else if (name === 'spiral-stair-helicoid' && info?.params) {
    if (showA) mk(helicoidRulings(info.params, 40), 0xff9040);
  }
  // panel
  const s = SURFACES[name] || { title: name, eq: '', text: '' };
  $('inspTitle').textContent = s.title;
  $('inspEq').textContent = s.eq || '';
  $('inspText').textContent = s.text || '';
  $('inspPanel').classList.add('open');
}
function flatPairs(ring) {
  const pts = [];
  for (let i = 0; i < ring.length - 1; i++) pts.push(ring[i], ring[i + 1]);
  return pts;
}

/* ---------------------------------------------------------------- geometry lab */
let lab = null;
function setupLab() {
  lab = { group: new THREE.Group(), pos: V3(55, 0, 78) };
  lab.group.position.copy(lab.pos);
  scene.add(lab.group);
  rebuildLab();
}
function rebuildLab() {
  lab.group.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  lab.group.clear();
  const type = $('labType').value;
  const a = parseFloat($('labA').value), c = parseFloat($('labC').value), tw = parseFloat($('labTw').value);
  const mat = new THREE.MeshStandardMaterial({ color: 0xdad2c0, roughness: 0.8, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
  let geo = null, rul1 = [], rul2 = [];
  const H = 14;
  if (type === 'hyperboloid') {
    const nU = 40, nV = 20;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= nV; i++) {
      const y = (i / nV) * H;
      const r = a * Math.sqrt(1 + ((y - H / 2) / c) ** 2);
      for (let j = 0; j <= nU; j++) {
        const th = j / nU * Math.PI * 2;
        pos.push(Math.cos(th) * r, y, Math.sin(th) * r); uv.push(j / nU, i / nV);
      }
    }
    for (let i = 0; i < nV; i++) for (let j = 0; j < nU; j++) {
      const A = i * (nU + 1) + j, B = A + 1, C = A + nU + 1, D = C + 1;
      idx.push(A, C, B, B, C, D);
    }
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const r0 = a * Math.sqrt(1 + (H / 2 / c) ** 2);
    for (let i = 0; i < 20; i++) {
      const th = i / 20 * Math.PI * 2;
      rul1.push(V3(Math.cos(th) * r0, 0, Math.sin(th) * r0), V3(Math.cos(th + tw) * r0, H, Math.sin(th + tw) * r0));
      rul2.push(V3(Math.cos(th) * r0, 0, Math.sin(th) * r0), V3(Math.cos(th - tw) * r0, H, Math.sin(th - tw) * r0));
    }
  } else if (type === 'hypar') {
    const n = 24, s = 9;
    const pos = [], uv = [], idx = [];
    const f = (u, v) => V3((u - 0.5) * 2 * s, H * 0.5 + (u - 0.5) * (v - 0.5) * 4 * a + (u - 0.5) * c, (v - 0.5) * 2 * s);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const p = f(i / n, j / n);
      pos.push(p.x, p.y, p.z); uv.push(i / n, j / n);
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const A = i * (n + 1) + j, B = A + 1, C = A + n + 1, D = C + 1;
      idx.push(A, C, B, B, C, D);
    }
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    for (let i = 1; i < 10; i++) {
      const t = i / 10;
      rul1.push(f(t, 0), f(t, 1)); rul2.push(f(0, t), f(1, t));
    }
  } else if (type === 'helicoid') {
    const nA = 120, nR = 8;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= nR; i++) {
      const r = a * 0.4 + (i / nR) * (c * 1.2);
      for (let j = 0; j <= nA; j++) {
        const t = j / nA, th = t * tw * Math.PI * 2;
        pos.push(Math.cos(th) * r, t * H, Math.sin(th) * r); uv.push(i / nR, t * tw);
      }
    }
    for (let i = 0; i < nR; i++) for (let j = 0; j < nA; j++) {
      const A = i * (nA + 1) + j, B = A + 1, C = A + nA + 1, D = C + 1;
      idx.push(A, C, B, B, C, D);
    }
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    for (let i = 0; i < 28; i++) {
      const t = i / 28, th = t * tw * Math.PI * 2;
      rul1.push(V3(Math.cos(th) * a * 0.4, t * H, Math.sin(th) * a * 0.4), V3(Math.cos(th) * (a * 0.4 + c * 1.2), t * H, Math.sin(th) * (a * 0.4 + c * 1.2)));
    }
  } else { // paraboloid
    const nU = 36, nV = 20;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= nV; i++) {
      const t = i / nV, y = t * H, r = c * 1.1 * Math.sqrt(Math.max(0, 1 - t));
      for (let j = 0; j <= nU; j++) {
        const th = j / nU * Math.PI * 2;
        pos.push(Math.cos(th) * r, y, Math.sin(th) * r); uv.push(j / nU, i / nV);
      }
    }
    for (let i = 0; i < nV; i++) for (let j = 0; j < nU; j++) {
      const A = i * (nU + 1) + j, B = A + 1, C = A + nU + 1, D = C + 1;
      idx.push(A, C, B, B, C, D);
    }
    geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const mer = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24; mer.push(V3(c * 1.1 * Math.sqrt(Math.max(0, 1 - t)), t * H, 0)); }
    rul1.push(...flatPairs(mer));
  }
  const mesh = new THREE.Mesh(geo, mat);
  lab.group.add(mesh);
  if ($('chkA').checked && rul1.length) lab.group.add(lineGeo(rul1, 0xff9040));
  if ($('chkB').checked && rul2.length) lab.group.add(lineGeo(rul2, 0x40d0ff));
  const ax = lineGeo([V3(0, -1, 0), V3(0, H + 2, 0)], 0xffffff);
  lab.group.add(ax);
  $('labInfo').textContent = {
    hyperboloid: `x²+z² = a²(1+y²/c²) — waist a=${a.toFixed(1)} m, flare c=${c.toFixed(1)} m, ruling twist τ=${tw.toFixed(2)} rad`,
    hypar: `saddle z = k·x·z' — twist/k=${a.toFixed(1)}, warp c=${c.toFixed(1)}; both line families straight`,
    helicoid: `helicoid — inner r=${(a * 0.4).toFixed(1)}, outer r=${(c * 1.2).toFixed(1)}, turns=${tw.toFixed(1)}; ruled by horizontal radii`,
    paraboloid: `y = H(1−r²/R²), R=${(c * 1.1).toFixed(1)} m — meridian in yellow`,
  }[type];
}

/* ---------------------------------------------------------------- LOD columns */
let lodTimer = 0, lastCamOut = null;
function updateLOD() {
  const camOut = Math.abs(camera.position.x) > 42 || camera.position.z > 56 || camera.position.z < -36 || camera.position.y > 66;
  if (camOut !== lastCamOut) {
    lastCamOut = camOut;
    if (!adapted) renderer.setPixelRatio(camOut ? parseFloat(QP.get('pr') || '0.75') : 0.62);
  }
  for (const o of ctx.interiorOnly) o.visible = !camOut;
  for (const cm of ctx.colMeshes) {
    if (camOut) { cm.hi.visible = false; cm.lo.visible = false; continue; }
    let nHi = 0, nLo = 0;
    const m4 = new THREE.Matrix4();
    cm.list.forEach((c, i) => {
      const d = camOut ? 1e9 : Math.hypot(camera.position.x - c.x, camera.position.z - c.z, (camera.position.y - 20) * 0.4);
      m4.makeRotationY(c.rot); m4.setPosition(c.x, 0, c.z);
      if (d < 26) cm.hi.setMatrixAt(nHi++, m4); else cm.lo.setMatrixAt(nLo++, m4);
    });
    cm.hi.count = nHi; cm.lo.count = nLo;
    cm.hi.visible = nHi > 0; cm.lo.visible = nLo > 0;
    cm.hi.instanceMatrix.needsUpdate = true; cm.lo.instanceMatrix.needsUpdate = true;
  }
}

/* ---------------------------------------------------------------- UI wiring */
function wireUI() {
  document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { setView(b.dataset.view); }));
  document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $('hour').addEventListener('input', e => { S.hour = parseFloat(e.target.value); S.playing = false; updateSun(S.hour); });
  $('playSun').addEventListener('click', () => { S.playing = !S.playing; $('playSun').textContent = S.playing ? '❚❚' : '▶'; });
  $('chkA').addEventListener('change', () => { if (S.selected) selectSurface(S.selected.name, S.selected.info); rebuildLab(); });
  $('chkB').addEventListener('change', () => { if (S.selected) selectSurface(S.selected.name, S.selected.info); rebuildLab(); });
  $('chkM').addEventListener('change', () => { if (S.selected) selectSurface(S.selected.name, S.selected.info); });
  $('closeInsp').addEventListener('click', () => { $('inspPanel').classList.remove('open'); clearOverlay(); S.selected = null; });
  ['labType', 'labA', 'labC', 'labTw'].forEach(id => $(id).addEventListener('input', rebuildLab));
  $('openLab').addEventListener('click', () => { setView('lab'); rebuildLab(); });
  const sk = $('skipIntro'); if (sk) sk.addEventListener('click', () => { S.intro = false; setView('exterior'); });
  $('hint').addEventListener('click', () => { $('hint').style.display = 'none'; renderer.domElement.focus(); });

  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const map = { '1': 'exterior', '2': 'nativity', '3': 'passion', '4': 'interior', '5': 'lookup', '6': 'branches', '7': 'vaults', '8': 'tower', '9': 'lab', '0': 'apse' };
    if (map[e.key]) { setView(map[e.key]); }
    else if (e.key === ' ') { S.playing = !S.playing; $('playSun').textContent = S.playing ? '❚❚' : '▶'; e.preventDefault(); }
    else if (e.key === '[') { S.hour = Math.max(0, S.hour - 0.5); $('hour').value = S.hour; updateSun(S.hour); }
    else if (e.key === ']') { S.hour = Math.min(24, S.hour + 0.5); $('hour').value = S.hour; updateSun(S.hour); }
    else if (e.key === 'm') setMode(S.mode === 'complete' ? 'current' : 'complete');
    else if (e.key === 'Escape') { $('inspPanel').classList.remove('open'); clearOverlay(); S.selected = null; }
  });
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });
  renderer.domElement.addEventListener('pointerdown', () => {
    if (S.intro) { S.intro = false; setView('lookup', true); }
    $('hint').style.display = 'none';
  }, { once: false });
}

/* ---------------------------------------------------------------- loop */
let last = performance.now();
let fpsAcc = 0, fpsN = 0, adapted = false;
function tick(now) {
  requestAnimationFrame(tick);
  const realDt = (now - last) / 1000;
  const dt = Math.min(0.1, realDt);
  last = now;
  S.frame++;
  if (S.intro && introPath) introTick(dt, realDt);
  else {
    if (S.playing) { S.hour = (S.hour + dt * 0.55) % 24; $('hour').value = S.hour; updateSun(S.hour); }
    if (fly) {
      fly.t += dt;
      const u = Math.min(1, fly.t / fly.dur);
      const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      camera.position.lerpVectors(fly.p0, fly.p1, e);
      controls.target.lerpVectors(fly.t0, fly.t1, e);
      if (u >= 1) fly = null;
    }
    controls.update();
  }
  if (shadowDirty && now - lastShadow > 450 && renderer.shadowMap.enabled) {
    shadowDirty = false; lastShadow = now; renderer.shadowMap.needsUpdate = true;
  }
  lodTimer += dt;
  if (lodTimer > 0.4) { lodTimer = 0; updateLOD(); }
  const rt = now - lastRay;
  if (rt > 110) { lastRay = now; raycastSurfaces(); }
  updateShafts();
  renderer.render(scene, camera);
  // adaptive quality ladder
  fpsAcc += dt; fpsN++;
  if (fpsN > 70) {
    const avg = fpsAcc / fpsN;
    fpsAcc = 0; fpsN = 0;
    if (avg > 0.062 && S.quality > 0) {
      S.quality--;
      adapted = true;
      renderer.setPixelRatio(lastCamOut ? PR_OUT[S.quality] : PR_IN[S.quality]);
      if (S.quality <= 1) shafts.forEach(s => { s.visible = false; });
    }
  }
  window.__SCENE_STATE__ = {
    frame: S.frame,
    t: (now - S.t0) / 1000,
    basilica: {
      view: S.view,
      hourOfDay: +S.hour.toFixed(3),
      tallestTowerM: 172.5,
      surfaceUnderCursor: S.surface || null,
    },
    mode: S.mode,
    towersPlanned: 18,
    fps: +(1 / Math.max(1e-4, dt)).toFixed(1),
  };
}

wireUI();
init().then(() => {
  requestAnimationFrame(tick);
});
