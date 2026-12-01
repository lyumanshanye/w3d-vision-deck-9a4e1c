// Greek camp and beached galleys, the wooden horse, trees, fire/smoke particles.
import * as THREE from 'three';
import { Geo, rng, distToPolyline, pointInPoly, mergeInst } from './geo.js';
import { loadTex } from './env.js';

// generic loft in the YZ plane (symmetric about x=0): rings = [[y, z, rx, ry], ...]
function loftYZ(g, rings, sides, colFn, uvS = 3, capEnd = false, ox = 0) {
  const pts = []; const n = rings.length;
  for (let i = 0; i < n; i++) { const a = rings[Math.max(0, i - 1)], b = rings[Math.min(n - 1, i + 1)]; let ty = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(ty, tz) || 1; ty /= l; tz /= l; const vy = tz, vz = -ty; // v = perpendicular in YZ
    const r = rings[i]; const row = []; for (let j = 0; j <= sides; j++) { const t = -j / sides * Math.PI * 2; const c = Math.cos(t), s = Math.sin(t); row.push([ox + c * r[2], r[0] + s * r[3] * vy, r[1] + s * r[3] * vz]); } pts.push(row); }
  let acc = 0;
  for (let i = 0; i < n - 1; i++) { const seg = Math.hypot(rings[i + 1][0] - rings[i][0], rings[i + 1][1] - rings[i][1]); for (let j = 0; j < sides; j++) {
      const a = pts[i][j], b = pts[i][j + 1], c = pts[i + 1][j + 1], d = pts[i + 1][j]; const col = colFn ? colFn(i, j) : null;
      g.quad(a, d, c, b, 1, col, [acc / uvS, j / sides * 4, (acc + seg) / uvS, (j + 1) / sides * 4]); } acc += seg; }
  if (capEnd) { const r = rings[n - 1]; for (let j = 0; j < sides; j++) { g.quad(pts[n - 1][j], [ox, r[0], r[1]], [ox, r[0], r[1]], pts[n - 1][j + 1], 1, colFn ? colFn(n - 1, j) : null, [0, 0, 0.2, 0.2]); g.quad(pts[n - 1][j + 1], [ox, r[0], r[1]], [ox, r[0], r[1]], pts[n - 1][j], 1, colFn ? colFn(n - 1, j) : null, [0, 0, 0.2, 0.2]); } }
}

export function buildProps(scene, env, city) {
  const H = env.H, W = env.W; const R = rng(4242); const out = { fires: [], labels: [] };
  const planksT = loadTex('planks.jpg', { repeat: true }), woodT = city.tx.wood, thatchT = loadTex('thatch.jpg', { repeat: true });
  const MP = new THREE.MeshLambertMaterial({ map: planksT, vertexColors: true }), MW = city.M.wood, MT = new THREE.MeshLambertMaterial({ map: thatchT, vertexColors: true });
  const MV = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

  // ---------- Mycenaean oared galleys ----------
  function shipGeo(sailing) {
    const g = new Geo(); const Ln = 22, NS = 9; const HULL = [0.035, 0.03, 0.028], RED = [0.45, 0.07, 0.04], DECK = [0.2, 0.13, 0.08];
    const ring = (s) => { const z = (s - 0.5) * Ln, e = Math.abs(2 * s - 1); const b = 1.75 * Math.pow(Math.sin(Math.PI * Math.min(0.97, Math.max(0.03, s))), 0.55); const gy = 1.45 + 0.9 * Math.pow(e, 2.2), ky = 1.25 * Math.pow(e, 3.2), by = ky + 0.3 * (gy - ky);
      return [[-b, gy, z], [-b * 0.74, by, z], [0, ky, z], [b * 0.74, by, z], [b, gy, z]]; };
    for (let i = 0; i < NS - 1; i++) { const A = ring(i / (NS - 1)), B = ring((i + 1) / (NS - 1)); for (let k = 0; k < 4; k++) { const top = (k === 0 || k === 3); const col = top ? (i >= NS - 3 ? RED : [0.09, 0.05, 0.04]) : HULL; if (k < 2) g.quad(A[k], B[k], B[k + 1], A[k + 1], 1, col); else g.quad(B[k], A[k], A[k + 1], B[k + 1], 1, col); } }
    for (let i = 1; i < NS - 1; i++) { const A = ring((i - 0.15) / (NS - 1)), B = ring((i + 0.15) / (NS - 1)); const y = 1.2; g.quad([A[0][0] * 0.95, y, A[0][2]], [A[4][0] * 0.95, y, A[4][2]], [B[4][0] * 0.95, y, B[4][2]], [B[0][0] * 0.95, y, B[0][2]], 1, DECK); }
    g.box(0, Ln / 2 - 0.1, 0.16, 0.16, 0, 1.2, 4.3, 1, HULL); g.box(0, Ln / 2 + 0.25, 0.1, 0.42, 0, 3.95, 4.3, 1, RED);          // straight stem with bird-head finial
    g.box(0, -Ln / 2 + 0.1, 0.15, 0.16, 0, 1.2, 3.6, 1, HULL); g.box(0, -Ln / 2 + 0.55, 0.12, 0.5, 0, 3.4, 3.7, 1, HULL);        // incurving sternpost
    g.quad([1.5, 2.2, -Ln / 2 + 2.2], [1.72, 2.2, -Ln / 2 + 2.6], [1.95, -0.4, -Ln / 2 + 1.0], [1.73, -0.4, -Ln / 2 + 0.6], 1, DECK); // steering oar
    if (sailing) { g.box(0, 0.8, 0.13, 0.13, 0, 1.0, 9.2, 1, DECK); g.box(0, 0.95, 3.6, 0.09, 0, 8.3, 8.5, 1, DECK);
      const SAIL = [0.78, 0.7, 0.52]; const sp = (u, v) => [u * 3.5, 8.3 - v * 5.6, 1.0 + 1.3 * Math.sin(Math.PI * (u + 1) / 2) * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.1))];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const u0 = -1 + i * 2 / 3, u1 = u0 + 2 / 3, v0 = j / 3, v1 = v0 + 1 / 3; g.quad(sp(u0, v1), sp(u1, v1), sp(u1, v0), sp(u0, v0), 1, j === 1 ? [0.7, 0.3, 0.22] : SAIL); }
      for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const z = -6.4 + i * 1.6; g.quad([s * 1.6, 1.5, z], [s * 1.6, 1.5, z + 0.14], [s * 4.9, 0.0, z - 0.9], [s * 4.9, 0.0, z - 1.04], 1, DECK); } }
    else { for (const s of [-1, 1]) for (const z of [-4, 3.5]) g.quad([s * 1.55, 1.15, z], [s * 1.55, 1.15, z + 0.22], [s * 2.5, -0.5, z + 0.22], [s * 2.5, -0.5, z], 1, DECK); }  // props
    return g.geometry();
  }
  const a = W.camp.a, b = W.camp.b; const ab = [b[0] - a[0], b[1] - a[1]]; const abL = Math.hypot(ab[0], ab[1]); const ad = [ab[0] / abL, ab[1] / abL];
  let sea = [-ad[1], ad[0]]; { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (H(m[0] + sea[0] * 120, m[1] + sea[1] * 120) > H(m[0] - sea[0] * 120, m[1] - sea[1] * 120)) sea = [-sea[0], -sea[1]]; }
  out.camp = { a, b, dir: ad, sea, len: abL };
  const shore = (f) => { let x = a[0] + ab[0] * f - sea[0] * 150, z = a[1] + ab[1] * f - sea[1] * 150; for (let k = 0; k < 400; k++) { if (H(x, z) < 0.42) break; x += sea[0] * 1.5; z += sea[1] * 1.5; } return [x, z]; };
  out.shore = shore;
  const NSH = 58; const shipM = []; const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), s4 = new THREE.Vector3(1, 1, 1);
  out.shipSlots = [];
  for (let i = 0; i < NSH; i++) { const row = i % 2, f = (Math.floor(i / 2) + 0.5 + row * 0.5) / (NSH / 2 + 0.5); const s = shore(f); const back = 6.5 + row * 27 + R() * 2; const x = s[0] - sea[0] * back, z = s[1] - sea[1] * back; const yaw = Math.atan2(sea[0], sea[1]) + (R() - 0.5) * 0.14;
    e4.set(0, yaw, (R() - 0.5) * 0.28, 'YXZ'); q4.setFromEuler(e4); const sc = 0.88 + R() * 0.22; s4.set(sc, sc, sc); v4.set(x, H(x, z) - 0.3, z); m4.compose(v4, q4, s4); shipM.push(m4.clone()); out.shipSlots.push({ x, z, yaw, sx: s[0], sz: s[1] }); }
  const beached = new THREE.Mesh(mergeInst(shipGeo(false), shipM, null), MV); beached.castShadow = true; beached.matrixAutoUpdate = false; scene.add(beached); out.beached = beached;
  const NSAIL = 44; const sailing = new THREE.InstancedMesh(shipGeo(true), MV, NSAIL); sailing.frustumCulled = false; sailing.visible = false; sailing.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(sailing); out.sailing = sailing; out.NSAIL = NSAIL;
  out.setShip = (i, x, z, yaw, roll = 0, y = -0.35) => { e4.set(0, yaw, roll, 'YXZ'); q4.setFromEuler(e4); s4.set(1, 1, 1); v4.set(x, y, z); m4.compose(v4, q4, s4); sailing.setMatrixAt(i, m4); };

  // ---------- camp: huts (klisiai), palisade ----------
  { const g = new Geo(); g.box(0, 0, 0.5, 0.5, 0, 0, 0.55, 0.3, [0.8, 0.74, 0.6], { top: false });
    g.quad([-0.56, 0.5, 0.56], [0.56, 0.5, 0.56], [0.56, 1.0, 0], [-0.56, 1.0, 0], 0.3, [0.74, 0.66, 0.46]); g.quad([0.56, 0.5, -0.56], [-0.56, 0.5, -0.56], [-0.56, 1.0, 0], [0.56, 1.0, 0], 0.3, [0.74, 0.66, 0.46]);
    g.quad([0.5, 0.55, 0.5], [0.5, 0.55, -0.5], [0.5, 1.0, 0], [0.5, 1.0, 0], 0.3, [0.7, 0.64, 0.5]); g.quad([-0.5, 0.55, -0.5], [-0.5, 0.55, 0.5], [-0.5, 1.0, 0], [-0.5, 1.0, 0], 0.3, [0.7, 0.64, 0.5]);
    g.quad([0.502, 0.02, -0.12], [0.502, 0.02, 0.12], [0.502, 0.44, 0.12], [0.502, 0.44, -0.12], 1, [0.06, 0.05, 0.04]);
    const N = 150; const hutM = [], hutC = [], hutB = []; out.hutPos = []; let k = 0, tries = 0;
    while (k < N && tries++ < 5000) { const f = 0.03 + R() * 0.94, back = 64 + R() * 120; const s = shore(f); const x = s[0] - sea[0] * back, z = s[1] - sea[1] * back; if (distToPolyline(W.roads.camp, x, z)[0] < 9) continue; if (out.hutPos.some(p => Math.hypot(p[0] - x, p[1] - z) < 9.5)) continue;
      const big = k < 4; e4.set(0, Math.atan2(sea[0], sea[1]) + (R() - 0.5) * 0.5 + (R() < 0.5 ? 0 : Math.PI / 2), 0); q4.setFromEuler(e4); s4.set(big ? 9 : 5 + R() * 2, big ? 5.2 : 3.2 + R() * 0.8, big ? 7 : 4 + R() * 1.4); v4.set(x, H(x, z) - 0.15, z); m4.compose(v4, q4, s4); hutM.push(m4.clone()); hutC.push([1, 1, 1]); const bv = 0.16 + ((k * 13) % 7) * 0.03; hutB.push([bv, bv * 0.95, bv * 0.9]); out.hutPos.push([x, z]); k++; }
    const hgeo = g.geometry(); const huts = new THREE.Mesh(mergeInst(hgeo, hutM, hutC), MT), hutsBurnt = new THREE.Mesh(mergeInst(hgeo, hutM, hutB), MT); for (const hm of [huts, hutsBurnt]) { hm.castShadow = true; hm.receiveShadow = true; hm.matrixAutoUpdate = false; scene.add(hm); } hutsBurnt.visible = false; out.huts = huts; out.hutsBurnt = hutsBurnt;
    for (let i = 0; i < 14; i++) { const f = (i + 0.5) / 14, s = shore(f); const back = 46 + (i % 3) * 38; const x = s[0] - sea[0] * back, z = s[1] - sea[1] * back; out.fires.push({ x, y: H(x, z) + 0.2, z, kind: 'camp' }); }
    // palisade and ditch of the Achaean camp (Iliad 7) on the landward side
    const pg = new Geo(); const line = []; const BACK = 215; for (let i = 0; i <= 40; i++) { const f = -0.04 + i / 40 * 1.08; const s = shore(Math.min(1, Math.max(0, f))); const ex = (f < 0 ? f : (f > 1 ? f - 1 : 0)) * abL; line.push([s[0] - sea[0] * BACK + ad[0] * ex, s[1] - sea[1] * BACK + ad[1] * ex]); }
    const e0 = shore(0), e1 = shore(1); const full = [[e0[0] - ad[0] * 30 - sea[0] * 20, e0[1] - ad[1] * 30 - sea[1] * 20], ...line, [e1[0] + ad[0] * 30 - sea[0] * 20, e1[1] + ad[1] * 30 - sea[1] * 20]]; out.palisade = full;
    for (let i = 0; i < full.length - 1; i++) { const p = full[i], q = full[i + 1]; const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2; if (distToPolyline(W.roads.camp, mx, mz)[0] < 8) continue; const y0 = H(p[0], p[1]) - 0.4, y1 = H(q[0], q[1]) - 0.4; const hh = 3.0; const ln = Math.hypot(q[0] - p[0], q[1] - p[1]);
      for (const flip of [0, 1]) { const A = flip ? q : p, B = flip ? p : q, ya = flip ? y1 : y0, yb = flip ? y0 : y1; pg.quad([A[0], ya, A[1]], [B[0], yb, B[1]], [B[0], yb + hh, B[1]], [A[0], ya + hh, A[1]], 1, [0.62, 0.52, 0.4]); const u = pg.uv, o = u.length - 8; u[o] = 0; u[o + 1] = 0; u[o + 2] = 0; u[o + 3] = ln / 2.2; u[o + 4] = hh / 2.4; u[o + 5] = ln / 2.2; u[o + 6] = hh / 2.4; u[o + 7] = 0; } }
    const pm = pg.mesh(MW, true); scene.add(pm); out.palisadeMesh = pm; }

  // ---------- the wooden horse ----------
  { const g = new Geo(), gd = new Geo(); let seed = 1; const vr = () => { seed = (seed * 16807) % 2147483647; return 0.84 + 0.2 * (seed / 2147483647); }; const pc = () => { const v = vr(); return [v, v * 0.97, v * 0.92]; };
    g.box(0, 0, 1.6, 3.7, 0, 1.0, 1.35, 2.2, [0.8, 0.76, 0.7], { dark: 0.8 });
    const body = [[5.62, -3.15, 0.3, 0.4], [5.55, -2.75, 1.0, 1.1], [5.5, -1.8, 1.4, 1.45], [5.4, -0.3, 1.5, 1.5], [5.5, 1.2, 1.42, 1.5], [5.75, 2.2, 1.1, 1.35], [6.0, 2.75, 0.5, 0.8]];
    loftYZ(g, body, 12, pc, 2.4);
    loftYZ(g, [[6.2, 1.9, 0.82, 1.15], [7.3, 2.6, 0.62, 0.85], [8.3, 3.1, 0.5, 0.68], [8.95, 3.5, 0.45, 0.55]], 10, pc, 2.4);
    loftYZ(g, [[9.02, 3.5, 0.44, 0.5], [8.72, 4.1, 0.42, 0.48], [8.3, 4.62, 0.33, 0.36], [8.0, 5.0, 0.26, 0.27]], 10, pc, 2.4, true);
    for (const sx of [-1, 1]) { for (const sz of [-1, 1]) { const z0 = sz * 2.15, z1 = sz * 1.85; loftYZ(g, [[1.35, z0, 0.36, 0.36], [1.9, z0, 0.24, 0.24], [2.9, z0 + sz * 0.1, 0.3, 0.3], [4.5, z1, 0.42, 0.44]], 6, pc, 2.4, false, sx * 0.95); }
      gd.addGeometry(new THREE.ConeGeometry(0.13, 0.5, 5), new THREE.Matrix4().makeTranslation(sx * 0.22, 9.35, 3.45), [0.75, 0.7, 0.62]);
      gd.quad([sx * 0.445, 8.52, 4.0], [sx * 0.445, 8.52, 4.22], [sx * 0.445, 8.72, 4.22], [sx * 0.445, 8.72, 4.0], 1, [1.6, 1.1, 0.3]); gd.quad([sx * 0.445, 8.52, 4.22], [sx * 0.445, 8.52, 4.0], [sx * 0.445, 8.72, 4.0], [sx * 0.445, 8.72, 4.22], 1, [1.6, 1.1, 0.3]); }
    for (let i = 0; i < 9; i++) { const t = i / 8; gd.box(0, 2.0 + t * 1.6, 0.07, 0.17, 0, 7.0 + t * 2.3, 7.75 + t * 2.2, 1, [0.32, 0.22, 0.15]); }                    // mane of slats
    loftYZ(gd, [[5.95, -3.1, 0.16, 0.16], [5.6, -3.6, 0.2, 0.2], [4.2, -3.75, 0.17, 0.17], [3.3, -3.6, 0.04, 0.04]], 6, () => [0.3, 0.2, 0.14], 1);            // tail
    for (const z of [-2.2, -0.3, 1.5]) { const r = z === -0.3 ? 1.54 : 1.47; loftYZ(gd, [[5.45, z - 0.09, r, r + 0.02], [5.45, z + 0.09, r, r + 0.02]], 12, () => [0.9, 0.75, 0.5], 1); } // rope bands
    const horse = new THREE.Group(); const hm = g.mesh(MP), hd = gd.mesh(MW); hm.matrixAutoUpdate = hd.matrixAutoUpdate = true; horse.add(hm, hd);
    const wheels = []; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const wg = new THREE.CylinderGeometry(0.9, 0.9, 0.34, 14); wg.rotateZ(Math.PI / 2); const cols = new Float32Array(wg.attributes.position.count * 3).fill(0.8); wg.setAttribute('color', new THREE.BufferAttribute(cols, 3)); const w = new THREE.Mesh(wg, MP); w.position.set(sx * 1.8, 0.9, sz * 2.6); w.castShadow = true; horse.add(w); wheels.push(w); }
    const hatch = new THREE.Group(); hatch.position.set(0, 3.96, 0.5); const hg = new THREE.BoxGeometry(1.3, 0.09, 1.5); hg.translate(0, 0, -0.75); hg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(hg.attributes.position.count * 3).fill(0.7), 3)); hatch.add(new THREE.Mesh(hg, MP)); horse.add(hatch);
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.9, 5), new THREE.MeshLambertMaterial({ color: 0xb09868 })); rope.position.set(0, 2.0, -0.2); rope.visible = false; horse.add(rope);
    horse.traverse(o => { if (o.isMesh) { o.castShadow = true; } }); scene.add(horse); out.horse = { group: horse, wheels, hatch, rope, setHatch(k) { hatch.rotation.x = -k * 1.35; rope.visible = k > 0.4; } }; }

  // ---------- trees ----------
  { const g = new Geo(); const trunk = new THREE.CylinderGeometry(0.1, 0.16, 1, 3, 1, true); trunk.translate(0, 0.5, 0); g.addGeometry(trunk, new THREE.Matrix4(), [0.3, 0.22, 0.15]);
    const ico = new THREE.IcosahedronGeometry(0.72, 0); ico.computeVertexNormals(); const P = ico.attributes.position; const k0 = g.count; g.addGeometry(ico, new THREE.Matrix4().makeTranslation(0, 1.25, 0).multiply(new THREE.Matrix4().makeScale(1, 0.8, 1)), [1, 1, 1]);
    for (let i = 0; i < P.count; i++) { const y = P.getY(i); const v = 0.55 + 0.45 * (y + 0.72) / 1.44; g.c[(k0 + i) * 3] = v; g.c[(k0 + i) * 3 + 1] = v; g.c[(k0 + i) * 3 + 2] = v; }
    const geo = g.geometry(); const mat = new THREE.MeshLambertMaterial({ vertexColors: true }); const list = [];
    const add = (x, z, s, kind) => { if (x < -2350 || x > 1150 || z < -1950 || z > 1550) return; const h = H(x, z); if (h < 0.8) return; list.push([x, h, z, s, kind]); };
    for (const key of ['scamander', 'simois']) { const pl = W.rivers[key]; for (let i = 2; i < pl.length - 1; i += 2) for (const sd of [-1, 1]) { if (R() < 0.45) continue; const tx = pl[i + 1][0] - pl[i][0], tz = pl[i + 1][1] - pl[i][1], l = Math.hypot(tx, tz); const off = (key === 'scamander' ? 30 : 17) + R() * 22; add(pl[i][0] - tz / l * off * sd + (R() - 0.5) * 8, pl[i][1] + tx / l * off * sd + (R() - 0.5) * 8, 4 + R() * 4, 2); } }
    const townPoly = W.wall.concat([[40, -60], [-80, -20]]);
    for (let i = 0; i < 2600 && list.length < 330; i++) { const x = -2300 + R() * 3400, z = -1900 + R() * 3400; const h = env.gridH(x, z); if (h < 1.5) continue; const inTown = pointInPoly(townPoly, x, z); const onPlat = h > 16;
      if (inTown) { if (R() > 0.12 || Math.hypot(x / 100, z / 85) < 1.3) continue; if (city.houses.some(p => Math.hypot(p[0] - x, p[1] - z) < p[2] + 2)) continue; if (distToPolyline(W.roads.stW, x, z)[0] < 7 || distToPolyline(W.roads.stS, x, z)[0] < 7 || distToPolyline(W.roads.stE, x, z)[0] < 7) continue; add(x, z, 3.5 + R() * 2.5, 0); continue; }
      if (distToPolyline(W.wall, x, z)[0] < 60) continue; const dCamp = distToPolyline([W.camp.a, W.camp.b], x, z)[0]; if (dCamp < 300) continue;
      const battle = Math.hypot(x + 420, z + 180) < 520 || distToPolyline(W.roads.camp, x, z)[0] < 150; if (battle && R() > 0.04) continue;
      if (onPlat) { if (R() < 0.55) add(x, z, 4.5 + R() * 4.5, R() < 0.5 ? 1 : 0); } else if (R() < 0.22) add(x, z, 3 + R() * 3.5, R() < 0.6 ? 2 : 1); }
    add(W.gates.west.p[0] + W.gates.west.n[0] * 30 - W.gates.west.n[1] * 26, W.gates.west.p[1] + W.gates.west.n[1] * 30 + W.gates.west.n[0] * 26, 10, 1); // the oak by the gate (Iliad)
    const fig = [-128, -52]; add(fig[0], fig[1], 5.5, 0); out.figTree = fig; out.oak = [list[list.length - 2][0], list[list.length - 2][2]];
    const cols = [[0.36, 0.42, 0.26], [0.2, 0.33, 0.13], [0.34, 0.45, 0.2]];
    const NG = 4; for (let gI = 0; gI < NG; gI++) { const sub = list.filter((t) => ((t[0] > -500 ? 1 : 0) + (t[2] > 200 ? 2 : 0)) === gI); if (!sub.length) continue; const tm = [], tc = [];
      sub.forEach((t, i) => { e4.set(0, R() * 6.28, 0); q4.setFromEuler(e4); const s = t[3]; s4.set(s * (0.85 + R() * 0.4), s * (0.8 + R() * 0.3), s * (0.85 + R() * 0.4)); v4.set(t[0], t[1] - 0.2, t[2]); m4.compose(v4, q4, s4); tm.push(m4.clone()); const c = cols[t[4]]; const v = 0.8 + R() * 0.4; tc.push([c[0] * v, c[1] * v, c[2] * v]); });
      const im = new THREE.Mesh(mergeInst(geo, tm, tc), mat); im.castShadow = true; im.matrixAutoUpdate = false; scene.add(im); } out.trees = list.length; }
  return out;
}

// ---------- particles: fire, smoke, dust (one draw call, premultiplied blending) ----------
export class Fx {
  constructor(scene, max = 520) {
    this.max = max; this.n = 0; this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max); this.life = new Float32Array(max); this.age = new Float32Array(max); this.kind = new Uint8Array(max); this.s0 = new Float32Array(max);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uScale: { value: 500 }, uLight: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: `attribute vec4 aCol; attribute float aSize; uniform float uScale; varying vec4 vCol; void main(){ vCol = aCol; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(150.0, aSize * uScale / max(1.0, -mv.z)); }`,
      fragmentShader: `uniform vec3 uLight; varying vec4 vCol; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.15, r); float add = step(1.5, vCol.a); float al = (vCol.a - add * 2.0) * a; vec3 c = mix(vCol.rgb * uLight, vCol.rgb, add); gl_FragColor = vec4(c * al, al * (1.0 - add)); 
        #include <colorspace_fragment>
      }` });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 5; scene.add(this.points); this.emitters = []; this.geo = g;
  }
  spawn(kind, x, y, z, vx, vy, vz, size, life) { let i = this.n; if (i >= this.max) { i = (Math.random() * this.max) | 0; } else this.n++; this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz; this.s0[i] = size; this.life[i] = life; this.age[i] = 0; this.kind[i] = kind; }
  // kinds: 0 flame, 1 smoke, 2 dust, 3 ember glow
  update(dt, cam) {
    const r = Math.random; for (const e of this.emitters) { if (!e.on) continue; const d = Math.hypot(e.x - cam.x, e.z - cam.z); if (d > 2600) continue; e.acc = (e.acc || 0) + dt; const k = e.kind;
      if (k === 'dust' && d > 420) continue; const per = k === 'camp' ? 0.22 : (k === 'house' ? 0.11 : (k === 'smolder' ? 0.6 : (k === 'dust' ? 0.7 : 0.12))); const far = d > 900 ? 2.5 : 1;
      while (e.acc > per * far) { e.acc -= per * far; const s = e.s || 1;
        if (k === 'camp') { this.spawn(0, e.x + (r() - 0.5) * 0.5, e.y + 0.3, e.z + (r() - 0.5) * 0.5, (r() - 0.5) * 0.4, 1.6 + r(), (r() - 0.5) * 0.4, 1.5 + r(), 0.7 + r() * 0.4); if (r() < 0.25) this.spawn(1, e.x, e.y + 1.5, e.z, 0.6 + r() * 0.5, 1.3 + r(), 0.3, 2.5, 5 + r() * 2); }
        else if (k === 'house' || k === 'beacon') { this.spawn(0, e.x + (r() - 0.5) * 5 * s, e.y + r() * 2, e.z + (r() - 0.5) * 5 * s, (r() - 0.5) * 1.5, 3.5 + r() * 3, (r() - 0.5) * 1.5, (4 + r() * 4) * s, 0.9 + r() * 0.7); if (r() < 0.3) this.spawn(1, e.x + (r() - 0.5) * 4, e.y + 5, e.z + (r() - 0.5) * 4, 1.8 + r(), 4 + r() * 2.5, 0.8 + r() * 0.6, 9 * s, 9 + r() * 5); if (r() < 0.07) this.spawn(3, e.x, e.y + 3, e.z, 0, 0.4, 0, 40 * s, 2.4); }
        else if (k === 'smolder') { this.spawn(1, e.x + (r() - 0.5) * 3, e.y + 1, e.z + (r() - 0.5) * 3, 1.2 + r() * 0.8, 2.2 + r() * 1.5, 0.6, 6, 10 + r() * 5); }
        else if (k === 'dust') { this.spawn(2, e.x + (r() - 0.5) * (e.r || 20), e.y + 0.4, e.z + (r() - 0.5) * (e.r || 20), 0.8 + r(), 0.35 + r() * 0.4, 0.3, 4 + r() * 3, 3.5 + r() * 2); } } }
    const n = this.n; let w = 0; for (let i = 0; i < n; i++) { const a = this.age[i] + dt; if (a >= this.life[i]) continue; if (w !== i) { for (let k = 0; k < 3; k++) { this.pos[w * 3 + k] = this.pos[i * 3 + k]; this.vel[w * 3 + k] = this.vel[i * 3 + k]; } this.s0[w] = this.s0[i]; this.life[w] = this.life[i]; this.kind[w] = this.kind[i]; }
      this.age[w] = a; const t = a / this.life[w]; const kd = this.kind[w]; this.pos[w * 3] += this.vel[w * 3] * dt; this.pos[w * 3 + 1] += this.vel[w * 3 + 1] * dt; this.pos[w * 3 + 2] += this.vel[w * 3 + 2] * dt; const c = w * 4;
      if (kd === 0) { this.col[c] = 1.9; this.col[c + 1] = 0.95 - 0.6 * t; this.col[c + 2] = 0.25 * (1 - t); this.col[c + 3] = 2 + 0.85 * (1 - t) * Math.min(1, t * 8); this.size[w] = this.s0[w] * (1 - 0.5 * t); }
      else if (kd === 1) { const g = 0.16 + 0.2 * t; this.col[c] = g; this.col[c + 1] = g * 0.96; this.col[c + 2] = g * 0.92; this.col[c + 3] = 0.5 * Math.min(1, t * 6) * (1 - t); this.size[w] = this.s0[w] * (0.6 + 2.2 * t); }
      else if (kd === 3) { this.col[c] = 1.0; this.col[c + 1] = 0.42; this.col[c + 2] = 0.1; this.col[c + 3] = 2 + 0.13 * Math.sin(Math.PI * t); this.size[w] = this.s0[w]; }
      else { this.col[c] = 0.55; this.col[c + 1] = 0.5; this.col[c + 2] = 0.4; this.col[c + 3] = 0.085 * Math.min(1, t * 5) * (1 - t); this.size[w] = this.s0[w] * (0.7 + 1.3 * t); }
      w++; }
    this.n = w; this.geo.setDrawRange(0, w); this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aCol.needsUpdate = true; this.geo.attributes.aSize.needsUpdate = true;
  }
}
