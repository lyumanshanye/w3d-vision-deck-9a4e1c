// Assembles the Sagrada Familia reconstruction model.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  V3, sweep, starSection, circleSection, buildColumn, knotAt, buildVaultBay, hyparY,
  paraboloidSpire, spiralStair, wallWithOpenings, blob,
} from './geo.js';

/* ============================ layout ============================ */
export const PLAN = {
  bay: 7.5,
  naveX: [-15, -7.5, 0, 7.5, 15],
  naveZ: [-7.5, 7.5, 15, 22.5, 30, 37.5, 45],
  crossX: [-7.5, 7.5], crossZ: [-7.5, 7.5],
  tranX: [22.5, 30], tranZ: [-7.5, 0, 7.5],
  facadeX: 36, gloryZ: 52.5,
  apseC: { x: 0, z: -10 }, apseRIn: 12, apseROut: 19,
  heightAt(x, z) {
    const ax = Math.abs(x);
    if (ax <= 7.6 && Math.abs(z) <= 7.6) return 58;                 // crossing
    if (z < -7.6) return Math.hypot(x, z + 10) < 13 ? 50 : 32;      // apse / ambulatory
    if (ax <= 7.6) return 42;                                       // central nave
    if (ax <= 15.1) return 33;                                      // inner aisles
    return 26;                                                      // outer aisles / transept arms
  },
};
export const TOWERS = {
  apostleH: 98.4, apostleHIn: 104.0, evangelistH: 138.6, maryH: 139.5, jesusH: 172.5,
};

/* ===================== stained-glass shader patch ===================== */
export const MAXW = 20;
export function makeGlassUniforms() {
  return {
    uSunDir: { value: new THREE.Vector3(0.4, -0.6, 0.3) },
    uGlassAmt: { value: 1.0 },
    uWinPos: { value: Array.from({ length: MAXW }, () => new THREE.Vector3()) },
    uWinDir: { value: Array.from({ length: MAXW }, () => new THREE.Vector3(1, 0, 0)) },
    uWinCol: { value: Array.from({ length: MAXW }, () => new THREE.Color(1, 1, 1)) },
    uWinRad: { value: new Float32Array(MAXW).fill(3) },
    uWinInt: { value: new Float32Array(MAXW) },
  };
}
export function withGlassLight(mat, U) {
  mat.customProgramCacheKey = () => 'glasslight';
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGWPos; varying vec3 vGWN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 gwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          gwp = instanceMatrix * gwp;
        #endif
        gwp = modelMatrix * gwp;
        vGWPos = gwp.xyz;
        vec3 gN = objectNormal;
        #ifdef USE_INSTANCING
          gN = mat3(instanceMatrix) * gN;
        #endif
        vGWN = normalize(mat3(modelMatrix) * gN);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vGWPos; varying vec3 vGWN;
        uniform vec3 uSunDir; uniform float uGlassAmt;
        uniform vec3 uWinPos[${MAXW}]; uniform vec3 uWinDir[${MAXW}];
        uniform vec3 uWinCol[${MAXW}]; uniform float uWinRad[${MAXW}]; uniform float uWinInt[${MAXW}];`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          vec3 glassAcc = vec3(0.0);
          for (int i = 0; i < ${MAXW}; i++) {
            float inten = uWinInt[i];
            if (inten <= 0.001) continue;
            vec3 d = vGWPos - uWinPos[i];
            float t = dot(d, uSunDir);
            if (t < 0.0) continue;
            vec3 perp = d - uSunDir * t;
            float r2 = dot(perp, perp);
            float rad = uWinRad[i];
            float fall = exp(-r2 / (rad * rad));
            if (fall < 0.02) continue;
            float nl = max(dot(vGWN, -uSunDir), 0.0);
            glassAcc += uWinCol[i] * inten * fall * (0.22 + 0.95 * nl);
          }
          reflectedLight.directDiffuse += glassAcc * diffuseColor.rgb * uGlassAmt;
          reflectedLight.indirectDiffuse += glassAcc * diffuseColor.rgb * 0.25 * uGlassAmt;
        }`);
  };
  return mat;
}

/* ===================== canvas textures ===================== */
function glassTexture(palette, seed) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512;
  const x = c.getContext('2d');
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#101014'; x.fillRect(0, 0, 256, 512);
  const cols = 8, rows = 22;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const t = j / rows;
    let pal = palette;
    if (palette.length > 6) pal = t < 0.45 ? palette.slice(0, 6) : palette.slice(6);
    x.fillStyle = pal[Math.floor(rnd() * pal.length)];
    x.globalAlpha = 0.75 + 0.25 * rnd();
    x.fillRect(i * 32 + 2, j * 23.2 + 2, 28, 19.2);
  }
  x.globalAlpha = 1;
  // a few bright medallions
  for (let k = 0; k < 5; k++) {
    x.fillStyle = palette[Math.floor(rnd() * palette.length)];
    x.beginPath(); x.arc(32 + rnd() * 192, 40 + rnd() * 430, 14 + rnd() * 14, 0, 7); x.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function roseTexture(palette, seed) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d');
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#0d0d12'; x.fillRect(0, 0, 512, 512);
  x.translate(256, 256);
  for (let ring = 5; ring >= 1; ring--) {
    const n = ring * 8;
    for (let i = 0; i < n; i++) {
      x.fillStyle = palette[Math.floor(rnd() * palette.length)];
      x.globalAlpha = 0.85;
      x.beginPath();
      x.ellipse(Math.cos(i / n * 6.283) * ring * 44, Math.sin(i / n * 6.283) * ring * 44, 26, 15, i / n * 6.283, 0, 7);
      x.fill();
    }
  }
  x.globalAlpha = 1; x.fillStyle = palette[0];
  x.beginPath(); x.arc(0, 0, 40, 0, 7); x.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function trencadisTexture(seed) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pal = ['#f4e9c8', '#e8c25a', '#d8862f', '#7fae62', '#4f86b4', '#c9552e', '#efe3d0', '#8a5aa0'];
  x.fillStyle = '#cfc6b4'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 380; i++) {
    x.fillStyle = pal[Math.floor(rnd() * pal.length)];
    x.save();
    x.translate(rnd() * 256, rnd() * 256); x.rotate(rnd() * 6.28);
    x.fillRect(-5, -4, 10 + rnd() * 6, 8 + rnd() * 5);
    x.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/* ============================ textures from library ============================ */
async function loadTex(loader, path, srgb, repeat) {
  const t = await loader.loadAsync(path);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  return t;
}

/* ============================ main build ============================ */
export async function buildBasilica(opts = {}) {
  const detail = opts.detail ?? 1;
  const loader = new THREE.TextureLoader();
  const T = {};
  T.floorD = await loadTex(loader, './assets/tex/floor_tiles_02_diff.jpg', true, [26, 34]);
  T.floorN = await loadTex(loader, './assets/tex/floor_tiles_02_nor.jpg', false, [26, 34]);
  T.floorR = await loadTex(loader, './assets/tex/floor_tiles_02_rough.jpg', false, [26, 34]);
  T.sandD = await loadTex(loader, './assets/tex/sandstone_blocks_04_diff.jpg', true, [3, 3]);
  T.sandN = await loadTex(loader, './assets/tex/sandstone_blocks_04_nor.jpg', false, [3, 3]);
  T.sandR = await loadTex(loader, './assets/tex/sandstone_blocks_04_rough.jpg', false, [3, 3]);
  T.stuccoD = await loadTex(loader, './assets/tex/white_stucco_diff.jpg', true, [2, 2]);
  T.stuccoN = await loadTex(loader, './assets/tex/white_stucco_nor.jpg', false, [2, 2]);
  T.paveD = await loadTex(loader, './assets/tex/stone_pathway_02_diff.jpg', true, [140, 140]);
  T.paveN = await loadTex(loader, './assets/tex/stone_pathway_02_nor.jpg', false, [140, 140]);
  T.stoneD = await loadTex(loader, './assets/tex/old_stone_wall_diff.jpg', true, [4, 3]);
  T.stoneN = await loadTex(loader, './assets/tex/old_stone_wall_nor.jpg', false, [4, 3]);
  T.marbleD = await loadTex(loader, './assets/tex/marble_01_diff.jpg', true, [2, 2]);
  T.glassWarm = glassTexture(['#ffd27a', '#ff9a3c', '#e2542a', '#c22e2e', '#ffe9a8', '#ff7b00', '#f6d488', '#e07a1f', '#b8341f', '#ffdf9e', '#ff5c33', '#d99a2b'], 1234);
  T.glassCool = glassTexture(['#2b6fd6', '#3aa0c9', '#1f8f6f', '#6a4fc2', '#9ad1e8', '#123f8a', '#4fb7a5', '#2a55b0', '#7fd0e8', '#177a55', '#5a63d6', '#8ec7dd'], 4321);
  T.roseWarm = roseTexture(['#ffd27a', '#ff9a3c', '#e2542a', '#ffe9a8', '#ff7b00', '#c22e2e'], 77);
  T.roseCool = roseTexture(['#2b6fd6', '#3aa0c9', '#1f8f6f', '#9ad1e8', '#6a4fc2', '#123f8a'], 78);
  T.trenc = trencadisTexture(99);

  const U = makeGlassUniforms();
  const root = new THREE.Group();

  /* ---------------- materials ---------------- */
  const M = {};
  M.stone = new THREE.MeshLambertMaterial({ map: T.sandD, normalMap: T.sandN, color: 0xd9c9ae });
  M.stoneCool = new THREE.MeshLambertMaterial({ map: T.sandD, normalMap: T.sandN, color: 0xbcb7ae });
  M.interior = withGlassLight(new THREE.MeshLambertMaterial({ map: T.stuccoD, color: 0xf0ead9, side: THREE.DoubleSide }), U);
  const colTexD = T.stuccoD.clone(); colTexD.needsUpdate = true; colTexD.repeat.set(2, 5);
  const colTexN = T.stuccoN.clone(); colTexN.needsUpdate = true; colTexN.repeat.set(2, 5);
  M.column = withGlassLight(new THREE.MeshLambertMaterial({ map: colTexD, color: 0xe3d5b8, side: THREE.DoubleSide }), U);
  M.floor = withGlassLight(new THREE.MeshLambertMaterial({ map: T.floorD, color: 0xcfc4b2 }), U);
  M.wallIn = M.interior;
  M.rubble = new THREE.MeshLambertMaterial({ map: T.stoneD, normalMap: T.stoneN, color: 0xbfae94 });
  M.pave = new THREE.MeshLambertMaterial({ map: T.paveD, normalMap: T.paveN, color: 0xd3cabb });
  M.roof = new THREE.MeshLambertMaterial({ color: 0x8d8577 });
  M.trenc = new THREE.MeshStandardMaterial({ map: T.trenc, roughness: 0.5 });
  M.gold = new THREE.MeshStandardMaterial({ color: 0xd8b25a, metalness: 0.85, roughness: 0.35 });
  M.glassWarm = new THREE.MeshBasicMaterial({ map: T.glassWarm, side: THREE.DoubleSide, toneMapped: false });
  M.glassCool = new THREE.MeshBasicMaterial({ map: T.glassCool, side: THREE.DoubleSide, toneMapped: false });
  M.roseWarm = new THREE.MeshBasicMaterial({ map: T.roseWarm, side: THREE.DoubleSide, toneMapped: false });
  M.roseCool = new THREE.MeshBasicMaterial({ map: T.roseCool, side: THREE.DoubleSide, toneMapped: false });
  M.oculus = new THREE.MeshBasicMaterial({ color: 0xe8f2ea, side: THREE.DoubleSide, toneMapped: false });
  M.marble = new THREE.MeshStandardMaterial({ map: T.marbleD, roughness: 0.35, color: 0xe8e2d6 });
  M.ghost = new THREE.MeshStandardMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.22, roughness: 0.4, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide, emissive: 0x1a4a6a, emissiveIntensity: 0.6 });
  M.ghostWire = new THREE.MeshBasicMaterial({ color: 0x9fdcff, wireframe: true, transparent: true, opacity: 0.16 });
  M.amber = new THREE.MeshLambertMaterial({ color: 0xc9a06a, map: T.sandD });
  M.metal = new THREE.MeshStandardMaterial({ color: 0xd8a020, roughness: 0.6, metalness: 0.4 });
  M.dark = new THREE.MeshStandardMaterial({ color: 0x3a3630, roughness: 0.8 });
  M.people = new THREE.MeshLambertMaterial({ color: 0x50565e });
  M.tree = new THREE.MeshLambertMaterial({ color: 0x4c6b40 });

  const planned = [];   // {mesh, wire, solidMat}
  const underConstr = [];
  const inspect = [];   // proxy meshes for raycast
  const addProxy = (geo, name, info) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ visible: false }));
    m.userData.surface = name; m.userData.info = info || {};
    m.raycast = THREE.Mesh.prototype.raycast;
    inspect.push(m); root.add(m);
    return m;
  };

  /* ---------------- ground + context ---------------- */
  const ground = new THREE.Mesh(new THREE.CircleGeometry(500, 48), M.pave);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05;
  ground.receiveShadow = true;
  root.add(ground);
  addProxy(new THREE.CircleGeometry(480, 12).rotateX(-Math.PI / 2), 'plaza-paving');

  // simple city blocks + trees for scale
  {
    const city = [];
    let s = 5;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2, d = 130 + rnd() * 260;
      const w = 14 + rnd() * 22, h = 14 + rnd() * 26;
      const g = new THREE.BoxGeometry(w, h, w * (0.7 + rnd() * 0.6));
      g.translate(Math.cos(a) * d, h / 2 - 0.2, Math.sin(a) * d);
      city.push(g);
    }
    const cm = new THREE.Mesh(mergeGeometries(city, false), new THREE.MeshLambertMaterial({ color: 0xb9ab97 }));
    root.add(cm);
    const tr = [];
    for (let i = 0; i < 90; i++) {
      const a = rnd() * Math.PI * 2, d = 60 + rnd() * 90;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.abs(x) < 46 && Math.abs(z) < 62) continue;
      const g = new THREE.ConeGeometry(2.0 + rnd() * 1.2, 5.5 + rnd() * 3, 6);
      g.translate(x, 4.5, z);
      tr.push(g);
    }
    root.add(new THREE.Mesh(mergeGeometries(tr, false), M.tree));
  }

  /* ---------------- floor ---------------- */
  {
    const g = new THREE.PlaneGeometry(76, 92, 1, 1);
    g.rotateX(-Math.PI / 2); g.translate(0, 0.02, 12);
    const f = new THREE.Mesh(g, M.floor);
    f.receiveShadow = true;
    f.userData.surface = 'nave-floor';
    root.add(f);
    const g2 = new THREE.CircleGeometry(21, 24, Math.PI, Math.PI * 2);
    g2.rotateX(-Math.PI / 2); g2.translate(0, 0.02, -10);
    root.add(new THREE.Mesh(g2, M.floor));
  }

  /* ---------------- columns (instanced, hi/lo) ---------------- */
  const colDefs = [];   // {type, x, z, rot}
  const push = (type, x, z, rot = 0) => colDefs.push({ type, x, z, rot });
  for (const x of PLAN.crossX) for (const z of PLAN.crossZ) push('D', x, z);
  for (const z of [7.5, 15, 22.5, 30, 37.5, 45]) {
    for (const x of [-15, -7.5, 7.5, 15]) push(Math.abs(x) < 8 ? 'B' : 'C', x, z);
  }
  for (const x of [-15, 15]) push('C', x, -7.5);
  for (const x of [-22.5, 22.5]) for (const z of PLAN.tranZ) push('E', x, z);
  for (const x of [-30, 30]) for (const z of PLAN.tranZ) push('F', x, z);
  for (let i = 0; i < 5; i++) { const a = Math.PI + (i + 0.5) / 5 * Math.PI; push('G', Math.cos(a) * 12, -10 + Math.sin(a) * 12, -a); }
  for (let i = 0; i < 7; i++) { const a = Math.PI + i / 6 * Math.PI; push('H', Math.cos(a) * 19, -10 + Math.sin(a) * 19, -a); }

  const colTypes = {
    B: { baseR: 1.15, trunkH: 24, vaultH: 42, star: 6, depth: 0.34, branches: 4 },
    C: { baseR: 0.85, trunkH: 17, vaultH: 26, star: 5, branches: 4 },
    D: { baseR: 1.7, trunkH: 36, vaultH: 58, star: 8, depth: 0.3, branches: 4 },
    E: { baseR: 0.9, trunkH: 18, vaultH: 30, star: 6, branches: 4 },
    F: { baseR: 0.8, trunkH: 15, vaultH: 26, star: 5, branches: 4 },
    G: { baseR: 1.0, trunkH: 30, vaultH: 50, star: 6, branches: 4 },
    H: { baseR: 0.8, trunkH: 19, vaultH: 32, star: 5, branches: 4 },
  };

  /* ---- vault bays with region-based corner heights ---- */
  const bays = [];
  const cornerH = (bay, x, z) => {
    const ax = Math.abs(x), az = Math.abs(z);
    const cx = Math.abs((bay.x0 + bay.x1) / 2), cz = Math.abs((bay.z0 + bay.z1) / 2);
    if (cx <= 7.6 && cz <= 7.6) return 58;                       // crossing
    if (cz <= 7.6) {                                            // transept band
      if (ax <= 7.6) return 58;
      if (ax <= 15.1) return 36;
      if (ax <= 22.6) return 30;
      return 26;
    }
    if (cx <= 7.6) return 42;                                   // central nave
    if (cx <= 15.1) return ax <= 7.6 ? 33 : 26;                 // aisle
    return ax <= 15.1 ? 30 : 26;
  };
  const mkBay = (x0, x1, z0, z1) => {
    const b = { x0, x1, z0, z1 };
    b.h00 = cornerH(b, x0, z0); b.h10 = cornerH(b, x1, z0);
    b.h11 = cornerH(b, x1, z1); b.h01 = cornerH(b, x0, z1);
    bays.push(b); return b;
  };
  const bandZ = [-7.5, 0, 7.5];
  const txs = [-30, -22.5, -15, -7.5, 7.5, 15, 22.5, 30];
  for (let i = 0; i < txs.length - 1; i++) for (const z of bandZ) mkBay(txs[i], txs[i + 1], z, z + 7.5);
  const nxs = [-15, -7.5, 7.5, 15];
  const nzs = [7.5, 15, 22.5, 30, 37.5, 45];
  for (let i = 0; i < nxs.length - 1; i++) for (let j = 1; j < nzs.length; j++) mkBay(nxs[i], nxs[i + 1], nzs[j - 1], nzs[j]);

  const surfaceH = (x, z) => {
    for (const b of bays) {
      if (x >= b.x0 - 0.01 && x <= b.x1 + 0.01 && z >= b.z0 - 0.01 && z <= b.z1 + 0.01) return hyparY(b, x, z);
    }
    return 30;
  };

  /* ---- column prototypes with tips sampled from the vault surfaces ---- */
  const repPos = { B: [7.5, 22.5], C: [15, 22.5], D: [7.5, 7.5], E: [22.5, 0], F: [30, 0], G: [0, -22], H: [0, -29] };
  const colGeoHi = {}, colGeoLo = {};
  for (const key of Object.keys(colTypes)) {
    const p = colTypes[key];
    const [rx, rz] = repPos[key];
    const tips = [], secTips = [];
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      tips.push(surfaceH(rx + Math.cos(a) * PLAN.bay / 2 * 1.42, rz + Math.sin(a) * PLAN.bay / 2 * 1.42));
      const a2 = a + Math.PI / 4;
      secTips.push(surfaceH(rx + Math.cos(a2) * PLAN.bay / 2 * 1.05, rz + Math.sin(a2) * PLAN.bay / 2 * 1.05));
    }
    const full = { ...p, bx: PLAN.bay / 2, bz: PLAN.bay / 2, tips, secTips };
    colGeoHi[key] = buildColumn(full, 1);
    colGeoLo[key] = buildColumn({ ...full, secondary: false, star: Math.max(4, p.star - 2) }, 0.3);
  }
  const colMeshes = [];
  for (const key of Object.keys(colTypes)) {
    const list = colDefs.filter(c => c.type === key);
    if (!list.length) continue;
    const hi = new THREE.InstancedMesh(colGeoHi[key], M.column, list.length);
    const lo = new THREE.InstancedMesh(colGeoLo[key], M.column, list.length);
    hi.castShadow = lo.castShadow = true;
    hi.receiveShadow = lo.receiveShadow = true;
    const m4 = new THREE.Matrix4();
    list.forEach((c, i) => {
      m4.makeRotationY(c.rot);
      m4.setPosition(c.x, 0, c.z);
      hi.setMatrixAt(i, m4); lo.setMatrixAt(i, m4);
    });
    hi.instanceMatrix.needsUpdate = lo.instanceMatrix.needsUpdate = true;
    lo.visible = false;
    root.add(hi, lo);
    colMeshes.push({ key, hi, lo, list });
    for (const c of list) {
      const p = colTypes[key];
      addProxy(new THREE.CylinderGeometry(p.baseR * 1.5, p.baseR * 1.7, p.vaultH, 6).translate(c.x, p.vaultH / 2, c.z),
        'branching-column', { type: key, x: c.x, z: c.z, trunkH: p.trunkH, vaultH: p.vaultH });
    }
  }

  /* ---------------- vaults ---------------- */
  const shells = [], oculi = [];
  const vaultParams = [];
  for (const b of bays) {
    const v = buildVaultBay(b, detail);
    shells.push(v.shell); oculi.push(v.oculus);
    vaultParams.push(v.params);
    addProxy(new THREE.BoxGeometry(b.x1 - b.x0, 5, b.z1 - b.z0).translate((b.x0 + b.x1) / 2, (b.h00 + b.h11) / 2, (b.z0 + b.z1) / 2),
      'hypar-vault-panel', { bay: b, params: v.params });
  }
  const vaultMesh = new THREE.Mesh(mergeGeometries(shells, false), M.interior);
  vaultMesh.castShadow = false; vaultMesh.receiveShadow = true;
  root.add(vaultMesh);
  const oculusMesh = new THREE.Mesh(mergeGeometries(oculi, false), M.oculus);
  root.add(oculusMesh);

  // apse vault: hyperboloid dome under the Mary tower
  {
    const a = 12, c = 9, y0 = 30, y1 = 50, nA = 40, nV = 14;
    const pos = [], uv = [], idx = [];
    const rAt = y => a * Math.sqrt(1 + ((y - 40) / c) ** 2);
    for (let i = 0; i <= nV; i++) {
      const y = y0 + (y1 - y0) * i / nV, r = rAt(y);
      for (let j = 0; j <= nA; j++) {
        const th = Math.PI + (j / nA) * Math.PI;
        pos.push(Math.cos(th) * r, y, -10 + Math.sin(th) * r);
        uv.push(j / nA, i / nV);
      }
    }
    for (let i = 0; i < nV; i++) for (let j = 0; j < nA; j++) {
      const A = i * (nA + 1) + j, B = A + 1, C = A + nA + 1, D = C + 1;
      idx.push(A, C, B, B, C, D);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, M.interior);
    m.castShadow = true;
    root.add(m);
    addProxy(new THREE.SphereGeometry(14, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 34, -10), 'hyperboloid-vault', { apse: true });
  }

  /* ---------------- roofs + lanterns ---------------- */
  {
    const roofs = [], lant = [];
    const regions = [
      [-31.5, -8, -8, 8, 35.4], [8, 31.5, -8, 8, 35.4],   // transept arms
      [-16.9, -7.6, 6, 46.5, 31.8], [7.6, 16.9, 6, 46.5, 31.8],  // nave aisles
      [-8, 8, 6, 46.5, 43.2],                              // central nave
      [-8, 8, -8, 8, 59.2],                                // crossing
      [-23.5, 23.5, -31, -8, 33],                          // apse block
    ];
    for (const [x0, x1, z0, z1, h] of regions) {
      const g = new THREE.BoxGeometry(x1 - x0, 1.2, z1 - z0);
      g.translate((x0 + x1) / 2, h, (z0 + z1) / 2);
      roofs.push(g);
    }
    for (const pr of vaultParams) {
      const g = new THREE.CylinderGeometry(pr.rTop * 1.15, pr.holeR * 1.2, pr.collarH + 2.4, 12, 1, true);
      g.translate(pr.cx, pr.hC + pr.collarH + 1.0, pr.cz);
      lant.push(g);
      const c = new THREE.ConeGeometry(pr.rTop * 1.5, 2.4, 12);
      c.translate(pr.cx, pr.hC + pr.collarH + 3.2, pr.cz);
      lant.push(c);
    }
    const rm = new THREE.Mesh(mergeGeometries(roofs, false), M.roof);
    rm.castShadow = false; root.add(rm);
    const lm = new THREE.Mesh(mergeGeometries(lant, false), M.stone);
    root.add(lm);
  }

  return { root, M, T, U, planned, underConstr, inspect, colMeshes, vaultParams, bays, colDefs, colTypes, addProxy, vaultMeshRef: vaultMesh, oculusRef: oculusMesh };
}

/* ===================== part 2: walls, glass, facades, towers ===================== */
export async function buildPart2(ctx, opts = {}) {
  const { root, M, T, U, planned, inspect, addProxy, underConstr } = ctx;
  const detail = opts.detail ?? 1;
  const windows = [];      // {pos, dir, kind, w, h, beam}
  const glassInst = { warm: [], cool: [], roseWarm: [], roseCool: [], oculus: [] };

  const addWindow = (x, y, z, dir, w, h, kind, beam = true) => {
    windows.push({ pos: V3(x, y, z), dir: dir.clone().normalize(), w, h, kind, beam });
  };

  /* ---- nave aisle walls (east warm / west cool) ---- */
  const bayC = [11.25, 18.75, 26.25, 33.75, 41.25];
  const aisleGeos = [];
  for (const side of [1, -1]) {
    const openings = bayC.map(z => ({ type: 'arch', x: z, y: 5, hw: 2.7, hh: 17, arch: 6 }));
    const g = wallWithOpenings(42, 31, 1.6, openings, 'x');
    g.translate(side * 16.9, 0, 26.25);
    aisleGeos.push(g);
    addProxy(new THREE.BoxGeometry(2, 31, 42).translate(side * 16.9, 15.5, 26.25), 'aisle-wall');
    bayC.forEach((z, i) => {
      addWindow(side * 16.4, 14, z, V3(side, 0, 0), 5.4, 18, side > 0 ? 'warm' : 'cool');
    });
  }
  {
    const m = new THREE.Mesh(mergeGeometries(aisleGeos, false), M.stone);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
  }
  /* ---- clerestory walls ---- */
  const clerGeos = [];
  for (const side of [1, -1]) {
    const openings = bayC.map(z => ({ type: 'rect', x: z, y: 6.2, hw: 2.9, hh: 4.6 }));
    const g = wallWithOpenings(42, 11.4, 0.9, openings, 'x');
    g.translate(side * 7.9, 31, 26.25);
    clerGeos.push(g);
    bayC.forEach(z => addWindow(side * 7.7, 39, z, V3(side, 0, 0), 5.8, 4.4, side > 0 ? 'warm' : 'cool'));
  }
  root.add(new THREE.Mesh(mergeGeometries(clerGeos, false), M.interior));
  /* ---- transept end walls with rose windows ---- */
  for (const side of [1, -1]) {
    const openings = [
      { type: 'circle', x: 0, y: 27, hw: 5.6 },
      { type: 'arch', x: -9, y: 5, hw: 2.4, hh: 15, arch: 6 },
      { type: 'arch', x: 9, y: 5, hw: 2.4, hh: 15, arch: 6 },
      { type: 'arch', x: 0, y: 0.2, hw: 4.2, hh: 13, arch: 8 },
    ];
    const g = wallWithOpenings(34, 36, 2.2, openings, 'x');
    g.translate(side * 34.6, 0, 0);
    const m = new THREE.Mesh(g, side > 0 ? M.stone : M.stoneCool);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
    addProxy(new THREE.BoxGeometry(2.4, 36, 34).translate(side * 34.6, 18, 0), side > 0 ? 'nativity-facade' : 'passion-facade');
    // rose glass
    const rg = new THREE.CircleGeometry(5.5, 32);
    rg.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2);
    rg.translate(side * 34.4, 27, 0);
    const rm = new THREE.Mesh(rg, side > 0 ? M.roseWarm : M.roseCool);
    root.add(rm);
    addWindow(side * 34.2, 27, 0, V3(side, 0, 0), 11, 11, side > 0 ? 'roseWarm' : 'roseCool', false);
    [-9, 9].forEach(z => addWindow(side * 34.2, 12, z, V3(side, 0, 0), 4.8, 15, side > 0 ? 'warm' : 'cool', false));
  }
  /* ---- apse wall facets ---- */
  const apseGeos = [];
  for (let i = 0; i < 7; i++) {
    const a0 = Math.PI + (i / 7) * Math.PI, a1 = Math.PI + ((i + 1) / 7) * Math.PI;
    const am = (a0 + a1) / 2;
    const w = 2 * 20.5 * Math.sin(Math.PI / 14);
    const g = wallWithOpenings(w + 0.6, 34, 1.6, [{ type: 'arch', x: 0, y: 7, hw: 2.1, hh: 21, arch: 5 }]);
    g.rotateY(-am + Math.PI / 2);
    g.translate(Math.cos(am) * 20.5, 0, -10 + Math.sin(am) * 20.5);
    apseGeos.push(g);
    addWindow(Math.cos(am) * 20.1, 17, -10 + Math.sin(am) * 20.1, V3(Math.cos(am), 0, Math.sin(am)), 4.2, 21, i % 2 ? 'warm' : 'cool');
  }
  {
    const m = new THREE.Mesh(mergeGeometries(apseGeos, false), M.stone);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
  }
  /* ---- glory (south) facade: partial base, planned above ---- */
  {
    const openings = [-12, -6, 0, 6, 12].map(x => ({ type: 'arch', x, y: 0.2, hw: 2.6, hh: 11, arch: 6 }));
    const g = wallWithOpenings(34, 14, 2.4, openings);
    g.translate(0, 0, 51.6);
    const m = new THREE.Mesh(g, M.amber);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
    underConstr.push(m);
    const g2 = wallWithOpenings(34, 22, 2.0, [{ type: 'circle', x: 0, y: 11, hw: 5 }]);
    g2.translate(0, 14, 51.6);
    const m2 = new THREE.Mesh(g2, M.stone);
    planned.push({ mesh: m2, solidMat: M.stone });
    addProxy(new THREE.BoxGeometry(34, 36, 3).translate(0, 18, 51.6), 'glory-facade');
  }

  /* ---- glass instanced meshes ---- */
  const plane = new THREE.PlaneGeometry(1, 1);
  const mkGlass = (list, mat, name) => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(plane, mat, list.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    list.forEach((w, i) => {
      q.setFromUnitVectors(V3(0, 0, 1), w.dir);
      sc.set(w.w, w.h, 1);
      m4.compose(w.pos, q, sc);
      im.setMatrixAt(i, m4);
    });
    im.instanceMatrix.needsUpdate = true;
    im.userData.surface = name;
    im.userData.winList = list;
    root.add(im);
    return im;
  };
  for (const w of windows) glassInst[w.kind].push(w);
  const glassMeshes = [];
  glassMeshes.push(mkGlass(glassInst.warm, M.glassWarm, 'stained-glass-warm'));
  glassMeshes.push(mkGlass(glassInst.cool, M.glassCool, 'stained-glass-cool'));
  glassMeshes.push(mkGlass(glassInst.roseWarm, M.roseWarm, 'rose-window-warm'));
  glassMeshes.push(mkGlass(glassInst.roseCool, M.roseCool, 'rose-window-cool'));

  /* ================= facades ================= */
  // NATIVITY (east): dense organic sculpture
  const nativity = new THREE.Group();
  {
    let s = 2024; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const blobs = [blob(11, 1, [1, 1.4, 1]), blob(23, 1, [1.3, 1, 1.2]), blob(37, 1, [1, 1, 1])];
    const mats = blobs.map(b => b);
    const counts = 260;
    const ims = mats.map(g => new THREE.InstancedMesh(g, M.stone, counts));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    ims.forEach(im => { im.castShadow = false; });
    const bands = [-9, 0, 9];
    for (let k = 0; k < counts; k++) {
      const t = rnd();
      let y, z;
      if (t < 0.55) { const b = bands[k % 3]; z = b + (rnd() - 0.5) * 6.5; y = 1.5 + rnd() * 27; }
      else if (t < 0.8) { const b = bands[k % 3]; z = b + (rnd() - 0.5) * 9; y = 26 + rnd() * 10; }
      else if (t < 0.92) { z = (bands[0] + bands[1]) / 2 + (rnd() - 0.5) * 2.5; y = 2 + rnd() * 30; }
      else { z = (rnd() - 0.5) * 30; y = 2 + rnd() * 32; }
      const bulge = 0.15 + rnd() * 0.75;
      p.set(36.2 + bulge, y, z);
      e.set(rnd() * 3, rnd() * 3, rnd() * 3); q.setFromEuler(e);
      const ss = 0.26 + rnd() * 0.55;
      sc.set(ss, ss * (0.8 + rnd() * 0.8), ss);
      m4.compose(p, q, sc);
      ims[k % 3].setMatrixAt(Math.floor(k / 3), m4);
    }
    ims.forEach(im => { im.count = Math.floor(counts / 3); im.instanceMatrix.needsUpdate = true; nativity.add(im); });
    // standing figures in the portal niches
    const fig = blob(55, 0.55, [0.7, 2.4, 0.7]);
    const fim = new THREE.InstancedMesh(fig, M.stone, 48);
    for (let k = 0; k < 48; k++) {
      const zc = [-10, -5, 0, 5, 10][k % 5];
      p.set(36.2 + rnd() * 1.6, 2 + rnd() * 16, zc + (rnd() - 0.5) * 3);
      e.set(0, rnd() * 3, 0); q.setFromEuler(e);
      const ss = 0.8 + rnd() * 0.7; sc.set(ss, ss, ss);
      m4.compose(p, q, sc); fim.setMatrixAt(k, m4);
    }
    fim.instanceMatrix.needsUpdate = true; fim.castShadow = false;
    nativity.add(fim);
    // gables: three parabolic gable walls
    for (const zc of [-9, 0, 9]) {
      const h = zc === 0 ? 13 : 9;
      const shape = new THREE.Shape();
      shape.moveTo(-6, 0); 
      for (let i = 0; i <= 16; i++) { const t = i / 16; shape.lineTo(-6 + 12 * t, h * (1 - (2 * t - 1) ** 2) * 0.9 + 6); }
      shape.lineTo(6, 0); shape.closePath();
      const g = new THREE.ExtrudeGeometry(shape, { depth: 1.4, bevelEnabled: false, curveSegments: 12 });
      g.rotateY(Math.PI / 2);
      g.translate(36.4, 15, zc);
      const m = new THREE.Mesh(g, M.stone); m.castShadow = true;
      nativity.add(m);
    }
    // cypress-like spire of the tree of life
    const cyp = new THREE.ConeGeometry(1.6, 12, 8);
    cyp.translate(37.6, 44, 0);
    nativity.add(new THREE.Mesh(cyp, M.trenc));
  }
  root.add(nativity);
  addProxy(new THREE.BoxGeometry(4, 44, 32).translate(37.5, 22, 0), 'nativity-sculpture');

  // PASSION (west): austere, angular
  const passion = new THREE.Group();
  {
    let s = 77; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const passGeos = [];
    // six inclined bone columns
    for (let i = 0; i < 6; i++) {
      const z = -12.5 + i * 5;
      const g = new THREE.CylinderGeometry(0.55, 0.95, 19, 10);
      g.translate(0, 9.5, 0);
      g.rotateZ(-0.16);
      g.translate(-36.4, 0, z);
      passGeos.push(g);
      // ellipsoid joints
      for (const y of [6, 12, 18]) {
        const j = new THREE.SphereGeometry(0.85, 8, 6);
        j.scale(1, 0.7, 1);
        j.translate(-36.4 - Math.sin(0.16) * y, y, z);
        passGeos.push(j);
      }
    }
    // stark lintel / pediment
    const lin = new THREE.BoxGeometry(2.2, 3.2, 34);
    lin.translate(-36.0, 21.5, 0);
    passGeos.push(lin);
    const ped = new THREE.BoxGeometry(1.8, 8, 30);
    ped.translate(-35.6, 27, 0);
    passGeos.push(ped);
    const pmesh = new THREE.Mesh(mergeGeometries(passGeos, false), M.stoneCool);
    pmesh.castShadow = true;
    passion.add(pmesh);
    // angular chiselled relief panels
    const pan = new THREE.BoxGeometry(1, 1, 1);
    const pim = new THREE.InstancedMesh(pan, M.stoneCool, 90);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    for (let k = 0; k < 90; k++) {
      p.set(-35.0 - rnd() * 0.5, 8 + Math.floor(k / 10) * 1.9 + rnd() * 0.6, -14 + (k % 10) * 3.1 + rnd() * 0.8);
      e.set(rnd() * 0.5 - 0.25, rnd() * 0.5 - 0.25, rnd() * 0.6 - 0.3); q.setFromEuler(e);
      sc.set(0.5 + rnd() * 0.5, 1.2 + rnd() * 1.0, 1.6 + rnd() * 1.4);
      m4.compose(p, q, sc); pim.setMatrixAt(k, m4);
    }
    pim.instanceMatrix.needsUpdate = true; pim.castShadow = false;
    passion.add(pim);
  }
  root.add(passion);
  addProxy(new THREE.BoxGeometry(4, 32, 34).translate(-36.5, 16, 0), 'passion-facade-sculpture');

  /* ================= towers ================= */
  const towersMeta = [];
  const stairs = [];
  const towerGroup = new THREE.Group();
  root.add(towerGroup);

  function registerPlanned(mesh, solidMat) {
    const wire = new THREE.Mesh(mesh.geometry, M.ghostWire);
    wire.position.copy(mesh.position); wire.rotation.copy(mesh.rotation); wire.scale.copy(mesh.scale);
    (mesh.parent || root).add(wire);
    planned.push({ mesh, wire, solidMat });
    return mesh;
  }

  function apostleTower(x, z, H, built, rot = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z); g.rotation.y = rot;
    const parts = [];
    const drum = paraboloidSpire({ y0: 26, y1: 58, r0: 4.1, nU: 18, nV: 10, slits: 6, bands: 3, slitW: 0.34 });
    const spire = paraboloidSpire({ y0: 56, y1: H - 7, r0: 3.9, nU: 18, nV: 16, slits: 8, bands: 4, slitW: 0.3, openTop: true });
    parts.push(drum, spire);
    for (const y of [40, 56]) { const t = new THREE.TorusGeometry(4.0 - (y - 40) * 0.06, 0.35, 6, 20); t.rotateX(Math.PI / 2); t.translate(0, y, 0); parts.push(t); }
    const shell = mergeGeometries(parts, false);
    const smat = M.stone.clone();
    const sm = new THREE.Mesh(shell, smat);
    sm.castShadow = true;
    g.add(sm);
    // pinnacle
    const pin = [];
    const cap = paraboloidSpire({ y0: H - 8, y1: H - 1.5, r0: 2.2, nU: 14, nV: 10 });
    pin.push(cap);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2 + 0.4;
      const sp = new THREE.SphereGeometry(0.8, 8, 6);
      sp.translate(Math.cos(a) * 1.5, H - 4.5, Math.sin(a) * 1.5);
      pin.push(sp);
    }
    const cross = new THREE.BoxGeometry(0.5, 3.4, 0.5); cross.translate(0, H - 0.4, 0); pin.push(cross);
    const arm = new THREE.BoxGeometry(2.2, 0.5, 0.5); arm.translate(0, H - 0.9, 0); pin.push(arm);
    const pmat = M.trenc.clone();
    const pm = new THREE.Mesh(mergeGeometries(pin, false), pmat);
    pm.castShadow = true;
    g.add(pm);
    if (!built) { registerPlanned(sm, smat); registerPlanned(pm, pmat); }
    // spiral stair inside
    const stParams = { r0: 0.7, r1: 3.0, y0: 28, y1: H - 12, turns: (H - 40) / 6.5 };
    const st = spiralStair(stParams);
    const stm = new THREE.Mesh(st, M.stone.clone());
    stm.visible = false;
    g.add(stm);
    stairs.push({ mesh: stm, tower: g, params: stParams, x, z });
    addProxy(new THREE.CylinderGeometry(3.1, 3.1, H - 40, 8).translate(x, (H - 12 + 28) / 2, z), 'spiral-stair-helicoid', { params: stParams });
    towerGroup.add(g);
    addProxy(new THREE.ConeGeometry(4.2, H - 26, 8).translate(x, (H + 26) / 2, z), 'tower-paraboloid', { x, z, H, kind: 'apostle' });
    towersMeta.push({ kind: 'apostle', x, z, H, built, group: g, shell: sm, shellMat: smat, pinMat: pmat });
    return g;
  }
  function evangelistTower(x, z, H, built) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const parts = [];
    parts.push(paraboloidSpire({ y0: 56, y1: 106, r0: 5.4, nU: 18, nV: 12, slits: 8, bands: 3, slitW: 0.3 }));
    parts.push(paraboloidSpire({ y0: 104, y1: H - 9, r0: 5.0, nU: 18, nV: 14, slits: 8, bands: 4, slitW: 0.28, openTop: true }));
    const shell = new THREE.Mesh(mergeGeometries(parts, false), M.stone);
    shell.castShadow = true; g.add(shell);
    const crown = [];
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2;
      const ms = paraboloidSpire({ y0: H - 12, y1: H - 3, r0: 1.4, nU: 10, nV: 8 });
      ms.translate(Math.cos(a) * 3.2, 0, Math.sin(a) * 3.2);
      crown.push(ms);
    }
    const sym = new THREE.ConeGeometry(1.8, 6, 8); sym.translate(0, H - 3, 0); crown.push(sym);
    const wng = new THREE.BoxGeometry(7, 0.4, 2.2); wng.translate(0, H - 5, 0); crown.push(wng);
    const cm = new THREE.Mesh(mergeGeometries(crown, false), M.trenc);
    cm.castShadow = true; g.add(cm);
    if (!built) { registerPlanned(shell, M.stone); registerPlanned(cm, M.trenc); }
    towerGroup.add(g);
    addProxy(new THREE.ConeGeometry(5.6, H - 56, 8).translate(x, (H + 56) / 2, z), 'tower-paraboloid', { x, z, H, kind: 'evangelist' });
    towersMeta.push({ kind: 'evangelist', x, z, H, built, group: g, shell });
  }
  function maryTower(x, z, H) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const parts = [
      paraboloidSpire({ y0: 48, y1: 118, r0: 5.0, nU: 18, nV: 14, slits: 8, bands: 4, slitW: 0.28 }),
      paraboloidSpire({ y0: 116, y1: H - 7, r0: 4.4, nU: 18, nV: 12, slits: 8, bands: 3, slitW: 0.26, openTop: true }),
    ];
    const shell = new THREE.Mesh(mergeGeometries(parts, false), M.stone);
    shell.castShadow = true; g.add(shell);
    const crown = [];
    const cup = new THREE.SphereGeometry(2.6, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2); cup.translate(0, H - 8, 0); crown.push(cup);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      const ray = new THREE.ConeGeometry(0.35, 5, 6);
      ray.rotateZ(Math.PI / 2); ray.rotateY(-a);
      ray.translate(Math.cos(a) * 2.5, H - 2.5, Math.sin(a) * 2.5);
      crown.push(ray);
    }
    const starA = new THREE.ConeGeometry(1.5, 2.2, 8); starA.translate(0, H - 2.6, 0); crown.push(starA);
    const starB = new THREE.ConeGeometry(1.5, 2.2, 8); starB.rotateX(Math.PI); starB.translate(0, H - 1.8, 0); crown.push(starB);
    const cm = new THREE.Mesh(mergeGeometries(crown, false), M.gold);
    cm.castShadow = true; g.add(cm);
    registerPlanned(shell, M.stone); registerPlanned(cm, M.gold);
    towerGroup.add(g);
    addProxy(new THREE.ConeGeometry(5.2, H - 48, 8).translate(x, (H + 48) / 2, z), 'tower-paraboloid', { x, z, H, kind: 'mary' });
    towersMeta.push({ kind: 'mary', x, z, H, built: false, group: g, shell });
  }
  function jesusTower(x, z, H) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const lower = paraboloidSpire({ y0: 56, y1: 100, r0: 9.0, nU: 22, nV: 10, slits: 12, bands: 3, slitW: 0.26 });
    const lm = new THREE.Mesh(lower, M.amber);   // under construction
    lm.castShadow = true; g.add(lm);
    const upper = paraboloidSpire({ y0: 98, y1: 158, r0: 8.4, nU: 22, nV: 16, slits: 12, bands: 4, slitW: 0.24, openTop: true });
    const um = new THREE.Mesh(upper, M.stone);
    um.castShadow = true; g.add(um); registerPlanned(um, M.stone);
    const crossParts = [];
    const shaft = new THREE.BoxGeometry(2.6, 15.5, 2.6); shaft.translate(0, 165, 0); crossParts.push(shaft);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const arm = new THREE.BoxGeometry(dx ? 9 : 2.0, 2.0, dz ? 9 : 2.0);
      arm.translate(dx * 5.4, 166.5, dz * 5.4);
      crossParts.push(arm);
    }
    const cm = new THREE.Mesh(mergeGeometries(crossParts, false), M.stone);
    cm.castShadow = true; g.add(cm); registerPlanned(cm, M.stone);
    const gl = new THREE.BoxGeometry(1.2, 12, 1.2); gl.translate(0, 165, 0);
    const gm = new THREE.Mesh(gl, new THREE.MeshBasicMaterial({ color: 0xffe9b0, toneMapped: false }));
    g.add(gm); registerPlanned(gm, gm.material);
    towerGroup.add(g);
    addProxy(new THREE.ConeGeometry(9.2, H - 56, 10).translate(x, (H + 56) / 2, z), 'tower-paraboloid', { x, z, H, kind: 'jesus' });
    towersMeta.push({ kind: 'jesus', x, z, H, built: 'partial', group: g, shell: lm });
  }

  // 12 apostle towers
  for (const sx of [1, -1]) {
    apostleTower(sx * 33, -10.5, TOWERS.apostleH, true);
    apostleTower(sx * 33, -3.5, TOWERS.apostleHIn, true);
    apostleTower(sx * 33, 3.5, TOWERS.apostleHIn, true);
    apostleTower(sx * 33, 10.5, TOWERS.apostleH, true);
  }
  for (const sx of [1, -1]) {
    apostleTower(sx * 10.5, 55.5, TOWERS.apostleH, false);
    apostleTower(sx * 3.5, 55.5, TOWERS.apostleHIn, false);
  }
  // 4 evangelists
  evangelistTower(-13, -13, TOWERS.evangelistH, false);
  evangelistTower(13, -13, TOWERS.evangelistH, false);
  evangelistTower(-13, 13, TOWERS.evangelistH, false);
  evangelistTower(13, 13, TOWERS.evangelistH, false);
  maryTower(0, -16, TOWERS.maryH);
  jesusTower(0, 0, TOWERS.jesusH);

  /* ---- construction cranes (state: under construction) ---- */
  const cranes = new THREE.Group();
  {
    for (const [cx, cz, h, rot] of [[16, -18, 120, 0.6], [-20, 20, 100, 2.2]]) {
      const mast = new THREE.CylinderGeometry(0.7, 0.9, h, 8); mast.translate(0, h / 2, 0);
      const jib = new THREE.BoxGeometry(46, 1.2, 1.2); jib.translate(16, h - 2, 0);
      const cj = new THREE.BoxGeometry(8, 1.6, 1.6); cj.translate(-8, h - 2, 0);
      const top = new THREE.ConeGeometry(1.4, 4, 6); top.translate(0, h + 2, 0);
      const g = mergeGeometries([mast, jib, cj, top], false);
      const m = new THREE.Mesh(g, M.metal);
      m.position.set(cx, 0, cz); m.rotation.y = rot;
      cranes.add(m);
    }
  }
  root.add(cranes);

  /* ---- apse furnishing: altar + hanging canopy ---- */
  {
    const alt = new THREE.CylinderGeometry(2.2, 2.6, 1.4, 12); alt.translate(0, 0.7, -14);
    const am = new THREE.Mesh(alt, M.marble ? M.marble : M.stone);
    root.add(am);
    const can = new THREE.ConeGeometry(4.5, 3.2, 6, 1, true); can.translate(0, 12, -14);
    const cm = new THREE.Mesh(can, M.gold);
    root.add(cm);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      const rod = new THREE.CylinderGeometry(0.05, 0.05, 22, 4);
      rod.translate(Math.cos(a) * 4.2, 24, -14 + Math.sin(a) * 4.2);
      root.add(new THREE.Mesh(rod, M.dark));
    }
  }
  /* ---- pews + people for scale ---- */
  {
    const pew = new THREE.BoxGeometry(6, 1.1, 0.7);
    const pews = [];
    for (let r = 0; r < 12; r++) for (const sx of [-1, 1]) {
      const g = pew.clone(); g.translate(sx * 3.8, 0.55, 12 + r * 2.6); pews.push(g);
    }
    const pm = new THREE.Mesh(mergeGeometries(pews, false), new THREE.MeshLambertMaterial({ color: 0x6b4a2f }));
    root.add(pm);
    const body = new THREE.CapsuleGeometry(0.28, 1.15, 3, 8);
    body.translate(0, 0.86, 0);
    let s = 4242; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const people = new THREE.InstancedMesh(body, M.people, 46);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    for (let i = 0; i < 46; i++) {
      const inside = i < 26;
      if (inside) p.set((rnd() - 0.5) * 26, 0, 8 + rnd() * 36);
      else { const a = rnd() * 6.28, d = 45 + rnd() * 40; p.set(Math.cos(a) * d, 0, Math.sin(a) * d + 10); }
      e.set(0, rnd() * 6.28, 0); q.setFromEuler(e);
      const ss = 0.9 + rnd() * 0.2; sc.set(ss, ss, ss);
      m4.compose(p, q, sc); people.setMatrixAt(i, m4);
    }
    people.instanceMatrix.needsUpdate = true;
    root.add(people);
  }

  ctx.vaultMesh = ctx.vaultMeshRef; ctx.oculusMesh = ctx.oculusRef;
  ctx.interiorOnly = [ctx.vaultMeshRef, ctx.oculusRef, ...glassMeshes.filter(Boolean)];
  Object.assign(ctx, { windows, glassMeshes, towersMeta, stairs, cranes, nativity, passion, underConstr });
  return ctx;
}
