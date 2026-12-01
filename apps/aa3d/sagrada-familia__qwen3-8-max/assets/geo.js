// Parametric surface library for the Sagrada Familia reconstruction.
// All builders return THREE.BufferGeometry with position/normal/uv.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* ------------------------------------------------------------------ */
/* Parallel-transport frames along a curve                             */
/* ------------------------------------------------------------------ */
export function curveFrames(curve, n) {
  const pts = [], tans = [], Ns = [], Bs = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(curve.getPointAt(t));
    tans.push(curve.getTangentAt(t).normalize());
  }
  let up = Math.abs(tans[0].y) > 0.9 ? V3(1, 0, 0) : V3(0, 1, 0);
  let N = up.clone().addScaledVector(tans[0], -up.dot(tans[0])).normalize();
  for (let i = 0; i <= n; i++) {
    if (i > 0) {
      const q = new THREE.Quaternion().setFromUnitVectors(tans[i - 1], tans[i]);
      N.applyQuaternion(q);
      N.addScaledVector(tans[i], -N.dot(tans[i]));
      if (N.lengthSq() < 1e-8) N.copy(Ns[i - 1]);
      N.normalize();
    }
    Ns.push(N.clone());
    Bs.push(new THREE.Vector3().crossVectors(tans[i], N).normalize());
  }
  return { pts, tans, Ns, Bs };
}

/* ------------------------------------------------------------------ */
/* Sweep a closed 2D polygon along a curve (star columns, branches)    */
/* ------------------------------------------------------------------ */
export function sweep(curve, opt) {
  const { section, rings = 14, radius = () => 1, twist = () => 0, capStart = true, capEnd = true } = opt;
  const f = curveFrames(curve, rings);
  const m = section.length;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, r = radius(t), tw = twist(t) * Math.PI * 2;
    const c = f.pts[i], N = f.Ns[i], B = f.Bs[i];
    const ct = Math.cos(tw), st = Math.sin(tw);
    for (let j = 0; j <= m; j++) {
      const p = section[j % m];
      const a = (p.x * ct - p.y * st) * r, b = (p.x * st + p.y * ct) * r;
      pos.push(c.x + N.x * a + B.x * b, c.y + N.y * a + B.y * b, c.z + N.z * a + B.z * b);
      uv.push(j / m, t);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < m; j++) {
    const A = i * (m + 1) + j, Bp = A + 1, C = A + m + 1, D = C + 1;
    idx.push(A, C, Bp, Bp, C, D);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  // caps
  const caps = [];
  if (capStart) caps.push({ i: 0, flip: true });
  if (capEnd) caps.push({ i: rings, flip: false });
  const geos = [g];
  for (const cap of caps) {
    const cp = [], cu = [], ci = [];
    const c = f.pts[cap.i];
    cp.push(c.x, c.y, c.z); cu.push(0.5, 0.5);
    const t = cap.i / rings, r = radius(t), tw = twist(t) * Math.PI * 2;
    const N = f.Ns[cap.i], B = f.Bs[cap.i];
    const ct = Math.cos(tw), st = Math.sin(tw);
    for (let j = 0; j <= m; j++) {
      const p = section[j % m];
      const a = (p.x * ct - p.y * st) * r, b = (p.x * st + p.y * ct) * r;
      cp.push(c.x + N.x * a + B.x * b, c.y + N.y * a + B.y * b, c.z + N.z * a + B.z * b);
      cu.push(0.5 + 0.5 * Math.cos(j / m * Math.PI * 2), 0.5 + 0.5 * Math.sin(j / m * Math.PI * 2));
    }
    for (let j = 0; j < m; j++) {
      if (cap.flip) ci.push(0, j + 2, j + 1); else ci.push(0, j + 1, j + 2);
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
    cg.setAttribute('uv', new THREE.Float32BufferAttribute(cu, 2));
    cg.setIndex(ci);
    cg.computeVertexNormals();
    geos.push(cg);
  }
  g.computeVertexNormals();
  const out = geos.length > 1 ? mergeGeometries(geos, false) : g;
  out.computeVertexNormals();
  return out;
}

/* Star polygon cross-section (Gaudi's star-profiled columns) */
export function starSection(n, rOut, depth) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? rOut : rOut * (1 - depth);
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return pts;
}
export function circleSection(n, r) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  return pts;
}

/* ------------------------------------------------------------------ */
/* Branching tree column                                               */
/* ------------------------------------------------------------------ */
export function buildColumn(p, detail = 1) {
  const {
    baseR = 1.1, trunkH = 24, vaultH = 42, bx = 3.75, bz = 3.75,
    star = 6, depth = 0.28, twistTurns = 0.32, branches = 4, secondary = true,
  } = p;
  const rings = detail > 0.5 ? 12 : 6;
  const sec = starSection(star, 1, depth);
  const parts = [];
  // trunk with base flare and entasis
  const trunk = new THREE.CatmullRomCurve3([
    V3(0, -0.2, 0), V3(0, trunkH * 0.25, 0), V3(0, trunkH * 0.6, 0), V3(0, trunkH, 0),
  ]);
  parts.push(sweep(trunk, {
    section: sec, rings: rings + 3,
    radius: t => baseR * (t < 0.1 ? 1 + (0.1 - t) * 3.2 : 1) * (1 - 0.34 * t),
    twist: t => twistTurns * t,
  }));
  // knot at branching: curved junction blending trunk into limbs
  if (detail > 0.5) parts.push(knot(baseR * 0.72, star, trunkH));
  // main branches to bay corners / vault nodes
  for (let k = 0; k < branches; k++) {
    const a = (k / branches) * Math.PI * 2 + Math.PI / 4;
    const dx = Math.cos(a), dz = Math.sin(a);
    const ex = dx * bx * 1.42, ez = dz * bz * 1.42;
    const th = (p.tips && p.tips[k] != null) ? p.tips[k] : vaultH;
    const curve = new THREE.CatmullRomCurve3([
      V3(dx * baseR * 0.25, trunkH - 0.6, dz * baseR * 0.25),
      V3(dx * bx * 0.42, trunkH + (th - trunkH) * 0.34, dz * bz * 0.42),
      V3(dx * bx * 0.86, trunkH + (th - trunkH) * 0.72, dz * bz * 0.86),
      V3(ex, th - 0.3, ez),
    ]);
    parts.push(sweep(curve, {
      section: starSection(star, 1, depth * 0.8),
      rings,
      radius: t => baseR * 0.46 * (1 - 0.62 * t) * (1 + 0.25 * Math.exp(-t * 9)),
      twist: t => twistTurns * 0.5 * t,
    }));
    // capital knot where branch meets vault
    if (detail > 0.5) parts.push(knotAt(baseR * 0.34, star, V3(ex, th - 0.3, ez)));
    if (secondary && detail > 0.5) {
      // secondary thinner branch to the middle of a bay edge
      const a2 = a + Math.PI / branches;
      const e2x = Math.cos(a2) * bx * 1.05, e2z = Math.sin(a2) * bz * 1.05;
      const sh = (p.secTips && p.secTips[k] != null) ? p.secTips[k] : vaultH - 0.6;
      const c2 = new THREE.CatmullRomCurve3([
        V3(dx * bx * 0.5, trunkH + (th - trunkH) * 0.42, dz * bz * 0.5),
        V3(Math.cos(a2) * bx * 0.62, trunkH + (sh - trunkH) * 0.66, Math.sin(a2) * bz * 0.62),
        V3(e2x, sh - 0.5, e2z),
      ]);
      parts.push(sweep(c2, {
        section: starSection(Math.max(4, star - 2), 1, depth * 0.7),
        rings: Math.max(6, rings - 4),
        radius: t => baseR * 0.2 * (1 - 0.5 * t),
        twist: t => twistTurns * 0.4 * t,
      }));
    }
  }
  const g = mergeGeometries(parts, false);
  g.computeVertexNormals();
  return g;
}

/* smooth star-shaped blob (curved junction knot) */
export function knot(r, star, y, at) {
  return knotAt(r, star, at ? at : V3(0, y, 0));
}
export function knotAt(r, star, center) {
  const nu = 9, nv = 6;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= nv; i++) {
    const v = i / nv, phi = v * Math.PI; // 0..PI pole to pole
    for (let j = 0; j <= nu; j++) {
      const u = j / nu, th = u * Math.PI * 2;
      const ripple = 1 + 0.22 * Math.cos(star * th) * Math.sin(phi);
      const rr = r * ripple * Math.sin(phi);
      const yy = Math.cos(phi) * r * 0.75;
      pos.push(center.x + Math.cos(th) * rr, center.y + yy, center.z + Math.sin(th) * rr);
      uv.push(u, v);
    }
  }
  for (let i = 0; i < nv; i++) for (let j = 0; j < nu; j++) {
    const A = i * (nu + 1) + j, B = A + 1, C = A + nu + 1, D = C + 1;
    idx.push(A, C, B, B, C, D);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ------------------------------------------------------------------ */
/* Hyperbolic-paraboloid vault bay with hyperboloid collar + oculus    */
/* ------------------------------------------------------------------ */
export function hyparY(bay, x, z) {
  const { x0, x1, z0, z1, h00, h10, h11, h01 } = bay;
  const u = (x - x0) / (x1 - x0), v = (z - z0) / (z1 - z0);
  return (1 - u) * (1 - v) * h00 + u * (1 - v) * h10 + u * v * h11 + (1 - u) * v * h01;
}
export function hyparPoint(bay, u, v) {
  const { x0, x1, z0, z1 } = bay;
  return V3(x0 + u * (x1 - x0), hyparY(bay, x0 + u * (x1 - x0), z0 + v * (z1 - z0)), z0 + v * (z1 - z0));
}
export function buildVaultBay(bay, detail = 1) {
  const { x0, x1, z0, z1 } = bay;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  const holeR = bay.holeR ?? Math.min(hx, hz) * 0.42;
  const nA = detail > 0.5 ? 18 : 12, nR = detail > 0.5 ? 5 : 3;
  const pos = [], uv = [], idx = [];
  const rMax = a => {
    const c = Math.cos(a), s = Math.sin(a);
    return Math.min(hx / Math.max(1e-6, Math.abs(c)), hz / Math.max(1e-6, Math.abs(s)));
  };
  const s0 = holeR / Math.min(hx, hz);
  for (let i = 0; i <= nR; i++) {
    const s = s0 + (1 - s0) * (i / nR);
    for (let j = 0; j <= nA; j++) {
      const a = (j / nA) * Math.PI * 2;
      const r = rMax(a) * s;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      pos.push(x, hyparY(bay, x, z), z);
      uv.push(j / nA, i / nR);
    }
  }
  for (let i = 0; i < nR; i++) for (let j = 0; j < nA; j++) {
    const A = i * (nA + 1) + j, B = A + 1, C = A + nA + 1, D = C + 1;
    idx.push(A, C, B, B, C, D);
  }
  const panel = new THREE.BufferGeometry();
  panel.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  panel.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  panel.setIndex(idx);
  panel.computeVertexNormals();

  // hyperboloid-of-one-sheet collar rising from the oculus ring
  const hC = hyparY(bay, cx, cz);
  const collarH = bay.collarH ?? 2.6;
  const rw = holeR * 0.8;               // waist radius
  const yc = collarH * 0.55;           // waist height above panel centre
  const cc = yc / Math.sqrt(Math.max(0.05, (holeR / rw) ** 2 - 1));
  const nV = detail > 0.5 ? 5 : 3;
  const cpos = [], cuv = [], cidx = [];
  const yTop = collarH;
  const rAt = y => rw * Math.sqrt(1 + ((y - yc) / cc) ** 2);
  for (let i = 0; i <= nV; i++) {
    const y = (i / nV) * yTop;
    const rr = rAt(y);
    for (let j = 0; j <= nA; j++) {
      const a = (j / nA) * Math.PI * 2;
      cpos.push(cx + Math.cos(a) * rr, hC + y, cz + Math.sin(a) * rr);
      cuv.push(j / nA, i / nV);
    }
  }
  for (let i = 0; i < nV; i++) for (let j = 0; j < nA; j++) {
    const A = i * (nA + 1) + j, B = A + 1, C = A + nA + 1, D = C + 1;
    idx.length; cidx.push(A, C, B, B, C, D);
  }
  const collar = new THREE.BufferGeometry();
  collar.setAttribute('position', new THREE.Float32BufferAttribute(cpos, 3));
  collar.setAttribute('uv', new THREE.Float32BufferAttribute(cuv, 2));
  collar.setIndex(cidx);
  collar.computeVertexNormals();

  const oculus = new THREE.CircleGeometry(rAt(yTop), 24);
  oculus.rotateX(-Math.PI / 2);
  oculus.translate(cx, hC + yTop + 0.02, cz);

  const shell = mergeGeometries([panel, collar], false);
  return {
    shell, oculus,
    params: { bay, cx, cz, holeR, hC, collarH, rw, yc, cc, yTop, rTop: rAt(yTop) },
  };
}
/* straight ruling lines of the hyperboloid collar (both families) */
export function hyperboloidRulings(pr, family, count = 16) {
  const pts = [];
  const tau = family === 1 ? 0.9 : -0.9;
  const { cx, cz, hC, rw, yc, cc, yTop } = pr;
  const rAt = y => rw * Math.sqrt(1 + ((y - yc) / cc) ** 2);
  const y0 = 0;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const r0 = rAt(y0), r1 = rAt(yTop);
    const p0 = V3(cx + Math.cos(a) * r0, hC + y0, cz + Math.sin(a) * r0);
    const p1 = V3(cx + Math.cos(a + tau) * r1, hC + yTop, cz + Math.sin(a + tau) * r1);
    pts.push(p0, p1);
  }
  return pts;
}
/* straight ruling lines of a hypar bay (iso-u and iso-v lines) */
export function hyparRulings(bay, family, count = 9) {
  const pts = [];
  for (let i = 1; i < count; i++) {
    const t = i / count;
    if (family === 1) pts.push(hyparPoint(bay, t, 0), hyparPoint(bay, t, 1));
    else pts.push(hyparPoint(bay, 0, t), hyparPoint(bay, 1, t));
  }
  return pts;
}

/* ------------------------------------------------------------------ */
/* Tower spire: paraboloid of revolution with real window openings     */
/* ------------------------------------------------------------------ */
export function paraboloidSpire(p) {
  const { y0, y1, r0, nU = 28, nV = 30, slits = 0, slitW = 0.3, bands = 4, openTop = false } = p;
  const H = y1 - y0;
  const rAt = t => r0 * Math.sqrt(Math.max(0.0, 1 - t * t * 0.985));
  const pos = [], uv = [], idx = [];
  const grid = [];
  for (let i = 0; i <= nV; i++) {
    const t = i / nV;
    const y = y0 + t * H, r = Math.max(0.05, rAt(t));
    grid.push({ y, r });
    for (let j = 0; j <= nU; j++) {
      const a = (j / nU) * Math.PI * 2;
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uv.push(j / nU * (slits ? 6 : 1), t * 3);
    }
  }
  const inOpening = (i, j) => {
    if (!slits) return false;
    if (openTop && i > nV - 3) return true;
    const band = Math.floor((i / nV) * bands);
    const tIn = (i / nV) * bands - band;
    if (tIn < 0.12 || tIn > 0.88) return false;
    const cell = (j / nU) * slits;
    const cIn = cell - Math.floor(cell);
    const offset = (band % 2) * 0.5;
    const cc = (cIn + offset) % 1;
    return cc > 0.5 - slitW / 2 && cc < 0.5 + slitW / 2;
  };
  for (let i = 0; i < nV; i++) for (let j = 0; j < nU; j++) {
    if (inOpening(i, j)) continue;
    const A = i * (nU + 1) + j, B = A + 1, C = A + nU + 1, D = C + 1;
    idx.push(A, C, B, B, C, D);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ------------------------------------------------------------------ */
/* Helicoid spiral stair (steps + ruled helicoid soffit)               */
/* ------------------------------------------------------------------ */
export function spiralStair(p) {
  const { r0 = 0.6, r1 = 2.6, y0 = 0, y1 = 40, turns = 6, steps = 96 } = p;
  const parts = [];
  const stepH = (y1 - y0) / steps;
  const box = new THREE.BoxGeometry(r1 - r0, 0.16, (2 * Math.PI * ((r0 + r1) / 2)) / steps * 1.5);
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    const a = t * turns * Math.PI * 2;
    const g = box.clone();
    const m = new THREE.Matrix4();
    const rm = (r0 + r1) / 2;
    m.makeRotationY(-a);
    m.setPosition(Math.cos(a) * rm, y0 + t * (y1 - y0), Math.sin(a) * rm);
    g.applyMatrix4(m);
    parts.push(g);
  }
  // central newel
  const newel = new THREE.CylinderGeometry(r0 * 0.85, r0 * 0.95, y1 - y0 + 1, 10);
  newel.translate(0, (y0 + y1) / 2, 0);
  parts.push(newel);
  // helicoid soffit (ruled surface)
  const nA = steps, nR = 4;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= nR; i++) {
    const r = r0 + (r1 - r0) * (i / nR);
    for (let j = 0; j <= nA; j++) {
      const t = j / nA, a = t * turns * Math.PI * 2;
      pos.push(Math.cos(a) * r, y0 + t * (y1 - y0) - 0.2, Math.sin(a) * r);
      uv.push(i / nR, t * turns);
    }
  }
  for (let i = 0; i < nR; i++) for (let j = 0; j < nA; j++) {
    const A = i * (nA + 1) + j, B = A + 1, C = A + nA + 1, D = C + 1;
    idx.push(A, C, B, B, C, D);
  }
  const sof = new THREE.BufferGeometry();
  sof.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  sof.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  sof.setIndex(idx);
  sof.computeVertexNormals();
  parts.push(sof);
  const g = mergeGeometries(parts, false);
  return g;
}
export function helicoidRulings(p, count = 24) {
  const { r0 = 0.6, r1 = 2.6, y0 = 0, y1 = 40, turns = 6 } = p;
  const pts = [];
  for (let i = 0; i < count; i++) {
    const t = i / count, a = t * turns * Math.PI * 2;
    pts.push(V3(Math.cos(a) * r0, y0 + t * (y1 - y0), Math.sin(a) * r0));
    pts.push(V3(Math.cos(a) * r1, y0 + t * (y1 - y0), Math.sin(a) * r1));
  }
  return pts;
}

/* ------------------------------------------------------------------ */
/* Wall with shaped openings (extrusion)                               */
/* ------------------------------------------------------------------ */
export function wallWithOpenings(w, h, thick, openings, depthAxis = 'z') {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(w / 2, h); shape.lineTo(-w / 2, h); shape.closePath();
  for (const o of openings) {
    const hole = new THREE.Path();
    if (o.type === 'arch') { // parabolic / catenary arch opening
      const { x, y, hw, hh, arch } = o;
      hole.moveTo(x - hw, y);
      hole.lineTo(x - hw, y + hh - arch);
      for (let i = 0; i <= 12; i++) {
        const s = i / 12;
        const px = x - hw + 2 * hw * s;
        const py = y + hh - arch + arch * (1 - (2 * s - 1) ** 2);
        hole.lineTo(px, py);
      }
      hole.lineTo(x + hw, y);
      hole.closePath();
    } else if (o.type === 'circle') {
      hole.absellipse(o.x, o.y, o.hw, o.hw, 0, Math.PI * 2, true);
    } else {
      hole.moveTo(o.x - o.hw, o.y); hole.lineTo(o.x + o.hw, o.y);
      hole.lineTo(o.x + o.hw, o.y + o.hh); hole.lineTo(o.x - o.hw, o.y + o.hh); hole.closePath();
    }
    shape.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 10 });
  g.translate(0, 0, -thick / 2);
  if (depthAxis === 'x') { g.rotateY(Math.PI / 2); }
  return g;
}

/* organic blob for the Nativity facade sculpture */
export function blob(seed, r, stretch) {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const pos = g.attributes.position;
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const o1 = rnd() * 10, o2 = rnd() * 10, o3 = rnd() * 10;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = Math.sin(x * 3.1 + o1) * Math.sin(y * 2.7 + o2) * Math.sin(z * 3.7 + o3);
    const k = 1 + 0.34 * n;
    pos.setXYZ(i, x * k * stretch[0], y * k * stretch[1], z * k * stretch[2]);
  }
  g.computeVertexNormals();
  return g;
}

/* simple text sprite */
export function textSprite(text, { size = 256, color = '#ffffff', bg = 'rgba(10,14,20,0.72)', px = 42, w = null } = {}) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = `600 ${px}px system-ui, sans-serif`;
  const tw = ctx.measureText(text).width;
  c.width = Math.ceil(tw + px); c.height = Math.ceil(px * 1.7);
  const ctx2 = c.getContext('2d');
  ctx2.font = `600 ${px}px system-ui, sans-serif`;
  ctx2.fillStyle = bg;
  const rr = px * 0.35;
  ctx2.beginPath(); ctx2.roundRect(1, 1, c.width - 2, c.height - 2, rr); ctx2.fill();
  ctx2.fillStyle = color;
  ctx2.textBaseline = 'middle';
  ctx2.fillText(text, px / 2, c.height / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sp = new THREE.Sprite(mat);
  const scale = (w ?? 2.6);
  sp.scale.set(scale, scale * c.height / c.width, 1);
  sp.renderOrder = 20;
  return sp;
}
