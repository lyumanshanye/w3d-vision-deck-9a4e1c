// Small static-geometry builder: quads/boxes with world-scaled UVs and vertex colours.
import * as THREE from 'three';
export class Geo {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.i = []; }
  get count() { return this.p.length / 3; }
  // quad a,b,c,d (counter-clockwise seen from outside); uv: [u0,v0,u1,v1] or null -> world-scaled; col: [r,g,b] or per-corner array
  quad(a, b, c, d, S = 4, col = null, uvr = null) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const k = this.count; const P = [a, b, c, d];
    for (let q = 0; q < 4; q++) {
      const v = P[q]; this.p.push(v[0], v[1], v[2]); this.n.push(nx, ny, nz);
      if (uvr) { this.uv.push(q === 0 || q === 3 ? uvr[0] : uvr[2], q < 2 ? uvr[1] : uvr[3]); }
      else if (Math.abs(ny) > 0.7) this.uv.push(v[0] / S, v[2] / S); else this.uv.push((Math.abs(nx) > Math.abs(nz) ? v[2] : v[0]) / S, v[1] / S);
      const cc = col ? (Array.isArray(col[0]) ? col[q] : col) : [1, 1, 1]; this.c.push(cc[0], cc[1], cc[2]);
    }
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); return this;
  }
  // box with footprint corners (bottom may be larger than top -> batter). c = centre [x,z], half sizes, rotation, y0..y1
  box(cx, cz, hx, hz, rot, y0, y1, S = 4, col = null, o = {}) {
    const cs = Math.cos(rot), sn = Math.sin(rot); const bx = o.bx || 0; // bx: extra half-size at the bottom (batter)
    const P = (x, z, y, e) => [cx + (x * (hx + e)) * cs - (z * (hz + e)) * sn, y, cz + (x * (hx + e)) * sn + (z * (hz + e)) * cs];
    const lo = (x, z) => P(x, z, y0, bx), hi = (x, z) => P(x, z, y1, 0);
    const cb = col && o.dark ? col.map(v => v * o.dark) : col; const cols = col ? [cb, cb, col, col] : null;
    // sides: +z, +x, -z, -x (outward CCW)
    if (!o.skip || !o.skip.includes('z+')) this.quad(lo(-1, 1), lo(1, 1), hi(1, 1), hi(-1, 1), S, cols);
    if (!o.skip || !o.skip.includes('x+')) this.quad(lo(1, 1), lo(1, -1), hi(1, -1), hi(1, 1), S, cols);
    if (!o.skip || !o.skip.includes('z-')) this.quad(lo(1, -1), lo(-1, -1), hi(-1, -1), hi(1, -1), S, cols);
    if (!o.skip || !o.skip.includes('x-')) this.quad(lo(-1, -1), lo(-1, 1), hi(-1, 1), hi(-1, -1), S, cols);
    if (o.top !== false) this.quad(hi(-1, 1), hi(1, 1), hi(1, -1), hi(-1, -1), S, o.topCol || col);
    return this;
  }
  addGeometry(g, m, col = null) {
    const k = this.count; const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv; const v = new THREE.Vector3(); const nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let q = 0; q < pos.count; q++) { v.fromBufferAttribute(pos, q).applyMatrix4(m); this.p.push(v.x, v.y, v.z); v.fromBufferAttribute(nor, q).applyMatrix3(nm).normalize(); this.n.push(v.x, v.y, v.z); this.uv.push(uv ? uv.getX(q) : 0, uv ? uv.getY(q) : 0); const cc = col || [1, 1, 1]; this.c.push(cc[0], cc[1], cc[2]); }
    const ix = g.index; if (ix) for (let q = 0; q < ix.count; q++) this.i.push(k + ix.getX(q)); else for (let q = 0; q < pos.count; q++) this.i.push(k + q);
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1)); return g;
  }
  mesh(mat, shadow = true) { const m = new THREE.Mesh(this.geometry(), mat); m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; return m; }
}
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function distToPolyline(pl, x, z) { let best = 1e9, bi = 0, bt = 0; for (let i = 0; i < pl.length - 1; i++) { const ax = pl[i][0], az = pl[i][1], bx = pl[i + 1][0] - ax, bz = pl[i + 1][1] - az; const l2 = bx * bx + bz * bz || 1e-9; let t = ((x - ax) * bx + (z - az) * bz) / l2; t = t < 0 ? 0 : (t > 1 ? 1 : t); const d = Math.hypot(x - ax - bx * t, z - az - bz * t); if (d < best) { best = d; bi = i; bt = t; } } return [best, bi, bt]; }
export function pointInPoly(pl, x, z) { let c = false; for (let i = 0, j = pl.length - 1; i < pl.length; j = i++) { const xi = pl[i][0], zi = pl[i][1], xj = pl[j][0], zj = pl[j][1]; if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) c = !c; } return c; }
// arc-length parametrised path
export class Path2 { constructor(pts) { this.p = pts; this.s = [0]; for (let i = 1; i < pts.length; i++) this.s.push(this.s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); this.len = this.s[this.s.length - 1]; }
  at(d, out = [0, 0, 0, 0]) { const s = this.s, p = this.p; d = d < 0 ? 0 : (d > this.len ? this.len : d); let i = 1; while (i < s.length - 1 && s[i] < d) i++; const t = (d - s[i - 1]) / ((s[i] - s[i - 1]) || 1); const dx = p[i][0] - p[i - 1][0], dz = p[i][1] - p[i - 1][1]; const l = Math.hypot(dx, dz) || 1; out[0] = p[i - 1][0] + dx * t; out[1] = p[i - 1][1] + dz * t; out[2] = dx / l; out[3] = dz / l; return out; } }

// Bake instances into one static mesh (software rasterisers pay a large fixed cost per instance).
export function mergeInst(geo, mats, cols) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, col = geo.attributes.color, idx = geo.index; const n = pos.count, N = mats.length, ni = idx.count;
  const P = new Float32Array(n * N * 3), Nn = new Float32Array(n * N * 3), U = new Float32Array(n * N * 2), C = new Float32Array(n * N * 3); const I = new (n * N > 65535 ? Uint32Array : Uint16Array)(ni * N);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (let k = 0; k < N; k++) { const m = mats[k]; nm.getNormalMatrix(m); const c = cols ? cols[k] : [1, 1, 1]; const o = k * n;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m); P[(o + i) * 3] = v.x; P[(o + i) * 3 + 1] = v.y; P[(o + i) * 3 + 2] = v.z; v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); Nn[(o + i) * 3] = v.x; Nn[(o + i) * 3 + 1] = v.y; Nn[(o + i) * 3 + 2] = v.z;
      U[(o + i) * 2] = uv.getX(i); U[(o + i) * 2 + 1] = uv.getY(i); C[(o + i) * 3] = (col ? col.getX(i) : 1) * c[0]; C[(o + i) * 3 + 1] = (col ? col.getY(i) : 1) * c[1]; C[(o + i) * 3 + 2] = (col ? col.getZ(i) : 1) * c[2]; }
    for (let i = 0; i < ni; i++) I[k * ni + i] = idx.getX(i) + o; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); out.setAttribute('uv', new THREE.BufferAttribute(U, 2)); out.setAttribute('color', new THREE.BufferAttribute(C, 3)); out.setIndex(new THREE.BufferAttribute(I, 1)); return out;
}
