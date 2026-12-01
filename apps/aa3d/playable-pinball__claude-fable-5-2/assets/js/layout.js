// NOVA STRIKE pinball — table layout (single source of truth for physics and visuals).
// Units: 1 unit = 5 cm. Table-local axes: +x right, +y up (normal to playfield), +z toward the player.
export const UNIT = 0.05;           // metres per layout unit
export const BALL_R = 0.27;
export const DEG = Math.PI / 180;

export const MATS = {               // surface properties: friction, restitution
  floor:   { f: 0.22, e: 0.22 },
  metal:   { f: 0.08, e: 0.42 },
  wood:    { f: 0.20, e: 0.35 },
  rubber:  { f: 0.55, e: 0.68 },
  band:    { f: 0.50, e: 0.55 },
  plastic: { f: 0.14, e: 0.30 },
  rampfl:  { f: 0.20, e: 0.12 },
  rampwl:  { f: 0.04, e: 0.28 },
  bumper:  { f: 0.10, e: 0.35 },
  target:  { f: 0.10, e: 0.30 },
  flipper: { f: 0.60, e: 0.42 },
  plunger: { f: 0.30, e: 0.05 },
  glass:   { f: 0.00, e: 0.10 },
  cap:     { f: 0.05, e: 0.10 },
};

const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const len = (a) => Math.hypot(a[0], a[1]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

export function buildLayout() {
  const L = {};
  const r = BALL_R;
  const XL = -5.0, XD = 5.0, DIV_T = 0.14, XR = 5.84, Z1 = 21.5;
  const ARCH = { cx: (XL + XR) / 2, cz: (XR - XL) / 2, R: (XR - XL) / 2 };
  Object.assign(L, { r, XL, XD, XDR: XD + DIV_T, XR, Z1, ARCH, slopeDeg: 6.5, glassY: 2.35, railH: 0.8,
    laneX: (XD + DIV_T + XR) / 2, drainZ: 20.25 });
  const walls = L.walls = [];      // {a,b,t,h,y0,mat,capA,capB,tag}
  const posts = L.posts = [];      // {x,z,r,h,y0,mat,tag}
  const prisms = L.prisms = [];    // {pts,y0,y1,mat,tag}
  const hulls = L.hulls = [];      // {pts:[[x,y,z]...],mat,tag}
  const boxes = L.boxes = [];      // axis aligned {min,max,mat,tag}
  const wall = (a, b, o = {}) => { const w = Object.assign({ a, b, t: 0.14, h: 0.6, y0: 0, mat: 'metal', capA: false, capB: false, tag: '' }, o); walls.push(w); return w; };
  const post = (x, z, o = {}) => { const p = Object.assign({ x, z, r: 0.16, h: 0.6, y0: 0, mat: 'rubber', tag: '' }, o); posts.push(p); return p; };

  // ---------- cabinet walls, floor, glass ----------
  boxes.push({ min: [XL - 1, -1.0, -1.5], max: [XR + 1, 0, Z1 + 1], mat: 'floor', tag: 'floor' });
  boxes.push({ min: [XL - 1, L.glassY, -1.5], max: [XR + 1, L.glassY + 0.6, Z1 + 1], mat: 'glass', tag: 'glass' });
  boxes.push({ min: [XL - 0.6, 0, ARCH.cz - 0.2], max: [XL, L.glassY, Z1 + 0.6], mat: 'metal', tag: 'railL' });
  boxes.push({ min: [XR, 0, ARCH.cz - 0.2], max: [XR + 0.6, L.glassY, Z1 + 0.6], mat: 'metal', tag: 'railR' });
  boxes.push({ min: [XL - 0.6, 0, Z1], max: [XR + 0.6, L.glassY, Z1 + 0.6], mat: 'wood', tag: 'railB' });
  // top arch (polygonal approximation, fine enough to be smooth)
  L.archSegs = [];
  { const N = 96, T = 0.6;
    for (let i = 0; i < N; i++) {
      const a0 = Math.PI * i / N - 0.004, a1 = Math.PI * (i + 1) / N + 0.004, R2 = ARCH.R + T / 2;
      L.archSegs.push({ a: [ARCH.cx + R2 * Math.cos(a0), ARCH.cz - R2 * Math.sin(a0)], b: [ARCH.cx + R2 * Math.cos(a1), ARCH.cz - R2 * Math.sin(a1)], t: T, h: L.glassY, y0: 0, mat: 'metal', tag: 'arch' });
    } }
  const archPt = (deg, rad = ARCH.R) => [ARCH.cx + rad * Math.cos(deg * DEG), ARCH.cz - rad * Math.sin(deg * DEG)];
  L.archPt = archPt;

  // ---------- shooter lane ----------
  const divX = XD + DIV_T / 2;
  wall([divX, 6.0], [divX, Z1], { t: DIV_T, h: 0.8, mat: 'metal', capA: true, tag: 'divider' });
  { const g0 = [divX, 6.0], g1 = archPt(22); const d = norm(sub(g1, g0));
    L.gate = { a: g0, b: g1, n: [d[1], -d[0]].map((v) => (d[1] < 0 ? v : -v)) };
    // normal must point to the playfield side (-x)
    if (L.gate.n[0] > 0) L.gate.n = [-L.gate.n[0], -L.gate.n[1]]; }
  L.plunger = { x: L.laneX, zRest: 20.55, pull: 0.85, hx: 0.27, hy: 0.27, hz: 0.45 };
  // rubber stop on the arch: strong plunges rebound from it into the rollover lanes
  { const sp = archPt(127, ARCH.R - 0.27); post(sp[0], sp[1], { r: 0.3, h: 0.7, mat: 'rubber', tag: 'archstop' }); }

  // ---------- top rollover lanes ----------
  L.rollovers = [];
  { const xs = [-2.3, -1.15, 0, 1.15, 2.3].map((v) => v + ARCH.cx);
    xs.forEach((x) => wall([x, 1.95], [x, 3.15], { t: 0.16, h: 0.5, mat: 'plastic', capA: true, capB: true, tag: 'laneguide' }));
    'NOVA'.split('').forEach((ch, i) => L.rollovers.push({ id: 'lane' + i, kind: 'lane', idx: i, label: ch, x: (xs[i] + xs[i + 1]) / 2, z: 2.6, hx: 0.4, hz: 0.24 })); }

  // ---------- pop bumpers ----------
  L.bumpers = [ { x: -0.95, z: 5.0 }, { x: 1.95, z: 4.75 }, { x: 0.55, z: 7.2 } ].map((b, i) => Object.assign(b, { r: 0.62, h: 1.0, idx: i }));

  // ---------- right target block with 3-bank of drop targets ----------
  { const T0 = [XD + 0.05, 7.3], T1 = [3.35, 8.85], T2 = [4.75, 11.0], T3 = [XD + 0.05, 11.3];
    prisms.push({ pts: [T0, T1, T2, T3], y0: 0, y1: 0.8, mat: 'plastic', tag: 'targetblock' });
    post(T1[0] + 0.02, T1[1] + 0.02, { r: 0.13, h: 0.8, mat: 'rubber', tag: 'blockpost' });
    const u = norm(sub(T2, T1)), n = [-u[1], u[0]];   // n points away from the block (left / down-table)
    const fc = lerp(T1, T2, 0.5);
    L.targets = [-1, 0, 1].map((k, i) => ({ idx: i, bank: 0, x: fc[0] + u[0] * 0.76 * k + n[0] * 0.09, z: fc[1] + u[1] * 0.76 * k + n[1] * 0.09, u, n, w: 0.66, t: 0.12, h: 0.72 }));
    L.targetBlock = { T0, T1, T2, T3, u, n }; }

  // ---------- slingshots, inlane guides, flippers (mirrored) ----------
  L.slings = []; L.flippers = [];
  const FL = { len: 1.75, r0: 0.30, r1: 0.17, pz: 18.3, px: 2.2, rest: 30 * DEG, up: 28 * DEG };
  for (const sg of [-1, 1]) {
    const mx = (p) => [p[0] * sg * -1, p[1]];        // author for the left side (x negative), mirror for right
    const pivot = [-FL.px, FL.pz];
    const e = [Math.cos(FL.rest), Math.sin(FL.rest)];  // rest direction of the left flipper (x,z)
    const nup = [e[1], -e[0]];                          // up-table normal of the rest face
    // inlane guide: its upper face is flush with the top face of the resting flipper
    const foot = add(pivot, nup, FL.r0 - 0.08);
    const P2 = add(foot, e, -0.30);
    const gx = -4.12;
    const P1 = add(foot, e, (gx - foot[0]) / e[0]);
    const P0 = [gx, sg < 0 ? 12.74 : 14.0];   // left guide runs up into the ramp island: the left outlane is closed off
    wall(mx(P0), mx(P1), { t: 0.16, h: 0.6, mat: 'metal', capA: sg > 0, capB: true, tag: 'guide' });
    wall(mx(P1), mx(P2), { t: 0.16, h: 0.6, mat: 'metal', capB: true, tag: 'guide' });
    // slingshot: rounded triangle A,B,C with rubber band on the A-C face
    const A = [-3.08, 14.15];
    const base = add(add(pivot, nup, FL.r0), nup, 0.96);     // line parallel to the guide, one lane width above it
    const B = add(base, e, (-3.08 - base[0]) / e[0]);
    const C = add(base, e, (-2.5 - base[0]) / e[0]);
    prisms.push({ pts: [mx(A), mx(B), mx(C)], y0: 0, y1: 0.62, mat: 'plastic', tag: 'sling' });
    wall(mx(A), mx(B), { t: 0.32, h: 0.62, mat: 'plastic', capA: true, capB: true, tag: 'slingside' });
    wall(mx(B), mx(C), { t: 0.32, h: 0.62, mat: 'plastic', capB: true, tag: 'slingside' });
    const d = norm(sub(C, A)); let n = [d[1], -d[0]]; if (n[0] < 0) n = [-n[0], -n[1]];   // toward table centre (left side: +x)
    L.slings.push({ side: sg < 0 ? 'L' : 'R', idx: sg < 0 ? 0 : 1, a: mx(A), b: mx(C), c: mx(B), n: [n[0] * -sg, n[1]], t: 0.36, h: 0.5, pr: 0.16 });
    if (sg < 0) wall([-3.17, 13.5], [-3.17, 14.15], { t: 0.14, h: 0.6, mat: 'metal', capA: true, tag: 'guide' });
    // flippers
    L.flippers.push({ side: sg < 0 ? 'L' : 'R', idx: sg < 0 ? 0 : 1, px: -FL.px * -sg, pz: FL.pz, len: FL.len, r0: FL.r0, r1: FL.r1,
      rest: sg < 0 ? -FL.rest : Math.PI + FL.rest, up: sg < 0 ? FL.up : Math.PI - FL.up, h: 0.5, y0: 0.03 });
    // in / out lane rollovers
    L.rollovers.push({ id: 'in' + (sg < 0 ? 'L' : 'R'), kind: 'inlane', x: 3.64 * sg, z: 15.4, hx: 0.4, hz: 0.25 });
    if (sg > 0) L.rollovers.push({ id: 'outR', kind: 'outlane', x: 4.6, z: 15.6, hx: 0.4, hz: 0.25 });
  }
  L.FL = FL;
  // outlane deflectors: balls running down the side walls are steered toward the inlanes
  prisms.push({ pts: [[XD + 0.05, 11.85], [4.3, 13.1], [XD + 0.05, 13.45]], y0: 0, y1: 0.7, mat: 'metal', tag: 'wedge' });

  // ---------- ramp (left): up-leg, U-turn, return leg dropping into the left inlane ----------
  { const ang = 16 * DEG, d = [-Math.sin(ang), -Math.cos(ang)], lf = [d[1], -d[0]];
    const E = [-1.75, 12.2], Lu = 5.6, H = 1.0, Hx = 0.8, rho = 0.56, w = 0.42, tw = 0.10, w0 = 0.74, sF = 2.4, WH = 0.72;
    const U0 = add(E, d, Lu), C = add(U0, lf, rho);
    const th0 = ang, X = [-3.64, 13.6];
    const P = (th, rad = rho) => [C[0] + rad * Math.cos(th), C[1] - rad * Math.sin(th)];
    const hd = (th) => [-Math.sin(th), -Math.cos(th)];
    let lo = 175 * DEG, hi = 200 * DEG;                 // solve exit heading so the return leg ends over the inlane
    for (let i = 0; i < 60; i++) { const th = (lo + hi) / 2, p = P(th), h = hd(th); const cr = (X[0] - p[0]) * h[1] - (X[1] - p[1]) * h[0]; if (cr > 0) lo = th; else hi = th; }
    const th1 = (lo + hi) / 2, R0 = P(th1), h1 = hd(th1), lf1 = [h1[1], -h1[0]], Lr = len(sub(X, R0));
    const capZ = 14.3, Lr2 = Lr + (capZ - X[1]) / h1[1];
    L.ramp = { E, d, lf, Lu, H, Hx, rho, w, tw, w0, sF, WH, U0, C, th0, th1, R0, h1, lf1, Lr, Lr2, X };
    const hUp = (s) => H * s / Lu;
    const hRet = (s) => H + (Hx - H) * Math.min(1, s / Lr);
    L.ramp.hUp = hUp; L.ramp.hRet = hRet;
    const p3 = (p, y) => [p[0], y, p[1]];
    const prism3 = (top, thickA, tag, mat) => hulls.push({ pts: top.concat(top.map((q, i) => [q[0], q[1] - (Array.isArray(thickA) ? thickA[i] : thickA), q[2]])), mat, tag });
    // floors
    { const s0 = -0.25, a0 = add(E, d, s0);
      prism3([p3(add(a0, lf, 1.0), hUp(s0)), p3(add(a0, lf, -1.0), hUp(s0)), p3(add(U0, lf, -0.56), H), p3(add(U0, lf, 0.56), H)], 0.5, 'rampfloor', 'rampfl'); }
    { const pts = []; const n = 14, ro = rho + w + 0.15;
      for (let i = 0; i <= n; i++) pts.push(p3(P(th0 + (th1 - th0) * i / n, ro), H));
      pts.push(p3(P(th0, -0.3), H), p3(P(th1, -0.3), H));
      prism3(pts, 0.5, 'rampfloor', 'rampfl');
      L.ramp.coverPts = pts.map((q) => [q[0], H + WH + 0.02, q[2]]);
      hulls.push({ pts: L.ramp.coverPts.concat(L.ramp.coverPts.map((q) => [q[0], q[1] + 0.08, q[2]])), mat: 'cap', tag: 'rampcover' }); }
    prism3([p3(add(R0, lf1, 0.56), H), p3(add(R0, lf1, -0.56), H), p3(add(X, lf1, -0.52), Hx), p3(add(X, lf1, 0.52), Hx)], [0.4, 0.4, 0.08, 0.08], 'rampfloor', 'rampfl');
    // walls (convex pieces with tops following the ramp)
    const wallPiece = (a, b, ya0, ya1, yb0, yb1, tag = 'rampwall') => {
      const dd = norm(sub(b, a)), nn = [dd[1] * tw / 2, -dd[0] * tw / 2];
      const pts = []; for (const sgn of [-1, 1]) { pts.push([a[0] + nn[0] * sgn, ya0, a[1] + nn[1] * sgn], [a[0] + nn[0] * sgn, ya1, a[1] + nn[1] * sgn], [b[0] + nn[0] * sgn, yb0, b[1] + nn[1] * sgn], [b[0] + nn[0] * sgn, yb1, b[1] + nn[1] * sgn]); }
      hulls.push({ pts, mat: 'rampwl', tag }); L.ramp.wallPieces.push({ a, b, ya0, ya1, yb0, yb1 });
    };
    L.ramp.wallPieces = [];
    const wo = w + tw / 2;
    for (const sgn of [-1, 1]) {            // up-leg: funnel then straight, skirted to the playfield
      const M = add(E, lf, sgn * (w0 + tw / 2)), F = add(add(E, d, sF), lf, sgn * wo), T = add(U0, lf, sgn * wo);
      wallPiece(M, F, 0, hUp(0) + WH, 0, hUp(sF) + WH);
      wallPiece(F, T, 0, hUp(sF) + WH, 0, H + WH);
      post(M[0], M[1], { r: 0.13, h: WH, mat: 'rubber', tag: 'ramppost' });
      if (sgn > 0) L.ramp.ML = M; else L.ramp.MR = M;
    }
    // U-turn outer wall (full height skirt) and inner post
    { const n = 16, ro = rho + wo; L.ramp.arcWall = { C, ro, th0, th1, n, y1: H + WH + 0.02 };
      for (let i = 0; i < n; i++) { const a = P(th0 + (th1 - th0) * i / n - 0.01, ro), b = P(th0 + (th1 - th0) * (i + 1) / n + 0.01, ro); wallPiece(a, b, 0, H + WH + 0.02, 0, H + WH + 0.02, 'ramparc'); } }
    post(C[0], C[1], { r: rho - w, h: H + WH, mat: 'plastic', tag: 'rampinner' });
    // return leg walls (elevated) + end cap
    for (const sgn of [-1, 1]) {
      const a = add(R0, lf1, sgn * wo), m = add(X, lf1, sgn * wo), b = add(add(R0, h1, Lr2), lf1, sgn * wo);
      wallPiece(a, m, H - 0.12, H + WH, Hx - 0.12, Hx + WH, 'rampret');
      wallPiece(m, b, Hx - 0.12, Hx + WH, Hx - 0.12, Hx + WH, 'rampret');
    }
    { const endC = add(R0, h1, Lr2 + tw / 2); wallPiece(add(endC, lf1, wo + tw / 2), add(endC, lf1, -(wo + tw / 2)), Hx - 0.12, Hx + WH, Hx - 0.12, Hx + WH, 'rampcap'); L.ramp.endC = endC; }
    // deflector from the arch down to the outside of the U-turn, and the island's bottom wall
    { const I1 = [-4.9, 3.8], Rw = rho + wo + tw / 2 - 0.07; const v = sub(C, I1), dist = len(v);
      const al = Math.asin(Rw / dist), base = Math.atan2(v[1], v[0]) - al; const tl = Math.sqrt(dist * dist - Rw * Rw);
      const Tp = [I1[0] + tl * Math.cos(base), I1[1] + tl * Math.sin(base)];
      wall(I1, Tp, { t: 0.14, h: 0.8, mat: 'metal', tag: 'deflector' }); L.ramp.I1 = I1; L.ramp.Tp = Tp;
      wall(L.ramp.ML, [XL - 0.05, 12.9], { t: 0.14, h: 0.72, mat: 'metal', tag: 'islandbottom' });
      // enclosed pockets (for the safety net only): polygon of the island at playfield level
      L.ramp.island = [I1, Tp, add(U0, lf, -wo), L.ramp.MR, L.ramp.ML, [XL, 12.9], [XL, I1[1]]];
    }
  }
  // ---------- playfield insert lamps (visual, driven by the rules) ----------
  { const rp = L.ramp;
    L.multInserts = [2, 3, 4, 5].map((m, i) => ({ m, x: -1.26 + i * 0.84, z: 15.85, r: 0.33 }));
    L.rampArrows = [0.75, 1.45, 2.15].map((k) => ({ x: rp.E[0] - rp.d[0] * k, z: rp.E[1] - rp.d[1] * k, dx: rp.d[0], dz: rp.d[1], s: 0.3 }));
    L.targetArrows = L.targets.map((t) => ({ x: t.x + t.n[0] * 0.95, z: t.z + t.n[1] * 0.95, dx: -t.n[0], dz: -t.n[1], s: 0.25 }));
    L.laneInserts = L.rollovers.filter((ro) => ro.kind === 'lane').map((ro) => ({ x: ro.x, z: 3.78, r: 0.3, idx: ro.idx, label: ro.label })); }
  return L;
}
