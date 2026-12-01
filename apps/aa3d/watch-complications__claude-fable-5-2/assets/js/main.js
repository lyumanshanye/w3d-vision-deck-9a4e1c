import * as THREE from 'three';
import { makeTextures, makeMaterials, M, root, parts, byId, spinners, Z, BPH, RESERVE_MAX_H, MAX_TURNS, TAU, D2R } from './core.js';
import { merge as mergeGeos } from './geom.js';
import { buildBase, R, POS } from './movement.js';
import { buildCasing, DIAL } from './casing.js';
import { buildComplications } from './complications.js';
import * as SIM from './sim.js';

const S = SIM.S;
const $ = (id) => document.getElementById(id);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

// ------------------------------------------------------------------ renderer / scene
const canvas = $('c');
let soft = false;
try { const pc = document.createElement('canvas'); const gl = pc.getContext('webgl2') || pc.getContext('webgl'); const ext = gl && gl.getExtension('WEBGL_debug_renderer_info'); const rn = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ''; soft = /swiftshader|llvmpipe|software/i.test(rn); } catch (e) { }
if (/[?&]pbr=1/.test(location.search)) soft = false;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !soft || /[?&]aa=1/.test(location.search), alpha: false, powerPreference: 'high-performance' });
let pixelRatio = soft ? 1 : Math.min(window.devicePixelRatio || 1, 2);
renderer.setPixelRatio(pixelRatio); renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.8;
const scene = new THREE.Scene();
{ const c = document.createElement('canvas'); c.width = 512; c.height = 288; const g = c.getContext('2d'); const gr = g.createRadialGradient(256, 118, 10, 256, 130, 330); gr.addColorStop(0, '#333a4c'); gr.addColorStop(0.5, '#171b25'); gr.addColorStop(1, '#07080c'); g.fillStyle = gr; g.fillRect(0, 0, 512, 288); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t; }
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 2, 2500);
const key = new THREE.DirectionalLight(0xfff1dc, 1.5); key.position.set(-60, 120, 140); scene.add(key);
const hemi = new THREE.HemisphereLight(0xdfe6ff, 0x3a2c22, 0.55); scene.add(hemi);
scene.add(root);

// post-process anti-aliasing (FXAA) when the context has no MSAA
let composer = null, fxaaPass = null;
async function setupFXAA() {
  const [{ EffectComposer }, { RenderPass }, { ShaderPass }, { OutputPass }, { FXAAShader }] = await Promise.all([import('three/addons/postprocessing/EffectComposer.js'), import('three/addons/postprocessing/RenderPass.js'), import('three/addons/postprocessing/ShaderPass.js'), import('three/addons/postprocessing/OutputPass.js'), import('three/addons/shaders/FXAAShader.js')]);
  composer = new EffectComposer(renderer); composer.addPass(new RenderPass(scene, camera)); composer.addPass(new OutputPass());
  fxaaPass = new ShaderPass(FXAAShader); composer.addPass(fxaaPass); sizeComposer();
}
function sizeComposer() { if (!composer) return; composer.setPixelRatio(pixelRatio); composer.setSize(innerWidth, innerHeight); fxaaPass.material.uniforms['resolution'].value.set(1 / (innerWidth * pixelRatio), 1 / (innerHeight * pixelRatio)); }
const loadTxt = $('loadtxt');
const texLoader = new THREE.TextureLoader();
async function loadTex(url, srgb = true) { try { const t = await texLoader.loadAsync(url); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; } catch (e) { return null; } }

// Fewer draw calls: inside each part, static meshes that share a material are merged into one.
function mergeStatic() {
  root.updateMatrixWorld(true);
  const animated = new Set(spinners.map(s => s.obj));
  [R.pushStart, R.pushReset, R.pushGmt, R.gongs[0].children[0], R.gongs[1].children[0]].forEach(o => animated.add(o));
  const dyn = new Set([R.mainspringGeo, R.hairGeo]);
  const inv = new THREE.Matrix4(), rel = new THREE.Matrix4();
  let saved = 0;
  for (const p of parts) {
    const groups = new Map();
    const walk = (o) => { if (o !== p.obj && animated.has(o)) return; if (o.isMesh && !dyn.has(o.geometry) && o.matrixWorld.determinant() > 0 && !Array.isArray(o.material)) { const k = o.material.uuid + '|' + o.renderOrder; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(o); } for (const c of o.children.slice()) walk(c); };
    walk(p.obj);
    inv.copy(p.obj.matrixWorld).invert();
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      try {
        const geos = list.map(o => { const g = o.geometry.clone(); rel.multiplyMatrices(inv, o.matrixWorld); g.applyMatrix4(rel); return g; });
        const mg = mergeGeos(geos); geos.forEach(g => g.dispose());
        if (!mg) continue;
        const mesh = new THREE.Mesh(mg, list[0].material); mesh.userData.part = p; mesh.userData.baseMat = list[0].userData.baseMat || list[0].material; mesh.renderOrder = list[0].renderOrder;
        for (const o of list) o.parent.remove(o);
        p.obj.add(mesh); saved += list.length - 1;
      } catch (e) { /* leave this group unmerged */ }
    }
  }
  return saved;
}

// Under software WebGL every material is baked to a matcap from the same studio HDRI (same look, a fraction of the cost).
function bakeMatcaps() {
  const size = 192, sph = new THREE.Mesh(new THREE.SphereGeometry(1.03, 64, 40));
  const bs = new THREE.Scene(); bs.environment = scene.environment; bs.environmentRotation.copy(scene.environmentRotation); bs.environmentIntensity = scene.environmentIntensity;
  bs.add(key.clone(), hemi.clone(), sph);
  const oc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10); oc.position.set(0, 0, 4);
  const done = new Map();
  const rts = bakeMatcaps.rts = new Map();
  const conv = (mat) => {
    if (mat.isMeshMatcapMaterial || !mat.isMeshStandardMaterial) return mat;
    let mm = done.get(mat.uuid); if (mm) return mm;
    const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: true });
    const bm = mat.clone(); bm.map = null; bm.transparent = false; bm.opacity = 1; bm.alphaTest = 0; bm.side = THREE.FrontSide; bm.depthWrite = true;
    if (mat.userData.key === 'crystal') { bm.color.setScalar(0.02); }
    sph.material = bm; renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(bs, oc); renderer.setRenderTarget(null); bm.dispose();
    rts.set(mat.userData.key || mat.name || mat.uuid, rt);
    mm = new THREE.MeshMatcapMaterial({ matcap: rt.texture, map: mat.map || null, transparent: mat.transparent, opacity: mat.userData.key === 'crystal' ? 0.16 : mat.opacity, alphaTest: mat.alphaTest, side: mat.side, depthWrite: mat.depthWrite });
    mm.userData = { ...mat.userData }; mm.name = mat.name; done.set(mat.uuid, mm); return mm;
  };
  root.traverse(c => { if (c.isMesh) { c.material = conv(c.material); c.userData.baseMat = c.material; } });
  R.dial.mat = conv(R.dial.mat);
}

// Pre-baked matcap atlas (rendered with this very page from the studio HDRI): instant start under software WebGL.
async function loadMatcapAtlas() {
  try {
    const meta = await (await fetch('./assets/matcaps.json')).json();
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = './assets/matcaps.png'; });
    const texs = {};
    meta.keys.forEach((k, i) => { const c = document.createElement('canvas'); c.width = c.height = meta.size; c.getContext('2d').drawImage(img, (i % meta.cols) * meta.size, Math.floor(i / meta.cols) * meta.size, meta.size, meta.size, 0, 0, meta.size, meta.size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; texs[k] = t; });
    return { texs, scale: meta.scale };
  } catch (e) { return null; }
}
function applyMatcapAtlas(atlas) {
  const done = new Map();
  const conv = (mat) => {
    if (!mat.isMeshStandardMaterial) return mat;
    let mm = done.get(mat.uuid); if (mm) return mm;
    const key = mat.userData.key, tex = atlas.texs[key]; if (!tex) return mat;
    mm = new THREE.MeshMatcapMaterial({ matcap: tex, map: mat.map || null, transparent: mat.transparent, opacity: key === 'crystal' ? 0.16 : mat.opacity, alphaTest: mat.alphaTest, side: mat.side, depthWrite: mat.depthWrite });
    mm.color.setScalar(atlas.scale); mm.userData = { ...mat.userData }; mm.name = mat.name; done.set(mat.uuid, mm); return mm;
  };
  root.traverse(c => { if (c.isMesh) { c.material = conv(c.userData.baseMat || c.material); c.userData.baseMat = c.material; } });
  R.dial.mat = conv(R.dial.mat);
}
window.__exportMatcaps = () => {
  const rts = bakeMatcaps.rts, keys = [...rts.keys()].sort(), size = 192, cols = 6, rows = Math.ceil(keys.length / cols);
  const c = document.createElement('canvas'); c.width = cols * size; c.height = rows * size; const g = c.getContext('2d');
  const buf = new Uint16Array(size * size * 4);
  keys.forEach((k, i) => {
    renderer.readRenderTargetPixels(rts.get(k), 0, 0, size, size, buf);
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const s = (y * size + x) * 4, d = ((size - 1 - y) * size + x) * 4; for (let ch = 0; ch < 3; ch++) { const lin = THREE.DataUtils.fromHalfFloat(buf[s + ch]) * 0.5; const v = Math.min(1, Math.max(0, lin)); img.data[d + ch] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); } img.data[d + 3] = 255; }
    g.putImageData(img, (i % cols) * size, Math.floor(i / cols) * size);
  });
  return { keys, size, cols, png: c.toDataURL('image/png') };
};

// ------------------------------------------------------------------ focus groups
const COMPS = [
  { id: 'perpetual-calendar', g: 'perpetual', name: 'Perpetual calendar', sub: 'day · date · month · leap', side: 'dial' },
  { id: 'moon-phase', g: 'moon', name: 'Moon phase', sub: '59-tooth wheel', side: 'dial' },
  { id: 'chronograph', g: 'chrono', name: 'Chronograph', sub: 'column wheel · clutch', side: 'movement' },
  { id: 'second-time-zone', g: 'gmt', name: 'Second time zone', sub: '24-hour hand', side: 'dial' },
  { id: 'power-reserve', g: 'reserve', name: 'Power reserve', sub: 'differential · 72 h', side: 'dial' },
  { id: 'minute-repeater', g: 'repeater', name: 'Minute repeater', sub: 'racks, snails, gongs', side: 'movement' },
  { id: 'tourbillon', g: 'tourbillon', name: 'Tourbillon', sub: 'one-minute carriage', side: 'movement' },
];
const SYSTEMS = [['power', 'Mainspring & barrel'], ['train', 'Gear train'], ['escapement', 'Escapement & balance'], ['lever', 'Lever action (x-ray)'], ['motion', 'Motion work'], ['keyless', 'Keyless works'], ['auto', 'Automatic winding'], ['frame', 'Plate & bridges'], ['jewels', 'Jewels'], ['screws', 'Screws'], ['hands', 'Hands'], ['case', 'Case & dial']];
const GROUP_NAMES = Object.fromEntries([...SYSTEMS, ...COMPS.map(c => [c.g, c.name])]);
const OVERVIEW = new Set(['barrel', 'mainspring', 'centerWheel', 'thirdWheel', 'fourthWheel', 'escapeWheel', 'palletFork', 'balance', 'hairspring', 'cageUpper', 'tourbCock', 'barrelBridge', 'trainBridge', 'ratchet', 'crownWheel', 'click', 'rotor', 'crown', 'plate', 'jewCenterU', 'scrTB0', 'columnWheel', 'chronoRunner', 'couplingYoke', 'hammer', 'gongLow', 'hammerLow', 'governor', 'autoWheel2',
  'hourHand', 'minuteHand', 'secondsHand', 'chronoHand', 'chronoMinHand', 'gmtHand', 'dateHand', 'monthHand', 'dayHand', 'prHand', 'moonWheel', 'pusherStart', 'pusherReset', 'repSlide', 'pusherGmt', 'grandLever', 'cal24', 'hourWheel', 'minuteWheel', 'cannonPinion', 'slidePinion', 'windPinion', 'setLever', 'yoke', 'repSnails', 'repHourRack', 'prCarrier', 'gmtStar', 'dateStar', 'monthCam', 'dial', 'caseBack', 'crystal']);

const ui = { focus: null, comp: null, selected: null, hover: null, labels: true, dialMode: 'open', caseOn: true, flipT: 0, flip: 0, exT: 0, ex: 0, followCage: false, dirty: true, userActive: 0 };
const cam = { az: -0.3, el: 0.1, dist: 176, tx: 0, ty: 0, tz: 0 }, goal = { ...cam };
const DEFAULT_VIEW = { az: -0.3, el: 0.1, dist: 176, tx: 0, ty: 0, tz: 0 };

// ------------------------------------------------------------------ material variants (highlighting)
const vcache = new Map();
function variant(base, kind) {
  const k = base.uuid + kind; let m = vcache.get(k); if (m) return m;
  m = base.clone(); m.userData = { ...base.userData };
  if (kind === 'dim' || kind === 'dim2') { m.transparent = true; m.opacity = kind === 'dim2' ? 0.42 : (base.userData.key === 'crystal' ? 0.05 : 0.085); m.depthWrite = false; m.color.multiplyScalar(0.6); if (m.emissive) m.emissive.setScalar(0); if (m.isMeshStandardMaterial) m.envMapIntensity = 0.4; m.alphaTest = 0; }
  else if (m.isMeshMatcapMaterial) { if (kind === 'hi') m.color.multiply(new THREE.Color(1.22, 1.04, 0.86)); else if (kind === 'sel') m.color.multiply(new THREE.Color(0.55, 1.5, 2.1)); else if (kind === 'hov') m.color.multiply(new THREE.Color(1.45, 1.4, 1.25)); }
  else if (kind === 'hi') { m.emissive = new THREE.Color(0xff8a1e); m.emissiveIntensity = 0.2; }
  else if (kind === 'sel') { m.emissive = new THREE.Color(0x29c5ff); m.emissiveIntensity = 0.75; }
  else if (kind === 'hov') { m.emissive = new THREE.Color(0xfff2c8); m.emissiveIntensity = 0.28; }
  vcache.set(k, m); return m;
}
let pickList = [];
function inFocus(p) { return !ui.focus || p.groups.includes(ui.focus); }
function partVisible(p) {
  if (!ui.caseOn && p.groups.includes('case') && p.id !== 'dial') return false;
  if (p.id === 'dial' && ui.dialMode === 'off') return false;
  if (p.id === 'strap' && ui.exT > 0.02) return false;
  return true;
}
function applyMaterials() {
  pickList = [];
  for (const p of parts) {
    const vis = partVisible(p); p.obj.visible = vis; if (!vis) continue;
    let kind = 'base';
    if (p === ui.selected) kind = 'sel'; else if (p === ui.hover) kind = 'hov';
    else if (ui.focus) kind = p.groups.includes(ui.focus) ? 'hi' : (p.id === 'dial' && ui.sideNow === 'dial' && ui.ex < 0.3 ? 'dim2' : 'dim');
    p.kind = kind;
    p.obj.traverse(c => { if (!c.isMesh) return; const b = c.userData.baseMat; if (!b) return; c.material = (kind === 'base' || b.userData.key === 'crystal' && kind !== 'dim') ? b : variant(b, kind); if (b.userData.key !== 'crystal') pickList.push(c); });
  }
  ui.dirty = false;
}

// ------------------------------------------------------------------ labels
const labLayer = $('labels'), lsvg = $('lsvg');
const labPool = [];
const v3 = new THREE.Vector3();
function labelCandidates() {
  if (!ui.labels) return ui.selected ? [ui.selected] : [];
  let list;
  const side = currentSide();
  if (ui.focus) list = parts.filter(p => p.groups.includes(ui.focus) && p.lp <= 2 && partVisible(p));
  else if (ui.ex > 0.5) list = parts.filter(p => OVERVIEW.has(p.id) && partVisible(p));
  else list = parts.filter(p => OVERVIEW.has(p.id) && partVisible(p) && (p.side === 'both' || p.side === side) && !(side === 'movement' && ui.caseOn && false));
  if (ui.focus && list.length > 30) list = list.filter(p => p.lp <= 1).concat(list.filter(p => p.lp === 2)).slice(0, 30);
  if (!ui.focus && ui.ex <= 0.5) {
    // assembled: only parts that are not buried on the far side
    if (side === 'dial') list = list.filter(p => p.groups.includes('hands') || p.groups.includes('case') || p.id === 'moonWheel' || (ui.dialMode === 'off' && p.side === 'dial'));
    else list = list.filter(p => p.side === 'movement' || p.id === 'crown' || p.id === 'repSlide' || p.id === 'caseBack');
    if (list.length > 24) list = list.slice(0, 24);
  } else if (list.length > 34) list = list.slice(0, 34);
  if (ui.selected && !list.includes(ui.selected)) list.push(ui.selected);
  return list;
}
function updateLabels() {
  const W = innerWidth, H = innerHeight;
  const cands = labelCandidates();
  if (!updateLabels.geo || updateLabels.geoT-- <= 0) { const lr = $('left').getBoundingClientRect(), rr = $('right').getBoundingClientRect(), br = $('bottom').getBoundingClientRect(); updateLabels.geo = { xL: (lr.width ? lr.right : 0) + 6, xR: (rr.width ? rr.left : W) - 6, bot: br.top - 12 }; updateLabels.geoT = 20; $('cap').style.bottom = (H - br.top + 8) + 'px'; }
  const { xL, xR, bot } = updateLabels.geo, top = 50;
  const items = [];
  for (const p of cands) {
    v3.copy(p.anchor); p.obj.localToWorld(v3); v3.project(camera);
    if (v3.z > 1) continue;
    const sx = (v3.x * 0.5 + 0.5) * W, sy = (-v3.y * 0.5 + 0.5) * H;
    if (sx < -40 || sx > W + 40 || sy < -40 || sy > H + 40) continue;
    items.push({ p, sx, sy });
  }
  let mid = (xL + xR) / 2;
  if (ui.ex > 0.5 && items.length > 6) { const xs = items.map(i => i.sx).sort((a, b) => a - b); mid = (xs[Math.floor(xs.length / 2) - 1] + xs[Math.floor(xs.length / 2)]) / 2; }
  let L = items.filter(i => i.sx < mid), Rr = items.filter(i => i.sx >= mid);
  const maxPer = Math.max(4, Math.floor((bot - top) / 17));
  const balance = (a, b) => { a.sort((u, v) => v.sx - u.sx); while (a.length > maxPer && b.length < maxPer) b.push(a.shift()); while (a.length > maxPer) a.pop(); };
  balance(L, Rr); Rr.sort((u, v) => u.sx - v.sx); while (Rr.length > maxPer && L.length < maxPer) L.push(Rr.shift()); while (Rr.length > maxPer) Rr.pop();
  const place = (arr) => {
    arr.sort((u, v) => u.sy - v.sy);
    let y = top; for (const it of arr) { it.ly = Math.max(it.sy, y); y = it.ly + 17; }
    let over = arr.length ? arr[arr.length - 1].ly - bot : 0;
    if (over > 0) { for (let i = arr.length - 1; i >= 0; i--) { const lim = (i === arr.length - 1 ? bot : arr[i + 1].ly - 17); arr[i].ly = Math.min(arr[i].ly, lim); } }
  };
  place(L); place(Rr);
  const all = L.map(i => ({ ...i, left: true })).concat(Rr.map(i => ({ ...i, left: false })));
  while (labPool.length < all.length) { const d = document.createElement('div'); d.className = 'lab'; labLayer.appendChild(d); const ln = document.createElementNS(lsvg.namespaceURI, 'polyline'); ln.setAttribute('fill', 'none'); ln.setAttribute('stroke-width', '1'); lsvg.appendChild(ln); const dot = document.createElementNS(lsvg.namespaceURI, 'circle'); dot.setAttribute('r', '2.2'); lsvg.appendChild(dot); d.addEventListener('click', () => { if (d._p) selectPart(d._p, true); }); labPool.push({ d, ln, dot, y: null }); }
  labPool.forEach((o, i) => {
    const it = all[i];
    if (!it) { o.d.style.display = 'none'; o.ln.style.display = 'none'; o.dot.style.display = 'none'; o.y = null; o.pid = null; return; }
    if (o.pid !== it.p.id) { o.pid = it.p.id; o.d.textContent = it.p.name; o.y = it.ly; o.d._p = it.p; }
    if (Math.abs(it.ly - o.y) > 10) o.y = it.ly; else o.y += (it.ly - o.y) * 0.5;
    const sel = it.p === ui.selected, x = it.left ? xL : xR;
    o.d.style.display = ''; o.d.className = 'lab' + (it.left ? '' : ' r') + (sel ? ' sel' : '');
    o.d.style.left = x + 'px'; o.d.style.top = o.y + 'px';
    if (o.wFor !== o.pid) { o.w = o.d.offsetWidth || 80; o.wFor = o.pid; } const w = o.w, ex = it.left ? x + w + 2 : x - w - 2, kx = it.left ? Math.min(ex + 14, it.sx) : Math.max(ex - 14, it.sx);
    const col = sel ? '#5fd6ff' : 'rgba(233,200,140,0.75)';
    o.ln.style.display = ''; o.ln.setAttribute('points', `${ex},${o.y} ${kx},${o.y} ${it.sx},${it.sy}`); o.ln.setAttribute('stroke', col);
    o.dot.style.display = ''; o.dot.setAttribute('cx', it.sx); o.dot.setAttribute('cy', it.sy); o.dot.setAttribute('fill', col);
  });
}

// ------------------------------------------------------------------ selection / info
function fmtRev(sec) {
  if (!isFinite(sec)) return 'fixed (never turns)';
  if (sec < 60) return `${+sec.toFixed(2)} s`; if (sec < 3600) return `${+(sec / 60).toFixed(2)} min`; if (sec < 86400) return `${+(sec / 3600).toFixed(2)} h`; return `${+(sec / 86400).toFixed(2)} days`;
}
function selectPart(p, fromList) {
  ui.selected = p === ui.selected && !fromList ? null : p; ui.dirty = true; renderInfo();
}
function renderInfo() {
  const p = ui.selected, el = $('info');
  if (!p) { const row = (a, b, c) => `<tr><td>${a}</td><td>${b}</td><td style="text-align:right">${c}</td></tr>`;
    const tC = 3600, tB = tC * Z.barrel / Z.centerPinion, t3 = tC * Z.thirdPinion / Z.center, tK = t3 * Z.cagePinion / Z.third, tE = tK * Z.escPinion / Z.fourth, bph = 3600 / tE * Z.esc * 2;
    el.innerHTML = `<table class="tt"><tr><th>Train</th><th>teeth</th><th>one turn</th></tr>${row('Barrel', Z.barrel + ' → ' + Z.centerPinion, fmtRev(tB))}${row('Centre wheel', Z.center + ' → ' + Z.thirdPinion, fmtRev(tC))}${row('Third wheel', Z.third + ' → ' + Z.cagePinion, fmtRev(t3))}${row('Carriage', Z.fourth + ' ↔ ' + Z.escPinion, fmtRev(tK))}${row('Escape wheel', Z.esc, fmtRev(tE))}${row('Beat rate', '2 × ' + Z.esc, Math.round(bph).toLocaleString('en') + ' /h')}${row('Minute wheel', Z.cannon + ' → ' + Z.minuteWheel, '3 h')}${row('Hour wheel', Z.minutePinion + ' → ' + Z.hour, '12 h')}</table><p style="color:var(--mut)">Click any part — or a name below — to identify it. Drag to orbit, wheel to zoom, right-drag to pan. Keys: F flip · E explode · L labels · Space / R chronograph · 1 2 3 speed.</p>`; return; }
  const d = p.data || {}; let rows = '';
  if (d.teeth) rows += `<tr><td>Teeth</td><td>${d.teeth}</td></tr>`;
  if (d.pinion) rows += `<tr><td>Pinion leaves</td><td>${d.pinion}</td></tr>`;
  if (d.columns) rows += `<tr><td>Columns</td><td>${d.columns}</td></tr>`;
  if (d.rev !== undefined) rows += `<tr><td>One turn in</td><td>${fmtRev(d.rev)}</td></tr>`;
  if (d.freq) rows += `<tr><td>Frequency</td><td>${d.freq} Hz · ${BPH.toLocaleString('en')} vph</td></tr>`;
  if (d.jewels) rows += `<tr><td>Jewels</td><td>${d.jewels}</td></tr>`;
  rows += `<tr><td>Fitted on</td><td>${p.side === 'both' ? 'case' : p.side + ' side'}</td></tr>`;
  el.innerHTML = `<h3>${p.name}</h3><div class="g">${p.groups.map(g => GROUP_NAMES[g] || g).join(' · ')}</div><p>${p.desc}</p><table>${rows}</table>`;
}
function renderPartList() {
  const pl = $('plist'); const list = parts.filter(p => inFocus(p));
  $('pcount').textContent = `${parts.length} parts`;
  pl.innerHTML = ''; const frag = document.createDocumentFragment();
  for (const p of list) { const d = document.createElement('div'); d.textContent = p.name; d.title = p.name; d.addEventListener('click', () => selectPart(p, true)); frag.appendChild(d); }
  pl.appendChild(frag);
}
function frameFocus() {
  if (ui.exT < 0.02) return;
  if (!ui.focus) { Object.assign(goal, { az: -0.98, el: 0.15, dist: 150 + 92 * ui.exT, tx: 0, ty: 0, tz: 0 }); return; }
  let list = parts.filter(p => p.groups.includes(ui.focus) && partVisible(p) && !p.groups.includes('hands') && !p.groups.includes('case')); if (!list.length) list = parts.filter(p => p.groups.includes(ui.focus) && partVisible(p)); if (!list.length) return;
  const pts = list.map(p => { const inCage = p.obj.parent !== root; return new THREE.Vector3(p.base.x + p.ex.x * ui.exT + (inCage ? 0 : 0), p.base.y + p.ex.y * ui.exT + (inCage ? -9 : 0), p.base.z + p.ex.z * ui.exT); });
  const c = new THREE.Vector3(); pts.forEach(q => c.add(q)); c.multiplyScalar(1 / pts.length);
  let r = 0; pts.forEach(q => { r = Math.max(r, q.distanceTo(c)); }); r += 9;
  const cf = Math.cos(ui.flipT);
  goal.tx = c.x * cf + c.z * Math.sin(ui.flipT); goal.ty = c.y; goal.tz = c.z * cf - c.x * Math.sin(ui.flipT);
  goal.dist = clamp(r / Math.tan(15 * D2R) * 0.82, 60, 300);
  goal.az = goal.tz < -2 ? -2.45 : -0.62; goal.el = 0.22;
}
function setFocus(group, compId) {
  ui.focus = group; ui.comp = compId || null; ui.dirty = true; frameFocus();
  document.querySelectorAll('#clist .btn').forEach(b => b.classList.toggle('on', b.dataset.id === ui.comp));
  document.querySelectorAll('#chips .btn').forEach(b => b.classList.toggle('on', !ui.comp && b.dataset.g === ui.focus));
  renderPartList(); renderCompPanel();
}
function selectComplication(id, opts = {}) {
  if (!id || (ui.comp === id && !opts.keep)) { setFocus(null, null); ui.followCage = false; if (ui.exT < 0.02) Object.assign(goal, { tx: 0, ty: 0, tz: 0, dist: DEFAULT_VIEW.dist }); return; }
  const c = COMPS.find(c => c.id === id); setFocus(c.g, c.id);
  if (ui.exT < 0.5 && !opts.noFlip) { setSide(c.side); const v = CVIEW[id]; if (v) focusLocal(v[0], v[1], v[2]); }
  if (id !== 'tourbillon') ui.followCage = false;
}

// ------------------------------------------------------------------ view control
function currentSide() { const d = Math.sin(cam.az) * Math.cos(cam.el) * Math.sin(ui.flip) + Math.cos(cam.az) * Math.cos(cam.el) * Math.cos(ui.flip); return d >= 0 ? 'dial' : 'movement'; }
function setSide(side) {
  ui.flipT = side === 'dial' ? 0 : Math.PI;
  let a = ((goal.az + Math.PI) % TAU + TAU) % TAU - Math.PI; cam.az += a - goal.az; goal.az = a;
  if (Math.abs(goal.az) > 1.25) goal.az = -0.3 * Math.sign(goal.az || 1) * -1;
  $('bDial').classList.toggle('on', side === 'dial'); $('bMove').classList.toggle('on', side !== 'dial');
}
function setExplode(v, fromSlider) {
  const was = ui.exT; ui.exT = clamp(v, 0, 1);
  if ((was > 0.02) !== (ui.exT > 0.02)) ui.dirty = true;
  $('bExp').classList.toggle('on', ui.exT > 0.02); $('bExp').textContent = ui.exT > 0.02 ? 'Assemble' : 'Explode';
  if (!fromSlider) $('rExp').value = ui.exT;
  if (was <= 0.02 && ui.exT > 0.02) Object.assign(goal, { az: -0.98, el: 0.15, dist: 150 + 92 * ui.exT, tx: 0, ty: 0, tz: 0 });
  else if (ui.exT > 0.02 && fromSlider) goal.dist = Math.max(goal.dist, 150 + 92 * ui.exT);
  if (was > 0.02 && ui.exT <= 0.02) Object.assign(goal, DEFAULT_VIEW);
}
const CVIEW = { 'perpetual-calendar': [0, 0, 112], 'moon-phase': [7, 0, 74], 'chronograph': [2, 2, 108], 'second-time-zone': [0, 0, 118], 'power-reserve': [6, 6, 76], 'minute-repeater': [-3, -1, 112], 'tourbillon': [0, -9, 58] };
function focusLocal(x, y, dist) { const c = Math.cos(ui.flipT); goal.tx = x * c; goal.ty = y; goal.tz = 0; goal.dist = dist; goal.el = 0.12; goal.az = 0.14 * (c > 0 ? -1 : 1); }
function focusOn(localPt, dist) { v3.set(...localPt); root.localToWorld(v3); goal.tx = v3.x; goal.ty = v3.y; goal.tz = v3.z; if (dist) goal.dist = dist; }
function setSpeed(sp) { S.speed = sp; document.querySelectorAll('[data-sp]').forEach(b => b.classList.toggle('on', Math.abs(parseFloat(b.dataset.sp) - sp) < 1e-6)); }

// ------------------------------------------------------------------ audio (only after a user gesture)
let actx = null;
function strike(note) {
  if (!actx) return; const t = actx.currentTime + 0.01, f0 = note === 'low' ? 1046.5 : 1396.9;
  const out = actx.createGain(); out.gain.value = 0.22; out.connect(actx.destination);
  [[1, 1, 2.2], [2.76, 0.42, 1.3], [5.4, 0.22, 0.7], [8.93, 0.1, 0.35]].forEach(([m, a, d]) => { const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = f0 * m; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(a, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.05); });
}
function chime(userGesture) {
  if (userGesture) { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) { actx = null; } }
  return SIM.repeaterStart(strike);
}

// ------------------------------------------------------------------ complication panels
const PANELS = {
  'perpetual-calendar': { text: 'Once a day the 24-hour finger rocks the grand lever. Its feeler reads the 48-month cam, so the date jumps straight from the 28th, 29th or 30th to the 1st — no correction until 2100.', buttons: [['+1 day', () => lapse(24, 5)], ['28 Feb → 1 Mar', () => monthEnd(2026, 1, 28)], ['Leap year: 28 → 29 Feb', () => monthEnd(2028, 1, 28)], ['Leap year: 29 Feb → 1 Mar', () => monthEnd(2028, 1, 29)], ['30 Apr → 1 May', () => monthEnd(2026, 3, 30)], ['31 Dec → 1 Jan', () => monthEnd(2026, 11, 31)]],
    ro: () => { const c = S.cal; const n = SIM.stepsTonight(); return `${SIM.DAY_NAMES[c.dayIdx]} ${c.dateIdx + 1} ${SIM.MONTH_NAMES[c.month48 % 12]} ${c.year}<br><i>48-month cam: step ${c.month48 + 1}/48 · ${Math.floor(c.month48 / 12) === 3 ? 'leap year' : 'year ' + (Math.floor(c.month48 / 12) + 1) + ' of 4'} · ${SIM.monthLen(c.month48)} days<br>Tonight the date star advances ${n} tooth${n > 1 ? 'teeth'.slice(5) + 'eth' : ''}</i>`.replace('1 tootheth', '1 tooth').replace(/(\d) tootheth/, '$1 teeth'); } },
  'moon-phase': { text: 'A 59-tooth wheel, pushed one tooth per day by the grand lever, carries two moons past the aperture: 29½ days per lunation.', buttons: [['+1 day (corrector)', () => { S.cal.moonIdx = (S.cal.moonIdx + 1) % 59; S.cal.corr = 1; }], ['Run one lunation (29½ d)', () => lapse(29.5 * 24, 9)], ['Set to today’s moon', () => { S.cal.moonIdx = Math.round(SIM.moonAge(new Date())) % 59; }]],
    ro: () => { const a = (S.cal.moonIdx % 29.5); const nm = a < 1.5 ? 'New moon' : a < 6.4 ? 'Waxing crescent' : a < 8.4 ? 'First quarter' : a < 13.8 ? 'Waxing gibbous' : a < 15.8 ? 'Full moon' : a < 21.1 ? 'Waning gibbous' : a < 23.1 ? 'Last quarter' : a < 28 ? 'Waning crescent' : 'New moon'; return `${nm}<br><i>moon age ${a.toFixed(1)} d · wheel tooth ${S.cal.moonIdx + 1}/59</i>`; } },
  'chronograph': { text: 'Column-wheel chronograph with horizontal clutch. Start drops the yoke so the coupling wheel meshes with the runner; stop lifts it and applies the brake; reset lets the hammer fall on the heart cams.', buttons: [['Start / Stop', () => SIM.chronoStartStop()], ['Reset', () => { if (!SIM.chronoReset()) flash('Reset is blocked by a column while the chronograph runs — stop it first.'); }]],
    ro: () => { const c = S.chrono, t = c.t; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(3).padStart(6, '0')} <i>${c.running ? 'running' : c.hammerDown ? 'at zero' : 'stopped'}</i><br><i>column wheel step ${c.colIdx % 16 + 1}/16 · clutch ${c.running ? 'engaged' : 'open'} · brake ${!c.running && !c.hammerDown ? 'on' : 'off'}</i>`; } },
  'second-time-zone': { text: 'A 24-hour wheel geared 2 : 1 from the hour wheel drives the arrow hand through a 24-point star. Each press of the corrector moves the star one tooth: +1 hour.', buttons: [['+1 hour', () => { S.gmt.offset++; S.gmt.press = 1; }], ['Same as local time', () => { S.gmt.offset = Math.round(S.gmt.offset / 24) * 24; S.gmt.press = 1; }]],
    ro: () => { const off = ((S.gmt.offset % 24) + 24) % 24; const t = ((S.Hs + off * 3600) % 86400 + 86400) % 86400; const p = (n) => String(Math.floor(n)).padStart(2, '0'); return `Local ${SIM.timeString().slice(0, 5)} · zone ${p(t / 3600)}:${p(t % 3600 / 60)}<br><i>offset +${off} h · ${t >= 21600 && t < 64800 ? 'day' : 'night'} on the 24-hour ring</i>`; } },
  'power-reserve': { text: 'A differential subtracts the turns the barrel has run from the turns wound in by crown or rotor. What remains — the turns of mainspring still coiled — moves the hand.', buttons: [['Wind (hold)', null, 'wind'], ['Let down (hold)', null, 'down'], ['Run 12 h', () => lapse(12, 5)]],
    ro: () => `${(S.wound * 8).toFixed(1)} h <i>of ${RESERVE_MAX_H} h</i><br><i>${S.wound.toFixed(2)} of ${MAX_TURNS} turns · balance amplitude ${Math.round(S.amp / D2R)}°${S.wound <= 0 ? ' · stopped' : ''}</i>` },
  'minute-repeater': { text: 'Slide to chime: racks fall on the hour, quarter and minute snails to read the time, then a governor-regulated train strikes hours (low), quarters (high-low) and minutes (high) on two gongs.', buttons: [['Chime the time', () => chime(true)], ['Set 12:59 & chime', () => { SIM.setTimeOfDay(12, 59); chime(true); }], ['Set 1:00 & chime', () => { SIM.setTimeOfDay(1, 0); chime(true); }]],
    ro: () => { const r = S.rep, c = r.active ? r : SIM.repeaterRead(); return `${c.h} hour${c.h > 1 ? 's' : ''} · ${c.q} quarter${c.q === 1 ? '' : 's'} · ${c.m} minute${c.m === 1 ? '' : 's'}<br><i>${r.active ? `striking ${r.struck}/${r.total}` : `read from the snails — ${c.h + 2 * c.q + c.m} hammer blows`}</i>`; } },
  'tourbillon': { text: 'Balance, fork and escape wheel ride in a carriage that turns once a minute around the fixed fourth wheel, averaging out the pull of gravity in vertical positions.', buttons: [['Follow the carriage', () => { ui.followCage = !ui.followCage; if (ui.followCage) { setSide('movement'); focusOn([0, -9, -3], 46); } else Object.assign(goal, DEFAULT_VIEW); }, 'follow'], ['Stop seconds', () => togglePull(), 'hack'], ['1/100 speed', () => setSpeed(S.speed === 0.01 ? 1 : 0.01)]],
    ro: () => { const a = ((S.tau % 60) + 60) % 60 * 6; return `carriage ${a.toFixed(1)}° · 1 turn / 60 s<br><i>escape wheel: 12 turns/min in the carriage, 13 seen from outside · beat ${S.beatsQ % 2 ? 'exit' : 'entry'} pallet</i>`; } },
};
let roFn = null;
function renderCompPanel() {
  const el = $('cpanel'); roFn = null;
  if (!ui.comp) { el.innerHTML = `<p style="color:var(--mut)">All seven complications run at once from the same going train. Choose one to highlight its mechanism and operate it.</p>`; return; }
  const c = COMPS.find(c => c.id === ui.comp), pd = PANELS[ui.comp];
  el.innerHTML = `<h3>${c.name}</h3><p>${pd.text}</p><div class="ro" id="ro"></div><div class="row" id="cbtn"></div>`;
  const row = $('cbtn');
  for (const [label, fn, kind] of pd.buttons) {
    const b = document.createElement('button'); b.className = 'btn'; b.textContent = label; if (kind) b.dataset.kind = kind;
    if (kind === 'wind' || kind === 'down') { const on = (e) => { e.preventDefault(); if (kind === 'wind') S.windHold = 1; else S.letDown = 1; b.classList.add('on'); }, off = () => { if (kind === 'wind') S.windHold = 0; else S.letDown = 0; b.classList.remove('on'); }; b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('click', () => { if (kind === 'wind') { S.windHold = 1; setTimeout(() => { if (!b.matches(':active')) S.windHold = 0; }, 900); } else { S.letDown = 1; setTimeout(() => { if (!b.matches(':active')) S.letDown = 0; }, 900); } }); }
    else b.addEventListener('click', fn);
    row.appendChild(b);
  }
  roFn = pd.ro;
}
function lapse(hours, seconds, done) { S.lapse = { rate: hours * 3600 / seconds, remaining: hours * 3600, done }; }
function monthEnd(y, m, d) {
  SIM.setCalendar(y, m, d); SIM.setTimeOfDay(20, 40);
  flash(`Calendar set to ${d} ${SIM.MONTH_NAMES[m]} ${y}, 20:40 — running through midnight in time-lapse…`);
  lapse(4.5, 9);
}
let flashT = 0;
function flash(msg, dur = 5) { const c = $('cap'); c.textContent = msg; c.classList.add('show'); flashT = dur; }
function togglePull() { S.crownPulled = !S.crownPulled; $('bPull').classList.toggle('on', S.crownPulled); $('bPull').textContent = S.crownPulled ? 'Push' : 'Pull'; $('setBtns').classList.toggle('hide', !S.crownPulled); }

// ------------------------------------------------------------------ tour
const tour = { active: false, t: 0, i: 0, step: '' };
const TOUR = [
  [0.0, 'Dial side: time, perpetual calendar, moon, chronograph, second time zone and power reserve — one calibre.', () => { setExplode(0); setSide('dial'); Object.assign(goal, DEFAULT_VIEW); setFocus(null, null); setSpeed(1); tour.step = 'dial'; }],
  [3.6, 'Turning the watch over, from dial to movement…', () => { setSide('movement'); goal.az = 0.28; tour.step = 'flip'; }],
  [7.2, 'Barrel, gear train and winding works under Geneva-striped bridges; the tourbillon at six o’clock.', () => { goal.az = 0.12; goal.dist = 140; tour.step = 'movement'; }],
  [10.6, 'Closing in on the escapement, and slowing the movement down…', () => { setFocus('escapement', null); focusOn([0, -9, -3], 37); goal.az = 0.1; goal.el = 0.16; setSpeed(0.1); tour.step = 'escapement'; }],
  [13.4, 'At 1/100 speed, with the balance made transparent: the impulse jewel unlocks the fork, the escape wheel advances one step of 9° and locks again.', () => { tour.wait100 = true; setFocus('lever', null); root.updateMatrixWorld(true); v3.set(POS.E[0] * 0.55, POS.E[1] * 0.55, -2.6); R.cage.localToWorld(v3); goal.tx = v3.x; goal.ty = v3.y; goal.tz = v3.z; goal.dist = 24; }],
  [22.0, 'Back to real time: 28,800 beats per hour, eight steps of the seconds hand every second.', () => { tour.wait100 = false; setSpeed(1); setFocus(null, null); Object.assign(goal, { ...DEFAULT_VIEW, az: 0.15, dist: 132 }); tour.step = 'realtime'; }],
  [24.6, 'One complication: the chronograph. Its column wheel, clutch, brake and hammer are highlighted.', () => { selectComplication('chronograph', { keep: true }); tour.step = 'chronograph'; }],
  [27.2, 'Start: the yoke drops into the column wheel and the coupling wheel drives the runner.', () => { if (!S.chrono.running) SIM.chronoStartStop(); }],
  [32.4, 'Stop: a column lifts the yoke; the brake holds the runner.', () => { if (S.chrono.running) SIM.chronoStartStop(); }],
  [34.6, 'Reset: the hammer falls on the heart cams — both hands fly back to zero.', () => { SIM.chronoReset(); }],
  [37.4, 'Now it is yours: choose a complication, explode the calibre, wind it, or click any part.', () => { tour.step = 'done'; }],
  [41.5, '', () => { endTour(); }],
];
function startTour() { tour.active = true; tour.t = 0; tour.i = 0; tour.wait100 = false; $('tourbar').style.display = 'flex'; if (S.chrono.running) SIM.chronoStartStop(); SIM.chronoReset(); if (S.crownPulled) togglePull(); S.lapse = null; ui.followCage = false; ui.selected = null; renderInfo(); }
function endTour(user) { if (!tour.active) return; tour.active = false; tour.wait100 = false; $('tourbar').style.display = 'none'; $('cap').classList.remove('show'); if (S.speed !== 1 && user) setSpeed(1); tour.step = user ? 'skipped' : 'done'; }
function updateTour(dt) {
  if (!tour.active) return;
  tour.t += dt;
  while (tour.i < TOUR.length && tour.t >= TOUR[tour.i][0]) { const [, text, fn] = TOUR[tour.i++]; fn(); if (text) flash(text, 60); }
  if (tour.wait100 && S.speed > 0.011) { const f = S.u - Math.floor(S.u); if (f > 0.72 && f < 0.8) setSpeed(0.01); }
  $('tourprog').style.width = (100 * tour.t / TOUR[TOUR.length - 1][0]) + '%';
}
function userInput() { ui.userActive = 4; if (tour.active) endTour(true); }

// ------------------------------------------------------------------ input
const ptr = { down: false, id: null, x: 0, y: 0, moved: 0, btn: 0, pts: new Map(), pinch: 0 };
canvas.addEventListener('pointerdown', (e) => { userInput(); canvas.focus(); canvas.setPointerCapture(e.pointerId); ptr.pts.set(e.pointerId, [e.clientX, e.clientY]); ptr.down = true; ptr.x = e.clientX; ptr.y = e.clientY; ptr.moved = 0; ptr.btn = e.button; ptr.shift = e.shiftKey; if (ptr.pts.size === 2) { const a = [...ptr.pts.values()]; ptr.pinch = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); } });
canvas.addEventListener('pointermove', (e) => {
  if (ptr.pts.has(e.pointerId)) ptr.pts.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptr.down && ptr.pts.size === 2) { const a = [...ptr.pts.values()]; const d = Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]); if (ptr.pinch) goal.dist = clamp(goal.dist * ptr.pinch / d, 16, 520); ptr.pinch = d; ptr.moved = 99; return; }
  if (ptr.down) {
    const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y; ptr.x = e.clientX; ptr.y = e.clientY; ptr.moved += Math.abs(dx) + Math.abs(dy);
    if (ptr.btn === 2 || ptr.shift) { const k = goal.dist * 0.00115; const rx = Math.cos(goal.az), rz = -Math.sin(goal.az); goal.tx -= dx * k * rx; goal.tz -= dx * k * rz; goal.ty += dy * k; }
    else { goal.az -= dx * 0.0062; goal.el = clamp(goal.el + dy * 0.0062, -1.45, 1.45); }
  } else hoverAt(e.clientX, e.clientY);
});
const up = (e) => { ptr.pts.delete(e.pointerId); if (ptr.pts.size < 2) ptr.pinch = 0; if (!ptr.down) return; if (ptr.pts.size === 0) ptr.down = false; if (ptr.moved < 5 && e.type === 'pointerup') { const p = pick(e.clientX, e.clientY); if (p) selectPart(p); else if (ui.selected) { ui.selected = null; ui.dirty = true; renderInfo(); } } };
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
canvas.addEventListener('wheel', (e) => { e.preventDefault(); userInput(); goal.dist = clamp(goal.dist * Math.exp(e.deltaY * 0.0011), 16, 520); }, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('dblclick', () => { Object.assign(goal, ui.exT > 0.02 ? { az: -0.98, el: 0.15, dist: 150 + 92 * ui.exT, tx: 0, ty: 0, tz: 0 } : DEFAULT_VIEW); });
window.addEventListener('keydown', (e) => { if (e.target.tagName === 'INPUT') return; userInput(); const k = e.key.toLowerCase(); if (k === 'f') setSide(currentSide() === 'dial' ? 'movement' : 'dial'); else if (k === 'e') setExplode(ui.exT > 0.02 ? 0 : 1); else if (k === 'l') $('bLab').click(); else if (k === ' ') { e.preventDefault(); SIM.chronoStartStop(); } else if (k === 'r') SIM.chronoReset(); else if (k === '1') setSpeed(1); else if (k === '2') setSpeed(0.1); else if (k === '3') setSpeed(0.01); else if (k === 'escape') { ui.selected = null; setFocus(null, null); renderInfo(); } });
document.querySelectorAll('.panel, #top').forEach(el => el.addEventListener('pointerdown', (e) => { if (e.target.id !== 'bTour' && e.target.id !== 'bSkip') userInput(); }, true));
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(x, y) {
  ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(pickList, false); let ghost = null;
  for (const h of hits) {
    const p = h.object.userData.part; if (!p) continue;
    if (p.id === 'dial' && h.uv && h.object.geometry.type === 'CircleGeometry') {
      const x = (h.uv.x - 0.5) * 2 * DIAL.R, yy = (h.uv.y - 0.5) * 2 * DIAL.R, sd = DIAL.sub; const inD = (c, r) => Math.hypot(x - c[0], yy - c[1]) < r;
      if (inD(sd.secs, DIAL.rs - 0.5) || (inD(sd.date, 3.0) && yy > sd.date[1])) continue;
      if (ui.dialMode === 'open' && Math.hypot(x, yy) < 13.75 && !(inD(sd.chrono, DIAL.rs) || inD(sd.date, DIAL.rs) || inD(sd.month, DIAL.rs) || inD(sd.secs, DIAL.rs + 0.5) || inD(sd.day, DIAL.ra) || inD(sd.pr, DIAL.ra))) continue;
    }
    if (p.kind === 'dim' || p.kind === 'dim2') { ghost = ghost || p; continue; }
    return p;
  }
  return ghost;
}
let lastHover = 0;
function hoverAt(x, y) {
  const now = performance.now(); if (now - lastHover < (soft ? 160 : 60)) return; lastHover = now;
  const p = pick(x, y), tip = $('tip');
  if (p !== ui.hover) { ui.hover = p; ui.dirty = true; }
  if (p) { tip.style.display = 'block'; tip.textContent = p.name; tip.style.left = Math.min(innerWidth - 220, x + 14) + 'px'; tip.style.top = (y + 16) + 'px'; canvas.style.cursor = 'pointer'; } else { tip.style.display = 'none'; canvas.style.cursor = 'grab'; }
}
canvas.addEventListener('pointerleave', () => { $('tip').style.display = 'none'; if (ui.hover) { ui.hover = null; ui.dirty = true; } });

// ------------------------------------------------------------------ UI wiring
function buildUI() {
  const cl = $('clist');
  for (const c of COMPS) { const b = document.createElement('button'); b.className = 'btn'; b.dataset.id = c.id; b.innerHTML = `${c.name}`; b.title = c.sub; b.addEventListener('click', () => selectComplication(c.id)); cl.appendChild(b); }
  const chips = $('chips');
  for (const [g, name] of SYSTEMS) { const b = document.createElement('button'); b.className = 'btn'; b.dataset.g = g; b.textContent = name; b.addEventListener('click', () => { if (ui.focus === g && !ui.comp) { setFocus(null, null); if (ui.exT < 0.02 && (g === 'lever' || g === 'escapement')) Object.assign(goal, { tx: 0, ty: 0, tz: 0, dist: DEFAULT_VIEW.dist }); } else { setFocus(g, null); if (ui.exT < 0.02 && (g === 'lever' || g === 'escapement')) { setSide('movement'); root.updateMatrixWorld(true); const c = Math.cos(ui.flipT); goal.tx = 0; goal.ty = -9; goal.tz = 0; goal.dist = g === 'lever' ? 30 : 40; goal.az = 0.1; goal.el = 0.14; } } }); chips.appendChild(b); }
  $('bDial').addEventListener('click', () => setSide('dial')); $('bMove').addEventListener('click', () => setSide('movement'));
  $('bExp').addEventListener('click', () => setExplode(ui.exT > 0.02 ? 0 : 1));
  $('rExp').addEventListener('input', (e) => setExplode(parseFloat(e.target.value), true));
  document.querySelectorAll('[data-sp]').forEach(b => b.addEventListener('click', () => setSpeed(parseFloat(b.dataset.sp))));
  const bw = $('bWind'); const won = (e) => { e.preventDefault(); S.windHold = 1; bw.classList.add('on'); }, woff = () => { S.windHold = 0; bw.classList.remove('on'); };
  bw.addEventListener('pointerdown', won); bw.addEventListener('pointerup', woff); bw.addEventListener('pointerleave', woff);
  bw.addEventListener('click', () => { S.windHold = 1; setTimeout(() => { if (!bw.matches(':active')) S.windHold = 0; }, 1200); });
  $('bWear').addEventListener('click', () => { S.wearing = 6; S.rotorV += 9; });
  $('bPull').addEventListener('click', togglePull);
  document.querySelectorAll('[data-set]').forEach(b => b.addEventListener('click', () => { S.setQueue += parseFloat(b.dataset.set); }));
  $('bLab').addEventListener('click', () => { ui.labels = !ui.labels; $('bLab').classList.toggle('on', ui.labels); });
  $('bDialMode').addEventListener('click', () => { ui.dialMode = ui.dialMode === 'open' ? 'solid' : ui.dialMode === 'solid' ? 'off' : 'open'; applyDialMode(); });
  $('bCase').addEventListener('click', () => { ui.caseOn = !ui.caseOn; $('bCase').classList.toggle('on', ui.caseOn); ui.dirty = true; });
  $('bTour').addEventListener('click', () => startTour()); $('bSkip').addEventListener('click', () => { endTour(true); if (ui.focus && !ui.comp) setFocus(null, null); Object.assign(goal, { tx: 0, ty: 0, tz: 0, dist: DEFAULT_VIEW.dist, el: DEFAULT_VIEW.el }); });
  $('bSync').addEventListener('click', () => { const keep = { wound: S.wound, arbor: S.arbor }; S.setOffset = 0; S.lapse = null; SIM.initSim(new Date()); Object.assign(S, keep); flash('Hands and calendar set to the present moment.', 3); });
  renderInfo(); renderPartList(); renderCompPanel();
}
function applyDialMode() {
  const d = R.dial; $('bDialMode').textContent = 'Dial: ' + (ui.dialMode === 'off' ? 'removed' : ui.dialMode);
  d.mat.map = ui.dialMode === 'solid' ? d.texSolid : d.texOpen; d.mat.needsUpdate = true;
  for (const m of vcache.values()) if (m.userData.key === 'dial') { m.map = d.mat.map; m.needsUpdate = true; }
  ui.dirty = true;
}
function updateReadout() {
  const c = S.cal, sp = S.lapse ? `×${Math.round(S.lapse.rate)} lapse` : S.speed === 1 ? 'real time' : `1/${Math.round(1 / S.speed)} speed`;
  $('read').innerHTML = `<span><b>${SIM.timeString()}</b></span><span>${SIM.DAY_NAMES[c.dayIdx].slice(0, 3)} <b>${c.dateIdx + 1} ${SIM.MONTH_NAMES[c.month48 % 12].slice(0, 3)} ${c.year}</b></span><span><b>${BPH.toLocaleString('en')}</b> vph</span><span>reserve <b>${(S.wound * 8).toFixed(1)} h</b></span><span style="color:${S.running ? '#8fd694' : '#ff8a70'}">${S.running ? sp : (S.hack ? 'hacked' : 'run down')}</span>`;
  if (roFn) { const el = $('ro'); if (el) el.innerHTML = roFn(); }
  document.querySelectorAll('#cbtn [data-kind=follow]').forEach(b => b.classList.toggle('on', ui.followCage));
  document.querySelectorAll('#cbtn [data-kind=hack]').forEach(b => b.classList.toggle('on', S.crownPulled));
}

// ------------------------------------------------------------------ boot
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
const bootLog = []; const mark = (n) => bootLog.push([n, Math.round(performance.now() - t0)]); window.__bootLog = bootLog;
async function boot() {
  const forceBake = /[?&](bake|matcap)=1/.test(location.search);
  let atlas = null;
  if (soft && !forceBake) atlas = await loadMatcapAtlas();
  if (!atlas) {
    loadTxt.textContent = 'Loading studio light…';
    const { HDRLoader } = await import('three/addons/loaders/HDRLoader.js');
    const hdr = await new HDRLoader().loadAsync('./assets/studio_small_09_1k.hdr');
    const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(hdr).texture; hdr.dispose(); pm.dispose();
    scene.environmentRotation.y = Math.PI * 0.92; scene.environmentIntensity = 0.85;
  }
  mark('hdr+pmrem');
  loadTxt.textContent = 'Cutting wheels and bridges…';
  await new Promise(r => setTimeout(r, 20));
  makeTextures(); makeMaterials();
  const leather = await loadTex('./assets/tex/leather_color.jpg'); if (leather) leather.repeat.set(0.06, 0.06);
  mark('textures'); buildBase(); mark('base'); await nextFrame();
  loadTxt.textContent = 'Printing the dial…';
  buildCasing(leather); mark('casing'); await nextFrame();
  loadTxt.textContent = 'Fitting the complications…';
  buildComplications(); mark('complications'); await nextFrame();
  SIM.initSim(new Date());
  { // each complication also highlights the part of the base movement it takes its drive from
    const EXTRA = { lever: ['escapeWheel', 'palletFork', 'banking'], reserve: ['barrel', 'mainspring', 'barrelArbor', 'ratchet'], tourbillon: ['escapeWheel', 'palletFork', 'balance', 'hairspring', 'stud', 'banking', 'jewCageTop', 'jewEscL', 'jewForkL', 'jewBalL', 'thirdWheel', 'roller'], gmt: ['hourWheel'], perpetual: ['hourWheel'], moon: ['hourWheel'], chrono: ['thirdWheel'], repeater: ['cannonPinion'] };
    for (const g in EXTRA) for (const id of EXTRA[g]) if (byId[id] && !byId[id].groups.includes(g)) byId[id].groups.push(g);
  }
  SIM.update(0.001, 0);
  if (!/[?&]nomerge=1/.test(location.search)) mergeStatic();
  mark('merge'); await nextFrame();
  if (atlas) applyMatcapAtlas(atlas); else if (soft || forceBake) bakeMatcaps();
  mark('matcaps'); await nextFrame();
  // bench & prop (library assets)
  const bench = new THREE.Group(); scene.add(bench); ui.bench = bench;
  const wood = await loadTex('./assets/tex/wood_color.jpg'); if (wood) wood.repeat.set(3, 3);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(420, 48), new THREE.MeshLambertMaterial({ map: wood, color: 0x6a5c50 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -74; bench.add(floor);
  const sh = document.createElement('canvas'); sh.width = sh.height = 128; const sg = sh.getContext('2d'); const gr = sg.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(130, 90), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sh), transparent: true, depthWrite: false })); blob.rotation.x = -Math.PI / 2; blob.position.set(0, -73.8, -4); bench.add(blob);
  import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => new GLTFLoader().loadAsync('./assets/pocket_watch/vintage_pocket_watch_1k.gltf')).then(g => {
    const pw = g.scene; if (atlas) pw.traverse(c => { if (c.isMesh) { const o = c.material; c.material = new THREE.MeshMatcapMaterial({ matcap: atlas.texs.dial, map: o.map || null }); c.material.color.setScalar(atlas.scale * 1.05); } });
    const bb = new THREE.Box3().setFromObject(pw), sz = bb.getSize(new THREE.Vector3()); const k = 56 / Math.max(sz.x, sz.y, sz.z); pw.scale.setScalar(k);
    const holder = new THREE.Group(); holder.add(pw); holder.rotation.set(-1.22, 0, 0.5); holder.updateMatrixWorld(true);
    const bb2 = new THREE.Box3().setFromObject(holder); holder.position.set(96 - (bb2.min.x + bb2.max.x) / 2, -74 - bb2.min.y, -118 - (bb2.min.z + bb2.max.z) / 2); bench.add(holder); ui.prop = holder;
  }).catch(() => { });
  if (/[?&]fxaa=1/.test(location.search)) await setupFXAA();
  { // centre lines of the arbors, shown in the exploded view
    const pts = [];
    for (const a of [POS.C, POS.B, POS.W3, POS.T, POS.D, POS.Mc, POS.DS, POS.MC, POS.DY, DIAL.sub.pr, POS.Kc, POS.CW]) if (a) pts.push(a[0], a[1], -1, a[0], a[1], 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    ui.axes = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xd9b06a, transparent: true, opacity: 0.55, depthWrite: false })); ui.axes.visible = false; root.add(ui.axes);
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute([11, 0, POS.zS, 12, 0, POS.zS], 3));
    ui.axisStem = new THREE.LineSegments(g2, ui.axes.material); ui.axisStem.visible = false; root.add(ui.axisStem);
  }
  buildUI(); applyDialMode(); applyMaterials();
  SIM.initSim(new Date());
  SIM.update(0.001, 0);
  mark('ui'); renderer.compile(scene, camera); mark('compile');
  ready = true; last = performance.now();
  $('loading').style.opacity = '0'; setTimeout(() => $('loading').remove(), 700);
  const qs = new URLSearchParams(location.search);
  if (qs.get('notour')) { tour.step = 'off'; if (qs.get('side')) { setSide(qs.get('side')); ui.flip = ui.flipT; } if (qs.get('case') === '0') { ui.caseOn = false; $('bCase').classList.remove('on'); ui.dirty = true; } if (qs.get('d')) { goal.dist = cam.dist = parseFloat(qs.get('d')); } if (qs.get('az')) goal.az = cam.az = parseFloat(qs.get('az')); if (qs.get('el')) goal.el = cam.el = parseFloat(qs.get('el')); if (qs.get('comp')) selectComplication(qs.get('comp'), { noFlip: !!qs.get('side') }); if (qs.get('sys')) setFocus(qs.get('sys'), null); if (qs.get('ex')) { setExplode(parseFloat(qs.get('ex'))); } if (qs.get('labels') === '0') { ui.labels = false; } if (qs.get('dial')) { ui.dialMode = qs.get('dial'); applyDialMode(); } if (qs.get('ui') === '0') document.querySelectorAll('.panel,#top').forEach(e => e.style.display = 'none'); if (qs.get('tx')) { goal.tx = cam.tx = parseFloat(qs.get('tx')); goal.ty = cam.ty = parseFloat(qs.get('ty') || '0'); } }
  else startTour();
}

// ------------------------------------------------------------------ frame loop
const prof = { sim: 0, render: 0, labels: 0, pre: 0 };
let frame = 0, t0 = performance.now(), last = t0, fpsAcc = 0, fpsN = 0, msAvg = 40, roT = 0, labT = 0, prT = 0;
let ready = false;
function loadingState(t) {
  const now = new Date(), secs = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds() + now.getMilliseconds() / 1000, tq = Math.floor(secs * 8) / 8;
  window.__SCENE_STATE__ = { frame, t, loading: true,
    watch: { beatsPerHour: BPH, reserveHours: +(S.wound * 8).toFixed(4), complication: null, side: 'dial', exploded: false, explodeAmount: 0, speed: 1, running: true },
    hands: { hourDeg: +((tq % 43200) / 43200 * 360).toFixed(4), minuteDeg: +((tq % 3600) / 3600 * 360).toFixed(4), secondDeg: +((tq % 60) * 6).toFixed(4) } };
}
function loop(now) {
  requestAnimationFrame(loop);
  if (!ready) { frame++; loadingState((now - t0) / 1000); renderer.render(scene, camera); return; }
  const dtRaw = (now - last) / 1000; last = now; const dt = Math.min(dtRaw, 0.12); const t = (now - t0) / 1000;
  msAvg = msAvg * 0.92 + dtRaw * 1000 * 0.08;
  updateTour(Math.min(dtRaw, 0.3));
  const pA = performance.now();
  SIM.update(dt, t, Math.min(dtRaw, 3600));
  const pB = performance.now();
  // flip & explode
  ui.flip += (ui.flipT - ui.flip) * (1 - Math.exp(-3.2 * dt)); if (Math.abs(ui.flipT - ui.flip) < 0.0005) ui.flip = ui.flipT;
  root.rotation.y = ui.flip;
  if (ui.prop) ui.prop.visible = ui.ex < 0.05;
  if (ui.axes) { ui.axes.visible = ui.axisStem.visible = ui.ex > 0.04; ui.axes.scale.z = 58 * ui.ex + 0.01; ui.axisStem.scale.x = 1 + 3.2 * ui.ex; }
  ui.ex += (ui.exT - ui.ex) * (1 - Math.exp(-4 * dt)); if (Math.abs(ui.exT - ui.ex) < 0.0005) ui.ex = ui.exT;
  const e = ui.ex;
  for (const p of parts) p.obj.position.set(p.base.x + p.off.x + p.ex.x * e, p.base.y + p.off.y + p.ex.y * e, p.base.z + p.off.z + p.ex.z * e);
  // camera
  const k = 1 - Math.exp(-4.2 * dt);
  for (const key of ['az', 'el', 'dist', 'tx', 'ty', 'tz']) cam[key] += (goal[key] - cam[key]) * k;
  ui.userActive = Math.max(0, ui.userActive - dt);
  const sway = ui.userActive > 0 ? 0 : 1, az = cam.az + 0.035 * sway * Math.sin(t * 0.5), el = cam.el + 0.02 * sway * Math.sin(t * 0.37 + 1);
  if (ui.followCage) { v3.set(0, -9, -3); root.localToWorld(v3); goal.tx = v3.x; goal.ty = v3.y; goal.tz = v3.z; }
  camera.position.set(cam.tx + cam.dist * Math.sin(az) * Math.cos(el), cam.ty + cam.dist * Math.sin(el), cam.tz + cam.dist * Math.cos(az) * Math.cos(el));
  camera.up.set(0, 1, 0); camera.lookAt(cam.tx, cam.ty, cam.tz);
  if (ui.followCage) camera.rotateZ((currentSide() === 'dial' ? 1 : -1) * R.cage.rotation.z * -1);
  camera.updateMatrixWorld();
  { const sd = currentSide(); if (sd !== ui.sideNow) { ui.sideNow = sd; ui.dirty = true; $('bDial').classList.toggle('on', sd === 'dial'); $('bMove').classList.toggle('on', sd !== 'dial'); } }
  if (ui.dirty) applyMaterials();
  const pC = performance.now();
  if (composer) composer.render(); else renderer.render(scene, camera);
  const pD = performance.now();
  frame++;
  labT -= dt; if (labT <= 0 || !soft) { labT = 0.07; updateLabels(); }
  const pE = performance.now();
  prof.sim += (pB - pA - prof.sim) * 0.1; prof.render += (pD - pC - prof.render) * 0.1; prof.labels += (pE - pD - prof.labels) * 0.1; prof.pre += (pC - pB - prof.pre) * 0.1;
  roT -= dt; if (roT <= 0) { roT = 0.2; updateReadout(); }
  if (flashT > 0) { flashT -= dt; if (flashT <= 0 && !tour.active) $('cap').classList.remove('show'); }
  // adaptive resolution under software rendering
  // a slow renderer that did not identify itself as software: fall back to the pre-baked matcaps
  if (!soft && !ui.fellBack && frame > 45 && msAvg > 125 && !/[?&]pbr=2/.test(location.search)) { ui.fellBack = true; loadMatcapAtlas().then(a => { if (a) { applyMatcapAtlas(a); vcache.clear(); soft = true; ui.dirty = true; } }); }
  prT += dt; if (prT > 2.5) { prT = 0; let pr = pixelRatio; if (msAvg > 95 && pr > 0.55) pr = Math.max(0.55, pr * 0.85); else if (msAvg < 42 && pr < (soft ? 1.3 : Math.min(window.devicePixelRatio || 1, 2))) pr = Math.min(pr * 1.12, soft ? 1.3 : 2); if (pr !== pixelRatio) { pixelRatio = pr; renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false); sizeComposer(); } }
  // state probe
  const hands = SIM.handsState(), ch = S.chrono, c = S.cal;
  window.__SCENE_STATE__ = {
    frame, t,
    watch: { beatsPerHour: BPH, reserveHours: +(S.wound * 8).toFixed(4), complication: ui.comp, side: currentSide(), exploded: ui.exT > 0.02, explodeAmount: +ui.ex.toFixed(3), speed: S.lapse ? S.lapse.rate : S.speed, running: S.running, crown: S.crownPulled ? 'pulled' : 'pushed', time: SIM.timeString(), beats: S.beatsQ, frequencyHz: BPH / 7200, reserveMaxHours: RESERVE_MAX_H, focus: ui.focus, selectedPart: ui.selected ? ui.selected.id : null, labels: ui.labels, dial: ui.dialMode, parts: parts.length },
    hands: { hourDeg: hands.hourDeg, minuteDeg: hands.minuteDeg, secondDeg: hands.secondDeg, gmtDeg: +((((S.Hs / 86400 + S.gmt.anim / 24) % 1 + 1) % 1) * 360).toFixed(3), chronoSecondDeg: +(((-ch.runAng / TAU % 1 + 1) % 1) * 360).toFixed(3), chronoMinuteDeg: +(((-ch.minAng / TAU % 1 + 1) % 1) * 360).toFixed(3), dateDeg: +((((c.dateIdx + c.pDate) / 31 % 1 + 1) % 1) * 360).toFixed(3), powerReserveDeg: +(-60 + 120 * S.wound / MAX_TURNS).toFixed(3) },
    escapement: { beat: S.beatsQ, escapeWheelDeg: +((S.Nb * 9) % 360).toFixed(3), escapeStepDeg: 360 / (2 * Z.esc), palletDeg: +(S.psi / D2R).toFixed(3), balanceDeg: +(S.theta / D2R).toFixed(2), amplitudeDeg: +(S.amp / D2R).toFixed(1), carriageDeg: +(((S.tau % 60) + 60) % 60 * 6).toFixed(3) },
    train: { teeth: { barrel: Z.barrel, centerPinion: Z.centerPinion, center: Z.center, thirdPinion: Z.thirdPinion, third: Z.third, carriagePinion: Z.cagePinion, fixedFourth: Z.fourth, escapePinion: Z.escPinion, escape: Z.esc, cannonPinion: Z.cannon, minuteWheel: Z.minuteWheel, minutePinion: Z.minutePinion, hourWheel: Z.hour }, secondsPerTurn: { barrel: 28800, center: 3600, third: 450, carriage: 60, escapeWheelInCarriage: 5 } },
    complications: { chronograph: { running: ch.running, elapsed: +ch.t.toFixed(3), reset: ch.hammerDown && ch.t === 0, columnStep: ch.colIdx }, calendar: { weekday: SIM.DAY_NAMES[c.dayIdx], date: c.dateIdx + 1, month: SIM.MONTH_NAMES[c.month48 % 12], year: c.year, leapCycleMonth: c.month48, daysInMonth: SIM.monthLen(c.month48) }, moon: { tooth: c.moonIdx, ageDays: +(c.moonIdx % 29.5).toFixed(1) }, secondTimeZone: { offsetHours: ((S.gmt.offset % 24) + 24) % 24 }, powerReserve: { turns: +S.wound.toFixed(3), hours: +(S.wound * 8).toFixed(3) }, repeater: { striking: S.rep.active, struck: S.rep.struck, total: S.rep.total, hours: S.rep.h, quarters: S.rep.q, minutes: S.rep.m }, tourbillon: { carriageDeg: +(((S.tau % 60) + 60) % 60 * 6).toFixed(3), following: ui.followCage } },
    tour: { active: tour.active, step: tour.step, t: +tour.t.toFixed(2) },
    perf: { ms: +msAvg.toFixed(1), pixelRatio: +pixelRatio.toFixed(2), software: soft, sim: +prof.sim.toFixed(1), render: +prof.render.toFixed(1), labels: +prof.labels.toFixed(1), pre: +prof.pre.toFixed(1) },
  };
}
window.addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight, false); sizeComposer(); if (updateLabels.geo) updateLabels.geoT = 0; });
window.__watch = { THREE, scene, renderer, camera, S, ui, goal, cam, setSide, setExplode, selectComplication, setSpeed, SIM, parts, byId, startTour, endTour, chime, lapse, monthEnd };
requestAnimationFrame(loop);
boot().catch(err => { console.error(err); loadTxt.textContent = 'Could not start: ' + err.message; });
