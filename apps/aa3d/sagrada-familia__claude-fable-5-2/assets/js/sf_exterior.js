// Sagrada Familia reconstruction — exterior: the eighteen towers, three facades, naves, apse, roofs and surroundings
import * as THREE from 'three';
import { Geo, TAU, DEG, clamp, lerp, smooth, mulberry, noise3, fbm } from './sf_core.js';

const STATUS_TXT = ['built — historic fabric', 'built 1954–2023', 'being completed', 'planned · not yet built'];
// name, dedication group, x, z, height (m), base radius, build status, kind
export const TOWERS = [
  ['Barnabas', 'Apostle · Nativity façade', 34, 17, 98.4, 3.3, 0, 'a'], ['Simon', 'Apostle · Nativity façade', 34, 6.5, 107.5, 3.5, 0, 'a'],
  ['Jude Thaddeus', 'Apostle · Nativity façade', 34, -6.5, 107.5, 3.5, 0, 'a'], ['Matthias', 'Apostle · Nativity façade', 34, -17, 98.4, 3.3, 0, 'a'],
  ['James the Less', 'Apostle · Passion façade', -34, 17, 107.5, 3.4, 1, 'a'], ['Bartholomew', 'Apostle · Passion façade', -34, 6.5, 112.2, 3.6, 1, 'a'],
  ['Thomas', 'Apostle · Passion façade', -34, -6.5, 112.2, 3.6, 1, 'a'], ['Philip', 'Apostle · Passion façade', -34, -17, 107.5, 3.4, 1, 'a'],
  ['Andrew', 'Apostle · Glory façade', -20.5, 66, 112, 3.6, 3, 'a'], ['Peter', 'Apostle · Glory façade', -8.5, 66, 120, 3.8, 3, 'a'],
  ['Paul', 'Apostle · Glory façade', 8.5, 66, 120, 3.8, 3, 'a'], ['James the Great', 'Apostle · Glory façade', 20.5, 66, 112, 3.6, 3, 'a'],
  ['Matthew', 'Evangelist', 11.5, 11.5, 135, 5.3, 1, 'e'], ['Mark', 'Evangelist', -11.5, 11.5, 135, 5.3, 1, 'e'],
  ['Luke', 'Evangelist', 11.5, -11.5, 135, 5.3, 1, 'e'], ['John', 'Evangelist', -11.5, -11.5, 135, 5.3, 1, 'e'],
  ['Virgin Mary', 'Tower of Mary', 0, -20, 138, 7.0, 1, 'm'], ['Jesus Christ', 'Tower of Jesus', 0, 0, 172.5, 8.4, 2, 'j'],
].map(([name, group, x, z, H, rb, status, kind]) => ({ name, group, x, z, H, rb, status, kind }));

const OLD = [0.36, 0.27, 0.185], PALE = [0.62, 0.50, 0.33], NEW = [0.70, 0.59, 0.41], DARKWIN = [0.06, 0.08, 0.12];
const GOLD = [0.86, 0.62, 0.14], RED = [0.70, 0.13, 0.10], WHITE = [0.92, 0.90, 0.84], GREEN = [0.14, 0.34, 0.13];

function lathe(g, cx, cz, prof, nU, fn, rmod) {
  g.grid(nU, prof.length - 1, (i, j, o) => { const ph = TAU * i / nU, y = prof[j][0], r = prof[j][1] * (rmod ? rmod(i, ph, y) : 1); o.x = cx + r * Math.cos(ph); o.z = cz + r * Math.sin(ph); o.y = y; fn(i, j, ph, y, o); }, { flip: true });
}
function blob(g, cx, cy, cz, rx, ry, rz, col, code = 7, nu = 8, nv = 5) {
  g.grid(nu, nv, (i, j, o) => { const ph = TAU * i / nu, th = Math.PI * j / nv, st = Math.sin(th); o.x = cx + rx * st * Math.cos(ph); o.y = cy + ry * Math.cos(th); o.z = cz + rz * st * Math.sin(ph); const sh = 0.8 + 0.2 * Math.cos(th); o.r = col[0] * sh; o.g = col[1] * sh; o.b = col[2] * sh; o.r2 = code; });
}
function tube(g, A, B, ra, rb, n, col, waist = 0, segs = 4, code = 0) {
  const d = new THREE.Vector3().subVectors(B, A), len = d.length(); d.normalize();
  const u = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), w = new THREE.Vector3().crossVectors(d, u);
  g.grid(n, segs, (i, j, o) => { const ph = TAU * i / n, s = j / segs, r = lerp(ra, rb, s) * (1 - waist * Math.sin(Math.PI * s)), cs = Math.cos(ph) * r, sn = Math.sin(ph) * r;
    o.x = A.x + d.x * s * len + u.x * cs + w.x * sn; o.y = A.y + d.y * s * len + u.y * cs + w.y * sn; o.z = A.z + d.z * s * len + u.z * cs + w.z * sn; o.r = col[0]; o.g = col[1]; o.b = col[2]; o.r2 = code; });
}
// vertical wall from (x0,z0) to (x1,z1); the outward normal is (-dz, dx)
function vwall(g, x0, z0, x1, z1, y0, y1, col, code = 0) { g.flatQuad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], col, [0, 0, code]); }
function wallDisc(g, x0, z0, x1, z1, u, v, rx, ry, col, code = 8, n = 10) {
  const L = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / L, dz = (z1 - z0) / L, nx = -dz, nz = dx, cx = x0 + dx * u + nx * 0.08, cz = z0 + dz * u + nz * 0.08;
  const c = g.v(cx, v, cz, nx, 0, nz, col[0], col[1], col[2], 0, 0, 0, 0, code); let prev = -1, first = -1;
  for (let k = 0; k <= n; k++) { const a = TAU * k / n, id = g.v(cx + dx * rx * Math.cos(a), v + ry * Math.sin(a), cz + dz * rx * Math.cos(a), nx, 0, nz, col[0] * 0.8, col[1] * 0.8, col[2] * 0.8, 0, 0, 0, 0, code); if (prev >= 0) g.tri(c, prev, id); prev = id; }
}
function gable(g, x0, z0, x1, z1, u0, u1, y, h, col) {
  const L = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / L, dz = (z1 - z0) / L, P = u => [x0 + dx * u, z0 + dz * u], a = P(u0), b = P(u1), m = P((u0 + u1) / 2);
  g.flatTri([a[0], y, a[1]], [b[0], y, b[1]], [m[0], y + h, m[1]], col); return [m[0], y + h, m[1]];
}
const FRUIT = [[0.90, 0.70, 0.10], [0.85, 0.35, 0.08], [0.70, 0.10, 0.12], [0.35, 0.55, 0.15], [0.50, 0.18, 0.45], [0.92, 0.88, 0.80]];
function fruit(g, x, y, z, rnd, s = 1) { const c = FRUIT[(rnd() * FRUIT.length) | 0]; tube(g, new THREE.Vector3(x, y - 0.4, z), new THREE.Vector3(x, y + 1.4 * s, z), 0.5 * s, 0.3 * s, 5, NEW, 0, 1); blob(g, x, y + 2.2 * s, z, 1.0 * s, 1.05 * s, 1.0 * s, c, 7, 6, 4); blob(g, x + 0.6 * s, y + 3.0 * s, z + 0.3 * s, 0.5 * s, 0.5 * s, 0.5 * s, FRUIT[(rnd() * FRUIT.length) | 0], 7, 5, 3); }
function gridFacing(g, nu, nv, fn, wantY = 1) {
  const o = { x: 0, y: 0, z: 0 }, P = (i, j) => { fn(i, j, o); return [o.x, o.y, o.z]; }, a = P(0, 0), b = P(1, 0), c = P(0, 1);
  const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  g.grid(nu, nv, fn, { flip: ny * wantY < 0 });
}

export class Exterior {
  constructor() { this.surfaces = []; this.tallestTowerM = Math.max(...TOWERS.map(t => t.H)); this.stats = {}; this.towers = TOWERS;
    this.towerSummary = { count: TOWERS.length, apostles: TOWERS.filter(t => t.kind === 'a').length, evangelists: TOWERS.filter(t => t.kind === 'e').length, mary: 138, jesus: 172.5, heights: TOWERS.map(t => [t.name, t.H, STATUS_TXT[t.status]]) }; }
  surf(d) { this.surfaces.push(d); return this.surfaces.length - 1; }

  apostleTower(g, t) {
    g.status = t.status; const { x, z, H, rb } = t, Hb = H * 0.79, col = t.status === 0 ? OLD : (t.status === 1 ? PALE : NEW), NV = 13, P = [];
    for (let j = 0; j <= NV; j++) { const s = j / NV; P.push([s * Hb, rb * (1 - 0.70 * Math.pow(s, 1.75))]); }
    lathe(g, x, z, P, 24, (i, j, ph, y, o) => { const sh = (0.80 + 0.20 * smooth(0, 35, y)) * (i % 2 ? 0.86 : 1.05); o.r = col[0] * sh; o.g = col[1] * sh; o.b = col[2] * sh; o.r0 = i / 2; o.r1 = y; o.r2 = y > 24 ? 2 : 0; }, i => (i % 2 ? 0.93 : 1.0));
    // pinnacle with Venetian-glass mosaic
    const hp = H - Hb, r1 = rb * 0.30, Q = [[0, 1], [0.12, 1.25], [0.2, 0.8], [0.42, 0.95], [0.5, 1.5], [0.58, 0.9], [0.74, 0.55], [0.8, 0.2]].map(([s, k]) => [Hb + s * hp, r1 * k]);
    const bands = [NEW, GOLD, RED, WHITE, GOLD, RED, WHITE, GOLD];
    lathe(g, x, z, Q, 8, (i, j, ph, y, o) => { const c = bands[j % bands.length], sh = i % 2 ? 0.8 : 1; o.r = c[0] * sh; o.g = c[1] * sh; o.b = c[2] * sh; o.r2 = 7; });
    const fx = Math.abs(x) > Math.abs(z) - 40 && Math.abs(x) > 30 ? 1 : 0, yc = Hb + 0.88 * hp, rr = hp * 0.105;
    blob(g, x, yc, z, fx ? rr * 0.35 : rr, rr, fx ? rr : rr * 0.35, GOLD, 7, 8, 5);
    for (let k = 0; k < 5; k++) { const a = TAU * k / 5 + 0.3, dx = fx ? 0 : Math.cos(a) * rr * 1.05, dz = fx ? Math.cos(a) * rr * 1.05 : 0; blob(g, x + dx, yc + Math.sin(a) * rr * 1.05, z + dz, rr * 0.2, rr * 0.2, rr * 0.2, WHITE, 7, 5, 3); }
    blob(g, x, yc, z, fx ? rr * 0.4 : rr * 0.3, rr * 0.3, fx ? rr * 0.3 : rr * 0.4, RED, 7, 5, 3);
  }
  centralTower(g, t) {
    g.status = t.status; const { x, z, H, rb, kind } = t, col = NEW, y0 = kind === 'j' ? 44 : (kind === 'm' ? 36 : 30);
    const Hb = kind === 'j' ? 149 : (kind === 'm' ? 121 : 120), NV = 16, P = [], K = kind === 'j' ? 14 : (kind === 'm' ? 12 : 10);
    for (let j = 0; j <= NV; j++) { const s = j / NV; P.push([y0 + s * (Hb - y0), rb * (1 - 0.80 * Math.pow(s, 1.55))]); }
    lathe(g, x, z, P, 20, (i, j, ph, y, o) => { const sh = 0.88 + 0.12 * smooth(40, 110, y); o.r = col[0] * sh; o.g = col[1] * sh; o.b = col[2] * sh; o.r0 = ph / TAU * K * 1.5; o.r1 = y / 2.3; o.r2 = 3; }, (i, ph) => 1 + 0.04 * Math.cos(4 * ph));
    const rt = P[NV][1];
    if (kind === 'j') {
      lathe(g, x, z, [[Hb, rt], [152, rt * 1.35], [154, rt * 0.8], [155.5, 1.3]], 8, (i, j, ph, y, o) => { const c = j % 2 ? GOLD : WHITE; o.r = c[0]; o.g = c[1]; o.b = c[2]; o.r2 = 7; });
      const C = [0.98, 0.95, 0.86];                       // four-armed cross, 17 m tall, 13.5 m across
      g.box(x, 164, z, 1.15, 8.5, 1.15, C); g.box(x, 165.6, z, 6.75, 1.15, 1.15, C); g.box(x, 165.6, z, 1.15, 1.15, 6.75, C);
      for (let k = g.r.length - 3 * 24 * 3; k < g.r.length; k += 3) g.r[k + 2] = 9;
    } else if (kind === 'm') {
      lathe(g, x, z, [[Hb, rt], [123.5, rt * 1.5], [125, rt * 1.15], [127, rt * 1.7], [128, 0.9], [131, 0.5]], 12, (i, j, ph, y, o) => { const c = j === 3 ? GOLD : (j % 2 ? [0.55, 0.68, 0.9] : WHITE); o.r = c[0]; o.g = c[1]; o.b = c[2]; o.r2 = 7; }, (i) => (i % 2 ? 0.8 : 1.1));
      // twelve-pointed star (stellated dodecahedron), 7.5 m across, luminous at night
      const cy = 134.25, phi = (1 + Math.sqrt(5)) / 2, dirs = [];
      for (const [a, b] of [[1, phi], [-1, phi], [1, -phi], [-1, -phi]]) dirs.push([0, a, b], [a, b, 0], [b, 0, a]);
      for (const d of dirs) { const v = new THREE.Vector3(d[0], d[1], d[2]).normalize(), u = new THREE.Vector3().crossVectors(v, Math.abs(v.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), w = new THREE.Vector3().crossVectors(v, u);
        const apex = [x + v.x * 3.75, cy + v.y * 3.75, z + v.z * 3.75], ring = [];
        for (let k = 0; k < 5; k++) { const a = TAU * k / 5; ring.push([x + v.x * 1.25 + (u.x * Math.cos(a) + w.x * Math.sin(a)) * 1.15, cy + v.y * 1.25 + (u.y * Math.cos(a) + w.y * Math.sin(a)) * 1.15, z + v.z * 1.25 + (u.z * Math.cos(a) + w.z * Math.sin(a)) * 1.15]); }
        for (let k = 0; k < 5; k++) g.flatTri(ring[k], ring[(k + 1) % 5], apex, [1.0, 0.97, 0.85], [0, 0, 9]); }
      blob(g, x, cy, z, 1.5, 1.5, 1.5, [1, 0.97, 0.85], 9, 6, 4);
    } else {
      lathe(g, x, z, [[Hb, rt], [122.5, rt * 1.4], [124, rt * 0.9], [127.5, 0.8]], 8, (i, j, ph, y, o) => { const c = j % 2 ? GOLD : WHITE; o.r = c[0]; o.g = c[1]; o.b = c[2]; o.r2 = 7; });
      // tetramorph figure with wings
      blob(g, x, 130.6, z, 1.3, 3.2, 1.3, WHITE, 7, 8, 5); blob(g, x, 134.2, z, 0.8, 0.8, 0.8, GOLD, 7, 6, 4);
      const dx = Math.sign(x) * 0.7071, dz = Math.sign(z) * 0.7071;
      for (const s of [1, -1]) { const wx = -dz * s, wz = dx * s; g.flatTri([x, 129, z], [x + wx * 4.4, 133.5, z + wz * 4.4], [x + wx * 0.6, 133, z + wz * 0.6], WHITE, [0, 0, 7]); g.flatTri([x, 129, z], [x + wx * 0.6, 133, z + wz * 0.6], [x + wx * 4.4, 133.5, z + wz * 4.4], WHITE, [0, 0, 7]); }
    }
  }

  nativity(g, rnd) {
    g.status = 0;
    const portals = [{ zc: 0, hw: 7.4, apex: 46, door: 15 }, { zc: 13.4, hw: 5.4, apex: 33, door: 11 }, { zc: -13.4, hw: 5.4, apex: 33, door: 11 }];
    const F = (z, y, out) => {
      let d = -5.6 * smooth(21.5, 26.5, y), inside = 0, rec = 0;
      for (const p of portals) {
        const k = 1 - y / p.apex; if (k <= 0) continue;
        const half = p.hw * Math.pow(k, 0.75), a = Math.abs(z - p.zc);
        if (a < half) {
          const e = 1 - a / half; d = Math.max(d, (1.5 + 1.5 * Math.pow(1 - e, 2)) * smooth(0, 0.14, e)); inside = 1;
          const dk = y / p.door; if (dk < 1) { const pw = p.hw * 0.5 * Math.sqrt(1 - dk * dk); if (a < pw) rec = Math.max(rec, smooth(0, 0.3, 1 - a / pw)); }
        }
      }
      const n1 = fbm(z * 0.33 + 7, y * 0.15, 1.7, 4), n2 = fbm(z * 1.5, y * 1.3 + 3, 5.1, 3), dr = Math.pow(noise3(z * 2.1, 0.3, 2.2), 2) * noise3(z * 0.7, y * 0.4, 9);
      const relief = (n1 - 0.5) * 1.6 + (n2 - 0.45) * (inside ? 1.5 : 0.6) + dr * 1.0;
      d += relief * (y < 24 || inside ? 1 : 0.12) - rec * 4.4;
      out.d = d; out.rec = rec; out.rel = relief; out.inside = inside;
    };
    const tmp = {}, NU = 84, NV = 92;
    g.grid(NU, NV, (i, j, o) => {
      const z = -21 + 42 * i / NU, y = 56 * j / NV; F(z, y, tmp);
      o.x = 37.0 + tmp.d; o.y = y; o.z = z;
      const sh = clamp(0.50 + 0.55 * tmp.rel + 0.25 * tmp.inside, 0.28, 1.15) * (1 - 0.86 * tmp.rec) * (0.8 + 0.2 * smooth(0, 30, y));
      const tint = noise3(z * 0.2, y * 0.2, 3.3);
      o.r = (OLD[0] + 0.05 * tint) * sh; o.g = (OLD[1] + 0.02 * tint) * sh; o.b = (OLD[2] - 0.03 * tint) * sh; o.r2 = 0;
    }, { flip: true });
    // figures and plant-like lumps clinging to the gables
    for (let k = 0; k < 80; k++) {
      const p = portals[k % 3], y = 9 + rnd() * (p.apex - 14), half = p.hw * Math.pow(1 - y / p.apex, 0.75), z = p.zc + (rnd() * 2 - 1) * half * 0.85; F(z, y, tmp);
      if (tmp.rec > 0.2) continue;
      const s = 0.6 + rnd() * 0.5, c = [OLD[0] * 1.25, OLD[1] * 1.22, OLD[2] * 1.18];
      blob(g, 37.0 + tmp.d + 0.35, y, z, 0.45 * s, 1.05 * s, 0.45 * s, c, 0, 6, 4); blob(g, 37.0 + tmp.d + 0.45, y + 1.25 * s, z, 0.26 * s, 0.3 * s, 0.26 * s, c, 0, 5, 3);
    }
    // tree of life: a cypress crowned with white doves
    lathe(g, 38.4, 0, [[45, 1.9], [48, 1.75], [52, 1.2], [57.5, 0.05]], 8, (i, j, ph, y, o) => { const s = i % 2 ? 0.75 : 1; o.r = GREEN[0] * s; o.g = GREEN[1] * s; o.b = GREEN[2] * s; o.r2 = 7; });
    for (let k = 0; k < 14; k++) { const a = rnd() * TAU, y = 46 + rnd() * 9, r = 1.9 * (1 - (y - 45) / 13) + 0.25; blob(g, 38.4 + r * Math.cos(a), y, r * Math.sin(a), 0.32, 0.22, 0.32, WHITE, 7, 5, 3); }
    blob(g, 38.4, 58.2, 0, 0.5, 0.7, 0.5, RED, 7, 5, 3);
    vwall(g, 31, 21, 37.2, 21, 0, 24, OLD); vwall(g, 37.2, -21, 31, -21, 0, 24, OLD);
  }

  passion(g, rnd) {
    const pStart = g.p.length;
    g.status = 1; const C = PALE, D = [C[0] * 0.78, C[1] * 0.78, C[2] * 0.78], X = -31.4;
    vwall(g, X, -21, X, 21, 0, 38, C);                                  // bare wall under the porch (normal -x)
    // six inclined bone-like columns carrying the porch
    for (let k = 0; k < 6; k++) { const zb = -17.5 + 7 * k, zt = -11 + 4.4 * k; tube(g, new THREE.Vector3(-45, 0, zb), new THREE.Vector3(-35.2, 25.5, zt), 1.05, 0.8, 7, C, 0.22, 5); }
    // angular porch roof: two flat planes meeting on a sharp ridge
    const e0 = [-46.5, 25.2, -21], e1 = [-46.5, 25.2, 21], r0 = [-31.6, 30.5, -21], r1 = [-31.6, 30.5, 21], em = [-48.5, 29.5, 0], rm = [-31.6, 36.5, 0];
    g.flatQuad(e0, em, rm, r0, C); g.flatQuad(em, e1, r1, rm, [C[0] * 0.92, C[1] * 0.92, C[2] * 0.92]);
    g.flatQuad(e0, r0, [r0[0], r0[1] - 1.4, r0[2]], [e0[0] + 0.6, e0[1] - 1.2, e0[2]], D); g.flatQuad(e1, [e1[0] + 0.6, e1[1] - 1.2, e1[2]], [r1[0], r1[1] - 1.4, r1[2]], r1, D);
    g.flatQuad([e0[0] + 0.6, e0[1] - 1.2, e0[2]], [r0[0], r0[1] - 1.4, r0[2]], [rm[0], rm[1] - 1.4, rm[2]], [em[0] + 0.6, em[1] - 1.2, em[2]], D); g.flatQuad([em[0] + 0.6, em[1] - 1.2, em[2]], [rm[0], rm[1] - 1.4, rm[2]], [r1[0], r1[1] - 1.4, r1[2]], [e1[0] + 0.6, e1[1] - 1.2, e1[2]], D);
    g.flatQuad(e0, [e0[0] + 0.6, e0[1] - 1.2, e0[2]], [em[0] + 0.6, em[1] - 1.2, em[2]], em, D); g.flatQuad(em, [em[0] + 0.6, em[1] - 1.2, em[2]], [e1[0] + 0.6, e1[1] - 1.2, e1[2]], e1, D);
    // upper colonnade of eighteen bone-shaped columns under a taut gable
    for (let k = 0; k < 18; k++) { const f = k / 17, z = -15.5 + 31 * f, top = 43 + 9 * (1 - Math.abs(2 * f - 1)), bot = 31.2 + 5.6 * (1 - Math.abs(2 * f - 1)); tube(g, new THREE.Vector3(-33.2, bot, z), new THREE.Vector3(-33.2, top, z * 0.96), 0.42, 0.42, 6, C, 0.42, 4); }
    g.flatQuad([-34.2, 43.2, -16.5], [-34.2, 52.6, 0], [-32.2, 52.6, 0], [-32.2, 43.2, -16.5], C); g.flatQuad([-34.2, 52.6, 0], [-34.2, 43.2, 16.5], [-32.2, 43.2, 16.5], [-32.2, 52.6, 0], C);
    g.flatQuad([-34.2, 42.2, -16.5], [-34.2, 51.4, 0], [-34.2, 52.6, 0], [-34.2, 43.2, -16.5], D); g.flatQuad([-34.2, 51.4, 0], [-34.2, 42.2, 16.5], [-34.2, 43.2, 16.5], [-34.2, 52.6, 0], D);
    g.box(-33.2, 56.5, 0, 0.35, 3.6, 0.35, C); g.box(-33.2, 57.8, 0, 0.35, 0.35, 1.5, C);
    // three stark doorways and angular (cubist) figure groups in three tiers
    for (const [zc, w, h] of [[0, 3.3, 10], [-12.5, 2.3, 7.5], [12.5, 2.3, 7.5]]) { g.flatQuad([X - 0.12, 0, zc + w], [X - 0.12, 0, zc - w], [X - 0.12, h, zc - w], [X - 0.12, h, zc + w], [0.16, 0.13, 0.10]);
      g.flatTri([X - 0.3, h, zc + w + 0.8], [X - 0.3, h, zc - w - 0.8], [X - 1.6, h + 2.6, zc], D); }
    for (let tier = 0; tier < 3; tier++) for (let k = 0; k < 9; k++) {
      const z = -16 + 4 * k + (rnd() - 0.5) * 1.2, y = 11.5 + tier * 5.2 + (rnd() - 0.5), s = 0.8 + rnd() * 0.4, rot = (rnd() - 0.5) * 0.9, lean = (rnd() - 0.5) * 0.5, c = [C[0] * (0.92 + rnd() * 0.12), C[1] * (0.92 + rnd() * 0.12), C[2] * (0.92 + rnd() * 0.1)];
      if (tier === 0 && Math.abs(z) < 4.5) continue;
      g.box(X - 1.2, y - 0.6, z, 2.0, 0.22, 1.9, D, 0);                                   // ledge
      g.box(X - 1.3, y + 1.1 * s, z, 0.42 * s, 1.1 * s, 0.55 * s, c, rot); g.box(X - 1.35 + lean * 0.3, y + 2.55 * s, z + lean * 0.4, 0.3 * s, 0.33 * s, 0.3 * s, c, rot + 0.5);
      if (rnd() < 0.55) g.box(X - 1.5, y + 0.9 * s, z + 1.0 * s, 0.3 * s, 0.9 * s, 0.4 * s, c, -rot);
    }
    g.box(X - 1.6, 19.5, 0, 0.25, 3.4, 0.3, C); g.box(X - 1.6, 21.2, 0, 0.25, 0.3, 2.4, C);          // the Crucifixion at the centre
    for (let k = pStart; k < g.p.length; k += 3) g.p[k] -= 6.2;
    vwall(g, -31, -21, -37.6, -21, 0, 38, C); vwall(g, -37.6, 21, -31, 21, 0, 38, C); g.flatQuad([-37.6, 38, 21], [-31, 38, 21], [-31, 38, -21], [-37.6, 38, -21], D);
  }

  glory(g, rnd) {
    g.status = 3; const C = NEW, Zf = 62.4;
    vwall(g, 24.3, Zf, -24.3, Zf, 0, 52, C);
    for (let k = 0; k < 7; k++) { const x = -18 + 6 * k, w = k === 3 ? 2.4 : 1.7, h = k === 3 ? 11 : 8; g.flatQuad([x - w, 0, Zf + 0.1], [x + w, 0, Zf + 0.1], [x + w, h, Zf + 0.1], [x - w, h, Zf + 0.1], [0.2, 0.16, 0.1]); }
    wallDisc(g, 24.3, Zf, -24.3, Zf, 24.3, 36, 3.6, 3.6, DARKWIN, 8, 16);
    for (const u of [19, 22.5, 26.1, 29.6]) wallDisc(g, 24.3, Zf, -24.3, Zf, u, 23.5, 0.95, 5.2, DARKWIN, 8, 10);
    // great porch on eight columns
    for (let k = 0; k < 8; k++) { const x = -24.5 + 7 * k; tube(g, new THREE.Vector3(x, 0, 73), new THREE.Vector3(x * 0.96, 21, 71.5), 0.75, 0.55, 7, C, 0.1, 3); }
    g.flatQuad([-26, 21, 74], [26, 21, 74], [26, 24.5, Zf], [-26, 24.5, Zf], C); g.flatQuad([-26, 20.2, 74], [-26, 21, 74], [-26, 24.5, Zf], [-26, 23.7, Zf], C); g.flatQuad([26, 21, 74], [26, 20.2, 74], [26, 23.7, Zf], [26, 24.5, Zf], C);
    g.flatQuad([-26, 20.2, 74], [26, 20.2, 74], [26, 21, 74], [-26, 21, 74], C); g.flatQuad([26, 20.2, 74], [-26, 20.2, 74], [-26, 23.7, Zf], [26, 23.7, Zf], [C[0] * 0.7, C[1] * 0.7, C[2] * 0.7]);
    // sixteen hyperboloid lanterns rising in steps over the porch (clouds of the Creed)
    for (let k = 0; k < 16; k++) {
      const row = k % 2, i = k >> 1, x = -21 + 6 * i + row * 0, zz = row ? 70.3 : 65.8, h = (row ? 9 : 14) + 12 * (1 - Math.abs((i - 3.5) / 3.5)), y0 = row ? 22 : 24;
      const N = 10, P = []; for (let j = 0; j <= 5; j++) { const s = j / 5, t = (s - 0.42) * 2.4; P.push([y0 + s * h, (row ? 1.25 : 1.6) * Math.sqrt(1 + t * t) * (1 - 0.45 * s)]); }
      g.grid(N, 5, (ii, j, o) => { const ph = TAU * ii / N, t = (j / 5 - 0.42) * 2.4, y = P[j][0], r = P[j][1]; o.x = x + r * Math.cos(ph); o.z = zz + r * Math.sin(ph); o.y = y; const at = Math.atan(t); o.r0 = (ph - at) * 8 / TAU; o.r1 = (ph + at) * 8 / TAU; o.r2 = 1; const s = 0.85 + 0.15 * (j / 5); o.r = C[0] * s; o.g = C[1] * s; o.b = C[2] * s; }, { flip: true });
      blob(g, x, y0 + h + 0.5, zz, 0.7, 0.9, 0.7, k % 3 ? GOLD : WHITE, 7, 6, 3);
    }
  }

  body(g, rnd, pick) {
    const C = PALE, R = [0.40, 0.36, 0.31];
    g.status = 1;
    // --- nave: aisle walls, clerestory, roofs
    for (const sx of [1, -1]) {
      const X = 24.3 * sx, X2 = 9 * sx, a = sx > 0 ? [X, 62, X, 16.5] : [X, 16.5, X, 62], b = sx > 0 ? [X2, 62, X2, 9] : [X2, 9, X2, 62];
      vwall(g, ...a, 0, 34, C); vwall(g, ...b, 34, 50, C);
      for (let k = 0; k < 6; k++) {
        const u0 = sx > 0 ? k * 7.5 + 0.9 : k * 7.5 + 0.1, um = u0 + 3.75;
        wallDisc(g, ...a, um, 22, 1.9, 1.9, DARKWIN, 8, 12); wallDisc(g, ...a, um - 1.55, 12.6, 0.95, 4.4, DARKWIN, 8, 8); wallDisc(g, ...a, um + 1.55, 12.6, 0.95, 4.4, DARKWIN, 8, 8);
        const top = gable(g, ...a, u0 + 0.4, u0 + 7.1, 34, 5.5, C); fruit(g, top[0], top[1], top[2], rnd, 0.9);
        g.box(X + 0.5 * sx, 17, sx > 0 ? 62 - k * 7.5 : 16.5 + k * 7.5, 0.7, 17, 0.6, [C[0] * 0.9, C[1] * 0.9, C[2] * 0.9]);
        const ub = sx > 0 ? k * 7.5 + 0.9 : 7.5 + k * 7.5 + 0.1;
        wallDisc(g, ...b, ub + 3.75, 43.6, 1.5, 1.5, DARKWIN, 8, 10); wallDisc(g, ...b, ub + 1.9, 37.9, 0.7, 2.0, DARKWIN, 8, 6); wallDisc(g, ...b, ub + 5.6, 37.9, 0.7, 2.0, DARKWIN, 8, 6);
        const t2 = gable(g, ...b, ub + 0.3, ub + 7.2, 50, 4.2, C); fruit(g, t2[0], t2[1], t2[2], rnd, 0.7);
      }
      g.flatQuad(sx > 0 ? [X, 34, 62] : [X, 34, 16.5], sx > 0 ? [X, 34, 16.5] : [X, 34, 62], sx > 0 ? [X2, 38, 16.5] : [X2, 38, 62], sx > 0 ? [X2, 38, 62] : [X2, 38, 16.5], R);
    }
    // hyperbolic-paraboloid roofs over the central nave and the transept arms
    const hypar = (ax, s0, s1, target) => {
      for (let s = s0; s < s1 - 0.1; s += 3.75) for (const side of [1, -1]) {
        const hi = Math.round((s - s0) / 3.75) % 2 === 0;                  // alternate so that neighbouring patches share edges
        const A = [9 * side, hi ? 50 : 54, s], B = [0, hi ? 55.5 : 62.5, s], Cc = [0, hi ? 62.5 : 55.5, s + 3.75], D = [9 * side, hi ? 54 : 50, s + 3.75];
        gridFacing(target, 4, 4, (i, j, o) => { const u = i / 4, v = j / 4, w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w11 = u * v, w01 = (1 - u) * v;
          const t = A[0] * w00 + B[0] * w10 + Cc[0] * w11 + D[0] * w01, y = A[1] * w00 + B[1] * w10 + Cc[1] * w11 + D[1] * w01, sA = A[2] * w00 + B[2] * w10 + Cc[2] * w11 + D[2] * w01;
          if (ax === 'z') { o.x = t; o.z = sA; } else { o.x = sA; o.z = t; } o.y = y; o.r = R[0] * (0.9 + 0.2 * u); o.g = R[1] * (0.9 + 0.2 * u); o.b = R[2] * (0.9 + 0.2 * u); o.r0 = u * 4; o.r1 = v * 4; o.r2 = 4; });
      }
    };
    hypar('z', 13, 62, g); hypar('x', 13, 31, g); hypar('x', -31, -13, g);
    pick.curId = this.surf({ kind: 'hypar', label: 'Hyperbolic-paraboloid roof of the nave', info: 'Each roof panel is a warped quadrilateral ruled by two families of straight lines.' });
    hypar('z', 13, 62, pick); hypar('x', 13, 31, pick); hypar('x', -31, -13, pick);
    for (let s = 16.75; s < 62; s += 7.5) { tube(g, new THREE.Vector3(0, 61, s), new THREE.Vector3(0, 69, s), 0.9, 0.15, 6, C, 0, 2); blob(g, 0, 69.6, s, 0.5, 0.6, 0.5, GOLD, 7, 5, 3); }
    // --- transept
    for (const sx of [1, -1]) for (const sz of [1, -1]) {
      const X0 = 24.3 * sx, X1 = 31.2 * sx, Zs = 16.5 * sz, Zc = 9 * sz;
      const o1 = (sx * sz > 0) ? [X1, Zs, X0, Zs] : [X0, Zs, X1, Zs];
      if (sz > 0) vwall(g, ...o1, 0, 34, C); else vwall(g, ...((sx > 0) ? [9 * sx + 12, Zs, X1, Zs] : [X1, Zs, 9 * sx - 12, Zs]), 0, 34, C);
      const o2 = (sx * sz > 0) ? [X1, Zc, 9 * sx, Zc] : [9 * sx, Zc, X1, Zc];
      vwall(g, ...o2, 34, 50, C);
      for (let k = 0; k < 3; k++) { const u = 3.4 + k * 7.3; wallDisc(g, ...o2, u, 43.6, 1.5, 1.5, DARKWIN, 8, 10); const t2 = gable(g, ...o2, u - 3.3, u + 3.3, 50, 4.2, C); fruit(g, t2[0], t2[1], t2[2], rnd, 0.7); }
      const q = [[9 * sx, 34, Zs], [X1, 34, Zs], [X1, 38, Zc], [9 * sx, 38, Zc]];
      if (sx * sz > 0) g.flatQuad(q[1], q[0], q[3], q[2], R); else g.flatQuad(q[0], q[1], q[2], q[3], R);
    }
    vwall(g, 31.2, 16.5, 31.2, -16.5, 0, 50, C); vwall(g, -31.2, -16.5, -31.2, 16.5, 0, 50, C);
    // crossing block under the central towers
    g.box(0, 47, 0, 13.5, 13, 13.5, C);
    // --- apse: seven radiating chapels, drum, pinnacles
    g.status = 0; const AZ = -15, pts = [], pin = [];
    for (let k = 0; k <= 7; k++) { const bb = k * Math.PI / 7; pts.push([21.5 * Math.cos(bb), AZ - 1.5 - 21.5 * Math.sin(bb)]); pin.push([10.5 * Math.cos(bb), AZ - 1.5 - 10.5 * Math.sin(bb)]); }
    for (let k = 0; k < 7; k++) {
      const A = pts[k], B = pts[k + 1], L = Math.hypot(A[0] - B[0], A[1] - B[1]);
      vwall(g, A[0], A[1], B[0], B[1], 0, 34, OLD);
      wallDisc(g, A[0], A[1], B[0], B[1], L / 2, 21.5, 1.5, 1.5, DARKWIN, 8, 10); wallDisc(g, A[0], A[1], B[0], B[1], L / 2, 12.5, 1.0, 4.4, DARKWIN, 8, 8);
      const top = gable(g, A[0], A[1], B[0], B[1], 0.6, L - 0.6, 34, 7, OLD); tube(g, new THREE.Vector3(top[0], top[1] - 0.5, top[2]), new THREE.Vector3(top[0], top[1] + 5, top[2]), 0.7, 0.1, 5, OLD, 0, 1);
      g.flatQuad([A[0], 34, A[1]], [B[0], 34, B[1]], [pin[k + 1][0], 42, pin[k + 1][1]], [pin[k][0], 42, pin[k][1]], R);
      vwall(g, pin[k][0], pin[k][1], pin[k + 1][0], pin[k + 1][1], 42, 60, PALE); const L2 = Math.hypot(pin[k][0] - pin[k + 1][0], pin[k][1] - pin[k + 1][1]);
      wallDisc(g, pin[k][0], pin[k][1], pin[k + 1][0], pin[k + 1][1], L2 / 2, 51, 0.9, 4.6, DARKWIN, 8, 8);
      tube(g, new THREE.Vector3(A[0], 30, A[1]), new THREE.Vector3(A[0], 46, A[1]), 1.1, 0.12, 6, OLD, 0, 2);
    }
    tube(g, new THREE.Vector3(pts[7][0], 30, pts[7][1]), new THREE.Vector3(pts[7][0], 46, pts[7][1]), 1.1, 0.12, 6, OLD, 0, 2);
    g.status = 1; g.flatQuad([-10.5, 60, AZ], [10.5, 60, AZ], [10.5, 60, AZ - 13], [-10.5, 60, AZ - 13], R);
    // sacristies at the apse-side corners (domes made of hyperbolic paraboloids in the real design)
    for (const sx of [-1, 1]) {
      g.status = sx < 0 ? 1 : 3; const cx = 41 * sx, cz = -41, P = []; for (let j = 0; j <= 8; j++) { const s = j / 8; P.push([s * 33, 8.2 * Math.sqrt(Math.max(0, 1 - Math.pow(s, 1.7))) + 0.25]); }
      lathe(g, cx, cz, P, 12, (i, j, ph, y, o) => { const s = (i % 2 ? 0.86 : 1.02); o.r = NEW[0] * s; o.g = NEW[1] * s; o.b = NEW[2] * s; o.r2 = 0; }, (i) => (i % 2 ? 0.9 : 1.03));
      blob(g, cx, 34, cz, 0.7, 1.4, 0.7, GOLD, 7, 6, 3);
    }
  }

  surroundings(gr, g, rnd) {
    gr.status = 1; g.status = 1;
    const Q = (x0, z0, x1, z1, y, col, code, uv = 0) => gr.flatQuad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], col, [0, 0, code]);
    Q(-520, -520, 520, 520, -0.05, [0.50, 0.47, 0.43], 0);
    Q(58, -44, 128, 48, 0.02, [0.55, 0.62, 0.42], 1); Q(-128, -44, -58, 48, 0.02, [0.55, 0.62, 0.42], 1);      // Plaça de Gaudí / Plaça de la Sagrada Família
    Q(66, -24, 96, 18, 0.06, [0.10, 0.20, 0.22], 2);                                                           // the pond that mirrors the Nativity façade
    // Eixample blocks
    for (let bx = -3; bx <= 3; bx++) for (let bz = -3; bz <= 3; bz++) {
      if ((Math.abs(bx) <= 1 && bz === 0) || (bx === 0 && bz === 1)) continue;      // the basilica, its two parks, and the future Glory esplanade
      const cx = bx * 134, cz = 10 + bz * 134, hw = 52, h = 19 + rnd() * 9, c = [0.50 + rnd() * 0.14, 0.41 + rnd() * 0.1, 0.31 + rnd() * 0.09];
      const wall = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / L, nz = (x1 - x0) / L, b = gr.count; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) gr.v(x0 + (x1 - x0) * u, v * h, z0 + (z1 - z0) * u, nx, 0, nz, c[0], c[1], c[2], 0, 0, u * L / 3.6, v * h / 3.3, 3); gr.quad(b, b + 1, b + 2, b + 3); };
      wall(cx + hw, cz + hw, cx - hw, cz + hw); wall(cx - hw, cz - hw, cx + hw, cz - hw); wall(cx + hw, cz - hw, cx + hw, cz + hw); wall(cx - hw, cz + hw, cx - hw, cz - hw);
      gr.flatQuad([cx - hw, h, cz + hw], [cx + hw, h, cz + hw], [cx + hw, h, cz - hw], [cx - hw, h, cz - hw], [0.50, 0.42, 0.36], [0, 0, 5]);
    }
    // trees in the two parks
    for (let k = 0; k < 150; k++) {
      const east = k % 2 === 0, x = (east ? 1 : -1) * (62 + rnd() * 62), z = -40 + rnd() * 84; if (Math.abs(z - 2) < 31) continue;
      const h = 5 + rnd() * 4, c = [0.07 + rnd() * 0.05, 0.17 + rnd() * 0.09, 0.05 + rnd() * 0.04];
      gr.box(x, h * 0.25, z, 0.25, h * 0.25, 0.25, [0.22, 0.16, 0.1]); for (let k2 = gr.r.length - 72; k2 < gr.r.length; k2 += 3) gr.r[k2 + 2] = 5;
      const b0 = gr.count; gr.grid(6, 3, (i, j, o) => { const ph = TAU * i / 6, th = Math.PI * j / 3, st = Math.sin(th); o.x = x + 2.1 * st * Math.cos(ph); o.y = h * 0.75 + 2.5 * Math.cos(th); o.z = z + 2.1 * st * Math.sin(ph); const s = 0.7 + 0.3 * Math.cos(th); o.r = c[0] * s; o.g = c[1] * s; o.b = c[2] * s; o.r2 = 5; });
    }
  }

  async build(progress, tick) {
    const t0 = performance.now(), rnd = mulberry(1882);
    const g = new Geo(); g.statusMode = true; const gr = new Geo(); gr.statusMode = true; const pick = new Geo(false).enablePick();
    this.nativity(g, rnd); progress(0.25); await tick();
    this.passion(g, rnd); this.glory(g, rnd); progress(0.45); await tick();
    this.body(g, rnd, pick); progress(0.6); await tick();
    for (const t of TOWERS) {
      if (t.kind === 'a') this.apostleTower(g, t); else this.centralTower(g, t);
      const what = t.kind === 'j' ? 'Tower of Jesus Christ' : t.kind === 'm' ? 'Tower of the Virgin Mary' : t.kind === 'e' ? `Evangelist tower — ${t.name}` : `Apostle tower — ${t.name}`;
      pick.curId = this.surf({ kind: 'paraboloid', label: `${what} · ${t.H} m (${STATUS_TXT[t.status]})`, info: t.kind === 'j' ? 'Tallest of the eighteen: 172.5 m, crowned by a four-armed cross 17 m tall.' : t.kind === 'm' ? 'Second tallest: 138 m, crowned by a twelve-pointed star (2021).' : t.kind === 'e' ? 'One of four 135 m towers around the crossing, crowned by the tetramorph figures (2023).' : t.group + '.', t });
      const y0 = t.kind === 'a' ? 0 : 34, Hb = t.H * (t.kind === 'a' ? 0.79 : 0.87);
      pick.grid(8, 3, (i, j, o) => { const ph = TAU * i / 8, s = j / 3; const r = j === 3 ? 1.2 : t.rb * (1 - 0.75 * Math.pow(s, 1.6)) + 0.6; o.x = t.x + r * Math.cos(ph); o.z = t.z + r * Math.sin(ph); o.y = j === 3 ? t.H : y0 + s * (Hb - y0) * 1.5; if (j === 2) o.y = Hb; });
    }
    progress(0.85); await tick();
    this.surroundings(gr, g, rnd);
    // pick proxies for the masses
    pick.curId = this.surf({ kind: 'facade', label: 'Nativity façade — dense, organic sculpture (1894–1930, Gaudí’s lifetime)', info: 'Three portals (Hope, Charity, Faith) under dripping stone gables, crowned by the cypress “tree of life”. Faces the sunrise.' }); pick.box(36, 23, 0, 4.6, 23, 21, [1, 1, 1]);
    pick.curId = this.surf({ kind: 'facade', label: 'Passion façade — angular, austere (1954–2018, sculpture by Subirachs)', info: 'Six inclined bone-like columns carry a bare porch; hard-edged figures tell the Passion in an S-shaped path. Faces the sunset.' }); pick.box(-45, 26, 0, 8.5, 26, 21, [1, 1, 1]);
    pick.curId = this.surf({ kind: 'facade', label: 'Glory façade — future main entrance (planned · not yet built)', info: 'Shown from Gaudí’s model: a great porch with sixteen hyperboloid lanterns and the four tallest Apostle towers.' }); pick.box(0, 24, 68, 26, 24, 6, [1, 1, 1]);
    pick.curId = this.surf({ kind: 'wall', label: 'Nave walls with gabled windows and fruit pinnacles', info: 'Each window gable is crowned by a basket of fruit in Venetian-glass mosaic.' }); pick.box(0, 22, 39, 24.3, 22, 22.5, [1, 1, 1]); pick.box(0, 22, 0, 31, 22, 16.5, [1, 1, 1]);
    pick.curId = this.surf({ kind: 'wall', label: 'Apse — seven radiating chapels (begun 1882–1893)', info: 'The oldest part above ground, in a neo-Gothic idiom Gaudí later transformed.' }); pick.box(0, 20, -27, 21, 20, 10, [1, 1, 1]);
    pick.curId = this.surf({ kind: 'ground', label: 'Plaza and Eixample city blocks (context)', info: '' }); pick.flatQuad([-520, -0.05, 520], [520, -0.05, 520], [520, -0.05, -520], [-520, -0.05, -520], [1, 1, 1]);
    this.stats = { ms: Math.round(performance.now() - t0), stoneTris: g.triangles, groundTris: gr.triangles, pickTris: pick.triangles };
    progress(1);
    return { stone: [g.build()], ground: gr.build(), pick: pick.build(), pickIds: Int32Array.from(pick.tid) };
  }
}
