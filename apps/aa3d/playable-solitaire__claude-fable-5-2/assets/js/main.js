// Klondike solitaire on a 3D table — game flow, input, camera, HUD and the state probe.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Klondike, STOCK, WASTE, FOUNDATION, TABLEAU, isFoundation, isTableau, suitOf, rankOf, cardLabel, RANK_LABELS, SUIT_SYMBOLS, seedToUint32, normalizeSeed, decodeMoves } from './game.js';
import { CARD, PLAY_BOUNDS, pileBase } from './layout.js';
import { buildTable, loadTextures, loadProps, upgradeTextures, DESK_OUTER } from './scene.js';
import { CardTable, DRAG_Y } from './cards.js';
import { DEMO_SEED, DEMO_MOVES } from './demo.js';

const timings = { module: Math.round(performance.now()) };
const $ = (id) => document.getElementById(id);
const FLAGS = new Set((new URLSearchParams(location.search).get('debug') || '').split(',').filter(Boolean));
const canvas = $('scene');
const T0 = performance.now();
const nowSec = () => (performance.now() - T0) / 1000;

// ---------------------------------------------------------------- renderer / scene / camera
// Software rasterisers (SwiftShader, llvmpipe) pay dearly for multisampling, so there the cards get a shader fringe instead.
function isSoftwareGL() {
  try {
    const probe = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
    if (!probe) return true;
    const ext = probe.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? probe.getParameter(ext.UNMASKED_RENDERER_WEBGL) : probe.getParameter(probe.RENDERER));
    const lose = probe.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch (e) { return true; }
}
const SOFTWARE = FLAGS.has('aa') ? false : (FLAGS.has('noaa') || isSoftwareGL());
timings.probe = Math.round(performance.now());
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !SOFTWARE, stencil: true, alpha: false, powerPreference: 'high-performance' });
timings.renderer = Math.round(performance.now());
renderer.toneMapping = THREE.NoToneMapping;
renderer.setClearColor(0x0a120e, 1);
const quality = { base: Math.min(window.devicePixelRatio || 1, 2), scale: 1, frames: 0, windowStart: 0, slow: 0, fast: 0, lastChange: 0, lastUp: -99, lockUntil: 0 };
/** Starting resolution scale for software rasterisers: about 0.7 megapixels are drawn, the canvas is stretched to fit. */
const softwareScale = () => Math.max(0.5, Math.min(1, Math.floor(Math.sqrt(700000 / (window.innerWidth * window.innerHeight * quality.base * quality.base)) * 20) / 20));
if (SOFTWARE) quality.scale = softwareScale();
{ const f = [...FLAGS].find((x) => /^scale\d+$/.test(x)); if (f) quality.scale = Number(f.slice(5)) / 100; }
renderer.setPixelRatio(quality.base * quality.scale);
renderer.setSize(window.innerWidth, window.innerHeight, false);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 4, 5000);
camera.position.set(0, 80, 46);

// ---------------------------------------------------------------- game state
const game = new Klondike(DEMO_SEED);
const demo = { moves: decodeMoves(DEMO_MOVES), i: 0, nextAt: 0, loops: 0 };
let mode = 'attract';            // 'attract' until the first game interaction, then 'player'
let phase = 'loading';           // loading | dealing | playing
let ready = false, won = false, celebrateAt = 0, celebrationStart = 0;
let elapsed = 0, timerOn = false, dealEnd = 0;
let auto = null, hintIdx = 0, hintClearAt = 0, lastClick = null, hinted = null, seedAppliedAt = 0, seedTimer = 0, revealedTold = false;
let table = null, props = null, room = null, textures = null, playDist = 100;
let frameNo = 0, lastT = nowSec(), fps = 0;

// ---------------------------------------------------------------- camera views
const VIEWS = { play: { polar: 0.5, azim: 0, label: 'Play' }, top: { polar: 0.015, azim: 0, label: 'Overhead' }, low: { polar: 0.96, azim: -0.38, label: 'Low angle' } };
const VIEW_ORDER = ['play', 'top', 'low'];
let view = 'play', camAnim = null;
const target0 = new THREE.Vector3(0, 0, (PLAY_BOUNDS.z0 + PLAY_BOUNDS.z1) / 2 + 0.3);
const insets = { top: 48, bottom: 46, left: 10, right: 10 };
const viewShift = { x: 0, y: 0 }; // principal-point shift in CSS px that centres the layout between the HUD bars
const _v = new THREE.Vector3(), _sph = new THREE.Spherical();
function measureInsets() {
  const tb = $('topbar').getBoundingClientRect(), bb = $('bottombar').getBoundingClientRect();
  insets.top = tb.bottom + 7; insets.bottom = Math.max(0, window.innerHeight - bb.top) + 7;
  applyScissor();
}
/** Only the strip between the (opaque) HUD bars is ever rasterised. */
function applyScissor() {
  const w = window.innerWidth, h = window.innerHeight, top = Math.max(0, insets.top - 7), bottom = Math.max(0, insets.bottom - 7);
  renderer.setScissor(0, bottom, w, Math.max(1, h - top - bottom));
  renderer.setScissorTest(true);
}
const bgRay = new THREE.Raycaster(), bgNdc = new THREE.Vector2();
/** True when the table covers the whole visible strip, so the room backdrop need not be drawn at all. */
function backgroundHidden() {
  const h = window.innerHeight, yTop = 1 - 2 * Math.max(0, insets.top - 7) / h, yBot = -1 + 2 * Math.max(0, insets.bottom - 7) / h;
  const D = DESK_OUTER;
  for (const [x, y] of [[-1, yTop], [1, yTop], [-1, yBot], [1, yBot]]) {
    bgNdc.set(x, y); bgRay.setFromCamera(bgNdc, camera);
    const o = bgRay.ray.origin, d = bgRay.ray.direction;
    if (d.y > -1e-4) return false;
    const t = (D.y - o.y) / d.y;
    if (t < 0) return false;
    const px = Math.abs(o.x + d.x * t), pz = Math.abs(o.z + d.z * t);
    if (px > D.hw - 0.6 || pz > D.hd - 0.6) return false;
    const dx = px - (D.hw - D.r), dz = pz - (D.hd - D.r);
    if (dx > 0 && dz > 0 && dx * dx + dz * dz > (D.r - 0.6) * (D.r - 0.6)) return false;
  }
  return true;
}
function applyShift() { camera.setViewOffset(window.innerWidth, window.innerHeight, -viewShift.x, -viewShift.y, window.innerWidth, window.innerHeight); }
function placeCamera(polar, azim, dist, tgt) {
  _sph.set(dist, Math.max(0.0001, polar), azim);
  camera.position.setFromSpherical(_sph).add(tgt);
  camera.lookAt(tgt);
  camera.updateMatrixWorld();
}
const FIT_POINTS = [];
{
  const b = PLAY_BOUNDS, m = 1.1;
  for (const x of [b.x0 - m, 0, b.x1 + m]) for (const z of [b.z0 - 1.95, b.z1 + m * 0.3]) FIT_POINTS.push(new THREE.Vector3(x, 0, z)); // the far margin keeps the rules line printed on the felt in view
  FIT_POINTS.push(new THREE.Vector3(b.x0, 2.4, b.z0 - 0.4), new THREE.Vector3(b.x1, 1.2, b.z0 - 0.4));
}
const ext = { x0: 0, x1: 0, y0: 0, y1: 0, ok: true };
function extents(polar, azim, dist, tgt) {
  placeCamera(polar, azim, dist, tgt);
  const w = window.innerWidth, h = window.innerHeight;
  ext.x0 = ext.y0 = Infinity; ext.x1 = ext.y1 = -Infinity; ext.ok = true;
  for (const p of FIT_POINTS) {
    _v.copy(p).project(camera);
    if (_v.z > 1 || _v.z < -1) ext.ok = false;
    const x = (_v.x + 1) / 2 * w, y = (1 - _v.y) / 2 * h;
    ext.x0 = Math.min(ext.x0, x); ext.x1 = Math.max(ext.x1, x); ext.y0 = Math.min(ext.y0, y); ext.y1 = Math.max(ext.y1, y);
  }
  return ext;
}
function viewPose(name) {
  const v = VIEWS[name], w = window.innerWidth, h = window.innerHeight;
  const save = camera.position.clone(), q = camera.quaternion.clone();
  camera.clearViewOffset();
  const safeW = w - insets.left - insets.right, safeH = h - insets.top - insets.bottom;
  let lo = 15, hi = 900;
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2, e = extents(v.polar, v.azim, mid, target0);
    if (e.ok && e.x1 - e.x0 <= safeW && e.y1 - e.y0 <= safeH) hi = mid; else lo = mid;
  }
  const e = extents(v.polar, v.azim, hi, target0);
  const shift = { x: insets.left + safeW / 2 - (e.x0 + e.x1) / 2, y: insets.top + safeH / 2 - (e.y0 + e.y1) / 2 };
  camera.position.copy(save); camera.quaternion.copy(q); camera.updateMatrixWorld();
  applyShift();
  return { polar: v.polar, azim: v.azim, dist: hi, target: target0.clone(), shift };
}
function setView(name, animate = true) {
  view = name;
  const to = viewPose(name);
  $('view-label').textContent = 'View: ' + VIEWS[name].label;
  $('btn-reset-view').hidden = name === 'play';
  if (name === 'play') playDist = to.dist;
  if (!animate) { camAnim = null; viewShift.x = to.shift.x; viewShift.y = to.shift.y; applyShift(); placeCamera(to.polar, to.azim, to.dist, to.target); controls.target.copy(to.target); controls.update(); return; }
  _sph.setFromVector3(_v.copy(camera.position).sub(controls.target));
  camAnim = { t0: nowSec(), dur: 0.75, from: { polar: _sph.phi, azim: _sph.theta, dist: _sph.radius, target: controls.target.clone(), shift: { x: viewShift.x, y: viewShift.y } }, to };
}
function updateCamera(now) {
  if (!camAnim) return;
  let u = (now - camAnim.t0) / camAnim.dur; if (u >= 1) u = 1;
  const e = u * u * (3 - 2 * u), a = camAnim.from, b = camAnim.to;
  let da = b.azim - a.azim; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
  const tgt = _v.copy(a.target).lerp(b.target, e).clone();
  viewShift.x = a.shift.x + (b.shift.x - a.shift.x) * e; viewShift.y = a.shift.y + (b.shift.y - a.shift.y) * e; applyShift();
  placeCamera(a.polar + (b.polar - a.polar) * e, a.azim + da * e, a.dist + (b.dist - a.dist) * e, tgt);
  controls.target.copy(tgt);
  if (u >= 1) camAnim = null;
}

// ---------------------------------------------------------------- HUD
const hud = { moves: $('stat-moves'), time: $('stat-time'), total: $('stat-found-total'), bar: $('found-bar').firstElementChild, stock: $('stat-stock'), note: $('stat-stock-note'), fnd: [...document.querySelectorAll('.fnd')], seed: $('seed'), cache: {} };
function setText(el, key, text) { if (hud.cache[key] !== text) { hud.cache[key] = text; el.textContent = text; } }
const fmtTime = (s) => { s = Math.floor(s); const m = Math.floor(s / 60); return (m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : String(m)) + ':' + String(s % 60).padStart(2, '0'); };
function updateHUD() {
  setText(hud.moves, 'moves', String(game.moves));
  setText(hud.time, 'time', fmtTime(elapsed));
  const f = game.foundationCounts(), total = f[0] + f[1] + f[2] + f[3];
  f.forEach((n, s) => {
    setText(hud.fnd[s].lastElementChild, 'f' + s, n ? RANK_LABELS[n - 1] : '–');
    hud.fnd[s].classList.toggle('done', n === 13);
    hud.fnd[s].title = n ? `${SUIT_SYMBOLS[s]} built up to ${RANK_LABELS[n - 1]} (${n} of 13)` : `${SUIT_SYMBOLS[s]} waiting for its Ace`;
  });
  setText(hud.total, 'total', `${total} / 52`);
  if (hud.cache.bar !== total) { hud.cache.bar = total; hud.bar.style.width = (total / 52 * 100).toFixed(1) + '%'; }
  const st = game.piles[STOCK].length, wa = game.piles[WASTE].length;
  setText(hud.stock, 'stock', st ? String(st) : (wa ? 'empty ↻' : 'empty'));
  setText(hud.note, 'note', `waste ${wa} · pass ${game.recycles + 1}`);
  $('btn-undo').disabled = !game.canUndo();
  $('btn-auto').classList.toggle('pulse', mode === 'player' && !won && phase === 'playing' && game.allRevealed());
  if (hud.cache.board !== game.version) { hud.cache.board = game.version; $('board-text').textContent = game.describe(); }
}
let toastTimer = 0;
function toast(text, kind = '') {
  const el = $('toast'); el.textContent = text; el.className = 'show ' + kind;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.className = ''; }, kind === 'warn' ? 3400 : 2800);
}
function showBanner(text) { $('banner-text').textContent = text; $('banner').hidden = false; document.body.classList.add('attract'); }
function showWin() {
  const mine = mode === 'player';
  $('win-title').textContent = mine ? 'Solved!' : 'Demo solved';
  $('win-text').textContent = `${game.moves} moves · ${fmtTime(elapsed)} · seed ${game.seed}` + (mine ? '' : ' — your turn?');
  $('win').hidden = false;
}

// ---------------------------------------------------------------- game flow
function seedHashOf(seed) { return seedToUint32(seed) & 0xffff; }
function newGame(seed, { collect = true } = {}) {
  const now = nowSec();
  game.newGame(seed);
  elapsed = 0; timerOn = false; won = false; celebrateAt = 0; auto = null; hintIdx = 0; demo.i = 0; revealedTold = false;
  hud.seed.value = String(game.seed);
  $('win').hidden = true;
  table.setGlows([]); table.setHighlight([]);
  dealEnd = table.deal(game, now, { collect, seedHash: seedHashOf(game.seed) });
  phase = 'dealing';
  updateHUD();
}
function skipDeal() { if (phase === 'dealing') { table.finishNow(); phase = 'playing'; dealEnd = 0; } }
function takeControl() {
  if (mode !== 'attract') return;
  mode = 'player';
  $('banner').hidden = true; document.body.classList.remove('attract');
  if (won) showWin(); else toast('You have the table — carry on from here, or start a New game.');
  updateHUD();
}
function afterAction(result, kind = 'move') {
  const now = nowSec();
  if (phase === 'dealing') { table.finishNow(); phase = 'playing'; }
  table.sync(game, now, { kind });
  timerOn = true; hintClear();
  updateHUD();
  if (!won && game.isWon()) { won = true; timerOn = false; auto = null; celebrateAt = now + 0.6; clearTimeout(toastTimer); $('toast').className = ''; updateHUD(); }
  else if (mode === 'player' && !auto && !revealedTold && game.allRevealed()) { revealedTold = true; toast('Every card is face up — press A (To foundations) to finish automatically.'); }
  return result;
}
function doDraw() {
  const r = game.draw();
  if (!r) { toast('The stock and the waste are both empty.', 'warn'); return null; }
  if (r.type === 'recycle' && mode === 'player') toast(`Waste recycled into the stock — pass ${game.recycles + 1}.`);
  return afterAction(r, r.type);
}
function doMove(from, to, count = 1, kind = 'move') {
  const r = game.move(from, to, count);
  return r ? afterAction(r, kind) : null;
}
function doUndo() {
  const now = nowSec();
  if (!game.canUndo()) { toast('Nothing to undo.'); return; }
  auto = null;
  if (won) { won = false; celebrateAt = 0; table.stopCelebration(now); $('win').hidden = true; }
  game.undo();
  table.sync(game, now, { kind: 'undo' });
  hintClear(); updateHUD();
}
function startAuto() {
  if (won || phase !== 'playing') return;
  auto = { nextAt: 0, count: 0 };
}
function driveAuto(now) {
  if (!auto || now < auto.nextAt || won) return;
  let step = null;
  if (game.allRevealed()) step = game.autoFinishStep();
  else for (const from of [6, 7, 8, 9, 10, 11, 12, WASTE]) {
    const card = game.top(from);
    if (card >= 0 && game.canMove(from, FOUNDATION + suitOf(card), 1)) { step = { type: 'move', from, to: FOUNDATION + suitOf(card), count: 1 }; break; }
  }
  if (!step || auto.count > 700) {
    if (auto.count === 0) toast('No card can go to the foundations right now.');
    auto = null; return;
  }
  const r = game.apply(step);
  if (!r) { auto = null; return; }
  auto.count++;
  afterAction(r, 'auto');
  auto.nextAt = now + (r.type === 'move' ? 0.12 : 0.09);
}
function driveDemo(now) {
  if (mode !== 'attract' || phase !== 'playing' || won || now < demo.nextAt) return;
  let r = null;
  const m = demo.moves[demo.i];
  if (m) { r = game.apply(m); demo.i++; }
  if (!r) { const s = game.suggestions(); r = s.length ? game.apply(s[0]) : null; }
  if (!r) { newGame(DEMO_SEED); return; }
  afterAction(r, 'move');
  const next = demo.moves[demo.i];
  let gap = r.type === 'move' ? 0.62 : (next && next.type === 'draw' ? 0.27 : 0.4);
  if (game.allRevealed()) gap = game.piles[STOCK].length + game.piles[WASTE].length === 0 ? 0.13 : gap * 0.5;
  demo.nextAt = now + gap;
}
function hintClear() { hinted = null; if (hintClearAt) { hintClearAt = 0; table.setGlows([]); } }
function restOf(card) { return table.cards[card].rest; }
function pileGlow(p) {
  const a = game.piles[p];
  if (!a.length) { const b = pileBase(p); return { x: b.x, z: b.z, y: 0 }; }
  const r = restOf(a[a.length - 1]);
  return { x: r.x, z: r.z, y: r.y + CARD.T / 2, yaw: r.yaw };
}
function runGlow(p, count) {
  const a = game.piles[p], first = restOf(a[a.length - count]), last = restOf(a[a.length - 1]);
  return { x: last.x, z: (first.z + last.z) / 2, y: last.y + CARD.T / 2, hh: (last.z - first.z) / 2 + CARD.H / 2 };
}
function doHint() {
  if (won || phase !== 'playing') return;
  const s = game.suggestions();
  if (!s.length) { toast('No moves left — try Undo or a New game.', 'warn'); return; }
  const m = s[hintIdx % s.length]; hintIdx++;
  toast('Hint: ' + m.text + (s.length > 1 ? `  (${((hintIdx - 1) % s.length) + 1}/${s.length})` : '') + ' — Enter plays it');
  table.setGlows(m.type === 'draw' ? [pileGlow(STOCK)] : [runGlow(m.from, m.count), pileGlow(m.to)]);
  hintClearAt = nowSec() + 4.5; hinted = m;
}
function playHint() {
  const m = hinted;
  if (!m) return false;
  hintClear();
  const r = game.apply(m);
  if (r) afterAction(r, r.type === 'move' ? 'move' : r.type);
  return !!r;
}

// ---------------------------------------------------------------- pointer input
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitPoint = new THREE.Vector3();
let press = null, hoverEvt = null;
function setRay(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
}
function planePoint(y) { plane.constant = -y; return ray.ray.intersectPlane(plane, hitPoint) ? hitPoint : null; }
function pickTarget(e) {
  setRay(e);
  const id = table.pick(ray);
  if (id >= 0) { const loc = game.locate(id); return { card: id, pile: loc.pile, index: loc.index, faceUp: loc.faceUp }; }
  const p = planePoint(0);
  if (!p) return null;
  for (let pile = 0; pile < 13; pile++) {
    const b = pileBase(pile);
    if (Math.abs(p.x - b.x) <= CARD.W / 2 + 0.25 && Math.abs(p.z - b.z) <= CARD.H / 2 + 0.25) return { card: -1, pile, index: -1, faceUp: false };
  }
  return null;
}
/** Cards that would travel with this one, or null when it cannot be picked up. */
function movableRun(hit) {
  if (!hit || hit.card < 0 || won) return null;
  const a = game.piles[hit.pile];
  if (hit.pile === STOCK) return null;
  if (isTableau(hit.pile)) return hit.faceUp ? a.slice(hit.index) : null;
  return a.length ? [a[a.length - 1]] : null; // waste / foundation: only the top card
}
function onPointerDown(e) {
  if (!ready || e.button !== 0) return;
  try { window.focus(); canvas.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
  takeControl();
  skipDeal();
  auto = null;
  const hit = won ? null : pickTarget(e);
  if (!hit) { press = null; return; }
  controls.enabled = false; // this gesture belongs to the cards, not the camera
  try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  const card = hit.card >= 0 ? table.cards[hit.card] : null;
  const g = planePoint(card ? card.cur.y : 0);
  press = { id: e.pointerId, x: e.clientX, y: e.clientY, hit, dragging: false, gx: g ? g.x : 0, gz: g ? g.z : 0 };
}
function startDrag(e) {
  const run = movableRun(press.hit);
  if (!run) return false;
  const lead = table.cards[run[0]];
  press.dragging = true; press.run = run; press.from = press.hit.pile;
  press.offX = lead.cur.x - press.gx; press.offZ = lead.cur.z - press.gz;
  table.beginDrag(run, nowSec());
  table.setHighlight([]); hintClear();
  canvas.style.cursor = 'grabbing';
  return true;
}
function dragUpdate(e, pr = press) {
  setRay(e);
  const p = planePoint(DRAG_Y);
  if (!p || !pr) return;
  table.dragTo(p.x + pr.offX * 0.6, p.z + pr.offZ * 0.6);
  const t = findDropTarget(pr);
  table.setGlows(t && t.legal ? [pileGlow(t.pile)] : []);
}
function overlap(ax, az, bx0, bx1, bz0, bz1) {
  const w = Math.min(ax + CARD.W / 2, bx1) - Math.max(ax - CARD.W / 2, bx0), h = Math.min(az + CARD.H / 2, bz1) - Math.max(az - CARD.H / 2, bz0);
  return w > 0 && h > 0 ? w * h : 0;
}
function findDropTarget(p) {
  const lx = table.dragX, lz = table.dragZ, count = p.run.length, lead = p.run[0], area = CARD.W * CARD.H, pad = 0.6;
  let bestLegal = null, bestIllegal = null, self = 0;
  for (let pile = FOUNDATION; pile < 13; pile++) {
    const b = pileBase(pile), a = game.piles[pile];
    let z0 = b.z - CARD.H / 2, z1 = b.z + CARD.H / 2;
    if (isTableau(pile) && a.length) z1 = restOf(a[a.length - 1]).z + CARD.H / 2;
    if (pile === p.from && isTableau(pile)) { const below = a.length - count; z1 = below > 0 ? restOf(a[below - 1]).z + CARD.H / 2 + 3 : b.z + CARD.H / 2; }
    const ov = overlap(lx, lz, b.x - CARD.W / 2 - pad, b.x + CARD.W / 2 + pad, z0 - pad, z1 + pad);
    if (!ov) continue;
    if (pile === p.from) { self = ov; continue; }
    let to = pile, why;
    if (isFoundation(pile)) { to = FOUNDATION + suitOf(lead); why = game.whyNot(p.from, to, count); if (to === p.from) why = 'x'; }
    else why = game.whyNot(p.from, pile, count);
    const cand = { pile: to, over: pile, ov, legal: why === '', why };
    if (cand.legal) { if (!bestLegal || ov > bestLegal.ov) bestLegal = cand; } else if (!bestIllegal || ov > bestIllegal.ov) bestIllegal = cand;
  }
  if (bestLegal && bestLegal.ov >= area * 0.12) return bestLegal;
  if (bestIllegal && bestIllegal.ov >= area * 0.3 && bestIllegal.ov > self) return bestIllegal;
  return null;
}
function finishDrag(p) {
  const now = nowSec();
  const t = findDropTarget(p);
  table.setGlows([]);
  canvas.style.cursor = '';
  if (t && t.legal) {
    const r = game.move(p.from, t.pile, p.run.length);
    if (r) { afterAction(r, 'move'); table.endDrag(now); return; }
  }
  if (t && !t.legal && t.why !== 'x') { toast(t.why, 'warn'); table.endDrag(now, { reject: true }); return; }
  table.endDrag(now); // dropped nowhere in particular: glide home
}
function smartMove(hit) {
  const now = nowSec();
  const run = movableRun(hit);
  if (!run) {
    if (hit.card >= 0 && !hit.faceUp && isTableau(hit.pile)) { table.refuse([hit.card], now); toast('That card is face down — free the cards on top of it first.'); }
    return false;
  }
  const from = hit.pile, lead = run[0], count = run.length;
  if (isFoundation(from)) { toast('Drag a foundation card back to a column if you need it.'); return false; }
  if (count === 1 && game.canMove(from, FOUNDATION + suitOf(lead), 1)) return !!doMove(from, FOUNDATION + suitOf(lead), 1);
  let best = -1, bestScore = -1;
  for (let c = 0; c < 7; c++) {
    const to = TABLEAU + c;
    if (to === from || !game.canMove(from, to, count)) continue;
    const dst = game.piles[to];
    let score = dst.length ? 10 + (dst.length - game.down[c]) : 1;
    if (!dst.length && isTableau(from) && game.piles[from].length === count) continue; // King already heads a column
    if (score > bestScore) { bestScore = score; best = to; }
  }
  if (best >= 0) return !!doMove(from, best, count);
  table.refuse(run, now);
  toast(`No legal move for the ${cardLabel(lead)}${count > 1 ? ' run' : ''} right now.`, 'warn');
  return false;
}
function clickHit(hit, e) {
  const t = performance.now();
  // second click of a double-click must not fire a second automatic move
  if (lastClick && t - lastClick.t < 380 && Math.hypot(e.clientX - lastClick.x, e.clientY - lastClick.y) < 8 && lastClick.moved) { lastClick = null; return; }
  let moved = false;
  if (hit.pile === STOCK) { doDraw(); moved = false; }
  else if (hit.card >= 0) moved = smartMove(hit);
  lastClick = { t, x: e.clientX, y: e.clientY, moved };
}
function onPointerMove(e) {
  if (press && e.pointerId === press.id) {
    if (!press.dragging && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5) startDrag(e);
    if (press.dragging) dragUpdate(e);
    return;
  }
  if (e.pointerType === 'mouse' && e.buttons === 0) hoverEvt = e;
}
function onPointerUp(e) {
  if (!press || e.pointerId !== press.id) return;
  try { canvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  controls.enabled = true;
  const p = press; press = null;
  if (p.dragging) { dragUpdate(e, p); finishDrag(p); } else clickHit(p.hit, e);
}
function onPointerCancel(e) {
  if (!press || e.pointerId !== press.id) return;
  controls.enabled = true;
  const p = press; press = null;
  if (p.dragging) { table.setGlows([]); table.endDrag(nowSec()); canvas.style.cursor = ''; }
}
function cancelDrag() { if (press && press.dragging) { const p = press; press = null; controls.enabled = true; table.setGlows([]); table.endDrag(nowSec()); canvas.style.cursor = ''; return true; } return false; }
function updateHover() {
  if (!hoverEvt || press || !ready) return;
  const e = hoverEvt; hoverEvt = null;
  if (won || phase !== 'playing') { table.setHighlight([]); canvas.style.cursor = ''; return; }
  const hit = pickTarget(e);
  const run = movableRun(hit);
  if (run) { table.setHighlight(run); canvas.style.cursor = 'grab'; }
  else { table.setHighlight([]); canvas.style.cursor = hit && hit.pile === STOCK ? 'pointer' : ''; }
}
canvas.addEventListener('pointerdown', onPointerDown, { capture: true });
canvas.addEventListener('pointermove', onPointerMove);
canvas.addEventListener('pointerup', onPointerUp);
canvas.addEventListener('pointercancel', onPointerCancel);
canvas.addEventListener('pointerleave', () => { hoverEvt = null; if (!press && table) { table.setHighlight([]); } });
canvas.addEventListener('dblclick', (e) => e.preventDefault());
// Fallbacks for environments that deliver mouse / touch / click events without pointer events (scripted input).
let lastPointerAt = -1e9;
for (const type of ['pointerdown', 'pointerup']) canvas.addEventListener(type, () => { lastPointerAt = performance.now(); }, { capture: true });
canvas.addEventListener('mousedown', (e) => { if (ready && e.button === 0) takeControl(); });
canvas.addEventListener('touchstart', () => { if (ready) takeControl(); }, { passive: true });
canvas.addEventListener('click', (e) => {
  if (!ready || e.button !== 0 || performance.now() - lastPointerAt < 600) return; // already handled through pointer events
  takeControl(); skipDeal(); auto = null;
  const hit = won ? null : pickTarget(e);
  if (hit) clickHit(hit, e);
});

// orbit controls are created after our own listeners so that card gestures win
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.12;
controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
controls.minDistance = 16; controls.maxDistance = 300; controls.minPolarAngle = 0; controls.maxPolarAngle = 1.44;
controls.maxTargetRadius = 42; controls.rotateSpeed = 0.7; controls.zoomSpeed = 0.9;
let userOrbit = false;
controls.addEventListener('start', () => { userOrbit = true; camAnim = null; });
controls.addEventListener('end', () => { userOrbit = false; });
controls.addEventListener('change', () => { if (userOrbit && view !== 'free') { view = 'free'; $('view-label').textContent = 'View: Free'; $('btn-reset-view').hidden = false; } });

// ---------------------------------------------------------------- buttons / keyboard
function gameButton(id, fn) { $(id).addEventListener('click', (e) => { if (!ready) return; takeControl(); skipDeal(); fn(e); e.currentTarget.blur(); }); }
function randomSeed() { return 1 + Math.floor(Math.random() * 999999); }
function newFromUI() {
  const typed = hud.seed.value.trim();
  if (performance.now() - seedAppliedAt < 1200) return; // the edited seed has just been dealt
  newGame(typed !== '' && typed !== String(game.seed) ? typed : randomSeed());
}
function applyTypedSeed() {
  clearTimeout(seedTimer);
  if (!ready) return;
  const typed = hud.seed.value.trim();
  if (typed === '' || typed === String(game.seed)) return;
  takeControl(); seedAppliedAt = performance.now(); newGame(typed);
}
gameButton('btn-new', newFromUI);
gameButton('btn-restart', () => newGame(game.seed));
gameButton('btn-undo', doUndo);
gameButton('btn-hint', doHint);
gameButton('btn-auto', startAuto);
gameButton('win-new', () => newGame(randomSeed()));
gameButton('win-replay', () => newGame(game.seed));
$('seed-form').addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(seedTimer); if (!ready) return; takeControl(); const typed = hud.seed.value.trim(); seedAppliedAt = performance.now(); newGame(typed === '' ? randomSeed() : typed); hud.seed.blur(); });
hud.seed.addEventListener('input', () => { clearTimeout(seedTimer); seedTimer = setTimeout(applyTypedSeed, 900); });
hud.seed.addEventListener('change', applyTypedSeed);
hud.seed.addEventListener('focus', () => { if (ready) takeControl(); hud.seed.select(); });
const cycleView = () => setView(VIEW_ORDER[(VIEW_ORDER.indexOf(view) + 1) % VIEW_ORDER.length]);
$('btn-view').addEventListener('click', (e) => { cycleView(); e.currentTarget.blur(); });
$('btn-reset-view').addEventListener('click', (e) => { setView('play'); e.currentTarget.blur(); });
const toggleHelp = (on) => { $('help').hidden = on === undefined ? !$('help').hidden : !on; };
$('btn-help').addEventListener('click', (e) => { toggleHelp(); e.currentTarget.blur(); });
$('help-close').addEventListener('click', () => toggleHelp(false));
window.addEventListener('keydown', (e) => {
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') { if (e.key === 'Escape') e.target.blur(); return; }
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (k === 'v') { cycleView(); return; }
  if (k === '0' || k === 'Home') { setView('play'); return; }
  if (k === '?' || k === 'F1') { e.preventDefault(); toggleHelp(); return; }
  if (k === 'Escape') { if (!cancelDrag()) toggleHelp(false); return; }
  if (['Shift', 'Control', 'Alt', 'Meta', 'Tab', 'CapsLock'].includes(k) || /^F\d+$/.test(k)) return;
  if (!ready) return;
  const wasAttract = mode === 'attract';
  takeControl();
  if ((e.ctrlKey || e.metaKey)) { if (k === 'z') { e.preventDefault(); skipDeal(); doUndo(); } return; }
  if (e.altKey) return;
  if (k === 'Enter' && hinted) { e.preventDefault(); playHint(); }
  else if (k === ' ' || k === 'd' || k === 'Enter') { e.preventDefault(); if (tag === 'BUTTON') return; skipDeal(); if (!won) { auto = null; doDraw(); } }
  else if (k === 'z' || k === 'u' || k === 'Backspace') { e.preventDefault(); skipDeal(); doUndo(); }
  else if (k === 'a' || k === 'f') { skipDeal(); startAuto(); }
  else if (k === 'h') { skipDeal(); doHint(); }
  else if (k === 'n') newGame(randomSeed());
  else if (k === 'r') newGame(game.seed);
  else if (wasAttract) { /* any other key simply hands over control */ }
});
window.addEventListener('resize', () => { if (SOFTWARE) { quality.scale = softwareScale(); quality.lastChange = nowSec(); } onResize(); });
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(quality.base * quality.scale);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  measureInsets();
  applyShift();
  if (view !== 'free') setView(view, false);
}

// ---------------------------------------------------------------- state probe
const screenOf = (x, y, z) => { _v.set(x, y, z).project(camera); return { x: Math.round((_v.x + 1) / 2 * window.innerWidth), y: Math.round((1 - _v.y) / 2 * window.innerHeight) }; };
function pileScreen(p) {
  const a = game.piles[p];
  if (a.length && table) { const c = table.cards[a[a.length - 1]].cur; return screenOf(c.x, c.y, c.z); }
  const b = pileBase(p); return screenOf(b.x, 0, b.z);
}
function publish(now) {
  const f = game.foundationCounts();
  const state = {
    frame: frameNo, t: now,
    game: {
      seed: game.seed, moves: game.moves, foundations: f, stock: game.piles[STOCK].length, waste: game.piles[WASTE].length, won, mode,
      foundationTotal: f[0] + f[1] + f[2] + f[3], time: Math.round(elapsed * 10) / 10, passes: game.recycles + 1, phase, canUndo: game.canUndo(),
      tableau: game.piles.slice(TABLEAU).map((a) => a.length), faceDown: game.down.slice(),
    },
    cards: { faceUp: game.faceUpCount(), moving: table ? table.moving : 0, total: 52, dragging: press && press.dragging ? press.run.length : 0 },
    view: { name: view, msaa: !SOFTWARE, jsMs: Math.round(jsMs * 10) / 10, fps: Math.round(fps * 10) / 10, pixelRatio: Math.round(quality.base * quality.scale * 100) / 100 },
  };
  if (ready) {
    state.piles = { stock: pileScreen(STOCK), waste: pileScreen(WASTE), foundations: [2, 3, 4, 5].map(pileScreen), tableau: [6, 7, 8, 9, 10, 11, 12].map(pileScreen) };
    state.camera = { position: camera.position.toArray().map((v) => Math.round(v * 100) / 100), target: controls.target.toArray().map((v) => Math.round(v * 100) / 100) };
  }
  window.__SCENE_STATE__ = state;
}

// ---------------------------------------------------------------- main loop
let hudClock = -1;
/** Dynamic resolution: trade a little sharpness for frame rate on slow (software) renderers, and take it back when possible.
 *  Decisions use whole two-second windows so that a single long frame (texture upload, tab switch) never triggers a change. */
function adaptQuality(now) {
  const q = quality;
  q.frames++;
  if (now - q.windowStart < 2) return;
  const rate = q.frames / (now - q.windowStart);
  q.frames = 0; q.windowStart = now;
  if (!ready || FLAGS.has('noadapt') || now - q.lastChange < 4) { q.slow = 0; q.fast = 0; return; }
  q.slow = rate < 23 ? q.slow + 1 : 0;
  q.fast = rate > 50 ? q.fast + 1 : 0;
  const px = window.innerWidth * window.innerHeight * q.base * q.base;
  const min = Math.min(0.7, Math.max(0.5, Math.sqrt(560000 / px)));
  if (q.slow >= 2 && q.scale > min) {
    if (now - q.lastUp < 12) q.lockUntil = now + 60; // the last step up did not hold
    const want = q.scale * Math.sqrt(rate / 32);
    q.scale = Math.max(min, Math.min(q.scale - 0.1, Math.floor(want * 20) / 20)); q.lastChange = now; q.slow = 0; onResize();
  } else if (q.fast >= 3 && q.scale < 1 && now > q.lockUntil) {
    q.scale = Math.min(1, q.scale + 0.1); q.lastChange = now; q.lastUp = now; q.fast = 0; onResize();
  }
}
let jsMs = 0;
function frame() {
  requestAnimationFrame(frame);
  const t0 = performance.now();
  const now = nowSec();
  const dt = Math.min(0.25, Math.max(0, now - lastT)); lastT = now; frameNo++;
  if (dt > 0) fps += (1 / dt - fps) * 0.08;
  if (ready) {
    if (phase === 'dealing' && now >= dealEnd) { phase = 'playing'; demo.nextAt = now + 0.75; }
    if (timerOn && !won && phase === 'playing') elapsed += dt;
    driveDemo(now); driveAuto(now);
    if (won && celebrateAt && now >= celebrateAt) { celebrateAt = 0; celebrationStart = now; table.startCelebration(now); showWin(); }
    if (won && mode === 'attract' && !celebrateAt && now - celebrationStart > 14.5) newGame(DEMO_SEED);
    if (hintClearAt && now > hintClearAt) hintClear();
    updateHover();
    table.glow.mat.uniforms.uPulse.value = 0.72 + 0.28 * Math.sin(now * 6);
    table.contact.mat.uniforms.uPx.value = SOFTWARE ? (2 * camera.position.distanceTo(controls.target) * Math.tan(camera.fov * Math.PI / 360)) / (window.innerHeight * quality.base * quality.scale) * 1.15 : 0;
    table.update(now, dt);
    if (props) props.setTime(elapsed);
  }
  updateCamera(now);
  if (!camAnim) controls.update();
  if (textures && textures.lowRes && camera.position.distanceTo(controls.target) < playDist * 0.66) upgradeTextures(textures); // close inspection: fetch the 4K art
  if (room) { const hidden = backgroundHidden(); room.dome.visible = !hidden; room.floor.visible = !hidden; room.base.visible = !hidden; }
  renderer.render(scene, camera);
  publish(now);
  const sec = Math.floor(elapsed);
  if (sec !== hudClock) { hudClock = sec; setText(hud.time, 'time', fmtTime(elapsed)); }
  adaptQuality(now);
  jsMs += (performance.now() - t0 - jsMs) * 0.1;
}

// ---------------------------------------------------------------- boot
hud.seed.value = String(game.seed);
measureInsets();
setView('play', false);
updateHUD();
publish(nowSec());
requestAnimationFrame(frame);
(async function boot() {
  const bar = $('loading-bar');
  try {
    timings.start = Math.round(performance.now());
    const tex = textures = await loadTextures(renderer, (f) => { bar.style.width = Math.round(8 + f * 70) + '%'; }, SOFTWARE && !FLAGS.has('hires'));
    timings.textures = Math.round(performance.now());
    const propSet = FLAGS.has('noprops') ? null : await loadProps(scene, tex).catch((err) => { console.warn('Props unavailable', err); return null; });
    bar.style.width = '90%';
    timings.props = Math.round(performance.now());
    room = buildTable(scene, tex);
    table = new CardTable(scene, tex.cards);
    props = propSet;
    timings.built = Math.round(performance.now());
    for (const [k, t] of Object.entries(tex)) if (t && t.isTexture) { renderer.initTexture(t); timings['up_' + k] = Math.round(performance.now()); }
    renderer.compile(scene, camera);
    timings.compiled = Math.round(performance.now());
    measureInsets(); setView('play', false);
    ready = true; quality.lastChange = nowSec();
    dealEnd = table.deal(game, nowSec() + 0.35, { collect: false, seedHash: seedHashOf(game.seed) });
    phase = 'dealing';
    showBanner(`Watching a sample game on winnable deal #${DEMO_SEED} — click a card or press any key to play`);
    bar.style.width = '100%';
    $('loading').classList.add('done');
    setTimeout(() => { $('loading').hidden = true; }, 700);
    updateHUD();
  } catch (err) {
    console.error(err);
    $('loading-text').textContent = 'Could not load the table: ' + (err && err.message ? err.message : err);
  }
})();

// small debugging / automation surface
window.__KLONDIKE__ = {
  game, renderer, scene, camera, timings, get table() { return table; }, newGame: (s) => { takeControl(); newGame(s); }, takeControl, setView,
  cardScreen: (id) => { const c = table.cards[id].cur; return screenOf(c.x, c.y, c.z); }, pileScreen,
  /** Screen point on the always-visible top strip of a card (where its index is printed). */
  gripScreen: (id) => { const c = table.cards[id].cur; return screenOf(c.x, c.y, c.z - CARD.H / 2 + 1.1); },
  hint: () => game.suggestions()[0] || null,
  skipDeal, autoplay: (n = 1) => { for (let i = 0; i < n; i++) { const s = game.suggestions(); if (!s.length || game.isWon()) break; afterAction(game.apply(s[0]), 'move'); } },
};
