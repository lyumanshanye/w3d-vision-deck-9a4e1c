// parts.js — procedural geometry builders for the watch movement
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;

/* ---------------------------------------------------------------- shapes */

/**
 * Simplified involute-style gear outline. `module` is the metric gear module
 * (pitch diameter = teeth * module). Watch wheels use a rounded, ogival tooth.
 */
export function gearShape(teeth, module, opts = {}) {
  const rp = (teeth * module) / 2;
  const add = opts.addendum ?? module * 1.05;
  const ded = opts.dedendum ?? module * 1.25;
  const ra = rp + add;
  const rr = Math.max(rp - ded, rp * 0.45);
  const shape = new THREE.Shape();
  const pitch = TAU / teeth;
  // fractions of one pitch: 0 = start of root land, 0.5 = tooth centre
  const tip0 = 0.34, tip1 = 0.66, root1 = 0.79;
  for (let i = 0; i < teeth; i++) {
    const a = (f) => (i + f) * pitch;
    const pts = [
      [rr, 0.0], [rr, 0.21], [ra, tip0], [ra, 0.5], [ra, tip1], [rr, root1],
    ];
    for (let k = 0; k < pts.length; k++) {
      const [r, f] = pts[k];
      const x = r * Math.cos(a(f)), y = r * Math.sin(a(f));
      if (i === 0 && k === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
  }
  shape.closePath();
  return shape;
}

/** Escape wheel: 15 slanted club teeth that lock on the pallet stones. */
export function escapeWheelShape(teeth = 15, module = 0.28) {
  const rp = (teeth * module) / 2;
  const ra = rp * 1.32;
  const rr = rp * 0.72;
  const shape = new THREE.Shape();
  const pitch = TAU / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = (f) => (i + f) * pitch;
    const pts = [
      [rr, 0.02], [rr, 0.40],               // long flat backing (impulse face)
      [ra, 0.46],                            // sharp locking corner
      [ra * 0.94, 0.55], [ra * 0.70, 0.56], // club foot
      [rr, 0.62],
    ];
    for (let k = 0; k < pts.length; k++) {
      const [r, f] = pts[k];
      const x = r * Math.cos(a(f)), y = r * Math.sin(a(f));
      if (i === 0 && k === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
  }
  shape.closePath();
  return shape;
}

/** Cheap fillet for a closed polygon (Chaikin). */
export function roundedShape(pts, closed = true, iterations = 2) {
  let p = pts.map((q) => new THREE.Vector2(q[0], q[1]));
  for (let it = 0; it < iterations; it++) {
    const out = [];
    const n = p.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = p[i], b = p[(i + 1) % n];
      out.push(a.clone().lerp(b, 0.25), a.clone().lerp(b, 0.75));
    }
    if (!closed) out.unshift(p[0].clone()), out.push(p[n - 1].clone());
    p = out;
  }
  const shape = new THREE.Shape();
  shape.moveTo(p[0].x, p[0].y);
  for (let i = 1; i < p.length; i++) shape.lineTo(p[i].x, p[i].y);
  if (closed) shape.closePath();
  return shape;
}

/** Circular arc helper used for bridges and gongs. */
export function arcPts(cx, cy, r, a0, a1, n = 16) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}



/* ------------------------------------------------------------- extrusion */

/** Convex hull of a set of circles -> smooth organic bridge outline. */
export function hullShape(circles) {
  const pts = [];
  for (const [cx, cy, r] of circles) {
    const n = Math.max(10, Math.round(r * 5));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      pts.push(new THREE.Vector2(cx + r * Math.cos(a), cy + r * Math.sin(a)));
    }
  }
  const P = pts.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [], upper = [];
  for (const p of P) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
  lower.pop(); upper.pop();
  return roundedShape(lower.concat(upper).map(v => [v.x, v.y]), true, 3);
}

export function extrude(shape, depth, opts = {}) {
  const bevel = opts.bevel ?? true;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth,
    bevelEnabled: bevel,
    bevelThickness: opts.bevelThickness ?? depth * 0.22,
    bevelSize: opts.bevelSize ?? depth * 0.28,
    bevelSegments: opts.bevelSegments ?? 1,
    curveSegments: opts.curveSegments ?? 1,
    steps: 1,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/** Flat annulus (ring) with optional bevel — used for wheel rims. */
export function ringGeo(rOut, rIn, depth, seg = 48) {
  const s = new THREE.Shape();
  s.absarc(0, 0, rOut, 0, TAU, false);
  const h = new THREE.Path();
  h.absarc(0, 0, rIn, 0, TAU, true);
  s.holes.push(h);
  return extrude(s, depth, { bevel: depth > 0.25, bevelThickness: depth * 0.15, bevelSize: depth * 0.15 });
}

/* ---------------------------------------------------------------- wheels */

/**
 * A complete train wheel: toothed rim, crossings (spokes), hub, arbor and an
 * optional pinion. Everything is built around the local Z axis.
 */
export function makeWheel(spec) {
  const g = new THREE.Group();
  const m = spec.module;
  const rOut = (spec.teeth * m) / 2 + m * 1.05;
  const thick = spec.thickness ?? 0.35;
  const mat = spec.material;

  if (spec.style === 'barrel') {
    // solid drum
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(rOut * 0.94, rOut * 0.94, spec.drumH, 56, 1, true), spec.drumMat);
    drum.rotation.x = Math.PI / 2;
    g.add(drum);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(rOut * 0.94, rOut * 0.94, 0.16, 56), spec.drumMat);
    lid.rotation.x = Math.PI / 2; lid.position.z = spec.drumH / 2 + 0.02;
    g.add(lid);
  } else {
    // rim
    const rimInner = spec.rimInner ?? rOut * (spec.spokes ? 0.8 : 0.35);
    const rim = new THREE.Mesh(ringGeo(rOut, rimInner, thick), mat);
    g.add(rim);
    const spokes = spec.spokes ?? 4;
    const sw = spec.spokeW ?? Math.max(0.5, rOut * 0.1);
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * TAU + (spec.spokePhase ?? 0);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(rimInner * 2 - 0.2, sw, thick * 0.9), mat);
      arm.position.set(Math.cos(a) * rimInner * 0.5, Math.sin(a) * rimInner * 0.5, 0);
      arm.rotation.z = a;
      g.add(arm);
    }
    if (spec.hub !== false) {
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(spec.hubR ?? Math.max(0.7, rOut * 0.13), spec.hubR ?? Math.max(0.7, rOut * 0.13), thick * 1.9, 20), mat);
      hub.rotation.x = Math.PI / 2;
      g.add(hub);
    }
  }

  if (spec.pinionTeeth) {
    const pm = spec.pinionModule ?? m;
    const pr = (spec.pinionTeeth * pm) / 2;
    const pin = new THREE.Mesh(
      extrude(gearShape(spec.pinionTeeth, pm, { addendum: pm * 1.25, dedendum: pm * 1.1 }), spec.pinionH ?? (spec.pinionH ?? 1.2), { bevel: false }),
      spec.pinionMat ?? mat
    );
    pin.position.z = spec.pinionZ ?? (thick / 2 + (spec.pinionH ?? 1.2) / 2);
    g.add(pin);
    if (spec.pinionHub !== false) {
      const ph = new THREE.Mesh(new THREE.CylinderGeometry(pr * 0.55, pr * 0.55, (spec.pinionH ?? 1.2) * 2.4, 14), spec.pinionMat ?? mat);
      ph.rotation.x = Math.PI / 2; ph.position.z = spec.pinionZ ?? (thick / 2 + (spec.pinionH ?? 1.2) / 2);
      g.add(ph);
    }
  }

  if (spec.arbor !== false) {
    const ar = new THREE.Mesh(new THREE.CylinderGeometry(spec.arborR ?? 0.28, spec.arborR ?? 0.28, spec.arborH ?? 3.2, 12), spec.arborMat ?? mat);
    ar.rotation.x = Math.PI / 2;
    ar.position.z = spec.arborZ ?? 0;
    g.add(ar);
  }
  g.userData.rOut = rOut;
  return g;
}

/* ---------------------------------------------------------------- jewels */

export function makeJewel(r = 0.4, h = 0.28) {
  const g = new THREE.Group();
  const ruby = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.86, h, 20), MAT.ruby);
  ruby.rotation.x = Math.PI / 2;
  g.add(ruby);
  const chaton = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.85, r * 1.55, h * 0.55, 24), MAT.gold);
  chaton.rotation.x = Math.PI / 2;
  chaton.position.z = -h * 0.62;
  g.add(chaton);
  return g;
}

export function makeScrew(r = 0.42, blued = true) {
  const g = new THREE.Group();
  const head = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.06, r * 0.62, 18), blued ? MAT.steelBlued : MAT.steel);
  head.rotation.x = Math.PI / 2;
  g.add(head);
  const slot = new THREE.Mesh(new THREE.BoxGeometry(r * 1.75, r * 0.26, r * 0.16), MAT.darkSteel);
  slot.position.z = r * 0.3;
  g.add(slot);
  return g;
}

/* --------------------------------------------------------------- springs */

/** Archimedean spiral tube — hairspring. `coils`, inner/outer radius. */
export function hairspringGeo(coils = 12, r0 = 0.55, r1 = 2.4, tube = 0.045, segs = 260) {
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const a = t * coils * TAU;
    const r = r0 + (r1 - r0) * t;
    pts.push(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), Math.sin(a * 2) * 0.02));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, segs, tube, 5, false);
}

/** Flat spiral ribbon (mainspring) as an indexed strip so it can be re-scaled. */
export function mainspringGeo(r0 = 1.0, r1 = 5.2, coils = 7, h = 1.5, t = 0.09, segs = 420) {
  const pos = [], idx = [], nor = [];
  for (let i = 0; i <= segs; i++) {
    const f = i / segs;
    const a = f * coils * TAU;
    const r = r0 + (r1 - r0) * f;
    const ca = Math.cos(a), sa = Math.sin(a);
    const nx = -sa, ny = ca;
    pos.push(r * ca - nx * t / 2, r * sa - ny * t / 2, -h / 2);
    pos.push(r * ca + nx * t / 2, r * sa + ny * t / 2, -h / 2);
    pos.push(r * ca - nx * t / 2, r * sa - ny * t / 2, h / 2);
    pos.push(r * ca + nx * t / 2, r * sa + ny * t / 2, h / 2);
    nor.push(nx, ny, 0, nx, ny, 0, nx, ny, 0, nx, ny, 0);
  }
  for (let i = 0; i < segs; i++) {
    const b = i * 4;
    for (const o of [0, 2, 1, 1, 2, 3]) idx.push(b + o);
    for (const o of [4, 5, 6, 6, 5, 7]) idx.push(b + o); // top face strip
    for (const o of [0, 1, 4, 4, 1, 5]) idx.push(b + o); // bottom face strip
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Hand shapes (2D outline extruded). */
export function handShape(kind, len, w) {
  const p = [];
  if (kind === 'dauphine') {
    p.push([-w, 0], [0, len], [w, 0], [w * 0.55, -len * 0.16], [0, -len * 0.13], [-w * 0.55, -len * 0.16]);
  } else if (kind === 'baton') {
    p.push([-w, -len * 0.1], [-w, len], [-w * 0.45, len * 1.06], [w * 0.45, len * 1.06], [w, len], [w, -len * 0.1]);
  } else if (kind === 'sword') {
    p.push([-w, -len * 0.12], [-w * 0.7, len * 0.72], [0, len], [w * 0.7, len * 0.72], [w, -len * 0.12], [w * 0.4, -len * 0.2], [-w * 0.4, -len * 0.2]);
  } else { // needle
    p.push([-w * 0.35, -len * 0.2], [-w * 0.22, len * 0.9], [0, len], [w * 0.22, len * 0.9], [w * 0.35, -len * 0.2]);
  }
  return roundedShape(p, true, 1);
}

/* ------------------------------------------------------------- materials */

const MAT = {};
export function buildMaterials() {
  const P = (o) => new THREE.MeshPhongMaterial(Object.assign({ shininess: 70, specular: new THREE.Color(0x4a4a4a) }, o));
  MAT.brass = P({ color: 0xc79a3e, shininess: 46, specular: new THREE.Color(0x8a6a26) });
  MAT.brassPolished = P({ color: 0xe3bc5c, shininess: 120, specular: new THREE.Color(0x9a8455) });
  MAT.rhodium = P({ color: 0xd9d2b8, shininess: 60, specular: new THREE.Color(0x9a9478) });
  MAT.steel = P({ color: 0xc4cad2, shininess: 90, specular: new THREE.Color(0x9aa2ac) });
  MAT.steelPolished = P({ color: 0xdfe4ea, shininess: 130, specular: new THREE.Color(0xb8c0ca) });
  MAT.steelBlued = P({ color: 0x2b57b8, shininess: 150, specular: new THREE.Color(0x8899cc) });
  MAT.darkSteel = P({ color: 0x54595f, shininess: 60, specular: new THREE.Color(0x555a60) });
  MAT.springs = P({ color: 0x6d7480, shininess: 45, specular: new THREE.Color(0x606870) });
  MAT.gold = P({ color: 0xd9ae4e, shininess: 140, specular: new THREE.Color(0xb09040) });
  MAT.ruby = P({ color: 0xc0123c, shininess: 190, specular: new THREE.Color(0xff8fa8), emissive: new THREE.Color(0x2a0008) });
  MAT.caseSteel = P({ color: 0x8f979f, shininess: 80, specular: new THREE.Color(0xc8d0da) });
  MAT.handDark = P({ color: 0x23272e, shininess: 140, specular: new THREE.Color(0xaab2be) });
  MAT.dial = P({ color: 0xf2f3f5, shininess: 12, specular: new THREE.Color(0x222222) });
  return MAT;
}
export function setEnvironment(tex) {
  for (const k in MAT) {
    const m = MAT[k];
    if (m.isMeshPhongMaterial) {
      m.envMap = tex; m.combine = THREE.AddOperation;
      m.reflectivity = ({ dial: 0.05, ruby: 0.3 })[k] ?? 0.26;
      m.needsUpdate = true;
    }
  }
}
export { MAT };

/* ------------------------------------------------------------ canvas art */

export function canvasTexture(size, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = opts.w ?? size; c.height = opts.h ?? size;
  const ctx = c.getContext('2d');
  draw(ctx, c.width, c.height);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

buildMaterials();

/**
 * Merge meshes into the nearest non-animated ancestor to cut draw calls.
 * Nodes flagged `userData.noMerge` (anything the kinematics rotate or scale on
 * its own) are kept as boundaries and merged only amongst themselves.
 */
export function mergeGroup(root) {
  const ID = new THREE.Matrix4();
  const rec = (node) => {
    const buckets = new Map();
    const collect = (n, pm) => {
      for (const c of [...n.children]) {
        const m = new THREE.Matrix4().multiplyMatrices(pm, c.matrix);
        if (c.userData.noMerge) { rec(c); continue; }
        if (c.isMesh) {
          let g = c.geometry.clone();
          if (g.index) g = g.toNonIndexed();
          g.applyMatrix4(m);
          const k = c.material.uuid;
          if (!buckets.has(k)) buckets.set(k, { mat: c.material, geos: [] });
          buckets.get(k).geos.push(g);
          n.remove(c);
        } else { collect(c, m); n.remove(c); }
      }
    };
    collect(node, ID);
    for (const [, b] of buckets) {
      const merged = b.geos.length > 1 ? mergeGeometries(b.geos, false) : b.geos[0];
      if (!merged) continue;
      node.add(new THREE.Mesh(merged, b.mat));
    }
  };
  rec(root);
}


buildMaterials();
