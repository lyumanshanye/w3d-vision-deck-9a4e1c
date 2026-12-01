// NOVA STRIKE pinball — three.js visuals built from the shared layout.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { UNIT, BALL_R, DEG } from './layout.js';
import { drawPlayfield, playfieldExtents, drawCard, drawBumperCap, drawTargetFace, Backglass } from './art.js';

const ni = (g) => (g.index ? g.toNonIndexed() : g);
function boxG(cx, cy, cz, sx, sy, sz, rotY = 0) { const g = new THREE.BoxGeometry(sx, sy, sz); if (rotY) g.rotateY(rotY); g.translate(cx, cy, cz); return ni(g); }
function cylG(x, y0, z, r, h, seg = 18, rTop = r) { const g = new THREE.CylinderGeometry(rTop, r, h, seg); g.translate(x, y0 + h / 2, z); return ni(g); }
function wallG(a, b, t, h, y0, capA, capB, seg = 14) {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), out = [boxG((a[0] + b[0]) / 2, y0 + h / 2, (a[1] + b[1]) / 2, len, h, t, Math.atan2(-dz, dx))];
  if (capA) out.push(cylG(a[0], y0, a[1], t / 2, h, seg)); if (capB) out.push(cylG(b[0], y0, b[1], t / 2, h, seg)); return out;
}
function shapeOf(pts) { const s = new THREE.Shape(); pts.forEach((p, i) => (i ? s.lineTo(p[0], -p[1]) : s.moveTo(p[0], -p[1]))); s.closePath(); return s; }
function prismG(pts, y0, y1, bevel = 0) {
  const g = new THREE.ExtrudeGeometry(shapeOf(pts), { depth: y1 - y0 - bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 24 });
  g.rotateX(-Math.PI / 2); g.translate(0, y0, 0); return ni(g);
}
function expandPoly(pts, d) {  // offset a convex polygon outward
  let cx = 0, cz = 0; pts.forEach((p) => { cx += p[0]; cz += p[1]; }); cx /= pts.length; cz /= pts.length;
  return pts.map((p) => { const l = Math.hypot(p[0] - cx, p[1] - cz) || 1; return [p[0] + (p[0] - cx) / l * d, p[1] + (p[1] - cz) / l * d]; });
}
function quadG(p0, p1, p2, p3) {   // two triangles, non-indexed with normals/uv
  const g = new THREE.BufferGeometry(); const v = [p0, p1, p2, p0, p2, p3].flat();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2)); g.computeVertexNormals(); return g;
}
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const q = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.55, 'rgba(255,255,255,0.75)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const SOLID = { black: 0x0b0c14, rubberBlack: 0x17171c, rubberRed: 0xd2222c, rubberWhite: 0xe9e6dc, white: 0xf2efe6, plasticDark: 0x14143a, apron: 0x2a34a0, rampTrim: 0xffc928, skirtBlue: 0x2f8fff };
const PLASTIC = { guide: 0x30e4ff, plasticPink: 0xff48b8, plasticYellow: 0xffcc22 };
const _c = new THREE.Color();
function tint(g, hex) { _c.set(hex); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
const tex = (canvas, aniso = 4) => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return t; };

export class TableView {
  constructor(L, opts = {}) {
    this.L = L; this.opts = opts;
    const root = this.root = new THREE.Group(); root.name = 'pinball-table';
    root.scale.setScalar(UNIT); root.rotation.x = L.slopeDeg * DEG;
    const centre = new THREE.Vector3((L.XL + L.XR) / 2, 0, L.Z1 / 2).multiplyScalar(UNIT).applyEuler(root.rotation);
    this.playfieldHeight = opts.height ?? 0.94;
    root.position.set(0, this.playfieldHeight, 0).sub(centre);
    root.updateMatrixWorld(true);
    this.glowTex = glowTexture();
    this.mats = this.makeMaterials(opts);
    this.staticGeo = {};      // material key -> geometries
    this.dyn = {};
    this.buildCabinet(); this.buildPlayfield(); this.buildWalls(); this.buildRamp(); this.buildBumpers(); this.buildTargets();
    this.buildSlings(); this.buildFlippers(); this.buildPlunger(); this.buildInserts(); this.buildBall(); this.flushStatic();
  }
  toWorld(x, y, z, out = new THREE.Vector3()) { return out.set(x, y, z).applyMatrix4(this.root.matrixWorld); }
  add(key, geo) {
    // matte/plastic parts are merged into two vertex-coloured meshes to keep the draw-call count low
    const list = Array.isArray(geo) ? geo : [geo]; let bucket = key;
    if (key in SOLID) { bucket = 'solid'; list.forEach((g) => tint(g, SOLID[key])); } else if (key in PLASTIC) { bucket = 'plastics'; list.forEach((g) => tint(g, PLASTIC[key])); }
    (this.staticGeo[bucket] = this.staticGeo[bucket] || []).push(...list);
  }
  flushStatic() {
    for (const key in this.staticGeo) {
      const m = this.mats[key]; if (!m) throw new Error('no material ' + key);
      const mesh = new THREE.Mesh(mergeGeometries(this.staticGeo[key], false), m); mesh.name = 'static-' + key;
      mesh.castShadow = !m.transparent && key !== 'cabinet'; mesh.receiveShadow = !m.transparent; if (m.transparent) mesh.renderOrder = m.userData.order || 2;
      if (key === 'cabinet') mesh.renderOrder = 5;      // drawn after the playfield so hidden pixels are rejected early
      this.root.add(mesh);
    }
    this.staticGeo = {};
  }

  makeMaterials(opts) {
    // Software WebGL pays dearly for image-based PBR lighting, so only real metal gets an environment
    // reflection (single cube lookup); plastics use Phong highlights and matte parts use Lambert.
    const env = opts.envMap || null;
    const Ph = (o) => new THREE.MeshPhongMaterial(o), La = (o) => new THREE.MeshLambertMaterial(o);
    const metal = (color, refl, shin = 90) => Ph({ color, specular: 0xffffff, shininess: shin, envMap: env, combine: THREE.MixOperation, reflectivity: env ? refl : 0 });
    const wood = opts.woodTex || null;
    const m = {
      chrome: metal(0xdfe6f0, 0.82, 140),
      steel: metal(0x9aa6ba, 0.5, 60),
      cabinet: La({ color: 0x1c1650 }),
      wood: Ph({ color: wood ? 0x7a6a62 : 0x3b2a22, map: wood, specular: 0x222222, shininess: 25 }),
      rubberWhite: La({ color: 0xe9e6dc }),
      rampFloor: Ph({ color: 0x35d6ff, emissive: 0x0b4c8c, emissiveIntensity: 0.5, specular: 0xffffff, shininess: 120, transparent: true, opacity: 0.46, side: THREE.DoubleSide, depthWrite: false }),
      rampWall: Ph({ color: 0xbfefff, emissive: 0x1a4a7a, emissiveIntensity: 0.35, specular: 0xffffff, shininess: 120, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false }),
      solid: Ph({ color: 0xffffff, vertexColors: true, specular: 0x3a3a44, shininess: 35 }),
      plastics: Ph({ color: 0xffffff, vertexColors: true, emissive: 0x2a1030, emissiveIntensity: 1.0, specular: 0xffffff, shininess: 90, transparent: true, opacity: 0.86 }),
    };
    m.plastics.userData.order = 3;
    m.rampFloor.userData.order = 4; m.rampWall.userData.order = 5;
    return m;
  }

  // ---------------------------------------------------------------- cabinet
  buildCabinet() {
    const L = this.L, A = L.ARCH, pad = 0.6;
    // rail frame with the arch cut out (one extruded piece)
    const sh = new THREE.Shape(); const x0 = L.XL - pad, x1 = L.XR + pad, z0 = -pad, z1 = L.Z1 + pad;
    sh.moveTo(x0, -z0); sh.lineTo(x1, -z0); sh.lineTo(x1, -z1); sh.lineTo(x0, -z1); sh.closePath();
    const hole = new THREE.Path(); hole.moveTo(L.XL, -L.Z1); hole.lineTo(L.XL, -A.cz); hole.absarc(A.cx, -A.cz, A.R, Math.PI, 0, true); hole.lineTo(L.XR, -L.Z1); hole.closePath(); sh.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(sh, { depth: L.railH, bevelEnabled: false, curveSegments: 64 }); g.rotateX(-Math.PI / 2);
    const frame = new THREE.Mesh(g, [this.mats.wood, this.mats.steel]); frame.castShadow = true; frame.receiveShadow = true; frame.name = 'rail-frame'; this.root.add(frame);
    // chrome trim along the top of the side rails + lockdown bar
    this.add('chrome', [boxG(L.XL - pad / 2, L.railH + 0.04, (A.cz + z1) / 2 - 0.6, 0.34, 0.08, z1 - A.cz + 1.2), boxG(L.XR + pad / 2, L.railH + 0.04, (A.cz + z1) / 2 - 0.6, 0.34, 0.08, z1 - A.cz + 1.2)]);
    this.add('chrome', boxG((x0 + x1) / 2, L.railH + 0.02, z1 + 0.25, x1 - x0 + 0.5, 0.5, 0.9));
    // body
    const bodyH = 7.2; this.cabBottom = -bodyH;
    this.add('cabinet', boxG((x0 + x1) / 2, -bodyH / 2 - 0.01, (z0 + z1) / 2, x1 - x0 + 0.3, bodyH, z1 - z0 + 0.3));
    // flipper buttons + start button on the cabinet
    this.add('rubberRed', [cylG(0, 0, 0, 0.3, 0.2, 16).rotateZ(Math.PI / 2).translate(x0 - 0.15, -1.2, 19.4), cylG(0, 0, 0, 0.3, 0.2, 16).rotateZ(Math.PI / 2).translate(x1 + 0.35, -1.2, 19.4)]);
    this.add('plasticYellow', cylG(0, 0, 0, 0.32, 0.16, 16).rotateX(Math.PI / 2).translate(x0 + 1.6, -1.6, z1 + 0.3));
    this.cab = { x0, x1, z0, z1 };
    // apron with instruction cards
    const ay = 0.64;
    this.add('apron', boxG((L.XL + L.XD) / 2, ay + 0.05, (19.75 + L.Z1) / 2, L.XD - L.XL, 0.1, L.Z1 - 19.75));
    this.add('apron', boxG(L.XL + 0.42, 0.33, 16.4, 0.82, 0.66, 6.9));          // closed left strip cover
    this.add('chrome', boxG((L.XL + L.XD) / 2, ay + 0.1, 19.78, L.XD - L.XL, 0.04, 0.08));
    { const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 300; const g2 = cv.getContext('2d'); g2.drawImage(drawCard('play'), 0, 0); g2.drawImage(drawCard('score'), 512, 0);
      const geos = [[-2.55, 0, 0.5], [2.45, 0.5, 1]].map(([cx, u0, u1]) => { const pg = new THREE.PlaneGeometry(4.3, 1.45); pg.rotateX(-Math.PI / 2); pg.translate(cx, ay + 0.106, 20.62); const uv = pg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * (u1 - u0)); return pg; });
      const cards = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ map: tex(cv) })); cards.name = 'cards'; this.root.add(cards); }
  }

  buildPlayfield() {
    const L = this.L, ex = playfieldExtents(L);
    const canvas = drawPlayfield(L); this.playfieldCanvas = canvas;
    const t = tex(canvas, this.opts.aniso ?? 8);
    const geo = new THREE.PlaneGeometry(ex.x1 - ex.x0, ex.z1 - ex.z0); geo.rotateX(-Math.PI / 2); geo.translate((ex.x0 + ex.x1) / 2, 0, (ex.z0 + ex.z1) / 2);
    const pf = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ map: t, specular: 0x1c1e2c, shininess: 110 })); pf.receiveShadow = true; pf.name = 'playfield';
    this.root.add(pf); this.playfield = pf;
  }

  buildWalls() {
    const L = this.L;
    for (const w of L.walls) {
      const key = w.tag === 'laneguide' ? 'guide' : w.tag === 'slingside' ? 'plasticDark' : 'steel';
      this.add(key, wallG(w.a, w.b, w.t, w.h, w.y0, w.capA, w.capB));
    }
    for (const p of L.posts) {
      if (p.tag === 'rampinner') { this.add('rampWall', cylG(p.x, 0, p.z, p.r, p.h, 14)); continue; }
      this.add(p.tag === 'archstop' ? 'rubberRed' : 'rubberWhite', cylG(p.x, 0.12, p.z, p.r, 0.36, 20));
      this.add('chrome', [cylG(p.x, 0, p.z, p.r * 0.55, p.h, 12), cylG(p.x, p.h, p.z, p.r * 0.8, 0.05, 14)]);
    }
    for (const p of L.prisms) {
      if (p.tag === 'targetblock') { this.add('plasticDark', prismG(p.pts, 0, p.y1 - 0.06)); this.add('plasticYellow', prismG(expandPoly(p.pts, 0.1), p.y1 - 0.05, p.y1 + 0.02)); }
      else if (p.tag === 'wedge') { this.add('steel', prismG(p.pts, 0, p.y1 - 0.04)); this.add('plasticPink', prismG(expandPoly(p.pts, 0.06), p.y1 - 0.04, p.y1 + 0.02)); }
      else if (p.tag === 'sling') this.add('plasticDark', prismG(p.pts, 0, p.y1 - 0.06));
    }
    // one-way gate wire
    { const g = L.gate, len = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);
      const piv = new THREE.Group(); piv.position.set(g.a[0], 0, g.a[1]); const ang = Math.atan2(-(g.b[1] - g.a[1]), g.b[0] - g.a[0]);
      const wire = new THREE.Mesh(boxG(len / 2, 0.36, 0, len, 0.3, 0.05), this.mats.chrome); wire.castShadow = true; piv.add(wire); piv.rotation.y = ang; this.root.add(piv);
      this.dyn.gate = { piv, ang, open: 0 }; }
  }

  // ---------------------------------------------------------------- ramp
  buildRamp() {
    const L = this.L, rp = L.ramp, e = 0.012;
    const P3 = (p, y) => [p[0], y, p[1]];
    const ad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s];
    const fl = [];
    // up-leg (funnel + straight)
    const pts = [[0, rp.w0], [rp.sF, rp.w], [rp.Lu, rp.w]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [s0, w0] = pts[i], [s1, w1] = pts[i + 1], c0 = ad(rp.E, rp.d, s0), c1 = ad(rp.E, rp.d, s1);
      fl.push(quadG(P3(ad(c0, rp.lf, w0), rp.hUp(s0) + e), P3(ad(c0, rp.lf, -w0), rp.hUp(s0) + e), P3(ad(c1, rp.lf, -w1), rp.hUp(s1) + e), P3(ad(c1, rp.lf, w1), rp.hUp(s1) + e)));
    }
    // U-turn
    { const n = 24, ri = rp.rho - rp.w, ro = rp.rho + rp.w, Pt = (th, r) => [rp.C[0] + r * Math.cos(th), rp.C[1] - r * Math.sin(th)];
      for (let i = 0; i < n; i++) { const a = rp.th0 + (rp.th1 - rp.th0) * i / n, b = rp.th0 + (rp.th1 - rp.th0) * (i + 1) / n;
        fl.push(quadG(P3(Pt(a, ri), rp.H + e), P3(Pt(a, ro), rp.H + e), P3(Pt(b, ro), rp.H + e), P3(Pt(b, ri), rp.H + e))); } }
    // return leg
    fl.push(quadG(P3(ad(rp.R0, rp.lf1, rp.w), rp.H + e), P3(ad(rp.R0, rp.lf1, -rp.w), rp.H + e), P3(ad(rp.X, rp.lf1, -rp.w), rp.Hx + e), P3(ad(rp.X, rp.lf1, rp.w), rp.Hx + e)));
    this.add('rampFloor', fl);
    // walls + trims
    const wl = [], trim = [];
    for (const w of rp.wallPieces) {
      wl.push(quadG(P3(w.a, w.ya0), P3(w.b, w.yb0), P3(w.b, w.yb1), P3(w.a, w.ya1)));
      const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], len = Math.hypot(dx, dz), dy = w.yb1 - w.ya1, l3 = Math.hypot(len, dy);
      const tg = new THREE.BoxGeometry(l3 + 0.02, 0.05, 0.06); tg.rotateZ(Math.atan2(dy, len)); tg.rotateY(Math.atan2(-dz, dx)); tg.translate((w.a[0] + w.b[0]) / 2, (w.ya1 + w.yb1) / 2, (w.a[1] + w.b[1]) / 2); trim.push(ni(tg));
      if (w.ya0 > 0.3) { const bg = new THREE.BoxGeometry(len + 0.02, 0.04, 0.05); const dyb = w.yb0 - w.ya0; bg.rotateZ(Math.atan2(dyb, len)); bg.rotateY(Math.atan2(-dz, dx)); bg.translate((w.a[0] + w.b[0]) / 2, (w.ya0 + w.yb0) / 2, (w.a[1] + w.b[1]) / 2); trim.push(ni(bg)); }
    }
    this.add('rampWall', wl); this.add('rampTrim', trim);
    // clear cover over the U-turn
    { const cp = rp.coverPts.map((q) => [q[0], q[2]]); const g = new THREE.ShapeGeometry(shapeOf(cp)); g.rotateX(-Math.PI / 2); g.translate(0, rp.H + rp.WH + 0.03, 0); this.add('rampWall', ni(g)); }
    // support posts under the return leg overhang + entry flap
    for (const s of [rp.Lr * 0.62, rp.Lr * 0.97]) for (const sg of [-1, 1]) { const p = ad(ad(rp.R0, rp.h1, s), rp.lf1, sg * (rp.w + 0.05)); if (s > rp.Lr * 0.9) this.add('chrome', cylG(p[0], 0.6, p[1], 0.035, rp.hRet(s) - 0.6 + 0.02, 8)); }
    this.add('steel', boxG((rp.ML[0] + rp.MR[0]) / 2, 0.012, (rp.ML[1] + rp.MR[1]) / 2, 1.45, 0.02, 0.3, Math.atan2(-(rp.MR[1] - rp.ML[1]), rp.MR[0] - rp.ML[0])));
  }

  // ---------------------------------------------------------------- bumpers
  buildBumpers() {
    const L = this.L; this.dyn.bumpers = [];
    const cols = ['#ff3b3b', '#2f9bff', '#ffc21a'], skirt = ['rubberRed', 'skirtBlue', 'rampTrim'];
    for (const b of L.bumpers) {
      this.add('white', [cylG(b.x, 0, b.z, 0.6, 0.5, 28), cylG(b.x, 0.5, b.z, 0.46, 0.3, 20)]);
      this.add(skirt[b.idx], cylG(b.x, 0.02, b.z, 0.8, 0.1, 28, 0.62));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.045, 8, 28), this.mats.chrome); ring.rotation.x = Math.PI / 2; ring.position.set(b.x, 0.6, b.z); ring.castShadow = true; ring.name = 'bumper-ring' + b.idx; this.root.add(ring);
      const capTex = tex(drawBumperCap(cols[b.idx]));
      const capMat = new THREE.MeshPhongMaterial({ color: 0xffffff, map: capTex, emissive: 0xffffff, emissiveMap: capTex, emissiveIntensity: 0.35, specular: 0x666666, shininess: 80 });
      const cg = new THREE.CylinderGeometry(0.66, 0.76, 0.2, 28); { const nrm = cg.attributes.normal, uv = cg.attributes.uv; for (let i = 0; i < uv.count; i++) if (Math.abs(nrm.getY(i)) < 0.9) uv.setXY(i, 0.5, 0.5); }
      const cap = new THREE.Mesh(cg, capMat); cap.position.set(b.x, 0.9, b.z); cap.castShadow = true; cap.name = 'bumper-cap' + b.idx; this.root.add(cap);
      this.dyn.bumpers.push({ ring, capMat, def: b, glow: -1 });
    }
  }

  buildTargets() {
    const L = this.L; this.dyn.targets = [];
    const faceTex = tex(drawTargetFace('#ff2d55'));
    const mFace = new THREE.MeshPhongMaterial({ map: faceTex, emissive: 0x551020, emissiveIntensity: 0.6, specular: 0x444444, shininess: 50 });
    for (const t of L.targets) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(t.w, t.h, 0.1), mFace);
      m.rotation.y = Math.atan2(-t.u[1], t.u[0]); m.position.set(t.x, t.h / 2, t.z); m.castShadow = true; m.name = 'droptarget' + t.idx;
      this.root.add(m); this.dyn.targets.push({ mesh: m, y: 0, h: t.h });
    }
  }

  buildSlings() {
    const L = this.L; this.dyn.slings = [];
    for (const s of L.slings) {
      const tri = [s.a, s.c, s.b];
      const mat = new THREE.MeshPhongMaterial({ color: 0xff3fb4, emissive: 0xff2aa8, emissiveIntensity: 0.35, specular: 0xffffff, shininess: 90, transparent: true, opacity: 0.85 });
      const top = new THREE.Mesh(prismG(expandPoly(tri, 0.26), 0.63, 0.7), mat); top.renderOrder = 3; this.root.add(top);
      for (const p of tri) { this.add('rubberWhite', cylG(p[0], 0.1, p[1], s.pr, 0.34, 16)); this.add('chrome', [cylG(p[0], 0, p[1], 0.08, 0.74, 10), cylG(p[0], 0.7, p[1], 0.14, 0.05, 12)]); }
      // rubber band on the kicker face (animated)
      const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], len = Math.hypot(dx, dz);
      const band = new THREE.Mesh(new THREE.BoxGeometry(len, 0.14, 0.05), this.mats.rubberWhite); band.rotation.y = Math.atan2(-dz, dx);
      const bx = (s.a[0] + s.b[0]) / 2 + s.n[0] * 0.165, bz = (s.a[1] + s.b[1]) / 2 + s.n[1] * 0.165; band.position.set(bx, 0.27, bz); band.castShadow = true; this.root.add(band);
      for (const [p, q] of [[s.a, s.c], [s.c, s.b]]) { const ex = q[0] - p[0], ez = q[1] - p[1], l = Math.hypot(ex, ez); let nx = -ez / l, nz = ex / l; const cx = (s.a[0] + s.b[0] + s.c[0]) / 3, cz = (s.a[1] + s.b[1] + s.c[1]) / 3; if ((p[0] - cx) * nx + (p[1] - cz) * nz < 0) { nx = -nx; nz = -nz; }
        this.add('rubberWhite', boxG((p[0] + q[0]) / 2 + nx * 0.165, 0.27, (p[1] + q[1]) / 2 + nz * 0.165, l, 0.14, 0.05, Math.atan2(-ez, ex))); }
      this.dyn.slings.push({ mat, band, bx, bz, n: s.n, flash: 0 });
    }
  }

  buildFlippers() {
    const L = this.L; this.dyn.flippers = [];
    const outline = (len, r0, r1, grow = 0) => { const R0 = r0 + grow, R1 = r1 + grow, be = Math.acos((r0 - r1) / len), sh = new THREE.Shape();
      sh.moveTo(R0 * Math.cos(be), R0 * Math.sin(be)); sh.absarc(0, 0, R0, be, 2 * Math.PI - be, false); sh.lineTo(len + R1 * Math.cos(-be), R1 * Math.sin(-be)); sh.absarc(len, 0, R1, -be, be, false); sh.closePath(); return sh; };
    const mat = new THREE.MeshPhongMaterial({ color: 0xffffff, vertexColors: true, specular: 0x555555, shininess: 60 });
    for (const f of L.flippers) {
      const grp = new THREE.Group(); grp.position.set(f.px, 0, f.pz); grp.rotation.y = f.rest; grp.name = 'flipper' + f.side;
      const body = new THREE.ExtrudeGeometry(outline(f.len, f.r0 - 0.035, f.r1 - 0.035), { depth: f.h - 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 14 });
      body.rotateX(-Math.PI / 2); body.translate(0, f.y0 + 0.03, 0);
      const rub = new THREE.ExtrudeGeometry(outline(f.len, f.r0, f.r1), { depth: 0.2, bevelEnabled: false, curveSegments: 14 }); rub.rotateX(-Math.PI / 2); rub.translate(0, f.y0 + 0.15, 0);
      const mesh = new THREE.Mesh(mergeGeometries([tint(ni(body), 0xfff0b8), tint(ni(rub), 0xe0202e), tint(cylG(0, f.y0 + f.h, 0, 0.15, 0.04, 14), 0xc8d0dc)]), mat); mesh.castShadow = true; grp.add(mesh);
      this.root.add(grp); this.dyn.flippers.push({ grp });
    }
  }

  buildPlunger() {
    const L = this.L, p = L.plunger; const grp = new THREE.Group(); grp.position.set(p.x, 0, p.zRest); grp.name = 'plunger';
    const mesh = new THREE.Mesh(mergeGeometries([tint(cylG(0, 0, 0, 0.2, 0.34, 14).rotateX(Math.PI / 2).translate(0, 0.28, 0.17), 0xe9e6dc), tint(cylG(0, 0, 0, 0.07, 2.9, 10).rotateX(Math.PI / 2).translate(0, 0.28, 0.3), 0xc8d0dc), tint(ni(new THREE.SphereGeometry(0.3, 14, 10)).translate(0, 0.28, 3.25), 0x16161c)]), this.mats.solid);
    mesh.castShadow = true; grp.add(mesh); this.root.add(grp); this.dyn.plunger = grp;
    // spring (static coil look)
    const coil = []; for (let i = 0; i < 7; i++) coil.push(ni(new THREE.TorusGeometry(0.15, 0.025, 6, 14).translate(0, 0.28, p.zRest + 0.5 + i * 0.09)));
    this.add('steel', coil);
    this.add('black', boxG(p.x, 0.28, L.Z1 + 0.9, 0.5, 0.5, 0.6));
  }

  // ---------------------------------------------------------------- insert lamps (one additive mesh, per-lamp vertex colours)
  buildInserts() {
    const L = this.L; const lamps = this.lamps = []; const pos = [], uv = [], Y = 0.014;
    const disc = (x, z, r, color) => { const start = pos.length / 3, n = 16; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2;
      pos.push(x, Y, z, x + Math.cos(a) * r, Y, z + Math.sin(a) * r, x + Math.cos(b) * r, Y, z + Math.sin(b) * r); uv.push(0.5, 0.5, 0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a), 0.5 + 0.5 * Math.cos(b), 0.5 + 0.5 * Math.sin(b)); }
      lamps.push({ start, count: n * 3, color: new THREE.Color(color), v: -1 }); return lamps.length - 1; };
    const tri = (a, color) => { const start = pos.length / 3, s = a.s * 1.2, nx = -a.dz, nz = a.dx;
      pos.push(a.x + a.dx * s, Y, a.z + a.dz * s, a.x - a.dx * s * 0.7 + nx * s * 0.8, Y, a.z - a.dz * s * 0.7 + nz * s * 0.8, a.x - a.dx * s * 0.7 - nx * s * 0.8, Y, a.z - a.dz * s * 0.7 - nz * s * 0.8); uv.push(0.5, 0.5, 0.5, 0.5, 0.5, 0.5);
      lamps.push({ start, count: 3, color: new THREE.Color(color), v: -1 }); return lamps.length - 1; };
    const ins = this.dyn.inserts = { lanes: [], mult: [], ramp: [], targets: [], ro: {}, launch: [] };
    for (const li of L.laneInserts) ins.lanes.push(disc(li.x, li.z, li.r * 1.3, 0x5dffb0));
    for (const mi of L.multInserts) ins.mult.push(disc(mi.x, mi.z, mi.r * 1.3, 0xffc930));
    for (const a of L.rampArrows) ins.ramp.push(tri(a, 0x40e0ff));
    for (const a of L.targetArrows) ins.targets.push(tri(a, 0xff5050));
    for (const ro of L.rollovers) if (ro.kind !== 'lane') ins.ro[ro.id] = { i: disc(ro.x, ro.z, 0.36, ro.kind === 'inlane' ? 0x50c8ff : 0xff4040), t: -10 };
    for (let z = 7.2; z < 19.6; z += 0.9) ins.launch.push(disc(L.laneX, z, 0.3, 0xffd23a));
    L.bumpers.forEach((b, i) => { this.dyn.bumpers[i].glow = disc(b.x, b.z, 1.7, [0xff3b3b, 0x2f9bff, 0xffc21a][i]); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: this.glowTex, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.renderOrder = 1; m.name = 'lamps'; this.root.add(m); this.lampMesh = m;
  }
  setLamp(i, v) {
    const l = this.lamps[i]; if (Math.abs(l.v - v) < 0.006) return; l.v = v;
    const c = this.lampMesh.geometry.attributes.color, r = l.color.r * v, g = l.color.g * v, b = l.color.b * v;
    for (let k = l.start; k < l.start + l.count; k++) c.setXYZ(k, r, g, b); c.needsUpdate = true;
  }

  buildBall() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#8a8f98'; g.fillRect(0, 0, 256, 128);
    let s = 9; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(255,255,255,${0.1 + r() * 0.3})`; g.lineWidth = 1 + r() * 2; g.beginPath(); const x = r() * 256, y = r() * 128; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 30); g.stroke(); }
    for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.arc(r() * 256, r() * 128, 6 + r() * 8, 0, 7); g.fill(); }
    const rt = new THREE.CanvasTexture(c); rt.colorSpace = THREE.SRGBColorSpace;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 20), new THREE.MeshPhongMaterial({ color: 0xffffff, map: rt, specular: 0xffffff, shininess: 200, envMap: this.opts.envMap || null, combine: THREE.MixOperation, reflectivity: this.opts.envMap ? 0.88 : 0 }));
    ball.castShadow = true; ball.name = 'ball'; this.root.add(ball); this.ball = ball;
    const blob = new THREE.Mesh(new THREE.CircleGeometry(0.46, 20), new THREE.MeshBasicMaterial({ color: 0x000000, map: this.glowTex, transparent: true, opacity: 0.55, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.renderOrder = 1; this.root.add(blob); this.blob = blob;
    // motion trail ribbon (helps reading fast shots at low frame rates)
    const N = this.trailN = 28; const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3)); tg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    const idx = []; for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); tg.setIndex(idx);
    const trail = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    trail.frustumCulled = false; trail.renderOrder = 6; this.root.add(trail); this.trail = trail;
  }

  // ---------------------------------------------------------------- per-frame update
  update(sim, dt, trailBuf) {
    const L = this.L, t = sim.time, d = this.dyn;
    const on = sim.ball.isEnabled() && sim.phase !== 'drained';
    this.ball.visible = on; this.blob.visible = on;
    if (on) {
      this.ball.position.set(sim.bp.x, sim.bp.y, sim.bp.z); const q = sim.ball.rotation(); this.ball.quaternion.set(q.x, q.y, q.z, q.w);
      const lift = sim.bp.y - BALL_R; this.blob.position.set(sim.bp.x + 0.03 + lift * 0.2, 0.016, sim.bp.z + 0.05 + lift * 0.3); this.blob.material.opacity = Math.max(0, 0.55 - lift * 0.9);
      this.blob.scale.setScalar(1 + lift * 0.6);
    }
    // trail
    { const N = this.trailN, pos = this.trail.geometry.attributes.position, col = this.trail.geometry.attributes.color; const n = trailBuf ? trailBuf.length / 3 : 0;
      this.trail.visible = on && n >= 4 && sim.speed > 6;
      if (this.trail.visible) {
        const fade = Math.min(1, (sim.speed - 6) / 25);
        for (let i = 0; i < N; i++) {
          const k = Math.max(0, n - 1 - i), x = trailBuf[k * 3], y = trailBuf[k * 3 + 1], z = trailBuf[k * 3 + 2];
          const k2 = Math.max(0, k - 1); let tx = x - trailBuf[k2 * 3], tz = z - trailBuf[k2 * 3 + 2]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
          const w = 0.2 * (1 - i / N) + 0.02, a = Math.pow(1 - i / (N - 1), 1.5) * 0.55 * fade;
          pos.setXYZ(i * 2, x - tz * w, y, z + tx * w); pos.setXYZ(i * 2 + 1, x + tz * w, y, z - tx * w);
          col.setXYZ(i * 2, 0.55 * a, 0.85 * a, a); col.setXYZ(i * 2 + 1, 0.55 * a, 0.85 * a, a);
        }
        pos.needsUpdate = true; col.needsUpdate = true;
      } }
    sim.flippers.forEach((f, i) => { d.flippers[i].grp.rotation.y = f.a; });
    d.plunger.position.z = sim.pl.z;
    sim.targets.forEach((tg, i) => { const v = d.targets[i], goal = tg.down ? -(v.h + 0.03) : 0; v.y += Math.max(-dt * 9, Math.min(dt * 5, goal - v.y)); v.mesh.position.y = v.h / 2 + v.y; });
    sim.bumpers.forEach((b, i) => { const v = d.bumpers[i], f = Math.exp(-Math.max(0, t - b.lastHit) / 0.13); v.capMat.emissiveIntensity = 0.3 + 2.4 * f; v.ring.position.y = 0.6 - 0.34 * Math.exp(-Math.max(0, t - b.lastHit) / 0.05); this.setLamp(v.glow, 0.16 + 0.84 * f); });
    sim.slings.forEach((s, i) => { const v = d.slings[i], f = Math.exp(-Math.max(0, t - s.lastHit) / 0.12), k = Math.exp(-Math.max(0, t - s.lastHit) / 0.045) * 0.16; v.mat.emissiveIntensity = 0.3 + 2.2 * f; v.band.position.set(v.bx + v.n[0] * k, 0.27, v.bz + v.n[1] * k); });
    { const g = d.gate, goal = sim.gateClosed ? 0 : 1; g.open += Math.max(-dt * 8, Math.min(dt * 8, goal - g.open)); g.piv.rotation.y = g.ang + g.open * 0.5; }
    // inserts
    const ins = d.inserts, wall = performance.now() / 1000, pulse = 0.5 + 0.5 * Math.sin(wall * 6);
    ins.lanes.forEach((i, k) => this.setLamp(i, sim.lanes[k] ? 1 : 0.1 + 0.12 * pulse));
    ins.mult.forEach((i, k) => this.setLamp(i, sim.mult >= k + 2 ? 1 : (sim.mult === k + 1 ? 0.12 + 0.3 * pulse : 0.03)));
    ins.ramp.forEach((i, k) => { const ph = (wall * 2.2 + (2 - k) * 0.33) % 1; this.setLamp(i, 0.15 + 0.85 * Math.max(0, 1 - ph * 2.2)); });
    ins.targets.forEach((i, k) => this.setLamp(i, sim.targets[k].down ? 0.04 : 0.45 + 0.5 * pulse));
    for (const id in ins.ro) { const r = ins.ro[id]; this.setLamp(r.i, 0.12 + 0.88 * Math.exp(-Math.max(0, t - r.t) / 0.5)); }
    const wait = sim.ballOnPlunger && !sim.gameOver;
    ins.launch.forEach((i, k) => { const ph = (wall * 1.6 + k * 0.12) % 1; this.setLamp(i, wait ? 0.1 + 0.75 * Math.max(0, 1 - ((1 - ph) * 3)) : 0.04); });
  }
  flashRollover(id, t) { const r = this.dyn.inserts.ro[id]; if (r) r.t = t; }
}

// ------------------------------------------------------------------ room / backbox (world space, metres)
export function buildRoom(scene, view, assets) {
  const room = new THREE.Group(); room.name = 'room'; scene.add(room);            // static backdrop (can be cached to a texture)
  const live = new THREE.Group(); live.name = 'room-live'; scene.add(live);         // parts that must be drawn every frame
  const L = view.L, cab = view.cab;
  // floor
  const ft = assets.carpet; if (ft) { ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(9, 9); ft.colorSpace = THREE.SRGBColorSpace; ft.minFilter = THREE.LinearMipmapNearestFilter; }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshLambertMaterial({ map: ft || null, color: ft ? 0x4a4f78 : 0x20243a })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.name = 'floor'; room.add(floor);
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.4), new THREE.MeshBasicMaterial({ color: 0x000000, map: view.glowTex, transparent: true, opacity: 0.75, depthWrite: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.004; room.add(sh);
  // walls with neon strips
  const wallMat = new THREE.MeshLambertMaterial({ color: 0x1c1838 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(12, 3.4), wallMat); back.position.set(0, 1.7, -3.0); room.add(back);
  const left = new THREE.Mesh(new THREE.PlaneGeometry(12, 3.4), wallMat); left.rotation.y = Math.PI / 2; left.position.set(-4.2, 1.7, 0); room.add(left);
  const right = new THREE.Mesh(new THREE.PlaneGeometry(12, 3.4), wallMat); right.rotation.y = -Math.PI / 2; right.position.set(4.2, 1.7, 0); room.add(right);
  const neon = (col, x, y, z, sx, sy, sz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), new THREE.MeshBasicMaterial({ color: col })); m.position.set(x, y, z); room.add(m); return m; };
  neon(0xff2fa0, 0, 2.55, -2.97, 7.5, 0.035, 0.03); neon(0x28d8ff, 0, 2.38, -2.97, 6.2, 0.035, 0.03); neon(0xffc21a, 0, 0.12, -2.97, 8.4, 0.03, 0.03);
  neon(0x28d8ff, -4.17, 2.45, -0.4, 0.03, 0.035, 4.5); neon(0xff2fa0, 4.17, 2.45, -0.4, 0.03, 0.035, 4.5);
  // legs (vertical in world space)
  const legG = [], footG = [];
  for (const lx of [cab.x0 - 0.5, cab.x1 + 0.5]) for (const lz of [cab.z0 + 0.6, cab.z1 - 0.6]) {
    const p = view.toWorld(lx, -1.6, lz), x = p.x + Math.sign(p.x) * 0.012;
    legG.push(ni(new THREE.CylinderGeometry(0.022, 0.018, p.y, 10).translate(x, p.y / 2, p.z))); footG.push(ni(new THREE.CylinderGeometry(0.035, 0.04, 0.02, 12).translate(x, 0.01, p.z)));
  }
  const legs = new THREE.Mesh(mergeGeometries(legG), view.mats.chrome); legs.castShadow = true; legs.name = 'legs'; live.add(legs);
  const feet = new THREE.Mesh(mergeGeometries(footG), view.mats.cabinet); feet.name = 'feet'; live.add(feet);
  // backbox
  const far = view.toWorld((cab.x0 + cab.x1) / 2, L.railH, cab.z0), bw = (cab.x1 - cab.x0 + 0.5) * UNIT, bh = 0.62, bd = 0.2;
  const bb = new THREE.Group(); bb.position.set(far.x, far.y + 0.03, far.z - bd / 2 + 0.03); bb.name = 'backbox'; live.add(bb);
  const box = new THREE.Mesh(mergeGeometries([ni(new THREE.BoxGeometry(bw, bh, bd).translate(0, bh / 2, 0)), ni(new THREE.BoxGeometry(bw * 0.9, 0.5, bd * 0.8).translate(0, -0.24, 0)), ni(new THREE.BoxGeometry(bw + 0.02, 0.025, bd + 0.02).translate(0, bh + 0.012, 0))]), view.mats.cabinet); box.castShadow = true; bb.add(box);
  const glass = new Backglass(); const gt = new THREE.CanvasTexture(glass.canvas); gt.colorSpace = THREE.SRGBColorSpace; gt.anisotropy = 4;
  const gm = new THREE.Mesh(new THREE.PlaneGeometry(bw - 0.05, bh - 0.05), new THREE.MeshBasicMaterial({ map: gt, toneMapped: false })); gm.position.set(0, bh / 2, bd / 2 + 0.002); gm.name = 'backglass'; bb.add(gm);
  return { room, live, glass, glassTex: gt, mixers: [] };
}

export function addArcadeProps(roomObj, gltfs, SkeletonUtils) {
  const { room, live } = roomObj; const S = 2.35; const cache = new Map();
  const lam = (o) => o.traverse((m) => { if (!m.isMesh) return; m.castShadow = false; m.receiveShadow = false; const src = m.material; let k = cache.get(src.map ? 'map' + (src.transparent ? 't' : '') : src.uuid);
    if (!k) { k = new THREE.MeshLambertMaterial({ map: src.map || null, color: src.map ? 0x62627e : src.color, transparent: !!src.transparent, opacity: src.transparent ? 0.35 : 1, side: THREE.DoubleSide }); cache.set(src.map ? 'map' + (src.transparent ? 't' : '') : src.uuid, k); } m.material = k; });
  const place = (name, x, z, ry, s = S) => { const src = gltfs[name]; if (!src) return null; const o = src.scene.clone(true); o.scale.setScalar(s); o.position.set(x, 0, z); o.rotation.y = ry; lam(o); room.add(o); return o; };
  place('arcade-machine', -2.9, -2.45, 0); place('arcade-machine', -1.95, -2.45, 0); place('arcade-machine', -1.0, -2.45, 0);
  place('claw-machine', 1.15, -2.3, 0, 2.6); place('gambling-machine', 2.25, -2.45, 0); place('vending-machine', 3.25, -2.45, 0, 2.6);
  place('pinball', -3.3, -1.3, Math.PI / 2, 1.9); place('pinball', 3.3, -1.3, -Math.PI / 2, 1.9);
  place('dance-machine', 0.1, -2.35, 0, 2.0); place('basketball-game', -3.75, -2.2, 0, 2.1); place('air-hockey', 3.3, 0.6, Math.PI / 2, 2.0); place('ticket-machine', -3.7, 0.4, Math.PI / 2);
  const pw = gltfs['prize-wheel']; if (pw) { const o = pw.scene.clone(true); lam(o); o.scale.setScalar(2.2); o.position.set(0, 1.55, -2.93); live.add(o); if (pw.animations.length) { const mx = new THREE.AnimationMixer(o); mx.clipAction(pw.animations[0]).play(); roomObj.mixers.push(mx); } }
  const gm = gltfs['character-gamer']; if (gm && SkeletonUtils) { const o = SkeletonUtils.clone(gm.scene); lam(o); o.scale.setScalar(2.2); o.position.set(-1.95, 0, -1.85); o.rotation.y = Math.PI; room.add(o);
    // posed from the 'interact-right' clip; it lives in the cached backdrop (a skinned mesh drawn every frame is too costly for software WebGL)
    const mx = new THREE.AnimationMixer(o); const clip = THREE.AnimationClip.findByName(gm.animations, 'interact-right') || THREE.AnimationClip.findByName(gm.animations, 'idle'); if (clip) { mx.clipAction(clip).play(); mx.setTime(Math.min(0.35, clip.duration * 0.5)); o.updateMatrixWorld(true); } }
}
