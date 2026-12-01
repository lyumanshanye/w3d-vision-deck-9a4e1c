// Sagrada Familia reconstruction — core maths and geometry helpers
import * as THREE from 'three';

export const DEG = Math.PI / 180;
export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// deterministic random numbers
export function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
// value noise (2D / 3D) for organic relief
function h3(x, y, z) { let n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n); }
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let xf = x - xi, yf = y - yi, zf = z - zi;
  xf = xf * xf * (3 - 2 * xf); yf = yf * yf * (3 - 2 * yf); zf = zf * zf * (3 - 2 * zf);
  const a = lerp(lerp(h3(xi, yi, zi), h3(xi + 1, yi, zi), xf), lerp(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), xf), yf);
  const b = lerp(lerp(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), xf), lerp(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), xf), yf);
  return lerp(a, b, zf);
}
export function fbm(x, y, z, oct = 4) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < oct; i++) { s += a * noise3(x * f, y * f, z * f); a *= 0.5; f *= 2.03; } return s; }

// ---------------------------------------------------------------------------
// Sun position for Barcelona (41.4 N) in early May (declination +15 deg).
// Model axes: +X = Nativity facade (north-east), -X = Passion facade (south-west),
// +Z = Glory facade (south-east), -Z = apse (north-west).
export function sunAt(hour) {
  const lat = 41.4 * DEG, dec = 15 * DEG, H = (hour - 12) * 15 * DEG;
  const sinEl = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H);
  const el = Math.asin(sinEl);
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) + Math.PI;
  const ce = Math.cos(el), dn = ce * Math.cos(az), de = ce * Math.sin(az), k = Math.SQRT1_2;
  return { el, az, dir: new THREE.Vector3((dn + de) * k, sinEl, (-dn + de) * k) };
}

// ---------------------------------------------------------------------------
// Geometry accumulator: position, normal, colour, uv and a 3-component "rule" attribute
// (two ruling-line coordinates + a surface code used by the shader overlays).
export class Geo {
  constructor(withRule = true) {
    this.p = []; this.n = []; this.c = []; this.uv = []; this.r = []; this.idx = []; this.count = 0;
    this.withRule = withRule; this.tid = null; this.curId = 0; this.statusMode = false; this.status = 0;
    this.o = { x: 0, y: 0, z: 0, r: 1, g: 1, b: 1, u: 0, v: 0, r0: 0, r1: 0, r2: 0, nx: 0, ny: 0, nz: 0, hasN: false };
  }
  enablePick() { this.tid = []; return this; }
  v(x, y, z, nx, ny, nz, r = 1, g = 1, b = 1, u = 0, v = 0, r0 = 0, r1 = 0, r2 = 0) {
    if (this.statusMode) u = this.status;
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(r, g, b); this.uv.push(u, v);
    if (this.withRule) this.r.push(r0, r1, r2);
    return this.count++;
  }
  tri(a, b, c) { this.idx.push(a, b, c); if (this.tid) this.tid.push(this.curId); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); if (this.tid) this.tid.push(this.curId, this.curId); }
  // flat quad from 4 corner points (counter-clockwise seen from the normal side)
  flatQuad(A, B, C, D, col, rule = [0, 0, 0], uvs = null) {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const P = [A, B, C, D], ids = [];
    for (let k = 0; k < 4; k++) {
      const u = uvs ? uvs[k][0] : (k === 1 || k === 2 ? 1 : 0), v = uvs ? uvs[k][1] : (k >= 2 ? 1 : 0);
      ids.push(this.v(P[k][0], P[k][1], P[k][2], nx, ny, nz, col[0], col[1], col[2], u, v, rule[0], rule[1], rule[2]));
    }
    this.quad(ids[0], ids[1], ids[2], ids[3]);
  }
  flatTri(A, B, C, col, rule = [0, 0, 0]) {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const a = this.v(A[0], A[1], A[2], nx, ny, nz, col[0], col[1], col[2], 0, 0, rule[0], rule[1], rule[2]);
    const b = this.v(B[0], B[1], B[2], nx, ny, nz, col[0], col[1], col[2], 1, 0, rule[0], rule[1], rule[2]);
    const c = this.v(C[0], C[1], C[2], nx, ny, nz, col[0], col[1], col[2], 0, 1, rule[0], rule[1], rule[2]);
    this.tri(a, b, c);
  }
  // axis-aligned-ish box given centre, half sizes and optional Y rotation; flat shaded
  box(cx, cy, cz, hx, hy, hz, col, rotY = 0, topCol = null) {
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const P = (x, y, z) => [cx + x * c + z * s, cy + y, cz - x * s + z * c];
    const a = P(-hx, -hy, -hz), b = P(hx, -hy, -hz), cc = P(hx, -hy, hz), d = P(-hx, -hy, hz);
    const e = P(-hx, hy, -hz), f = P(hx, hy, -hz), g = P(hx, hy, hz), h = P(-hx, hy, hz);
    this.flatQuad(d, cc, g, h, col); this.flatQuad(b, a, e, f, col); this.flatQuad(cc, b, f, g, col); this.flatQuad(a, d, h, e, col);
    this.flatQuad(h, g, f, e, topCol || col); this.flatQuad(a, b, cc, d, col);
  }
  // parametric grid; fn(i, j, o) fills o.x..o.r2 (and optionally o.nx.. with o.hasN = true)
  grid(nu, nv, fn, { wrapU = false, flip = false } = {}) {
    const W = nu + 1, Hh = nv + 1, N = W * Hh, o = this.o;
    const P = new Float32Array(N * 3), A = new Float32Array(N * 8), NN = new Float32Array(N * 3), has = new Uint8Array(N);
    for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i; o.hasN = false; o.r0 = 0; o.r1 = 0; o.r2 = 0; o.r = 1; o.g = 1; o.b = 1; o.u = i / nu; o.v = j / nv;
      fn(i, j, o);
      P[k * 3] = o.x; P[k * 3 + 1] = o.y; P[k * 3 + 2] = o.z;
      A[k * 8] = o.r; A[k * 8 + 1] = o.g; A[k * 8 + 2] = o.b; A[k * 8 + 3] = o.u; A[k * 8 + 4] = o.v; A[k * 8 + 5] = o.r0; A[k * 8 + 6] = o.r1; A[k * 8 + 7] = o.r2;
      if (o.hasN) { has[k] = 1; NN[k * 3] = o.nx; NN[k * 3 + 1] = o.ny; NN[k * 3 + 2] = o.nz; }
    }
    const base = this.count, sgn = flip ? -1 : 1;
    for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i;
      let nx, ny, nz;
      if (has[k]) { nx = NN[k * 3]; ny = NN[k * 3 + 1]; nz = NN[k * 3 + 2]; }
      else {
        let i0 = i - 1, i1 = i + 1;
        if (wrapU) { if (i0 < 0) i0 = nu - 1; if (i1 > nu) i1 = 1; } else { if (i0 < 0) i0 = 0; if (i1 > nu) i1 = nu; }
        const j0 = Math.max(0, j - 1), j1 = Math.min(nv, j + 1);
        const a = (j * W + i0) * 3, b = (j * W + i1) * 3, c = (j0 * W + i) * 3, d = (j1 * W + i) * 3;
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
        const vx = P[d] - P[c], vy = P[d + 1] - P[c + 1], vz = P[d + 2] - P[c + 2];
        nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz);
        if (l > 1e-12) { nx *= sgn / l; ny *= sgn / l; nz *= sgn / l; } else { nx = 0; ny = 1; nz = 0; }
      }
      this.v(P[k * 3], P[k * 3 + 1], P[k * 3 + 2], nx, ny, nz, A[k * 8], A[k * 8 + 1], A[k * 8 + 2], A[k * 8 + 3], A[k * 8 + 4], A[k * 8 + 5], A[k * 8 + 6], A[k * 8 + 7]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * W + i, b = a + 1, c = a + W + 1, d = a + W;
      if (flip) this.quad(a, d, c, b); else this.quad(a, b, c, d);
    }
    return base;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    if (this.withRule) g.setAttribute('aRule', new THREE.BufferAttribute(new Float32Array(this.r), 3));
    g.setIndex(new THREE.BufferAttribute(this.count > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
  get triangles() { return this.idx.length / 3; }
}

// ---------------------------------------------------------------------------
// Gaudi's double-twist column. The base is an n-pointed star polygon; the shaft is the
// INTERSECTION of two copies of that prism twisted in opposite directions. Each time the two
// copies are half a point apart the number of ridges has doubled (n, 2n, 4n, ...) and the
// stage height halves, until the section is practically a circle.
export function makeColumnProfile(n, R, inner = null) {
  const T = 512 * n, q = inner || ({ 4: 0.74, 6: 0.74, 8: 0.78, 10: 0.83, 12: 0.86 }[n] || 0.8);
  const beta = Math.PI / n, base = new Float32Array(T);
  const Ax = R, Bx = q * R * Math.cos(beta), By = q * R * Math.sin(beta), AxB = Ax * By;
  for (let i = 0; i < T; i++) {
    let ph = (i / T) * TAU % (2 * beta); if (ph > beta) ph = 2 * beta - ph;
    base[i] = AxB / (Math.cos(ph) * By - Math.sin(ph) * (Bx - Ax));
  }
  // round the points and the valleys (Gaudi used parabolic fillets)
  const w = Math.max(2, Math.round(T / (n * 14)));
  let cur = base;
  for (let pass = 0; pass < 3; pass++) {
    const nx = new Float32Array(T);
    for (let i = 0; i < T; i++) { let s = 0; for (let k = -w; k <= w; k++) s += cur[(i + k + T) % T]; nx[i] = s / (2 * w + 1); }
    cur = nx;
  }
  const tabs = [cur]; const STAGES = 4;
  for (let k = 0; k < STAGES; k++) {
    const sh = 128 >> k, prev = tabs[k], t = new Float32Array(T);
    for (let i = 0; i < T; i++) t[i] = Math.min(prev[(i - sh + T) % T], prev[(i + sh) % T]);
    tabs.push(t);
  }
  let rmin = Infinity; for (let i = 0; i < T; i++) rmin = Math.min(rmin, cur[i]);
  const look = (tab, ph) => { let f = ph / TAU * T; f = ((f % T) + T) % T; const i = Math.floor(f), fr = f - i; return tab[i] * (1 - fr) + tab[(i + 1) % T] * fr; };
  const prof = {
    n, R, rmin, T, tabs,
    // stage index and progress for a height fraction s (0 base .. 1 top)
    stage(s) { s = clamp(s, 0, 0.99999); const k = Math.min(STAGES, Math.floor(-Math.log2(1 - s))); const a = 1 - Math.pow(2, -k), b = 1 - Math.pow(2, -(k + 1)); return { k, f: (s - a) / (b - a) }; },
    points(s) { const st = prof.stage(s); return st.k >= STAGES ? Infinity : n * (1 << st.k) * (st.f > 0.02 ? 2 : 1); },
    // counter-rotation angle (each copy) at height fraction s
    twist(s) { const st = prof.stage(s); let a = 0; for (let k = 0; k < Math.min(st.k, STAGES); k++) a += Math.PI / (2 * n * (1 << k)); if (st.k < STAGES) a += st.f * Math.PI / (2 * n * (1 << st.k)); return a; },
    r(ph, s) {
      const st = prof.stage(s);
      if (st.k >= STAGES) return lerp(look(tabs[STAGES], ph), rmin, st.f);
      const al = st.f * Math.PI / (2 * n * (1 << st.k));
      return Math.min(look(tabs[st.k], ph - al), look(tabs[st.k], ph + al));
    },
    // the two twisted copies separately (for the geometry lab)
    rSingle(ph, s, dir) { return look(tabs[0], ph - dir * prof.twist(s)); },
    base(ph) { return look(tabs[0], ph); },
  };
  return prof;
}

// One-sheet hyperboloid "funnel" hanging from a collar: neck radius a at height y0, slope c.
export function funnelY(f, x, z) {
  const dx = x - f.x, dz = z - f.z, q = (dx * dx + dz * dz) / (f.a * f.a) - 1;
  return q <= 0 ? f.y0 : f.y0 - f.c * Math.sqrt(q);
}
// Points of the two straight generators of a funnel through the point at (r, phi).
export function funnelRulings(f, x, z, tA = -0.9, tB = null) {
  const dx = x - f.x, dz = z - f.z, r = Math.max(f.a * 1.0001, Math.hypot(dx, dz)), ph = Math.atan2(dz, dx);
  const t0 = Math.sqrt(r * r / (f.a * f.a) - 1), th1 = ph - Math.atan(t0), th2 = ph + Math.atan(t0);
  const te = tB === null ? t0 + 3.2 : tB;
  const P1 = t => new THREE.Vector3(f.x + f.a * (Math.cos(th1) - t * Math.sin(th1)), f.y0 - f.c * t, f.z + f.a * (Math.sin(th1) + t * Math.cos(th1)));
  const P2 = t => new THREE.Vector3(f.x + f.a * (Math.cos(th2) + t * Math.sin(th2)), f.y0 - f.c * t, f.z + f.a * (Math.sin(th2) - t * Math.cos(th2)));
  return [[P1(tA), P1(te)], [P2(tA), P2(te)]];
}
