// NOVA STRIKE pinball — bootstrap, loop, input, HUD, camera, audio.
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { buildLayout, UNIT, BALL_R } from './layout.js';
import { PinballSim, DT, MAX_MULT } from './sim.js';
import { AttractAI } from './ai.js';
import { TableView, buildRoom, addArcadeProps } from './view.js';

const $ = (id) => document.getElementById(id);
const T0 = performance.now();
// Seeds whose (deterministic) demo games show launch, lanes, bumpers, a ramp shot and drop targets within the first ~10 s.
const ATTRACT_SEEDS = [87, 1, 95, 71];
const params = new URLSearchParams(location.search);

// ---------------------------------------------------------------- state published for inspection
let frame = 0, mode = 'attract', sim = null, ai = null, view = null, fpsEma = 0;
const ballWorld = new THREE.Vector3();
function publish() {
  const g = sim ? { score: sim.score, ball: sim.ballNum, ballsLeft: sim.ballsLeft, inPlay: !!sim.inPlay, mode } : { score: 0, ball: 1, ballsLeft: 2, inPlay: false, mode };
  let bs = { x: 0, y: 0, z: 0, speed: 0 };
  if (sim && view) { view.toWorld(sim.bp.x, sim.bp.y, sim.bp.z, ballWorld); bs = { x: ballWorld.x, y: ballWorld.y, z: ballWorld.z, speed: sim.speed * UNIT }; }
  window.__SCENE_STATE__ = {
    frame, t: (performance.now() - T0) / 1000, game: g, ballState: bs,
    multiplier: sim ? sim.mult : 1, phase: sim ? sim.phase : 'loading', gameOver: sim ? !!sim.gameOver : false,
    plunger: sim ? { power: sim.pl.pull, charging: sim.pl.charging } : { power: 0, charging: false },
    flippers: sim ? { left: sim.flippers[0].pressed, right: sim.flippers[1].pressed, leftAngle: sim.flippers[0].a, rightAngle: sim.flippers[1].a } : { left: false, right: false },
    targetsDown: sim ? sim.targets.map((t) => t.down) : [], lanes: sim ? sim.lanes.slice() : [], stats: sim ? Object.assign({}, sim.stats) : {},
    camera: cam.mode, fps: Math.round(fpsEma * 10) / 10, pixelRatio: quality.pr, paused, units: 'metres, world space (y up)',
  };
}

// ---------------------------------------------------------------- renderer / scene
const canvas = $('gl');
// Probe the GPU first: software rasterisers (SwiftShader, llvmpipe) get a lighter pipeline (no MSAA, no shadow maps).
let software = false;
try { const pc = document.createElement('canvas'), pgl = pc.getContext('webgl2') || pc.getContext('webgl'); if (pgl) { const ext = pgl.getExtension('WEBGL_debug_renderer_info'); const name = ext ? String(pgl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''; software = /swiftshader|llvmpipe|software|basic render/i.test(name); const lose = pgl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); } } catch (e) { /* ignore */ }
if (params.has('software')) software = params.get('software') !== '0';
const renderer = new THREE.WebGLRenderer({ canvas, antialias: params.has('aa') ? params.get('aa') !== '0' : !software, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
// real-time shadow maps are too costly for software rasterisers; there the baked contact shadows + ball blob shadow carry the look
renderer.shadowMap.enabled = params.has('shadows') ? params.get('shadows') !== '0' : !software; renderer.shadowMap.type = params.get('shadows') === 'basic' ? THREE.BasicShadowMap : THREE.PCFShadowMap;
const quality = { pr: 1, max: Math.min(window.devicePixelRatio || 1, 2), min: 0.6, t: 0, n: 0, acc: 0 };
quality.pr = software ? Math.min(1, quality.max) : quality.max;
if (params.has('pr')) { quality.pr = +params.get('pr'); quality.fixed = true; }
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x070818); scene.fog = new THREE.Fog(0x070818, 5.5, 11);
const camera = new THREE.PerspectiveCamera(44, 1, 0.05, 40);
camera.position.set(0, 2.3, 1.2);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.12; controls.minDistance = 0.35; controls.maxDistance = 6; controls.maxPolarAngle = Math.PI * 0.495; controls.target.set(0, 0.95, -0.05); controls.zoomSpeed = 0.8;
const cam = { mode: 'play', pos: new THREE.Vector3(), tgt: new THREE.Vector3(), settle: 0, presets: {} };

const hemi = new THREE.HemisphereLight(0x9fb0ff, 0x241640, 0.45); scene.add(hemi);
const key = new THREE.DirectionalLight(0xfff1dc, 2.6); key.position.set(-0.9, 3.4, 1.0); key.target.position.set(0, 0.9, -0.05);
key.castShadow = renderer.shadowMap.enabled; key.shadow.mapSize.set(software ? 1024 : 2048, software ? 1024 : 2048);
{ const c = key.shadow.camera; c.left = -0.5; c.right = 0.5; c.top = 0.75; c.bottom = -0.75; c.near = 1.2; c.far = 4.6; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.004; }
scene.add(key, key.target);
const fill = new THREE.PointLight(0x6a8cff, 1.2, 4, 1.8); fill.position.set(0.9, 1.9, -0.9); if (params.get('pt') !== '0') scene.add(fill);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(quality.pr); renderer.setSize(w, h, false); if (typeof bg !== 'undefined') invalidateBackdrop();
  camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
  computePresets();
}
window.addEventListener('resize', resize);

// camera presets are fitted to the viewport so the whole playfield is always visible
const fitPts = [];
function fitDistance(tgt, dir, pts, mx, myTop, myBot) {
  let lo = 0.4, hi = 9; const p = new THREE.Vector3(), c = camera.clone();
  for (let i = 0; i < 26; i++) {
    const d = (lo + hi) / 2; c.position.copy(tgt).addScaledVector(dir, d); c.lookAt(tgt); c.updateMatrixWorld(true); c.updateProjectionMatrix();
    let ok = true; for (const q of pts) { p.copy(q).project(c); if (Math.abs(p.x) > mx || p.y > myTop || p.y < -myBot || p.z > 1) { ok = false; break; } }
    if (ok) hi = d; else lo = d;
  }
  return hi;
}
function computePresets() {
  if (!view) return;
  const narrow = camera.aspect < 0.9;
  const mk = (tgt, dir, mx, myT, myB) => { dir.normalize(); const d = fitDistance(tgt, dir, fitPts, mx, myT, myB); return { pos: tgt.clone().addScaledVector(dir, d), tgt: tgt.clone() }; };
  cam.presets.play = mk(new THREE.Vector3(0, 0.97, -0.02), new THREE.Vector3(0, 0.9, 1.0), 0.97, narrow ? 0.76 : 0.86, narrow ? 0.68 : 0.97);
  cam.presets.top = mk(new THREE.Vector3(0, 0.95, 0), new THREE.Vector3(0, 1, 0.06), 0.97, 0.9, 0.9);
  cam.presets.free = mk(new THREE.Vector3(0, 0.95, -0.05), new THREE.Vector3(0.85, 0.9, 1.0), 0.8, 0.7, 0.72);
  if (cam.goal) cam.goal = cam.presets[cam.mode];
}
function setCamera(m, instant) {
  cam.mode = m; $('bCam').textContent = 'Camera: ' + { play: 'Play', top: 'Top', free: 'Free' }[m];
  cam.settle = 1.4; cam.goal = cam.presets[m]; cam.fly = 1.6;
  if (instant && cam.goal) { camera.position.copy(cam.goal.pos); controls.target.copy(cam.goal.tgt); camera.lookAt(controls.target); cam.settle = 0; }
}
function toFree() { cam.fly = 0; if (cam.mode !== 'free') { cam.mode = 'free'; $('bCam').textContent = 'Camera: Free'; } }
let dragFrom = null;     // a real drag (not a click) or the wheel hands the camera to the orbit controls
canvas.addEventListener('pointerdown', (e) => { dragFrom = { x: e.clientX, y: e.clientY }; });
window.addEventListener('pointermove', (e) => { if (dragFrom && Math.hypot(e.clientX - dragFrom.x, e.clientY - dragFrom.y) > 6) toFree(); });
window.addEventListener('pointerup', () => { dragFrom = null; }); window.addEventListener('pointercancel', () => { dragFrom = null; });
canvas.addEventListener('wheel', () => toFree(), { passive: true });

// ---------------------------------------------------------------- audio (created on first user gesture only)
const sfx = {
  ctx: null, muted: false, master: null,
  ensure() { if (this.ctx || this.muted) { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); return; } try { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; this.ctx = new C(); this.master = this.ctx.createGain(); this.master.gain.value = 0.22; this.master.connect(this.ctx.destination); } catch (e) { this.ctx = null; } },
  tone(f0, f1, dur, type = 'sine', vol = 0.5, delay = 0) { const c = this.ctx; if (!c || this.muted || mode === 'attract') return; const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02); },
  noise(dur, vol = 0.4, freq = 1800) { const c = this.ctx; if (!c || this.muted || mode === 'attract') return; if (!this.nb) { this.nb = c.createBuffer(1, c.sampleRate * 0.4, c.sampleRate); const d = this.nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } const s = c.createBufferSource(); s.buffer = this.nb; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; const g = c.createGain(); g.gain.setValueAtTime(vol, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur); s.connect(f); f.connect(g); g.connect(this.master); s.start(); s.stop(c.currentTime + dur + 0.02); },
};

// ---------------------------------------------------------------- HUD
const hud = { score: -1, ball: -1, left: -1, mult: -1, banner: '', feed: [], capT: 0, capKey: '', annT: 0 };
const fmt = (n) => n.toLocaleString('en-US');
function setBanner(html) { if (hud.banner !== html) { hud.banner = html; $('banner').innerHTML = html; $('banner').style.display = html ? '' : 'none'; } }
function feed(pts, label, big, mult) {
  const el = document.createElement('div'); el.className = 'it' + (big ? ' big' : ''); el.innerHTML = `<b>+${fmt(pts)}</b>${label}` + (mult > 1 ? `<em>×${mult}</em>` : '');
  const box = $('feed'); box.appendChild(el); hud.feed.push({ el, t: performance.now() }); while (hud.feed.length > 7) { const o = hud.feed.shift(); o.el.remove(); }
}
function announce(main, sub) { const a = $('announce'); a.innerHTML = main + (sub ? `<small>${sub}</small>` : ''); a.classList.remove('show'); void a.offsetWidth; a.classList.add('show'); }
const popV = new THREE.Vector3();
function popup(text, x, y, z, big) {
  if (!view) return; view.toWorld(x, y, z, popV).project(camera); if (popV.z > 1) return;
  const el = document.createElement('div'); el.className = 'pop' + (big ? ' big' : ''); el.textContent = text;
  el.style.left = ((popV.x * 0.5 + 0.5) * 100).toFixed(2) + '%'; el.style.top = ((-popV.y * 0.5 + 0.5) * 100).toFixed(2) + '%';
  const box = $('popups'); box.appendChild(el); if (box.childElementCount > 10) box.firstChild.remove(); setTimeout(() => el.remove(), 1000);
}
function caption(key, html, force) {
  const now = performance.now(); if (!force && (hud.capKey === key || now - hud.capT < 2300)) return;
  hud.capKey = key; hud.capT = now; hud.capOn = true; const c = $('caption'); c.innerHTML = html; c.classList.add('show');
}
function updateHud() {
  if (!sim) return;
  if (sim.score !== hud.score) { const s = $('score'); s.textContent = fmt(sim.score); if (hud.score >= 0 && sim.score > hud.score) { s.classList.remove('bump'); void s.offsetWidth; s.classList.add('bump'); } hud.score = sim.score; }
  if (sim.ballNum !== hud.ball || sim.ballsLeft !== hud.left || hud.over !== sim.gameOver) {
    hud.ball = sim.ballNum; hud.left = sim.ballsLeft; hud.over = sim.gameOver;
    $('ballinfo').textContent = sim.gameOver ? 'GAME OVER' : `BALL ${sim.ballNum} / ${sim.totalBalls}`; $('ballsleft').textContent = sim.gameOver ? 0 : sim.ballsLeft;
    let h = ''; for (let i = 1; i <= sim.totalBalls; i++) h += `<i class="${sim.gameOver || i < sim.ballNum ? 'used' : i === sim.ballNum ? 'cur' : 'left'}"></i>`; $('balls').innerHTML = h;
  }
  if (sim.mult !== hud.mult) { const m = $('mult'); m.textContent = '×' + sim.mult; if (hud.mult > 0 && sim.mult > hud.mult) { m.classList.remove('hot'); void m.offsetWidth; m.classList.add('hot'); } hud.mult = sim.mult; }
  const now = performance.now();
  for (const f of hud.feed) { const age = now - f.t, st = age > 5200 ? 2 : age > 3200 ? 1 : 0; if (st !== f.st) { f.st = st; f.el.style.opacity = st === 2 ? '0' : st === 1 ? '0.45' : '1'; } }
  if (hud.feed.length && now - hud.feed[0].t > 6000) hud.feed.shift().el.remove();
  if (hud.capOn && now - hud.capT > (mode === 'attract' ? 4200 : 3200)) { hud.capOn = false; $('caption').classList.remove('show'); }
  // plunger meter + contextual banner
  const p = sim.pl; const ph = Math.round(p.pull * 100), pon = p.charging || sim.ballOnPlunger;
  if (ph !== hud.ph) { hud.ph = ph; $('powerfill').style.height = ph + '%'; } if (pon !== hud.pon) { hud.pon = pon; $('power').classList.toggle('on', pon); }
  if (mode === 'attract') setBanner('<b>ATTRACT MODE</b> · demo game in progress — <span class="blink">click or press any key to play</span>');
  else if (sim.gameOver) setBanner('');
  else if (sim.ballOnPlunger && !p.charging) setBanner('Hold <b>SPACE</b> to charge the plunger — release to launch · hold longer = stronger');
  else if (p.charging) setBanner(`Launch power <b>${Math.round(p.pull * 100)}%</b> — release to shoot`);
  else if (sim.phase === 'drained') setBanner(sim.ballNum < sim.totalBalls ? `Ball ${sim.ballNum} drained — <b>${sim.ballsLeft}</b> left` : 'Last ball drained');
  else setBanner('');
  const nf = mode === 'player' && !document.hasFocus(); if (nf !== hud.nf) { hud.nf = nf; $('focus').classList.toggle('show', nf); }
}
let best = 0; try { best = +(localStorage.getItem('nova-strike-best') || 0); } catch (e) { /* storage unavailable */ }
function showGameOver() {
  $('finalscore').textContent = fmt(sim.score); const nb = sim.score > best; if (nb) { best = sim.score; try { localStorage.setItem('nova-strike-best', String(best)); } catch (e) { /* ignore */ } }
  $('hiscore').textContent = nb && best > 0 ? 'NEW BEST SCORE!' : 'BEST ' + fmt(best); $('gameover').classList.add('show');
}

// ---------------------------------------------------------------- game events -> HUD / sound
const LABELS = { bumper: 'POP BUMPER', sling: 'SLINGSHOT', target: 'DROP TARGET', bank: 'TARGET BANK CLEARED', lane: 'LANE', lanes: 'N-O-V-A LANES', inlane: 'INLANE', outlane: 'OUTLANE', ramp: 'WARP RAMP' };
let attractRestartAt = 0, overAt = 0;
function handleEvent(e) {
  switch (e.type) {
    case 'score': {
      const big = !!e.big;
      if (e.el !== 'sling' || true) feed(e.pts, e.label, big, e.mult);
      popup('+' + fmt(e.pts), e.x, (e.el === 'ramp' ? 1.6 : 0.9), e.z, big);
      if (e.el === 'bumper') { sfx.tone(520 + e.idx * 110, 180, 0.12, 'square', 0.35); sfx.noise(0.05, 0.3, 2500); if (mode === 'attract') caption('bumper', '<b>POP BUMPERS</b> kick the ball away — 100 points each'); }
      else if (e.el === 'sling') { sfx.tone(300, 120, 0.09, 'sawtooth', 0.3); sfx.noise(0.04, 0.25, 1500); }
      else if (e.el === 'target') { sfx.tone(880, 440, 0.16, 'triangle', 0.5); sfx.noise(0.06, 0.3, 900); if (mode === 'attract') caption('target', '<b>DROP TARGETS</b> — 500 each, clear all three for 5,000 and <b>+1× multiplier</b>', true); }
      else if (e.el === 'bank') { announce('TARGET BANK!', '+' + fmt(e.pts)); [660, 880, 1100, 1320].forEach((f, i) => sfx.tone(f, f, 0.14, 'square', 0.3, i * 0.08)); }
      else if (e.el === 'ramp') { announce('WARP RAMP!', '+' + fmt(e.pts)); [520, 660, 780, 1040, 1320].forEach((f, i) => sfx.tone(f, f * 1.02, 0.12, 'sawtooth', 0.28, i * 0.06)); if (mode === 'attract') caption('ramp', '<b>WARP RAMP</b> — 2,500 points and <b>+1× multiplier</b>, returns the ball to the left flipper', true); }
      else if (e.el === 'lane') { sfx.tone(1200, 1500, 0.1, 'sine', 0.4); if (mode === 'attract') caption('lane', '<b>N-O-V-A LANES</b> — light all four for 4,000 and +1× multiplier'); }
      else if (e.el === 'lanes') { announce('N·O·V·A', 'LANES COMPLETE +' + fmt(e.pts)); [784, 988, 1175, 1568].forEach((f, i) => sfx.tone(f, f, 0.16, 'triangle', 0.35, i * 0.09)); }
      else if (e.el === 'inlane' || e.el === 'outlane') { view.flashRollover(e.id, e.t); sfx.tone(e.el === 'inlane' ? 900 : 300, e.el === 'inlane' ? 1100 : 150, 0.14, 'sine', 0.35); }
      break; }
    case 'mult': if (!e.maxed) { setTimeout(() => announce(`MULTIPLIER ×${e.value}`, e.value >= MAX_MULT ? 'MAXIMUM!' : 'all scores ×' + e.value), 650); sfx.tone(440, 1760, 0.4, 'triangle', 0.3, 0.5); } break;
    case 'charge': if (mode === 'attract') caption('launch', '<b>LAUNCH</b> — hold <kbd>SPACE</kbd> to pull the plunger: the longer you hold, the stronger the shot', true); break;
    case 'launch': sfx.tone(120, 60, 0.18, 'sawtooth', 0.5); sfx.noise(0.12, 0.4, 600); break;
    case 'flip': if (e.on) { sfx.tone(160, 70, 0.06, 'square', 0.35); sfx.noise(0.03, 0.35, 900); if (mode === 'attract') caption('flip', '<b>FLIPPERS</b> — <kbd>←</kbd> and <kbd>→</kbd> (or <kbd>A</kbd> / <kbd>D</kbd>); hold one up to trap the ball'); } break;
    case 'knock': sfx.noise(0.03, Math.min(0.5, e.dv / 90), 1100 + Math.min(2500, e.dv * 30)); break;
    case 'serve': hud.capKey = ''; if (mode === 'player' && !sim.gameOver) announce(`BALL ${e.ball}`, e.ball === sim.totalBalls ? 'LAST BALL' : 'GET READY'); break;
    case 'drain': sfx.tone(300, 60, 0.7, 'sawtooth', 0.35); if (mode === 'player') announce('BALL LOST', e.left > 0 ? `${e.left} BALL${e.left > 1 ? 'S' : ''} LEFT` : 'NO BALLS LEFT'); else caption('drain', 'A <b>drain</b> ends the ball — three balls per game', true); break;
    case 'gameover': overAt = performance.now(); if (mode === 'player') { showGameOver(); [400, 340, 280, 200].forEach((f, i) => sfx.tone(f, f * 0.9, 0.25, 'triangle', 0.35, i * 0.22)); } else attractRestartAt = performance.now() + 2500; break;
    case 'nudge': announce('BALL SEARCH', 'kicking a stuck ball free'); break;
    default: break;
  }
}

// ---------------------------------------------------------------- game control
const keysDown = { L: false, R: false, P: false };
let attractIdx = 0, paused = false, lastWall = performance.now(), acc = 0, lastInput = performance.now();
const trail = []; let trailTick = 0;
function newSim(seed) { if (sim) sim.free(); sim = new PinballSim(RAPIER, { seed, layout: view.L }); trail.length = 0; hud.score = -1; hud.ball = -1; hud.mult = -1; window.__pinball = { sim, view, scene, renderer, camera, renderScene, bg, get ai() { return ai; }, get room() { return roomObj; },
    verify(seed, seconds) { const s2 = new PinballSim(RAPIER, { seed }), a2 = new AttractAI(s2, seed); while (s2.time < seconds && !s2.gameOver) { a2.update(); s2.step(); } const r = [s2.bp.x.toFixed(4), s2.bp.z.toFixed(4), s2.score].join('/'); s2.free(); return r; } }; }
function startAttract() {
  mode = 'attract'; const seed = ATTRACT_SEEDS[attractIdx++ % ATTRACT_SEEDS.length]; newSim(seed); ai = new AttractAI(sim, seed);
  $('gameover').classList.remove('show'); acc = 0; lastWall = performance.now(); attractRestartAt = 0;
  if (cam.mode !== 'free') setCamera('play');
}
function startPlayer() {
  mode = 'player'; ai = null; newSim((Math.random() * 2 ** 31) | 0);
  $('gameover').classList.remove('show'); $('caption').classList.remove('show'); hud.capOn = false; $('popups').innerHTML = '';
  for (const f of hud.feed) f.el.remove(); hud.feed.length = 0; acc = 0; lastWall = performance.now();
  sim.setFlipper('L', keysDown.L); sim.setFlipper('R', keysDown.R);
  publish();
}
function syncSim(now) {
  if (!sim) return;
  // physics is cheap (~30 µs/step): after a slow frame the demo catches up to real time; a player's game is only allowed a short catch-up so a hitch never costs a ball
  let dt = (now - lastWall) / 1000; lastWall = now; if (paused || !revealed || dt <= 0) return; const cap = mode === 'attract' ? 1.0 : 0.2; if (dt > cap) dt = cap;
  acc += dt; let n = Math.floor(acc / DT); acc -= n * DT;
  while (n-- > 0) {
    if (ai) ai.update();
    sim.step();
    if (++trailTick % 4 === 0) { trail.push(sim.bp.x, sim.bp.y, sim.bp.z); if (trail.length > 96) trail.splice(0, 3); }
  }
  if (sim.events.length) for (const e of sim.drainEvents()) handleEvent(e);
}
function userInput() {           // any real user input ends the attract sequence at once
  lastInput = performance.now(); sfx.ensure();
  if (mode === 'attract' && sim) { startPlayer(); announce('BALL 1', 'YOUR GAME — GOOD LUCK!'); return true; }
  return false;
}
function setFlipper(side, down) { keysDown[side] = down; if (!sim || mode !== 'player') return; syncSim(performance.now()); sim.setFlipper(side, down); }
function setPlunger(down) {
  keysDown.P = down; if (!sim || mode !== 'player') return; syncSim(performance.now());
  if (sim.gameOver) { if (down && performance.now() - overAt > 900) { startPlayer(); sim.setPlunger(true); } return; }
  sim.setPlunger(down);
}
function restart() { userInput(); if (mode === 'player') startPlayer(); }
const KEY = { ArrowLeft: 'L', KeyA: 'L', KeyZ: 'L', ShiftLeft: 'L', ControlLeft: 'L', ArrowRight: 'R', KeyD: 'R', Slash: 'R', ShiftRight: 'R', ControlRight: 'R', KeyL: 'R', Space: 'P', ArrowDown: 'P', KeyS: 'P' };
window.addEventListener('keydown', (e) => {
  if (e.code === 'Tab' || e.metaKey || (e.ctrlKey && !/Control/.test(e.code)) || e.altKey) return;
  if (KEY[e.code] || e.code === 'ArrowUp' || e.code === 'Enter') e.preventDefault();
  if (e.repeat) return;
  const handed = userInput();
  const k = KEY[e.code];
  if (k === 'L' || k === 'R') setFlipper(k, true);
  else if (k === 'P') setPlunger(true);
  else if (e.code === 'Enter') { if (sim && sim.gameOver && !handed) startPlayer(); else if (sim && mode === 'player') setPlunger(true); keysDown.enter = true; }
  else if (e.code === 'KeyR' || e.code === 'KeyN') { if (!handed) startPlayer(); }
  else if (e.code === 'KeyC') setCamera({ play: 'top', top: 'free', free: 'play' }[cam.mode]);
  else if (e.code === 'Digit1') setCamera('play'); else if (e.code === 'Digit2') setCamera('top'); else if (e.code === 'Digit3') setCamera('free');
  else if (e.code === 'KeyP') { paused = !paused; $('paused').classList.toggle('show', paused); lastWall = performance.now(); }
  else if (e.code === 'KeyM') toggleSound();
  else if (e.code === 'KeyH') { const h = $('help'); h.style.display = h.style.display === 'none' ? '' : 'none'; }
  publish();
});
window.addEventListener('keyup', (e) => {
  const k = KEY[e.code];
  if (k === 'L' || k === 'R') setFlipper(k, false); else if (k === 'P') setPlunger(false); else if (e.code === 'Enter' && keysDown.enter) { keysDown.enter = false; setPlunger(false); }
});
window.addEventListener('blur', () => { for (const k of ['L', 'R']) if (keysDown[k]) setFlipper(k, false); if (keysDown.P) setPlunger(false); });
canvas.addEventListener('pointerdown', () => { try { window.focus(); canvas.focus({ preventScroll: true }); } catch (e) { /* ignore */ } userInput(); publish(); });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
function toggleSound() { sfx.muted = !sfx.muted; $('bSnd').textContent = 'Sound: ' + (sfx.muted ? 'off' : 'on'); if (!sfx.muted) sfx.ensure(); }
$('bCam').addEventListener('click', () => setCamera({ play: 'top', top: 'free', free: 'play' }[cam.mode]));
$('bSnd').addEventListener('click', toggleSound);
$('bNew').addEventListener('click', () => { if (!userInput()) startPlayer(); canvas.focus(); });
$('bAgain').addEventListener('click', () => { userInput(); startPlayer(); canvas.focus(); });
for (const [id, fn] of [['tL', (d) => setFlipper('L', d)], ['tR', (d) => setFlipper('R', d)], ['tP', (d) => setPlunger(d)]]) {
  const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); userInput(); fn(true); });
  for (const ev of ['pointerup', 'pointercancel']) b.addEventListener(ev, () => fn(false));
}
if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
window.addEventListener('touchstart', () => document.body.classList.add('touch'), { passive: true, once: true });

// ---------------------------------------------------------------- rendering (static room backdrop is cached)
// The arcade room never changes, so while the camera is still it is rendered once into a texture and
// reused as the background; only the table and animated props are drawn each frame.
const bg = { tex: null, valid: false, still: 0, last: new Float32Array(16), ok: params.get('bgcache') !== '0', quad: null, size: new THREE.Vector2() };
{ const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: null } }, depthWrite: false, depthFunc: THREE.LessEqualDepth, toneMapped: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
    fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = texture2D(map, vUv); }' });
  bg.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat); bg.quad.frustumCulled = false; bg.quad.renderOrder = 999; bg.quad.visible = false; bg.quad.name = 'backdrop'; scene.add(bg.quad); }
function invalidateBackdrop() { bg.valid = false; bg.still = 0; }
function renderScene() {
  const room = roomObj ? roomObj.room : null;
  if (!room || !bg.ok) { renderer.render(scene, camera); return; }
  camera.updateMatrixWorld(); const e = camera.matrixWorld.elements; let moved = false;
  for (let i = 0; i < 16; i++) { if (Math.abs(e[i] - bg.last[i]) > 1e-6) moved = true; bg.last[i] = e[i]; }
  if (moved) { bg.valid = false; bg.still = 0; } else bg.still++;
  if (!bg.valid && bg.still >= 2) {
    renderer.getDrawingBufferSize(bg.size);
    if (!bg.tex || bg.tex.image.width !== bg.size.x || bg.tex.image.height !== bg.size.y) { if (bg.tex) bg.tex.dispose(); bg.tex = new THREE.FramebufferTexture(bg.size.x, bg.size.y); bg.quad.material.uniforms.map.value = bg.tex; }
    const vis = []; for (const o of scene.children) { if (o !== room && !o.isLight) { vis.push([o, o.visible]); o.visible = false; } }
    room.visible = true;
    renderer.render(scene, camera); renderer.copyFramebufferToTexture(bg.tex);
    for (const [o, v] of vis) o.visible = v; bg.valid = true;
  }
  room.visible = !bg.valid; bg.quad.visible = bg.valid;
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------- frame loop
let lastFrame = performance.now(), roomObj = null, ready = false, revealed = false, revealFrames = 0;
const prof = { sim: 0, view: 0, hud: 0, render: 0, n: 0 }; window.__prof = prof;
function animate(now) {
  requestAnimationFrame(animate);
  const dtR = Math.min(0.25, (now - lastFrame) / 1000); lastFrame = now; frame++;
  if (dtR > 0) fpsEma = fpsEma ? fpsEma * 0.92 + (1 / dtR) * 0.08 : 1 / dtR;
  if (sim && view) {
    const tA = performance.now(); if (params.get('sim') !== '0') syncSim(performance.now()); prof.sim += performance.now() - tA;
    if (mode === 'attract' && attractRestartAt && performance.now() > attractRestartAt) startAttract();
    if (mode === 'player' && sim.gameOver && performance.now() - Math.max(overAt, lastInput) > 60000) startAttract();
    const tB = performance.now(); view.update(sim, dtR, trail); const tC = performance.now(); prof.view += tC - tB;
    updateHud(); prof.hud += performance.now() - tC;
    if (roomObj) { for (const m of roomObj.mixers) m.update(dtR); if (params.get('glass') !== '0' && roomObj.glass.update({ score: sim.score, ball: sim.ballNum, ballsLeft: sim.ballsLeft, mult: sim.mult, mode, msg: sim.gameOver ? 'GAME OVER' : mode === 'attract' ? 'PRESS START' : '' })) roomObj.glassTex.needsUpdate = true; }
    // camera
    if (cam.goal && (cam.mode !== 'free' || cam.fly > 0)) { cam.fly = Math.max(0, (cam.fly || 0) - dtR);
      const k = 1 - Math.exp(-dtR * 5.5); let gx = cam.goal.pos.x, gz = cam.goal.pos.z;
      camera.position.x += (gx - camera.position.x) * k; camera.position.y += (cam.goal.pos.y - camera.position.y) * k; camera.position.z += (gz - camera.position.z) * k; controls.target.lerp(cam.goal.tgt, k);
    }
    controls.update();
  }
  const tD = performance.now(); if (ready) renderScene(); prof.render += performance.now() - tD; prof.n++;
  // the loading screen stays up until the scene has really been drawn; the demo clock starts at that moment
  if (ready && !revealed && ++revealFrames >= 2) { revealed = true; lastWall = performance.now(); acc = 0; if (window.__boot) window.__boot.revealed = performance.now() - T0; $('loading').classList.add('hide'); setTimeout(() => { $('loading').style.display = 'none'; }, 400); }
  publish();
  // adaptive resolution keeps the game responsive on slow (software) renderers
  if (!quality.fixed && sim && bg.valid && dtR < 0.25) { quality.acc += dtR; quality.n++; if (quality.acc > 2.5) { const fps = quality.n / quality.acc; quality.acc = 0; quality.n = 0;
    if (performance.now() - T0 < 6000) { /* still warming up (shader compilation) */ }
    else if (fps < 17 && quality.pr > quality.min + 0.01) { quality.pr = Math.max(quality.min, quality.pr - 0.1); renderer.setPixelRatio(quality.pr); renderer.setSize(window.innerWidth, window.innerHeight, false); invalidateBackdrop(); }
    else if (fps > (software ? 28 : 50) && quality.pr < quality.max - 0.01) { quality.pr = Math.min(quality.max, quality.pr + 0.1); renderer.setPixelRatio(quality.pr); renderer.setSize(window.innerWidth, window.innerHeight, false); invalidateBackdrop(); } } }
}
if (params.get('hud') === '0') $('hud').style.display = 'none';
if (params.get('blur') === '0') for (const el of document.querySelectorAll('.panel')) el.style.backdropFilter = 'none';
publish(); resize(); requestAnimationFrame(animate);

// ---------------------------------------------------------------- boot
async function boot() {
  const msg = (t) => { $('loadmsg').textContent = t; }; const bt = window.__boot = { start: performance.now() - T0 };
  const texLoader = new THREE.TextureLoader();
  const soft = (p) => p.catch((e) => { console.warn('asset skipped:', e && e.message ? e.message : e); return null; });
  const [, hdr, wood, carpet] = await Promise.all([RAPIER.init(), soft(new HDRLoader().loadAsync('./assets/env/studio_small_03_1k.hdr')), soft(texLoader.loadAsync('./assets/tex/wood_color.jpg')), soft(texLoader.loadAsync('./assets/tex/carpet_color.jpg'))]);
  bt.assets = performance.now() - T0; msg('BUILDING TABLE…');
  if (hdr) hdr.mapping = THREE.EquirectangularReflectionMapping;
  if (wood) { wood.colorSpace = THREE.SRGBColorSpace; wood.wrapS = wood.wrapT = THREE.RepeatWrapping; wood.repeat.set(0.12, 0.12); }
  const L = buildLayout();
  view = new TableView(L, { woodTex: wood, envMap: params.get('env') !== '0' ? hdr : null, aniso: params.has('aniso') ? +params.get('aniso') : (software ? 1 : 8), debug: params }); scene.add(view.root); scene.updateMatrixWorld(true);
  bt.view = performance.now() - T0;
  roomObj = buildRoom(scene, view, { carpet });
  if (params.get('room') === '0') { roomObj.room.visible = false; bg.ok = false; }
  if (params.has('hide')) for (const n of params.get('hide').split(',')) scene.traverse((o) => { if (o.name && o.name.indexOf(n) === 0) o.visible = false; });
  const c = view.cab; for (const x of [c.x0, c.x1]) for (const z of [c.z0 + 0.3, c.z1 + 0.1]) fitPts.push(view.toWorld(x, L.railH, z));
  computePresets(); setCamera('play', true);
  // Show the table and start the demo straight away; shaders compile lazily on first use (a blocking
  // pre-compile would keep the loading screen up for several seconds on software renderers).
  startAttract(); ready = true; bt.ready = performance.now() - T0; requestAnimationFrame(() => { requestAnimationFrame(() => { bt.frame1 = performance.now() - T0; requestAnimationFrame(() => { bt.frame2 = performance.now() - T0; requestAnimationFrame(() => { bt.firstFrames = performance.now() - T0; }); }); }); });
  // background props arrive afterwards (non blocking)
  const names = ['arcade-machine', 'pinball', 'claw-machine', 'dance-machine', 'vending-machine', 'basketball-game', 'gambling-machine', 'prize-wheel', 'ticket-machine', 'air-hockey', 'character-gamer'];
  const gl = new GLTFLoader(); const gltfs = {};
  await Promise.all(names.map((n) => soft(gl.loadAsync(`./assets/models/${n}.glb`)).then((g) => { if (g) gltfs[n] = g; })));
  if (params.get('anim') === '0') { delete gltfs['character-gamer']; delete gltfs['prize-wheel']; }
  if (params.get('props') !== '0') addArcadeProps(roomObj, gltfs, SkeletonUtils);
  invalidateBackdrop();
}
boot().catch((e) => { console.error(e); $('loadmsg').textContent = 'Failed to start: ' + (e && e.message ? e.message : e); });
