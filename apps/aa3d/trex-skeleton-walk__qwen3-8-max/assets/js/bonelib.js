// Procedural skeletal-geometry toolkit: tapered tubes along splines, extruded
// bone plates, lathes, deterministic noise and geometry merging.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/* ---------------- deterministic noise ---------------- */
function h1(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123; return s - Math.floor(s); }
function h2(x, y) { const s = Math.sin(x * 127.1 + y * 269.5) * 43758.5453123; return s - Math.floor(s); }
export function n1(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return h1(i) * (1 - u) + h1(i + 1) * u; }
export function n2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = h2(ix, iy), b = h2(ix + 1, iy), c = h2(ix, iy + 1), d = h2(ix + 1, iy + 1);
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}
export function fbm2(x, y, oct = 4) {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { v += a * n2(x * f, y * f); f *= 2.03; a *= 0.5; }
  return v;
}
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// frame-based smoothstep window 0..1..0
export const bump = (t, a, b) => smooth(a, (a + b) / 2, t) * (1 - smooth((a + b) / 2, b, t));

/* ---------------- tapered tube along a spline ---------------- */
// pts: array of Vector3 control points; rad(t)->radius; flat(t)->z/x squash factor
export function tube(opts) {
  const { pts, rad, flat = () => 1, radial = 5, caps = true, seed = 1, lump = 0 } = opts;
  const curve = new THREE.CatmullRomCurve3(pts.map(p => p.clone()), false, 'catmullrom', 0.5);
  const len = curve.getLength();
  const stations = clamp(Math.round(len * (opts.density || 8)), 4, 40);
  const pos = [], nor = [], uv = [], idx = [];
  // parallel transport frames
  const tangents = [], normals = [], binormals = [];
  let nrm = new THREE.Vector3(0, 1, 0);
  const t0 = curve.getTangentAt(0);
  if (Math.abs(t0.dot(nrm)) > 0.9) nrm = new THREE.Vector3(1, 0, 0);
  nrm.sub(t0.clone().multiplyScalar(t0.dot(nrm))).normalize();
  let prevT = t0.clone();
  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const T = curve.getTangentAt(t).normalize();
    // rotate previous normal by the rotation taking prevT -> T
    const q = new THREE.Quaternion().setFromUnitVectors(prevT, T);
    nrm = nrm.clone().applyQuaternion(q);
    nrm.sub(T.clone().multiplyScalar(T.dot(nrm))).normalize();
    tangents.push(T); normals.push(nrm.clone()); binormals.push(new THREE.Vector3().crossVectors(T, nrm).normalize());
    prevT = T;
  }
  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const P = curve.getPointAt(t);
    let r = typeof rad === 'function' ? rad(t) : rad;
    const f = typeof flat === 'function' ? flat(t) : flat;
    if (lump > 0) r *= 1 + lump * (fbm2(t * 7 + seed, seed * 3.7, 3) - 0.5);
    const N = normals[i], B = binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      // slight elliptical cross-section
      const px = P.x + (N.x * ca + B.x * sa * f) * r;
      const py = P.y + (N.y * ca + B.y * sa * f) * r;
      const pz = P.z + (N.z * ca + B.z * sa * f) * r;
      pos.push(px, py, pz);
      const nx = N.x * ca + B.x * sa / Math.max(f, 0.2), ny = N.y * ca + B.y * sa / Math.max(f, 0.2), nz = N.z * ca + B.z * sa / Math.max(f, 0.2);
      const nl = Math.hypot(nx, ny, nz) || 1;
      nor.push(nx / nl, ny / nl, nz / nl);
      uv.push(j / radial, t * len * 2);
    }
  }
  const row = radial + 1;
  for (let i = 0; i < stations; i++) for (let j = 0; j < radial; j++) {
    const a = i * row + j, b = a + 1, c = a + row + 1, d = a + row;
    idx.push(a, b, c, a, c, d);
  }
  if (caps) {
    for (const end of [0, 1]) {
      const i = end === 0 ? 0 : stations;
      const P = curve.getPointAt(i / stations);
      const T = tangents[i]; const s = end === 0 ? -1 : 1;
      const ci = pos.length / 3;
      pos.push(P.x + T.x * s * 0.02, P.y + T.y * s * 0.02, P.z + T.z * s * 0.02);
      nor.push(T.x * s, T.y * s, T.z * s); uv.push(0.5, end);
      for (let j = 0; j < radial; j++) {
        const a = i * row + j, b = i * row + j + 1;
        if (end === 0) idx.push(ci, b, a); else idx.push(ci, a, b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/* rounded-end capsule-ish bone shaft between two points with epiphyses */
export function shaft(a, b, r0, r1, opts = {}) {
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const bend = opts.bend || 0;
  const side = opts.side || V3(0, 0, 1);
  const d = b.clone().sub(a);
  const off = side.clone().normalize().multiplyScalar(d.length() * bend);
  mid.add(off);
  const pts = opts.pts || [a, mid, b];
  const knob = opts.knob === undefined ? 1.35 : opts.knob;
  return tube({
    pts, radial: opts.radial || 8, seed: opts.seed || 2, lump: opts.lump || 0.05,
    flat: opts.flat,
    rad: t => {
      const base = lerp(r0, r1, t);
      const e0 = Math.exp(-Math.pow((t - 0.02) / 0.13, 2)) * (knob - 1);
      const e1 = Math.exp(-Math.pow((t - 0.98) / 0.13, 2)) * (knob - 1);
      const waist = opts.waist === undefined ? 0.82 : opts.waist;
      return base * (waist + (1 - waist) * (Math.pow(t, 2) * 1 + Math.pow(1 - t, 2) * 1) + e0 + e1);
    }
  });
}

/* extruded flat bone plate from a closed 2D outline (with optional holes) */
function buildShape(outline, holes, smoothOutline) {
  const mk = pts => {
    if (!smoothOutline || pts.length < 5) return pts.map(p => new THREE.Vector2(p[0], p[1]));
    const cs = new THREE.SplineCurve(pts.map(p => new THREE.Vector2(p[0], p[1]))); cs.closed = true;
    return cs.getPoints(Math.max(14, pts.length * 4));
  };
  const shape = new THREE.Shape(mk(outline));
  for (const h of (holes || [])) {
    const path = new THREE.Path();
    path.setFromPoints(h.map(p => new THREE.Vector2(p[0], p[1])));
    shape.holes.push(path);
  }
  return shape;
}
export function plate(outline, holes, depth, bevel = 0.02) {
  const opts = { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1, curveSegments: 4 };
  let g = null;
  try { g = new THREE.ExtrudeGeometry(buildShape(outline, holes, true), opts); }
  catch (e) { try { g = new THREE.ExtrudeGeometry(buildShape(outline, holes, false), opts); } catch (e2) { g = null; } }
  if (!g) { // last resort: plain extrude without holes
    const sh = new THREE.Shape(outline.map(p => new THREE.Vector2(p[0], p[1])));
    g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, steps: 1 });
  }
  g.translate(0, 0, -depth / 2);
  return g;
}

/* lathe from profile [[r,y],...] */
export function lathe(profile, segs = 8) {
  return new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p[0], p[1])), segs);
}

export function paint(g, color) {
  const c = color instanceof THREE.Color ? color : new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
export function tint(g, hex, amt = 0.2, seed = 1) {
  const c = new THREE.Color(hex);
  const k = 1 + (h1(seed) - 0.5) * 2 * amt;
  return paint(g, c.multiplyScalar(k));
}

export function merge(geos) {
  // normalise attributes so merging never fails
  for (const g of geos) {
    if (!g.attributes.uv) {
      const n = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    if (!g.attributes.color) tint(g, 0xffffff, 0, 1);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.index) {
      const n = g.attributes.position.count;
      const arr = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
      for (let i = 0; i < n; i++) arr[i] = i;
      g.setIndex(new THREE.BufferAttribute(arr, 1));
    }
  }
  const m = mergeGeometries(geos, false);
  if (!m) throw new Error('merge failed');
  return m;
}

/* transform helper: apply matrix to geometry in place, chainable */
export function xform(g, { pos, rot, scale, quat } = {}) {
  const m = new THREE.Matrix4();
  const q = quat || new THREE.Quaternion();
  if (!quat && rot) q.setFromEuler(new THREE.Euler(rot[0] || 0, rot[1] || 0, rot[2] || 0));
  m.compose(
    pos ? new THREE.Vector3(...pos) : new THREE.Vector3(),
    q,
    scale ? new THREE.Vector3(...(Array.isArray(scale) ? scale : [scale, scale, scale])) : new THREE.Vector3(1, 1, 1)
  );
  g.applyMatrix4(m);
  return g;
}

/* ---------------- vertebra generator ---------------- */
// Local frame: chain axis = +X (forward). y up, z lateral.
export function vertebra(o) {
  const {
    centrum = 0.16, cr = 0.09, spineH = 0.3, spineT = 0.05, spineBack = 0.25,
    transW = 0.16, transDrop = 0.05, chevD = 0, zygo = true, ball = true, seed = 3,
    flatSpine = 1, ribFacet = false
  } = o;
  const geos = [];
  const col = o.color || 0xd8cdb4;
  // centrum: hourglass cylinder along X with condyle ball at back
  const prof = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = (t - 0.5) * centrum;
    let r = cr * (0.78 + 0.34 * (Math.pow(Math.abs(t - 0.5) * 2, 2.2)));
    prof.push([r, x]);
  }
  const cen = lathe(prof, 12);
  cen.rotateZ(-Math.PI / 2); // lathe axis Y -> X
  geos.push(tint(cen, col, 0.06, seed));
  if (ball) {
    const b = new THREE.SphereGeometry(cr * 0.72, 8, 6);
    b.scale(1.15, 1, 1);
    xform(b, { pos: [-centrum * 0.5 - cr * 0.25, 0, 0] });
    geos.push(tint(b, col, 0.05, seed + 1));
  }
  // neural arch + spine (flat plate in sagittal plane)
  const archTop = cr * 0.9 + 0.02;
  const arch = tube({ pts: [V3(0, cr * 0.5, 0), V3(-centrum * 0.06, archTop * 0.7, 0), V3(-centrum * 0.1, archTop, 0)], rad: cr * 0.62, radial: 8, seed: seed + 2 });
  geos.push(tint(arch, col, 0.06, seed + 2));
  if (spineH > 0.005) {
    const out = [
      [-centrum * 0.42, archTop - 0.02],
      [centrum * 0.42, archTop - 0.02],
      [centrum * 0.42 - spineBack * 0.35, archTop + spineH * 0.55],
      [-centrum * 0.1 - spineBack, archTop + spineH],
      [-centrum * 0.5 - spineBack * 0.6, archTop + spineH * 0.5]
    ];
    const sp = plate(out, [], spineT * flatSpine, spineT * 0.35);
    sp.rotateY(Math.PI / 2); // plate in XY -> sagittal (X-Y plane with thickness along Z)
    geos.push(tint(sp, col, 0.07, seed + 3));
  }
  // transverse processes
  for (const s of [-1, 1]) {
    const tp = tube({
      pts: [V3(centrum * 0.1, cr * 0.55, s * cr * 0.5), V3(0, cr * 0.5 - transDrop * 0.5, s * transW * 0.7), V3(-centrum * 0.08, cr * 0.42 - transDrop, s * transW)],
      rad: t => lerp(cr * 0.42, cr * 0.24, t), radial: 7, seed: seed + 4 + s
    });
    geos.push(tint(tp, col, 0.06, seed + 4 + s));
  }
  if (zygo) {
    for (const s of [-1, 1]) {
      const z1 = tube({ pts: [V3(-centrum * 0.35, archTop * 0.85, s * cr * 0.42), V3(-centrum * 0.72, archTop * 0.98, s * cr * 0.4)], rad: cr * 0.26, radial: 6, seed: seed + 6 });
      const z2 = tube({ pts: [V3(centrum * 0.38, archTop * 0.82, s * cr * 0.42), V3(centrum * 0.7, archTop * 0.72, s * cr * 0.4)], rad: cr * 0.24, radial: 6, seed: seed + 7 });
      geos.push(tint(z1, col, 0.06, seed + 6), tint(z2, col, 0.06, seed + 7));
    }
  }
  if (chevD > 0.005) {
    // haemal arch (chevron) hanging below
    const ch = tube({
      pts: [V3(centrum * 0.3, -cr * 0.7, 0), V3(centrum * 0.1, -cr - chevD * 0.45, 0), V3(-centrum * 0.12, -cr - chevD * 0.9, 0), V3(-centrum * 0.34, -cr * 0.75, 0)],
      rad: t => lerp(cr * 0.3, cr * 0.16, t), radial: 7, seed: seed + 8, flat: () => 0.7
    });
    geos.push(tint(ch, col, 0.07, seed + 8));
  }
  if (ribFacet) {
    for (const s of [-1, 1]) {
      const f = new THREE.SphereGeometry(cr * 0.3, 8, 6);
      xform(f, { pos: [centrum * 0.12, cr * 0.35 - transDrop, s * transW * 1.02], scale: [1, 0.8, 1.2] });
      geos.push(tint(f, col, 0.05, seed + 9));
    }
  }
  return merge(geos);
}

/* rib: curved tapered bar; local frame: root at vertebra, curves down & forward */
export function rib(len, bow, fwd, seed, w = 0.035) {
  const pts = [
    V3(-0.04 * len, 0.02 * len, bow * 0.25),
    V3(-0.02 * len, -0.22 * len, bow * 0.6),
    V3(0.04 * len, -0.52 * len, bow * 0.95),
    V3(0.16 * len, -0.8 * len, bow * 0.9),
    V3(0.36 * len, -0.97 * len, bow * 0.55),
    V3(0.52 * len, -1.04 * len, bow * 0.22)
  ];
  return tube({ pts, rad: t => w * (1 - 0.5 * t) * (1 + 0.5 * Math.exp(-Math.pow(t / 0.1, 2))), radial: 6, seed, flat: t => lerp(1.35, 0.7, t), density: 8 });
}

/* claw / tooth cone, curved */
export function claw(len, r, curveAmt, seed, flat = 0.8) {
  const pts = [V3(0, 0, 0), V3(len * 0.35, -curveAmt * 0.25, 0), V3(len * 0.72, -curveAmt * 0.7, 0), V3(len * 0.95, -curveAmt * 1.15, 0)];
  return tube({ pts, rad: t => r * Math.pow(1 - t, 0.75) + 0.002, radial: 8, seed, flat: () => flat, density: 12 });
}

export function tooth(len, r, seed, curveAmt = 0.25) {
  const pts = [V3(0, 0.02, 0), V3(0, -len * 0.45, curveAmt * len * 0.1), V3(0, -len * 0.85, curveAmt * len * 0.42), V3(0, -len, curveAmt * len * 0.8)];
  return tube({ pts, rad: t => r * (1 - 0.85 * Math.pow(t, 1.6)) + 0.0015, radial: 6, seed, flat: () => 0.82, density: 8 });
}
