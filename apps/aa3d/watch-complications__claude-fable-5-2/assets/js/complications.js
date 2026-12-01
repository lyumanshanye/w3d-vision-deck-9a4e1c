// Complication mechanisms, each taking its drive from the base calibre.
import { THREE, G, Z, M, P, mesh, grp, spin, meshPh, screw, jewel, wheel, hand, root, TAU, D2R } from './core.js';
import { R, POS } from './movement.js';
import { DIAL } from './casing.js';

const add2 = (a, r, deg) => [a[0] + r * Math.cos(deg * D2R), a[1] + r * Math.sin(deg * D2R)];
const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const rel = (p, o) => ({ x: p[0] - o[0], y: p[1] - o[1] });
const N = (p, o, r) => ({ x: p[0] - o[0], y: p[1] - o[1], r });

export function buildComplications() {
  chronograph(); powerReserve(); gmt(); calendar(); repeater();
}

// ====================================================================== CHRONOGRAPH
function chronograph() {
  const { C, D } = POS, g = 'chrono';
  const zW = -4.4, zI = -4.1, zY = -4.62, zH = -4.86;
  const rW = 2.7, rK = rW * Z.coupling / Z.chronoRunner;
  const K = G.meet(D, rW + rK, C, rW + rK, -1);
  const Mc = [0, 9.2], rMc = 2.0, rI = rMc * Z.minInter / Z.minCounter, I = [0, Mc[1] - rMc - rI];
  const CW = [12.0, 6.6];
  Object.assign(POS, { K, Mc, I, CW });
  // driving wheel on the seconds take-off arbor
  const dw = grp(mesh(G.gearGeo(Z.chronoDrive, rW, 0.18, { style: 'fine', spokes: 5, hubR: 0.5, rimW: 0.3, spokeW: 0.3 }), M.steel));
  P('chronoDrive', 'Chronograph driving wheel', [g], 'Fixed on the seconds take-off arbor, it turns continuously once a minute — the chronograph’s permanent power take-off.', dw, { pos: [D[0], D[1], zW], L: -3, lp: 1, data: { teeth: Z.chronoDrive, rev: 60 }, anchor: [1.6, -1.6, 0] });
  const sD = spin(dw, R.wD, 0);
  // coupling yoke pivoting on the driving-wheel axis, carrying the coupling wheel
  const yoke = new THREE.Group();
  const beak = [10.75, 5.55];
  yoke.add(mesh(G.chainGeo([N(D, D, 0.75), N(K, D, 0.62), N([8.2, 2.4], D, 0.4), N(beak, D, 0.24)], 0.2, { bevel: 0.05, holes: [[0, 0, 0.3], [K[0] - D[0], K[1] - D[1], 0.22]] }), M.steelB));
  const kj = jewel(0.22, 0.2); kj.position.set(K[0] - D[0], K[1] - D[1], -0.05); yoke.add(kj);
  const kw = grp(mesh(G.gearGeo(Z.coupling, rK, 0.18, { style: 'fine', spokes: 4, hubR: 0.35, rimW: 0.22, spokeW: 0.22 }), M.steel));
  kw.position.set(K[0] - D[0], K[1] - D[1], zW - zY); yoke.add(kw);
  P('couplingYoke', 'Coupling yoke & coupling wheel', [g], 'Horizontal clutch. The yoke swings the fine-toothed coupling wheel — always driven by the driving wheel — into mesh with the chronograph runner when a column-wheel gap lets its beak drop.', yoke, { pos: [D[0], D[1], zY], L: -3, lp: 1, data: { teeth: Z.coupling }, anchor: [K[0] - D[0], K[1] - D[1], 0] });
  const wK = -R.wD * Z.chronoDrive / Z.coupling;
  spin(kw, wK, meshPh([0, 0], 0, Z.chronoDrive, [K[0] - D[0], K[1] - D[1]], Z.coupling));
  R.yoke2 = yoke; R.yokeSign = 1;
  { // sign of rotation that moves K away from C
    const rx = K[0] - D[0], ry = K[1] - D[1]; const tx = -ry, ty = rx; R.yokeSign = (tx * (K[0] - C[0]) + ty * (K[1] - C[1])) > 0 ? 1 : -1;
  }
  // chronograph runner (centre wheel of the chronograph)
  const aH = Math.atan2(-0.9, 0.43);     // direction from the centre toward the hammer face
  const runner = grp(mesh(G.gearGeo(Z.chronoRunner, rW, 0.18, { style: 'fine', spokes: 5, hubR: 0.6, rimW: 0.3, spokeW: 0.3 }), M.steel),
    mesh(G.polyGeo(G.heartPts(0.32, 0.98), 0.22), M.steel, 0, 0, zH - zW, aH - Math.PI / 2),
    mesh(G.chainGeo([{ x: 0, y: 0, r: 0.3 }, { x: 0, y: 3.02, r: 0.09 }], 0.14), M.steel, 0, 0, zI - zW),
    mesh(G.cylGeo(0.13, 11.2, 8), M.steel, 0, 0, 5.3));
  P('chronoRunner', 'Chronograph runner & heart cam', [g], 'Centre chronograph wheel with 108 fine teeth. Its arbor passes through the hollow centre wheel to carry the sweep seconds hand; its heart cam returns it to zero; its finger advances the minute counter once per turn.', runner, { pos: [0, 0, zW], L: -3, lp: 1, data: { teeth: Z.chronoRunner }, anchor: [-1.9, -1.9, 0] });
  R.runner = runner;
  const ch = hand(16.0, 0.32, { style: 'needle', th: 0.1, tail: 4.2, hub: 0.55, mat: M.red });
  ch.add(mesh(G.ringGeo(0.5, 0.85, 0.1, { seg: 8 }), M.red, 0, -3.3, 0));
  P('chronoHand', 'Chronograph seconds hand', [g, 'hands'], 'Central sweep hand of the chronograph: it advances in 1/8-second steps, the rhythm of the 4 Hz balance.', ch, { pos: [0, 0, 5.85], L: 4, lp: 1, anchor: [0, 13, 0] });
  R.chronoHand = ch;
  // minute counter
  const iw = grp(mesh(G.gearGeo(Z.minInter, rI, 0.16, { style: 'fine', add: 0.16, ded: 0.16, spokes: 4, hubR: 0.4, rimW: 0.3, spokeW: 0.25 }), M.steel), mesh(G.cylGeo(0.12, 1.0, 8), M.steel, 0, 0, -0.3));
  P('minInter', 'Minute-counter intermediate wheel', [g], 'Once per revolution the runner’s finger flicks this wheel one tooth forward, which moves the minute counter by one minute.', iw, { pos: [I[0], I[1], zI], L: -3, lp: 2, data: { teeth: Z.minInter }, anchor: [1.2, 1.0, 0] });
  R.minInter = iw;
  const aH2 = Math.atan2(-0.78, -0.63);
  const mc = grp(mesh(G.gearGeo(Z.minCounter, rMc, 0.16, { style: 'fine', add: 0.16, ded: 0.16, spokes: 4, hubR: 0.4, rimW: 0.3, spokeW: 0.25 }), M.steel),
    mesh(G.polyGeo(G.heartPts(0.3, 0.9), 0.22), M.steel, 0, 0, zH - zI, aH2 - Math.PI / 2), mesh(G.cylGeo(0.13, 9.7, 8), M.steel, 0, 0, 4.2));
  P('minCounter', 'Minute-counter wheel & heart', [g], '30-tooth wheel counting elapsed minutes, held by its jumper between steps and zeroed by its own heart cam.', mc, { pos: [Mc[0], Mc[1], zI], L: -3, lp: 1, data: { teeth: Z.minCounter }, anchor: [-1.5, 1.2, 0] });
  R.minCounter = mc;
  const mj = mesh(G.chainGeo([{ x: -5.6, y: 12.6, r: 0.4 }, { x: -4.0, y: 11.6, r: 0.07 }, { x: -2.4, y: 10.4, r: 0.07 }, { x: -1.95, y: 9.85, r: 0.16 }], 0.18), M.spring);
  P('minJumper', 'Minute-counter jumper', [g], 'Spring whose beak sits between two teeth, so the counter advances in crisp one-minute jumps.', mj, { pos: [0, 0, zI], L: -3, lp: 3, anchor: [-4.0, 11.6, 0] });
  const cmh = hand(3.5, 0.26, { style: 'leaf', th: 0.1, hub: 0.42 });
  P('chronoMinHand', '30-minute counter hand', [g, 'hands'], 'Shows the elapsed minutes of the chronograph in the sub-dial at 12 o’clock.', cmh, { pos: [Mc[0], Mc[1], 4.8], L: 4, lp: 1, anchor: [0, 2.6, 0] });
  R.chronoMinHand = cmh;
  // column wheel
  const col = grp(mesh(G.gearGeo(Z.columnRatchet, 1.7, 0.2, { style: 'ratchet', add: 0.22, ded: 0.2 }), M.steel, 0, 0, 0.2));
  for (let i = 0; i < Z.column; i++) { const a = i * TAU / Z.column; col.add(mesh(G.arcBandGeo(0.92, 1.36, a - 0.2, a + 0.2, 0.62), M.blued, 0, 0, -0.2)); }
  col.add(mesh(G.cylGeo(0.92, 0.5, 16), M.steel, 0, 0, -0.12)); const cs = screw(0.5, 0.2, M.steel); cs.position.z = -0.52; col.add(cs);
  P('columnWheel', 'Column wheel', [g], 'The chronograph’s command organ: 16 ratchet teeth below, 8 blued columns above. Each press turns it one step, and the levers read a column (lifted) or a gap (dropped) to start, stop or allow reset.', col, { pos: [CW[0], CW[1], -4.4], L: -3, lp: 1, data: { teeth: Z.columnRatchet, columns: Z.column }, anchor: [1.2, 1.2, 0] });
  R.columnWheel = col;
  P('columnJumper', 'Column-wheel jumper', [g], 'Spring indexing the column wheel so every press ends on an exact step.', mesh(G.chainGeo([{ x: 15.2, y: 9.4, r: 0.35 }, { x: 14.3, y: 8.9, r: 0.07 }, { x: 13.3, y: 8.25, r: 0.07 }, { x: 13.1, y: 7.85, r: 0.15 }], 0.18), M.spring), { pos: [0, 0, -4.2], L: -3, lp: 3, anchor: [14.3, 8.9, 0] });
  // operating lever (start/stop pusher -> column wheel)
  const oP = [15.35, 4.4];
  const ol = grp(mesh(G.chainGeo([N([16.4, 8.6], oP, 0.38), N([15.9, 6.6], oP, 0.3), N(oP, oP, 0.5)], 0.22, { bevel: 0.05 }), M.steelB), mesh(G.chainGeo([N([15.9, 6.6], oP, 0.25), N([14.6, 6.9], oP, 0.16), N([13.75, 6.35], oP, 0.1)], 0.22), M.steelB));
  P('operatingLever', 'Operating lever & pawl', [g], 'Pushed by the start/stop pusher, its pawl pulls the column wheel round by one ratchet tooth.', ol, { pos: [oP[0], oP[1], -4.2], L: -3, lp: 2, anchor: [0.6, 2.2, 0] });
  R.opLever = ol;
  // brake lever
  const bP = [6.2, 6.9];
  const rimPt = [rW * Math.cos(43 * D2R) + 0.2, rW * Math.sin(43 * D2R) + 0.2];
  const br = grp(mesh(G.chainGeo([N(rimPt, bP, 0.26), N([4.2, 4.3], bP, 0.3), N(bP, bP, 0.5), N([8.8, 7.6], bP, 0.3), N([10.45, 7.25], bP, 0.2)], 0.2, { bevel: 0.05 }), M.steelB));
  P('brake', 'Brake lever', [g], 'When the chronograph is stopped the brake presses on the runner’s rim to hold the seconds hand; it is lifted clear on start and during reset.', br, { pos: [bP[0], bP[1], zW], L: -3, lp: 2, anchor: [-2.0, -2.6, 0] });
  R.brake = br;
  // reset hammer (built in its striking pose)
  const hP = [7.2, 3.4];
  const f1 = [0.43 * 1.0, -0.9 * 1.0], f2 = [Mc[0] - 0.63 * 0.95, Mc[1] - 0.78 * 0.95];
  const hm = grp(
    mesh(G.chainGeo([N([f1[0] + 0.35, f1[1] - 0.35], hP, 0.42), N([3.6, 0.4], hP, 0.36), N(hP, hP, 0.6), N([3.2, 6.6], hP, 0.36), N([f2[0] - 0.2, f2[1] - 0.4], hP, 0.42)], 0.24, { bevel: 0.06 }), M.steel),
    mesh(G.chainGeo([N(hP, hP, 0.5), N([11.2, -1.8], hP, 0.34), N([14.3, -6.6], hP, 0.3), N([15.5, -8.5], hP, 0.4)], 0.24, { bevel: 0.06 }), M.steel), screw(0.4, 0.2, M.steel));
  hm.children[2].position.z = -0.22;
  P('hammer', 'Reset hammer', [g], 'Released by the reset pusher, its two polished faces fall on the heart cams of the runner and of the minute counter. Whatever their position, the cams turn to their lowest point: zero.', hm, { pos: [hP[0], hP[1], zH], L: -3, lp: 1, anchor: [3.0, -4.0, 0], zref: zH - 0.2 });
  R.hammer = hm;
  // chronograph bridge
  const cb = grp(mesh(G.chainGeo([{ x: -11.6, y: 8.9, r: 1.6 }, { x: -6.4, y: 9.3, r: 0.7 }, { x: Mc[0], y: Mc[1], r: 0.85 }, { x: -0.4, y: 4.6, r: 0.55 }, { x: 0, y: 0, r: 0.85 }], 0.36, { bevel: 0.08 }), M.bridge));
  for (const p of [Mc, C]) { const j = jewel(0.3, 0.26, true); j.position.set(p[0], p[1], -0.1); cb.add(j); }
  const s1 = screw(0.45, 0.22); s1.position.set(-11.9, 8.9, -0.28); cb.add(s1);
  P('chronoBridge', 'Chronograph bridge', [g, 'frame'], 'Carries the upper jewels of the chronograph runner and the minute counter above the going train.', cb, { pos: [0, 0, -5.22], L: -4, lp: 2, anchor: [-8.5, 9.2, 0] });
}

// ====================================================================== POWER RESERVE
function powerReserve() {
  const g = 'reserve', { B } = POS;
  const m = 0.07, rP = Z.prPinion * m / 2, rS = Z.prSun * m / 2;
  const H = DIAL.sub.pr;
  const dir = ang(B, H);
  const DF = [B[0] + (rP + rS) * Math.cos(dir), B[1] + (rP + rS) * Math.sin(dir)];
  const rId = Z.prIdler * m / 2;
  // idler sits between arbor pinion and sun A: meshes with both (arbor pinion is smaller, see below)
  const rPa = rP, dA = rPa + rId;
  const DI = G.meet(B, dA, DF, rS + rId, 1);
  const dOut = Math.hypot(H[0] - DF[0], H[1] - DF[1]), m2 = 2 * dOut / (Z.prOut + Z.prWheel);
  Object.assign(POS, { DF, DI });
  const ap = grp(mesh(G.gearGeo(Z.prPinion, rPa, 0.2, { style: 'pinion' }), M.steel));
  P('prArbPinion', 'Winding take-off pinion', [g], 'Fixed on the dial-side end of the barrel arbor: it turns only when the watch is being wound.', ap, { pos: [B[0], B[1], 0.72], L: 1, lp: 2, anchor: [0, 0, 0] });
  R.prArb = ap;
  const dp = grp(mesh(G.gearGeo(Z.prPinion, rP, 0.3, { style: 'pinion', bore: 0.3 }), M.gold));
  P('prDrumPinion', 'Barrel take-off pinion', [g], 'Fixed to the barrel drum: it turns only as the watch runs and the mainspring unwinds.', dp, { pos: [B[0], B[1], 1.3], L: 1, lp: 2 });
  R.prDrum = dp;
  const idl = grp(mesh(G.gearGeo(Z.prIdler, rId, 0.43, { style: 'pinion' }), M.steel), mesh(G.cylGeo(0.1, 0.6, 6), M.steel, 0, 0, 0));
  P('prIdler', 'Reverser idler', [g], 'Reverses the sense of the winding input so that winding and unwinding arrive at the differential in opposition.', idl, { pos: [DI[0], DI[1], 0.835], L: 1, lp: 3 });
  R.prIdler = idl;
  const sA = grp(mesh(G.gearGeo(Z.prSun, rS, 0.16, { spokes: 3, hubR: 0.3, rimW: 0.2, spokeW: 0.22 }), M.gold));
  P('prSunA', 'Differential wheel — winding side', [g], 'First input of the planetary differential: follows the barrel arbor (energy put in).', sA, { pos: [DF[0], DF[1], 0.96], L: 1, lp: 2, data: { teeth: Z.prSun } });
  const sB = grp(mesh(G.gearGeo(Z.prSun, rS, 0.2, { spokes: 3, hubR: 0.3, rimW: 0.2, spokeW: 0.22 }), M.gold));
  P('prSunB', 'Differential wheel — running side', [g], 'Second input of the differential: follows the barrel drum (energy used).', sB, { pos: [DF[0], DF[1], 1.3], L: 1, lp: 2, data: { teeth: Z.prSun } });
  const car = grp(mesh(G.chainGeo([{ x: -0.85, y: 0, r: 0.22 }, { x: 0, y: 0, r: 0.3 }, { x: 0.85, y: 0, r: 0.22 }], 0.12), M.steel), mesh(G.gearGeo(8, 0.2, 0.3, { style: 'pinion' }), M.steel, 0.85, 0, 0), mesh(G.gearGeo(8, 0.2, 0.3, { style: 'pinion' }), M.steel, -0.85, 0, 0),
    mesh(G.gearGeo(Z.prOut, Z.prOut * m2 / 2, 0.32, { style: 'pinion' }), M.steel, 0, 0, 0.6), mesh(G.cylGeo(0.1, 1.2, 6), M.steel, 0, 0, 0.2));
  P('prCarrier', 'Planet carrier & output pinion', [g], 'The carrier turns by the difference between winding and unwinding — exactly the number of turns of spring still stored. Its pinion drives the indicator wheel.', car, { pos: [DF[0], DF[1], 1.13], L: 1, lp: 1, data: { pinion: Z.prOut }, anchor: [0, 0, 0.6], zref: 1.5 });
  const pw = grp(mesh(G.gearGeo(Z.prWheel, Z.prWheel * m2 / 2, 0.2, { spokes: 4, hubR: 0.4, rimW: 0.25, spokeW: 0.25 }), M.gold), mesh(G.cylGeo(0.12, 3.6, 8), M.steel, 0, 0, 1.6));
  P('prWheel', 'Power-reserve indicator wheel', [g], 'Geared 45 : 10 from the differential, it turns 120° between empty and fully wound and carries the indicator hand.', pw, { pos: [H[0], H[1], 1.65], L: 1, lp: 1, data: { teeth: Z.prWheel }, anchor: [1.6, 1.6, 0], zref: 2.0 });
  const ph = hand(1.75, 0.2, { style: 'leaf', th: 0.1, hub: 0.32, mat: M.red, tail: 0.5 });
  P('prHand', 'Power-reserve hand', [g, 'hands'], 'Reads the hours of running left: 72 h when fully wound.', ph, { pos: [H[0], H[1], 4.75], L: 4, lp: 1, anchor: [0, 1.2, 0] });
  Object.assign(R, { prSunA: sA, prSunB: sB, prCarrier: car, prWheel: pw, prHand: ph });
}

// ====================================================================== SECOND TIME ZONE
function gmt() {
  const g = 'gmt', { C } = POS;
  const mA = 0.1, rIW = Z.gmtInterW * mA / 2, dGI = 1.2 + rIW;
  const GI = [dGI * Math.cos(100 * D2R), dGI * Math.sin(100 * D2R)];
  const mB = 2 * dGI / (Z.gmtInterP + Z.gmt), rIP = Z.gmtInterP * mB / 2, rG = Z.gmt * mB / 2;
  const wI = -R.wH * Z.hourGear / Z.gmtInterW, wG = -wI * Z.gmtInterP / Z.gmt;   // = wH / 2
  const phI = meshPh(C, 0, Z.hourGear, GI, Z.gmtInterW);
  const iw = wheel({ z: Z.gmtInterW, r: rIW, th: 0.2, spokes: 4, mat: M.gold, pin: { z: Z.gmtInterP, r: rIP, th: 0.3, dz: 0.35, mat: M.steel }, arbor: { r: 0.11, z0: -2.0, z1: 0.5 } });
  P('gmtInter', '24-hour intermediate wheel', [g], 'Driven by the 24-tooth gear of the hour wheel; with its pinion it halves the speed so that the next wheel turns once in 24 hours.', iw, { pos: [GI[0], GI[1], 2.75], L: 1, lp: 2, data: { teeth: Z.gmtInterW, pinion: Z.gmtInterP }, anchor: [-1.2, 1.0, 0], zref: 3.3 });
  spin(iw, wI, phI, 'hands');
  const gw = grp(mesh(G.gearGeo(Z.gmt, rG, 0.2, { bore: 0.66, spokes: 4, hubR: 0.9, rimW: 0.22, spokeW: 0.25 }), M.gold));
  P('gmtWheel', '24-hour wheel', [g], 'Turns once a day around the hour-wheel pipe. It drives the 24-hour hand through a star-and-jumper coupling, so the hand can be stepped without stopping the watch.', gw, { pos: [0, 0, 3.1], L: 1, lp: 1, data: { teeth: Z.gmt, rev: 86400 }, anchor: [1.2, 1.2, 0], zref: 3.8 });
  spin(gw, wG, meshPh(GI, phI, Z.gmtInterP, C, Z.gmt), 'hands');
  R.wGmt = wG;
  const st = grp(mesh(G.polyGeo(G.starPts(Z.gmtStar, 0.98, 1.3), 0.2, { holes: [[0, 0, 0.64]] }), M.steel), mesh(G.ringGeo(0.64, 0.76, 1.6, { seg: 6 }), M.steel, 0, 0, 0.7));
  P('gmtStar', 'Time-zone star (24 teeth)', [g], 'Star wheel carrying the 24-hour hand. A jumper holds it on the 24-hour wheel; the corrector pushes it on one tooth = one hour.', st, { pos: [0, 0, 3.85], L: 2, lp: 1, data: { teeth: Z.gmtStar }, anchor: [-0.9, 0.9, 0], zref: 3.4 });
  R.gmtStar = st;
  const jmp = grp(mesh(G.chainGeo([{ x: 0, y: 0, r: 0.3 }, { x: 0.6, y: -1.5, r: 0.07 }, { x: 0.5, y: -2.5, r: 0.07 }, { x: 0.15, y: -2.95, r: 0.14 }], 0.2), M.spring));
  P('gmtJumper', 'Time-zone jumper', [g], 'Spring beak resting between two star teeth: it defines the one-hour steps of the second time zone.', jmp, { pos: [1.15, 4.1, 3.85], L: 2, lp: 3, anchor: [0.5, -1.5, 0], zref: 3.4 });
  R.gmtJumper = jmp;
  const cl = grp(mesh(G.chainGeo([{ x: 0, y: 0, r: 0.45 }, { x: 4.8, y: -2.6, r: 0.26 }, { x: 9.6, y: -5.6, r: 0.22 }, { x: 12.6, y: -7.6, r: 0.16 }, { x: 13.05, y: -8.3, r: 0.1 }], 0.2, { bevel: 0.04 }), M.steelB));
  P('gmtCorrector', 'Time-zone corrector lever', [g], 'Links the pusher at 10 o’clock to the star: one press, one tooth, one hour.', cl, { pos: [-14.4, 8.2, 3.85], L: 2, lp: 2, anchor: [4.8, -2.6, 0], zref: 3.4 });
  R.gmtCorrector = cl;
  const gh = hand(16.4, 0.36, { style: 'arrow', th: 0.1, hub: 1.05, mat: M.rose, tail: 0 });
  P('gmtHand', '24-hour hand (second time zone)', [g, 'hands'], 'Arrow-tipped hand reading the 24-hour ring: one turn per day, showing a second time zone with day and night.', gh, { pos: [0, 0, 4.95], L: 4, lp: 1, anchor: [0, 15.5, 0] });
  R.gmtHand = gh;
}

// ====================================================================== PERPETUAL CALENDAR + MOON
function calendar() {
  const g = 'perpetual', { C } = POS;
  const CAL = [3.6 * Math.cos(215 * D2R), 3.6 * Math.sin(215 * D2R)];
  const DS = DIAL.sub.date, MC = DIAL.sub.month, DY = DIAL.sub.day, GL = [0, 6.2];
  Object.assign(POS, { CAL, DS, MC, DY, GL });
  const w24 = -R.wH * Z.hourGear / Z.cal24;
  const ph24 = meshPh(C, 0, Z.hourGear, CAL, Z.cal24);
  const tip = [-4.95, -2.75];                       // lever tip struck by the 24 h finger
  const aPin = ang(CAL, [tip[0] + 0.35, tip[1] + 0.25]);
  const c24 = grp(mesh(G.gearGeo(Z.cal24, 2.4, 0.2, { spokes: 4, hubR: 0.4, rimW: 0.25, spokeW: 0.3 }), M.gold), mesh(G.cylGeo(0.16, 0.9, 8), M.blued, 1.9 * Math.cos(aPin - ph24), 1.9 * Math.sin(aPin - ph24), 0.5), mesh(G.cylGeo(0.12, 1.2, 6), M.steel, 0, 0, -0.5));
  P('cal24', '24-hour calendar wheel & finger', [g, 'moon'], 'Geared 2 : 1 from the hour wheel, it turns once a day. Around midnight its blued finger swings the grand lever — the single daily impulse that runs the whole calendar.', c24, { pos: [CAL[0], CAL[1], 2.75], L: 1, lp: 1, data: { teeth: Z.cal24, rev: 86400 }, anchor: [1.3, -1.4, 0], zref: 3.5 });
  spin(c24, w24, ph24, 'hands');
  // grand lever
  const gl = grp(
    mesh(G.chainGeo([N(GL, GL, 0.62), N([-3.4, 3.2], GL, 0.36), N([-5.7, -0.9], GL, 0.32), N(tip, GL, 0.24)], 0.26, { bevel: 0.05 }), M.steel),
    mesh(G.chainGeo([N([-5.7, -0.9], GL, 0.3), N([-7.1, -2.9], GL, 0.24), N([-8.25, -2.85], GL, 0.16)], 0.26, { bevel: 0.05 }), M.steel),
    mesh(G.chainGeo([N(GL, GL, 0.55), N([3.6, 3.4], GL, 0.34), N([6.3, 0.2], GL, 0.26), N([6.75, -0.95], GL, 0.13)], 0.26, { bevel: 0.05 }), M.steel),
    mesh(G.chainGeo([N([3.6, 3.4], GL, 0.3), N([5.3, 2.6], GL, 0.2), N([5.75, 1.55], GL, 0.1)], 0.2), M.steel, 0, 0, 0.3),
    mesh(G.chainGeo([N(GL, GL, 0.5), N([-3.4, 6.9], GL, 0.28), N([-5.75, 6.75], GL, 0.12)], 0.26, { bevel: 0.05 }), M.steel), screw(0.42, 0.2, M.steel));
  gl.children[5].position.z = 0.22;
  P('grandLever', 'Grand lever', [g, 'moon'], 'The heart of the perpetual calendar. Rocked once a day by the 24-hour finger, its arms advance the date, the day and the moon. Its feeler rests on the 48-month cam: the shorter the month, the deeper it drops and the more date teeth its pawl gathers at month end.', gl, { pos: [GL[0], GL[1], 3.45], L: 2, lp: 1, anchor: [-3.4, -3.0, 0] });
  R.grandLever = gl;
  P('leverSpring', 'Grand-lever return spring', [g], 'Returns the grand lever against the month cam after each midnight impulse.', mesh(G.chainGeo([{ x: 3.0, y: 12.2, r: 0.35 }, { x: 1.6, y: 10.4, r: 0.07 }, { x: 0.9, y: 8.4, r: 0.07 }, { x: 0.7, y: 7.0, r: 0.1 }], 0.2), M.spring), { pos: [0, 0, 3.45], L: 2, lp: 3, anchor: [1.6, 10.4, 0] });
  // date star, snail and hand
  const ds = grp(mesh(G.polyGeo(G.starPts(Z.dateStar, 2.02, 2.36, { skew: -0.12 }), 0.22, { holes: [[0, 0, 0.2]] }), M.steel),
    mesh(G.polyGeo(G.snailPts(6, 0.9, 1.7, { span: TAU }), 0.18), M.blued, 0, 0, 0.28), mesh(G.chainGeo([{ x: 0, y: 0, r: 0.3 }, { x: -2.9, y: -0.9, r: 0.1 }], 0.16), M.steelB, 0, 0, 0.5), mesh(G.cylGeo(0.13, 1.9, 8), M.steel, 0, 0, 0.7));
  P('dateStar', 'Date star (31 teeth) & snail', [g], 'One tooth per day. The stepped snail on top lets the grand-lever pawl catch up 1, 2 or 3 extra teeth at the end of short months; a long finger changes the month.', ds, { pos: [DS[0], DS[1], 3.3], L: 2, lp: 1, data: { teeth: Z.dateStar }, anchor: [1.5, -1.5, 0] });
  R.dateStar = ds;
  P('dateJumper', 'Date jumper', [g], 'Spring-loaded beak that snaps the date star exactly one tooth forward and holds it.', mesh(G.chainGeo([{ x: 13.6, y: -4.6, r: 0.38 }, { x: 12.6, y: -3.0, r: 0.07 }, { x: 11.9, y: -1.8, r: 0.07 }, { x: 11.55, y: -1.15, r: 0.17 }], 0.2), M.spring), { pos: [0, 0, 3.3], L: 2, lp: 3, anchor: [12.6, -3.0, 0] });
  const dh = hand(3.75, 0.26, { style: 'leaf', th: 0.1, hub: 0.42 });
  P('dateHand', 'Date hand', [g, 'hands'], 'Points to the date on the 31-day ring at 3 o’clock.', dh, { pos: [DS[0], DS[1], 4.8], L: 4, lp: 1, anchor: [0, 2.8, 0] });
  R.dateHand = dh;
  // moon wheel + disc
  const moonTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
    const gr = x.createRadialGradient(256, 256, 30, 256, 256, 256); gr.addColorStop(0, '#1d3a8f'); gr.addColorStop(1, '#0a1746');
    x.fillStyle = gr; x.beginPath(); x.arc(256, 256, 256, 0, TAU); x.fill();
    for (let i = 0; i < 90; i++) { const a = Math.random() * TAU, r = 40 + Math.random() * 205, s = 1 + Math.random() * 2.4; x.fillStyle = `rgba(245,225,160,${0.5 + Math.random() * 0.5})`; x.beginPath(); x.arc(256 + r * Math.cos(a), 256 + r * Math.sin(a), s, 0, TAU); x.fill(); }
    for (const sgn of [-1, 1]) {
      const mx = 256 + sgn * 1.75 / 3.4 * 256, my = 256, mr = 1.2 / 3.4 * 256;
      const mg = x.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, 4, mx, my, mr); mg.addColorStop(0, '#fff3c4'); mg.addColorStop(0.7, '#e9c35f'); mg.addColorStop(1, '#c79a35');
      x.fillStyle = mg; x.beginPath(); x.arc(mx, my, mr, 0, TAU); x.fill();
      x.fillStyle = 'rgba(150,105,30,0.35)'; for (const [dx, dy, rr] of [[-0.3, -0.2, 0.16], [0.25, 0.1, 0.22], [-0.1, 0.42, 0.12], [0.3, -0.42, 0.1]]) { x.beginPath(); x.arc(mx + dx * mr, my + dy * mr, rr * mr, 0, TAU); x.fill(); }
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  })();
  const moonMat = new THREE.MeshStandardMaterial({ map: moonTex, metalness: 0.35, roughness: 0.45 }); moonMat.userData.key = 'moon';
  const mw = grp(mesh(G.gearGeo(Z.moon, 3.42, 0.16, { style: 'ratchet', add: 0.12, ded: 0.12, bore: 0.3 }), M.gold), mesh(new THREE.CircleGeometry(3.3, 48), moonMat, 0, 0, 0.1));
  P('moonWheel', 'Moon-phase wheel (59 teeth) & disc', ['moon'], 'Advanced one tooth a day by the grand lever. 59 teeth carry two moons, so each crosses the aperture in 29½ days — one lunation (the true value is 29.53 days: one day’s error in about 2 years 7 months).', mw, { pos: [DS[0], DS[1], 3.86], L: 2, lp: 1, data: { teeth: Z.moon }, anchor: [-2.6, 1.6, 0.1], zref: 4.3 });
  R.moonWheel = mw;
  P('moonJumper', 'Moon jumper', ['moon'], 'Holds the moon wheel steady between its daily steps.', mesh(G.chainGeo([{ x: 13.2, y: 5.6, r: 0.36 }, { x: 12.9, y: 4.4, r: 0.07 }, { x: 12.75, y: 3.2, r: 0.07 }, { x: 12.55, y: 1.85, r: 0.17 }], 0.16), M.spring), { pos: [0, 0, 3.86], L: 2, lp: 3, anchor: [12.9, 4.4, 0], zref: 4.3 });
  // day star
  const dy = grp(mesh(G.polyGeo(G.starPts(Z.dayStar, 0.75, 1.45), 0.22, { holes: [[0, 0, 0.16]] }), M.steel), mesh(G.cylGeo(0.12, 1.8, 8), M.steel, 0, 0, 0.7));
  P('dayStar', 'Day star (7 teeth)', [g], 'Seven-pointed star advanced once a day by an arm of the grand lever; it carries the day-of-week hand.', dy, { pos: [DY[0], DY[1], 3.3], L: 2, lp: 1, data: { teeth: Z.dayStar }, anchor: [0.9, 0.9, 0] });
  R.dayStar = dy;
  P('dayJumper', 'Day jumper', [g], 'Indexes the day star.', mesh(G.chainGeo([{ x: -11.8, y: 10.6, r: 0.34 }, { x: -10.9, y: 9.9, r: 0.07 }, { x: -9.8, y: 9.2, r: 0.07 }, { x: -9.2, y: 8.7, r: 0.16 }], 0.2), M.spring), { pos: [0, 0, 3.3], L: 2, lp: 3, anchor: [-10.9, 9.9, 0] });
  const dyh = hand(1.75, 0.2, { style: 'leaf', th: 0.1, hub: 0.32, tail: 0.5 });
  P('dayHand', 'Day-of-week hand', [g, 'hands'], 'Points to the day (Monday at the top, Sunday in red).', dyh, { pos: [DY[0], DY[1], 4.75], L: 4, lp: 1, anchor: [0, 1.2, 0] });
  R.dayHand = dyh;
  // 48-month programme cam
  const ML = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const camPts = [];
  for (let i = 0; i < 48; i++) {
    const len = (i === 37) ? 29 : ML[i % 12];
    const r = len === 31 ? 2.55 : len === 30 ? 2.25 : len === 29 ? 1.95 : 1.65;
    const a0 = (i - 0.5) * TAU / 48, a1 = (i + 0.5) * TAU / 48;
    camPts.push(G.polar(r, a0 + 0.012), G.polar(r, a1 - 0.012));
  }
  const cam = grp(mesh(G.polyGeo(camPts, 0.22, { holes: [[0, 0, 0.18]] }), M.blued, 0, 0, 0.3, Math.atan2(-2.85 - MC[1], -8.25 - MC[0])), mesh(G.gearGeo(48, 2.85, 0.2, { style: 'ratchet', add: 0.14, ded: 0.14, spokes: 4, hubR: 0.4, rimW: 0.3, spokeW: 0.3 }), M.steel), mesh(G.cylGeo(0.13, 1.8, 8), M.steel, 0, 0, 0.7));
  P('monthCam', '48-month programme cam', [g], 'The mechanical memory of the calendar: one step per month over four years. Notch depth encodes the month length — 31, 30, 28 and, once every four years, 29 days for the leap-year February.', cam, { pos: [MC[0], MC[1], 3.3], L: 2, lp: 1, data: { teeth: 48 }, anchor: [1.2, 1.6, 0.3] });
  R.monthCam = cam; R.camFeelAngle = Math.atan2(-2.85 - MC[1], -8.25 - MC[0]);
  P('monthJumper', 'Month jumper', [g], 'Indexes the 48-month wheel.', mesh(G.chainGeo([{ x: -13.9, y: 4.4, r: 0.34 }, { x: -13.2, y: 3.4, r: 0.07 }, { x: -12.4, y: 2.4, r: 0.07 }, { x: -11.75, y: 1.55, r: 0.16 }], 0.2), M.spring), { pos: [0, 0, 3.3], L: 2, lp: 3, anchor: [-13.2, 3.4, 0] });
  const mh = hand(3.75, 0.26, { style: 'leaf', th: 0.1, hub: 0.42 });
  P('monthHand', 'Month & leap-year hand', [g, 'hands'], 'One turn in four years on the 48-month ring: it shows the month and where the year stands in the leap cycle (1, 2, 3, L).', mh, { pos: [MC[0], MC[1], 4.8], L: 4, lp: 1, anchor: [0, 2.8, 0] });
  R.monthHand = mh;
  // month rocker: date-star finger -> month wheel
  const rk = [0.3, -4.1];
  const mr = grp(mesh(G.chainGeo([N([6.6, -2.2], rk, 0.2), N([3.6, -4.0], rk, 0.24), N(rk, rk, 0.42), N([-3.4, -4.9], rk, 0.24), N([-6.3, -3.4], rk, 0.2), N([-6.75, -2.1], rk, 0.12)], 0.2, { bevel: 0.04 }), M.steelB));
  P('monthRocker', 'Month rocker', [g], 'At the end of the month the long finger of the date star tips this rocker, whose far end pushes the 48-month wheel one step.', mr, { pos: [rk[0], rk[1], 3.9], L: 2, lp: 2, anchor: [-3.4, -0.8, 0] });
  R.monthRocker = mr;
  // skeleton calendar plate
  const cp = grp(mesh(G.ringGeo(15.2, 16.6, 0.3, { seg: 16, bevel: 0.06 }), M.rhodium));
  for (const [a, b, r] of [[[0, 15.6], GL, 0.5], [[14.9, -4.8], [DS[0] + 0.2, DS[1] - 0.2], 0.5], [[-15.6, 0.8], MC, 0.5], [[-11.4, 10.8], DY, 0.4]]) cp.add(mesh(G.chainGeo([{ x: a[0], y: a[1], r: 0.7 }, { x: b[0], y: b[1], r }], 0.3, { bevel: 0.06 }), M.rhodium));
  P('calPlate', 'Calendar bridge (skeletonised)', [g, 'frame'], 'Open-worked frame carrying the studs of the calendar stars and levers above the motion work.', cp, { pos: [0, 0, 2.92], L: 2, lp: 2, anchor: [-11.5, -11.2, 0], zref: 2.6 });
}

// ====================================================================== MINUTE REPEATER
function rackGeo(r, a0, a1, n, th) {
  const pts = [];
  for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * i / n, b = a0 + (a1 - a0) * (i + 0.72) / n; pts.push(G.polar(r, a), G.polar(r + 0.24, b)); }
  pts.push(G.polar(r, a1));
  const m = Math.max(4, Math.round(Math.abs(a1 - a0) * 10));
  for (let i = m; i >= 0; i--) pts.push(G.polar(r - 0.7, a0 + (a1 - a0) * i / m));
  return G.polyGeo(pts, th);
}
function repeater() {
  const g = 'repeater', { C } = POS;
  const z1 = 0.88, z2 = 1.2;
  // feeler directions (world) on the snails
  const fQ = 205 * D2R, fM = -38 * D2R;
  const qPts = [], mPts = [];
  for (let i = 0; i < 360; i += 3) {
    const phi = i * D2R;
    const q = Math.floor(((i + 360) % 360) / 90);
    qPts.push(G.polar(2.65 - q * 0.42, phi + fQ));
  }
  for (let i = 0; i < 360; i += 1.5) {
    const s = Math.min(14, Math.floor((i % 90) / 6));
    mPts.push(G.polar(2.35 - s * 0.085, i * D2R + fM));
  }
  const sn = grp(mesh(G.polyGeo(qPts, 0.22, { holes: [[0, 0, 0.32]] }), M.steelB), mesh(G.polyGeo(mPts, 0.2, { holes: [[0, 0, 0.32]] }), M.blued, 0, 0, z2 - z1 + 0.06), mesh(G.cylGeo(0.14, 0.5, 6), M.steel, 2.9 * Math.cos(2.2), 2.9 * Math.sin(2.2), 0.1));
  P('repSnails', 'Quarter snail & minute snail', [g], 'Stepped cams fixed to the cannon pinion, turning once an hour: 4 steps encode the quarters, 4 × 14 steps encode the minutes. The racks fall onto them to “read” the time by touch.', sn, { pos: [0, 0, z1], L: 1, lp: 1, anchor: [-1.9, -1.4, 0.3], zref: 0.4 });
  spin(sn, R.wCan, 0, 'hands');
  const HS = [-5.2, 2.7];
  POS.HS = HS;
  const fH = ang(HS, [-8.6, 5.2]);
  const hPts = [];
  for (let i = 0; i < 360; i += 3) { const k = Math.floor(i / 30); hPts.push(G.polar(1.75 - k * 0.095, i * D2R + fH)); }
  const hs = grp(mesh(G.polyGeo(G.starPts(12, 1.25, 1.95), 0.2, { holes: [[0, 0, 0.2]] }), M.steel), mesh(G.polyGeo(hPts, 0.22, { holes: [[0, 0, 0.2]] }), M.blued, 0, 0, z2 - z1), mesh(G.cylGeo(0.14, 0.8, 6), M.steel, 0, 0, -0.1));
  P('repHourSnail', 'Hour snail & 12-point star', [g], 'Twelve steps, one per hour. A pin on the quarter snail moves the star one point at each full hour; the hour rack falls onto the snail to count the hours.', hs, { pos: [HS[0], HS[1], z1], L: 1, lp: 1, anchor: [0.9, 1.0, 0.3], zref: 0.4 });
  R.hourSnail = hs;
  P('repStarJumper', 'Hour-star jumper', [g], 'Indexes the hour star.', mesh(G.chainGeo([{ x: -2.4, y: 6.9, r: 0.32 }, { x: -2.9, y: 5.8, r: 0.07 }, { x: -3.4, y: 4.7, r: 0.07 }, { x: -3.75, y: 4.0, r: 0.15 }], 0.18), M.spring), { pos: [0, 0, z1], L: 1, lp: 3, anchor: [-2.9, 5.8, 0], zref: 0.4 });
  // racks: built in rest pose; rotate about their pivots when reading
  const mkRack = (id, name, desc, pivot, feel, secA0, secA1, n, rSec) => {
    const o = grp(mesh(G.chainGeo([N(pivot, pivot, 0.5), N(feel, pivot, 0.2)], 0.22, { bevel: 0.04 }), M.steelB), mesh(rackGeo(rSec, secA0, secA1, n, 0.22), M.steelB), screw(0.32, 0.18, M.steel));
    o.children[2].position.z = 0.2;
    P(id, name, [g], desc, o, { pos: [pivot[0], pivot[1], z2], L: 1, lp: 1, anchor: [(feel[0] - pivot[0]) * 0.5, (feel[1] - pivot[1]) * 0.5, 0], zref: 0.9 });
    return o;
  };
  R.rackH = mkRack('repHourRack', 'Hour rack', 'Falls until its feeler meets the hour snail, exposing 1 to 12 teeth. As the strike train pulls it back, each tooth trips the low-note hammer once.', [-10.6, 6.9], [-8.9, 5.45], 2.0, 3.25, 12, 3.3);
  R.rackQ = mkRack('repQuarterRack', 'Quarter rack', 'Reads the quarter snail (0–3). Each of its teeth trips both hammers in quick succession: the double “ding-dong” of the quarters.', [-7.6, -6.4], [-3.3, -2.3], 3.3, 4.0, 3, 3.0);
  const sgn = (pivot, tip, target) => { const fx = tip[0] - pivot[0], fy = tip[1] - pivot[1]; return (-fy * (target[0] - tip[0]) + fx * (target[1] - tip[1])) > 0 ? 1 : -1; };
  R.rackSign = { H: sgn([-10.6, 6.9], [-8.9, 5.45], HS), Q: sgn([-7.6, -6.4], [-3.3, -2.3], C), M: sgn([7.4, -7.2], [2.75, -2.75], C) };
  R.hamSign = { low: sgn([-11.3, -7.2], [-13.55, -8.25], [-27, -16.5]), high: sgn([-12.9, -3.0], [-15.15, -4.25], [-30, -8.5]) };
  R.rackM = mkRack('repMinuteRack', 'Minute rack', 'Reads the 14-step minute snail and trips the high-note hammer once for every minute past the quarter.', [7.4, -7.2], [2.75, -2.75], -0.9, 0.35, 14, 3.1);
  // repeater spring barrel and winding lever (from the slide)
  const RB = [-12.3, -2.2];
  const rb = grp(mesh(G.ringGeo(1.55, 1.75, 0.6, { seg: 10 }), M.gold2), mesh(G.gearGeo(40, 1.9, 0.18), M.gold2, 0, 0, -0.2), mesh(G.cylGeo(0.3, 0.9, 8), M.steel));
  const rsp = G.ribbonGeo(120, 0.05, 0.4); G.ribbonUpdate(rsp, s => [0.35 + 1.15 * s, s * 9 * TAU]); rb.add(mesh(rsp, M.mainspring));
  P('repBarrel', 'Repeater spring barrel', [g], 'A second, small mainspring. The slide winds it by a fraction of a turn; as it runs down it drives the strike train. The time-keeping train is never touched.', rb, { pos: [RB[0], RB[1], 1.0], L: 1, lp: 1, anchor: [0, 1.6, 0] });
  R.repBarrel = rb;
  const wl = grp(mesh(G.chainGeo([{ x: 0, y: 0, r: 0.45 }, { x: 1.7, y: -0.6, r: 0.3 }, { x: 2.6, y: -2.4, r: 0.22 }], 0.22, { bevel: 0.04 }), M.steelB), mesh(G.chainGeo([{ x: 0, y: 0, r: 0.4 }, { x: -0.5, y: 1.6, r: 0.25 }], 0.22), M.steelB));
  P('repWindLever', 'Repeater winding rack-lever', [g], 'Connects the case slide to the repeater barrel and releases the racks.', wl, { pos: [-15.4, -0.2, 1.0], L: 1, lp: 2, anchor: [1.2, -0.4, 0] });
  R.repWindLever = wl;
  // ---- movement side: hammers, gongs, governor ----
  const zG1 = -3.95, zG2 = -4.45, RG = 16.25;
  const blockA = 236 * D2R;
  const g1 = grp(mesh(G.wireArcGeo(RG, blockA + 0.04, blockA + 322 * D2R, 0.14), M.gong));
  P('gongLow', 'Low gong', [g], 'Hardened-steel wire coiled almost fully round the movement and fixed only at its heel. The longer gong gives the lower note, struck for the hours.', g1, { pos: [0, 0, zG1], L: -3, lp: 1, anchor: [RG * Math.cos(1.9), RG * Math.sin(1.9), 0], zref: -3.4 });
  const g2 = grp(mesh(G.wireArcGeo(RG, blockA - 0.04, blockA - 196 * D2R, 0.14), M.gong));
  P('gongHigh', 'High gong', [g], 'A shorter gong tuned higher, struck for the minutes; both gongs in turn give the quarters.', g2, { pos: [0, 0, zG2], L: -3, lp: 1, anchor: [RG * Math.cos(2.9), RG * Math.sin(2.9), 0], zref: -4.6 });
  R.gongs = [g1, g2];
  const blk = grp(mesh(G.arcBandGeo(15.3, 16.75, blockA - 0.09, blockA + 0.09, 1.3, { bevel: 0.08 }), M.steel)); const bs = screw(0.4, 0.2, M.steel); bs.position.set(15.75 * Math.cos(blockA), 15.75 * Math.sin(blockA), -0.72); blk.add(bs);
  P('gongBlock', 'Gong heel (block)', [g], 'Steel block screwed to the plate in which both gongs are fixed; from here their vibration passes into the case.', blk, { pos: [0, 0, -4.2], L: -3, lp: 2, anchor: [15.6 * Math.cos(blockA), 15.6 * Math.sin(blockA), 0], zref: -3.9 });
  const mkHammer = (id, name, desc, pivot, head, z) => {
    const d = [head[0] - pivot[0], head[1] - pivot[1]], L = Math.hypot(d[0], d[1]);
    const o = grp(mesh(G.chainGeo([{ x: 0, y: 0, r: 0.6 }, { x: d[0] * 0.55, y: d[1] * 0.55, r: 0.5 }, { x: d[0], y: d[1], r: 0.62 }], 0.55, { bevel: 0.08 }), M.steel), screw(0.34, 0.2, M.steel), mesh(G.chainGeo([{ x: 0, y: 0, r: 0.3 }, { x: -d[1] / L * 2.2, y: d[0] / L * 2.2, r: 0.08 }, { x: -d[1] / L * 2.2 + d[0] * 0.5, y: d[0] / L * 2.2 + d[1] * 0.5, r: 0.08 }], 0.2), M.spring, 0, 0, 0.1));
    o.children[1].position.z = -0.38;
    P(id, name, [g], desc, o, { pos: [pivot[0], pivot[1], z], L: -3, lp: 1, anchor: [d[0] * 0.6, d[1] * 0.6, 0] });
    return o;
  };
  R.hamLow = mkHammer('hammerLow', 'Hour hammer (low note)', 'Polished steel hammer tripped by the hour rack. It strikes the low gong and rebounds at once, held just clear by its counter-spring so the gong rings freely.', [-11.3, -7.2], [-13.55, -8.25], -4.05);
  R.hamHigh = mkHammer('hammerHigh', 'Minute hammer (high note)', 'Strikes the high gong for the minutes and joins the hour hammer for the quarters.', [-12.9, -3.0], [-15.15, -4.25], -4.35);
  const gv = grp(mesh(G.chainGeo([{ x: -0.9, y: 0, r: 0.32 }, { x: 0, y: 0, r: 0.2 }, { x: 0.9, y: 0, r: 0.32 }], 0.3), M.gold), mesh(G.gearGeo(8, 0.28, 0.4, { style: 'pinion' }), M.steel, 0, 0, 0.4), mesh(G.cylGeo(0.08, 1.2, 6), M.steel, 0, 0, 0.2));
  P('governor', 'Strike governor', [g], 'Centrifugal regulator at the end of the strike train. Spinning fast, its weights fly out and brake it, giving the chimes an even tempo.', gv, { pos: [-12.2, 5.9, -4.0], L: -3, lp: 1, anchor: [0, 0.6, 0] });
  R.governor = gv;
  const gc = grp(mesh(G.chainGeo([{ x: -14.3, y: 7.6, r: 0.6 }, { x: -12.2, y: 5.9, r: 0.5 }], 0.25, { bevel: 0.05 }), M.bridge), jewel(0.2, 0.2));
  gc.children[1].position.set(-12.2, 5.9, -0.05);
  P('governorCock', 'Governor cock', [g, 'frame'], 'Small cock with the jewel of the governor.', gc, { pos: [0, 0, -4.42], L: -4, lp: 3, anchor: [-13.6, 7.0, 0] });
}
