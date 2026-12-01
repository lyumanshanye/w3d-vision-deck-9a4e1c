import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// EMBERFALL — everything in the scene is driven by the live flight and fire simulation.
const $ = id => document.getElementById(id);
const canvas = $('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.2));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = .96;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8996a1);
scene.fog = new THREE.Fog(0x879099, 115, 315);
const camera = new THREE.PerspectiveCamera(54, innerWidth / innerHeight, 0.12, 650);
camera.position.set(72, 54, 105);
let lastFrameTime = performance.now();
const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
const tmpV = new V3(), tmpV2 = new V3(), tmpV3 = new V3(), tmpQ = new THREE.Quaternion(), tmpM = new THREE.Matrix4();
const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smoothstep = THREE.MathUtils.smoothstep;
let seed = 0x5f3759df;
function rand() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
const random = (a = 0, b = 1) => a + (b - a) * rand();
const pick = a => a[Math.floor(rand() * a.length)];
const textures = {}, models = {}, materials = {};
const buildings = [], civilians = [], defenders = [], projectiles = [], banners = [], worldLabels = [];
let palace, fort, church, market, landingPerch, dragon, particles, debris;
let ready = false, simTime = 0, frame = 0, control = 'auto', cameraMode = 0, uiTimer = 0, spreadTimer = 0, hitFlash = 0;
let cameraShake = 0, lastHudBurning = -1, fpsTime = 0, fpsFrames = 0, qualityReduced = false;
const keys = Object.create(null);
let mouseFire = false, buttonFire = false;
const cameraNames = ['Following view', "Dragon's back", 'Town overview'];
const phaseNames = { taking_off: 'TAKING OFF', flapping: 'FLAPPING FLIGHT', gliding: 'GLIDING', banking: 'BANKING TURN', diving: 'DIVING ATTACK', hovering: 'HOVERING', landing: 'LANDING', landed: 'PERCHED · LANDED' };

// Asset loading remains entirely local; the import map resolves the vendored Three.js modules.
const textureFiles = [
  "dragon-scales-color.jpg",
  "dragon-scales-normal.jpg",
  "wing-membrane-color.jpg",
  "wing-membrane-normal.jpg",
  "flame.png",
  "smoke.png",
  "glow.png",
  "scorch.png",
  "banner.png",
  "building-atlas-color.jpg",
  "Bricks075A_1K-JPG_Color.jpg",
  "Bricks060_1K-JPG_Color.jpg",
  "Wood051_1K-JPG_Color.jpg",
  "RoofingTiles003_1K-JPG_Color.jpg",
  "PavingStones070_1K-JPG_Color.jpg",
  "Grass001_1K-JPG_Color.jpg",
  "Ground037_1K-JPG_Color.jpg",
  "Bricks075A_1K-JPG_AmbientOcclusion.jpg"
];
const modelFiles = {
  ballista: 'castle/siege-ballista.glb', stallRed: 'fantasy/stall-red.glb', stallGreen: 'fantasy/stall-green.glb',
  fountain: 'fantasy/fountain-round-detail.glb', cart: 'fantasy/cart.glb', lantern: 'fantasy/lantern.glb'
};
let loadedCount = 0;
const totalLoads = textureFiles.length + Object.keys(modelFiles).length + 1;
function loaded(detail) { loadedCount++; $('loadBar').style.width = `${5 + 94 * loadedCount / totalLoads}%`; $('loadDetail').textContent = detail; }
async function loadAssets() {
  const texLoader = new THREE.TextureLoader();
  const texPromises = textureFiles.map(async name => {
    const t = await texLoader.loadAsync(`./assets/${name}`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    if (/Color|color|banner/.test(name)) t.colorSpace = THREE.SRGBColorSpace;
    textures[name] = t; loaded(name.replaceAll('_1K-JPG', '').replaceAll('-', ' ')); return t;
  });
  const gltf = new GLTFLoader();
  const modelPromises = Object.entries(modelFiles).map(async ([key, path]) => {
    const g = await gltf.loadAsync(`./assets/${path}`); models[key] = g; loaded(path.split('/').pop()); return g;
  });
  const hdrPromise = new HDRLoader().loadAsync('./assets/sunset.hdr').then(hdr => {
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = hdr; scene.background = hdr;
    scene.backgroundIntensity = 0.72; scene.environmentIntensity = 0.72;
    textures.sky = hdr; loaded('Belfast sunset · image-based light');
  });
  await Promise.all([...texPromises, ...modelPromises, hdrPromise]);
}

function pbr(name, repeat = 2, options = {}) {
  const color = textures[`${name}_1K-JPG_Color.jpg`], ao = textures[`${name}_1K-JPG_AmbientOcclusion.jpg`];
  const map = color.clone();map.repeat.set(repeat,repeat);map.needsUpdate=true;
  const mat = new THREE.MeshLambertMaterial({ map,
    color: options.color ?? 0xffffff, side: options.side ?? THREE.FrontSide });
  if (ao) { mat.aoMap = ao.clone(); mat.aoMap.repeat.set(repeat, repeat); mat.aoMapIntensity = 0.55; }
  return mat;
}
function flat(color, roughness = .85, metalness = 0) { return metalness>.2?new THREE.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: .4 }):new THREE.MeshLambertMaterial({ color }); }
function initMaterials() {
  materials.atlas = new THREE.MeshLambertMaterial({map:textures['building-atlas-color.jpg'],vertexColors:true});
  materials.atlas.map.wrapS=materials.atlas.map.wrapT=THREE.ClampToEdgeWrapping;
  materials.grass = pbr('Grass001', 1, { normal: .45, color: 0x9caa82 });
  materials.dirt = pbr('Ground037', 1, { normal: .65, color: 0xb1a381 });
  materials.paving = pbr('PavingStones070', 1, { normal: .8, color: 0xbab2a2 });
  materials.stone = pbr('Bricks075A', 1, { normal: .75, color: 0xc5b8a0 });
  materials.castle = pbr('Bricks060', 1, { normal: .65, color: 0xb9b5aa });
  materials.plaster = new THREE.MeshLambertMaterial({color:0xe0cfaa,side:THREE.DoubleSide});
  materials.roof = new THREE.MeshLambertMaterial({color:0xa85c43,side:THREE.DoubleSide});
  materials.slate = pbr('RoofingTiles003', 1, { normal: .75, color: 0x67747b, side: THREE.DoubleSide });
  materials.wood = pbr('Wood051', 1, { normal: .6, color: 0x5a3d28 });
  materials.detail = new THREE.MeshLambertMaterial({ vertexColors: true });
  materials.dark = flat(0x1c2020);
  materials.iron = flat(0x363b3d, .46, .65);
  materials.gold = flat(0xb8924e, .36, .65);
  materials.char = flat(0x211c18, .98);
  materials.banner = new THREE.MeshLambertMaterial({ map: textures['banner.png'], side: THREE.DoubleSide, color: 0xffffff });
  materials.dragon = new THREE.MeshPhongMaterial({ map: textures['dragon-scales-color.jpg'], normalMap: textures['dragon-scales-normal.jpg'], shininess: 32, specular: 0x5c352d, color: 0xc9a095 });
  materials.dragon.map.repeat.set(3, 7); materials.dragon.normalMap.repeat.set(3, 7); materials.dragon.normalScale.set(.85, .85);
  materials.dragonDark = new THREE.MeshPhongMaterial({ map: textures['dragon-scales-color.jpg'], normalMap: textures['dragon-scales-normal.jpg'], shininess: 20, specular: 0x3b2622, color: 0x74534c });
  materials.belly = flat(0x9c7250, .72, .04);
  materials.horn = flat(0x4a4236, .58, .12);
  materials.claw = flat(0x292724, .48, .18);
  materials.wing = new THREE.MeshPhongMaterial({ map: textures['wing-membrane-color.jpg'], normalMap: textures['wing-membrane-normal.jpg'],
    color: 0xc28d7c, shininess: 9, specular: 0x341b18, side: THREE.DoubleSide, emissive: 0x250705, emissiveIntensity: .3 });
  materials.eye = new THREE.MeshStandardMaterial({ color: 0xffb53c, emissive: 0xff5a0a, emissiveIntensity: 3.5, roughness: .25 });
  materials.mouth = new THREE.MeshStandardMaterial({ color: 0x49110d, emissive: 0xa62308, emissiveIntensity: .5, roughness: .75 });
  materials.water = new THREE.MeshStandardMaterial({ color: 0x395e65, roughness: .2, metalness: .35, transparent: true, opacity: .82, envMapIntensity: 1.1 });
}
function scaleBoxUV(g, w, h, d, s = 2) {
  const uv = g.attributes.uv, n = g.attributes.normal;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    if (nx > .5) uv.setXY(i, uv.getX(i) * d / s, uv.getY(i) * h / s);
    else if (ny > .5) uv.setXY(i, uv.getX(i) * w / s, uv.getY(i) * d / s);
    else uv.setXY(i, uv.getX(i) * w / s, uv.getY(i) * h / s);
  }
}
function mesh(geom, mat, parent, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geom, mat); m.position.set(x, y, z); if (parent) parent.add(m); return m; }
function box(parent, mat, w, h, d, x = 0, y = 0, z = 0, uv = 2) {
  const g = new THREE.BoxGeometry(w, h, d); scaleBoxUV(g, w, h, d, uv); return mesh(g, mat, parent, x, y, z);
}
function cyl(parent, mat, rt, rb, h, seg, x = 0, y = 0, z = 0) { return mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, parent, x, y, z); }
function beam(parent, mat, a, b, thickness = .15) {
  const dir = tmpV.copy(b).sub(a); const len = dir.length();
  const m = box(parent, mat, thickness, len, thickness, 0, 0, 0, 1.5);
  m.position.copy(a).add(b).multiplyScalar(.5); if (len > .0001) m.quaternion.setFromUnitVectors(UP, dir.multiplyScalar(1 / len)); return m;
}
function normalizeGeometry(m, matrix = null) {
  let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
  if(matrix)g.applyMatrix4(matrix);else{m.updateMatrix();g.applyMatrix4(m.matrix);}
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}
function mergePart(group, colored = false, overrideMaterial = null) {
  const children = group.children.filter(c => c.isMesh);
  if (!children.length) return;
  if (colored) {
    const geoms = children.map(m => {
      const g = normalizeGeometry(m), count = g.attributes.position.count, colors = new Float32Array(count * 3);
      const c = m.material.color || new THREE.Color(0xffffff);
      for (let i = 0; i < count; i++) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3)); return g;
    });
    const combined = mergeGeometries(geoms, false); group.clear();
    const m = mesh(combined, overrideMaterial || materials.detail, group); m.castShadow = false; m.receiveShadow = true; return m;
  }
  const buckets = new Map();
  for (const m of children) { if (!buckets.has(m.material)) buckets.set(m.material, []); buckets.get(m.material).push(normalizeGeometry(m)); }
  group.clear();
  const merged = [];
  for (const [mat, geoms] of buckets) { const m = mesh(mergeGeometries(geoms, false), mat, group); m.castShadow = true; m.receiveShadow = true; merged.push(m); }
  return merged.length === 1 ? merged[0] : merged;
}
function roofGeometry(w, d, eave, rise, overhang = .4) {
  const W = w / 2 + overhang, D = d / 2 + overhang, E = eave - .12, R = eave + rise;
  const slopes = [
    [[0,R,D],[W,E,D],[W,E,-D],[0,R,-D]],
    [[0,R,-D],[-W,E,-D],[-W,E,D],[0,R,D]]
  ];
  const pos = [], uv = [];
  for (const q of slopes) {
    for (const i of [0,1,2,0,2,3]) { pos.push(...q[i]); uv.push(q[i][2] / 2, (q[i][1] === R ? 0 : Math.hypot(W, rise) / 2)); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
function gablesGeometry(w, d, eave, rise) {
  const W = w / 2, D = d / 2, pos = [], uv = [];
  for (const z of [D, -D]) { const q = [[-W,eave,z],[W,eave,z],[0,eave+rise,z]]; for (const i of [0,1,2]) { pos.push(...q[i]); uv.push((q[i][0]+W)/2,(q[i][1]-eave)/2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); g.computeVertexNormals(); return g;
}
function archMesh(parent, mat, w, h, x, y, z, rotationY = 0) {
  const s = new THREE.Shape(), r = w / 2;
  s.moveTo(-r, 0); s.lineTo(r, 0); s.lineTo(r, h - r); s.absarc(0, h - r, r, 0, Math.PI, false); s.lineTo(-r, 0);
  const m = mesh(new THREE.ShapeGeometry(s, 10), mat, parent, x, y, z); m.rotation.y = rotationY; return m;
}
function heightAt(x, z) {
  const dx = Math.abs(x + 36) / 26, dz = Math.abs(z + 32) / 26;
  const r = Math.max(dx, dz), hill = 6.5 * (1 - smoothstep(r, .63, 1.32));
  const outside = smoothstep(Math.hypot(x, z), 75, 155);
  const rolling = outside * (2.5 * Math.sin(x * .025 + .5) * Math.cos(z * .021) + 1.4 * Math.sin(z * .045));
  return hill + rolling;
}
function setupLighting() {
  const hemi = new THREE.HemisphereLight(0xa9bed1, 0x5f4935, 1.05); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd19b, 1.95); sun.position.set(-75, 115, 58); sun.target.position.set(0, 0, -8);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -92, right: 92, top: 92, bottom: -92, near: 8, far: 255 });
  sun.shadow.bias = -0.00025; sun.shadow.normalBias = .055; sun.shadow.radius = 2;
  scene.add(sun, sun.target); scene.userData.sun = sun;

}
function buildTerrain() {
  const g = new THREE.PlaneGeometry(440, 440, 72, 72); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, heightAt(x, z)); uv.setXY(i, x / 9, z / 9); }
  g.computeVertexNormals(); const ground = mesh(g, materials.grass, scene); ground.receiveShadow = true;
  // The far road and parched earth around the gate break up the grass.
  const outside = roadPath([[0, 52], [0, 85], [9, 121], [4, 172]], 7.5, materials.dirt, .07); outside.receiveShadow = true;
  // Rocky shoulders make the high fort's plateau read as a genuine landform.
  const rockGeo = new THREE.DodecahedronGeometry(1, 0), rockMat = flat(0x716b5f, .96);
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 58); const dummy = new THREE.Object3D();
  for (let i = 0; i < 58; i++) {
    const a = i / 58 * Math.PI * 2 + random(-.08, .08), rx = Math.cos(a) * random(20, 28), rz = Math.sin(a) * random(20, 28);
    const x = -36 + rx, z = -32 + rz; dummy.position.set(x, heightAt(x, z) - .15, z); dummy.rotation.set(random(0, 2), random(0, 6), random(0, 2));
    dummy.scale.set(random(1.1, 3), random(.7, 2.1), random(1.1, 3.2)); dummy.updateMatrix(); rocks.setMatrixAt(i, dummy.matrix);
  }
  rocks.receiveShadow = true; rocks.castShadow = true; scene.add(rocks);
  buildMountains(); buildTrees();
}
function buildMountains() {
  // A continuous, eroded ridgeline reads as geography rather than a ring of isolated cones.
  const angular=160,radial=13,pos=[],colors=[],low=new THREE.Color(0x46564f),mid=new THREE.Color(0x667078),high=new THREE.Color(0x92989a);
  const points=[];
  for(let j=0;j<=radial;j++)for(let i=0;i<=angular;i++){
    const a=i/angular*Math.PI*2,r=145+j/radial*170,crestR=218+13*Math.sin(a*2.0+.7),envelope=Math.exp(-Math.pow((r-crestR)/43,2));
    const peaks=25+17*(.5+.5*Math.sin(a*3+.4))+15*(.5+.5*Math.sin(a*7+1.4))+9*Math.pow(Math.sin(a*11),2);
    const y=-5+envelope*peaks+Math.sin(i*7.17+j*3.31)*1.5*envelope,rr=r+Math.sin(i*5.13+j*2.7)*2.4;
    const x=Math.cos(a)*rr,z=Math.sin(a)*rr;points.push([x,y,z]);
    const alt=clamp((y-4)/50,0,1),c=low.clone().lerp(mid,alt);if(y>57)c.lerp(high,clamp((y-57)/18,0,.7));c.offsetHSL(0,0,Math.sin(i*3.7+j)*.025);colors.push(c.r,c.g,c.b);
  }
  const row=angular+1;
  for(let j=0;j<radial;j++)for(let i=0;i<angular;i++){const a=j*row+i,b=a+1,c=a+row,d=c+1;for(const k of [a,b,c,b,d,c])pos.push(...points[k]);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));// Expand the per-point palette to the non-indexed triangle vertices.
  const expanded=[];let cursor=0;for(let j=0;j<radial;j++)for(let i=0;i<angular;i++){const a=j*row+i,b=a+1,c=a+row,d=c+1;for(const k of [a,b,c,b,d,c])expanded.push(colors[k*3],colors[k*3+1],colors[k*3+2]);}
  g.setAttribute('color',new THREE.Float32BufferAttribute(expanded,3));g.computeVertexNormals();const mat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});const m=mesh(g,mat,scene);m.receiveShadow=false;
}
function buildTrees() {
  const positions = [];
  for (let i = 0; i < 150; i++) {
    let x, z; do { x = random(-185, 185); z = random(-175, 180); } while ((Math.abs(x) < 72 && z > -66 && z < 72) || (Math.abs(x) < 8 && z > 45));
    positions.push([x, z, random(.75, 1.45), rand() > .42]);
  }
  positions.push([-51,13,1.05,false],[-37,46,.85,false],[52,36,.8,true],[53,-23,1,true],[-9,51,.75,false],[9,-8,.7,false]);
  const conifers = positions.filter(p => p[3]), broad = positions.filter(p => !p[3]);
  const trunkGeo = new THREE.CylinderGeometry(.15, .28, 3.4, 6), trunk = new THREE.InstancedMesh(trunkGeo, flat(0x4b3929), positions.length);
  const pine = new THREE.InstancedMesh(new THREE.ConeGeometry(1.8, 4.6, 7), flat(0x405c43), conifers.length * 3);
  const leaf = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.8, 1), flat(0x61734b), broad.length * 2);
  const d = new THREE.Object3D(); let pi = 0, li = 0;
  positions.forEach(([x,z,s,con], i) => {
    const y = heightAt(x,z); d.position.set(x,y+1.7*s,z); d.scale.set(s,s,s); d.rotation.set(0,random(0,6),0); d.updateMatrix(); trunk.setMatrixAt(i,d.matrix);
    if (con) { const j = conifers.findIndex(p => p[0] === x && p[1] === z); for (let k=0;k<3;k++) { d.position.set(x,y+(3.2+k*1.45)*s,z); d.scale.set(s*(1-k*.21),s*(1-k*.12),s*(1-k*.21)); d.rotation.set(0,random(0,6),0);d.updateMatrix();pine.setMatrixAt(pi++,d.matrix);pine.setColorAt(pi-1,new THREE.Color().setHSL(random(.27,.34),random(.19,.31),random(.25,.36))); } }
    else { const j = broad.findIndex(p => p[0] === x && p[1] === z); for(let k=0;k<2;k++){d.position.set(x+(k-.5)*1.15*s,y+(4.1+k*.8)*s,z+(k-.5)*.5*s);d.scale.set(s*(1.3-k*.25),s*(1.1-k*.12),s*(1.25-k*.2));d.rotation.set(random(0,1),random(0,6),random(0,1));d.updateMatrix();leaf.setMatrixAt(li++,d.matrix);leaf.setColorAt(li-1,new THREE.Color().setHSL(random(.19,.27),random(.22,.38),random(.31,.43)));} }
  });
  for (const m of [trunk,pine,leaf]) { m.receiveShadow = true; m.castShadow = false; scene.add(m); }
}
function roadPath(points, width, mat = materials.paving, lift = .11) {
  const pos = [], uv = [];
  for (let n = 0; n < points.length - 1; n++) {
    const a = new V3(points[n][0],0,points[n][1]), b = new V3(points[n+1][0],0,points[n+1][1]);
    const dir = b.clone().sub(a), len = dir.length(), steps = Math.max(1,Math.ceil(len/3)); dir.normalize();
    const side = new V3(-dir.z,0,dir.x).multiplyScalar(width/2); let dist = 0;
    for(let s=0;s<steps;s++) {
      const t0=s/steps,t1=(s+1)/steps,p0=a.clone().lerp(b,t0),p1=a.clone().lerp(b,t1);
      const q=[p0.clone().add(side),p0.clone().sub(side),p1.clone().sub(side),p1.clone().add(side)];
      q.forEach(p=>p.y=heightAt(p.x,p.z)+lift);
      for(const i of [0,1,2,0,2,3]){pos.push(q[i].x,q[i].y,q[i].z);uv.push(i===0||i===3?0:width/3,(s+(i>1?1:0))*len/steps/3);}
      dist+=len/steps;
    }
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.computeVertexNormals();
  const m=mesh(g,mat,scene);m.receiveShadow=true;return m;
}
function buildRoads() {
  roadPath([[0,55],[0,28],[-1,8],[0,-15],[4,-37],[12,-47]],7.2);
  roadPath([[-1,8],[-20,8],[-34,3],[-46,-7]],5.2);
  roadPath([[0,8],[20,8],[34,8],[46,3]],5.3);
  roadPath([[0,-15],[18,-17],[30,-19],[32,-25]],5.6);
  roadPath([[-2,-13],[-13,-14],[-18,-11],[-17,-4],[-25,-5],[-31,-13],[-35,-20]],4.3);
  roadPath([[0,28],[18,29],[28,31]],4.5);
  roadPath([[0,37],[-19,37],[-34,39],[-48,35]],4.2);
  const marketGeom=new THREE.PlaneGeometry(28,23,1,1);marketGeom.rotateX(-Math.PI/2);
  const uv=marketGeom.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*9,uv.getY(i)*8);
  const square=mesh(marketGeom,materials.paving,scene,-5,.13,8);square.receiveShadow=true;
  const borders=new THREE.Group();
  box(borders,materials.stone,29,.22,.45,-5,.14,-3.8);box(borders,materials.stone,29,.22,.45,-5,.14,19.8);
  box(borders,materials.stone,.45,.22,23,-19.4,.14,8);box(borders,materials.stone,.45,.22,23,9.4,.14,8);mergePart(borders);scene.add(borders);
  const paving=new THREE.Group();for(const m of [...scene.children])if(m.isMesh&&m.material===materials.paving){scene.remove(m);paving.add(m);}mergePart(paving);scene.add(paving);
}
function createBanner(x,y,z,yaw=0,scale=1) {
  const group=new THREE.Group();group.position.set(x,y,z);group.rotation.y=yaw;group.scale.setScalar(scale);scene.add(group);
  const pole=cyl(group,materials.iron,.055,.055,2.4,6,0,0,0);pole.rotation.z=Math.PI/2;pole.position.x=0;
  const g=new THREE.PlaneGeometry(1.7,3.7,6,12);g.translate(0,-1.85,0);
  const cloth=mesh(g,materials.banner,group,0,-.06,.02);cloth.castShadow=true;
  banners.push({mesh:cloth,base:Float32Array.from(g.attributes.position.array),phase:random(0,6)});return group;
}
function buildWalls() {
  const group=new THREE.Group();
  function wallSegment(x,z,w,d,base,h=6) {
    box(group,materials.castle,w,h,d,x,base+h/2,z,2.5);
    box(group,materials.stone,w+.15,.32,d+.25,x,base+h-.15,z,2);
    const alongX=w>d,len=alongX?w:d,n=Math.max(1,Math.floor(len/2));
    for(let i=0;i<n;i++){const t=(i+.5)/n-.5;box(group,materials.castle,alongX?1.05:d+.25,1.15,alongX?d+.25:1.05,x+(alongX?t*len:0),base+h+.55,z+(alongX?0:t*len),2);}
  }
  for(let x=-55;x<=55;x+=5){if(Math.abs(x)>6)wallSegment(x,54,5.15,2.1,heightAt(x,54));wallSegment(x,-50,5.15,2.1,heightAt(x,-50));}
  for(let z=-47;z<=51;z+=5){wallSegment(-58,z,2.1,5.15,heightAt(-58,z));wallSegment(58,z,2.1,5.15,heightAt(58,z));}
  function tower(x,z,base,r=3.7,h=10,roof=false){
    cyl(group,materials.castle,r,r*.94,h,16,x,base+h/2,z);cyl(group,materials.stone,r+.18,r+.18,.4,16,x,base+h-.15,z);
    for(let i=0;i<12;i++){const a=i/12*Math.PI*2;const m=box(group,materials.castle,1.05,1.25,.9,x+Math.sin(a)*(r-.2),base+h+.55,z+Math.cos(a)*(r-.2),2);m.rotation.y=a;}
    for(let i=0;i<3;i++){const a=i/3*Math.PI*2;const slit=box(group,materials.dark,.28,1.5,.08,x+Math.sin(a)*(r+.015),base+h*.58,z+Math.cos(a)*(r+.015));slit.rotation.y=a;}
    if(roof){const m=mesh(new THREE.ConeGeometry(r+1,5.8,16),materials.slate,group,x,base+h+3.4,z);m.rotation.y=Math.PI/16;}
  }
  tower(-58,-50,heightAt(-58,-50),4,11,true);tower(58,-50,heightAt(58,-50),4,11,true);
  tower(-58,54,heightAt(-58,54),4,10,true);tower(58,54,heightAt(58,54),4,10,true);
  // South gatehouse: a real open passage, arch, raised portcullis and twin towers.
  tower(-6,53.5,heightAt(0,54),3.7,12,false);tower(6,53.5,heightAt(0,54),3.7,12,false);
  box(group,materials.castle,7.2,4.2,3.2,0,9.3,53.5,2.5);box(group,materials.stone,8,.35,3.5,0,11.45,53.5);
  for(let x=-3.3;x<=3.3;x+=1.65)box(group,materials.castle,1.05,1.1,3.5,x,12.1,53.5,2);
  const arch=mesh(new THREE.TorusGeometry(3.55,.48,7,24,Math.PI),materials.stone,group,0,4.0,51.82);arch.rotation.z=0;
  box(group,materials.stone,.95,4.1,.8,-3.55,2.05,51.82);box(group,materials.stone,.95,4.1,.8,3.55,2.05,51.82);
  for(let x=-2.8;x<=2.8;x+=.7)box(group,materials.iron,.09,2.4,.09,x,8.25,52.1);
  box(group,materials.iron,6.3,.1,.1,0,7.25,52.1);box(group,materials.iron,6.3,.1,.1,0,8.25,52.1);
  // Hinged oak gates stand open toward the road.
  const doorL=box(group,materials.wood,3.1,4.7,.26,-3.6,2.35,50.7,1.5);doorL.rotation.y=-.65;
  const doorR=box(group,materials.wood,3.1,4.7,.26,3.6,2.35,50.7,1.5);doorR.rotation.y=.65;
  mergePart(group);scene.add(group);
  createBanner(-6,12.8,50.3,0,.72);createBanner(6,12.8,50.3,0,.72);
}
const colorMaterialCache = new Map();
function cm(color) { if (!colorMaterialCache.has(color)) colorMaterialCache.set(color, flat(color)); return colorMaterialCache.get(color); }
function makeBuildingRoot(name,type,x,z,y,w,d,height,health,flammability) {
  const root=new THREE.Group();root.position.set(x,y,z);scene.add(root);
  const lower=new THREE.Group(),upper=new THREE.Group(),roof=new THREE.Group(),details=new THREE.Group(),ruin=new THREE.Group();
  root.add(lower,upper,roof,details,ruin);ruin.visible=false;
  const rec={id:buildings.length,name,type,root,lower,upper,roof,details,ruin,x,z,baseY:y,w,d,height,maxHealth:health,health,flammability,
    heat:0,fire:0,fuel:1,destroyed:false,collapse:0,fireAcc:0,smokeAcc:0,spreadAcc:random(0,1),anchors:[],mats:[],lastStage:0,atlasBase:type==='house'?0:4,atlasRoof:3};
  root.userData.building=rec;buildings.push(rec);return rec;
}
function combineBuilding(rec) {
  const parts=[[rec.lower,0],[rec.upper,1],[rec.roof,2],[rec.details,3]],geoms=[];
  const cellUV=(u,v,cell)=>{const col=cell%4,row=Math.floor(cell/4),fu=u-Math.floor(u),fv=v-Math.floor(v);return [(col*1024+14+fu*996)/4096,(row*1024+14+fv*996)/2048];};
  for(const [group,part] of parts)for(const m of group.children.filter(o=>o.isMesh)){
    const g=normalizeGeometry(m),count=g.attributes.position.count,uv=g.attributes.uv,oldColor=g.attributes.color,colors=new Float32Array(count*3),damagePart=new Float32Array(count);damagePart.fill(part);
    let cell=rec.atlasBase;const mi=rec.mats.indexOf(m.material);
    if(m.material===rec.detailMat)cell=5;else if(mi===1&&rec.type!=='church'&&rec.type!=='fort')cell=1;else if(mi===2)cell=rec.atlasRoof;else cell=rec.atlasBase;
    const bc=m.material.userData.baseColor||m.material.color||new THREE.Color(1,1,1);
    for(let i=0;i<count;i++){
      if(cell===5){uv.setXY(i,(1024+512)/4096,(1024+512)/2048);}else{const t=cellUV(uv.getX(i),uv.getY(i),cell);uv.setXY(i,t[0],t[1]);}
      const r=oldColor?oldColor.getX(i):1,gg=oldColor?oldColor.getY(i):1,bb=oldColor?oldColor.getZ(i):1;colors[i*3]=r*bc.r;colors[i*3+1]=gg*bc.g;colors[i*3+2]=bb*bc.b;
    }
    g.setAttribute('color',new THREE.BufferAttribute(colors,3));g.setAttribute('damagePart',new THREE.BufferAttribute(damagePart,1));geoms.push(g);
  }
  if(!geoms.length)return;
  const combined=mergeGeometries(geoms,false),count=combined.attributes.position.count,ids=new Float32Array(count),heights=new Float32Array(count),localY=new Float32Array(count);
  for(let i=0;i<count;i++){ids[i]=rec.id;heights[i]=rec.height;localY[i]=combined.attributes.position.getY(i);}
  combined.setAttribute('buildingId',new THREE.BufferAttribute(ids,1));combined.setAttribute('buildingHeight',new THREE.BufferAttribute(heights,1));combined.setAttribute('localY',new THREE.BufferAttribute(localY,1));
  rec.root.updateMatrixWorld(true);combined.applyMatrix4(rec.root.matrixWorld);rec.globalGeometry=combined;rec.globalCombined=true;
  for(const [g] of parts)g.visible=false;rec.mats=[rec.detailMat];
}
let townDataTexture,townDataArray,globalTownMesh;
function applyTownVertexShader(shader){
  Object.assign(shader.uniforms,{townData:{value:townDataTexture}});
  shader.vertexShader='attribute float damagePart;attribute float buildingId;attribute float buildingHeight;attribute float localY;uniform sampler2D townData;varying float vTownChar;varying float vTownFire;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`vec4 townSample=texture2D(townData,vec2((buildingId+.5)/64.0,.5));float c=townSample.g*1.2;vTownChar=townSample.r;vTownFire=townSample.b;vec3 transformed=vec3(position);float originY=position.y-localY;
    if(damagePart>1.5&&damagePart<2.5){transformed.y-=c*buildingHeight*.43;}
    else if(damagePart>.5&&damagePart<1.5){transformed.y=originY+localY*max(.03,1.0-c*1.25)-c*.8;}
    else if(damagePart>2.5){if(c>.42)transformed=vec3(0.0);}
    else{transformed.y=originY+localY*(1.0-c*.22);}
    if(c>1.05)transformed=vec3(0.0);`);
}
function buildGlobalTown(){
  const geoms=buildings.filter(b=>b.globalGeometry).map(b=>b.globalGeometry);townDataArray=new Uint8Array(64*4);townDataTexture=new THREE.DataTexture(townDataArray,64,1,THREE.RGBAFormat);townDataTexture.minFilter=townDataTexture.magFilter=THREE.NearestFilter;townDataTexture.needsUpdate=true;
  const mat=materials.atlas.clone();mat.onBeforeCompile=shader=>{applyTownVertexShader(shader);shader.fragmentShader='varying float vTownChar;varying float vTownFire;\n'+shader.fragmentShader;shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.058,.045),vTownChar*.82);');};mat.customProgramCacheKey=()=>'emberfall-global-town-2';
  globalTownMesh=mesh(mergeGeometries(geoms,false),mat,scene);globalTownMesh.castShadow=true;globalTownMesh.receiveShadow=true;globalTownMesh.frustumCulled=false;
  const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});depth.onBeforeCompile=applyTownVertexShader;depth.customProgramCacheKey=()=>'emberfall-global-town-depth-2';globalTownMesh.customDepthMaterial=depth;
}
function finishBuilding(rec, anchors) {
  rec.anchors=anchors;if(rec.type!=='stall')combineBuilding(rec);
  rec.root.updateMatrixWorld(true);
  const sm=new THREE.MeshBasicMaterial({map:textures['scorch.png'],transparent:true,opacity:0,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
  const scorch=mesh(new THREE.PlaneGeometry(1,1),sm,scene,rec.x,rec.baseY+.18,rec.z);scorch.visible=false;scorch.rotation.x=-Math.PI/2;scorch.scale.set(Math.max(rec.w,rec.d)*1.45,Math.max(rec.w,rec.d)*1.45,1);rec.scorch=scorch;
  rec.root.traverse(o=>{if(o.isMesh){o.receiveShadow=true;}});
  return rec;
}
function cloneBuildingMat(rec, mat) { const m=mat.clone();m.userData.baseColor=m.color.clone();rec.mats.push(m);if(mat===materials.detail)rec.detailMat=m;return m; }
function addRuin(rec,w,d) {
  const g=rec.ruin;
  for(let i=0;i<10;i++){const m=mesh(new THREE.DodecahedronGeometry(random(.25,.7),0),cm(pick([0x292622,0x3b342c,0x4a4035])),g,random(-w*.45,w*.45),random(.1,.5),random(-d*.45,d*.45));m.scale.y=.55;m.rotation.set(random(0,3),random(0,3),random(0,3));}
  for(let i=0;i<7;i++){const a=new V3(random(-w*.45,w*.45),random(.15,.6),random(-d*.4,d*.4));const b=a.clone().add(new V3(random(-2,2),random(.2,1.3),random(-2,2)));beam(g,cm(0x211a16),a,b,random(.12,.25));}
  mergePart(g,true,rec.detailMat||rec.mats[rec.mats.length-1]);
}
function createHouse(spec,index) {
  const [x,z,w,d,rot=0,tint=0xe0cfaa]=spec,y=heightAt(x,z),h1=2.35,h2=random(2.65,3.25),eave=h1+h2,rise=random(2.7,3.65),height=eave+rise;
  const rec=makeBuildingRoot(`House ${String(index+1).padStart(2,'0')}`,'house',x,z,y,w,d,height,105+w*d*.32,1);
  rec.root.rotation.y=rot;
  const stone=cloneBuildingMat(rec,materials.stone),plaster=cloneBuildingMat(rec,materials.plaster),roofMat=cloneBuildingMat(rec,index%4===0?materials.slate:materials.roof),detail=cloneBuildingMat(rec,materials.detail);rec.atlasRoof=index%4===0?3:2;
  plaster.color.multiply(new THREE.Color(tint));plaster.userData.baseColor.copy(plaster.color);
  if(index%4!==0)roofMat.color.offsetHSL(random(-.025,.025),random(-.05,.05),random(-.06,.05));roofMat.userData.baseColor.copy(roofMat.color);
  box(rec.lower,stone,w,h1,d,0,h1/2,0,2.2);
  // Chimneys stay standing among the ruins and make a useful scale cue.
  const chimney=box(rec.lower,stone,.85,rise+2.1,.85,w*.25,eave+rise*.45,0,1.5);box(rec.lower,stone,1.05,.25,1.05,w*.25,eave+rise*1.45,0);
  box(rec.upper,plaster,w+.32,h2,d+.32,0,h1+h2/2,0,2.7);
  mesh(gablesGeometry(w+.28,d+.28,eave,rise),plaster,rec.upper);
  mesh(roofGeometry(w,d,eave,rise),roofMat,rec.roof);
  const timber=cm(0x38291f),timberLight=cm(0x513829),glass=cm(0x6c624a),shutter=cm(pick([0x394d42,0x57332c,0x3f4c56,0x6a5735])),iron=cm(0x272929);
  const W=(w+.32)/2,D=(d+.32)/2;
  // Structural posts, rails and curved-looking diagonal half-timber braces on all four facades.
  for(const zSide of [-D-.025,D+.025]){
    for(const xx of [-W,0,W])box(rec.details,timber,.17,h2+.12,.18,xx,h1+h2/2,zSide);
    for(const yy of [h1+.06,eave-.06])box(rec.details,timber,w+.48,.18,.18,0,yy,zSide);
    for(const s of [-1,1]){beam(rec.details,timber,new V3(s*.15,h1+.18,zSide),new V3(s*(W-.15),eave-.2,zSide),.14);}
    beam(rec.details,timber,new V3(-W,eave,zSide),new V3(0,eave+rise,zSide),.16);beam(rec.details,timber,new V3(W,eave,zSide),new V3(0,eave+rise,zSide),.16);
    box(rec.details,timber,w+.8,.16,.18,0,eave-.12,zSide+Math.sign(zSide)*.28);
  }
  for(const xSide of [-W-.025,W+.025]){
    for(const zz of [-D,0,D])box(rec.details,timber,.18,h2+.12,.17,xSide,h1+h2/2,zz);
    for(const yy of [h1+.06,eave-.06])box(rec.details,timber,.18,.18,d+.48,xSide,yy,0);
    beam(rec.details,timber,new V3(xSide,h1+.15,-D+.15),new V3(xSide,eave-.2,-.1),.13);beam(rec.details,timber,new V3(xSide,h1+.15,D-.15),new V3(xSide,eave-.2,.1),.13);
  }
  function windowAt(xx,yy,zz,side=0,small=false){
    const ww=small?.58:.82,hh=small?.72:1.05;
    const pane=box(rec.details,glass,ww,hh,.075,xx,yy,zz);pane.rotation.y=side;
    const horiz=side===0;
    const add=(w,h,d,x,y,z)=>box(rec.details,timberLight,w,h,d,x,y,z);
    if(horiz){
      add(ww+.16,.1,.11,xx,yy+hh/2,zz);add(ww+.16,.1,.11,xx,yy-hh/2,zz);add(.09,hh,.11,xx-ww/2,yy,zz);add(.09,hh,.11,xx+ww/2,yy,zz);add(.055,hh,.1,xx,yy,zz);add(ww,.055,.1,xx,yy,zz);
      for(const s of [-1,1]){const sh=add(ww*.42,hh,.09,xx+s*(ww*.77),yy,zz);sh.rotation.y=s*.12;}
    } else {
      const p1=add(.11,.1,ww+.16,xx,yy+hh/2,zz),p2=add(.11,.1,ww+.16,xx,yy-hh/2,zz);add(.11,hh,.09,xx,yy,zz-ww/2);add(.11,hh,.09,xx,yy,zz+ww/2);add(.1,hh,.055,xx,yy,zz);add(.1,.055,ww,xx,yy,zz);
    }
  }
  for(const zSide of [-D-.09,D+.09]){const count=w>7?3:2;for(let i=0;i<count;i++){const xx=(i-(count-1)/2)*(w/(count+ .4));windowAt(xx,h1+h2*.55,zSide,0);}}
  for(const xSide of [-W-.09,W+.09])windowAt(xSide,h1+h2*.56,0,Math.PI/2,true);
  // Oak door, forged straps, stone threshold and a hanging sign on some shops.
  box(rec.details,cm(0x4b3020),1.15,2.02,.18,0,1.01,D+.12);for(const yy of [.55,1.45])box(rec.details,iron,1.02,.08,.04,0,yy,D+.23);
  box(rec.details,cm(0x80705a),1.55,.18,.65,0,.09,D+.45);mesh(new THREE.SphereGeometry(.055,6,4),materials.gold,rec.details,.36,1.02,D+.25);
  if(index%4===1){beam(rec.details,iron,new V3(W-.4,2.55,D+.1),new V3(W-.4,2.55,D+1.05),.06);box(rec.details,shutter,.72,.62,.09,W-.4,2.12,D+1.02);}
  mergePart(rec.lower);mergePart(rec.upper);mergePart(rec.roof);mergePart(rec.details,true,detail);
  addRuin(rec,w,d);
  return finishBuilding(rec,[new V3(0,eave+rise*.75,0),new V3(-w*.28,eave+.4,d*.2),new V3(w*.28,eave+.3,-d*.2),new V3(0,h1+.5,0)]);
}
function buildHouses() {
  const specs=[
    [-45,6,7,6,.05,0xd6c39f],[-44,20,8,6,-.05,0xe0d0b5],[-43,35,7,7,.08,0xc8b899],[-30,35,8,6,0,0xe1c9a7],
    [-16,37,7,6,.04,0xd5c7ac],[10,43,8,6,0,0xe4d1b0],[25,45,7,6,-.05,0xcbbda2],[43,44,8,6,.03,0xdac6a3],
    [48,26,6,7,.03,0xd7c5a7],[48,8,7,7,-.04,0xe0ceb0],[46,-8,7,6,.04,0xcbb99a],[34,-8,8,6,0,0xe3d2b6],
    [18,-9,7,6,.04,0xd5c39f],[3,-21,8,7,-.03,0xdfd0b7],[-13,-19,7,6,.06,0xcab99c],[-27,5,7,6,.03,0xe0c6a2],
    [-26,22,7,6,-.06,0xd9caaf],[-11,27,7,6,0,0xd0bd9d],[7,27,7,6,.02,0xe4d2b2],[13,25,6,6,-.04,0xd2c3a9],
    [12,-43,7,6,0,0xd8c8aa],[-2,-42,7,6,.04,0xe0d0b3],[-10,-42,6,6,-.04,0xcab99c],[-33,47,7,5,0,0xd8c7a8]
  ];
  specs.forEach((s,i)=>createHouse(s,i));
}
function createChurch() {
  const x=29,z=22,y=heightAt(x,z),rec=makeBuildingRoot('St. Anselm’s Church','church',x,z,y,15,25,27,350,.58);church=rec;
  const stone=cloneBuildingMat(rec,materials.castle),upperStone=cloneBuildingMat(rec,materials.castle),slate=cloneBuildingMat(rec,materials.slate),detail=cloneBuildingMat(rec,materials.detail);
  upperStone.side=THREE.DoubleSide;
  box(rec.lower,stone,10,8.5,20,0,4.25,0,2.6);
  // The bell tower and its open belfry are a separate destructible upper structure.
  box(rec.upper,upperStone,5.4,18,5.4,0,9,7.3,2.4);
  for(const xx of [-1.35,1.35])for(const zz of [6.0,8.6])box(rec.upper,upperStone,.65,3,.65,xx,18.2,zz,1.5);
  mesh(roofGeometry(10,20,8.5,5.6,.55),slate,rec.roof);
  const spire=mesh(new THREE.ConeGeometry(4.15,8.5,8),slate,rec.roof,0,22.9,7.3);spire.rotation.y=Math.PI/8;
  const glass=cm(0x445e68),gold=cm(0x9a865c),dark=cm(0x252724),stoneTrim=cm(0x8f8a7b);
  // Lancet windows, stone mullions and substantial buttresses along the nave.
  for(const side of [-1,1])for(const zz of [-6.6,-1.6,3.3]){
    archMesh(rec.details,glass,1.35,3.25,side*5.04,2.6,zz,side*Math.PI/2);
    const sill=box(rec.details,stoneTrim,.28,.22,1.65,side*5.12,2.55,zz);sill.rotation.y=0;
    box(rec.details,stoneTrim,1.0,5.8,1.25,side*5.4,2.9,zz+2.15);
    const cap=box(rec.details,stoneTrim,1.25,.35,1.45,side*5.4,5.85,zz+2.15);cap.rotation.z=side*.15;
  }
  archMesh(rec.details,dark,2.7,4.5,0,0,10.04,0);
  archMesh(rec.details,glass,1.35,3.1,0,7.0,10.05,0);
  for(const xx of [-1.65,1.65])archMesh(rec.details,dark,.9,2.25,xx,15.6,10.05,0);
  const rose=mesh(new THREE.CircleGeometry(1.35,24),cm(0x7e6848),rec.details,0,12.25,10.07);
  const ring=mesh(new THREE.TorusGeometry(1.4,.18,7,28),stoneTrim,rec.details,0,12.25,10.12);
  for(let i=0;i<8;i++){const a=i/8*Math.PI*2;beam(rec.details,gold,new V3(0,12.25,10.15),new V3(Math.cos(a)*1.25,12.25+Math.sin(a)*1.25,10.15),.07);}
  beam(rec.details,gold,new V3(0,26.5,7.3),new V3(0,29.0,7.3),.14);beam(rec.details,gold,new V3(-.75,28.25,7.3),new V3(.75,28.25,7.3),.14);
  for(const side of [-1,1])box(rec.details,stoneTrim,.35,8.6,.35,side*4.85,4.3,10.0);
  mergePart(rec.lower);mergePart(rec.upper);mergePart(rec.roof);mergePart(rec.details,true,detail);addRuin(rec,12,21);
  finishBuilding(rec,[new V3(0,12,0),new V3(0,18,7.3),new V3(-3,9,-5),new V3(3,9,4)]);
  addWorldLabel(rec,'ST. ANSELM’S',28);
}
function createPalace() {
  const x=33,z=-30,y=heightAt(x,z),rec=makeBuildingRoot('The Sun Palace','palace',x,z,y,29,27,23,450,.34);palace=rec;
  const stone=cloneBuildingMat(rec,materials.castle),plaster=cloneBuildingMat(rec,materials.plaster),slate=cloneBuildingMat(rec,materials.slate),detail=cloneBuildingMat(rec,materials.detail);
  plaster.color.set(0xd9c49d);plaster.userData.baseColor.copy(plaster.color);
  box(rec.lower,stone,30,1.2,27,0,.6,0,2.4);
  box(rec.lower,stone,24,4.2,16,0,3.3,0,2.6);
  box(rec.upper,plaster,22.8,4.1,15.2,0,7.35,0,2.7);
  mesh(gablesGeometry(22.8,15.2,9.4,5.2),plaster,rec.upper);
  mesh(roofGeometry(23,15.4,9.4,5.2,.55),slate,rec.roof);
  const towerPositions=[[-11,-7],[11,-7],[-11,7],[11,7]];
  for(const [tx,tz] of towerPositions){
    cyl(rec.upper,stone,3.05,3.25,14.2,16,tx,8.1,tz);
    const roof=mesh(new THREE.ConeGeometry(3.85,5.4,16),slate,rec.roof,tx,17.85,tz);roof.rotation.y=Math.PI/16;
    for(let k=0;k<4;k++){const a=k/4*Math.PI*2;box(rec.details,cm(0x807762),.35,.5,.35,tx+Math.sin(a)*3.05,15.2,tz+Math.cos(a)*3.05);}
  }
  const glass=cm(0x514f46),trim=cm(0xa49577),door=cm(0x39291e),gold=cm(0xb59755);
  // Symmetric Renaissance-Gothic facade, arched windows and a columned entrance.
  {
    for(const side of [-1,1])for(const yy of [3.0,7.2])for(const xx of [-8,-4,0,4,8]){
      if(side===1&&yy===3&&xx===0)continue;
      archMesh(rec.details,glass,1.15,2.05,xx,yy-.8,side*7.63,side===1?0:Math.PI);
      box(rec.details,trim,1.42,.16,.18,xx,yy-.83,side*7.69);
      box(rec.details,trim,.09,1.7,.12,xx,yy+.03,side*7.72);
    }
  }
  archMesh(rec.details,door,2.9,4.3,0,1.2,8.06);
  for(const xx of [-2.1,2.1]){cyl(rec.details,trim,.28,.34,4.6,10,xx,3.5,8.6);box(rec.details,trim,.85,.3,.85,xx,5.85,8.6);}
  box(rec.details,trim,6.2,.45,2.1,0,6.1,8.45);
  for(let i=0;i<5;i++)box(rec.lower,stone,8-i*.55,.24,1.25,0,.12+i*.24,13.0-i*.95,1.8);
  // Roof dormers, finials and gilded ridge ornaments.
  for(const xx of [-7,0,7]){box(rec.details,trim,.18,1.5,.18,xx,15.0,0);mesh(new THREE.SphereGeometry(.22,8,5),gold,rec.details,xx,15.8,0);}
  for(const xx of [-9,-6,-3,0,3,6,9])box(rec.details,trim,.24,.55,.35,xx,1.45,13.1);
  mergePart(rec.lower);mergePart(rec.upper);mergePart(rec.roof);mergePart(rec.details,true,detail);addRuin(rec,25,20);
  finishBuilding(rec,[new V3(0,13,0),new V3(-11,16,-7),new V3(11,16,7),new V3(0,6,7),new V3(-8,10,0)]);
  createBanner(x-5.5,9.2,z+8.25,0,.8);createBanner(x+5.5,9.2,z+8.25,0,.8);
  addWorldLabel(rec,'SUN PALACE',24);
}
function createFort() {
  const x=-36,z=-32,y=heightAt(x,z),rec=makeBuildingRoot('The High Fort','fort',x,z,y,29,27,23,550,.17);fort=rec;
  const stone=cloneBuildingMat(rec,materials.castle),upperStone=cloneBuildingMat(rec,materials.castle),slate=cloneBuildingMat(rec,materials.slate),detail=cloneBuildingMat(rec,materials.detail);
  box(rec.lower,stone,28,1,25,0,.5,0,2.5);
  box(rec.lower,stone,17,9.5,15,0,5.75,0,2.5);
  mesh(roofGeometry(17,15,10.5,4.2,.35),slate,rec.roof);
  const towers=[[-10,-9],[10,-9],[-10,9],[10,9]];
  towers.forEach(([tx,tz],idx)=>{
    cyl(rec.upper,upperStone,3.25,3.5,14,16,tx,8,tz);
    cyl(rec.upper,upperStone,3.48,3.48,.42,16,tx,15.0,tz);
    for(let k=0;k<10;k++){const a=k/10*Math.PI*2;const m=box(rec.upper,upperStone,1.0,1.15,.85,tx+Math.sin(a)*3.05,15.55,tz+Math.cos(a)*3.05,2);m.rotation.y=a;}
    for(let k=0;k<3;k++){const a=(k/3)*Math.PI*2;const slit=box(rec.details,cm(0x202626),.3,1.6,.08,tx+Math.sin(a)*3.27,9.2,tz+Math.cos(a)*3.27);slit.rotation.y=a;}
    if(idx!==1){const r=mesh(new THREE.ConeGeometry(3.9,5.8,16),slate,rec.roof,tx,18.55,tz);r.rotation.y=Math.PI/16;}
  });
  // Keep battlements and a deep gate facing the lower town.
  for(let xx=-8;xx<=8;xx+=2)box(rec.upper,upperStone,1.15,1.15,1.1,xx,11.1,7.15,2);
  for(let zz=-6;zz<=6;zz+=2)for(const side of [-1,1])box(rec.upper,upperStone,1.1,1.15,1.15,side*8.1,11.1,zz,2);
  archMesh(rec.details,cm(0x252724),2.8,4.6,0,1.0,7.54);
  for(const side of [-1,1])for(const zz of [-4,1,5])archMesh(rec.details,cm(0x343b3a),.85,1.85,side*8.53,5.2,zz,side*Math.PI/2);
  for(const xx of [-5,0,5])archMesh(rec.details,cm(0x343b3a),.95,2.1,xx,5.3,-7.54,Math.PI);
  // Heavy braced oak gates and a winch chain.
  for(const xx of [-1.0,0,1.0])box(rec.details,cm(0x39291e),.82,3.7,.16,xx,2.85,7.66);
  for(const yy of [1.8,3.6])box(rec.details,cm(0x272929),3.0,.12,.12,0,yy,7.77);
  mergePart(rec.lower);mergePart(rec.upper);mergePart(rec.roof);mergePart(rec.details,true,detail);addRuin(rec,24,22);
  finishBuilding(rec,[new V3(0,13,0),new V3(-10,16,-9),new V3(10,16,9),new V3(10,15,-9),new V3(0,7,7)]);
  const towerTop=y+15.35;
  landingPerch={position:new V3(x+10,towerTop+2.7,z-9),towerTop,building:fort};
  createBanner(x-6,10.8,z+7.8,0,.85);createBanner(x+6,10.8,z+7.8,0,.85);
  addWorldLabel(rec,'HIGH FORT',25);
}
function addWorldLabel(rec,title,height) {
  const el=document.createElement('div');el.className='worldLabel';el.innerHTML=`<div class="name">${title}</div><div class="status">INTACT · 100%</div>`;$('labels').appendChild(el);
  worldLabels.push({rec,el,height,status:el.querySelector('.status')});
}
const gltfLambertCache=new Map();
function toSceneMaterial(mat){
  if(!mat||mat.isMeshLambertMaterial)return mat;if(Array.isArray(mat))return mat.map(toSceneMaterial);if(gltfLambertCache.has(mat.uuid))return gltfLambertCache.get(mat.uuid);
  const m=new THREE.MeshLambertMaterial({color:mat.color?mat.color.clone():new THREE.Color(0xffffff),map:mat.map||null,side:mat.side,transparent:mat.transparent,opacity:mat.opacity,alphaTest:mat.alphaTest||0,vertexColors:mat.vertexColors||false});if(mat.emissive)m.emissive.copy(mat.emissive);m.userData.baseColor=m.color.clone();gltfLambertCache.set(mat.uuid,m);return m;
}
function mergeDeep(group,cast=false){
  group.updateMatrixWorld(true);const inv=group.matrixWorld.clone().invert(),buckets=new Map();
  group.traverse(o=>{if(!o.isMesh)return;const mat=Array.isArray(o.material)?o.material[0]:o.material,key=`${mat.map?.name||mat.map?.source?.data?.src||'plain'}-${mat.color?.getHexString()||'fff'}`;if(!buckets.has(key))buckets.set(key,{mat,geoms:[]});const matrix=inv.clone().multiply(o.matrixWorld);buckets.get(key).geoms.push(normalizeGeometry(o,matrix));});
  group.clear();for(const {mat,geoms} of buckets.values()){const m=mesh(mergeGeometries(geoms,false),mat,group);m.castShadow=cast;m.receiveShadow=true;}
}
let bannerSystem,globalScorch;
function buildGlobalBanners(){
  const poleBatch=new THREE.Group();scene.add(poleBatch);const source=banners[0]?.mesh;if(!source)return;
  for(const b of banners){const group=b.mesh.parent;for(const child of [...group.children])if(child!==b.mesh)poleBatch.attach(child);}
  mergeDeep(poleBatch,false);
  const g=source.geometry.clone(),mat=source.material.clone(),phases=new Float32Array(banners.length),inst=new THREE.InstancedMesh(g,mat,banners.length);const time={value:0};
  banners.forEach((b,i)=>{b.mesh.updateWorldMatrix(true,false);inst.setMatrixAt(i,b.mesh.matrixWorld);phases[i]=b.phase;b.mesh.visible=false;});g.setAttribute('instancePhase',new THREE.InstancedBufferAttribute(phases,1));
  mat.onBeforeCompile=shader=>{shader.uniforms.time=time;shader.vertexShader='attribute float instancePhase;uniform float time;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`vec3 transformed=vec3(position);float hang=clamp(-position.y/3.7,0.0,1.0);transformed.x+=sin(time*1.7+instancePhase+position.y)*.045*hang;transformed.z+=sin(time*2.4+instancePhase+position.y*1.8+position.x*.7)*.19*hang;`);};mat.customProgramCacheKey=()=>'emberfall-banner-wind-1';inst.castShadow=false;inst.receiveShadow=true;inst.frustumCulled=false;scene.add(inst);bannerSystem={inst,time};
}
function buildGlobalScorch(){
  const first=buildings[0].scorch,g=new THREE.PlaneGeometry(1,1);g.rotateX(-Math.PI/2);const op=new Float32Array(buildings.length),mat=new THREE.MeshBasicMaterial({map:textures['scorch.png'],transparent:true,depthWrite:false,alphaTest:.005});
  mat.onBeforeCompile=shader=>{shader.vertexShader='attribute float instanceOpacity;varying float vInstanceOpacity;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvInstanceOpacity=instanceOpacity;');shader.fragmentShader='varying float vInstanceOpacity;\n'+shader.fragmentShader;shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.a*=vInstanceOpacity;');};mat.customProgramCacheKey=()=>'emberfall-scorch-instances-1';
  const inst=new THREE.InstancedMesh(g,mat,buildings.length);buildings.forEach((b,i)=>{b.scorch.updateMatrix();inst.setMatrixAt(i,b.scorch.matrix);b.scorchIndex=i;b.scorch.visible=false;});g.setAttribute('instanceOpacity',new THREE.InstancedBufferAttribute(op,1).setUsage(THREE.DynamicDrawUsage));inst.frustumCulled=false;inst.renderOrder=2;scene.add(inst);globalScorch={inst,op};
}
function spawnModel(key,x,y,z,scale=1,yaw=0,parent=scene) {
  const obj=models[key].scene.clone(true);obj.position.set(x,y,z);obj.scale.setScalar(scale);obj.rotation.y=yaw;
  obj.traverse(o=>{if(o.isMesh){o.material=toSceneMaterial(o.material);o.castShadow=true;o.receiveShadow=true;}});parent.add(obj);return obj;
}
function buildMarket() {
  market={position:new V3(-5,0,8)};const staticProps=new THREE.Group();scene.add(staticProps);
  spawnModel('fountain',-5,.14,8,2.7,0,staticProps);
  const water=cyl(scene,materials.water,2.15,2.15,.07,40,-5,1.03,8);water.receiveShadow=true;
  const column=cyl(scene,materials.stone,.32,.45,2.4,12,-5,2.0,8);const finial=mesh(new THREE.SphereGeometry(.38,12,8),materials.gold,scene,-5,3.35,8);
  const stallPositions=[[-15,0,Math.PI],[-5,0,Math.PI],[5,0,Math.PI],[-15,16,0],[-5,16,0],[5,16,0]];
  stallPositions.forEach(([x,z,yaw],i)=>{
    const y=heightAt(x,z),rec=makeBuildingRoot(`Market stall ${i+1}`,'stall',x,z,y,2.8,2.8,3.4,34,1.45);rec.root.rotation.y=yaw;
    const detail=cloneBuildingMat(rec,materials.detail);
    const obj=spawnModel(i%2?'stallGreen':'stallRed',0,0,0,2.7,0,rec.upper);
    obj.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.userData.baseColor=o.material.color.clone();rec.mats.push(o.material);}});
    addRuin(rec,2.8,2.8);finishBuilding(rec,[new V3(0,2.8,0),new V3(.6,1.5,.4)]);
  });
  spawnModel('cart',-17,.15,10,2.5,.3,staticProps);spawnModel('cart',8,.15,-7,2.5,-.6,staticProps);
  const lamps=[[-18,-2],[8,-2],[-18,18],[8,18],[-3,32],[3,32],[16,8]];
  lamps.forEach(([x,z])=>spawnModel('lantern',x,heightAt(x,z)+.12,z,2.0,0,staticProps));mergeDeep(staticProps,false);
  // Market crates, barrels and sacks are merged into one static draw group.
  const props=new THREE.Group();
  for(let i=0;i<17;i++){const x=random(-17,7),z=pick([random(-2,1),random(15,18)]);if(i%3===0)cyl(props,cm(0x67492e),.32,.36,.75,10,x,.5,z);else box(props,cm(0x755437),random(.45,.8),random(.45,.75),random(.45,.8),x,.45,z,1);}
  mergePart(props,true,materials.detail);scene.add(props);
}
function taperedTubeGeometry(points,radii,segments=16,sides=8) {
  const curve=new THREE.CatmullRomCurve3(points),g=new THREE.TubeGeometry(curve,segments,1,sides,false),p=g.attributes.position;
  for(let i=0;i<=segments;i++){
    const t=i/segments,c=curve.getPointAt(t),r=t*(radii.length-1),a=Math.floor(r),b=Math.min(radii.length-1,a+1),radius=lerp(radii[a],radii[b],r-a);
    for(let j=0;j<=sides;j++){const k=i*(sides+1)+j;tmpV.set(p.getX(k),p.getY(k),p.getZ(k)).sub(c).multiplyScalar(radius).add(c);p.setXYZ(k,tmpV.x,tmpV.y,tmpV.z);}
  }
  g.computeVertexNormals();return g;
}
function composeBone(matrix,a,b,radius=1) {
  tmpV.copy(b).sub(a);const len=Math.max(.0001,tmpV.length());tmpV.multiplyScalar(1/len);
  tmpQ.setFromUnitVectors(UP,tmpV);tmpV2.copy(a).add(b).multiplyScalar(.5);tmpV3.set(radius,len,radius);matrix.compose(tmpV2,tmpQ,tmpV3);return matrix;
}
function buildDragon() {
  const root=new THREE.Group();scene.add(root);
  const d={root,pos:root.position,yaw:0,pitch:0,roll:0,speed:22,state:'flapping',breathingFire:false,fireRequested:false,fireHeat:100,health:100,hits:0,sinceHit:0,
    flapPhase:0,fold:0,sweep:0,legExtend:0,headAim:new V3(0,0,-1),autoTarget:null,targetBuilding:null,attackTimer:0,stateTimer:0,hover:false,landing:null,invulnerable:0};
  dragon=d;
  const shadowMat=new THREE.MeshBasicMaterial({map:textures['glow.png'],color:0x000000,transparent:true,opacity:.2,depthWrite:false});d.blobShadow=mesh(new THREE.PlaneGeometry(1,1),shadowMat,scene);d.blobShadow.rotation.x=-Math.PI/2;d.blobShadow.renderOrder=1;
  const nodes=[
    [16,.03,.035,0],[14,.12,.10,.02],[12,.21,.18,.04],[10,.33,.27,.06],[8,.48,.38,.05],[6.2,.72,.57,.02],[4.7,1.02,.82,0],
    [3.2,1.52,1.20,0],[1.5,2.0,1.62,0],[-.3,2.18,1.8,0],[-1.9,1.87,1.58,.05],[-3.2,1.18,1.12,.28],[-4.5,.88,.92,.55],[-5.8,.71,.76,.9],[-7,.62,.65,1.16],[-8,.69,.63,1.22]
  ].map(([z,rx,ry,y])=>({z,rx,ry,y,cx:0,cy:y}));
  d.nodes=nodes;
  const rings=nodes.length,sides=20,pos=new Float32Array(rings*sides*3),uv=new Float32Array(rings*sides*2),indices=[];
  for(let i=0;i<rings;i++)for(let j=0;j<sides;j++){const k=i*sides+j;uv[k*2]=j/sides;uv[k*2+1]=i/(rings-1);if(i<rings-1){const a=k,b=i*sides+(j+1)%sides,c=(i+1)*sides+j,e=(i+1)*sides+(j+1)%sides;indices.push(a,c,b,b,c,e);}}
  const bodyGeo=new THREE.BufferGeometry();bodyGeo.setAttribute('position',new THREE.BufferAttribute(pos,3).setUsage(THREE.DynamicDrawUsage));bodyGeo.setAttribute('uv',new THREE.BufferAttribute(uv,2));bodyGeo.setIndex(indices);
  const body=mesh(bodyGeo,materials.dragon,root);body.castShadow=true;body.receiveShadow=true;body.frustumCulled=false;d.body=body;
  // Raised, overlapping scutes catch highlights above the procedural scale normal map.
  const scaleData=[];for(let i=3;i<15;i++)for(let j=0;j<9;j++){const a=j/9*Math.PI*2+(i%2)*.22;scaleData.push({i,a,size:random(.12,.23)});}
  const scales=new THREE.InstancedMesh(new THREE.OctahedronGeometry(1,0),materials.dragonDark,scaleData.length);scales.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scales.castShadow=true;scales.frustumCulled=false;root.add(scales);d.scales=scales;d.scaleData=scaleData;
  scaleData.forEach((s,i)=>scales.setColorAt(i,new THREE.Color().setHSL(random(.005,.035),random(.28,.48),random(.18,.3))));
  const bellyData=[];for(let i=4;i<15;i++)bellyData.push(i);
  const belly=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,8),materials.belly,bellyData.length);belly.instanceMatrix.setUsage(THREE.DynamicDrawUsage);belly.frustumCulled=false;root.add(belly);d.belly=belly;d.bellyData=bellyData;
  const spineData=[];for(let i=1;i<15;i++)spineData.push({i,h:lerp(.22,1.28,Math.sin((i/15)*Math.PI)),w:lerp(.1,.32,Math.sin((i/15)*Math.PI))});
  const spines=new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,6),materials.horn,spineData.length);spines.instanceMatrix.setUsage(THREE.DynamicDrawUsage);spines.castShadow=true;spines.frustumCulled=false;root.add(spines);d.spines=spines;d.spineData=spineData;
  buildHead(d);buildWings(d);buildLegs(d);buildBreath(d);
  updateDragonGeometry(0);
}
function buildHead(d) {
  const head=new THREE.Group();d.root.add(head);d.head=head;
  const skin=new THREE.Group(),horns=new THREE.Group(),eyes=new THREE.Group(),jaw=new THREE.Group();head.add(skin,horns,eyes,jaw);
  const skull=mesh(new THREE.SphereGeometry(1,20,14),materials.dragon,skin,0,.02,-.45);skull.scale.set(.92,.73,1.28);
  const snout=mesh(new THREE.SphereGeometry(1,18,12),materials.dragon,skin,0,-.18,-1.63);snout.scale.set(.72,.42,1.18);
  const nose=mesh(new THREE.SphereGeometry(1,14,10),materials.dragonDark,skin,0,-.12,-2.35);nose.scale.set(.68,.35,.52);
  for(const s of [-1,1]){
    const cheek=mesh(new THREE.SphereGeometry(1,12,8),materials.dragonDark,skin,s*.72,-.12,-.35);cheek.scale.set(.43,.52,.72);
    beam(skin,materials.dragonDark,new V3(s*.42,.52,-.2),new V3(s*.82,.34,-1.35),.22);
    const eye=mesh(new THREE.SphereGeometry(.145,12,8),materials.eye,eyes,s*.74,.29,-1.06);eye.scale.set(1,.8,1.2);
    const pupil=box(eyes,materials.dark,.035,.19,.045,s*.865,.3,-1.11);pupil.rotation.z=s*.15;
    const nostril=mesh(new THREE.SphereGeometry(.09,8,5),materials.dark,eyes,s*.38,.03,-2.75);nostril.scale.set(1,.45,.7);
    horns.add(mesh(taperedTubeGeometry([new V3(s*.53,.5,.1),new V3(s*.82,1.0,.65),new V3(s*.8,1.52,1.45),new V3(s*.6,1.68,2.05)],[.28,.23,.11,.005],18,9),materials.horn));
    horns.add(mesh(taperedTubeGeometry([new V3(s*.68,-.05,.15),new V3(s*1.15,.0,.7),new V3(s*1.3,.12,1.2)],[.18,.12,.005],10,7),materials.horn));
    for(let i=0;i<6;i++){const tooth=mesh(new THREE.ConeGeometry(.07,.28,6),materials.horn,horns,s*(.47-i*.025),-.48,-1.0-i*.28);tooth.rotation.z=Math.PI;}
    // Chin and jaw teeth move with the lower jaw rather than floating in the fire.
    for(let i=0;i<4;i++){const tooth=mesh(new THREE.ConeGeometry(.055,.21,6),materials.horn,jaw,s*(.42-i*.02),-.02,-1.05-i*.3);}
  }
  const mouth=mesh(new THREE.SphereGeometry(1,12,8),materials.mouth,skin,0,-.35,-1.6);mouth.scale.set(.58,.18,1.05);d.mouthInterior=mouth;
  const jawSkin=mesh(new THREE.SphereGeometry(1,16,10),materials.dragonDark,jaw,0,-.22,-1.35);jawSkin.scale.set(.61,.22,1.25);
  jaw.position.set(0,-.27,-.45); // geometry above is expressed relative to the jaw pivot
  // Re-express jaw children around the pivot for a clean hinge.
  for(const c of jaw.children)c.position.z+=.45;
  mergePart(skin);mergePart(horns);mergePart(eyes);mergePart(jaw);
  skin.traverse(o=>{if(o.isMesh)o.castShadow=true;});horns.traverse(o=>{if(o.isMesh)o.castShadow=true;});
  d.jaw=jaw;
  const light=new THREE.PointLight(0xff641c,0,30,2);light.position.set(0,-.2,-2.8);head.add(light);d.mouthLight=light;
}
function makeWingSide(d,s) {
  const rest=[new V3(s*1.45,.75,-1.4),new V3(s*4.4,1.05,-.7),new V3(s*8,.7,-1.8),new V3(s*14,.2,-.2),
    new V3(s*10,.15,3.2),new V3(s*6.8,.05,4.8),new V3(s*3.7,-.1,4.5),new V3(s*1.25,-.15,3.1)];
  const outline=[],refs=[];
  function addPoint(p,ref){outline.push(new THREE.Vector2(p.x,p.z));refs.push(ref);}
  // Leading edge, then four genuinely scalloped trailing membrane panels.
  [0,1,2,3].forEach(i=>addPoint(rest[i],i));
  const pairs=[[3,4,2],[4,5,2],[5,6,1],[6,7,0]];
  for(const [a,b,anchor] of pairs){
    for(let k=1;k<=4;k++){const t=k/5,mid=rest[a].clone().lerp(rest[b],t),pull=rest[anchor].clone().sub(mid).multiplyScalar(Math.sin(t*Math.PI)*.24);mid.add(pull);outline.push(new THREE.Vector2(mid.x,mid.z));refs.push({a,b,t,pull:Math.sin(t*Math.PI)*.24,anchor});}
    addPoint(rest[b],b);
  }
  const triangles=THREE.ShapeUtils.triangulateShape(outline,[]),verts=[];
  for(const tri of triangles){
    const n=3;
    for(let i=0;i<n;i++)for(let j=0;j<n-i;j++){
      const wa=i/n,wb=j/n,wc=1-wa-wb;
      const ids=[[tri[0],tri[1],tri[2]],[tri[1],tri[2],tri[0]],[tri[2],tri[0],tri[1]]];
      // Three clockwise barycentric cells and their inverted neighbour form a regular subdivision.
      const cells=[[[wa,wb,wc],[wa+1/n,wb,wc-1/n],[wa,wb+1/n,wc-1/n]]];
      if(i+j<n-1)cells.push([[wa+1/n,wb,wc-1/n],[wa+1/n,wb+1/n,wc-2/n],[wa,wb+1/n,wc-1/n]]);
      for(const cell of cells)for(const weights of cell){if(weights.some(v=>v<-.0001))continue;
        let x=0,z=0;for(let k=0;k<3;k++){x+=outline[tri[k]].x*weights[k];z+=outline[tri[k]].y*weights[k];}
        verts.push({tri:[...tri],w:[...weights],x,z});
      }
    }
  }
  const positions=new Float32Array(verts.length*3),uvs=new Float32Array(verts.length*2);
  verts.forEach((v,i)=>{uvs[i*2]=(v.x*s)/28+.5;uvs[i*2+1]=(v.z+3)/12;});
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));g.setAttribute('uv',new THREE.BufferAttribute(uvs,2));
  const membrane=mesh(g,materials.wing,d.root);membrane.castShadow=true;membrane.receiveShadow=true;membrane.frustumCulled=false;
  return {s,rest,outline,refs,verts,membrane,current:rest.map(p=>p.clone())};
}
function buildWings(d) {
  d.wings=[makeWingSide(d,-1),makeWingSide(d,1)];
  const bones=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,7),materials.dragonDark,14);bones.instanceMatrix.setUsage(THREE.DynamicDrawUsage);bones.castShadow=true;bones.frustumCulled=false;d.root.add(bones);d.wingBones=bones;
  const claws=new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,6),materials.horn,4);claws.instanceMatrix.setUsage(THREE.DynamicDrawUsage);claws.frustumCulled=false;d.root.add(claws);d.wingClaws=claws;
}
function buildLegs(d) {
  const legs=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,8),materials.dragon,12);legs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);legs.castShadow=true;legs.frustumCulled=false;d.root.add(legs);d.legs=legs;
  const claws=new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,6),materials.claw,12);claws.instanceMatrix.setUsage(THREE.DynamicDrawUsage);claws.frustumCulled=false;d.root.add(claws);d.legClaws=claws;
}
function updateDragonGeometry(dt) {
  const d=dragon;if(!d)return;
  const onPerch=d.state==='landed'&&Math.hypot(d.pos.x-landingPerch.position.x,d.pos.z-landingPerch.position.z)<2,sy=onPerch?landingPerch.towerTop+.06:heightAt(d.pos.x,d.pos.z)+.14,alt=Math.max(0,d.pos.y-sy);d.blobShadow.position.set(d.pos.x,sy,d.pos.z);const ss=clamp(15+alt*.22,12,29);d.blobShadow.scale.set(ss,ss*.78,1);d.blobShadow.material.opacity=.23*clamp(1-alt/85,.08,1);
  const freq={taking_off:6.0,flapping:4.1,gliding:1.0,banking:2.0,diving:1.2,hovering:6.8,landing:4.7,landed:.7}[d.state]||3;
  d.flapPhase+=dt*freq;
  const flapAmount={taking_off:.82,flapping:.68,gliding:.09,banking:.24,diving:.06,hovering:.62,landing:.58,landed:0}[d.state]??.5;
  const bob=Math.sin(d.flapPhase)*.1*(d.state==='landed'?.15:1);
  for(let i=0;i<d.nodes.length;i++){
    const n=d.nodes[i];n.cx=0;n.cy=n.y+bob*(i>6&&i<12?1:.25);
    if(i<8){const f=(8-i)/8;n.cx=Math.sin(simTime*1.45+n.z*.28)*(.18+.68*f)+d.roll*n.z*.045;n.cy+=Math.sin(simTime*1.15+n.z*.24)*.26*f+d.sweep*.12*f;}
    if(i>=11){const f=(i-10)/5;n.cx+=Math.sin(simTime*1.7+i*.5)*.11*f;n.cy+=Math.sin(d.flapPhase-.8)*.09*f;}
  }
  const p=d.body.geometry.attributes.position,sides=20;
  for(let i=0;i<d.nodes.length;i++){const n=d.nodes[i];for(let j=0;j<sides;j++){const a=j/sides*Math.PI*2,k=i*sides+j;p.setXYZ(k,n.cx+Math.cos(a)*n.rx,n.cy+Math.sin(a)*n.ry,n.z);}}
  p.needsUpdate=true;d.body.geometry.computeVertexNormals();
  const mat=tmpM,q=tmpQ;
  d.scaleData.forEach((s,i)=>{const n=d.nodes[s.i],ca=Math.cos(s.a),sa=Math.sin(s.a),normal=tmpV.set(ca/Math.max(.1,n.rx),sa/Math.max(.1,n.ry),.08).normalize();q.setFromUnitVectors(UP,normal);tmpV2.set(n.cx+ca*n.rx*1.015,n.cy+sa*n.ry*1.015,n.z+.05);tmpV3.set(s.size*1.25,.055,s.size*2.0);mat.compose(tmpV2,q,tmpV3);d.scales.setMatrixAt(i,mat);});d.scales.instanceMatrix.needsUpdate=true;
  d.bellyData.forEach((ni,i)=>{const n=d.nodes[ni];q.identity();tmpV.set(n.cx,n.cy-n.ry*.99,n.z);tmpV3.set(n.rx*.67,.12,ni<7?.48:.62);mat.compose(tmpV,q,tmpV3);d.belly.setMatrixAt(i,mat);});d.belly.instanceMatrix.needsUpdate=true;
  d.spineData.forEach((s,i)=>{const n=d.nodes[s.i];tmpV.set(n.cx,n.cy+n.ry+s.h*.42,n.z+.06);q.setFromUnitVectors(UP,tmpV2.set(0,1,.32).normalize());tmpV3.set(s.w,s.h,s.w);mat.compose(tmpV,q,tmpV3);d.spines.setMatrixAt(i,mat);});d.spines.instanceMatrix.needsUpdate=true;
  const hn=d.nodes[d.nodes.length-1];d.head.position.set(hn.cx,hn.cy,hn.z);
  d.jaw.rotation.x=lerp(d.jaw.rotation.x,d.breathingFire?-.52:-.06,1-Math.exp(-dt*12));
  d.mouthInterior.material.emissiveIntensity=lerp(d.mouthInterior.material.emissiveIntensity,d.breathingFire?3.8:.5,1-Math.exp(-dt*8));
  d.mouthLight.intensity=lerp(d.mouthLight.intensity,d.breathingFire?48:0,1-Math.exp(-dt*10));
  // Wing shape is a function of real flight phase: fold, sweep, flap and membrane billow.
  const flap=Math.sin(d.flapPhase)*flapAmount+(d.state==='gliding'?.06:0);
  let boneIndex=0,clawIndex=0;
  for(const w of d.wings){
    for(let i=0;i<w.rest.length;i++){
      const r=w.rest[i],S=w.rest[0],span=Math.abs(r.x-S.x),s=w.s;
      const folded=1-d.fold*.73,swept=1-d.sweep*.17;
      let x=S.x+s*span*folded*swept*Math.cos(flap*.72);
      let y=r.y+Math.sin(flap)*span*(1-d.fold*.68)-d.fold*span*.085;
      let z=r.z+d.fold*span*.52+d.sweep*span*.36+Math.sin(d.flapPhase+.7)*span*.035;
      if(i===1){y+=d.fold*.7;z+=d.fold*.4;}if(i===2){z+=d.fold*1.1;}
      w.current[i].set(x,y,z);
    }
    if(!w.outlineCurrent)w.outlineCurrent=w.outline.map(()=>new V3());
    w.refs.forEach((ref,i)=>{
      if(typeof ref==='number')w.outlineCurrent[i].copy(w.current[ref]);
      else{const out=w.outlineCurrent[i];out.copy(w.current[ref.a]).lerp(w.current[ref.b],ref.t);tmpV.copy(w.current[ref.anchor]).sub(out).multiplyScalar(ref.pull);out.add(tmpV);}
    });
    const pos=w.membrane.geometry.attributes.position;
    w.verts.forEach((v,i)=>{
      tmpV.set(0,0,0);for(let k=0;k<3;k++)tmpV.addScaledVector(w.outlineCurrent[v.tri[k]],v.w[k]);
      const sag=27*v.w[0]*v.w[1]*v.w[2];tmpV.y-=sag*(.16+.15*Math.cos(d.flapPhase))*(1-d.fold*.5);tmpV.z+=sag*Math.sin(d.flapPhase)*.08;
      pos.setXYZ(i,tmpV.x,tmpV.y,tmpV.z);
    });pos.needsUpdate=true;w.membrane.geometry.computeVertexNormals();
    const c=w.current,bonePairs=[[0,1,.22],[1,2,.18],[2,3,.105],[2,4,.075],[2,5,.07],[2,6,.06],[0,7,.09]];
    for(const [a,b,r] of bonePairs){composeBone(mat,c[a],c[b],r);d.wingBones.setMatrixAt(boneIndex++,mat);}
    composeBone(mat,c[2],tmpV.copy(c[2]).add(new V3(w.s*.3,.75,-.45)),.11);d.wingClaws.setMatrixAt(clawIndex++,mat);
    composeBone(mat,c[3],tmpV.copy(c[3]).add(new V3(w.s*.65,.05,-.2)),.07);d.wingClaws.setMatrixAt(clawIndex++,mat);
  }
  d.wingBones.instanceMatrix.needsUpdate=true;d.wingClaws.instanceMatrix.needsUpdate=true;
  // Four articulated limbs tuck in a dive, extend for landing and bear the perched weight.
  const extend=d.legExtend;let li=0,ci=0;
  for(const front of [true,false])for(const s of [-1,1]){
    const hip=new V3(s*(front?1.45:1.55),front?-.55:-.65,front?-1.55:2.15);
    const tuckedK=new V3(s*(front?1.8:2.0),-1.15,front?-.65:3.0),landK=new V3(s*(front?1.8:2.15),-1.55,front?-1.8:2.9);
    const tuckedA=new V3(s*1.3,-.85,front?.15:3.75),landA=new V3(s*1.85,-2.62,front?-1.25:2.35);
    const knee=tuckedK.lerp(landK,extend),ankle=tuckedA.lerp(landA,extend),foot=ankle.clone().add(new V3(0,-.12,-.48));
    composeBone(mat,hip,knee,front?.24:.34);d.legs.setMatrixAt(li++,mat);composeBone(mat,knee,ankle,front?.18:.23);d.legs.setMatrixAt(li++,mat);composeBone(mat,ankle,foot,.16);d.legs.setMatrixAt(li++,mat);
    for(let t=-1;t<=1;t++){const tip=foot.clone().add(new V3(t*.22,-.12,-.58+Math.abs(t)*.08));composeBone(mat,foot,tip,.075);d.legClaws.setMatrixAt(ci++,mat);}
  }
  d.legs.instanceMatrix.needsUpdate=true;d.legClaws.instanceMatrix.needsUpdate=true;
}
function buildBreath(d) {
  const vertex=`varying vec2 vUv;uniform float time;void main(){vUv=uv;vec3 p=position;float w=sin(uv.y*31.0-time*18.0+uv.x*6.283)*.08+sin(uv.y*13.0+time*11.0)*.06;p.xz*=1.0+w*uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);}`;
  const fragment=`varying vec2 vUv;uniform float time;uniform float opacity;uniform float core;float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}void main(){float n=hash(floor(vec2(vUv.x*22.0,vUv.y*45.0-time*16.0)));float bands=.55+.45*sin(vUv.y*52.0-time*23.0+vUv.x*15.0);float fade=smoothstep(0.0,.045,vUv.y)*(1.0-smoothstep(.72,1.0,vUv.y));float a=fade*(.16+.22*bands+.18*n)*opacity;vec3 outer=mix(vec3(1.0,.18,.015),vec3(1.0,.55,.06),1.0-vUv.y);vec3 col=mix(outer,vec3(1.0,.88,.36),core);gl_FragColor=vec4(col,a);}`;
  function layer(core){const mat=new THREE.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,uniforms:{time:{value:0},opacity:{value:0},core:{value:core}},transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending});const m=mesh(new THREE.CylinderGeometry(core?1.65:4.3,.12,1,20,12,true),mat,scene);m.visible=false;m.frustumCulled=false;return m;}
  d.fireCone=layer(0);d.fireCore=layer(1);d.fireOrigin=new V3();d.fireDirection=new V3(0,0,-1);d.breathVisual=0;
}
class ParticleSystem {
  constructor(capacity,texture,style,blending=THREE.AdditiveBlending){
    this.capacity=capacity;this.style=style;this.cursor=0;this.life=new Float32Array(capacity);this.maxLife=new Float32Array(capacity);this.vel=new Float32Array(capacity*3);this.base=new Float32Array(capacity*3);this.alpha0=new Float32Array(capacity);this.grow=new Float32Array(capacity);this.gravity=new Float32Array(capacity);this.drag=new Float32Array(capacity);
    const g=new THREE.BufferGeometry();this.pos=new Float32Array(capacity*3);this.col=new Float32Array(capacity*3);this.size=new Float32Array(capacity);this.alpha=new Float32Array(capacity);
    for(let i=0;i<capacity;i++)this.pos[i*3+1]=-1000;
    g.setAttribute('position',new THREE.BufferAttribute(this.pos,3).setUsage(THREE.DynamicDrawUsage));g.setAttribute('color',new THREE.BufferAttribute(this.col,3).setUsage(THREE.DynamicDrawUsage));g.setAttribute('size',new THREE.BufferAttribute(this.size,1).setUsage(THREE.DynamicDrawUsage));g.setAttribute('alpha',new THREE.BufferAttribute(this.alpha,1).setUsage(THREE.DynamicDrawUsage));
    const mat=new THREE.ShaderMaterial({uniforms:{sprite:{value:texture},uScale:{value:innerHeight*.82}},vertexShader:`attribute float size;attribute float alpha;attribute vec3 color;varying vec3 vColor;varying float vAlpha;uniform float uScale;void main(){vColor=color;vAlpha=alpha;vec4 mv=modelViewMatrix*vec4(position,1.0);gl_PointSize=clamp(size*uScale/max(1.0,-mv.z),0.0,180.0);gl_Position=projectionMatrix*mv;}`,fragmentShader:`uniform sampler2D sprite;varying vec3 vColor;varying float vAlpha;void main(){vec4 t=texture2D(sprite,gl_PointCoord);if(t.a*vAlpha<.006)discard;gl_FragColor=vec4(vColor,t.a*vAlpha);}`,transparent:true,depthWrite:false,blending});
    this.points=new THREE.Points(g,mat);this.points.frustumCulled=false;scene.add(this.points);
  }
  spawn(p,v,life,size,color=[1,.4,.05],alpha=1,grow=0,gravity=0,drag=0){const i=this.cursor++%this.capacity,k=i*3;this.life[i]=this.maxLife[i]=life;this.pos[k]=p.x;this.pos[k+1]=p.y;this.pos[k+2]=p.z;this.vel[k]=v.x;this.vel[k+1]=v.y;this.vel[k+2]=v.z;this.size[i]=size;this.base[k]=color[0];this.base[k+1]=color[1];this.base[k+2]=color[2];this.alpha0[i]=alpha;this.grow[i]=grow;this.gravity[i]=gravity;this.drag[i]=drag;}
  update(dt){for(let i=0;i<this.capacity;i++){if(this.life[i]<=0){this.alpha[i]=0;continue;}this.life[i]-=dt;const k=i*3;if(this.life[i]<=0){this.alpha[i]=0;this.pos[k+1]=-1000;continue;}const age=1-this.life[i]/this.maxLife[i],drag=Math.max(0,1-this.drag[i]*dt);this.vel[k]*=drag;this.vel[k+1]=this.vel[k+1]*drag+this.gravity[i]*dt;this.vel[k+2]*=drag;this.pos[k]+=this.vel[k]*dt;this.pos[k+1]+=this.vel[k+1]*dt;this.pos[k+2]+=this.vel[k+2]*dt;this.size[i]+=this.grow[i]*dt;
      if(this.style==='smoke'){const fade=Math.sin(Math.PI*clamp(age,0,1));this.col[k]=lerp(.16,.32,age);this.col[k+1]=lerp(.145,.30,age);this.col[k+2]=lerp(.135,.29,age);this.alpha[i]=this.alpha0[i]*fade;}
      else{if(age<.32){const t=age/.32;this.col[k]=1;this.col[k+1]=lerp(this.base[k+1],.82,t);this.col[k+2]=lerp(this.base[k+2],.28,t);}else{const t=(age-.32)/.68;this.col[k]=lerp(1,.55,t);this.col[k+1]=lerp(.82,.06,t);this.col[k+2]=lerp(.28,.005,t);}this.alpha[i]=this.alpha0[i]*Math.pow(1-age,.6);}
    }for(const name of ['position','color','size','alpha'])this.points.geometry.attributes[name].needsUpdate=true;}
}
function buildParticles() {
  particles={flames:new ParticleSystem(900,textures['flame.png'],'fire'),smoke:new ParticleSystem(380,textures['smoke.png'],'smoke',THREE.NormalBlending),embers:new ParticleSystem(200,textures['glow.png'],'fire')};
  buildDebris();
}
function buildDebris() {
  const count=130,m=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),flat(0x3a2c23),count);m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.frustumCulled=false;scene.add(m);
  debris={mesh:m,items:Array.from({length:count},()=>({life:0,pos:new V3(),vel:new V3(),rot:new V3(),scale:new V3()})),cursor:0};const zero=new THREE.Matrix4().makeScale(0,0,0);for(let i=0;i<count;i++)m.setMatrixAt(i,zero);
}
function spawnDebris(rec,amount=16) {
  for(let n=0;n<amount;n++){const i=debris.cursor++%debris.items.length,it=debris.items[i];it.life=random(3,7);it.pos.set(rec.x+random(-rec.w*.4,rec.w*.4),rec.baseY+rec.height*random(.55,.95),rec.z+random(-rec.d*.4,rec.d*.4));it.vel.set(random(-5,5),random(2,8),random(-5,5));it.rot.set(random(0,6),random(0,6),random(0,6));it.scale.set(random(.15,.55),random(.12,.4),random(.2,.7));}
}
function updateDebris(dt) {const o=new THREE.Object3D();debris.items.forEach((it,i)=>{if(it.life>0){it.life-=dt;it.vel.y-=12*dt;it.pos.addScaledVector(it.vel,dt);const floor=heightAt(it.pos.x,it.pos.z)+.1;if(it.pos.y<floor){it.pos.y=floor;it.vel.multiplyScalar(.25);it.vel.y=0;}it.rot.x+=dt*it.vel.z;it.rot.z+=dt*it.vel.x;o.position.copy(it.pos);o.rotation.set(it.rot.x,it.rot.y,it.rot.z);o.scale.copy(it.scale);}else{o.position.set(0,-1000,0);o.scale.set(0,0,0);}o.updateMatrix();debris.mesh.setMatrixAt(i,o.matrix);});debris.mesh.instanceMatrix.needsUpdate=true;}
let cinematicActive=true,cinematicCurveKeys=[],autoWait=0,autoAttackCount=0,cinematicTargetTimer=0;
function setupCinematic() {
  const p=landingPerch.position;
  cinematicCurveKeys=[
    {t:0,p:new V3(35,34,88)},{t:2,p:new V3(24,30,58)},{t:4,p:new V3(4,25,30)},{t:6,p:new V3(-12,23,5)},
    {t:8,p:new V3(-5,28,-25)},{t:10,p:new V3(-12,34,-55)},{t:11.7,p:new V3(p.x-3,32,-58)},
    {t:13.2,p:new V3(p.x-2,29,p.z-7)},{t:15,p:p.clone()}
  ];
  dragon.pos.copy(cinematicCurveKeys[0].p);dragon.yaw=0;dragon.pitch=-.08;dragon.speed=22;
}
function cinematicPoint(t) {
  const k=cinematicCurveKeys;if(t<=0)return k[0].p.clone();if(t>=15)return k[k.length-1].p.clone();
  let i=0;while(i<k.length-2&&t>k[i+1].t)i++;const a=k[i],b=k[i+1],prev=k[Math.max(0,i-1)],next=k[Math.min(k.length-1,i+2)],dt=b.t-a.t,u=(t-a.t)/dt;
  // Finite-difference Hermite tangents preserve the deliberately non-uniform shot timing.
  const ma=b.p.clone().sub(prev.p).multiplyScalar(1/Math.max(.01,b.t-prev.t)),mb=next.p.clone().sub(a.p).multiplyScalar(1/Math.max(.01,next.t-a.t));
  const h00=2*u*u*u-3*u*u+1,h10=u*u*u-2*u*u+u,h01=-2*u*u*u+3*u*u,h11=u*u*u-u*u;
  return a.p.clone().multiplyScalar(h00).addScaledVector(ma,h10*dt).addScaledVector(b.p,h01).addScaledVector(mb,h11*dt);
}
function angleDelta(a,b){return THREE.MathUtils.euclideanModulo(b-a+Math.PI,Math.PI*2)-Math.PI;}
function takeControl() {
  if(control==='user')return;control='user';cinematicActive=false;dragon.targetBuilding=null;dragon.autoTarget=null;dragon.landing=null;
  if(dragon.state!=='landed'){dragon.state='gliding';dragon.speed=Math.max(14,dragon.speed);dragon.hover=false;}
  document.body.classList.add('userMode');$('chapter').style.opacity=0;$('clickHint').classList.add('hidden');$('modeText').textContent='YOU CONTROL VHARAXIS';$('modeDot').classList.add('user');$('controlBtn').classList.add('active');$('autoBtn').classList.remove('active');
  addEvent('FLIGHT CONTROL','The wyrm answers your hand.');
}
function resumeAuto() {
  control='auto';cinematicActive=false;dragon.fireRequested=false;dragon.hover=false;dragon.landing=null;autoWait=1.5;dragon.targetBuilding=null;
  if(dragon.state==='landed')dragon.stateTimer=0;else dragon.state='gliding';
  document.body.classList.remove('userMode');$('modeText').textContent='AUTONOMOUS ATTACK';$('modeDot').classList.remove('user');$('controlBtn').classList.remove('active');$('autoBtn').classList.add('active');addEvent('AUTONOMOUS FLIGHT','Vharaxis chooses his own quarry.');
}
function chooseAutoTarget() {
  let candidates=buildings.filter(b=>!b.destroyed&&b.type!=='fort');if(!candidates.length)candidates=buildings.filter(b=>!b.destroyed);
  if(!candidates.length){dragon.targetBuilding=null;dragon.attackTimer=8;return;}
  candidates.sort((a,b)=>{const da=Math.hypot(a.x-dragon.pos.x,a.z-dragon.pos.z),db=Math.hypot(b.x-dragon.pos.x,b.z-dragon.pos.z);return (da+(a.fire>0?35:0)+(a.type==='palace'?20:0))-(db+(b.fire>0?35:0)+(b.type==='palace'?20:0));});
  dragon.targetBuilding=pick(candidates.slice(0,Math.min(6,candidates.length)));dragon.attackTimer=random(10,14);dragon.stateTimer=0;
}
function chooseCinematicTarget() {
  const forward=new V3(0,0,-1).applyQuaternion(dragon.root.quaternion);let best=null,bestScore=1e9;
  for(const b of buildings){if(b.destroyed||b.type==='fort')continue;const to=new V3(b.x-dragon.pos.x,b.baseY+b.height*.55-dragon.pos.y,b.z-dragon.pos.z),dist=to.length();if(dist>72)continue;const dot=to.normalize().dot(forward);if(dot<-.1)continue;const score=dist*(1.5-dot)+(b.fire>0?40:0)+(b.type==='palace'?20:0);if(score<bestScore){bestScore=score;best=b;}}
  dragon.targetBuilding=best;
}
function beginTakeoff() {dragon.state='taking_off';dragon.stateTimer=0;dragon.hover=false;dragon.landing=null;dragon.pitch=.38;dragon.speed=9;dragon.fireRequested=false;}
function nearestLanding() {
  const dp=dragon.pos,distPerch=Math.hypot(dp.x-landingPerch.position.x,dp.z-landingPerch.position.z,dp.y-landingPerch.position.y);
  if(distPerch<36&&!fort.destroyed)return {position:landingPerch.position.clone(),name:'the High Fort tower'};
  // Find a clear patch rather than allowing a ground landing inside a house.
  let best=null,bestD=1e9;
  for(let i=0;i<12;i++){const a=i/12*Math.PI*2,x=dp.x+Math.cos(a)*8,z=dp.z+Math.sin(a)*8;if(buildings.some(b=>Math.hypot(b.x-x,b.z-z)<Math.max(b.w,b.d)*.65+4))continue;const d=Math.hypot(x-dp.x,z-dp.z);if(d<bestD){bestD=d;best=new V3(x,heightAt(x,z)+2.75,z);}}
  if(!best)best=new V3(dp.x,heightAt(dp.x,dp.z)+2.75,dp.z);
  return {position:best,name:'open ground'};
}
function toggleLanding() {
  takeControl();
  if(dragon.state==='landed'){beginTakeoff();addEvent('TAKEOFF','Wings beat against the battlements.');return;}
  if(dragon.state==='landing'){dragon.state='gliding';dragon.landing=null;return;}
  dragon.landing=nearestLanding();dragon.state='landing';dragon.stateTimer=0;dragon.speed=Math.min(dragon.speed,14);addEvent('LANDING',`Approaching ${dragon.landing.name}.`);
}
function updateLanding(dt) {
  const d=dragon,target=d.landing.position;d.state='landing';d.stateTimer+=dt;
  const horizontal=Math.hypot(target.x-d.pos.x,target.z-d.pos.z),vertical=target.y-d.pos.y;
  d.pos.x=lerp(d.pos.x,target.x,1-Math.exp(-dt*1.25));d.pos.z=lerp(d.pos.z,target.z,1-Math.exp(-dt*1.25));
  d.pos.y=lerp(d.pos.y,target.y,1-Math.exp(-dt*(d.pos.y>target.y+4?1.15:2.3)));
  d.pitch=lerp(d.pitch,clamp(vertical*.07,-.4,.22),1-Math.exp(-dt*3));d.roll=lerp(d.roll,0,1-Math.exp(-dt*4));d.speed=lerp(d.speed,Math.max(0,horizontal*.6),1-Math.exp(-dt*2.5));
  if(Math.abs(vertical)<.24&&horizontal<.45){const place=d.landing.name;d.pos.copy(target);d.state='landed';d.speed=0;d.pitch=0;d.roll=0;d.stateTimer=0;d.landing=null;if(place.includes('Fort'))addEvent('ON THE TOWER','The defenders loose at point-blank range.');else addEvent('TOUCHDOWN','Vharaxis settles onto open ground, wings folding.');}
}
function updateFlight(dt) {
  const d=dragon;d.stateTimer+=dt;d.sinceHit+=dt;d.invulnerable=Math.max(0,d.invulnerable-dt);if(d.sinceHit>6)d.health=Math.min(100,d.health+dt*(d.state==='landed'?.85:.22));
  if(control==='auto'&&cinematicActive){
    const t=simTime,p=cinematicPoint(t),before=cinematicPoint(Math.max(0,t-.04)),after=cinematicPoint(Math.min(15,t+.04)),tan=after.sub(before).normalize();
    d.pos.copy(p);if(t<15&&tan.lengthSq()>.1){const targetYaw=Math.atan2(-tan.x,-tan.z);d.yaw+=angleDelta(d.yaw,targetYaw)*(1-Math.exp(-dt*5));d.pitch=lerp(d.pitch,clamp(Math.asin(tan.y),-.5,.45),1-Math.exp(-dt*4));d.roll=lerp(d.roll,clamp(-angleDelta(d.yaw,targetYaw)*8,-.62,.62),1-Math.exp(-dt*3));}
    if(t<2.7)d.state='flapping';else if(t<6.8)d.state='gliding';else if(t<9.5)d.state='banking';else if(t<11)d.state='flapping';else if(t<13.2)d.state='diving';else if(t<15)d.state='landing';else d.state='landed';
    d.speed=t>13?lerp(12,0,(t-13)/2):t>11?18:22;
    d.fireRequested=t>3.0&&t<7.35;
    cinematicTargetTimer-=dt;if(cinematicTargetTimer<=0){chooseCinematicTarget();cinematicTargetTimer=.55;}
    if(t>=15){d.pos.copy(landingPerch.position);d.yaw=Math.PI;d.pitch=0;d.roll=0;d.speed=0;d.fireRequested=false;}
    if(t>22){cinematicActive=false;beginTakeoff();chooseAutoTarget();}
  } else if(control==='auto') {
    if(d.state==='landed'){d.speed=0;d.fireRequested=false;if(d.stateTimer>3.5){beginTakeoff();chooseAutoTarget();}}
    else if(d.state==='taking_off'){d.pitch=lerp(d.pitch,.42,dt*2);d.speed=lerp(d.speed,17,dt*1.5);moveDragonForward(dt);if(d.stateTimer>2.3){d.state='flapping';d.stateTimer=0;}}
    else if(d.state==='landing')updateLanding(dt);
    else {
      if(!d.targetBuilding||d.targetBuilding.destroyed||d.attackTimer<=0){chooseAutoTarget();autoAttackCount++;}
      const b=d.targetBuilding;
      if(!b){const a=simTime*.18;steerDragon(dt,new V3(Math.cos(a)*48,34,Math.sin(a)*48),19);d.fireRequested=false;}
      if(b){
        d.attackTimer-=dt;const dx=b.x-d.pos.x,dz=b.z-d.pos.z,dist=Math.hypot(dx,dz),desiredY=Math.max(23,b.baseY+b.height+13);
        let target=new V3(b.x,desiredY,b.z);
        if(dist<27){const tangent=new V3(-dz,0,dx).normalize();target.set(b.x+tangent.x*24,desiredY+2,b.z+tangent.z*24);}
        steerDragon(dt,target,dist<25?13:20);
        const cycle=(d.attackTimer+20)%7;
        d.fireRequested=dist<59&&cycle<3.8&&d.fireHeat>12;
        if(dist<31&&cycle>4.2&&cycle<6.1){d.state='hovering';d.speed=lerp(d.speed,0,1-Math.exp(-dt*3));d.pos.y+=Math.sin(simTime*3)*dt*.5;}
        if(autoAttackCount>0&&autoAttackCount%5===0&&d.attackTimer<.2&&!fort.destroyed){d.landing={position:landingPerch.position.clone(),name:'the High Fort tower'};d.state='landing';autoAttackCount++;}
      }
    }
  } else {
    // User input is never mixed back into the cinematic trajectory.
    if(d.state==='landed'){
      d.speed=0;if(keys.Space||keys.KeyW||keys.ArrowUp)beginTakeoff();
    } else if(d.state==='taking_off'){
      d.pitch=lerp(d.pitch,.4,dt*2);d.speed=lerp(d.speed,17,dt*1.5);moveDragonForward(dt);if(d.stateTimer>2.1){d.state='flapping';d.stateTimer=0;}
    } else if(d.state==='landing'){
      updateLanding(dt);if(keys.ShiftLeft||keys.ShiftRight||keys.Space){d.state='gliding';d.landing=null;}
    } else {
      const climb=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0),turn=(keys.KeyA||keys.ArrowLeft?1:0)-(keys.KeyD||keys.ArrowRight?1:0);
      if(d.hover){d.state='hovering';d.speed=lerp(d.speed,0,1-Math.exp(-dt*4));d.yaw+=turn*dt*.75;d.pos.y+=climb*dt*5;d.roll=lerp(d.roll,turn*.16,dt*3);d.pitch=lerp(d.pitch,0,dt*3);}
      else{
        const dive=keys.ShiftLeft||keys.ShiftRight,flap=keys.Space;
        const targetPitch=dive?-.86:flap?.4:climb*.58;d.pitch=lerp(d.pitch,targetPitch,1-Math.exp(-dt*3.2));d.yaw+=turn*dt*(.72+Math.abs(d.pitch)*.25);d.roll=lerp(d.roll,turn*.67,1-Math.exp(-dt*4));
        d.speed=lerp(d.speed,dive?31:flap?13:18,1-Math.exp(-dt*1.5));moveDragonForward(dt);
        if(dive)d.state='diving';else if(flap||climb>0)d.state='flapping';else if(climb<0&&d.pitch<-.35)d.state='diving';else if(Math.abs(d.roll)>.25)d.state='banking';else d.state='gliding';
      }
    }
    d.fireRequested=false;
  }
  // Soft world bounds and terrain clearance keep an interrupted cinematic recoverable.
  const radial=Math.hypot(d.pos.x,d.pos.z);if(control==='user'&&radial>150&&d.state!=='landed'&&d.state!=='landing'){const homeYaw=Math.atan2(d.pos.x,d.pos.z);d.yaw+=angleDelta(d.yaw,homeYaw)*dt*(radial>175?1.35:.45);}
  d.pos.x=clamp(d.pos.x,-190,190);d.pos.z=clamp(d.pos.z,-185,190);d.pos.y=Math.min(88,d.pos.y);
  if(!['landing','landed'].includes(d.state)){const floor=heightAt(d.pos.x,d.pos.z)+2.75;if(d.pos.y<floor){d.pos.y=floor;if(d.pitch<-.35){d.pitch=.18;d.speed=7;cameraShake=.7;damageDragon(4,'Ground impact');}else d.pitch=Math.max(0,d.pitch);}}
  const foldTarget=d.state==='landed'?1:d.state==='landing'?.55:d.state==='taking_off'?.18:0;d.fold=lerp(d.fold,foldTarget,1-Math.exp(-dt*3.3));d.sweep=lerp(d.sweep,d.state==='diving'?1:0,1-Math.exp(-dt*3));
  const legTarget=d.state==='landed'||d.state==='landing'?1:d.state==='taking_off'?.75:d.state==='hovering'?.45:d.state==='diving'?0:.25;d.legExtend=lerp(d.legExtend,legTarget,1-Math.exp(-dt*4));
  d.root.quaternion.setFromEuler(new THREE.Euler(d.pitch,d.yaw,d.roll,'YXZ'));
  updateHeadAim(dt);
}
function moveDragonForward(dt) {const d=dragon,forward=new V3(0,0,-1).applyEuler(new THREE.Euler(d.pitch,d.yaw,0,'YXZ'));d.pos.addScaledVector(forward,d.speed*dt);}
function steerDragon(dt,target,speed) {
  const d=dragon,to=tmpV.copy(target).sub(d.pos),horiz=Math.max(.1,Math.hypot(to.x,to.z)),desiredYaw=Math.atan2(-to.x,-to.z),delta=angleDelta(d.yaw,desiredYaw);
  d.yaw+=clamp(delta,-dt*1.0,dt*1.0);d.roll=lerp(d.roll,clamp(delta*.85,-.65,.65),1-Math.exp(-dt*3));
  const desiredPitch=clamp(Math.atan2(to.y,horiz),-.7,.52);d.pitch=lerp(d.pitch,desiredPitch,1-Math.exp(-dt*1.8));d.speed=lerp(d.speed,speed,1-Math.exp(-dt*1.3));moveDragonForward(dt);
  if(d.state!=='hovering'){if(desiredPitch<-.35&&speed>18)d.state='diving';else if(Math.abs(d.roll)>.3)d.state='banking';else if(desiredPitch>.12||((simTime*1.3)%8)<3.4)d.state='flapping';else d.state='gliding';}
}
function updateHeadAim(dt) {
  const d=dragon;d.root.updateMatrixWorld(true);let target=null;
  if((d.fireRequested||keys.KeyF||mouseFire||buttonFire)&&d.targetBuilding&&!d.targetBuilding.destroyed){const b=d.targetBuilding;target=new V3(b.x,b.baseY+b.height*.62,b.z);}
  let desired=new THREE.Quaternion();
  if(target){const hp=d.head.getWorldPosition(new V3()),dir=target.sub(hp).normalize();dir.applyQuaternion(d.root.getWorldQuaternion(new THREE.Quaternion()).invert());dir.x=clamp(dir.x,-.72,.72);dir.y=clamp(dir.y,-.88,.48);dir.z=Math.min(-.32,dir.z);dir.normalize();desired.setFromUnitVectors(new V3(0,0,-1),dir);}
  else{const dir=new V3(0,d.state==='landed'?.06:-.035,-1).normalize();desired.setFromUnitVectors(new V3(0,0,-1),dir);}
  d.head.quaternion.slerp(desired,1-Math.exp(-dt*(d.breathingFire?7:3.5)));
  d.root.updateMatrixWorld(true);
}
function addEvent(title,text,danger=false) {const el=document.createElement('div');el.className='event'+(danger?' danger':'');el.innerHTML=`<b>${title}</b> · ${text}`;$('eventFeed').prepend(el);while($('eventFeed').children.length>4)$('eventFeed').lastChild.remove();}
function igniteBuilding(b) {if(b.fire>0||b.destroyed)return;b.fire=.14;b.heat=Math.max(13,b.heat);addEvent('FIRE SPREADS',`${b.name} has caught alight.`,true);cameraShake=Math.max(cameraShake,.08);}
function destroyBuilding(b) {if(b.destroyed)return;b.destroyed=true;b.health=0;b.collapse=.001;b.fire=Math.max(.55,b.fire);spawnDebris(b,b.type==='palace'||b.type==='fort'?28:b.type==='stall'?8:18);addEvent('STRUCTURE RAZED',`${b.name} collapses into charred ruin.`,true);cameraShake=Math.max(cameraShake,b.type==='house'?.18:.35);if(b===fort&&dragon&&dragon.state==='landed'&&Math.hypot(dragon.pos.x-landingPerch.position.x,dragon.pos.z-landingPerch.position.z)<3){beginTakeoff();addEvent('THE TOWER FALLS','Vharaxis launches clear of the collapsing perch.',true);}}
function anchorWorld(b,i,out=new V3()){out.copy(b.anchors[i%b.anchors.length]);b.root.localToWorld(out);if(b.collapse>0)out.y-=b.collapse*b.height*.45;return out;}
function updateBreath(dt) {
  const d=dragon;d.root.updateMatrixWorld(true);
  d.fireOrigin.copy(d.head.localToWorld(new V3(0,-.24,-2.88)));d.fireDirection.set(0,0,-1).applyQuaternion(d.head.getWorldQuaternion(new THREE.Quaternion())).normalize();
  const wants=d.fireRequested||keys.KeyF||mouseFire||buttonFire;
  d.breathingFire=!!wants&&d.fireHeat>1&&d.invulnerable<=0;
  if(d.breathingFire){d.fireHeat=Math.max(0,d.fireHeat-dt*23);d.fireAcc=(d.fireAcc||0)+dt*145;
    while(d.fireAcc>=1){d.fireAcc--;const spread=new V3(random(-1,1),random(-1,1),random(-1,1)).multiplyScalar(.42),p=d.fireOrigin.clone().add(spread),v=d.fireDirection.clone().multiplyScalar(random(24,39));v.x+=random(-2.4,2.4);v.y+=random(-2.0,2.0);v.z+=random(-2.4,2.4);particles.flames.spawn(p,v,random(.48,.98),random(1.2,2.9),[1,random(.25,.55),.025],random(.7,1),random(.3,1.1),random(-.5,.8),.35);
      if(rand()<.22)particles.embers.spawn(p,v.clone().multiplyScalar(.75),random(.8,1.6),random(.18,.45),[1,.4,.02],1,.1,-1,.15);
    }
    // Cone intersection is evaluated against every actual destructible structure, never a scripted victim list.
    for(const b of buildings){if(b.destroyed)continue;let hit=false;
      for(let i=0;i<b.anchors.length;i++){const a=anchorWorld(b,i,tmpV),rel=tmpV2.copy(a).sub(d.fireOrigin),along=rel.dot(d.fireDirection);if(along<0||along>46)continue;const perp=tmpV3.copy(rel).addScaledVector(d.fireDirection,-along).length();if(perp<1.35+along*.17){hit=true;const power=1-along/70;b.heat+=dt*34*b.flammability*power;b.health-=dt*(b.type==='stall'?6:b.type==='house'?8:11)*b.flammability*power;if(b.heat>11)igniteBuilding(b);if(b.health<=0)destroyBuilding(b);break;}}
      if(hit&&rand()<dt*3){const p=new V3(b.x+random(-b.w*.3,b.w*.3),b.baseY+b.height*.65,b.z+random(-b.d*.3,b.d*.3));particles.embers.spawn(p,new V3(random(-2,2),random(2,7),random(-2,2)),random(.8,1.5),random(.2,.45),[1,.4,.02],1,0,-2,.1);}
    }
    cameraShake=Math.max(cameraShake,.045);
  }else d.fireHeat=Math.min(100,d.fireHeat+dt*(d.state==='landed'?17:12));
  d.breathVisual=lerp(d.breathVisual,d.breathingFire?1:0,1-Math.exp(-dt*(d.breathingFire?18:8)));
  const visible=d.breathVisual>.015,len=30;
  for(const cone of [d.fireCone,d.fireCore]){cone.visible=visible;if(visible){cone.position.copy(d.fireOrigin).addScaledVector(d.fireDirection,len*.5);cone.quaternion.setFromUnitVectors(UP,d.fireDirection);cone.scale.set(1,len,1);cone.material.uniforms.time.value=simTime;cone.material.uniforms.opacity.value=d.breathVisual;}}
}
const fireLights=[];
function buildFireLights(){for(let i=0;i<1;i++){const l=new THREE.PointLight(0xff6a24,0,27,2);scene.add(l);fireLights.push(l);}}
function updateTownFire(dt) {
  spreadTimer-=dt;const step=.2,doSpread=spreadTimer<=0;if(doSpread)spreadTimer=step;
  for(const b of buildings){
    if(doSpread){
      if(b.fire>0){b.fire=Math.min(1,b.fire+step*.11*(1-b.fire+.2));b.fuel=Math.max(0,b.fuel-step*.0035*b.fire);if(b.fuel<.16)b.fire=Math.max(0,b.fire-step*.055);b.health-=step*b.fire*(b.type==='stall'?4.4:b.type==='fort'?1.4:3.0);
        for(const other of buildings){if(other===b||other.destroyed||other.fire>0)continue;const dx=other.x-b.x,dz=other.z-b.z,dist=Math.hypot(dx,dz),surface=dist-(Math.max(b.w,b.d)+Math.max(other.w,other.d))*.22;if(surface>19)continue;const wind=1+Math.max(0,(dx*.8+dz*.35)/Math.max(1,dist))*.65,fall=Math.max(0,1-surface/20);other.heat+=step*b.fire*4.4*fall*wind*other.flammability;if(other.heat>11)igniteBuilding(other);}
      }else b.heat=Math.max(0,b.heat-step*.38);
      if(b.lastStage===0&&b.health<b.maxHealth*.55){b.lastStage=1;spawnDebris(b,7);addEvent('TIMBERS GIVE WAY',`${b.name} is badly damaged.`,true);}
      if(b.health<=0)destroyBuilding(b);
    }
    if(b.destroyed){b.collapse=Math.min(1.2,b.collapse+dt*.34);const c=b.collapse;if(b.collapseUniform)b.collapseUniform.value=c;b.roof.position.y=-c*b.height*.43;b.roof.rotation.z=c*.25*(b.id%2?1:-1);b.upper.scale.y=Math.max(.03,1-c*1.25);b.upper.position.y=-c*.8;b.details.visible=c<.42;b.ruin.visible=c>.1;b.lower.scale.y=1-c*.22;if(b.combined){b.combined.visible=c<1.05;}else if(c>.94){b.roof.visible=false;b.upper.visible=false;}}
    const char=clamp((1-b.health/b.maxHealth)*.82+b.fire*.18,0,1);
    for(const m of b.mats){if(m.userData.baseColor)m.color.copy(m.userData.baseColor).lerp(new THREE.Color(0x211b17),char*.8);if(m.emissive){m.emissive.set(0x281006);m.emissiveIntensity=b.fire*.12;}}
    b.scorch.material.opacity=char*.72;b.scorch.visible=false;if(globalScorch)globalScorch.op[b.scorchIndex]=char*.72;if(b.globalCombined){const di=b.id*4;townDataArray[di]=Math.round(char*255);townDataArray[di+1]=Math.round(clamp(b.collapse/1.2,0,1)*255);townDataArray[di+2]=Math.round(clamp(b.fire,0,1)*255);townDataArray[di+3]=255;}
    // Persistent flame and smoke sources originate at roofs, windows and the collapsed timbers.
    if(b.fire>.025){
      b.fireAcc+=dt*(4+15*b.fire);let emitted=0;while(b.fireAcc>=1&&emitted<5){b.fireAcc--;emitted++;const p=anchorWorld(b,Math.floor(rand()*b.anchors.length),new V3());p.x+=random(-b.w*.22,b.w*.22);p.z+=random(-b.d*.22,b.d*.22);p.y+=random(-.4,.7);const v=new V3(random(-.7,.7)+.6,random(2.1,4.7),random(-.7,.7)+.25);particles.flames.spawn(p,v,random(.55,1.25),random(.7,2.15)*(b.type==='stall'?.7:1),[1,random(.23,.48),.018],random(.55,.95),random(.2,.8),1,.4);
        if(rand()<.18)particles.embers.spawn(p,new V3(random(-2,2)+1,random(4,9),random(-2,2)),random(1.4,3.2),random(.12,.35),[1,.36,.015],1,0,-.6,.1);
      }
      b.smokeAcc+=dt*(1.9+3.8*b.fire);while(b.smokeAcc>=1){b.smokeAcc--;const p=anchorWorld(b,Math.floor(rand()*b.anchors.length),new V3());p.y+=1;particles.smoke.spawn(p,new V3(random(.8,2.1),random(2.8,5),random(.2,1.1)),random(4.0,6.5),random(2.2,4.1),[.2,.18,.16],random(.2,.42),random(.5,.95),.25,.06);}
    }
  }
  if(townDataTexture)townDataTexture.needsUpdate=true;if(globalScorch)globalScorch.inst.geometry.attributes.instanceOpacity.needsUpdate=true;
  if(doSpread){const active=buildings.filter(b=>b.fire>.04);active.sort((a,b)=>(b.fire*30-Math.hypot(b.x-dragon.pos.x,b.z-dragon.pos.z)*.05)-(a.fire*30-Math.hypot(a.x-dragon.pos.x,a.z-dragon.pos.z)*.05));fireLights.forEach((l,i)=>{const b=active[i];if(b){const p=anchorWorld(b,0,tmpV);l.position.copy(p);l.intensity=(24+Math.sin(simTime*13+i)*7)*b.fire;}else l.intensity=0;});}
}
function damageDragon(amount,source='Arrow') {const d=dragon;if(d.invulnerable>0)return;d.sinceHit=0;d.health=Math.max(5,d.health-amount);d.hits++;hitFlash=.7;cameraShake=Math.max(cameraShake,.24);if(source!=='Arrow')addEvent(source.toUpperCase(),`Vharaxis is struck · vitality ${Math.round(d.health)}.`,true);}
let peopleSystem;
const ballistae=[];
function buildPeople() {
  const cloth=[0x6d4b3d,0x546257,0x6b6a4c,0x3f5661,0x765d43,0x74505a,0x8a744e];
  for(let i=0;i<34;i++){
    let x,z;if(i<16){x=random(-17,7);z=random(-1,17);}else if(i<26){const b=pick(buildings.filter(b=>b.type==='house'));const a=random(0,Math.PI*2);x=b.x+Math.cos(a)*(Math.max(b.w,b.d)*.65+1.5);z=b.z+Math.sin(a)*(Math.max(b.d,b.w)*.65+1.5);}else{x=random(-4,4);z=random(25,51);}
    civilians.push({kind:'civilian',active:true,pos:new V3(x,heightAt(x,z),z),yaw:random(0,6),speed:0,state:'wander',target:new V3(x,0,z),think:random(0,2),phase:random(0,6),tunic:pick(cloth),skin:pick([0xb88763,0xc99c77,0x9b6c4f,0xd0aa86]),panic:0});
  }
  const archerSpots=[];
  for(const x of [-27,-15,16,29])archerSpots.push([x,54,heightAt(x,54)+6.15]);
  for(const z of [29,9,-13])archerSpots.push([58,z,heightAt(58,z)+6.15]);
  for(const z of [25,6])archerSpots.push([-58,z,heightAt(-58,z)+6.15]);
  archerSpots.push([-42,-24,fort.baseY+11.75],[-30,-24,fort.baseY+11.75],[-43,-40,fort.baseY+11.75]);
  // Three crews serve the ballistae; all defenders are real ranged actors in the simulation.
  const batteries=[new V3(-18,fort.baseY+8.2,-28),new V3(-36,fort.baseY+11.75,-20),new V3(-6,12.55,53.5)];
  for(const p of batteries)archerSpots.push([p.x+2,p.z,p.y]);
  archerSpots.slice(0,15).forEach(([x,z,y],i)=>defenders.push({kind:'archer',bowIndex:i,active:true,pos:new V3(x,y,z),yaw:0,phase:random(0,6),cooldown:random(.8,4),aim:0,tunic:0x596168,skin:pick([0xb88763,0xc99c77,0x9b6c4f]),health:30}));
  const all=[...civilians,...defenders],N=all.length;
  const system={people:all,N,dummy:new THREE.Object3D()};
  system.head=new THREE.InstancedMesh(new THREE.SphereGeometry(.18,8,6),flat(0xffffff),N);
  system.torso=new THREE.InstancedMesh(new THREE.CylinderGeometry(.23,.31,.7,6),flat(0xffffff),N);
  system.arms=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,6),flat(0xffffff),N*2);
  system.legs=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,6),flat(0x51463b),N*2);
  system.hats=new THREE.InstancedMesh(new THREE.ConeGeometry(.23,.3,7),flat(0xffffff),N);
  system.bows=new THREE.InstancedMesh(new THREE.TorusGeometry(.4,.026,4,18,Math.PI*1.55),flat(0x5a3c24),defenders.length);
  system.bows.geometry.rotateZ(-Math.PI*.775);
  system.quivers=new THREE.InstancedMesh(new THREE.CylinderGeometry(.09,.11,.65,6),flat(0x4c3525),defenders.length);
  for(const key of ['head','torso','arms','legs','hats','bows','quivers']){const m=system[key];m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);m.frustumCulled=false;m.castShadow=false;m.receiveShadow=true;scene.add(m);}
  all.forEach((p,i)=>{system.head.setColorAt(i,new THREE.Color(p.skin));system.torso.setColorAt(i,new THREE.Color(p.tunic));system.hats.setColorAt(i,new THREE.Color(p.kind==='archer'?0x6e7779:pick([0x6d573b,0x51483c,0x795f44])));system.arms.setColorAt(i*2,new THREE.Color(p.tunic));system.arms.setColorAt(i*2+1,new THREE.Color(p.tunic));});
  peopleSystem=system;buildBallistae(batteries);buildProjectilePool();updatePeople(0);
}
function buildBallistae(batteries) {
  const platforms=new THREE.Group();
  batteries.forEach((p,i)=>{
    if(i<2){box(platforms,materials.wood,5,.35,5,p.x,p.y-.2,p.z,1.5);for(const dx of [-2,2])box(platforms,materials.wood,.3,7,.3,p.x+dx,p.y-3.7,p.z,1.5);}
    const pivot=new THREE.Group();pivot.position.copy(p);scene.add(pivot);const obj=spawnModel('ballista',0,0,0,2.25,0,pivot);mergeDeep(obj,true);
    const b={kind:'ballista',active:true,pos:p.clone(),pivot,obj,cooldown:random(2,5),health:85,yaw:0,pitch:0};ballistae.push(b);defenders.push(b);
  });mergePart(platforms);scene.add(platforms);
}
function buildProjectilePool(){const count=70,shaft=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,5),flat(0x51402c),count),tip=new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,5),materials.iron,count);shaft.instanceMatrix.setUsage(THREE.DynamicDrawUsage);tip.instanceMatrix.setUsage(THREE.DynamicDrawUsage);shaft.frustumCulled=tip.frustumCulled=false;scene.add(shaft,tip);for(let i=0;i<count;i++)projectiles.push({active:false,pos:new V3(),vel:new V3(),life:0,bolt:false});peopleSystem.projectiles={shaft,tip,cursor:0};}
function shootProjectile(defender,bolt=false) {
  const pool=peopleSystem.projectiles,i=pool.cursor++%projectiles.length,p=projectiles[i],origin=defender.pos.clone();origin.y+=bolt?1.45:1.35;
  const speed=bolt?60:39,to=dragon.pos.clone().sub(origin),dist=to.length(),time=clamp(dist/speed,.15,2.2);
  const dragonVel=new V3(0,0,-1).applyEuler(new THREE.Euler(dragon.pitch,dragon.yaw,0,'YXZ')).multiplyScalar(dragon.speed);
  const target=dragon.pos.clone().addScaledVector(dragonVel,time*.7);target.x+=random(-1,1)*dist*(bolt?.009:.02);target.y+=random(-1,1)*dist*(bolt?.006:.013);target.z+=random(-1,1)*dist*(bolt?.009:.02);p.pos.copy(origin);p.vel.copy(target.sub(origin)).multiplyScalar(1/time);p.vel.y+=4.9*time;p.life=time+1.4;p.active=true;p.bolt=bolt;
  if(bolt)addEvent('BALLISTA LOOSE','A heavy bolt arcs toward the wyrm.');
}
function updateProjectiles(dt) {
  const pool=peopleSystem.projectiles,mat=tmpM;
  projectiles.forEach((p,i)=>{if(p.active){p.life-=dt;const previous=p.pos.clone();p.vel.y-=9.8*dt;p.pos.addScaledVector(p.vel,dt);const travel=p.pos.clone().sub(previous),tt=clamp(dragon.pos.clone().sub(previous).dot(travel)/Math.max(.0001,travel.lengthSq()),0,1),closest=previous.clone().addScaledVector(travel,tt);if(closest.distanceTo(dragon.pos)<(p.bolt?3.4:2.8)){p.active=false;damageDragon(p.bolt?4:.75,p.bolt?'Ballista hit':'Arrow');for(let k=0;k<5;k++)particles.embers.spawn(p.pos,new V3(random(-3,3),random(-1,4),random(-3,3)),random(.3,.8),.25,[1,.5,.08],1,0,-4,0);}else if(p.life<=0||p.pos.y<heightAt(p.pos.x,p.pos.z)){p.active=false;}}
    if(p.active){const dir=tmpV.copy(p.vel).normalize(),end=tmpV2.copy(p.pos).addScaledVector(dir,p.bolt?1.5:.85);composeBone(mat,p.pos,end,p.bolt?.055:.025);pool.shaft.setMatrixAt(i,mat);composeBone(mat,end,tmpV3.copy(end).addScaledVector(dir,p.bolt?.32:.18),p.bolt?.12:.065);pool.tip.setMatrixAt(i,mat);}else{mat.makeScale(0,0,0);pool.shaft.setMatrixAt(i,mat);pool.tip.setMatrixAt(i,mat);}}
  );pool.shaft.instanceMatrix.needsUpdate=true;pool.tip.instanceMatrix.needsUpdate=true;
}
function localPoint(p,x,y,z){const c=Math.cos(p.yaw),s=Math.sin(p.yaw);return new V3(p.pos.x+c*x+s*z,p.pos.y+y,p.pos.z-s*x+c*z);}
function setSimpleInstance(mesh,index,p,scale,yaw=0,pitch=0){const d=peopleSystem.dummy;d.position.copy(p);d.rotation.set(pitch,yaw,0,'YXZ');if(typeof scale==='number')d.scale.setScalar(scale);else d.scale.copy(scale);d.updateMatrix();mesh.setMatrixAt(index,d.matrix);}
function updatePeople(dt) {
  const s=peopleSystem;if(!s)return;
  s.people.forEach((p,i)=>{
    if(!p.active){const zero=new THREE.Matrix4().makeScale(0,0,0);s.head.setMatrixAt(i,zero);s.torso.setMatrixAt(i,zero);s.hats.setMatrixAt(i,zero);if(p.kind==='archer'){s.bows.setMatrixAt(p.bowIndex,zero);s.quivers.setMatrixAt(p.bowIndex,zero);}s.arms.setMatrixAt(i*2,zero);s.arms.setMatrixAt(i*2+1,zero);s.legs.setMatrixAt(i*2,zero);s.legs.setMatrixAt(i*2+1,zero);return;}
    if(p.kind==='civilian'){
      p.think-=dt;const nearestFire=buildings.some(b=>b.fire>.08&&Math.hypot(b.x-p.pos.x,b.z-p.pos.z)<24),dragonThreat=Math.hypot(dragon.pos.x-p.pos.x,dragon.pos.z-p.pos.z)<32&&dragon.pos.y-p.pos.y<38;
      if(nearestFire||dragonThreat){p.state='flee';p.panic=5;}
      p.panic=Math.max(0,p.panic-dt);
      if(p.think<=0){p.think=random(.8,1.8);
        if(p.state==='flee'){const exits=[[0,66],[53,38],[-51,42],[8,-48],[0,85]];let best=null,score=-1e9;for(const [x,z] of exits){const sc=-Math.hypot(x-p.pos.x,z-p.pos.z)+Math.hypot(x-dragon.pos.x,z-dragon.pos.z)*.55+random(0,8);if(sc>score){score=sc;best=[x,z];}}p.target.set(best[0],0,best[1]);if(p.panic<=0&&Math.hypot(p.pos.x,p.pos.z)>75)p.state='wander';
        }else if(p.target.distanceTo(p.pos)<1.5||rand()<.25){if(Math.hypot(p.pos.x,p.pos.z)>70)p.target.set(random(-12,12),0,random(35,55));else p.target.set(clamp(p.pos.x+random(-12,12),-50,50),0,clamp(p.pos.z+random(-12,12),-45,50));}
      }
      const dir=p.target.clone().sub(p.pos);dir.y=0;if(dir.lengthSq()>.2){dir.normalize();
        // Local steering around walls and intact buildings keeps crowds out of the geometry.
        for(const b of buildings){if(b.destroyed)continue;const dx=p.pos.x-b.x,dz=p.pos.z-b.z,dist=Math.hypot(dx,dz),range=Math.max(b.w,b.d)*.58+1.1;if(dist<range&&dist>.01){dir.x+=dx/dist*(range-dist)*.8;dir.z+=dz/dist*(range-dist)*.8;}}
        dir.normalize();const targetSpeed=p.state==='flee'?4.2:1.05;p.speed=lerp(p.speed,targetSpeed,1-Math.exp(-dt*5));p.pos.addScaledVector(dir,p.speed*dt);p.yaw+=angleDelta(p.yaw,Math.atan2(-dir.x,-dir.z))*(1-Math.exp(-dt*7));
      }else p.speed=lerp(p.speed,0,dt*4);
      p.pos.x=clamp(p.pos.x,-80,80);p.pos.z=clamp(p.pos.z,-70,100);p.pos.y=heightAt(p.pos.x,p.pos.z);p.phase+=dt*(2+p.speed*2.1);
    }else{
      const to=tmpV.copy(dragon.pos).sub(p.pos),dist=to.length(),desired=Math.atan2(-to.x,-to.z);p.yaw+=angleDelta(p.yaw,desired)*(1-Math.exp(-dt*5));p.aim=lerp(p.aim,clamp(Math.atan2(to.y,Math.hypot(to.x,to.z)),-.2,1.1),dt*3);p.cooldown-=dt;
      if(p.cooldown<=0&&dist<105){shootProjectile(p,false);p.cooldown=random(2.3,4.4);}p.phase+=dt*2;
      if(dragon.breathingFire){const rel=p.pos.clone().sub(dragon.fireOrigin),along=rel.dot(dragon.fireDirection),perp=rel.clone().addScaledVector(dragon.fireDirection,-along).length();if(along>0&&along<44&&perp<2+along*.18){p.health-=dt*32;if(p.health<=0){p.active=false;addEvent('DEFENDER FALLS','An archer is silenced by dragonfire.',true);}}}
    }
    const run=p.kind==='civilian'?clamp(p.speed/3,0,1):0,bob=Math.abs(Math.sin(p.phase))*run*.06,swing=Math.sin(p.phase)*.48*run;
    setSimpleInstance(s.torso,i,localPoint(p,0,1.15+bob,0),1,p.yaw,run*.12);
    setSimpleInstance(s.head,i,localPoint(p,0,1.65+bob,-run*.05),1,p.yaw);
    setSimpleInstance(s.hats,i,localPoint(p,0,1.86+bob,0),p.kind==='archer'?new V3(1.12,.72,1.12):1,p.yaw);
    for(const side of [-1,1]){
      const legA=localPoint(p,side*.14,.86+bob,0),legB=localPoint(p,side*.14,.1,side*swing);
      let mat=new THREE.Matrix4();composeBone(mat,legA,legB,.078);s.legs.setMatrixAt(i*2+(side===1?1:0),mat);
      const armA=localPoint(p,side*.29,1.42+bob,0),armB=p.kind==='archer'?localPoint(p,side*.20,1.28+p.aim*.3,-.62):localPoint(p,side*.32,.88+bob,-side*swing*.8);
      mat=new THREE.Matrix4();composeBone(mat,armA,armB,.062);s.arms.setMatrixAt(i*2+(side===1?1:0),mat);
    }
    if(p.kind==='archer'){
      const bowPos=localPoint(p,0,1.3+p.aim*.32,-.72);setSimpleInstance(s.bows,p.bowIndex,bowPos,1,p.yaw,-p.aim*.55);setSimpleInstance(s.quivers,p.bowIndex,localPoint(p,-.22,1.2,.24),1,p.yaw,.2);
    }
  });
  for(const key of ['head','torso','arms','legs','hats','bows','quivers'])s[key].instanceMatrix.needsUpdate=true;
  for(const b of ballistae){if(!b.active)continue;const to=dragon.pos.clone().sub(b.pos),dist=to.length(),yaw=Math.atan2(-to.x,-to.z),pitch=clamp(Math.atan2(to.y,Math.hypot(to.x,to.z)),-.15,.9);b.yaw+=angleDelta(b.yaw,yaw)*(1-Math.exp(-dt*2.5));b.pitch=lerp(b.pitch,pitch,dt*2);b.pivot.rotation.set(b.pitch,b.yaw,0,'YXZ');b.cooldown-=dt;if(b.cooldown<=0&&dist<125){shootProjectile(b,true);b.cooldown=random(6.5,9.0);}
    if(dragon.breathingFire){const rel=b.pos.clone().sub(dragon.fireOrigin),along=rel.dot(dragon.fireDirection),perp=rel.clone().addScaledVector(dragon.fireDirection,-along).length();if(along>0&&along<44&&perp<2+along*.18){b.health-=dt*25;if(b.health<=0){b.active=false;b.obj.traverse(o=>{if(o.isMesh)o.material=o.material.clone();if(o.isMesh)o.material.color.set(0x211c18);});addEvent('BATTERY DESTROYED','Dragonfire splinters a ballista.',true);}}}}
}
const camLook=new V3(0,0,0);
function updateCamera(dt,snap=false) {
  const d=dragon;if(!d)return;let desired=new V3(),look=new V3(),fov=54;
  if(cameraMode===2){desired.set(105,108,126);look.set(0,5,0);fov=52;}
  else if(cameraMode===1){desired=d.root.localToWorld(new V3(0,4.15,3.35));look=d.root.localToWorld(new V3(0,-2.5,-38));fov=65;}
  else{
    const cinematic=control==='auto'&&cinematicActive,side=cinematic?lerp(10,6,smoothstep(simTime,10,15)):6.5,back=cinematic?lerp(27,22,smoothstep(simTime,8,15)):23,height=cinematic?7.5:6.5;
    desired.set(side,height,back).applyAxisAngle(UP,d.yaw).add(d.pos);
    const forward=new V3(-Math.sin(d.yaw),0,-Math.cos(d.yaw));look.copy(d.pos).addScaledVector(forward,cinematic?15:12);look.y-=cinematic?3.3:2.0;
    if(d.targetBuilding){const bd=Math.hypot(d.targetBuilding.x-d.pos.x,d.targetBuilding.z-d.pos.z);if(d.breathingFire||bd<42)look.lerp(new V3(d.targetBuilding.x,d.targetBuilding.baseY+4,d.targetBuilding.z),d.breathingFire?.24:.42);}
  }
  desired.y=Math.max(desired.y,heightAt(desired.x,desired.z)+1.3);
  if(cameraShake>.005){const amount=cameraShake;desired.x+=random(-amount,amount);desired.y+=random(-amount,amount);desired.z+=random(-amount,amount);}
  const a=snap?1:1-Math.exp(-dt*(cameraMode===1?7:3.0));camera.position.lerp(desired,a);camLook.lerp(look,snap?1:1-Math.exp(-dt*4.2));camera.fov=lerp(camera.fov,fov,snap?1:1-Math.exp(-dt*4));camera.updateProjectionMatrix();camera.lookAt(camLook);
}
function updateBanners(){if(bannerSystem)bannerSystem.time.value=simTime;}
function updateWorldLabels() {
  for(const l of worldLabels){
    const world=new V3(l.rec.x,l.rec.baseY+l.height,l.rec.z),dist=world.distanceTo(camera.position);world.project(camera);
    const sx=(world.x*.5+.5)*innerWidth,sy=(-world.y*.5+.5)*innerHeight;
    const titleBlock=sy<146&&sx>innerWidth*.27&&sx<innerWidth*.73,townBlock=sx>innerWidth-245&&sy<255,bottomBlock=sy>innerHeight-170&&(sx<215||sx>innerWidth-235);
    const visible=world.z>-1&&world.z<1&&Math.abs(world.x)<1.08&&Math.abs(world.y)<1.08&&dist<210&&!titleBlock&&!townBlock&&!bottomBlock;
    l.el.style.opacity=visible?clamp(1-(dist-145)/65,.25,1):0;if(!visible)continue;
    l.el.style.left=`${sx}px`;l.el.style.top=`${sy}px`;const hp=Math.round(100*l.rec.health/l.rec.maxHealth);
    l.el.classList.toggle('burning',l.rec.fire>.05&&!l.rec.destroyed);l.el.classList.toggle('destroyed',l.rec.destroyed);
    l.status.textContent=l.rec.destroyed?'RAZED · RUIN':l.rec.fire>.05?`BURNING · ${hp}%`:hp<99?`DAMAGED · ${hp}%`:'INTACT · 100%';
  }
}
function drawMinimap() {
  const c=$('minimap'),ctx=c.getContext('2d'),W=c.width,H=c.height,mx=x=>(x+70)/140*W,my=z=>(z+60)/130*H;
  ctx.clearRect(0,0,W,H);ctx.fillStyle='#14201f';ctx.fillRect(0,0,W,H);
  ctx.fillStyle='#28322c';ctx.fillRect(mx(-62),my(-58),mx(-10)-mx(-62),my(-6)-my(-58));
  ctx.strokeStyle='#586157';ctx.lineWidth=2;ctx.setLineDash([4,5]);ctx.strokeRect(mx(-57),my(-55),mx(-31)-mx(-57),my(-10)-my(-55));ctx.setLineDash([]);
  ctx.strokeStyle='#706c5c';ctx.lineWidth=7;ctx.lineCap='round';for(const path of [[[0,55],[0,8],[0,-45]],[[-45,8],[0,8],[46,8]],[[0,-15],[31,-23]],[[0,30],[29,30]]]){ctx.beginPath();path.forEach(([x,z],i)=>i?ctx.lineTo(mx(x),my(z)):ctx.moveTo(mx(x),my(z)));ctx.stroke();}
  ctx.fillStyle='#8a8574';ctx.fillRect(mx(-19),my(-3.5),mx(9)-mx(-19),my(19.5)-my(-3.5));
  for(const b of buildings){ctx.fillStyle=b.destroyed?'#4c4c48':b.fire>.05?'#e76d37':b.type==='palace'?'#c8ae74':b.type==='fort'?'#9da19b':b.type==='church'?'#b8b5a3':b.type==='stall'?'#9c7652':'#a3977e';const w=Math.max(2.5,b.w/140*W),h=Math.max(2.5,b.d/130*H);ctx.fillRect(mx(b.x)-w/2,my(b.z)-h/2,w,h);if(b.fire>.05){ctx.strokeStyle='#ffb06a';ctx.lineWidth=1.5;ctx.strokeRect(mx(b.x)-w/2-2,my(b.z)-h/2-2,w+4,h+4);}}
  ctx.strokeStyle='#c1b58f';ctx.lineWidth=4;ctx.strokeRect(mx(-58),my(-50),mx(58)-mx(-58),my(54)-my(-50));ctx.fillStyle='#14201f';ctx.fillRect(mx(-5),my(52),mx(5)-mx(-5),7);ctx.fillStyle='#c1b58f';ctx.font='bold 16px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle='#d9c797';ctx.fillText('F',mx(-36),my(-32));ctx.fillText('P',mx(33),my(-30));ctx.fillText('C',mx(29),my(22));ctx.fillStyle='#2b2b25';ctx.fillText('M',mx(-5),my(8));ctx.fillStyle='#d9c797';ctx.fillText('G',mx(0),my(62));
  for(const p of civilians){if(!p.active)continue;ctx.fillStyle=p.state==='flee'?'#e0a36c':'#9caa91';ctx.fillRect(mx(p.pos.x)-1,my(p.pos.z)-1,2,2);}
  const x=clamp(mx(dragon.pos.x),9,W-9),y=clamp(my(dragon.pos.z),9,H-9),dx=-Math.sin(dragon.yaw),dy=-Math.cos(dragon.yaw),a=Math.atan2(dy,dx);ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.shadowColor='#f2d395';ctx.shadowBlur=10;ctx.fillStyle='#ead19a';ctx.beginPath();ctx.moveTo(11,0);ctx.lineTo(-7,-6);ctx.lineTo(-3,0);ctx.lineTo(-7,6);ctx.closePath();ctx.fill();ctx.restore();
  ctx.strokeStyle='#ffffff12';ctx.lineWidth=1;for(let i=1;i<4;i++){ctx.beginPath();ctx.moveTo(i*W/4,0);ctx.lineTo(i*W/4,H);ctx.stroke();ctx.beginPath();ctx.moveTo(0,i*H/4);ctx.lineTo(W,i*H/4);ctx.stroke();}
}
function updateHUD() {
  const d=dragon,total=buildings.reduce((s,b)=>s+b.maxHealth,0),health=buildings.reduce((s,b)=>s+b.health,0),integrity=Math.round(100*health/total),burning=buildings.filter(b=>b.fire>.05).length,destroyed=buildings.filter(b=>b.destroyed).length;
  $('integrityValue').textContent=`${integrity}%`;$('integrityBar').style.width=`${integrity}%`;$('integrityBar').style.background=integrity<45?'#c65e3f':'';$('burningCount').textContent=burning;$('destroyedCount').textContent=destroyed;
  for(const [b,name] of [[palace,'palace'],[fort,'fort']]){const hp=Math.round(100*b.health/b.maxHealth);$(name+'Bar').style.width=`${hp}%`;$(name+'Value').textContent=hp;}
  const active=defenders.filter(d=>d.active).length;$('defenderValue').textContent=active;$('defenderBar').style.width=`${100*active/defenders.length}%`;const fleeing=civilians.filter(p=>p.active&&p.state==='flee').length;$('folkCount').textContent=fleeing?`${fleeing} fleeing`:`${civilians.filter(p=>p.active).length} townsfolk`;
  $('phaseName').textContent=phaseNames[d.state]||d.state.toUpperCase();$('phaseDetail').textContent=control==='auto'?(cinematicActive?'Cinematic attack · press any flight key':d.targetBuilding?`Tracking ${d.targetBuilding.name}`:'Autonomous attack'):d.hover?'Hover engaged · W/S for altitude':d.breathingFire?'Dragonfire · cone impact active':'Flight manual · P resumes auto attack';
  $('healthBar').style.width=`${d.health}%`;$('healthValue').textContent=Math.round(d.health);$('fireBar').style.width=`${d.fireHeat}%`;$('fireValue').textContent=Math.round(d.fireHeat);
  $('altitudeValue').textContent=Math.max(0,Math.round(d.pos.y-heightAt(d.pos.x,d.pos.z)));$('speedValue').textContent=Math.round(d.speed);$('hitValue').textContent=d.hits;
  $('landBtn').innerHTML=`${d.state==='landed'?'Take off':d.state==='landing'?'Cancel landing':'Land'}<kbd>L</kbd>`;$('hoverBtn').classList.toggle('active',d.hover);$('cameraBtn').innerHTML=`${cameraNames[cameraMode]}<kbd>C</kbd>`;
  $('fireBtn').classList.toggle('active',d.breathingFire);$('reticle').classList.toggle('firing',d.breathingFire);$('reticle').style.opacity=cameraMode===2?0:.45;
  if(simTime>7||control==='user')$('chapter').style.opacity=0;
  drawMinimap();updateWorldLabels();
}
function cycleCamera(){cameraMode=(cameraMode+1)%3;$('cameraBtn').innerHTML=`${cameraNames[cameraMode]}<kbd>C</kbd>`;}
function bindControls() {
  const flightCodes=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ShiftLeft','ShiftRight','KeyF']);
  window.addEventListener('keydown',e=>{if(flightCodes.has(e.code))e.preventDefault();keys[e.code]=true;if(flightCodes.has(e.code))takeControl();if(e.repeat)return;
    if(e.code==='KeyL')toggleLanding();else if(e.code==='KeyH'){takeControl();if(dragon.state!=='landed'){dragon.hover=!dragon.hover;dragon.state=dragon.hover?'hovering':'gliding';}}else if(e.code==='KeyC')cycleCamera();else if(e.code==='KeyP')resumeAuto();else if(e.code==='Digit1')cameraMode=0;else if(e.code==='Digit2')cameraMode=1;else if(e.code==='Digit3')cameraMode=2;
    $('clickHint').classList.add('hidden');canvas.focus();
  });
  window.addEventListener('keyup',e=>{keys[e.code]=false;});window.addEventListener('blur',()=>{for(const k in keys)keys[k]=false;mouseFire=buttonFire=false;});
  canvas.addEventListener('pointerdown',e=>{canvas.focus();if(e.button===0){mouseFire=true;takeControl();}$('clickHint').classList.add('hidden');});window.addEventListener('pointerup',()=>{mouseFire=false;buttonFire=false;});canvas.addEventListener('contextmenu',e=>e.preventDefault());
  $('controlBtn').addEventListener('click',()=>{takeControl();canvas.focus();});$('autoBtn').addEventListener('click',()=>{resumeAuto();canvas.focus();});$('landBtn').addEventListener('click',()=>{toggleLanding();canvas.focus();});
  $('hoverBtn').addEventListener('click',()=>{takeControl();if(dragon.state!=='landed'){dragon.hover=!dragon.hover;dragon.state=dragon.hover?'hovering':'gliding';}canvas.focus();});$('cameraBtn').addEventListener('click',()=>{cycleCamera();canvas.focus();});
  $('fireBtn').addEventListener('pointerdown',e=>{e.preventDefault();buttonFire=true;takeControl();canvas.focus();});
  document.addEventListener('pointerdown',()=>$('clickHint').classList.add('hidden'),{once:true});
  window.addEventListener('resize',onResize);
}
function onResize(){renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();if(particles)for(const p of Object.values(particles))p.points.material.uniforms.uScale.value=innerHeight*.82;}
const pageStarted=performance.now();
function animate(){const now=performance.now(),raw=Math.max(0,(now-lastFrameTime)/1000);lastFrameTime=now;const dt=Math.min(raw,.35);if(ready){simTime+=dt;updateFlight(dt);updateDragonGeometry(dt);updateBreath(dt);updateTownFire(dt);updatePeople(dt);updateProjectiles(dt);updateDebris(dt);for(const p of Object.values(particles))p.update(dt);updateBanners();updateCamera(dt);hitFlash=Math.max(0,hitFlash-dt*2.4);cameraShake=Math.max(0,cameraShake-dt*.7);$('damageFlash').style.opacity=hitFlash*.6;
    uiTimer-=dt;if(uiTimer<=0){updateHUD();uiTimer=.14;}
    fpsTime+=raw;fpsFrames++;if(simTime>8&&fpsTime>8&&!qualityReduced){const fps=fpsFrames/fpsTime;if(fps<23){qualityReduced=true;renderer.setPixelRatio(.8);renderer.shadowMap.enabled=false;onResize();}fpsTime=0;fpsFrames=0;}
  }
  if(frame%(qualityReduced?15:8)===0)renderer.shadowMap.needsUpdate=true;
  renderer.render(scene,camera);frame++;const burning=buildings.filter(b=>b.fire>.05).length,destroyed=buildings.filter(b=>b.destroyed).length;
  window.__SCENE_STATE__={frame,t:(performance.now()-pageStarted)/1000,dragon:{x:dragon?dragon.pos.x:35,y:dragon?dragon.pos.y:34,z:dragon?dragon.pos.z:88,state:dragon?dragon.state:'flapping',breathingFire:dragon?dragon.breathingFire:false},town:{burning,destroyed},control};
}
async function init() {
  await loadAssets();initMaterials();setupLighting();buildTerrain();buildRoads();buildWalls();createFort();createPalace();createChurch();buildHouses();buildMarket();buildGlobalTown();buildGlobalBanners();buildGlobalScorch();buildDragon();buildParticles();buildFireLights();buildPeople();setupCinematic();
  dragon.root.updateMatrixWorld(true);updateDragonGeometry(0);updateCamera(0,true);bindControls();addEvent('THE WATCH','Bells ring across Alderfell.');addEvent('TAKE CONTROL','WASD to fly · F for fire · L to land.');
  ready=true;lastFrameTime=performance.now();updateHUD();renderer.setAnimationLoop(animate);$('loading').style.opacity=0;setTimeout(()=>$('loading').remove(),750);
}
init().catch(err=>{console.error(err);$('loadDetail').textContent='The scene could not be raised: '+err.message;});
