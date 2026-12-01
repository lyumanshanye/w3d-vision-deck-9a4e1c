// Geometry helpers for the watch: gears, pinions, stars, snails, levers, screws, jewels.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TAU = Math.PI * 2;
export const D2R = Math.PI / 180;
const V2 = (x, y) => new THREE.Vector2(x, y);

export function polar(r, a) { return [r * Math.cos(a), r * Math.sin(a)]; }

export function circlePath(cx, cy, r, seg = 20, cw = true) {
  const p = new THREE.Path();
  const pts = [];
  for (let i = 0; i < seg; i++) {
    const a = (cw ? -1 : 1) * i / seg * TAU;
    pts.push(V2(cx + r * Math.cos(a), cy + r * Math.sin(a)));
  }
  p.setFromPoints(pts); p.closePath();
  return p;
}

export function shapeFromPts(pts) {
  const s = new THREE.Shape();
  s.setFromPoints(pts.map(p => V2(p[0], p[1])));
  s.closePath();
  return s;
}

// Outline of a toothed wheel. style: wheel | pinion | ratchet | fine | wolf
export function gearPts(z, rp, o = {}) {
  const style = o.style || 'wheel';
  const pitch = TAU / z;
  const m = 2 * rp / z;
  const add = o.add ?? (style === 'pinion' ? m * 0.95 : style === 'fine' ? m * 0.9 : m * 1.05);
  const ded = o.ded ?? (style === 'pinion' ? m * 1.25 : style === 'fine' ? m * 0.9 : m * 1.3);
  const ro = rp + add, rr = rp - ded;
  const dir = o.dir ?? 1;
  const pts = [];
  for (let i = 0; i < z; i++) {
    const a = i * pitch;
    let prof;
    if (style === 'wheel') prof = [[rr, -0.5], [rr, -0.27], [rp, -0.235], [ro - add * 0.35, -0.14], [ro, -0.04], [ro, 0.04], [ro - add * 0.35, 0.14], [rp, 0.235], [rr, 0.27]];
    else if (style === 'pinion') prof = [[rr, -0.5], [rr, -0.33], [rp, -0.27], [ro - add * 0.3, -0.19], [ro, -0.07], [ro, 0.07], [ro - add * 0.3, 0.19], [rp, 0.27], [rr, 0.33]];
    else if (style === 'fine') prof = [[rr, -0.5], [rr, -0.38], [ro, -0.06], [ro, 0.06], [rr, 0.38]];
    else if (style === 'ratchet') prof = [[rr, -0.5], [ro, 0.32], [ro, 0.42], [rr, 0.5 - 1e-3]];
    else if (style === 'wolf') prof = [[rr, -0.5], [rr, -0.36], [rp, -0.2], [ro, 0.1], [ro, 0.26], [rp, 0.34], [rr, 0.38]];
    for (const [r, f] of prof) pts.push(polar(r, a + dir * f * pitch));
  }
  if (dir < 0) pts.reverse();
  return pts;
}

// windows between spokes
function spokeHoles(n, r1, r2, w, a0 = 0) {
  const holes = [];
  for (let i = 0; i < n; i++) {
    const c = a0 + (i + 0.5) * TAU / n;
    const h1 = Math.max(0.02, TAU / n / 2 - Math.asin(Math.min(0.95, w / 2 / r1)));
    const h2 = Math.max(0.02, TAU / n / 2 - Math.asin(Math.min(0.95, w / 2 / r2)));
    const pts = [];
    const sg = Math.max(3, Math.round(10 * h2));
    for (let k = 0; k <= sg; k++) pts.push(V2(...polar(r2, c - h2 + 2 * h2 * k / sg)));
    const sg1 = Math.max(2, Math.round(6 * h1));
    for (let k = sg1; k >= 0; k--) pts.push(V2(...polar(r1, c - h1 + 2 * h1 * k / sg1)));
    const p = new THREE.Path(); p.setFromPoints(pts); p.closePath();
    holes.push(p);
  }
  return holes;
}

export function extrude(shape, th, bevel = 0, curveSegments = 6) {
  const b = Math.min(bevel, th * 0.45);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: th - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1, curveSegments,
  });
  g.translate(0, 0, -(th - 2 * b) / 2);
  return g;
}

// gear geometry centred on z=0
export function gearGeo(z, rp, th, o = {}) {
  const shape = shapeFromPts(gearPts(z, rp, o));
  const m = 2 * rp / z;
  if (o.spokes) {
    const rimW = o.rimW ?? Math.max(0.16, rp * 0.1);
    const hubR = o.hubR ?? Math.max(0.3, rp * 0.2);
    const r2 = rp - m * 1.3 - rimW, r1 = hubR;
    if (r2 > r1 + 0.1) shape.holes.push(...spokeHoles(o.spokes, r1, r2, o.spokeW ?? Math.max(0.14, rp * 0.09), o.spokeA ?? 0));
  }
  if (o.bore) shape.holes.push(circlePath(0, 0, o.bore, 12));
  return extrude(shape, th, o.bevel ?? 0, 4);
}

export function discGeo(r, th, o = {}) {
  const s = new THREE.Shape(); s.absarc(0, 0, r, 0, TAU, false);
  if (o.bore) shape_hole(s, 0, 0, o.bore);
  if (o.holes) for (const h of o.holes) shape_hole(s, h[0], h[1], h[2]);
  if (o.spokes) s.holes.push(...spokeHoles(o.spokes, o.hubR ?? r * 0.25, r - (o.rimW ?? r * 0.15), o.spokeW ?? r * 0.12, o.spokeA ?? 0));
  return extrude(s, th, o.bevel ?? 0, Math.max(24, (o.seg ?? 14) * (r > 3 ? 5 : 3)));
}
function shape_hole(s, x, y, r) { s.holes.push(circlePath(x, y, r, 14)); }

export function ringGeo(r1, r2, th, o = {}) {
  const s = new THREE.Shape(); s.absarc(0, 0, r2, 0, TAU, false);
  const n = Math.max(24, Math.min(96, Math.round((o.seg ?? 12) * (r2 > 3 ? 6 : 3))));
  s.holes.push(circlePath(0, 0, r1, n));
  return extrude(s, th, o.bevel ?? 0, n);
}

export function arcBandGeo(r1, r2, a0, a1, th, o = {}) {
  const pts = [];
  const n = Math.max(6, Math.round(Math.abs(a1 - a0) * 16));
  for (let i = 0; i <= n; i++) pts.push(polar(r2, a0 + (a1 - a0) * i / n));
  for (let i = n; i >= 0; i--) pts.push(polar(r1, a0 + (a1 - a0) * i / n));
  return extrude(shapeFromPts(pts), th, o.bevel ?? 0, 4);
}

export function cylGeo(r, h, seg = 16) {
  const g = new THREE.CylinderGeometry(r, r, h, seg);
  g.rotateX(Math.PI / 2);
  return g;
}

// star wheel with pointed teeth
export function starPts(n, rIn, rOut, o = {}) {
  const pts = [];
  const skew = o.skew ?? 0;
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n;
    pts.push(polar(rIn, a - TAU / n / 2));
    pts.push(polar(rOut, a + skew * TAU / n - 0.06 * TAU / n));
    pts.push(polar(rOut, a + skew * TAU / n + 0.06 * TAU / n));
  }
  return pts;
}

// snail cam: `steps` steps descending from rMax to rMin over one turn
export function snailPts(steps, rMin, rMax, o = {}) {
  const pts = [];
  const span = o.span ?? TAU;
  for (let i = 0; i < steps; i++) {
    const r = rMax - (rMax - rMin) * i / Math.max(1, steps - 1);
    const a0 = i * span / steps, a1 = (i + 1) * span / steps;
    const sg = Math.max(2, Math.round((a1 - a0) * 10));
    for (let k = 0; k <= sg; k++) pts.push(polar(r, a0 + (a1 - a0) * k / sg * 0.985));
  }
  if (span < TAU - 1e-6) pts.push([0, 0]);
  return pts;
}

// heart cam (Archimedean heart): r = r0 + k*|a| for a in (-pi,pi]
export function heartPts(rMin, rMax, seg = 48) {
  const pts = [];
  for (let i = 0; i < seg; i++) {
    const a = -Math.PI + i / seg * TAU;
    const r = rMin + (rMax - rMin) * Math.abs(a) / Math.PI;
    pts.push(polar(r, a + Math.PI / 2));
  }
  return pts;
}

// outline around a chain of circles [{x,y,r}] (lever / bridge / spring shapes)
export function chainPts(nodes) {
  const n = nodes.length;
  if (n === 1) { const c = nodes[0], pts = []; for (let i = 0; i < 20; i++) pts.push([c.x + c.r * Math.cos(i / 20 * TAU), c.y + c.r * Math.sin(i / 20 * TAU)]); return pts; }
  const segs = [];
  for (let i = 0; i < n - 1; i++) {
    const a = nodes[i], b = nodes[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1e-6;
    const ux = dx / L, uy = dy / L;
    const sg = Math.max(-0.95, Math.min(0.95, (a.r - b.r) / L)), cg = Math.sqrt(1 - sg * sg);
    const nl = [ux * sg - uy * cg, uy * sg + ux * cg];   // left normal
    const nr = [ux * sg + uy * cg, uy * sg - ux * cg];   // right normal
    segs.push({ a, b, nl, nr, ang: Math.atan2(uy, ux) });
  }
  const pts = [];
  const arc = (c, a0, a1, cw) => { // sweep from a0 to a1
    let d = a1 - a0;
    if (cw) { while (d > 0) d -= TAU; } else { while (d < 0) d += TAU; }
    const sgn = Math.max(1, Math.round(Math.abs(d) / 0.35));
    for (let k = 0; k <= sgn; k++) { const a = a0 + d * k / sgn; pts.push([c.x + c.r * Math.cos(a), c.y + c.r * Math.sin(a)]); }
  };
  const join = (c, n1, n2, leftSide) => {
    const a1 = Math.atan2(n1[1], n1[0]), a2 = Math.atan2(n2[1], n2[0]);
    let d = a2 - a1; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
    const convex = leftSide ? d < 0 : d > 0;  // walking forward on left: right turn => convex
    if (Math.abs(d) < 0.02) { pts.push([c.x + c.r * n1[0], c.y + c.r * n1[1]]); return; }
    if (convex) arc(c, a1, a1 + d, d < 0);
    else { const mx = n1[0] + n2[0], my = n1[1] + n2[1], ml = Math.hypot(mx, my) || 1; const k = Math.min(1.6, 1 / Math.max(0.3, Math.cos(d / 2))); pts.push([c.x + c.r * k * mx / ml, c.y + c.r * k * my / ml]); }
  };
  // left side forward
  pts.push([segs[0].a.x + segs[0].a.r * segs[0].nl[0], segs[0].a.y + segs[0].a.r * segs[0].nl[1]]);
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (i < segs.length - 1) join(s.b, s.nl, segs[i + 1].nl, true);
    else arc(s.b, Math.atan2(s.nl[1], s.nl[0]), Math.atan2(s.nr[1], s.nr[0]), true);
  }
  // right side backward (walking backward, the 'right' normals; convex test mirrored)
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i];
    if (i > 0) join(s.a, s.nr, segs[i - 1].nr, true);
    else arc(s.a, Math.atan2(s.nr[1], s.nr[0]), Math.atan2(s.nl[1], s.nl[0]), true);
  }
  return pts;
}

export function chainGeo(nodes, th, o = {}) {
  const s = shapeFromPts(chainPts(nodes));
  if (o.holes) for (const h of o.holes) s.holes.push(circlePath(h[0], h[1], h[2], 12));
  return extrude(s, th, o.bevel ?? 0, 4);
}

export function polyGeo(pts, th, o = {}) {
  const s = shapeFromPts(pts);
  if (o.holes) for (const h of o.holes) s.holes.push(circlePath(h[0], h[1], h[2], 14));
  return extrude(s, th, o.bevel ?? 0, 4);
}

// thin ribbon following polar function r(s), a(s); returns geometry + updater
export function ribbonGeo(n, w, h) {
  // n points; each cross-section = 4 verts (rect w wide radially, h tall)
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 4 * 3), nor = new Float32Array(n * 4 * 3);
  const idx = [];
  for (let i = 0; i < n - 1; i++) {
    const a = i * 4, b = (i + 1) * 4;
    for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; idx.push(a + k, b + k, b + k2, a + k, b + k2, a + k2); }
  }
  g.setIndex(idx);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.userData = { n, w, h };
  return g;
}
export function ribbonUpdate(g, fn) {
  const { n, w, h } = g.userData;
  const pos = g.attributes.position.array, nor = g.attributes.normal.array;
  for (let i = 0; i < n; i++) {
    const [r, a] = fn(i / (n - 1));
    const c = Math.cos(a), s = Math.sin(a), o = i * 12;
    const ri = r - w / 2, ro = r + w / 2;
    pos[o] = ri * c; pos[o + 1] = ri * s; pos[o + 2] = -h / 2;
    pos[o + 3] = ro * c; pos[o + 4] = ro * s; pos[o + 5] = -h / 2;
    pos[o + 6] = ro * c; pos[o + 7] = ro * s; pos[o + 8] = h / 2;
    pos[o + 9] = ri * c; pos[o + 10] = ri * s; pos[o + 11] = h / 2;
    nor[o] = -c * 0.7; nor[o + 1] = -s * 0.7; nor[o + 2] = -0.7;
    nor[o + 3] = c * 0.7; nor[o + 4] = s * 0.7; nor[o + 5] = -0.7;
    nor[o + 6] = c * 0.7; nor[o + 7] = s * 0.7; nor[o + 8] = 0.7;
    nor[o + 9] = -c * 0.7; nor[o + 10] = -s * 0.7; nor[o + 11] = 0.7;
  }
  g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
  g.computeBoundingSphere();
}

// arc of round wire (gongs)
export function wireArcGeo(R, a0, a1, rw, z = 0) {
  const pts = [];
  const n = Math.max(8, Math.round(Math.abs(a1 - a0) * 14));
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push(new THREE.Vector3(R * Math.cos(a), R * Math.sin(a), z)); }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, n * 2, rw, 6, false);
}

// screw: returns merged head geometry and slot geometry
export function screwGeos(r, h) {
  const head = new THREE.CylinderGeometry(r, r * 0.96, h, 14); head.rotateX(Math.PI / 2);
  const slot = new THREE.BoxGeometry(r * 1.9, r * 0.26, h * 0.5);
  return { head, slot };
}

// jewel: domed ruby with oil sink
export function jewelGeo(r, h) {
  const pts = [V2(r * 0.22, -h / 2), V2(r, -h / 2), V2(r, h * 0.2), V2(r * 0.8, h / 2), V2(r * 0.5, h / 2), V2(r * 0.22, h * 0.15)];
  const g = new THREE.LatheGeometry(pts, 14); g.rotateX(Math.PI / 2);
  return g;
}

export function latheZ(profile, seg = 64) { // profile: [[r,z],...]
  const g = new THREE.LatheGeometry(profile.map(p => V2(p[0], p[1])), seg);
  g.rotateX(Math.PI / 2);
  return g;
}

export function merge(geos) {
  const list = geos.map(g => { const c = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(k)) c.deleteAttribute(k); if (!c.attributes.uv) c.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count * 2), 2)); return c; });
  return mergeGeometries(list, false);
}

// two-circle intersection: point at distance r1 from p1 and r2 from p2; side = +1 left of p1->p2, -1 right
export function meet(p1, r1, p2, r2, side = 1) {
  const dx = p2[0] - p1[0], dy = p2[1] - p1[1], d = Math.hypot(dx, dy);
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
  const h2 = r1 * r1 - a * a;
  const h = h2 > 0 ? Math.sqrt(h2) : 0;
  const mx = p1[0] + a * dx / d, my = p1[1] + a * dy / d;
  return [mx - side * h * dy / d, my + side * h * dx / d];
}
