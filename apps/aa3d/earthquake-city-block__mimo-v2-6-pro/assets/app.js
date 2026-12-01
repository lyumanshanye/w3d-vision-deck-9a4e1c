// ============================================================================
// Earthquake City Block — interactive structural response experiment
// three.js view + simplified shear-building dynamics (see ./model.js)
// ============================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BUILDING_DEFS, ShearBuilding, generateGroundMotion, responseSpectrum, accelAt,
  groundMotionPGA, groundMotionDuration, G, clamp,
} from './model.js';

const $ = (id) => document.getElementById(id);
const fmt = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '—');

// ---------------------------------------------------------------------------
// global experiment state
// ---------------------------------------------------------------------------
const SIM_DT = 0.0025;          // structural time step (s)
const SAMPLE_DT = 0.05;         // chart sampling (s)

const state = {
  magnitude: 7.2,
  distanceKm: 35,
  damperEnabled: false,
  exag: 6,
  speed: 1,
  selected: 2,                  // index of the inspected building (Vista Court)
  phase: 'idle',                // idle | run | hold | done
  autoDemo: true,
  t: 0,                         // simulation time (s)
  frame: 0,
  startedAt: performance.now(),
};

// ---------------------------------------------------------------------------
// renderer / scene / camera
// ---------------------------------------------------------------------------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: true, powerPreference: 'high-performance', stencil: false,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xa8bfd6, 900, 3000);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.6, 4200);
camera.position.set(276, 158, 344);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(-78, 88, -14);
controls.enableDamping = true;
controls.dampingFactor = 0.055;
controls.minDistance = 55;
controls.maxDistance = 1250;
controls.maxPolarAngle = Math.PI * 0.495;
controls.update();

// ---------------------------------------------------------------------------
// lighting + sky
// ---------------------------------------------------------------------------
const sun = new THREE.DirectionalLight(0xfff0d8, 3.1);
sun.position.set(330, 430, 330);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.near = 60;
sun.shadow.camera.far = 1250;
const S = 330;
sun.shadow.camera.left = -S; sun.shadow.camera.right = S;
sun.shadow.camera.top = S; sun.shadow.camera.bottom = -S;
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.55;
scene.add(sun);
scene.add(sun.target);
sun.target.position.set(0, 40, 0);

const hemi = new THREE.HemisphereLight(0xbcd8f2, 0x4a5058, 1.55);
scene.add(hemi);
const fill = new THREE.DirectionalLight(0x8fbdf2, 1.15);
fill.position.set(-300, 220, -330);
scene.add(fill);

async function loadSky() {
  try {
    const hdr = await new HDRLoader().loadAsync('./assets/sky.hdr');
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = hdr;
    scene.backgroundIntensity = 0.95;
    // image based lighting is the single most expensive per-pixel operation in
    // software WebGL, so lighting comes from the analytic lights instead
    scene.environment = null;
  } catch (e) {
    console.warn('sky load failed, using gradient', e);
    scene.background = new THREE.Color(0x8fb4d6);
  }
}

// ---------------------------------------------------------------------------
// material helpers — Lambert/Phong shading is dramatically cheaper than the
// PBR + image-based path under software WebGL, and reads better at city scale
// ---------------------------------------------------------------------------
function facadeMat(opts) {
  return new THREE.MeshLambertMaterial(opts);
}
function solidMat(opts) {
  return new THREE.MeshPhongMaterial(Object.assign({ shininess: 26, specular: 0x2b3138 }, opts));
}
function metalMat(opts) {
  return new THREE.MeshPhongMaterial(Object.assign({
    shininess: 110, specular: 0x9aa6b2, color: 0xb7c0c9,
  }, opts));
}

// ---------------------------------------------------------------------------
// texture helpers (procedural facades + site plan)
// ---------------------------------------------------------------------------
const texLoader = new THREE.TextureLoader();

function loadTex(path, repeat = 1, srgb = true) {
  const t = texLoader.load(path);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 2;
  return t;
}

// --- facade texture: one band = one storey, v spans a single band ----------
function facadeTexture(def) {
  const bands = 8;
  const bandH = 48;
  const W = 512, H = bands * bandH;
  const base = new THREE.Color(def.ui);
  const glassy = def.style === 'glass';
  return canvasTexture(W, H, (g) => {
    for (let b = 0; b < bands; b++) {
      const y0 = b * bandH;
      // cladding / mullion field
      const clad = glassy
        ? base.clone().lerp(new THREE.Color(0xdfe8f0), 0.34)
        : base.clone().lerp(new THREE.Color(0xf2ede6), 0.22);
      g.fillStyle = `#${clad.getHexString()}`;
      g.fillRect(0, y0, W, bandH);

      const bays = def.bays;
      const bayW = W / bays;
      const pad = glassy ? bayW * 0.075 : bayW * 0.2;
      const winTop = y0 + bandH * (glassy ? 0.1 : 0.16);
      const winBot = y0 + bandH * (glassy ? 0.93 : 0.8);

      for (let i = 0; i < bays; i++) {
        const x = i * bayW + pad;
        const w = bayW - pad * 2;
        const r = (i * 37 + b * 53) % 24;
        const shade = 0.34 + (r / 24) * 0.5;
        const gl = base.clone().lerp(new THREE.Color(0x2c4055), glassy ? 0.34 + shade * 0.3 : 0.42 + shade * 0.28);
        const grad = g.createLinearGradient(x, winTop, x + w * 0.55, winBot);
        grad.addColorStop(0, `#${gl.clone().multiplyScalar(1.42).getHexString()}`);
        grad.addColorStop(0.42, `#${gl.clone().multiplyScalar(1.02).getHexString()}`);
        grad.addColorStop(1, `#${gl.clone().multiplyScalar(0.68).getHexString()}`);
        g.fillStyle = grad;
        g.fillRect(x, winTop, w, winBot - winTop);

        // sky reflection streak
        g.fillStyle = 'rgba(220,238,255,0.16)';
        g.fillRect(x + w * 0.12, winTop, w * 0.2, (winBot - winTop) * 0.82);
        // lit interior
        const lit = (i * 17 + b * 11) % 13;
        if (lit === 0 || lit === 5 || lit === 9) {
          g.fillStyle = `rgba(255,220,158,${lit === 0 ? 0.26 : 0.11})`;
          g.fillRect(x, winTop + (winBot - winTop) * 0.1, w, (winBot - winTop) * 0.62);
        }
        // frame / mullion
        g.fillStyle = glassy ? 'rgba(228,236,244,0.20)' : 'rgba(236,232,224,0.30)';
        g.fillRect(x - pad * 0.35, winTop - 1, Math.max(1.2, pad * 0.5), winBot - winTop + 2);
        g.fillRect(x + w - pad * 0.15, winTop - 1, Math.max(1.2, pad * 0.5), winBot - winTop + 2);
        // transom
        g.fillStyle = 'rgba(255,255,255,0.10)';
        g.fillRect(x, winTop + (winBot - winTop) * 0.62, w, 1.6);
      }

      // spandrel / slab shadow
      const span = glassy ? base.clone().multiplyScalar(0.66) : base.clone().multiplyScalar(0.82);
      g.fillStyle = `#${span.getHexString()}`;
      g.fillRect(0, y0 + bandH * 0.93, W, bandH * 0.07);
      g.fillStyle = 'rgba(255,255,255,0.13)';
      g.fillRect(0, y0 + bandH * 0.9, W, 1.6);
      g.fillStyle = 'rgba(0,0,0,0.16)';
      g.fillRect(0, y0, W, 2.2);
    }
    // fine grain
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.035})`;
      g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }
  });
}

// --- site plan: roads, sidewalks, plots, markings --------------------------
function siteTexture() {
  return canvasTexture(2048, 1638, (g, W, H) => {
    const px = W / 520;                     // world meters -> pixels (520 x 416 m)
    const mx = (x) => (x + 260) * px;       // world x -> canvas x
    const mz = (z) => (z + 208) * px;       // world z -> canvas y
    // asphalt base
    g.fillStyle = '#3b3f45';
    g.fillRect(0, 0, W, H);
    // noise-ish speckle
    for (let i = 0; i < 5200; i++) {
      const x = Math.random() * W, y = Math.random() * H;
      g.fillStyle = `rgba(${180 + Math.random() * 50},${180 + Math.random() * 50},${190 + Math.random() * 50},${0.03 + Math.random() * 0.05})`;
      g.fillRect(x, y, 2 + Math.random() * 5, 2 + Math.random() * 5);
    }
    // block plots (pavement)
    const plots = [
      [-238, -196, -14, -22], [-8, -196, 238, -22],
      [-238, 6, -14, 196], [-8, 6, 238, 196],
    ];
    for (const [x0, z0, x1, z1] of plots) {
      g.fillStyle = '#5b6068';
      g.fillRect(mx(x0), mz(z0), (x1 - x0) * px, (z1 - z0) * px);
      // paving grid
      g.strokeStyle = 'rgba(255,255,255,0.055)';
      g.lineWidth = 1.4;
      for (let x = x0; x < x1; x += 12) {
        g.beginPath(); g.moveTo(mx(x), mz(z0)); g.lineTo(mx(x), mz(z1)); g.stroke();
      }
      for (let z = z0; z < z1; z += 12) {
        g.beginPath(); g.moveTo(mx(x0), mz(z)); g.lineTo(mx(x1), mz(z)); g.stroke();
      }
    }
    // road markings — main streets
    const drawRoadLine = (x0, z0, x1, z1) => {
      g.strokeStyle = 'rgba(240,238,220,0.85)';
      g.lineWidth = 2.2;
      g.setLineDash([26, 22]);
      g.beginPath(); g.moveTo(mx(x0), mz(z0)); g.lineTo(mx(x1), mz(z1)); g.stroke();
      g.setLineDash([]);
    };
    drawRoadLine(-260, -8, 260, -8);       // horizontal street centre
    drawRoadLine(-21, -208, -21, 208);     // vertical street centre
    // solid edge lines
    g.strokeStyle = 'rgba(240,238,220,0.5)';
    g.lineWidth = 2.4;
    for (const z of [-17, 1]) { g.beginPath(); g.moveTo(mx(-260), mz(z)); g.lineTo(mx(260), mz(z)); g.stroke(); }
    for (const x of [-30, -12]) { g.beginPath(); g.moveTo(mx(x), mz(-208)); g.lineTo(mx(x), mz(208)); g.stroke(); }
    // crosswalks
    const stripes = (cx, cz, horizontal) => {
      g.fillStyle = 'rgba(245,243,228,0.85)';
      for (let i = -5; i <= 5; i++) {
        if (horizontal) g.fillRect(mx(cx + i * 5), mz(cz - 8), 3.1 * px, 16 * px);
        else g.fillRect(mx(cx - 8), mz(cz + i * 5), 16 * px, 3.1 * px);
      }
    };
    stripes(-46, -8, true); stripes(24, -8, true);
    stripes(-21, -52, false); stripes(-21, 46, false);
    // parking bays along the horizontal street
    g.strokeStyle = 'rgba(240,238,220,0.35)';
    g.lineWidth = 1.6;
    for (let x = -230; x < 230; x += 9) {
      g.beginPath(); g.moveTo(mx(x), mz(-16.5)); g.lineTo(mx(x), mz(-9)); g.stroke();
    }
  });
}

// --- soft dust sprite -----------------------------------------------------
function dustTexture() {
  return canvasTexture(128, 128, (g, W, H) => {
    const grad = g.createRadialGradient(W / 2, H / 2, 4, W / 2, H / 2, W / 2);
    grad.addColorStop(0, 'rgba(226,214,196,0.95)');
    grad.addColorStop(0.45, 'rgba(206,192,172,0.42)');
    grad.addColorStop(1, 'rgba(190,176,158,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
  });
}

// ---------------------------------------------------------------------------
// box-soup geometry builder (one merged mesh per structural part)
// ---------------------------------------------------------------------------
const FACES = [
  { n: [1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], o: [1, -1, -1] },
  { n: [-1, 0, 0], u: [0, 0, -1], v: [0, 1, 0], o: [-1, -1, 1] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1], o: [-1, 1, -1] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, -1], o: [-1, -1, 1] },
  { n: [0, 0, 1], u: [-1, 0, 0], v: [0, 1, 0], o: [1, -1, 1] },
  { n: [0, 0, -1], u: [1, 0, 0], v: [0, 1, 0], o: [-1, -1, -1] },
];

class BoxSoup {
  constructor() {
    this.pos = []; this.nrm = []; this.uv = []; this.story = [];
  }
  box(cx, cy, cz, sx, sy, sz, story, uScale = 1, vScale = 1, vOff = 0, uOff = 0) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    for (const f of FACES) {
      const base = this.pos.length / 3;
      const uLen = Math.abs(f.u[0]) * sx + Math.abs(f.u[1]) * sy + Math.abs(f.u[2]) * sz;
      const vLen = Math.abs(f.v[0]) * sx + Math.abs(f.v[1]) * sy + Math.abs(f.v[2]) * sz;
      const corners = [
        [f.o[0], f.o[1], f.o[2]],
        [f.o[0] + f.u[0] * 2, f.o[1] + f.u[1] * 2, f.o[2] + f.u[2] * 2],
        [f.o[0] + f.u[0] * 2 + f.v[0] * 2, f.o[1] + f.u[1] * 2 + f.v[1] * 2, f.o[2] + f.u[2] * 2 + f.v[2] * 2],
        [f.o[0] + f.v[0] * 2, f.o[1] + f.v[1] * 2, f.o[2] + f.v[2] * 2],
      ];
      const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
      for (let i = 0; i < 4; i++) {
        const c = corners[i];
        this.pos.push(cx + c[0] * hx, cy + c[1] * hy, cz + c[2] * hz);
        this.nrm.push(f.n[0], f.n[1], f.n[2]);
        this.uv.push(
          uOff + uvs[i][0] * uLen * uScale,
          vOff + uvs[i][1] * vLen * vScale,
        );
        this.story.push(story);
      }
      // two triangles (0,1,2)(0,2,3)
      this.tri(base, base + 1, base + 2);
      this.tri(base, base + 2, base + 3);
    }
  }
  tri(a, b, c) {
    if (!this.idx) this.idx = [];
    this.idx.push(a, b, c);
  }
  build() {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(this.pos);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nrm), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setIndex(this.idx);
    return {
      geometry: g,
      rest: pos.slice(),
      story: Int16Array.from(this.story),
      nrmRest: new Float32Array(this.nrm),
    };
  }
}

// ---------------------------------------------------------------------------
// buildings
// ---------------------------------------------------------------------------
const LAYOUT = [
  { x: -190, z: 86, rot: 0 },        // Brick Walk-up
  { x: -100, z: 92, rot: 0 },        // Riverside Clinic
  { x: 30, z: 82, rot: 0 },          // Vista Court  (soft story)
  { x: 178, z: -96, rot: 0 },        // Marisol Hotel
  { x: -188, z: -96, rot: 0 },       // Civic Offices
  { x: -72, z: -102, rot: 0 },       // Harbor Tower
  { x: 74, z: -108, rot: 0 },        // Apex Tower
];

const towers = [];      // visual towers
const bldModels = [];   // structural models
let cityGroup = null;
let tmdAssembly = null;
let collapseFx = null;

function buildTower(def, index) {
  const [W, D] = def.footprint;
  const h = def.storyH;
  const N = def.stories;
  const bays = Math.max(4, Math.round(W / 4.4));
  def.bays = bays;
  const tex = facadeTexture(def);
  const mat = facadeMat({ map: tex, color: 0xffffff });
  const roofMat = solidMat({
    color: new THREE.Color(def.ui).multiplyScalar(0.52),
    shininess: 12, specular: 0x1c2228,
  });

  const soup = new BoxSoup();
  const maxDim = Math.max(W, D);
  const uScale = bays / maxDim;
  const bands = 8;
  const vScale = 1 / (bands * h);
  const vOf = (i) => (i % bands) / bands;
  const weak = !!def.weakStory;

  for (let i = 0; i < N; i++) {
    const y = i * h + h / 2;
    // storey shell
    soup.box(0, y, 0, W, h, D, i, uScale, vScale, vOf(i));
    // floor slab edge
    soup.box(0, i * h + 0.17, 0, W + 0.7, 0.34, D + 0.7, i, uScale, vScale, vOf(i));
    if (weak && i === 0) {
      // open soft storey: columns only (visually "weak")
      for (let cx = -1; cx <= 1; cx++) {
        for (let cz = -1; cz <= 1; cz++) {
          if (cx === 0 && cz === 0) continue;
          soup.box(cx * (W / 2 - 1.6), h / 2, cz * (D / 2 - 1.6), 1.5, h, 1.5, 0, uScale, vScale, vOf(0));
        }
      }
    }
  }
  // parapet + roof deck
  soup.box(0, N * h + 0.5, 0, W + 1.3, 1.0, D + 1.3, N - 1, uScale, vScale, vOf(N - 1));

  const built = soup.build();
  const mesh = new THREE.Mesh(built.geometry, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  const group = new THREE.Group();
  group.position.set(LAYOUT[index].x, 0, LAYOUT[index].z);
  group.add(mesh);

  // roof furniture ---------------------------------------------------------
  const roofGroup = new THREE.Group();
  roofGroup.position.y = N * h + 1.1;
  group.add(roofGroup);
  const rW = W * 0.22, rD = D * 0.22;
  const box1 = new THREE.Mesh(new THREE.BoxGeometry(rW, 2.4, rD), roofMat);
  box1.position.set(-W * 0.18, 1.2, -D * 0.16);
  box1.castShadow = box1.receiveShadow = true;
  roofGroup.add(box1);
  const box2 = new THREE.Mesh(new THREE.BoxGeometry(rW * 0.6, 1.5, rD * 0.7), roofMat);
  box2.position.set(W * 0.2, 0.75, D * 0.18);
  box2.castShadow = box2.receiveShadow = true;
  roofGroup.add(box2);
  if (N >= 12) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 7, 8), roofMat);
    mast.position.set(W * 0.3, 3.5, -D * 0.28);
    mast.castShadow = true;
    roofGroup.add(mast);
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.35, 16), roofMat);
    dish.position.set(-W * 0.3, 1.4, D * 0.26);
    dish.castShadow = true;
    roofGroup.add(dish);
  }

  scene.add(group);
  return { def, index, group, mesh, built, roofGroup, N, h, W, D, mat };
}

function buildTMD(tower) {
  const g = new THREE.Group();
  const N = tower.N, h = tower.h, W = tower.W, D = tower.D;
  g.position.set(LAYOUT[tower.index].x, 0, LAYOUT[tower.index].z);

  const steel = solidMat({ color: 0x6e3a42, shininess: 70, specular: 0x8b6a70 });
  const steelLight = metalMat({ color: 0xb2bfcb, shininess: 120, specular: 0xc9d4de });
  const massMat = solidMat({ color: 0xd9743f, shininess: 34, specular: 0x6b4a34 });
  const glass = new THREE.MeshPhongMaterial({
    color: 0x8fc0dc, shininess: 150, specular: 0xffffff,
    transparent: true, opacity: 0.17, side: THREE.DoubleSide, depthWrite: false,
  });

  // glazed machine-room volume around the top two storeys
  const roomY = (N - 2) * h;
  const room = new THREE.Mesh(new THREE.BoxGeometry(W - 3.2, h * 2 - 1.2, D - 3.2), glass);
  room.position.y = roomY + h;
  g.add(room);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(W - 1.6, 0.6, D - 1.6), steelLight);
  floor.position.y = roomY + 0.3;
  floor.receiveShadow = true;
  g.add(floor);

  // rails
  const railY = roomY + h * 0.82;
  for (const s of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(W * 0.52, 0.5, 0.55), steelLight);
    rail.position.set(0, railY, s * D * 0.2);
    rail.castShadow = true;
    g.add(rail);
  }
  // moving mass
  const mass = new THREE.Group();
  const block = new THREE.Mesh(new THREE.BoxGeometry(13.5, 9, 11), massMat);
  block.castShadow = block.receiveShadow = true;
  mass.add(block);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const collar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 10, 1.2), steel);
      collar.position.set(sx * 6.4, 0, sz * 5.1);
      collar.castShadow = true;
      mass.add(collar);
    }
  }
  mass.position.y = railY + 5.4;
  g.add(mass);

  // dampers + springs (fixed frame -> mass)
  const pistons = [];
  for (const s of [-1, 1]) {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 6.6, 12), steel);
    cyl.rotation.z = Math.PI / 2;
    cyl.position.set(s * (W * 0.185), railY + 3.2, 0);
    cyl.castShadow = true;
    g.add(cyl);
    pistons.push(cyl);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 6.4, 10), steelLight);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(s * (W * 0.185), railY + 3.2, 0);
    g.add(rod);
    pistons.push(rod);
  }
  // frame columns
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.1, h * 2 - 1, 1.1), steel);
      col.position.set(sx * (W / 2 - 3.4), roomY + h, sz * (D / 2 - 3.4));
      col.castShadow = true;
      g.add(col);
    }
  }
  // marker arrow on the mass (readable in close-up)
  const arrow = new THREE.Mesh(new THREE.BoxGeometry(16, 0.5, 0.5), steelLight);
  arrow.position.set(0, railY + 10.4, 0);
  g.add(arrow);

  scene.add(g);
  return { group: g, mass, pistons, arrow, room, roomY, railY };
}

// ---------------------------------------------------------------------------
// site: ground, city block, curbs
// ---------------------------------------------------------------------------
function buildSite() {
  cityGroup = new THREE.Group();
  scene.add(cityGroup);

  const groundTex = loadTex('./assets/textures/Asphalt010_Color.jpg', 90);
  const groundNrm = loadTex('./assets/textures/Asphalt010_NormalGL.jpg', 90, false);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(2400, 2400),
    facadeMat({
      map: groundTex, normalMap: groundNrm, normalScale: new THREE.Vector2(0.55, 0.55),
      color: 0x7d838d,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  ground.receiveShadow = true;
  cityGroup.add(ground);

  const site = new THREE.Mesh(
    new THREE.PlaneGeometry(520, 416),
    facadeMat({ map: siteTexture(), color: 0xcdd4dd }),
  );
  site.rotation.x = -Math.PI / 2;
  site.position.y = 0.02;
  site.receiveShadow = true;
  cityGroup.add(site);

  // raised kerbs around the blocks
  const kerbMat = facadeMat({
    map: loadTex('./assets/textures/PavingStones081_Color.jpg', 3),
    normalMap: loadTex('./assets/textures/PavingStones081_NormalGL.jpg', 3, false),
    color: 0xd2d8df,
  });
  const kerb = (x, z, sx, sz) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, 0.22, sz), kerbMat);
    m.position.set(x, 0.11, z);
    m.receiveShadow = true;
    cityGroup.add(m);
  };
  kerb(-138, -20.5, 244, 7); kerb(118, -20.5, 268, 7);
  kerb(-138, 4.5, 244, 7); kerb(118, 4.5, 268, 7);
  kerb(-33.5, -110, 7, 180); kerb(-33.5, 112, 7, 178);
  kerb(-8.5, -110, 7, 180); kerb(-8.5, 112, 7, 178);

  // plaza discs under the towers
  const plazaMat = facadeMat({
    map: loadTex('./assets/textures/Concrete034_Color.jpg', 6),
    normalMap: loadTex('./assets/textures/Concrete034_NormalGL.jpg', 6, false),
    color: 0xb9c1cb,
  });
  for (const [x, z, r] of [[74, -108, 62], [-72, -102, 58], [-188, -96, 52], [178, -96, 50]]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.16, 40), plazaMat);
    m.position.set(x, 0.08, z);
    m.receiveShadow = true;
    cityGroup.add(m);
  }
}

// ---------------------------------------------------------------------------
// props (Kenney GLB packs) — cars, trees, street lights
// ---------------------------------------------------------------------------
const propGroup = new THREE.Group();
scene.add(propGroup);

function normalize(obj, target, mode = 'height') {
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  box.getSize(size);
  const cur = mode === 'height' ? size.y : Math.max(size.x, size.z);
  obj.scale.setScalar(target / (cur || 1));
  return obj;
}

// bake a placed prop into plain geometry so all props can be merged into a
// handful of draw calls (software rendering is dominated by draw overhead)
function bakeProps(buckets, obj) {
  obj.updateMatrixWorld(true);
  obj.traverse((c) => {
    if (!c.isMesh || !c.geometry) return;
    let g = c.geometry.clone();
    if (g.index) g = g.toNonIndexed();
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', g.attributes.position.clone());
    if (g.attributes.normal) out.setAttribute('normal', g.attributes.normal.clone());
    if (g.attributes.uv) out.setAttribute('uv', g.attributes.uv.clone());
    out.applyMatrix4(c.matrixWorld);
    const key = `${c.material && c.material.name}|${Object.keys(out.attributes).sort().join(',')}`;
    if (!buckets.has(key)) buckets.set(key, { mat: c.material, geos: [] });
    buckets.get(key).geos.push(out);
  });
}

async function loadProps() {
  const loader = new GLTFLoader();
  const load = (p) => new Promise((res) => loader.load(p, (g) => res(g.scene), undefined,
    (e) => { console.warn('prop load failed', p, e && e.message); res(null); }));

  const carFiles = ['sedan', 'suv', 'taxi', 'van', 'truck'];
  const treeFiles = ['tree_oak', 'tree_pineDefaultA', 'tree_tall', 'plant_bush'];
  const cars = [], trees = [];
  for (const f of carFiles) {
    const sc = await load(`./assets/models/car/${f}.glb`);
    if (sc) cars.push(normalize(sc, f === 'truck' ? 8.8 : 4.7, 'length'));
  }
  for (const f of treeFiles) {
    const sc = await load(`./assets/models/nature/${f}.glb`);
    if (sc) trees.push(normalize(sc, f === 'plant_bush' ? 1.9 : 8.5 + Math.random() * 3.5));
  }
  const lamp = await load('./assets/models/city/light-curved.glb');
  const traffic = await load('./assets/models/city/traffic-light.glb');
  if (lamp) normalize(lamp, 9.5);
  if (traffic) normalize(traffic, 8.0);

  const buckets = new Map();
  const place = (src, x, z, rotY = 0, scale = 1, y = 0) => {
    if (!src) return;
    const o = src.clone(true);
    o.position.set(x, y, z);
    o.rotation.y = rotY;
    o.scale.multiplyScalar(scale);
    bakeProps(buckets, o);
  };

  // traffic on the east-west street
  const carSpots = [
    [-150, -12.2, 0], [-96, -12.2, 0], [-38, -12.2, 0], [22, -12.2, 0],
    [86, -12.2, 0], [150, -12.2, 0], [-124, -3.6, Math.PI], [-30, -3.6, Math.PI],
    [58, -3.6, Math.PI], [128, -3.6, Math.PI],
    [-16.2, -70, Math.PI / 2], [-16.2, -20, Math.PI / 2], [-25.8, 40, -Math.PI / 2], [-25.8, 104, -Math.PI / 2],
    [196, -12.2, 0], [-196, -3.6, Math.PI],
  ];
  carSpots.forEach((p, i) => place(cars[i % cars.length], p[0], p[1], p[2]));

  const treeSpots = [
    [-160, -32], [-118, -32], [-62, -32], [-2, -32], [44, -32], [104, -32], [162, -32],
    [-160, 18], [-104, 18], [22, 18], [96, 18], [158, 18],
    [-42, -66], [-42, -20], [-42, 46], [-42, 110],
    [4, 40], [4, 120], [-132, 46], [-226, 40], [226, 40], [214, -150], [236, 120], [-238, -160],
    [150, 40], [120, 62], [-150, 130], [-210, 96],
  ];
  treeSpots.forEach((p, i) => place(trees[i % trees.length], p[0], p[1], Math.random() * Math.PI * 2,
    0.85 + Math.random() * 0.4));

  const lampSpots = [
    [-132, -18], [-72, -18], [8, -18], [88, -18], [152, -18],
    [-31, -74], [-31, -8], [-31, 66], [-31, 128], [214, -18], [-216, -18],
  ];
  lampSpots.forEach((p, i) => place(lamp, p[0], p[1], i % 2 ? Math.PI : 0, 1));
  for (const [x, z, r] of [[-30, -14, Math.PI / 2], [14, -2, 0], [-30, 12, -Math.PI / 2]]) {
    place(traffic, x, z, r, 1);
  }

  // merge everything into one mesh per material/attribute combination
  let merged = 0;
  for (const { mat, geos } of buckets.values()) {
    try {
      const g = mergeGeometries(geos, false);
      if (!g) continue;
      if (mat && mat.color && mat.name && mat.name.indexOf('leaf') === 0) {
        mat.color.lerp(new THREE.Color(0x4c7a49), 0.42);
      }
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      propGroup.add(mesh);
      merged++;
    } catch (e) {
      console.warn('merge failed', e);
    }
  }
  console.log(`props merged into ${merged} draw calls`);
}

// ---------------------------------------------------------------------------
// per-frame deformation of a tower (elastic sway + optional collapse)
// ---------------------------------------------------------------------------
const _tmpN = new THREE.Vector3();
function updateTower(tower, u, exag) {
  const b = tower.built;
  const pos = b.geometry.attributes.position.array;
  const rest = b.rest;
  const story = b.story;
  const nrm = b.geometry.attributes.normal.array;
  const nrmRest = b.nrmRest;
  const N = tower.N;
  const col = tower.collapse;

  if (!col || !col.active) {
    const clampOff = tower.h * N * 0.085;
    for (let v = 0; v < story.length; v++) {
      const s = story[v];
      const us = Number.isFinite(u[s]) ? u[s] : 0;
      let dx = exag * us;
      if (!(dx > -1e6 && dx < 1e6)) dx = 0;
      if (dx > clampOff) dx = clampOff; else if (dx < -clampOff) dx = -clampOff;
      pos[v * 3] = rest[v * 3] + dx;
      pos[v * 3 + 1] = rest[v * 3 + 1];
      pos[v * 3 + 2] = rest[v * 3 + 2];
    }
  } else {
    const crush = col.crush;
    const drop = tower.h * 0.78 * crush;
    const theta = col.theta;
    const c = Math.cos(theta), s = Math.sin(theta);
    const hingeX = col.sign * (tower.W / 2);
    const hingeY = tower.h * (1 - 0.78 * crush);
    const slideX = -col.sign * tower.W * 0.16 * crush * crush;
    const clampOff = tower.h * N * 0.085;
    for (let v = 0; v < story.length; v++) {
      const st = story[v];
      const us = Number.isFinite(u[st]) ? u[st] : 0;
      let dx = exag * us;
      if (!(dx > -1e6 && dx < 1e6)) dx = 0;
      if (dx > clampOff) dx = clampOff; else if (dx < -clampOff) dx = -clampOff;
      let x = rest[v * 3] + dx;
      let y = rest[v * 3 + 1];
      const z = rest[v * 3 + 2];
      if (st === 0) {
        y = y * (1 - 0.78 * crush);            // storey crushes vertically
      } else {
        const px = x - hingeX, py = y - hingeY;
        x = px * c - py * s + hingeX + slideX;
        y = px * s + py * c + hingeY - drop * 0.0 + hingeY * 0.0;
        y = px * s + py * c + hingeY;
      }
      pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
    }
    // rotate normals of the upper block
    for (let v = 0; v < story.length; v++) {
      if (story[v] === 0) continue;
      const nx = nrmRest[v * 3], ny = nrmRest[v * 3 + 1], nz = nrmRest[v * 3 + 2];
      nrm[v * 3] = nx * c - ny * s;
      nrm[v * 3 + 1] = nx * s + ny * c;
      nrm[v * 3 + 2] = nz;
    }
    b.geometry.attributes.normal.needsUpdate = true;

    // roof furniture follows the upper block rigidly
    tower.roofGroup.rotation.z = theta;
    tower.roofGroup.position.x = slideX;
    tower.roofGroup.position.y = tower.N * tower.h + 1.1 - drop;
  }
  b.geometry.attributes.position.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// collapse FX: dust + debris
// ---------------------------------------------------------------------------
const dustTex = dustTexture();
function makeCollapseFX() {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);
  const dust = [];
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: dustTex, transparent: true, depthWrite: false, opacity: 0,
        side: THREE.DoubleSide, color: 0xd8cdb8,
      }),
    );
    m.userData = {
      seed: Math.random(), life: 0,
      vx: (Math.random() - 0.5) * 26, vy: 2 + Math.random() * 7,
      vz: (Math.random() - 0.5) * 26, size: 8 + Math.random() * 16,
    };
    group.add(m);
    dust.push(m);
  }
  const debris = [];
  const debMat = facadeMat({ color: 0x9a9182 });
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.4), debMat);
    m.castShadow = true;
    m.userData = {
      vx: (Math.random() - 0.5) * 30, vy: 4 + Math.random() * 16, vz: (Math.random() - 0.5) * 30,
      rx: (Math.random() - 0.5) * 6, ry: (Math.random() - 0.5) * 6, rz: (Math.random() - 0.5) * 6,
      y: 0, life: 0, settled: false,
    };
    group.add(m);
    debris.push(m);
  }
  return { group, dust, debris, t: -1, origin: new THREE.Vector3() };
}

function triggerCollapseFX(fx, x, z, scale = 1) {
  fx.group.visible = true;
  fx.t = 0;
  fx.origin.set(x, 0, z);
  for (const d of fx.dust) {
    const u = d.userData;
    u.life = 0;
    d.position.set(x + (Math.random() - 0.5) * 16 * scale, 1 + Math.random() * 4, z + (Math.random() - 0.5) * 12 * scale);
    d.scale.setScalar(u.size * scale);
    d.material.opacity = 0;
  }
  for (const d of fx.debris) {
    const u = d.userData;
    u.life = 0; u.settled = false; u.y = 2 + Math.random() * 14 * scale;
    d.position.set(x + (Math.random() - 0.5) * 12 * scale, u.y, z + (Math.random() - 0.5) * 10 * scale);
    d.scale.setScalar(0.8 + Math.random() * 1.5);
    d.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    d.visible = true;
  }
}

function updateCollapseFX(fx, dt) {
  if (fx.t < 0) return;
  fx.t += dt;
  const camPos = camera.position;
  for (const d of fx.dust) {
    const u = d.userData;
    u.life += dt;
    d.position.x += u.vx * dt;
    d.position.y += u.vy * dt;
    d.position.z += u.vz * dt;
    u.vy *= (1 - 0.55 * dt);
    u.vx *= (1 - 0.75 * dt);
    u.vz *= (1 - 0.75 * dt);
    const s = d.scale.x + dt * 7;
    d.scale.setScalar(s);
    d.material.opacity = Math.max(0, 0.42 * Math.exp(-u.life * 0.55));
    d.lookAt(camPos);
  }
  for (const d of fx.debris) {
    const u = d.userData;
    if (u.settled) continue;
    u.life += dt;
    u.vy -= 22 * dt;
    d.position.x += u.vx * dt;
    d.position.y += u.vy * dt;
    d.position.z += u.vz * dt;
    d.rotation.x += u.rx * dt;
    d.rotation.y += u.ry * dt;
    d.rotation.z += u.rz * dt;
    if (d.position.y < 0.6) {
      d.position.y = 0.6;
      if (Math.abs(u.vy) > 2.5) { u.vy = -u.vy * 0.22; u.vx *= 0.55; u.vz *= 0.55; u.rx *= 0.5; u.ry *= 0.5; u.rz *= 0.5; }
      else { u.settled = true; u.vy = 0; }
    }
  }
  if (fx.t > 14) {
    for (const d of fx.dust) d.material.opacity = 0;
    fx.t = -1;
    fx.group.visible = false;
  }
}

// ---------------------------------------------------------------------------
// structural simulation driver
// ---------------------------------------------------------------------------
const sim = {
  record: null,
  t: 0,
  hist: { t: [], acc: [], roof: [], tmd: [] },
  nextSample: 0,
  runs: { A: null, B: null },
  runLabel: 'A',
  peak: { roof: 0, drift: 0, tmd: 0 },
  holdUntil: 0,
  endedAt: -1,
};

function regenerateRecord() {
  sim.record = generateGroundMotion(state.magnitude, state.distanceKm);
  // response spectrum for the chart (5 % damping)
  const periods = [];
  for (let i = 0; i < 56; i++) periods.push(0.08 * Math.pow(8 / 0.08, i / 55));
  sim.periods = periods;
  sim.spectrum = responseSpectrum(sim.record.acc, sim.record.dt, periods, 0.05);
  $('vPga').textContent = `${sim.record.pgaG.toFixed(3)} g`;
  $('vFc').textContent = `${sim.record.cornerHz.toFixed(2)} Hz`;
  $('vDur').textContent = `${Math.round(sim.record.duration)} s`;
  $('pPga').textContent = sim.record.pgaG.toFixed(2);
  $('pMag').textContent = state.magnitude.toFixed(1);
  $('pDist').textContent = Math.round(state.distanceKm);
  $('pDur').textContent = Math.round(sim.record.duration);
  $('lgPga').textContent = `${sim.record.pgaG.toFixed(2)} g`;
  sim.record.disp = buildDispRecord(sim.record);
}

function resetBuildings() {
  for (const b of bldModels) b.reset();
  for (const t of towers) {
    t.collapse = null;
    t.roofGroup.rotation.z = 0;
    t.roofGroup.position.x = 0;
    t.roofGroup.position.y = t.N * t.h + 1.1;
    if (t.built.geometry.attributes.normal) {
      t.built.geometry.attributes.normal.array.set(t.built.nrmRest);
      t.built.geometry.attributes.normal.needsUpdate = true;
    }
  }
  if (collapseFx) { collapseFx.t = -1; collapseFx.group.visible = false; }
  sim.peak = { roof: 0, drift: 0, tmd: 0 };
}

function startRun(label) {
  state.damperEnabled = label === 'B';
  for (const b of bldModels) b.damperEnabled = state.damperEnabled;
  resetBuildings();
  sim.t = 0;
  sim.nextSample = 0;
  sim.hist = { t: [], acc: [], roof: [], tmd: [] };
  sim.runLabel = label;
  sim.endedAt = -1;
  state.phase = 'run';
  syncDamperUI();
  $('runlabel').textContent = label === 'B' ? 'Run B · damper ON' : 'Run A · damper OFF';
  $('dockStatus').textContent = label === 'B' ? 'RUN B · DAMPER ON' : 'RUN A · DAMPER OFF';
  $('dockStatus').style.color = label === 'B' ? 'var(--good)' : 'var(--accent2)';
  $('rundot').className = 'dot run';
}

function finishRun() {
  const apex = bldModels[6];
  const hist = sim.hist;
  let sq = 0;
  for (let i = 0; i < hist.roof.length; i++) sq += hist.roof[i] * hist.roof[i];
  const run = {
    label: sim.runLabel,
    peakRoof: sim.peak.roof,
    peakDrift: sim.peak.drift,
    peakTmd: sim.peak.tmd,
    rms: Math.sqrt(sq / Math.max(1, hist.roof.length)),
    t: hist.t.slice(), roof: hist.roof.slice(), tmd: hist.tmd.slice(),
    apexDrift: apex.peakDrift,
    collapsed: bldModels.map((b) => b.collapsed),
  };
  sim.runs[sim.runLabel] = run;
  state.phase = 'done';
  $('rundot').className = 'dot done';
  $('runlabel').textContent = `Run ${sim.runLabel} complete`;
  updateCompareUI();
}

function updateCompareUI() {
  const A = sim.runs.A, B = sim.runs.B;
  const cm = (id, v) => { $(id).textContent = v; };
  if (A) cm('cmpA', `${(A.peakRoof * 100).toFixed(0)} cm`);
  if (B) cm('cmpB', `${(B.peakRoof * 100).toFixed(0)} cm`);
  if (A && B) {
    const red = (1 - B.peakRoof / A.peakRoof) * 100;
    const rms = (1 - B.rms / A.rms) * 100;
    const dr = (1 - B.apexDrift / A.apexDrift) * 100;
    cm('cmpRed', `${red >= 0 ? '−' : '+'}${Math.abs(red).toFixed(1)} %`);
    cm('cmpRed', `${red.toFixed(1)} %`);
    $('cmpRed').className = `v ${red >= 0 ? 'hot' : 'bad'}`;
    cm('cmpRms', `${rms.toFixed(1)} %`);
    cm('cmpDrift', `${dr.toFixed(1)} %`);
    if (red > 8) showToast(`Tuned mass damper: peak roof displacement ${A.peakRoof * 100 | 0} cm → ${B.peakRoof * 100 | 0} cm  (−${red.toFixed(0)} %)`);
  }
}

// step the structural models forward
function stepSimulation(dtFrame) {
  const rec = sim.record;
  if (!rec) return;
  if (state.phase !== 'run') return;

  const nSub = Math.max(1, Math.round((dtFrame * state.speed) / SIM_DT));

  if (!Number.isFinite(sim.t)) sim.t = 0;
  for (let s = 0; s < nSub; s++) {
    const t = sim.t;
    const ag = t <= rec.duration ? accelAt(rec, t) : 0;
    for (let i = 0; i < bldModels.length; i++) {
      const b = bldModels[i];
      b.step(ag, SIM_DT);
      // collapse is a visual rigid-body event driven by the computed drift
      if (b.collapsing && !towers[i].collapse) {
        towers[i].collapse = {
          active: true, theta: 0, crush: 0,
          sign: b.collapseSign, omega: b.collapseOmega,
        };
        triggerCollapseFX(collapseFx, LAYOUT[i].x, LAYOUT[i].z, 1.15);
        $('rundot').className = 'dot collapse';
        showToast(`${b.name}: soft ground storey drift ${(Math.abs(b.drift[0]) * 100).toFixed(2)} % exceeds capacity — collapse`);
      }
      if (towers[i].collapse) {
        const c = towers[i].collapse;
        c.theta = b.collapseTheta;
        c.crush = b.crush;
      }
    }
    sim.t += SIM_DT;

    if (sim.t >= sim.nextSample) {
      sim.nextSample += SAMPLE_DT;
      const apex = bldModels[6];
      sim.hist.t.push(sim.t);
      sim.hist.acc.push(ag / G);
      sim.hist.roof.push(apex.roofDisp * 100);
      sim.hist.tmd.push(apex.hasDamper ? (apex.damperEnabled ? apex.tmdStroke * 100 : 0) : 0);
      if (sim.hist.t.length > 4000) {
        sim.hist.t.shift(); sim.hist.acc.shift(); sim.hist.roof.shift(); sim.hist.tmd.shift();
      }
    }
    sim.peak.roof = Math.max(sim.peak.roof, Math.abs(bldModels[6].roofDisp));
    sim.peak.tmd = Math.max(sim.peak.tmd, Math.abs(bldModels[6].tmdStroke));
    for (const b of bldModels) sim.peak.drift = Math.max(sim.peak.drift, b.peakDrift);
  }

  if (sim.t > rec.duration + 1.4) {
    if (state.phase === 'run') {
      finishRun();
      if (state.autoDemo) {
        sim.holdUntil = performance.now() + 2600;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// charts
// ---------------------------------------------------------------------------
function prepCanvas(cv) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(20, cv.clientWidth), h = Math.max(20, cv.clientHeight);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

function drawChart(cv, series, opt = {}) {
  const { ctx, w, h } = prepCanvas(cv);
  const pad = { l: 34, r: 8, t: 6, b: 16 };
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const xmin = opt.xmin ?? 0, xmax = opt.xmax ?? 1;
  let ymin = opt.ymin ?? -1, ymax = opt.ymax ?? 1;
  for (const s of series) {
    for (const y of s.ys) {
      if (!Number.isFinite(y)) continue;
      if (opt.autoY) { ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
    }
  }
  if (opt.autoY) {
    const m = (ymax - ymin) * 0.12 || 1;
    ymin -= m; ymax += m;
    if (opt.symY !== false) {
      const a = Math.max(Math.abs(ymin), Math.abs(ymax));
      ymin = -a; ymax = a;
    }
  }
  const X = (x) => pad.l + ((x - xmin) / (xmax - xmin || 1)) * iw;
  const Y = (y) => pad.t + ih - ((y - ymin) / (ymax - ymin || 1)) * ih;

  // grid
  ctx.strokeStyle = 'rgba(140,175,210,0.13)';
  ctx.lineWidth = 1;
  ctx.font = '9px ui-monospace, Menlo, monospace';
  ctx.fillStyle = 'rgba(150,178,205,0.75)';
  const ny = 4;
  for (let i = 0; i <= ny; i++) {
    const y = pad.t + (ih * i) / ny;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    const val = ymax - ((ymax - ymin) * i) / ny;
    ctx.fillText(Math.abs(val) >= 100 ? val.toFixed(0) : val.toFixed(Math.abs(val) < 10 ? 2 : 1), 3, y + 3);
  }
  const nx = opt.nx ?? 5;
  for (let i = 0; i <= nx; i++) {
    const x = pad.l + (iw * i) / nx;
    ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, pad.t + ih); ctx.stroke();
    const val = xmin + ((xmax - xmin) * i) / nx;
    ctx.fillText(opt.xfmt ? opt.xfmt(val) : val.toFixed(0), x - 7, h - 4);
  }
  // vertical marker lines
  for (const m of opt.vlines || []) {
    if (m.x < xmin || m.x > xmax) continue;
    const x = X(m.x);
    ctx.strokeStyle = m.color || 'rgba(255,180,92,0.55)';
    ctx.setLineDash(m.dash || [3, 3]);
    ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, pad.t + ih); ctx.stroke();
    ctx.setLineDash([]);
    if (m.label) {
      ctx.fillStyle = m.color || 'rgba(255,180,92,0.85)';
      ctx.fillText(m.label, x + 2, pad.t + 9 + (m.row || 0) * 10);
    }
  }
  // horizontal zero
  if (ymin < 0 && ymax > 0) {
    ctx.strokeStyle = 'rgba(140,175,210,0.3)';
    ctx.beginPath(); ctx.moveTo(pad.l, Y(0)); ctx.lineTo(w - pad.r, Y(0)); ctx.stroke();
  }
  // series
  for (const s of series) {
    if (!s.xs || s.xs.length < 2) continue;
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width || 1.4;
    if (s.dash) ctx.setLineDash(s.dash);
    ctx.beginPath();
    let started = false;
    for (let i = 0; i < s.xs.length; i++) {
      const y = s.ys[i];
      if (!Number.isFinite(y)) continue;
      const px = X(s.xs[i]), py = Y(Math.max(ymin, Math.min(ymax, y)));
      if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // cursor
  if (opt.cursor !== undefined && opt.cursor >= xmin && opt.cursor <= xmax) {
    const x = X(opt.cursor);
    ctx.strokeStyle = 'rgba(84,224,200,0.85)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, pad.t + ih); ctx.stroke();
    ctx.fillStyle = 'rgba(84,224,200,0.95)';
    ctx.fillRect(x - 2.5, pad.t + ih - 3, 5, 5);
  }
  // legend
  if (opt.legend) {
    let lx = pad.l + 6;
    for (const l of opt.legend) {
      ctx.fillStyle = l.color;
      ctx.fillRect(lx, pad.t + 3, 9, 2.5);
      ctx.fillText(l.text, lx + 12, pad.t + 7);
      lx += 12 + ctx.measureText(l.text).width + 14;
    }
  }
}

// ---------------------------------------------------------------------------
// camera viewpoints
// ---------------------------------------------------------------------------
const VIEWS = {
  city: { pos: [276, 158, 344], tgt: [-78, 88, -14] },
  street: { pos: [96, 9, 158], tgt: [-30, 34, 30] },
  aerial: { pos: [250, 520, 330], tgt: [-70, 10, -30] },
  soft: { pos: [84, 22, 136], tgt: [16, 15, 84] },
  tmd: { pos: [156, 250, -6], tgt: [64, 212, -104] },
  profile: { pos: [10, 128, 560], tgt: [-52, 112, -40] },
};
const fly = {
  active: false, t: 0, dur: 1.35,
  fromPos: new THREE.Vector3(), toPos: new THREE.Vector3(),
  fromTgt: new THREE.Vector3(), toTgt: new THREE.Vector3(),
};
function flyTo(name) {
  const v = VIEWS[name];
  if (!v) return;
  fly.active = true;
  fly.t = 0;
  fly.fromPos.copy(camera.position);
  fly.toPos.set(v.pos[0], v.pos[1], v.pos[2]);
  fly.fromTgt.copy(controls.target);
  fly.toTgt.set(v.tgt[0], v.tgt[1], v.tgt[2]);
}
function updateFly(dt) {
  if (!fly.active) return;
  fly.t += dt / fly.dur;
  const k = fly.t >= 1 ? 1 : (fly.t < 0.5 ? 4 * fly.t ** 3 : 1 - Math.pow(-2 * fly.t + 2, 3) / 2);
  camera.position.lerpVectors(fly.fromPos, fly.toPos, k);
  controls.target.lerpVectors(fly.fromTgt, fly.toTgt, k);
  if (fly.t >= 1) fly.active = false;
}
controls.addEventListener('start', () => { fly.active = false; });

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------
let toastTimer = 0;
function showToast(msg, ms = 4200) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

function syncDamperUI() {
  $('vDamper').textContent = state.damperEnabled ? 'ACTIVE' : 'LOCKED';
  $('vDamper').className = `v ${state.damperEnabled ? 'good' : 'bad'}`;
  $('bDamperOn').classList.toggle('sel', state.damperEnabled);
  $('bDamperOff').classList.toggle('sel', !state.damperEnabled);
}

function setSliderFill(el) {
  const min = +el.min, max = +el.max, val = +el.value;
  el.style.setProperty('--fill', `${((val - min) / (max - min)) * 100}%`);
}

function toastPhase() {
  if (state.phase === 'run') {
    $('quakedot').className = 'dot run';
  } else {
    $('quakedot').className = 'dot';
  }
}

// building table ------------------------------------------------------------
function buildTable() {
  const tb = $('bldTable').querySelector('tbody');
  tb.innerHTML = '';
  bldModels.forEach((b, i) => {
    const tr = document.createElement('tr');
    tr.className = 'bld';
    tr.dataset.i = i;
    tr.innerHTML = `
      <td><span class="swatch" style="background:${b.def.ui}"></span>${b.name}</td>
      <td>${b.N}</td>
      <td>${b.period.toFixed(2)}</td>
      <td class="cRoof">0</td>
      <td class="cDrift">0</td>
      <td class="cState"><span class="tag ok">elastic</span></td>`;
    tr.addEventListener('click', () => selectBuilding(i));
    tb.appendChild(tr);
  });
}

function selectBuilding(i) {
  state.selected = i;
  document.querySelectorAll('tr.bld').forEach((tr) => tr.classList.toggle('sel', +tr.dataset.i === i));
  const b = bldModels[i];
  towers.forEach((t, j) => {
    t.mat.emissive.setHex(j === i ? 0x1c5c56 : 0x000000);
    t.mat.emissiveIntensity = j === i ? 0.75 : 0;
  });
  $('selTitle').textContent = b.name;
  $('selTag').textContent = b.def.tag;
  $('selStories').textContent = `${b.N} × ${b.h.toFixed(2)} m`;
  $('selHeight').textContent = `${(b.N * b.h).toFixed(1)} m`;
  $('selPeriod').textContent = `${b.period.toFixed(2)} s`;
  $('selMass').textContent = `${(b.massTotal / 1e6).toFixed(1)} kt`;
  updateSelPanel();
}

function updateSelPanel() {
  const b = bldModels[state.selected];
  $('selDrift').textContent = `${(b.maxDrift * 100).toFixed(2)} %`;
  $('selPeak').textContent = `${(b.peakDrift * 100).toFixed(2)} %`;
  const st = b.collapsed ? 'collapsed' : b.collapsing ? 'collapsing' : b.yielded ? 'damaged · yielded' : 'elastic';
  $('selStatus').textContent = st;
  $('selStatus').className = `v ${b.collapsed || b.collapsing ? 'bad' : b.yielded ? 'hot' : 'good'}`;
  $('selPeriod').textContent = `${b.period.toFixed(2)} s`;
}

function drawDriftChart() {
  const b = bldModels[state.selected];
  const cv = $('driftChart');
  const { ctx, w, h } = prepCanvas(cv);
  const pad = { l: 26, r: 30, t: 4, b: 4 };
  const iw = w - pad.l - pad.r;
  const n = b.N;
  const bh = Math.min(13, (h - pad.t - pad.b) / n);
  let max = 0.4;
  for (let i = 0; i < n; i++) max = Math.max(max, b.peakStoryDrift[i] * 100);
  max *= 1.15;
  for (let i = 0; i < n; i++) {
    const v = b.peakStoryDrift[i] * 100;
    const y = h - pad.b - (i + 1) * bh + 1;
    const wpx = (v / max) * iw;
    const weak = b.def.weakStory && i === 0;
    ctx.fillStyle = weak ? 'rgba(255,120,110,0.92)' : 'rgba(84,224,200,0.85)';
    ctx.fillRect(pad.l, y, Math.max(1, wpx), bh - 2);
    if (n <= 12 || i % 5 === 0) {
      ctx.fillStyle = 'rgba(150,178,205,0.8)';
      ctx.font = '8px ui-monospace, Menlo, monospace';
      ctx.fillText(`${i + 1}`, 6, y + bh - 3);
      ctx.fillText(`${v.toFixed(2)}`, Math.min(w - 26, pad.l + wpx + 3), y + bh - 3);
    }
  }
  ctx.strokeStyle = 'rgba(140,175,210,0.25)';
  ctx.beginPath(); ctx.moveTo(pad.l, pad.t); ctx.lineTo(pad.l, h - pad.b); ctx.stroke();
  // capacity marker for the weak storey
  if (b.def.weakStory) {
    const x = pad.l + (b.weakCollapse * 100 / max) * iw;
    if (x < w - pad.r) {
      ctx.strokeStyle = 'rgba(255,209,102,0.85)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, h - pad.b); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,209,102,0.9)';
      ctx.fillText('capacity', x + 2, pad.t + 8);
    }
  }
}

function updateCharts() {
  const rec = sim.record;
  const tSafe = Number.isFinite(sim.t) ? sim.t : 0;
  const tEnd = Math.max(rec.duration, tSafe);
  // --- accelerogram
  const tAcc = [], aAcc = [];
  const stride = Math.max(1, Math.round(sim.hist.t.length / 700));
  for (let i = 0; i < sim.hist.t.length; i += stride) {
    tAcc.push(sim.hist.t[i]); aAcc.push(sim.hist.acc[i]);
  }
  drawChart($('chartAcc'), [{ xs: tAcc, ys: aAcc, color: '#ffb45c', width: 1.1 }], {
    xmin: 0, xmax: tEnd, autoY: true, cursor: tSafe,
    vlines: [{ x: rec.duration, color: 'rgba(140,175,210,0.5)', label: 'end' }],
    legend: [{ color: '#ffb45c', text: 'a(t) [g]' }],
  });
  $('capAcc').textContent = `${(accelAt(rec, Math.min(tSafe, rec.duration)) / G).toFixed(3)} g`;

  // --- roof displacement (comparison)
  const A = sim.runs.A, B = sim.runs.B;
  const series = [];
  if (A) series.push({ xs: A.t, ys: A.roof, color: 'rgba(255,107,107,0.95)', width: 1.6 });
  if (B) series.push({ xs: B.t, ys: B.roof, color: 'rgba(127,224,138,0.95)', width: 1.6 });
  const liveColor = state.damperEnabled ? 'rgba(127,224,138,0.95)' : 'rgba(255,107,107,0.95)';
  const isDup = (sim.runLabel === 'A' && A) || (sim.runLabel === 'B' && B);
  if (!isDup || state.phase === 'run') {
    series.push({ xs: sim.hist.t, ys: sim.hist.roof, color: liveColor, width: 1.35 });
  }
  drawChart($('chartRoof'), series, {
    xmin: 0, xmax: tEnd, autoY: true, cursor: tSafe,
    legend: [
      { color: 'rgba(255,107,107,0.95)', text: 'A off' },
      { color: 'rgba(127,224,138,0.95)', text: 'B on' },
    ],
  });
  $('capRoof').textContent = `${(bldModels[6].roofDisp * 100).toFixed(0)} cm`;

  // --- response spectrum
  const xs = Array.from(sim.periods);
  const ys = Array.from(sim.spectrum);
  const marks = bldModels.map((b, i) => ({
    x: b.period, color: i === 6 ? 'rgba(84,224,200,0.85)' : 'rgba(255,180,92,0.5)',
    label: i === 6 ? 'Apex' : null,
  }));
  drawChart($('chartSpec'), [{ xs, ys, color: '#8fd0ff', width: 1.7 }], {
    xmin: 0.08, xmax: 8, autoY: true, symY: false,
    xfmt: (v) => v.toFixed(v < 1 ? 1 : 0), nx: 4,
    vlines: marks,
    legend: [{ color: '#8fd0ff', text: 'Sa(T)' }],
  });
  $('capSpec').textContent = `${sim.record.pgaG.toFixed(2)} g PGA`;

  // --- comparison chart in the damper tab
  const cmp = $('cmpChart');
  if (cmp && cmp.clientWidth > 0) {
    drawChart(cmp, series, {
      xmin: 0, xmax: tEnd, autoY: true, cursor: tSafe,
      legend: [
        { color: 'rgba(255,107,107,0.95)', text: 'A · damper off' },
        { color: 'rgba(127,224,138,0.95)', text: 'B · damper on' },
      ],
    });
  }
}

// ---------------------------------------------------------------------------
// main loop
// ---------------------------------------------------------------------------
let lastT = performance.now();
let uiAcc = 0;
let started = false;

function animate() {
  requestAnimationFrame(animate);
  const now = performance.now();
  let dt = (now - lastT) / 1000;
  lastT = now;
  if (dt > 0.12) dt = 0.12;
  state.frame++;

  // auto-demo sequencing
  if (state.autoDemo && sim.holdUntil && now > sim.holdUntil && state.phase === 'done') {
    sim.holdUntil = 0;
    if (sim.runLabel === 'A') {
      showToast('Replaying the identical ground motion with the tuned mass damper active');
      startRun('B');
    }
  }

  let _t0 = performance.now();
  if (flags.sim) stepSimulation(dt);
  let _t1 = performance.now(); perf.simMs += (_t1 - _t0 - perf.simMs) * 0.15;

  // apply the computed response to the visuals
  const exag = state.exag;
  for (let i = 0; i < towers.length; i++) {
    if (flags.deform) updateTower(towers[i], bldModels[i].u, exag);
    const b = bldModels[i];
    towers[i].group.position.x = LAYOUT[i].x;
    towers[i].group.position.z = LAYOUT[i].z;
  }
  if (tmdAssembly) {
    const apex = bldModels[6];
    const stroke = apex.hasDamper && apex.damperEnabled ? apex.tmdStroke : 0;
    const vs = clamp(stroke * exag, -11, 11);
    tmdAssembly.mass.position.x = vs;
    tmdAssembly.arrow.position.x = vs;
    tmdAssembly.group.position.x = LAYOUT[6].x;
    tmdAssembly.group.position.z = LAYOUT[6].z;
  }

  // ground motion translation of the whole block
  const rec = sim.record;
  let ug = 0;
  if (rec && sim.t <= rec.duration + 2) ug = dispAt(rec, Math.min(sim.t, rec.duration)) * exag * 0.45;
  if (!Number.isFinite(ug)) ug = 0;
  cityGroup.position.x = ug;
  propGroup.position.x = ug;

  updateCollapseFX(collapseFx, dt);
  updateFly(dt);
  _t0 = performance.now();
  controls.update();
  if (flags.render) renderer.render(scene, camera);
  _t1 = performance.now(); perf.renderMs += (_t1 - _t0 - perf.renderMs) * 0.15;

  // UI refresh (throttled)
  uiAcc += dt;
  if (uiAcc > 0.1 && flags.ui) {
    uiAcc = 0;
    _t0 = performance.now();
    updateUI();
    _t1 = performance.now(); perf.uiMs += (_t1 - _t0 - perf.uiMs) * 0.4;
  }
  perf.frameMs += (dt * 1000 - perf.frameMs) * 0.15;
  adaptResolution(dt);
  writeState();
}

function updateUI() {
  const rec = sim.record;
  const apex = bldModels[6];
  const tSafe = Number.isFinite(sim.t) ? sim.t : 0;
  $('pTime').textContent = Math.min(tSafe, rec.duration).toFixed(1);
  $('lgRoof').textContent = `${(apex.roofDisp * 100).toFixed(0)} cm`;
  $('lgTmd').textContent = `${(apex.tmdStroke * 100).toFixed(0)} cm`;
  $('lgDrift').textContent = `${(bldModels[2].drift[0] * 100).toFixed(2)} %`;
  $('tmdStroke').textContent = `${(apex.tmdStroke * 100).toFixed(0)} cm`;
  $('tmdPeak').textContent = `${(apex.peakTmd * 100).toFixed(0)} cm`;
  $('pkRoof').textContent = `${(sim.peak.roof * 100).toFixed(0)} cm`;
  $('pkDrift').textContent = `${(sim.peak.drift * 100).toFixed(2)} %`;
  const dmg = bldModels.filter((b) => b.yielded).length;
  const col = bldModels.filter((b) => b.collapsed || b.collapsing).length;
  $('pkDmg').textContent = `${dmg} / ${bldModels.length}`;
  $('pkCol').textContent = `${col} / ${bldModels.length}`;

  const rows = document.querySelectorAll('tr.bld');
  rows.forEach((tr, i) => {
    const b = bldModels[i];
    tr.querySelector('.cRoof').textContent = (Math.abs(b.peakRoof) * 100).toFixed(0);
    tr.querySelector('.cDrift').textContent = (b.peakDrift * 100).toFixed(2);
    const tag = tr.querySelector('.cState .tag');
    if (b.collapsed || b.collapsing) { tag.textContent = 'collapsed'; tag.className = 'tag col'; }
    else if (b.yielded) { tag.textContent = 'damaged'; tag.className = 'tag dmg'; }
    else { tag.textContent = 'elastic'; tag.className = 'tag ok'; }
  });
  updateSelPanel();
  drawDriftChart();
  updateCharts();
  toastPhase();
}

function writeState() {
  const rec = sim.record;
  const apex = bldModels[6];
  const tSafe = Number.isFinite(sim.t) ? sim.t : 0;
  const fin = (x, d) => (Number.isFinite(x) ? +x.toFixed(d) : 0);
  window.__SCENE_STATE__ = {
    frame: state.frame,
    t: (performance.now() - state.startedAt) / 1000,
    quake: {
      magnitude: state.magnitude,
      distanceKm: state.distanceKm,
      timeS: Math.min(tSafe, rec.duration),
      pgaG: rec.pgaG,
    },
    buildings: bldModels.map((b) => ({
      name: b.name,
      stories: b.N,
      periodS: fin(b.period, 3),
      driftPct: fin(Math.abs(b.maxDrift) * 100, 3),
      collapsed: !!(b.collapsed || b.collapsing),
    })),
    damper: {
      enabled: !!state.damperEnabled,
      roofDispCm: fin(apex.roofDisp * 100, 2),
    },
  };
}

// ---------------------------------------------------------------------------
// ground displacement record (double integral of the accelerogram)
// ---------------------------------------------------------------------------
function buildDispRecord(rec) {
  const n = rec.acc.length;
  const disp = new Float64Array(n);
  let v = 0, d = 0;
  for (let i = 0; i < n; i++) {
    d += v * rec.dt + 0.5 * rec.acc[i] * rec.dt * rec.dt;
    v += rec.acc[i] * rec.dt;
    disp[i] = d;
  }
  // linear detrend so the block starts and ends at rest
  const d0 = disp[0], d1 = disp[n - 1];
  for (let i = 0; i < n; i++) disp[i] -= d0 + ((d1 - d0) * i) / (n - 1);
  return disp;
}
function dispAt(rec, t) {
  if (!Number.isFinite(t)) return 0;
  const x = t / rec.dt;
  if (!(x > 0) || x >= rec.disp.length - 1) return 0;
  const i = Math.floor(x), w = x - i;
  const v = rec.disp[i] * (1 - w) + rec.disp[i + 1] * w;
  return Number.isFinite(v) ? v : 0;
}

// ---------------------------------------------------------------------------
// UI wiring
// ---------------------------------------------------------------------------
function wireUI() {
  const mag = $('sMag'), dist = $('sDist'), speed = $('sSpeed'), exag = $('sExag');
  [mag, dist, speed, exag].forEach(setSliderFill);

  let regenTimer = 0;
  const queueRegen = () => {
    clearTimeout(regenTimer);
    regenTimer = setTimeout(() => {
      state.autoDemo = false;
      regenerateRecord();
      startRun(sim.runLabel);
    }, 120);
  };

  mag.addEventListener('input', () => {
    state.magnitude = +mag.value;
    $('vMag').textContent = state.magnitude.toFixed(1);
    $('pMag').textContent = state.magnitude.toFixed(1);
    setSliderFill(mag);
    queueRegen();
  });
  dist.addEventListener('input', () => {
    state.distanceKm = +dist.value;
    $('vDist').textContent = `${Math.round(state.distanceKm)} km`;
    $('pDist').textContent = Math.round(state.distanceKm);
    setSliderFill(dist);
    queueRegen();
  });
  speed.addEventListener('input', () => {
    state.speed = +speed.value;
    $('vSpeed').textContent = `${state.speed.toFixed(2).replace(/0$/, '')}×`;
    setSliderFill(speed);
  });
  exag.addEventListener('input', () => {
    state.exag = +exag.value;
    $('vExag').textContent = `${state.exag}×`;
    $('pExag').textContent = state.exag;
    setSliderFill(exag);
  });

  $('bRunA').addEventListener('click', () => {
    state.autoDemo = false;
    startRun('A');
    showToast('Run A — tuned mass locked to the roof. Watch the soft storey of Vista Court.');
  });
  $('bRunB').addEventListener('click', () => {
    state.autoDemo = false;
    startRun('B');
    showToast('Run B — identical ground motion, tuned mass damper active.');
  });
  $('bCompare').addEventListener('click', () => {
    state.autoDemo = false;
    if (!sim.runs.A) startRun('A');
    else if (!sim.runs.B) startRun('B');
    selectTab('damper');
  });
  $('bReset').addEventListener('click', () => {
    state.autoDemo = false;
    resetBuildings();
    sim.t = 0;
    sim.nextSample = 0;
    sim.hist = { t: [], acc: [], roof: [], tmd: [] };
    state.phase = 'idle';
    $('rundot').className = 'dot';
    $('runlabel').textContent = 'Ready — press Run A / Run B';
    showToast('City block reset — structures restored to their undamaged state.');
  });
  $('bDamperOff').addEventListener('click', () => {
    state.autoDemo = false;
    state.damperEnabled = false;
    for (const b of bldModels) b.damperEnabled = false;
    syncDamperUI();
  });
  $('bDamperOn').addEventListener('click', () => {
    state.autoDemo = false;
    state.damperEnabled = true;
    for (const b of bldModels) b.damperEnabled = true;
    syncDamperUI();
  });

  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-view]').forEach((b) => b.classList.remove('sel'));
      btn.classList.add('sel');
      flyTo(btn.dataset.view);
      state.autoDemo = false;
    });
  });

  $('dockToggle').addEventListener('click', () => {
    const d = $('dock');
    d.classList.toggle('mini');
    $('dockToggle').textContent = d.classList.contains('mini') ? 'show' : 'hide';
  });

  // tabs
  const tabs = document.querySelectorAll('.tab');
  tabs.forEach((tab) => tab.addEventListener('click', () => selectTab(tab.dataset.tab)));

  const hideHint = () => { $('hint').style.opacity = '0'; };
  renderer.domElement.addEventListener('pointerdown', hideHint, { once: true });
  setTimeout(hideHint, 9000);
}

function selectTab(name) {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  for (const id of ['Control', 'Buildings', 'Damper', 'Model']) {
    $(`tab${id}`).style.display = id.toLowerCase() === name ? 'block' : 'none';
  }
  if (name === 'buildings') drawDriftChart();
  if (name === 'damper') updateCharts();
}

// adaptive internal resolution: software WebGL is fill-rate bound, so the
// backing store is scaled to keep the interaction responsive
let renderScale = 0.9;
function applyRenderScale() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(Math.round(w * renderScale), Math.round(h * renderScale), false);
}
function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  applyRenderScale();
}
window.addEventListener('resize', onResize);

let adaptTimer = 0;
function adaptResolution(dt) {
  adaptTimer += dt;
  if (adaptTimer < 0.75) return;
  adaptTimer = 0;
  const ms = perf.frameMs;
  if (ms > 62 && renderScale > 0.52) {
    renderScale = Math.max(0.52, renderScale - 0.08);
    applyRenderScale();
  } else if (ms < 34 && renderScale < 1.0) {
    renderScale = Math.min(1.0, renderScale + 0.05);
    applyRenderScale();
  }
}

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------
async function boot() {
  buildSite();
  for (let i = 0; i < BUILDING_DEFS.length; i++) {
    const def = BUILDING_DEFS[i];
    const model = new ShearBuilding(def, i);
    bldModels.push(model);
    towers.push(buildTower(def, i));
    towers[i].baseX = LAYOUT[i].x;
    towers[i].baseZ = LAYOUT[i].z;
    towers[i].collapse = null;
  }
  tmdAssembly = buildTMD(towers[6]);
  collapseFx = makeCollapseFX();
  // everything that belongs on the ground rides the ground motion
  for (const t of towers) cityGroup.add(t.group);
  cityGroup.add(tmdAssembly.group);
  cityGroup.add(collapseFx.group);

  buildTable();
  regenerateRecord();
  selectBuilding(2);
  wireUI();
  syncDamperUI();
  $('tmdMass').textContent = `${(bldModels[6].tmdMass / 1e3).toFixed(0)} t`;
  $('tmdMu').textContent = `${(bldModels[6].tmdMu * 100).toFixed(1)} %`;
  $('tmdTune').textContent = `${bldModels[6].tmdPeriod.toFixed(2)} s / ${bldModels[6].period.toFixed(2)} s`;
  $('tmdZeta').textContent = `${(bldModels[6].tmdZeta * 100).toFixed(1)} %`;
  $('numDof').textContent = `${bldModels.reduce((a, b) => a + b.N, 0)} DOF + 1 absorber`;

  animate();
  loadSky();
  loadProps().catch((e) => console.warn('props', e)).finally(() => {
    setTimeout(() => $('loading').classList.add('hide'), 250);
    // opening demonstration: undamped shaking + soft-storey collapse …
    startRun('A');
    showToast('Run A — undamped shaking. Watch Vista Court: its soft ground storey fails first.', 6500);
    // … then the identical replay with the tuned mass damper active
    setTimeout(() => { $('loading').classList.add('hide'); }, 300);
  });
}

// debug handle (also handy for automated inspection)
const flags = { ui: true, sim: true, render: true, deform: true };
const perf = { renderMs: 0, simMs: 0, uiMs: 0, deformMs: 0, frameMs: 0 };
window.__APP__ = { renderer, scene, camera, controls, state, sim, towers, bldModels, THREE, flags, perf };

boot();
