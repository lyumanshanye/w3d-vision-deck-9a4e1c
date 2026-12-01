// Cell-scale scenery: the cell, its neighbours, nucleus, distant mitochondria, microtubule network,
// lipid-bilayer patches for the three membrane crossings and the drifting cytoplasmic crowd.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { C, sdMito } from './config.js';
import { makeMat, makePoints, softTexture } from './materials.js';
import { mulberry32, smoothstep, clamp } from './util.js';

const V3 = THREE.Vector3;
function colorize(g, r, gg, b) { const n = g.attributes.position.count; const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = gg; a[i * 3 + 2] = b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
let _lipFull, _lipHead;
function lipidGeo(tails) {
  if (tails && _lipFull) return _lipFull; if (!tails && _lipHead) return _lipHead;
  const head = new THREE.IcosahedronGeometry(1.1, tails ? 1 : 0); head.deleteAttribute('uv');
  const p = head.attributes.position, nrm = head.attributes.normal;
  for (let i = 0; i < p.count; i++) { const l = Math.hypot(p.getX(i), p.getY(i), p.getZ(i)); nrm.setXYZ(i, p.getX(i) / l, p.getY(i) / l, p.getZ(i) / l); }
  colorize(head, 1, 1, 1);
  if (!tails) return (_lipHead = mergeVertices(head));
  const parts = [head];
  for (const sx of [-0.42, 0.42]) { const t = new THREE.CylinderGeometry(0.3, 0.17, 2.3, 3, 1, true).toNonIndexed(); t.deleteAttribute('uv'); t.translate(sx, -1.85, 0); colorize(t, 0.9, 0.72, 0.42); parts.push(t); }
  return (_lipFull = mergeVertices(mergeGeometries(parts)));
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new V3(1, 1, 1), _p = new V3(), _c = new THREE.Color();

export function makeLipidPatch({ hw, hh, spacing = 2.15, curveR = 0, exclude = [], tintOut = 0x8fbfe0, tintIn = 0x7fa8cc, tailR = 14.5, seed = 1, part, backTint = 0x6b5638 }) {
  const rng = mulberry32(seed); const full = [], heads = [];
  for (const leaf of [1, -1]) {
    const dyRow = spacing * 0.866; let row = 0;
    for (let y = -hh; y <= hh; y += dyRow, row++) {
      for (let x = -hw + (row % 2) * spacing * 0.5 + (leaf < 0 ? 0.6 : 0); x <= hw; x += spacing) {
        const jx = x + (rng() - 0.5) * spacing * 0.3, jy = y + (rng() - 0.5) * spacing * 0.3;
        if (exclude.some(e => Math.hypot(jx - e.x, jy - e.y) < e.r)) continue;
        const z = curveR ? Math.sqrt(curveR * curveR - jx * jx) - curveR : 0;
        const item = { x: jx, y: jy, z: z + leaf * 2.55 + (rng() - 0.5) * 0.35, leaf, tilt: (rng() - 0.5) * 0.3, tilt2: (rng() - 0.5) * 0.3, spin: rng() * 6.28, shade: 0.74 + rng() * 0.2, alt: rng() < 0.1 };
        (Math.hypot(jx, jy) < tailR ? full : heads).push(item);
      }
    }
  }
  const group = new THREE.Group(); const cOut = new THREE.Color(tintOut), cIn = new THREE.Color(tintIn), cAlt = new THREE.Color(0xd9c27c);
  const sets = [[full, true, 0], [heads.filter(h => h.leaf > 0), false, 1], [heads.filter(h => h.leaf < 0), false, -1]]; group.userData.leaves = [];
  for (const [list, tails, leaf] of sets) {
    if (!list.length) continue;
    const im = new THREE.InstancedMesh(lipidGeo(tails), makeMat({ vertexColors: true, jitter: 0.13, part, rim: 0.3, spec: 0.3, hq: tails }), list.length);
    list.forEach((it, i) => {
      _e.set(it.leaf > 0 ? Math.PI / 2 + it.tilt : -Math.PI / 2 + it.tilt, it.tilt2, it.spin, 'ZYX');   // lipid +y -> ±z
      _q.setFromEuler(_e); _p.set(it.x, it.y, it.z); _m.compose(_p, _q, _s); im.setMatrixAt(i, _m);
      _c.copy(it.alt ? cAlt : (it.leaf > 0 ? cOut : cIn)).multiplyScalar(it.shade); im.setColorAt(i, _c);
    });
    im.computeBoundingSphere(); group.add(im); if (leaf) group.userData.leaves.push({ im, leaf });
  }
  // an opaque sheet in the hydrophobic core, so nothing shows through the gaps between head groups
  const back = new THREE.Mesh(new THREE.PlaneGeometry(2 * hw + 1.6, 2 * hh + 1.6), makeMat({ tint: backTint, side: THREE.DoubleSide, hole: new THREE.Vector4(0, 0, 0, 0), rim: 0.05, spec: 0 }));
  group.add(back); group.userData.backHole = back.material.uniforms.uHole.value;
  group.userData.count = full.length + heads.length;
  return group;
}

// show only the head-group carpet of the leaflet that faces the camera (the other one is hidden behind it)
export function cullPatch(group, camera) {
  const dz = camera.position.z - group.position.z;
  for (const l of group.userData.leaves) l.im.visible = l.leaf > 0 ? dz > -1.5 : dz < 1.5;
}

export class World {
  constructor(ctx) {
    const { scene, models, tex } = ctx; this.ctx = ctx;
    const rng = mulberry32(99);
    this.cellGroup = new THREE.Group(); this.nearGroup = new THREE.Group(); this.crowdGroup = new THREE.Group(); this.patchGroup = new THREE.Group();
    scene.add(this.cellGroup, this.nearGroup, this.crowdGroup, this.patchGroup);
    const E = C.E, cc = C.cellC, R = C.cellR;

    // ---- the cell: a translucent shell so organelles show through from outside
    const sg = new THREE.SphereGeometry(R, 120, 72); const pos = sg.attributes.position; const d = new V3();
    for (let i = 0; i < pos.count; i++) {
      d.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
      const n = Math.sin(d.x * 5.1 + 1.3) * Math.sin(d.y * 4.3 + 0.4) + 0.6 * Math.sin(d.z * 7.7 + d.x * 3.1) + 0.35 * Math.sin(d.y * 11.0 + d.z * 9.0 + 2.0);
      const wx = cc.x + d.x * R - E.x, wy = cc.y + d.y * R - E.y, wz = cc.z + d.z * R - E.z;
      const amp = 150 * smoothstep(700, 3200, Math.hypot(wx, wy, wz));
      const rr2 = R + amp * n; pos.setXYZ(i, d.x * rr2, d.y * rr2, d.z * rr2);
    }
    sg.computeVertexNormals();
    this.partPlasma = { value: 0 };
    const shellOpts = { ghost: true, ghostBase: 0.22, ghostRim: 0.75, transparent: true, depthWrite: false, side: THREE.FrontSide, tint: 0x62a9db, map: tex.lipid, hole: new THREE.Vector4(E.x, E.y, 25.6, 25.6), rim: 0.9, fogMul: 0.6 };
    this.shellFar = makeMat({ ...shellOpts, mapG: true, texScale: 2 * Math.PI * R / 2500, texScaleY: Math.PI * R / 2500 });      // cloudy mottling from afar
    this.shellNear = makeMat({ ...shellOpts, texScale: 2 * Math.PI * R / 28, texScaleY: Math.PI * R / 28 });                        // lipid head groups up close
    this.shellMat = this.shellFar;
    this.shell = new THREE.Mesh(sg, this.shellMat); this.shell.position.copy(cc); this.shell.renderOrder = 3; this.cellGroup.add(this.shell);

    // ---- nucleus and its nucleolus hint
    const nuc = new THREE.Mesh(new THREE.SphereGeometry(2300, 64, 40), makeMat({ tint: 0x7d62cf, rim: 0.8 }));
    nuc.position.copy(cc).add(new V3(-500, -450, -500)); this.interior = new THREE.Group(); this.cellGroup.add(this.interior); this.interior.add(nuc); this.nucleus = nuc;

    // ---- distant mitochondria
    const cg = new THREE.CapsuleGeometry(250, 660, 6, 14); const N_M = 18;
    const fm = new THREE.InstancedMesh(cg, makeMat({ tint: 0xe58a48, rim: 0.7 }), N_M); let k = 0, guard = 0;
    while (k < N_M && guard++ < 4000) {
      _p.set(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1).normalize().multiplyScalar(3000 + rng() * 2300).add(cc);
      if (_p.distanceTo(nuc.position) < 2900 || _p.length() < 1900 || Math.hypot(_p.x - E.x, _p.y - E.y) < 900 && _p.z > 0) continue;
      _e.set(rng() * 6.28, rng() * 6.28, rng() * 6.28); _q.setFromEuler(_e); _s.setScalar(0.8 + rng() * 0.5); _m.compose(_p, _q, _s); fm.setMatrixAt(k, _m);
      _c.setHSL(0.06 + rng() * 0.03, 0.7, 0.5 + rng() * 0.1); fm.setColorAt(k, _c); k++;
    }
    _s.set(1, 1, 1); fm.count = k; this.interior.add(fm);

    // ---- microtubule network radiating from the centrosome (lines far away, tubes nearby)
    const centro = cc.clone().add(new V3(1100, 900, 2500)); const lines = []; const tubeGeos = [];
    for (let i = 0; i < 46; i++) {
      const end = new V3(rng() * 2 - 1, rng() * 2 - 1, rng() * 2 - 1).normalize().multiplyScalar(R * 0.93).add(cc);
      const mid = centro.clone().lerp(end, 0.5).add(new V3((rng() - 0.5) * 1500, (rng() - 0.5) * 1500, (rng() - 0.5) * 1500));
      const curve = new THREE.QuadraticBezierCurve3(centro, mid, end); const pts = curve.getPoints(18);
      if (pts.some(q => q.distanceTo(nuc.position) < 2350)) continue;
      for (let j = 0; j < pts.length - 1; j++) lines.push(pts[j].x, pts[j].y, pts[j].z, pts[j + 1].x, pts[j + 1].y, pts[j + 1].z);
      const route = [[120, 140, 1765], [-60, 200, 1150], [-230, 250, 640], [330, 400, 1120], [180, 230, 720], [27, 48, 307]];
      const near = pts.some(q => q.length() < 2600); const hits = curve.getPoints(90).some(q => route.some(r => Math.hypot(q.x - r[0], q.y - r[1], q.z - r[2]) < 330) || sdMito(q) < 140 || Math.hypot(q.y - C.MT.y - 30, q.z - C.MT.z) < 190 || Math.hypot(q.x - E.x, q.y - E.y) < 160 && q.z > 300);
      if (near && !hits && tubeGeos.length < 9) tubeGeos.push(new THREE.TubeGeometry(curve, 40, 12.5, 5, false));
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    this.mtLines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x79e0a6, transparent: true, opacity: 0.5, fog: false })); this.cellGroup.add(this.mtLines);
    if (tubeGeos.length) { this.mtTubes = new THREE.Mesh(mergeGeometries(tubeGeos), makeMat({ tint: 0x62c088, rim: 0.5 })); this.nearGroup.add(this.mtTubes); }

    // ---- vesicles drifting in the cytoplasm
    const vg = new THREE.IcosahedronGeometry(1, 1); { const pa = vg.attributes.position, na = vg.attributes.normal; for (let i = 0; i < pa.count; i++) na.setXYZ(i, pa.getX(i), pa.getY(i), pa.getZ(i)); } vg.deleteAttribute('uv'); const vgi = mergeVertices(vg); const vn = 46; const ves = new THREE.InstancedMesh(vgi, makeMat({ rim: 0.8 }), vn); k = 0; guard = 0;
    while (k < vn && guard++ < 3000) {
      _p.set((rng() - 0.5) * 3600, (rng() - 0.5) * 3000, rng() * 2300 - 500);
      if (sdMito(_p) < 150 || Math.hypot(_p.y - C.MT.y - 30, _p.z - C.MT.z) < 200 || _p.z > E.z - 120 || Math.hypot(_p.x - E.x * 0.5, _p.y - 80) < 230) continue;
      _s.setScalar(28 + rng() * 45); _q.identity(); _m.compose(_p, _q, _s); ves.setMatrixAt(k, _m);
      _c.setHSL(0.5 + rng() * 0.3, 0.45, 0.6); ves.setColorAt(k, _c); k++;
    }
    _s.set(1, 1, 1); ves.count = k; this.nearGroup.add(ves);

    // ---- neighbouring cells + extracellular specks
    const ng = new THREE.SphereGeometry(1, 40, 24); const neigh = [[-12600, 2500, 1200, 6400], [12300, -3600, -800, 6300], [1500, 12400, -1500, 6000], [-2000, -12600, 500, 6500], [9000, 8600, -6000, 5600], [-9500, -7500, -5600, 5800]];
    const nmat = makeMat({ ghost: true, ghostBase: 0.1, ghostRim: 0.55, transparent: true, depthWrite: false, tint: 0x4d86b8, rim: 0.7, fogMul: 0.5 });
    this.neighbours = new THREE.Group(); this.cellGroup.add(this.neighbours);
    for (const [x, y, z, r] of neigh) { const m = new THREE.Mesh(ng, nmat); m.position.set(cc.x + x, cc.y + y, cc.z + z); m.scale.setScalar(r); m.renderOrder = 2; this.neighbours.add(m); }
    const dust = makePoints(700, softTexture('rgba(190,225,255,1)', 'rgba(150,200,255,0)'), { additive: true, maxPx: 14, minPx: 1, fog: 0.4 });
    { const u = dust.userData; for (let i = 0; i < 700; i++) { u.pos[i * 3] = E.x + (rng() - 0.5) * 26000; u.pos[i * 3 + 1] = E.y + (rng() - 0.5) * 20000; u.pos[i * 3 + 2] = E.z + 300 + rng() * 24000; u.size[i] = 50 + rng() * 160; u.alpha[i] = 0.25 + rng() * 0.5; } dust.commit(700); }
    this.cellGroup.add(dust); this.dust = dust;

    // ---- plasma-membrane close-up: lipid patch with embedded proteins, plus proteins dotted around
    const emb = [{ x: -17, y: 12, r: 5.0, g: 'mp_a', c: 0x79d2a6 }, { x: 19, y: -13, r: 4.0, g: 'mp_b', c: 0xe6c36a }, { x: 13, y: 19, r: 4.6, g: 'mp_c', c: 0xb596e8 }, { x: -14, y: -19, r: 4.0, g: 'mp_b', c: 0xe89a7a }];
    const patch = makeLipidPatch({ hw: 27, hh: 27, exclude: emb, seed: 5, tailR: 12.5, part: this.partPlasma, tintOut: 0x7fb2d9, tintIn: 0x6f9fca, backTint: 0x5688bd });
    patch.position.copy(E); this.patchGroup.add(patch); this.plasmaPatch = patch;
    this.embMats = [];
    for (const e of emb) { const m = new THREE.Mesh(models[e.g], makeMat({ vertexColors: true, tint: e.c })); m.position.set(E.x + e.x, E.y + e.y, E.z); m.rotation.x = Math.PI / 2; m.rotation.z = rng() * 6; this.patchGroup.add(m); }
    const types = ['mp_a_lo', 'mp_b_lo', 'mp_c_lo']; const per = 36;
    types.forEach((t, ti) => {
      const im = new THREE.InstancedMesh(models[t], makeMat({ vertexColors: true, rim: 0.5 }), per);
      for (let i = 0; i < per; i++) {
        let x, y; do { const a = rng() * 6.28, r = 36 + Math.pow(rng(), 0.7) * 900; x = Math.cos(a) * r; y = Math.sin(a) * r; } while (Math.abs(x) < 36 && Math.abs(y) < 36);
        _p.set(E.x + x - cc.x, E.y + y - cc.y, 0); _p.z = Math.sqrt(R * R - _p.x * _p.x - _p.y * _p.y); const nrm = _p.clone().normalize(); _p.add(cc);
        _q.setFromUnitVectors(new V3(0, 1, 0), nrm); _q.multiply(new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), rng() * 6.28)); _m.compose(_p, _q, _s); im.setMatrixAt(i, _m);
        _c.setHSL([0.42, 0.12, 0.74][ti] + (rng() - 0.5) * 0.08, 0.5, 0.62); im.setColorAt(i, _c);
      }
      im.frustumCulled = false; this.patchGroup.add(im);
    });

    // ---- cytoplasmic crowd: soluble proteins in a box that wraps around the camera
    this.wrapCenter = new V3(); const half = 330;
    const wrap = { center: this.wrapCenter, half, mito: new THREE.Vector4(C.M.MY, C.M.HC, C.M.RO, 0), track: new THREE.Vector4(C.MT.y + 35, C.MT.z, E.z, 0) };
    const pal = [0x5f9ea0, 0x7a8fb8, 0x8fae7a, 0xa58fc0, 0xc0a070, 0x6fb0c8, 0xb07f8f];
    ['blob_a', 'blob_b', 'blob_c'].forEach((t, ti) => {
      const n = [90, 50, 30][ti]; const im = new THREE.InstancedMesh(models[t], makeMat({ vertexColors: true, wrap, jitter: 0.9, rim: 0.45, spec: 0.12 }), n);
      for (let i = 0; i < n; i++) {
        _p.set((rng() - 0.5) * 2 * half, (rng() - 0.5) * 2 * half, (rng() - 0.5) * 2 * half); _e.set(rng() * 6.28, rng() * 6.28, rng() * 6.28); _q.setFromEuler(_e);
        _s.setScalar(0.75 + rng() * 0.8); _m.compose(_p, _q, _s); im.setMatrixAt(i, _m); _c.set(pal[Math.floor(rng() * pal.length)]).multiplyScalar(0.8 + rng() * 0.3); im.setColorAt(i, _c);
      }
      _s.set(1, 1, 1); im.frustumCulled = false; this.crowdGroup.add(im);
    });
  }

  update(dt, camera, z) {
    // z: zone info from main ({dCell, dMito, inMito, sliced})
    const E = C.E;
    camera.getWorldDirection(_p); const facing = _p.x * (E.x - camera.position.x) + _p.y * (E.y - camera.position.y) + _p.z * (E.z - camera.position.z);
    this.cellGroup.visible = z.cyto;
    this.shell.visible = z.dCell > -150 || (z.dCell > -2600 && facing > 0);       // from deep inside the cell the far wall is lost in the haze
    this.neighbours.visible = z.dCell > -100;
    this.interior.visible = !(z.dCell > 30 && z.dCell < 260) && !(z.dMito < 380 && _p.z < -0.5);   // hidden where the membrane or the mitochondrion blocks the view anyway
    this.nearGroup.visible = z.dCell < 1500 && z.cyto;
    this.mtLines.visible = z.dCell > -200;
    this.dust.visible = z.dCell > -50;
    this.crowdGroup.visible = z.dCell < 60 && z.cyto;
    const dE = camera.position.distanceTo(E);
    this.patchGroup.visible = dE < (z.dCell > 0 ? 2600 : 520) && z.dMito > 0;
    this.plasmaPatch.visible = dE < 700;
    const mat = Math.abs(z.dCell) < 520 ? this.shellNear : this.shellFar; if (this.shell.material !== mat) this.shell.material = mat; this.shellMat = mat;
    const side = z.dCell > 0 ? THREE.FrontSide : THREE.BackSide; if (mat.side !== side) { mat.side = side; mat.needsUpdate = true; }
    mat.uniforms.uHole.value.z = mat.uniforms.uHole.value.w = this.plasmaPatch.visible && this.patchGroup.visible ? 25.6 : 0;
    mat.uniforms.uGhostBase.value = z.dCell > 0 ? 0.2 + 0.72 * smoothstep(3500, 250, z.dCell) : 0.55;
    // lipids part around the camera as it pushes through
    const lateral = Math.hypot(camera.position.x - E.x, camera.position.y - E.y);
    this.partPlasma.value = 6.5 * smoothstep(30, 9, Math.abs(camera.position.z - E.z)) * smoothstep(26, 8, lateral);
    camera.getWorldDirection(_p); this.wrapCenter.copy(camera.position).addScaledVector(_p, 190);
    if (this.plasmaPatch.visible) { cullPatch(this.plasmaPatch, camera); const h = this.plasmaPatch.userData.backHole; h.x = E.x; h.y = E.y; h.z = h.w = this.partPlasma.value * 0.9; }
  }
}
