// Sagrada Familia — interactive reconstruction (main application)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { sunAt, clamp, lerp, smooth, DEG, TAU, funnelRulings, Geo } from './sf_core.js';
import { Interior, REGIONS, paintGlassAtlas, zoneAt, isInside, Z } from './sf_interior.js';
import { Exterior } from './sf_exterior.js';
import * as SH from './sf_shaders.js';
import { Lab } from './sf_lab.js';

const $ = id => document.getElementById(id);
const T0 = performance.now();
const S = {
  frame: 0, t: 0, hour: 8.0, playing: false, view: 'nativity', inside: false, loaded: false,
  rulings: false, structure: false, status: false, surface: null, pinned: null, hover: null,
  tour: { active: false, shot: -1, time: 0, done: false }, fps: 0, pixelRatio: 1, userTook: false,
};
window.__SCENE_STATE__ = { frame: 0, t: 0, basilica: { view: S.view, hourOfDay: S.hour, tallestTowerM: 172.5, surfaceUnderCursor: null } };

// ---------------------------------------------------------------- renderer
const canvas = $('c');
let soft = true, rendererName = '';
try { const pg = document.createElement('canvas').getContext('webgl2'); const e = pg && pg.getExtension('WEBGL_debug_renderer_info'); rendererName = e ? String(pg.getParameter(e.UNMASKED_RENDERER_WEBGL)) : ''; soft = !rendererName || /swiftshader|llvmpipe|software|basic render/i.test(rendererName); } catch (e) { }
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !soft, powerPreference: 'high-performance', alpha: false, stencil: false });
S.pixelRatio = soft ? 1 : Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(S.pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.setClearColor(0x07080c, 1);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.25, 7000);
camera.position.set(118, 9, 34); camera.lookAt(31, 30, 2);
const gInt = new THREE.Group(), gExt = new THREE.Group(); gInt.visible = false; scene.add(gInt, gExt);
// lights only for the (few) glTF visitors
const hemi = new THREE.HemisphereLight(0xffffff, 0x554433, 1.0), dirL = new THREE.DirectionalLight(0xffffff, 1.0); scene.add(hemi, dirL);

// ---------------------------------------------------------------- shared uniforms
const V4 = n => Array.from({ length: n }, () => new THREE.Vector4());
const U = {
  uAtlas: { value: null }, uGrain: { value: null }, uFloor: { value: null },
  uWA: { value: V4(7) }, uWB: { value: V4(7) }, uWC: { value: V4(7) }, uGlowW: { value: [0, 0, 0, 0, 0, 0, 0] }, uGlow: { value: [1, 1, 1, 1, 1] },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
  uAmbE: { value: new THREE.Color() }, uAmbW: { value: new THREE.Color() }, uAmbS: { value: new THREE.Color() }, uAmbN: { value: new THREE.Color() }, uAmbTop: { value: new THREE.Color() }, uLamp: { value: new THREE.Color() },
  uExposure: { value: 1.0 }, uRulings: { value: 0 }, uSection: { value: new THREE.Vector4(0, 0, 0, 0) }, uTime: { value: 0 },
  uStone: { value: null }, uPaving: { value: null }, uGrass: { value: null },
  uSunDirE: { value: new THREE.Vector3(0, 1, 0) }, uSunColE: { value: new THREE.Color() }, uSkyCol: { value: new THREE.Color() }, uGroundCol: { value: new THREE.Color() }, uFogCol: { value: new THREE.Color() },
  uFogDen: { value: 0.00045 }, uNight: { value: 0 }, uStatus: { value: 0 }, uExposureE: { value: 0.78 },
  uSkyA: { value: null }, uSkyB: { value: null }, uSkyMix: { value: 0 }, uSkyGain: { value: 1 },
};
const pickU = (...k) => Object.fromEntries(k.map(n => [n, U[n]]));
const INT_U = ['uAtlas', 'uWA', 'uWB', 'uWC', 'uGlowW', 'uSunDir', 'uSunCol', 'uAmbE', 'uAmbW', 'uAmbS', 'uAmbN', 'uAmbTop', 'uLamp', 'uExposure'];
const EXT_U = ['uSunDirE', 'uSunColE', 'uSkyCol', 'uGroundCol', 'uFogCol', 'uFogDen', 'uNight', 'uExposureE'];
const M = {
  stone: new THREE.ShaderMaterial({ uniforms: pickU('uExposure', 'uGrain', 'uRulings', 'uSection'), vertexShader: SH.STONE_VERT, fragmentShader: SH.STONE_FRAG, vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
  depth: new THREE.ShaderMaterial({ vertexShader: SH.DEPTH_VERT, fragmentShader: SH.DEPTH_FRAG, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
  floor: new THREE.ShaderMaterial({ uniforms: pickU(...INT_U, 'uFloor'), vertexShader: SH.FLOOR_VERT, fragmentShader: SH.FLOOR_FRAG }),
  glass: new THREE.ShaderMaterial({ uniforms: pickU('uAtlas', 'uGlow'), vertexShader: SH.GLASS_VERT, fragmentShader: SH.GLASS_FRAG, vertexColors: true }),
  glow: new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false }),
  lamps: new THREE.MeshBasicMaterial({ color: 0xffe0a0, side: THREE.DoubleSide, toneMapped: false }),
  ext: new THREE.ShaderMaterial({ uniforms: pickU(...EXT_U, 'uStone', 'uStatus', 'uRulings', 'uTime'), vertexShader: SH.EXT_VERT, fragmentShader: SH.EXT_FRAG, vertexColors: true, side: THREE.DoubleSide }),
  ground: new THREE.ShaderMaterial({ uniforms: pickU(...EXT_U, 'uPaving', 'uGrass'), vertexShader: SH.EXT_VERT, fragmentShader: SH.GROUND_FRAG, vertexColors: true }),
  shaft: new THREE.ShaderMaterial({ uniforms: pickU('uSunDir', 'uSunCol'), vertexShader: SH.SHAFT_VERT, fragmentShader: SH.SHAFT_FRAG, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  sky: new THREE.ShaderMaterial({ uniforms: pickU('uSkyA', 'uSkyB', 'uSkyMix', 'uSkyGain', 'uFogCol'), vertexShader: SH.SKY_VERT, fragmentShader: SH.SKY_FRAG, depthWrite: false, side: THREE.BackSide }),
};

// ---------------------------------------------------------------- loading helpers
const setLoad = (f, msg) => { $('loadbar').style.width = Math.round(f * 100) + '%'; if (msg) $('loadmsg').textContent = msg; };
const nextFrame = () => new Promise(r => setTimeout(r, 0));
const texLoader = new THREE.TextureLoader();
function loadTex(url, { srgb = false, repeat = true, mips = true } = {}) {
  return new Promise(res => texLoader.load(url, t => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = mips; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = soft ? 1 : 4; res(t);
  }, undefined, () => { console.warn('texture missing', url); res(new THREE.Texture()); }));
}

// ---------------------------------------------------------------- sky
const SKY_KEYS = [[0, 'night'], [4.25, 'night'], [5.15, 'sunrise'], [7.6, 'morning'], [10.6, 'noon'], [15.2, 'noon'], [17.7, 'evening'], [18.8, 'sunset'], [19.5, 'dusk'], [20.5, 'night'], [24, 'night']];
const skies = {}; let skyMeta = {}; let skyMesh = null;
function updateSky(hour, sun) {
  if (!skyMesh) return;
  let i = 0; while (i < SKY_KEYS.length - 2 && hour >= SKY_KEYS[i + 1][0]) i++;
  const a = SKY_KEYS[i], b = SKY_KEYS[i + 1], f = clamp((hour - a[0]) / (b[0] - a[0]), 0, 1);
  U.uSkyA.value = skies[a[1]]; U.uSkyB.value = skies[b[1]]; U.uSkyMix.value = a[1] === b[1] ? 0 : f;
  const su = (skyMeta[f < 0.5 ? a[1] : b[1]] || { sunU: 0.6 }).sunU;
  // the sun of the panorama sits at u = sunU; rotate the dome so it lines up with the model sun azimuth
  skyMesh.rotation.y = (su * TAU) - Math.atan2(sun.dir.z, sun.dir.x);
}

// ---------------------------------------------------------------- light model
const C = (r, g, b) => new THREE.Color(r, g, b);
const COOL = C(0.06, 0.50, 0.86), WARM = C(1.0, 0.30, 0.05), SOUTH = C(0.80, 0.70, 0.34), NORTH = C(0.30, 0.34, 0.95), TOPC = C(1.0, 0.94, 0.82);
let sun = sunAt(8), day = 1;
function updateLight(hour) {
  sun = sunAt(hour);
  const se = Math.sin(sun.el);
  day = smooth(-0.10, 0.10, se);
  const beam = smooth(0.0, 0.22, se), low = smooth(0.45, 0.04, se);
  const sunC = C(1, lerp(0.95, 0.56, low), lerp(0.86, 0.26, low));
  const fE = Math.max(sun.dir.x, 0) * beam, fW = Math.max(-sun.dir.x, 0) * beam, fS = Math.max(sun.dir.z, 0) * beam, fN = Math.max(-sun.dir.z, 0) * beam;
  const moon = 0.035;
  const gE = day * (0.42 + 2.6 * fE) + moon, gW = day * (0.42 + 2.6 * fW) + moon, gS = day * (0.45 + 2.2 * fS) + moon, gN = day * (0.42 + 2.0 * fN) + moon, gT = day * (0.5 + 0.9 * Math.max(se, 0)) + moon * 0.6;
  U.uSunDir.value.copy(sun.dir); U.uSunDirE.value.copy(sun.dir);
  U.uSunCol.value.copy(sunC).multiplyScalar(2.6 * beam);
  U.uAmbE.value.copy(COOL).multiplyScalar(0.62 * gE); U.uAmbW.value.copy(WARM).multiplyScalar(0.62 * gW);
  U.uAmbS.value.copy(SOUTH).multiplyScalar(0.13 * gS); U.uAmbN.value.copy(NORTH).multiplyScalar(0.22 * gN);
  U.uAmbTop.value.copy(TOPC).multiplyScalar(0.20 * gT);
  const lamp = 1 - smooth(-0.12, 0.06, se);
  U.uLamp.value.setRGB(1.0, 0.72, 0.40).multiplyScalar(0.10 + 0.85 * lamp);
  const G = U.uGlow.value; G[0] = 0.55 * gE + 0.12; G[1] = 0.55 * gW + 0.12; G[2] = 0.55 * gS + 0.12; G[3] = 0.5 * gN + 0.12; G[4] = 0.6 * gT + 0.1;
  if (interior) interior.projWalls.forEach((w, i) => { U.uGlowW.value[i] = G[w.group] * 1.1; });
  M.glow.color.setRGB(0.10 + 0.78 * gT, 0.10 + 0.74 * gT, 0.12 + 0.62 * gT);
  if (S.inside) renderer.setClearColor(new THREE.Color(0.030 + 0.07 * day, 0.028 + 0.062 * day, 0.026 + 0.05 * day), 1);
  M.lamps.color.setRGB(1.0, 0.82, 0.55).multiplyScalar(0.45 + 0.55 * lamp);
  // exterior
  const twi = smooth(-0.22, 0.02, se);           // twilight sky light
  U.uSunColE.value.copy(sunC).multiplyScalar(1.75 * beam);
  const skyDay = C(0.42, 0.56, 0.86), skyDusk = C(0.50, 0.36, 0.42), skyNight = C(0.035, 0.05, 0.10);
  const sk = skyNight.clone().lerp(skyDusk, twi).lerp(skyDay, smooth(0.02, 0.35, se));
  U.uSkyCol.value.copy(sk).multiplyScalar(0.62);
  U.uGroundCol.value.copy(sk).multiplyScalar(0.2).add(C(0.10, 0.08, 0.05).multiplyScalar(day));
  const fogDay = C(0.62, 0.70, 0.84), fogDusk = C(0.72, 0.46, 0.36), fogNight = C(0.03, 0.04, 0.08);
  U.uFogCol.value.copy(fogNight).lerp(fogDusk, twi).lerp(fogDay, smooth(0.03, 0.4, se));
  U.uNight.value = 1 - smooth(-0.14, 0.05, se);
  U.uSkyGain.value = 1.0;
  hemi.color.copy(S.inside ? C(0.5, 0.5, 0.5).add(U.uAmbTop.value).add(U.uLamp.value) : sk.clone().multiplyScalar(2.2));
  hemi.groundColor.copy(hemi.color).multiplyScalar(0.45); hemi.intensity = S.inside ? 1.6 : 1.4;
  dirL.color.copy(sunC); dirL.intensity = S.inside ? 0.25 * beam : 2.2 * beam; dirL.position.copy(sun.dir).multiplyScalar(100);
  updateSky(hour, sun);
}

// ---------------------------------------------------------------- baked interior light (per vertex, CPU)
const bake = { chunks: [], a: null, b: null, an: 0, bn: 0, hour: -99, next: 0 };
const _g = [0, 0, 0];
function glassExitCPU(px, py, pz, lx, ly, lz, blur) {
  const W = interior.projWalls; let best = 1e9, bu = 0, bv = 0;
  for (let i = 0; i < 7 && i < W.length; i++) {
    const A = W[i].A, B = W[i].B, ax = A[1] < 0.5, lc = ax ? lx : lz;
    if (lc * A[2] < 0.03) continue;
    const t = (A[0] - (ax ? px : pz)) / lc;
    if (t < 0.05 || t > best) continue;
    const hy = py + ly * t, u = ((ax ? pz + lz * t : px + lx * t) - B[0]) * B[1], v = (hy - B[2]) * B[3];
    if (u < 0 || u > 1 || v < 0 || v > 1) continue;
    if (A[3] < 1.5) { if (Math.abs(px) > 7.45 || pz < 7.5) continue; }
    else if (A[3] < 2.5) { if (Math.abs(px) < 7.5) { const tc = (7.5 * A[2] - px) / lx; if (py + ly * tc > 29) continue; } }
    const Cc = W[i].C; best = t; bu = Cc[0] + u * Cc[2]; bv = Cc[1] + v * Cc[3];
  }
  if (best > 1e8) { _g[0] = _g[1] = _g[2] = 0; return; }
  const far = Math.log2(1 + best * blur) > 4.3, T = far ? bake.b : bake.a, n = far ? bake.bn : bake.an;
  let fx = bu * n - 0.5, fy = (1 - bv) * n - 0.5; if (fx < 0) fx = 0; if (fy < 0) fy = 0; if (fx > n - 1.001) fx = n - 1.001; if (fy > n - 1.001) fy = n - 1.001;
  const x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0, i0 = (y0 * n + x0) * 3, i1 = i0 + 3, i2 = i0 + n * 3, i3 = i2 + 3, w0 = (1 - tx) * (1 - ty), w1 = tx * (1 - ty), w2 = (1 - tx) * ty, w3 = tx * ty;
  _g[0] = T[i0] * w0 + T[i1] * w1 + T[i2] * w2 + T[i3] * w3; _g[1] = T[i0 + 1] * w0 + T[i1 + 1] * w1 + T[i2 + 1] * w2 + T[i3 + 1] * w3; _g[2] = T[i0 + 2] * w0 + T[i1 + 2] * w1 + T[i2 + 2] * w2 + T[i3 + 2] * w3;
}
function bakeLight(all) {
  if (!bake.chunks.length) return;
  const sd = U.uSunDir.value, sc = U.uSunCol.value, E = U.uAmbE.value, Wc = U.uAmbW.value, Sc = U.uAmbS.value, Nc = U.uAmbN.value, Tc = U.uAmbTop.value, Lc = U.uLamp.value;
  const sunOn = sc.r + sc.g + sc.b > 0.01, c01 = x => x < 0 ? 0 : x > 1 ? 1 : x;
  for (const ch of bake.chunks) {
    if (!all && !ch.mesh.__inView) continue;
    const P = ch.P, N = ch.N, L = ch.L, n = P.length;
    for (let i = 0; i < n; i += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2], nx = N[i], ny = N[i + 1], nz = N[i + 2];
      const e = c01((x + 23) / 46), s = c01((z + 30) / 90), hy = c01(y / 45);
      const wE = (0.08 + 0.92 * e * e) * (0.25 + 0.75 * c01(nx * 0.65 + 0.5)), wW = (0.08 + 0.92 * (1 - e) * (1 - e)) * (0.25 + 0.75 * c01(-nx * 0.65 + 0.5));
      const wS = (0.12 + 0.88 * s * s) * (0.3 + 0.7 * c01(nz * 0.65 + 0.5)), wN = (0.12 + 0.88 * (1 - s) * (1 - s)) * (0.3 + 0.7 * c01(-nz * 0.65 + 0.5));
      const wT = (0.4 + 0.6 * hy) * (0.4 + 0.6 * c01(ny * 0.5 + 0.5)), wL = Math.exp(-Math.abs(y - 16) / 13) * (0.55 + 0.45 * c01(0.5 - ny * 0.5));
      let r = E.r * wE + Wc.r * wW + Sc.r * wS + Nc.r * wN + Tc.r * wT + Lc.r * wL, g = E.g * wE + Wc.g * wW + Sc.g * wS + Nc.g * wN + Tc.g * wT + Lc.g * wL, b = E.b * wE + Wc.b * wW + Sc.b * wS + Nc.b * wN + Tc.b * wT + Lc.b * wL;
      if (sunOn) {
        glassExitCPU(x + nx * 0.06, y + ny * 0.06, z + nz * 0.06, sd.x, sd.y, sd.z, 0.35);
        if (_g[0] + _g[1] + _g[2] > 0) { const k = 0.10 + 0.90 * Math.max(nx * sd.x + ny * sd.y + nz * sd.z, 0); r += sc.r * _g[0] * k; g += sc.g * _g[1] * k; b += sc.b * _g[2] * k; }
      }
      L[i] = r; L[i + 1] = g; L[i + 2] = b;
    }
    ch.attr.needsUpdate = true; ch.hour = S.hour;
  }
}

// ---------------------------------------------------------------- build
let interior = null, exterior = null, pickInt = null, pickExt = null, pickIdsInt = null, pickIdsExt = null, structLines = null, visitors = [], mixers = [];
const lab = new Lab($('lab'));
async function build() {
  const TM = window.__SF_TIMES__ = { start: Math.round(performance.now() - T0) }; let tq = performance.now(); const lapT = k => { const n = performance.now(); TM[k] = Math.round(n - tq); tq = n; };
  setLoad(0.05, 'loading stone, glass and sky…');
  const [grain, floor, stone, paving, grass, meta] = await Promise.all([
    loadTex('./assets/tex/grain.jpg'), loadTex('./assets/tex/floor_diff.jpg', { srgb: true }), loadTex('./assets/tex/sandstone_diff.jpg'),
    loadTex('./assets/tex/paving.jpg', { srgb: true }), loadTex('./assets/tex/grass.jpg', { srgb: true }), fetch('./assets/sky/sky_meta.json').then(r => r.json()).catch(() => ({})),
  ]);
  lapT('textures');
  U.uGrain.value = grain; U.uFloor.value = floor; U.uStone.value = stone; U.uPaving.value = paving; U.uGrass.value = grass; skyMeta = meta;
  const names = ['night', 'sunrise', 'morning', 'noon', 'evening', 'sunset', 'dusk'];
  (await Promise.all(names.map(n => loadTex(`./assets/sky/${n}.jpg`, { repeat: false, mips: false })))).forEach((t, i) => { t.wrapS = THREE.RepeatWrapping; skies[names[i]] = t; });
  const sg = new THREE.SphereGeometry(1, 48, 24);
  skyMesh = new THREE.Mesh(sg, M.sky); skyMesh.scale.set(-1, 1, 1); skyMesh.frustumCulled = false; skyMesh.renderOrder = 50; M.sky.side = THREE.FrontSide; scene.add(skyMesh);
  updateLight(S.hour); lapT('skies');
  setLoad(0.15, 'cutting the exterior stone…'); await nextFrame();

  exterior = new Exterior();
  const eb = await exterior.build(f => setLoad(0.15 + 0.4 * f), nextFrame);
  for (const g of eb.stone) { const m = new THREE.Mesh(g, M.ext); m.matrixAutoUpdate = false; gExt.add(m); }
  if (eb.ground) { const m = new THREE.Mesh(eb.ground, M.ground); m.matrixAutoUpdate = false; gExt.add(m); }
  pickExt = new THREE.Mesh(eb.pick, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); pickIdsExt = eb.pickIds; pickExt.updateMatrixWorld();
  lapT('exterior');
  S.loaded = true; hideLoading();                                   // exterior is visible now; the interior is built behind the scenes
  setLoad(0.6, 'growing the columns…'); await nextFrame();

  lapT('gap');
  interior = new Interior();
  const ib = interior.build(REGIONS, soft ? 1 : 1); lapT('interiorGeo');
  await nextFrame();
  const atlasCv = paintGlassAtlas(interior.walls); lapT('atlasPaint');
  const atlas = new THREE.CanvasTexture(atlasCv); atlas.colorSpace = THREE.SRGBColorSpace; atlas.generateMipmaps = true; atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.magFilter = THREE.LinearFilter; atlas.anisotropy = 1;
  U.uAtlas.value = atlas;
  interior.projWalls.slice(0, 7).forEach((w, i) => { U.uWA.value[i].fromArray(w.A); U.uWB.value[i].fromArray(w.B); U.uWC.value[i].fromArray(w.C); });
  const add = (g, m, order = 0, cull = false) => { const mesh = new THREE.Mesh(g, m); mesh.matrixAutoUpdate = false; mesh.frustumCulled = cull; mesh.renderOrder = order; gInt.add(mesh); return mesh; };
  // CPU copies of the glass atlas (two blur levels, linear colour) for baking light into the stone vertices
  for (const [size, key] of [[512, 'a'], [128, 'b']]) {
    const c2 = document.createElement('canvas'); c2.width = c2.height = size; const g2 = c2.getContext('2d', { willReadFrequently: true }); g2.imageSmoothingQuality = 'high';
    g2.drawImage(atlasCv, 0, 0, size, size); const d = g2.getImageData(0, 0, size, size).data, f = new Float32Array(size * size * 3);
    for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { f[j] = Math.pow(d[i] / 255, 2.2); f[j + 1] = Math.pow(d[i + 1] / 255, 2.2); f[j + 2] = Math.pow(d[i + 2] / 255, 2.2); }
    bake[key] = f; bake[key + 'n'] = size;
  }
  for (const g of ib.stone) { if (!g.index || !g.index.count) continue; const L = new Float32Array(g.attributes.position.count * 3); g.setAttribute('aLight', new THREE.BufferAttribute(L, 3)); g.attributes.aLight.setUsage(THREE.DynamicDrawUsage); bake.chunks.push({ P: g.attributes.position.array, N: g.attributes.normal.array, L, attr: g.attributes.aLight, mesh: add(g, M.stone, 0, true) }); }
  add(ib.floor, M.floor, 2); add(ib.glass, M.glass, 3); add(ib.glow, M.glow); add(ib.lamps, M.lamps);
  pickInt = new THREE.Mesh(ib.pick, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); pickIdsInt = ib.pickIds; pickInt.updateMatrixWorld();
  // shafts of coloured light entering through the sunlit windows
  {
    const P = [], A = [], ST = [], O = [], Cc = [], I = []; let nv = 0;
    const tint = { 0: [0.25, 0.75, 1.0], 1: [1.0, 0.42, 0.10], 2: [1.0, 0.82, 0.35] };
    for (const w of interior.walls) {
      if (!w.proj || !w.n) continue;
      for (const q of w.windows) {
        if (q.rx < 0.9) continue;
        const d = (w.depth || 0.8), bx = w.o[0] + w.ex[0] * q.u - w.n[0] * d * 0.5, bz = w.o[2] + w.ex[2] * q.u - w.n[2] * d * 0.5, c = tint[w.group] || tint[2];
        for (const [ax, ay, az] of [[w.ex[0] * q.rx, 0, w.ex[2] * q.rx], [0, q.ry, 0]]) {
          for (const [s, t] of [[0, -1], [0, 1], [1, 1], [1, -1]]) { P.push(bx, q.v, bz); A.push(ax, ay, az); ST.push(s, t); O.push(-w.n[0], 0, -w.n[2]); Cc.push(c[0], c[1], c[2]); }
          I.push(nv, nv + 1, nv + 2, nv, nv + 2, nv + 3); nv += 4;
        }
      }
    }
    const sg2 = new THREE.BufferGeometry();
    sg2.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); sg2.setAttribute('aAxis', new THREE.Float32BufferAttribute(A, 3)); sg2.setAttribute('aST', new THREE.Float32BufferAttribute(ST, 2));
    sg2.setAttribute('aOut', new THREE.Float32BufferAttribute(O, 3)); sg2.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3)); sg2.setIndex(I);
    add(sg2, M.shaft, 8);
  }
  // structure overlay: the tree skeleton that carries the vaults
  const sp = [];
  for (const c of interior.columns) sp.push(c.x, 0, c.z, c.x, c.knot.y, c.z);
  for (const b of interior.branches) sp.push(b.A.x, b.A.y, b.A.z, b.B.x, b.B.y, b.B.z);
  const sgm = new THREE.BufferGeometry(); sgm.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  structLines = new THREE.LineSegments(sgm, new THREE.LineBasicMaterial({ color: 0x66f0ff, depthTest: false, transparent: true, opacity: 0.9 })); structLines.visible = false; structLines.renderOrder = 20; gInt.add(structLines);
  updateLight(S.hour); bakeLight(true); lapT('meshes');
  gInt.visible = true; renderer.compile(scene, camera); lapT('compile'); renderer.render(scene, camera); lapT('firstRender'); gInt.visible = S.inside;
  S.interiorReady = true;
  window.__SF_STATS__ = { interior: interior.stats, exterior: exterior.stats, renderer: rendererName, soft };
  loadVisitors();
}
function hideLoading() { const l = $('loading'); l.style.opacity = 0; setTimeout(() => l.remove(), 700); }

async function loadVisitors() {
  const loader = new GLTFLoader();
  const spots = [['visitor_m1', 4.4, 45, 2.9, 'Idle'], ['visitor_w1', 5.2, 44.3, 3.6, 'Idle'], ['visitor_w2', -3.6, 26, 0.4, 'Walk'], ['visitor_m2', 3.2, 4, 2.5, 'Idle']];
  const cache = {};
  for (const [name, x, z, rot, clip] of spots) {
    try {
      if (!cache[name]) cache[name] = await loader.loadAsync(`./assets/models/${name}.glb`);
      const g = cache[name], obj = cloneSkinned(g.scene);
      const box = new THREE.Box3().setFromObject(obj), h = box.max.y - box.min.y || 1.8, sc = 1.72 / h;
      obj.scale.setScalar(sc); obj.position.set(x, -box.min.y * sc, z); obj.rotation.y = rot;
      obj.traverse(o => { if (o.isMesh) { o.frustumCulled = false; if (o.material) { const m = o.material; o.material = new THREE.MeshLambertMaterial({ color: m.color || 0xffffff, map: m.map || null }); } } });
      const mixer = new THREE.AnimationMixer(obj), c = THREE.AnimationClip.findByName(g.animations, clip) || THREE.AnimationClip.findByName(g.animations, 'Idle');
      if (c) { const a = mixer.clipAction(c); a.play(); a.time = Math.random() * 2; }
      mixers.push(mixer); visitors.push({ obj, walk: clip === 'Walk', x0: x, z0: z, rot, phase: Math.random() * 10 }); gInt.add(obj);
    } catch (e) { console.warn('visitor not loaded', name); }
  }
}

// ---------------------------------------------------------------- camera control
const VIEWS = {
  exterior: { pos: [172, 104, 196], look: [0, 68, 6], orbit: true, cap: 'Planned complete composition: 12 Apostle towers, 4 Evangelists, Mary (138 m) and Jesus (172.5 m)' },
  nativity: { pos: [158, 22, 26], look: [31, 52, 0], orbit: true, cap: 'Nativity façade — Gaudí’s own: dense, organic, dripping stone alive with figures and plants' },
  passion: { pos: [-160, 22, -24], look: [-31, 54, 0], orbit: true, cap: 'Passion façade — bare, angular, bone-like: an austere contrast to the Nativity' },
  glory: { pos: [34, 24, 196], look: [0, 52, 62], orbit: true, cap: 'Glory façade — the future main entrance (not yet built)' },
  nave: { pos: [0, 1.7, 55], look: [0, 15, 0], cap: 'The nave from floor level — a stone forest 45 m high' },
  branches: { pos: [2.6, 20.5, 34.5], look: [-6.5, 31, 25], cap: 'Among the branches — knots split each trunk into inclined branches that carry the vault' },
  vault: { pos: [0.4, 1.7, 30.2], look: [0, 46, 26.4], cap: 'Looking up — hyperboloid collars open the vault to the sky' },
  stairs: { pos: [25.9, 18.5, -11.9], look: [18.9, 9.0, -11.2], cap: 'Helicoidal stair — a straight line climbing and turning around an axis' },
  geometry: { pos: [1.5, 9.5, 41], look: [7.5, 24, 30], cap: 'Geometry — ruled surfaces: every gold and cyan line is perfectly straight' },
};
const ctl = { mode: 'orbit', target: new THREE.Vector3(31, 37, 0), radius: 70, yaw: 0, pitch: 0, pos: new THREE.Vector3(), drag: false, keys: new Set(), anim: null, lx: 0, ly: 0, moved: 0 };
function setFromPose(pos, look, orbit) {
  const d = new THREE.Vector3().subVectors(pos, look);
  if (orbit) { ctl.mode = 'orbit'; ctl.target.copy(look); ctl.radius = d.length(); ctl.yaw = Math.atan2(d.x, d.z); ctl.pitch = Math.asin(clamp(d.y / ctl.radius, -1, 1)); }
  else { ctl.mode = 'walk'; ctl.pos.copy(pos); const f = d.negate().normalize(); ctl.yaw = Math.atan2(-f.x, -f.z); ctl.pitch = Math.asin(clamp(f.y, -1, 1)); }
}
function applyCtl() {
  if (ctl.mode === 'orbit') {
    const cp = Math.cos(ctl.pitch);
    camera.position.set(ctl.target.x + ctl.radius * cp * Math.sin(ctl.yaw), ctl.target.y + ctl.radius * Math.sin(ctl.pitch), ctl.target.z + ctl.radius * cp * Math.cos(ctl.yaw));
    if (camera.position.y < 1.5) camera.position.y = 1.5;
    camera.lookAt(ctl.target);
  } else {
    camera.position.copy(ctl.pos);
    const cp = Math.cos(ctl.pitch), f = new THREE.Vector3(-Math.sin(ctl.yaw) * cp, Math.sin(ctl.pitch), -Math.cos(ctl.yaw) * cp);
    camera.up.set(0, 1, 0); camera.lookAt(f.add(ctl.pos));
  }
}
const ease = t => t * t * (3 - 2 * t);
function goView(name, dur = 2.2, fromTour = false) {
  const v = VIEWS[name]; if (!v) return;
  if (!fromTour) stopTour();
  if ((name === 'nave' || name === 'branches' || name === 'vault' || name === 'stairs' || name === 'geometry') && !S.interiorReady) { showCaption('The interior is still being built — one moment…', 3); return; }
  S.view = name; highlightView();
  const to = { pos: new THREE.Vector3(...v.pos), look: new THREE.Vector3(...v.look) };
  const wasInside = isInside(camera.position), willInside = isInside(to.pos);
  const from = { pos: camera.position.clone(), look: camera.position.clone().add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(40)) };
  const cut = wasInside !== willInside || from.pos.distanceTo(to.pos) > 260;
  ctl.anim = { from, to, t: 0, dur: cut ? 1.1 : dur, cut, orbit: !!v.orbit, name };
  if (name === 'geometry') { if (!S.rulings) { setRulings(true); S.autoRul = true; } } else if (S.autoRul) { setRulings(false); S.autoRul = false; }
  S.pinned = null;
  showCaption(v.cap, 7);
}
function stepAnim(dt) {
  const a = ctl.anim; a.t += dt / a.dur; const k = clamp(a.t, 0, 1);
  if (a.cut) {                   // cross-fade through black instead of flying through walls
    $('fade').style.opacity = k < 0.5 ? k * 2 : (1 - k) * 2;
    if (k >= 0.5) { camera.position.copy(a.to.pos); camera.lookAt(a.to.look); }
  } else {
    const e = ease(k); camera.position.lerpVectors(a.from.pos, a.to.pos, e);
    camera.lookAt(new THREE.Vector3().lerpVectors(a.from.look, a.to.look, e));
  }
  if (k >= 1) { $('fade').style.opacity = 0; setFromPose(a.to.pos, a.to.look, a.orbit); ctl.anim = null; applyCtl(); }
}
function stepCtl(dt) {
  const K = ctl.keys; let mx = 0, mz = 0, my = 0;
  if (K.has('KeyW') || K.has('ArrowUp')) mz += 1; if (K.has('KeyS') || K.has('ArrowDown')) mz -= 1;
  if (K.has('KeyA') || K.has('ArrowLeft')) mx -= 1; if (K.has('KeyD') || K.has('ArrowRight')) mx += 1;
  if (K.has('KeyE') || K.has('PageUp')) my += 1; if (K.has('KeyQ') || K.has('PageDown')) my -= 1;
  const fast = K.has('ShiftLeft') || K.has('ShiftRight') ? 2.5 : 1;
  if (ctl.mode === 'walk') {
    if (mx || mz || my) {
      const sp = 9 * fast * dt, fx = -Math.sin(ctl.yaw), fz = -Math.cos(ctl.yaw);
      const np = ctl.pos.clone(); np.x += (fx * mz - fz * mx) * sp; np.z += (fz * mz + fx * mx) * sp; np.y = Math.max(1.2, np.y + my * sp);
      if (isInside(np) || !isInside(ctl.pos)) ctl.pos.copy(np);
    }
  } else if (mx || mz || my) {
    const sp = ctl.radius * 0.6 * fast * dt;
    ctl.yaw += mx * 0.9 * dt * fast; ctl.radius = clamp(ctl.radius - mz * sp, 12, 900); ctl.pitch = clamp(ctl.pitch + my * 0.6 * dt, -0.12, 1.45);
  }
  applyCtl();
}
canvas.addEventListener('pointerdown', e => { canvas.focus(); ctl.drag = true; ctl.lx = e.clientX; ctl.ly = e.clientY; ctl.moved = 0; canvas.setPointerCapture(e.pointerId); userTook(); });
canvas.addEventListener('pointerup', e => { ctl.drag = false; if (ctl.moved < 5) onClick(e); });
canvas.addEventListener('pointermove', e => {
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = true; mouse.ever = true;
  if (!ctl.drag || ctl.anim) return;
  const dx = e.clientX - ctl.lx, dy = e.clientY - ctl.ly; ctl.lx = e.clientX; ctl.ly = e.clientY; ctl.moved += Math.abs(dx) + Math.abs(dy);
  if (ctl.mode === 'orbit') { ctl.yaw -= dx * 0.005; ctl.pitch = clamp(ctl.pitch + dy * 0.004, -0.12, 1.45); }
  else { ctl.yaw += dx * 0.0042; ctl.pitch = clamp(ctl.pitch + dy * 0.0042, -1.5, 1.5); }
});
canvas.addEventListener('pointerleave', () => { mouse.on = false; });
canvas.addEventListener('wheel', e => {
  e.preventDefault(); userTook();
  if (ctl.anim) return;
  if (ctl.mode === 'orbit') ctl.radius = clamp(ctl.radius * Math.exp(e.deltaY * 0.0012), 12, 900);
  else { const cp = Math.cos(ctl.pitch), f = new THREE.Vector3(-Math.sin(ctl.yaw) * cp, Math.sin(ctl.pitch), -Math.cos(ctl.yaw) * cp), np = ctl.pos.clone().addScaledVector(f, -e.deltaY * 0.01); np.y = Math.max(1.2, np.y); if (isInside(np)) ctl.pos.copy(np); }
}, { passive: false });
window.addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return;
  ctl.keys.add(e.code);
  const names = Object.keys(VIEWS);
  if (e.code.startsWith('Digit')) { const i = +e.code.slice(5) - 1; if (names[i]) goView(names[i]); }
  else if (e.code === 'Space') { togglePlay(); e.preventDefault(); }
  else if (e.code === 'KeyR') setRulings(!S.rulings);
  else if (e.code === 'KeyT') (S.tour.active ? stopTour() : startTour());
  else if (e.code === 'Escape') { S.pinned = null; }
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE'].includes(e.code)) { userTook(); e.preventDefault(); }
});
window.addEventListener('keyup', e => ctl.keys.delete(e.code));
window.addEventListener('blur', () => ctl.keys.clear());
function userTook() { if (!S.userTook) { S.userTook = true; $('hint').style.display = 'none'; } if (S.tour.active) stopTour(); }

// ---------------------------------------------------------------- UI
const fmtHour = h => { const hh = Math.floor(h) % 24, mm = Math.floor((h - Math.floor(h)) * 60); return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); };
function setHour(h, fromUI = false) {
  S.hour = ((h % 24) + 24) % 24; if (!fromUI) $('hour').value = S.hour.toFixed(2);
  const el = sunAt(S.hour).el / DEG;
  const phase = el < -6 ? 'night' : el < 0 ? 'twilight' : S.hour < 9.5 ? 'morning · Nativity side lit' : S.hour < 14.5 ? 'midday' : 'afternoon · Passion side lit';
  $('hourlbl').textContent = `${fmtHour(S.hour)} solar · ${phase}`;
}
$('hour').addEventListener('input', e => { setHour(parseFloat(e.target.value), true); S.playing = false; $('play').classList.remove('on'); $('play').textContent = '▶'; if (S.tour.active) stopTour(); });
function togglePlay(v) { S.playing = v === undefined ? !S.playing : v; $('play').classList.toggle('on', S.playing); $('play').textContent = S.playing ? '❚❚' : '▶'; }
$('play').addEventListener('click', () => { if (S.tour.active) stopTour(); togglePlay(); });
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { userTook(); goView(b.dataset.view); }));
function highlightView() { document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === S.view)); $('chipView').textContent = S.view; }
function setRulings(v) { S.rulings = v; $('bRul').classList.toggle('on', v); }
$('bRul').addEventListener('click', () => setRulings(!S.rulings));
$('bStr').addEventListener('click', () => { S.structure = !S.structure; $('bStr').classList.toggle('on', S.structure); if (structLines) structLines.visible = S.structure; if (S.structure && !S.inside) showCaption('Structure overlay: enter the nave to see the branching skeleton that carries the vaults', 5); });
$('bSta').addEventListener('click', () => {
  S.status = !S.status; $('bSta').classList.toggle('on', S.status);
  const L = $('legend'); L.style.display = S.status ? 'block' : 'none';
  L.innerHTML = '<b>Build status (reconstruction)</b><br><i style="background:#c9a66b"></i>built — historic fabric (1882–1930s: crypt, apse, Nativity façade)<br><i style="background:#e6dcc0"></i>built — 1954–2023 (Passion façade, naves, Mary & Evangelist towers)<br><i style="background:#ffb833"></i>being completed (Jesus tower, cross 172.5 m)<br><i style="background:#3fa6ff"></i>planned, not yet built (Glory façade and its 4 towers)';
  if (S.status && S.inside) showCaption('Build status applies to the exterior — the nave interior was completed and consecrated in 2010', 6);
});
$('bTour').addEventListener('click', () => { S.tour.active ? stopTour() : startTour(); });
let capTimer = 0;
function showCaption(txt, secs = 6) { const c = $('caption'); c.textContent = txt; c.style.opacity = 1; capTimer = secs; }
window.addEventListener('resize', () => { renderer.setSize(window.innerWidth, window.innerHeight, false); camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); hoverLineMat.resolution.set(window.innerWidth, window.innerHeight); });

// ---------------------------------------------------------------- guided tour
const TOUR = [
  { view: 'nativity', dur: 9, p0: [74, 4, 8], l0: [31, 21, 0], p1: [146, 22, 24], l1: [31, 53, 0], h0: 7.6, h1: 8.3, cap: 'Nativity façade (north-east, sunrise) — built under Gaudí: dense, organic stone, teeming with life' },
  { view: 'passion', dur: 9, cut: true, p0: [-80, 4, -8], l0: [-31, 19, 0], p1: [-148, 22, -22], l1: [-31, 54, 0], h0: 16.2, h1: 16.9, cap: 'Passion façade (south-west, sunset) — angular, austere, stretched like bones and sinews' },
  { view: 'exterior', dur: 11, cut: true, orbit: { c: [0, 68, 8], r0: 330, r1: 290, a0: -2.2, a1: -0.25, y0: 150, y1: 105 }, h0: 9.0, h1: 12.5, cap: 'The planned complete basilica: 12 Apostle towers, 4 Evangelists, Mary (138 m) and the tower of Jesus — 172.5 m' },
  { view: 'glory', dur: 7, p0: [60, 40, 236], l0: [0, 56, 60], p1: [0, 5, 96], l1: [0, 18, 50], h0: 12.5, h1: 12.8, cap: 'Glory façade (not yet built) — the future main door into the nave' },
  { view: 'nave', dur: 12, cut: true, p0: [0, 1.7, 57.5], l0: [0, 13, 10], p1: [0, 1.7, 36], l1: [0, 17, -6], h0: 7.2, h1: 9.0, cap: 'Inside: a forest of double-twist columns. Morning light pours blue and green through the Nativity-side glass' },
  { view: 'vault', dur: 20, p0: [0, 1.7, 36], l0: [0, 17, -6], p1: [0.3, 1.7, 30.4], l1: [0, 46, 27.2], h0: 9.0, h1: 18.6, upAt: 0.3, cap: 'Looking up through the branches to the hyperboloid vaults, 45 m overhead — as the day turns, the light warms to the reds and golds of the Passion side' },
  { view: 'branches', dur: 9, p0: [0.3, 1.7, 30.4], l0: [0, 46, 27.2], p1: [2.6, 20.5, 34.5], l1: [-6.5, 31, 25], h0: 18.6, h1: 19.0, cap: 'Each trunk divides at an ellipsoid knot into inclined branches — the vault’s weight flows down through the tree' },
];
function startTour() {
  S.tour = { active: true, shot: -1, time: 0, done: false }; $('bTour').classList.add('on'); ctl.anim = null; togglePlay(false); nextShot();
}
function stopTour() { if (!S.tour.active) return; S.tour.active = false; $('bTour').classList.remove('on'); $('fade').style.opacity = 0; const look = camera.position.clone().add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(S.inside ? 20 : Math.max(40, camera.position.length() * 0.6))); setFromPose(camera.position.clone(), S.inside ? look : new THREE.Vector3(...(VIEWS[S.view] || VIEWS.exterior).look), !S.inside); }
function nextShot() {
  const T = S.tour; T.shot++; T.time = 0;
  if (T.shot >= TOUR.length) { T.active = false; T.done = true; $('bTour').classList.remove('on'); S.view = 'branches'; highlightView(); const v = TOUR[TOUR.length - 1]; setFromPose(new THREE.Vector3(...v.p1), new THREE.Vector3(...v.l1), false); showCaption('Your turn — drag to look around, WASD to walk, hover surfaces to inspect their geometry', 9); togglePlay(true); S.tourEndT = S.t; return; }
  const sh = TOUR[T.shot];
  if ((sh.view === 'nave' || sh.view === 'vault' || sh.view === 'branches') && !S.interiorReady) { T.shot--; T.time = 0; T.wait = true; return; }
  T.wait = false; S.view = sh.view; highlightView(); showCaption(sh.cap, sh.dur - 0.6);
}
function stepTour(dt) {
  const T = S.tour; if (T.wait) { nextShot(); if (T.wait) return; }
  const sh = TOUR[T.shot]; T.time += dt; const k = clamp(T.time / sh.dur, 0, 1), e = ease(k);
  if (sh.orbit) {
    const o = sh.orbit, a = lerp(o.a0, o.a1, e), r = lerp(o.r0, o.r1, e);
    camera.position.set(o.c[0] + r * Math.sin(a), lerp(o.y0, o.y1, e), o.c[2] + r * Math.cos(a)); camera.lookAt(o.c[0], o.c[1], o.c[2]);
  } else {
    const ke = sh.upAt ? ease(clamp((k - 0.0) / 0.55, 0, 1)) : e;
    camera.position.set(lerp(sh.p0[0], sh.p1[0], e), lerp(sh.p0[1], sh.p1[1], e), lerp(sh.p0[2], sh.p1[2], e));
    const lx = lerp(sh.l0[0], sh.l1[0], ke), ly = lerp(sh.l0[1], sh.l1[1], ke), lz = lerp(sh.l0[2], sh.l1[2], ke);
    if (sh.upAt) { const roll = (k - 0.5) * 0.5; camera.up.set(Math.sin(roll) * 0.0, 1, 0); }
    camera.lookAt(lx, ly, lz);
  }
  setHour(lerp(sh.h0, sh.h1, k));
  const fd = 0.45;
  let f = 0; if (sh.cut && T.time < fd) f = 1 - T.time / fd; const nx = TOUR[T.shot + 1]; if (nx && nx.cut && sh.dur - T.time < fd) f = Math.max(f, 1 - (sh.dur - T.time) / fd);
  $('fade').style.opacity = f;
  if (k >= 1) nextShot();
}

// ---------------------------------------------------------------- picking / inspection
const mouse = { x: 0, y: 0, on: false, ever: false }, ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const hoverLineMat = new LineMaterial({ color: 0xffffff, linewidth: 3.2, vertexColors: true, depthTest: false, transparent: true, opacity: 0.95 });
hoverLineMat.resolution.set(window.innerWidth, window.innerHeight);
const hoverLines = new Line2(new LineGeometry(), hoverLineMat); hoverLines.visible = false; hoverLines.renderOrder = 30; hoverLines.frustumCulled = false; scene.add(hoverLines);
const hoverSegs = [];
function setHoverSegments(segs) {         // segs: [[p0, p1, [r,g,b]], ...] drawn as separate fat lines
  while (hoverSegs.length < segs.length) { const l = new Line2(new LineGeometry(), hoverLineMat); l.renderOrder = 30; l.frustumCulled = false; scene.add(l); hoverSegs.push(l); }
  hoverSegs.forEach((l, i) => {
    if (i >= segs.length) { l.visible = false; return; }
    const [a, b, c] = segs[i]; const pts = Array.isArray(a) ? a : [a.x, a.y, a.z, b.x, b.y, b.z];
    const cols = []; for (let k = 0; k < pts.length / 3; k++) cols.push(c[0], c[1], c[2]);
    l.geometry.dispose(); l.geometry = new LineGeometry(); l.geometry.setPositions(pts); l.geometry.setColors(cols); l.visible = true;
  });
}
const INFO = {
  hyperboloid: ['Hyperboloid of one sheet', 'A doubly ruled surface: two families of straight lines (gold, cyan) cross at every point. Gaudí used its open collar to pour daylight through the vault and through the walls.'],
  junction: ['Curved junction between hyperboloids', 'Neighbouring hyperboloids are blended along their intersection so the vault flows without ribs; Gaudí joined them with hyperbolic-paraboloid pieces that share the same straight generators.'],
  column: ['Double-twist column', 'A star polygon is twisted clockwise and anticlockwise at once; the shaft is the intersection of both helicoidal prisms. Its ridges double (n → 2n → 4n…) while each stage is half as tall, ending in a circle.'],
  knot: ['Ellipsoid knot', 'The capital is replaced by an ellipsoid node (holding lamps) from which the trunk divides into inclined branches.'],
  branch: ['Inclined branch', 'Branches lean along the line of thrust from the vault, so the tree carries the roof without flying buttresses.'],
  helicoid: ['Helicoid', 'Generated by a straight horizontal line that rotates about a vertical axis while rising at constant speed — the soffit of the spiral stairs.'],
  glass: ['Stained glass', 'Colour programme by Joan Vila-Grau: cool blues and greens toward the sunrise (Nativity), warm reds and oranges toward the sunset (Passion).'],
  wopen: ['Hyperboloid window opening', 'Each window is cut by an elliptical hyperboloid whose flaring throat gathers and spreads the light; the straight generators are visible in the reveal.'],
  wall: ['Wall', 'Load-bearing only in part: the tree structure inside carries the vaults.'],
  floor: ['Nave floor', 'Polished stone reflecting the glass; the 7.5 m module of the plan is marked by the column grid.'],
  paraboloid: ['Parabolic tower', 'Towers follow a slender parabolic profile; perforated by spiralling louvres that let bells sound out.'],
  hypar: ['Hyperbolic paraboloid', 'A saddle generated by two families of straight lines; used for roofs, junctions and the sacristy domes.'],
  facade: ['Façade', ''], ground: ['Plaza', ''], star: ['Star of the Tower of Mary', 'A twelve-pointed stellated dodecahedron, 7.5 m across, lit at night.'], cross: ['Cross of the Tower of Jesus', 'A four-armed cross 17 m tall crowning the basilica at 172.5 m.'],
};
function describe(desc, p) {
  if (!desc) return null;
  let key = desc.kind, name = desc.label, extra = '';
  if (desc.kind === 'hyperboloid' && desc.f) {
    const o = interior.funnelAt(p.x, p.z);
    if (o && o.junction && p.y < desc.f.y0 - 0.2) { key = 'junction'; name = 'Curved junction between hyperboloids'; }
    else extra = ` Collar radius ${desc.f.a.toFixed(2)} m at ${desc.f.y0.toFixed(1)} m.`;
  } else if (desc.kind === 'wall' && desc.wall) {
    const w = desc.wall, u = (p.x - w.o[0]) * w.ex[0] + (p.z - w.o[2]) * w.ex[2], v = p.y;
    for (const q of w.windows || []) { const d = Math.hypot((u - q.u) / (q.rx + 0.45), (v - q.v) / (q.ry + 0.45)), d0 = Math.hypot((u - q.u) / q.rx, (v - q.v) / q.ry);
      if (d0 < 1) { key = 'glass'; name = 'Stained glass — ' + (w.group === 0 ? 'cool sunrise palette (Nativity side)' : w.group === 1 ? 'warm sunset palette (Passion side)' : w.group === 2 ? 'Glory façade palette' : 'apse palette'); break; }
      if (d < 1) { key = 'wopen'; name = 'Hyperboloid window opening'; break; } }
  } else if (desc.kind === 'column') {
    const c = desc.c, s = clamp(p.y / c.H, 0, 1), prof = interior.profiles[c.n], pts = prof.points(s);
    extra = ` Height ${p.y.toFixed(1)} m of ${c.H} m: ${isFinite(pts) ? pts + ' ridges' : 'circular section'}.`;
  } else if (desc.info) extra = ' ' + desc.info;
  const I = INFO[key] || [name, ''];
  return { key, name: name || I[0], text: (I[1] || '') + extra, desc, p };
}
function pickNow() {
  const centre = !mouse.ever;                 // until a cursor appears, inspect whatever is at the centre of the view
  if ((!mouse.on && !centre) || ctl.drag) return null;
  const mesh = S.inside ? pickInt : pickExt, ids = S.inside ? pickIdsInt : pickIdsExt, list = S.inside ? (interior && interior.surfaces) : (exterior && exterior.surfaces);
  if (!mesh || !list) return null;
  const r = canvas.getBoundingClientRect(); if (centre) ndc.set(0, 0.04); else ndc.set(((mouse.x - r.left) / r.width) * 2 - 1, -((mouse.y - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObject(mesh, false);
  if (S.inside) {
    // the coarse proxies leave slivers between vault cells: march the ray against the exact vault height field
    const o = ray.ray.origin, d = ray.ray.direction, lim = hits.length ? hits[0].distance : 130;
    if (d.y > 0.02) for (let t = 0.5; t < lim; t += 0.4) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (zoneAt(x, z) < 0) break;
      if (y > 26 && y > interior.vaultAt(x, z)) { const f = interior.funnelAt(x, z); if (f && f.f) return describe({ kind: 'hyperboloid', label: f.f.kind === 'G' ? 'Apse vault — great hyperboloid' : 'Hyperboloid vault', f: f.f }, new THREE.Vector3(x, y, z)); break; }
    }
  }
  if (!hits.length) return null;
  const h = hits[0]; return describe(list[ids[h.faceIndex]], h.point);
}
function showSurface(s) {
  $('infok').textContent = mouse.ever ? 'Surface under cursor' : 'Surface at view centre';
  if (!s || !mouse.ever) { $('tip').style.display = 'none'; return; }
  const tip = $('tip'); tip.textContent = s.name; tip.style.display = 'block'; tip.style.left = Math.min(window.innerWidth - 260, mouse.x + 14) + 'px'; tip.style.top = (mouse.y + 16) + 'px';
}
function updateInspector() {
  const s = S.pinned || S.hover;
  $('surfName').textContent = s ? s.name + (S.pinned ? '  📌' : '') : '—';
  $('surfText').textContent = s ? s.text : 'Hover any surface to identify its geometry; click to pin it and see its generating lines.';
  $('info').classList.toggle('compact', !s || ['facade', 'wall', 'floor', 'ground', 'branch'].includes(s.key));
  const segs = []; let sec = 0;
  if (s && S.inside) {
    if (s.key === 'hyperboloid') { const R = funnelRulings(s.desc.f, s.p.x, s.p.z); segs.push([R[0][0], R[0][1], [1, 0.8, 0.2]], [R[1][0], R[1][1], [0.2, 0.9, 1]]); }
    else if (s.key === 'column') { const c = s.desc.c; let y = s.p.y; if (S.pinned) y = labValue() * c.H; U.uSection.value.set(c.x, c.z, y, 1); sec = 1; }
    else if (s.key === 'helicoid') { const st = s.desc.st, a = (s.p.y / st.rise) * TAU / st.perTurn * st.dirSign; segs.push([new THREE.Vector3(st.cx, s.p.y, st.cz), new THREE.Vector3(st.cx + st.r1 * Math.cos(a), s.p.y, st.cz + st.r1 * Math.sin(a)), [1, 0.8, 0.2]], [new THREE.Vector3(st.cx, 0, st.cz), new THREE.Vector3(st.cx, st.yTop, st.cz), [0.2, 0.9, 1]]); }
  } else if (s && !S.inside && s.desc && s.desc.lines) { for (const L of s.desc.lines(s.p)) segs.push(L); }
  if (!sec) U.uSection.value.w = 0;
  setHoverSegments(segs);
  if (s && s.key === 'column') s.pinnedS = S.pinned ? undefined : clamp(s.p.y / s.desc.c.H, 0, 1);
  lab.set(s, interior);
}
const labValue = () => parseFloat($('labs').value);
function onClick(e) { const s = pickNow(); S.pinned = s && (!S.pinned || S.pinned.desc !== s.desc || true) ? s : null; if (s && s.key === 'column') { $('labs').value = clamp(s.p.y / s.desc.c.H, 0, 1); } updateInspector(); }

// ---------------------------------------------------------------- main loop
let last = performance.now(), fpsAcc = 0, fpsN = 0, slowT = 0;
const PROF = window.__SF_PROF__ = { render: [], pre: [], bake: 0 };
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4();
function frame(now) {
  requestAnimationFrame(frame); const now0 = performance.now();
  const rdt = (now - last) / 1000, dt = Math.min(0.1, rdt); last = now; S.frame++; S.t = (now - T0) / 1000;
  if (S.loaded) {
    if (S.tour.active) stepTour(dt); else if (ctl.anim) stepAnim(dt); else stepCtl(dt);
    if (S.playing && !S.tour.active) setHour(S.hour + dt * 0.55);
    if (S.tour.done && !S.tour.active && !S.userTook && S.t - (S.tourEndT || 0) > 32) startTour();
    const inside = !!interior && S.interiorReady && isInside(camera.position);
    if (inside !== S.inside) { S.inside = inside; gInt.visible = inside; gExt.visible = !inside; if (skyMesh) skyMesh.visible = !inside; }
    camera.near = inside ? 0.15 : 1.0; camera.far = inside ? 400 : 7000; const fov = inside ? 68 : 50; if (camera.fov !== fov) camera.fov = fov; camera.updateProjectionMatrix();
    updateLight(S.hour);
    if (inside && bake.chunks.length) {
      camera.updateMatrixWorld(); _fr.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      let need = false; for (const ch of bake.chunks) { ch.mesh.__inView = _fr.intersectsSphere(ch.mesh.geometry.boundingSphere); if (ch.mesh.__inView && Math.abs((ch.hour ?? -99) - S.hour) > 0.012) need = true; }
      if (need) { const tb = performance.now(); bakeLight(false); PROF.bake = Math.round(performance.now() - tb); }
    }
    U.uTime.value = S.t; U.uRulings.value += ((S.rulings ? 1 : 0) - U.uRulings.value) * Math.min(1, dt * 6); U.uStatus.value += ((S.status ? 1 : 0) - U.uStatus.value) * Math.min(1, dt * 5);
    for (const m of mixers) m.update(dt);
    for (const v of visitors) if (v.walk) { const ph = S.t * 0.11 + v.phase, r = 5.5; v.obj.position.x = v.x0 + Math.sin(ph) * r; v.obj.position.z = v.z0 + Math.cos(ph) * r * 0.6; v.obj.rotation.y = Math.atan2(Math.cos(ph) * r, -Math.sin(ph) * r * 0.6); }
    if (S.frame % 3 === 0) { const h = pickNow(); S.hover = h; showSurface(h); if (!S.pinned || h) updateInspector(); }
    if (S.frame % 2 === 0) { lab.draw(S.t, labValue()); if ($('labk').textContent !== lab.label) $('labk').textContent = lab.label; if ($('labv').textContent !== lab.value) $('labv').textContent = lab.value; }
    if (capTimer > 0) { capTimer -= dt; if (capTimer <= 0) $('caption').style.opacity = 0; }
    const tr0 = performance.now(); renderer.render(scene, camera); const tr1 = performance.now(); PROF.render.push(Math.round(tr1 - tr0)); PROF.pre.push(Math.round(tr0 - now0)); if (PROF.render.length > 40) { PROF.render.shift(); PROF.pre.shift(); }
    // adaptive resolution for software rasterisers
    fpsAcc += rdt; fpsN++;
    if (fpsAcc > 1.5) { S.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; if (soft && !window.__SF_FIXPR__) { let pr = S.pixelRatio; if (S.fps < 12 && pr > 0.7) pr = Math.max(0.7, pr - 0.1); else if (S.fps > 24 && pr < 1) pr = Math.min(1, pr + 0.1); if (pr !== S.pixelRatio) { S.pixelRatio = pr; renderer.setPixelRatio(pr); renderer.setSize(window.innerWidth, window.innerHeight, false); } } }
  }
  const cur = S.hover || S.pinned;
  window.__SCENE_STATE__ = {
    frame: S.frame, t: S.t,
    basilica: { view: S.view, hourOfDay: S.hour, tallestTowerM: exterior ? exterior.tallestTowerM : 172.5, surfaceUnderCursor: S.hover ? S.hover.name : null },
    loaded: S.loaded, interiorReady: !!S.interiorReady, inside: S.inside, fps: S.fps, pixelRatio: S.pixelRatio,
    tour: { active: S.tour.active, shot: S.tour.shot, done: S.tour.done }, rulings: S.rulings, structure: S.structure, buildStatus: S.status,
    pinnedSurface: S.pinned ? S.pinned.name : null, sunElevationDeg: sun.el / DEG, reconstruction: 'planned complete state (18 towers); Glory facade and its four towers not yet built',
    towers: exterior ? exterior.towerSummary : null, camera: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
  };
}
setHour(S.hour); highlightView();
requestAnimationFrame(frame);
build().then(() => { if (!S.userTook && !/[?&]notour/.test(location.search)) startTour(); }).catch(e => { console.error(e); $('loadmsg').textContent = 'error: ' + e.message; });
const qs = new URLSearchParams(location.search);
if (qs.get('view')) { const iv = setInterval(() => { if (S.interiorReady) { clearInterval(iv); goView(qs.get('view'), 0.1); if (qs.get('hour')) setHour(parseFloat(qs.get('hour'))); } }, 200); }
window.__SF__ = { S, ctl, camera, gInt, gExt, renderer, scene, M, goView, setHour, startTour, stopTour, setRulings, U, VIEWS, get interior() { return interior; }, get exterior() { return exterior; } };
