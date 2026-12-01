// movement.js — builds the complete watch: dial side, movement side, complications
import * as THREE from 'three';
import { MAT, gearShape, escapeWheelShape, extrude, ringGeo, makeWheel, makeJewel,
         makeScrew, hairspringGeo, mainspringGeo, handShape, roundedShape, arcPts, hullShape,
         canvasTexture, mergeGroup } from './parts.js';

const TAU = Math.PI * 2, D2R = Math.PI / 180;
const pol = (c, r, deg) => { const a = deg * D2R; return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]; };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) / D2R;
const clockPos = (r, clockDeg) => { const a = clockDeg * D2R; return [r * Math.sin(a), r * Math.cos(a)]; };
export const DIAL = {
  date: { r: 7.6, clock: 90, winR: 9.9, w: 3.0, h: 2.6 },
  day: { r: 7.9, clock: 0, winR: 10.2, w: 4.6, h: 2.6 },
  moon: { r: 7.0, clock: 180, winR: 8.8, wr: 2.6 },
  gmt: { r: 7.8, clock: 270, rad: 4.3 },
  power: { r: 6.6, clock: 315, rad: 3.4 },
  chrono30: { r: 7.8, clock: 180, rad: 4.0 },
  chrono12: { r: 10.25, clock: 158, rad: 3.1 },
};

/* --------------------------------------------------------------- SPEC ---- */
export const SPEC = {
  bph: 28800, hz: 4, beatsPerSec: 8,
  reserveHours: 36,
  barrel:   { teeth: 72, module: 0.175, pinion: 12, revH: 1 / 6 },
  center:   { teeth: 64, module: 0.18,  pinion: 8,  revH: 1 },
  third:    { teeth: 60, module: 0.17,  pinion: 8,  revH: 8 },
  fourth:   { teeth: 96, module: 0.115, pinion: 6,  revH: 60 },
  escape:   { teeth: 15, module: 0.28,  pinion: 6,  revH: 960 },
  motion:   { cannon: 12, minuteWheel: 36, minutePinion: 8, hourWheel: 32 },
  ratchet:  { teeth: 48 },
  crownWheel: { teeth: 30 },
  windingPinion: { teeth: 14 },
  auto: { rotorPinion: 12, reduction: 36, reductionPinion: 8, final: 48, ratio: 18 },
};

const rp = (t, m) => (t * m) / 2;
const L = {
  C: [0, 0],
  B: [6.365, 3.675],               // barrel
  T: [4.165, -4.964],              // third wheel
  F: [0.078, -9.051],              // fourth wheel
  E: [-5.587, -7.533],             // escape wheel
  BAL: [-8.287, -2.857],           // balance
  PAL: [-7.237, -4.675],           // pallet fork
  CW: [10.99, -2.10],              // crown wheel
  WP: [14.60, 0.0],                // winding pinion
  AUTO_A: [3.60, 0.0],             // automatic reduction wheel A
  AUTO_B: [4.02, -4.18],           // automatic final wheel
  MW: pol([0, 0], 3.60, 55),       // minute wheel (motion work)
  CH_I: [0.038, -4.250],           // chrono transfer intermediate
  CH_MC: [0.0, -7.80],             // chrono minute counter (6 o'clock)
  CH_HC: [5.60, -10.30],           // chrono hour counter
  J1: [-3.60, 0.0],                // chrono counter intermediate
};
// chrono hour counter must sit 4.2 from the minute counter arbor
L.CH_HC = pol(L.CH_MC, 4.20, ang(L.CH_MC, [5.6, -10.3]));

// z levels
export const Z = {
  plateTop: 0, plateBot: -0.9,
  barrelTeeth: -1.20, barrelTop: -2.50,
  keyless: -2.70,
  bridge: -3.20,
  balance: -3.80, hairspring: -4.45, cock: -4.70,
  rotor: -5.40, caseback: -6.30,
  cal: 0.55, dial: 1.28, hands: 1.80,
};

/* ------------------------------------------------------------- builder --- */
buildSurfaceTextures();

export function buildWatch() {
  const root = new THREE.Group();
  const parts = [];
  const byId = {};
  const K = {};        // kinematic references

  function part(id, name, group, opts = {}) {
    root.add(group);
    group.name = id;
    group.userData.part = id;
    const p = {
      id, name, group,
      side: opts.side ?? 'movement',
      z: opts.z ?? 0,               // explosion layer centre
      radial: opts.radial ?? 0,     // extra radial separation
      category: opts.category ?? 'base',
      home: group.position.clone(),
      axis: opts.axis ?? 'z',
      info: opts.info ?? '',
      teeth: opts.teeth ?? null,
      rpm: opts.rpm ?? null,
      label: opts.label ?? null,
      noHighlight: opts.noHighlight ?? false,
      highlight: 0,
    };
    // per-part material clones so highlights do not leak
    if (!opts.noHighlight) {
      const cache = new Map();
      group.traverse((o) => {
        if (o.isMesh) {
          if (!cache.has(o.material)) cache.set(o.material, o.material.clone());
          o.material = cache.get(o.material);
        }
      });
      p.mats = [...cache.values()];
    }
    parts.push(p); byId[id] = p;
    return p;
  }
  const at = (g, x, y, z) => g.position.set(x, y, z);

  /* =============================== DIAL SIDE =========================== */
  buildDialSide();
  /* ============================= MOVEMENT SIDE ========================= */
  buildPlate();
  buildTrain();
  buildEscapement();
  buildKeyless();
  buildBridges();
  buildRotor();
  buildRepeater();
  buildCase();

  for (const k in K) { const v = K[k]; if (v && v.isObject3D) v.userData.noMerge = true; }
  for (const p of parts) mergeGroup(p.group);
  // re-collect the per-part materials after merging
  for (const p of parts) {
    if (p.noHighlight) continue;
    const set = new Set();
    p.group.traverse((o) => { if (o.isMesh) set.add(o.material); });
    p.mats = [...set];
  }

  return { root, parts, byId, K, SPEC };

  /* ------------------------------------------------------------------ */
  function buildDialSide() {
    /* ---- case ring, dial, hands, motion work, calendar, chrono works ---- */

    // ---- motion work (dial side, under the dial) ----
    const mw = new THREE.Group();
    const cannon = new THREE.Mesh(extrude(gearShape(12, 0.15), 1.5, { bevel: false }), MAT.steel);
    cannon.position.z = -0.2;
    const cannonPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 2.6, 12), MAT.steel);
    cannonPipe.rotation.x = Math.PI / 2; cannonPipe.position.z = 1.3;
    const cw = new THREE.Group(); cw.add(cannon, cannonPipe);
    cw.position.set(L.C[0], L.C[1], Z.cal);
    mw.add(cw); K.cannon = cw;

    const minuteWheel = makeWheel({ teeth: 36, module: 0.15, thickness: 0.3, spokes: 4, material: MAT.brass, pinionTeeth: 8, pinionModule: 0.18, pinionH: 0.9, pinionZ: 0.6, pinionMat: MAT.steel, arborH: 2.0 });
    at(minuteWheel, L.MW[0], L.MW[1], Z.cal + 0.35); mw.add(minuteWheel); K.minuteWheel = minuteWheel;

    const hourWheel = makeWheel({ teeth: 32, module: 0.18, thickness: 0.32, spokes: 4, material: MAT.brass, arbor: false });
    at(hourWheel, L.C[0], L.C[1], Z.cal + 0.35); mw.add(hourWheel); K.hourWheel = hourWheel;
    const hourPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 1.9, 16), MAT.brass);
    hourPipe.rotation.x = Math.PI / 2; hourPipe.position.z = Z.hands - 0.25;
    mw.add(hourPipe); K.hourPipe = hourPipe;
    part('motionwork', 'Motion work', mw, { side: 'dial', z: Z.cal, radial: 0.5, category: 'base',
      info: 'Cannon pinion 12 → minute wheel 36 (3:1), minute pinion 8 → hour wheel 32 (4:1) = 12:1. Turns the hour hand at 1/12 of the minute-hand speed.',
      teeth: '12/36 · 8/32', label: [0.9, 3.2, Z.cal] });

    /* ---- calendar works ---- */
    const cal = new THREE.Group();
    // 24-hour wheel driven from the hour wheel (2:1)
    const wheel24 = new THREE.Group();
    const w24 = new THREE.Mesh(extrude(gearShape(40, 0.16), 0.3, { bevel: false }), MAT.brass);
    const w24pin = new THREE.Mesh(extrude(gearShape(20, 0.16), 0.5, { bevel: false }), MAT.steel);
    w24pin.position.z = -0.4;
    const finger = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.5, 0.28), MAT.steel);
    finger.position.set(0, 1.9, 0);
    wheel24.add(w24, w24pin, finger);
    wheel24.position.set(...pol(L.C, 3.35, 130), Z.cal + 0.35);
    cal.add(wheel24); K.wheel24 = wheel24;

    // date disc: 31 teeth, advanced one notch per day by the 24h finger
    const dateDisc = new THREE.Group();
    const dtex = makeDateTexture();
    const dmesh = new THREE.Mesh(new THREE.CircleGeometry(4.8, 56), new THREE.MeshStandardMaterial({ map: dtex, metalness: 0.05, roughness: 0.55 }));
    dmesh.position.z = 0.02;
    const dteeth = new THREE.Mesh(ringGeo(4.82, 4.42, 0.22, 64), MAT.brass);
    dateDisc.add(dteeth, dmesh);
    dateDisc.position.set(...clockPos(DIAL.date.r, DIAL.date.clock), Z.cal + 0.15);
    cal.add(dateDisc); K.dateDisc = dateDisc;

    // day star (7 points) + day disc
    const dayStar = new THREE.Mesh(extrude(gearShape(7, 0.68, { addendum: 0.2, dedendum: 0.18 }), 0.24, { bevel: false }), MAT.brass);
    const dayDisc = new THREE.Group();
    const dtex2 = makeDayTexture();
    const dmesh2 = new THREE.Mesh(new THREE.CircleGeometry(4.9, 56), new THREE.MeshStandardMaterial({ map: dtex2, metalness: 0.05, roughness: 0.55 }));
    dmesh2.position.z = 0.02;
    dayDisc.add(dayStar, dmesh2);
    dayDisc.position.set(...clockPos(DIAL.day.r, DIAL.day.clock), Z.cal + 0.15);
    cal.add(dayDisc); K.dayDisc = dayDisc;

    // moon disc with 59-tooth driving wheel (2 lunations per revolution)
    const moon = new THREE.Group();
    const mtex = makeMoonTexture();
    const mdisc = new THREE.Mesh(new THREE.CircleGeometry(3.1, 48), new THREE.MeshStandardMaterial({ map: mtex, metalness: 0.1, roughness: 0.4 }));
    mdisc.position.z = 0.02;
    const mteeth = new THREE.Mesh(extrude(gearShape(59, 0.12, { addendum: 0.07, dedendum: 0.07 }), 0.2, { bevel: false }), MAT.brass);
    moon.add(mteeth, mdisc);
    moon.position.set(...clockPos(DIAL.moon.r, DIAL.moon.clock), Z.cal + 0.15);
    cal.add(moon); K.moonDisc = moon;

    part('calendar', 'Calendar & moon works', cal, { side: 'dial', z: Z.cal, radial: 0.8, category: 'calendar',
      info: 'A finger on the 24-hour wheel (driven 2:1 from the hour wheel) advances the 31-tooth date disc once a day, the 7-point day star through a 31:7 reduction and the 59-tooth moon wheel — two lunations per revolution, 29.53 days.',
      teeth: 'date 31 · day 7 · moon 59', label: [3.2, 2.4, Z.cal] });

    /* ---- chronograph works (dial side) ---- */
    const chrono = new THREE.Group();
    const chRunner = new THREE.Group();
    const runnerWheel = new THREE.Mesh(ringGeo(2.12, 1.5, 0.3, 40), MAT.brass);
    const runnerPin = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.2, 12), MAT.steel);
    runnerPin.rotation.x = Math.PI / 2;
    chRunner.add(runnerWheel, runnerPin);
    chRunner.position.set(L.C[0], L.C[1], Z.cal + 0.12);
    chrono.add(chRunner); K.chRunner = chRunner;

    const chInt = new THREE.Group();
    const iw = new THREE.Mesh(extrude(gearShape(30, 0.14), 0.3, { bevel: false }), MAT.brass);
    const ip = new THREE.Mesh(extrude(gearShape(34, 0.14), 0.55, { bevel: false }), MAT.steel);
    ip.position.z = 0.24;
    chInt.add(iw, ip);
    at(chInt, L.CH_I[0], L.CH_I[1], Z.cal + 0.12);
    chrono.add(chInt); K.chInt = chInt;

    // drive wheel on the fourth arbor (dial side)
    const chDrive = new THREE.Group();
    const dw = new THREE.Mesh(extrude(gearShape(34, 0.14), 0.5, { bevel: false }), MAT.steel);
    chDrive.add(dw);
    at(chDrive, L.F[0], L.F[1], Z.cal + 0.12);
    chrono.add(chDrive); K.chDrive = chDrive;

    // 30 minute counter
    const mc = new THREE.Group();
    const mcWheel = new THREE.Mesh(ringGeo(3.6, 2.6, 0.3, 52), MAT.brass);
    const mcHand = handMesh('baton', 3.3, 0.34, MAT.steelBlued);
    mcHand.position.z = 0.78;
    mc.add(mcWheel, mcHand);
    at(mc, L.CH_MC[0], L.CH_MC[1], Z.cal + 0.12);
    chrono.add(mc); K.chMinute = mc;

    // 12 hour counter
    const hc = new THREE.Group();
    const hcWheel = new THREE.Mesh(ringGeo(3.1, 2.1, 0.3, 44), MAT.brass);
    const hcHand = handMesh('baton', 2.8, 0.3, MAT.steelBlued);
    hcHand.position.z = 0.78;
    hc.add(hcWheel, hcHand);
    at(hc, L.CH_HC[0], L.CH_HC[1], Z.cal + 0.12);
    chrono.add(hc); K.chHour = hc;

    // coupling clutch + column wheel
    const clutch = new THREE.Group();
    const lever = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 0.22), MAT.steelPolished);
    lever.position.set(2.2, 0, 0);
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.22), MAT.steelPolished);
    yoke.position.set(3.4, 0, 0);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.5, 6), MAT.steelPolished);
    col.rotation.x = Math.PI / 2; col.position.set(0, 0, 0);
    clutch.add(lever, yoke, col);
    at(clutch, 2.6, -1.2, Z.cal + 0.16);
    chrono.add(clutch); K.chClutch = clutch;

    const hammer = new THREE.Group();
    const hArm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.4, 0.22), MAT.steelPolished);
    hArm.position.set(0, -1.2, 0);
    const hHead = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 12), MAT.steelPolished);
    hHead.rotation.x = Math.PI / 2; hHead.position.set(0, -2.4, 0);
    hammer.add(hArm, hHead);
    at(hammer, -2.2, 2.0, Z.cal + 0.16);
    chrono.add(hammer); K.chHammer = hammer;

    part('chrono', 'Chronograph module', chrono, { side: 'dial', z: Z.cal, radial: 0.9, category: 'chronograph',
      info: 'Column wheel + coupling clutch connect the fourth wheel to the central runner (34/34 and 30/30 = 1:1, one turn a minute). The runner drives the 30-minute counter 8→40, 8→48 (30:1) and the 12-hour counter a further 6:1. The reset hammer snaps both to zero.',
      teeth: '1:1 · 30:1 · 6:1', label: [1.2, -3.0, Z.cal] });

    /* ---- dial ---- */
    const dialG = new THREE.Group();
    const dialMat = MAT.dial;
    const dial = new THREE.Mesh(makeDialGeometry({}), dialMat);
    dialG.add(dial);
    dialG.position.z = Z.dial;
    part('dial', 'Dial', dialG, { side: 'dial', z: Z.dial, radial: 0.6, noHighlight: false, category: 'base',
      info: 'Sunburst silvered dial. Apertures reveal the calendar discs; sub-dials are driven by their own trains.', label: [-3.4, 2.6, Z.dial] });
    K.dialMat = dialMat;
    K.dialMesh = dial;

    /* ---- hands ---- */
    const hands = new THREE.Group();
    const hourHand = handMesh('dauphine', 8.0, 0.72, MAT.handDark, 0.22);
    const minuteHand = handMesh('dauphine', 12.4, 0.6, MAT.handDark, 0.22);
    const secondHand = handMesh('needle', 14.2, 0.4, MAT.steelBlued, 0.16);
    secondHand.position.z = 0.5;
    const chronoHand = handMesh('needle', 13.8, 0.28, MAT.steel, 0.14);
    chronoHand.position.z = 0.72;
    const gmtHand = handMesh('baton', 3.4, 0.3, MAT.steelBlued, 0.14);
    gmtHand.position.set(L.C[0] - 7.8, L.C[1], 0.5);
    hands.add(hourHand, minuteHand, secondHand, chronoHand, gmtHand);
    hands.position.z = Z.hands;
    K.hourHand = hourHand; K.minuteHand = minuteHand; K.secondHand = secondHand;
    K.chronoHand = chronoHand; K.gmtHand = gmtHand;
    part('hands', 'Hands', hands, { side: 'dial', z: Z.hands, radial: 0.4, category: 'base',
      info: 'Dauphine hour and minute hands on the cannon pinion and hour wheel pipes; blued steel seconds hand on the fourth-wheel pipe.', label: [2.0, 1.6, Z.hands] });

    /* ---- complication display hands (power reserve, etc.) ---- */
    const prHand = handMesh('needle', 2.6, 0.26, MAT.gold, 0.14);
    prHand.position.set(...pol(L.C, 6.6, -135), 0.5);
    hands.add(prHand); K.prHand = prHand;
  }

  /* ------------------------------------------------------------------ */
  function buildPlate() {
    const g = new THREE.Group();
    const shape = new THREE.Shape();
    shape.absarc(0, 0, 15.5, 0, TAU, false);
    // barrel opening
    const h1 = new THREE.Path(); h1.absarc(L.B[0], L.B[1], 6.75, 0, TAU, true); shape.holes.push(h1);
    const plate = new THREE.Mesh(extrude(shape, 0.9, { bevel: false, curveSegments: 3 }), MAT.rhodium);
    plate.position.z = Z.plateBot;
    g.add(plate);
    // dial-side plate ring (holds the calendar works)
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(15.4, 15.4, 0.5, 64, 1, true), MAT.rhodium);
    ring.rotation.x = Math.PI / 2; ring.position.z = 0.25;
    g.add(ring);
    part('plate', 'Main plate', g, { z: -0.45, radial: 0, category: 'base',
      info: 'Gilded brass main plate — the backbone every pivot runs in. Barrel aperture at the top, jewelled bearings for the train.', label: [-11.5, 6.5, -0.4] });
  }

  /* ------------------------------------------------------------------ */
  function buildTrain() {
    const tr = new THREE.Group();

    // ---- barrel ----
    const barrel = new THREE.Group();
    const teethRing = new THREE.Mesh(extrude(gearShape(72, 0.175), 0.5, { bevel: false }), MAT.brass);
    teethRing.position.z = Z.barrelTeeth;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(6.45, 6.45, 1.5, 64, 1, true), MAT.brass);
    drum.rotation.x = Math.PI / 2; drum.position.z = Z.barrelTeeth - 0.75 - 0.25;
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(6.45, 6.45, 0.14, 64), MAT.brass);
    lid.rotation.x = Math.PI / 2; lid.position.z = Z.barrelTop;
    const mainspring = new THREE.Mesh(mainspringGeo(0.9, 5.9, 7, 1.2, 0.1, 380), MAT.springs);
    mainspring.position.z = Z.barrelTeeth - 0.75 - 0.25;
    const arbor = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 2.6, 16), MAT.steel);
    arbor.rotation.x = Math.PI / 2; arbor.position.z = Z.barrelTeeth - 1.0;
    barrel.add(teethRing, drum, lid, mainspring, arbor);
    mainspring.userData.noMerge = true;
    at(barrel, L.B[0], L.B[1], 0);
    barrel.traverse((o) => { if (o.isMesh && o.material === MAT.brass) o.userData.xray = true; });
    K.barrel = barrel; K.mainspring = mainspring; K.drum = drum;
    part('barrel', 'Mainspring barrel', barrel, { z: -1.6, radial: 1.0, category: 'base',
      info: '72-tooth barrel driving the centre pinion (6:1). Inside, a 1.2 m mainspring stores the energy: one barrel turn every 6 hours, 6 turns from full to empty.',
      teeth: '72', rpm: () => trainRev('barrel'), label: [2.6, 2.6, -1.6] });

    // ---- centre wheel ----
    const centre = makeWheel({ teeth: 64, module: 0.18, thickness: 0.34, spokes: 5, material: MAT.brass,
      pinionTeeth: 12, pinionModule: 0.175, pinionH: 1.3, pinionZ: -1.0, pinionMat: MAT.steel, arborH: 4.0, arborZ: -1.0 });
    at(centre, L.C[0], L.C[1], -2.1);
    K.center = centre;
    part('center', 'Centre wheel', centre, { z: -2.1, radial: 0.6, category: 'base',
      info: '64 teeth, one turn per hour — carries the cannon pinion and therefore the minute hand.',
      teeth: '64 (pinion 12)', rpm: () => trainRev('center'), label: [-1.2, -3.0, -2.1] });

    // ---- third wheel ----
    const third = makeWheel({ teeth: 60, module: 0.17, thickness: 0.3, spokes: 4, material: MAT.brass,
      pinionTeeth: 8, pinionModule: 0.18, pinionH: 1.0, pinionZ: 0.55, pinionMat: MAT.steel, arborH: 3.0 });
    at(third, L.T[0], L.T[1], -1.5);
    K.third = third;
    part('third', 'Third wheel', third, { z: -1.5, radial: 0.9, category: 'base',
      info: 'Driven 8:1 by the centre wheel (64/8), it turns 8 times an hour and drives the fourth wheel 7.5:1.',
      teeth: '60 (pinion 8)', rpm: () => trainRev('third'), label: [2.4, -2.2, -1.5] });

    // ---- fourth wheel ----
    const fourth = makeWheel({ teeth: 96, module: 0.115, thickness: 0.26, spokes: 4, material: MAT.brass, spokeW: 0.4,
      pinionTeeth: 8, pinionModule: 0.17, pinionH: 0.9, pinionZ: 0.45, pinionMat: MAT.steel, arborH: 4.4, arborZ: -0.6 });
    at(fourth, L.F[0], L.F[1], -2.15);
    K.fourth = fourth;
    part('fourth', 'Fourth wheel', fourth, { z: -2.15, radial: 0.8, category: 'base',
      info: '60 turns an hour — exactly one a minute. Its teeth drive the escape pinion 16:1 and its pipe carries the seconds hand.',
      teeth: '96 (pinion 8)', rpm: () => trainRev('fourth'), label: [2.6, -2.6, -2.15] });

    part('train', 'Going train', tr, { noHighlight: true, z: -2.0, info: 'Going train' });
    tr.visible = false;
  }

  /* ------------------------------------------------------------------ */
  function buildEscapement() {
    const es = new THREE.Group();

    // ---- escape wheel ----
    const ew = new THREE.Group();
    const eWheel = new THREE.Mesh(extrude(escapeWheelShape(15, 0.28), 0.22, { bevel: false }), MAT.steelPolished);
    const eHub = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.5, 14), MAT.steel);
    eHub.rotation.x = Math.PI / 2;
    const eArm = new THREE.Mesh(new THREE.BoxGeometry(0.34, 2.2, 0.18), MAT.steelPolished);
    const ePin = new THREE.Mesh(extrude(gearShape(6, 0.115), 0.9, { bevel: false }), MAT.steel);
    ePin.position.z = -0.6;
    ew.add(eWheel, eHub, eArm, ePin);
    at(ew, L.E[0], L.E[1], -1.45);
    K.escape = ew;
    part('escape', 'Escape wheel', ew, { z: -1.45, radial: 1.0, category: 'escapement',
      info: '15 club-shaped teeth. The lock and release of the pallet stones turn it exactly one tooth per beat: 28 800 beats/h ÷ 30 = 960 turns an hour, 3.75 s a turn.',
      teeth: '15 (pinion 6)', rpm: () => trainRev('escape'), label: [2.4, -2.2, -1.45] });

    // ---- pallet fork ----
    const pf = new THREE.Group();
    const P = L.PAL, E = L.E, BAL = L.BAL;
    const thPE = ang(P, E), thPB = ang(P, BAL);
    const armR = 3.3, alpha = 52;
    const pA = pol(P, armR, thPE + alpha / 2), pB = pol(P, armR, thPE - alpha / 2);
    const tip = pol(P, dist(P, BAL) - 0.35, thPB);
    const outline = [
      ...arcPts(P[0], P[1], 0.55, 0, 360, 12),
      [pA[0] - 0.22, pA[1]], [pA[0] + 0.22, pA[1]],
      [P[0], P[1]],
      [pB[0] + 0.22, pB[1]], [pB[0] - 0.22, pB[1]],
    ];
    const body = new THREE.Mesh(extrude(roundedShape(outline, true, 1), 0.24, { bevel: false }), MAT.steelPolished);
    const lever = new THREE.Mesh(new THREE.BoxGeometry(0.3, dist(P, BAL) - 0.6, 0.2), MAT.steelPolished);
    lever.position.set((P[0] + tip[0]) / 2, (P[1] + tip[1]) / 2, 0);
    lever.rotation.z = thPB * D2R;
    const forkA = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.2), MAT.steelPolished);
    forkA.position.set(tip[0], tip[1], 0); forkA.rotation.z = (thPB + 90) * D2R;
    const stones = [];
    for (const p of [pA, pB]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.6, 0.3), MAT.ruby);
      st.position.set(p[0], p[1], 0); st.rotation.z = ang(P, p) * D2R + Math.PI / 2;
      pf.add(st); stones.push(st);
    }
    const pivot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.4, 12), MAT.steel);
    pivot.rotation.x = Math.PI / 2;
    pf.add(body, lever, forkA, pivot);
    pf.position.set(P[0], P[1], -1.45);
    K.fork = pf;
    part('pallet', 'Pallet fork', pf, { z: -1.45, radial: 0.7, category: 'escapement',
      info: 'Two ruby pallets lock and unlock the escape wheel teeth; the lever rocks through its banking pins and gives the balance its impulse — eight rocks a second.',
      teeth: '2 jewels', rpm: () => 0, label: [-2.6, 2.0, -1.45] });

    // ---- balance + hairspring ----
    const bal = new THREE.Group();
    const rim = new THREE.Mesh(ringGeo(4.6, 3.95, 0.75, 56), MAT.gold);
    const armA = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.75, 0.4), MAT.gold);
    const armB = new THREE.Mesh(new THREE.BoxGeometry(0.75, 8.4, 0.4), MAT.gold);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 8), MAT.gold);
      s.rotation.x = Math.PI / 2;
      s.position.set(4.28 * Math.cos(a), 4.28 * Math.sin(a), 0);
      bal.add(s);
    }
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 3.6, 12), MAT.steel);
    staff.rotation.x = Math.PI / 2; staff.position.z = -0.4;
    const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.3, 16), MAT.steel);
    roller.rotation.x = Math.PI / 2; roller.position.z = 2.15;
    const impulse = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.3), MAT.ruby);
    impulse.position.set(0.62, 0, 2.15);
    const spring = new THREE.Mesh(hairspringGeo(11, 0.5, 3.35, 0.05, 300), MAT.steelBlued);
    spring.position.z = -1.15;
    const collet = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.4, 12), MAT.steelBlued);
    collet.rotation.x = Math.PI / 2; collet.position.z = -1.15;
    const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.9, 10), MAT.steel);
    stud.rotation.x = Math.PI / 2; stud.position.set(3.35, 0, -1.15);
    bal.add(rim, armA, armB, staff, roller, impulse, spring, collet, stud);
    spring.userData.noMerge = true;
    bal.position.set(L.BAL[0], L.BAL[1], Z.balance);
    K.balance = bal; K.hairspring = spring;
    part('balance', 'Balance & hairspring', bal, { z: Z.balance, radial: 1.1, category: 'escapement',
      info: 'Glucydur balance, 4 Hz — 28 800 beats an hour. The flat hairspring (11 turns, Breguet over-coil) breathes with every oscillation and sets the rate.',
      label: [3.0, 2.6, Z.balance] });

    // ---- tourbillon cage (hidden unless selected) ----
    const tb = new THREE.Group();
    const cage = new THREE.Group();
    const cageRing = new THREE.Mesh(ringGeo(3.5, 3.1, 0.3, 40), MAT.steelPolished);
    const cageBar = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.7, 0.3), MAT.steelPolished);
    const cageBar2 = new THREE.Mesh(new THREE.BoxGeometry(0.7, 7.0, 0.3), MAT.steelPolished);
    cage.add(cageRing, cageBar, cageBar2);
    const tbBal = bal.clone(true);
    tbBal.scale.setScalar(0.62);
    tbBal.position.set(0, 0, -0.6);
    cage.add(tbBal);
    const tbEsc = new THREE.Mesh(extrude(escapeWheelShape(15, 0.28), 0.22, { bevel: false }), MAT.steelPolished);
    tbEsc.position.set(0, 0, 0.8);
    cage.add(tbEsc);
    tb.add(cage);
    tb.position.set(L.E[0], L.E[1], -1.6);
    tb.visible = false;
    K.tourbillon = cage;
    part('tourbillon', 'Tourbillon cage', tb, { z: -1.6, radial: 0.8, category: 'tourbillon',
      info: 'The whole escapement — balance, hairspring, pallet fork and escape wheel — rotates once a minute inside the cage, cancelling positional rate errors.', label: [2.6, 2.4, -1.6] });

    // ---- balance cock ----
    const cock = new THREE.Group();
    const foot = pol(L.BAL, dist(L.BAL, L.C) * 0.60, ang(L.BAL, L.C));
    const csh = hullShape([[foot[0], foot[1], 2.1], [L.BAL[0], L.BAL[1], 1.35]]);
    const cockMesh = new THREE.Mesh(extrude(csh, 0.6, { curveSegments: 2 }), MAT.rhodium);
    cockMesh.position.z = Z.cock;
    cock.add(cockMesh);
    const reg = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.16, 6, 20), MAT.gold);
    reg.position.set(L.BAL[0] + 2.4, L.BAL[1] + 1.7, Z.cock - 0.45);
    cock.add(reg);
    part('cock', 'Balance cock', cock, { z: Z.cock, radial: 1.2, category: 'escapement',
      info: 'The balance cock carries the upper pivot and the regulator. Its screws are thermally blued.', label: [-3.2, 3.0, Z.cock] });
    const cockScrews = new THREE.Group();
    for (const p of [pol(L.BAL, 4.7, 40), pol(L.BAL, 4.7, 150), pol(L.BAL, 4.0, 265), pol(L.BAL, 4.6, 320)]) {
      const sc = makeScrew(0.44); sc.position.set(p[0], p[1], Z.cock - 0.35); cockScrews.add(sc);
    }
    { const sc = makeScrew(0.55); sc.position.set(foot[0], foot[1], Z.cock - 0.42); cockScrews.add(sc); }
    part('screws', 'Blued screws', cockScrews, { noHighlight: false, z: Z.cock - 0.2, radial: 1.3, category: 'base',
      info: 'Thermally blued steel screws — polished slots, threaded into the bridges.', label: [-4.6, -2.2, Z.cock - 0.2] });
  }

  /* ------------------------------------------------------------------ */
  function buildKeyless() {
    const g = new THREE.Group();
    // ratchet wheel on the barrel arbor
    const rw = new THREE.Mesh(extrude(gearShape(48, 0.19), 0.36, { bevel: false }), MAT.brassPolished);
    rw.position.z = Z.keyless;
    const ratchet = new THREE.Group(); ratchet.add(rw);
    at(ratchet, L.B[0], L.B[1], 0);
    K.ratchet = ratchet;
    part('ratchet', 'Ratchet wheel', ratchet, { z: Z.keyless, radial: 0.6, category: 'winding',
      info: 'Screwed to the barrel arbor: winding turns it and coils the mainspring. The click stops it unwinding backwards.',
      teeth: '48', rpm: () => 0, label: [2.6, 2.6, Z.keyless] });

    // crown wheel
    const cwm = new THREE.Mesh(extrude(gearShape(30, 0.19), 0.3, { bevel: false }), MAT.brassPolished);
    cwm.position.z = Z.keyless;
    const crownWheel = new THREE.Group(); crownWheel.add(cwm);
    at(crownWheel, L.CW[0], L.CW[1], 0);
    K.crownWheel = crownWheel;
    part('crownwheel', 'Crown wheel', crownWheel, { z: Z.keyless, radial: 0.7, category: 'winding',
      info: 'Reverses the winding direction from the stem into the ratchet wheel (30 teeth).', teeth: '30', rpm: () => 0, label: [1.8, 2.6, Z.keyless] });

    // winding pinion + stem + crown
    const stemG = new THREE.Group();
    const wp = new THREE.Mesh(extrude(gearShape(14, 0.19), 0.5, { bevel: false }), MAT.steel);
    wp.position.z = Z.keyless;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 6.4, 12), MAT.steel);
    stem.rotation.z = Math.PI / 2; stem.position.set(3.2, 0, Z.keyless);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.7, 1.7, 28), MAT.steelPolished);
    crown.rotation.z = Math.PI / 2; crown.position.set(6.9, 0, Z.keyless);
    const knurl = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.18, 6, 28), MAT.steel);
    knurl.rotation.y = Math.PI / 2; knurl.position.set(6.9, 0, Z.keyless + 0.6);
    stemG.add(wp, stem, crown, knurl);
    at(stemG, L.WP[0], L.WP[1], 0);
    K.stem = stemG;
    part('keyless', 'Keyless works', stemG, { z: Z.keyless, radial: 0.8, category: 'winding',
      info: 'Crown → winding pinion (14) → crown wheel (30) → ratchet wheel (48). Pull the crown out and the setting lever slides the yoke so the same stem turns the motion work instead.',
      teeth: '14 · 30 · 48', rpm: () => 0, label: [3.4, -2.6, Z.keyless] });

    // click
    const click = new THREE.Group();
    const cb = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.5, 0.24), MAT.steelPolished);
    cb.position.set(0.9, 0, 0);
    click.add(cb);
    at(click, L.B[0] - 1.4, L.B[1] + 2.2, Z.keyless + 0.35);
    click.rotation.z = ang(L.B, L.CW) * D2R - 0.2;
    K.click = click;
    part('click', 'Click & click spring', click, { z: Z.keyless + 0.3, radial: 0.9, category: 'winding',
      info: 'The pawl that lets the ratchet wheel turn one way only.', label: [-3.0, 2.2, Z.keyless + 0.3] });

    // power-reserve indicator hand (movement side, on the barrel bridge)
    const pr = new THREE.Group();
    const prd = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.4, 10), MAT.steel);
    prd.rotation.x = Math.PI / 2;
    const prh = handMesh('needle', 3.0, 0.3, MAT.gold, 0.14);
    prh.rotation.z = Math.PI;
    pr.add(prd, prh);
    at(pr, L.B[0], L.B[1], Z.keyless - 0.5);
    K.prHandMove = pr;
    part('powerreserve', 'Power-reserve hand', pr, { z: Z.keyless - 0.5, radial: 0.5, category: 'powerreserve',
      info: 'Geared off the ratchet wheel arbor: as the mainspring winds the hand sweeps the reserve scale on the barrel bridge.', label: [3.0, 1.4, Z.keyless - 0.5] });
  }

  /* ------------------------------------------------------------------ */
  function buildBridges() {
    const BAR = L.B;
    // ---- barrel bridge: an organic plate over the barrel, opening over the ratchet wheel
    const bb = new THREE.Group();
    const bs = hullShape([[L.B[0], L.B[1], 7.9], [L.CW[0] + 0.6, L.CW[1] - 0.6, 2.5], [-2.6, 7.2, 2.3], [11.2, 3.0, 2.0]]);
    const hole = new THREE.Path(); hole.absarc(L.B[0], L.B[1], 5.05, 0, TAU, true); bs.holes.push(hole);
    const bbMesh = new THREE.Mesh(extrude(bs, 0.62, { curveSegments: 2 }), MAT.rhodium);
    bbMesh.position.z = Z.bridge;
    bb.add(bbMesh);
    for (const p of [[-2.2, 7.4], [11.6, 3.2], [L.CW[0] + 1.0, L.CW[1] - 0.8]]) {
      const sc = makeScrew(0.52); sc.position.set(p[0], p[1], Z.bridge - 0.44); bb.add(sc);
    }
    part('barrelbridge', 'Barrel bridge', bb, { z: Z.bridge, radial: 1.0, category: 'base',
      info: 'Caps the barrel and carries the ratchet wheel, crown wheel and the upper centre-wheel jewel. The opening leaves the ratchet wheel in sight.',
      label: [-4.4, 5.0, Z.bridge] });

    // ---- train bridge
    const tb = new THREE.Group();
    const tsh = hullShape([[L.T[0], L.T[1], 2.4], [L.F[0], L.F[1], 3.5], [L.E[0], L.E[1], 1.6], [(L.T[0] + L.F[0]) / 2, (L.T[1] + L.F[1]) / 2 - 1.2, 1.2]]);
    const tbMesh = new THREE.Mesh(extrude(tsh, 0.56, { curveSegments: 2 }), MAT.rhodium);
    tbMesh.position.z = Z.bridge;
    tb.add(tbMesh);
    for (const p of [pol(L.T, 2.1, 205), pol(L.F, 3.5, 215)]) { const sc = makeScrew(0.48); sc.position.set(p[0], p[1], Z.bridge - 0.4); tb.add(sc); }
    part('trainbridge', 'Train bridge', tb, { z: Z.bridge, radial: 1.1, category: 'base',
      info: 'Holds the upper pivots of the third, fourth and escape wheels. Every pivot runs in a synthetic ruby jewel.', label: [4.6, -3.0, Z.bridge] });

    // ---- jewels
    const jewels = new THREE.Group();
    for (const p of [L.C, L.T, L.F, L.E, L.PAL, L.BAL]) {
      const j = makeJewel(0.42); j.position.set(p[0], p[1], Z.bridge - 0.32); jewels.add(j);
    }
    for (const p of [L.C, L.T, L.F, L.E]) {
      const j = makeJewel(0.34); j.position.set(p[0], p[1], Z.plateTop + 0.16); jewels.add(j);
    }
    for (const p of [L.T, L.F]) {
      const j = makeJewel(0.4); j.position.set(p[0], p[1], Z.bridge + 0.3); jewels.add(j);
    }
    part('jewels', 'Jewel bearings', jewels, { z: Z.bridge - 0.3, radial: 1.4, category: 'base',
      info: '17 synthetic rubies — hardness 9 on the Mohs scale, almost no friction and no wear on the steel pivots. The four in gold chatons on the bridges are in oil sinks.',
      label: [-1.4, 1.6, Z.bridge - 0.3] });

    // ---- pallet bridge
    const pb = new THREE.Group();
    const psh = hullShape([[L.PAL[0], L.PAL[1], 1.5], [L.PAL[0] + 1.0, L.PAL[1] - 2.8, 1.0]]);
    const pbMesh = new THREE.Mesh(extrude(psh, 0.4, { curveSegments: 2 }), MAT.rhodium);
    pbMesh.position.z = Z.bridge - 0.65;
    pb.add(pbMesh);
    const pbSc = makeScrew(0.4); pbSc.position.set(L.PAL[0] + 1.0, L.PAL[1] - 2.8, Z.bridge - 0.88); pb.add(pbSc);
    part('palletbridge', 'Pallet bridge', pb, { z: Z.bridge - 0.65, radial: 1.2, category: 'escapement',
      info: 'Small bridge locking the pallet-fork pivot and its banking pins.', label: [-2.8, -2.2, Z.bridge - 0.65] });
  }

  /* ------------------------------------------------------------------ */
  function buildRotor() {
    const g = new THREE.Group();
    // skeletonised oscillating weight: tungsten rim, two arms, brass hub
    const rimShape = new THREE.Shape();
    rimShape.absarc(0, 0, 10.2, 8 * D2R, 172 * D2R, false);
    rimShape.absarc(0, 0, 7.9, 172 * D2R, 8 * D2R, true);
    const rim = new THREE.Mesh(extrude(rimShape, 1.5, { curveSegments: 2 }), MAT.springs);
    rim.position.z = Z.rotor;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.9, 32), MAT.brass);
    hub.rotation.x = Math.PI / 2; hub.position.z = Z.rotor;
    const armA = new THREE.Mesh(new THREE.BoxGeometry(8.6, 1.5, 0.5), MAT.rhodium);
    armA.position.set(5.0, 2.2, Z.rotor + 0.2); armA.rotation.z = 25 * D2R;
    const armB = new THREE.Mesh(new THREE.BoxGeometry(8.6, 1.5, 0.5), MAT.rhodium);
    armB.position.set(5.0, -2.2, Z.rotor + 0.2); armB.rotation.z = -25 * D2R;
    const rotorPinion = new THREE.Mesh(extrude(gearShape(12, 0.15), 0.7, { bevel: false }), MAT.steel);
    rotorPinion.position.z = Z.rotor - 0.8;
    g.add(rim, hub, armA, armB, rotorPinion);
    at(g, 0, 0, 0);
    K.rotor = g;
    part('rotor', 'Automatic rotor', g, { z: Z.rotor, radial: 0.8, category: 'winding',
      info: 'Skeletonised oscillating weight with a tungsten rim. Its pinion (12) turns the reduction wheel (36), whose pinion (8) drives the final wheel (48) into the ratchet — 18:1 in all, winding on both swings through the reversing wheels.',
      teeth: '12 · 36 · 8 · 48', rpm: () => 0, label: [-5.0, 3.4, Z.rotor] });

    const red = new THREE.Group();
    const aWheel = new THREE.Mesh(extrude(gearShape(36, 0.15), 0.4, { bevel: false }), MAT.brass);
    const aPin = new THREE.Mesh(extrude(gearShape(8, 0.15), 0.5, { bevel: false }), MAT.steel);
    aPin.position.z = 0.5;
    red.add(aWheel, aPin);
    at(red, L.AUTO_A[0], L.AUTO_A[1], Z.rotor - 0.9);
    K.autoA = red;
    const bWheel = new THREE.Mesh(extrude(gearShape(48, 0.15), 0.4, { bevel: false }), MAT.brass);
    bWheel.position.set(L.AUTO_B[0] - L.AUTO_A[0], L.AUTO_B[1] - L.AUTO_A[1], 0);
    red.add(bWheel);
    K.autoB = bWheel;
    part('autowheels', 'Winding reduction wheels', red, { z: Z.rotor - 0.9, radial: 1.0, category: 'winding',
      info: 'Two-step reduction between the rotor and the ratchet wheel: 36/12 then 48/8.', teeth: '36/12 · 48/8', rpm: () => 0, label: [3.0, 2.4, Z.rotor - 0.9] });
  }

  /* ------------------------------------------------------------------ */
  function buildRepeater() {
    const g = new THREE.Group();
    // two gongs: wire arcs around the movement
    for (const [r, z] of [[11.2, -1.35], [10.2, -1.75]]) {
      const gong = new THREE.Mesh(new THREE.TorusGeometry(r, 0.13, 6, 64, Math.PI * 1.5), MAT.steelPolished);
      gong.position.z = z;
      gong.rotation.z = Math.PI * 0.75;
      g.add(gong);
    }
    // two hammers, pivoted near the top left
    const hammers = new THREE.Group();
    const mk = (px, py, len, a0) => {
      const h = new THREE.Group();
      const arm = new THREE.Mesh(new THREE.BoxGeometry(len, 0.42, 0.22), MAT.steelPolished);
      arm.position.set(len / 2, 0, 0);
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.34, 14), MAT.steel);
      head.rotation.x = Math.PI / 2; head.position.set(len + 0.2, 0, 0);
      const piv = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 10), MAT.steel);
      piv.rotation.x = Math.PI / 2;
      h.add(arm, head, piv);
      h.position.set(px, py, -1.5);
      h.rotation.z = a0;
      hammers.add(h);
      return h;
    };
    mk(-1.6, 5.6, 3.4, 2.35);
    mk(-3.4, 4.2, 3.0, 2.75);
    // racks + snail + governor
    const rack = new THREE.Mesh(extrude(gearShape(20, 0.22, { addendum: 0.12, dedendum: 0.1 }), 0.2, { bevel: false }), MAT.steel);
    rack.position.set(1.4, 6.2, -1.45);
    const snail = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.3, 24), MAT.steelPolished);
    snail.rotation.x = Math.PI / 2; snail.position.set(4.6, 6.4, -1.45);
    const gov = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.12, 5, 24, Math.PI * 1.2), MAT.gold);
    gov.position.set(6.8, 5.2, -1.45); gov.rotation.z = -0.6;
    const gstack = new THREE.Group();
    gstack.add(rack, snail, gov);
    g.add(hammers, gstack);
    K.repeaterHammers = hammers;
    part('repeater', 'Minute repeater', g, { z: -1.55, radial: 0.7, category: 'repeater',
      info: 'Two gongs of different pitch are struck by two hammers. A rack and a snail count the hours, quarters and minutes; the governor — that little fan — limits the speed of the strike. Wound and released by the slider on the case flank.',
      teeth: '2 gongs · 20-tooth rack', rpm: () => 0, label: [-3.2, 5.6, -1.55] });
  }

  function buildCase() {
    const prof = [
      new THREE.Vector2(16.1, -6.5), new THREE.Vector2(19.4, -6.1), new THREE.Vector2(20.5, -4.4),
      new THREE.Vector2(20.7, -0.8), new THREE.Vector2(20.7, 0.8), new THREE.Vector2(20.6, 1.4),
      new THREE.Vector2(20.2, 2.2), new THREE.Vector2(18.6, 3.0), new THREE.Vector2(16.35, 2.5),
      new THREE.Vector2(16.3, 2.2)];
    const g = new THREE.Group();
    const band = new THREE.Mesh(new THREE.LatheGeometry(prof.slice(0, 5), 96), MAT.caseSteel);
    const bezel = new THREE.Mesh(new THREE.LatheGeometry(prof.slice(4), 96), MAT.steelPolished);
    for (const m of [band, bezel]) { m.rotation.x = Math.PI / 2; }
    g.add(band, bezel);
    part('caseband', 'Case band', g, { z: -3.0, radial: 0, category: 'base',
      info: '40 mm polished steel case, brushed flanks. The movement rings sit inside it on a sealing gasket.',
      label: [15.0, -3.0, -3.0] });

    const bez = new THREE.Group();
    bez.add(bezel);
    const Rs = 44, th = 0.46, sz = 0.34;
    const cry = new THREE.Mesh(new THREE.SphereGeometry(Rs, 48, 12, 0, TAU, 0, th),
      new THREE.MeshPhongMaterial({ color: 0xdfe8ff, transparent: true, opacity: 0.10, shininess: 180, specular: new THREE.Color(0xffffff), depthWrite: false }));
    cry.rotation.x = Math.PI / 2; cry.scale.y = sz;
    cry.position.z = 2.35 - Rs * Math.cos(th) * sz;
    bez.add(cry);
    part('bezel', 'Bezel & crystal', bez, { z: 2.4, radial: 0, category: 'base',
      info: 'Box sapphire crystal, 1.6 mm thick, in a polished bezel.', label: [13.0, 4.0, 2.4] });

    const bk = new THREE.Group();
    const cb = new THREE.Mesh(ringGeo(20.3, 16.1, 0.9, 72), MAT.caseSteel);
    bk.add(cb);
    part('caseback', 'Case back', bk, { z: -6.2, radial: 0, category: 'base',
      info: 'Display back — six screws, sapphire window.', label: [14.0, -4.0, Z.caseback] });
  }
}


/** Côtes de Genève / perlage roughness+bump for the bridges and plate. */
function perlageTexture(period = 1.5, dark = false) {
  const S = 512, px = S / period;
  return canvasTexture(S, (ctx, w, h) => {
    ctx.fillStyle = dark ? '#8d8d8d' : '#b9b9b9';
    ctx.fillRect(0, 0, w, h);
    const r = px * 0.78;
    for (let gy = -1; gy * r * 1.6 < h + r * 2; gy++) {
      for (let gx = -1; gx * r * 1.6 < w + r * 2; gx++) {
        const cx = gx * r * 1.6 + (gy % 2 ? r * 0.8 : 0);
        const cy = gy * r * 1.6;
        const g = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, r * 0.1, cx, cy, r);
        g.addColorStop(0, dark ? '#e8e8e8' : '#f2f2f2');
        g.addColorStop(0.75, dark ? '#9a9a9a' : '#c0c0c0');
        g.addColorStop(1, dark ? '#5e5e5e' : '#8a8a8a');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
      }
    }
  }, { srgb: false });
}
function sunbrushTexture() {
  return canvasTexture(512, (ctx, w, h) => {
    ctx.fillStyle = '#9a9a9a'; ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    for (let i = 0; i < 720; i++) {
      const a = i * 0.5 * D2R;
      ctx.strokeStyle = i % 2 ? 'rgba(255,255,255,0.5)' : 'rgba(70,70,70,0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * w, Math.sin(a) * w); ctx.stroke();
    }
  }, { srgb: false });
}
function buildSurfaceTextures() {
  const per = perlageTexture(1.6);
  per.wrapS = per.wrapT = THREE.RepeatWrapping; per.repeat.set(0.62, 0.62);
  MAT.brass.map = per;
  MAT.brass.needsUpdate = true;
  const rh = perlageTexture(1.3, true);
  rh.wrapS = rh.wrapT = THREE.RepeatWrapping; rh.repeat.set(0.5, 0.5);
  MAT.rhodium.map = rh;
  MAT.rhodium.needsUpdate = true;
  const sb = sunbrushTexture(); sb.wrapS = sb.wrapT = THREE.RepeatWrapping; sb.repeat.set(0.06, 0.06);
  MAT.steelPolished.specularMap = sb; MAT.steelPolished.needsUpdate = true;
  const cs = sunbrushTexture(); cs.wrapS = cs.wrapT = THREE.RepeatWrapping; cs.repeat.set(0.09, 0.09);
  MAT.caseSteel.specularMap = cs; MAT.caseSteel.needsUpdate = true;
  MAT.brassPolished.needsUpdate = true;
}

/* ============================================================ textures === */
function makeDateTexture() {
  return canvasTexture(512, (ctx, w, h) => {
    ctx.fillStyle = '#0d0f14'; ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    for (let i = 0; i < 31; i++) {
      const a = (-i / 31) * 360;
      ctx.save(); ctx.rotate(a * Math.PI / 180);
      ctx.fillStyle = '#f2f3f5';
      ctx.font = 'bold 104px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), 0, -w * 0.235);
      ctx.restore();
    }
  });
}
function makeDayTexture() {
  const days = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  return canvasTexture(512, (ctx, w, h) => {
    ctx.fillStyle = '#101319'; ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    for (let i = 0; i < 7; i++) {
      ctx.save(); ctx.rotate((-i / 7) * TAU);
      ctx.fillStyle = '#f2f3f5'; ctx.font = 'bold 62px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(days[i], 0, -w * 0.235);
      ctx.restore();
    }
  });
}
function makeMoonTexture() {
  return canvasTexture(512, (ctx, w, h) => {
    ctx.fillStyle = '#0a1024'; ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    for (let k = 0; k < 2; k++) {
      ctx.save(); ctx.rotate(k * Math.PI);
      // stars
      ctx.fillStyle = '#e8ecff';
      for (let i = 0; i < 40; i++) {
        const a = Math.random() * TAU, r = Math.random() * w * 0.48;
        ctx.globalAlpha = 0.4 + Math.random() * 0.6;
        ctx.beginPath(); ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 1.6 + Math.random() * 2.2, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
      const my = w * 0.22;
      const grd = ctx.createRadialGradient(0, my - 8, 4, 0, my, 62);
      grd.addColorStop(0, '#fff8e0'); grd.addColorStop(1, '#c9b98a');
      ctx.fillStyle = grd;
      ctx.beginPath(); ctx.arc(0, my, 56, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(120,110,80,0.25)';
      for (let i = 0; i < 9; i++) {
        const a = Math.random() * TAU, r = Math.random() * 40;
        ctx.beginPath(); ctx.arc(Math.cos(a) * r, my + Math.sin(a) * r, 4 + Math.random() * 8, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  });
}
export function makeDialTexture(opts) { return makeDial(opts); }

/** Dial disc with real apertures for the calendar discs. */
export function makeDialGeometry(displays) {
  const sh = new THREE.Shape(); sh.absarc(0, 0, 15.7, 0, TAU, false);
  const rect = (x, y, w, h, rad) => {
    const h2 = new THREE.Path();
    h2.moveTo(x - w / 2 + rad, y - h / 2);
    h2.lineTo(x + w / 2 - rad, y - h / 2); h2.absarc(x + w / 2 - rad, y - h / 2 + rad, rad, -Math.PI / 2, 0, false);
    h2.lineTo(x + w / 2, y + h / 2 - rad); h2.absarc(x + w / 2 - rad, y + h / 2 - rad, rad, 0, Math.PI / 2, false);
    h2.lineTo(x - w / 2 + rad, y + h / 2); h2.absarc(x - w / 2 + rad, y + h / 2 - rad, rad, Math.PI / 2, Math.PI, false);
    h2.lineTo(x - w / 2, y - h / 2 + rad); h2.absarc(x - w / 2 + rad, y - h / 2 + rad, rad, Math.PI, Math.PI * 1.5, false);
    sh.holes.push(h2);
  };
  const pc = (r, clock) => clockPos(r, clock);
  if (displays.date) { const [x, y] = pc(DIAL.date.winR, DIAL.date.clock); rect(x, y, DIAL.date.w, DIAL.date.h, 0.35); }
  if (displays.day) { const [x, y] = pc(DIAL.day.winR, DIAL.day.clock); rect(x, y, DIAL.day.w, DIAL.day.h, 0.35); }
  if (displays.moon) { const [x, y] = pc(DIAL.moon.winR, DIAL.moon.clock); rect(x, y, DIAL.moon.wr * 2, DIAL.moon.wr * 1.5, DIAL.moon.wr); }
  return new THREE.ShapeGeometry(sh, 48);
}
function makeDial(opts) {
  const S = 1024;
  const R = S / 2;
  const enabled = opts.displays; // {date, day, moon, gmt, power, chrono30, chrono12}
  const slots = opts.slots ?? {};
  return canvasTexture(S, (ctx, w, h) => {
    const c = w / 2;
    // sunburst
    const g = ctx.createRadialGradient(c, c, 10, c, c, c);
    g.addColorStop(0, '#f4f5f7'); g.addColorStop(0.65, '#dfe3e8'); g.addColorStop(1, '#b9bfc7');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, c, 0, TAU); ctx.fill();
    ctx.save(); ctx.globalAlpha = 0.10;
    for (let i = 0; i < 180; i++) {
      ctx.strokeStyle = i % 2 ? '#ffffff' : '#8d939c';
      ctx.beginPath(); ctx.moveTo(c, c);
      ctx.lineTo(c + Math.cos(i * D2R * 2) * c, c + Math.sin(i * D2R * 2) * c); ctx.stroke();
    }
    ctx.restore();
    // minute track
    ctx.strokeStyle = '#22262c'; ctx.lineWidth = 3;
    for (let i = 0; i < 60; i++) {
      const a = i * TAU / 60 - Math.PI / 2;
      const r1 = c * 0.905, r2 = i % 5 ? c * 0.935 : c * 0.865;
      ctx.lineWidth = i % 5 ? 2 : 5;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
      ctx.lineTo(c + Math.cos(a) * r2, c + Math.sin(a) * r2); ctx.stroke();
    }
    // applied indices
    for (let i = 0; i < 12; i++) {
      const a = i * TAU / 12 - Math.PI / 2;
      ctx.save(); ctx.translate(c + Math.cos(a) * c * 0.78, c + Math.sin(a) * c * 0.78); ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = '#1b1e24';
      ctx.beginPath(); ctx.roundRect(-9, -34, 18, 62, 4); ctx.fill();
      ctx.restore();
    }
    // brand
    ctx.fillStyle = '#15181d'; ctx.textAlign = 'center';
    ctx.font = '600 44px Georgia, serif';
    ctx.fillText('CALIBRE', c, c - 246);
    ctx.font = '27px Georgia, serif';
    ctx.fillText('GLM  ·  28 800 A/h', c, c - 208);
    ctx.font = '22px Georgia, serif';
    ctx.fillStyle = '#3c424a';
    ctx.fillText('AUTOMATIC', c, c + 296);

    const sub = (mmr, clockDeg) => {
      const a = (clockDeg - 90) * D2R;
      return [c + mmr * (c / 15.7) * Math.cos(a), c + mmr * (c / 15.7) * Math.sin(a)];
    };
    const subDial = (mmr, clockDeg, rad, label) => {
      const [x, y] = sub(mmr, clockDeg);
      const rr = rad * (c / 15.7);
      const sg = ctx.createRadialGradient(x, y, rr * 0.2, x, y, rr);
      sg.addColorStop(0, '#eceef1'); sg.addColorStop(1, '#c4cad2');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#3a3f47'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#22262c'; ctx.font = '600 22px Georgia, serif'; ctx.textAlign = 'center';
      if (label) ctx.fillText(label, x, y + rr + 26);
      return [x, y, rr];
    };
    // sub-dials / apertures
    if (enabled.gmt) {
      const [x, y, rr] = subDial(DIAL.gmt.r, DIAL.gmt.clock, DIAL.gmt.rad, 'GMT');
      ctx.strokeStyle = '#22262c'; ctx.lineWidth = 3;
      for (let i = 0; i < 24; i++) {
        const a = i * TAU / 24 - Math.PI / 2;
        const r2 = i % 6 ? 0.80 : 0.70;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        ctx.lineTo(x + Math.cos(a) * rr * r2, y + Math.sin(a) * rr * r2); ctx.stroke();
      }
      ctx.font = '600 26px sans-serif'; ctx.fillStyle = '#22262c';
      ctx.fillText('24', x, y - rr * 0.42); ctx.fillText('12', x, y + rr * 0.55);
      ctx.fillText('6', x + rr * 0.5, y + rr * 0.12); ctx.fillText('18', x - rr * 0.52, y + rr * 0.12);
    }
    if (enabled.chrono30) {
      const [x, y, rr] = subDial(DIAL.chrono30.r, DIAL.chrono30.clock, DIAL.chrono30.rad, '30 MIN');
      ctx.strokeStyle = '#22262c'; ctx.lineWidth = 3;
      for (let i = 0; i < 30; i++) {
        const a = i * TAU / 30 - Math.PI / 2;
        const r2 = i % 5 ? 0.86 : 0.74;
        ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        ctx.lineTo(x + Math.cos(a) * rr * r2, y + Math.sin(a) * rr * r2); ctx.stroke();
      }
      for (let i = 0; i < 6; i++) {
        const a = i * TAU / 6 - Math.PI / 2;
        ctx.font = '600 24px sans-serif'; ctx.fillStyle = '#22262c';
        ctx.fillText(String(i * 5), x + Math.cos(a) * rr * 0.56, y + Math.sin(a) * rr * 0.56 + 8);
      }
    }
    if (enabled.chrono12) {
      const [x, y, rr] = subDial(DIAL.chrono12.r, DIAL.chrono12.clock, DIAL.chrono12.rad, '12 H');
      ctx.strokeStyle = '#22262c'; ctx.lineWidth = 3;
      for (let i = 0; i < 12; i++) {
        const a = i * TAU / 12 - Math.PI / 2;
        ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        ctx.lineTo(x + Math.cos(a) * rr * 0.78, y + Math.sin(a) * rr * 0.78); ctx.stroke();
      }
    }
    if (enabled.power) {
      const [x, y, rr] = subDial(DIAL.power.r, DIAL.power.clock, DIAL.power.rad, 'RESERVE');
      ctx.strokeStyle = '#22262c'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(x, y, rr * 0.8, -140 * D2R, -40 * D2R); ctx.stroke();
      ctx.fillStyle = '#22262c'; ctx.font = '600 20px sans-serif';
      ctx.fillText('0', x + Math.cos(-140 * D2R) * rr * 1.02, y + Math.sin(-140 * D2R) * rr * 1.02);
      ctx.fillText('36', x + Math.cos(-40 * D2R) * rr * 0.98, y + Math.sin(-40 * D2R) * rr * 0.98);
    }
    if (enabled.moon) {
      const [x, y] = sub(DIAL.moon.winR, DIAL.moon.clock);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x - 150, y - 60); ctx.lineTo(x + 150, y - 60);
      ctx.arcTo(x + 150, y + 90, x, y + 90, 150);
      ctx.arcTo(x - 150, y + 90, x - 150, y - 60, 150);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = '#0a1024'; ctx.fillRect(x - 160, y - 70, 320, 180);
      ctx.restore();
    }
    if (enabled.date) {
      const [x, y] = sub(DIAL.date.winR, DIAL.date.clock);
      ctx.fillStyle = '#0d0f14'; ctx.fillRect(x - 62, y - 44, 124, 88);
      ctx.strokeStyle = '#8d939c'; ctx.lineWidth = 4; ctx.strokeRect(x - 62, y - 44, 124, 88);
    }
    if (enabled.day) {
      const [x, y] = sub(DIAL.day.winR, DIAL.day.clock);
      ctx.fillStyle = '#101319';
      ctx.beginPath(); ctx.roundRect(x - 88, y - 40, 176, 80, 10); ctx.fill();
      ctx.strokeStyle = '#8d939c'; ctx.lineWidth = 4; ctx.stroke();
    }
  });
}

/* ============================================================== helpers == */
export function handMesh(kind, len, w, mat, thick = 0.2) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(extrude(handShape(kind, len, w), thick, { bevel: true, bevelThickness: thick * 0.3, bevelSize: thick * 0.3 }), mat);
  m.position.z = thick / 2 + 0.1;
  const boss = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.95, w * 0.95, thick * 1.6, 16), mat);
  boss.rotation.x = Math.PI / 2;
  g.add(m, boss);
  return g;
}

/** rev/h for a named train wheel given the current (stepped) escape angle */
export function trainRev(name) {
  const s = SPEC;
  switch (name) {
    case 'barrel': return s.barrel.revH;
    case 'center': return s.center.revH;
    case 'third': return s.third.revH;
    case 'fourth': return s.fourth.revH;
    case 'escape': return s.escape.revH;
  }
  return 0;
}
