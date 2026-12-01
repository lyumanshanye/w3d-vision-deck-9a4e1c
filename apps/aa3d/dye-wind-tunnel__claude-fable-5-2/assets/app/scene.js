// Dye wind tunnel — three.js scene: laboratory, tunnel, test section, model, flow sheet.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';

// Colours are authored display-referred and written straight to the canvas: no per-pixel tone mapping
// or sRGB conversion (expensive on a software rasteriser).  Lighting is baked into matcaps instead.
THREE.ColorManagement.enabled = false;

// test-section inner size (m) and centre height
export const TS = { L: 1.6, H: 0.4, W: 0.4, yc: 1.25 };

// ---------------------------------------------------------------- colour maps (shared with the UI)
// Signed, dark-centred diverging map: negative -> blue/cyan, positive -> red/yellow.
export function divergingColor(t, out) {          // t in [-1, 1]
  const a = Math.min(1, Math.abs(t));
  let r, g, b;
  if (t >= 0) { r = 0.06 + 0.98 * Math.pow(a, 0.55); g = 0.05 + 0.85 * Math.pow(a, 1.9); b = 0.07 + 0.25 * Math.pow(a, 4.0); }
  else { r = 0.05 + 0.35 * Math.pow(a, 3.0); g = 0.06 + 0.80 * Math.pow(a, 1.35); b = 0.09 + 0.95 * Math.pow(a, 0.5); }
  out[0] = Math.min(1, r); out[1] = Math.min(1, g); out[2] = Math.min(1, b);
  return out;
}
const GLSL_DIVERGING = `
vec3 diverging(float t) {
  float a = min(1.0, abs(t));
  vec3 pos = vec3(0.06 + 0.98 * pow(a, 0.55), 0.05 + 0.85 * pow(a, 1.9), 0.07 + 0.25 * pow(a, 4.0));
  vec3 neg = vec3(0.05 + 0.35 * pow(a, 3.0), 0.06 + 0.80 * pow(a, 1.35), 0.09 + 0.95 * pow(a, 0.5));
  return min(vec3(1.0), t >= 0.0 ? pos : neg);
}`;
export const VORT_RANGE = 45;      // colour scale: omega*H/U
export const CP_RANGE = 2.5;       // colour scale: pressure coefficient

function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(opts.repeat[0], opts.repeat[1]); }
  t.anisotropy = opts.aniso || 1;
  return t;
}

// Tube with a super-elliptic cross-section whose half sizes / exponent vary along x.
function loft(x0, x1, nU, nV, fn) {
  const pos = [], idx = [], uv = [];
  for (let i = 0; i <= nU; i++) {
    const t = i / nU, s = fn(t), x = x0 + (x1 - x0) * t, e = 2 / s.n;
    for (let j = 0; j <= nV; j++) {
      const th = 2 * Math.PI * j / nV, c = Math.cos(th), sn = Math.sin(th);
      pos.push(x, (s.y || 0) + s.b * Math.sign(sn) * Math.pow(Math.abs(sn), e), s.a * Math.sign(c) * Math.pow(Math.abs(c), e));
      uv.push(t, j / nV);
    }
  }
  for (let i = 0; i < nU; i++) for (let j = 0; j < nV; j++) {
    const a = i * (nV + 1) + j, b = a + nV + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);            // outward-facing
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const smooth5 = t => t * t * t * (10 - 15 * t + 6 * t * t);

// Creates the WebGL2 context up front so that the page can adapt to a software rasteriser
// (SwiftShader, llvmpipe) before anything else is set up.
export function probeGL(canvas) {
  let gl = null, software = false;
  try {
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      software = /swiftshader|llvmpipe|software|softpipe|basic render/i.test(name);
    }
  } catch (_) { gl = null; }
  return { gl, software };
}

export function createScene(canvas, info, dyeColors, glInfo) {
  const renderer = new THREE.WebGLRenderer(glInfo && glInfo.gl ? { canvas, context: glInfo.gl } : { canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(1);
  const software = !!(glInfo && glInfo.software);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.08, 60);
  const C = new THREE.Vector3(0, TS.yc, 0);
  camera.position.set(0.4, TS.yc + 0.25, 2.3);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(C);
  controls.enableDamping = true; controls.dampingFactor = 0.09;
  controls.minDistance = 0.45; controls.maxDistance = 9.5;
  controls.maxPolarAngle = Math.PI * 0.515; controls.zoomSpeed = 0.8; controls.rotateSpeed = 0.7;
  controls.update();

  // ------------------------------------------------------------ materials
  // Lighting is baked: every surface type was rendered once as a physically-based sphere under the
  // laboratory HDR (aerodynamics_workshop), tone-mapped, and stored in assets/matcaps.png.  At run
  // time a material costs one texture fetch per pixel - important on a software rasteriser.
  const ENV_ROT = 1.9;       // rotation of the laboratory panorama (rad): the tunnel hall is behind the rig
  const MATCAP_KEYS = ['alu', 'steel', 'paint', 'blue', 'dark', 'rubber', 'body', 'clay', 'glass'];   // 3 x 3 atlas order
  const fallback = { alu: 0x9aa1a8, steel: 0x2c343d, paint: 0xb9bec4, blue: 0x1b55a0, dark: 0x14171a, rubber: 0x0e1012, body: 0xaab1b8, clay: 0xb0b0b0, glass: 0x222a33 };
  const MC = {};
  for (const k of MATCAP_KEYS) MC[k] = new THREE.MeshMatcapMaterial({ color: fallback[k] });
  const mAlu = MC.alu, mSteel = MC.steel, mPaint = MC.paint, mBlue = MC.blue, mDarkMetal = MC.dark, mRubber = MC.rubber;
  // acrylic: additive sheen with a soft diagonal reflection streak
  const streak = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#0b0f14'; g.fillRect(0, 0, w, h);
    const band = (x, wd, a) => { const gr = g.createLinearGradient(x - wd, 0, x + wd, 0); gr.addColorStop(0, 'rgba(190,215,240,0)'); gr.addColorStop(0.5, `rgba(190,215,240,${a})`); gr.addColorStop(1, 'rgba(190,215,240,0)'); g.fillStyle = gr; g.save(); g.transform(1, 0, -0.9, 1, 0, 0); g.fillRect(x - wd, 0, 2 * wd + 60, h); g.restore(); };
    band(70, 22, 0.20); band(108, 7, 0.14); band(215, 30, 0.12);
  });
  const mGlass = new THREE.MeshBasicMaterial({ map: streak, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  const mBottle = MC.glass; mBottle.transparent = true; mBottle.opacity = 0.5; mBottle.depthWrite = false; mBottle.blending = THREE.AdditiveBlending;
  const matcapUsers = [];      // textured materials that share a matcap: [material, key]
  function applyMatcaps(img) {
    const n = img.width / 3;
    MATCAP_KEYS.forEach((k, i) => {
      const c = document.createElement('canvas'); c.width = c.height = n;
      c.getContext('2d').drawImage(img, (i % 3) * n, Math.floor(i / 3) * n, n, n, 0, 0, n, n);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter;
      MC[k].matcap = t; MC[k].color.setRGB(1, 1, 1); MC[k].needsUpdate = true;
    });
    for (const [m, k] of matcapUsers) { m.matcap = MC[k].matcap; if (m.userData.tint) m.color.copy(m.userData.tint); else m.color.setRGB(1, 1, 1); m.needsUpdate = true; }
  }
  const withMap = (map, k, extra = {}) => {
    const m = new THREE.MeshMatcapMaterial(Object.assign({ map, color: fallback[k] }, extra));
    if (map) map.colorSpace = THREE.NoColorSpace;
    if (MC[k].matcap) { m.matcap = MC[k].matcap; m.color.setRGB(1, 1, 1); }
    matcapUsers.push([m, k]); return m;
  };

  const rig = new THREE.Group(); scene.add(rig);
  const add = (geo, mat, x = 0, y = 0, z = 0, parent = rig) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
  const box = (w, h, d, mat, x, y, z, parent) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent);
  const { L, H, W, yc } = TS, hx = L / 2, hy = H / 2, hz = W / 2;

  // ------------------------------------------------------------ tunnel shell
  const xc0 = -hx - 0.95, xs0 = xc0 - 0.38, xd1 = hx + 1.35, xf1 = xd1 + 0.42;
  const R_IN = 0.56, R_FAN = 0.38, SQ = 9;
  // contraction
  add(loft(xc0, -hx - 0.02, 28, 56, t => { const s = R_IN + (hy + 0.02 - R_IN) * smooth5(t); return { a: s, b: s, n: SQ, y: yc }; }), mPaint);
  // settling chamber + bell mouth
  add(loft(xs0, xc0, 2, 56, () => ({ a: R_IN, b: R_IN, n: SQ, y: yc })), withMap(null, 'blue', { side: THREE.DoubleSide }));
  add(loft(xs0 - 0.12, xs0, 8, 56, t => { const s = R_IN + 0.09 * (1 - Math.sin(t * Math.PI / 2)); return { a: s, b: s, n: SQ, y: yc }; }), withMap(null, 'alu', { side: THREE.DoubleSide }));
  // flanges
  const flange = (x, r, n, mat = mAlu, wdt = 0.035, lip = 0.03) => add(loft(x - wdt / 2, x + wdt / 2, 1, 48, () => ({ a: r + lip, b: r + lip, n, y: yc })), mat);
  flange(xc0, R_IN, SQ); flange(xs0, R_IN, SQ);
  // honeycomb flow straightener
  const honey = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#9aa3ab'; g.fillRect(0, 0, w, h); g.fillStyle = '#0b0d10';
    const r = 14, dx = r * 1.732, dy = r * 1.5;
    for (let j = -1; j < h / dy + 1; j++) for (let i = -1; i < w / dx + 1; i++) {
      const cx = i * dx + (j & 1 ? dx / 2 : 0), cy = j * dy;
      g.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; g.lineTo(cx + (r - 2.2) * Math.cos(a), cy + (r - 2.2) * Math.sin(a)); } g.closePath(); g.fill();
    }
  }, { repeat: [7, 7], aniso: 4 });
  const hc = add(new THREE.PlaneGeometry(2 * R_IN - 0.03, 2 * R_IN - 0.03), new THREE.MeshBasicMaterial({ map: honey, color: 0xb9c2ca }), xs0 + 0.01, yc, 0);
  hc.rotation.y = -Math.PI / 2;
  // diffuser (square -> round) and fan duct
  add(loft(hx + 0.02, xd1, 26, 56, t => { const s = (hy + 0.02) + (R_FAN - hy - 0.02) * (0.15 * t + 0.85 * smooth5(t)); return { a: s, b: s, n: SQ + (2 - SQ) * smooth5(Math.min(1, t * 1.15)), y: yc }; }), mPaint);
  add(loft(xd1, xf1, 2, 56, () => ({ a: R_FAN, b: R_FAN, n: 2, y: yc })), mBlue);
  flange(xd1, R_FAN, 2); flange(xf1, R_FAN, 2, mAlu, 0.03, 0.02);
  flange(-hx - 0.02, hy + 0.02, SQ, mAlu, 0.04, 0.035); flange(hx + 0.02, hy + 0.02, SQ, mAlu, 0.04, 0.035);
  // dark inside of the fan duct
  const ductIn = add(new THREE.CylinderGeometry(R_FAN - 0.004, R_FAN - 0.004, xf1 - xd1, 40, 1, true), new THREE.MeshBasicMaterial({ color: 0x0c0e11, side: THREE.BackSide }), (xd1 + xf1) / 2, yc, 0);
  ductIn.rotation.z = Math.PI / 2;
  // fan
  const fan = new THREE.Group(); fan.position.set(xd1 + 0.2, yc, 0); rig.add(fan);
  const hub = add(new THREE.SphereGeometry(0.09, 20, 14), mDarkMetal, 0, 0, 0, fan); hub.scale.set(1.5, 1, 1);
  const bladeGeo = new THREE.BoxGeometry(0.012, 0.27, 0.11);
  { const p = bladeGeo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), tw = (y / 0.27) * 0.5, x = p.getX(i), z = p.getZ(i); p.setX(i, x * Math.cos(tw) - z * Math.sin(tw)); p.setZ(i, x * Math.sin(tw) + z * Math.cos(tw)); } bladeGeo.computeVertexNormals(); }
  for (let k = 0; k < 7; k++) { const g = new THREE.Group(); g.rotation.x = k * 2 * Math.PI / 7; fan.add(g); const b = add(bladeGeo, mAlu, 0, 0.2, 0, g); b.rotation.y = 0.75; }
  // motor pod, struts and guard
  const motor = add(new THREE.CylinderGeometry(0.085, 0.07, 0.3, 20), mSteel, xd1 + 0.36, yc, 0); motor.rotation.z = Math.PI / 2;
  for (let k = 0; k < 3; k++) { const s = box(0.02, R_FAN - 0.06, 0.035, mSteel, 0, 0, 0); const a = k * 2 * Math.PI / 3 + 0.5; s.position.set(xd1 + 0.36, yc + Math.cos(a) * (R_FAN + 0.06) / 2, Math.sin(a) * (R_FAN + 0.06) / 2); s.rotation.x = a; }
  for (const r of [0.12, 0.2, 0.28, 0.355]) { const tr = add(new THREE.TorusGeometry(r, 0.004, 5, 40), mDarkMetal, xf1 + 0.012, yc, 0); tr.rotation.y = Math.PI / 2; }
  for (let k = 0; k < 6; k++) { const s = box(0.006, 2 * R_FAN - 0.03, 0.006, mDarkMetal, xf1 + 0.012, yc, 0); s.rotation.x = k * Math.PI / 6; }

  // ------------------------------------------------------------ supports
  const leg = (x, z, top, sz = 0.05) => { box(sz, top, sz, mSteel, x, top / 2, z); add(new THREE.CylinderGeometry(0.045, 0.05, 0.02, 12), mRubber, x, 0.01, z); };
  const yb = yc - hy - 0.045;                                 // underside of the test section frame
  for (const x of [-hx + 0.04, hx - 0.04]) for (const z of [-0.33, 0.33]) leg(x, z, yb);
  box(L - 0.02, 0.05, 0.05, mSteel, 0, yb - 0.025, -0.33); box(L - 0.02, 0.05, 0.05, mSteel, 0, yb - 0.025, 0.33);
  for (const x of [-hx + 0.04, 0, hx - 0.04]) box(0.05, 0.05, 0.66, mSteel, x, yb - 0.025, 0);
  box(L - 0.02, 0.04, 0.04, mSteel, 0, 0.32, -0.33); box(L - 0.02, 0.04, 0.04, mSteel, 0, 0.32, 0.33);
  box(0.04, 0.04, 0.66, mSteel, -hx + 0.04, 0.32, 0); box(0.04, 0.04, 0.66, mSteel, hx - 0.04, 0.32, 0);
  const cradle = (x, r, w) => { const top = yc - r * 0.72; for (const z of [-w, w]) leg(x, z, top, 0.06); box(0.06, 0.06, 2 * w, mSteel, x, top - 0.03, 0); box(0.06, 0.06, 2 * w, mSteel, x, 0.3, 0); };
  cradle(xs0 + 0.19, R_IN, 0.47); cradle(xc0 + 0.35, 0.47, 0.42); cradle(xd1 - 0.25, R_FAN, 0.33); cradle(xf1 - 0.12, R_FAN, 0.33);
  // instrument shelf under the test section with the balance electronics
  box(0.9, 0.02, 0.5, mAlu, 0.1, 0.345, 0); box(0.34, 0.16, 0.26, mSteel, 0.25, 0.435, 0.02); box(0.2, 0.1, 0.2, mPaint, -0.15, 0.405, 0.0);

  // ------------------------------------------------------------ test section
  // inside faces of the far walls: dark, with a calibration grid (BackSide: near walls are never drawn)
  const gridTex = (bg, line) => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = line; g.lineWidth = 2; g.strokeRect(0, 0, w, h);
    g.globalAlpha = 0.45; g.lineWidth = 1;
    for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(k * w / 4, 0); g.lineTo(k * w / 4, h); g.moveTo(0, k * h / 4); g.lineTo(w, k * h / 4); g.stroke(); }
  }, { aniso: 4 });
  const wallTex = gridTex('#070a0e', 'rgba(130,160,190,0.30)'), floorInTex = gridTex('#12171d', 'rgba(140,170,200,0.34)');
  const mk = (tex, rx, ry) => { const t = tex.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.needsUpdate = true; return new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide }); };
  const inner = new THREE.Mesh(new THREE.BoxGeometry(L + 0.02, H, W), [mk(wallTex, 2, 2), mk(wallTex, 2, 2), mk(floorInTex, 8, 2), mk(floorInTex, 8, 2), mk(wallTex, 8, 2), mk(wallTex, 8, 2)]);
  inner.position.copy(C); rig.add(inner); inner.renderOrder = 1;
  // acrylic walls
  const pane = (w, h, rx, ry, x, y, z) => { const m = add(new THREE.PlaneGeometry(w, h), mGlass, x, y, z); m.rotation.set(rx, ry, 0); m.renderOrder = 20; return m; };
  pane(L, H, 0, 0, 0, yc, hz + 0.004); pane(L, H, 0, Math.PI, 0, yc, -hz - 0.004);
  pane(L, W, -Math.PI / 2, 0, 0, yc + hy + 0.004, 0); pane(L, W, Math.PI / 2, 0, 0, yc - hy - 0.004, 0);
  // aluminium frame
  for (const sy of [-1, 1]) for (const sz of [-1, 1]) box(L + 0.02, 0.03, 0.03, mSteel, 0, yc + sy * (hy + 0.0175), sz * (hz + 0.0175));
  // light bar above the sheet
  box(L * 0.92, 0.012, 0.03, mSteel, 0, yc + hy + 0.03, 0);
  box(L * 0.9, 0.004, 0.012, new THREE.MeshBasicMaterial({ color: 0xcfe6ff }), 0, yc + hy + 0.0225, 0);

  // ------------------------------------------------------------ lattice -> world mapping
  const NXV = info.NXV, NY = info.NY;
  const wx = xl => -hx + (xl - 0.5) / NXV * L, wy = yl => yc - hy + (yl - 0.5) / NY * H;
  const cell = L / NXV;

  // ------------------------------------------------------------ dye system
  const dyeRGB = [];
  for (let k = 0; k < info.dye.n; k++) dyeRGB.push(new THREE.Color(dyeColors[3 * k], dyeColors[3 * k + 1], dyeColors[3 * k + 2]));
  const xin = wx(info.dye.injX);
  box(0.006, H, 0.004, mDarkMetal, xin - 0.03, yc, 0);                          // rake strut
  const needleGeo = new THREE.CylinderGeometry(0.0016, 0.0016, 0.03, 6); needleGeo.rotateZ(Math.PI / 2);
  const tipGeo = new THREE.SphereGeometry(0.0042, 8, 6);
  info.dye.injY.forEach((yl, k) => {
    add(needleGeo, mAlu, xin - 0.015, wy(yl), 0);
    add(tipGeo, new THREE.MeshBasicMaterial({ color: dyeRGB[k] }), xin, wy(yl), 0);
  });
  // reservoirs on a rack above the contraction outlet, one per colour, with feed tubes
  const uniq = []; dyeRGB.forEach(c => { if (!uniq.some(u => u.equals(c))) uniq.push(c); });
  const rackX = -hx - 0.2, rackY = yc + hy + 0.3;
  box(0.07, 0.012, 0.52, mAlu, rackX, rackY - 0.006, 0);
  for (const z of [-0.24, 0.24]) box(0.02, rackY - (yc + hy + 0.05), 0.02, mAlu, rackX, (rackY + yc + hy + 0.05) / 2, z);
  const bottleGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.085, 16), liqGeo = new THREE.CylinderGeometry(0.0225, 0.0225, 0.06, 14), capGeo = new THREE.CylinderGeometry(0.012, 0.014, 0.022, 10);
  uniq.forEach((c, i) => {
    const z = (i - (uniq.length - 1) / 2) * 0.078;
    add(liqGeo, new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(0.8) }), rackX, rackY + 0.032, z);
    const b = add(bottleGeo, mBottle, rackX, rackY + 0.0425, z); b.renderOrder = 21;
    add(capGeo, mDarkMetal, rackX, rackY + 0.096, z);
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(rackX, rackY + 0.105, z), new THREE.Vector3(rackX + 0.05, rackY + 0.15, z * 0.8),
      new THREE.Vector3(rackX + 0.12, rackY + 0.05, z * 0.45), new THREE.Vector3(xin - 0.03, yc + hy + 0.06, z * 0.12), new THREE.Vector3(xin - 0.03, yc + hy + 0.005, 0)]);
    add(new THREE.TubeGeometry(curve, 24, 0.0028, 5), new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(0.55) }));
  });

  // ------------------------------------------------------------ flow sheet (the simulated plane)
  const dyeTex = new THREE.DataTexture(new Uint8Array(info.dye.W * info.dye.H * 4), info.dye.W, info.dye.H, THREE.RGBAFormat, THREE.UnsignedByteType);
  dyeTex.minFilter = dyeTex.magFilter = THREE.LinearFilter; dyeTex.generateMipmaps = false; dyeTex.needsUpdate = true;
  const fieldTex = new THREE.DataTexture(new Float32Array(NXV * NY * 4), NXV, NY, THREE.RGBAFormat, THREE.FloatType);
  fieldTex.minFilter = fieldTex.magFilter = THREE.NearestFilter; fieldTex.generateMipmaps = false; fieldTex.needsUpdate = true;
  const sheetUniforms = {
    tDye: { value: dyeTex }, tField: { value: fieldTex }, uMode: { value: 0 }, uGain: { value: 1 }, uSoft: { value: 1 },
    uFieldSize: { value: new THREE.Vector2(NXV, NY) }, uDyeTexel: { value: new THREE.Vector2(1 / info.dye.W, 1 / info.dye.H) },
    uVortRange: { value: VORT_RANGE }, uCpRange: { value: CP_RANGE }
  };
  const SHEET_GLSL = `
      precision highp float;
      uniform sampler2D tDye; uniform highp sampler2D tField; uniform int uMode; uniform float uGain, uSoft, uVortRange, uCpRange;
      uniform vec2 uFieldSize, uDyeTexel;
      ${GLSL_DIVERGING}
      vec4 field(vec2 uv) {                       // manual bilinear (float textures need no filtering extension)
        vec2 p = uv * uFieldSize - 0.5; vec2 f = fract(p); ivec2 i = ivec2(floor(p)); ivec2 m = ivec2(uFieldSize) - 1;
        vec4 a = texelFetch(tField, clamp(i, ivec2(0), m), 0), b = texelFetch(tField, clamp(i + ivec2(1, 0), ivec2(0), m), 0);
        vec4 c = texelFetch(tField, clamp(i + ivec2(0, 1), ivec2(0), m), 0), d = texelFetch(tField, clamp(i + ivec2(1, 1), ivec2(0), m), 0);
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      vec3 dyeAt(vec2 uv) { vec3 s = texture2D(tDye, uv).rgb; return s * s; }
      // premultiplied colour of the simulated plane at uv; soft = widen the dye taps
      vec4 sheetColor(vec2 uv, float soft, float minify) {
        if (uMode == 0) {
          vec3 d = dyeAt(uv);
          if (soft > 0.5) {                       // slight halo; taps widen when the sheet is minified (cheap anti-aliasing)
            vec2 o = uDyeTexel * 1.6 * minify; float wc = mix(0.52, 0.28, clamp(minify - 1.0, 0.0, 1.0)), ws = (1.0 - wc) * 0.25;
            d = d * wc + ws * (dyeAt(uv + vec2(o.x, 0.0)) + dyeAt(uv - vec2(o.x, 0.0)) + dyeAt(uv + vec2(0.0, o.y)) + dyeAt(uv - vec2(0.0, o.y)));
            d *= mix(1.0, 1.7, clamp(minify - 1.0, 0.0, 1.0));
          }
          vec3 col = 1.0 - exp(-d * 7.0 * uGain);
          float a = clamp(max(col.r, max(col.g, col.b)) * 1.1, 0.0, 1.0);
          return vec4(col, a * 0.85);
        }
        vec4 f = field(uv);
        vec3 col; float a;
        if (uMode == 1) {
          float t = f.r / uVortRange; t = t / sqrt(1.0 + t * t) * 1.25;       // soft saturation
          col = diverging(t); a = smoothstep(0.02, 0.30, abs(t)) * 0.96;
        } else {
          float cp = f.g; float t = clamp(cp / uCpRange, -1.0, 1.0);
          col = diverging(sign(t) * pow(abs(t), 0.8));
          float q = cp / 0.25; float w = fwidth(q);
          float line = 1.0 - smoothstep(0.0, 1.5 * w, abs(fract(q + 0.5) - 0.5));   // isobars every 0.25
          col = mix(col, col * 1.6 + 0.10, line * 0.55); a = 0.94;
        }
        a *= 1.0 - smoothstep(0.45, 0.6, f.a);
        return vec4(col * a, a);
      }`;
  const sheetMat = new THREE.ShaderMaterial({
    uniforms: sheetUniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `${SHEET_GLSL}
      varying vec2 vUv;
      void main() {
        float m = max(1.0, 0.8 * max(fwidth(vUv.x) / uDyeTexel.x, fwidth(vUv.y) / uDyeTexel.y));
        gl_FragColor = sheetColor(vUv, uSoft, m);
      }`
  });
  // Mirror image of the glowing sheet in the polished floor of the test section: for every floor
  // point the view ray is reflected and intersected with the mid-span plane.
  const reflMat = new THREE.ShaderMaterial({
    uniforms: Object.assign({ uBox: { value: new THREE.Vector4(hx, yc - hy, H, hz) } }, sheetUniforms),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${SHEET_GLSL}
      uniform vec4 uBox; varying vec3 vW;
      void main() {
        vec3 r = vW - cameraPosition; r.y = -r.y;
        float s = -vW.z / r.z;
        if (!(s > 0.0)) discard;
        vec3 h = vW + s * r;
        vec2 uv = vec2((h.x + uBox.x) / (2.0 * uBox.x), (h.y - uBox.y) / uBox.z);
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
        vec4 c = sheetColor(uv, 0.0, 1.0);
        float fres = 0.20 + 0.6 * pow(1.0 - abs(normalize(vW - cameraPosition).y), 3.0);
        gl_FragColor = vec4(c.rgb * fres * (1.0 - 0.75 * uv.y) * (uMode == 0 ? 1.0 : 0.6), 1.0);
      }`
  });
  const refl = new THREE.Mesh(new THREE.PlaneGeometry(L, W), reflMat);
  refl.rotation.x = -Math.PI / 2; refl.position.set(0, yc - hy + 0.0008, 0); refl.renderOrder = 9; refl.frustumCulled = false; rig.add(refl);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(L, H), sheetMat);
  sheet.position.copy(C); sheet.renderOrder = 10; sheet.frustumCulled = false; rig.add(sheet);

  // ------------------------------------------------------------ model (cylinder / aerofoil prism built from the solver outline)
  // The half of the model behind the light sheet is solid metal; the half towards the viewer is
  // drawn as clear acrylic so that the simulated plane and the model's cross-section stay visible.
  const K = 96;
  const NV = 5 * K + 2;
  const bpos = new Float32Array(NV * 3), buv = new Float32Array(NV * 2);
  const R0 = 0, R1 = K, R2 = 2 * K, CM = 3 * K, CMc = 4 * K, CN = 4 * K + 1, CNc = 5 * K + 1;
  for (let k = 0; k < K; k++) for (const r of [R0, R1, R2, CM, CN]) buv[2 * (r + k)] = (k + 0.5) / K;
  const posAttr = new THREE.BufferAttribute(bpos, 3), uvAttr = new THREE.BufferAttribute(buv, 2);
  const mkGeo = idx => { const g = new THREE.BufferGeometry(); g.setAttribute('position', posAttr); g.setAttribute('uv', uvAttr); g.setIndex(idx); return g; };
  const iFar = [], iNear = [], iCap = [];
  for (let k = 0; k < K; k++) {
    const k1 = (k + 1) % K;
    iNear.push(R0 + k, R0 + k1, R1 + k, R0 + k1, R1 + k1, R1 + k); iNear.push(CNc, CN + k, CN + k1);
    iFar.push(R1 + k, R1 + k1, R2 + k, R1 + k1, R2 + k1, R2 + k);
    iCap.push(CMc, CM + k, CM + k1);
  }
  const geoFar = mkGeo(iFar), geoNear = mkGeo(iNear), geoCap = mkGeo(iCap);
  const mBody = MC.body; mBody.side = THREE.DoubleSide;
  const mGhost = withMap(null, 'body', { transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide });
  const cpData = new Uint8Array(K * 4);
  const cpTex = new THREE.DataTexture(cpData, K, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  cpTex.magFilter = cpTex.minFilter = THREE.LinearFilter; cpTex.wrapS = THREE.RepeatWrapping; cpTex.colorSpace = THREE.NoColorSpace; cpTex.needsUpdate = true;
  const mBodyCp = new THREE.MeshBasicMaterial({ map: cpTex, side: THREE.DoubleSide });
  const bodyMesh = new THREE.Mesh(geoFar, mBody); bodyMesh.frustumCulled = false; bodyMesh.renderOrder = 2; rig.add(bodyMesh);
  const capMesh = new THREE.Mesh(geoCap, new THREE.MeshBasicMaterial({ color: 0x8e979f, side: THREE.DoubleSide })); capMesh.frustumCulled = false; capMesh.renderOrder = 3; rig.add(capMesh);
  const ghostMesh = new THREE.Mesh(geoNear, mGhost); ghostMesh.frustumCulled = false; ghostMesh.renderOrder = 15; rig.add(ghostMesh);
  const rimGeo = new THREE.BufferGeometry(); const rimPos = new Float32Array(K * 3); rimGeo.setAttribute('position', new THREE.BufferAttribute(rimPos, 3));
  const rim = new THREE.LineLoop(rimGeo, new THREE.LineBasicMaterial({ color: 0xe9eef3 })); rim.frustumCulled = false; rim.renderOrder = 11; rig.add(rim);
  const zSpan = hz - 0.001, zCap = 0.0012;
  let bodyCx = 0, bodyCy = yc, outlineW = new Float32Array(K * 4);
  function updateBody(outline) {
    let sx = 0, sy = 0;
    const put = (i, x, y, z) => { bpos[3 * i] = x; bpos[3 * i + 1] = y; bpos[3 * i + 2] = z; };
    for (let k = 0; k < K; k++) {
      const x = wx(outline[4 * k]), y = wy(outline[4 * k + 1]);
      outlineW[4 * k] = x; outlineW[4 * k + 1] = y; outlineW[4 * k + 2] = outline[4 * k + 2]; outlineW[4 * k + 3] = outline[4 * k + 3];
      put(R0 + k, x, y, zSpan); put(R1 + k, x, y, 0); put(R2 + k, x, y, -zSpan); put(CM + k, x, y, zCap); put(CN + k, x, y, zSpan);
      rimPos[3 * k] = x; rimPos[3 * k + 1] = y; rimPos[3 * k + 2] = zCap + 0.0004;
      sx += x; sy += y;
    }
    sx /= K; sy /= K; put(CMc, sx, sy, zCap); put(CNc, sx, sy, zSpan);
    posAttr.needsUpdate = true; rimGeo.attributes.position.needsUpdate = true;
    geoFar.computeVertexNormals(); geoNear.computeVertexNormals(); geoCap.computeVertexNormals();
  }
  // mounting: turntable discs in both side walls (rotate with the aerofoil) and the balance housing
  const pivotX = wx(info.geom.cx), pivotY = wy(info.geom.cy);
  bodyCx = pivotX; bodyCy = pivotY;
  const tt = new THREE.Group(); tt.position.set(pivotX, pivotY, 0); rig.add(tt);
  const discTex = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#b9c0c7'; g.beginPath(); g.arc(w / 2, w / 2, w / 2, 0, 7); g.fill();
    g.strokeStyle = '#30363d'; g.lineWidth = 3;
    for (let a = 0; a < 360; a += 10) { const r0 = a % 30 === 0 ? 0.76 : 0.86, c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180); g.beginPath(); g.moveTo(w / 2 + c * w / 2 * r0, w / 2 + s * w / 2 * r0); g.lineTo(w / 2 + c * w / 2 * 0.97, w / 2 + s * w / 2 * 0.97); g.stroke(); }
    g.fillStyle = '#c62828'; g.fillRect(w * 0.74, w / 2 - 4, w * 0.23, 8);
  });
  const mDisc = withMap(discTex, 'alu');
  const discGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.012, 40); discGeo.rotateX(Math.PI / 2);
  const mats = [mAlu, mDisc, mDisc];
  add(discGeo, mats, 0, 0, -hz - 0.012, tt);
  const hubGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.02, 14); hubGeo.rotateX(Math.PI / 2);
  add(hubGeo, mDarkMetal, 0, 0, hz + 0.012, tt);
  box(0.16, 0.16, 0.12, mSteel, pivotX, pivotY, -hz - 0.08); box(0.06, 0.5, 0.05, mSteel, pivotX, pivotY - 0.3, -hz - 0.09);

  // surface-pressure needles (pressure view): suction points outward
  const cpLineGeo = new THREE.BufferGeometry();
  const cpl = new Float32Array(K * 6), cplc = new Float32Array(K * 6);
  cpLineGeo.setAttribute('position', new THREE.BufferAttribute(cpl, 3)); cpLineGeo.setAttribute('color', new THREE.BufferAttribute(cplc, 3));
  const cpLines = new THREE.LineSegments(cpLineGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthTest: false }));
  cpLines.frustumCulled = false; cpLines.visible = false; cpLines.renderOrder = 12; rig.add(cpLines);
  const tmpC = [0, 0, 0];
  function updateSurface(cp) {
    for (let k = 0; k < K; k++) {
      divergingColor(Math.sign(cp[k]) * Math.pow(Math.min(1, Math.abs(cp[k]) / CP_RANGE), 0.8), tmpC);
      cpData[4 * k] = 255 * tmpC[0]; cpData[4 * k + 1] = 255 * tmpC[1]; cpData[4 * k + 2] = 255 * tmpC[2]; cpData[4 * k + 3] = 255;
      const x = outlineW[4 * k], y = outlineW[4 * k + 1], nx = outlineW[4 * k + 2], ny = outlineW[4 * k + 3];
      const len = Math.max(-0.11, Math.min(0.11, -cp[k] * 0.028));
      cpl[6 * k] = x; cpl[6 * k + 1] = y; cpl[6 * k + 2] = 0.002;
      cpl[6 * k + 3] = x + nx * len; cpl[6 * k + 4] = y + ny * len; cpl[6 * k + 5] = 0.002;
      const b = 0.35 + 0.65 * Math.min(1, Math.abs(cp[k]));
      for (let q = 0; q < 2; q++) { cplc[6 * k + 3 * q] = Math.min(1, tmpC[0] * 1.5 + 0.2) * b; cplc[6 * k + 3 * q + 1] = Math.min(1, tmpC[1] * 1.5 + 0.2) * b; cplc[6 * k + 3 * q + 2] = Math.min(1, tmpC[2] * 1.5 + 0.2) * b; }
    }
    cpTex.needsUpdate = true;
    if (cpLines.visible) { cpLineGeo.attributes.position.needsUpdate = true; cpLineGeo.attributes.color.needsUpdate = true; }
  }

  // force vectors on the front turntable
  const arrows = new THREE.Group(); arrows.position.set(pivotX, pivotY, 0.006); rig.add(arrows);
  function makeArrow(color) {
    const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color, depthTest: true }); g.renderOrder = 13;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 1, 8), m); shaft.geometry.translate(0, 0.5, 0); shaft.renderOrder = 13;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.032, 12), m); head.geometry.translate(0, 0.016, 0); head.renderOrder = 13;
    g.add(shaft, head); g.userData = { shaft, head }; arrows.add(g); return g;
  }
  const aLift = makeArrow(0x7dff7a), aDrag = makeArrow(0xffb347); aDrag.rotation.z = -Math.PI / 2;
  const FORCE_SCALE = 0.115;
  function setArrow(a, v, flip) {
    const len = Math.abs(v) * FORCE_SCALE, s = Math.max(0.0001, len - 0.03);
    a.userData.shaft.scale.y = s; a.userData.head.position.y = s; a.visible = len > 0.012;
    a.scale.y = v < 0 ? -1 : 1;
  }
  function setForces(cl, cd) { setArrow(aLift, cl); setArrow(aDrag, cd); }

  // ------------------------------------------------------------ laboratory: backdrop, floor, props
  const floorTex = canvasTex(1024, 1024, (g, w, h) => {
    const s = w / 14;                                   // px per metre, disc is 14 m across
    const X = x => w / 2 + x * s, Z = z => h / 2 + z * s;
    g.fillStyle = '#5b2415'; g.fillRect(0, 0, w, h);
    // mottled epoxy floor
    for (let i = 0; i < 2600; i++) { const x = Math.random() * w, y = Math.random() * h, r = 4 + Math.random() * 30; g.fillStyle = `rgba(${Math.random() < 0.5 ? '120,60,38' : '50,16,8'},${0.02 + Math.random() * 0.035})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    // soft contact shadows under the rig and the desk
    g.filter = 'blur(14px)'; g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillRect(X(xs0 - 0.1), Z(-0.5), (xc0 - xs0 + 0.55) * s, 1.0 * s); g.fillRect(X(-hx - 0.1), Z(-0.4), (L + 0.2) * s, 0.8 * s);
    g.fillRect(X(hx), Z(-0.38), (xf1 - hx + 0.1) * s, 0.76 * s);
    g.filter = 'blur(26px)'; g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(X(xs0 - 0.3), Z(-0.8), (xf1 - xs0 + 0.6) * s, 1.6 * s);
    g.filter = 'none';
    // fade to transparent at the rim so the disc melts into the panorama floor
    const grd = g.createRadialGradient(w / 2, h / 2, w * 0.33, w / 2, h / 2, w * 0.5);
    grd.addColorStop(0, 'rgba(0,0,0,1)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalCompositeOperation = 'destination-in'; g.fillStyle = grd; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
  }, { aniso: 4 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(7, 48), new THREE.MeshBasicMaterial({ map: floorTex, transparent: true, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.004; floor.renderOrder = 6; scene.add(floor);

  scene.background = new THREE.Color(0x15191e);
  let vw = 960, vh = 300, pixelRatio = 1;
  const loadState = { total: 0, done: 0, onProgress: null };
  const track = p => { loadState.total++; return p.then(v => { loadState.done++; loadState.onProgress && loadState.onProgress(loadState); return v; }, e => { loadState.done++; loadState.onProgress && loadState.onProgress(loadState); console.warn('asset failed', e && e.message); return null; }); };
  const texLoader = new THREE.TextureLoader();
  let skybox = null;
  // the panorama is decoded off the main thread where ImageBitmap is available
  const loadBackdrop = () => {
    if (typeof createImageBitmap === 'function') {
      const bl = new THREE.ImageBitmapLoader(); bl.setOptions({ imageOrientation: 'flipY' });
      return bl.loadAsync('./assets/lab_backdrop_4k.jpg').then(bmp => { const t = new THREE.Texture(bmp); t.flipY = false; t.needsUpdate = true; return t; });
    }
    return texLoader.loadAsync('./assets/lab_backdrop_4k.jpg');
  };
  track(loadBackdrop()).then(tex => {
    if (!tex) return;
    tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
    skybox = new GroundedSkybox(tex, 1.6, 9, 48);
    skybox.position.y = 1.6; skybox.rotation.y = ENV_ROT; skybox.material.color.setRGB(0.6, 0.6, 0.62);
    skybox.renderOrder = 5; scene.add(skybox);      // drawn after the opaque rig: hidden pixels are rejected early
  });
  track(new THREE.ImageLoader().loadAsync('./assets/matcaps.png')).then(img => { if (img) applyMatcaps(img); });
  // props: operator's desk with laptop (live lift/drag trace), dye chemistry and a microscope
  const props = new THREE.Group(); props.position.set(2.3, 0, 1.45); props.rotation.y = -2.5; scene.add(props);
  const gl = new GLTFLoader();
  const propMats = new Map();
  const tune = o => o.traverse(m => {
    if (!m.isMesh || !m.material) return;
    const src = m.material; let nm = propMats.get(src);
    if (!nm) {
      const glassy = src.transparent || /glass/.test(src.name || '');
      nm = withMap(src.map || null, 'clay', glassy ? { transparent: true, opacity: 0.45, depthWrite: false } : {});
      nm.name = src.name; nm.side = src.side; if (!src.map) { nm.userData.tint = src.color.clone(); if (MC.clay.matcap) nm.color.copy(src.color); }
      propMats.set(src, nm);
    }
    m.material = nm; if (nm.transparent) m.renderOrder = 22;
  });
  let laptopScreen = null;
  // The props are not needed for the opening view: they are fetched one after another once the
  // tunnel is on screen, so that their decoding never competes with the first frames.
  const PROPS = [
    ['./assets/models/metal_office_desk/metal_office_desk_1k.gltf', g => { props.add(g.scene); }],
    ['./assets/models/classic_laptop/classic_laptop_1k.gltf', g => {
      g.scene.position.set(-0.1, 0.79, 0.05); g.scene.rotation.y = 0.15; props.add(g.scene);
      g.scene.traverse(m => { if (m.isMesh && m.material && m.material.name === 'classic_laptop_screen') laptopScreen = m; });
      if (laptopScreen && api.screenCanvas) attachScreen();
    }],
    ['./assets/models/chemistry_set/chemistry_set_1k.gltf', g => { g.scene.position.set(0.35, 0.79, -0.05); g.scene.rotation.y = 0.3; props.add(g.scene); }],
    ['./assets/models/industrial_microscope/industrial_microscope_1k.gltf', g => { g.scene.position.set(-0.72, 0.79, 0.0); g.scene.rotation.y = 1.2; props.add(g.scene); }]
  ];
  function loadProps(i = 0) {
    if (i >= PROPS.length) return;
    gl.loadAsync(PROPS[i][0]).then(g => { tune(g.scene); PROPS[i][1](g); }, e => console.warn('prop failed', e && e.message))
      .then(() => setTimeout(() => loadProps(i + 1), 350));
  }
  if (!/[?&]props=0/.test(location.search)) setTimeout(loadProps, 1800);
  let screenTex = null;
  function attachScreen() {
    screenTex = new THREE.CanvasTexture(api.screenCanvas); screenTex.colorSpace = THREE.NoColorSpace; screenTex.flipY = false;
    laptopScreen.material = new THREE.MeshBasicMaterial({ map: screenTex });
  }

  // ------------------------------------------------------------ views
  let fitDist = 2.4;
  const dirv = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
  const VIEWS = {
    section: () => ({ p: dirv(0.22, 0.15, 1).multiplyScalar(fitDist * 1.02).add(C), t: C.clone().add(new THREE.Vector3(0.03, -0.015, 0)) }),
    side: () => ({ p: new THREE.Vector3(0, 0, fitDist * 0.9).add(C), t: C.clone() }),
    whole: () => ({ p: new THREE.Vector3(1.2, 2.5, Math.max(6.0, fitDist * 2.5)), t: new THREE.Vector3(0.3, 0.95, 0) }),
    top: () => ({ p: dirv(0.0, 1, 0.25).multiplyScalar(fitDist * 0.95).add(C), t: C.clone() }),
    wake: () => ({ p: new THREE.Vector3(2.25, 0.45, 1.3).add(C), t: new THREE.Vector3(-0.1, -0.02, 0).add(C) }),
    inlet: () => ({ p: new THREE.Vector3(-4.0, 0.6, 2.4).add(C), t: new THREE.Vector3(-1.1, -0.1, 0).add(C) })
  };
  let tween = null, viewName = 'section', userMoved = false;
  controls.addEventListener('start', () => { tween = null; userMoved = true; });
  function setView(name, instant) {
    if (!VIEWS[name]) return; viewName = name; userMoved = false;
    const v = VIEWS[name]();
    if (instant) { camera.position.copy(v.p); controls.target.copy(v.t); controls.update(); tween = null; }
    else tween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: v.p, t1: v.t, s: 0 };
  }
  function resize(w, h) {
    vw = w; vh = h;
    renderer.setPixelRatio(pixelRatio); renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // distance at which the test section fills about 70 % of the view width
    const tanV = Math.tan(camera.fov * Math.PI / 360), tanH = tanV * camera.aspect;
    fitDist = Math.max((L * 1.42) / (2 * tanH), (H * 2.1) / (2 * tanV));
    camera.updateProjectionMatrix();
    if (!userMoved) setView(viewName, true);
  }
  function setPixelRatio(pr) { if (pr !== pixelRatio) { pixelRatio = pr; renderer.setPixelRatio(pr); renderer.setSize(vw, vh, false); } }

  let mode = 'dye', fanSpeed = 6, showForces = true;
  function setMode(m) {
    mode = m; sheetUniforms.uMode.value = m === 'dye' ? 0 : m === 'vorticity' ? 1 : 2;
    bodyMesh.material = m === 'pressure' ? mBodyCp : mBody; cpLines.visible = m === 'pressure';
    ghostMesh.material.opacity = m === 'dye' ? 0.26 : 0.16;
  }
  function updateDye(buf) { dyeTex.image.data = new Uint8Array(buf); dyeTex.needsUpdate = true; renderer.initTexture(dyeTex); }
  function updateFields(buf) { fieldTex.image.data = new Float32Array(buf); fieldTex.needsUpdate = true; renderer.initTexture(fieldTex); }

  let screenTimer = 0;
  function render(dt) {
    if (tween) {
      tween.s = Math.min(1, tween.s + dt / 1.1); const e = tween.s * tween.s * (3 - 2 * tween.s);
      camera.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.t0, tween.t1, e);
      if (tween.s >= 1) tween = null;
    }
    controls.update();
    fan.rotation.x -= fanSpeed * dt;
    arrows.visible = showForces;
    screenTimer += dt;
    if (screenTex && screenTimer > 0.4) { screenTimer = 0; screenTex.needsUpdate = true; }
    renderer.render(scene, camera);
  }

  const api = {
    renderer, scene, camera, controls, loadState, render, resize, setView, setMode, setPixelRatio,
    updateDye, updateFields, updateBody, updateSurface, setForces,
    setTurntable(aoaDeg) { tt.rotation.z = -aoaDeg * Math.PI / 180; },
    setFan(s) { fanSpeed = s; }, setForcesVisible(v) { showForces = v; },
    get pixelRatio() { return pixelRatio; }, get viewName() { return viewName; }, get userMoved() { return userMoved; }, software,
    views: Object.keys(VIEWS), screenCanvas: null,
    setScreenCanvas(c) { api.screenCanvas = c; if (laptopScreen && !screenTex) attachScreen(); }
  };
  return api;
}
