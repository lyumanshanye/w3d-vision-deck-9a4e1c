// Architecture: the citadel of Troy VI/VIIa (sloping limestone wall with offsets, towers, gates, houses on terraces)
// and the lower town (Korfmann's excavations): mudbrick wall on a stone footing behind the rock-cut ditch.
import * as THREE from 'three';
import { Geo, rng, distToPolyline, pointInPoly, mergeInst } from './geo.js';
import { loadTex } from './env.js';

export const RX = 100, RZ = 85, Y1 = 33.2, Y2 = 35.6, Y3 = 36.7;
const D2R = Math.PI / 180;
export const cp = (th, off = 0) => { const c = Math.cos(th), s = Math.sin(th); let nx = c / RX, nz = s / RZ; const l = Math.hypot(nx, nz); nx /= l; nz /= l; return [RX * c + nx * off, RZ * s + nz * off, nx, nz]; };

export function buildCity(scene, env) {
  const H = env.H, W = env.W; const R = rng(77);
  const tx = { stone: loadTex('stone.jpg', { repeat: true }), mud: loadTex('mud.jpg', { repeat: true }), wood: loadTex('darkwood.jpg', { repeat: true }), rubble: loadTex('rubble.jpg', { repeat: true }) };
  const M = { stone: new THREE.MeshLambertMaterial({ map: tx.stone, vertexColors: true }), mud: new THREE.MeshLambertMaterial({ map: tx.mud, vertexColors: true }), wood: new THREE.MeshLambertMaterial({ map: tx.wood, vertexColors: true }), rubble: new THREE.MeshLambertMaterial({ map: tx.rubble, vertexColors: true }) };
  const G = { stone: new Geo(), mud: new Geo(), wood: new Geo(), rubble: new Geo() };   // citadel
  const L = { stone: new Geo(), mud: new Geo(), wood: new Geo(), rubble: new Geo() };   // lower town
  const posts = { citadel: [], towers: [], lower: [], gateTowers: [] }; const out = { posts, M, tx, gates: {}, labels: [] };
  const DARK = [0.1, 0.085, 0.07], MUDC = [0.98, 0.95, 0.9], WALK = [0.74, 0.7, 0.64];

  // ---------- citadel circuit ----------
  const JOG = 0.38;
  const prof = (th, base) => { const b = cp(th, base); const nx = b[2], nz = b[3]; const at = (off, y) => [b[0] + nx * off, y, b[1] + nz * off];
    const yo = Math.min(H(b[0] + nx * 1.5, b[1] + nz * 1.5), H(b[0], b[1])) - 2.2, yi = H(b[0] - nx * 7, b[1] - nz * 7) - 1.0;
    return { at, yo, yi, o0: at(0, yo), o1: at(-1.7, Y1), o3: at(-1.7, Y3), p3: at(-2.3, Y3), p2: at(-2.3, Y2), w2: at(-5.2, Y2), i0: at(-5.2, Math.min(yi, Y2 - 1)), n: [nx, nz], b }; };
  const cs1 = [0.66, 0.66, 0.66], cs2 = [1, 1, 1];
  function wallArc(t0, t1, baseOff = 0, merlons = true, postsTo = null) {
    const len = Math.abs(t1 - t0) * 92; const n = Math.max(1, Math.round(len / 9.5)); let prev = null;
    for (let k = 0; k < n; k++) {
      const ta = t0 + (t1 - t0) * k / n, tb = t0 + (t1 - t0) * (k + 1) / n; const A = prof(ta, baseOff), B = prof(tb, baseOff + JOG);
      G.stone.quad(B.o0, A.o0, A.o1, B.o1, 5, [cs1, cs1, cs2, cs2]);                       // battered limestone face
      G.mud.quad(B.o1, A.o1, A.o3, B.o3, 4, MUDC);                                          // vertical superstructure
      G.mud.quad(A.o3, A.p3, B.p3, B.o3, 4, MUDC); G.mud.quad(A.p2, B.p2, B.p3, A.p3, 4, [0.8, 0.78, 0.74]);
      G.mud.quad(A.p2, A.w2, B.w2, B.p2, 4, WALK);                                          // wall-walk
      G.stone.quad(A.i0, B.i0, B.w2, A.w2, 5, [cs1, cs1, [0.9, 0.9, 0.9], [0.9, 0.9, 0.9]]); // inner face
      if (prev) { G.stone.quad(A.o0, prev.o0, prev.o1, A.o1, 5, [cs1, cs1, cs2, cs2]); G.mud.quad(A.o1, prev.o1, prev.o3, A.o3, 4, [0.85, 0.82, 0.78]); } // the vertical offset
      prev = B;
      if (merlons) { const dx = B.o3[0] - A.o3[0], dz = B.o3[2] - A.o3[2]; const sl = Math.hypot(dx, dz); const m = Math.max(1, Math.floor(sl / 2.5)); const rot = Math.atan2(dz, dx);
        for (let q = 0; q < m; q++) { const f = (q + 0.5) / m; const mx = A.o3[0] + dx * f - A.n[0] * 0.3, mz = A.o3[2] + dz * f - A.n[1] * 0.3; G.mud.box(mx, mz, 0.62, 0.3, rot, Y3 - 0.05, Y3 + 0.8, 4, MUDC); } }
      if (postsTo) { const m2 = Math.max(1, Math.round(Math.abs(tb - ta) * 92 / 3.6)); for (let q = 0; q < m2; q++) { const th = ta + (tb - ta) * (q + 0.5) / m2; const c = cp(th, baseOff - 3.2); postsTo.push({ x: c[0], y: Y2, z: c[1], yaw: Math.atan2(c[2], c[3]), th }); } }
    }
  }
  const jamb = (th, base, side) => { const A = prof(th, base); const q = (a, b, c, d, g, S, col) => side > 0 ? g.quad(a, b, c, d, S, col) : g.quad(b, a, d, c, S, col);
    q(A.o0, A.i0, A.w2, A.o1, G.stone, 5, [0.8, 0.8, 0.8]); q(A.o1, A.p2, A.p3, A.o3, G.mud, 4, MUDC); };
  const gS = 96 * D2R, hS = 1.9 / 85, gE = 12 * D2R, hE = 1.5 / 100;
  wallArc(gS + hS, Math.PI * 2 + gE - hE, 0, true, posts.citadel);
  wallArc(gE + hE, gS - hS, 0, true, posts.citadel);
  jamb(gS + hS, 0, 1); jamb(gS - hS, 0, -1); jamb(gE + hE, 0, 1); jamb(gE - hE, 0, -1);
  // towers
  function tower(thDeg, width, proj, topY, name) {
    const th = thDeg * D2R; const c = cp(th, 0); const nx = c[2], nz = c[3]; const txx = -nz, tzz = nx; const rot = Math.atan2(tzz, txx);
    const cx = c[0] + nx * (proj - 2.5) / 2, cz = c[1] + nz * (proj - 2.5) / 2, hx = width / 2, hz = (proj + 2.5) / 2;
    const foot = Math.min(H(c[0] + nx * proj, c[1] + nz * proj), H(c[0], c[1])) - 2.5;
    G.stone.box(cx, cz, hx, hz, rot, foot, Y1 + 1.4, 5, [1, 1, 1], { bx: 1.5, top: false, dark: 0.66 });
    G.mud.box(cx, cz, hx, hz, rot, Y1 + 1.4, topY, 4, MUDC, { topCol: WALK });
    G.wood.box(cx, cz, hx + 0.06, hz + 0.06, rot, Y1 + 1.25, Y1 + 1.55, 3, [0.5, 0.42, 0.34], { top: false });
    const cs = Math.cos(rot), sn = Math.sin(rot); const Wp = (lx, lz) => [cx + lx * cs - lz * sn, cz + lx * sn + lz * cs];
    // parapet + merlons on the three exposed sides (local -z is outward)
    for (const [ax, az, bx2, bz, r2] of [[-hx, -hz, hx, -hz, 0], [-hx, -hz, -hx, hz, Math.PI / 2], [hx, -hz, hx, hz, Math.PI / 2]]) {
      const mx = (ax + bx2) / 2, mz = (az + bz) / 2, ln = Math.hypot(bx2 - ax, bz - az); const p = Wp(mx * 0.985, mz * 0.985);
      G.mud.box(p[0], p[1], ln / 2, 0.3, rot + r2, topY, topY + 1.0, 4, MUDC);
      const m = Math.floor(ln / 2.4); for (let q = 0; q < m; q++) { const f = (q + 0.5) / m; const pp = Wp((ax + (bx2 - ax) * f) * 0.985, (az + (bz - az) * f) * 0.985); G.mud.box(pp[0], pp[1], 0.6, 0.3, rot + r2, topY + 1.0, topY + 1.8, 4, MUDC); } }
    const yaw = Math.atan2(nx, nz);
    for (let i = 0; i < Math.floor(width / 2.2); i++) { const lx = -hx + 1.2 + i * 2.2; const p = Wp(lx, -hz + 1.2); posts.towers.push({ x: p[0], y: topY, z: p[1], yaw, name }); }
    for (let i = 0; i < Math.floor(proj / 3); i++) for (const s of [-1, 1]) { const p = Wp(s * (hx - 1.2), -hz + 3.4 + i * 2.6); posts.towers.push({ x: p[0], y: topY, z: p[1], yaw: yaw + s * 0.9, name }); }
    out.labels.push(null); return { x: cx, z: cz, y: topY };
  }
  out.towerS = tower(102, 11, 9.5, 38.8, 'VIi'); out.towerE = tower(27, 11, 8, 38.8, 'VIh'); out.bastion = tower(302, 18, 8.5, 41.6, 'VIg');
  tower(238, 10, 6, 38.4, 'NW');
  // East Gate VIS: overlapping walls (outer screen continues the northern wall southward)
  wallArc(gE - hE - 0.012, 22 * D2R, 7.2, true, null); jamb(22 * D2R, 7.2, -1);
  { const c = cp(gE - hE - 0.03, 3.6); const rot = Math.atan2(c[3], c[2]); G.stone.box(c[0], c[1], 4.2, 1.7, rot, H(c[0], c[1]) - 2.5, Y1, 5, [1, 1, 1], { dark: 0.7, top: false }); G.mud.box(c[0], c[1], 4.2, 1.7, rot, Y1, Y3, 4, MUDC); }
  // gate bridges + doors
  function citGate(th, halfW, name) {
    const c = cp(th, -3.45); const nx = c[2], nz = c[3]; const rot = Math.atan2(nz, nx) + Math.PI / 2; const hw = halfW * (name === 'S' ? 85 : 100) + 0.3;
    G.mud.box(c[0], c[1], hw, 1.76, rot, Y1 - 0.5, Y2, 4, MUDC, { topCol: WALK }); const c2 = cp(th, -2.0); G.mud.box(c2[0], c2[1], hw, 0.3, rot, Y2, Y3, 4, MUDC);
    G.wood.box(c[0], c[1], hw, 1.8, rot, Y1 - 0.85, Y1 - 0.5, 3, [0.5, 0.42, 0.34]);
    const leaves = []; const gy = H(c[0], c[1]);
    for (const s of [-1, 1]) { const piv = new THREE.Group(); const j = cp(th + s * halfW, -2.6); piv.position.set(j[0], gy - 0.3, j[1]); piv.rotation.y = -Math.atan2(nz, nx) + (s > 0 ? Math.PI / 2 : -Math.PI / 2) + Math.PI;
      const lw = hw - 0.25; const leaf = new THREE.Mesh(new THREE.BoxGeometry(lw, 4.2, 0.18), M.wood); leaf.position.set(lw / 2, 2.1, 0); leaf.castShadow = false; piv.add(leaf); scene.add(piv); leaves.push({ piv, base: piv.rotation.y, s }); }
    const gate = { leaves, open: 0, set(k) { this.open = k; for (const l of leaves) l.piv.rotation.y = l.base - l.s * k * 1.45; }, x: c[0], z: c[1], n: [nx, nz] }; return gate;
  }
  out.gates.citS = citGate(gS, hS, 'S'); out.gates.citE = citGate(gE, hE, 'E');
  // West Gate VIU, walled up at the end of Troy VI / in VIIa
  { const th = 196 * D2R; const hw = 2.0 / 95; const A = prof(th - hw, 0), B = prof(th + hw, 0); const f = (P, y) => { const k = 1.7 * (y - P.yo) / (Y1 - P.yo); return P.at(-k + 0.18, y); }; const y0 = A.yo + 2.3, y1 = A.yo + 6.6;
    G.rubble.quad(f(B, y0), f(A, y0), f(A, y1), f(B, y1), 2.5, [0.86, 0.84, 0.8]); out.gateU = cp(th, 2); }
  // terrace retaining walls
  for (const [e, ylo, yhi] of [[0.75, 30.4, 33.3], [0.505, 33.0, 36.1], [0.26, 35.8, 38.4]]) {
    const n = Math.round(72 * e + 14); for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, b = (k + 1) / n * Math.PI * 2; const deg = (a / D2R + 360) % 360; if ((deg > 84 && deg < 106) || deg < 22 || deg > 352 || (deg > 186 && deg < 204)) continue;
      const pa = [RX * (e + 0.006) * Math.cos(a), RZ * (e + 0.006) * Math.sin(a)], pb = [RX * (e + 0.006) * Math.cos(b), RZ * (e + 0.006) * Math.sin(b)], qa = [RX * e * Math.cos(a), RZ * e * Math.sin(a)], qb = [RX * e * Math.cos(b), RZ * e * Math.sin(b)];
      G.stone.quad([pb[0], ylo, pb[1]], [pa[0], ylo, pa[1]], [qa[0], yhi, qa[1]], [qb[0], yhi, qb[1]], 5, [[0.72, 0.72, 0.72], [0.72, 0.72, 0.72], [1, 1, 1], [1, 1, 1]]); } }
  // ---------- houses ----------
  function house(g, cx, cz, w, d, rotDeg, hSt, hM, o = {}) {
    const rot = rotDeg * D2R; const cs = Math.cos(rot), sn = Math.sin(rot); const Wp = (lx, lz) => [cx + lx * cs - lz * sn, cz + lx * sn + lz * cs];
    let lo = 1e9, hi = -1e9; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) { const p = Wp(a * w / 2, b * d / 2); const h = H(p[0], p[1]); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    const yb = o.y !== undefined ? o.y : hi + 0.05; const tint = o.tint || [0.95 + R() * 0.07, 0.92 + R() * 0.07, 0.86 + R() * 0.08];
    if (hSt > 0) g.stone.box(cx, cz, w / 2, d / 2, rot, lo - 1.2, yb + hSt, 5, [0.95, 0.95, 0.95], { top: false, dark: 0.78, bx: o.bx || 0.12 });
    g.mud.box(cx, cz, w / 2 - 0.1, d / 2 - 0.1, rot, hSt > 0 ? yb + hSt : lo - 1, yb + hSt + hM, 4, tint, { topCol: [0.8 * tint[0], 0.78 * tint[1], 0.74 * tint[2]] });
    g.mud.box(cx, cz, w / 2 - 0.02, d / 2 - 0.02, rot, yb + hSt + hM - 0.02, yb + hSt + hM + 0.32, 4, tint, { topCol: [0.62, 0.58, 0.52], skip: [] });
    if (hSt > 0 && !o.small) g.wood.box(cx, cz, w / 2 + 0.02, d / 2 + 0.02, rot, yb + hSt - 0.14, yb + hSt + 0.14, 3, [0.5, 0.42, 0.34], { top: false });
    const top = yb + hSt + hM; const fz = d / 2 + 0.04;
    const vq = (lx0, lx1, y0, y1, lz, flip) => { const a = Wp(lx0, lz), b = Wp(lx1, lz); if (flip) g.wood.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], 3, DARK); else g.wood.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], 3, DARK); };
    if (o.porch) { const pd = o.porch; // megaron: open porch with two wooden columns between the antae
      const pc = Wp(0, d / 2 + pd / 2); g.mud.box(pc[0], pc[1], w / 2 - 0.1, pd / 2, rot, top - 0.5, top + 0.02, 4, tint, { topCol: [0.78, 0.74, 0.7] });
      for (const s of [-1, 1]) { const a = Wp(s * (w / 2 - 0.35), d / 2 + pd / 2); g.mud.box(a[0], a[1], 0.33, pd / 2, rot, lo - 1, top - 0.5, 4, tint, { top: false }); const c = Wp(s * w * 0.17, d / 2 + pd - 0.4); g.wood.box(c[0], c[1], 0.22, 0.22, rot, yb, top - 0.5, 2, [0.75, 0.3, 0.2], { top: false }); }
      vq(-0.9, 0.9, yb, yb + 2.6, fz); }
    else vq(-0.65 + (o.doorX || 0), 0.65 + (o.doorX || 0), yb, yb + 2.1, fz);
    if (!o.small) { const nwin = Math.max(1, Math.floor(w / 5)); for (let i = 0; i < nwin; i++) { const lx = -w / 2 + (i + 0.5) * w / nwin; const wy = yb + hSt + hM * 0.5; if (hM > 2 && !(Math.abs(lx) < 1.2 && !o.porch && hSt + hM * 0.5 < 2.6)) vq(lx - 0.3, lx + 0.3, wy, wy + 0.6, fz); vq(lx - 0.3, lx + 0.3, wy, wy + 0.6, -fz, true); } }
    return { x: cx, z: cz, y: top };
  }
  const tang = (thDeg) => { const th = thDeg * D2R; return Math.atan2(RZ * Math.cos(th), -RX * Math.sin(th)) / D2R; };
  const eP = (thDeg, e) => [RX * e * Math.cos(thDeg * D2R), RZ * e * Math.sin(thDeg * D2R)];
  const facing = (thDeg, inward) => tang(thDeg) + (inward ? 180 : 0);
  const bl = out.buildings = {};
  { let p = eP(150, 0.80); bl.VIM = house(G, p[0], p[1], 27, 11, tang(150) + 180, 3.6, 3.4, { bx: 0.5 }); p = eP(139, 0.72); house(G, p[0], p[1], 9, 9, tang(141) + 180, 3.6, 3.4, { bx: 0.4 });
    p = eP(184, 0.84); bl.VIA = house(G, p[0], p[1], 11.5, 16, 96, 3.0, 3.0, { porch: 3.6 });
    p = eP(214, 0.84); house(G, p[0], p[1], 14, 9.5, tang(214) + 180, 2.8, 2.8);
    p = eP(79, 0.83); bl.pillar = house(G, p[0], p[1], 25, 11.5, tang(79) + 180, 3.4, 3.2, { bx: 0.4 });
    p = eP(60, 0.85); bl.VIE = house(G, p[0], p[1], 13, 9.5, tang(60) + 180, 3.0, 3.0, { bx: 0.5 });
    p = eP(45, 0.85); bl.VIF = house(G, p[0], p[1], 16, 11, tang(45) + 180, 3.2, 3.2, { bx: 0.3 });
    p = eP(30, 0.86); bl.VIG = house(G, p[0], p[1], 19, 8.5, tang(30) + 180, 3.0, 3.0);
    p = eP(334, 0.86); house(G, p[0], p[1], 15, 9, tang(334) + 180, 2.8, 2.8); p = eP(270, 0.86); house(G, p[0], p[1], 17, 9, tang(270) + 180, 2.8, 2.8); p = eP(246, 0.85); house(G, p[0], p[1], 13, 8.5, tang(246) + 180, 2.8, 2.6);
    p = eP(318, 0.84); house(G, p[0], p[1], 12, 8, tang(318) + 180, 2.6, 2.6); p = eP(120, 0.86); house(G, p[0], p[1], 14, 9, tang(120) + 180, 2.8, 3.0); p = eP(352, 0.86); house(G, p[0], p[1], 12, 8.5, tang(352) + 180, 2.8, 2.8);
    for (const [a, w, d] of [[32, 18, 10], [66, 15, 9], [128, 18, 10], [165, 13, 9], [222, 17, 9.5], [262, 13, 9], [300, 16, 10], [340, 14, 9]]) { p = eP(a, 0.63); house(G, p[0], p[1], w, d, tang(a) + 180, 3.0, 3.0, { bx: 0.3, y: 33.25 }); }
    for (const [a, w, d] of [[48, 14, 9], [140, 15, 9], [228, 14, 9], [316, 15, 9]]) { p = eP(a, 0.385); house(G, p[0], p[1], w, d, tang(a) + 180, 3.0, 2.8, { y: 36.05 }); }
    // the summit: the palace is conjectural (levelled in antiquity for the temple of Athena Ilias)
    bl.palace = house(G, 1, -4, 13, 24, 0, 3.4, 3.8, { porch: 4.2, y: 38.4, tint: [1.02, 0.98, 0.9] }); house(G, -13, -9, 8, 15, 0, 3.0, 2.8, { y: 38.4 }); house(G, 14.5, -8, 8, 13, 0, 3.0, 2.8, { y: 38.4 });
    // Troy VIIa: small houses crowded against the inside of the citadel wall
    for (let a = 34; a < 352; a += 5.4) { if ((a > 88 && a < 108) || (a > 4 && a < 24) || (a > 292 && a < 312) || (a > 188 && a < 202)) continue; const c = cp(a * D2R, -5.2 - 3.0); if (Object.values(bl).some(b => Math.hypot(b.x - c[0], b.z - c[1]) < 9)) { if (R() < 0.75) continue; }
      house(G, c[0], c[1], 6.2 + R() * 1.4, 5.2, tang(a) + 180, 0, 2.6 + R() * 0.7, { small: true, tint: [0.9 + R() * 0.08, 0.86 + R() * 0.08, 0.78 + R() * 0.08] }); } }
  // stelae before the South Tower (cult place attested by excavation)
  for (let i = 0; i < 4; i++) { const c = cp((99.5 + i * 1.6) * D2R, 11.2); G.stone.box(c[0], c[1], 0.32, 0.2, tang(102) * D2R, H(c[0], c[1]) - 0.3, H(c[0], c[1]) + 1.9 + (i % 2) * 0.4, 2, [1.05, 1.05, 1.05]); }
  for (const k in G) { const m = G[k].mesh(M[k]); m.name = 'citadel-' + k; scene.add(m); }

  // ---------- lower town wall ----------
  const wl = W.wall, wn = W.wallN; const gi = ['west', 'south', 'east'].map(k => W.gates[k].i).sort((a, b) => a - b);
  const lwY = (i) => H(wl[i][0] - wn[i][0] * 1.5, wl[i][1] - wn[i][1] * 1.5) + 5.2;
  const lprof = (i) => { const p = wl[i], n = wn[i]; const at = (off, y) => [p[0] + n[0] * off, y, p[1] + n[1] * off]; const yw = lwY(i); const yo = H(p[0] + n[0] * 0.8, p[1] + n[1] * 0.8) - 1.5;
    return { o0: at(0.35, yo), s1: at(0.1, yo + 3.0), o1: at(0, yw + 1.0), p1: at(-0.55, yw + 1.0), p0: at(-0.55, yw), w0: at(-3.0, yw), i0: at(-3.0, H(p[0] - n[0] * 3.5, p[1] - n[1] * 3.5) - 1), yw }; };
  let runs = []; { let a = 0; for (const g of gi) { runs.push([a, g - 1]); a = g + 1; } runs.push([a, wl.length - 1]); }
  for (const [a, b] of runs) { let i = a; while (i < b) { const j = Math.min(b, i + 2); const A = lprof(i), B = lprof(j);
      L.rubble.quad(A.o0, B.o0, B.s1, A.s1, 3, [[0.7, 0.7, 0.7], [0.7, 0.7, 0.7], [0.95, 0.95, 0.95], [0.95, 0.95, 0.95]]); L.mud.quad(A.s1, B.s1, B.o1, A.o1, 4, [0.92, 0.88, 0.8]);
      L.mud.quad(B.o1, B.p1, A.p1, A.o1, 4, [0.92, 0.88, 0.8]); L.mud.quad(B.p0, A.p0, A.p1, B.p1, 4, [0.76, 0.72, 0.66]); L.mud.quad(B.p0, B.w0, A.w0, A.p0, 4, WALK); L.mud.quad(B.i0, A.i0, A.w0, B.w0, 4, [0.8, 0.77, 0.7]);
      const m = Math.max(1, Math.round(Math.hypot(wl[j][0] - wl[i][0], wl[j][1] - wl[i][1]) / 3.4)); for (let q = 0; q < m; q++) { const f = (q + 0.5) / m; posts.lower.push({ x: (A.p0[0] + B.p0[0]) / 2 * 0 + A.p0[0] + (B.p0[0] - A.p0[0]) * f - wn[i][0] * 0.9, y: A.yw + (B.yw - A.yw) * f, z: A.p0[2] + (B.p0[2] - A.p0[2]) * f - wn[i][1] * 0.9, yaw: Math.atan2(wn[i][0], wn[i][1]), i: i + (j - i) * f }); }
      i = j; } }
  // gates of the lower town: timber leaves between two mudbrick towers
  function lowGate(name) { const g = W.gates[name]; const i = g.i; const p = wl[i], n = wn[i]; const t = [-n[1], n[0]]; const rot = Math.atan2(t[1], t[0]); const gy = H(p[0], p[1]); const yw = lwY(i);
    const hw = Math.hypot(wl[i + 1][0] - wl[i - 1][0], wl[i + 1][1] - wl[i - 1][1]) / 2; const tw = 3.4;
    for (const s of [-1, 1]) { const cx = p[0] + t[0] * s * (hw + 0.4) - n[0] * 0.6, cz = p[1] + t[1] * s * (hw + 0.4) - n[1] * 0.6;
      L.rubble.box(cx, cz, tw, tw + 0.6, rot, gy - 2, gy + 2.2, 3, [0.9, 0.9, 0.9], { top: false, dark: 0.7, bx: 0.4 }); L.mud.box(cx, cz, tw, tw + 0.6, rot, gy + 2.2, yw + 3.2, 4, [0.94, 0.9, 0.82], { topCol: WALK });
      for (const [ox, oz, r2, ln] of [[0, tw + 0.3, 0, tw], [0, -tw - 0.3, 0, tw], [tw - 0.3, 0, Math.PI / 2, tw + 0.6], [-tw + 0.3, 0, Math.PI / 2, tw + 0.6]]) { const qx = cx + ox * Math.cos(rot) - oz * Math.sin(rot), qz = cz + ox * Math.sin(rot) + oz * Math.cos(rot); L.mud.box(qx, qz, ln, 0.3, rot + r2, yw + 3.2, yw + 4.1, 4, [0.94, 0.9, 0.82]); }
      for (let q = 0; q < 2; q++) posts.gateTowers.push({ x: cx + n[0] * (tw - 0.8) + t[0] * (q - 0.5) * 2.4, y: yw + 3.2, z: cz + n[1] * (tw - 0.8) + t[1] * (q - 0.5) * 2.4, yaw: Math.atan2(n[0], n[1]), gate: name }); }
    const clear = hw + 0.4 - tw; // half clear width
    const lg = new Geo(); lg.box(p[0] - n[0] * 0.6, p[1] - n[1] * 0.6, clear + 0.3, 1.6, rot, yw - 0.4, yw + 0.9, 4, [0.94, 0.9, 0.82], { topCol: WALK }); const lintel = lg.mesh(M.mud); scene.add(lintel);
    const lb = new Geo(); lb.box(p[0] - n[0] * 0.6, p[1] - n[1] * 0.6, clear + 0.3, 1.7, rot, yw - 0.8, yw - 0.4, 3, [0.5, 0.42, 0.34]); const beam = lb.mesh(M.wood); scene.add(beam);
    const leaves = []; for (const s of [-1, 1]) { const piv = new THREE.Group(); piv.position.set(p[0] + t[0] * s * clear - n[0] * 0.4, gy - 0.4, p[1] + t[1] * s * clear - n[1] * 0.4); piv.rotation.y = -rot + (s > 0 ? Math.PI : 0);
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(clear - 0.05, yw - 0.8 - gy + 0.4, 0.2), M.wood); leaf.position.set((clear - 0.05) / 2, (yw - 0.8 - gy + 0.4) / 2, 0); piv.add(leaf); scene.add(piv); leaves.push({ piv, base: piv.rotation.y, s }); }
    return { leaves, lintel, beam, open: 0, set(k) { this.open = k; for (const l of leaves) l.piv.rotation.y = l.base + l.s * k * 1.5; }, x: p[0], z: p[1], n, t, clear, y: gy, yw }; }
  for (const k of ['west', 'south', 'east']) out.gates[k] = lowGate(k);
  // ---------- lower town houses (instanced) ----------
  { const poly = wl.concat([[40, -60], [-80, -20]]); const streets = [W.roads.stW, W.roads.stS, W.roads.stE, W.roads.ring, W.roads.up]; const placed = []; const cell = new Map(); const key = (x, z) => ((x / 16) | 0) + ',' + ((z / 16) | 0);
    const hg = new Geo(); hg.box(0, 0, 0.5, 0.5, 0, 0, 1, 0.25, [1, 1, 1], { topCol: [0.74, 0.7, 0.64] });
    hg.quad([-0.07, 0.12, 0.502], [0.07, 0.12, 0.502], [0.07, 0.62, 0.502], [-0.07, 0.62, 0.502], 1, [0.08, 0.07, 0.06]); hg.quad([0.25, 0.6, 0.502], [0.31, 0.6, 0.502], [0.31, 0.74, 0.502], [0.25, 0.74, 0.502], 1, [0.08, 0.07, 0.06]);
    hg.quad([0.502, 0.6, 0.1], [0.502, 0.6, 0.0], [0.502, 0.74, 0.0], [0.502, 0.74, 0.1], 1, [0.08, 0.07, 0.06]); hg.quad([-0.502, 0.6, -0.2], [-0.502, 0.6, -0.1], [-0.502, 0.74, -0.1], [-0.502, 0.74, -0.2], 1, [0.08, 0.07, 0.06]);
    const mats = []; const cols = []; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    let tries = 0; while (placed.length < 430 && tries++ < 30000) {
      const x = -360 + R() * 770, z = -110 + R() * 660; if (!pointInPoly(poly, x, z)) continue; const el = Math.hypot(x / RX, z / RZ); if (el < 1.22) continue;
      const dw = distToPolyline(wl, x, z)[0]; if (dw < 13) continue; const dc = Math.hypot(x, z); if (R() > 1.25 - dc / 520) continue;
      let ds = 1e9, sd = null; for (const s of streets) { const r = distToPolyline(s, x, z); if (r[0] < ds) { ds = r[0]; sd = [s, r[1]]; } } if (ds < 8.5) continue; if (Math.hypot(x - W.plaza[0], z - W.plaza[1]) < 34) continue;
      const w = 7 + R() * 7, d = 5.5 + R() * 3.5; const rad = Math.hypot(w, d) / 2 + 1.6; let ok = true;
      for (let ix = -1; ix <= 1 && ok; ix++) for (let iz = -1; iz <= 1 && ok; iz++) { const arr = cell.get(key(x + ix * 16, z + iz * 16)); if (arr) for (const o of arr) if (Math.hypot(o[0] - x, o[1] - z) < o[2] + rad) { ok = false; break; } }
      if (!ok) continue; const k2 = key(x, z); if (!cell.has(k2)) cell.set(k2, []); cell.get(k2).push([x, z, rad]); placed.push([x, z, rad]);
      const s = sd[0], si = sd[1]; const rot = ds < 45 ? Math.atan2(s[si + 1][1] - s[si][1], s[si + 1][0] - s[si][0]) + (R() < 0.5 ? 0 : Math.PI) + (R() - 0.5) * 0.2 : R() * 6.28;
      const h0 = Math.min(H(x - 3, z - 3), H(x + 3, z + 3), H(x - 3, z + 3), H(x + 3, z - 3)) - 0.8; const hh = (R() < 0.22 ? 5.6 : 3.2) + R() * 0.8 + 0.8;
      e.set(0, -rot, 0); q.setFromEuler(e); m4.compose(new THREE.Vector3(x, h0, z), q, new THREE.Vector3(w, hh, d)); mats.push(m4.clone()); const t = 0.86 + R() * 0.14; cols.push([t, t * (0.93 + R() * 0.05), t * (0.82 + R() * 0.1)]); }
    const im = new THREE.Mesh(mergeInst(hg.geometry(), mats, cols), M.mud); im.castShadow = true; im.receiveShadow = true; im.matrixAutoUpdate = false; im.name = 'lower-town-houses'; scene.add(im); out.houses = placed; }
  for (const k in L) { const m = L[k].mesh(M[k]); m.name = 'lower-' + k; scene.add(m); }
  out.gates.citS.set(0.15);
  return out;
}
