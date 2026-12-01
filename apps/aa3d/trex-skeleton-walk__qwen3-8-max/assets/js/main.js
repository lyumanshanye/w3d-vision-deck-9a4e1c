import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildTRex } from './trex.js';
import { RexController, ATTACK_DUR } from './rexctl.js';
import { buildTrike, TrikeController } from './trike.js';
import { createWorld, groundHeight } from './world.js';
window.__APP = null;
import { makeSkinned } from './gait.js';
import { clamp, lerp, smooth, bump } from './bonelib.js';

const $ = id => document.getElementById(id);
const app = {};

/* ---------- renderer / scene ---------- */
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false, depth: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1) * 0.68);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = false;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.98;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 900);
camera.position.set(9.8, 3.9, 8.4);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.target.set(0.4, 2.75, 0);
controls.maxPolarAngle = Math.PI * 0.52;
controls.minDistance = 1.2; controls.maxDistance = 60;

/* ---------- bone material ---------- */
function boneTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const g = 110 + Math.random() * 90;
    x.fillStyle = `rgba(${g | 0},${g | 0},${g | 0},0.5)`;
    x.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2.5, 1 + Math.random() * 1.5);
  }
  for (let i = 0; i < 60; i++) {   // vascular grooves
    x.strokeStyle = `rgba(70,70,70,${0.12 + Math.random() * 0.15})`;
    x.lineWidth = 0.6 + Math.random();
    x.beginPath();
    let px = Math.random() * 256, py = Math.random() * 256;
    x.moveTo(px, py);
    for (let k = 0; k < 5; k++) { px += (Math.random() - 0.5) * 40; py += Math.random() * 30; x.lineTo(px, py); }
    x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6);
  return t;
}
const bumpTex = boneTexture();
const boneMat = new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.68, metalness: 0.0,
  bumpMap: bumpTex, bumpScale: 2.6, color: 0xe9dcc4, envMapIntensity: 0.5, roughnessMap: bumpTex
});
// rigid skinning: every vertex belongs to exactly one bone, so skip 3 of 4 bone lookups
boneMat.onBeforeCompile = sh => {
  sh.vertexShader = sh.vertexShader
    .replace('#include <skinbase_vertex>', 'mat4 boneMatX = getBoneMatrix( skinIndex.x );')
    .replace('#include <skinning_vertex>',
      'vec4 skinVertex = bindMatrix * vec4( transformed, 1.0 );\n\ttransformed = ( bindMatrixInverse * ( boneMatX * skinVertex * skinWeight.x ) ).xyz;')
    .replace('#include <skinnormal_vertex>',
      'mat4 skinMatrix = skinWeight.x * boneMatX;\n\tskinMatrix = bindMatrixInverse * skinMatrix * bindMatrix;\n\tobjectNormal = vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;');
};
boneMat.customProgramCacheKey = () => 'rigidskin-single-influence';

/* ---------- animals ---------- */
const rexBuild = buildTRex();
scene.add(rexBuild.root);
makeSkinned(rexBuild, boneMat, scene);
const rex = new RexController(rexBuild);

const trikeBuild = buildTrike();
scene.add(trikeBuild.root);
makeSkinned(trikeBuild, boneMat, scene);
const trike = new TrikeController(trikeBuild);

/* ---------- labels ---------- */
const LABELS = [
  ['Skull (cranium & maxillae)', 'head', 0.5, 0.6, 0],
  ['Mandible', 'jaw', 0.55, -0.3, 0.15],
  ['Cervical vertebrae', 'cerv4', 0, 0.3, 0],
  ['Dorsal vertebrae', 'dorsal4', 0, 0.55, 0],
  ['Rib cage', 'dorsal6', -0.2, -0.9, 0.6],
  ['Gastralia', 'dorsal6', -0.5, -1.4, 0.4],
  ['Ilium / sacrum', 'pelvis', 0, 0.5, 0.3],
  ['Pubis', 'pelvis', 0.1, -0.9, 0.2],
  ['Femur', 'kneeL', 0.1, 0.6, 0.1],
  ['Tibia + fibula', 'ankleL', 0, 0.55, 0.1],
  ['Metatarsus', 'toesL', 0, 0.4, 0.1],
  ['Caudal vertebrae', 'caud12', 0, 0.4, 0],
  ['Scapula & coracoid', 'scapL', 0, 0.3, 0.2],
  ['Forelimb (2 digits)', 'manusL', 0.1, -0.2, 0.1],
];
const labelEls = LABELS.map(([text, joint, ox, oy, oz]) => {
  const el = document.createElement('div');
  el.className = 'label';
  el.innerHTML = `<span class="dot"></span><span class="txt">${text}</span>`;
  document.getElementById('labelLayer').appendChild(el);
  return { el, joint, off: new THREE.Vector3(ox, oy, oz) };
});

/* ---------- UI state ---------- */
const ui = {
  paused: false, speed: 1.7, slow: false, labels: true, follow: true,
  scrubbing: false, camTween: null, preset: 'track',
};
rex.speed = ui.speed;

const PRESETS = {
  track: { t: [1.1, 2.7, 0], c: [9.8, 3.9, 8.4] },
  side: { t: [0.2, 2.6, 0], c: [0.5, 3.1, 16.5] },
  front: { t: [2.2, 2.9, 0], c: [12.5, 2.6, 1.6] },
  skull: { t: [3.3, 3.6, 0.1], c: [5.6, 4.1, 2.8] },
  legs: { t: [0.2, 1.5, 0.4], c: [3.4, 1.5, 5.2] },
  tail: { t: [-2.5, 2.6, 0], c: [-8.5, 3.4, 6.5] },
  top: { t: [0, 2.4, 0], c: [1.5, 14, 3.5] },
  prey: { t: [6.5, 2.0, 2.0], c: [10.5, 2.6, 8.5] },
};
function goPreset(name) {
  const p = PRESETS[name]; if (!p) return;
  ui.preset = name;
  ui.camTween = { t0: performance.now(), dur: 1300, fromC: camera.position.clone(), fromT: controls.target.clone(), toC: new THREE.Vector3(...p.c), toT: new THREE.Vector3(...p.t) };
  document.querySelectorAll('.pill').forEach(b => b.classList.toggle('on', b.dataset.cam === name));
}

/* ---------- attack choreography (prey placement) ---------- */
let gapX = 11.5, gapZ = -4.2, trikeDeadHold = false, heldCap = false, lastHeldX = 0, lastHeldZ = 0;

/* ---------- main loop ---------- */
let _lastT = performance.now();
let frame = 0, tStart = performance.now(), time = 0, fpsAcc = 0, fpsN = 0, fpsLow = 0, _prevNow = performance.now();
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();

const taken = [];
function updateLabels() {
  const show = ui.labels;
  taken.length = 0;
  for (const L of labelEls) {
    if (!show) { L.el.style.display = 'none'; continue; }
    const j = rexBuild.joints[L.joint];
    if (!j) { L.el.style.display = 'none'; continue; }
    j.getWorldPosition(tmpV); tmpV.add(L.off);
    const d = tmpV.distanceTo(camera.position);
    tmpV.project(camera);
    const sx = (tmpV.x * 0.5 + 0.5) * window.innerWidth, sy = (-tmpV.y * 0.5 + 0.5) * window.innerHeight;
    let vis = tmpV.z < 1 && d < 22 && sx > -40 && sx < window.innerWidth + 40 && sy > 0 && sy < window.innerHeight;
    if (vis) for (const t of taken) if ((t[0] - sx) ** 2 + (t[1] - sy) ** 2 < 70 * 70) { vis = false; break; }
    if (!vis) { L.el.style.display = 'none'; continue; }
    taken.push([sx, sy]);
    L.el.style.display = 'flex';
    L.el.style.opacity = String(clamp(1.5 - d / 20, 0.2, 1));
    L.el.style.transform = `translate(${sx}px, ${sy}px)`;
  }
}

function animate() {
  requestAnimationFrame(animate);
  const _now = performance.now();
  const rawDt = Math.min((_now - _lastT) / 1000, 0.05);
  _lastT = _now;
  const dt = ui.paused ? 0 : rawDt * (ui.slow ? 0.28 : 1);
  time += dt;
  frame++;

  /* camera tween */
  if (ui.camTween) {
    const k = clamp((performance.now() - ui.camTween.t0) / ui.camTween.dur, 0, 1);
    const e = k * k * (3 - 2 * k);
    camera.position.lerpVectors(ui.camTween.fromC, ui.camTween.toC, e);
    controls.target.lerpVectors(ui.camTween.fromT, ui.camTween.toT, e);
    if (k >= 1) ui.camTween = null;
  }

  /* prey placement */
  const at = rex.attackT;
  if (at < 0 && !trikeDeadHold) {
    gapX = 11.5 + 1.4 * Math.sin(time * 0.11) + 0.7 * Math.sin(time * 0.031 + 2);
    gapZ = -4.2 + 1.2 * Math.sin(time * 0.07 + 1);
  } else if (at >= 0) {
    const alert = bump(at, 0.9, 3.0), charge = bump(at, 2.5, 3.9);
    gapZ = lerp(gapZ, 0.55, clamp(alert * 1.4, 0, 1) * 0.06);
    gapX = lerp(gapX, 4.15, charge * 0.05);
    if (at > 6.4) trikeDeadHold = true;
  }
  if (trikeDeadHold && at < 0) {
    gapX -= rex.state.speedMs * dt * 0.98;
    if (gapX < -34) { trikeDeadHold = false; gapX = 30; gapZ = 3 + Math.random() * 3; }
  }
  const feedAt = trikeDeadHold && at < 0 ? 7.4 : at;

  /* rex */
  rex.speed = ui.speed;
  const glance = bump((time % 19), 7, 10.5);
  rex.preyVisible = rex.attacking || glance > 0.3;
  rex.update(dt, { groundY: groundHeight, time });

  /* prey anchor from trike (previous frame pos is fine) */
  trikeBuild.joints.head.getWorldPosition(tmpV2);
  rex.preyAnchor.copy(tmpV2);

  /* trike */
  rexBuild.joints.jaw.getWorldPosition(tmpV);
  trike.update(dt, {
    groundY: groundHeight, attackT: feedAt, rexJawWorld: tmpV.clone().add(new THREE.Vector3(0.4, 0.15, 0)),
    gapX, gapZ, rexSpeed: rex.state.speedMs, time
  });
  if (feedAt >= 0 && trike.env.held > 0.5) { lastHeldX = trikeBuild.root.position.x; lastHeldZ = trikeBuild.root.position.z; heldCap = true; }
  else if (heldCap && trike.env.held <= 0.5) { gapX = lastHeldX; gapZ = lastHeldZ; heldCap = false; }

  /* world scroll */
  if (app.world) app.world.update(dt, rex.state.speedMs, time);

  /* contact shadows */
  if (app.world && app.world.makeBlob && !app.blobs) {
    app.blobs = {
      rexBody: app.world.makeBlob(3.4, 1.6), rexL: app.world.makeBlob(1.1, 1.5), rexR: app.world.makeBlob(1.1, 1.5),
      triBody: app.world.makeBlob(3.2, 1.8),
      triFeet: [app.world.makeBlob(0.8, 0.9), app.world.makeBlob(0.8, 0.9), app.world.makeBlob(0.7, 0.8), app.world.makeBlob(0.7, 0.8)]
    };
  }
  if (app.blobs) {
    const B = app.blobs;
    rexBuild.root.getWorldPosition(tmpV);
    app.world.placeBlob(B.rexBody, tmpV.x + 0.4, tmpV.z, 0, 3.6, 1.7);
    for (const [side, blob] of [['L', B.rexL], ['R', B.rexR]]) {
      rexBuild.joints['toes' + side].getWorldPosition(tmpV);
      const lift = Math.max(0, tmpV.y - groundHeight(tmpV.x, tmpV.z) - 0.15);
      app.world.placeBlob(blob, tmpV.x + 0.2, tmpV.z, lift, 1.2, 1.6);
    }
    trikeBuild.root.getWorldPosition(tmpV);
    const tk = trike.env ? trike.env.fall : 0;
    app.world.placeBlob(B.triBody, tmpV.x, tmpV.z, tk * 1.5, 3.4, 1.9);
    const feet = ['footL', 'footR', 'wristL', 'wristR'];
    feet.forEach((f, i) => {
      trikeBuild.joints[f].getWorldPosition(tmpV);
      const lift = Math.max(0, tmpV.y - groundHeight(tmpV.x, tmpV.z) - 0.12);
      app.world.placeBlob(B.triFeet[i], tmpV.x + 0.15, tmpV.z, lift + tk * 1.5, 0.9, 1.0);
    });
  }

  /* follow camera */
  if (ui.follow && !ui.camTween) {
    rexBuild.joints.dorsal3.getWorldPosition(tmpV); tmpV.y += 0.1;
    controls.target.lerp(tmpV, 0.12);
  }
  controls.update();
  updateLabels();

  if (renderer.shadowMap.enabled && (frame & 1) === 0) renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);

  /* state probe */
  window.__SCENE_STATE__ = {
    frame, t: (performance.now() - tStart) / 1000,
    trex: { gaitPhase: rex.state.gaitPhase, speedMs: rex.state.speedMs, attacking: rex.state.attacking }
  };
  /* stats */
  fpsAcc += (_now - _prevNow) / 1000 || rawDt; _prevNow = _now; fpsN++;
  if (fpsAcc > 0.5) {
    const fps = fpsN / fpsAcc;
    $('fps').textContent = fps.toFixed(0);
    $('spd').textContent = rex.state.speedMs.toFixed(2);
    $('phs').textContent = rex.state.gaitPhase.toFixed(2);
    $('mode').textContent = rex.attacking ? 'ATTACK' : (ui.paused ? 'PAUSED' : 'WALK');
    if (!ui.scrubbing) $('scrub').value = String(Math.round(rex.state.gaitPhase * 1000));
    fpsAcc = 0; fpsN = 0;
    if (fps < 22) { fpsLow++; if (fpsLow >= 3 && renderer.shadowMap.enabled) { renderer.shadowMap.enabled = false; $('shadows').classList.remove('on'); fpsLow = 0; } }
    else fpsLow = 0;
  }
}

/* ---------- boot ---------- */
async function boot() {
  try {
    app.world = await createWorld(scene, renderer);
    window.__APP = { scene, camera, controls, renderer, rex, trike, rexBuild, trikeBuild, ui, goPreset };
    goPreset('track');
    camera.position.set(...PRESETS.track.c);
    controls.target.set(...PRESETS.track.t);
    animate();
    requestAnimationFrame(() => { document.getElementById('loading').classList.add('gone'); });
  } catch (e) {
    console.error(e);
    document.getElementById('loading').innerHTML = '<div class="loadbox">Failed to start: ' + e.message + '</div>';
  }
}

/* ---------- UI wiring ---------- */
$('play').onclick = () => { ui.paused = !ui.paused; $('play').textContent = ui.paused ? '▶' : '❚❚'; $('play').classList.toggle('on', !ui.paused); };
$('attack').onclick = () => { rex.startAttack(); heldCap = false; flash($('attack')); };
$('slow').onclick = () => { ui.slow = !ui.slow; $('slow').classList.toggle('on', ui.slow); };
$('labels').onclick = () => { ui.labels = !ui.labels; $('labels').classList.toggle('on', ui.labels); };
$('follow').onclick = () => { ui.follow = !ui.follow; $('follow').classList.toggle('on', ui.follow); };
$('shadows').onclick = () => {
  renderer.shadowMap.enabled = !renderer.shadowMap.enabled;
  $('shadows').classList.toggle('on', renderer.shadowMap.enabled);
  scene.traverse(o => { if (o.isMesh && o.material) o.material.needsUpdate = true; });
};
$('speed').oninput = e => { ui.speed = parseFloat(e.target.value); $('speedv').textContent = ui.speed.toFixed(1); };
$('scrub').oninput = e => { rex.phase = parseFloat(e.target.value) / 1000; trike.phase = rex.phase * 0.8; };
$('scrub').onpointerdown = () => ui.scrubbing = true;
window.addEventListener('pointerup', () => ui.scrubbing = false);
document.querySelectorAll('.pill').forEach(b => b.onclick = () => goPreset(b.dataset.cam));
function flash(el) { el.classList.add('pulse'); setTimeout(() => el.classList.remove('pulse'), 600); }

window.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  switch (e.key) {
    case ' ': e.preventDefault(); $('play').onclick(); break;
    case 'a': case 'A': rex.startAttack(); heldCap = false; flash($('attack')); break;
    case 'l': case 'L': $('labels').onclick(); break;
    case 'f': case 'F': $('follow').onclick(); break;
    case 'm': case 'M': $('slow').onclick(); break;
    case 'ArrowRight': rex.phase = (rex.phase + 0.02) % 1; break;
    case 'ArrowLeft': rex.phase = (rex.phase + 0.98) % 1; break;
    case '1': goPreset('track'); break;
    case '2': goPreset('side'); break;
    case '3': goPreset('front'); break;
    case '4': goPreset('skull'); break;
    case '5': goPreset('legs'); break;
    case '6': goPreset('tail'); break;
    case '7': goPreset('top'); break;
  }
});
let hinted = false;
window.addEventListener('pointerdown', () => {
  if (!hinted) { hinted = true; const h = $('hint'); if (h) h.classList.add('gone'); }
  renderer.domElement.focus?.();
}, { once: false });

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

boot();
