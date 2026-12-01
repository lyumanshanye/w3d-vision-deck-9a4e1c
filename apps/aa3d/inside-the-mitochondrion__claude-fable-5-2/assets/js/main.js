// Inside the mitochondrion — bootstrap, render loop, environment zones and the state probe.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { env, quality } from './materials.js';
import { C, sdMito, sdCell } from './config.js';
import { World } from './world.js';
import { Kinesin } from './kinesin.js';
import { Mito } from './mito.js';
import { Effects } from './molecules.js';
import { Tour } from './tour.js';
import { UI } from './ui.js';
import { smoothstep, clamp, lerp } from './util.js';

const T0 = performance.now();
const canvas = document.getElementById('scene');
window.__SCENE_STATE__ = { frame: 0, t: 0, loading: true, tour: { stage: 'outside-cell', atpProduced: 0, protonGradient: 0 }, kinesin: { steps: 0, atpUsed: 0 } };

function softwareGL() {
  try { const c = document.createElement('canvas'); const gl = c.getContext('webgl2') || c.getContext('webgl'); const ext = gl.getExtension('WEBGL_debug_renderer_info'); const r = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''; const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); return /swiftshader|llvmpipe|software|softpipe/i.test(r); } catch (e) { return false; }
}
const SOFT = softwareGL() || /[?&]soft=1/.test(location.search);
quality.hq = (!SOFT && !/[?&]hq=0/.test(location.search)) || /[?&]hq=1/.test(location.search);   // per-pixel lighting on real GPUs
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !SOFT, powerPreference: 'high-performance' });
let pixelRatio = SOFT ? Math.min(1, Math.sqrt(700000 / Math.max(1, window.innerWidth * window.innerHeight))) : Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelRatio);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x050b16);
const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 100000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.12; controls.minDistance = 6; controls.maxDistance = 60000; controls.zoomSpeed = 1.1; controls.rotateSpeed = 0.7; controls.enablePan = true; controls.screenSpacePanning = true;

const sim = { pace: 1, oxygen: true, time: 0 };
const ctx = { scene, camera, renderer, controls, sim, soft: SOFT, models: {}, mitoGeo: {}, tex: {} };
let world, kinesin, mito, fx, tour, ui, ready = false, frame = 0;

async function load() {
  const gl = new GLTFLoader(), tl = new THREE.TextureLoader();
  const [a, b, lip, cut] = await Promise.all([gl.loadAsync('./assets/models/machines.glb'), gl.loadAsync('./assets/models/mito.glb'), tl.loadAsync('./assets/tex/lipid.png'), tl.loadAsync('./assets/tex/bilayer_cut.png')]);
  a.scene.traverse(o => { if (o.isMesh) ctx.models[o.name] = o.geometry; });
  b.scene.traverse(o => { if (o.isMesh) ctx.mitoGeo[o.name] = o.geometry; });
  if (SOFT) { lip.minFilter = THREE.LinearMipmapNearestFilter; cut.minFilter = THREE.LinearMipmapNearestFilter; }
  lip.wrapS = lip.wrapT = THREE.RepeatWrapping; lip.anisotropy = SOFT ? 1 : 8; lip.colorSpace = THREE.NoColorSpace; ctx.tex.lipid = lip;
  cut.wrapS = cut.wrapT = THREE.RepeatWrapping; cut.colorSpace = THREE.SRGBColorSpace; cut.anisotropy = SOFT ? 1 : 8; ctx.tex.cut = cut;
  fx = new Effects(scene); ctx.fx = fx;
  world = new World(ctx); ctx.world = world;
  kinesin = new Kinesin(ctx, null, fx); ctx.kinesin = kinesin;
  mito = new Mito(ctx, null, fx); ctx.mito = mito;
  tour = new Tour(ctx); ctx.tour = tour;
  ui = new UI(ctx); ctx.ui = ui;
  ctx.fade = (cb) => ui.fade(cb); ctx.onStage = (i) => ui.setStage(i); ctx.onPlay = () => ui.syncPlay();
  ui.setStage(0);
  controls.addEventListener('start', () => { if (ready) tour.release(); });
  resize(); ready = true;
  document.getElementById('loading').classList.add('done');
  window.__TOUR__ = tour; window.__SIM__ = sim;
}

// ------------------------------------------------------------------ layout / resize
let W = 1, H = 1, padR = 0, padB = 0;
function resize() {
  W = window.innerWidth; H = window.innerHeight; renderer.setPixelRatio(pixelRatio); renderer.setSize(W, H, false);
  const wide = W >= 820; const panel = document.getElementById('panel').getBoundingClientRect(), dock = document.getElementById('dock').getBoundingClientRect();
  padR = wide ? Math.round(panel.width * 0.85) : 0; padB = Math.round(Math.min(H * 0.3, dock.height) * 0.75);
  camera.aspect = (W + padR) / (H + padB); camera.setViewOffset(W + padR, H + padB, padR, padB, W, H); camera.updateProjectionMatrix();
  if (ui) ui.placeScale();
}
addEventListener('resize', resize);

// ------------------------------------------------------------------ environment: fog, light and clipping follow the camera's surroundings
const COL = { out: new THREE.Color(0x050c18), cyto: new THREE.Color(0x0a2532), mito: new THREE.Color(0x2b140b) };
const AMB = { out: new THREE.Color(0.25, 0.31, 0.46), cyto: new THREE.Color(0.27, 0.37, 0.45), mito: new THREE.Color(0.44, 0.33, 0.27) };
const RIM = { out: new THREE.Color(0.35, 0.6, 1.0), cyto: new THREE.Color(0.4, 0.78, 0.92), mito: new THREE.Color(1.0, 0.62, 0.36) };
const zone = { dCell: 0, dMito: 0, wOut: 0, wMito: 0 };
const _l = new THREE.Vector3(), _c = new THREE.Color();
function environment() {
  const p = camera.position; const dCell = sdCell(p), dMito = sdMito(p); zone.dCell = dCell; zone.dMito = dMito;
  const wOut = smoothstep(-160, 260, dCell), wM = smoothstep(28, -14, dMito); zone.wOut = wOut; zone.wMito = wM;
  const mix3 = (o, c, m, out) => out.copy(c).lerp(o, wOut).lerp(m, wM);
  mix3(COL.out, COL.cyto, COL.mito, env.uFogColor.value); scene.background.copy(env.uFogColor.value);
  mix3(AMB.out, AMB.cyto, AMB.mito, env.uAmbient.value); mix3(RIM.out, RIM.cyto, RIM.mito, env.uRim.value);
  const Lout = clamp(dCell * 4.2 + 2600, 2600, 95000), Lc = 3600, Lm = 780;
  const L = Math.exp(lerp(lerp(Math.log(Lc), Math.log(Lout), wOut), Math.log(Lm), wM)); env.uFogDensity.value = 1 / L;
  camera.near = dCell > 0 ? clamp(dCell * 0.25, 0.4, 500) : 0.4; camera.far = dCell > 0 ? 130000 : (wM > 0.5 ? 5000 : 15000);
  camera.updateProjectionMatrix();
  // key light: mostly fixed in the world, partly a headlight so nothing is ever unlit
  _l.set(0.4, 0.82, 0.42).normalize().transformDirection(camera.matrixWorldInverse).multiplyScalar(0.62); _l.x += 0.1; _l.y += 0.2; _l.z += 0.34; env.uLightDir.value.copy(_l.normalize());
  env.uPixelScale.value = (H + padB) * pixelRatio / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  // visibility: draw only what the camera can actually see from where it is
  const sl = mito.slice > 0; camera.getWorldDirection(_l);
  const facingCut = sl && _l.z < -0.25 && p.z > 0 && p.z < 520 && Math.abs(p.x) < 340;   // looking into the opened organelle: it fills the view
  const cyto = (dMito > -2 && !facingCut) || (sl && dMito <= -2 && _l.z > -0.25);          // inside the intact organelle the cytoplasm is hidden
  zone.cyto = cyto;
  mito.hero.visible = sdMito(p, C.M.RI) < 12 || (sl && dMito < 2600);
  mito.group.visible = dCell < 9000;
  mito.decor.back.visible = mito.hero.visible; mito.decor.front.visible = mito.hero.visible;
  const innerVis = dMito < 60 || sl; mito.innerMeshes[0].visible = innerVis; mito.innerMeshes[1].visible = innerVis;
  const kf = kinesin.focus, dk = p.distanceTo(kf), ahead = _l.x * (kf.x - p.x) + _l.y * (kf.y - p.y) + _l.z * (kf.z - p.z);
  kinesin.group.visible = cyto && dCell < 60 && dk < 4200 && (ahead > -120 || dk < 320); kinesin.beads = dk < 900; kinesin.cull(camera);
  world.update(0, camera, zone);
}

// ------------------------------------------------------------------ frame loop
let last = performance.now(), emaMs = 16, slowT = 0, fastT = 0;
function tick(now) {
  requestAnimationFrame(tick);
  const dtReal = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now; frame++;
  if (ready) {
    const dt = dtReal * sim.pace; sim.time += dt; env.uTime.value = sim.time;
    const n = Math.max(1, Math.min(8, Math.ceil(dt / 0.04)));
    for (let i = 0; i < n; i++) { kinesin.update(dt / n); mito.update(dt / n, camera); }
    kinesin.pool.tumble(dt); mito.pool.tumble(dt * 0.6); fx.update(dt);
    tour.update(dt, dtReal); camera.updateMatrixWorld();
    environment();
    renderer.render(scene, camera);
    const st = mito.stats, g = mito.gradient;
    const S = { atp: st.atp, atpRate: st.atpRate, rotations: st.rotations, nH: mito.nH, gradient: g, mv: 215 * Math.pow(g, 0.8), stalled: st.stalled, oxygen: sim.oxygen, pairRate: st.rate, o2: st.o2, water: st.water, pumped: st.pumped, steps: kinesin.steps, atpUsed: kinesin.atpUsed };
    ui.update(now, S); ui.updateLabels(camera, W, H);
    ui.setScale(2 * tour.focusDist * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / (H + padB));
    // adaptive resolution for slow (software) renderers
    emaMs += (dtReal * 1000 - emaMs) * 0.05;
    if (emaMs > 37) { slowT += dtReal; fastT = 0; } else if (emaMs < 27.5) { fastT += dtReal; slowT = 0; } else { slowT = 0; fastT = 0; }
    const maxPR = SOFT ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const minPR = SOFT ? Math.min(0.7, Math.max(0.4, 0.7 * Math.sqrt(518400 / (W * H)))) : 0.6;      // big canvases may drop further on software GL
    if (slowT > 1.6 && pixelRatio > minPR + 0.02) { pixelRatio = Math.max(minPR, pixelRatio * 0.88); slowT = 0; resize(); }
    else if (fastT > 2.5 && pixelRatio < maxPR - 0.01) { pixelRatio = Math.min(maxPR, pixelRatio * 1.09); fastT = 0; resize(); }
    const s = tour.stage;
    window.__SCENE_STATE__ = {
      frame, t: (now - T0) / 1000, fps: +(1000 / emaMs).toFixed(1), simTime: +sim.time.toFixed(3),
      tour: { stage: s.id, stageIndex: tour.idx, stageCount: tour.stages.length, stageTitle: s.title, location: s.loc.join(' > '), phase: tour.phase, beat: tour.beat,
        mode: tour.free ? 'free-look' : (tour.playing ? 'guided' : (s.free ? 'explore' : 'paused')), playing: tour.playing, pace: sim.pace, oxygen: sim.oxygen, sliced: mito.slice > 0.5,
        atpProduced: st.atp, protonGradient: +g.toFixed(4), protonsInIntermembraneSpace: mito.nH, protonMotiveForce_mV: +S.mv.toFixed(1), atpPerSecond: +st.atpRate.toFixed(3) },
      kinesin: { steps: kinesin.steps, atpUsed: kinesin.atpUsed, stepSizeNm: 8, distanceNm: kinesin.steps * 8, phase: kinesin.phase, positionNm: +kinesin.J.x.toFixed(2) },
      electronTransport: { oxygen: sim.oxygen, stalled: st.stalled, electronPairsPerSecond: +st.rate.toFixed(3), electronPairsToOxygen: st.pairs, nadhOxidised: st.nadh, fadh2Oxidised: st.fadh2,
        protonsPumped: { complexI: st.pumped.c1, complexII: 0, complexIII: st.pumped.c3, complexIV: st.pumped.c4 }, o2Consumed: st.o2, waterMade: st.water },
      atpSynthase: { rotations: +st.rotations.toFixed(4), angleDeg: +((st.rotations * 360) % 360).toFixed(1), atpPerRotation: 3, protonsPerRotation: 8, revPerSecond: +mito.omega.toFixed(3) },
      camera: { position: camera.position.toArray().map(x => +x.toFixed(1)), target: tour.pose.tgt.toArray().map(x => +x.toFixed(1)), pixelRatio: +pixelRatio.toFixed(2) },
    };
  } else {
    const s = window.__SCENE_STATE__; s.frame = frame; s.t = (now - T0) / 1000;
    renderer.render(scene, camera);
  }
}
resize(); requestAnimationFrame(tick);
load().catch(e => { console.error(e); const l = document.getElementById('loading'); l.lastElementChild.textContent = 'Could not load the scene: ' + e.message; });
