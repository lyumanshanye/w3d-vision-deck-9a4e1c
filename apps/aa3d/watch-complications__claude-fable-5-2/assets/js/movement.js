// Base calibre: plate, barrel, going train, tourbillon escapement, bridges, winding, motion work, keyless works, rotor.
import { THREE, G, Z, M, P, mesh, grp, spin, meshPh, screw, jewel, wheel, root, TAU, D2R } from './core.js';

export const R = {};     // references used by the simulation
export const POS = {};   // axis positions (dial-side coordinates, mm)

const add2 = (a, r, deg) => [a[0] + r * Math.cos(deg * D2R), a[1] + r * Math.sin(deg * D2R)];
const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

export function buildBase() {
  const C = [0, 0], T = [0, -9];
  // ---- pitch radii from tooth counts and modules ----
  const mC = 0.105, rCenter = Z.center * mC / 2, rTP = Z.thirdPinion * mC / 2;
  const m3 = 0.10507, r3 = Z.third * m3 / 2, rCageP = Z.cagePinion * m3 / 2;
  const mB = 0.116667, rBar = Z.barrel * mB / 2, rCP = Z.centerPinion * mB / 2;
  const m4 = 0.08, r4 = Z.fourth * m4 / 2, rEP = Z.escPinion * m4 / 2;
  const W3 = G.meet(C, rCenter + rTP, T, r3 + rCageP, 1);
  const B = [(rBar + rCP) * Math.sin(42 * D2R), (rBar + rCP) * Math.cos(42 * D2R)];
  const D = add2(W3, r3 + rCageP, 20);   // chronograph driving pinion (seconds take-off)
  Object.assign(POS, { C, T, W3, B, D, rCenter, r3, rBar, r4, rEP, rCageP });
  const zS = -1.9;                 // stem axis height
  POS.zS = zS;

  // ================= MAIN PLATE =================
  {
    const s = new THREE.Shape(); s.absarc(0, 0, 17, 0, TAU, false);
    s.holes.push(G.circlePath(T[0], T[1], 3.6, 40));
    const slot = new THREE.Path(); slot.moveTo(12.3, -1.5); slot.lineTo(17.2, -1.5); slot.lineTo(17.2, 1.5); slot.lineTo(12.3, 1.5); slot.closePath(); s.holes.push(slot);
    for (const h of [[C, 0.5], [W3, 0.28], [B, 0.5], [D, 0.28], [[0, 9.2], 0.3]]) s.holes.push(G.circlePath(h[0][0], h[0][1], h[1], 12));
    const g = G.extrude(s, 1.2, 0.08, 24);
    P('plate', 'Main plate', ['frame'], 'Rhodium-plated brass foundation of the calibre. Every arbor pivots in it; decorated with perlage.', mesh(g, M.plate), { pos: [0, 0, 0], L: 0, lp: 1, anchor: [-13, -8.5, -0.6], side: 'both' });
  }

  // ================= BARREL & MAINSPRING =================
  {
    const drum = grp(
      mesh(G.ringGeo(5.15, 5.42, 1.9, { seg: 10 }), M.gold2, 0, 0, 0),
      mesh(G.gearGeo(Z.barrel, rBar, 0.4, { bore: 5.2 }), M.gold2, 0, 0, -0.25),
      mesh(G.discGeo(5.3, 0.16, { bore: 0.75 }), M.gold2, 0, 0, 0.95));
    const pBar = P('barrel', 'Mainspring barrel', ['power'], 'Drum that houses the mainspring. Its 96 teeth drive the centre pinion; one turn lasts 8 hours.', drum, { pos: [B[0], B[1], -1.8], L: -1, lp: 1, data: { teeth: Z.barrel, rev: 8 * 3600 }, anchor: [4.2, 3.2, -0.6] });
    const lid = mesh(G.discGeo(5.14, 0.16, { bore: 0.75, spokes: 4, hubR: 1.3, rimW: 0.5, spokeW: 1.1 }), M.gold2);
    const pLid = P('barrelLid', 'Barrel cover (open-worked)', ['power'], 'Snap-on lid of the barrel, cut out so the state of wind of the mainspring can be seen.', lid, { pos: [B[0], B[1], -2.78], L: -1, lp: 3 });
    R.barrelDrum = drum; R.barrelLid = lid;
    const ms = G.ribbonGeo(520, 0.11, 1.5);
    const msMesh = mesh(ms, M.mainspring);
    P('mainspring', 'Mainspring', ['power'], 'Coiled alloy ribbon storing the energy: 9 turns of development give a 72-hour power reserve. A slipping bridle protects it from over-winding.', msMesh, { pos: [B[0], B[1], -1.85], L: -1, lp: 1, anchor: [2.6, -2.6, -0.8], zref: -2.2 });
    R.mainspringGeo = ms;
    const arbor = grp(mesh(G.cylGeo(0.72, 1.7, 16), M.steel), mesh(G.cylGeo(0.3, 4.9, 12), M.steel, 0, 0, 0.35), mesh(G.polyGeo([[-0.3, -0.3], [0.3, -0.3], [0.3, 0.3], [-0.3, 0.3]], 0.5), M.steel, 0, 0, -1.95));
    P('barrelArbor', 'Barrel arbor', ['power', 'keyless'], 'Hooked core of the barrel. The ratchet wheel turns it to wind the spring from the inside.', arbor, { pos: [B[0], B[1], -1.8], L: -1, lp: 2, zref: -2.6 });
    R.barrelArbor = arbor;
    R.barrelSpin = [spin(drum, 0, 0), spin(lid, 0, 0)];
  }

  // ================= GOING TRAIN =================
  const wC = -TAU / 3600;                         // centre wheel: 1 rev/h, clockwise seen from the dial
  const wBar = -wC * Z.centerPinion / Z.barrel;
  const w3 = -wC * Z.center / Z.thirdPinion;
  const wCage = -w3 * Z.third / Z.cagePinion;     // = -TAU/60
  const wEscRel = wCage * Z.fourth / Z.escPinion; // relative to the cage
  Object.assign(R, { wC, wBar, w3, wCage, wEscRel });
  {
    // cage rotation phase is 0 (seconds hand reads 0 at t=0). Cage pinion tooth 0 at angle 0.
    const ph3 = meshPh(T, 0, Z.cagePinion, W3, Z.third);
    const third = wheel({ z: Z.third, r: r3, th: 0.2, spokes: 5, wz: 0, pin: { z: Z.thirdPinion, r: rTP, th: 0.5, dz: -0.45 }, arbor: { r: 0.13, z0: -2.2, z1: 0.5 } });
    P('thirdWheel', 'Third wheel', ['train'], 'Second mobile of the going train: 75 teeth with a 10-leaf pinion. Turns once every 7.5 minutes and drives the tourbillon carriage pinion.', third, { pos: [W3[0], W3[1], -0.95], L: -1, lp: 1, data: { teeth: Z.third, pinion: Z.thirdPinion, rev: 450 }, anchor: [-2.6, 1.6, 0] });
    spin(third, w3, ph3);
    // centre wheel phase 0; third pinion must mesh with it
    const phTP = meshPh(C, 0, Z.center, W3, Z.thirdPinion);
    third.userData.pinion.rotation.z = phTP - ph3;
    const center = wheel({ z: Z.center, r: rCenter, th: 0.24, spokes: 4, pin: { z: Z.centerPinion, r: rCP, th: 0.62, dz: -0.65 }, hub: { r: 0.42, th: 1.5, dz: -0.2 } });
    // barrel must mesh with centre pinion
    const phCP = 0.13; center.userData.pinion.rotation.z = phCP;
    P('centerWheel', 'Centre wheel', ['train'], 'Driven by the barrel through its 12-leaf pinion, it turns once per hour. Its hollow arbor carries the cannon pinion and lets the chronograph seconds arbor pass through.', center, { pos: [0, 0, -1.4], L: -1, lp: 1, data: { teeth: Z.center, pinion: Z.centerPinion, rev: 3600 }, anchor: [-3.2, 2.2, 0] });
    spin(center, wC, 0);
    const phBar = meshPh(C, phCP, Z.centerPinion, B, Z.barrel);
    R.barrelSpin[0].w = wBar; R.barrelSpin[0].ph = phBar; R.barrelSpin[1].w = wBar; R.barrelSpin[1].ph = phBar;
    // seconds take-off pinion for the chronograph (same leaf count as the cage pinion => 1 rev/min)
    const phD = meshPh(W3, ph3, Z.third, D, Z.chronoDrivePinion);
    R.wD = -w3 * Z.third / Z.chronoDrivePinion; R.phD = phD;
  }

  // ================= TOURBILLON (regulating organ) =================
  {
    const cage = new THREE.Group(); cage.position.set(T[0], T[1], 0); root.add(cage); R.cage = cage;
    R.cageSpin = spin(cage, wCage, 0);
    const mk = (id, name, groups, desc, obj, o) => P(id, name, groups, desc, obj, Object.assign({ parent: cage }, o));
    // fixed fourth wheel (does not rotate) on three pillars
    const f4 = grp(mesh(G.gearGeo(Z.fourth, r4, 0.2, { spokes: 3, hubR: 0.9, rimW: 0.3, spokeW: 0.42, bore: 0.62, spokeA: 0.5 }), M.gold));
    f4.add(mesh(G.ringGeo(0.62, 0.95, 0.9, { seg: 8 }), M.steel, 0, 0, 0.5));
    P('fourthWheel', 'Fixed fourth wheel', ['train', 'tourbillon'], 'In a tourbillon the fourth wheel is screwed to the plate and never turns. The escape pinion rolls around its 84 teeth as the carriage rotates.', f4, { pos: [T[0], T[1], -1.62], L: -1, lp: 1, data: { teeth: Z.fourth, rev: Infinity }, anchor: [-3.3, -0.6, 0], zref: -1.3 });
    // --- cage frame ---
    const dE = r4 + rEP, aE = -90 * D2R;
    const E = [dE * Math.cos(aE), dE * Math.sin(aE)];
    const Re = 1.75, span = 31.5 * D2R;
    const dEP = Re / Math.cos(span), dOP = 2.4, rRoll = 0.4, Lf = 2.0;
    const Pp = G.meet([0, 0], dOP, E, dEP, 1);
    Object.assign(POS, { E, Pp, Re, dE });
    const PA = [Math.PI / 2, 7 * Math.PI / 6, 11 * Math.PI / 6];
    const pil = PA.map(a => [4.85 * Math.cos(a), 4.85 * Math.sin(a)]);
    const lower = grp(mesh(G.ringGeo(4.5, 5.25, 0.25, { seg: 12, bevel: 0.05 }), M.steel));
    const armTo = (p, r0 = 0.42, r1 = 0.36) => mesh(G.chainGeo([{ x: 0, y: 0, r: r0 }, { x: p[0], y: p[1], r: r1 }], 0.25, { bevel: 0.05 }), M.steel);
    for (const a of PA) lower.add(armTo([4.85 * Math.cos(a), 4.85 * Math.sin(a)], 0.45, 0.26));
    lower.add(mesh(G.chainGeo([{ x: Pp[0], y: Pp[1], r: 0.34 }, { x: Pp[0] * 1.9, y: Pp[1] * 1.9, r: 0.25 }], 0.25, { bevel: 0.04 }), M.steel));
    lower.add(mesh(G.chainGeo([{ x: E[0], y: E[1], r: 0.36 }, { x: E[0] * 1.38, y: E[1] * 1.38, r: 0.3 }], 0.25, { bevel: 0.04 }), M.steel));
    lower.add(mesh(G.gearGeo(Z.cagePinion, rCageP, 0.55, { style: 'pinion' }), M.steel, 0, 0, 1.1));
    lower.add(mesh(G.cylGeo(0.2, 1.6, 10), M.steel, 0, 0, 1.0));
    mk('cageLower', 'Tourbillon carriage (lower frame) & pinion', ['tourbillon', 'escapement'], 'Lower frame of the rotating carriage with its 10-leaf pinion, driven by the third wheel. It makes one turn per minute and carries the small-seconds hand.', lower, { pos: [0, 0, -2.05], L: -1, lp: 1, data: { pinion: Z.cagePinion, rev: 60 }, anchor: [4.9, 1.7, 0] });
    const upper = grp();
    for (const p of pil) upper.add(armTo(p, 0.5, 0.24));
    for (const p of pil) upper.add(mesh(G.cylGeo(0.17, 2.3, 8), M.steel, p[0], p[1], 1.15));
    mk('cageUpper', 'Tourbillon carriage (upper bridge) & pillars', ['tourbillon', 'escapement'], 'Three-armed upper bridge of the carriage, held by pillars. It carries the balance jewel and the hairspring stud.', upper, { pos: [0, 0, -4.35], L: -1, lp: 2, anchor: [-4.2, 2.4, 0] });
    mk('jewCageTop', 'Balance jewel & shock setting', ['jewels', 'escapement'], 'Sprung jewel setting protecting the fine balance pivots against shocks.', grp(jewel(0.34, 0.3, true), mesh(G.chainGeo([{ x: -0.5, y: 0, r: 0.07 }, { x: 0, y: 0.34, r: 0.07 }, { x: 0.5, y: 0, r: 0.07 }], 0.06), M.gold, 0, 0, -0.17)), { pos: [0, 0, -4.52], L: -1, lp: 3 });
    for (let i = 0; i < 3; i++) mk('scrCage' + i, 'Carriage screw', ['screws'], 'Polished steel screw clamping the carriage bridge to its pillar.', screw(0.26, 0.16, M.steel), { pos: [pil[i][0], pil[i][1], -4.56], L: -1, lp: 3 });
    // --- escape wheel (rotates relative to the cage) ---
    const escPts = [];
    const pitchE = TAU / Z.esc, rrE = Re * 0.60;
    for (let i = 0; i < Z.esc; i++) {
      const a0 = i * pitchE;
      for (const [r, f] of [[rrE, -0.42], [Re * 0.80, -0.16], [Re, -0.10], [Re * 0.955, 0.0], [Re * 0.87, -0.045], [Re * 0.78, -0.02], [rrE, 0.2]]) escPts.push(G.polar(r, -(a0 + f * pitchE)));
    }
    // toe (locking corner) of tooth i is at local angle -(i*pitch)
    const escShape = G.shapeFromPts(escPts.slice().reverse());
    for (let i = 0; i < 5; i++) { const a = i * TAU / 5 + 0.3; const pts = []; for (let k = 0; k <= 6; k++) pts.push(new THREE.Vector2(...G.polar(rrE - 0.14, a - 0.42 + 0.84 * k / 6))); for (let k = 6; k >= 0; k--) pts.push(new THREE.Vector2(...G.polar(0.4, a - 0.3 + 0.6 * k / 6))); const pth = new THREE.Path(); pth.setFromPoints(pts); pth.closePath(); escShape.holes.push(pth); }
    const escW = grp(mesh(G.extrude(escShape, 0.14, 0, 4), M.steel), mesh(G.cylGeo(0.11, 1.5, 8), M.steel, 0, 0, 0.35));
    const escPin = mesh(G.gearGeo(Z.escPinion, rEP, 0.42, { style: 'pinion' }), M.steel, 0, 0, 0.9);
    escW.add(escPin);
    mk('escapeWheel', 'Escape wheel & pinion', ['escapement', 'train'], '20 club teeth in hardened steel. Each beat lets it advance half a tooth (9°): locked, released, impulse, locked again — 8 times per second. Its 7-leaf pinion rolls on the fixed fourth wheel.', escW, { pos: [E[0], E[1], -2.5], L: -1, lp: 1, data: { teeth: Z.esc, pinion: Z.escPinion, rev: 5 }, anchor: [1.2, -1.2, 0] });
    R.escWheel = escW; R.escPinion = escPin; R.escSpin = spin(escW, wEscRel, 0); POS.E_ang0 = 0;
    // pinion phase vs the fixed wheel (in the cage frame the fixed wheel turns at -wCage, phase 0)
    R.escPinPh = meshPh([0, 0], 0, Z.fourth, E, Z.escPinion);
    // --- pallet fork ---
    const bEP = ang(E, Pp);
    const sIn = [E[0] + (Re + 0.02) * Math.cos(bEP + span), E[1] + (Re + 0.02) * Math.sin(bEP + span)];
    const sOut = [E[0] + (Re + 0.02) * Math.cos(bEP - span), E[1] + (Re + 0.02) * Math.sin(bEP - span)];
    const aPO = ang(Pp, [0, 0]);
    const loc = (p) => [p[0] - Pp[0], p[1] - Pp[1]];
    const li = loc(sIn), lo = loc(sOut);
    const head = [Lf * Math.cos(aPO), Lf * Math.sin(aPO)];
    const perp = [-Math.sin(aPO), Math.cos(aPO)];
    const fork = grp(
      mesh(G.chainGeo([{ x: li[0] * 1.12, y: li[1] * 1.12, r: 0.13 }, { x: li[0] * 0.55, y: li[1] * 0.55, r: 0.15 }, { x: 0, y: 0, r: 0.24 }, { x: lo[0] * 0.55, y: lo[1] * 0.55, r: 0.15 }, { x: lo[0] * 1.12, y: lo[1] * 1.12, r: 0.13 }], 0.14), M.steel),
      mesh(G.chainGeo([{ x: 0, y: 0, r: 0.2 }, { x: head[0] * 0.8, y: head[1] * 0.8, r: 0.1 }], 0.14), M.steel),
      mesh(G.chainGeo([{ x: head[0] * 0.8, y: head[1] * 0.8, r: 0.09 }, { x: head[0] * 0.86 + perp[0] * 0.2, y: head[1] * 0.86 + perp[1] * 0.2, r: 0.065 }, { x: head[0] * 1.06 + perp[0] * 0.17, y: head[1] * 1.06 + perp[1] * 0.17, r: 0.045 }], 0.14), M.steel),
      mesh(G.chainGeo([{ x: head[0] * 0.8, y: head[1] * 0.8, r: 0.09 }, { x: head[0] * 0.86 - perp[0] * 0.2, y: head[1] * 0.86 - perp[1] * 0.2, r: 0.065 }, { x: head[0] * 1.06 - perp[0] * 0.17, y: head[1] * 1.06 - perp[1] * 0.17, r: 0.045 }], 0.14), M.steel),
      mesh(G.cylGeo(0.09, 1.3, 8), M.steel, 0, 0, 0));
    const stoneGeo = new THREE.BoxGeometry(0.5, 0.17, 0.2);
    const st1 = mesh(stoneGeo, M.ruby, li[0] * 1.02, li[1] * 1.02, 0, Math.atan2(li[1], li[0]) + 0.28);
    const st2 = mesh(stoneGeo, M.ruby, lo[0] * 1.02, lo[1] * 1.02, 0, Math.atan2(lo[1], lo[0]) - 0.28);
    fork.add(st1, st2);
    fork.add(mesh(G.cylGeo(0.035, 0.3, 6), M.gold, head[0] * 0.9, head[1] * 0.9, -0.2));
    mk('palletFork', 'Pallet fork (Swiss lever)', ['escapement'], 'Steel lever with two ruby pallets. It locks an escape tooth, is flicked aside by the impulse jewel, passes the impulse on to the balance and locks the next tooth. Horns and a guard pin keep it safe.', fork, { pos: [Pp[0], Pp[1], -2.5], L: -1, lp: 1, data: { jewels: 2 }, anchor: [0.4, 0.2, 0], zref: -2.75 });
    R.fork = fork;
    // which fork sign engages the entry stone?
    const engage = (psi) => { const c = Math.cos(psi), s = Math.sin(psi); const x = Pp[0] + li[0] * c - li[1] * s, y = Pp[1] + li[0] * s + li[1] * c; return Math.hypot(x - E[0], y - E[1]); };
    R.entrySign = engage(0.09) < engage(-0.09) ? 1 : -1;  // fork sign for which the entry stone dips into the wheel
    R.entryAngle = bEP + span; R.exitAngle = bEP - span;
    // banking pins
    const bank = grp();
    for (const s of [1, -1]) bank.add(mesh(G.cylGeo(0.07, 0.4, 8), M.steel, Pp[0] + head[0] * 0.55 + perp[0] * s * 0.36, Pp[1] + head[1] * 0.55 + perp[1] * s * 0.36, 0));
    mk('banking', 'Banking pins', ['escapement'], 'Two pins limiting the travel of the fork to about 10°. Between beats the fork rests against one of them, drawn there by the escape tooth.', bank, { pos: [0, 0, -2.4], L: -1, lp: 3, zref: -2.3, anchor: [Pp[0] + head[0] * 0.55, Pp[1] + head[1] * 0.55, 0] });
    // --- balance ---
    const aImp = ang([0, 0], Pp);
    const bal = grp(mesh(G.ringGeo(3.5, 4.0, 0.42, { seg: 12, bevel: 0.06 }), M.gold));
    for (let i = 0; i < 4; i++) { const a = aImp + Math.PI / 4 + i * Math.PI / 2; bal.add(mesh(G.chainGeo([{ x: 0, y: 0, r: 0.42 }, { x: 3.7 * Math.cos(a), y: 3.7 * Math.sin(a), r: 0.24 }], 0.2, { bevel: 0.04 }), M.gold, 0, 0, 0)); }
    const wGeo = G.cylGeo(0.2, 0.5, 8); wGeo.rotateY(Math.PI / 2);
    for (let i = 0; i < 8; i++) { const a = aImp + i * TAU / 8 + 0.2; const wm = mesh(wGeo, i % 2 ? M.gold2 : M.rose, 4.08 * Math.cos(a), 4.08 * Math.sin(a), 0, a); bal.add(wm); }
    bal.add(mesh(G.cylGeo(0.12, 2.9, 8), M.steel, 0, 0, 0.2));                       // staff
    bal.add(mesh(G.cylGeo(0.3, 0.3, 12), M.gold, 0, 0, -0.45));                       // collet
    const imp = mesh(G.cylGeo(0.085, 0.42, 3), M.ruby, rRoll * Math.cos(aImp), rRoll * Math.sin(aImp), 0.72, aImp);
    const rol = grp(mesh(G.cylGeo(0.52, 0.1, 16), M.steel, 0, 0, 0.52), mesh(G.cylGeo(0.24, 0.1, 12), M.steel, 0, 0, 0.72), imp, mesh(G.cylGeo(0.13, 0.5, 8), M.steel, 0, 0, 0.6));
    mk('roller', 'Roller & impulse jewel', ['escapement', 'lever'], 'Double roller on the balance staff. Its ruby impulse jewel enters the fork notch at every swing: first it unlocks the fork, then the fork pushes it — the impulse that keeps the balance swinging. The small safety roller works with the guard pin.', rol, { pos: [0, 0, -3.3], L: -1, lp: 1, zref: -2.95, anchor: [rRoll * Math.cos(aImp), rRoll * Math.sin(aImp), 0.72] });
    R.roller = rol;
    mk('balance', 'Balance wheel & staff', ['escapement'], 'Free-sprung balance with eight gold inertia weights, oscillating at 4 Hz (28,800 beats/h). Under it the roller carries the ruby impulse jewel that unlocks the fork and receives the impulse.', bal, { pos: [0, 0, -3.3], L: -1, lp: 1, data: { freq: 4 }, anchor: [-3.9, -1.0, 0] });
    R.balance = bal;
    const hs = G.ribbonGeo(360, 0.035, 0.16);
    mk('hairspring', 'Hairspring (balance spring)', ['escapement'], 'Blued spiral of 12 coils whose elasticity returns the balance to centre. It breathes — contracting and expanding — with every swing, fixing the period at 1/4 s.', mesh(hs, M.hair), { pos: [0, 0, -3.92], L: -1, lp: 1, anchor: [1.6, 1.6, 0] });
    R.hairGeo = hs; R.hairStudA = Math.PI / 2;
    const stud = grp(mesh(G.cylGeo(0.13, 0.5, 6), M.steel, 2.55 * Math.cos(R.hairStudA), 2.55 * Math.sin(R.hairStudA), 0.15));
    mk('stud', 'Hairspring stud', ['escapement'], 'Fixed point holding the outer end of the hairspring on the carriage.', stud, { pos: [0, 0, -4.15], L: -1, lp: 3, anchor: [2.55 * Math.cos(R.hairStudA), 2.55 * Math.sin(R.hairStudA), 0] });
    for (const [id, p, z, nm] of [['jewEscL', E, -2.05, 'Escape wheel jewel'], ['jewForkL', Pp, -2.05, 'Pallet arbor jewel'], ['jewBalL', [0, 0], -2.05, 'Balance lower jewel']])
      mk(id, nm, ['jewels', 'escapement'], 'Synthetic ruby bearing: near-frictionless and wear-free pivot hole.', jewel(0.24, 0.26), { pos: [p[0], p[1], z - 0.02], L: -1, lp: 3, zref: -1.9 });
    // escape/pallet cock on the cage (upper pivots)
    const pc = grp(mesh(G.chainGeo([{ x: pil[2][0], y: pil[2][1], r: 0.3 }, { x: E[0] * 1.02, y: E[1] * 1.02, r: 0.3 }, { x: Pp[0], y: Pp[1], r: 0.28 }], 0.2, { bevel: 0.04 }), M.steel), jewel(0.2, 0.22), jewel(0.2, 0.22));
    pc.children[1].position.set(E[0], E[1], -0.03); pc.children[2].position.set(Pp[0], Pp[1], -0.03);
    mk('palletCock', 'Escapement cock (in the carriage)', ['tourbillon', 'escapement', 'frame'], 'Small bridge inside the carriage holding the upper jewels of the escape wheel and the pallet fork.', pc, { pos: [0, 0, -2.98], L: -1, lp: 3, anchor: [E[0], E[1], 0], zref: -2.95 });
    // small seconds hand rides on the carriage (dial side)
    const sh = grp(mesh(G.polyGeo([[-0.09, 0], [-0.03, 2.9], [0.03, 2.9], [0.09, 0], [0.13, -0.9], [-0.13, -0.9]], 0.08), M.bluedHand), mesh(G.cylGeo(0.26, 0.14, 14), M.bluedHand), mesh(G.cylGeo(0.1, 5.4, 8), M.steel, 0, 0, -2.8));
    mk('secondsHand', 'Small seconds hand (on the carriage)', ['hands', 'tourbillon', 'train'], 'Fitted to the carriage arbor, it shows running seconds at 6 o’clock: 8 small steps per second.', sh, { pos: [0, 0, 4.8], L: 4, lp: 1, side: 'dial', anchor: [0, 2.2, 0] });
    R.secondsHand = sh;
  }
  // tourbillon cock (fixed, movement side) and dial-side bar
  {
    const g = grp(mesh(G.chainGeo([{ x: -9.6, y: -10.6, r: 1.5 }, { x: -5.4, y: -9.7, r: 0.72 }, { x: 0, y: -9, r: 0.8 }, { x: 5.4, y: -9.7, r: 0.72 }, { x: 9.6, y: -10.6, r: 1.5 }], 0.45, { bevel: 0.1, holes: [[0, -9, 0.34]] }), M.steel));
    P('tourbCock', 'Tourbillon bridge', ['tourbillon', 'frame'], 'Black-polished steel bridge spanning the carriage and holding its upper pivot.', g, { pos: [0, 0, -4.9], L: -2, lp: 1, anchor: [-7.6, -10.2, 0] });
    P('jewTourb', 'Carriage jewel (in gold chaton)', ['jewels', 'tourbillon'], 'Ruby bearing of the carriage, set in a polished gold chaton held by the bridge.', jewel(0.34, 0.34, true), { pos: [0, -9, -4.95], L: -2, lp: 2, zref: -5.3 });
    for (const [i, x] of [[0, -9.6], [1, 9.6]]) {
      P('scrTourb' + i, 'Bridge screw', ['screws'], 'Heat-blued steel screw securing a bridge to the main plate.', screw(0.5, 0.24), { pos: [x, -10.6, -5.2], L: -2, lp: 3, zref: -5.6 });
      P('pilTourb' + i, 'Bridge pillar', ['frame'], 'Steel pillar raising the tourbillon bridge above the carriage.', mesh(G.cylGeo(0.85, 4.0, 14), M.steelB), { pos: [x, -10.6, -2.65], L: -1, lp: 3 });
    }
    const bar = grp(mesh(G.chainGeo([{ x: -4.6, y: -9, r: 0.6 }, { x: 0, y: -9, r: 0.45 }, { x: 4.6, y: -9, r: 0.6 }], 0.3, { bevel: 0.06 }), M.steel), jewel(0.26, 0.26, true));
    bar.children[1].position.set(0, -9, 0.05);
    P('tourbBar', 'Carriage lower bridge (dial side)', ['tourbillon', 'frame'], 'Slim bar across the plate opening carrying the lower jewel of the carriage; the seconds arbor passes through it.', bar, { pos: [0, 0, 0.78], L: 1, lp: 2, anchor: [3.8, -9, 0] });
  }

  // ================= BRIDGES, JEWELS, SCREWS =================
  {
    const zBr = -3.225;
    // barrel bridge
    const bb = grp(mesh(G.chainGeo([{ x: 13.6, y: 4.2, r: 2.3 }, { x: 9.2, y: 5.6, r: 2.6 }, { x: B[0], y: B[1], r: 2.9 }, { x: 3.4, y: 10.6, r: 2.6 }, { x: 4.4, y: 14.2, r: 1.9 }], 0.55, { bevel: 0.1, holes: [[B[0], B[1], 0.5]] }), M.bridge));
    P('barrelBridge', 'Barrel bridge', ['frame', 'power'], 'Holds the upper pivot of the barrel arbor and carries the ratchet wheel, click and winding wheels. Finished with Geneva stripes and polished bevels.', bb, { pos: [0, 0, zBr], L: -2, lp: 1, anchor: [9.5, 6.0, 0] });
    // centre / third wheel bridge (finger bridge)
    const tb = grp(mesh(G.chainGeo([{ x: -13.6, y: 1.5, r: 2.2 }, { x: -6.5, y: 0.6, r: 1.15 }, { x: 0, y: 0, r: 1.25 }, { x: W3[0] + 0.35, y: W3[1] + 0.3, r: 0.9 }], 0.55, { bevel: 0.1, holes: [[0, 0, 0.36], [W3[0], W3[1], 0.2]] }), M.bridge));
    P('trainBridge', 'Train bridge', ['frame', 'train'], 'Finger bridge carrying the upper jewels of the centre and third wheels.', tb, { pos: [0, 0, zBr], L: -2, lp: 1, anchor: [-9.5, 1.0, 0] });
    // chronograph drive cock
    const dc = grp(mesh(G.chainGeo([{ x: 13.4, y: -5.4, r: 1.7 }, { x: 9.4, y: -4.2, r: 0.95 }, { x: D[0], y: D[1], r: 0.95 }], 0.55, { bevel: 0.1, holes: [[D[0], D[1], 0.2]] }), M.bridge));
    P('driveCock', 'Seconds-pinion cock', ['frame', 'chrono'], 'Cock holding the 10-leaf seconds pinion driven by the third wheel; its arbor carries the chronograph driving wheel.', dc, { pos: [0, 0, zBr], L: -2, lp: 2, anchor: [11.0, -4.7, 0] });
    // jewels (upper, in bridges) and lower (in plate)
    const J = [['jewCenterU', C, zBr - 0.2, 'Centre wheel jewel', true, -2], ['jewThirdU', W3, zBr - 0.2, 'Third wheel jewel', true, -2], ['jewDriveU', D, zBr - 0.2, 'Seconds-pinion jewel', true, -2],
      ['jewThirdL', W3, -0.5, 'Third wheel jewel (plate)', false, 0], ['jewDriveL', D, -0.5, 'Seconds-pinion jewel (plate)', false, 0], ['jewBarrelU', B, zBr - 0.2, 'Barrel arbor bearing', false, -2]];
    for (const [id, p, z, nm, ch, L] of J) P(id, nm, ['jewels'], 'Synthetic ruby bearing pressed into the bridge or plate. Its oil sink keeps a drop of lubricant at the pivot.', jewel(ch ? 0.36 : 0.3, 0.3, ch), { pos: [p[0], p[1], z], L, lp: id === 'jewCenterU' ? 1 : 3, zref: z - 0.3 });
    const S = [['scrBB0', 13.9, 4.6], ['scrBB1', 4.3, 14.3], ['scrBB2', 9.0, 8.2], ['scrTB0', -14.2, 2.4], ['scrTB1', -13.2, 0.4], ['scrDC0', 13.7, -5.5]];
    for (const [id, x, y] of S) P(id, 'Bridge screw', ['screws'], 'Heat-blued steel screw (blued at about 290 °C) securing a bridge to the main plate.', screw(0.52, 0.24), { pos: [x, y, zBr - 0.36], L: -2, lp: id === 'scrTB0' ? 1 : 3, zref: zBr - 0.8 });
    // seconds take-off pinion
    const dp = grp(mesh(G.gearGeo(Z.chronoDrivePinion, rCageP, 0.5, { style: 'pinion' }), M.steel), mesh(G.cylGeo(0.12, 4.4, 8), M.steel, 0, 0, -1.6));
    P('drivePinion', 'Seconds take-off pinion', ['train', 'chrono'], 'A 10-leaf pinion meshing with the third wheel. Like the carriage pinion it turns once a minute, giving the chronograph its drive without touching the tourbillon.', dp, { pos: [D[0], D[1], -0.95], L: -1, lp: 2, data: { pinion: Z.chronoDrivePinion, rev: 60 } });
    spin(dp, R.wD, R.phD);
  }

  // ================= WINDING: ratchet, crown wheel, click, keyless works =================
  {
    const zW = -3.72, mW = 0.18, rRat = Z.ratchet * mW / 2, rCw = Z.crownWheel * mW / 2;
    const Kc = [B[0] + Math.sqrt((rRat + rCw) ** 2 - B[1] ** 2), 0];
    POS.Kc = Kc; POS.rRat = rRat; POS.rCw = rCw;
    const rat = grp(mesh(G.gearGeo(Z.ratchet, rRat, 0.28, { style: 'wolf', spokes: 5, hubR: 1.4, rimW: 0.9, spokeW: 1.0, bore: 0.3 }), M.steel), screw(0.7, 0.2, M.steel));
    rat.children[1].position.z = -0.2;
    P('ratchet', 'Ratchet wheel', ['keyless', 'power'], 'Square-fitted on the barrel arbor. Turning it (by crown or rotor) coils the mainspring; the click stops it running back. 60 wolf teeth.', rat, { pos: [B[0], B[1], zW], L: -2, lp: 1, data: { teeth: Z.ratchet }, anchor: [-3.5, 2.5, 0], zref: zW - 0.6 });
    R.ratchet = rat; R.ratchetPh = 0;
    const cw = grp(mesh(G.gearGeo(Z.crownWheel, rCw, 0.28, { style: 'wolf', bore: 1.1 }), M.steel), mesh(G.ringGeo(0.35, 1.25, 0.34, { seg: 8 }), M.steelB), screw(0.62, 0.2, M.steel));
    cw.children[2].position.z = -0.22;
    P('crownWheel', 'Crown wheel', ['keyless'], 'Transmission wheel lying flat on the barrel bridge. It turns the rotation of the stem through 90° and passes it to the ratchet wheel.', cw, { pos: [Kc[0], Kc[1], zW], L: -2, lp: 1, data: { teeth: Z.crownWheel }, anchor: [2.0, -2.6, 0], zref: zW - 0.6 });
    R.crownWheel = cw; R.crownWheelPh = meshPh(B, 0, Z.ratchet, Kc, Z.crownWheel);
    // click and spring
    const ck = add2(B, rRat + 1.05, 118);
    const aCk = ang(ck, B);
    const click = grp(mesh(G.chainGeo([{ x: 0, y: 0, r: 0.5 }, { x: 0.95 * Math.cos(aCk + 0.5), y: 0.95 * Math.sin(aCk + 0.5), r: 0.16 }], 0.28, { bevel: 0.05 }), M.steel), screw(0.32, 0.18, M.steel));
    click.children[1].position.z = -0.2;
    P('click', 'Click (pawl)', ['keyless', 'power'], 'Spring-loaded pawl that drops into the ratchet teeth, letting the wheel turn only in the winding direction. It makes the ticking sound when you wind.', click, { pos: [ck[0], ck[1], zW], L: -2, lp: 1, anchor: [0, 0.3, 0], zref: zW - 0.6 });
    R.click = click;
    const cs = mesh(G.chainGeo([{ x: ck[0] + 0.3, y: ck[1] + 0.6, r: 0.07 }, { x: ck[0] + 1.2, y: ck[1] + 1.9, r: 0.07 }, { x: ck[0] + 3.2, y: ck[1] + 2.2, r: 0.07 }, { x: ck[0] + 4.4, y: ck[1] + 1.4, r: 0.3 }], 0.2), M.spring);
    P('clickSpring', 'Click spring', ['keyless'], 'Fine wire spring pressing the click against the ratchet wheel.', cs, { pos: [0, 0, zW], L: -2, lp: 3, anchor: [ck[0] + 2.2, ck[1] + 2.1, 0], zref: zW - 0.6 });

    // stem assembly (axis = x) : parts slide / explode along the stem axis
    const rot = (g) => { g.rotateY(Math.PI / 2); return g; };
    const stemG = grp(mesh(rot(new THREE.CylinderGeometry(0.42, 0.42, 10.6, 10).rotateX(Math.PI / 2)), M.steel, 17.9, 0, 0), mesh(rot(new THREE.CylinderGeometry(0.28, 0.28, 1.4, 4).rotateX(Math.PI / 2)), M.steelB, 14.4, 0, 0));
    P('stem', 'Winding stem', ['keyless'], 'Steel shaft linking crown and movement. Its square section drives the sliding pinion; a groove receives the setting-lever stud.', stemG, { pos: [0, 0, zS], L: 0, lp: 2, exv: [16, 0, 0], anchor: [18.5, 0, 0] });
    const wp = grp(mesh(rot(G.gearGeo(Z.windPinion, 1.45, 1.0, { style: 'wheel', bore: 0.42 })), M.steel));
    P('windPinion', 'Winding pinion', ['keyless'], 'Turns freely on the stem; its radial teeth drive the crown wheel, its Breguet (ratchet) teeth are driven by the sliding pinion when winding.', wp, { pos: [Kc[0] + rCw, 0, zS], L: 0, lp: 1, exv: [9.5, 0, 0], data: { teeth: Z.windPinion }, anchor: [0, 1.4, 0] });
    const sp = grp(mesh(rot(G.gearGeo(Z.slidePinion, 0.92, 0.5, { style: 'ratchet', bore: 0.3 })), M.steel, 0.55, 0, 0), mesh(rot(G.cylGeo(0.62, 0.5, 10)), M.steel, 0, 0, 0), mesh(rot(G.gearGeo(12, 0.82, 0.45, { style: 'fine', bore: 0.3 })), M.steel, -0.52, 0, 0));
    P('slidePinion', 'Sliding pinion (clutch)', ['keyless'], 'Slides on the square of the stem. Pushed outward it couples with the winding pinion; pulled inward by the yoke its crown teeth engage the setting wheel to set the hands.', sp, { pos: [Kc[0] + rCw - 1.6, 0, zS], L: 0, lp: 1, exv: [5.5, 0, 0], anchor: [0, -1.2, 0] });
    R.stem = stemG; R.windPinion = wp; R.slidePinion = sp; R.slideX0 = Kc[0] + rCw - 1.6;
    // dial-side keyless levers
    const slP = [14.3, 2.9], yP = [11.9, -3.6];
    const sl = grp(mesh(G.chainGeo([{ x: 0, y: 0, r: 0.55 }, { x: 1.9, y: -2.2, r: 0.42 }], 0.35, { bevel: 0.05 }), M.steel), mesh(G.chainGeo([{ x: 0, y: 0, r: 0.5 }, { x: -2.3, y: -0.8, r: 0.3 }], 0.35, { bevel: 0.05 }), M.steel), mesh(G.cylGeo(0.18, 2.6, 8), M.steel, 1.9, -2.2, -1.3), screw(0.36, 0.2, M.steel));
    sl.children[3].position.z = 0.25;
    P('setLever', 'Setting lever', ['keyless'], 'Its stud sits in the stem groove. Pulling the crown rocks the lever, which pushes the yoke and so shifts the sliding pinion from winding to hand-setting.', sl, { pos: [slP[0], slP[1], 0.85], L: 1, lp: 1, anchor: [-1.0, -0.3, 0] });
    R.setLever = sl;
    const yk = grp(mesh(G.chainGeo([{ x: 0, y: 0, r: 0.5 }, { x: 1.0, y: 2.2, r: 0.36 }, { x: 2.2, y: 3.4, r: 0.3 }], 0.3, { bevel: 0.05 }), M.steel), mesh(G.cylGeo(0.16, 2.9, 8), M.steel, 2.2, 3.5, -1.45), screw(0.34, 0.2, M.steel));
    yk.children[2].position.z = 0.22;
    P('yoke', 'Yoke (clutch lever)', ['keyless'], 'Lever whose tip rides in the groove of the sliding pinion and moves it along the stem.', yk, { pos: [yP[0], yP[1], 0.85], L: 1, lp: 1, anchor: [0.5, 1.0, 0] });
    R.yoke = yk;
    P('yokeSpring', 'Yoke spring', ['keyless'], 'Keeps the yoke — and the sliding pinion — pressed into the winding position.', mesh(G.chainGeo([{ x: 10.9, y: -5.6, r: 0.3 }, { x: 12.8, y: -5.0, r: 0.08 }, { x: 14.6, y: -2.9, r: 0.08 }, { x: 14.7, y: -1.0, r: 0.08 }], 0.25), M.spring), { pos: [0, 0, 0.85], L: 1, lp: 3, anchor: [13.2, -4.6, 0] });
    P('setJumper', 'Setting-lever jumper (cover plate)', ['keyless'], 'Spring plate with two notches that index the setting lever in its winding and setting positions and hold the keyless works down.', grp(mesh(G.chainGeo([{ x: 11.0, y: 4.3, r: 0.75 }, { x: 13.0, y: 4.6, r: 0.55 }, { x: 15.4, y: 3.6, r: 0.5 }], 0.22, { bevel: 0.04 }), M.steelB), mesh(G.chainGeo([{ x: 13.0, y: 4.6, r: 0.12 }, { x: 12.3, y: 2.6, r: 0.1 }, { x: 12.4, y: 1.9, r: 0.16 }], 0.22), M.steelB)), { pos: [0, 0, 1.25], L: 1, lp: 3, anchor: [11.6, 4.4, 0] });
    P('scrSetJ', 'Keyless-cover screw', ['screws'], 'Polished steel screw holding the setting-lever jumper.', screw(0.38, 0.2, M.steel), { pos: [11.0, 4.3, 1.45], L: 1, lp: 3 });
  }

  // ================= MOTION WORK (under the dial) =================
  {
    const mM = 0.1, rCan = Z.cannon * mM / 2, rMW = Z.minuteWheel * mM / 2, dCM = rCan + rMW;
    const mH = 2 * dCM / (Z.minutePinion + Z.hour), rMP = Z.minutePinion * mH / 2, rHW = Z.hour * mH / 2;
    const rS1 = Z.set1 * mM / 2, rS2 = Z.set2 * mM / 2, rS3 = Z.set3 * mM / 2;
    const S1 = [12.25, -1.15], S2 = add2(S1, rS1 + rS2, 188), S3 = add2(S2, rS2 + rS3, 181);
    const MW = G.meet(C, dCM, S3, rS3 + rMW, 1);
    Object.assign(POS, { MW, S1, S2, S3, rHW });
    const wCan = -TAU / 3600, wMW = -wCan * Z.cannon / Z.minuteWheel, wH = -wMW * Z.minutePinion / Z.hour;
    Object.assign(R, { wCan, wMW, wH });
    const can = grp(mesh(G.gearGeo(Z.cannon, rCan, 0.6, { style: 'pinion', bore: 0.3 }), M.steel, 0, 0, 0), mesh(G.ringGeo(0.3, 0.42, 4.6, { seg: 6 }), M.steel, 0, 0, 1.4));
    P('cannonPinion', 'Cannon pinion', ['motion'], 'Friction-fitted on the centre arbor, so the hands can be set without disturbing the train. Carries the minute hand and drives the minute wheel (12 leaves).', can, { pos: [0, 0, 1.9], L: 1, lp: 1, data: { pinion: Z.cannon, rev: 3600 }, zref: 2.3, anchor: [0.5, 0.5, 0.4] });
    const sCan = spin(can, wCan, 0, 'hands');
    const phMW = meshPh(C, 0, Z.cannon, MW, Z.minuteWheel);
    const mw = wheel({ z: Z.minuteWheel, r: rMW, th: 0.2, spokes: 4, mat: M.gold, pin: { z: Z.minutePinion, r: rMP, th: 0.6, dz: 0.4, mat: M.steel }, arbor: { r: 0.12, z0: -1.2, z1: 0.8 } });
    P('minuteWheel', 'Minute wheel & pinion', ['motion'], 'Intermediate mobile of the motion work: 36 teeth driven by the cannon pinion, with a 10-leaf pinion driving the hour wheel. Together they give the 12 : 1 reduction.', mw, { pos: [MW[0], MW[1], 1.75], L: 1, lp: 1, data: { teeth: Z.minuteWheel, pinion: Z.minutePinion, rev: 10800 }, anchor: [1.2, -1.2, 0] });
    spin(mw, wMW, phMW, 'hands');
    const phH = meshPh(MW, phMW + 0, Z.minutePinion, C, Z.hour);
    const hw = grp(mesh(G.gearGeo(Z.hour, rHW, 0.22, { bore: 0.46, spokes: 4, hubR: 0.75, rimW: 0.25, spokeW: 0.3 }), M.gold), mesh(G.ringGeo(0.46, 0.62, 3.0, { seg: 6 }), M.gold, 0, 0, 1.45), mesh(G.gearGeo(Z.hourGear, 1.2, 0.22, { bore: 0.6 }), M.gold, 0, 0, 0.45));
    P('hourWheel', 'Hour wheel', ['motion'], 'Rides freely on the cannon pinion and carries the hour hand: 40 teeth, one turn in 12 hours. A second 24-tooth gear on its pipe feeds the calendar and the second time zone.', hw, { pos: [0, 0, 2.3], L: 1, lp: 1, data: { teeth: Z.hour, rev: 43200 }, zref: 2.9, anchor: [-1.5, 0.9, 0] });
    spin(hw, wH, phH, 'hands');
    R.hourGearPh = 0; hw.children[2].rotation.z = -phH;   // 24-tooth gear: tooth 0 at world angle = hour angle
    // setting wheels
    const phS3 = meshPh(MW, phMW, Z.minuteWheel, S3, Z.set3), wS3 = -wMW * Z.minuteWheel / Z.set3;
    const phS2 = meshPh(S3, phS3, Z.set3, S2, Z.set2), wS2 = -wS3 * Z.set3 / Z.set2;
    const phS1 = meshPh(S2, phS2, Z.set2, S1, Z.set1), wS1 = -wS2 * Z.set2 / Z.set1;
    const s3 = wheel({ z: Z.set3, r: rS3, th: 0.2, spokes: 4, mat: M.steelB, arbor: { r: 0.14, z0: -1.1, z1: 0.2 } });
    P('setWheel3', 'Intermediate setting wheel', ['keyless', 'motion'], 'Last wheel of the setting train, permanently in mesh with the minute wheel.', s3, { pos: [S3[0], S3[1], 1.75], L: 1, lp: 2, data: { teeth: Z.set3 } });
    spin(s3, wS3, phS3, 'hands');
    const s2 = wheel({ z: Z.set2, r: rS2, th: 0.2, spokes: 4, mat: M.steelB, arbor: { r: 0.14, z0: -1.1, z1: 0.2 } });
    P('setWheel2', 'Intermediate setting wheel', ['keyless', 'motion'], 'Carries the motion of the setting wheel across the plate to the minute wheel.', s2, { pos: [S2[0], S2[1], 1.75], L: 1, lp: 3, data: { teeth: Z.set2 } });
    spin(s2, wS2, phS2, 'hands');
    const s1 = grp(mesh(G.gearGeo(Z.set1, rS1, 3.3, { style: 'pinion' }), M.steel, 0, 0, -1.5));
    P('setWheel1', 'Setting wheel', ['keyless', 'motion'], 'Tall pinion passing through the plate: the crown teeth of the sliding pinion engage it when the crown is pulled, linking the stem to the hands.', s1, { pos: [S1[0], S1[1], 1.75], L: 1, lp: 1, data: { teeth: Z.set1 }, anchor: [0, -0.9, 0] });
    spin(s1, wS1, phS1, 'hands');
  }

  // ================= AUTOMATIC WINDING: peripheral rotor =================
  {
    const Rr = 17.4, mR = 2 * Rr / Z.rotorRing;
    const s = new THREE.Shape(); s.absarc(0, 0, 18.25, 0, TAU, false);
    const hp = new THREE.Path(); hp.setFromPoints(G.gearPts(Z.rotorRing, Rr, { style: 'fine' }).map(p => new THREE.Vector2(p[0], p[1]))); hp.closePath(); s.holes.push(hp);
    const ring = mesh(G.extrude(s, 0.3, 0, 40), M.steelB);
    const mass = mesh(G.arcBandGeo(17.75, 19.15, -72 * D2R, 72 * D2R, 1.5, { bevel: 0.12 }), M.rotor, 0, 0, 0.1);
    const rotor = grp(ring, mass);
    P('rotor', 'Peripheral winding rotor', ['auto'], '22-carat gold mass on a toothed ring orbiting the calibre, so nothing hides the movement. Every swing of the wrist turns it; its 180 internal teeth feed the automatic winding train.', rotor, { pos: [0, 0, -4.56], L: -4, lp: 1, data: { teeth: Z.rotorRing }, anchor: [18.4 * Math.cos(-0.5), 18.4 * Math.sin(-0.5), 0] });
    R.rotor = rotor;
    const rollers = grp();
    for (let i = 0; i < 3; i++) { const a = (95 + i * 120) * D2R; rollers.add(mesh(G.cylGeo(0.36, 0.34, 12), M.steel, 16.95 * Math.cos(a), 16.95 * Math.sin(a), 0)); rollers.add(mesh(G.cylGeo(0.14, 0.5, 8), M.blued, 16.95 * Math.cos(a), 16.95 * Math.sin(a), -0.05)); }
    P('rotorRollers', 'Rotor guide rollers', ['auto'], 'Three ball-bearing rollers on the edge of the plate guiding the rotor ring.', rollers, { pos: [0, 0, -4.56], L: -3, lp: 3, anchor: [16.95 * Math.cos(95 * D2R), 16.95 * Math.sin(95 * D2R), 0] });
    // reduction train to the ratchet wheel
    const rA4p = Z.aw4p * 0.18 / 2;
    const A4 = add2(B, POS.rRat + rA4p, 75);
    const m4w = 0.07, rA4 = Z.aw4 * m4w / 2, rA3p = Z.aw3p * m4w / 2;
    const A3 = add2(A4, rA4 + rA3p, 40);
    const m3w = 0.06, rA3 = Z.aw3 * m3w / 2, rA2p = Z.aw2p * m3w / 2, rA2 = Z.aw2 * m3w / 2, rA1p = Z.aw1p * m3w / 2;
    const A2 = add2(A3, rA3 + rA2p, -20);
    const rA1 = Z.aw1 * mR / 2;
    const A1 = G.meet(C, Rr - rA1, A2, rA2 + rA1p, -1);
    POS.A = [A1, A2, A3, A4];
    const zz = [-4.56, -4.56, -4.28, -4.0];
    const a4 = wheel({ z: Z.aw4, r: rA4, th: 0.18, spokes: 4, mat: M.gold, pin: { z: Z.aw4p, r: rA4p, th: 0.36, dz: 0.28 }, arbor: { r: 0.1, z0: -0.2, z1: 0.8 } });
    const a3 = wheel({ z: Z.aw3, r: rA3, th: 0.18, spokes: 4, mat: M.gold, pin: { z: Z.aw3p, r: rA3p, th: 0.4, dz: 0.28 }, arbor: { r: 0.1, z0: -0.2, z1: 1.0 } });
    const a2 = wheel({ z: Z.aw2, r: rA2, th: 0.18, spokes: 4, mat: M.gold, pin: { z: Z.aw2p, r: rA2p, th: 0.4, dz: 0.28 }, arbor: { r: 0.1, z0: -0.2, z1: 1.3 } });
    const a1 = wheel({ z: Z.aw1, r: rA1, th: 0.3, style: 'pinion', mat: M.steel, pin: { z: Z.aw1p, r: rA1p, th: 0.3, dz: 0.0 }, arbor: { r: 0.1, z0: -0.2, z1: 1.2 } });
    a1.userData.pinion.position.z = 0.0; a1.userData.wheel.position.z = 0.0;
    P('autoWheel4', 'Winding driving wheel', ['auto'], 'Last wheel of the automatic train; its pinion turns the ratchet wheel. Overall reduction: about 259 rotor turns for one turn of the barrel arbor.', a4, { pos: [A4[0], A4[1], zz[3]], L: -3, lp: 2, data: { teeth: Z.aw4, pinion: Z.aw4p } });
    P('autoWheel3', 'Reduction wheel', ['auto'], 'Second reduction stage of the automatic winding train.', a3, { pos: [A3[0], A3[1], zz[2]], L: -3, lp: 3, data: { teeth: Z.aw3, pinion: Z.aw3p } });
    P('autoWheel2', 'Reverser wheel', ['auto'], 'Pawl-fitted reverser: whichever way the rotor swings, the train below it always winds in the same direction.', a2, { pos: [A2[0], A2[1], zz[1]], L: -3, lp: 2, data: { teeth: Z.aw2, pinion: Z.aw2p } });
    P('autoWheel1', 'Rotor pinion', ['auto'], 'Pinion engaging the internal teeth of the rotor ring.', a1, { pos: [A1[0], A1[1], zz[0]], L: -3, lp: 3, data: { teeth: Z.aw1 } });
    // ratios relative to the ratchet (arbor) angle
    const kA4 = -Z.ratchet / Z.aw4p, kA3 = -kA4 * Z.aw4 / Z.aw3p, kA2 = -kA3 * Z.aw3 / Z.aw2p, kA1 = -kA2 * Z.aw2 / Z.aw1p, kRotor = kA1 * Z.aw1 / Z.rotorRing;
    R.auto = [{ obj: a4, k: kA4 }, { obj: a3, k: kA3 }, { obj: a2, k: kA2 }, { obj: a1, k: kA1 }];
    R.rotorRatio = Math.abs(kRotor);   // rotor turns per arbor turn
    const wb = grp(mesh(G.chainGeo([{ x: A4[0] - 1.6, y: A4[1] + 0.9, r: 0.8 }, { x: A4[0], y: A4[1], r: 0.6 }, { x: A3[0], y: A3[1], r: 0.6 }, { x: A2[0], y: A2[1], r: 0.6 }, { x: A1[0] - 0.9, y: A1[1] - 1.0, r: 0.6 }], 0.35, { bevel: 0.07 }), M.bridge));
    for (const p of [A4, A3, A2]) { const j = jewel(0.26, 0.24); j.position.set(p[0], p[1], -0.08); wb.add(j); }
    P('autoBridge', 'Automatic-train bridge', ['auto', 'frame'], 'Narrow bridge carrying the jewelled pivots of the automatic winding wheels.', wb, { pos: [0, 0, -4.95], L: -4, lp: 2, anchor: [A3[0], A3[1], 0] });
  }
}
