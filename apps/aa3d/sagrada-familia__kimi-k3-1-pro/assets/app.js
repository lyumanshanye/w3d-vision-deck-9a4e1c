import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/* SAGRADA FAMÍLIA — an interpretive, dimensioned completion study.
   All architectural geometry is generated locally. One scene unit = one metre. */
const $ = (q) => document.querySelector(q);
const $$ = (q) => [...document.querySelectorAll(q)];
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
let interactionRendering = false, qualityTimer = 0;
function renderQuality(active) {
  interactionRendering = active; clearTimeout(qualityTimer);
  const apply = () => { const r = active ? .60 : Math.min(window.devicePixelRatio || 1, 1.5); if (Math.abs(renderer.getPixelRatio() - r) > .01) { renderer.setPixelRatio(r); renderer.setSize(innerWidth, innerHeight, false); } };
  if (active) apply(); else qualityTimer = setTimeout(apply, 650);
}
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xadc0b8, 0.00125);
const camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.08, 1400);
const natCamera = new THREE.PerspectiveCamera(47, 1, 0.1, 1400);
const passCamera = new THREE.PerspectiveCamera(47, 1, 0.1, 1400);
natCamera.position.set(230, 76, 105);
passCamera.position.set(-230, 76, -105);
natCamera.lookAt(29, 50, 0);
passCamera.lookAt(-29, 49, 0);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.075;
controls.minDistance = 2;
controls.maxDistance = 440;
controls.maxPolarAngle = Math.PI * 0.94;
controls.screenSpacePanning = true;
controls.enabled = false;
controls.addEventListener('start', () => renderQuality(true));
controls.addEventListener('end', () => renderQuality(false));

const exteriorGroup = new THREE.Group(); exteriorGroup.name = 'Complete exterior and towers';
const shellGroup = new THREE.Group(); shellGroup.name = 'Basilica envelope and glazing';
const interiorGroup = new THREE.Group(); interiorGroup.name = 'Forest nave and hyperboloid vaults';
const stairGroup = new THREE.Group(); stairGroup.name = 'Bell-tower spiral stair cutaway';
const contextGroup = new THREE.Group(); contextGroup.name = 'Barcelona plaza';
const inspectionGroup = new THREE.Group(); inspectionGroup.name = 'Defining geometry lines';
scene.add(contextGroup, exteriorGroup, shellGroup, interiorGroup, stairGroup, inspectionGroup);
interiorGroup.visible = false;
stairGroup.visible = false;

const SURFACES = Object.create(null);
const selectables = [];
const towers = [];
const patches = [];
const windowMaterials = [];
const columnRecords = [];
const vaultRecords = [];
const plannedObjects = [];
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpM = new THREE.Matrix4();
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
let seedState = 0x51a6ada;
function rand() { seedState = (1664525 * seedState + 1013904223) >>> 0; return seedState / 4294967296; }
function random(a = 1, b) { if (b === undefined) return rand() * a; return a + rand() * (b - a); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
function v3(x = 0, y = 0, z = 0) { return new THREE.Vector3(x, y, z); }
function tag(obj, id, label, family, description = '', data = {}) {
  const s = { id, label, family, description, data, object: obj };
  obj.userData.surface = s;
  SURFACES[id] = s;
  selectables.push(obj);
  return s;
}
function addMesh(geometry, material, parent, position, rotation, scale, shadows = true) {
  const m = new THREE.Mesh(geometry, material);
  if (position) m.position.set(...position);
  if (rotation) m.rotation.set(...rotation);
  if (scale) m.scale.set(...scale);
  m.castShadow = shadows;
  m.receiveShadow = shadows;
  parent.add(m);
  return m;
}
function consolidate(group, surfaceInfo = null) {
  // Merge static architectural detail by material while keeping the parent selectable.
  group.updateWorldMatrix(true, true);
  const inverse = group.matrixWorld.clone().invert();
  const buckets = new Map();
  const originals = [], preserved = [];
  group.traverse((o) => {
    if (o.isInstancedMesh) { preserved.push({ object: o, matrix: tmpM.multiplyMatrices(inverse, o.matrixWorld).clone() }); return; }
    if (!o.isMesh || Array.isArray(o.material)) return;
    const key = o.material.uuid + '|' + (o.userData.surface?.id || surfaceInfo?.id || '');
    if (!buckets.has(key)) buckets.set(key, { material: o.material, geos: [], cast: false, receive: false, surface: o.userData.surface || surfaceInfo });
    const b = buckets.get(key);
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(tmpM.multiplyMatrices(inverse, o.matrixWorld));
    b.geos.push(g); b.cast ||= o.castShadow; b.receive ||= o.receiveShadow; originals.push(o);
  });
  if (!originals.length) return group;
  group.clear();
  for (const p of preserved) { p.matrix.decompose(p.object.position, p.object.quaternion, p.object.scale); group.add(p.object); }
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false);
    if (!merged) continue;
    const m = new THREE.Mesh(merged, b.material);
    m.castShadow = b.cast; m.receiveShadow = b.receive;
    group.add(m);
    b.geos.forEach(g => g.dispose());
    if (b.surface) tag(m, b.surface.id, b.surface.label, b.surface.family, b.surface.description, b.surface.data || {});
  }
  return group;
}

// ---------- Locally generated ornamental and glazing textures ----------
function canvasTexture(c, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function stainedTexture(palette, seed = 1, rose = false) {
  const old = seedState; seedState = seed * 991 + 17;
  const c = document.createElement('canvas'); c.width = 384; c.height = 768;
  const x = c.getContext('2d');
  x.fillStyle = '#152927'; x.fillRect(0, 0, c.width, c.height);
  const cols = 8, rows = 17, cw = c.width / cols, ch = c.height / rows;
  const pts = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) pts.push({ x: i * cw + (i > 0 && i < cols ? random(-.32, .32) * cw : 0), y: j * ch + (j > 0 && j < rows ? random(-.28, .28) * ch : 0) });
  const fillTri = (a, b, d) => {
    const base = palette[Math.floor(rand() * palette.length)];
    x.fillStyle = base; x.strokeStyle = '#172a27'; x.lineWidth = 4.4;
    x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.lineTo(d.x, d.y); x.closePath(); x.fill(); x.stroke();
    x.fillStyle = `rgba(255,245,205,${random(.02, .18)})`; x.beginPath(); x.moveTo(a.x, a.y); x.lineTo(b.x, b.y); x.lineTo((a.x + b.x + d.x) / 3, (a.y + b.y + d.y) / 3); x.closePath(); x.fill();
  };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = pts[j * (cols + 1) + i], b = pts[j * (cols + 1) + i + 1], d = pts[(j + 1) * (cols + 1) + i], e = pts[(j + 1) * (cols + 1) + i + 1];
    if (rand() > .5) { fillTri(a, b, d); fillTri(b, e, d); } else { fillTri(a, b, e); fillTri(a, e, d); }
  }
  // Botanical stems and Gaudí-like coloured star medallions are leaded into the field.
  x.lineWidth = 7; x.strokeStyle = '#182b26';
  for (let k = 0; k < 3; k++) {
    const cy = 165 + k * 225, cx = 192 + (k % 2 ? 60 : -45);
    x.beginPath(); x.arc(cx, cy, 62, 0, Math.PI * 2); x.stroke();
    for (let n = 0; n < 12; n++) {
      const a0 = n / 12 * Math.PI * 2, a1 = (n + 1) / 12 * Math.PI * 2;
      x.fillStyle = palette[(n + k) % palette.length]; x.strokeStyle = '#1b2a24'; x.lineWidth = 3;
      x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a0) * 60, cy + Math.sin(a0) * 60); x.lineTo(cx + Math.cos(a1) * 60, cy + Math.sin(a1) * 60); x.closePath(); x.fill(); x.stroke();
    }
    x.fillStyle = '#f2cf75'; x.beginPath(); x.arc(cx, cy, 13, 0, Math.PI * 2); x.fill(); x.stroke();
  }
  x.strokeStyle = '#e3b862'; x.lineWidth = 3; x.globalAlpha = .65;
  x.beginPath(); x.moveTo(192, 0); x.bezierCurveTo(80, 210, 310, 430, 190, 768); x.stroke();
  x.globalAlpha = 1; x.strokeStyle = '#101e1c'; x.lineWidth = 14; x.strokeRect(2, 2, 380, 764);
  if (rose) { x.globalCompositeOperation = 'saturation'; x.fillStyle = '#ffffff'; x.fillRect(0, 0, 384, 768); }
  seedState = old;
  return canvasTexture(c);
}
function lightPatchTexture(palette, seed) {
  const old = seedState; seedState = seed * 313 + 9;
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const x = c.getContext('2d');
  for (let j = 0; j < 13; j++) for (let i = 0; i < 7; i++) {
    const px = i * 40 + random(-12, 12), py = j * 42 + random(-12, 12);
    x.fillStyle = palette[Math.floor(rand() * palette.length)];
    x.globalAlpha = random(.55, .95);
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + random(30, 55), py + random(-5, 9)); x.lineTo(px + random(24, 52), py + random(30, 52)); x.lineTo(px + random(-7, 8), py + random(25, 48)); x.closePath(); x.fill();
  }
  x.globalCompositeOperation = 'destination-in';
  const g = x.createRadialGradient(128, 256, 40, 128, 256, 255); g.addColorStop(0, 'rgba(255,255,255,.96)'); g.addColorStop(.58, 'rgba(255,255,255,.76)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 512); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  seedState = old;
  return canvasTexture(c);
}
function inscriptionTexture(text = 'SANCTUS · HOSANNA · ', bg = '#a55d35', fg = '#f2d18b') {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, 1024, 128);
  for (let i = 0; i < 170; i++) { x.fillStyle = `rgba(255,255,255,${random(0, .08)})`; x.fillRect(random(1024), random(128), random(2, 12), random(2, 10)); }
  x.fillStyle = fg; x.font = 'bold 47px Georgia'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 0; i < 4; i++) x.fillText(text, i * 300 + 60, 65);
  return canvasTexture(c, true);
}
function doorTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 768; const x = c.getContext('2d');
  x.fillStyle = '#4c4434'; x.fillRect(0, 0, 512, 768);
  const words = ['JESUS', 'SANCTUS', 'PASSIÓ', 'AMOR', 'FILL', 'PARE', 'ESPERIT', 'PAU', 'VERITAT', 'VITA', 'LLUM', 'SILENCI'];
  x.font = 'bold 27px Georgia'; x.textAlign = 'center';
  for (let j = 0; j < 21; j++) for (let i = 0; i < 5; i++) { x.fillStyle = rand() > .82 ? '#d1b77e' : '#928063'; x.fillText(words[(i + j * 3) % words.length], 55 + i * 103 + random(-10, 10), 38 + j * 35, 100); }
  x.strokeStyle = '#292c25'; x.lineWidth = 9; x.strokeRect(5, 5, 502, 758); x.beginPath(); x.moveTo(256, 0); x.lineTo(256, 768); x.stroke();
  return canvasTexture(c);
}
const warmPalette = ['#f6bf45', '#e67b35', '#bb3931', '#f6dd83', '#d95732', '#873641', '#f3a537'];
const coolPalette = ['#247b96', '#294e9b', '#3da598', '#7ec6b3', '#554994', '#2a7b6e', '#b5cfba'];
const glassTextures = [stainedTexture(warmPalette, 2), stainedTexture(warmPalette, 8), stainedTexture(coolPalette, 5), stainedTexture(coolPalette, 11)];
const patchTextures = [lightPatchTexture(warmPalette, 7), lightPatchTexture(coolPalette, 13)];
const sanctusTex = inscriptionTexture();
const passionDoorTex = doorTexture();

// ---------- PBR material library (CC0 maps, copied locally) ----------
const texLoader = new THREE.TextureLoader();
function pbr(path, repeatX = 1, repeatY = 1) {
  const base = `./assets/textures/${path}_1K-JPG_`;
  const color = texLoader.load(base + 'Color.jpg'); color.colorSpace = THREE.SRGBColorSpace;
  const normal = texLoader.load(base + 'NormalGL.jpg');
  const rough = texLoader.load(base + 'Roughness.jpg');
  [color, normal, rough].forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeatX, repeatY); t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); });
  return { map: color, normalMap: normal, roughnessMap: rough };
}
const stonePBR = pbr('Concrete031', 2.2, 3.4);
const marblePBR = pbr('Marble012', 12, 20);
const pavingPBR = pbr('PavingStones070', 48, 48);
const MAT = {
  stone: new THREE.MeshLambertMaterial({ map: stonePBR.map, color: 0xf0d0a0 }),
  stoneLight: new THREE.MeshLambertMaterial({ map: stonePBR.map, color: 0xffe5b8 }),
  stoneDark: new THREE.MeshLambertMaterial({ map: stonePBR.map, color: 0x9b896d }),
  passion: new THREE.MeshLambertMaterial({ map: stonePBR.map, color: 0xf0e4d0 }),
  sculpture: new THREE.MeshLambertMaterial({ map: stonePBR.map, color: 0xdfb67d }),
  vault: new THREE.MeshLambertMaterial({ color: 0xf0dfb9, vertexColors: true, side: THREE.DoubleSide }),
  rib: new THREE.MeshStandardMaterial({ color: 0xc7a362, roughness: .63, metalness: .08 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xd9b65d, roughness: .32, metalness: .55 }),
  bronze: new THREE.MeshStandardMaterial({ color: 0x625c3f, roughness: .6, metalness: .45 }),
  dark: new THREE.MeshLambertMaterial({ color: 0x17211d }),
  recess: new THREE.MeshLambertMaterial({ color: 0x1c211c }),
  mosaicBlue: new THREE.MeshStandardMaterial({ color: 0x43849b, roughness: .28, metalness: .15 }),
  mosaicGreen: new THREE.MeshStandardMaterial({ color: 0x4e8061, roughness: .35, metalness: .08 }),
  mosaicRed: new THREE.MeshStandardMaterial({ color: 0xa54c39, roughness: .35, metalness: .1 }),
  mosaicWhite: new THREE.MeshStandardMaterial({ color: 0xf0e5c8, roughness: .28, metalness: .08 }),
  wood: new THREE.MeshLambertMaterial({ color: 0x4f3625 }),
  foliage: new THREE.MeshLambertMaterial({ color: 0x355e43, flatShading: true }),
  cypress: new THREE.MeshLambertMaterial({ color: 0x497450, flatShading: true }),
  dove: new THREE.MeshLambertMaterial({ color: 0xf4ead2, flatShading: true }),
  floor: new THREE.MeshLambertMaterial({ map: marblePBR.map, color: 0xc7bda8 }),
  paving: new THREE.MeshLambertMaterial({ map: pavingPBR.map, color: 0x8f897a }),
  water: new THREE.MeshStandardMaterial({ color: 0x537d77, roughness: .18, metalness: .35, transparent: true, opacity: .86 }),
  redGranite: new THREE.MeshLambertMaterial({ map: stonePBR.map, color: 0x8b4f43 }),
  basalt: new THREE.MeshLambertMaterial({ map: stonePBR.map, color: 0x70736b }),
  paleGranite: new THREE.MeshLambertMaterial({ map: stonePBR.map, color: 0xe4d3b0 }),
  porphyry: new THREE.MeshLambertMaterial({ map: stonePBR.map, color: 0x70494c }),
};
MAT.sanctus = new THREE.MeshLambertMaterial({ map: sanctusTex, color: 0xffffff });
MAT.door = new THREE.MeshLambertMaterial({ map: passionDoorTex, color: 0xb9ab8b });
MAT.towerWarm = new THREE.MeshLambertMaterial({ color: 0x705a38 });
MAT.towerLight = new THREE.MeshLambertMaterial({ color: 0x8b7754 });
MAT.maryTower = new THREE.MeshLambertMaterial({ color: 0x829b9e });
MAT.jesusTower = new THREE.MeshLambertMaterial({ color: 0xa8946c });
MAT.towerPassion = new THREE.MeshLambertMaterial({ color: 0x666058 });
for (let i = 0; i < 4; i++) {
  const m = new THREE.MeshBasicMaterial({ map: glassTextures[i], color: 0xffffff, side: THREE.DoubleSide });
  MAT[`glass${i}`] = m; windowMaterials.push(m);
}

// Lighting and atmosphere are live, driven by the same solar control as the colour projections.
const hemi = new THREE.HemisphereLight(0xe5edf0, 0x6b5b48, 1.05); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffedce, 2.4); sun.position.set(140, 170, 40); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024); sun.shadow.camera.left = -105; sun.shadow.camera.right = 105; sun.shadow.camera.top = 120; sun.shadow.camera.bottom = -95; sun.shadow.camera.near = 20; sun.shadow.camera.far = 470; sun.shadow.bias = -0.00022; sun.shadow.normalBias = .18; scene.add(sun, sun.target);
const fill = new THREE.DirectionalLight(0xa9c6d1, .45); fill.position.set(-90, 80, -100); scene.add(fill);
const interiorFill = new THREE.PointLight(0xffd798, 320, 90, 1.4); interiorFill.position.set(0, 32, -4); scene.add(interiorFill);
const altarLight = new THREE.PointLight(0xe5dbc4, 180, 60, 1.6); altarLight.position.set(0, 14, 32); scene.add(altarLight);
const coloredLights = [];
for (let i = 0; i < 4; i++) {
  const l = new THREE.SpotLight(i < 2 ? warmPalette[i] : coolPalette[i - 2], 0, 75, .46, .75, 1.25);
  l.position.set(i < 2 ? 21 : -21, 20, i % 2 ? 19 : -16);
  l.target.position.set(0, 8, l.position.z - 5); scene.add(l, l.target); coloredLights.push(l);
}
const skyUniforms = { sunDir: { value: v3(1, 1, 0).normalize() }, day: { value: 1 }, dusk: { value: 0 }, topColor: { value: new THREE.Color(0x5b8ea6) }, horizonColor: { value: new THREE.Color(0xdac8a7) } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 18), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
  vertexShader: `varying vec3 vDir; void main(){vDir=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `varying vec3 vDir; uniform vec3 sunDir; uniform float day; uniform float dusk; uniform vec3 topColor; uniform vec3 horizonColor;
    void main(){vec3 d=normalize(vDir);float h=clamp(d.y*2.4,0.,1.);vec3 col=mix(horizonColor,topColor,h);
      float sd=dot(d,normalize(sunDir));float disc=smoothstep(.9992,.99965,sd);float halo=smoothstep(.55,1.,sd)*.13;
      col+=vec3(1.,.73,.40)*(disc*2.2+halo)*(day*.8+.2);col=mix(col,vec3(.17,.21,.27),dusk*.22);gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
}));
sky.frustumCulled = false; scene.add(sky);
new HDRLoader().load('./assets/lighting/autumn_field_puresky_1k.hdr', (hdr) => { hdr.mapping = THREE.EquirectangularReflectionMapping; scene.environment = hdr; scene.environmentIntensity = .28; }, undefined, () => {});

// ---------- Reusable architectural geometry ----------
function pointedArchPoints(w, h, base = 0, depth = 0, segments = 12) {
  const pts = [];
  pts.push(v3(-w / 2, base, depth), v3(-w / 2, base + h * .5, depth));
  const left = new THREE.QuadraticBezierCurve3(v3(-w / 2, base + h * .5, depth), v3(-w / 2, base + h * .83, depth), v3(0, base + h, depth));
  const right = new THREE.QuadraticBezierCurve3(v3(0, base + h, depth), v3(w / 2, base + h * .83, depth), v3(w / 2, base + h * .5, depth));
  pts.push(...left.getPoints(segments).slice(1), ...right.getPoints(segments).slice(1), v3(w / 2, base, depth));
  return pts;
}
function archTube(w, h, radius, base = 0, depth = 0, tubular = 48) {
  const curve = new THREE.CatmullRomCurve3(pointedArchPoints(w, h, base, depth), false, 'centripetal');
  return new THREE.TubeGeometry(curve, tubular, radius, 6, false);
}
function normalizeUV(g) {
  g.computeBoundingBox(); const b = g.boundingBox; const size = b.getSize(v3()); const p = g.attributes.position; const uv = g.attributes.uv;
  if (!uv) return g;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - b.min.x) / (size.x || 1), (p.getY(i) - b.min.y) / (size.y || 1));
  uv.needsUpdate = true; return g;
}
function archGeometry(w, h) {
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h * .5);
  s.quadraticCurveTo(-w / 2, h * .83, 0, h); s.quadraticCurveTo(w / 2, h * .83, w / 2, h * .5); s.lineTo(w / 2, 0); s.closePath();
  return normalizeUV(new THREE.ShapeGeometry(s, 16));
}
function cylinderBetween(a, b, r0, r1, material, parent, radial = 8, shadows = true) {
  const d = b.clone().sub(a), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, radial, 1, false);
  const m = addMesh(g, material, parent, null, null, null, shadows);
  m.position.copy(a).add(b).multiplyScalar(.5); m.quaternion.setFromUnitVectors(Y_AXIS, d.normalize());
  return m;
}
function boxBetween(a, b, width, depth, material, parent, shadows = true) {
  const d = b.clone().sub(a), len = d.length();
  const m = addMesh(new THREE.BoxGeometry(width, len, depth), material, parent, null, null, null, shadows);
  m.position.copy(a).add(b).multiplyScalar(.5); m.quaternion.setFromUnitVectors(Y_AXIS, d.normalize()); return m;
}
function taperedTube(curve, r0, r1, segments = 12, radial = 8) {
  const frames = curve.computeFrenetFrames(segments, false);
  const pos = [], norm = [], uv = [], idx = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, p = curve.getPointAt(t), r = lerp(r0, r1, smooth(t));
    for (let j = 0; j <= radial; j++) {
      const a = j / radial * Math.PI * 2, n = frames.normals[i].clone().multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
      pos.push(p.x + n.x * r, p.y + n.y * r, p.z + n.z * r); norm.push(n.x, n.y, n.z); uv.push(j / radial, t);
      if (i < segments && j < radial) { const k = i * (radial + 1) + j; idx.push(k, k + radial + 1, k + 1, k + 1, k + radial + 1, k + radial + 2); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
function lineObject(points, color = 0xf0ce79, opacity = .95, closed = false) {
  const g = new THREE.BufferGeometry().setFromPoints(points);
  const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false });
  const l = closed ? new THREE.LineLoop(g, m) : new THREE.Line(g, m); l.renderOrder = 50; return l;
}
function starShape(points = 12, r1 = 4, r2 = 1.8) {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) { const a = i / (points * 2) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? r2 : r1; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (!i) s.moveTo(x, y); else s.lineTo(x, y); }
  s.closePath(); return s;
}
function makeHuman(parent, x, y, z, scale = 1, material = MAT.dark, angle = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(scale); g.rotation.y = angle; parent.add(g);
  addMesh(new THREE.CapsuleGeometry(.18, .58, 3, 6), material, g, [0, 1.05, 0], null, null, false);
  addMesh(new THREE.IcosahedronGeometry(.145, 1), material, g, [0, 1.62, 0], null, null, false);
  cylinderBetween(v3(-.1, .76, 0), v3(-.13, .06, .03), .075, .055, material, g, 6, false);
  cylinderBetween(v3(.1, .76, 0), v3(.14, .06, -.03), .075, .055, material, g, 6, false);
  return g;
}
function crossMesh(parent, y, height, arm, material, depth = .65) {
  const g = new THREE.Group(); g.position.y = y; parent.add(g);
  addMesh(new THREE.BoxGeometry(depth, height, depth), material, g, [0, height / 2, 0]);
  addMesh(new THREE.BoxGeometry(arm * 2 + depth, depth, depth), material, g, [0, height * .64, 0]);
  addMesh(new THREE.BoxGeometry(depth, depth, arm * 2 + depth), material, g, [0, height * .64, 0]);
  return g;
}

// ---------- Ground, plaza and Barcelona context ----------
const ground = addMesh(new THREE.PlaneGeometry(620, 620), MAT.paving, contextGroup, [0, -.18, 0], [-Math.PI / 2, 0, 0], null, false);
ground.receiveShadow = true;
const cityCanvas = document.createElement('canvas'); cityCanvas.width = cityCanvas.height = 256;
{
  const x = cityCanvas.getContext('2d'); x.fillStyle = '#b7a78c'; x.fillRect(0, 0, 256, 256);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 6; i++) { x.fillStyle = '#665f53'; x.fillRect(12 + i * 42, 12 + j * 32, 19, 18); x.fillStyle = '#d4c4a5'; x.fillRect(12 + i * 42, 30 + j * 32, 19, 3); }
  x.strokeStyle = '#9b8c75'; x.lineWidth = 2; for (let i = 0; i < 8; i++) { x.beginPath(); x.moveTo(0, i * 32); x.lineTo(256, i * 32); x.stroke(); }
}
const cityTex = canvasTexture(cityCanvas, true); cityTex.repeat.set(2, 2);
const cityMat = new THREE.MeshStandardMaterial({ map: cityTex, color: 0xd0c0a3, roughness: .92 });
const cityRoof = new THREE.MeshStandardMaterial({ color: 0x9a765d, roughness: .96 });
const city = new THREE.Group(); contextGroup.add(city);
for (let ix = -4; ix <= 4; ix++) for (let iz = -4; iz <= 4; iz++) {
  if (Math.abs(ix) < 3 && Math.abs(iz) < 3) continue;
  if (rand() < .18) continue;
  const x = ix * 53 + random(-5, 5), z = iz * 53 + random(-5, 5), h = random(11, 26), w = random(29, 40), d = random(29, 40);
  addMesh(new THREE.BoxGeometry(w, h, d), cityMat, city, [x, h / 2 - .05, z], null, null, false);
  addMesh(new THREE.BoxGeometry(w + .5, .65, d + .5), cityRoof, city, [x, h, z], null, null, false);
  if (rand() > .45) addMesh(new THREE.BoxGeometry(w * .28, 2.4, d * .32), cityRoof, city, [x + w * .15, h + 1.4, z - d * .12], null, null, false);
}
consolidate(city);
const plaza = new THREE.Group(); contextGroup.add(plaza);
// Broad steps and a slightly raised cruciform stone platform.
addMesh(new THREE.BoxGeometry(51, .35, 94), MAT.stoneDark, plaza, [0, -.01, -4]);
addMesh(new THREE.BoxGeometry(75, .35, 49), MAT.stoneDark, plaza, [0, -.01, 0]);
for (let i = 0; i < 4; i++) {
  addMesh(new THREE.BoxGeometry(2.2, .18, 58 - i * 1.2), MAT.stone, plaza, [37.5 + i * 1.2, .02 + i * .07, 0], null, null, false);
  addMesh(new THREE.BoxGeometry(2.2, .18, 58 - i * 1.2), MAT.passion, plaza, [-37.5 - i * 1.2, .02 + i * .07, 0], null, null, false);
}
// Nativity-side pond, an intentional quiet reflecting foreground.
addMesh(new THREE.BoxGeometry(26, .28, 52), MAT.stoneDark, plaza, [71, -.02, 2], null, null, false);
addMesh(new THREE.PlaneGeometry(24.8, 50.8), MAT.water, plaza, [71, .15, 2], [-Math.PI / 2, 0, 0], null, false);
const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4a35, roughness: 1 });
function tree(parent, x, z, s = 1) {
  addMesh(new THREE.CylinderGeometry(.25 * s, .38 * s, 4.2 * s, 7), trunkMat, parent, [x, 2.1 * s, z], null, null, false);
  for (let k = 0; k < 7; k++) addMesh(new THREE.IcosahedronGeometry(random(1.4, 2.25) * s, 1), MAT.foliage, parent, [x + random(-1.6, 1.6) * s, random(4.1, 6.3) * s, z + random(-1.6, 1.6) * s], [random(2), random(2), random(2)], null, false);
}
for (let i = 0; i < 25; i++) { const side = i % 2 ? 1 : -1; tree(plaza, side * random(52, 94), random(-66, 66), random(.8, 1.25)); }
for (let i = 0; i < 15; i++) tree(plaza, random(-90, 90), i % 2 ? random(60, 88) : random(-88, -66), random(.75, 1.15));
for (let i = 0; i < 28; i++) makeHuman(plaza, random(-53, 53), .15, random(47, 60), random(.93, 1.06), i % 3 ? MAT.dark : MAT.bronze, random(Math.PI * 2));
consolidate(plaza);

// ---------- Basilica floor, walls, windows and roofs ----------
const floorMain = addMesh(new THREE.BoxGeometry(46, .35, 100), MAT.floor, shellGroup, [0, .02, -8]);
const floorTransept = addMesh(new THREE.BoxGeometry(70, .35, 45), MAT.floor, shellGroup, [0, .025, 0]);
addMesh(new THREE.CylinderGeometry(23, 23, .35, 48, 1, false, Math.PI, Math.PI), MAT.floor, shellGroup, [0, .02, -41]);
// Floor inlays make the nave axis and crossing legible at eye level.
const inlay = new THREE.Group(); shellGroup.add(inlay);
for (const x of [-7.5, -3.8, 3.8, 7.5, -15.5, 15.5]) addMesh(new THREE.BoxGeometry(.075, .018, 91), MAT.rib, inlay, [x, .21, -5], null, null, false);
for (let z = -40; z <= 40; z += 12) addMesh(new THREE.BoxGeometry(43, .018, .07), MAT.stoneDark, inlay, [0, .215, z], null, null, false);
for (const r of [5.2, 8.4, 12.8]) addMesh(new THREE.TorusGeometry(r, .065, 5, 80), MAT.rib, inlay, [0, .23, 0], [-Math.PI / 2, 0, 0], null, false);
consolidate(inlay);

function glassMaterialFor(side, index = 0) { return MAT[`glass${side > 0 ? (index % 2) : (2 + index % 2)}`]; }
function buildNaveWall(side, clerestory = false) {
  const group = new THREE.Group();
  const x = side * (clerestory ? 11.2 : 22.5), h = clerestory ? 17 : 26, y0 = clerestory ? 26 : 0;
  group.position.set(x, y0, 0); group.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; shellGroup.add(group);
  const wallMat = clerestory ? MAT.stoneLight : MAT.stone;
  const length = 84, bays = 7, step = 12;
  for (let i = 0; i <= bays; i++) {
    const u = -length / 2 + i * step;
    addMesh(new THREE.BoxGeometry(clerestory ? 1.25 : 1.8, h, clerestory ? 1.05 : 1.4), wallMat, group, [u, h / 2, 0]);
    if (!clerestory) addMesh(new THREE.BoxGeometry(2.2, 29, 3), MAT.stoneDark, group, [u, 14.5, side * 1.1]);
  }
  const wh = clerestory ? 11.5 : 16, wb = clerestory ? 2.6 : 5;
  for (let i = 0; i < bays; i++) {
    const u = -length / 2 + step * (i + .5), ww = clerestory ? 8.4 : 8.8;
    addMesh(new THREE.BoxGeometry(step, wb, 1.2), wallMat, group, [u, wb / 2, 0]);
    addMesh(new THREE.BoxGeometry(step, h - wb - wh, 1.2), wallMat, group, [u, wb + wh + (h - wb - wh) / 2, 0]);
    const pane = addMesh(archGeometry(ww, wh), glassMaterialFor(side, i), group, [u, wb, .08], null, null, false);
    tag(pane, `glass-${clerestory ? 'clerestory' : 'aisle'}-${side}-${i}`, `${side > 0 ? 'Nativity' : 'Passion'} ${clerestory ? 'clerestory' : 'aisle'} glass ${i + 1}`, 'Leaded stained glass', 'Coloured triangular glass pieces and lead cames filter the moving sun. East and west palettes alternate warm and cool light.', { side, palette: side > 0 ? 'amber · ruby · honey' : 'cobalt · emerald · violet' });
    addMesh(archTube(ww + .5, wh + .35, clerestory ? .14 : .2, wb, .35), wallMat, group, [u, 0, 0]);
    // A central mullion and two transoms give the panes architectural scale.
    addMesh(new THREE.BoxGeometry(.16, wh * .78, .22), MAT.stoneDark, group, [u, wb + wh * .39, .35]);
    addMesh(new THREE.BoxGeometry(ww * .86, .14, .22), MAT.stoneDark, group, [u, wb + wh * .42, .35]);
  }
  addMesh(new THREE.BoxGeometry(length + 2, .55, 1.7), wallMat, group, [0, h, 0]);
  consolidate(group);
  return group;
}
buildNaveWall(1, false); buildNaveWall(-1, false); buildNaveWall(1, true); buildNaveWall(-1, true);

const roofGroup = new THREE.Group(); exteriorGroup.add(roofGroup);
function gableRoof(length, halfSpan, eaveY, ridgeY, centerX, centerZ, alongX = false) {
  const g = new THREE.Group(); g.position.set(centerX, 0, centerZ); if (alongX) g.rotation.y = Math.PI / 2; roofGroup.add(g);
  const slope = Math.hypot(halfSpan, ridgeY - eaveY), angle = Math.atan2(ridgeY - eaveY, halfSpan);
  addMesh(new THREE.BoxGeometry(slope, .55, length), MAT.stoneDark, g, [halfSpan / 2, (eaveY + ridgeY) / 2, 0], [0, 0, -angle]);
  addMesh(new THREE.BoxGeometry(slope, .55, length), MAT.stoneDark, g, [-halfSpan / 2, (eaveY + ridgeY) / 2, 0], [0, 0, angle]);
  addMesh(new THREE.BoxGeometry(.42, .55, length), MAT.rib, g, [0, ridgeY + .15, 0]);
  for (let z = -length / 2 + 3; z < length / 2; z += 6) {
    addMesh(new THREE.BoxGeometry(slope, .11, .12), MAT.stoneLight, g, [halfSpan / 2, (eaveY + ridgeY) / 2 + .36, z], [0, 0, -angle], null, false);
    addMesh(new THREE.BoxGeometry(slope, .11, .12), MAT.stoneLight, g, [-halfSpan / 2, (eaveY + ridgeY) / 2 + .36, z], [0, 0, angle], null, false);
  }
  return g;
}
gableRoof(86, 11.5, 43, 49, 0, 0);
gableRoof(86, 11.7, 28, 34, 17, 0);
gableRoof(86, 11.7, 28, 34, -17, 0);
gableRoof(68, 11.4, 43, 49, 0, 0, true);
gableRoof(70, 11.3, 28, 34, 0, 17, true);
gableRoof(70, 11.3, 28, 34, 0, -17, true);
consolidate(roofGroup);
// Apse: a ring of chapels beneath a faceted half-cone and Mary's tower.
for (let i = 0; i <= 10; i++) {
  const a = Math.PI + i / 10 * Math.PI, x = Math.sin(a) * 22, z = -41 + Math.cos(a) * 22;
  const pier = addMesh(new THREE.BoxGeometry(2, 27, 2.4), MAT.stone, exteriorGroup, [x, 13.5, z], [0, a, 0]);
  if (i < 10) {
    const a2 = Math.PI + (i + .5) / 10 * Math.PI, xx = Math.sin(a2) * 22, zz = -41 + Math.cos(a2) * 22;
    const pane = addMesh(archGeometry(5.4, 15), glassMaterialFor(-1, i), exteriorGroup, [xx, 5, zz], [0, a2, 0], null, false);
    tag(pane, `apse-glass-${i}`, `Apse chapel glass ${i + 1}`, 'Leaded stained glass', 'A ring of chapel windows around the apse and Mary tower.', { palette: 'cobalt · pearl · gold' });
  }
}
addMesh(new THREE.ConeGeometry(24, 14, 40, 1, false, Math.PI, Math.PI), MAT.stoneDark, exteriorGroup, [0, 34, -41]);
// Small glazed roof lanterns repeat the hyperboloid oculi outside.
const roofLanterns = new THREE.Group(); exteriorGroup.add(roofLanterns);
for (const x of [-17, 0, 17]) for (let z = -36; z <= 36; z += 12) {
  if (x === 0 && Math.abs(z) < 13) continue;
  const y = x === 0 ? 49 : 34;
  addMesh(new THREE.CylinderGeometry(1.25, 2.3, 3.2, 8, 1, true), MAT.stoneLight, roofLanterns, [x, y + 1.5, z]);
  addMesh(new THREE.ConeGeometry(1.4, 2.7, 8), x === 0 ? MAT.mosaicGreen : MAT.mosaicBlue, roofLanterns, [x, y + 4.4, z]);
  addMesh(new THREE.SphereGeometry(.28, 8, 6), MAT.gold, roofLanterns, [x, y + 5.9, z]);
}
consolidate(roofLanterns);

// ---------- Eighteen-tower intended composition ----------
function towerShellGeometry({ y0, y1, profile, radial = 36, step = 1.9, rows = [], openings = 8, holeH = 6, holeA = .17, phase = 0, holes = true, radialScale = 1 }) {
  const ny = Math.max(8, Math.ceil((y1 - y0) / step)), pos = [], uv = [], idx = [];
  for (let i = 0; i <= ny; i++) {
    const y = lerp(y0, y1, i / ny), r = profile(y) * radialScale;
    for (let j = 0; j <= radial; j++) { const a = j / radial * Math.PI * 2; pos.push(Math.cos(a) * r, y, Math.sin(a) * r); uv.push(j / radial * 3, (y - y0) / 8); }
  }
  const inHole = (a, y) => {
    if (!holes) return false;
    for (const ry of rows) {
      const dy = y - ry, hh = holeH * .5;
      if (Math.abs(dy) > hh) continue;
      const nearest = Math.round((a - phase) / (Math.PI * 2 / openings)) * (Math.PI * 2 / openings) + phase;
      let da = Math.abs(a - nearest); da = Math.min(da, Math.PI * 2 - da);
      let width = holeA;
      if (dy > hh * .38) width *= clamp((hh - dy) / (hh * .62), 0, 1);
      if (dy < -hh * .72) width *= .82;
      if (da < width) return true;
    }
    return false;
  };
  for (let i = 0; i < ny; i++) for (let j = 0; j < radial; j++) {
    const a = (j + .5) / radial * Math.PI * 2, y = lerp(y0, y1, (i + .5) / ny);
    if (inHole(a, y)) continue;
    const k = i * (radial + 1) + j; idx.push(k, k + radial + 1, k + 1, k + 1, k + radial + 1, k + radial + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  g.computeBoundingSphere(); return g;
}
function towerRingInstances(group, profile, ys, material = MAT.stoneLight, tube = .026) {
  const geo = new THREE.TorusGeometry(1, tube, 3, 24); geo.rotateX(Math.PI / 2);
  const inst = new THREE.InstancedMesh(geo, material, ys.length); inst.userData.detail = 'rings'; inst.castShadow = true; inst.receiveShadow = false;
  ys.forEach((y, i) => { const r = profile(y) * 1.015; tmpM.compose(v3(0, y, 0), new THREE.Quaternion(), v3(r, r, r)); inst.setMatrixAt(i, tmpM); });
  group.add(inst); return inst;
}
function windowFrameInstances(group, profile, rows, openings, holeH, phase = 0, material = MAT.stoneDark, width = .7) {
  const count = rows.length * openings, geo = new THREE.TorusGeometry(1, .085, 3, 12);
  const inst = new THREE.InstancedMesh(geo, material, count); inst.userData.detail = 'frames'; inst.castShadow = true; inst.receiveShadow = false;
  let k = 0;
  for (const y of rows) for (let j = 0; j < openings; j++) {
    const a = phase + j / openings * Math.PI * 2, r = profile(y) * 1.006;
    const p = v3(Math.cos(a) * r, y, Math.sin(a) * r), q = new THREE.Quaternion().setFromUnitVectors(Z_AXIS, v3(Math.cos(a), 0, Math.sin(a)));
    tmpM.compose(p, q, v3(width, holeH * .49, width)); inst.setMatrixAt(k++, tmpM);
  }
  group.add(inst); return inst;
}
function pinnacleApostle(group, H, material, index) {
  addMesh(new THREE.SphereGeometry(1, 16, 12), material, group, [0, H - 10, 0], null, [1.85, 2.65, 1.85]);
  addMesh(new THREE.CylinderGeometry(1.95, 1.95, 2.5, 24, 1, true), MAT.sanctus, group, [0, H - 10.3, 0]);
  addMesh(new THREE.ConeGeometry(1.65, 4.6, 6), index % 3 === 0 ? MAT.mosaicGreen : index % 3 === 1 ? MAT.mosaicRed : MAT.mosaicBlue, group, [0, H - 5.8, 0], [0, index * .37, 0]);
  addMesh(new THREE.SphereGeometry(.52, 10, 8), MAT.gold, group, [0, H - 3.25, 0]);
  crossMesh(group, H - 3, 3, .72, MAT.gold, .24);
}
function apostleTower({ facade, index, x, z, H, planned = false }) {
  const group = new THREE.Group(); group.position.set(x, 0, z); group.name = `${facade} apostle tower ${index + 1}`; exteriorGroup.add(group);
  const baseR = 3.85 + index * .12, shaftTop = H - 13;
  const profile = (y) => { const t = clamp((y - 20) / (shaftTop - 20), 0, 1); return baseR * Math.pow(1 - .69 * t, .74) * (1 + .055 * Math.sin(t * Math.PI)); };
  const rows = []; for (let y = 33; y < shaftTop - 4; y += 10.5) rows.push(y);
  const opts = { y0: 20, y1: shaftTop, profile, rows, openings: 8, holeH: 6.4, holeA: .155, phase: Math.PI / 8, radial: 40 };
  const shell = addMesh(towerShellGeometry(opts), facade === 'Passion' ? MAT.towerPassion : MAT.towerWarm, group);
  shell.receiveShadow = false;
  const tower = { id: `apostle-${facade.toLowerCase()}-${index}`, kind: 'apostle', name: `${facade} · Apostle ${index + 1}`, shortName: `A${towers.filter(t => t.kind === 'apostle').length + 1}`, H, x, z, group, planned, status: planned ? 'Proposed · Glory facade' : 'Standing fabric', facade, profile, y0: 20, y1: shaftTop };
  towers.push(tower);
  const desc = `A perforated bell tower in the twelve-apostle ring. The narrowing profile follows r(t) = r₀(1 − κt)ᵖ; elongated openings lighten the shaft and carry the stair and bell chamber.`;
  tag(shell, tower.id, tower.name, 'Paraboloid bell tower', desc, { type: 'tower', tower, profileType: 'parabolic', baseR });
  addMesh(towerShellGeometry({ ...opts, holes: false, radialScale: .93, radial: 20, step: 4 }), MAT.recess, group, null, null, null, false);
  addMesh(new THREE.CylinderGeometry(baseR * .92, baseR * 1.08, 21, 16), facade === 'Passion' ? MAT.passion : MAT.stone, group, [0, 10.5, 0]);
  towerRingInstances(group, profile, [23, ...rows.map(y => y - 4.3), shaftTop], MAT.stoneLight);
  windowFrameInstances(group, profile, rows, 8, 6.4, Math.PI / 8, MAT.stoneDark, .68);
  const ribs = new THREE.Group(); group.add(ribs);
  for (let j = 0; j < 8; j++) {
    const a = j / 8 * Math.PI * 2, pts = [];
    for (let k = 0; k <= 14; k++) { const y = lerp(1, 29, k / 14), r = baseR * (1.06 - .12 * k / 14); pts.push(v3(Math.cos(a) * r, y, Math.sin(a) * r)); }
    addMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, .14, 5, false), MAT.stoneLight, ribs);
  }
  consolidate(ribs);
  pinnacleApostle(group, H, index % 2 ? MAT.mosaicWhite : MAT.sculpture, index);
  consolidate(group, SURFACES[tower.id]);
  if (planned) plannedObjects.push(group);
  return tower;
}
const natHeights = [98.4, 100.6, 103.2, 105.6], passHeights = [100.4, 103.6, 107.2, 112.5], gloryHeights = [101.2, 104.8, 108.4, 112.5];
[-18, -6, 6, 18].forEach((z, i) => apostleTower({ facade: 'Nativity', index: i, x: 31, z, H: natHeights[i] }));
[-18, -6, 6, 18].forEach((z, i) => apostleTower({ facade: 'Passion', index: i, x: -31, z: -z, H: passHeights[i] }));
[-18, -6, 6, 18].forEach((x, i) => apostleTower({ facade: 'Glory', index: i, x, z: 40, H: gloryHeights[i], planned: true }));

function evangelistTower(name, x, z, H, index) {
  const group = new THREE.Group(); group.position.set(x, 0, z); group.name = `${name} evangelist tower`; exteriorGroup.add(group);
  const y0 = 40, y1 = H - 10, baseR = 5.7;
  const profile = y => { const t = clamp((y - y0) / (y1 - y0), 0, 1); return baseR * Math.pow(1 - .71 * t, .68); };
  const rows = [53, 68, 83, 98, 109];
  const opts = { y0, y1, profile, rows, openings: 8, holeH: 8.4, holeA: .16, phase: Math.PI / 8, radial: 40 };
  const shell = addMesh(towerShellGeometry(opts), MAT.towerLight, group);
  shell.receiveShadow = false;
  const tower = { id: `evangelist-${name.toLowerCase()}`, kind: 'evangelist', name: `${name} · Evangelist`, shortName: name.slice(0, 3), H, x, z, group, planned: false, status: 'Evangelist pinnacle', profile, y0, y1 };
  towers.push(tower);
  tag(shell, tower.id, tower.name, 'Evangelist tower · tetramorph', 'One of four 135 m Evangelist towers around the central Jesus tower. Its open shaft resolves into a symbolic winged creature: the tetramorph.', { type: 'tower', tower, profileType: 'parabolic', baseR });
  addMesh(towerShellGeometry({ ...opts, holes: false, radialScale: .92, radial: 20, step: 4 }), MAT.recess, group, null, null, null, false);
  towerRingInstances(group, profile, [42, 60, 76, 92, 108, y1], MAT.stone, .03);
  windowFrameInstances(group, profile, rows, 8, 8.4, Math.PI / 8, MAT.stoneDark, .95);
  // Winged tetramorph silhouettes: man, lion, ox and eagle.
  const creature = new THREE.Group(); creature.position.y = H - 8; group.add(creature);
  const cm = index % 2 ? MAT.gold : MAT.mosaicRed;
  addMesh(new THREE.IcosahedronGeometry(1.25, 1), cm, creature, [0, 2.4, 0], null, [1, 1.75, 1]);
  addMesh(new THREE.IcosahedronGeometry(.85, 1), cm, creature, [0, 5.1, 0]);
  const wingGeo = new THREE.BufferGeometry(); wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 3.8, 0, -4.1, 5.8, .3, -2.1, 1.5, -.2, 0, 3.8, 0, 4.1, 5.8, .3, 2.1, 1.5, -.2], 3)); wingGeo.computeVertexNormals();
  addMesh(wingGeo, cm, creature, null, null, null, false).material = cm.clone(); creature.children.at(-1).material.side = THREE.DoubleSide;
  if (name === 'Mark' || name === 'Luke') for (const s of [-1, 1]) addMesh(new THREE.ConeGeometry(.22, 1.6, 5), MAT.gold, creature, [s * .65, 6.2, 0], [0, 0, s * -.45]);
  if (name === 'John') addMesh(new THREE.ConeGeometry(.3, 1.4, 4), MAT.gold, creature, [0, 5.05, 1], [Math.PI / 2, 0, 0]);
  addMesh(new THREE.SphereGeometry(.36, 8, 6), MAT.gold, group, [0, H - .4, 0]);
  consolidate(group, SURFACES[tower.id]);
  return tower;
}
evangelistTower('Matthew', -11, 11, 135, 0);
evangelistTower('Mark', 11, 11, 135, 1);
evangelistTower('Luke', -11, -11, 135, 2);
evangelistTower('John', 11, -11, 135, 3);

// Mary: a blue-white shaft and the illuminated twelve-point star, 138 m above the plaza.
{
  const H = 138, group = new THREE.Group(); group.position.set(0, 0, -43); group.name = 'Mary tower'; exteriorGroup.add(group);
  const y0 = 25, y1 = 126, baseR = 6.1, profile = y => { const t = clamp((y - y0) / (y1 - y0), 0, 1); return baseR * Math.pow(1 - .77 * t, .7); };
  const rows = [39, 54, 69, 84, 99, 114], opts = { y0, y1, profile, rows, openings: 12, holeH: 7.5, holeA: .105, radial: 48, step: 2.1 };
  const shell = addMesh(towerShellGeometry(opts), MAT.maryTower, group);
  shell.receiveShadow = false;
  const tower = { id: 'mary', kind: 'mary', name: 'Mary · Star tower', shortName: 'MARY', H, x: 0, z: -43, group, planned: false, status: 'Star-crowned apse tower', profile, y0, y1 }; towers.push(tower);
  tag(shell, 'mary', tower.name, 'Marian tower · twelve-point star', 'The apse tower rises to 138 m. A twelve-point illuminated star distinguishes Mary within the vertical hierarchy, below the central Jesus tower and above the Evangelists.', { type: 'tower', tower, profileType: 'parabolic', baseR });
  addMesh(towerShellGeometry({ ...opts, holes: false, radialScale: .92, radial: 24, step: 4 }), MAT.recess, group, null, null, null, false);
  towerRingInstances(group, profile, [28, 46, 62, 78, 94, 110, 126], MAT.mosaicBlue, .026);
  windowFrameInstances(group, profile, rows, 12, 7.5, 0, MAT.mosaicBlue, .72);
  addMesh(new THREE.ConeGeometry(1.8, 8, 12), MAT.mosaicBlue, group, [0, 130, 0]);
  const starMat = new THREE.MeshStandardMaterial({ color: 0xd8f1f2, emissive: 0x8dc5d2, emissiveIntensity: .8, roughness: .25, metalness: .35 });
  const starGeo = new THREE.ExtrudeGeometry(starShape(12, 4, 1.75), { depth: .42, bevelEnabled: false });
  addMesh(starGeo, starMat, group, [0, 134, -.21]);
  addMesh(starGeo, starMat, group, [0, 134, .21], [0, Math.PI / 2, 0]);
  const starLight = new THREE.PointLight(0xb9e4ef, 0, 28, 1.5); starLight.visible = false; starLight.position.set(0, 134, 0); group.add(starLight);
  consolidate(group, SURFACES[tower.id]);
}

// Jesus: the central hyperboloid and four-armed cross, exactly 172.5 m in this study.
let jesusTower;
{
  const H = 172.5, group = new THREE.Group(); group.name = 'Jesus tower · complete hyperboloid and cross'; exteriorGroup.add(group);
  const y0 = 47, y1 = 158, a = 4.4, c = 32, axisY = 160;
  const profile = y => a * Math.sqrt(1 + Math.pow((y - axisY) / c, 2));
  const rows = [62, 80, 98, 116, 134, 149], opts = { y0, y1, profile, rows, openings: 12, holeH: 10, holeA: .105, radial: 56, step: 1.9 };
  const shell = addMesh(towerShellGeometry(opts), MAT.jesusTower, group);
  shell.receiveShadow = false;
  jesusTower = { id: 'jesus', kind: 'jesus', name: 'Jesus · Central tower', shortName: 'JESUS', H, x: 0, z: 0, group, planned: true, status: 'Central tower · completion study', profile, y0, y1, a, c, axisY }; towers.push(jesusTower);
  tag(shell, 'jesus', jesusTower.name, 'Ruled hyperboloid · monumental cross', 'The tallest element in the intended composition. Its central shaft is studied as a one-sheet hyperboloid: a surface that can be generated by two families of straight lines. The four-armed cross terminates at 172.5 m.', { type: 'tower', tower: jesusTower, profileType: 'hyperboloid', a, b: a, c, axisY });
  addMesh(towerShellGeometry({ ...opts, holes: false, radialScale: .94, radial: 28, step: 4 }), MAT.recess, group, null, null, null, false);
  towerRingInstances(group, profile, [49, 71, 90, 109, 128, 145, 157], MAT.mosaicWhite, .022);
  windowFrameInstances(group, profile, rows, 12, 10, 0, MAT.stoneDark, 1.1);
  const ribs = new THREE.Group(); group.add(ribs);
  for (let j = 0; j < 12; j++) {
    const theta = j / 12 * Math.PI * 2, pts = [];
    for (let k = 0; k <= 40; k++) { const y = lerp(y0, y1, k / 40), r = profile(y) * 1.01; pts.push(v3(Math.cos(theta) * r, y, Math.sin(theta) * r)); }
    addMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, .21, 6, false), j % 3 ? MAT.stoneLight : MAT.rib, ribs);
  }
  consolidate(ribs);
  const ceramic = new THREE.Group(); group.add(ceramic);
  for (let j = 0; j < 12; j++) {
    const theta = (j + .5) / 12 * Math.PI * 2;
    for (let k = 0; k < 4; k++) {
      const y = 138 + k * 4.6, r = profile(y) * 1.015;
      addMesh(new THREE.OctahedronGeometry(.85, 0), (j + k) % 3 === 0 ? MAT.mosaicRed : (j + k) % 3 === 1 ? MAT.mosaicBlue : MAT.gold, ceramic, [Math.cos(theta) * r, y, Math.sin(theta) * r], [random(1), theta, random(1)], [1, 1.8, .45]);
    }
  }
  consolidate(ceramic);
  const crossMat = new THREE.MeshStandardMaterial({ color: 0xf3e6c7, emissive: 0xdcc893, emissiveIntensity: .28, roughness: .28, metalness: .18 });
  const cross = crossMesh(group, 158, 14.5, 7.5, crossMat, 1.25); cross.name = 'Four-armed cross · 172.5 m';
  const crossEdges = crossMesh(group, 158, 14.5, 7.5, MAT.gold, .23); crossEdges.scale.set(1.025, 1, 1.025);
  const crownLight = new THREE.PointLight(0xffe1a1, 0, 70, 1.4); crownLight.visible = false; crownLight.position.set(0, 166, 0); group.add(crownLight);
  consolidate(group, SURFACES.jesus);
  plannedObjects.push(group);
  // A truncated schematic reference appears only in Standing fabric mode.
  const standing = new THREE.Group(); standing.name = 'Jesus tower · schematic standing reference'; exteriorGroup.add(standing); standing.visible = false;
  const lowProfile = y => profile(y);
  addMesh(towerShellGeometry({ y0: 47, y1: 91, profile: lowProfile, holes: false, radial: 48, step: 2 }), MAT.stoneDark, standing);
  towerRingInstances(standing, lowProfile, [50, 67, 84, 91], MAT.stoneLight, .025);
  jesusTower.standingGroup = standing;
}
// Keep the intended hierarchy explicit and machine-readable, independent of draw order.
const TOWER_HEIGHT = 172.5;

// ---------- Three facades: living Nativity, austere Passion, planned Glory ----------
function triangularGable(w, y0, h, depth = 1.4) {
  const s = new THREE.Shape(); s.moveTo(-w / 2, y0); s.lineTo(0, y0 + h); s.lineTo(w / 2, y0); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
}
function stoneFigure(parent, x, y, z, s = 1, angular = false, pose = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); g.rotation.z = pose; parent.add(g);
  const mat = angular ? MAT.passion : MAT.sculpture;
  if (angular) {
    addMesh(new THREE.ConeGeometry(.43, 1.55, 4), mat, g, [0, .82, 0], [0, Math.PI / 4, 0]);
    addMesh(new THREE.BoxGeometry(.42, .48, .38), mat, g, [0, 1.82, 0], [0, .2, .12]);
    boxBetween(v3(-.27, 1.35, 0), v3(-.72, .58, .16), .18, .18, mat, g, false);
    boxBetween(v3(.27, 1.35, 0), v3(.74, 1.7, .1), .18, .18, mat, g, false);
  } else {
    addMesh(new THREE.ConeGeometry(.48, 1.55, 8), mat, g, [0, .82, 0]);
    addMesh(new THREE.SphereGeometry(.31, 10, 8), mat, g, [0, 1.82, 0], null, [1, 1.15, .92]);
    addMesh(new THREE.TorusGeometry(.33, .06, 5, 14, Math.PI * 1.3), MAT.stoneLight, g, [0, 1.9, -.03], [0, 0, -.5]);
    cylinderBetween(v3(-.26, 1.4, 0), v3(-.67, .82, .15), .12, .09, mat, g, 7, false);
    cylinderBetween(v3(.26, 1.4, 0), v3(.66, 1.12, .25), .12, .09, mat, g, 7, false);
  }
  return g;
}
function dove(parent, x, y, z, s = 1) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); g.rotation.set(random(-.4, .4), random(Math.PI * 2), random(-.3, .3)); parent.add(g);
  addMesh(new THREE.IcosahedronGeometry(.24, 0), MAT.dove, g, [0, 0, 0], null, [1, .7, 1.5], false);
  const wing = new THREE.BufferGeometry(); wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -.7, .26, -.1, -.18, .04, .3, 0, 0, 0, .7, .26, -.1, .18, .04, .3], 3)); wing.computeVertexNormals();
  const m = addMesh(wing, MAT.dove, g, null, null, null, false); m.material.side = THREE.DoubleSide;
}
function buildNativity() {
  const group = new THREE.Group(); group.position.set(34, 0, 0); group.rotation.y = Math.PI / 2; group.name = 'Nativity facade · organic sculptural study'; exteriorGroup.add(group);
  addMesh(new THREE.BoxGeometry(46, 29, 2.5), MAT.stoneDark, group, [0, 14.5, -1.25]);
  addMesh(triangularGable(45, 28, 14, 1.8), MAT.stone, group, [0, 0, -1.6]);
  const portals = [{ u: -13.3, w: 9.2, h: 17 }, { u: 0, w: 10.4, h: 21 }, { u: 13.3, w: 9.2, h: 17 }];
  for (let p = 0; p < portals.length; p++) {
    const { u, w, h } = portals[p];
    addMesh(archGeometry(w + 1.2, h + .7), MAT.recess, group, [u, .45, .15]);
    addMesh(archGeometry(w - .7, h - .6), p === 1 ? MAT.wood : MAT.door, group, [u, .48, .32]);
    for (let k = 0; k < 6; k++) {
      const ww = w + 1 + k * 1.03, hh = h + .6 + k * .72, d = .8 + k * .28;
      addMesh(archTube(ww, hh, .24 + (k % 2) * .07, .45, d, 56), k % 2 ? MAT.stoneLight : MAT.sculpture, group, [u, 0, 0]);
      const path = pointedArchPoints(ww, hh, .45, d, 18);
      for (let j = 2; j < path.length - 1; j += 2) {
        const q = path[j]; addMesh(new THREE.IcosahedronGeometry(.25 + (k % 2) * .08, 0), k % 2 ? MAT.sculpture : MAT.stoneLight, group, [u + q.x, q.y, q.z + .13], [random(2), random(2), random(2)], null, false);
      }
    }
    for (const s of [-1, 1]) {
      const xx = u + s * (w / 2 + 4.1);
      addMesh(new THREE.CylinderGeometry(.44, .65, 14, 10), MAT.sculpture, group, [xx, 7, 1.25]);
      addMesh(new THREE.SphereGeometry(.85, 10, 7), MAT.sculpture, group, [xx, 14.1, 1.25], null, [1, .6, 1]);
      // Twisting vines and leaves round each portal column.
      const vine = []; for (let j = 0; j <= 40; j++) { const t = j / 40, a = t * Math.PI * 7; vine.push(v3(xx + Math.cos(a) * .53, 1 + t * 12, 1.25 + Math.sin(a) * .53)); }
      addMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(vine), 48, .09, 5, false), MAT.stoneLight, group);
    }
    // Layered sculptural niches follow the arch rather than a rectangular grid.
    for (let j = 0; j < 24; j++) {
      const side = j % 2 ? 1 : -1, t = (j / 24) * Math.PI * .88;
      const xx = u + side * (w * .62 + Math.sin(t) * 3.3), yy = 3 + (j % 12) * 1.38, dd = 2.3 + (j % 3) * .24;
      stoneFigure(group, xx, yy, dd, random(.52, .82), false, side * random(-.16, .16));
    }
    const gw = w + 8.2, gy = h + 3.5, gh = p === 1 ? 13 : 9;
    addMesh(triangularGable(gw, gy, gh, 1.1), p === 1 ? MAT.sculpture : MAT.stone, group, [u, 0, .4]);
    for (const s of [-1, 1]) cylinderBetween(v3(u + s * gw / 2, gy, 1.75), v3(u, gy + gh, 1.75), .18, .12, MAT.stoneLight, group, 6);
  }
  // The central Nativity tableau and the cypress of life with white doves.
  for (let j = 0; j < 31; j++) stoneFigure(group, random(-8, 8), random(21, 32), random(2, 4), random(.55, 1.05), false, random(-.18, .18));
  addMesh(new THREE.CylinderGeometry(.45, .75, 9, 9), MAT.sculpture, group, [0, 38, 2.2]);
  for (let j = 0; j < 9; j++) addMesh(new THREE.IcosahedronGeometry(2.2 - j * .13, 1), MAT.cypress, group, [random(-.4, .4), 35 + j * 1.25, 2.1 + random(-.3, .3)], [random(2), random(2), random(2)], [1.25, 1.15, 1.05]);
  for (let j = 0; j < 22; j++) dove(group, random(-2.5, 2.5), random(35, 46), random(2.6, 4), random(.65, 1.05));
  crossMesh(group, 44.5, 4.5, 1.3, MAT.mosaicWhite, .35).position.x = 0;
  // Dense botanical relief across spandrels; every leaf remains actual silhouette geometry.
  for (let j = 0; j < 190; j++) {
    const u = random(-22, 22), y = random(8, 35);
    if (portals.some(p => Math.abs(u - p.u) < p.w * .42 && y < p.h)) continue;
    addMesh(new THREE.IcosahedronGeometry(random(.16, .48), 0), j % 6 === 0 ? MAT.stoneLight : MAT.sculpture, group, [u, y, random(.2, 1.5)], [random(3), random(3), random(3)], [1, random(.6, 1.7), .65], false);
  }
  for (let j = 0; j < 9; j++) {
    const u = -20 + j * 5; addMesh(new THREE.ConeGeometry(.5, 3.5, 7), MAT.stoneLight, group, [u, 31 + (j % 2) * 2, .4]); addMesh(new THREE.SphereGeometry(.38, 8, 6), MAT.gold, group, [u, 33 + (j % 2) * 2, .4]);
  }
  consolidate(group, { id: 'nativity-facade', label: 'Nativity façade · living stone', family: 'Nested archivolts · naturalistic relief', description: 'The Nativity façade is reconstructed as a dense, layered field of sculpted life: nested pointed archivolts, twisting vines, angels, botanical relief and the cypress of life with white doves. Its deep reveals produce soft, changing shadows.', data: { type: 'facade', facade: 'Nativity', view: 'nativity' } });
  return group;
}
function buildPassion() {
  const group = new THREE.Group(); group.position.set(-34, 0, 0); group.rotation.y = -Math.PI / 2; group.name = 'Passion facade · angular sculptural study'; exteriorGroup.add(group);
  addMesh(new THREE.BoxGeometry(46, 29, 2.5), MAT.passion, group, [0, 14.5, -1.25]);
  addMesh(triangularGable(46, 28, 10, 1.8), MAT.passion, group, [0, 0, -1.6]);
  for (const u of [-13.2, 0, 13.2]) {
    addMesh(new THREE.BoxGeometry(9, 14, .45), MAT.recess, group, [u, 7, .15]);
    addMesh(new THREE.PlaneGeometry(7.8, 12.5), MAT.door, group, [u, 6.5, .4]);
    addMesh(new THREE.BoxGeometry(10.4, .75, 1.4), MAT.stoneDark, group, [u, 14.3, .65]);
    for (const s of [-1, 1]) addMesh(new THREE.BoxGeometry(.55, 15, 1.2), MAT.passion, group, [u + s * 4.8, 7.5, .5]);
  }
  // Six inclined, bone-like supports carry a hard, unornamented entablature.
  for (let j = 0; j < 6; j++) {
    const u = -18 + j * 7.2, base = v3(u, .4, 5.8), mid = v3(u + (j < 3 ? -.7 : .7), 12.3, 3.2), top = v3(u, 25.5, .6);
    cylinderBetween(base, mid, .68, .38, MAT.passion, group, 8);
    cylinderBetween(mid, top, .38, .64, MAT.passion, group, 8);
    addMesh(new THREE.OctahedronGeometry(.75, 0), MAT.stoneDark, group, [mid.x, mid.y, mid.z], null, [1, .55, 1]);
    addMesh(new THREE.BoxGeometry(2, .65, 1.8), MAT.passion, group, [u, 25.3, .65]);
  }
  addMesh(new THREE.BoxGeometry(48, 1.2, 5), MAT.passion, group, [0, 26.2, 1.5]);
  for (const s of [-1, 1]) boxBetween(v3(s * 23.5, 27, 2.2), v3(0, 39, 1.3), 1.2, 1.5, MAT.passion, group);
  addMesh(new THREE.BoxGeometry(3.2, 1.1, 2), MAT.stoneDark, group, [0, 38.4, 1.4]);
  crossMesh(group, 38.5, 7, 2.1, MAT.stoneDark, .55);
  // Subirats-inspired angular stations: deliberately faceted, sparsely placed, with hard shadows.
  for (let j = 0; j < 17; j++) {
    const u = -19 + (j % 6) * 7.4 + random(-.8, .8), y = 2 + Math.floor(j / 6) * 7.3, z = 1.5 + (j % 2) * .5;
    addMesh(new THREE.BoxGeometry(4.2, .5, 2.2), MAT.stoneDark, group, [u, y - .15, z]);
    stoneFigure(group, u, y + .2, z + 1.1, random(.95, 1.35), true, random(-.18, .18));
  }
  // The angular alpha and omega and severe upper slits replace Nativity's botanical density.
  for (const u of [-13, 0, 13]) {
    addMesh(archGeometry(3.2, 8), MAT.recess, group, [u, 19, .2]);
    for (const s of [-1, 1]) boxBetween(v3(u + s * 2.2, 19, .65), v3(u, 28.5, .65), .32, .35, MAT.stoneDark, group);
  }
  for (let j = 0; j < 12; j++) addMesh(new THREE.BoxGeometry(random(.5, 1.5), random(.5, 2.4), random(.4, 1)), j % 3 ? MAT.passion : MAT.stoneDark, group, [random(-20, 20), random(17, 31), random(.4, 1.2)], [random(.3), random(.3), random(.8)]);
  consolidate(group, { id: 'passion-facade', label: 'Passion façade · cut stone', family: 'Inclined supports · angular relief', description: 'The Passion façade is intentionally austere: six inclined bone-like supports, a severe triangular pediment, broad empty stone fields and faceted sculptural groups. Bronze text doors and hard-edged shadows contrast with the Nativity’s dense organic relief.', data: { type: 'facade', facade: 'Passion', view: 'passion' } });
  return group;
}
function buildGlory() {
  const group = new THREE.Group(); group.position.set(0, 0, 44); group.name = 'Glory facade · planned principal entrance'; exteriorGroup.add(group);
  addMesh(new THREE.BoxGeometry(47, 30, 2.5), MAT.stone, group, [0, 15, -1.25]);
  addMesh(triangularGable(47, 29, 16, 1.8), MAT.stoneLight, group, [0, 0, -1.5]);
  for (const [u, w, h] of [[-13, 9, 18], [0, 11, 23], [13, 9, 18]]) {
    addMesh(archGeometry(w, h), MAT.recess, group, [u, .5, .15]);
    addMesh(archGeometry(w - 1, h - 1), MAT.door, group, [u, .5, .35]);
    for (let k = 0; k < 4; k++) addMesh(archTube(w + k * 1.2 + .8, h + k * .9 + .5, .25, .5, .7 + k * .25), k % 2 ? MAT.stoneLight : MAT.stone, group, [u, 0, 0]);
    addMesh(triangularGable(w + 7, h + 2, 9, 1), MAT.stone, group, [u, 0, .25]);
  }
  for (let j = 0; j < 9; j++) {
    const u = -20 + j * 5; addMesh(new THREE.CylinderGeometry(.35, .55, 18, 8), MAT.stoneLight, group, [u, 9, 1.1]);
    addMesh(new THREE.SphereGeometry(.75, 9, 7), j % 3 === 0 ? MAT.mosaicRed : j % 3 === 1 ? MAT.mosaicGreen : MAT.gold, group, [u, 32 + (j % 2) * 2, .3]);
  }
  consolidate(group, { id: 'glory-facade', label: 'Glory façade · proposed principal front', family: 'Planned completion layer', description: 'The principal Glory entrance is shown in the intended full-completion state. Its four apostle towers are the clearest proposed elements in the Standing / Complete comparison.', data: { type: 'facade', facade: 'Glory', view: 'exterior' } });
  return group;
}
const nativityFacade = buildNativity();
const passionFacade = buildPassion();
const gloryFacade = buildGlory();

// ---------- Interior: branching stone forest and ruled hyperboloid canopy ----------
function oculusTexture(cool = false) {
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
  const palette = cool ? ['#87b9ad', '#d6c76e', '#538d83', '#dbe0b4'] : ['#edbe55', '#f1d98a', '#9db98b', '#d98c45'];
  x.fillStyle = '#1d3530'; x.fillRect(0, 0, 512, 512);
  for (let ring = 0; ring < 5; ring++) {
    const r0 = 35 + ring * 43, r1 = r0 + 42, n = 12 + ring * 4;
    for (let j = 0; j < n; j++) {
      const a0 = j / n * Math.PI * 2, a1 = (j + 1) / n * Math.PI * 2;
      x.fillStyle = palette[(j + ring) % palette.length]; x.strokeStyle = '#3c4b37'; x.lineWidth = 4;
      x.beginPath(); x.arc(256, 256, r1, a0, a1); x.arc(256, 256, r0, a1, a0, true); x.closePath(); x.fill(); x.stroke();
    }
  }
  x.fillStyle = '#f5df92'; x.beginPath(); x.arc(256, 256, 30, 0, Math.PI * 2); x.fill();
  return canvasTexture(c);
}
const oculusWarm = oculusTexture(false), oculusCool = oculusTexture(true);
const oculusMatWarm = new THREE.MeshBasicMaterial({ map: oculusWarm, side: THREE.DoubleSide, toneMapped: false });
const oculusMatCool = new THREE.MeshBasicMaterial({ map: oculusCool, side: THREE.DoubleSide, toneMapped: false });
const vaultRibs = new THREE.Group(); interiorGroup.add(vaultRibs);
const vaultSpandrels = new THREE.Group(); interiorGroup.add(vaultSpandrels);
MAT.spandrel = new THREE.MeshLambertMaterial({ color: 0xd8c6a4, side: THREE.DoubleSide });
function hyperboloidVault({ id, label, x = 0, z = 0, yHole = 45, a = 1.875, b = 1.5, ratio = 4, depth = 6, cool = false, crossing = false }) {
  const outerA = a * ratio, outerB = b * ratio, sMax = Math.acosh(ratio), vMax = -Math.sinh(sMax), c = depth / Math.sinh(sMax);
  const radial = 64, rings = 13, pos = [], uv = [], colors = [], idx = [];
  const col = new THREE.Color();
  for (let i = 0; i <= rings; i++) {
    const s = sMax * i / rings, ch = Math.cosh(s), sh = Math.sinh(s);
    for (let j = 0; j <= radial; j++) {
      const theta = j / radial * Math.PI * 2;
      pos.push(x + a * ch * Math.cos(theta), yHole - c * sh, z + b * ch * Math.sin(theta)); uv.push(j / radial * 2, i / rings * 2);
      const ribShade = .86 + .07 * Math.cos(theta * 12) + .035 * (1 - i / rings); col.setHSL(cool ? .115 : .105, cool ? .19 : .25, ribShade); colors.push(col.r, col.g, col.b);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < radial; j++) { const k = i * (radial + 1) + j; idx.push(k, k + radial + 1, k + 1, k + 1, k + radial + 1, k + radial + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); g.setIndex(idx); g.computeVertexNormals();
  const mesh = addMesh(g, MAT.vault, interiorGroup); mesh.castShadow = true; mesh.receiveShadow = true;
  const data = { type: 'vault', center: v3(x, yHole, z), x, z, yHole, a, b, c, sMax, vMax, outerA, outerB, depth, crossing };
  const description = crossing ? 'The crossing skylight is an elliptical one-sheet hyperboloid: a waist ring opens to a broad vault below. Two families of straight rulings generate the same doubly curved surface; gold meridian ribs follow the orthogonal hyperbolic curves.' : 'A hyperboloid vault cell with an open, glazed oculus. The waist is the small upper opening; the surface flares downward to meet the branching columns. The Geometry view reveals the two straight-line families and the curved meridians.';
  tag(mesh, id, label, crossing ? 'Crossing hyperboloid · open oculus' : 'Hyperboloid vault · open oculus', description, data);
  const record = { mesh, data }; vaultRecords.push(record);
  // Stone spandrels close the ceiling between neighbouring elliptical hyperboloids.
  // The ellipse is removed exactly where the flaring vault begins; the oculus stays open.
  const rect = new THREE.Shape(); rect.moveTo(-outerA, -outerB); rect.lineTo(outerA, -outerB); rect.lineTo(outerA, outerB); rect.lineTo(-outerA, outerB); rect.closePath();
  const hole = new THREE.Path(); hole.absellipse(0, 0, outerA, outerB, 0, Math.PI * 2, true); rect.holes.push(hole);
  const spandrel = addMesh(new THREE.ShapeGeometry(rect, 48), MAT.spandrel, vaultSpandrels, [x, yHole - depth + .015, z], [-Math.PI / 2, 0, 0], null, false); spandrel.receiveShadow = true;
  // Meridian ribs, horizontal rings and the oculus rim remain separate from the selectable cap.
  const nRibs = crossing ? 16 : 12;
  for (let j = 0; j < nRibs; j++) {
    const theta = j / nRibs * Math.PI * 2, pts = [];
    for (let k = 0; k <= 18; k++) { const s = sMax * k / 18; pts.push(v3(x + a * Math.cosh(s) * Math.cos(theta), yHole - c * Math.sinh(s) - .035, z + b * Math.cosh(s) * Math.sin(theta))); }
    addMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, crossing ? .11 : .075, 5, false), j % 3 === 0 ? MAT.gold : MAT.rib, vaultRibs, null, null, null, false);
  }
  for (const f of [.52, 1]) {
    const s = sMax * f, pts = [];
    for (let j = 0; j < 64; j++) { const theta = j / 64 * Math.PI * 2; pts.push(v3(x + a * Math.cosh(s) * Math.cos(theta), yHole - c * Math.sinh(s) - .045, z + b * Math.cosh(s) * Math.sin(theta))); }
    addMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 64, f === 1 ? .11 : .06, 5, true), MAT.rib, vaultRibs, null, null, null, false);
  }
  const pane = addMesh(new THREE.CircleGeometry(1, 48), cool ? oculusMatCool : oculusMatWarm, interiorGroup, [x, yHole + .04, z], [-Math.PI / 2, 0, 0], [a, b, 1], false);
  tag(pane, id + '-oculus', label + ' · oculus glazing', 'Hyperboloid opening · radial stained glass', 'The open waist of the hyperboloid is closed by a radial stained-glass skylight. Its coloured centre marks the highest point of this vault cell.', { ...data, type: 'oculus' });
  const rim = new THREE.TorusGeometry(1, crossing ? .12 : .085, 6, 64); rim.rotateX(Math.PI / 2);
  addMesh(rim, MAT.gold, vaultRibs, [x, yHole - .025, z], null, [a, 1, b], false);
  return record;
}
// Central nave cells are 45 m at the oculus; the crossing rises into the central tower.
[-30, -18, 18, 30].forEach((z, i) => hyperboloidVault({ id: `nave-vault-${i + 1}`, label: `Nave hyperboloid ${i + 1} · 45 m`, z, yHole: 45, a: 1.875, b: 1.5, ratio: 4, depth: 6, cool: i % 2 === 0 }));
hyperboloidVault({ id: 'crossing-hyperboloid', label: 'Crossing hyperboloid · 52 m', z: 0, yHole: 52, a: 3, b: 3, ratio: 4, depth: 8, cool: false, crossing: true });
for (const side of [-1, 1]) [-30, -18, -6, 6, 18, 30].forEach((z, i) => hyperboloidVault({ id: `aisle-vault-${side}-${i}`, label: `${side > 0 ? 'East' : 'West'} aisle hyperboloid ${i + 1} · 30 m`, x: side * 15.5, z, yHole: 30, a: 1.8, b: 1.4, ratio: 4, depth: 4.5, cool: side < 0 }));
for (const side of [-1, 1]) hyperboloidVault({ id: `transept-vault-${side}`, label: `${side > 0 ? 'Nativity' : 'Passion'} transept hyperboloid`, x: side * 20, z: 0, yHole: 45, a: 2, b: 1.5, ratio: 4, depth: 6, cool: side < 0 });
for (const side of [-1, 1]) for (const z of [-40, 40]) {
  addMesh(new THREE.BoxGeometry(15, .25, 8), MAT.spandrel, vaultSpandrels, [0, 39, z], null, null, false);
  addMesh(new THREE.BoxGeometry(15, .25, 8), MAT.spandrel, vaultSpandrels, [side * 15.5, 25.5, z], null, null, false);
}
for (const side of [-1, 1]) addMesh(new THREE.BoxGeometry(6, .25, 12), MAT.spandrel, vaultSpandrels, [side * 31, 39, 0], null, null, false);
addMesh(new THREE.BoxGeometry(72, .25, 112), MAT.spandrel, vaultSpandrels, [0, 54, -5], null, null, false);
consolidate(vaultRibs); consolidate(vaultSpandrels);
const apseDome = addMesh(new THREE.SphereGeometry(23, 40, 18, Math.PI, Math.PI, 0, Math.PI / 2), MAT.spandrel, interiorGroup, [0, 26, -41], null, [1, .65, 1], false);
tag(apseDome, 'apse-semi-dome', 'Apse semi-dome · curved junction', 'Ellipsoidal apse vault', 'A shallow ellipsoidal semi-dome closes the apse behind the branching ambulatory columns. Its curved springing continues the nave’s stone canopy around the Mary tower.', { type: 'apse', center: v3(0, 26, -41) });

function polygonRadius(theta, n) {
  const sector = Math.PI * 2 / n, local = ((theta + sector / 2) % sector + sector) % sector - sector / 2;
  return Math.cos(Math.PI / n) / Math.cos(local);
}
function columnRadius(theta, t, R) {
  const twist = t * Math.PI / 8, blend = smooth(t / .58), circular = smooth((t - .42) / .55);
  const r8 = polygonRadius(theta + twist, 8), r16 = polygonRadius(theta - twist * .6, 16);
  let r = lerp(r8, r16, blend); r = lerp(r, 1, circular);
  const flute = (1 - circular) * .035 * Math.cos(16 * (theta + twist));
  return R * (1 - .12 * t) * (r + flute);
}
function columnShaftGeometry(R, H, radial = 64, rings = 26) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, y = .45 + t * H;
    for (let j = 0; j <= radial; j++) { const theta = j / radial * Math.PI * 2, r = columnRadius(theta, t, R); pos.push(Math.cos(theta) * r, y, Math.sin(theta) * r); uv.push(j / radial * 2, t * 5); }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < radial; j++) { const k = i * (radial + 1) + j; idx.push(k, k + radial + 1, k + 1, k + 1, k + radial + 1, k + radial + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function branchingColumn({ id, x, z, R = 1.05, H = 22, vaultY = 39, material = MAT.paleGranite, crossing = false, side = false, phase = 0 }) {
  const group = new THREE.Group(); group.position.set(x, 0, z); group.name = id; interiorGroup.add(group);
  const info = { id, label: `${crossing ? 'Crossing porphyry' : side ? 'Aisle granite' : 'Nave'} column · ${x.toFixed(1)}, ${z.toFixed(1)}`, family: 'Changing cross-section · tree column', description: 'The shaft rotates through an eight-sided lower section and a sixteen-sided middle section toward a near-circular upper section. At the knot, four curved primary branches divide into eight secondary branches; their tips meet the lower rims of adjacent hyperboloid vaults. Geometry view exposes sections and branch centrelines.', data: { type: 'column', x, z, R, H, vaultY, group, crossing, branches: [] } };
  const shaft = addMesh(columnShaftGeometry(R, H, side ? 32 : crossing ? 64 : 48, side ? 12 : crossing ? 24 : 18), material, group);
  tag(shaft, id, info.label, info.family, info.description, info.data);
  addMesh(new THREE.CylinderGeometry(R * 1.34, R * 1.5, .45, 16), material, group, [0, .24, 0]);
  addMesh(new THREE.CylinderGeometry(R * 1.17, R * 1.3, .5, 16), MAT.stoneDark, group, [0, .62, 0]);
  const knotY = H + .45;
  addMesh(new THREE.DodecahedronGeometry(R * 1.13, 0), material, group, [0, knotY, 0], [0, phase, 0], [1, 1.2, 1]);
  const band = new THREE.TorusGeometry(R * 1.12, .09, 6, 32); band.rotateX(Math.PI / 2); addMesh(band, MAT.rib, group, [0, knotY - .5, 0]);
  const branches = new THREE.Group(); group.add(branches);
  const firstRise = crossing ? 8 : side ? 5.5 : 7.5, firstR = crossing ? 4.4 : side ? 3.3 : 3.8, endR = crossing ? 8.2 : side ? 5.7 : 6.2;
  for (let j = 0; j < 4; j++) {
    const theta = phase + Math.PI / 4 + j * Math.PI / 2;
    const start = v3(0, knotY, 0), end = v3(Math.cos(theta) * firstR, knotY + firstRise, Math.sin(theta) * firstR);
    const curve = new THREE.CubicBezierCurve3(start, v3(Math.cos(theta) * .9, knotY + 2.1, Math.sin(theta) * .9), v3(Math.cos(theta) * firstR * .7, knotY + firstRise * .72, Math.sin(theta) * firstR * .7), end);
    addMesh(taperedTube(curve, R * .7, R * .38, crossing ? 14 : side ? 8 : 12, crossing ? 8 : side ? 5 : 6), material, branches);
    info.data.branches.push(curve.getPoints(18));
    for (const s of [-1, 1]) {
      const a = theta + s * .25, tip = v3(Math.cos(a) * endR, vaultY, Math.sin(a) * endR);
      const c2 = new THREE.CubicBezierCurve3(end, end.clone().add(v3(Math.cos(theta) * .8, 2.2, Math.sin(theta) * .8)), tip.clone().add(v3(-Math.cos(a) * 1.1, -2.6, -Math.sin(a) * 1.1)), tip);
      addMesh(taperedTube(c2, R * .42, R * .23, crossing ? 12 : side ? 8 : 10, crossing ? 7 : side ? 5 : 6), material, branches);
      info.data.branches.push(c2.getPoints(16));
      addMesh(new THREE.SphereGeometry(R * .2, 8, 6), MAT.rib, branches, [tip.x, tip.y, tip.z], null, null, false);
    }
  }
  consolidate(branches, info);
  consolidate(group, info);
  columnRecords.push({ group, shaft, data: info.data, material });
  return group;
}
for (const side of [-1, 1]) {
  [-36, -24, -12, 12, 24, 36].forEach((z, i) => branchingColumn({ id: `nave-column-${side}-${i}`, x: side * 7.5, z, R: 1.08, H: 22, vaultY: 39, material: i % 3 === 0 ? MAT.basalt : MAT.paleGranite, phase: i % 2 * Math.PI / 4 }));
  [-36, -24, -12, 0, 12, 24, 36].forEach((z, i) => branchingColumn({ id: `aisle-column-${side}-${i}`, x: side * 15.5, z, R: .88, H: 15, vaultY: 25.5, material: i % 2 ? MAT.paleGranite : MAT.basalt, side: true, phase: Math.PI / 4 }));
}
for (const x of [-9, 9]) for (const z of [-9, 9]) branchingColumn({ id: `crossing-column-${x}-${z}`, x, z, R: 1.36, H: 28, vaultY: 44, material: MAT.porphyry, crossing: true, phase: Math.PI / 4 });
// Apse columns continue the forest around a faceted half-domed ambulatory.
for (let i = 0; i < 7; i++) {
  const a = Math.PI + (i + .5) / 7 * Math.PI, x = Math.sin(a) * 16.5, z = -41 + Math.cos(a) * 16.5;
  branchingColumn({ id: `apse-column-${i}`, x, z, R: .85, H: 16, vaultY: 27, material: MAT.redGranite, side: true, phase: a });
}

// Suspended altar canopy and liturgical furniture provide a human counter-scale to the 45 m nave.
const furniture = new THREE.Group(); interiorGroup.add(furniture);
for (let i = 0; i < 3; i++) addMesh(new THREE.CylinderGeometry(6.5 - i * .5, 6.8 - i * .5, .16, 48), MAT.floor, furniture, [0, .26 + i * .16, -3]);
addMesh(new THREE.BoxGeometry(4.4, 1.05, 1.8), MAT.stoneLight, furniture, [0, 1.22, -3]);
addMesh(new THREE.BoxGeometry(4.65, .09, 2), MAT.gold, furniture, [0, 1.78, -3]);
const altarCross = crossMesh(furniture, 6.3, 4.8, 1.55, MAT.bronze, .18); altarCross.position.z = -3;
addMesh(new THREE.ConeGeometry(5.1, 2.2, 8, 1, true), MAT.gold, furniture, [0, 13, -3], [0, Math.PI / 8, 0]);
for (let j = 0; j < 8; j++) { const a = j / 8 * Math.PI * 2; cylinderBetween(v3(Math.cos(a) * 4.7, 12.1, -3 + Math.sin(a) * 4.7), v3(Math.cos(a) * 2, 19, -3 + Math.sin(a) * 2), .025, .025, MAT.bronze, furniture, 5, false); }
for (let j = 0; j < 18; j++) {
  const a = j / 18 * Math.PI * 2; addMesh(new THREE.SphereGeometry(.11, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd98c }), furniture, [Math.cos(a) * 4.3, 11.9, -3 + Math.sin(a) * 4.3], null, null, false);
}
// Quiet rows of chairs leave the central processional axis clear.
for (const side of [-1, 1]) for (let row = 0; row < 10; row++) for (let col = 0; col < 2; col++) {
  const x = side * (3.2 + col * 1.05), z = 10 + row * 2.5;
  addMesh(new THREE.BoxGeometry(.75, .09, .72), MAT.wood, furniture, [x, .72, z], null, null, false);
  addMesh(new THREE.BoxGeometry(.75, .8, .08), MAT.wood, furniture, [x, 1.08, z + .32], [-.08, 0, 0], null, false);
  for (const dx of [-.28, .28]) for (const dz of [-.25, .25]) addMesh(new THREE.BoxGeometry(.06, .68, .06), MAT.wood, furniture, [x + dx, .36, z + dz], null, null, false);
}
for (let i = 0; i < 18; i++) makeHuman(furniture, random(-6, 6), .22, random(-27, 34), random(.93, 1.08), i % 4 === 0 ? MAT.bronze : MAT.dark, random(Math.PI * 2));
consolidate(furniture);

// Coloured light projections are transparent geometry driven by solar azimuth and altitude.
for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
  const mat = new THREE.MeshBasicMaterial({ map: patchTextures[side > 0 ? 0 : 1], transparent: true, opacity: 0, blending: THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const p = addMesh(new THREE.PlaneGeometry(8.5, 16), mat, interiorGroup, [side * 12, .245, -29 + i * 12], [-Math.PI / 2, 0, side * .25], null, false);
  p.renderOrder = 4; patches.push({ mesh: p, side, z: -29 + i * 12, offset: random(-2, 2), index: i });
}
// Coloured floor projections and real window lights carry the interior light study without costly full-screen volumetric overdraw.

// ---------- Bell-tower spiral stair: a cutaway helical circulation study ----------
const stairCenter = v3(31, 0, 18);
stairGroup.position.copy(stairCenter);
{
  const steps = 112, rise = .23, angleStep = Math.PI / 10, height = steps * rise;
  const stepGroup = new THREE.Group(); stairGroup.add(stepGroup);
  const shape = new THREE.Shape(), a0 = -.155, a1 = .155, r0 = .52, r1 = 3.15;
  shape.moveTo(Math.cos(a0) * r0, Math.sin(a0) * r0); shape.lineTo(Math.cos(a0) * r1, Math.sin(a0) * r1);
  shape.absarc(0, 0, r1, a0, a1, false); shape.lineTo(Math.cos(a1) * r0, Math.sin(a1) * r0); shape.absarc(0, 0, r0, a1, a0, true); shape.closePath();
  const stepGeo = new THREE.ExtrudeGeometry(shape, { depth: .17, bevelEnabled: false, curveSegments: 5 }); stepGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < steps; i++) {
    const m = addMesh(stepGeo, i % 8 === 0 ? MAT.stoneLight : MAT.stone, stepGroup, [0, .28 + i * rise, 0], [0, -i * angleStep, 0]);
    if (i % 4 === 0) {
      const a = i * angleStep, x = Math.cos(a) * 2.92, z = Math.sin(a) * 2.92;
      cylinderBetween(v3(x, .42 + i * rise, z), v3(x, 1.35 + i * rise, z), .035, .035, MAT.bronze, stepGroup, 5, false);
    }
  }
  const stairInfo = { id: 'spiral-stair', label: 'Nativity bell-tower · spiral stair', family: 'Helical circulation · wedge treads', description: 'A cutaway through one Nativity bell-tower reveals wedge-shaped stone treads winding around a central newel. Every tread rotates 18° and rises 230 mm; bronze balusters follow a continuous helical handrail. The complete bell tower continues above this 25.8 m study segment.', data: { type: 'stair', center: stairCenter, steps, rise, angleStep, r0, r1, height, group: stairGroup } };
  consolidate(stepGroup, stairInfo);
  addMesh(new THREE.CylinderGeometry(.47, .58, height + 1, 20), MAT.stoneDark, stairGroup, [0, height / 2, 0]);
  const railPts = [], innerRail = [];
  for (let i = 0; i <= steps * 2; i++) { const t = i / 2, a = t * angleStep; railPts.push(v3(Math.cos(a) * 2.92, 1.38 + t * rise, Math.sin(a) * 2.92)); innerRail.push(v3(Math.cos(a) * .72, 1.1 + t * rise, Math.sin(a) * .72)); }
  const rail = addMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), steps * 2, .065, 6, false), MAT.bronze, stairGroup);
  tag(rail, 'spiral-handrail', 'Continuous helical bronze handrail', 'Helix · curved junction', 'The handrail is a continuous helix: x = r cos θ, z = r sin θ, y = y₀ + pθ / 2π. It rises 4.6 m per full revolution in this study.', stairInfo.data);
  addMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(innerRail), steps * 2, .04, 5, false), MAT.bronze, stairGroup);
  const shaftMat = MAT.stoneDark.clone(); shaftMat.side = THREE.DoubleSide;
  const shaft = addMesh(new THREE.CylinderGeometry(3.65, 3.8, height + 2.2, 56, 1, true, Math.PI * .55, Math.PI * 1.15), shaftMat, stairGroup, [0, height / 2, 0]);
  tag(shaft, 'stair-cutaway-shaft', 'Cutaway bell-tower shaft', 'Cylindrical masonry shell', 'A 135° cutaway exposes the stair without removing it from its tower context. The tower’s outer perforated paraboloid encloses this cylindrical masonry shaft.', { type: 'stair-shaft', center: stairCenter, height });
  addMesh(new THREE.CylinderGeometry(4.25, 4.4, .35, 48), MAT.floor, stairGroup, [0, .05, 0]);
  addMesh(new THREE.CylinderGeometry(3.8, 3.8, .35, 48), MAT.stoneDark, stairGroup, [0, height + .5, 0]);
  // A small bell above the study segment reinforces the vertical purpose of the stair.
  addMesh(new THREE.ConeGeometry(1.05, 1.6, 24, 1, true), MAT.bronze, stairGroup, [0, height + 2.1, 0]);
  addMesh(new THREE.SphereGeometry(.22, 10, 8), MAT.gold, stairGroup, [0, height + 1.1, 0]);
  const l = new THREE.PointLight(0xffd396, 115, 36, 1.35); l.position.set(0, height * .66, 0); stairGroup.add(l);
}

// ---------- Viewpoints, interface and reconstruction-state controls ----------
const presets = {
  exterior: { pos: v3(242, 168, 253), target: v3(0, 66, 0), fov: 47 },
  nativity: { pos: v3(200, 70, 90), target: v3(30, 50, 0), fov: 47 },
  passion: { pos: v3(-200, 70, -90), target: v3(-30, 50, 0), fov: 47 },
  nave: { pos: v3(0, 1.72, 36), target: v3(0, 11, -6), fov: 72, walk: true },
  branches: { pos: v3(-2, 27, 23), target: v3(7.5, 32, 12), fov: 62 },
  vault: { pos: v3(8, 39, 14), target: v3(0, 48, 0), fov: 62 },
  stair: { pos: v3(55, 23, 45), target: v3(31, 13, 18), fov: 54 },
  plan: { pos: v3(0, 235, .01), target: v3(0, 0, 0), fov: 43 },
};
const story = {
  compare: ['PROLOGUE · TWO FAÇADES', 'One basilica. Two expressions.', 'Begin between living stone and austere stone, then cross the threshold as the light moves.', 'Enter the nave', 'Full exterior'],
  exterior: ['01 · PLANNED COMPLETION', 'Eighteen towers. One hierarchy.', 'Twelve Apostles, four Evangelists, Mary and Jesus: a complete, dimensioned vertical study.', 'Enter the nave', 'Compare façades'],
  nativity: ['EAST · NATIVITY FAÇADE', 'A façade that grows.', 'Nested archivolts and living relief catch the warm eastern light. Click the stone to inspect it.', 'Enter the nave', 'Passion façade'],
  passion: ['WEST · PASSION FAÇADE', 'A façade cut back to silence.', 'Inclined supports and angular figures cast severe shadows. Cool western glass waits for afternoon.', 'Enter the nave', 'Nativity façade'],
  nave: ['02 · FROM THE FLOOR', 'A forest, not a colonnade.', 'Eye level 1.7 m. Central vault 45 m. Drag to look, walk with WASD, and watch colour cross the floor.', 'Look into the canopy', 'Return outside'],
  branches: ['03 · BRANCHES & JUNCTIONS', 'The trunks become the ceiling.', 'Changing sections, curved knots and eight branch tips gather beneath the hyperboloid vaults.', 'Inspect the crossing', 'Back to floor level'],
  vault: ['04 · RULED-SURFACE CANOPY', 'Straight lines. Doubly curved stone.', 'The selected oculus reveals two ruling families. Follow them from the waist ring into the branching forest.', 'Explore the spiral stair', 'Back to branches'],
  stair: ['DETAIL · BELL-TOWER CUTAWAY', 'A helix inside the paraboloid.', 'One hundred and twelve stone treads climb around the newel; the bronze rail is one continuous helix.', 'Enter the nave', 'Full exterior'],
  plan: ['PLAN · 18-TOWER COMPOSITION', 'A mountain above a Latin cross.', 'Every dot is a planned tower. Select one in the plan or model to inspect its place in the hierarchy.', 'Enter the nave', 'Perspective view'],
  tower: ['TOWER STUDY · VERTICAL HIERARCHY', 'Reading the intended skyline.', 'Construction lines distinguish parabolic bell shafts from the central ruled hyperboloid.', 'Inspect geometry', 'Full exterior'],
};
let currentView = 'compare', completionMode = 'complete', labelsOn = true, selectedSurface = null, definingLines = true;
let hour = 9.4, timePlaying = true, surfaceUnderCursor = '', towerFocus = null;
let tween = null, walkYaw = 0, walkPitch = 0, walkFocused = false;
const keys = Object.create(null);
let lastFrameTime = performance.now();
const startTime = performance.now();
let elapsed = 0, frame = 0;
function isExterior(view = currentView) { return ['compare', 'exterior', 'nativity', 'passion', 'plan', 'tower'].includes(view); }
function isInterior(view = currentView) { return ['nave', 'branches', 'vault'].includes(view); }
function toast(text) {
  const el = $('#toast'); el.textContent = text; el.classList.remove('hidden'); clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.add('hidden'), 2600);
}
function clearSelection() {
  selectedSurface = null; clearInspection(); $('#geometry-panel').classList.add('hidden'); $('#geometry-actions').classList.add('hidden'); $('#geometry-toggle').classList.remove('active');
}
function updateStory() {
  const s = story[currentView] || story.exterior;
  $('#story-kicker').textContent = s[0]; $('#story-title').textContent = s[1]; $('#story-copy').textContent = s[2]; $('#primary-action').innerHTML = `${s[3]} <span>→</span>`; $('#secondary-action').textContent = s[4];
  $$('.nav-btn').forEach(b => {
    const v = b.dataset.view; const active = v === currentView || (v === 'compare' && ['nativity', 'passion'].includes(currentView)) || (v === 'exterior' && ['plan', 'tower'].includes(currentView)) || (v === 'branches' && currentView === 'vault'); b.classList.toggle('active', active);
  });
  $('#facade-labels').classList.toggle('hidden', currentView !== 'compare');
  $('#scale-rail').classList.toggle('hidden', currentView !== 'nave');
  $('#walk-hint').classList.toggle('hidden', currentView === 'compare');
  $('#walk-hint').textContent = currentView === 'nave' ? (walkFocused ? 'DRAG TO LOOK · WASD WALK · Q / E HEIGHT · WHEEL TO MOVE' : 'CLICK TO CONTROL · DRAG TO LOOK · WASD WALK · Q / E HEIGHT') : currentView === 'stair' ? 'DRAG TO ORBIT · WHEEL TO STUDY THE TREADS · CLICK FOR GEOMETRY' : 'DRAG TO ORBIT · WHEEL TO ZOOM · CLICK ARCHITECTURE TO INSPECT';
  $('#towers-toggle').classList.toggle('active', !$('#tower-panel').classList.contains('hidden'));
  coloredLights.forEach(l => l.visible = isInterior()); interiorFill.visible = isInterior(); altarLight.visible = isInterior();
  scene.fog.density = isInterior() ? .00038 : currentView === 'stair' ? .0007 : .00125;
}
function setView(view, immediate = false, keepSelection = false) {
  if (!presets[view] && view !== 'compare' && view !== 'tower') return;
  if (!keepSelection) clearSelection();
  $('#recon-panel').classList.add('hidden');
  const wasCompare = currentView === 'compare'; currentView = view;
  exteriorGroup.visible = isExterior(view);
  applyTowerVisibility();
  interiorGroup.visible = isInterior(view);
  shellGroup.visible = view !== 'stair'; stairGroup.visible = view === 'stair'; contextGroup.visible = view !== 'stair';
  if (view !== 'compare') {
    const p = view === 'tower' ? towerFocus : presets[view];
    if (wasCompare) {
      const source = view === 'passion' ? passCamera : natCamera;
      camera.position.copy(source.position); controls.target.copy(view === 'passion' ? v3(-29, 49, 0) : v3(29, 50, 0)); camera.fov = 49; camera.updateProjectionMatrix();
    }
    const endPos = p.pos.clone(), endTarget = p.target.clone();
    if (immediate) {
      camera.position.copy(endPos); controls.target.copy(endTarget); camera.fov = p.fov; camera.updateProjectionMatrix(); camera.lookAt(endTarget); tween = null;
      controls.enabled = !p.walk; if (p.walk) syncWalkAngles();
    } else {
      renderQuality(true);
      tween = { start: elapsed, duration: 1.85, fromPos: camera.position.clone(), toPos: endPos, fromTarget: controls.target.clone(), toTarget: endTarget, fromFov: camera.fov, toFov: p.fov, walk: !!p.walk };
      controls.enabled = false;
    }
  } else { tween = null; controls.enabled = false; towerFocus = null; }
  $('#tower-panel').classList.toggle('hidden', !(view === 'exterior' || view === 'plan'));
  if (view === 'nave' || view === 'compare') $('#geometry-panel').classList.add('hidden');
  renderer.shadowMap.needsUpdate = true;
  updateStory();
  if (view === 'branches' && SURFACES['nave-column-1-3']) selectSurface(SURFACES['nave-column-1-3']);
  if (view === 'vault' && SURFACES['crossing-hyperboloid']) selectSurface(SURFACES['crossing-hyperboloid']);
  if (view === 'stair' && SURFACES['spiral-stair']) selectSurface(SURFACES['spiral-stair']);
}
function syncWalkAngles() {
  const p = presets.nave; const d = p.target.clone().sub(camera.position).normalize();
  // During a transition the actual camera direction is used instead of the preset direction.
  camera.getWorldDirection(d); walkYaw = Math.atan2(d.x, -d.z); walkPitch = Math.asin(clamp(d.y, -1, 1)); controls.target.copy(camera.position).addScaledVector(d, 12);
}
$$('[data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
$('#primary-action').addEventListener('click', () => {
  if (currentView === 'tower') { if (selectedSurface) openGeometry(selectedSurface); else if (towerFocus?.tower) selectSurface(SURFACES[towerFocus.tower.id]); return; }
  const next = { compare: 'nave', exterior: 'nave', nativity: 'nave', passion: 'nave', nave: 'branches', branches: 'vault', vault: 'stair', stair: 'nave', plan: 'nave' }; setView(next[currentView] || 'nave');
});
$('#secondary-action').addEventListener('click', () => {
  const next = { compare: 'exterior', exterior: 'compare', nativity: 'passion', passion: 'nativity', nave: 'exterior', branches: 'nave', vault: 'branches', stair: 'exterior', plan: 'exterior', tower: 'exterior' }; setView(next[currentView] || 'compare');
});
$('#orbit-reset').addEventListener('click', () => setView(currentView));
$('#info-btn').addEventListener('click', () => $('#recon-panel').classList.toggle('hidden'));
$('#recon-badge').addEventListener('click', () => $('#recon-panel').classList.toggle('hidden'));
$$('[data-close]').forEach(b => b.addEventListener('click', () => {
  const id = b.dataset.close; $('#' + id).classList.add('hidden');
  if (id === 'geometry-panel') { clearInspection(); selectedSurface = null; $('#geometry-toggle').classList.remove('active'); }
  updateStory();
}));
$('#towers-toggle').addEventListener('click', () => { $('#tower-panel').classList.toggle('hidden'); $('#tower-panel').classList.contains('hidden') || (isExterior() || setView('exterior')); updateStory(); });
$('#labels-toggle').addEventListener('click', () => { labelsOn = !labelsOn; $('#labels-toggle').classList.toggle('active', labelsOn); });
$('#plan-view').addEventListener('click', () => setView('plan'));

// The SVG plan has eighteen individually addressable dots and a true cruciform footprint.
function buildTowerUI() {
  const sx = 1.35, sz = 1.15, cx = 115, cy = 94;
  let svg = `<path class="plan-footprint" d="M${cx - 23 * sx} ${cy - 62 * sz}H${cx + 23 * sx}V${cy - 22 * sz}H${cx + 35 * sx}V${cy + 22 * sz}H${cx + 23 * sx}V${cy + 44 * sz}H${cx - 23 * sx}V${cy + 22 * sz}H${cx - 35 * sx}V${cy - 22 * sz}H${cx - 23 * sx}Z"/>`;
  svg += `<path class="plan-footprint" d="M${cx - 23 * sx} ${cy - 41 * sz}A${23 * sx} ${23 * sz} 0 0 0 ${cx + 23 * sx} ${cy - 41 * sz}Z"/>`;
  svg += `<text x="7" y="99" fill="#9dad9f" font-size="6" letter-spacing="1">PASSION · W</text><text x="174" y="99" fill="#c8b487" font-size="6" letter-spacing="1">NATIVITY · E</text><text x="96" y="181" fill="#9dad9f" font-size="6" letter-spacing="1">GLORY · S</text><text x="93" y="12" fill="#9dad9f" font-size="6">APSE</text>`;
  const sorted = [...towers].sort((a, b) => ({ apostle: 0, evangelist: 1, mary: 2, jesus: 3 }[a.kind] - { apostle: 0, evangelist: 1, mary: 2, jesus: 3 }[b.kind]));
  for (const t of sorted) {
    const r = t.kind === 'jesus' ? 5.5 : t.kind === 'mary' ? 4.6 : t.kind === 'evangelist' ? 4 : 3.2;
    svg += `<circle class="tower-dot ${t.kind}" data-tower="${t.id}" cx="${cx + t.x * sx}" cy="${cy + t.z * sz}" r="${r}"><title>${t.name} · ${t.H} m · ${t.status}</title></circle>`;
  }
  $('#tower-plan').innerHTML = svg;
  $$('#tower-plan [data-tower]').forEach(el => el.addEventListener('click', () => focusTower(towers.find(t => t.id === el.dataset.tower))));
  const groups = [
    { kind: 'jesus', name: 'Jesus · central cross', sub: '1 tower · central hyperboloid', h: '172.5' },
    { kind: 'mary', name: 'Mary · star of the apse', sub: '1 tower · twelve-point star', h: '138' },
    { kind: 'evangelist', name: 'Four Evangelists', sub: '4 towers · tetramorph pinnacles', h: '135' },
    { kind: 'apostle', name: 'Twelve Apostles', sub: '3 façades × 4 · 8 standing + 4 proposed', h: '98.4–112.5' },
  ];
  $('#tower-list').innerHTML = groups.map(g => `<div class="tower-row" data-kind="${g.kind}" tabindex="0" role="button"><i class="dot ${g.kind}"></i><div><strong>${g.name}</strong><small>${g.sub}</small></div><b>${g.h}<small> m</small></b></div>`).join('');
  $$('#tower-list .tower-row').forEach(el => {
    const go = () => { const t = towers.find(t => t.kind === el.dataset.kind); if (t) focusTower(t); }; el.addEventListener('click', go); el.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  });
  for (const t of towers) {
    const el = document.createElement('div'); el.className = `tower-label ${t.planned ? 'planned' : ''}`; el.innerHTML = `<b>${t.shortName}</b> · ${t.H} m`; el.dataset.tower = t.id; $('#labels-layer').appendChild(el); t.labelEl = el;
  }
}
function focusTower(t) {
  if (!t) return;
  if (completionMode === 'standing' && t.planned) toast('This element belongs to the planned-completion layer.');
  const dir = camera.position.clone().sub(v3(t.x, t.H * .5, t.z)); dir.y = Math.max(dir.y, 20); dir.normalize();
  const distance = t.kind === 'jesus' ? 155 : t.kind === 'apostle' ? 82 : 105;
  towerFocus = { pos: v3(t.x, t.H * .55, t.z).addScaledVector(dir, distance), target: v3(t.x, t.H * .55, t.z), fov: t.kind === 'jesus' ? 48 : 45, tower: t };
  setView('tower'); setTimeout(() => { if (SURFACES[t.id]) selectSurface(SURFACES[t.id]); }, 500);
}
function applyTowerVisibility() {
  for (const t of towers) { t.group.visible = (completionMode === 'complete' || !t.planned) && !(['compare', 'nativity', 'passion'].includes(currentView) && t.kind !== 'apostle'); t.group.traverse(o => { if (o.isInstancedMesh) o.visible = currentView !== 'compare' || o.userData.detail === 'rings'; }); }
  if (jesusTower?.standingGroup) jesusTower.standingGroup.visible = completionMode === 'standing' && !['compare', 'nativity', 'passion'].includes(currentView);
}
function setCompletion(mode) {
  completionMode = mode;
  $$('[data-completion]').forEach(b => b.classList.toggle('active', b.dataset.completion === mode));
  for (const o of plannedObjects) o.visible = mode === 'complete';
  applyTowerVisibility();
  $('#completion-note').textContent = mode === 'complete' ? 'Complete intended composition. Planned fabric is shown solid; status remains schematic.' : 'Schematic standing reference: proposed Glory towers and complete Jesus crown are hidden. Not a dated construction survey.';
  $('#recon-badge span').textContent = mode === 'complete' ? '18 / 18 · PLANNED' : 'STANDING · SCHEMATIC';
  renderer.shadowMap.needsUpdate = true;
}
$$('[data-completion]').forEach(b => b.addEventListener('click', () => setCompletion(b.dataset.completion)));
buildTowerUI();

// ---------- Surface notebook: equations, parameters and visible defining lines ----------
function clearInspection() {
  inspectionGroup.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (Array.isArray(o.material)) o.material.forEach(m => m.dispose()); else o.material.dispose(); } });
  inspectionGroup.clear();
}
function segmentLines(segments, color = 0xf3cc76, opacity = .95) {
  const pts = [];
  for (const line of segments) for (let i = 0; i < line.length - 1; i++) pts.push(line[i], line[i + 1]);
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false });
  const l = new THREE.LineSegments(g, m); l.renderOrder = 60; inspectionGroup.add(l); return l;
}
function ellipsePoints(x, y, z, a, b, n = 72) {
  const pts = []; for (let i = 0; i <= n; i++) { const t = i / n * Math.PI * 2; pts.push(v3(x + a * Math.cos(t), y, z + b * Math.sin(t))); } return pts;
}
function buildInspection(s) {
  clearInspection(); if (!s) return;
  const d = s.data || {}, gold = [], cyan = [];
  if (d.type === 'tower') {
    const t = d.tower;
    if (d.profileType === 'hyperboloid') {
      const a = d.a, b = d.b, c = d.c, v0 = (t.y0 - d.axisY) / c, v1 = (t.y1 - d.axisY) / c;
      for (let j = 0; j < 24; j++) for (const family of [-1, 1]) {
        const th = j / 24 * Math.PI * 2, line = [];
        for (let k = 0; k <= 1; k++) { const v = k ? v1 : v0; line.push(v3(t.x + a * (Math.cos(th) + family * v * Math.sin(th)), d.axisY + c * v, t.z + b * (Math.sin(th) - family * v * Math.cos(th)))); }
        (family < 0 ? gold : cyan).push(line);
      }
      for (const y of [t.y0, d.axisY, t.y1]) { const r = t.profile(y); gold.push(ellipsePoints(t.x, y, t.z, r, r)); }
    } else {
      for (let j = 0; j < 10; j++) {
        const th = j / 10 * Math.PI * 2, line = [];
        for (let k = 0; k <= 30; k++) { const y = lerp(t.y0, t.y1, k / 30), r = t.profile(y) * 1.008; line.push(v3(t.x + Math.cos(th) * r, y, t.z + Math.sin(th) * r)); } gold.push(line);
      }
      for (let k = 0; k <= 5; k++) { const y = lerp(t.y0, t.y1, k / 5), r = t.profile(y) * 1.01; cyan.push(ellipsePoints(t.x, y, t.z, r, r)); }
    }
  } else if (d.type === 'vault' || d.type === 'oculus') {
    const { x, z, yHole, a, b, c, vMax } = d;
    for (let j = 0; j < 24; j++) for (const family of [-1, 1]) {
      const th = j / 24 * Math.PI * 2, line = [];
      for (let k = 0; k <= 1; k++) { const v = k ? vMax : 0; line.push(v3(x + a * (Math.cos(th) + family * v * Math.sin(th)), yHole + c * v - .055, z + b * (Math.sin(th) - family * v * Math.cos(th)))); }
      (family < 0 ? gold : cyan).push(line);
    }
    gold.push(ellipsePoints(x, yHole - .07, z, a, b));
    cyan.push(ellipsePoints(x, yHole - d.depth - .08, z, d.outerA, d.outerB));
    gold.push([v3(x + d.outerA + 1.2, yHole, z), v3(x + d.outerA + 1.2, yHole - d.depth, z)]);
  } else if (d.type === 'column') {
    for (let j = 0; j < 12; j++) {
      const th = j / 12 * Math.PI * 2, line = [];
      for (let k = 0; k <= 30; k++) { const t = k / 30, r = columnRadius(th, t, d.R) + .035; line.push(v3(d.x + Math.cos(th) * r, .45 + t * d.H, d.z + Math.sin(th) * r)); } gold.push(line);
    }
    for (const [t, arr] of [[0, gold], [.5, cyan], [1, gold]]) {
      const ring = []; for (let j = 0; j <= 72; j++) { const th = j / 72 * Math.PI * 2, r = columnRadius(th, t, d.R) + .045; ring.push(v3(d.x + Math.cos(th) * r, .45 + t * d.H, d.z + Math.sin(th) * r)); } arr.push(ring);
    }
    for (const pts of d.branches) cyan.push(pts.map(p => v3(p.x + d.x, p.y, p.z + d.z)));
  } else if (d.type === 'stair') {
    const c = d.center, helix = [];
    for (let i = 0; i <= d.steps * 4; i++) { const t = i / 4, a = t * d.angleStep; helix.push(v3(c.x + Math.cos(a) * (d.r1 + .08), .35 + t * d.rise, c.z + Math.sin(a) * (d.r1 + .08))); }
    gold.push(helix); cyan.push([v3(c.x, 0, c.z), v3(c.x, d.height + 1, c.z)]);
    for (const y of [0, d.height * .5, d.height]) cyan.push(ellipsePoints(c.x, y + .2, c.z, d.r1 + .15, d.r1 + .15));
  } else if (d.type === 'facade') {
    const study = new THREE.Group();
    const source = d.facade === 'Nativity' ? nativityFacade : d.facade === 'Passion' ? passionFacade : gloryFacade;
    study.position.copy(source.position); study.rotation.copy(source.rotation); inspectionGroup.add(study);
    const addLocal = (pts, color) => { const l = lineObject(pts, color); study.add(l); };
    if (d.facade === 'Passion') {
      for (let j = 0; j < 6; j++) { const u = -18 + j * 7.2; addLocal([v3(u, .4, 6), v3(u + (j < 3 ? -.7 : .7), 12.3, 3.3), v3(u, 25.5, .7)], 0x8fd2d6); }
      addLocal([v3(-23.5, 27, 2.4), v3(0, 39, 1.5), v3(23.5, 27, 2.4)], 0xf0ca76);
    } else {
      for (const [u, w, h] of [[-13.2, 9.2, 17], [0, 10.4, 21], [13.2, 9.2, 17]]) for (const k of [0, 2, 4]) addLocal(pointedArchPoints(w + 1 + k * 1.03, h + .6 + k * .72, .45, 2.2 + k * .25), k === 2 ? 0x8fd2d6 : 0xf0ca76);
    }
  } else if (d.type === 'stair-shaft') {
    for (const y of [0, d.height * .5, d.height]) gold.push(ellipsePoints(d.center.x, y, d.center.z, 3.7, 3.7));
  } else if (s.object) {
    const helper = new THREE.BoxHelper(s.object, 0xf0ca76); helper.material.depthTest = false; helper.renderOrder = 60; inspectionGroup.add(helper);
  }
  if (gold.length) segmentLines(gold, 0xf3cd78, .94);
  if (cyan.length) segmentLines(cyan, 0x8fd7dc, .9);
  inspectionGroup.visible = definingLines;
}
function polygonSVG(n, cx, cy, r, rot = 0) {
  let p = ''; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + rot; p += `${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)} `; } return p;
}
function diagramFor(s) {
  const d = s.data || {};
  if (d.type === 'vault' || d.type === 'oculus') return `<svg viewBox="0 0 280 130"><path class="dim" d="M140 8v112M25 105h230"/><path d="M80 15Q128 68 48 105M200 15Q152 68 232 105"/><path class="accent" d="M96 15L58 105M116 15L78 105M136 15L98 105M156 15L118 105M176 15L138 105M196 15L158 105M184 15L222 105M164 15L202 105M144 15L182 105M124 15L162 105M104 15L142 105"/><ellipse cx="140" cy="15" rx="60" ry="6"/><ellipse cx="140" cy="105" rx="92" ry="9"/><text x="177" y="12">WAIST / OCULUS</text><text x="172" y="122">VAULT RIM</text></svg>`;
  if (d.type === 'column') return `<svg viewBox="0 0 280 130"><polygon points="${polygonSVG(8, 54, 65, 35, Math.PI / 8)}"/><polygon class="accent" points="${polygonSVG(16, 140, 65, 35, 0)}"/><circle cx="226" cy="65" r="34"/><path class="dim" d="M18 110h244"/><text x="32" y="124">8 SIDES</text><text x="116" y="124">16 SIDES</text><text x="202" y="124">CIRCLE</text><path class="dim" d="M91 65h13M177 65h13"/></svg>`;
  if (d.type === 'tower') return `<svg viewBox="0 0 280 130"><path class="dim" d="M140 8v112M45 119h190"/><path d="M110 116Q129 74 134 18M170 116Q151 74 146 18"/><path class="accent" d="M103 30h74M107 52h66M112 76h56M118 99h44"/><path d="M140 4v18M132 10h16"/><text x="176" y="18">${d.tower.H} m</text><text x="166" y="112">OPEN SHAFT</text></svg>`;
  if (d.type === 'stair') return `<svg viewBox="0 0 280 130"><path class="dim" d="M50 110h190M140 10v105"/><path d="M65 105C105 82 175 123 215 100S175 62 65 75S105 37 215 50S175 12 65 25"/><path class="accent" d="M65 105C105 82 175 123 215 100"/><ellipse cx="140" cy="110" rx="91" ry="8"/><text x="174" y="18">RISE / HELIX</text></svg>`;
  if (d.type === 'facade') return `<svg viewBox="0 0 280 130"><path d="M30 112V64Q30 30 70 15Q110 30 110 64V112M43 112V65Q43 39 70 26Q97 39 97 65V112M56 112V68Q56 48 70 39Q84 48 84 68V112"/><path class="accent" d="M145 112L165 36L186 112M187 112L207 36L228 112M143 111h91M150 86h72"/><path class="dim" d="M15 112h240"/></svg>`;
  return `<svg viewBox="0 0 280 130"><rect x="50" y="12" width="180" height="104" rx="3"/><path class="accent" d="M50 42h180M50 76h180M92 12v104M145 12v104M195 12v104M50 12l180 104M92 12l138 89M50 54l88 62"/></svg>`;
}
function formulaFor(s) {
  const d = s.data || {};
  if (d.type === 'vault' || d.type === 'oculus') return 'x² / a² + z² / b² − (y − y₀)² / c² = 1';
  if (d.type === 'column') return 'r(θ, t) = R · section₈→₁₆→○(θ + πt / 8, t)';
  if (d.type === 'tower') return d.profileType === 'hyperboloid' ? 'x² / a² + z² / a² − (y − 160)² / c² = 1' : 'r(t) = r₀ (1 − κt)ᵖ · perforated bell shaft';
  if (d.type === 'stair') return 'x = r cos θ · z = r sin θ · y = y₀ + pθ / 2π';
  if (d.type === 'facade') return d.facade === 'Passion' ? 'six inclined axes → one triangular entablature' : 'pointed archivolt + nested radial relief + natural growth';
  return 'lead cames → coloured cells → projected light';
}
function parametersFor(s) {
  const d = s.data || {}, rows = [];
  if (d.type === 'vault' || d.type === 'oculus') rows.push([`${d.a.toFixed(2)} × ${d.b.toFixed(2)} m`, 'waist semi-axes'], [`${d.depth.toFixed(1)} m`, 'hyperboloid drop'], [`${(d.yHole - d.depth).toFixed(1)} m`, 'lower vault rim'], [`${d.yHole.toFixed(1)} m`, 'oculus height']);
  else if (d.type === 'column') rows.push([`${d.R.toFixed(2)} m`, 'section radius'], [`${d.H.toFixed(1)} m`, 'shaft to knot'], ['4 → 8', 'curved branches'], ['22.5°', 'section rotation']);
  else if (d.type === 'tower') rows.push([`${d.tower.H} m`, 'planned height'], [`${d.baseR?.toFixed(1) || '4.4'} m`, d.profileType === 'hyperboloid' ? 'hyperboloid waist' : 'base radius'], [d.tower.kind.toUpperCase(), 'hierarchy'], [d.tower.planned ? 'PLANNED' : 'STANDING', 'schematic status']);
  else if (d.type === 'stair') rows.push([`${Math.round(d.rise * 1000)} mm`, 'rise per tread'], ['18°', 'rotation per tread'], [`${d.steps}`, 'studied treads'], [`${d.height.toFixed(1)} m`, 'cutaway height']);
  else if (d.type === 'facade') rows.push([d.facade.toUpperCase(), 'facade'], [d.facade === 'Passion' ? '6' : '3', d.facade === 'Passion' ? 'inclined supports' : 'sculpted portals'], ['4', 'apostle towers'], [d.facade === 'Glory' ? 'PLANNED' : 'STANDING', 'schematic status']);
  else if (d.palette) rows.push([d.palette, 'glass palette'], ['LIVE', 'solar projection']);
  return rows.map(r => `<div><b>${r[0]}</b><span>${r[1]}</span></div>`).join('');
}
function openGeometry(s) {
  if (!s) return;
  $('#geometry-panel').classList.remove('hidden'); $('#geometry-actions').classList.remove('hidden'); $('#geometry-toggle').classList.add('active');
  $('#surface-title').textContent = s.label;
  $('#surface-body').innerHTML = `<div class="surface-family">${s.family}</div><p class="surface-desc">${s.description}</p><div class="surface-diagram">${diagramFor(s)}</div><div class="formula">${formulaFor(s)}</div><div class="parameter-grid">${parametersFor(s)}</div><p class="surface-tip"><b>Gold + cyan lines</b> expose the selected construction. Drag to inspect their spatial relationship; the surface remains visible beneath the study lines.</p>`;
}
function selectSurface(s, open = true) {
  if (!s) return; selectedSurface = s; definingLines = true; buildInspection(s); if (open) openGeometry(s); $('#lines-btn').classList.add('active');
}
$('#geometry-toggle').addEventListener('click', () => {
  if (!$('#geometry-panel').classList.contains('hidden')) { clearSelection(); return; }
  let s = selectedSurface;
  if (!s) {
    const id = currentView === 'stair' ? 'spiral-stair' : currentView === 'branches' ? 'nave-column-1-3' : isInterior() ? 'crossing-hyperboloid' : currentView === 'nativity' ? 'nativity-facade' : currentView === 'passion' ? 'passion-facade' : 'jesus';
    s = SURFACES[id];
  }
  if (s) selectSurface(s); else { $('#geometry-panel').classList.remove('hidden'); }
});
$('#lines-btn').addEventListener('click', () => { definingLines = !definingLines; inspectionGroup.visible = definingLines; $('#lines-btn').classList.toggle('active', definingLines); });
$('#focus-btn').addEventListener('click', () => {
  const s = selectedSurface; if (!s) return; const d = s.data || {};
  if (d.type === 'tower') { focusTower(d.tower); return; }
  if (d.type === 'facade') { setView(d.view); return; }
  let target, pos, fov = 52;
  if (d.type === 'column') { target = v3(d.x, d.H + 6, d.z); pos = target.clone().add(v3(12, 4, 15)); }
  else if (d.type === 'vault' || d.type === 'oculus') { target = v3(d.x, d.yHole - d.depth * .55, d.z); pos = target.clone().add(v3(d.outerA * .85, -1.5, d.outerB * 1.6)); fov = 58; }
  else if (d.type === 'stair' || d.type === 'stair-shaft') { setView('stair'); return; }
  else { const box = new THREE.Box3().setFromObject(s.object); box.getCenter(target = v3()); pos = target.clone().add(v3(8, 5, 12)); }
  tween = { start: elapsed, duration: 1.5, fromPos: camera.position.clone(), toPos: pos, fromTarget: controls.target.clone(), toTarget: target, fromFov: camera.fov, toFov: fov, walk: false }; controls.enabled = false;
});

// ---------- Solar light, stained-glass projection and time controls ----------
const dawnColor = new THREE.Color(0xffad72), noonColor = new THREE.Color(0xfff1d5), skyDay = new THREE.Color(0x3f728c), skyDusk = new THREE.Color(0x596574), horizonDay = new THREE.Color(0xa8bdc0), horizonDusk = new THREE.Color(0xe4a07f);
function updateLighting() {
  const t = (hour - 6) / 14, az = t * Math.PI, day = clamp(Math.sin(az), 0, 1), alt = day * 1.12, horizontal = Math.cos(alt);
  const sunDir = v3(Math.cos(az) * horizontal, Math.sin(alt), Math.sin(az) * .38 * horizontal).normalize();
  sun.position.copy(sunDir).multiplyScalar(245); sun.position.y += 15; sun.target.position.set(0, 25, 0);
  sun.intensity = (.28 + 2.75 * day) * (isInterior() ? .58 : 1); sun.color.copy(dawnColor).lerp(noonColor, smooth(day * 1.65));
  hemi.intensity = (.34 + .82 * day) * (isInterior() ? .9 : 1); fill.intensity = .22 + .38 * day; fill.visible = !isInterior();
  interiorFill.intensity = 285 - 115 * day; altarLight.intensity = 180 + 45 * (1 - day);
  renderer.toneMappingExposure = (isInterior() ? 1.05 : .94) + day * .17;
  scene.environmentIntensity = .12 + .22 * day;
  const dusk = 1 - smooth(day / .42);
  skyUniforms.sunDir.value.copy(sunDir); skyUniforms.day.value = day; skyUniforms.dusk.value = dusk;
  skyUniforms.topColor.value.copy(skyDusk).lerp(skyDay, smooth(day * 1.4)); skyUniforms.horizonColor.value.copy(horizonDusk).lerp(horizonDay, smooth(day * 1.7));
  scene.fog.color.copy(skyUniforms.horizonColor.value).lerp(new THREE.Color(0x9da9a0), .28);
  for (let i = 0; i < windowMaterials.length; i++) {
    const side = i < 2 ? 1 : -1, alignment = clamp(side * sunDir.x * 2 + .2, 0, 1);
    const v = .52 + day * .55 + alignment * day * .42; windowMaterials[i].color.setRGB(v, v, v);
  }
  for (const p of patches) {
    const alignment = clamp(p.side * sunDir.x * 2.4 + .18, 0, 1), active = smooth(alignment) * day;
    const travel = clamp(17 / Math.max(sunDir.y, .42), 10, 34) * (p.side > 0 ? 2.2 : 1), rawX = p.side * 21.2 - sunDir.x * travel;
    p.mesh.position.x = clamp(rawX, -18.8, 18.8); p.mesh.position.z = p.z + (hour - 13) * .72 + p.offset + sunDir.z * 6;
    p.mesh.rotation.set(-Math.PI / 2, 0, 0); p.mesh.rotateOnWorldAxis(Y_AXIS, p.side * .16 + (hour - 13) * .055); p.mesh.scale.set(1 + (1 - day) * .25, .85 + (1 - day) * .85, 1);
    p.mesh.material.opacity = Math.abs(rawX) > 21 ? 0 : .68 * active;
  }
  for (let i = 0; i < coloredLights.length; i++) {
    const l = coloredLights[i], side = i < 2 ? 1 : -1, active = smooth(clamp(side * sunDir.x * 2.3 + .12, 0, 1)) * day;
    l.position.set(side * 21, 20, i % 2 ? 19 : -16); l.target.position.set(clamp(side * 20 - sunDir.x * 28, -17, 17), 5 + (i % 2) * 13, l.position.z + (hour - 13) * .8);
    l.visible = isInterior() && clamp(side * sunDir.x * 2.3, 0, 1) > .025; l.intensity = active * (i % 2 ? 820 : 1080); l.color.set(i === 0 ? 0xffa94f : i === 1 ? 0xe65c46 : i === 2 ? 0x3c91d0 : 0x48b69d);
  }
}
function updateTimeUI() {
  const mins = Math.round(hour * 60), hh = Math.floor(mins / 60), mm = mins % 60;
  $('#time-readout').textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  $('#hour-slider').value = hour;
  $('#light-phase').textContent = hour < 10.5 ? 'MORNING · EAST GLASS' : hour < 14.5 ? 'MIDDAY · OCULI' : hour < 17.5 ? 'AFTERNOON · WEST GLASS' : 'VESPERS · AMBER STONE';
  $('#sun-play').textContent = timePlaying ? 'Ⅱ' : '▶'; $('#sun-play').setAttribute('aria-label', timePlaying ? 'Pause time of day' : 'Play time of day');
  $('#sun-auto').textContent = timePlaying ? 'SUN IN MOTION · 1×' : 'SUN HELD · EXPLORE';
}
$('#hour-slider').addEventListener('input', e => { hour = parseFloat(e.target.value); timePlaying = false; renderer.shadowMap.needsUpdate = true; updateLighting(); updateTimeUI(); });
$('#sun-play').addEventListener('click', () => { timePlaying = !timePlaying; updateTimeUI(); });
$$('[data-hour]').forEach(b => b.addEventListener('click', () => { hour = parseFloat(b.dataset.hour); timePlaying = false; updateLighting(); updateTimeUI(); }));

// ---------- Picking and floor-level navigation ----------
const raycaster = new THREE.Raycaster(); raycaster.far = 650;
const pointer = { x: 0, y: 0, inside: false, dirty: false, downX: 0, downY: 0, lastX: 0, lastY: 0, dragging: false };
function objectInScene(o) { let p = o; while (p) { if (!p.visible) return false; if (p === scene) return true; p = p.parent; } return false; }
function performRaycast(select = false) {
  if (!pointer.inside) { surfaceUnderCursor = ''; $('#cursor-label').classList.add('hidden'); return null; }
  const w = innerWidth, h = innerHeight; let cam = camera, rx = pointer.x, rw = w;
  if (currentView === 'compare') { const left = pointer.x < w / 2; cam = left ? natCamera : passCamera; rw = w / 2; rx = left ? pointer.x : pointer.x - rw; }
  const ndc = new THREE.Vector2(rx / rw * 2 - 1, -(pointer.y / h) * 2 + 1); raycaster.setFromCamera(ndc, cam);
  const active = selectables.filter(objectInScene); const hits = raycaster.intersectObjects(active, false);
  const hit = hits.find(h => h.object.userData.surface);
  if (hit) {
    const s = hit.object.userData.surface; surfaceUnderCursor = s.label;
    const el = $('#cursor-label'); el.innerHTML = `${s.label}<small>${s.family} · CLICK TO INSPECT</small>`; el.style.left = `${clamp(pointer.x + 15, 8, innerWidth - 230)}px`; el.style.top = `${clamp(pointer.y + 14, 85, innerHeight - 145)}px`; el.classList.remove('hidden'); canvas.style.cursor = currentView === 'nave' && pointer.dragging ? 'grabbing' : 'crosshair';
    if (select) selectSurface(SURFACES[s.id] || s);
    return s;
  }
  surfaceUnderCursor = ''; $('#cursor-label').classList.add('hidden'); canvas.style.cursor = currentView === 'nave' ? 'grab' : 'default'; return null;
}
canvas.addEventListener('pointerdown', e => {
  canvas.focus(); walkFocused = true; pointer.downX = pointer.lastX = e.clientX; pointer.downY = pointer.lastY = e.clientY; pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true;
  if (currentView === 'nave' && !tween) { renderQuality(true); pointer.dragging = true; canvas.setPointerCapture(e.pointerId); }
  updateStory();
});
canvas.addEventListener('pointermove', e => {
  pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true; pointer.dirty = true;
  if (pointer.dragging && currentView === 'nave') {
    const dx = e.clientX - pointer.lastX, dy = e.clientY - pointer.lastY; walkYaw -= dx * .0032; walkPitch = clamp(walkPitch - dy * .0032, -1.35, 1.48);
  }
  pointer.lastX = e.clientX; pointer.lastY = e.clientY;
});
canvas.addEventListener('pointerup', e => {
  const moved = Math.hypot(e.clientX - pointer.downX, e.clientY - pointer.downY); pointer.dragging = false; renderQuality(false);
  if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true; if (moved < 6) performRaycast(true);
});
canvas.addEventListener('pointercancel', () => { pointer.dragging = false; });
canvas.addEventListener('pointerleave', () => { pointer.inside = false; pointer.dirty = true; surfaceUnderCursor = ''; $('#cursor-label').classList.add('hidden'); });
canvas.addEventListener('wheel', e => {
  if (currentView !== 'nave' || tween) return; e.preventDefault(); const d = v3(Math.sin(walkYaw) * Math.cos(walkPitch), Math.sin(walkPitch), -Math.cos(walkYaw) * Math.cos(walkPitch)); camera.position.addScaledVector(d, -e.deltaY * .012); constrainWalk();
}, { passive: false });
window.addEventListener('keydown', e => {
  if (e.code === 'Escape') { $('#recon-panel').classList.add('hidden'); clearSelection(); }
  keys[e.code] = true;
  if (currentView === 'nave' && walkFocused && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; pointer.dragging = false; });
function constrainWalk() {
  const p = camera.position; p.y = clamp(p.y, 1.15, 43);
  const xLimit = Math.abs(p.z) < 20 ? 32 : 20.5; p.x = clamp(p.x, -xLimit, xLimit); p.z = clamp(p.z, -57, 40);
  if (p.y < 38) for (const c of columnRecords) {
    const dx = p.x - c.group.position.x, dz = p.z - c.group.position.z, min = c.data.R + .34, d2 = dx * dx + dz * dz;
    if (d2 < min * min && d2 > .0001) { const d = Math.sqrt(d2); p.x = c.group.position.x + dx / d * min; p.z = c.group.position.z + dz / d * min; }
  }
}
function updateWalk(dt) {
  if (currentView !== 'nave' || tween) return;
  if (walkFocused) {
    const speed = (keys.ShiftLeft || keys.ShiftRight ? 9 : 5.2) * dt, forward = v3(Math.sin(walkYaw), 0, -Math.cos(walkYaw)), right = v3(Math.cos(walkYaw), 0, Math.sin(walkYaw));
    if (keys.KeyW) camera.position.addScaledVector(forward, speed); if (keys.KeyS) camera.position.addScaledVector(forward, -speed);
    if (keys.KeyD) camera.position.addScaledVector(right, speed); if (keys.KeyA) camera.position.addScaledVector(right, -speed);
    if (keys.KeyE) camera.position.y += speed * .7; if (keys.KeyQ) camera.position.y -= speed * .7; constrainWalk();
  }
  const d = v3(Math.sin(walkYaw) * Math.cos(walkPitch), Math.sin(walkPitch), -Math.cos(walkYaw) * Math.cos(walkPitch)); camera.lookAt(tmpV.copy(camera.position).add(d)); controls.target.copy(camera.position).addScaledVector(d, 12);
}

function updateLabels() {
  const allow = labelsOn && isExterior() && currentView !== 'compare';
  const occupied = [];
  const priority = { jesus: 0, mary: 1, evangelist: 2, apostle: 3 };
  const ordered = [...towers].sort((a, b) => priority[a.kind] - priority[b.kind]);
  for (const t of ordered) {
    const el = t.labelEl; let show = allow && (completionMode === 'complete' || !t.planned);
    if (currentView === 'tower' && towerFocus?.tower && t !== towerFocus.tower && t.kind === 'apostle') show = false;
    if (show) {
      tmpV.set(t.x, t.H + (t.kind === 'jesus' ? -8 : 2.2), t.z).project(camera);
      const x = (tmpV.x * .5 + .5) * innerWidth, y = (-tmpV.y * .5 + .5) * innerHeight;
      show = tmpV.z > -1 && tmpV.z < 1 && x > 12 && x < innerWidth - 12 && y > 88 && y < innerHeight - 122;
      if (show) {
        const collides = occupied.some(p => Math.abs(p.x - x) < 49 && Math.abs(p.y - y) < 22);
        if (collides && !['jesus', 'mary'].includes(t.kind)) show = false; else occupied.push({ x, y });
      }
      if (show) { el.style.left = `${x}px`; el.style.top = `${y}px`; }
    }
    el.classList.toggle('hidden', !show);
  }
}

// A dedicated study floor appears only in the isolated stair cutaway.
addMesh(new THREE.CircleGeometry(32, 64), MAT.dark, stairGroup, [0, -.17, 0], [-Math.PI / 2, 0, 0], null, false);
natCamera.position.set(230, 76, 105); natCamera.lookAt(30, 50, 0); natCamera.fov = 47;
passCamera.position.set(-230, 76, -105); passCamera.lookAt(-30, 50, 0); passCamera.fov = 47;
renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); natCamera.aspect = passCamera.aspect = (w / 2) / h; natCamera.updateProjectionMatrix(); passCamera.updateProjectionMatrix(); natCamera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();
function animate() {
  const profileStart = performance.now();
  const now = performance.now(), dt = Math.min((now - lastFrameTime) / 1000, .5); lastFrameTime = now; elapsed = (now - startTime) / 1000; frame++;
  if (timePlaying) { hour += dt * .10; if (hour > 20) hour = 6; }
  updateLighting(); updateTimeUI();
  if (tween) {
    const k = smooth((elapsed - tween.start) / tween.duration); camera.position.lerpVectors(tween.fromPos, tween.toPos, k); controls.target.lerpVectors(tween.fromTarget, tween.toTarget, k); camera.fov = lerp(tween.fromFov, tween.toFov, k); camera.updateProjectionMatrix(); camera.lookAt(controls.target);
    if (k >= 1) { renderQuality(false); const walk = tween.walk; tween = null; controls.enabled = !walk && currentView !== 'compare'; if (walk) syncWalkAngles(); }
  } else if (controls.enabled) controls.update();
  updateWalk(dt);
  if (pointer.dirty || frame % 24 === 0) { if (!pointer.dragging) performRaycast(false); pointer.dirty = false; }
  updateLabels();
  const profileRenderStart = performance.now();
  if (frame % 40 === 0) renderer.shadowMap.needsUpdate = true;
  if (currentView === 'compare') {
    const w = innerWidth, h = innerHeight, lw = Math.floor(w / 2);
    renderer.setScissorTest(true); renderer.setViewport(0, 0, lw, h); renderer.setScissor(0, 0, lw, h); renderer.render(scene, natCamera);
    renderer.setViewport(lw, 0, w - lw, h); renderer.setScissor(lw, 0, w - lw, h); renderer.render(scene, passCamera); renderer.setScissorTest(false);
  } else { renderer.setViewport(0, 0, innerWidth, innerHeight); renderer.render(scene, camera); }
  window.__FRAME_PROFILE__ = { updateMs: profileRenderStart - profileStart, renderMs: performance.now() - profileRenderStart };
  window.__SCENE_STATE__ = {
    frame, t: Number(elapsed.toFixed(3)),
    basilica: { view: currentView, hourOfDay: Number(hour.toFixed(3)), tallestTowerM: TOWER_HEIGHT, surfaceUnderCursor },
    reconstruction: { state: completionMode === 'complete' ? 'planned-complete' : 'schematic-standing-reference', plannedTowers: 18, visibleCompleteTowers: completionMode === 'complete' ? 18 : 13, interpretive: true, units: 'metres' },
    interior: { naveVaultM: 45, aisleVaultM: 30, eyeHeightM: Number(camera.position.y.toFixed(2)) },
    selectedSurface: selectedSurface?.id || null,
  };
  if (frame === 2) { $('#loading').style.opacity = '0'; setTimeout(() => $('#loading').classList.add('hidden'), 650); }
}
updateStory(); updateLighting(); updateTimeUI(); setCompletion('complete');
window.__SAGRADA__ = { renderer, scene, camera, setView, setHour: h => { hour = clamp(h, 6, 20); timePlaying = false; }, select: id => selectSurface(SURFACES[id]), towers, surfaces: SURFACES, setCompletion };
renderer.setAnimationLoop(animate);
