// Badlands environment: scrolling terrain, sky, dust, scattered rocks & bones.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm2, n2, smooth, lerp, clamp, V3, tube, vertebra, shaft, tint, merge, xform } from './bonelib.js';

export function groundHeight(x, z) {
  const az = Math.abs(z);
  const hill = smooth(20, 85, az);
  let h = hill * (13.0 * fbm2(x * 0.014 + 11.3, z * 0.014 + 4.1, 4) - 3.2 + 4.0 * fbm2(x * 0.05, z * 0.05, 3));
  h += 0.045 * (fbm2(x * 0.7 + 3.1, z * 0.7 + 8.2, 3) - 0.5);
  h += 0.02 * (n2(x * 3.1, z * 3.1) - 0.5);
  return h;
}

const CHUNK = 48, CHUNKS = 6, SPAN = CHUNK * CHUNKS, WIDTH = 260;

export async function createWorld(scene, renderer) {
  const world = { props: [], scroll: 0 };
  world.groundY = groundHeight;

  /* ---------- sky + lighting ---------- */
  const hdr = await new HDRLoader().loadAsync('./assets/sky.hdr');
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromEquirectangular(hdr);
  scene.environment = envRT.texture;
  scene.background = hdr;
  scene.backgroundIntensity = 1.12;
  scene.backgroundRotation = new THREE.Euler(0, 0.6, 0);
  scene.environmentIntensity = 0.85;
  scene.fog = new THREE.Fog(0xd7b394, 40, 215);

  const sun = new THREE.DirectionalLight(0xffcf9a, 2.35);
  sun.position.set(38, 21, 46);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -22; sc.right = 22; sc.top = 26; sc.bottom = -8; sc.near = 5; sc.far = 130;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  scene.add(sun); scene.add(sun.target);
  world.sun = sun;
  const fill = new THREE.HemisphereLight(0xbdd2e4, 0x6f563c, 0.5);
  scene.add(fill);

  /* ---------- ground material ---------- */
  const tl = new THREE.TextureLoader();
  const cTex = tl.load('./assets/tex/ground_color.jpg');
  const nTex = tl.load('./assets/tex/ground_normal.jpg');
  const aTex = tl.load('./assets/tex/ground_arm.jpg');
  for (const t of [cTex, nTex, aTex]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 1; }
  cTex.colorSpace = THREE.SRGBColorSpace;
  const gmat = new THREE.MeshLambertMaterial({ color: 0xc9bcae });
  gmat.map = cTex; gmat.normalMap = nTex; gmat.normalScale = new THREE.Vector2(1.3, 1.3);
  

  /* ---------- terrain chunks ---------- */
  const SX = 30, SZ = 44;
  const chunks = [];
  for (let i = 0; i < CHUNKS; i++) {
    const g = new THREE.PlaneGeometry(CHUNK, WIDTH, SX, SZ);
    g.rotateX(-Math.PI / 2);
    const mat = gmat.clone(); mat.vertexColors = true;
    mat.map = cTex.clone(); mat.normalMap = nTex.clone();
    for (const t of [mat.map, mat.normalMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 1; t.needsUpdate = true; }
    mat.map.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    m.position.x = i * CHUNK - CHUNK * 1.5;
    scene.add(m);
    chunks.push({ mesh: m, geo: g, base: m.position.x, seeded: -1e9 });
  }
  function fillChunk(c) {
    const pos = c.geo.attributes.position;
    const uv = c.geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i), lz = pos.getZ(i);
      pos.setY(i, groundHeight(lx + c.base, lz));
      uv.setXY(i, (lx + c.base) / 4.5, lz / 4.5);
    }
    if (!c.geo.attributes.color) c.geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
    const col = c.geo.attributes.color;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i), lz = pos.getZ(i);
      const m = 0.82 + 0.36 * fbm2((lx + c.base) * 0.06 + 2.2, lz * 0.06 + 7.7, 3);
      col.setXYZ(i, m, m * 0.97, m * 0.92);
    }
    col.needsUpdate = true;
    pos.needsUpdate = true; uv.needsUpdate = true;
    c.geo.computeVertexNormals();
    c.seeded = c.base;
  }
  chunks.forEach(fillChunk);
  world.chunks = chunks;

  /* ---------- props (instanced, few draw calls) ---------- */
  const propRoot = new THREE.Group(); scene.add(propRoot);
  const rockGeos = [];
  for (let k = 0; k < 3; k++) {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = V3(p.getX(i), p.getY(i), p.getZ(i));
      const d = 1 + 0.42 * (fbm2(v.x * 1.7 + k * 9, v.y * 1.7 + v.z * 2.3, 4) - 0.5) + 0.2 * (n2(v.z * 4 + k, v.x * 4) - 0.5);
      p.setXYZ(i, v.x * d, v.y * d * 0.72, v.z * d);
    }
    g.computeVertexNormals();
    rockGeos.push(g);
  }
  const rockMat = new THREE.MeshLambertMaterial({ color: 0xa89078 });
  const boneGeos = [];
  for (let k = 0; k < 4; k++) {
    const parts = [];
    if (k === 0) parts.push(vertebra({ centrum: 0.3, cr: 0.16, spineH: 0.3, spineT: 0.06, transW: 0.3, chevD: 0.1, seed: 900 }));
    else if (k === 1) parts.push(shaft(V3(-0.5, 0, 0), V3(0.5, 0.05, 0), 0.09, 0.08, { knob: 1.5, bend: 0.06, side: V3(0, 1, 0) }));
    else if (k === 2) parts.push(tube({ pts: [V3(-0.6, 0, 0), V3(-0.2, 0.16, 0.1), V3(0.3, 0.2, -0.05), V3(0.6, 0.06, 0)], rad: t => 0.05 * (1 - 0.5 * t), radial: 7, seed: 903 }));
    else parts.push(merge([shaft(V3(-0.35, 0, 0), V3(0.3, 0, 0), 0.07, 0.06, { knob: 1.4 }), shaft(V3(0.3, 0, 0), V3(0.55, -0.25, 0.1), 0.05, 0.04, { knob: 1.3 })]));
    boneGeos.push(merge(parts.map(g2 => tint(g2, 0xcbbd9e, 0.1, k))));
  }
  const boneMat = new THREE.MeshLambertMaterial({ vertexColors: true });

  const rnd = (a, b) => a + Math.random() * (b - a);
  const insts = [];   // {mesh, items:[{x,y,z,ry,s}], rate}
  function makeInst(geo, mat, count, placer, rate) {
    const m = new THREE.InstancedMesh(geo, mat, count);
    m.castShadow = false; m.receiveShadow = true;
    m.frustumCulled = false;
    const items = [];
    for (let i = 0; i < count; i++) items.push(placer(i));
    propRoot.add(m);
    const rec = { mesh: m, items, rate };
    insts.push(rec);
    return rec;
  }
  const M4 = new THREE.Matrix4(), QQ = new THREE.Quaternion(), EE = new THREE.Euler(), PP = new THREE.Vector3(), SS = new THREE.Vector3();
  function writeInst(rec) {
    for (let i = 0; i < rec.items.length; i++) {
      const it = rec.items[i];
      EE.set(it.rx || 0, it.ry, it.rz || 0); QQ.setFromEuler(EE);
      PP.set(it.x, it.y, it.z); SS.setScalar(it.s);
      M4.compose(PP, QQ, SS);
      rec.mesh.setMatrixAt(i, M4);
    }
    rec.mesh.instanceMatrix.needsUpdate = true;
  }
  const rockPlace = near => (i) => {
    const z = near ? rnd(-16, 16) : (Math.random() < 0.35 ? rnd(-14, 14) : (Math.random() < 0.5 ? rnd(-90, -16) : rnd(16, 90)));
    const x = rnd(-SPAN / 2, SPAN / 2);
    const sc = near ? rnd(0.05, 0.22) : rnd(0.25, 1.4) * (Math.abs(z) > 16 ? 2.2 : 1);
    return { x, y: groundHeight(x, z) - sc * 0.2, z, ry: rnd(0, 6.28), rx: rnd(-0.2, 0.2), rz: rnd(-0.2, 0.2), s: sc };
  };
  const rockInsts = rockGeos.map((g, k) => makeInst(g, rockMat, 16, rockPlace(false), 1));
  const pebbleInsts = rockGeos.map((g, k) => makeInst(g, rockMat, 26, rockPlace(true), 1));
  const boneInsts = boneGeos.map((g, k) => makeInst(g, boneMat, 7, (i) => {
    const z = (Math.random() < 0.6 ? rnd(-12, 12) : (Math.random() < 0.5 ? rnd(-40, -13) : rnd(13, 40)));
    const x = rnd(-SPAN / 2, SPAN / 2);
    const sc = rnd(0.7, 1.4);
    return { x, y: groundHeight(x, z) - sc * 0.15, z, ry: rnd(0, 6.28), rx: rnd(-0.25, 0.25), rz: rnd(-0.25, 0.25), s: sc };
  }, 1));
  [...rockInsts, ...pebbleInsts, ...boneInsts].forEach(writeInst);

  // dry branches from the library, merged into one instanced mesh
  const gl = new GLTFLoader();
  try {
    const br = await gl.loadAsync('./assets/models/branches_lite.glb');
    const parts = []; let bmat = null;
    br.scene.updateMatrixWorld(true);
    br.scene.traverse(o => { if (o.isMesh) { const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); if (o.material.map) bmat = o.material; parts.push(g); } });
    const mergedB = mergeGeometries(parts, false);
    if (mergedB) {
      const rec = makeInst(mergedB, bmat || rockMat, 6, (i) => {
        const z = (Math.random() < 0.5 ? rnd(-13, 13) : (Math.random() < 0.5 ? rnd(-45, -14) : rnd(14, 45)));
        const x = rnd(-SPAN / 2, SPAN / 2);
        return { x, y: groundHeight(x, z) - 0.05, z, ry: rnd(0, 6.28), s: rnd(0.8, 1.6) };
      }, 1);
      writeInst(rec);
    }
  } catch (e) { console.warn('branches', e); }

  // distant buttes merged into a single mesh
  const butteMat = new THREE.MeshLambertMaterial({ color: 0x74553c, vertexColors: false });
  {
    const geos = [];
    for (let i = 0; i < 7; i++) {
      const hgt = rnd(20, 46), rad = rnd(18, 40);
      const g = new THREE.CylinderGeometry(rad * rnd(0.5, 0.75), rad, hgt, 26, 9, true);
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const vx = p.getX(k), vy = p.getY(k), vz = p.getZ(k);
        const t = (vy + hgt / 2) / hgt;
        const d = 1 + 0.3 * (fbm2(vx * 0.06 + i * 7, vz * 0.06 + vy * 0.05, 4) - 0.5) + 0.12 * (n2(vz * 0.2 + i, vy * 0.15) - 0.5);
        const terrace = 1 + 0.022 * Math.sin(t * 16 + i);
        p.setXYZ(k, vx * d * terrace, vy, vz * d * terrace);
      }
      g.computeVertexNormals();
      const z = (i % 2 ? 1 : -1) * rnd(110, 170);
      const x = -140 + i * 45 + rnd(-15, 15);
      g.translate(x, groundHeight(x, z) + hgt * 0.3, z);
      geos.push(g);
    }
    const bm = new THREE.Mesh(mergeGeometries(geos, false), butteMat);
    bm.frustumCulled = false;
    propRoot.add(bm);
    world.buttes = bm;
  }

  /* ---------- dust ---------- */
  const DN = 700;
  const dpos = new Float32Array(DN * 3), dseed = new Float32Array(DN);
  for (let i = 0; i < DN; i++) {
    dpos[i * 3] = rnd(-40, 40); dpos[i * 3 + 1] = rnd(0.05, 7); dpos[i * 3 + 2] = rnd(-30, 30);
    dseed[i] = Math.random() * 100;
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const cx = cv.getContext('2d');
  const grd = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,236,205,0.9)'); grd.addColorStop(0.4, 'rgba(255,225,185,0.35)'); grd.addColorStop(1, 'rgba(255,220,180,0)');
  cx.fillStyle = grd; cx.fillRect(0, 0, 64, 64);
  const dtex = new THREE.CanvasTexture(cv);
  const dmat = new THREE.PointsMaterial({ size: 0.14, map: dtex, transparent: true, opacity: 0.5, depthWrite: false, color: 0xffe6c0, sizeAttenuation: true });
  const dust = new THREE.Points(dg, dmat);
  dust.frustumCulled = false;
  scene.add(dust);

  /* ---------- fake contact shadows ---------- */
  const blobCv = document.createElement('canvas'); blobCv.width = blobCv.height = 128;
  const bx = blobCv.getContext('2d');
  const bg = bx.createRadialGradient(64, 64, 4, 64, 64, 62);
  bg.addColorStop(0, 'rgba(40,26,16,0.85)'); bg.addColorStop(0.55, 'rgba(40,26,16,0.4)'); bg.addColorStop(1, 'rgba(40,26,16,0)');
  bx.fillStyle = bg; bx.fillRect(0, 0, 128, 128);
  const blobTex = new THREE.CanvasTexture(blobCv);
  const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.75 });
  world.makeBlob = function (sx, sz) {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, blobMat);
    m.scale.set(sx, 1, sz);
    m.renderOrder = 2;
    scene.add(m);
    return m;
  };
  world.placeBlob = function (m, x, z, lift, sx, sz) {
    const k = clamp(1 - lift / 1.2, 0, 1);
    m.visible = k > 0.03;
    m.position.set(x, groundHeight(x, z) + 0.03, z);
    m.scale.set(sx * (1 + (1 - k) * 0.5), 1, sz * (1 + (1 - k) * 0.5));
    m.material = blobMat;
    m.userData.op = k;
  };

  /* ---------- update ---------- */
  world.update = function (dt, v, time) {
    world.scroll += v * dt;
    for (const c of chunks) {
      c.base -= v * dt;
      if (c.base < -SPAN / 2) { c.base += SPAN; fillChunk(c); }
      c.mesh.position.x = c.base;
    }
    for (const rec of insts) {
      let moved = false;
      for (const it of rec.items) {
        it.x -= v * dt;
        if (it.x < -SPAN * 0.32) {
          it.x += SPAN * 0.64;
          const z = (Math.random() < 0.4 ? rnd(-14, 14) : (Math.random() < 0.5 ? rnd(-60, -15) : rnd(15, 60)));
          it.z = z; it.y = groundHeight(it.x, z) - it.s * 0.2; it.ry = rnd(0, 6.28);
          moved = true;
        } else moved = true;
      }
      if (moved) writeInst(rec);
    }
    if (world.buttes) {
      world.buttes.position.x -= v * 0.3 * dt;
      if (world.buttes.position.x < -160) world.buttes.position.x += 320;
    }
    // dust drift
    const p = dg.attributes.position;
    for (let i = 0; i < DN; i++) {
      let x = p.getX(i) - (v * 0.85 + 0.35 + dseed[i] * 0.01) * dt;
      let y = p.getY(i) + Math.sin(time * 0.7 + dseed[i]) * 0.12 * dt;
      let z = p.getZ(i) + Math.cos(time * 0.5 + dseed[i] * 1.7) * 0.2 * dt;
      if (x < -40) { x += 80; y = rnd(0.05, 7); z = rnd(-30, 30); }
      p.setXYZ(i, x, y, z);
    }
    p.needsUpdate = true;
    // shadow frustum follows action
    sun.position.set(38, 21, 46);
    sun.target.position.set(0, 2, 0);
    sun.target.updateMatrixWorld();
  };
  return world;
}
