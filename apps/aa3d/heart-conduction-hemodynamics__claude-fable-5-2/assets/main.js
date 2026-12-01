// Beating four-chamber heart: conduction, contraction and hemodynamics.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HeartSim, RHYTHM, SUB } from './sim.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const T0 = performance.now();
let frame = 0;

// ------------------------------------------------------------------ simulation
const START_BPM = 50;
const sim = new HeartSim(START_BPM);
const ui = { view: 'cutaway', cut: 0, blood: true, cond: true, labels: true, paused: false, speed: 1, notes: false };
const demo = { active: true, stage: 'normal', t: 0, shockAt: -1, vfAt: -1, beats0: 0 };
let intervention = 'none';     // 'none' | 'charging' | 'shock' | 'recovery'
let chargeUntil = -1, recoveryUntil = -1;

function publishState(phaseOverride) {
  const m = sim.m;
  window.__SCENE_STATE__ = {
    frame, t: (performance.now() - T0) / 1000,
    heart: {
      bpm: sim.bpm, rhythm: sim.rhythm, phase: phaseOverride || sim.phase,
      strokeVolumeMl: +(+m.sv || 0).toFixed(2), cardiacOutputLmin: +(+m.co || 0).toFixed(3),
      subPhase: sim.sub, ventricularRateBpm: m.ventRate, atrialRateBpm: m.atrialRate,
      edvMl: +m.edv.toFixed(1), esvMl: +m.esv.toFixed(1), ejectionFraction: +m.ef.toFixed(3),
      systolicMmHg: +m.sbp.toFixed(1), diastolicMmHg: +m.dbp.toFixed(1),
      pressures: { lv: +sim.Pr.lv.toFixed(2), aorta: +sim.Pr.ao.toFixed(2), la: +sim.Pr.la.toFixed(2), rv: +sim.Pr.rv.toFixed(2), pulmonaryArtery: +sim.Pr.par.toFixed(2), ra: +sim.Pr.ra.toFixed(2) },
      volumes: { lv: +sim.V.lv.toFixed(1), rv: +sim.V.rv.toFixed(1), la: +sim.V.la.toFixed(1), ra: +sim.V.ra.toFixed(1) },
      valves: { mitral: sim.open.mv, aortic: sim.open.av, tricuspid: sim.open.tv, pulmonary: sim.open.pv },
      ecgMv: +sim.ecg.toFixed(3), beatCount: sim.beatCount, simTime: +sim.time.toFixed(3),
      intervention, demo: { active: demo.active, stage: demo.stage }, paused: ui.paused, timeScale: ui.speed,
    },
    view: { mode: ui.view, cutDepth: ui.cut, blood: ui.blood, conduction: ui.cond, labels: ui.labels },
  };
}
publishState();

// ------------------------------------------------------------------ renderer
const canvas = $('#gl');
const viewEl = $('#view');
const QS = new URLSearchParams(location.search);
function softwareGL() {
  try {
    const c = document.createElement('canvas'); const gl = c.getContext('webgl2') || c.getContext('webgl');
    const ext = gl.getExtension('WEBGL_debug_renderer_info'); const r = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    return /swiftshader|llvmpipe|software|basic render/i.test(r);
  } catch (e) { return true; }
}
const SOFT = softwareGL();      // software rasterisers: skip multisampling, keep the frame rate up
const renderer = new THREE.WebGLRenderer({ canvas, antialias: QS.has('aa') ? QS.get('aa') === '1' : !SOFT, alpha: false, powerPreference: 'high-performance' });
renderer.setClearColor(0x0d1620, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
camera.position.set(3.7, 1.7, 40.5);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0.6, 0.95, -0.3);
controls.enableDamping = true; controls.dampingFactor = 0.12;
controls.minDistance = 9; controls.maxDistance = 70; controls.enablePan = true; controls.panSpeed = 0.6;
controls.update();
let renderScale = Math.min(window.devicePixelRatio || 1, 2);
let viewW = 1, viewH = 1, uiScale = 1;
function resize() {
  // text and chart annotations grow with the window so that the page stays legible on large displays
  uiScale = Math.pow(clamp(Math.min(window.innerWidth / 960, window.innerHeight / 540), 1, 1.8), 0.85);
  document.documentElement.style.setProperty('--s', uiScale.toFixed(3));
  const r = viewEl.getBoundingClientRect();
  viewW = Math.max(2, Math.floor(r.width)); viewH = Math.max(2, Math.floor(r.height));
  renderer.setPixelRatio(renderScale);
  renderer.setSize(viewW, viewH, false);
  camera.aspect = viewW / viewH;
  // keep the whole heart in view for narrow / wide panels
  camera.fov = clamp(30 * Math.max(1, 0.95 / camera.aspect), 30, 48);
  camera.updateProjectionMatrix();
  resizeCharts();
}

// ------------------------------------------------------------------ shared GLSL: deformation of the heart
const U = {
  uTime: { value: 0 },
  uCon: { value: new THREE.Vector4(1, 1, 1, 1) },     // cavity scale: LV, RV (area ratio), LA, RA (volume ratio)
  uLong: { value: 0 },                                 // descent of the AV plane (cm)
  uLvB: { value: new THREE.Vector3() }, uLvAx: { value: new THREE.Vector4() },     // base point, (axis direction, length)
  uRvB: { value: new THREE.Vector3() }, uRvAx: { value: new THREE.Vector4() },
  uConR: { value: new THREE.Vector2(1, 1) },
  uLaC: { value: new THREE.Vector3() }, uRaC: { value: new THREE.Vector3() },
  uFib: { value: new THREE.Vector2(0, 0) },            // x: ventricular fibrillation, y: atrial fibrillation
  uJolt: { value: 0 },
  uAtrT: { value: new THREE.Vector3(-9, -9, -9) },     // seconds since the last atrial activations
  uVentT: { value: new THREE.Vector3(-9, -9, -9) },    // seconds since the last ventricular activations (QRS onset)
  uVentK: { value: new THREE.Vector3(0, 0, 0) },       // 0 = via His–Purkinje, 1 = ventricular escape focus
  uApd: { value: new THREE.Vector2(0.18, 0.3) },       // action potential duration atria / ventricles
  uShock: { value: 0 },
  uClipZ: { value: 0 }, uClipOn: { value: 1 },
  uGlow: { value: 1 },
  uMatcap: { value: null },
};
const DEFORM = /* glsl */`
uniform float uTime; uniform vec4 uCon; uniform vec2 uConR; uniform float uLong; uniform vec3 uLvB, uRvB, uLaC, uRaC; uniform vec4 uLvAx, uRvAx; uniform vec2 uFib; uniform float uJolt;
// volume-preserving squeeze towards a ventricular long axis: the cavity scales by lam2 (area), the wall thickens
vec3 sinkAxis(vec3 p, vec3 B, vec4 axL, float rin, float lam2, float apexK) {
  float t = dot(p - B, axL.xyz) / axL.w;
  float tc = clamp(t, 0.05, 0.88);
  vec3 v = p - (B + axL.xyz * (tc * axL.w)); float r2 = dot(v, v) + 1e-6;
  float ri2 = rin * rin * max(1.0 - tc * tc * apexK, 0.06);
  float l2 = 1.0 + (lam2 - 1.0) * smoothstep(-0.2, 0.14, t);
  float k = r2 >= ri2 ? sqrt(max(r2 - ri2 * (1.0 - l2), 1e-6) / r2) : sqrt(max(l2, 0.0));
  return v * (k - 1.0);
}
// the same idea for the (roughly spherical) atria; cube root by a short series, lamR = cbrt(lam3)
vec3 sinkPoint(vec3 p, vec3 C, float rin3, float lam3, float lamR) {
  vec3 v = p - C; float r2 = dot(v, v) + 1e-6; float r3 = r2 * sqrt(r2);
  float a = rin3 * (1.0 - lam3) / r3;
  float k = r3 >= rin3 ? 1.0 - a * (0.33333 + a * (0.11111 + a * (0.06173 + a * 0.04115))) : lamR;
  return v * (k - 1.0);
}
vec3 heartDeform(vec3 p) {
  vec3 d = sinkAxis(p, uLvB, uLvAx, 2.3, uCon.x, 0.86) + sinkAxis(p, uRvB, uRvAx, 1.6, uCon.y, 0.6);
  d += sinkPoint(p, uLaC, 4.096, uCon.z, uConR.x) + sinkPoint(p, uRaC, 4.492, uCon.w, uConR.y);
  // descent of the atrio-ventricular plane towards the apex during ventricular systole
  float t = dot(p - uLvB, uLvAx.xyz) / uLvAx.w;
  float q = -t * uLvAx.w * 0.8;
  float g = t >= 0.0 ? 1.0 - smoothstep(0.0, 1.0, t) : 1.0 / (1.0 + q + 0.5 * q * q);
  d += uLvAx.xyz * (uLong * g);
  float wv = smoothstep(1.2, 0.2, p.y);
  if (uFib.x + uFib.y > 0.001) {
    // fibrillation: incoherent quivering instead of a coordinated beat
    float wa = clamp(max(1.0 - length(p - uLaC) / 2.9, 1.0 - length(p - uRaC) / 2.9) * 1.6, 0.0, 1.0) * smoothstep(0.3, 1.0, p.y);
    float amp = uFib.x * wv * 0.075 + uFib.y * wa * 0.05;
    float tt = uTime;
    vec3 qv = vec3(sin(dot(p, vec3(2.1, 1.3, -1.7)) + tt * 37.0), sin(dot(p, vec3(-1.4, 2.4, 1.1)) + tt * 43.0 + 1.7), sin(dot(p, vec3(1.2, -1.9, 2.3)) + tt * 31.0 + 0.4));
    d += amp * qv * (0.6 + 0.4 * sin(dot(p, vec3(0.9, 0.7, 1.3)) + tt * 11.0));
  }
  d += (p - vec3(0.5, -1.0, 0.0)) * (-0.035 * uJolt * wv);
  return p + d;
}
`;
const ACTIVATION = /* glsl */`
uniform vec3 uAtrT, uVentT, uVentK; uniform vec2 uApd; uniform float uShock, uGlow;
float wfront(float tau) { float f = clamp(1.0 - tau / 0.065, 0.0, 1.0); return tau < 0.0 ? 0.0 : clamp(tau * 250.0, 0.0, 1.0) * f * f * f; }
float wplat(float tau, float apd) { return tau < 0.0 ? 0.0 : clamp(tau * 80.0, 0.0, 1.0) * clamp((apd - tau) / (apd * 0.28), 0.0, 1.0); }
float chaos(vec3 p, float t, float f) {
  float a = sin(dot(p, vec3(1.7, 0.9, -1.1)) * 1.3 + t * f) + sin(dot(p, vec3(-0.8, 1.9, 1.2)) * 1.1 - t * f * 0.83 + 2.0) + sin(dot(p, vec3(1.1, -1.3, 1.6)) * 1.5 + t * f * 1.21 + 4.0);
  return smoothstep(1.25, 2.6, a);
}
// returns x: wavefront glow, y: depolarised plateau   (act = tissue class, normal LAT, escape LAT, -)
vec2 activation(vec3 rest, vec4 act) {
  vec2 r = vec2(0.0);
  if (act.x > 0.5) {
    bool atr = act.x > 1.5;
    float t0 = atr ? uAtrT.x - act.y * 0.095 : uVentT.x - (uVentK.x > 0.5 ? act.z * 0.15 : act.y * 0.078);
    float t1 = atr ? uAtrT.y - act.y * 0.095 : uVentT.y - (uVentK.y > 0.5 ? act.z * 0.15 : act.y * 0.078);
    float apd = atr ? uApd.x : uApd.y;
    r = vec2(max(wfront(t0), wfront(t1)), max(wplat(t0, apd), wplat(t1, apd)));
    float fb = atr ? uFib.y : uFib.x;
    if (fb > 0.001) { float c = chaos(rest, uTime, atr ? 46.0 : 38.0) * fb; r = max(r, vec2(c * 0.88, c * 0.6)); }
    r.x = max(r.x, uShock);
  }
  return r * uGlow;
}
`;

// Wall material.  Lighting is evaluated per vertex (the mesh is dense and its normals come from the smooth distance field);
// only the studio reflection lookup, the cut-away test and the cap colouring run per pixel – this keeps software rasterisers fast.
function makeWallMaterial(xray) {
  const mat = new THREE.ShaderMaterial({
    uniforms: Object.assign({ uGhost: { value: 0 }, uOpacity: { value: 1 } }, U),
    vertexShader: /* glsl */`
      attribute vec3 color; attribute vec4 _act; attribute vec2 _aux;
      varying vec3 vLit;      // lit colour of the front face
      varying vec3 vMc;       // xy: reflection-map coordinate, z: reflection weight
      varying vec4 vInfo;     // x cut coordinate, y tissue class, z wavefront glow, w depolarised plateau
      uniform float uOpacity;
      ${DEFORM}
      ${ACTIVATION}
      void main() {
        vec3 p = heartDeform(position);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vec3 N = normalize(normalMatrix * normal); vec3 V = normalize(-mv.xyz);
        vec2 a = activation(position, _act);
        float ao = _aux.x;
        vec3 base = color * color * 1.08;                      // approx. sRGB → linear
        const vec3 ACT = vec3(1.0, 0.86, 0.22);
        float ndv = dot(N, V);
        ${xray ? `
        float f = 1.0 - abs(ndv); f = f * sqrt(f);
        vLit = ((base * 1.6 + 0.12) * (0.14 + 0.95 * f) + vec3(1.0, 0.86, 0.25) * (a.x * 0.55 + a.y * 0.10)) * uOpacity;
        vMc = vec3(0.0);` : `
        const vec3 L1 = vec3(-0.4467, 0.6452, 0.6154), L2 = vec3(0.8355, 0.1194, 0.5371);
        float nl = dot(N, L1);
        float d1 = max(nl, 0.0) * 0.75 + (nl * 0.5 + 0.5) * 0.25;
        float d2 = max(dot(N, L2), 0.0);
        vec3 amb = mix(vec3(0.20, 0.17, 0.20), vec3(0.52, 0.54, 0.60), N.y * 0.5 + 0.5) * ao;
        float fr = 1.0 - max(ndv, 0.0); fr = fr * fr * fr;
        float gloss = _aux.y > 0.5 ? 0.55 : 1.0;
        float nh = max(dot(N, normalize(L1 + V)), 0.0); float s2 = nh * nh; s2 *= s2; s2 *= s2; s2 *= s2; s2 *= s2;
        base = base * (1.0 + 0.2 * a.y) + ACT * (0.035 * a.y);   // depolarised myocardium: slightly warmer and brighter
        vLit = base * (amb + vec3(1.0, 0.96, 0.9) * (d1 * (0.45 + 0.55 * ao)) + vec3(0.55, 0.62, 0.8) * (d2 * 0.35 * ao))
             + vec3(0.5, 0.3, 0.3) * (fr * 0.16 * ao) + vec3(1.0, 0.95, 0.9) * (s2 * 0.22 * gloss * (0.35 + 0.65 * ao));
        vMc = vec3(N.xy * 0.47 + 0.5, (0.16 + 0.55 * fr) * ao * gloss);`}
        vInfo = vec4(position.z - _act.w * 40.0, _act.x, a.x, a.y);
      }`,
    fragmentShader: xray ? /* glsl */`
      precision highp float;
      varying vec3 vLit; varying vec3 vMc; varying vec4 vInfo;
      uniform float uClipZ, uClipOn, uGhost;
      void main() {
        if (uGhost > 0.5 && (uClipOn < 0.5 || vInfo.x <= uClipZ)) discard;
        gl_FragColor = vec4(vLit, 1.0);
      }` : /* glsl */`
      precision highp float;
      varying vec3 vLit; varying vec3 vMc; varying vec4 vInfo;
      uniform float uClipZ, uClipOn; uniform sampler2D uMatcap;
      void main() {
        if (uClipOn > 0.5 && vInfo.x > uClipZ) discard;
        const vec3 act = vec3(1.0, 0.86, 0.22);
        vec3 c;
        if (gl_FrontFacing) {
          // studio reflection (sphere map baked from the library HDRI) gives the moist, glistening look of living tissue
          vec3 mc = texture2D(uMatcap, vMc.xy).rgb; mc = max(mc * mc - 0.12, 0.0);
          c = vLit + mc * vMc.z + act * (vInfo.z * 0.62);
          c = c / (1.0 + 0.28 * c) * 1.22;
        } else {
          // cut surface of the wall (cap): muscle in the chambers, pale connective tissue in the vessels
          c = vInfo.y > 1.5 ? vec3(0.34, 0.07, 0.06) : (vInfo.y > 0.5 ? vec3(0.25, 0.022, 0.02) : vec3(0.42, 0.23, 0.21));
          c = mix(c, act, vInfo.w * 0.12) + act * (vInfo.z * 0.42);
        }
        gl_FragColor = vec4(sqrt(c), 1.0);
      }`,
    side: THREE.DoubleSide,
  });
  if (xray) { mat.transparent = true; mat.blending = THREE.AdditiveBlending; mat.depthWrite = false; mat.depthTest = true; }
  return mat;
}

// ------------------------------------------------------------------ load assets
const [gltf, data] = await Promise.all([
  // two levels of detail of the same generated mesh: ~138k triangles for GPUs, ~50k for software rasterisers
  new GLTFLoader().loadAsync((QS.has('lod') ? QS.get('lod') === 'hi' : !SOFT) ? './assets/heart_hi.glb' : './assets/heart_lo.glb'),
  fetch('./assets/heart_data.json').then((r) => r.json()),
]);
const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
for (const [k, ub, ua] of [['lv', U.uLvB, U.uLvAx], ['rv', U.uRvB, U.uRvAx]]) {
  const b = V3(data.info[k].base), ax = V3(data.info[k].apex).sub(b), L = ax.length(); ax.normalize();
  ub.value.copy(b); ua.value.set(ax.x, ax.y, ax.z, L);
}
U.uLaC.value.copy(V3(data.info.la.c)); U.uRaC.value.copy(V3(data.info.ra.c));

const matcap = await new THREE.TextureLoader().loadAsync('./assets/studio_matcap.png');
matcap.colorSpace = THREE.NoColorSpace; matcap.generateMipmaps = false; matcap.minFilter = THREE.LinearFilter;
U.uMatcap.value = matcap;
// soft studio backdrop (blurred, darkened window of the same library HDRI)
if (QS.get('bg') !== '0') {
  const backdrop = await new THREE.TextureLoader().loadAsync('./assets/studio_backdrop.jpg');
  backdrop.colorSpace = THREE.SRGBColorSpace; backdrop.generateMipmaps = false; backdrop.minFilter = THREE.LinearFilter;
  scene.background = backdrop;
}
const heart = new THREE.Group(); scene.add(heart);
let wallGeo = null;
gltf.scene.traverse((o) => { if (o.isMesh) wallGeo = o.geometry; });
const wallMat = makeWallMaterial(false);
const xrayMat = makeWallMaterial(true);
// index subsets: geometry hidden by the cutaway (or interior surfaces in the exterior view) is not sent to the rasteriser at all
const fullIndex = new Uint32Array(wallGeo.index.array);
const drawIndex = new THREE.BufferAttribute(new Uint32Array(fullIndex.length), 1); drawIndex.setUsage(THREE.DynamicDrawUsage);
const wallDrawGeo = new THREE.BufferGeometry();
for (const k of Object.keys(wallGeo.attributes)) wallDrawGeo.setAttribute(k, wallGeo.attributes[k]);
wallDrawGeo.setIndex(drawIndex);
const cutCoord = new Float32Array(wallGeo.attributes.position.count), endoFlag = new Uint8Array(cutCoord.length);
{
  const P = wallGeo.attributes.position.array, A = wallGeo.attributes._act.array, X = wallGeo.attributes._aux.array;
  for (let i = 0; i < cutCoord.length; i++) { cutCoord[i] = P[i * 3 + 2] - A[i * 4 + 3] * 40; endoFlag[i] = X[i * 2 + 1] > 0.5 && A[i * 4 + 3] < 0.3 ? 1 : 0; }
}
function rebuildWallIndex() {
  const out = drawIndex.array; let n = 0;
  if (ui.view === 'cutaway') {
    const z = ui.cut + 0.02;
    for (let i = 0; i < fullIndex.length; i += 3) { const a = fullIndex[i], b = fullIndex[i + 1], c = fullIndex[i + 2]; if (cutCoord[a] <= z || cutCoord[b] <= z || cutCoord[c] <= z) { out[n++] = a; out[n++] = b; out[n++] = c; } }
  } else {
    for (let i = 0; i < fullIndex.length; i += 3) { const a = fullIndex[i], b = fullIndex[i + 1], c = fullIndex[i + 2]; if (!(endoFlag[a] && endoFlag[b] && endoFlag[c])) { out[n++] = a; out[n++] = b; out[n++] = c; } }
  }
  drawIndex.needsUpdate = true; wallDrawGeo.setDrawRange(0, n);
}
const wall = new THREE.Mesh(wallDrawGeo, wallMat); wall.frustumCulled = false; heart.add(wall);
const ghost = new THREE.Mesh(wallGeo, xrayMat); ghost.frustumCulled = false; ghost.renderOrder = 5; ghost.visible = false; heart.add(ghost);

// ------------------------------------------------------------------ valves
const VALVES = ['tricuspid', 'mitral', 'pulmonary', 'aortic'];
const valveOpen = [0, 0, 0, 0];
const VNA = 9, VNS = 6;
const valveDefs = VALVES.map((name) => {
  const v = data.valves[name];
  const n = V3(v.n).normalize();
  const e1 = new THREE.Vector3().crossVectors(n, Math.abs(n.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0)).normalize();
  const e2 = new THREE.Vector3().crossVectors(n, e1).normalize();
  return { name, c: V3(v.c), n, e1, e2, r: v.r, N: v.leaflets, av: name === 'tricuspid' || name === 'mitral' };
});
let nValveVerts = 0; valveDefs.forEach((v) => { v.offset = nValveVerts; nValveVerts += v.N * VNA * VNS; });
const valvePos = new Float32Array(nValveVerts * 3);
const valveIdx = [];
valveDefs.forEach((v) => {
  for (let l = 0; l < v.N; l++) for (let a = 0; a < VNA - 1; a++) for (let s = 0; s < VNS - 1; s++) {
    const b = v.offset + l * VNA * VNS; const i0 = b + a * VNS + s, i1 = b + (a + 1) * VNS + s;
    valveIdx.push(i0, i1, i0 + 1, i1, i1 + 1, i0 + 1);
  }
});
const valveNor = new Float32Array(nValveVerts * 3);
const valveGeo = new THREE.BufferGeometry();
valveGeo.setAttribute('position', new THREE.BufferAttribute(valvePos, 3).setUsage(THREE.DynamicDrawUsage));
valveGeo.setAttribute('normal', new THREE.BufferAttribute(valveNor, 3).setUsage(THREE.DynamicDrawUsage));
valveGeo.setIndex(valveIdx);
const simpleVert = /* glsl */`
  varying vec3 vView; varying vec3 vRest;
  ${DEFORM}
  void main() { vec3 p = heartDeform(position); vec4 mv = modelViewMatrix * vec4(p, 1.0); vView = -mv.xyz; vRest = position; gl_Position = projectionMatrix * mv; }`;
const valveMat = new THREE.ShaderMaterial({
  uniforms: U, side: THREE.DoubleSide,
  vertexShader: /* glsl */`
    varying vec3 vLit;
    ${DEFORM}
    void main() {
      vec3 p = heartDeform(position); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
      vec3 N = normalize(normalMatrix * normal); vec3 V = normalize(-mv.xyz);
      if (dot(N, V) < 0.0) N = -N;                         // thin leaflets: light both sides
      const vec3 L = vec3(-0.4467, 0.6452, 0.6154);
      float d = max(dot(N, L), 0.0) * 0.55 + 0.42 + 0.1 * N.y;
      float sp = max(dot(N, normalize(L + V)), 0.0); sp *= sp; sp *= sp; sp *= sp; sp *= sp;
      float fr = 1.0 - max(dot(N, V), 0.0);
      vLit = vec3(0.90, 0.72, 0.62) * d + vec3(0.25, 0.08, 0.06) * fr * fr + sp * 0.3;
    }`,
  fragmentShader: /* glsl */`precision highp float; varying vec3 vLit; void main() { gl_FragColor = vec4(sqrt(vLit * 0.9), 1.0); }`,
});
const valveMesh = new THREE.Mesh(valveGeo, valveMat); valveMesh.frustumCulled = false; heart.add(valveMesh);
// chordae tendineae (AV valves → papillary muscles)
const chordDefs = [];
[[0, [2, 3]], [1, [0, 1]]].forEach(([vi, paps]) => {
  const v = valveDefs[vi];
  for (let l = 0; l < v.N; l++) for (const a of [2, 4, 6]) chordDefs.push({ vi, l, a, tip: V3(data.papillary[paps[(l + (a > 4 ? 1 : 0)) % 2]].tip) });
});
const chordPos = new Float32Array(chordDefs.length * 6);
const chordGeo = new THREE.BufferGeometry(); chordGeo.setAttribute('position', new THREE.BufferAttribute(chordPos, 3).setUsage(THREE.DynamicDrawUsage));
const chordMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: simpleVert, fragmentShader: 'precision highp float; void main(){ gl_FragColor = vec4(0.90, 0.80, 0.70, 1.0); }' });
const chords = new THREE.LineSegments(chordGeo, chordMat); chords.frustumCulled = false; heart.add(chords);
const _v = new THREE.Vector3();
function updateValves() {
  for (let k = 0; k < valveDefs.length; k++) {
    const v = valveDefs[k], o = valveOpen[k];
    const phC = 0.30, phO = v.av ? 1.32 : 1.38;
    const ph = lerp(phC, phO, o), Lf = v.r * 1.03 / Math.cos(phC) * (v.av ? 1.0 : 0.92);
    const cs = Math.cos(ph), sn = Math.sin(ph);
    const seg = (2 * Math.PI) / v.N, gap = 0.035;
    for (let l = 0; l < v.N; l++) for (let a = 0; a < VNA; a++) {
      const th = l * seg + gap + (seg - 2 * gap) * (a / (VNA - 1)) + (v.av ? 0.5 : 0.9);
      const ct = Math.cos(th), st = Math.sin(th);
      const edge = Math.sin(Math.PI * a / (VNA - 1));               // 0 at commissures, 1 mid-leaflet
      for (let s = 0; s < VNS; s++) {
        const u = s / (VNS - 1);
        const len = Lf * (v.av ? 0.8 + 0.2 * edge : 0.86 + 0.14 * edge);
        let r = v.r - len * u * cs; if (r < 0.015) r = 0.015;
        let z = len * u * sn + (v.av ? 0.04 : -0.16) * v.r * Math.sin(Math.PI * u) * (1 - o);
        const i = (v.offset + (l * VNA + a) * VNS + s) * 3;
        valvePos[i] = v.c.x + (v.e1.x * ct + v.e2.x * st) * r + v.n.x * z;
        valvePos[i + 1] = v.c.y + (v.e1.y * ct + v.e2.y * st) * r + v.n.y * z;
        valvePos[i + 2] = v.c.z + (v.e1.z * ct + v.e2.z * st) * r + v.n.z * z;
      }
    }
  }
  // smooth normals from the leaflet grids
  for (let k = 0; k < valveDefs.length; k++) {
    const v = valveDefs[k];
    for (let l = 0; l < v.N; l++) for (let a = 0; a < VNA; a++) for (let sI = 0; sI < VNS; sI++) {
      const at = (aa, ss) => (v.offset + (l * VNA + aa) * VNS + ss) * 3;
      const a0 = at(Math.max(a - 1, 0), sI), a1 = at(Math.min(a + 1, VNA - 1), sI), s0 = at(a, Math.max(sI - 1, 0)), s1 = at(a, Math.min(sI + 1, VNS - 1));
      const ux = valvePos[a1] - valvePos[a0], uy = valvePos[a1 + 1] - valvePos[a0 + 1], uz = valvePos[a1 + 2] - valvePos[a0 + 2];
      const wx = valvePos[s1] - valvePos[s0], wy = valvePos[s1 + 1] - valvePos[s0 + 1], wz = valvePos[s1 + 2] - valvePos[s0 + 2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const nl = Math.hypot(nx, ny, nz) || 1;
      const i = at(a, sI); valveNor[i] = nx / nl; valveNor[i + 1] = ny / nl; valveNor[i + 2] = nz / nl;
    }
  }
  valveGeo.attributes.position.needsUpdate = true; valveGeo.attributes.normal.needsUpdate = true;
  for (let c = 0; c < chordDefs.length; c++) {
    const d = chordDefs[c], v = valveDefs[d.vi];
    const i = (v.offset + (d.l * VNA + d.a) * VNS + (VNS - 1)) * 3;
    chordPos[c * 6] = valvePos[i]; chordPos[c * 6 + 1] = valvePos[i + 1]; chordPos[c * 6 + 2] = valvePos[i + 2];
    chordPos[c * 6 + 3] = d.tip.x; chordPos[c * 6 + 4] = d.tip.y; chordPos[c * 6 + 5] = d.tip.z;
  }
  chordGeo.attributes.position.needsUpdate = true;
}

// ------------------------------------------------------------------ conduction system
const cU = Object.assign({ uAvGlow: { value: 0 }, uEscGlow: { value: 0 }, uEscShow: { value: 0 }, uDim: { value: 1 } }, U);
const cPos = [], cNor = [], cT = [], cKind = [], cIdx = [];
function addTube(pts0, radius, t0, t1, kind, sides = 4) {
  const pts = pts0.filter((p, i) => i % 2 === 0 || i === pts0.length - 1);
  const n = pts.length; if (n < 2) return;
  const base = cPos.length / 3;
  let prevN = null;
  for (let i = 0; i < n; i++) {
    const p = V3(pts[i]);
    const tan = V3(pts[Math.min(i + 1, n - 1)]).sub(V3(pts[Math.max(i - 1, 0)])).normalize();
    let nrm = prevN ? prevN.clone().addScaledVector(tan, -prevN.dot(tan)) : new THREE.Vector3().crossVectors(tan, Math.abs(tan.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0));
    nrm.normalize(); prevN = nrm;
    const bin = new THREE.Vector3().crossVectors(tan, nrm);
    const rr = typeof radius === 'function' ? radius(i / (n - 1)) : radius;
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const nx = nrm.x * ca + bin.x * sa, ny = nrm.y * ca + bin.y * sa, nz = nrm.z * ca + bin.z * sa;
      cPos.push(p.x + nx * rr, p.y + ny * rr, p.z + nz * rr); cNor.push(nx, ny, nz);
      cT.push(lerp(t0, t1, i / (n - 1))); cKind.push(kind);
    }
    if (i < n - 1) for (let s = 0; s < sides; s++) {
      const a0 = base + i * sides + s, a1 = base + i * sides + (s + 1) % sides, b0 = a0 + sides, b1 = a1 + sides;
      cIdx.push(a0, b0, a1, a1, b0, b1);
    }
  }
}
function addBlob(c, r, kind, t, sx = 1, sy = 1, sz = 1) {
  const g = new THREE.SphereGeometry(1, 12, 8); const p = g.attributes.position, base = cPos.length / 3;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    cPos.push(c[0] + x * r * sx, c[1] + y * r * sy, c[2] + z * r * sz); cNor.push(x, y, z); cT.push(t); cKind.push(kind);
  }
  const ix = g.index.array; for (let i = 0; i < ix.length; i++) cIdx.push(base + ix[i]);
}
const C = data.conduction;
C.internodal.forEach((p) => addTube(p, 0.05, 0.004, 0.046, 0));
addTube(C.bachmann[0], 0.05, 0.004, 0.028, 0); addTube(C.bachmann[1], 0.05, 0.03, 0.06, 0);
addTube(C.his, 0.075, -0.046, -0.026, 1);
C.lbb.forEach((p) => addTube(p, (u) => 0.07 - 0.03 * u, -0.026, 0.03, 1));
addTube(C.rbb[0], (u) => 0.065 - 0.02 * u, -0.026, 0.014, 1);
addTube(C.rbb[1], 0.042, 0.014, 0.034, 1); addTube(C.rbb[2], 0.042, 0.014, 0.034, 1); addTube(C.rbb[3], 0.042, 0.004, 0.026, 1);
C.twigs.forEach((t) => { const t0 = t.side === 'lv' ? lerp(-0.026, 0.03, t.frac) : lerp(0.014, 0.034, t.frac); addTube(t.pts, 0.028, t0, t0 + 0.01, 1, 3); });
addBlob(C.sa, 0.3, 0, -0.004, 1, 1.5, 0.7);
addBlob(C.avn, 0.24, 2, 0, 1.3, 0.8, 1);
addBlob(C.escape, 0.2, 3, 0);
const condGeo = new THREE.BufferGeometry();
condGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3));
condGeo.setAttribute('normal', new THREE.Float32BufferAttribute(cNor, 3));
condGeo.setAttribute('aT', new THREE.Float32BufferAttribute(cT, 1));
condGeo.setAttribute('aKind', new THREE.Float32BufferAttribute(cKind, 1));
condGeo.setIndex(cIdx);
function condMaterial(hidden) {
  const m = new THREE.ShaderMaterial({
    uniforms: Object.assign({ uHidden: { value: hidden ? 1 : 0 } }, cU),
    vertexShader: /* glsl */`
      attribute float aT, aKind; varying float vGlow; varying vec3 vN, vView;
      uniform vec3 uAtrT, uVentT, uVentK; uniform float uAvGlow, uEscGlow, uEscShow;
      ${DEFORM}
      float pulse(float tau) { return tau < 0.0 ? 0.0 : smoothstep(0.0, 0.003, tau) * exp(-tau / 0.05); }
      void main() {
        vec3 p = heartDeform(position);
        float gl = 0.0;
        if (aKind < 0.5) { for (int i = 0; i < 3; i++) gl = max(gl, pulse(uAtrT[i] - aT)); gl = max(gl, uFib.y * step(0.55, sin(dot(position, vec3(3.1, 2.3, 1.7)) + uTime * 51.0)) * 0.8); }
        else if (aKind < 1.5) { for (int i = 0; i < 3; i++) gl = max(gl, pulse(uVentT[i] - aT) * (1.0 - uVentK[i])); gl = max(gl, uFib.x * step(0.6, sin(dot(position, vec3(2.7, -1.9, 2.2)) + uTime * 45.0)) * 0.7); }
        else if (aKind < 2.5) gl = uAvGlow;
        else { gl = uEscGlow; if (uEscShow < 0.5) p = vec3(0.0, 0.0, -9999.0); }
        vGlow = gl; vN = normalMatrix * normal;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vView = -mv.xyz; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      precision highp float; varying float vGlow; varying vec3 vN, vView; uniform float uHidden;
      void main() {
        vec3 N = normalize(vN); float d = max(dot(N, normalize(vec3(-0.45, 0.65, 0.62))), 0.0) * 0.6 + 0.45;
        vec3 c = mix(vec3(0.52, 0.44, 0.07) * d, vec3(1.0, 0.97, 0.55), clamp(vGlow, 0.0, 1.0)) + vec3(1.0, 0.9, 0.4) * vGlow * 0.6;
        float a = uHidden > 0.5 ? 0.22 + 0.6 * clamp(vGlow, 0.0, 1.0) : 1.0;
        gl_FragColor = vec4(sqrt(c), a);
      }`,
  });
  if (hidden) { m.transparent = true; m.depthWrite = false; m.depthFunc = THREE.GreaterDepth; }
  return m;
}
const condMesh = new THREE.Mesh(condGeo, condMaterial(false)); condMesh.frustumCulled = false; condMesh.renderOrder = 2; heart.add(condMesh);
const condHidden = new THREE.Mesh(condGeo, condMaterial(true)); condHidden.frustumCulled = false; condHidden.renderOrder = 8; heart.add(condHidden);

// coronary arteries on the epicardial surface
{
  const save = [cPos.length, cNor.length, cT.length, cKind.length, cIdx.length];
  const p0 = cPos.length / 3;
  data.coronary.forEach((p) => addTube(p, (u) => 0.13 - 0.06 * u, 0, 0, 0, 5));
  const pos = cPos.splice(save[0]), nor = cNor.splice(save[1]); cT.splice(save[2]); cKind.splice(save[3]);
  const idx = cIdx.splice(save[4]).map((i) => i - p0);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: /* glsl */`varying vec4 vLit; ${DEFORM}
      void main() { vec3 p = heartDeform(position); vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        vec3 N = normalize(normalMatrix * normal); vec3 V = normalize(-mv.xyz); const vec3 L = vec3(-0.4467, 0.6452, 0.6154);
        float d = max(dot(N, L), 0.0) * 0.75 + 0.4; float sp = max(dot(N, normalize(L + V)), 0.0); sp *= sp; sp *= sp; sp *= sp; sp *= sp;
        vLit = vec4(vec3(0.72, 0.06, 0.05) * d + sp * 0.45, position.z); }`,
    fragmentShader: /* glsl */`precision highp float; varying vec4 vLit; uniform float uClipZ, uClipOn;
      void main() { if (uClipOn > 0.5 && vLit.w > uClipZ) discard; gl_FragColor = vec4(sqrt(vLit.rgb), 1.0); }`,
  });
  const cm = new THREE.Mesh(g, m); cm.frustumCulled = false; heart.add(cm);
}

// ------------------------------------------------------------------ blood (tracer particles following the flow path)
const NA = data.na;
const VESSEL_CAP = 3;          // tracer velocity in the vessel stubs is slowed for legibility
const segNames = Object.keys(data.blood);
const segs = segNames.map((name) => {
  const s = data.blood[name]; const n = s.pts.length;
  return { name, n, side: s.side, kind: s.kind, chamber: s.chamber, pts: new Float32Array(s.pts.flat()), nn: new Float32Array(s.n.flat()), bb: new Float32Array(s.b.flat()), R: new Float32Array(s.R.flat()),
    vol: s.kind === 'vessel' ? Math.max(1.5, s.volume) * VESSEL_CAP : 0, next: s.next };
});
const segIndex = Object.fromEntries(segNames.map((n, i) => [n, i]));
segs.forEach((s) => { s.nextIdx = s.next.map(([n, p]) => [segIndex[n], p]); });
// map the plug-flow coordinate (fraction of the segment's volume) to a position along the centre line, so that wide parts
// of a chamber hold proportionally more tracers than the narrow inlet and outlet
const NINV = 128;
segs.forEach((s) => {
  const cum = new Float32Array(s.n); let acc = 0;
  for (let i = 0; i < s.n; i++) {
    let a = 0; for (let j = 0; j < NA; j++) { const r = s.R[i * NA + j]; a += r * r; }
    a = Math.max(a / NA, 0.04);
    if (i > 0) { const dx = s.pts[i * 3] - s.pts[i * 3 - 3], dy = s.pts[i * 3 + 1] - s.pts[i * 3 - 2], dz = s.pts[i * 3 + 2] - s.pts[i * 3 - 1]; acc += a * Math.hypot(dx, dy, dz); }
    cum[i] = acc;
  }
  s.inv = new Float32Array(NINV + 1);
  let i = 0;
  for (let k = 0; k <= NINV; k++) {
    const target = (k / NINV) * acc;
    while (i < s.n - 2 && cum[i + 1] < target) i++;
    const span = cum[i + 1] - cum[i];
    s.inv[k] = Math.min(s.n - 1.0001, i + (span > 1e-9 ? clamp((target - cum[i]) / span, 0, 1) : 0));
  }
});
const FLOW = {
  svc: () => 0.35 * sim.Q.vr, ivc: () => 0.65 * sim.Q.vr, ra_s: () => sim.Q.tv, ra_i: () => sim.Q.tv, rv: () => sim.Q.pv, pt: () => sim.Q.pv, lpa: () => 0.5 * sim.Q.pv, rpa: () => 0.5 * sim.Q.pv,
  pv_ls: () => 0.25 * sim.Q.pvr, pv_li: () => 0.25 * sim.Q.pvr, pv_rs: () => 0.25 * sim.Q.pvr, pv_ri: () => 0.25 * sim.Q.pvr,
  la_l: () => sim.Q.mv, la_l2: () => sim.Q.mv, la_r: () => sim.Q.mv, la_r2: () => sim.Q.mv, lv: () => sim.Q.av,
  aorta1: () => sim.Q.av, aorta2: () => 0.76 * sim.Q.av, br1: () => 0.1 * sim.Q.av, br2: () => 0.06 * sim.Q.av, br3: () => 0.08 * sim.Q.av,
};
const chamberVol = (c) => sim.V[c];
const segVolume = (s) => (s.kind === 'chamber' ? chamberVol(s.chamber) : s.vol);
const SOURCES = { R: [['svc', 0.35], ['ivc', 0.65]], L: [['pv_ls', 0.25], ['pv_li', 0.25], ['pv_rs', 0.25], ['pv_ri', 0.25]] };
const NP = 2300;
const pSeg = new Int16Array(NP), pM = new Float32Array(NP), pRho = new Float32Array(NP), pTh = new Float32Array(NP), pJit = new Float32Array(NP);
const pPos = new Float32Array(NP * 3), pCol = new Float32Array(NP), pSeed = new Float32Array(NP);
{
  // initial distribution proportional to the volume of each segment (chambers share their lanes)
  const lanes = {}; segs.forEach((s) => { if (s.kind === 'chamber') lanes[s.chamber] = (lanes[s.chamber] || 0) + 1; });
  const weights = segs.map((s) => (s.kind === 'chamber' ? chamberVol(s.chamber) / lanes[s.chamber] : s.vol));
  const total = weights.reduce((a, b) => a + b, 0);
  let k = 0;
  segs.forEach((s, si) => {
    const cnt = si === segs.length - 1 ? NP - k : Math.round(NP * weights[si] / total);
    for (let j = 0; j < cnt && k < NP; j++, k++) {
      pSeg[k] = si; pM[k] = Math.random() * segVolume(s); pRho[k] = Math.sqrt(Math.random()) * 0.9; pTh[k] = Math.random() * NA; pJit[k] = 0.75 + Math.random() * 0.5;
      pCol[k] = s.side === 'L' ? 1 : 0; pSeed[k] = Math.random() * 6.283;
    }
  });
  for (; k < NP; k++) { pSeg[k] = 0; pM[k] = Math.random() * segs[0].vol; pRho[k] = 0.5; pTh[k] = 1; pJit[k] = 1; pSeed[k] = 1; }
}
function pickNext(list) { let r = Math.random(); for (const [i, p] of list) { if ((r -= p) <= 0) return i; } return list[list.length - 1][0]; }
function updateParticles(dts) {
  const flows = segs.map((s) => Math.max(0, FLOW[s.name]()));
  const vols = segs.map(segVolume);
  for (let k = 0; k < NP; k++) {
    let si = pSeg[k], s = segs[si];
    if (dts > 0) {
      const prof = s.kind === 'vessel' ? (0.55 + 0.9 * (1 - pRho[k] * pRho[k])) * pJit[k] : 1;
      pM[k] -= flows[si] * dts * prof;
      let guard = 0;
      while (pM[k] <= 0 && guard++ < 4) {
        const over = pM[k];
        if (s.nextIdx.length) { si = pickNext(s.nextIdx); s = segs[si]; pM[k] = vols[si] + over; }
        else {                                   // left the model through an artery → re-enters later through a vein of the same circuit
          const src = SOURCES[s.side]; let r = Math.random(), name = src[0][0], share = src[0][1];
          for (const [n, p] of src) { if ((r -= p) <= 0) { name = n; share = p; break; } }
          si = segIndex[name]; s = segs[si]; pM[k] = vols[si] + Math.random() * share * 80 * 1.0;
          pRho[k] = Math.sqrt(Math.random()) * 0.9; pTh[k] = Math.random() * NA;
        }
        pSeg[k] = si;
      }
    }
    const w = 1 - pM[k] / vols[si];
    const o = k * 3;
    if (w < 0) { pPos[o] = 0; pPos[o + 1] = 0; pPos[o + 2] = -9999; continue; }
    const wq = Math.min(w, 0.9999) * NINV, k0 = wq | 0;
    const f = s.inv[k0] + (s.inv[k0 + 1] - s.inv[k0]) * (wq - k0), i0 = f | 0, t = f - i0, a = i0 * 3, b = a + 3;
    const th = pTh[k], j0 = th | 0, tj = th - j0, j1 = (j0 + 1) % NA;
    const r0 = s.R[i0 * NA + j0] * (1 - tj) + s.R[i0 * NA + j1] * tj, r1 = s.R[(i0 + 1) * NA + j0] * (1 - tj) + s.R[(i0 + 1) * NA + j1] * tj;
    const rr = (r0 * (1 - t) + r1 * t) * pRho[k];
    const ang = th * (6.2831853 / NA), ca = Math.cos(ang) * rr, sa = Math.sin(ang) * rr;
    for (let c = 0; c < 3; c++) {
      const cen = s.pts[a + c] * (1 - t) + s.pts[b + c] * t;
      const nv = s.nn[a + c] * (1 - t) + s.nn[b + c] * t, bv = s.bb[a + c] * (1 - t) + s.bb[b + c] * t;
      pPos[o + c] = cen + nv * ca + bv * sa;
    }
  }
  for (let k = 0, o = 0, q = 0; k < NP; k++, o += 3, q += 12) {
    const x = pPos[o], y = pPos[o + 1], z = pPos[o + 2];
    pPos4[q] = x; pPos4[q + 1] = y; pPos4[q + 2] = z; pPos4[q + 3] = x; pPos4[q + 4] = y; pPos4[q + 5] = z;
    pPos4[q + 6] = x; pPos4[q + 7] = y; pPos4[q + 8] = z; pPos4[q + 9] = x; pPos4[q + 10] = y; pPos4[q + 11] = z;
  }
  bloodPosAttr.needsUpdate = true;
}
// camera-facing quads in one plain (non-instanced) buffer: much cheaper than GL points or instancing on software rasterisers
const bloodGeo = new THREE.BufferGeometry();
const pPos4 = new Float32Array(NP * 12), pCorner = new Float32Array(NP * 8), pCol4 = new Float32Array(NP * 4), pSeed4 = new Float32Array(NP * 4);
{
  const idx = new Uint16Array(NP * 6);
  for (let k = 0; k < NP; k++) {
    pCorner.set([-1, -1, 1, -1, 1, 1, -1, 1], k * 8);
    for (let c = 0; c < 4; c++) { pCol4[k * 4 + c] = pCol[k]; pSeed4[k * 4 + c] = pSeed[k]; }
    idx.set([k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3], k * 6);
  }
  bloodGeo.setIndex(new THREE.BufferAttribute(idx, 1));
}
const bloodPosAttr = new THREE.BufferAttribute(pPos4, 3).setUsage(THREE.DynamicDrawUsage);
bloodGeo.setAttribute('position', bloodPosAttr);
bloodGeo.setAttribute('corner', new THREE.BufferAttribute(pCorner, 2));
bloodGeo.setAttribute('aCol', new THREE.BufferAttribute(pCol4, 1));
bloodGeo.setAttribute('aSeed', new THREE.BufferAttribute(pSeed4, 1));
const bU = Object.assign({ uSize: { value: 0.105 } }, U);
const bloodMat = new THREE.ShaderMaterial({
  uniforms: bU,
  vertexShader: /* glsl */`
    attribute vec2 corner; attribute float aCol, aSeed; varying vec3 vQ; uniform float uSize;
    ${DEFORM}
    void main() {
      vec3 p = heartDeform(position);
      p += 0.035 * vec3(sin(uTime * 3.1 + aSeed), cos(uTime * 2.7 + aSeed * 1.7), sin(uTime * 2.3 + aSeed * 2.9));
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      mv.xy += corner * uSize;
      gl_Position = projectionMatrix * mv; vQ = vec3(corner, aCol);
    }`,
  fragmentShader: /* glsl */`
    precision highp float; varying vec3 vQ;
    void main() {
      vec2 q = vQ.xy; float r2 = dot(q, q); if (r2 > 1.0) discard;
      // cheap sphere-like shading: light from the upper left, small highlight
      float d = 0.62 + 0.5 * (-0.45 * q.x + 0.65 * q.y) + 0.3 * (1.0 - r2);
      vec2 h = q - vec2(-0.3, 0.38); float hl = max(1.0 - dot(h, h) * 7.0, 0.0);
      vec3 base = mix(vec3(0.13, 0.30, 1.0), vec3(1.0, 0.09, 0.07), vQ.z);
      gl_FragColor = vec4(base * d + hl * 0.45, 1.0);
    }`,
});
const blood = new THREE.Mesh(bloodGeo, bloodMat); blood.frustumCulled = false; blood.renderOrder = 1; heart.add(blood);

// ------------------------------------------------------------------ labels (side columns with leader lines)
const labelsEl = $('#labels'), leadA = $('#leadA'), leadC = $('#leadC');
const labelDefs = [];
function addLabel(text, pos, cls = '', extra = {}) {
  const el = document.createElement('div'); el.className = 'lbl ' + cls; el.innerHTML = text; el.style.display = 'none'; labelsEl.appendChild(el);
  const d = Object.assign({ el, pos: V3(pos), cls, w: 0, sx: 0, sy: 0, ly: 0, side: 0, vis: false }, extra); labelDefs.push(d); return d;
}
const NICE = { 'Superior vena cava': [-3.5, 6.3, 0.2], 'Inferior vena cava': [-4.75, -1.7, -2.2], 'Aorta': [0.9, 6.9, -0.6], 'Pulmonary trunk': [0.55, 3.95, 2.1], 'Pulmonary arteries': [5.2, 5.25, -1.0], 'Pulmonary veins': [6.1, 3.3, -0.7] };
const FLOWTXT = { 'Superior vena cava': ' <i>from body</i>', 'Inferior vena cava': ' <i>from body</i>', 'Aorta': ' <i>to body</i>', 'Pulmonary arteries': ' <i>to lungs</i>', 'Pulmonary veins': ' <i>from lungs</i>' };
for (const [name, p] of Object.entries(data.labels)) if (name !== 'Septum') addLabel(name + (FLOWTXT[name] || ''), NICE[name] || p, /vena|arteries|trunk/i.test(name) ? 'deoxy' : /Aorta|veins/.test(name) ? 'oxy' : '');
addLabel('Interventricular septum', data.labels['Septum']);
const valveLabels = VALVES.map((name, i) => { const v = valveDefs[i]; return addLabel('', [v.c.x, v.c.y, v.c.z], 'valve', { valve: i, title: name[0].toUpperCase() + name.slice(1) + ' valve', last: null }); });
addLabel('SA node', C.sa, 'cond');
const avLabel = addLabel('AV node', C.avn, 'cond');
addLabel('Bundle of His', C.his[Math.floor(C.his.length * 0.8)], 'cond');
addLabel('Right bundle branch', C.rbb[0][Math.floor(C.rbb[0].length * 0.45)], 'cond');
addLabel('Left bundle branch', C.lbb[0][Math.floor(C.lbb[0].length * 0.28)], 'cond');
addLabel('Purkinje fibres', C.lbb[0][Math.floor(C.lbb[0].length * 0.86)], 'cond');
const escLabel = addLabel('Escape pacemaker', C.escape, 'cond');
const flowLabels = [];
const _p = new THREE.Vector3();
function updateLabels() {
  const show = ui.labels;
  labelsEl.style.display = show ? '' : 'none'; $('#leaders').style.display = show ? '' : 'none'; if (!show) return;
  _p.copy(controls.target).project(camera); const cx = (_p.x * 0.5 + 0.5) * viewW;
  const cols = [[], []];
  for (const d of labelDefs) {
    let vis = !(d.cls === 'cond' && !ui.cond) && !(d === escLabel && sim.rhythm !== RHYTHM.CHB);
    if (vis) { _p.copy(d.pos).project(camera); if (_p.z > 1 || Math.abs(_p.x) > 1.02 || Math.abs(_p.y) > 1.02) vis = false; }
    if (vis !== d.vis) { d.vis = vis; d.el.style.display = vis ? '' : 'none'; }
    if (!vis) continue;
    d.sx = (_p.x * 0.5 + 0.5) * viewW; d.sy = (-_p.y * 0.5 + 0.5) * viewH;
    if (d.valve !== undefined) {
      const open = [sim.open.tv, sim.open.mv, sim.open.pv, sim.open.av][d.valve];
      if (open !== d.last) { d.last = open; d.el.innerHTML = d.title + ' <b class="' + (open ? 'open">open' : 'closed">closed') + '</b>'; d.w = 0; }
    }
    if (d.cls.startsWith('flow')) { d.el.style.left = d.sx.toFixed(1) + 'px'; d.el.style.top = d.sy.toFixed(1) + 'px'; continue; }
    if (!d.w || d.ws !== uiScale) { d.w = d.el.offsetWidth || 80; d.ws = uiScale; }
    cols[d.sx < cx ? 0 : 1].push(d);
  }
  const blocked = sim.rhythm === RHYTHM.CHB;
  if (avLabel.blocked !== blocked) { avLabel.blocked = blocked; avLabel.el.innerHTML = blocked ? 'AV node <b style="color:#ff8178">✕ block</b>' : 'AV node'; avLabel.w = 0; }
  let pa = '', pc = '';
  for (let side = 0; side < 2; side++) {
    const list = cols[side]; list.sort((a, b) => a.sy - b.sy);
    const top = (side === 0 ? 66 : 70) * uiScale, bottom = viewH - 40 * uiScale, gap = 15 * uiScale;
    let y = top;
    for (const d of list) { d.ly = Math.max(y, d.sy); y = d.ly + gap; }
    let over = y - gap - bottom;
    if (over > 0) { let lim = bottom; for (let i = list.length - 1; i >= 0; i--) { const d = list[i]; if (d.ly > lim) d.ly = lim; lim = d.ly - gap; } }
    for (const d of list) {
      const lx = side === 0 ? 6 : viewW - 6 - d.w;
      d.el.style.left = lx + 'px'; d.el.style.top = d.ly.toFixed(1) + 'px';
      const ex = side === 0 ? lx + d.w : lx, seg = 'M' + ex.toFixed(1) + ' ' + d.ly.toFixed(1) + 'L' + d.sx.toFixed(1) + ' ' + d.sy.toFixed(1);
      if (d.cls === 'cond') pc += seg; else pa += seg;
    }
  }
  leadA.setAttribute('d', pa); leadC.setAttribute('d', pc);
}

// ------------------------------------------------------------------ charts
const chartC = $('#chart'), pvC = $('#pv');
const ctxC = chartC.getContext('2d', { willReadFrequently: true }), ctxP = pvC.getContext('2d', { willReadFrequently: true });
let cw = 1, chh = 1, pw = 1, phh = 1, cdpr = 1;
function resizeCharts() {
  cdpr = Math.min(window.devicePixelRatio || 1, 2);
  let r = chartC.parentElement.getBoundingClientRect();
  chartC.width = Math.round(Math.max(50, r.width) * cdpr); chartC.height = Math.round(Math.max(50, r.height) * cdpr);
  cw = Math.max(50, r.width) / uiScale; chh = Math.max(50, r.height) / uiScale;          // logical drawing size
  r = pvC.parentElement.getBoundingClientRect();
  pvC.width = Math.round(Math.max(50, r.width) * cdpr); pvC.height = Math.round(Math.max(50, r.height) * cdpr);
  pw = Math.max(50, r.width) / uiScale; phh = Math.max(50, r.height) / uiScale;
}
const TW = 4.0, GAP = 0.22;
const PH_COL = ['rgba(182,147,255,0.22)', 'rgba(255,157,108,0.16)', 'rgba(255,90,79,0.15)', 'rgba(108,199,255,0.10)', null, null, 'rgba(255,74,106,0.10)'];
const pY = (p) => { p = clamp(p, -3, 150); return p < 20 ? (p / 20) * 0.34 : 0.34 + ((p - 20) / 130) * 0.66; };
function drawChart() {
  const ctx = ctxC, W = cw, H = chh, ks = cdpr * uiScale; ctx.setTransform(ks, 0, 0, ks, 0, 0); ctx.clearRect(0, 0, W, H);
  const L = 30, Rm = 8, top = 15, bot = 14, vb = 22;
  const ecgH = (H - top - bot - vb) * 0.31, prT = top + ecgH + 14, prH = H - bot - vb - prT, plotW = W - L - Rm;
  const b = sim.buf, N = sim.N, cnt = Math.min(sim.samples, Math.floor((TW - GAP) / sim.sampleDt));
  const start = (sim.si - cnt + N * 4) % N;
  const xOf = (t) => L + (((t % TW) + TW) % TW) / TW * plotW;
  // phase bands
  let runS = -1, runP = -1, px = 0;
  const flush = (x1) => { if (runP >= 0 && PH_COL[runP] && x1 > runS) { ctx.fillStyle = PH_COL[runP]; ctx.fillRect(runS, top, x1 - runS, H - top - bot); } };
  for (let k = 0; k < cnt; k++) {
    const i = (start + k) % N, x = xOf(b.t[i]), p = b.ph[i];
    if (p !== runP || x < px) { flush(px); runS = x; runP = p; }
    px = x;
  }
  flush(px);
  // grids
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(120,150,180,0.13)'; ctx.beginPath();
  for (let s = 0; s <= TW + 0.001; s += 0.2) { const x = L + (s / TW) * plotW; ctx.moveTo(x, top); ctx.lineTo(x, top + ecgH); }
  for (let mv = -0.5; mv <= 1.5; mv += 0.5) { const y = top + ecgH * (1 - (mv + 0.6) / 2.2); ctx.moveTo(L, y); ctx.lineTo(L + plotW, y); }
  for (const p of [0, 10, 20, 40, 60, 80, 100, 120, 140]) { const y = prT + prH * (1 - pY(p)); ctx.moveTo(L, y); ctx.lineTo(L + plotW, y); }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(150,180,210,0.35)'; ctx.setLineDash([3, 3]); ctx.beginPath(); const y20 = prT + prH * (1 - pY(20)); ctx.moveTo(L, y20); ctx.lineTo(L + plotW, y20); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#7f93a8'; ctx.font = '9.5px system-ui,sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (const p of [0, 10, 20, 60, 100, 140]) ctx.fillText(String(p), L - 4, prT + prH * (1 - pY(p)));
  ctx.fillText('1mV', L - 4, top + ecgH * (1 - 1.6 / 2.2)); ctx.fillText('0', L - 4, top + ecgH * (1 - 0.6 / 2.2));
  ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = '600 10px system-ui,sans-serif';
  ctx.fillStyle = '#7dff9a'; ctx.fillText('ECG (lead II-like)', L + 4, 2);
  const lx = L + 4; let tx = lx; const ly = prT - 13;
  for (const [txt, col] of [['Aortic', '#ff6a5e'], ['Left ventricle', '#ffd166'], ['Left atrium', '#5fd4ff']]) { ctx.fillStyle = col; ctx.fillText('— ' + txt, tx, ly); tx += ctx.measureText('— ' + txt).width + 10; }
  ctx.fillStyle = '#7f93a8'; ctx.font = '9.5px system-ui,sans-serif'; ctx.fillText('pressure, mmHg (0–20 expanded)', tx, ly);
  // traces
  const trace = (arr, yOf, col, lw) => {
    ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.beginPath(); let lastX = 1e9;
    for (let k = 0; k < cnt; k++) { const i = (start + k) % N, x = xOf(b.t[i]), y = yOf(arr[i]); if (x < lastX) ctx.moveTo(x, y); else ctx.lineTo(x, y); lastX = x; }
    ctx.stroke();
  };
  trace(b.ecg, (v) => top + ecgH * (1 - (clamp(v, -0.6, 1.6) + 0.6) / 2.2), '#7dff9a', 1.4);
  // name the ECG components of the recent beats (P = atrial depolarisation, QRS = ventricular depolarisation, T = repolarisation)
  {
    const yE = (v) => top + ecgH * (1 - (clamp(v, -0.6, 1.6) + 0.6) / 2.2);
    const dense = sim.m.ventRate > 115 || sim.bpm > 115;
    ctx.font = '600 8.5px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillStyle = '#c9ffd6';
    const evs = sim.ecgEvents; let shownQ = 0, shownP = 0;
    for (let k = evs.length - 1; k >= 0; k--) {
      const e = evs[k], age = sim.time - e.t;
      if (age < 0.06 || age > TW - GAP - 0.3 || e.t < 0) continue;
      if (e.type === 'P') { if (dense && shownP >= 1) continue; shownP++; if (age > 0.1) ctx.fillText('P', xOf(e.t + 0.052), yE(0.13) - 3); }
      else if (e.type === 'QRS' || e.type === 'QRSw') {
        if (dense && shownQ >= 1) continue; shownQ++;
        const wide = e.type === 'QRSw';
        ctx.textAlign = 'left'; ctx.fillText(wide ? 'QRS (wide)' : 'QRS', xOf(e.t + (wide ? 0.075 : 0.04)) + 4, yE(wide ? 0.95 : 1.15) + 9); ctx.textAlign = 'center';
        const tt = e.t + (wide ? 0.8 : 0.7) * e.qt; if (sim.time > tt + 0.05) { if (wide) { ctx.textBaseline = 'top'; ctx.fillText('T', xOf(tt), yE(-0.36) + 2); ctx.textBaseline = 'bottom'; } else ctx.fillText('T', xOf(tt), yE(0.30) - 3); }
      } else if (e.type === 'shock') { ctx.fillStyle = '#ffe08a'; ctx.fillText('⚡ shock', xOf(e.t) + 22, top + 10); ctx.fillStyle = '#c9ffd6'; }
    }
  }
  const yP = (v) => prT + prH * (1 - pY(v));
  trace(b.pla, yP, '#5fd4ff', 1.5); trace(b.plv, yP, '#ffd166', 1.5); trace(b.pao, yP, '#ff6a5e', 1.6);
  // valve state bars
  const bar = (arr, y, col) => {
    ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.beginPath(); let on = false, lastX = 1e9;
    for (let k = 0; k < cnt; k++) { const i = (start + k) % N, x = xOf(b.t[i]); if (x < lastX) on = false; if (arr[i]) { if (!on) { ctx.moveTo(x, y); on = true; } else ctx.lineTo(x, y); } else on = false; lastX = x; }
    ctx.stroke();
  };
  const vy = H - bot - vb + 6;
  bar(b.mv, vy, '#35c9b0'); bar(b.av, vy + 9, '#ff9d4a');
  ctx.fillStyle = '#35c9b0'; ctx.font = '8.5px system-ui,sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText('MV', L - 4, vy); ctx.fillStyle = '#ff9d4a'; ctx.fillText('AoV', L - 4, vy + 9);
  // valve events on the LV pressure trace
  const tNow = sim.time, slow = sim.m.ventRate < 95;
  ctx.font = '600 8.5px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  const lastEv = {}; for (const e of sim.valveEvents) lastEv[e.valve + (e.open ? 'o' : 'c')] = e;
  for (const e of sim.valveEvents) {
    if (tNow - e.t > TW - GAP || e.t < 0) continue;
    const x = xOf(e.t), y = yP(e.p), mvv = e.valve === 'mv';
    ctx.fillStyle = mvv ? '#35c9b0' : '#ff9d4a'; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 6.3); ctx.fill();
    const key = e.valve + (e.open ? 'o' : 'c'); if (lastEv[key] === e) ctx.fillText(mvv ? (e.open ? 'MV opens' : 'MV closes') : (e.open ? 'AoV opens' : 'AoV closes'), clamp(x + (e.open === mvv ? 18 : -16), L + 24, W - 36), y - (mvv ? 5 : 4));
  }
  // sweep cursor
  const xc = xOf(tNow); ctx.fillStyle = '#111a24'; ctx.fillRect(xc + 1, top - 1, Math.min(GAP / TW * plotW, L + plotW - xc - 1), H - top - bot + 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(xc, top); ctx.lineTo(xc, H - bot); ctx.stroke();
  ctx.fillStyle = '#7f93a8'; ctx.font = '9.5px system-ui,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
  ctx.fillText('same time axis for ECG, pressures and valves · ' + TW.toFixed(0) + ' s sweep · bands: purple = atrial systole, red = ventricular systole', L, H - 1);
}
function drawPV() {
  const ctx = ctxP, W = pw, H = phh, ks = cdpr * uiScale; ctx.setTransform(ks, 0, 0, ks, 0, 0); ctx.clearRect(0, 0, W, H);
  const L = 30, Rm = 8, top = 16, bot = 24, w = W - L - Rm, h = H - top - bot, VM = 170, PM = 160;
  const X = (v) => L + clamp(v, 0, VM) / VM * w, Y = (p) => top + h * (1 - clamp(p, -2, PM) / PM);
  ctx.strokeStyle = 'rgba(120,150,180,0.15)'; ctx.lineWidth = 1; ctx.beginPath();
  for (let v = 0; v <= VM; v += 50) { ctx.moveTo(X(v), top); ctx.lineTo(X(v), top + h); }
  for (let p = 0; p <= PM; p += 40) { ctx.moveTo(L, Y(p)); ctx.lineTo(L + w, Y(p)); }
  ctx.stroke();
  ctx.fillStyle = '#7f93a8'; ctx.font = '9.5px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let v = 0; v <= VM; v += 50) ctx.fillText(String(v), X(v), top + h + 2);
  ctx.fillText('LV volume (mL)', L + w / 2, top + h + 12);
  ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; for (let p = 0; p <= PM; p += 40) ctx.fillText(String(p), L - 4, Y(p));
  ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = '600 10px system-ui,sans-serif'; ctx.fillStyle = '#ffd166'; ctx.fillText('LV pressure–volume loop', L + 2, 2);
  // passive (EDPVR) and end-systolic (ESPVR) relations of the model
  const P = sim.P; ctx.setLineDash([3, 3]); ctx.strokeStyle = 'rgba(160,190,220,0.4)'; ctx.beginPath();
  for (let v = P.lvV0; v <= VM; v += 4) { const p = P.lvA * (Math.exp(P.lvB * (v - P.lvV0)) - 1); if (v === P.lvV0) ctx.moveTo(X(v), Y(p)); else ctx.lineTo(X(v), Y(p)); }
  ctx.moveTo(X(P.lvV0), Y(0)); ctx.lineTo(X(P.lvV0 + PM / (P.lvEes * sim.contractility)), Y(PM)); ctx.stroke(); ctx.setLineDash([]);
  const b = sim.buf, N = sim.N, rate = sim.m.ventRate > 0 ? sim.m.ventRate : 60;
  const span = clamp(60 / rate * 2.6, 1.0, 5.0), cnt = Math.min(sim.samples, Math.floor(span / sim.sampleDt)), start = (sim.si - cnt + N * 4) % N;
  const fresh = Math.floor(clamp(60 / rate * 0.97, 0.3, 1.9) / sim.sampleDt);
  ctx.lineJoin = 'round';
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath(); ctx.strokeStyle = pass === 0 ? 'rgba(255,209,102,0.25)' : '#ffd166'; ctx.lineWidth = pass === 0 ? 1 : 2;
    const k0 = pass === 0 ? 0 : Math.max(0, cnt - fresh), k1 = pass === 0 ? Math.max(0, cnt - fresh) + 1 : cnt;
    for (let k = k0; k < k1 && k < cnt; k++) { const i = (start + k) % N; if (k === k0) ctx.moveTo(X(b.vlv[i]), Y(b.plv[i])); else ctx.lineTo(X(b.vlv[i]), Y(b.plv[i])); }
    ctx.stroke();
  }
  const m = sim.m;
  if (m.sv > 1 && sim.rhythm !== RHYTHM.VF) {
    const yb = Y(-1) + 0; ctx.strokeStyle = '#5fd4ff'; ctx.fillStyle = '#5fd4ff'; ctx.lineWidth = 1.2; const x0 = X(m.esv), x1 = X(m.edv), ya = top + 26;
    ctx.beginPath(); ctx.moveTo(x0, ya - 4); ctx.lineTo(x0, ya + 4); ctx.moveTo(x0, ya); ctx.lineTo(x1, ya); ctx.moveTo(x1, ya - 4); ctx.lineTo(x1, ya + 4); ctx.stroke();
    ctx.font = '600 9.5px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText('SV ' + m.lastSv.toFixed(0) + ' mL', (x0 + x1) / 2, ya - 3);
    ctx.font = '8.5px system-ui,sans-serif'; ctx.fillStyle = '#9fb2c5'; ctx.textBaseline = 'top';
    ctx.fillText('ESV', x0, ya + 6); ctx.fillText('EDV', x1, ya + 6);
    if (h > 120) { ctx.fillStyle = '#8fa3b6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('filling →', (x0 + x1) / 2, Y(4) - 9); ctx.fillText('← ejection', (x0 + x1) / 2, Y(Math.max(m.sbp, 60)) - 9); }
  } else if (sim.rhythm === RHYTHM.VF) {
    ctx.fillStyle = '#ff8178'; ctx.font = '600 10px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('no loop: no ejection, no stroke work', L + w / 2, top + h * 0.42);
  }
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(X(sim.V.lv), Y(sim.Pr.lv), 3.4, 0, 6.3); ctx.fill();
}

// ------------------------------------------------------------------ UI
const RH_TXT = {
  [RHYTHM.NORMAL]: { name: 'Normal sinus rhythm', cls: '', text: '<b>Normal rhythm.</b> SA node → atria (P wave) → AV-node delay → His–Purkinje → ventricles (QRS). The atria contract first and top up the ventricles.' },
  [RHYTHM.AF]: { name: 'Atrial fibrillation', cls: 'warn', text: '<b>Atrial fibrillation.</b> Chaotic atrial wavelets: no P waves, no atrial “kick”. The AV node conducts irregularly, so RR intervals and stroke volume vary beat to beat.' },
  [RHYTHM.CHB]: { name: 'Complete heart block', cls: 'warn', text: '<b>Complete heart block.</b> No impulse crosses the AV node. The atria follow the SA node; a slow ventricular escape focus (~36/min, wide QRS) drives the ventricles on its own.' },
  [RHYTHM.VF]: { name: 'Ventricular fibrillation', cls: 'bad', text: '<b>Ventricular fibrillation.</b> The ventricles only quiver: the aortic valve stays shut, stroke volume and output are zero and pressure drains away. Press ⚡ Defibrillate.' },
};
const NOTES = `<h3>What this model is — and its simplifications</h3><ul>
<li><b>Hemodynamics:</b> a lumped-parameter (0-D) closed-loop circulation — four time-varying-elastance chambers, four pressure-driven valves with inertia, arterial and venous compliances — integrated at 1 ms. Valves open and close only from the simulated pressure differences; the ECG, pressure traces, PV loop, valve leaflets, wall motion and tracer flow all read the same state.</li>
<li><b>Electrical activity:</b> activation times were pre-computed by spreading a wave through the model’s atrial and ventricular walls (fast Purkinje layer, slow muscle). The ECG is a synthetic lead-II-like signal assembled from P / QRS / T templates placed at the simulated events — not a computed body-surface potential.</li>
<li><b>Anatomy is schematic:</b> chambers and great-vessel roots are laid out so that one frontal cut shows all four chambers and valves; proportions, wall detail and vessel courses are simplified; lungs and body are omitted (vessels end as open stubs). Wall motion is a stylised volume-preserving squeeze scaled by the simulated chamber volumes.</li>
<li><b>Colours are conventional:</b> blue = deoxygenated, red = oxygenated (real venous blood is dark red). Tracer dots show direction and timing of flow; in vessels they are slowed for legibility.</li>
<li><b>Heart rate</b> is changed like a pacemaker would: contractility is fixed and only a slow resistance reflex holds mean pressure. Stroke volume therefore falls as filling time shortens — unlike exercise, where sympathetic drive raises it.</li>
<li><b>Rhythms are stereotyped:</b> AF uses random RR intervals around the set rate; heart block uses a fixed 36/min ventricular escape; VF always responds to the first shock after a short pause. Real arrests need CPR, drugs and repeated shocks. For teaching only — not for clinical use.</li></ul>`;
$('#notes').innerHTML = '<button id="notesClose" class="small" style="float:right;margin:-2px -4px 4px 8px" aria-label="Close notes">✕</button>' + NOTES;
$('#notesClose').addEventListener('click', () => { ui.notes = false; syncUI(); });
const badge = $('#rhythmBadge'), explainEl = $('#explain'), demoBox = $('#demoBox'), shockBtn = $('#shock'), toastEl = $('#toast'), flashEl = $('#flash');
let toastUntil = 0;
function toast(msg, secs = 2.6) { toastEl.textContent = msg; toastEl.style.display = 'block'; toastUntil = performance.now() + secs * 1000; }
function setCaption(html, cls = '') { demoBox.className = cls; demoBox.innerHTML = html; demoBox.style.display = html ? '' : 'none'; }
function rateClass(b) { return b < 60 ? 'slow (bradycardia < 60)' : b <= 100 ? 'normal resting range' : 'fast (tachycardia > 100)'; }
function syncUI() {
  const r = RH_TXT[sim.rhythm];
  badge.textContent = r.name + (sim.rhythm === RHYTHM.NORMAL ? ' · ' + sim.bpm + ' bpm' : ''); badge.className = r.cls;
  $$('[data-rhythm]').forEach((b) => b.classList.toggle('on', b.dataset.rhythm === sim.rhythm));
  $('#bpm').value = String(sim.bpm); $('#bpmVal').textContent = sim.bpm + ' bpm';
  $('#rateClass').textContent = sim.rhythm === RHYTHM.CHB ? 'sets atrial (SA) rate' : sim.rhythm === RHYTHM.AF ? 'mean ventricular rate' : sim.rhythm === RHYTHM.VF ? 'no organised beat' : rateClass(sim.bpm);
  const vf = sim.rhythm === RHYTHM.VF;
  shockBtn.setAttribute('aria-disabled', vf ? 'false' : 'true'); shockBtn.classList.toggle('armed', vf && intervention !== 'charging');
  shockBtn.textContent = intervention === 'charging' ? '⚡ Charging…' : '⚡ Defibrillate';
  $$('#phasebar .chip').forEach((c) => { c.style.display = (c.dataset.p === '6') === vf ? '' : 'none'; });
  $$('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === ui.view));
  $('#cutRow').style.display = ui.view === 'cutaway' ? 'inline-flex' : 'none';
  $$('[data-tog]').forEach((b) => b.classList.toggle('on', ui[b.dataset.tog]));
  $$('[data-speed]').forEach((b) => b.classList.toggle('on', +b.dataset.speed === ui.speed));
  $('#pause').textContent = ui.paused ? '▶ Play' : '❚❚ Pause';
  $('#notes').style.display = ui.notes ? 'block' : 'none'; $('#notesBtn').classList.toggle('on', ui.notes);
  let hint = '';
  if (sim.rhythm === RHYTHM.NORMAL) hint = sim.bpm > 100 ? '<b>Fast rate:</b> diastole shortens, the ventricles under-fill and stroke volume falls — output rises less and less, then plateaus.' : sim.bpm < 60 ? '<b>Slow rate:</b> long filling time → large stroke volume, but few beats per minute.' : '<b>Resting range:</b> output = rate × stroke volume ≈ 5 L/min.';
  else if (sim.rhythm === RHYTHM.AF) hint = '<b>AF:</b> without atrial contraction and with short, uneven filling times, mean stroke volume drops; very early beats may eject almost nothing.';
  else if (sim.rhythm === RHYTHM.CHB) hint = '<b>Heart block:</b> each beat is large (long filling) but there are only ~36 a minute, so output is low. Atrial beats against closed valves give tall “cannon” waves.';
  else hint = '<b>VF:</b> no organised beat → no pulse. Only a shock restores a rhythm; the model then recovers pressure over several beats.';
  explainEl.innerHTML = hint;
  if (!demo.active && intervention === 'none') { setCaption(r.text, r.cls === 'bad' ? 'bad' : ''); captionClearAt = 0; }
}
function cancelDemo() { if (demo.active) { demo.active = false; demo.stage = 'off'; } }
function setRhythm(r, fromUser = true) {
  if (fromUser) { cancelDemo(); intervention = 'none'; chargeUntil = -1; }
  sim.setRhythm(r); syncUI();
}
$$('[data-rhythm]').forEach((b) => b.addEventListener('click', () => setRhythm(b.dataset.rhythm)));
const bpmEl = $('#bpm');
// taking over the rate control during the opening beats ends the scripted demonstration (it can be replayed)
const onBpm = () => { if (demo.active && demo.stage === 'normal' && +bpmEl.value !== sim.bpm) cancelDemo(); sim.setBpm(+bpmEl.value); syncUI(); publishState(); };
bpmEl.addEventListener('input', onBpm); bpmEl.addEventListener('change', onBpm);
function startShock(delay) {
  if (sim.rhythm !== RHYTHM.VF) { toast('No shockable rhythm — defibrillation is for ventricular fibrillation. Choose “Ventricular fibrillation” first.'); return; }
  if (intervention === 'charging') return;
  intervention = 'charging'; chargeUntil = sim.time + delay; syncUI();
  if (!demo.active) setCaption('<b>Defibrillator charging…</b> In a real arrest CPR would continue until the shock.', 'bad');
}
shockBtn.addEventListener('click', () => { if (demo.active && demo.stage !== 'vf') cancelDemo(); startShock(0.8); });
function resetAll() {
  cancelDemo(); intervention = 'none'; chargeUntil = -1; recoveryUntil = -1;
  sim.hardReset(START_BPM); ui.paused = false; simAcc = 0;
  syncUI(); setCaption('<b>Reset.</b> Normal sinus rhythm at ' + START_BPM + ' bpm, steady state.', 'ok'); captionClearAt = performance.now() + 3000; publishState();
}
$('#reset').addEventListener('click', resetAll);
$('#replay').addEventListener('click', () => { sim.hardReset(START_BPM); intervention = 'none'; chargeUntil = -1; ui.paused = false; simAcc = 0; startDemo(); syncUI(); });
$('#pause').addEventListener('click', () => { ui.paused = !ui.paused; syncUI(); });
$$('[data-speed]').forEach((b) => b.addEventListener('click', () => { ui.speed = +b.dataset.speed; syncUI(); }));
$$('[data-view]').forEach((b) => b.addEventListener('click', () => { ui.view = b.dataset.view; applyView(); syncUI(); }));
$$('[data-tog]').forEach((b) => b.addEventListener('click', () => { ui[b.dataset.tog] = !ui[b.dataset.tog]; applyView(); syncUI(); }));
$('#cut').addEventListener('input', (e) => { ui.cut = +e.target.value / 10; applyView(); });
$('#notesBtn').addEventListener('click', () => { ui.notes = !ui.notes; syncUI(); });
function applyView() {
  const cut = ui.view === 'cutaway', xr = ui.view === 'xray';
  U.uClipOn.value = cut ? 1 : 0; U.uClipZ.value = ui.cut;
  wall.visible = !xr; ghost.visible = xr; if (!xr) rebuildWallIndex(); xrayMat.uniforms.uGhost.value = 0; xrayMat.uniforms.uOpacity.value = 0.6;
  blood.visible = ui.blood; condMesh.visible = ui.cond; condHidden.visible = ui.cond && !xr;
}
let captionClearAt = 0;

// ------------------------------------------------------------------ opening demonstration: slow normal beats → VF → shock → recovery
function startDemo() {
  demo.active = true; demo.stage = 'normal'; demo.vfAt = -1; demo.shockAt = -1;
  setCaption('<b>Demo 1/3 · Normal rhythm, ' + sim.bpm + ' bpm (slow).</b> Follow a beat: SA node → atria contract → AV delay → ventricles contract and eject.', '');
}
function demoUpdate() {
  const t = sim.time;
  if (intervention === 'charging' && t >= chargeUntil) {
    sim.shock(1.3); intervention = 'recovery'; recoveryUntil = t + 9; flashEl.style.transition = 'none'; flashEl.style.opacity = '0.75';
    requestAnimationFrame(() => { flashEl.style.transition = 'opacity .5s'; flashEl.style.opacity = '0'; });
    if (demo.active) { demo.stage = 'recovery'; demo.shockAt = t; }
    setCaption('<b>' + (demo.active ? 'Demo 3/3 · ' : '') + 'Shock delivered.</b> All cells depolarise at once, ending the chaos. After a pause the SA node takes over — pressure and output climb back beat by beat.', 'ok');
    syncUI();
  }
  if (intervention === 'recovery' && t >= recoveryUntil) { intervention = 'none'; if (!demo.active) syncUI(); }
  if (!demo.active) return;
  if (demo.stage === 'normal') {
    if (sim.beatCount >= 5 && sim.phase === 'diastole' && t - sim.lastV > 0.9 && sim.nextSA - t > 0.12) {
      demo.stage = 'vf'; demo.vfAt = t; sim.setRhythm(RHYTHM.VF); syncUI();
      setCaption('<b>Demo 2/3 · Ventricular fibrillation.</b> Chaotic activation — the ventricles only quiver. No ejection: stroke volume and output fall to zero, aortic pressure drains away.', 'bad');
    }
  } else if (demo.stage === 'vf') {
    if (intervention === 'none' && t - demo.vfAt > 4.6) { startShock(1.4); setCaption('<b>Demo 2/3 · VF — defibrillator charging…</b> No pulse, no output. A shock is the definitive treatment.', 'bad'); }
  } else if (demo.stage === 'recovery') {
    if (t - demo.shockAt > 8.5) {
      demo.active = false; demo.stage = 'done';
      setCaption('<b>Sinus rhythm restored.</b> Now explore: change the heart rate, compare rhythms, switch views, drag to rotate.', 'ok'); captionClearAt = performance.now() + 8000;
    }
  }
}

// ------------------------------------------------------------------ readouts
const kHr = $('#kHr'), kSv = $('#kSv'), kCo = $('#kCo'), kBp = $('#kBp'), kEf = $('#kEf'), kVol = $('#kVol'), eqTxt = $('#eqTxt'), cofill = $('#cofill');
const chips = $$('#phasebar .chip');
let lastChip = -1;
function updateReadouts() {
  const m = sim.m, vf = sim.rhythm === RHYTHM.VF;
  kHr.innerHTML = (vf ? '0' : m.ventRate.toFixed(0)) + '<small>/min' + (sim.rhythm === RHYTHM.CHB ? ' · atria ' + sim.bpm : sim.rhythm === RHYTHM.AF ? ' mean' : '') + '</small>';
  kSv.innerHTML = m.sv.toFixed(0) + '<small>mL' + (sim.rhythm === RHYTHM.AF ? ' mean' : '') + '</small>';
  kCo.innerHTML = m.co.toFixed(1) + '<small>L/min</small>';
  kCo.style.color = m.co < 2.5 ? '#ff8178' : m.co < 3.8 ? '#ffc457' : '#55e08a';
  kBp.innerHTML = vf || m.sv < 1 ? sim.Pr.ao.toFixed(0) + '<small>mmHg</small>' : m.sbp.toFixed(0) + '/' + m.dbp.toFixed(0) + '<small>mmHg</small>';
  kEf.innerHTML = (vf ? 0 : m.ef * 100).toFixed(0) + '<small>%</small>';
  kVol.innerHTML = vf ? sim.V.lv.toFixed(0) + '<small>mL (LV)</small>' : m.edv.toFixed(0) + ' / ' + m.esv.toFixed(0) + '<small>mL</small>';
  eqTxt.innerHTML = 'Output = rate × stroke volume<br><b>' + (vf ? 0 : m.ventRate.toFixed(0)) + '</b> /min × <b>' + m.sv.toFixed(0) + '</b> mL = <b>' + m.co.toFixed(1) + '</b> L/min';
  cofill.style.width = clamp(m.co / 10 * 100, 0, 100) + '%'; cofill.style.background = m.co < 2.5 ? '#ff5a4f' : m.co < 3.8 ? '#ffc457' : '#55e08a';
}
function updateChips() {
  const p = sim.subIndex;
  if (p !== lastChip) { chips.forEach((c) => c.classList.toggle('on', +c.dataset.p === p)); lastChip = p; }
}

// ------------------------------------------------------------------ main loop
const REF = { lv: 138, rv: 133, la: 68, ra: 60 };
let last = performance.now(), simAcc = 0, fms = 30, slowCount = 0, fastCount = 0, lastReadout = 0;
const prof = { sim: 0, upd: 0, render: 0, labels: 0, charts: 0 };
const pulse = (tau, k) => (tau < 0 ? 0 : Math.exp(-tau / k));
function updateUniforms() {
  const t = sim.time, V = sim.V;
  U.uTime.value = t;
  const shorten = clamp(1 - V.lv / REF.lv, -0.1, 0.72);
  const long = 1.55 * Math.max(0, shorten);
  U.uLong.value = long;
  const lf = 1 / (1 - long / 6.6 * 0.55);
  U.uCon.value.set(clamp(V.lv / REF.lv * lf, 0.2, 1.25), clamp(V.rv / REF.rv * lf, 0.25, 1.25), clamp(V.la / REF.la, 0.25, 1.3), clamp(V.ra / REF.ra, 0.25, 1.3));
  U.uConR.value.set(Math.cbrt(U.uCon.value.z), Math.cbrt(U.uCon.value.w));
  const a = sim.aEvents, n = a.length;
  U.uAtrT.value.set(n > 0 ? t - a[n - 1].t : -9, n > 1 ? t - a[n - 2].t : -9, n > 2 ? t - a[n - 3].t : -9);
  const ve = sim.vEvents, k = ve.length;
  let pend = -9;                 // an impulse already travelling down the AV node / His bundle (QRS not yet started)
  if (sim.pendingV.length) pend = t - sim.pendingV[0].t; else if (sim.rhythm === RHYTHM.AF && sim.nextAFV - t < 0.06) pend = t - sim.nextAFV;
  U.uVentT.value.set(k > 0 ? t - ve[k - 1].t : -9, k > 1 ? t - ve[k - 2].t : -9, pend);
  U.uVentK.value.set(k > 0 ? ve[k - 1].kind : 0, k > 1 ? ve[k - 2].kind : 0, 0);
  U.uApd.value.set(0.16, k > 0 ? ve[k - 1].qt * 0.86 : 0.3);
  U.uFib.value.set(sim.fibMech, sim.afMech);
  const sh = t - sim.shockT; U.uShock.value = sh >= 0 && sh < 0.4 ? Math.exp(-sh / 0.12) : 0; U.uJolt.value = sh >= 0 && sh < 0.5 ? Math.sin(Math.min(1, sh / 0.25) * Math.PI) : 0;
  // AV node: lit while it is holding (delaying) an impulse
  let av = 0;
  if (sim.rhythm === RHYTHM.NORMAL && n > 0) { const s = t - a[n - 1].t; if (s > 0.04 && s < sim._pr() - 0.02) av = 1; else if (s >= sim._pr() - 0.02) av = pulse(s - sim._pr() + 0.02, 0.05); }
  else if (sim.rhythm === RHYTHM.CHB && n > 0) { const s = t - a[n - 1].t; av = s > 0.04 ? pulse(s - 0.04, 0.09) : 0; }
  else if (sim.rhythm === RHYTHM.AF) av = 0.35 + 0.65 * Math.abs(Math.sin(t * 23.0) * Math.sin(t * 7.3));
  cU.uAvGlow.value = av;
  cU.uEscShow.value = sim.rhythm === RHYTHM.CHB ? 1 : 0;
  cU.uEscGlow.value = k > 0 && ve[k - 1].kind === 1 ? pulse(t - ve[k - 1].t, 0.12) : 0;
}
function updateValveTargets(dts) {
  const Q = sim.Q, O = sim.open, kf = Math.min(1, dts / 0.022);
  const tg = [O.tv ? clamp(0.28 + 0.72 * Q.tv / 300, 0.28, 1) : 0, O.mv ? clamp(0.28 + 0.72 * Q.mv / 330, 0.28, 1) : 0, O.pv ? clamp(0.4 + 0.6 * Q.pv / 220, 0, 1) : 0, O.av ? clamp(0.4 + 0.6 * Q.av / 240, 0, 1) : 0];
  for (let i = 0; i < 4; i++) valveOpen[i] += (tg[i] - valveOpen[i]) * kf;
}
function tick() {
  requestAnimationFrame(tick);
  const now = performance.now(); const dt = Math.min(0.15, (now - last) / 1000); last = now; frame++;
  let dts = 0;
  if (!ui.paused) {
    simAcc += dt * ui.speed; const n = Math.floor(simAcc / sim.dt); simAcc -= n * sim.dt;
    // step in small slices so that scripted events (shock, demo stages) land on time
    let left = n; while (left > 0) { const c = Math.min(left, 20); sim.step(c * sim.dt); left -= c; dts += c * sim.dt; demoUpdate(); }
  }
  const p0 = performance.now();
  updateUniforms(); updateValveTargets(dts); updateValves();
  if (ui.blood) updateParticles(dts);
  controls.update();
  const p1 = performance.now();
  renderer.render(scene, camera);
  const p2 = performance.now();
  if (frame % 2 === 0) updateLabels();
  const p3 = performance.now();
  if (fms < 42 || frame % 2 === 0) drawChart();        // on slow rasterisers the two plots refresh on alternate frames
  if (fms < 42 || frame % 2 === 1) drawPV();
  updateChips();
  const p4 = performance.now();
  prof.sim += (p0 - now - prof.sim) * 0.1; prof.upd += (p1 - p0 - prof.upd) * 0.1; prof.render += (p2 - p1 - prof.render) * 0.1; prof.labels += (p3 - p2 - prof.labels) * 0.1; prof.charts += (p4 - p3 - prof.charts) * 0.1;
  if (now - lastReadout > 120) { lastReadout = now; updateReadouts(); if (sim.rhythm === RHYTHM.NORMAL) badge.textContent = 'Normal sinus rhythm · ' + sim.bpm + ' bpm'; }
  if (toastUntil && now > toastUntil) { toastEl.style.display = 'none'; toastUntil = 0; }
  if (captionClearAt && now > captionClearAt) { captionClearAt = 0; if (!demo.active && intervention === 'none') syncUI(); }
  publishState();
  window.__PERF__ = { fms, renderScale, prof };
  // adaptive render resolution for slow (software) rasterisers
  fms += (dt * 1000 - fms) * 0.08;
  if (frame % 20 === 0) {
    const maxScale = Math.min(window.devicePixelRatio || 1, 2);
    if (QS.get('scale')) { if (renderScale !== +QS.get('scale')) { renderScale = +QS.get('scale'); renderer.setPixelRatio(renderScale); renderer.setSize(viewW, viewH, false); } }
    else if (fms > 60 && renderScale > 0.55) { renderScale = Math.max(0.55, renderScale * 0.85); renderer.setPixelRatio(renderScale); renderer.setSize(viewW, viewH, false); }
    else if (fms < 24 && renderScale < maxScale) { renderScale = Math.min(maxScale, renderScale * 1.12); renderer.setPixelRatio(renderScale); renderer.setSize(viewW, viewH, false); }
  }
}
window.addEventListener('resize', resize);
if (window.ResizeObserver) new ResizeObserver(() => resize()).observe(viewEl);
resize(); applyView(); startDemo(); syncUI(); updateReadouts();
if (QS.has('dbg')) window.__DBG__ = { wall, ghost, blood, valveMesh, chords, condMesh, condHidden, heart, renderer, scene };
$('#loading').style.display = 'none';
tick();
