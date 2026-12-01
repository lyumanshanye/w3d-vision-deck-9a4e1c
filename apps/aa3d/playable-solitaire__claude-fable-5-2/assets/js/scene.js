// Static scene: table, backdrop, props and the cheap vertex-lit material used everywhere.
// Everything is tuned for software WebGL: lighting is baked or per-vertex and the whole room is ~8 draw calls.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FELT, RAIL, PROPS, LIGHT } from './layout.js';

export const LIGHT_DIR = new THREE.Vector3(LIGHT.x, LIGHT.y, LIGHT.z).normalize();
export const sharedUniforms = {
  uLightDir: { value: LIGHT_DIR },
  uLightColor: { value: new THREE.Color(1.0, 0.94, 0.84).multiplyScalar(0.56) },
  uSky: { value: new THREE.Color(0.50, 0.50, 0.52) },
  uGround: { value: new THREE.Color(0.33, 0.31, 0.28) },
};

const VERT = /* glsl */`
uniform vec3 uLightDir, uLightColor, uSky, uGround;
uniform float uSpec, uShine, uPool;
#ifdef CARDS
attribute vec4 aCard;   // face uv offset (xy), brightness boost, red tint amount
attribute float aFace;
varying vec2 vFx;
#endif
#ifdef VTINT
attribute vec4 aTint;   // rgb multiplier, w = how much of the texture shows through
attribute float aGloss;
varying vec4 vTint;
#endif
varying vec2 vUv; varying vec3 vLight; varying float vSpec;
void main() {
  #ifdef USE_INSTANCING
  mat4 mm = modelMatrix * instanceMatrix;
  #else
  mat4 mm = modelMatrix;
  #endif
  vec4 wp = mm * vec4(position, 1.0);
  vec3 n = normalize(mat3(mm) * normal);
  float ndl = max(dot(n, uLightDir), 0.0);
  vec3 amb = mix(uGround, uSky, n.y * 0.5 + 0.5);
  float r = length(vec2(wp.x / 47.0, (wp.z - 1.0) / 37.0));
  float pool = 1.0 - uPool * smoothstep(0.22, 1.32, r);
  vLight = (amb + uLightColor * ndl) * pool;
  vec3 v = normalize(cameraPosition - wp.xyz);
  vec3 h = normalize(uLightDir + v);
  float gloss = 1.0;
  #ifdef VTINT
  gloss = aGloss; vTint = aTint;
  #endif
  vSpec = pow(max(dot(n, h), 0.0), uShine) * uSpec * gloss * step(0.001, ndl);
  vUv = uv;
  #ifdef CARDS
  vUv += aFace * aCard.xy;
  vFx = aCard.zw;
  #endif
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FRAG = /* glsl */`
uniform sampler2D map;
uniform vec3 uColor, uTint;
varying vec2 vUv; varying vec3 vLight; varying float vSpec;
#ifdef CARDS
varying vec2 vFx;
#endif
#ifdef VTINT
varying vec4 vTint;
#endif
void main() {
  vec3 c = texture2D(map, vUv).rgb * uColor;
  #ifdef VTINT
  c = mix(vec3(1.0), c, vTint.w) * vTint.rgb;
  #endif
  #ifdef CARDS
  c = c * vLight * vFx.x + vec3(vSpec);
  c = mix(c, uTint, vFx.y);
  #else
  c = c * vLight + vec3(vSpec);
  #endif
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

/** Per-vertex lit material: one texture fetch per pixel, so it stays fast on software WebGL. */
export function makeLitMaterial({ map, color = 0xffffff, spec = 0.1, shine = 24, pool = 0.25, cards = false, vtint = false } = {}) {
  const defines = {};
  if (cards) defines.CARDS = 1;
  if (vtint) defines.VTINT = 1;
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniforms,
      map: { value: map },
      uColor: { value: new THREE.Color(color) },
      uTint: { value: new THREE.Color(1, 0.22, 0.18) },
      uSpec: { value: spec }, uShine: { value: shine }, uPool: { value: pool },
    },
    vertexShader: VERT, fragmentShader: FRAG, defines,
  });
}
export function setStencil(material, ref) {
  material.stencilWrite = true; material.stencilRef = ref; material.stencilFunc = THREE.AlwaysStencilFunc;
  material.stencilZPass = THREE.ReplaceStencilOp; material.stencilFail = THREE.KeepStencilOp; material.stencilZFail = THREE.KeepStencilOp;
  return material;
}
/** Adds the per-vertex tint / gloss attributes used by the VTINT variant. */
function tinted(geo, r, g, b, texWeight = 1, gloss = 1) {
  const n = geo.attributes.position.count, t = new Float32Array(n * 4), gl = new Float32Array(n);
  for (let i = 0; i < n; i++) { t[i * 4] = r; t[i * 4 + 1] = g; t[i * 4 + 2] = b; t[i * 4 + 3] = texWeight; gl[i] = gloss; }
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!geo.attributes.normal) geo.computeVertexNormals();
  geo.setAttribute('aTint', new THREE.BufferAttribute(t, 4));
  geo.setAttribute('aGloss', new THREE.BufferAttribute(gl, 1));
  for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv', 'aTint', 'aGloss'].includes(k)) geo.deleteAttribute(k);
  return geo;
}

// ---- geometry helpers ----
function roundedRectPath(hw, hd, r, cornerSeg, edgeSeg) {
  const pts = [];
  let s = 0;
  const push = (x, z, nx, nz) => {
    if (pts.length) { const p = pts[pts.length - 1]; s += Math.hypot(x - p.x, z - p.z); }
    pts.push({ x, z, nx, nz, s });
  };
  const edges = [
    { x0: -(hw - r), z0: hd, x1: hw - r, z1: hd, nx: 0, nz: 1, cx: hw - r, cz: hd - r, a0: Math.PI / 2 },
    { x0: hw, z0: hd - r, x1: hw, z1: -(hd - r), nx: 1, nz: 0, cx: hw - r, cz: -(hd - r), a0: 0 },
    { x0: hw - r, z0: -hd, x1: -(hw - r), z1: -hd, nx: 0, nz: -1, cx: -(hw - r), cz: -(hd - r), a0: -Math.PI / 2 },
    { x0: -hw, z0: -(hd - r), x1: -hw, z1: hd - r, nx: -1, nz: 0, cx: -(hw - r), cz: hd - r, a0: Math.PI },
  ];
  for (const e of edges) {
    for (let i = 0; i <= edgeSeg; i++) { const t = i / edgeSeg; push(e.x0 + (e.x1 - e.x0) * t, e.z0 + (e.z1 - e.z0) * t, e.nx, e.nz); }
    for (let i = 1; i < cornerSeg; i++) { const a = e.a0 - (Math.PI / 2) * (i / cornerSeg); push(e.cx + Math.cos(a) * r, e.cz + Math.sin(a) * r, Math.cos(a), Math.sin(a)); }
  }
  const total = s + Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z);
  return { pts, total };
}
/** Sweeps a (d, y) profile around a rounded rectangle. d = distance outwards from the rectangle. */
function sweepProfile(hw, hd, r, profile, { uRepeat = 8, vScale = 1 / 38, cornerSeg = 6, edgeSeg = 3, flatUv = null } = {}) {
  const { pts, total } = roundedRectPath(hw, hd, r, cornerSeg, edgeSeg);
  const np = profile.length, n = pts.length;
  const pn = [], pl = [0];
  for (let j = 0; j < np; j++) {
    const a = profile[Math.max(0, j - 1)], b = profile[Math.min(np - 1, j + 1)];
    let td = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(td, ty) || 1; td /= l; ty /= l;
    pn.push([-ty, td]);
    if (j > 0) pl.push(pl[j - 1] + Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]));
  }
  const pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const p = pts[i % n], s = i === n ? total : p.s;
    for (let j = 0; j < np; j++) {
      const d = profile[j][0], y = profile[j][1];
      pos.push(p.x + p.nx * d, y, p.z + p.nz * d);
      nor.push(p.nx * pn[j][0], pn[j][1], p.nz * pn[j][0]);
      if (flatUv) uv.push(flatUv[0], flatUv[1]); else uv.push((s / total) * uRepeat, pl[j] * vScale);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < np - 1; j++) {
    const A = i * np + j, B = (i + 1) * np + j, C = (i + 1) * np + j + 1, D = i * np + j + 1;
    idx.push(A, D, B, B, D, C);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

const DESK = { ext: 46, y: -0.6 };
/** Outline of the desk the felt tray stands on; when the view stays inside it the room is not drawn at all. */
export const DESK_OUTER = { hw: FELT.W / 2 + RAIL.W + DESK.ext, hd: FELT.D / 2 + RAIL.W + DESK.ext, r: FELT.R + RAIL.W + DESK.ext, y: DESK.y };

export function buildTable(scene, tex) {
  const group = new THREE.Group(); group.name = 'table';
  // felt (lighting baked into the texture)
  const feltMat = setStencil(new THREE.MeshBasicMaterial({ map: tex.felt }), 1);
  const felt = new THREE.Mesh(new THREE.PlaneGeometry(FELT.W, FELT.D), feltMat);
  felt.rotation.x = -Math.PI / 2; felt.name = 'felt'; felt.renderOrder = 5; // after the cards: early depth rejection
  group.add(felt);
  // brass inlay + wooden rail + the desk top, merged into a single vertex-lit mesh
  const H = RAIL.H, Wd = RAIL.W;
  const parts = [];
  parts.push(tinted(sweepProfile(FELT.W / 2, FELT.D / 2, FELT.R, [[0.0, 0.0], [0.02, 0.34], [0.2, 0.44], [0.48, 0.34], [0.52, 0.0]], { flatUv: [0.5, 0.5] }), 0.86, 0.64, 0.25, 0, 4.0));
  const profile = [[0.5, 0.05], [0.58, 0.85], [1.05, H - 0.12], [2.2, H], [Wd - 1.2, H], [Wd - 0.4, H - 0.3], [Wd, H - 1.2], [Wd, DESK.y]];
  parts.push(tinted(sweepProfile(FELT.W / 2, FELT.D / 2, FELT.R, profile, { uRepeat: 8, vScale: 1 / 30 }), 0.80, 0.62, 0.52, 1, 1));
  const deskProfile = [[-0.2, DESK.y], [0.9, DESK.y], [4.2, DESK.y], [DESK.ext - 0.6, DESK.y], [DESK.ext, DESK.y - 0.6], [DESK.ext, DESK.y - 4.6]];
  const desk = tinted(sweepProfile(FELT.W / 2 + Wd, FELT.D / 2 + Wd, FELT.R + Wd, deskProfile), 0.47, 0.37, 0.33, 1, 0.8);
  {
    const p = desk.attributes.position, uv = desk.attributes.uv, t = desk.attributes.aTint, np = deskProfile.length;
    for (let i = 0; i < p.count; i++) {
      uv.setXY(i, p.getX(i) / 62 + 0.37, p.getZ(i) / 62 + 0.11); // straight grain across the desk
      const j = i % np, k = j < 2 ? 0.42 : j === 2 ? 0.9 : 1; // soft occlusion where the tray meets the desk
      t.setXYZ(i, t.getX(i) * k, t.getY(i) * k, t.getZ(i) * k);
    }
  }
  parts.push(desk);
  const woodMat = setStencil(makeLitMaterial({ map: tex.wood, spec: 0.3, shine: 34, pool: 0.3, vtint: true }), 0);
  const body = new THREE.Mesh(mergeGeometries(parts, false), woodMat);
  body.name = 'rail'; body.renderOrder = 4;
  group.add(body);
  // apron and legs: only ever visible from low camera angles, so they live in their own mesh and are skipped otherwise
  const ow = DESK_OUTER.hw * 2, od = DESK_OUTER.hd * 2;
  const dk = [0.40, 0.31, 0.27], under = [];
  under.push(tinted(new THREE.BoxGeometry(ow - 22, 8, od - 22).translate(0, DESK.y - 8.6, 0), ...dk, 1, 0.4));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) under.push(tinted(new THREE.CylinderGeometry(4.2, 2.8, 66, 10).translate(sx * (ow / 2 - 15), DESK.y - 12.6 - 33, sz * (od / 2 - 15)), ...dk, 1, 0.4));
  const base = new THREE.Mesh(mergeGeometries(under, false), woodMat);
  base.name = 'base'; base.renderOrder = 6;
  group.add(base);
  // floor: parquet disc that fades into the backdrop, darker beneath the table
  const floorGeo = new THREE.RingGeometry(0.01, 420, 48, 8);
  const fp = floorGeo.attributes.position, colors = new Float32Array(fp.count * 4), fuv = floorGeo.attributes.uv;
  for (let i = 0; i < fp.count; i++) {
    const x = fp.getX(i), y = fp.getY(i), r = Math.hypot(x, y);
    const shade = 0.3 + 0.52 * THREE.MathUtils.smoothstep(r, 70, 200);
    const a = 1 - THREE.MathUtils.smoothstep(r, 220, 420);
    colors.set([shade, shade * 0.96, shade * 0.9, a], i * 4);
    fuv.setXY(i, x / 70, y / 70);
  }
  floorGeo.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  const floor = new THREE.Mesh(floorGeo, new THREE.MeshBasicMaterial({ map: tex.floor, vertexColors: true, transparent: true, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -77; floor.renderOrder = -5; floor.name = 'floor';
  group.add(floor);
  // room backdrop (pre-blurred panorama), drawn last among the opaque objects
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), new THREE.MeshBasicMaterial({ map: tex.backdrop, side: THREE.BackSide, depthWrite: false, color: new THREE.Color(0.62, 0.6, 0.58) }));
  dome.scale.x = -1; dome.rotation.y = 2.2; dome.position.y = 40; dome.renderOrder = 50; dome.name = 'backdrop';
  group.add(dome);
  scene.add(group);
  return { group, felt, body, base, floor, dome };
}

/** Tea cup (decimated Poly Haven scan, re-lit per vertex) and a pocket watch whose hands show the game clock. */
export async function loadProps(scene, tex) {
  const gltf = await new GLTFLoader().loadAsync('./assets/props.glb');
  gltf.scene.updateMatrixWorld(true);
  const meshOf = (name) => { let m = null; const o = gltf.scene.getObjectByName(name); if (o) o.traverse((c) => { if (!m && c.isMesh) m = c; }); return m; };
  const props = new THREE.Group(); props.name = 'props';
  const out = { props, setTime() {} };
  const parts = [];
  let map = tex.wood;
  const saucer = meshOf('saucer'), cup = meshOf('cup');
  if (saucer && cup) {
    const place = new THREE.Matrix4().makeRotationY(PROPS.cup.rot).setPosition(PROPS.cup.x, 0, PROPS.cup.z).multiply(new THREE.Matrix4().makeScale(100, 100, 100));
    const lift = place.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.006, 0));
    parts.push(tinted(saucer.geometry.clone().applyMatrix4(place), 1.05, 1.03, 1.0, 1, 1));
    parts.push(tinted(cup.geometry.clone().applyMatrix4(lift), 1.05, 1.03, 1.0, 1, 1));
    parts.push(tinted(new THREE.CircleGeometry(0.0405, 24).rotateX(-Math.PI / 2).translate(0, 0.063, 0).applyMatrix4(place), 0.30, 0.105, 0.03, 0, 6));
    map = tex.tea;
  }
  // watch case: a plain gilt drum; its engraved face is a baked top view of the Poly Haven watch
  const W0 = PROPS.watch, wm = new THREE.Matrix4().makeRotationY(W0.rot).setPosition(W0.x, 0, W0.z);
  parts.push(tinted(new THREE.CylinderGeometry(3.0, 3.0, 0.9, 20).translate(0, 0.5, 0).applyMatrix4(wm), 0.5, 0.33, 0.12, 0, 5));
  const mat = setStencil(makeLitMaterial({ map, spec: 0.5, shine: 46, pool: 0.3, vtint: true }), 0);
  mat.side = THREE.DoubleSide;
  const solid = new THREE.Mesh(mergeGeometries(parts, false), mat); solid.name = 'teacup'; solid.renderOrder = 3;
  props.add(solid);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2).translate(0, 0, -0.9), new THREE.MeshBasicMaterial({ map: tex.watch, transparent: true, depthWrite: false, color: new THREE.Color(0.86, 0.84, 0.8) }));
  face.position.set(W0.x, 0.97, W0.z); face.rotation.y = W0.rot; face.renderOrder = 8; face.name = 'watch';
  props.add(face);
  // three hands as flat quads, re-posed on the CPU (the second hand ticks)
  const HANDS = [{ len: 0.62, tail: 0.08, w: 0.085, c: [0.05, 0.045, 0.04] }, { len: 0.9, tail: 0.1, w: 0.06, c: [0.05, 0.045, 0.04] }, { len: 0.96, tail: 0.22, w: 0.028, c: [0.45, 0.05, 0.04] }];
  const hg = new THREE.BufferGeometry(), hp = new Float32Array(HANDS.length * 12), hc = new Float32Array(HANDS.length * 12), hi = [];
  HANDS.forEach((h, k) => { for (let v = 0; v < 4; v++) hc.set(h.c, k * 12 + v * 3); hi.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3); });
  hg.setAttribute('position', new THREE.BufferAttribute(hp, 3)); hg.setAttribute('color', new THREE.BufferAttribute(hc, 3)); hg.setIndex(hi);
  const hands = new THREE.Mesh(hg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  hands.position.set(W0.x, 1.0, W0.z); hands.rotation.y = W0.rot; hands.renderOrder = 9; hands.frustumCulled = false; hands.name = 'watch-hands';
  props.add(hands);
  let lastKey = '';
  /** Shows elapsed seconds on the watch, starting from twelve o'clock. */
  out.setTime = (sec) => {
    const tick = Math.floor(sec), frac = sec - tick;
    const eased = tick + Math.min(1, frac * 6) ** 0.6;
    const key = eased.toFixed(3);
    if (key === lastKey) return;
    lastKey = key;
    const turns = [sec / 43200, sec / 3600, eased / 60];
    HANDS.forEach((h, k) => {
      const a = turns[k] * Math.PI * 2, dx = Math.sin(a), dz = -Math.cos(a), px = -dz * h.w, pz = dx * h.w, o = k * 12;
      hp.set([-dx * h.tail - px, 0.002 * k, -dz * h.tail - pz, dx * h.len - px * 0.5, 0.002 * k, dz * h.len - pz * 0.5, dx * h.len + px * 0.5, 0.002 * k, dz * h.len + pz * 0.5, -dx * h.tail + px, 0.002 * k, -dz * h.tail + pz], o);
    });
    hg.attributes.position.needsUpdate = true;
  };
  out.setTime(0);
  scene.add(props);
  return out;
}

const HI = { cards: 'cards.jpg', felt: 'felt.jpg' };
/** lowRes: start with the 2K card atlas and felt (software renderers upload those four times faster). */
export function loadTextures(renderer, onProgress, lowRes = false) {
  const loader = new THREE.TextureLoader();
  const names = { cards: lowRes ? 'cards_2k.jpg' : HI.cards, felt: lowRes ? 'felt_2k.jpg' : HI.felt, wood: 'wood.jpg', floor: 'floor.jpg', backdrop: 'backdrop.jpg', watch: 'watch.png', tea: 'tea.jpg' };
  const keys = Object.keys(names);
  let done = 0;
  return Promise.all(keys.map((k) => loader.loadAsync('./assets/' + names[k]).then((t) => { done++; onProgress && onProgress(done / keys.length); return t; }))).then((list) => {
    const tex = {}; keys.forEach((k, i) => { tex[k] = list[i]; list[i].colorSpace = THREE.SRGBColorSpace; });
    tex.cards.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    tex.cards.minFilter = THREE.LinearMipmapLinearFilter;
    tex.felt.minFilter = THREE.LinearMipmapNearestFilter;
    tex.wood.wrapS = tex.wood.wrapT = THREE.RepeatWrapping; tex.wood.minFilter = THREE.LinearMipmapNearestFilter;
    tex.floor.wrapS = tex.floor.wrapT = THREE.RepeatWrapping; tex.floor.minFilter = THREE.LinearMipmapNearestFilter;
    tex.backdrop.minFilter = THREE.LinearFilter; tex.backdrop.generateMipmaps = false;
    tex.watch.minFilter = THREE.LinearMipmapLinearFilter;
    tex.tea.flipY = false; tex.tea.minFilter = THREE.LinearMipmapNearestFilter; // glTF UV convention
    tex.lowRes = lowRes;
    return tex;
  });
}
/** Swaps in the full-resolution atlas and felt (used when a software renderer zooms in for a close look). */
export async function upgradeTextures(tex) {
  if (!tex.lowRes) return;
  tex.lowRes = false;
  const loader = new THREE.ImageLoader();
  for (const k of Object.keys(HI)) {
    try { const img = await loader.loadAsync('./assets/' + HI[k]); tex[k].dispose(); tex[k].image = img; tex[k].needsUpdate = true; } catch (e) { /* keep the 2K version */ }
  }
}
