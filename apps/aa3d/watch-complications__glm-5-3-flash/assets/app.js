// app.js — scene, kinematics, complications, tour
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { buildMaterials, setEnvironment, MAT } from './parts.js';
import { buildWatch, makeDialTexture, makeDialGeometry, SPEC, Z } from './movement.js';

const TAU = Math.PI * 2, D2R = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const $ = (s) => document.querySelector(s);

buildMaterials();

/* --------------------------------------------------------------- scene -- */
const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(0.8);
renderer.setClearColor(0x000000, 0);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.88;
$('#view').appendChild(renderer.domElement);

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 1, 600);
camera.position.set(6, 14, 86);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.minDistance = 12; controls.maxDistance = 160;
controls.target.set(0, 0, 0);

new HDRLoader().load('./assets/studio_1k.hdr', (tex) => {
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
  rt.fromEquirectangularTexture(renderer, tex);
  setEnvironment(rt.texture);
  scene.userData.env = rt.texture;
}, undefined, (e) => console.log('HDR FAIL', e));


scene.add(new THREE.HemisphereLight(0xffe9c8, 0x2a2c30, 0.42));
const key = new THREE.DirectionalLight(0xfff2dd, 1.55); key.position.set(40, 60, 80); scene.add(key);
const rim = new THREE.DirectionalLight(0xfff0d8, 0.6); rim.position.set(-50, -25, -70); scene.add(rim);

const watch = buildWatch();
const flip = new THREE.Group();
flip.add(watch.root);
scene.add(flip);

/* ------------------------------------------------------------- runtime -- */
const S = {
  mt: 10 * 3600 + 9 * 60 + 30,   // movement time (s) — watch reads 10:09:30
  speed: 1,
  targetSpeed: 1,
  reserve: 30,
  winding: false,
  windingBoost: 0,
  running: true,
  complication: 'none',
  side: 'dial',
  exploded: 0, targetExploded: 0,
  xray: false,
  labels: true,
  flipY: 0, targetFlipY: 0,
  selected: null,
  tour: { on: true, i: 0, t: 0 },
  gmtOffset: 3,
  chrono: { running: false, value: 0, startValue: 0 },
  autoWind: true,
  rotorPhase: 0,
  repeat: null,
};
const EPOCH = Date.UTC(2026, 0, 30, 10, 9, 30);   // 30 Jan 2026 10:09:30 UTC

/* --------------------------------------------------------- kinematics --- */
function stepProfile(r) {
  const a = clamp((r - 0.50) / 0.36, 0, 1);
  const s = smooth(a);
  const rec = -0.05 * Math.sin(clamp((r - 0.86) / 0.14, 0, 1) * Math.PI);
  return s + rec;
}
const train = { escape: 0, fourth: 0, third: 0, center: 0, barrel: 0, beats: 0 };
function computeTrain() {
  const b = S.mt * SPEC.beatsPerSec;
  const stepped = Math.floor(b) + stepProfile(b - Math.floor(b));
  train.beats = stepped;
  train.escape = stepped / 30;
  train.fourth = train.escape / 16;
  train.third = train.fourth * (8 / 60);
  train.center = train.third * (8 / 64);
  train.barrel = train.center * (12 / 72);
}
const SIGNS = { escape: 1, fourth: -1, third: 1, center: -1, barrel: 1 };

/* ------------------------------------------------------------ calendar -- */
function watchDate() { return new Date(EPOCH + S.mt * 1000); }
function moonAge(d) {
  // known new moon 6 Jan 2026 00:00 UTC
  const ref = Date.UTC(2026, 0, 6, 0, 0, 0);
  return ((d.getTime() - ref) / 86400000) % 29.530588;
}

/* --------------------------------------------------------------- audio -- */
let actx = null;
function beep(freq, t0, dur, gainv, type = 'triangle') {
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gainv, t0 + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0005, t0 + dur);
  o.connect(g); g.connect(actx.destination);
  o.start(t0); o.stop(t0 + dur + 0.05);
}
function clink(t0, gainv = 0.16) {
  const b = actx.createBufferSource();
  const n = Math.floor(actx.sampleRate * 0.09);
  const buf = actx.createBuffer(1, n, actx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.5);
  b.buffer = buf;
  const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4200; bp.Q.value = 1.2;
  const g = actx.createGain(); g.gain.value = gainv;
  b.connect(bp); bp.connect(g); g.connect(actx.destination);
  b.start(t0);
}
function strikeRepeater() {
  const d = watchDate();
  const hrs = d.getUTCHours() % 12 || 12;
  const q = Math.floor(d.getUTCMinutes() / 15), mins = d.getUTCMinutes() % 15;
  if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
  const t0 = actx.currentTime + 0.12;
  let t = t0;
  const events = [];
  for (let i = 0; i < hrs; i++) { events.push([t, 'H']); t += 0.62; }
  t += 0.25;
  for (let i = 0; i < q; i++) { events.push([t, 'Q']); t += 0.5; }
  t += 0.2;
  for (let i = 0; i < mins; i++) { events.push([t, 'M']); t += 0.3; }
  for (const [tt, k] of events) {
    if (k === 'H') { beep(660, tt, 1.5, 0.16); clink(tt, 0.1); }
    else if (k === 'Q') { beep(880, tt, 0.9, 0.13); beep(1320, tt + 0.012, 0.7, 0.1); clink(tt, 0.08); }
    else { beep(1980, tt, 0.5, 0.1); clink(tt, 0.06); }
  }
  S.repeat = { t0: t0, events, done: t + 0.5, idx: 0, hammerPhase: 0 };
  caption(`Minute repeater — ${hrs} hour${hrs > 1 ? 's' : ''}${q ? `, ${q} quarter${q > 1 ? 's' : ''}` : ''}${mins ? `, ${mins} minute${mins > 1 ? 's' : ''}` : ''}.`, 6);
}

/* ---------------------------------------------------------- dial refresh */
let dialNeedsUpdate = true;
function displaysFor(id) {
  const d = { date: false, day: false, moon: false, gmt: false, power: false, chrono30: false, chrono12: false };
  if (id === 'date') d.date = true;
  if (id === 'daydate') { d.day = true; d.date = true; }
  if (id === 'moonphase') d.moon = true;
  if (id === 'powerreserve') d.power = true;
  if (id === 'gmt') d.gmt = true;
  if (id === 'chronograph') { d.chrono30 = true; d.chrono12 = true; }
  if (id === 'tourbillon') { d.power = true; }
  return d;
}
function refreshDial() {
  const d = displaysFor(S.complication);
  const tex = makeDialTexture({ displays: d });
  tex.repeat.set(1 / 31.4, 1 / 31.4); tex.offset.set(0.5, 0.5);
  if (K.dialMat.map) K.dialMat.map.dispose();
  K.dialMat.map = tex; K.dialMat.needsUpdate = true;
  if (K.dialMesh.geometry) K.dialMesh.geometry.dispose();
  K.dialMesh.geometry = makeDialGeometry(d);
  K.displays = d;
  K.chronoHand.visible = d.chrono30;
  K.gmtHand.visible = d.gmt;
  K.prHand.visible = d.power;
}
let K = null;

/* --------------------------------------------------------- complication -- */
const COMPLICATIONS = {
  none: { name: 'Base calibre', parts: [], blurb: 'Time only. Barrel, going train, escapement and motion work.' },
  chronograph: {
    name: 'Chronograph', parts: ['chrono', 'fourth'],
    blurb: 'Column wheel and coupling clutch connect the fourth wheel to a central runner.',
    controls: [
      { id: 'start', label: 'Start / Stop', act: () => { S.chrono.running = !S.chrono.running; caption(S.chrono.running ? 'Chronograph started — the clutch slides the runner into mesh.' : 'Stopped. The hand holds its reading.', 3.5); } },
      { id: 'reset', label: 'Reset', act: () => { S.chrono.resetting = true; caption('Reset — the hammer snaps runner and counters back to zero.', 3.5); } },
      { id: 'fly', label: 'Fly-back demo', act: () => { S.chrono.value = 4320; S.chrono.running = true; caption('Fly-back: running at 1 h 12 m. Press reset while it runs.', 4); } },
    ] },
  date: {
    name: 'Date', parts: ['calendar'],
    blurb: 'A finger on the 24-hour wheel advances the 31-tooth date disc at midnight.',
    controls: [
      { id: 'd1', label: '+1 day', act: () => { S.mt += 86400; caption('One day forward — the disc jumps at midnight, then the jumper snaps it into place.', 3.5); } },
      { id: 'm1', label: '+1 month', act: () => { S.mt += 86400 * 30; caption('Thirty days forward: through the 31st and round to the 1st.', 3.5); } },
      { id: 'fast', label: 'Run a week', act: () => { S.mt += 86400 * 7; caption('A week in two seconds — every midnight is one tooth of the date wheel.', 4); } },
    ] },
  daydate: {
    name: 'Day-Date', parts: ['calendar'],
    blurb: 'The same finger also turns a 7-point star wheel behind the day aperture.',
    controls: [
      { id: 'd1', label: '+1 day', act: () => { S.mt += 86400; caption('Both discs advance together at midnight.', 3.5); } },
      { id: 'w1', label: '+1 week', act: () => { S.mt += 86400 * 7; caption('Seven midnights, one turn of the day star.', 4); } },
      { id: 'mo', label: 'Through month end', act: () => { S.mt += 86400 * 30; caption('Thirty days — the date disc counts 31 teeth, so it skips nothing.', 4); } },
    ] },
  moonphase: {
    name: 'Moon phase', parts: ['calendar'],
    blurb: 'A 59-tooth wheel: two lunations per turn, 29.53 days — one tooth a day.',
    controls: [
      { id: 'd1', label: '+1 day', act: () => { S.mt += 86400; caption('One tooth of the moon wheel — 12° 20′ of the disc.', 3.5); } },
      { id: 'l1', label: '+1 lunation', act: () => { S.mt += 86400 * 29.530588; caption('One lunation: the disc has turned exactly half a revolution.', 4); } },
      { id: 'l2', label: '+2 lunations', act: () => { S.mt += 86400 * 29.530588 * 2; caption('Two lunations — a full turn of the 59-tooth wheel.', 4); } },
    ] },
  powerreserve: {
    name: 'Power reserve', parts: ['powerreserve', 'ratchet', 'barrel'],
    blurb: 'An indication pinion reads the ratchet wheel, so the hand shows the state of the mainspring.',
    controls: [
      { id: 'wind', label: 'Wind (hold)', hold: true, act: (on) => { S.winding = on; } },
      { id: 'down', label: 'Let it run down', act: () => { S.reserve = 1.2; caption('Almost empty: the mainspring is nearly unwound and the amplitude will fall.', 4); } },
      { id: 'full', label: 'Fully wind', act: () => { S.reserve = SPEC.reserveHours; caption('Fully wound — 36 hours in reserve, six turns of the barrel.', 4); } },
    ] },
  gmt: {
    name: 'Second time zone', parts: ['calendar'],
    blurb: 'The 24-hour wheel turns once a day and carries the second-time-zone hand.',
    controls: [
      { id: 'p1', label: 'Home +1 h', act: () => { S.gmtOffset = (S.gmtOffset + 1) % 24; caption(`Second time zone set to ${S.gmtOffset}:00.`, 3); } },
      { id: 'p3', label: 'Home +3 h', act: () => { S.gmtOffset = (S.gmtOffset + 3) % 24; caption(`Second time zone set to ${S.gmtOffset}:00.`, 3); } },
      { id: 'm3', label: 'Home −3 h', act: () => { S.gmtOffset = (S.gmtOffset + 21) % 24; caption(`Second time zone set to ${S.gmtOffset}:00.`, 3); } },
    ] },
  repeater: {
    name: 'Minute repeater', parts: ['repeater'],
    blurb: 'Racks and snails count the hours, quarters and minutes; two hammers fall on two gongs.',
    controls: [
      { id: 'strike', label: 'Strike', act: () => { strikeRepeater(); } },
      { id: 'h10', label: 'Set 10:39', act: () => { S.mt = Math.floor(S.mt / 86400) * 86400 + 10 * 3600 + 39 * 60; caption('10:39 — ten hours, three quarters, nine minutes.', 4); } },
      { id: 'h6', label: 'Set 6:07', act: () => { S.mt = Math.floor(S.mt / 86400) * 86400 + 6 * 3600 + 7 * 60; caption('6:07 — six hours and seven minutes.', 4); } },
    ] },
  tourbillon: {
    name: 'Tourbillon', parts: ['tourbillon', 'cock'],
    blurb: 'The whole escapement rotates once a minute, averaging out positional error.',
    controls: [
      { id: 'slow', label: 'Slow to 1/100', act: () => { setSpeed(0.01); caption('One beat every 12.5 s: watch the cage carry the balance around.', 5); } },
      { id: 'norm', label: 'Back to 1×', act: () => { setSpeed(1); } },
    ] },
};

function applyComplication(id) {
  S.complication = id;
  const c = COMPLICATIONS[id];
  // tourbillon swaps the escapement
  const tb = byId('tourbillon'), bal = byId('balance'), pal = byId('pallet'), es = byId('escape');
  tb.group.visible = (id === 'tourbillon');
  bal.group.visible = pal.group.visible = es.group.visible = (id !== 'tourbillon');
  byId('cock').group.visible = (id !== 'tourbillon');
  byId('palletbridge').group.visible = (id !== 'tourbillon');
  refreshDial();
  // highlight
  for (const p of watch.parts) p.target = 0;
  for (const pid of c.parts) { const p = byId(pid); if (p) p.target = 1; }
  // if the mechanism lives on the far side, let the user see it through the plate
  if (id !== 'none' && c.parts.length) {
    const visibleSide = S.side;
    const anyHere = c.parts.some((pid) => { const p = byId(pid); return p && (p.side === 'both' || p.side === visibleSide); });
    if (!anyHere && !S.xray) { S.xray = true; $('#xray').checked = true; applyXray(); }
  }
  $('#compName').textContent = c.name;
  $('#compBlurb').textContent = c.blurb;
  const box = $('#compControls'); box.innerHTML = '';
  for (const ctl of (c.controls ?? [])) {
    const b = document.createElement('button');
    b.textContent = ctl.label;
    if (ctl.hold) {
      b.addEventListener('pointerdown', () => ctl.act(true));
      b.addEventListener('pointerup', () => ctl.act(false));
      b.addEventListener('pointerleave', () => ctl.act(false));
    } else b.addEventListener('click', () => ctl.act());
    box.appendChild(b);
  }
  document.querySelectorAll('#comps li').forEach((li) => li.classList.toggle('on', li.dataset.id === id));
}

/* ------------------------------------------------------------------ UI -- */
const byId = (id) => watch.byId[id];
let captionTimer = 0;
let lastCaption = '';
function caption(text, secs = 4) {
  const el = $('#caption');
  if (text !== lastCaption) { el.textContent = text; lastCaption = text; }
  el.classList.add('show'); captionTimer = secs;
}

const SPEEDS = [1, 0.5, 0.1, 0.01];
function setSpeed(v) { S.targetSpeed = v; document.querySelectorAll('#speeds button').forEach((b) => b.classList.toggle('on', Math.abs(+b.dataset.v - v) < 1e-9)); }
$('#speeds').addEventListener('click', (e) => { if (e.target.dataset.v) setSpeed(+e.dataset.v); });

$('#sideBtn').addEventListener('click', () => setSide(S.side === 'dial' ? 'movement' : 'dial'));
function setSide(s) {
  S.side = s; S.targetFlipY = (s === 'movement') ? Math.PI : 0;
  $('#sideBtn').textContent = s === 'dial' ? '↻  Show movement' : '↺  Show dial';
}

$('#explode').addEventListener('input', (e) => { S.targetExploded = +e.target.value; nudgeForExplode(); });
function nudgeForExplode() {
  const off = camera.position.clone().sub(controls.target);
  const d = off.length();
  const el = Math.asin(clamp(off.y / d, -1, 1));
  if (S.targetExploded > 0.05 && Math.abs(el) < 0.55) {
    const az = Math.atan2(off.z, off.x);
    const ne = (el >= 0 ? 1 : -1) * 0.60, nd = Math.max(d, 135);
    S.nudge = { pos: new THREE.Vector3(Math.cos(az) * Math.cos(ne) * nd, Math.sin(ne) * nd, Math.sin(az) * Math.cos(ne) * nd).add(controls.target), t: 0 };
  }
}
$('#xray').addEventListener('change', (e) => { S.xray = e.target.checked; });
$('#labels').addEventListener('change', (e) => { S.labels = e.target.checked; });

const windBtn = $('#wind');
windBtn.addEventListener('pointerdown', () => { S.winding = true; });
addEventListener('pointerup', () => { S.winding = false; });
windBtn.addEventListener('pointerleave', () => { S.winding = false; });

$('#comps').addEventListener('click', (e) => {
  const li = e.target.closest('li'); if (!li) return;
  if (S.tour.on) endTour();
  applyComplication(li.dataset.id);
});

$('#tourBtn').addEventListener('click', () => startTour());
$('#skipBtn').addEventListener('click', () => endTour());

// complication list markup
{
  const ul = $('#comps');
  const order = ['chronograph', 'date', 'daydate', 'moonphase', 'powerreserve', 'gmt', 'repeater', 'tourbillon'];
  for (const id of order) {
    const li = document.createElement('li');
    li.dataset.id = id;
    li.innerHTML = `<b>${COMPLICATIONS[id].name}</b><span>${COMPLICATIONS[id].blurb}</span>`;
    ul.appendChild(li);
  }
}

/* --------------------------------------------------------------- labels -- */
const labelLayer = $('#labels3d');
const svg = $('#leaders');
const labels = [];
for (const p of watch.parts) {
  if (!p.label) continue;
  const el = document.createElement('div');
  el.className = 'lbl3d';
  el.style.pointerEvents = 'auto';
  el.innerHTML = p.name;
  el.addEventListener('pointerdown', () => selectPart(p.id));
  labelLayer.appendChild(el);
  const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  ln.setAttribute('class', 'leader'); svg.appendChild(ln);
  labels.push({ p, el, ln, anchor: new THREE.Vector3(...p.label), world: new THREE.Vector3(), off: new THREE.Vector3() });
}
const V = new THREE.Vector3(), V2 = new THREE.Vector3(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();

let labelsHidden = false;
function updateLabels() {
  const showAll = S.exploded > 0.2;
  if (S.tour.on) {
    if (!labelsHidden) {
      labelsHidden = true;
      for (const L of labels) { L.el.style.display = 'none'; L.ln.style.display = 'none'; }
    }
    return;
  }
  labelsHidden = false;
  const W = innerWidth, H = innerHeight;
  const vis = [];
  for (const L of labels) {
    const p = L.p;
    const sideOK = showAll || p.side === S.side || p.side === 'both';
    L.active = S.labels && sideOK && !S.tour.on;
    if (!L.active) { L.el.style.display = 'none'; L.ln.style.display = 'none'; continue; }
    V.set(L.anchor.x + p.home.x + p.explodeOffset.x * S.exploded,
          L.anchor.y + p.home.y + p.explodeOffset.y * S.exploded,
          L.anchor.z + p.home.z + p.explodeOffset.z * S.exploded);
    flip.localToWorld(V);
    L.world.copy(V);
    V.project(camera);
    if (V.z > 1 || V.z < -1) { L.el.style.display = 'none'; L.ln.style.display = 'none'; L.active = false; continue; }
    L.sx = (V.x * 0.5 + 0.5) * W; L.sy = (-V.y * 0.5 + 0.5) * H;
    vis.push(L);
  }
  // measure the watch centre in screen space
  V2.set(0, 0, 0).project(camera);
  const cx = (V2.x * 0.5 + 0.5) * W, cy = (-V2.y * 0.5 + 0.5) * H;
  // two columns of callouts, sorted by anchor height
  const left = vis.filter(l => l.sx < cx).sort((a, b) => a.sy - b.sy);
  const right = vis.filter(l => l.sx >= cx).sort((a, b) => a.sy - b.sy);
  const colW = 128, rowH = 25;
  const xL = 330 + colW / 2, xR = W - 366 - colW / 2, margin = 24;
  const place = (list, side) => {
    const n = list.length;
    const span = Math.min(H - 2 * margin - 20, n * rowH);
    const top = margin + (H - 2 * margin - span) / 2;
    list.forEach((l, i) => {
      const ly = top + (n > 1 ? (span * i) / (n - 1) : span / 2) + 8;
      const lx = side < 0 ? xL : xR;
      l.el.style.display = 'block';
      l.el.style.opacity = 1;
      l.el.style.transform = `translate(${(side < 0 ? xL - colW / 2 : xR - colW / 2).toFixed(1)}px,${(ly - 10).toFixed(1)}px)`;
      l.el.style.width = colW + 'px';
      l.el.style.textAlign = side < 0 ? 'left' : 'right';
      l.ln.style.display = 'block';
      l.ln.style.opacity = 0.5;
      l.ln.setAttribute('x1', l.sx); l.ln.setAttribute('y1', l.sy);
      l.ln.setAttribute('x2', side < 0 ? lx + colW / 2 : lx - colW / 2);
      l.ln.setAttribute('y2', ly - 4);
      l.ln.setAttribute('x1', side < 0 ? lx + colW / 2 : lx - colW / 2);
      l.ln.setAttribute('y1', ly - 4);
      l.ln.setAttribute('x2', l.sx); l.ln.setAttribute('y2', l.sy);
    });
  };
  place(left, -1); place(right, 1);
}

/* ------------------------------------------------------------- picking -- */
const ray = new THREE.Raycaster();
const ptr = new THREE.Vector2();
let downAt = null;
renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt) return;
  const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]);
  downAt = null;
  if (moved > 5) return;
  ptr.x = (e.clientX / innerWidth) * 2 - 1;
  ptr.y = -(e.clientY / innerHeight) * 2 + 1;
  ray.setFromCamera(ptr, camera);
  const hits = ray.intersectObject(watch.root, true);
  for (const h of hits) {
    let o = h.object;
    while (o && !o.userData.part) o = o.parent;
    if (o && o.userData.part) { selectPart(o.userData.part); return; }
  }
});
function selectPart(id) {
  const p = byId(id);
  if (!p) return;
  S.selected = (S.selected === id) ? null : id;
  for (const q of watch.parts) if (q !== p) q.target = q.keepTarget ?? 0;
  if (S.selected) { p.target = 1; } else { applyComplication(S.complication); }
  $('#partName').textContent = p.name;
  $('#partInfo').textContent = p.info;
  $('#partTeeth').textContent = p.teeth ? `Teeth: ${p.teeth}` : '';
  $('#panel').classList.add('show');
}

/* ------------------------------------------------------------ highlight -- */
const HI = new THREE.Color(0xffb44a);
function updateHighlights(dt) {
  for (const p of watch.parts) {
    if (p.noHighlight || !p.mats) continue;
    p.highlight = lerp(p.highlight, p.target ?? 0, 1 - Math.pow(0.0015, dt));
    const on = p.highlight;
    const pulse = 0.55 + 0.45 * Math.sin(performance.now() * 0.004);
    for (const m of p.mats) {
      if (!m.userData.baseEmissive) { m.userData.baseEmissive = m.emissive ? m.emissive.clone() : null; }
      if (on > 0.003) {
        m.emissive.setRGB(0.55 * on * pulse, 0.34 * on * pulse, 0.09 * on * pulse);
        m.emissiveIntensity = 1.0;
      } else if (m.userData.baseEmissive) {
        m.emissive.copy(m.userData.baseEmissive);
        m.emissiveIntensity = 1;
      }
    }
  }
}

/* ----------------------------------------------------------------- xray -- */
function applyXray() {
  const ids = ['plate', 'barrelbridge', 'trainbridge', 'palletbridge', 'cock', 'case', 'dial', 'barrel'];
  for (const id of ids) {
    const p = byId(id); if (!p || !p.mats) continue;
    for (const m of p.mats) {
      m.transparent = S.xray; m.opacity = S.xray ? 0.22 : 1; m.depthWrite = !S.xray;
      m.needsUpdate = true;
    }
  }
}

/* ----------------------------------------------------------------- tour -- */
const TOUR = [
  { d: 6.5, cam: [18, 30, 88], tgt: [0, 0, 0], cap: 'A mechanical watch. Under the dial, a barrel of coiled spring drives a train of wheels to a balance that beats 28 800 times an hour.' },
  { d: 6, cam: [26, 30, 80], tgt: [0, 0, 0], rot: 1, cap: 'Turn it over — the movement. Gilded brass plate, bridges, blued screws and seventeen ruby jewels.' },
  { d: 11, cam: [-28, -32, -18], tgt: [-7.4, -4.2, -2.2], speed: 0.04, cap: 'Down to the escapement. The balance swings, the pallet fork rocks between its banking pins, and the escape wheel advances one tooth at a time.' },
  { d: 9, cam: [-17.5, -17.4, -8.2], tgt: [-7.4, -4.2, -2.2], hi: ['escape', 'pallet', 'balance'], cap: '15 teeth on the escape wheel: 28 800 beats an hour ÷ 30 = exactly 960 turns an hour — 3.75 seconds a turn.' },
  { d: 7, cam: [30, -14, -78], tgt: [0, 0, -1], rot: 0, speed: 1, hi: [], cap: 'Now a complication. Every one is driven off this same train — here, the chronograph.' },
  { d: 6, cam: [18, 30, 88], tgt: [0, 0, 0], comp: 'chronograph', act: () => { S.chrono.running = true; }, cap: 'Press start: the coupling clutch connects the runner to the fourth wheel and the central hand runs.' },
  { d: 7, cam: [40, 22, 76], tgt: [0, 0, 0], cap: 'Central seconds, a 30-minute counter and a 12-hour counter — all geared from the fourth wheel.' },
  { d: 7, cam: [26, 30, 80], tgt: [0, 0, 0], act: () => { S.chrono.running = false; S.chrono.resetting = true; }, cap: 'Stop — and reset. A hammer snaps every hand back to zero, ready to time again.' },
  { d: 9, cam: [26, 30, 80], tgt: [0, 0, 0], rot: 1, hi: ['chrono', 'fourth'], xray: true, cap: 'And there is the module itself, on the dial side of the plate, taking its power from the fourth wheel.' },
  { d: 6, cam: [18, 32, 92], tgt: [0, 0, 0], rot: 0, xray: false, hi: [], end: true, cap: 'Explore: pick a complication, slow the movement to 1/100, explode it, wind it, or click any part.' },
];
function startTour() {
  S.tour.on = true; S.tour.i = 0; S.tour.t = 0;
  $('#tourUI').classList.add('on');
  setSide('dial');
}
function endTour() {
  S.tour.on = false;
  $('#tourUI').classList.remove('on');
  $('#caption').classList.remove('show');
  setSpeed(1);
  for (const p of watch.parts) p.target = 0;
  if (S.tour.done) return;
  S.tour.done = true;
}
const _sph = new THREE.Spherical(), _sph2 = new THREE.Spherical();
function camBlend(fromPos, toPos, fromTgt, toTgt, e) {
  _sph.setFromVector3(_v1.set(...fromPos).sub(_v2.set(...fromTgt)));
  _sph2.setFromVector3(_v1.set(...toPos).sub(_v2.set(...toTgt)));
  let dAz = _sph2.theta - _sph.theta;
  while (dAz > Math.PI) dAz -= TAU;
  while (dAz < -Math.PI) dAz += TAU;
  const s = new THREE.Spherical(lerp(_sph.radius, _sph2.radius, e),
                                lerp(_sph.phi, _sph2.phi, e), _sph.theta + dAz * e);
  const tgt = _v2.set(...fromTgt).lerp(_v1.set(...toTgt), e);
  camera.position.setFromSpherical(s).add(tgt);
  controls.target.copy(tgt);
}
function tourTick(dt) {
  const st = TOUR[S.tour.i];
  if (!st) { endTour(); return; }
  S.tour.t += dt;
  const k = clamp(S.tour.t / st.d, 0, 1), e = smooth(Math.min(1, k / 0.45));
  const prev = TOUR[S.tour.i - 1];
  const from = prev ? { cam: prev.cam, tgt: prev.tgt, rot: prev.rot ?? 0, speed: prev.speed ?? 1 } : { cam: [0, 12, 62], tgt: [0, 0, 0], rot: 0, speed: 1 };
  camBlend(from.cam, st.cam, from.tgt, st.tgt, e);
  S.targetFlipY = ((st.rot ?? from.rot) === 1) ? Math.PI : 0;
  S.side = S.targetFlipY > 1.5 ? 'movement' : 'dial';
  $('#sideBtn').textContent = S.side === 'dial' ? '↻  Show movement' : '↺  Show dial';
  S.targetSpeed = st.speed ?? from.speed ?? 1;
  if (st.hi) { for (const p of watch.parts) p.target = st.hi.includes(p.id) ? 1 : 0; }
  if (st.xray !== undefined && !st._xr) { st._xr = true; S.xray = st.xray; $('#xray').checked = st.xray; applyXray(); }
  if (st.comp) applyComplication(st.comp);
  if (st.act && !st._done) { st._done = true; st.act(); }
  caption(st.cap, st.d + 0.2);
  if (k >= 1) {
    S.tour.i++; S.tour.t = 0;
    if (st.end) { S.tour.done = true; endTour(); }
  }
}

/* -------------------------------------------------------------- explode -- */
function explodeTargets() {
  for (const p of watch.parts) {
    const s = Math.sign(p.z || 1);
    const layer = Math.abs(p.z);
    const zz = s * (2.2 + layer * 1.5);
    const r = Math.hypot(p.home.x, p.home.y);
    const rad = (r > 0.01) ? (p.home.x / r) : 0, rady = (r > 0.01) ? (p.home.y / r) : 0;
    p.explodeOffset = new THREE.Vector3(rad * p.radial * 4.5, rady * p.radial * 4.5, zz);
  }
}
explodeTargets();

/* ----------------------------------------------------------------- loop -- */
const clock = new THREE.Clock();
let frame = 0, fpsT = 0, fpsN = 0, fps = 60;
const startT = performance.now();

function tick() {
  const dt = Math.min(clock.getDelta(), 0.1);
  const now = performance.now();
  frame++;
  fpsT += dt; fpsN++;
  if (fpsT > 0.5) {
    fps = fpsN / fpsT; fpsT = 0; fpsN = 0; adapt();
    const fpe = document.querySelector('#fps');
    if (fpe) fpe.textContent = Math.round(fps) + ' fps';
  }

  // speed easing
  S.speed = lerp(S.speed, S.tour.on ? S.targetSpeed : S.targetSpeed, 1 - Math.pow(0.002, dt));
  if (S.tour.on) tourTick(dt); else { captionTimer -= dt; if (captionTimer <= 0) $('#caption').classList.remove('show'); }

  // explode + flip easing
  S.exploded = lerp(S.exploded, S.targetExploded, 1 - Math.pow(0.005, dt));
  S.flipY = lerp(S.flipY, S.targetFlipY, 1 - Math.pow(0.006, dt));
  flip.rotation.y = S.flipY;

  // winding & reserve
  if (S.winding) { S.reserve = Math.min(SPEC.reserveHours, S.reserve + dt * 6); S.windingBoost = lerp(S.windingBoost, 1, 0.2); }
  else S.windingBoost = lerp(S.windingBoost, 0, 0.2);
  if (S.reserve > 0) S.reserve = Math.max(0, S.reserve - dt * S.speed / 3600);
  S.running = S.reserve > 0.001;

  // movement time
  if (S.running) S.mt += dt * S.speed;

  computeTrain();
  updateWheels(dt);
  updateHighlights(dt);

  if (S.nudge) {
    S.nudge.t = Math.min(1, (S.nudge.t ?? 0) + dt * 1.6);
    camera.position.lerp(S.nudge.pos, 1 - Math.pow(0.02, dt));
    if (S.nudge.t >= 1) S.nudge = null;
  }
  controls.update();
  renderer.render(scene, camera);
  if (frame % 4 === 0) updateLabels();
  writeState(now);
  requestAnimationFrame(tick);
}

function updateWheels(dt) {
  const Kk = watch.K;
  // train
  Kk.escape.rotation.z = SIGNS.escape * train.escape * TAU;
  Kk.fourth.rotation.z = SIGNS.fourth * train.fourth * TAU;
  Kk.third.rotation.z = SIGNS.third * train.third * TAU;
  Kk.center.rotation.z = SIGNS.center * train.center * TAU;
  Kk.barrel.rotation.z = SIGNS.barrel * train.barrel * TAU;
  // motion work
  Kk.cannon.rotation.z = -train.center * TAU;
  Kk.hourWheel.rotation.z = -train.center * TAU / 12;
  Kk.hourPipe.rotation.z = -train.center * TAU / 12;
  Kk.minuteWheel.rotation.z = train.center * TAU * (12 / 36);
  // hands
  const minuteDeg = train.center * 360, hourDeg = train.center * 30, secondDeg = train.fourth * 360;
  Kk.hourHand.rotation.z = -hourDeg * D2R;
  Kk.minuteHand.rotation.z = -minuteDeg * D2R;
  Kk.secondHand.rotation.z = -secondDeg * D2R;
  K.handsDeg = { hourDeg: ((hourDeg % 360) + 360) % 360, minuteDeg: ((minuteDeg % 360) + 360) % 360, secondDeg: ((secondDeg % 360) + 360) % 360 };

  // escapement
  const osc = Math.sin(S.mt * SPEC.hz * TAU);
  const amp = (S.reserve / SPEC.reserveHours) * 1.6 + 3.4;   // rad, amplitude
  Kk.balance.rotation.z = amp * osc;
  const beatSin = Math.sin(Math.PI * train.beats);
  Kk.fork.rotation.z = 0.10 * Math.tanh(6 * beatSin);
  Kk.hairspring.scale.setScalar(1 + 0.055 * osc);
  Kk.hairspring.rotation.z = 0.05 * osc;
  // power reserve hand (movement side) + dial hand
  const rf = S.reserve / SPEC.reserveHours;
  Kk.prHandMove.rotation.z = -1.9 + rf * 1.9;
  if (K.prHand) K.prHand.rotation.z = -2.4 + rf * 2.0;
  // ratchet/crown wheel follow the reserve (1 turn full wind)
  Kk.ratchet.rotation.z = -rf * TAU;
  Kk.crownWheel.rotation.z = rf * TAU * (48 / 30);
  Kk.stem.rotation.z = rf * TAU * (48 / 30) * (30 / 14) + S.windingBoost * 6;
  Kk.click.rotation.z = 0.25 + Math.sin(rf * TAU * 48) * 0.03;

  // rotor: gentle wrist motion
  S.rotorPhase += dt * (0.6 + S.windingBoost * 4);
  const rot = Math.sin(S.rotorPhase * 0.9) * 1.5 + Math.sin(S.rotorPhase * 0.37) * 1.2;
  Kk.rotor.rotation.z = rot;
  Kk.autoA.rotation.z = -rot * (12 / 36);
  Kk.autoB.rotation.z = rot * (12 / 36) * (8 / 48);

  // calendar
  const d = watchDate();
  const day = d.getUTCDate();
  Kk.dateDisc.rotation.z = ((day - 1) / 31) * TAU - Math.PI / 2;
  Kk.dayDisc.rotation.z = (((d.getUTCDay() + 6) % 7) / 7) * TAU;
  Kk.moonDisc.rotation.z = (moonAge(d) / 29.530588) * Math.PI - Math.PI / 2;
  Kk.wheel24.rotation.z = -((d.getUTCHours() + d.getUTCMinutes() / 60) / 24) * TAU;
  if (K.gmtHand) K.gmtHand.rotation.z = -(((S.gmtOffset + d.getUTCMinutes() / 60) % 24) / 24) * TAU;

  // chronograph
  const ch = S.chrono;
  if (ch.running && S.running) ch.value += dt * S.speed;
  if (ch.resetting) {
    const back = Math.max(0, ch.value - dt * 6 * Math.max(1, ch.value / 60));
    ch.value = back < 0.02 ? 0 : back;
    if (ch.value === 0) ch.resetting = false;
  }
  const csec = ch.value % 60, cmin = (ch.value / 60) % 30, chh = (ch.value / 3600) % 12;
  Kk.chRunner.rotation.z = -(csec / 60) * TAU;
  Kk.chronoHand.rotation.z = -(csec / 60) * TAU;
  Kk.chInt.rotation.z = (csec / 60) * TAU * (34 / 30);
  Kk.chDrive.rotation.z = (csec / 60) * TAU;
  Kk.chMinute.rotation.z = -(cmin / 30) * TAU;
  Kk.chHour.rotation.z = -(chh / 12) * TAU;
  Kk.chClutch.rotation.z = Math.sin(Math.min(1, (csec % 5) / 2) * Math.PI) * 0.15;
  Kk.chHammer.rotation.z = ch.resetting ? Math.sin(performance.now() * 0.04) * 0.25 : Math.sin(performance.now() * 0.001) * 0.02;

  // repeater hammers
  if (S.repeat) {
    const t = actx ? actx.currentTime : 0;
    const r = S.repeat;
    let hit = 0;
    while (r.idx < r.events.length && r.events[r.idx][0] < t + 0.08) { hit = 1; r.idx++; }
    r.hammerPhase = Math.max(0, r.hammerPhase - dt * 6);
    if (hit) r.hammerPhase = 1;
    if (t > r.done) S.repeat = null;
    if (Kk.repeaterHammers) {
      Kk.repeaterHammers.children[0].rotation.z = 0.5 - r.hammerPhase * 0.45;
      Kk.repeaterHammers.children[1].rotation.z = -0.5 + r.hammerPhase * 0.45;
    }
  }

  // tourbillon
  if (S.complication === 'tourbillon') {
    Kk.tourbillon.rotation.z = -(S.mt / 60) * TAU;
    Kk.tourbillon.children[1].rotation.z = train.escape * TAU * 0.4;
  }

  // explode positions
  for (const p of watch.parts) {
    if (!p.explodeOffset) continue;
    p.group.position.copy(p.home).addScaledVector(p.explodeOffset, S.exploded);
  }
}

let uiCool = 0;
function writeState(now) {
  if (--uiCool < 0) {
    uiCool = 12;
    const pct = Math.round(100 * S.reserve / SPEC.reserveHours);
    const rf = document.querySelector('#reserveFill');
    if (rf) rf.style.width = pct + '%';
    const sr = document.querySelector('#sRes');
    if (sr) sr.textContent = S.reserve.toFixed(1) + ' h';
  }
  window.__SCENE_STATE__ = {
    frame,
    t: (now - startT) / 1000,
    fps: Math.round(fps),
    watch: {
      beatsPerHour: SPEC.bph,
      reserveHours: +S.reserve.toFixed(3),
      complication: S.complication,
      side: S.side,
      exploded: +S.exploded.toFixed(4),
      speed: S.speed,
      running: S.running,
      winding: S.winding,
      tour: S.tour.on,
      chrono: { running: S.chrono.running, seconds: +S.chrono.value.toFixed(3) },
    },
    hands: K.handsDeg ?? { hourDeg: 0, minuteDeg: 0, secondDeg: 0 },
  };
}

/* ------------------------------------------------------------- adaptive -- */
const MAXPR = Math.min(devicePixelRatio, 1.0);
let prCool = 6, goodFrames = 0;
function adapt() {
  if (prCool-- > 0) return;
  const pr = renderer.getPixelRatio();
  if (fps < 18) { goodFrames = 0; if (pr > 0.55) { renderer.setPixelRatio(Math.max(0.55, pr - 0.08)); prCool = 6; } }
  else if (fps > 46) { if (++goodFrames > 5 && pr < MAXPR - 0.01) { renderer.setPixelRatio(Math.min(MAXPR, pr + 0.08)); prCool = 6; goodFrames = 0; } }
  else goodFrames = 0;
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

/* ------------------------------------------------------------------ go -- */
K = watch.K;
K.dialMat = byId('dial').mats[0];
K.displays = {};
refreshDial();
applyComplication('none');
setSpeed(1);
if (!location.search.includes('notour')) startTour(); else { S.tour.on = false; $('#tourUI').classList.remove('on'); }
if (location.search.includes('debug')) {
  window.__DBG__ = {
    scene, camera, controls, watch, S,
    setSide, applyComplication, setSpeed,
    setExplode: (v) => { S.targetExploded = v; nudgeForExplode(); },
    cam: (pos, tgt) => { camera.position.set(...pos); controls.target.set(...tgt); },
  };
}
$('#loading').classList.add('hide');
tick();
