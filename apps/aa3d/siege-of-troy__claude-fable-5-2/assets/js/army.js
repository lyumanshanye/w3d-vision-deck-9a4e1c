// Both armies: instanced, GPU-skinned soldiers and chariot teams; formations, wall posts, arrows and the six phases.
import * as THREE from 'three';
import { makeAnimTexture, patchSkinMaterial, geomFromBaked, SkinBatch } from './skin.js';
import { Path2, rng } from './geo.js';
import { cp } from './build.js';

const MAXS = 1500, MAXT = 40, MAXA = 220;
const TYPES = ['g_fig8', 'g_tower', 'g_round', 'g_hero', 'g_archer', 'g_driver', 't_spear', 't_archer', 't_noble', 't_civil'];
const TI = Object.fromEntries(TYPES.map((n, i) => [n, i]));
const PROF = { g_fig8: 1, g_tower: 1, g_round: 1, g_hero: 1, g_archer: 2, g_driver: 0, t_spear: 1, t_archer: 2, t_noble: 1, t_civil: 0 };
const ST = { FORM: 0, DEAD: 1, POST: 2, RIDE: 3, ACT: 4, WALK: 5, FREE: 6 };
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

export async function loadArmy(scene, env, city, props, fx) {
  const [meta, vb, ib, ab] = await Promise.all([fetch('./assets/data/units.json').then(r => r.json()), fetch('./assets/data/units.bin').then(r => r.arrayBuffer()), fetch('./assets/data/units_idx.bin').then(r => r.arrayBuffer()), fetch('./assets/data/anim.bin').then(r => r.arrayBuffer())]);
  const VB = new Float32Array(vb), IB = new Uint16Array(ib); const animTex = makeAnimTexture(new Float32Array(ab), meta.animW, meta.animH);
  const atlas = await new THREE.TextureLoader().loadAsync('./assets/data/atlas.png'); atlas.flipY = false; atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 1;
  const mat0 = patchSkinMaterial(new THREE.MeshLambertMaterial({ map: atlas, side: THREE.DoubleSide }), animTex);
  const mat1 = patchSkinMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), animTex);
  const CAP = [[14, 14, 14, 10, 12, 8, 14, 14, 10, 14], [80, 80, 70, 30, 50, 24, 90, 80, 40, 90], [330, 330, 240, 60, 120, 50, 420, 260, 80, 330]];
  const batches = TYPES.map((name, ti) => meta.meshes[name].map((me, lod) => { const b = new SkinBatch(geomFromBaked(VB, me.v0, me.vn, IB.subarray(me.i0, me.i0 + me.in)), lod === 0 ? mat0 : mat1, CAP[lod][ti]); scene.add(b.mesh); return b; }));
  const teamB = meta.meshes.team.map((me, lod) => { const b = new SkinBatch(geomFromBaked(VB, me.v0, me.vn, IB.subarray(me.i0, me.i0 + me.in)), lod === 0 ? mat0 : mat1, MAXT); scene.add(b.mesh); return b; });
  const CN = Object.keys(meta.clips); const CLIP = CN.map(k => meta.clips[k]); const C = Object.fromEntries(CN.map((k, i) => [k, i]));
  const cl = (prof, name) => { if (prof === 1) { const k = C['spear.' + name]; if (k !== undefined) return k; } return C['plain.' + name]; };
  const H = env.H, W = env.W; let R = rng(99);
  // ---- soldier storage ----
  const X = new Float32Array(MAXS), Y = new Float32Array(MAXS), Z = new Float32Array(MAXS), YAW = new Float32Array(MAXS), TX = new Float32Array(MAXS), TZ = new Float32Array(MAXS), SP = new Float32Array(MAXS), CT = new Float32Array(MAXS), TA = new Float32Array(MAXS), TINT = new Float32Array(MAXS), FY = new Float32Array(MAXS), PD = new Float32Array(MAXS), LX = new Float32Array(MAXS), LZ = new Float32Array(MAXS), SC = new Float32Array(MAXS);
  const TYPE = new Uint8Array(MAXS), SIDE = new Uint8Array(MAXS), PR = new Uint8Array(MAXS), CL = new Uint8Array(MAXS), STT = new Uint8Array(MAXS), RANK = new Uint8Array(MAXS), FLG = new Uint8Array(MAXS); const UN = new Int16Array(MAXS); const PATH = new Array(MAXS); const BASECL = new Uint8Array(MAXS);
  let NS = 0; let units = []; let teams = []; let tick = null; let phaseT = 0;
  const A = { n: 0, s: new Float32Array(MAXA * 3), e: new Float32Array(MAXA * 3), t: new Float32Array(MAXA), d: new Float32Array(MAXA), tg: new Int16Array(MAXA), h: new Float32Array(MAXA), on: new Uint8Array(MAXA) };
  const arrowGeo = new THREE.BoxGeometry(0.035, 0.035, 0.85); const arrows = new THREE.InstancedMesh(arrowGeo, new THREE.MeshBasicMaterial({ color: 0x2a1c10 }), MAXA); arrows.frustumCulled = false; arrows.instanceMatrix.setUsage(THREE.DynamicDrawUsage); arrows.count = 0; scene.add(arrows);
  const army = { horseInside: false, counts: { trojan: 0, greek: 0 }, hidden: 0, phase: 0, stats: { lod: [0, 0, 0] }, r0: 15, r1: 48, meta };

  function spawn(type, x, z, yaw, state = ST.FORM) { if (NS >= MAXS) return -1; const i = NS++; const ti = TI[type]; TYPE[i] = ti; SIDE[i] = type[0] === 'g' ? 0 : 1; PR[i] = PROF[type]; X[i] = TX[i] = x; Z[i] = TZ[i] = z; Y[i] = H(x, z); YAW[i] = FY[i] = yaw; STT[i] = state; SP[i] = 1.5; CT[i] = R() * 3; TA[i] = 1 + R() * 4; TINT[i] = 0.82 + R() * 0.26; SC[i] = 0.96 + R() * 0.07; UN[i] = -1; CL[i] = cl(PR[i], 'idle'); BASECL[i] = CL[i]; RANK[i] = 0; FLG[i] = 0; PATH[i] = null; return i; }
  function makeUnit(o) { // {types:[..], n, cols, sp, x, z, yaw}
    const u = { side: o.types[0][0] === 'g' ? 0 : 1, ids: [], cx: o.x, cz: o.z, yaw: o.yaw, cols: o.cols, sp: o.sp || 1.25, steps: [], si: 0, st: 0, mode: 'hold', speed: 0, path: null, pd: 0, cas: 4 + R() * 8, bow: PROF[o.types[0]] === 2, dust: null, idx: units.length };
    const isL = (t) => t === 'g_hero' || t === 't_noble'; const leaders = o.types.filter(isL); let rest = o.types.filter(t => !isL(t)); if (!rest.length) rest = leaders; const mid = Math.floor(Math.min(o.cols, o.n) / 2);
    for (let k = 0; k < o.n; k++) { const i = spawn((leaders.length && k === mid) ? leaders[0] : rest[k % rest.length], o.x, o.z, o.yaw); if (i < 0) break; UN[i] = u.idx; u.ids.push(i); }
    units.push(u); layout(u, o.cols); snap(u); return u; }
  function layout(u, cols) { u.cols = cols; const n = u.ids.length; for (let k = 0; k < n; k++) { const i = u.ids[k]; const r = Math.floor(k / cols), c = k % cols; const inRow = Math.min(cols, n - r * cols); LX[i] = (c - (inRow - 1) / 2) * u.sp + (R() - 0.5) * 0.3; LZ[i] = r * u.sp * 1.15 + (R() - 0.5) * 0.3; RANK[i] = Math.min(255, r); } u.depth = Math.ceil(n / cols) * u.sp * 1.15; }
  function targets(u) { const fx_ = Math.sin(u.yaw), fz = Math.cos(u.yaw); for (const i of u.ids) { TX[i] = u.cx + fz * LX[i] - fx_ * LZ[i]; TZ[i] = u.cz - fx_ * LX[i] - fz * LZ[i]; } }
  function snap(u) { targets(u); for (const i of u.ids) { if (STT[i] !== ST.FORM) continue; X[i] = TX[i]; Z[i] = TZ[i]; Y[i] = H(X[i], Z[i]); YAW[i] = u.yaw; } }
  function stepUnit(u, dt) {
    const s = u.steps[u.si]; if (!s) { u.mode = 'hold'; u.speed = 0; return; } u.st += dt;
    if (s.do === 'march') { if (u.path !== s.path) { u.path = s.path; u.pd = s.from || 0; if (s.cols) layout(u, s.cols); } u.mode = s.adv ? 'advance' : 'march'; u.speed = s.speed; u.pd += s.speed * dt; const p = s.path.at(u.pd); u.cx = p[0]; u.cz = p[1]; const ty = Math.atan2(p[2], p[3]); u.yaw += wrap(ty - u.yaw) * Math.min(1, dt * 1.5);
      if (u.pd >= s.path.len) { u.path = null; next(u); } }
    else if (s.do === 'fight' || s.do === 'hold') { u.mode = s.do; u.speed = 0; if (s.yaw !== undefined) u.yaw += wrap(s.yaw - u.yaw) * Math.min(1, dt * 2); if (s.cols && u.cols !== s.cols) layout(u, s.cols);
      if (s.do === 'fight' && !u.bow && army.combat && !army.ff) { u.cas -= dt; if (u.cas <= 0) { u.cas = 9 + R() * 14; const cand = u.ids.filter(i => STT[i] === ST.FORM && RANK[i] < 3); if (cand.length) kill(cand[(R() * cand.length) | 0]); } }
      if (s.dur !== undefined && u.st >= s.dur) next(u); }
    else if (s.do === 'call') { s.fn(u); next(u); }
    else if (s.do === 'loop') { u.si = s.to || 0; u.st = 0; }
  }
  function next(u) { u.si++; u.st = 0; }
  function kill(i) { if (STT[i] === ST.DEAD || STT[i] === ST.RIDE || STT[i] === ST.FREE) return; FLG[i] = STT[i]; STT[i] = ST.DEAD; CL[i] = C['plain.death']; CT[i] = 0; TA[i] = 24 + R() * 14; }
  function respawn(i) { const prev = FLG[i]; if (prev === ST.POST || prev === ST.ACT) { STT[i] = prev; CT[i] = R() * 2; CL[i] = BASECL[i]; return; } if (prev === ST.WALK) { STT[i] = ST.FREE; return; }
    const u = units[UN[i]]; if (!u) { STT[i] = ST.FREE; return; } STT[i] = ST.FORM; const fx_ = Math.sin(u.yaw), fz = Math.cos(u.yaw); const back = (u.depth || 6) + 22 + R() * 10, lat = (R() - 0.5) * 14; X[i] = u.cx - fx_ * back + fz * lat; Z[i] = u.cz - fz * back - fx_ * lat; Y[i] = H(X[i], Z[i]); CL[i] = cl(PR[i], 'walk'); CT[i] = 0; }
  function post(type, p, clipName, yawOff = 0) { const i = spawn(type, p.x, p.z, p.yaw + yawOff, ST.POST); if (i < 0) return i; Y[i] = p.y; CL[i] = BASECL[i] = C[clipName]; CT[i] = R() * 3; return i; }
  function actor(type, x, z, yaw, clipName, y) { const i = spawn(type, x, z, yaw, ST.ACT); if (i < 0) return i; if (y !== undefined) Y[i] = y; CL[i] = BASECL[i] = C[clipName]; CT[i] = R() * 5; return i; }
  function walker(type, path, pd, speed, clipName, end = 'loop') { const p = path.at(pd); const i = spawn(type, p[0], p[1], Math.atan2(p[2], p[3]), ST.WALK); if (i < 0) return i; PATH[i] = path; PD[i] = pd; SP[i] = speed; CL[i] = BASECL[i] = C[clipName]; FLG[i] = end === 'loop' ? 1 : (end === 'stop' ? 2 : 3); LX[i] = (R() - 0.5) * 3; return i; }
  function team(side, path, speed, pd0, crew) { if (teams.length >= MAXT) return null; const t = { side, path, speed, pd: pd0 || 0, x: 0, z: 0, yaw: 0, clip: speed > 5 ? C['team.gallop'] : (speed > 0.2 ? C['team.walk'] : C['team.idle']), ct: R(), crew: [], tint: 0.85 + R() * 0.3, loop: true }; const p = path.at(t.pd); t.x = p[0]; t.z = p[1]; t.yaw = Math.atan2(p[2], p[3]);
    for (let k = 0; k < 2; k++) { const i = spawn(crew[k], t.x, t.z, t.yaw, ST.RIDE); if (i >= 0) { CL[i] = BASECL[i] = k === 0 ? C['plain.drive'] : C['spear.idle']; t.crew.push(i); } } teams.push(t); return t; }
  function shoot(i, tgt) { // arrow from soldier i toward soldier tgt
    let k = -1; for (let q = 0; q < MAXA; q++) if (!A.on[q]) { k = q; break; } if (k < 0) return; A.on[k] = 1; A.t[k] = 0; const dx = X[tgt] - X[i], dz = Z[tgt] - Z[i]; const d = Math.hypot(dx, dz); A.d[k] = Math.max(0.5, d / 42); A.h[k] = d * 0.09 + 1;
    A.s[k * 3] = X[i]; A.s[k * 3 + 1] = Y[i] + 1.45; A.s[k * 3 + 2] = Z[i]; const miss = STT[tgt] === ST.POST ? 1.2 : 2.2; A.e[k * 3] = X[tgt] + (R() - 0.5) * miss; A.e[k * 3 + 1] = Y[tgt] + (STT[tgt] === ST.POST ? 0.6 + R() * 1.4 : 0.1 + R() * 1.2); A.e[k * 3 + 2] = Z[tgt] + (R() - 0.5) * miss; A.tg[k] = R() < (STT[tgt] === ST.POST ? 0.02 : 0.05) ? tgt : -1; }
  let tgG = [], tgT = [], tgTimer = 0;
  const pathOf = (pts) => new Path2(pts);
  const along = (p, n, t, a, b) => [p[0] + n[0] * a + t[0] * b, p[1] + n[1] * a + t[1] * b];

  // ---------------- phases ----------------
  const GW = W.gates.west, gp = GW.p, gn = GW.n, gt = [-gn[1], gn[0]]; const outYaw = Math.atan2(gn[0], gn[1]), inYaw = outYaw + Math.PI;
  const streetW = W.roads.stW, plaza = W.plaza; const horsePath = pathOf([along(gp, gn, gt, 30, 0), along(gp, gn, gt, 10, 0)].concat(streetW.slice().reverse()).concat([[plaza[0] + 6, plaza[1] + 2]]));
  const campRoad = pathOf(W.roads.camp); const campRoadBack = pathOf(W.roads.camp.slice().reverse());
  army.horsePath = horsePath; army.horseGateDist = 30 + 6;
  const wallPosts = (frac, win) => city.posts.lower.filter((p, k) => Math.abs(p.i - GW.i) < win && Math.abs(p.i - GW.i) > 1.2 && (k % frac === 0));
  const citPosts = (a0, a1, frac) => city.posts.citadel.filter((p, k) => { const d = ((p.th * 180 / Math.PI) % 360 + 360) % 360; return d > a0 && d < a1 && k % frac === 0; });
  function manWalls(nLow, citFrac, shooting) { const clipA = shooting ? 'bow.shoot' : 'plain.idle';
    wallPosts(2, nLow).forEach((p, k) => { if (k % 4 === 3) post('t_spear', p, 'spear.idle'); else post('t_archer', p, clipA); });
    city.posts.gateTowers.filter(p => p.gate === 'west').forEach((p, k) => { if (k < 2) post('t_archer', p, clipA); });
    citPosts(168, 268, citFrac).forEach((p, k) => { if (k % 5 === 4) post('t_noble', p, 'spear.idle'); else post('t_archer', p, clipA); });
    city.posts.towers.forEach((p, k) => { if (p.name === 'NW' || (p.name === 'VIi' && k % 2 === 0 && army.phase < 4) || (p.name === 'VIg' && k % 3 === 0)) post('t_archer', p, clipA); }); }
  function campLife(n) { const c = props.camp; for (let k = 0; k < 4; k++) { const f = 0.15 + k * 0.23; const s = props.shore(f); const x = s[0] - c.sea[0] * (50 + (k % 2) * 30), z = s[1] - c.sea[1] * (50 + (k % 2) * 30); const u = makeUnit({ types: [['g_round', 'g_fig8'], ['g_tower'], ['g_fig8'], ['g_round', 'g_tower']][k], n, cols: 8, x, z, yaw: Math.atan2(-c.sea[0], -c.sea[1]) }); u.steps = [{ do: 'hold' }]; }
    props.fires.forEach((f, k) => { if (k % 2) return; for (let q = 0; q < 4; q++) { const a = q * 1.57 + k; actor(q % 2 ? 'g_driver' : 'g_archer', f.x + Math.cos(a) * 2.2, f.z + Math.sin(a) * 2.2, Math.atan2(-Math.cos(a), -Math.sin(a)), 'plain.sit'); } }); }
  const ring = (cx, cz, rx, rz, n, rot = 0) => { const pts = []; for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2; const x = Math.cos(a) * rx, z = Math.sin(a) * rz; pts.push([cx + x * Math.cos(rot) - z * Math.sin(rot), cz + x * Math.sin(rot) + z * Math.cos(rot)]); } return pathOf(pts); };
  const dustFor = (u) => { const e = { kind: 'dust', x: u.cx, y: 2, z: u.cz, on: true, r: 22, unit: u }; fx.emitters.push(e); u.dust = e; };
  const fleet = { mode: 'none', t: 0 };
  function setFleet(mode) { fleet.mode = mode; fleet.t = 0; props.beached.visible = (mode === 'beached'); props.sailing.visible = (mode === 'away' || mode === 'return'); props.sailing.count = props.NSAIL; }
  function tickFleet(dt) { if (fleet.mode === 'none' || fleet.mode === 'beached') return; fleet.t += dt; const c = props.camp; const n = props.NSAIL; const away = [-0.72, -0.69];
    for (let i = 0; i < n; i++) { const sl = props.shipSlots[(i * 4 + 1) % props.shipSlots.length]; const rowf = 0.35 + (i % 5) * 0.22 + ((i * 37) % 11) * 0.02;
      if (fleet.mode === 'away') { const d = 260 + rowf * 900 + fleet.t * 3.2; const lat = ((i * 53) % 17 - 8) * 34; const x = sl.sx + c.sea[0] * 60 + away[0] * d - away[1] * lat * 0.4, z = sl.sz + c.sea[1] * 60 + away[1] * d + away[0] * lat * 0.4; props.setShip(i, x, z, Math.atan2(away[0], away[1]), Math.sin(fleet.t * 0.8 + i) * 0.05, -0.45 + Math.sin(fleet.t * 1.1 + i * 2) * 0.12); }
      else { const d = Math.max(0, 1100 * rowf + 120 - fleet.t * 9); const x = sl.sx + c.sea[0] * (d + 4), z = sl.sz + c.sea[1] * (d + 4); props.setShip(i, x, z, Math.atan2(-c.sea[0], -c.sea[1]), Math.sin(fleet.t * 0.8 + i) * 0.04, d > 0 ? -0.45 + Math.sin(fleet.t * 1.1 + i * 2) * 0.1 : -0.3); } }
    props.sailing.instanceMatrix.needsUpdate = true; }
  const setHuts = (burnt) => { props.huts.visible = !burnt; props.hutsBurnt.visible = burnt; };
  const setCampFires = (on, kind) => { props.fires.forEach((f, k) => { fx.emitters.push({ kind: kind || 'camp', x: f.x, y: f.y, z: f.z, on: on && (kind ? k % 2 === 0 : true) }); }); };
  function placeHorse(pd) { const p = horsePath.at(pd); const g = props.horse.group; g.position.set(p[0], H(p[0], p[1]) - 0.05, p[1]); g.rotation.y = Math.atan2(p[2], p[3]); army.horsePos = [p[0], p[1]]; army.horseInside = pd > army.horseGateDist; return p; }

  const SETUP = [
    // 0 — assault on the walls
    () => { army.combat = true; setFleet('beached'); setHuts(false); setCampFires(true); city.gates.west.set(0); city.gates.west.lintel.visible = city.gates.west.beam.visible = true; city.gates.citS.set(0.1);
      const hp = props.shore(0.52); props.horse.group.visible = false; manWalls(30, 2, true);
      // Trojan line holding the causeway in front of the west gate
      [-46, -8, 30].forEach((b, k) => { const p = along(gp, gn, gt, 74, b); const u = makeUnit({ types: k === 1 ? ['t_noble', 't_spear', 't_spear'] : ['t_spear'], n: 40, cols: 10, x: p[0], z: p[1], yaw: outYaw }); u.steps = [{ do: 'fight' }]; });
      // Greek assault blocks cycle: advance -> fight -> fall back -> regroup
      const blocks = [['g_fig8'], ['g_tower'], ['g_round'], ['g_fig8', 'g_hero', 'g_fig8', 'g_fig8'], ['g_tower'], ['g_round'], ['g_tower', 'g_fig8'], ['g_fig8']];
      blocks.forEach((ty, k) => { const lat = (k % 6 - 2.5) * 30; let A0, S0, yawA;
        if (k < 6) { A0 = along(gp, gn, gt, 86.5, lat * 0.62 - 8); S0 = along(gp, gn, gt, 300 + (k % 2) * 40, lat * 1.5); yawA = inYaw; }
        else { const c = cp((208 + (k - 6) * 26) * Math.PI / 180, 17); A0 = [c[0], c[1]]; S0 = [c[0] + c[2] * 230 - 60, c[1] + c[3] * 230 - 40]; yawA = Math.atan2(-c[2], -c[3]); }
        const pin = pathOf([S0, [(S0[0] + A0[0]) / 2, (S0[1] + A0[1]) / 2], A0]), pout = pathOf([A0, S0]);
        const u = makeUnit({ types: ty, n: 48, cols: 8, x: S0[0], z: S0[1], yaw: yawA }); const lead = pin.len - 45;
        u.steps = [{ do: 'march', path: pathOf([S0, pin.at(lead).slice(0, 2)]), speed: 3.1 }, { do: 'march', path: pathOf([pin.at(lead).slice(0, 2), A0]), speed: 1.5, adv: true }, { do: 'fight', dur: 46 + k * 3, yaw: yawA }, { do: 'march', path: pout, speed: 3.1 }, { do: 'hold', dur: 8, yaw: yawA }, { do: 'loop' }];
        army.ff = true; for (let q = 0; q < 20 + k * 19; q++) stepUnit(u, 1); army.ff = false; snap(u); dustFor(u); });
      [-70, 0, 66].forEach((b) => { const p = along(gp, gn, gt, 148, b); const u = makeUnit({ types: ['g_archer'], n: 20, cols: 10, sp: 1.7, x: p[0], z: p[1], yaw: inYaw }); u.steps = [{ do: 'fight' }]; });
      const c1 = along(gp, gn, gt, 215, -150), c2 = along(gp, gn, gt, 205, 165);
      for (let k = 0; k < 6; k++) team(0, k < 3 ? ring(c1[0], c1[1], 75, 30, 20, outYaw) : ring(c2[0], c2[1], 70, 28, 20, -outYaw), 8.5, k * 97, ['g_driver', 'g_hero']);
      const c3 = along(gp, gn, gt, 112, 118); for (let k = 0; k < 3; k++) team(1, ring(c3[0], c3[1], 44, 18, 16, outYaw + 0.4), 8, k * 60, ['t_civil', 't_noble']);
      campLife(26); return null; },
    // 1 — the Trojans sally from the gate
    () => { army.combat = true; setFleet('beached'); setHuts(false); setCampFires(true); city.gates.west.set(1); city.gates.west.lintel.visible = city.gates.west.beam.visible = true; city.gates.citS.set(1); props.horse.group.visible = false; manWalls(30, 3, true);
      const outP = streetW.concat([along(gp, gn, gt, 4, 0), along(gp, gn, gt, 60, 0)]); const sLen = pathOf(outP).len;
      for (let k = 0; k < 6; k++) { const lat = (k - 2.5) * 27; const L0 = along(gp, gn, gt, 150, lat); const pth = pathOf(outP.concat([along(gp, gn, gt, 100, lat * 0.6), L0])), back = pathOf([L0, along(gp, gn, gt, 62, 0)].concat(outP.slice().reverse()));
        const u = makeUnit({ types: k === 2 ? ['t_noble', 't_spear'] : ['t_spear'], n: 40, cols: 4, sp: 1.1, x: plaza[0], z: plaza[1], yaw: outYaw });
        u.steps = [{ do: 'march', path: pth, speed: 3.2, cols: 4 }, { do: 'fight', dur: 70, yaw: outYaw, cols: 10 }, { do: 'march', path: back, speed: 2.6, cols: 4 }, { do: 'hold', dur: 4 }, { do: 'loop' }];
        army.ff = true; for (let q = 0; q < [150, 120, 95, 70, 45, 20][k]; q++) stepUnit(u, 1); army.ff = false; snap(u); dustFor(u); }
      for (let k = 0; k < 7; k++) { const lat = (k - 3) * 26; const p = along(gp, gn, gt, 163 + (k % 2) * 5, lat); const u = makeUnit({ types: [['g_fig8'], ['g_tower'], ['g_round'], ['g_tower', 'g_hero', 'g_tower', 'g_tower']][k % 4], n: 44, cols: 9, x: p[0], z: p[1], yaw: inYaw }); u.steps = [{ do: 'fight', yaw: inYaw }]; dustFor(u); }
      [-95, 95].forEach((b) => { const p = along(gp, gn, gt, 215, b); const u = makeUnit({ types: ['g_archer'], n: 18, cols: 9, sp: 1.7, x: p[0], z: p[1], yaw: inYaw }); u.steps = [{ do: 'fight' }]; });
      const c3 = along(gp, gn, gt, 128, 150); for (let k = 0; k < 5; k++) team(1, ring(c3[0], c3[1], 62, 26, 18, outYaw + 0.3), 9, k * 64, ['t_civil', 't_noble']);
      const c1 = along(gp, gn, gt, 250, -170); for (let k = 0; k < 5; k++) team(0, ring(c1[0], c1[1], 80, 32, 20, outYaw), 8.5, k * 90, ['g_driver', 'g_hero']);
      campLife(24); return null; },
    // 2 — the Greeks leave the horse and sail away
    () => { army.combat = false; setFleet('away'); setHuts(true); setCampFires(true, 'smolder'); city.gates.west.set(1); city.gates.west.lintel.visible = city.gates.west.beam.visible = true; city.gates.citS.set(1); army.hidden = 30;
      const s = props.shore(0.5); const c = props.camp; const hx = s[0] - c.sea[0] * 52, hz = s[1] - c.sea[1] * 52; const g = props.horse.group; g.visible = true; g.position.set(hx, H(hx, hz) - 0.05, hz); g.rotation.y = Math.atan2(-c.sea[0], -c.sea[1]) + 0.25; props.horse.setHatch(0); army.horsePos = [hx, hz]; army.horseInside = false;
      for (let k = 0; k < 130; k++) { const a = R() * 6.283, r = 8 + R() * 20; const x = hx + Math.cos(a) * r, z = hz + Math.sin(a) * r * 0.9; const ty = k % 5 === 0 ? 't_spear' : (k % 11 === 0 ? 't_noble' : 't_civil'); actor(ty, x, z, Math.atan2(hx - x, hz - z) + (R() - 0.5) * 0.6, ty === 't_civil' ? (k % 3 ? 'plain.talk' : 'plain.idle') : 'spear.idle'); }
      const lao = actor('t_noble', hx + 7.5, hz + 1.5, Math.atan2(-7.5, -1.5), 'spear.guard'); army.laocoon = lao;
      for (let k = 0; k < 70; k++) walker(k % 4 === 0 ? 't_spear' : 't_civil', campRoad, 120 + R() * (campRoad.len - 200), 1.45, k % 4 === 0 ? 'spear.walk' : 'plain.walk', 'stop');
      manWalls(14, 5, false); return (dt, t) => { if (lao >= 0) { TA[lao] -= dt; if (TA[lao] <= 0) { CL[lao] = CL[lao] === C['spear.attack'] ? C['spear.guard'] : C['spear.attack']; CT[lao] = 0; TA[lao] = CL[lao] === C['spear.attack'] ? 1.0 : 3 + R() * 3; } } }; },
    // 3 — the Trojans drag the horse inside
    () => { army.combat = false; setFleet('none'); setHuts(true); setCampFires(true, 'smolder'); const gate = city.gates.west; gate.set(1); gate.lintel.visible = gate.beam.visible = false; city.gates.citS.set(1); army.hidden = 30; props.horse.group.visible = true; props.horse.setHatch(0);
      let pd = 22; placeHorse(pd); const haul = [], push = []; for (let k = 0; k < 40; k++) haul.push(actor(k % 6 === 0 ? 't_spear' : 't_civil', 0, 0, 0, 'plain.haul')); for (let k = 0; k < 10; k++) push.push(actor('t_civil', 0, 0, 0, 'plain.push'));
      const endD = horsePath.len - 4;
      for (let k = 0; k < 190; k++) { const d = 20 + R() * (horsePath.len - 10); const p = horsePath.at(d); const sd = R() < 0.5 ? -1 : 1; const off = (d > horsePath.len - 30 ? 9 + R() * 16 : 5.2 + R() * 5) * sd; const x = p[0] - p[3] * off, z = p[1] + p[2] * off; if (Math.hypot(x - gp[0], z - gp[1]) < 9 && Math.abs(off) > 3.2) continue; if (city.houses.some(h => Math.hypot(h[0] - x, h[1] - z) < h[2] - 1.5)) continue;
        actor(k % 7 === 0 ? 't_spear' : 't_civil', x, z, Math.atan2(p[0] - x, p[1] - z), k % 7 === 0 ? 'spear.idle' : (k % 3 === 0 ? 'plain.dance' : 'plain.talk')); }
      manWalls(12, 6, false);
      const place = () => { const h = placeHorse(pd); haul.forEach((i, k) => { const row = Math.floor(k / 2), sd = k % 2 ? 1 : -1; const p = horsePath.at(Math.min(horsePath.len, pd + 5.5 + row * 1.25)); X[i] = p[0] - p[3] * 1.15 * sd; Z[i] = p[1] + p[2] * 1.15 * sd; Y[i] = H(X[i], Z[i]); YAW[i] = Math.atan2(p[2], p[3]); });
        push.forEach((i, k) => { const p = horsePath.at(Math.max(0, pd - 4.6 - Math.floor(k / 5) * 1.1)); const lat = (k % 5 - 2) * 0.75; X[i] = p[0] - p[3] * lat; Z[i] = p[1] + p[2] * lat; Y[i] = H(X[i], Z[i]); YAW[i] = Math.atan2(p[2], p[3]); }); };
      place(); return (dt, t) => { if (pd < endD) { const v = 2.1 * Math.min(1, (endD - pd) / 6 + 0.15); pd += v * dt; for (const w of props.horse.wheels) w.rotation.x += v * dt / 0.9; place(); army.horseMoving = true; }
        else if (army.horseMoving) { army.horseMoving = false; for (const i of haul) { CL[i] = BASECL[i] = C[R() < 0.5 ? 'plain.dance' : 'plain.talk']; } for (const i of push) CL[i] = BASECL[i] = C['plain.dance']; } }; },
    // 4 — night: the warriors come out, the gates are opened, the fleet returns
    () => { army.combat = false; setFleet('return'); setHuts(true); const gate = city.gates.west; gate.set(0); gate.lintel.visible = gate.beam.visible = false; city.gates.citS.set(0); props.horse.group.visible = true; placeHorse(horsePath.len - 4); props.horse.setHatch(0); army.hidden = 30;
      const hp = army.horsePos; const hyaw = props.horse.group.rotation.y;
      for (let k = 0; k < 46; k++) { const a = R() * 6.283, r = 7 + R() * 24; const x = hp[0] + Math.cos(a) * r, z = hp[1] + Math.sin(a) * r; if (city.houses.some(h => Math.hypot(h[0] - x, h[1] - z) < h[2])) continue; const i = actor(k % 4 === 0 ? 't_spear' : 't_civil', x, z, R() * 6.28, 'plain.death'); if (i >= 0) CT[i] = 50; }
      const guardsW = [], guardsS = []; for (const s of [-1, 1]) { const p = along(gp, gn, gt, -7, s * 2.2); guardsW.push(actor('t_spear', p[0], p[1], inYaw, 'spear.idle')); const c = cp(96 * Math.PI / 180 + s * 0.03, 5); guardsS.push(actor('t_spear', c[0], c[1], Math.atan2(c[2], c[3]), 'spear.idle')); }
      [[plaza[0] + 14, plaza[1] + 12], [plaza[0] - 20, plaza[1] - 6]].forEach(p => fx.emitters.push({ kind: 'camp', x: p[0], y: H(p[0], p[1]) + 0.2, z: p[1], on: true }));
      const tw = city.posts.gateTowers.find(p => p.gate === 'west'); const beacon = { kind: 'beacon', x: tw.x, y: tw.y + 1.2, z: tw.z, on: false, s: 0.45 }; fx.emitters.push(beacon);
      manWalls(10, 8, false);
      const toGate = pathOf([[hp[0] - 3, hp[1] + 1]].concat(streetW.slice(1)).concat([along(gp, gn, gt, -6, 0)])); const cs = cp(96 * Math.PI / 180, 7); const toCit = pathOf([[hp[0], hp[1] - 3], [(hp[0] + cs[0]) / 2, (hp[1] + cs[1]) / 2 + 4], [cs[0], cs[1]]]);
      const raiders = []; let out = 0, tOut = 3.5; const col = [];
      const colPath = pathOf(W.roads.camp.slice().reverse().concat([along(gp, gn, gt, -10, 0)]).concat(streetW.slice().reverse().slice(1, 9)));
      for (let k = 0; k < 4; k++) { const u = makeUnit({ types: [['g_fig8'], ['g_tower'], ['g_round', 'g_hero', 'g_round'], ['g_fig8', 'g_tower']][k], n: 40, cols: 4, sp: 1.15, x: 0, z: 0, yaw: 0 }); u.steps = [{ do: 'hold', dur: 1e9 }]; for (const i of u.ids) STT[i] = ST.FREE; col.push(u); }
      let landed = false, gateT = -1, sT = -1;
      return (dt, t) => { props.horse.setHatch(Math.min(1, Math.max(0, (t - 1.5) / 2)));
        if (out < 30 && t > tOut) { tOut += 1.55; const i = actor(['g_hero', 'g_fig8', 'g_round', 'g_tower'][out % 4], hp[0], hp[1], hyaw, 'plain.slide', H(hp[0], hp[1]) + 3.6); if (i >= 0) { raiders.push({ i, t: 0, grp: out % 2 }); } out++; army.hidden = 30 - out; }
        for (const r of raiders) { if (r.done) continue; r.t += dt; const i = r.i; if (r.t < 1.5) { Y[i] = H(hp[0], hp[1]) + 3.6 * (1 - r.t / 1.5) * (1 - r.t / 1.5); } else { r.done = true; STT[i] = ST.WALK; PATH[i] = r.grp ? toGate : toCit; PD[i] = 0; SP[i] = r.grp ? 3.4 : 2.6; CL[i] = BASECL[i] = C['plain.sneak']; FLG[i] = 2; LX[i] = (R() - 0.5) * 2.4; } }
        if (sT < 0 && raiders.some(r => r.done && !r.grp && PD[r.i] > toCit.len - 3)) { sT = t; guardsS.forEach(kill); }
        if (sT > 0) city.gates.citS.set(Math.min(1, (t - sT - 1.5) / 3));
        if (gateT < 0 && raiders.some(r => r.done && r.grp && PD[r.i] > toGate.len - 4)) { gateT = t; guardsW.forEach(kill); beacon.on = true; }
        if (gateT > 0) gate.set(Math.min(1, Math.max(0, (t - gateT - 1.5) / 3)));
        if (t > 14) beacon.on = true;
        if (!landed && fleet.t > 62) { landed = true; col.forEach((u, k) => { for (const i of u.ids) STT[i] = ST.FORM; const from = Math.max(0, 760 - k * 55); u.steps = [{ do: 'march', path: colPath, speed: 3.3, from }, { do: 'fight', dur: 1e9 }]; u.si = 0; u.st = 0; u.path = null; stepUnit(u, 0.01); snap(u); }); }
      }; },
    // 5 — the sack: fire in the lower town and the citadel
    () => { army.combat = true; setFleet('beached'); setHuts(true); const gate = city.gates.west; gate.set(1); gate.lintel.visible = gate.beam.visible = false; city.gates.citS.set(1); city.gates.east.set(1); props.horse.group.visible = true; placeHorse(horsePath.len - 4); props.horse.setHatch(1); army.hidden = 0;
      const hs = city.houses; for (let k = 0; k < 22; k++) { const h = hs[(k * 19 + 5) % hs.length]; fx.emitters.push({ kind: 'house', x: h[0], y: H(h[0], h[1]) + 3, z: h[1], on: true, s: 0.8 + (k % 3) * 0.25 }); }
      for (const b of [city.buildings.pillar, city.buildings.VIM, city.buildings.VIF, city.buildings.palace]) fx.emitters.push({ kind: 'house', x: b.x, y: b.y + 0.5, z: b.z, on: true, s: 1.1 });
      const cs = cp(96 * Math.PI / 180, 8); const csYaw = Math.atan2(cs[2], cs[3]);
      const spots = [[plaza[0] + 4, plaza[1] + 18, 0.4], [cs[0], cs[1] + 4, csYaw + Math.PI], [-110, 128, -1.5], [40, 150, 1.5], [-40, 300, 0]];
      spots.forEach((s, k) => { const g = makeUnit({ types: [['g_fig8'], ['g_tower', 'g_hero', 'g_tower'], ['g_round'], ['g_fig8', 'g_tower'], ['g_round']][k], n: 36, cols: 6, x: s[0] - Math.sin(s[2]) * 5.2, z: s[1] - Math.cos(s[2]) * 5.2, yaw: s[2] }); g.steps = [{ do: 'fight', yaw: s[2] }];
        const tr = makeUnit({ types: k === 1 ? ['t_noble', 't_spear'] : ['t_spear', 't_spear', 't_civil'], n: 24, cols: 6, x: s[0] + Math.sin(s[2]) * 1.2, z: s[1] + Math.cos(s[2]) * 1.2, yaw: s[2] + Math.PI }); tr.steps = [{ do: 'fight', yaw: s[2] + Math.PI }]; });
      const inPath = pathOf([along(gp, gn, gt, 120, 0), along(gp, gn, gt, 10, 0)].concat(streetW.slice().reverse()));
      for (let k = 0; k < 3; k++) { const u = makeUnit({ types: [['g_tower'], ['g_fig8'], ['g_round']][k], n: 36, cols: 4, sp: 1.15, x: 0, z: 0, yaw: 0 }); u.steps = [{ do: 'march', path: inPath, speed: 3.2 }, { do: 'hold', dur: 6 }, { do: 'loop' }]; army.ff = true; for (let q = 0; q < k * 42; q++) stepUnit(u, 1); army.ff = false; snap(u); }
      const flee = pathOf(W.roads.stE.concat(W.roads.east.slice(1, 14))); for (let k = 0; k < 90; k++) walker('t_civil', flee, R() * flee.len, 3.0 + R() * 0.8, 'plain.run', 'loop');
      citPosts(40, 150, 5).forEach((p) => post('t_archer', p, 'bow.shoot'));
      for (let k = 0; k < 40; k++) { const h = hs[(k * 7) % hs.length]; const i = actor(k % 3 ? 't_civil' : 't_spear', h[0] + h[2] + 1.5, h[1] + (R() - 0.5) * 4, R() * 6.28, 'plain.death'); if (i >= 0) CT[i] = 50; }
      return null; },
  ];
  army.setPhase = (k) => { NS = 0; units = []; teams = []; fx.emitters.length = 0; A.on.fill(0); R = rng(99 + k * 7); army.phase = k; army.hidden = 0; army.horseMoving = false; phaseT = 0; army.laocoon = -1; city.gates.east.set(0);
    tick = SETUP[k](); if (k < 2) army.horseInside = false; };

  // ---------------- per-frame ----------------
  const planes = new Float32Array(24); const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(); const am = new THREE.Matrix4(), aq = new THREE.Quaternion(), av = new THREE.Vector3(), as = new THREE.Vector3(1, 1, 1), az = new THREE.Vector3(0, 0, 1), ad = new THREE.Vector3();
  army.update = (dt, camera) => {
    phaseT += dt; if (tick) tick(dt, phaseT); tickFleet(dt);
    for (const u of units) { stepUnit(u, dt); targets(u); if (u.dust) { u.dust.x = u.cx; u.dust.z = u.cz; u.dust.y = H(u.cx, u.cz); u.dust.on = u.mode !== 'hold'; } }
    // target lists for archers
    tgTimer -= dt; if (tgTimer <= 0) { tgTimer = 0.7; tgG = []; tgT = []; for (let i = 0; i < NS; i++) { const s = STT[i]; if (s === ST.DEAD || s === ST.FREE || s === ST.ACT) continue; if (SIDE[i] === 0) { if (Math.hypot(X[i] - gp[0], Z[i] - gp[1]) < 300 || Math.hypot(X[i] + 60, Z[i] + 20) < 170) tgG.push(i); } else if (s === ST.POST || (s === ST.FORM && RANK[i] < 2)) tgT.push(i); } }
    let cg = 0, ctr = 0; const cTeams = teams.length;
    for (const t of teams) { t.pd += t.speed * dt; if (t.pd > t.path.len) t.pd -= t.path.len; const p = t.path.at(t.pd); t.x = p[0]; t.z = p[1]; t.yaw = Math.atan2(p[2], p[3]); t.ct += dt; t.y = H(t.x, t.z);
      const cs = Math.cos(t.yaw), sn = Math.sin(t.yaw); t.crew.forEach((i, k) => { if (STT[i] !== ST.RIDE) return; const lx = k === 0 ? 0.2 : -0.24, lz = k === 0 ? 0.12 : -0.08; X[i] = t.x + cs * lx + sn * lz; Z[i] = t.z - sn * lx + cs * lz; Y[i] = t.y + 0.62; YAW[i] = t.yaw; CT[i] += dt; }); }
    for (let i = 0; i < NS; i++) {
      const s = STT[i]; if (s === ST.FREE) continue; if (SIDE[i] === 0) { if (s !== ST.DEAD) cg++; } else if (s !== ST.DEAD) ctr++;
      if (s === ST.DEAD) { CT[i] += dt; if (BASECL[i] === C['plain.death']) continue; TA[i] -= dt; if (TA[i] <= 0) respawn(i); continue; }
      if (s === ST.RIDE) continue;
      if (s === ST.ACT) { CT[i] += dt; continue; }
      if (s === ST.POST) { const c = CLIP[CL[i]]; const before = (CT[i] % c.dur) / c.dur; CT[i] += dt; if (CL[i] === C['bow.shoot'] && army.combat) { const after = (CT[i] % c.dur) / c.dur; if (before < 0.72 && after >= 0.72) { const list = SIDE[i] ? tgG : tgT; if (list.length) { const tg = list[(R() * list.length) | 0]; if (Math.hypot(X[tg] - X[i], Z[tg] - Z[i]) < 240) { shoot(i, tg); FY[i] = Math.atan2(X[tg] - X[i], Z[tg] - Z[i]); } } } YAW[i] += wrap(FY[i] - YAW[i]) * Math.min(1, dt * 3); } continue; }
      if (s === ST.WALK) { PD[i] += SP[i] * dt; const pth = PATH[i]; if (PD[i] >= pth.len) { if (FLG[i] === 1) PD[i] = 0; else { PD[i] = pth.len; if (CL[i] !== C['plain.sneak']) CL[i] = cl(PR[i], 'idle'); else CL[i] = C['plain.guard']; } } const p = pth.at(PD[i]); X[i] = p[0] - p[3] * LX[i]; Z[i] = p[1] + p[2] * LX[i]; Y[i] = H(X[i], Z[i]); YAW[i] = Math.atan2(p[2], p[3]); CT[i] += dt * (SP[i] > 2.9 && CL[i] === C['plain.sneak'] ? 1.5 : 1); continue; }
      // formation soldier
      const u = units[UN[i]]; const dx = TX[i] - X[i], dz = TZ[i] - Z[i]; const d = Math.hypot(dx, dz); let want;
      if (d > 0.35) { const v = Math.max(1.5, u.speed * 1.45 + (d > 6 ? 1.2 : 0)); const st = Math.min(d, v * dt); X[i] += dx / d * st; Z[i] += dz / d * st; Y[i] = H(X[i], Z[i]); YAW[i] += wrap(Math.atan2(dx, dz) - YAW[i]) * Math.min(1, dt * 7);
        want = v > 2.5 ? cl(PR[i], 'run') : (u.mode === 'advance' && PR[i] === 1 ? C['spear.advance'] : cl(PR[i], 'walk')); if (CL[i] !== want) { CL[i] = want; } CT[i] += dt * (v > 2.5 ? v / 3.3 : v / 1.5); }
      else { YAW[i] += wrap(u.yaw - YAW[i]) * Math.min(1, dt * 5);
        if (u.mode === 'fight') {
          if (PR[i] === 2) { const c = CLIP[C['bow.shoot']]; if (CL[i] !== C['bow.shoot']) { CL[i] = C['bow.shoot']; CT[i] = R() * c.dur; } const before = (CT[i] % c.dur) / c.dur; CT[i] += dt; const after = (CT[i] % c.dur) / c.dur; if (before < 0.72 && after >= 0.72 && army.combat) { const list = SIDE[i] ? tgG : tgT; if (list.length) { const tg = list[(R() * list.length) | 0]; if (Math.hypot(X[tg] - X[i], Z[tg] - Z[i]) < 260) shoot(i, tg); } } }
          else if (RANK[i] < 2) { TA[i] -= dt; const atk = cl(PR[i], 'attack'), grd = cl(PR[i], 'guard'); if (CL[i] !== atk && CL[i] !== grd) { CL[i] = grd; CT[i] = R() * 2; } if (TA[i] <= 0) { if (CL[i] === grd) { CL[i] = atk; CT[i] = 0; TA[i] = CLIP[atk].dur; } else { CL[i] = grd; CT[i] = 0; TA[i] = 0.8 + R() * 3.5; } } CT[i] += dt; }
          else { const g = RANK[i] < 4 ? cl(PR[i], 'guard') : cl(PR[i], 'idle'); if (CL[i] !== g) { CL[i] = g; CT[i] = R() * 2; } CT[i] += dt; } }
        else { const g = cl(PR[i], 'idle'); if (CL[i] !== g) { CL[i] = g; CT[i] = R() * 2; } CT[i] += dt; } }
    }
    army.counts.greek = cg + army.hidden; army.counts.trojan = ctr;
    // arrows
    let na = 0; for (let k = 0; k < MAXA; k++) { if (!A.on[k]) continue; A.t[k] += dt; let f = A.t[k] / A.d[k]; if (f >= 1) { if (A.tg[k] >= 0) { kill(A.tg[k]); A.tg[k] = -1; } if (A.t[k] > A.d[k] + 7) { A.on[k] = 0; continue; } f = 1; }
      const o = k * 3; const x = A.s[o] + (A.e[o] - A.s[o]) * f, z = A.s[o + 2] + (A.e[o + 2] - A.s[o + 2]) * f, y = A.s[o + 1] + (A.e[o + 1] - A.s[o + 1]) * f + A.h[k] * 4 * f * (1 - f);
      ad.set(A.e[o] - A.s[o], (A.e[o + 1] - A.s[o + 1]) + A.h[k] * 4 * (1 - 2 * Math.min(f, 0.97)), A.e[o + 2] - A.s[o + 2]).normalize(); aq.setFromUnitVectors(az, ad); av.set(x, y, z); am.compose(av, aq, as); arrows.setMatrixAt(na++, am); }
    arrows.count = na; arrows.instanceMatrix.needsUpdate = true;
    // ---- draw lists with LOD + frustum culling ----
    pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm); for (let k = 0; k < 6; k++) { const p = frustum.planes[k]; planes[k * 4] = p.normal.x; planes[k * 4 + 1] = p.normal.y; planes[k * 4 + 2] = p.normal.z; planes[k * 4 + 3] = p.constant; }
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z; const r0 = army.r0 * army.r0, r1 = army.r1 * army.r1; const lodN = [0, 0, 0];
    for (const tb of batches) for (const b of tb) b.begin(); for (const b of teamB) b.begin();
    if (army.hideAll) { for (const tb of batches) for (const b of tb) b.end(); for (const b of teamB) b.end(); return; }
    for (let i = 0; i < NS; i++) { const s = STT[i]; if (s === ST.FREE) continue; const x = X[i], y = Y[i] + 0.9, z = Z[i]; let vis = true; for (let k = 0; k < 20; k += 4) { if (planes[k] * x + planes[k + 1] * y + planes[k + 2] * z + planes[k + 3] < -2.2) { vis = false; break; } } if (!vis) continue;
      const dx = x - cx, dy = y - cy, dz = z - cz; const d2 = dx * dx + dy * dy + dz * dz; let lod = d2 < r0 ? 0 : (d2 < r1 ? 1 : 2); const tb = batches[TYPE[i]]; if (lod === 0 && tb[0].n >= tb[0].cap) lod = 1; if (lod === 1 && tb[1].n >= tb[1].cap) lod = 2;
      const c = CLIP[CL[i]]; let fr; if (c.loop) fr = Math.floor(((CT[i] / c.dur) % 1) * c.n); else fr = Math.min(c.n - 1, Math.floor(CT[i] / c.dur * (c.n - 1))); const tn = TINT[i]; lodN[lod]++;
      tb[lod].push(X[i], Y[i], Z[i], Math.cos(YAW[i]), Math.sin(YAW[i]), SC[i], c.s + fr, tn, tn, tn); }
    for (const t of teams) { const dx = t.x - cx, dz = t.z - cz, dy = t.y - cy; const d2 = dx * dx + dy * dy + dz * dz; const lod = d2 < 45 * 45 ? 0 : (d2 < 170 * 170 ? 1 : 2); const c = CLIP[t.clip]; const fr = Math.floor(((t.ct / c.dur) % 1) * c.n); teamB[lod].push(t.x, t.y, t.z, Math.cos(t.yaw), Math.sin(t.yaw), 1, c.s + fr, t.tint, t.tint, t.tint); }
    for (const tb of batches) for (const b of tb) b.end(); for (const b of teamB) b.end();
    army.stats.lod = lodN; army.stats.n = NS; army.stats.teams = teams.length;
    // keep the detailed tiers within budget
    if (lodN[0] > 14) army.r0 *= 0.94; else if (lodN[0] < 8 && army.r0 < 18) army.r0 *= 1.03; if (lodN[1] > 95) army.r1 *= 0.95; else if (lodN[1] < 60 && army.r1 < 62) army.r1 *= 1.03;
  };
  army.phaseTime = () => phaseT; army.arrowsMesh = arrows;
  army.nearest = (x, z, side) => { let b = -1, bd = 1e9; for (let i = 0; i < NS; i++) { if (STT[i] === ST.FREE || STT[i] === ST.DEAD || SIDE[i] !== side) continue; const d = (X[i] - x) * (X[i] - x) + (Z[i] - z) * (Z[i] - z); if (d < bd) { bd = d; b = i; } } return b < 0 ? null : [X[b], Y[b], Z[b]]; };
  return army;
}
