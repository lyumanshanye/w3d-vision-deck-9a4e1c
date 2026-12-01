// Sagrada Familia reconstruction — interior: plan, hyperboloid vaults, double-twist columns,
// branching structure, window walls with hyperboloid openings, helicoidal stairs, stained glass atlas.
import * as THREE from 'three';
import { Geo, DEG, TAU, clamp, lerp, smooth, mulberry, makeColumnProfile, funnelY, noise3 } from './sf_core.js';

export const Z = { NAVE: 0, CROSS: 1, APSE: 2, TE: 3, TW: 4, AE: 5, AW: 6, AMB: 7 };
const APZ = -15;   // centre of the apse semicircle

export function zoneAt(x, z) {
  const ax = Math.abs(x), az = Math.abs(z);
  if (z < APZ) { const r = Math.hypot(x, z - APZ); return r < 7.5 ? Z.APSE : (r < 15 ? Z.AMB : -1); }
  if (z >= 60) return -1;
  if (ax < 7.5) { if (az < 7.5) return Z.CROSS; return z > 0 ? Z.NAVE : Z.APSE; }
  if (az < 7.5) return ax < 30 ? (x > 0 ? Z.TE : Z.TW) : -1;
  if (z > 0) { if (ax < 22.5 || (z < 15 && ax < 30)) return x > 0 ? Z.AE : Z.AW; return -1; }
  return ax < 30 ? (x > 0 ? Z.AE : Z.AW) : -1;
}
export function isInside(p) { return p.y > -0.5 && p.y < 75 && zoneAt(p.x, p.z) >= 0 && p.y < ceilingAt(p.x, p.z) + 0.5; }
export function ceilingAt(x, z) { const zn = zoneAt(x, z); return zn < 0 ? 0 : [45, 60, 68, 45, 45, 30, 30, 30][zn]; }

// ---------------------------------------------------------------------------------------------
// Hyperboloid collars ("funnels") of the vaults
export const COLUMN_TYPES = {
  6: { n: 6, R: 0.525, H: 11.1, col: [0.66, 0.60, 0.50], stone: 'Montjuïc sandstone' },
  8: { n: 8, R: 0.70, H: 14.8, col: [0.52, 0.52, 0.53], stone: 'granite' },
  10: { n: 10, R: 0.875, H: 18.5, col: [0.22, 0.23, 0.26], stone: 'basalt' },
  12: { n: 12, R: 1.05, H: 22.2, col: [0.45, 0.17, 0.15], stone: 'red porphyry' },
};

function makeFunnels() {
  const F = [];
  const add = (zone, x, z, a, y0, c, N, kind) => F.push({ zone, x, z, a, y0, c, N, kind, id: F.length });
  const arm = (zone, along, s0, s1, mk) => {       // 45 m arms, 15 m wide
    for (let s = s0 + 3.75; s < s1; s += 7.5) { mk(0, s, 1.25, 46.4, 1.0, 24, 'A'); mk(-6.35, s, 0.5, 43.7, 0.62, 12, 'C'); mk(6.35, s, 0.5, 43.7, 0.62, 12, 'C'); }
    for (let s = s0 + 7.5; s < s1 - 0.1; s += 7.5) { mk(-4.3, s, 0.78, 45.1, 0.82, 16, 'B'); mk(4.3, s, 0.78, 45.1, 0.82, 16, 'B'); mk(0, s, 0.42, 44.5, 0.6, 12, 'D'); }
  };
  arm(Z.NAVE, 'z', 7.5, 60, (o, s, a, y, c, N, k) => add(Z.NAVE, o, s, a, y, c, N, k));
  arm(Z.TE, 'x', 7.5, 30, (o, s, a, y, c, N, k) => add(Z.TE, s, o, a, y, c, N, k));
  arm(Z.TW, 'x', 7.5, 30, (o, s, a, y, c, N, k) => add(Z.TW, -s, o, a, y, c, N, k));
  // crossing (60 m)
  add(Z.CROSS, 0, 0, 2.4, 61.5, 1.9, 32, 'X');
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) add(Z.CROSS, 4.7 * sx, 4.7 * sz, 0.8, 58.2, 0.9, 16, 'B');
  for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) add(Z.CROSS, 6.3 * sx, 6.3 * sz, 0.5, 57.0, 0.6, 12, 'C');
  // apse: one great golden hyperboloid
  add(Z.APSE, 0, APZ, 2.3, 70, 7.0, 36, 'G');
  // 30 m aisles on a 3.75 m lattice
  for (let i = -8; i <= 8; i++) for (let j = -4; j <= 16; j++) {
    const x = 3.75 * i, z = 3.75 * j, zn = zoneAt(x, z);
    if (zn !== Z.AE && zn !== Z.AW) continue;
    const even = (i % 2 === 0), evj = (j % 2 === 0);
    const [a, y0, c, N, kind] = even && evj ? [0.85, 31.0, 0.9, 16, 'col'] : (!even && !evj ? [0.8, 30.6, 0.85, 16, 'bay'] : [0.45, 29.7, 0.62, 12, 'small']);
    const m = a + 0.25;
    if (zoneAt(x + m, z) !== zn || zoneAt(x - m, z) !== zn || zoneAt(x, z + m) !== zn || zoneAt(x, z - m) !== zn) continue;
    add(zn, x, z, a, y0, c, N, kind);
  }
  // ambulatory ring
  for (let k = 0; k < 7; k++) { const b = (k + 0.5) * Math.PI / 7; add(Z.AMB, 11.25 * Math.cos(b), APZ - 11.25 * Math.sin(b), 0.8, 30.6, 0.85, 16, 'bay'); }
  for (let k = 1; k < 7; k++) { const b = k * Math.PI / 7; add(Z.AMB, 11.25 * Math.cos(b), APZ - 11.25 * Math.sin(b), 0.45, 29.7, 0.62, 12, 'small'); }
  // neighbour lists
  for (const f of F) f.nb = F.filter(g => g !== f && g.zone === f.zone && Math.hypot(g.x - f.x, g.z - f.z) < 13);
  return F;
}

export class Interior {
  constructor() {
    this.funnels = makeFunnels();
    this.byZone = []; for (let z = 0; z < 8; z++) this.byZone.push(this.funnels.filter(f => f.zone === z));
    this.columns = []; this.branches = []; this.knots = []; this.lows = [];
    this.surfaces = [];          // pick descriptors
    this.walls = [];             // wall specs (also used to paint the glass atlas)
    this.projWalls = [];         // walls used for the sun projection in the shader
    this.profiles = {};
    for (const k of [4, 6, 8, 10, 12]) this.profiles[k] = makeColumnProfile(k, 1);
  }
  surf(desc) { this.surfaces.push(desc); return this.surfaces.length - 1; }

  // vault height (max of the hyperboloid collars of a zone) and the id of the top collar
  top2(zone, x, z, out) {
    let a = -1e9, b = -1e9, ia = null;
    const L = this.byZone[zone];
    for (let i = 0; i < L.length; i++) { const f = L[i]; const dx = x - f.x, dz = z - f.z; if (dx * dx + dz * dz > 400 && L.length > 1) continue; const y = funnelY(f, x, z); if (y > a) { b = a; a = y; ia = f; } else if (y > b) b = y; }
    out.a = a; out.b = b; out.f = ia; return out;
  }
  vault(zone, x, z) { const o = this._o || (this._o = {}); this.top2(zone, x, z, o); const k = 0.7, h = Math.max(k - (o.a - o.b), 0) / k; return o.a + h * h * k * 0.25; }
  vaultAt(x, z) { const zn = zoneAt(x, z); return zn < 0 ? 0 : this.vault(zn, x, z); }
  funnelAt(x, z) { const zn = zoneAt(x, z); if (zn < 0) return null; const o = {}; this.top2(zn, x, z, o); o.junction = (o.a - o.b) < 0.45; return o; }

  // ---- vault patches -------------------------------------------------------------------
  addFunnel(geo, glow, f, K, G, pick) {
    const self = this, Rb = new Float32Array(K + 1), o2 = {};
    const inside = (x, z) => { if (zoneAt(x, z) !== f.zone) return false; const y = funnelY(f, x, z); for (const g of f.nb) if (funnelY(g, x, z) > y + 1e-7) return false; return true; };
    for (let k = 0; k < K; k++) {
      const ph = TAU * k / K, cs = Math.cos(ph), sn = Math.sin(ph);
      let r = f.a * 1.01; const step = 0.22, rmax = 16;
      while (r < rmax && inside(f.x + (r + step) * cs, f.z + (r + step) * sn)) r += step;
      let lo = r, hi = r + step;
      for (let it = 0; it < 10; it++) { const m = (lo + hi) / 2; if (inside(f.x + m * cs, f.z + m * sn)) lo = m; else hi = m; }
      Rb[k] = lo + 0.07;
    }
    Rb[K] = Rb[0];
    const gold = [0.80, 0.56, 0.16], green = [0.20, 0.42, 0.26], cream = [0.74, 0.70, 0.62];
    const acc = (f.kind === 'A' || f.kind === 'X' || f.kind === 'col' || f.kind === 'G') ? gold : green;
    const e = 0.04;
    geo.grid(K, G.length - 1, (i, j, o) => {
      const ph = TAU * i / K, cs = Math.cos(ph), sn = Math.sin(ph), q = G[j];
      const r = f.a + (Rb[i] - f.a) * q, x = f.x + r * cs, z = f.z + r * sn;
      o.x = x; o.z = z; o.y = j === 0 ? f.y0 : self.vault(f.zone, x, z);
      const rr = Math.max(r, f.a * 1.04), xx = f.x + rr * cs, zz = f.z + rr * sn;
      let gx = (self.vault(f.zone, xx + e, zz) - self.vault(f.zone, xx - e, zz)) / (2 * e), gz = (self.vault(f.zone, xx, zz + e) - self.vault(f.zone, xx, zz - e)) / (2 * e);
      const l = Math.hypot(gx, 1, gz); o.nx = gx / l; o.ny = -1 / l; o.nz = gz / l; o.hasN = true;
      const t = Math.sqrt(Math.max(r * r / (f.a * f.a) - 1, 0)), at = Math.atan(t);
      o.r0 = (ph - at) * f.N / TAU; o.r1 = (ph + at) * f.N / TAU; o.r2 = 1;
      const m = f.kind === 'G' ? smooth(3.2, 0.6, t) : smooth(1.1, 0.15, t);       // mosaic ring near the collar
      const ao = 0.80 + 0.20 * smooth(0.0, 1.0, q) - 0.18 * smooth(0.75, 1.0, q);
      o.r = lerp(cream[0], acc[0], m) * ao; o.g = lerp(cream[1], acc[1], m) * ao; o.b = lerp(cream[2], acc[2], m) * ao;
      o.u = x / 3; o.v = z / 3;
    }, { flip: true });
    if (pick) return;
    if (f.a < 0.6) { const c1 = glow.v(f.x, f.y0 + 0.02, f.z, 0, -1, 0, 0.85, 0.7, 0.4, 0.5, 0.5); let pv = -1; for (let i = 0; i <= 10; i++) { const ph = TAU * i / 10, id = glow.v(f.x + f.a * 1.02 * Math.cos(ph), f.y0 + 0.02, f.z + f.a * 1.02 * Math.sin(ph), 0, -1, 0, 0.5, 0.36, 0.14, 0, 0); if (pv >= 0) glow.tri(c1, pv, id); pv = id; } return; }
    // collar above the neck (the same hyperboloid continued upwards) and luminous oculus
    const Kc = Math.max(12, K >> 1), hc = 1.1;
    geo.grid(Kc, 1, (i, j, o) => {
      const ph = TAU * i / Kc, t = j * hc, r = f.a * Math.sqrt(1 + t * t);
      o.x = f.x + r * Math.cos(ph); o.z = f.z + r * Math.sin(ph); o.y = f.y0 + f.c * t;
      const at = Math.atan(t); o.r0 = (ph + at) * f.N / TAU; o.r1 = (ph - at) * f.N / TAU; o.r2 = 1;
      o.r = acc[0] * 1.1; o.g = acc[1] * 1.1; o.b = acc[2] * 1.1; o.u = ph; o.v = t;
    });
    const rt = f.a * Math.sqrt(1 + hc * hc) * 1.02, yt = f.y0 + f.c * hc, c0 = glow.v(f.x, yt, f.z, 0, -1, 0, 1, 0.97, 0.88, 0.5, 0.5);
    let prev = -1, first = -1;
    for (let i = 0; i <= Kc; i++) {
      const ph = TAU * i / Kc, id = glow.v(f.x + rt * Math.cos(ph), yt, f.z + rt * Math.sin(ph), 0, -1, 0, 0.8, 0.72, 0.52, 0, 0);
      if (prev >= 0) glow.tri(c0, prev, id); prev = id; if (first < 0) first = id;
    }
  }

  findLows() {
    const lows = [], st = 0.25, self = this;
    for (let zn = 0; zn < 8; zn++) {
      if (this.byZone[zn].length < 2) continue;
      for (let x = -30; x <= 30; x += st) for (let z = -30; z <= 60; z += st) {
        if (zoneAt(x, z) !== zn) continue;
        const v = this.vault(zn, x, z); let ok = true;
        for (let dx = -1; dx <= 1 && ok; dx++) for (let dz = -1; dz <= 1; dz++) {
          if (!dx && !dz) continue;
          const X = x + dx * st, Zz = z + dz * st;
          if (zoneAt(X, Zz) !== zn) { ok = false; break; }
          if (self.vault(zn, X, Zz) < v) { ok = false; break; }
        }
        if (ok && !lows.some(l => l.zone === zn && Math.hypot(l.x - x, l.z - z) < 1.7)) lows.push({ x, z, y: v, zone: zn, used: 0 });
      }
    }
    // the apse hyperboloid has no junction points: support it on a ring
    const fa = this.byZone[Z.APSE][0];
    for (const [x, z] of [[-5.9, -11.2], [5.9, -11.2], [-5.4, -18.6], [5.4, -18.6], [-2.6, -21.3], [2.6, -21.3]]) lows.push({ x, z, y: funnelY(fa, x, z), zone: Z.APSE, used: 0 });
    this.lows = lows; return lows;
  }

  // ---- columns -----------------------------------------------------------------------------
  layoutColumns() {
    const C = this.columns, add = (x, z, n) => C.push({ x, z, n, ...COLUMN_TYPES[n], id: C.length });
    for (const sx of [1, -1]) {
      for (let z = 22.5; z < 56; z += 7.5) add(7.5 * sx, z, 8);
      add(7.5 * sx, 15, 10); add(7.5 * sx, -15, 10);
      for (const sz of [1, -1]) { add(7.5 * sx, 7.5 * sz, 12); add(15 * sx, 7.5 * sz, 10); add(22.5 * sx, 7.5 * sz, 8); }
      for (let z = 15; z < 56; z += 7.5) add(15 * sx, z, 6);
    }
    for (const b of [36, 72, 108, 144]) add(7.5 * Math.cos(b * DEG), APZ - 7.5 * Math.sin(b * DEG), 8);
  }
  addColumn(geo, c, M, rings, pick) {
    const prof = this.profiles[c.n], R = c.R, H = c.H, col = c.col;
    // rings: equal counts per twist stage
    const S = [];
    const per = rings;
    for (let k = 0; k < 4; k++) { const a = 1 - Math.pow(2, -k), b = 1 - Math.pow(2, -(k + 1)), nk = Math.max(1, Math.round(per[k])); for (let i = 0; i < nk; i++) S.push(a + (b - a) * i / nk); }
    S.push(0.9375, 0.97, 1.0);
    geo.grid(M, S.length - 1, (i, j, o) => {
      const ph = TAU * i / M, s = S[j];
      let r = prof.r(ph, s) * R;
      const y = s * H; if (y < 0.55) r *= 1.0 + 0.13 * smooth(0.55, 0.35, y);
      o.x = c.x + r * Math.cos(ph); o.z = c.z + r * Math.sin(ph); o.y = y;
      const rn = (prof.r(ph - 0.05, s) + prof.r(ph + 0.05, s)) * 0.5 * R, ao = (0.72 + 0.28 * smooth(0, 2.5, y)) * (0.80 + 0.20 * clamp((r - rn) / R * 30 + 0.6, 0, 1));
      const gr = 0.92 + 0.16 * noise3(o.x * 1.7, y * 0.6, o.z * 1.7);
      o.r = col[0] * ao * gr; o.g = col[1] * ao * gr; o.b = col[2] * ao * gr;
      o.u = i / M * 3; o.v = y / 2.2; o.r0 = y * 0.5 + 0.5; o.r1 = 0.5; o.r2 = 2;
    }, { flip: true });
  }
  addKnot(geo, k, col, nu = 16, nv = 8) {
    geo.grid(nu, nv, (i, j, o) => {
      const ph = TAU * i / nu, th = Math.PI * j / nv, st = Math.sin(th);
      o.x = k.x + k.rx * st * Math.cos(ph); o.y = k.y + k.ry * Math.cos(th); o.z = k.z + k.rx * st * Math.sin(ph);
      const sh = 0.86 + 0.14 * Math.cos(th);
      o.r = col[0] * sh; o.g = col[1] * sh; o.b = col[2] * sh; o.u = i / nu * 2; o.v = j / nv; o.r0 = 0.5; o.r1 = 0.5; o.r2 = 5;
    });
  }
  addBranch(geo, A, B, ra, rb, col, K = 10, S = 4, npts = 4) {
    const d = new THREE.Vector3().subVectors(B, A), len = d.length(); d.normalize();
    const u = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    const w = new THREE.Vector3().crossVectors(d, u);
    geo.grid(K, S, (i, j, o) => {
      const ph = TAU * i / K, s = j / S, flute = 1 + 0.10 * (1 - s) * Math.cos(npts * ph) * Math.cos(npts * ph + s * 2.2);
      let r = lerp(ra, rb, s) * flute; if (j === S) r *= 1.35;       // small flare where it meets the vault
      const cs = Math.cos(ph) * r, sn = Math.sin(ph) * r;
      o.x = A.x + d.x * s * len + u.x * cs + w.x * sn; o.y = A.y + d.y * s * len + u.y * cs + w.y * sn; o.z = A.z + d.z * s * len + u.z * cs + w.z * sn;
      const sh = 0.9 + 0.1 * s; o.r = col[0] * sh; o.g = col[1] * sh; o.b = col[2] * sh; o.u = i / K * 2; o.v = s * len / 2.2; o.r0 = o.y * 2; o.r1 = 0.5; o.r2 = 6;
    });
  }
  planBranches() {
    const lows = this.lows, C = this.columns;
    // nearest column distance for each low point
    for (const l of lows) { l.dmin = 1e9; for (const c of C) l.dmin = Math.min(l.dmin, Math.hypot(c.x - l.x, c.z - l.z)); }
    for (const c of C) {
      const y1 = c.H + 0.75 * c.R * 1.3;
      const K1 = { x: c.x, y: y1, z: c.z, rx: c.R * 1.32, ry: c.R * 1.75, col: c.col, c };
      this.knots.push(K1); c.knot = K1; c.branches = [];
      const near = lows.map(l => ({ l, d: Math.hypot(c.x - l.x, c.z - l.z) })).filter(o => o.d > 0.9 && o.d < 6.2 && o.d <= o.l.dmin * 1.15 + 0.2).sort((a, b) => a.d - b.d).slice(0, 7);
      const groups = new Map();
      for (const { l } of near) {
        if (l.y - y1 <= 19) { this.branches.push({ A: new THREE.Vector3(c.x, y1 + 0.2, c.z), B: new THREE.Vector3(l.x, l.y + 0.35, l.z), ra: c.R * 0.46, rb: c.R * 0.24 + 0.05, col: c.col, c, level: 1 }); l.used++; }
        else { if (!groups.has(l.zone)) groups.set(l.zone, []); groups.get(l.zone).push(l); }
      }
      for (const [zn, L] of groups) {
        let mx = 0, mz = 0, my = 0; for (const l of L) { mx += l.x; mz += l.z; my += l.y; } mx /= L.length; mz /= L.length; my /= L.length;
        const K2 = { x: c.x + 0.42 * (mx - c.x), y: y1 + 0.52 * (my - y1), z: c.z + 0.42 * (mz - c.z), rx: c.R * 0.85, ry: c.R * 1.1, col: c.col, c };
        this.knots.push(K2);
        this.branches.push({ A: new THREE.Vector3(c.x, y1 + 0.2, c.z), B: new THREE.Vector3(K2.x, K2.y, K2.z), ra: c.R * 0.62, rb: c.R * 0.5, col: c.col, c, level: 1, noFlare: true });
        for (const l of L) { this.branches.push({ A: new THREE.Vector3(K2.x, K2.y + 0.1, K2.z), B: new THREE.Vector3(l.x, l.y + 0.35, l.z), ra: c.R * 0.36, rb: c.R * 0.17 + 0.05, col: c.col, c, level: 2 }); l.used++; }
      }
    }
  }

  // ---- walls with hyperboloid window openings -------------------------------------------
  // spec: {o:[x,y,z], ex:[x,0,z], w, h, windows:[{u,v,rx,ry}], region, uOff, depth, arch:{rise,bay}, back, th, group, label}
  addWall(geo, glass, spec, pick) {
    const { o, ex, w, h } = spec, n = [-ex[2], 0, ex[0]];      // n = ex x up, points into the room
    const col = spec.col || [0.60, 0.565, 0.50], fl = 0.45, d = spec.depth || 0.8, wins = spec.windows || [];
    const W = (u, v, dep = 0) => [o[0] + ex[0] * u - n[0] * dep, o[1] + v, o[2] + ex[2] * u - n[2] * dep];
    spec.n = n;
    if (pick) { geo.flatQuad(W(0, 0), W(w, 0), W(w, h), W(0, h), col); return; }
    // contour (counter-clockwise), optionally with pointed arches along the bottom edge
    const contour = [];
    if (spec.arch) {
      const nb = Math.round(w / spec.arch.bay), seg = 10;
      for (let b = 0; b < nb; b++) for (let k = 0; k < seg; k++) { const f = k / seg; contour.push(new THREE.Vector2((b + f) * spec.arch.bay, spec.arch.rise * (1 - Math.pow(Math.abs(2 * f - 1), 1.7)))); }
      contour.push(new THREE.Vector2(w, 0));
    } else { contour.push(new THREE.Vector2(0, 0), new THREE.Vector2(w, 0)); }
    contour.push(new THREE.Vector2(w, h), new THREE.Vector2(0, h));
    const holes = wins.map(q => { const pts = [], K = q.rx > 2.5 ? 28 : 18; for (let k = 0; k < K; k++) { const a = -TAU * k / K; pts.push(new THREE.Vector2(q.u + (q.rx + fl) * Math.cos(a), q.v - o[1] + (q.ry + fl) * Math.sin(a))); } return pts; });
    const all = contour.concat(...holes), tris = THREE.ShapeUtils.triangulateShape(contour, holes);
    // conforming subdivision so that per-vertex lighting has enough samples on the big flat faces
    const pts2 = all.map(p => [p.x, p.y]); let T = tris.map(t => [t[0], t[1], t[2]]);
    const LMAX = 5.2;
    for (let pass = 0; pass < 5; pass++) {
      const mid = new Map(), out = []; let any = false;
      const long = (a, b) => Math.hypot(pts2[a][0] - pts2[b][0], pts2[a][1] - pts2[b][1]) > LMAX;
      const M = (a, b) => { const k = a < b ? a * 100000 + b : b * 100000 + a; let m = mid.get(k); if (m === undefined) { m = pts2.length; pts2.push([(pts2[a][0] + pts2[b][0]) / 2, (pts2[a][1] + pts2[b][1]) / 2]); mid.set(k, m); } return m; };
      for (const [a, b, c] of T) {
        const ab = long(a, b), bc = long(b, c), ca = long(c, a), n3 = ab + bc + ca;
        if (!n3) { out.push([a, b, c]); continue; }
        any = true;
        if (n3 === 3) { const x = M(a, b), y = M(b, c), z = M(c, a); out.push([a, x, z], [x, b, y], [z, y, c], [x, y, z]); }
        else if (n3 === 1) { if (ab) { const x = M(a, b); out.push([a, x, c], [x, b, c]); } else if (bc) { const y = M(b, c); out.push([a, b, y], [a, y, c]); } else { const z = M(c, a); out.push([a, b, z], [z, b, c]); } }
        else { if (!ca) { const x = M(a, b), y = M(b, c); out.push([x, b, y], [a, x, y], [a, y, c]); } else if (!ab) { const y = M(b, c), z = M(c, a); out.push([z, y, c], [a, b, y], [a, y, z]); } else { const x = M(a, b), z = M(c, a); out.push([a, x, z], [x, b, c], [x, c, z]); } }
      }
      T = out; if (!any) break;
    }
    const base = geo.count;
    for (const p of pts2) { const P = W(p[0], p[1]); const sh = 0.86 + 0.14 * noise3(P[0] * 0.3, P[1] * 0.3, P[2] * 0.3) - 0.12 * smooth(3, 0, p[1] + o[1]); geo.v(P[0], P[1], P[2], n[0], n[1], n[2], col[0] * sh, col[1] * sh, col[2] * sh, p[0] / 3, (p[1] + o[1]) / 3, 0, 0, 0); }
    for (const t of T) geo.tri(base + t[0], base + t[1], base + t[2]);
    // back face + soffit for walls that hang between two spaces
    if (spec.back) {
      const th = spec.th || 1.1, b2 = geo.count, tr2 = THREE.ShapeUtils.triangulateShape(contour, []);
      for (const p of contour) { const P = W(p.x, p.y, th); geo.v(P[0], P[1], P[2], -n[0], 0, -n[2], col[0] * 0.85, col[1] * 0.85, col[2] * 0.85, p.x / 3, p.y / 3, 0, 0, 0); }
      for (const t of tr2) geo.tri(b2 + t[0], b2 + t[2], b2 + t[1]);
      for (let k = 0; k < contour.length - 3; k++) { const a = contour[k], b = contour[k + 1]; geo.flatQuad(W(a.x, a.y, th), W(b.x, b.y, th), W(b.x, b.y), W(a.x, a.y), [col[0] * 0.7, col[1] * 0.7, col[2] * 0.7]); }
    }
    // hyperboloid reveals: straight generators from the rim ellipse to the (smaller) throat ellipse
    const tau = 55 * DEG, NL = 24;
    for (const q of wins) {
      const KW = q.rx > 2.5 ? 28 : 18, vv = q.v - o[1];
      geo.grid(KW, 1, (i, j, oo) => {
        const th = TAU * i / KW, s = j;
        const ru = q.u + (q.rx + fl) * Math.cos(th + tau), rv = vv + (q.ry + fl) * Math.sin(th + tau);
        const tu = q.u + q.rx * Math.cos(th), tv = vv + q.ry * Math.sin(th);
        const P = W(lerp(ru, tu, s), lerp(rv, tv, s), d * s);
        oo.x = P[0]; oo.y = P[1]; oo.z = P[2];
        const b = (q.rx + fl) / q.rx, dl = Math.atan2((1 - s) * b * Math.sin(tau), s + (1 - s) * b * Math.cos(tau));
        oo.r0 = th * NL / TAU; oo.r1 = (th + 2 * dl) * NL / TAU; oo.r2 = 1;
        const sh = 1.0 - 0.35 * s; oo.r = col[0] * sh; oo.g = col[1] * sh; oo.b = col[2] * sh; oo.u = i / KW * 4; oo.v = s;
      });
    }
    // glass plane behind the wall face, textured from the atlas
    if (wins.length && spec.region) {
      const R = spec.region, uo = spec.uOff || 0, g = spec.group || 0;
      const U = u => (R.px + (u + uo) / R.w * R.pw) / 4096, V = v => 1 - (R.py + (1 - (v - R.v0) / (R.v1 - R.v0)) * R.ph) / 4096;
      const y0 = o[1], pts = [[0, 0], [w, 0], [w, h], [0, h]].map(([u, v]) => { const P = W(u, v, d * 0.96); return glass.v(P[0], P[1], P[2], n[0], 0, n[2], g, 0, 0, U(u), V(v + y0)); });
      glass.quad(pts[0], pts[1], pts[2], pts[3]);
    }
  }

  layoutWalls(REG) {
    const Wl = this.walls, lower = (u0, sc = 1) => [{ u: u0 + 3.75, v: 22.0, rx: 1.9, ry: 1.9, rose: 1 }, { u: u0 + 2.2, v: 12.6, rx: 0.95, ry: 4.4 }, { u: u0 + 5.3, v: 12.6, rx: 0.95, ry: 4.4 }, { u: u0 + 3.75, v: 18.3, rx: 0.62, ry: 0.62, rose: 1 }];
    const clere = u0 => [{ u: u0 + 3.75, v: 38.6, rx: 1.5, ry: 1.5, rose: 1 }, { u: u0 + 1.7, v: 32.9, rx: 0.7, ry: 2.0 }, { u: u0 + 3.75, v: 33.3, rx: 0.7, ry: 2.0 }, { u: u0 + 5.8, v: 32.9, rx: 0.7, ry: 2.0 }];
    const bays = (fn, n, off = 0) => { const a = []; for (let b = 0; b < n; b++) a.push(...fn(off + b * 7.5)); return a; };
    // outer aisle walls
    Wl.push({ key: 'E', label: 'Nativity-side aisle wall', o: [22.5, 0, 15], ex: [0, 0, 1], w: 45, h: 33, windows: bays(lower, 6), region: REG.E, group: 0, paint: 1, proj: { flag: 2 }, tOf: u => u / 45 });
    Wl.push({ key: 'W', label: 'Passion-side aisle wall', o: [-22.5, 0, 60], ex: [0, 0, -1], w: 45, h: 33, windows: bays(lower, 6), region: REG.W, group: 1, paint: 1, proj: { flag: 2 }, tOf: u => 1 - u / 45 });
    // clerestory of the central nave
    Wl.push({ key: 'CE', label: 'clerestory (Nativity side)', o: [7.5, 27.4, 7.5], ex: [0, 0, 1], w: 52.5, h: 20.6, windows: bays(clere, 6, 7.5), region: REG.CE, group: 0, paint: 1, proj: { flag: 1 }, depth: 0.6, arch: { rise: 2.3, bay: 7.5 }, back: 1, tOf: u => (u - 7.5) / 45 });
    Wl.push({ key: 'CW', label: 'clerestory (Passion side)', o: [-7.5, 27.4, 60], ex: [0, 0, -1], w: 52.5, h: 20.6, windows: bays(clere, 6, 0), region: REG.CW, group: 1, paint: 1, proj: { flag: 1 }, depth: 0.6, arch: { rise: 2.3, bay: 7.5 }, back: 1, tOf: u => 1 - u / 45 });
    // transept end walls (inside faces of the Nativity and Passion facades)
    const tEnd = () => [{ u: 15, v: 34.5, rx: 3.0, ry: 3.0, rose: 1 }, { u: 11.9, v: 22.5, rx: 1.0, ry: 5.2 }, { u: 15, v: 23.3, rx: 1.0, ry: 5.2 }, { u: 18.1, v: 22.5, rx: 1.0, ry: 5.2 }, { u: 9.7, v: 31.2, rx: 0.7, ry: 0.7, rose: 1 }, { u: 20.3, v: 31.2, rx: 0.7, ry: 0.7, rose: 1 },
    { u: 3.75, v: 21.5, rx: 1.5, ry: 1.5, rose: 1 }, { u: 3.75, v: 13.2, rx: 1.0, ry: 4.2 }, { u: 26.25, v: 21.5, rx: 1.5, ry: 1.5, rose: 1 }, { u: 26.25, v: 13.2, rx: 1.0, ry: 4.2 }];
    Wl.push({ key: 'TE', label: 'Nativity facade (inner wall)', o: [30, 0, -15], ex: [0, 0, 1], w: 30, h: 48, windows: tEnd(), region: REG.TE, group: 0, paint: 1, proj: { flag: 3 }, tOf: u => 0.15 + 0.5 * u / 30 });
    Wl.push({ key: 'TW', label: 'Passion facade (inner wall)', o: [-30, 0, 15], ex: [0, 0, -1], w: 30, h: 48, windows: tEnd(), region: REG.TW, group: 1, paint: 1, proj: { flag: 3 }, tOf: u => 0.65 - 0.5 * u / 30 });
    // Glory facade (inner wall)
    const gl = [{ u: 22.5, v: 35, rx: 3.4, ry: 3.4, rose: 1 }, { u: 17.9, v: 22, rx: 0.95, ry: 5.5 }, { u: 21, v: 23, rx: 0.95, ry: 5.5 }, { u: 24, v: 23, rx: 0.95, ry: 5.5 }, { u: 27.1, v: 22, rx: 0.95, ry: 5.5 }, ...lower(0), ...lower(7.5), ...lower(30), ...lower(37.5)];
    Wl.push({ key: 'G', label: 'Glory facade (inner wall)', o: [22.5, 0, 60], ex: [-1, 0, 0], w: 45, h: 48, windows: gl, region: REG.G, group: 2, paint: 1, proj: { flag: 3 }, tOf: u => u / 45 });
    // transept clerestories and short return walls (share glass with the nave regions)
    for (const sz of [1, -1]) {
      Wl.push({ key: 'c', label: 'transept clerestory', o: sz > 0 ? [30, 27.4, 7.5] : [7.5, 27.4, -7.5], ex: [-sz, 0, 0], w: 22.5, h: 20.6, windows: bays(clere, 3), region: REG.CE, uOff: 7.5, group: 0, depth: 0.6, arch: { rise: 2.3, bay: 7.5 }, back: 1 });
      Wl.push({ key: 'c', label: 'transept clerestory', o: sz > 0 ? [-7.5, 27.4, 7.5] : [-30, 27.4, -7.5], ex: [-sz, 0, 0], w: 22.5, h: 20.6, windows: bays(clere, 3), region: REG.CW, uOff: 7.5, group: 1, depth: 0.6, arch: { rise: 2.3, bay: 7.5 }, back: 1 });
    }
    Wl.push({ key: 'r', label: 'transept wall', o: [30, 0, 15], ex: [-1, 0, 0], w: 7.5, h: 33, windows: lower(0), region: REG.E, uOff: 0, group: 0 });
    Wl.push({ key: 'r', label: 'transept wall', o: [-22.5, 0, 15], ex: [-1, 0, 0], w: 7.5, h: 33, windows: lower(0), region: REG.W, uOff: 37.5, group: 1 });
    Wl.push({ key: 'r', label: 'transept wall', o: [15, 0, -15], ex: [1, 0, 0], w: 15, h: 33, windows: bays(lower, 2), region: REG.E, uOff: 0, group: 3 });
    Wl.push({ key: 'r', label: 'transept wall', o: [-30, 0, -15], ex: [1, 0, 0], w: 15, h: 33, windows: bays(lower, 2), region: REG.W, uOff: 30, group: 3 });
    // apse arm walls and crossing lantern
    Wl.push({ key: 'a', label: 'apse wall', o: [7.5, 27.4, -15], ex: [0, 0, 1], w: 7.5, h: 45, windows: clere(0), region: REG.CE, uOff: 7.5, group: 3, depth: 0.6, arch: { rise: 2.3, bay: 7.5 }, back: 1 });
    Wl.push({ key: 'a', label: 'apse wall', o: [-7.5, 27.4, -7.5], ex: [0, 0, -1], w: 7.5, h: 45, windows: clere(0), region: REG.CW, uOff: 0, group: 3, depth: 0.6, arch: { rise: 2.3, bay: 7.5 }, back: 1 });
    const lw = [{ u: 3.75, v: 54.5, rx: 1.0, ry: 1.0, rose: 1 }, { u: 7.5, v: 56.5, rx: 1.15, ry: 1.15, rose: 1 }, { u: 11.25, v: 54.5, rx: 1.0, ry: 1.0, rose: 1 }];
    Wl.push({ key: 'l', label: 'crossing lantern', o: [7.5, 42.5, -7.5], ex: [0, 0, 1], w: 15, h: 20.5, windows: lw, region: REG.WH, group: 4, depth: 0.6, arch: { rise: 3.2, bay: 15 }, back: 1, paint: 1 });
    Wl.push({ key: 'l', label: 'crossing lantern', o: [-7.5, 42.5, 7.5], ex: [0, 0, -1], w: 15, h: 20.5, windows: lw, region: REG.WH, group: 4, depth: 0.6, arch: { rise: 3.2, bay: 15 }, back: 1 });
    Wl.push({ key: 'l', label: 'crossing lantern', o: [7.5, 42.5, 7.5], ex: [-1, 0, 0], w: 15, h: 20.5, windows: lw, region: REG.WH, group: 4, depth: 0.6, arch: { rise: 3.2, bay: 15 }, back: 1 });
    Wl.push({ key: 'l', label: 'crossing lantern', o: [-7.5, 42.5, -7.5], ex: [1, 0, 0], w: 15, h: 30, windows: lw, region: REG.WH, group: 4, depth: 0.6, arch: { rise: 3.2, bay: 15 }, back: 1 });
    // polygonal apse: ambulatory outer wall (7 chapels) and the tall drum above the presbytery
    for (let k = 0; k < 7; k++) {
      const b0 = k * Math.PI / 7, b1 = (k + 1) * Math.PI / 7;
      for (const [R, y0, hh, key, wins, reg] of [[15, 0, 33, 'AM', q => [{ u: q / 2, v: 21.5, rx: 1.4, ry: 1.4, rose: 1 }, { u: q / 2, v: 13.2, rx: 1.0, ry: 4.2 }], REG.AM],
      [7.5, 27.4, 45, 'DR', q => [{ u: q / 2, v: 38.0, rx: 0.85, ry: 4.0 }, { u: q / 2, v: 49.5, rx: 0.85, ry: 3.4 }, { u: q / 2, v: 57.6, rx: 0.9, ry: 0.9, rose: 1 }], REG.DR]]) {
        // seen from inside the wall runs from angle b1 (left) to b0 (right)
        const A = [R * Math.cos(b0), APZ - R * Math.sin(b0)], B = [R * Math.cos(b1), APZ - R * Math.sin(b1)];
        const w = Math.hypot(A[0] - B[0], A[1] - B[1]), ex = [(B[0] - A[0]) / w, 0, (B[1] - A[1]) / w];
        const spec = { key, label: key === 'AM' ? 'apse chapel wall' : 'apse drum', o: [B[0], y0, B[1]], ex: [-ex[0], 0, -ex[2]], w, h: hh, windows: wins(w), region: reg, uOff: k * w, group: 3, paint: 1, tOf: u => k / 6 };
        if (key === 'DR') { spec.depth = 0.5; spec.arch = { rise: 1.8, bay: w }; spec.back = 1; }
        Wl.push(spec);
      }
    }
  }

  // helicoidal stair: every tread edge is a horizontal straight line meeting the axis
  addStair(geo, cx, cz, yTop, dirSign, res = 1) {
    const r0 = 0.75, r1 = 2.35, rise = 0.185, perTurn = 18, n = Math.round(yTop / rise), da = TAU / perTurn * dirSign;
    const col = [0.62, 0.585, 0.52], P = (r, a, y) => [cx + r * Math.cos(a), y, cz + r * Math.sin(a)];
    for (let k = 0; k < n; k++) {
      const a0 = k * da, a1 = (k + 1) * da, y = (k + 1) * rise;
      const A = P(r0, a0, y), B = P(r1, a0, y), C = P(r1, a1, y), D = P(r0, a1, y);
      if (dirSign > 0) geo.flatQuad(A, D, C, B, col, [0.5, 0.5, 3]); else geo.flatQuad(A, B, C, D, col, [0.5, 0.5, 3]);
      const E = P(r0, a0, y - rise), F = P(r1, a0, y - rise), dk = [col[0] * 0.7, col[1] * 0.7, col[2] * 0.7];
      if (dirSign > 0) geo.flatQuad(E, A, B, F, dk, [0.5, 0.5, 3]); else geo.flatQuad(E, F, B, A, dk, [0.5, 0.5, 3]);
    }
    // smooth helicoid soffit, outer balustrade and inner stringer
    const seg = n * (res > 0.5 ? 1 : 0.25) | 0;
    geo.grid(seg, 2, (i, j, o) => { const a = i / seg * n * da, r = lerp(r0, r1, j / 2), y = i / seg * n * rise - 0.22; o.x = cx + r * Math.cos(a); o.z = cz + r * Math.sin(a); o.y = y; o.r = col[0] * 0.8; o.g = col[1] * 0.8; o.b = col[2] * 0.8; o.r0 = i / seg * n; o.r1 = 0.5; o.r2 = 3; o.u = a; o.v = r; }, { flip: dirSign > 0 });
    for (const [r, hb, t] of [[r1, 1.05, 1], [r0, 0.35, -1]]) for (const side of [-1]) {
      geo.grid(seg, 1, (i, j, o) => { const a = i / seg * n * da, y = i / seg * n * rise - 0.22 + j * (hb + 0.22); o.x = cx + (r + 0.04 * side * t) * Math.cos(a); o.z = cz + (r + 0.04 * side * t) * Math.sin(a); o.y = y; const s = 0.75 + 0.2 * j; o.r = col[0] * s; o.g = col[1] * s; o.b = col[2] * s; o.r0 = i / seg * n; o.r1 = 0.5; o.r2 = 3; o.u = a; o.v = j; }, { flip: (side * t * dirSign) > 0 });
    }
    // central landing column stub at the top: a ring slab
    return { cx, cz, r0, r1, rise, perTurn, n, dirSign, yTop };
  }

  // ------------------------------------------------------------------------------------------
  build(REG, detail = 1) {
    const chunks = Array.from({ length: 8 }, () => new Geo());
    const CH = (x, z) => chunks[(z >= 37.5 ? 0 : z >= 15 ? 1 : z >= -7.5 ? 2 : 3) * 2 + (x >= 0 ? 1 : 0)];
    const glass = new Geo(false), glow = new Geo(false), lamps = new Geo(false), pick = new Geo(false).enablePick();
    const t0 = performance.now();
    // columns, knots, branches first (nearest to the eye: drawn first so that early-z rejects what they hide)
    this.findLows(); this.layoutColumns(); this.planBranches();
    const t1 = performance.now();
    for (const c of this.columns) {
      this.addColumn(CH(c.x, c.z), c, 4 * c.n, [5, 3, 2, 1]);
      pick.curId = this.surf({ kind: 'column', label: `Double-twist column (${c.n}-point star, ${c.stone})`, c });
      this.addColumn(pick, c, 12, [2, 1, 1, 1], true);
    }
    for (const k of this.knots) {
      this.addKnot(CH(k.x, k.z), k, [k.col[0] * 0.9 + 0.08, k.col[1] * 0.9 + 0.08, k.col[2] * 0.9 + 0.08], 8, 4);
      pick.curId = this.surf({ kind: 'knot', label: 'Ellipsoid knot (branching node)', k });
      this.addKnot(pick, k, k.col, 6, 3);
      const nl = 6; for (let i = 0; i < nl; i++) { const a = TAU * (i + 0.5) / nl, lx = k.x + k.rx * 0.98 * Math.cos(a), lz = k.z + k.rx * 0.98 * Math.sin(a), sz = k.rx * 0.2; const u = [-Math.sin(a), 0, Math.cos(a)];
        const q = (du, dv) => lamps.v(lx + u[0] * du * sz + Math.cos(a) * 0.03, k.y + dv * sz * 1.5, lz + u[2] * du * sz + Math.sin(a) * 0.03, Math.cos(a), 0, Math.sin(a), 1, 1, 1, 0, 0);
        const c0 = q(0, 1), c1 = q(-1, 0), c2 = q(0, -1), c3 = q(1, 0); lamps.tri(c0, c2, c1); lamps.tri(c0, c3, c2); }
    }
    for (const b of this.branches) {
      const lightc = [b.col[0] * 0.8 + 0.12, b.col[1] * 0.8 + 0.12, b.col[2] * 0.8 + 0.12];
      this.addBranch(CH(b.A.x, b.A.z), b.A, b.B, b.ra, b.rb, lightc, b.level === 1 ? 6 : 5, b.level === 1 ? 2 : 1);
      pick.curId = this.surf({ kind: 'branch', label: 'Inclined branch (tree-like support)', b });
      this.addBranch(pick, b.A, b.B, b.ra * 1.3, b.rb * 1.3, b.col, 5, 1);
    }
    // helicoidal stairs at the apse-side corners
    this.stairs = [];
    for (const sx of [1, -1]) {
      const st = this.addStair(CH(18.75 * sx, -11.25), 18.75 * sx, -11.25, 26.5, sx); this.stairs.push(st);
      pick.curId = this.surf({ kind: 'helicoid', label: 'Helicoidal stair', st });
      pick.grid(48, 1, (i, j, o) => { const a = i / 48 * st.n * TAU / st.perTurn * st.dirSign, r = j ? st.r1 : st.r0; o.x = st.cx + r * Math.cos(a); o.z = st.cz + r * Math.sin(a); o.y = i / 48 * st.yTop; });
      pick.grid(16, 1, (i, j, o) => { const a = i / 16 * TAU; o.x = st.cx + st.r1 * Math.cos(a); o.z = st.cz + st.r1 * Math.sin(a); o.y = j * st.yTop; });
    }
    // vault
    const Gbig = [0, 0.06, 0.16, 0.32, 0.52, 0.74, 0.92, 1], Gmid = [0, 0.09, 0.3, 0.66, 1], Gsm = [0, 0.14, 0.55, 1];
    for (const f of this.funnels) {
      const big = f.kind === 'A' || f.kind === 'X' || f.kind === 'G', sm = f.kind === 'small' || f.kind === 'C' || f.kind === 'D';
      this.addFunnel(CH(f.x, f.z), glow, f, big ? 48 : sm ? 16 : 24, big ? Gbig : sm ? Gsm : Gmid, false);
      pick.curId = this.surf({ kind: 'hyperboloid', label: f.kind === 'G' ? 'Apse vault — great hyperboloid' : 'Hyperboloid vault', f });
      this.addFunnel(pick, null, f, 12, [0, 0.35, 0.7, 1], true);
    }
    const t2 = performance.now();
    // walls
    this.layoutWalls(REG);
    for (const s of this.walls) {
      this.addWall(CH(s.o[0] + s.ex[0] * s.w / 2, s.o[2] + s.ex[2] * s.w / 2), glass, s, false);
      pick.curId = this.surf({ kind: 'wall', label: s.label, wall: s });
      this.addWall(pick, null, s, true);
      if (s.proj) {
        const axisX = Math.abs(s.n[0]) > 0.5, d = (s.depth || 0.8) * 0.96, R = s.region;
        const plane = axisX ? s.o[0] - s.n[0] * d : s.o[2] - s.n[2] * d;
        const c0 = axisX ? s.o[2] : s.o[0], cs = (axisX ? s.ex[2] : s.ex[0]) / R.w;
        this.projWalls.push({ A: [plane, axisX ? 0 : 1, axisX ? -s.n[0] : -s.n[2], s.proj.flag], B: [c0, cs, R.v0, 1 / (R.v1 - R.v0)], C: [R.px / 4096, 1 - (R.py + R.ph) / 4096, R.pw / 4096, R.ph / 4096], group: s.group });
      }
    }
    // engaged piers along the outer walls
    const piers = [];
    for (const sx of [1, -1]) { for (let z = 15; z <= 60; z += 7.5) piers.push([22.4 * sx, z]); for (const z of [-7.5, 7.5]) piers.push([29.9 * sx, z]); for (const x of [7.5, 15]) piers.push([x * sx, 59.9]); piers.push([22.4 * sx, -15]); }
    for (let k = 0; k <= 7; k++) { const b = k * Math.PI / 7; piers.push([14.85 * Math.cos(b), APZ - 14.85 * Math.sin(b)]); }
    for (const [x, z] of piers) this.addColumn(CH(x, z), { x, z, n: 6, R: 0.5, H: 29.5, col: [0.60, 0.565, 0.50] }, 12, [2, 1, 1, 1]);
    // floor proxy
    pick.curId = this.surf({ kind: 'floor', label: 'Nave floor' });
    pick.flatQuad([-31, 0, 61], [31, 0, 61], [31, 0, -31], [-31, 0, -31], [1, 1, 1]);
    const floor = new Geo(false); floor.grid(52, 78, (i, j, o) => { o.x = -32.5 + i * 1.25; o.z = -33 + j * 1.25; o.y = 0; o.u = o.x / 7.5; o.v = o.z / 7.5; o.nx = 0; o.ny = 1; o.nz = 0; o.hasN = true; }, { flip: true });
    this.stats = { vaultMs: t1 - t0, colsMs: t2 - t1, wallsMs: performance.now() - t2, stoneTris: chunks.reduce((a, c) => a + c.triangles, 0), chunkTris: chunks.map(c => c.triangles), pickTris: pick.triangles, funnels: this.funnels.length, lows: this.lows.length, branches: this.branches.length, columns: this.columns.length };
    return { stone: chunks.map(c => c.build()), floor: floor.build(), glass: glass.build(), glow: glow.build(), lamps: lamps.build(), pick: pick.build(), pickIds: Int32Array.from(pick.tid) };
  }
}

// ---------------------------------------------------------------------------------------------
// Stained glass atlas (procedural, in the spirit of Joan Vila-Grau's colour programme:
// cool blues and greens on the Nativity / sunrise side, warm reds and oranges on the Passion / sunset side)
export const REGIONS = {
  E: { px: 0, py: 0, pw: 1536, ph: 1024, w: 45, v0: 0, v1: 30, pal: 'cool' },
  W: { px: 1536, py: 0, pw: 1536, ph: 1024, w: 45, v0: 0, v1: 30, pal: 'warm' },
  CE: { px: 0, py: 1024, pw: 1792, ph: 512, w: 52.5, v0: 30, v1: 45, pal: 'coolpale' },
  CW: { px: 1792, py: 1024, pw: 1792, ph: 512, w: 52.5, v0: 30, v1: 45, pal: 'warmpale' },
  TE: { px: 0, py: 1536, pw: 1024, ph: 1536, w: 30, v0: 0, v1: 45, pal: 'cool' },
  TW: { px: 1024, py: 1536, pw: 1024, ph: 1536, w: 30, v0: 0, v1: 45, pal: 'warm' },
  G: { px: 2048, py: 1536, pw: 1536, ph: 1536, w: 45, v0: 0, v1: 45, pal: 'glory' },
  DR: { px: 3584, py: 1536, pw: 512, ph: 1024, w: 23.4, v0: 28, v1: 72, pal: 'apse' },
  AM: { px: 0, py: 3072, pw: 1536, ph: 1024, w: 46.8, v0: 0, v1: 30, pal: 'apse' },
  WH: { px: 3584, py: 2600, pw: 512, ph: 512, w: 15, v0: 47, v1: 62, pal: 'white' },
};

function glassColour(pal, t, rnd, radial) {
  // t: 0 (apse end) .. 1 (Glory end); radial: 0 centre .. 1 edge of the window
  let h, s = 88 + rnd() * 12, l = 38 + rnd() * 22;
  const r = rnd();
  if (pal === 'cool' || pal === 'coolpale') { h = lerp(232, 118, t) + (rnd() - 0.5) * 46; if (r < 0.07) { h = 58; l = 60; } else if (r < 0.11) { h = 285; l = 45; } }
  else if (pal === 'warm' || pal === 'warmpale') { h = lerp(-12, 44, t) + (rnd() - 0.5) * 30; if (r < 0.08) { h = 54; l = 62; } else if (r < 0.12) { h = 330; l = 42; } }
  else if (pal === 'glory') { h = lerp(130, 12, t) + (rnd() - 0.5) * 40; if (r < 0.14) { h = 52; l = 64; } }
  else if (pal === 'apse') { h = lerp(205, 275, rnd()) ; if (r < 0.12) { h = 45; l = 66; } else if (r < 0.2) { h = 190; l = 70; } }
  else { h = 46 + (rnd() - 0.5) * 16; s = 45 + rnd() * 30; l = 72 + rnd() * 14; }
  if (pal === 'coolpale' || pal === 'warmpale') { s *= 0.72; l = l * 0.6 + 34; }
  l += (1 - radial) * 12;                               // lighter towards the centre of each window
  return `hsl(${((h % 360) + 360) % 360},${s.toFixed(0)}%,${clamp(l, 20, 88).toFixed(0)}%)`;
}

export function paintGlassAtlas(walls) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 4096;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, 4096, 4096);
  const rnd = mulberry(20260);
  g.lineJoin = 'round';
  for (const s of walls) {
    if (!s.paint || !s.region) continue;
    const R = s.region, sx = R.pw / R.w, sy = R.ph / (R.v1 - R.v0), uo = s.uOff || 0;
    for (const q of s.windows) {
      const X = R.px + (q.u + uo) * sx, Y = R.py + R.ph - (q.v - R.v0) * sy, rx = (q.rx + 0.14) * sx, ry = (q.ry + 0.14) * sy;
      const t = clamp(s.tOf ? s.tOf(q.u) : 0.5, 0, 1);
      g.save(); g.beginPath(); g.ellipse(X, Y, rx, ry, 0, 0, TAU); g.clip();
      g.fillStyle = glassColour(R.pal, t, rnd, 0.5); g.fillRect(X - rx, Y - ry, rx * 2, ry * 2);
      g.strokeStyle = 'rgba(8,8,12,0.9)';
      if (q.rose) {
        const rings = Math.max(3, Math.round(q.rx * 2.4)), pet = q.rx > 2.5 ? 24 : (q.rx > 1.2 ? 16 : 8);
        for (let k = rings - 1; k >= 0; k--) {
          const ra = rx * (k + 1) / rings, rb = rx * k / rings, off = (k % 2) * 0.5;
          for (let j = 0; j < pet; j++) {
            const a0 = TAU * (j + off) / pet, a1 = TAU * (j + 1 + off) / pet;
            g.beginPath(); g.arc(X, Y, ra, a0, a1); g.arc(X, Y, rb, a1, a0, true); g.closePath();
            g.fillStyle = glassColour(R.pal, clamp(t + (rnd() - 0.5) * 0.25, 0, 1), rnd, (k + 0.5) / rings); g.fill(); g.lineWidth = 1.3; g.stroke();
          }
        }
        g.lineWidth = 3; g.beginPath(); g.arc(X, Y, rx * 0.34, 0, TAU); g.stroke();
      } else {
        const cs = 0.30 * sx, nx = Math.ceil(rx * 2 / cs) + 1, ny = Math.ceil(ry * 2 / cs) + 1, pts = [];
        for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pts.push([X - rx + (i + (rnd() - 0.5) * 0.7) * cs, Y - ry + (j + (rnd() - 0.5) * 0.7) * cs]);
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
          const a = pts[j * (nx + 1) + i], b = pts[j * (nx + 1) + i + 1], c = pts[(j + 1) * (nx + 1) + i + 1], d = pts[(j + 1) * (nx + 1) + i];
          const rad = Math.hypot((a[0] - X) / rx, (a[1] - Y) / ry), tv = clamp(t + ((a[1] - Y) / ry) * -0.18 + (rnd() - 0.5) * 0.2, 0, 1);
          g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); g.lineTo(d[0], d[1]); g.closePath();
          g.fillStyle = glassColour(R.pal, tv, rnd, clamp(rad, 0, 1)); g.fill(); g.lineWidth = 1.1; g.stroke();
        }
        g.lineWidth = 2.6; for (let k = 1; k < 6; k++) { g.beginPath(); g.moveTo(X - rx, Y - ry + k * ry / 3); g.lineTo(X + rx, Y - ry + k * ry / 3); g.stroke(); }
        g.beginPath(); g.moveTo(X, Y - ry); g.lineTo(X, Y + ry); g.stroke();
      }
      g.restore();
    }
  }
  return cv;
}
