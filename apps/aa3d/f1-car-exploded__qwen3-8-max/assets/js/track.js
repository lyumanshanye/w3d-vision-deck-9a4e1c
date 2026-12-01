// ---------------------------------------------------------------------------
// Circuit: a stylised permanent GP circuit (fictional "Circuit de Rivazza"),
// built from a closed spline.  Includes a solved lap-speed profile with
// braking zones, traction-limited acceleration zones and active-aero zones.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { canvasTexture, lerp, clamp, mergeGeometries } from './util.js';

const PTS = [
  [0, 0], [250, 0], [470, 0], [560, 36], [586, 120], [540, 200], [462, 226],
  [392, 208], [330, 246], [282, 340], [330, 430], [452, 470], [560, 452],
  [640, 520], [622, 626], [520, 676], [420, 660], [352, 606], [300, 660],
  [322, 730], [240, 762], [140, 720], [96, 620], [120, 520], [70, 430],
  [110, 340], [30, 260], [-40, 190], [-96, 90], [-60, 10], [-14, 4],
];

export const TRACK_WIDTH = 13.5;

export function buildTrack(texLoader) {
  const curve = new THREE.CatmullRomCurve3(
    PTS.map((p, i) => new THREE.Vector3(p[0], elev(i), p[1])), true, 'catmullrom', 0.5);
  const N = 1500;
  const S = [];  // samples
  const L = curve.getLength();
  const frames = curve.computeFrenetFrames(N, true);
  for (let i = 0; i < N; i++) {
    const t = i / N;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    S.push({ s: t * L, p, tan, heading: Math.atan2(tan.x, tan.z), kappa: 0, kappaS: 0 });
  }
  // curvature from heading differences
  for (let i = 0; i < N; i++) {
    const a = S[(i - 1 + N) % N], b = S[(i + 1) % N];
    let dh = b.heading - a.heading;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    S[i].kappaS = dh / (b.s - a.s > 0 ? (b.s - a.s) : (b.s + L - a.s));
    S[i].kappa = Math.abs(S[i].kappaS);
  }
  // smooth curvature
  for (let pass = 0; pass < 3; pass++) {
    const k = S.map(x => x.kappa), ks = S.map(x => x.kappaS);
    for (let i = 0; i < N; i++) {
      S[i].kappa = (k[(i - 2 + N) % N] + k[(i - 1 + N) % N] * 2 + k[i] * 3 + k[(i + 1) % N] * 2 + k[(i + 2) % N]) / 9;
      S[i].kappaS = (ks[(i - 2 + N) % N] + ks[(i - 1 + N) % N] * 2 + ks[i] * 3 + ks[(i + 1) % N] * 2 + ks[(i + 2) % N]) / 9;
    }
  }

  // ------------------------------------------------------------- road ribbon
  const grp = new THREE.Group();
  const roadGeo = ribbon(S, N, TRACK_WIDTH, 0.0);
  const asphaltMaps = texLoader;
  const roadMat = new THREE.MeshLambertMaterial({
    map: asphaltMaps.color || null, color: asphaltMaps.color ? 0xa8adb2 : 0x55595e,
  });
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.receiveShadow = true;
  grp.add(road);

  // white edge lines
  for (const sgn of [1, -1]) {
    const line = ribbon(S, N, 0.35, sgn * (TRACK_WIDTH / 2 - 0.25), 0.012);
    grp.add(new THREE.Mesh(line, new THREE.MeshLambertMaterial({ color: 0xdfe3e6 })));
  }
  // start/finish line
  const sf = ribbon(S.slice(0, 3).concat([]), 3, TRACK_WIDTH, 0, 0.014, 0, 3);
  const checker = canvasTexture(128, (ctx, s) => {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#111' : '#eee';
      ctx.fillRect(i * s / 8, j * s / 2, s / 8, s / 2);
    }
  });
  grp.add(new THREE.Mesh(sf, new THREE.MeshLambertMaterial({ map: checker })));

  return { curve, S, N, L, group: grp };
}

function elev(i) {
  return 1.6 * Math.sin(i * 0.35) + 1.1 * Math.sin(i * 0.13 + 1.7) + 0.6 * Math.sin(i * 0.71);
}

/** Ribbon geometry along the sampled centreline. width across, offset sideways. */
export function ribbon(S, N, width, offset = 0, y = 0.0, i0 = 0, i1 = N) {
  const pos = [], uv = [], idx = [];
  for (let i = i0; i < i1; i++) {
    const s = S[i % N];
    const nx = -s.tan.z, nz = s.tan.x;   // left normal in XZ
    const len = Math.hypot(nx, nz) || 1;
    const lx = nx / len, lz = nz / len;
    const c = offset;
    for (const w of [-width / 2 + c, width / 2 + c]) {
      pos.push(s.p.x + lx * w, s.p.y + y, s.p.z + lz * w);
    }
    uv.push(0, i / N * 200, 1, i / N * 200);
  }
  for (let i = i0; i < i1 - 1; i++) {
    const a = (i - i0) * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------
// Lap speed profile + zones (physics point-mass model, documented in sim.js)
// ---------------------------------------------------------------------------
export function solveLap(S, N, L, car) {
  const g = 9.81;
  const vMaxCorner = new Float64Array(N);
  const vProf = new Float64Array(N);
  const ds = L / N;
  for (let i = 0; i < N; i++) {
    const k = Math.max(S[i].kappa, 1e-5);
    let v = 40;
    for (let it = 0; it < 6; it++) v = Math.sqrt(car.aLatMax(v) / k);
    vMaxCorner[i] = Math.min(v, car.vCap);
  }
  vProf.set(vMaxCorner);
  // braking (backward) pass
  for (let i = N - 1; i >= 0; i--) {
    const nxt = vProf[(i + 1) % N];
    const aB = car.aBrake(vProf[i]);
    vProf[i] = Math.min(vProf[i], Math.sqrt(nxt * nxt + 2 * aB * ds));
  }
  // traction (forward) passes
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < N; i++) {
      const prv = vProf[(i - 1 + N) % N];
      const aA = car.aAccel(prv);
      vProf[i] = Math.min(vProf[i], Math.sqrt(prv * prv + 2 * aA * ds));
    }
  // derive driver inputs + gears
  const thr = new Float64Array(N), brk = new Float64Array(N), gear = new Int8Array(N);
  for (let i = 0; i < N; i++) {
    const v = vProf[i], v2 = vProf[(i + 1) % N];
    const a = (v2 * v2 - v * v) / (2 * ds);
    if (a >= 0) { thr[i] = clamp(a / car.aAccel(v), 0, 1); brk[i] = 0; }
    else { brk[i] = clamp(-a / car.aBrake(v), 0, 1); thr[i] = brk[i] > 0.05 ? 0 : 0.06; }
    gear[i] = car.gearForSpeed(v);
  }
  // zones: braking (brk>0.25 sustained), straights (kappa small & v high)
  const brakeZones = [], xZones = [];
  let cur = null;
  for (let i = 0; i < N * 2; i++) {
    const j = i % N;
    const on = brk[j] > 0.12;
    if (on && !cur) cur = { a: S[j].s, b: S[j].s };
    else if (on && cur) cur.b = S[j].s;
    else if (!on && cur) { if (cur.b - cur.a > 18) brakeZones.push([cur.a, cur.b]); cur = null; }
  }
  if (cur && cur.b - cur.a > 18) brakeZones.push([cur.a, cur.b]);
  cur = null;
  for (let i = 0; i < N * 2; i++) {
    const j = i % N;
    const on = S[j].kappa < 0.0016 && vProf[j] > 55;
    if (on && !cur) cur = { a: S[j].s, b: S[j].s };
    else if (on && cur) cur.b = S[j].s;
    else if (!on && cur) { if (cur.b - cur.a > 90) xZones.push([cur.a, cur.b]); cur = null; }
  }
  if (cur && cur.b - cur.a > 90) xZones.push([cur.a, cur.b]);
  return { vProf, thr, brk, gear, brakeZones, xZones, ds };
}

/** Scenery: kerbs, barriers, gantry, pits, grandstands. */
export function buildScenery(track, brakeZones, xZones) {
  const grp = new THREE.Group();
  const { S, N, L } = track;
  const kerbTex = canvasTexture(64, (ctx, s) => {
    for (let i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? '#c8202a' : '#e8e8e8'; ctx.fillRect(0, i * s / 4, s, s / 4); }
  });
  kerbTex.repeat.set(1, 22);
  const kerbMat = new THREE.MeshLambertMaterial({ map: kerbTex });
  // kerbs where curvature is high
  let inKerb = false, start = 0;
  const spans = [];
  for (let i = 0; i < N * 2; i++) {
    const j = i % N;
    const on = S[j].kappa > 0.004;
    if (on && !inKerb) { inKerb = true; start = j; }
    else if (!on && inKerb) { inKerb = false; if ((j - start + N) % N > 12) spans.push([start, j]); }
  }
  const kerbGeos = [];
  for (const [a, b] of spans) {
    const n = (b - a + N) % N;
    for (const sgn of [1, -1]) {
      const sub = [];
      for (let i = 0; i <= n; i++) sub.push(S[(a + i) % N]);
      kerbGeos.push(ribbon(sub, n + 1, 1.5, sgn * (TRACK_WIDTH / 2 + 0.7), 0.03, 0, n + 1));
    }
  }
  if (kerbGeos.length) grp.add(new THREE.Mesh(mergeGeometries(kerbGeos, false), kerbMat));
  // grass ground
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshLambertMaterial({ color: 0x33502b }));
  grass.rotation.x = -Math.PI / 2; grass.position.set(300, -0.12, 420);
  grass.receiveShadow = true;
  grp.add(grass);
  // outer barriers along high-curvature outer edge (merged into one mesh)
  const barMat = new THREE.MeshLambertMaterial({ color: 0xaeb4bb });
  const barGeos = [];
  const dummy = new THREE.Object3D();
  for (const [a, b] of spans) {
    const n = (b - a + N) % N;
    for (const sgn of [1, -1]) {
      const sub = [];
      for (let i = 0; i <= n; i += 2) sub.push(S[(a + i) % N]);
      for (let i = 0; i < sub.length - 1; i++) {
        const p0 = sub[i].p, p1 = sub[i + 1].p;
        const nx = -sub[i].tan.z, nz = sub[i].tan.x;
        const len = Math.hypot(nx, nz) || 1;
        const off = sgn * (TRACK_WIDTH / 2 + 6);
        const mx = (p0.x + p1.x) / 2 + nx / len * off, mz = (p0.z + p1.z) / 2 + nz / len * off;
        const d = p1.clone().sub(p0); const dl = d.length();
        const g = new THREE.BoxGeometry(1.1, 1.0, dl + 0.4);
        dummy.position.set(mx, (p0.y + p1.y) / 2 + 0.4, mz);
        dummy.rotation.set(0, Math.atan2(d.x, d.z), 0);
        dummy.updateMatrix();
        g.applyMatrix4(dummy.matrix);
        barGeos.push(g);
      }
    }
  }
  if (barGeos.length) grp.add(new THREE.Mesh(mergeGeometries(barGeos.map(g => g.toNonIndexed()), false), barMat));
  // pit building + gantry on the start straight
  const s0 = S[6];
  const pit = new THREE.Mesh(new THREE.BoxGeometry(18, 12, 170), new THREE.MeshLambertMaterial({ color: 0xc9cfd6 }));
  const nx = -s0.tan.z, nz = s0.tan.x;
  pit.position.set(s0.p.x - nx * 26, 5, s0.p.z - nz * 26);
  pit.rotation.y = Math.atan2(s0.tan.x, s0.tan.z);
  grp.add(pit);
  const gantry = new THREE.Group();
  for (const sgn of [1, -1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(1.2, 9, 1.2), barMat);
    leg.position.set(s0.p.x + nx * sgn * (TRACK_WIDTH / 2 + 1.5), 4.5, s0.p.z + nz * sgn * (TRACK_WIDTH / 2 + 1.5));
    gantry.add(leg);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(TRACK_WIDTH + 5, 2.2, 1.4), new THREE.MeshLambertMaterial({ color: 0x14181c }));
  beam.position.set(s0.p.x, 9.2, s0.p.z);
  beam.rotation.y = Math.atan2(s0.tan.x, s0.tan.z);
  gantry.add(beam);
  grp.add(gantry);
  // grandstands
  const standMat = new THREE.MeshLambertMaterial({ color: 0x39424c });
  for (const [i, off] of [[40, 22], [330, -24], [700, 26]]) {
    const s = S[i % N];
    const nx2 = -s.tan.z, nz2 = s.tan.x;
    const st = new THREE.Mesh(new THREE.BoxGeometry(14, 10, 90), standMat);
    st.position.set(s.p.x + nx2 * off, 4, s.p.z + nz2 * off);
    st.rotation.y = Math.atan2(s.tan.x, s.tan.z) + (off < 0 ? 0.28 : -0.28);
    grp.add(st);
  }
  // distance boards before heavy braking zones
  const boardMat = new THREE.MeshLambertMaterial({ color: 0xf3f3f3 });
  const boardGeos = [];
  for (const [a] of brakeZones) {
    for (const d of [150, 100, 50]) {
      const si = Math.round(((a - d + L) % L) / L * N) % N;
      const s = S[si];
      const nx3 = -s.tan.z, nz3 = s.tan.x;
      const g = new THREE.BoxGeometry(1.4, 1.6, 0.12);
      dummy.position.set(s.p.x + nx3 * (TRACK_WIDTH / 2 + 2.5), 0.9, s.p.z + nz3 * (TRACK_WIDTH / 2 + 2.5));
      dummy.rotation.set(0, Math.atan2(s.tan.x, s.tan.z), 0);
      dummy.updateMatrix();
      g.applyMatrix4(dummy.matrix);
      boardGeos.push(g);
    }
  }
  if (boardGeos.length) grp.add(new THREE.Mesh(mergeGeometries(boardGeos.map(g => g.toNonIndexed()), false), boardMat));
  return grp;
}
