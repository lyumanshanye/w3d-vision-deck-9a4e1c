// ---------------------------------------------------------------------------
// 2026 F1 power unit: 1.6 L 90-deg V6 turbo ICE + MGU-K + ES (+ optional MGU-H
// for the 2025 regulation pack).  All internals are kinematically driven by
// crank angle.  Dimensions follow the public 2026 technical regulations where
// published (80 mm max bore -> 53.1 mm stroke for 1600 cc), team-internal data
// is represented by plausible stand-ins (see the notes panel in the UI).
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { loft, tube, strut, sweepZ, roundedRect, ellipse, clamp, lerp } from './util.js';

const BORE = 0.080, STROKE = 0.0531, CRANK_R = STROKE / 2, ROD_L = 0.105;
const BANK = Math.PI / 4;                 // 45 deg each side of vertical -> 90 deg V
const bankDir = b => new THREE.Vector3(b === 0 ? -Math.sin(BANK) : Math.sin(BANK), Math.cos(BANK), 0);
const CYL_Z = [0.185, 0.0, -0.185];       // cylinder stations along crank axis (local z)
const FIRE = [[0, 240, 480], [360, 600, 120]];  // firing phases (crank deg) per bank

export function buildPowerUnit(reg) {
  const G = {};                            // named groups
  const anim = {};                         // animated objects
  const M = mats();

  // --------------------------------------------------------------- ICE block
  const ice = new THREE.Group(); ice.name = 'ice';
  const shellMeshes = [];
  // crankcase: two banks of cylinders + sump, lofted as one shell (cutaway later)
  const caseRings = [];
  for (let i = 0; i <= 14; i++) {
    const z = lerp(0.30, -0.34, i / 14);
    const w = 0.30 * (1 - 0.12 * Math.pow(Math.abs(z) / 0.34, 2));
    caseRings.push(roundedRect(w, 0.20, 0.05, 3, 0.16).map(p => new THREE.Vector3(p[0], p[1], z)));
  }
  const crankcase = new THREE.Mesh(loft(caseRings, { closed: true, capStart: true, capEnd: true }), M.shell);
  ice.add(crankcase); shellMeshes.push(crankcase);
  // sump
  const sump = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.10, 0.56), M.mag);
  sump.position.set(0, 0.02, -0.02); ice.add(sump);
  // cylinder banks (outer barrels) + cam covers
  for (let b = 0; b < 2; b++) {
    const dir = bankDir(b);
    const bank = new THREE.Group();
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.60), M.shell);
    head.position.set(dir.x * 0.115, 0.16 + dir.y * 0.115, -0.0);
    head.rotation.z = b === 0 ? BANK : -BANK;
    bank.add(head); shellMeshes.push(head);
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.05, 0.60), M.carbonPlain);
    cover.position.copy(head.position).addScaledVector(dir, 0.065);
    cover.rotation.z = head.rotation.z;
    bank.add(cover); shellMeshes.push(cover);
    for (let i = 0; i < 3; i++) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.10, 14, 1, true), M.shell);
      barrel.position.set(dir.x * 0.075, 0.16 + dir.y * 0.05 - 0.055, CYL_Z[i]);
      barrel.rotation.z = b === 0 ? BANK : -BANK;
      bank.add(barrel); shellMeshes.push(barrel);
    }
    ice.add(bank);
  }
  // front cover / MGU-K flange plate
  const frontPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.05, 20), M.shell);
  frontPlate.rotation.x = Math.PI / 2; frontPlate.position.set(0, 0.16, 0.325);
  ice.add(frontPlate); shellMeshes.push(frontPlate);

  // crankshaft: 3 shared crankpins (90 deg V6), webs, nose & flywheel flange
  const crank = new THREE.Group(); crank.position.set(0, 0.16, 0);
  const crankGeo = [];
  const mainJ = [[0.34, 0.26], [0.10, 0.02], [-0.10, -0.02], [-0.26, -0.34]];
  for (const [z0, z1] of mainJ) crankGeo.push(strut(new THREE.Vector3(0, 0, z0), new THREE.Vector3(0, 0, z1), 0.026));
  const pinAng = [0, 2 * Math.PI / 3, 4 * Math.PI / 3];
  for (let i = 0; i < 3; i++) {
    const a = pinAng[i];
    const px = Math.sin(a) * CRANK_R, py = Math.cos(a) * CRANK_R;
    crankGeo.push(strut(new THREE.Vector3(px, py, CYL_Z[i] + 0.055), new THREE.Vector3(px, py, CYL_Z[i] - 0.055), 0.022));
    for (const s of [1, -1]) {
      const wz = CYL_Z[i] + s * 0.075;
      const web = new THREE.BoxGeometry(0.09, 0.10, 0.028);
      web.translate(0, 0.028, 0); web.rotateZ(-a); web.translate(px * 0.5, py * 0.5, wz);
      crankGeo.push(web);
    }
  }
  crankGeo.push(strut(new THREE.Vector3(0, 0, 0.34), new THREE.Vector3(0, 0, 0.40), 0.02));
  const crankMesh = new THREE.Mesh(mergeAll(crankGeo), M.steel);
  crank.add(crankMesh);
  anim.crank = crank; ice.add(crank);

  // pistons + conrods
  anim.pistons = []; anim.rods = [];
  const pistGeo = new THREE.CylinderGeometry(BORE / 2 - 0.001, BORE / 2 - 0.002, 0.055, 18, 1);
  pistGeo.translate(0, -0.012, 0);
  const rodGeo = new THREE.CylinderGeometry(0.008, 0.011, ROD_L, 8); rodGeo.translate(0, ROD_L / 2, 0);
  for (let b = 0; b < 2; b++) for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(pistGeo, M.piston);
    const rod = new THREE.Mesh(rodGeo, M.steel);
    const holder = new THREE.Group();
    holder.add(p); ice.add(rod); ice.add(holder);
    holder.rotation.z = b === 0 ? BANK : -BANK;
    anim.pistons.push({ mesh: p, rod, holder, b, i });
  }

  // valve train: 4 camshafts + 24 valves with springs
  anim.cams = []; anim.valves = [];
  const camGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.60, 10); camGeo.rotateX(Math.PI / 2);
  const lobeGeo = new THREE.CylinderGeometry(0.020, 0.020, 0.014, 12); lobeGeo.rotateX(Math.PI / 2);
  lobeGeo.scale(1, 1.45, 1); lobeGeo.translate(0, 0.006, 0);
  for (let b = 0; b < 2; b++) for (let ie = 0; ie < 2; ie++) {
    const cg = new THREE.Group();
    const shaft = new THREE.Mesh(camGeo, M.steel); cg.add(shaft);
    for (let i = 0; i < 3; i++) for (const off of [-0.016, 0.016]) {
      const lobe = new THREE.Mesh(lobeGeo, M.steel);
      lobe.position.z = CYL_Z[i] + off;
      cg.add(lobe);
    }
    const dir = bankDir(b);
    const side = new THREE.Vector3(0, 0, 1).cross(dir).normalize().multiplyScalar(ie === 0 ? 0.030 : -0.030);
    cg.position.set(dir.x * 0.145 + side.x, 0.16 + dir.y * 0.145 + side.y, 0);
    cg.rotation.z = b === 0 ? BANK : -BANK;
    ice.add(cg);
    anim.cams.push({ obj: cg, b, ie });
  }
  const valveStem = new THREE.CylinderGeometry(0.0035, 0.0035, 0.075, 6); valveStem.translate(0, -0.0375, 0);
  const valveHead = new THREE.CylinderGeometry(0.016, 0.013, 0.006, 12); valveHead.translate(0, -0.078, 0);
  const springGeo = makeSpring(0.011, 0.030, 5);
  for (let b = 0; b < 2; b++) for (let i = 0; i < 3; i++) for (let ie = 0; ie < 2; ie++) for (const off of [-0.016, 0.016]) {
    const dir = bankDir(b);
    const side = new THREE.Vector3(0, 0, 1).cross(dir).normalize().multiplyScalar(ie === 0 ? 0.030 : -0.030);
    const base = new THREE.Vector3(dir.x * 0.145 + side.x, 0.16 + dir.y * 0.145 + side.y, CYL_Z[i] + off);
    const v = new THREE.Group();
    const stem = new THREE.Mesh(mergeGeoms([valveHead.clone(), valveStem.clone()]), M.valve);
    const spr = new THREE.Mesh(springGeo, M.steelDark);
    spr.position.y = -0.028;
    v.add(stem); v.add(spr);
    v.position.copy(base);
    v.rotation.z = b === 0 ? BANK : -BANK;
    ice.add(v);
    anim.valves.push({ obj: v, stem, base: base.clone(), b, i, ie });
  }
  G.ice = ice;

  // --------------------------------------------------------------- turbocharger
  const turbo = new THREE.Group(); turbo.name = 'turbo';
  turbo.position.set(0, 0.42, -0.46);
  const compHouse = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), M.alu);
  compHouse.rotation.x = -Math.PI / 2; compHouse.position.z = 0.05; turbo.add(compHouse);
  const compInlet = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.07, 18, 1, true), M.alu);
  compInlet.rotation.x = Math.PI / 2; compInlet.position.z = 0.115; turbo.add(compInlet);
  const turHouse = new THREE.Mesh(new THREE.SphereGeometry(0.080, 20, 14, 0, Math.PI * 2, Math.PI * 0.38, Math.PI * 0.62), M.steelDark);
  turHouse.rotation.x = -Math.PI / 2; turHouse.position.z = -0.05; turbo.add(turHouse);
  const centre = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.040, 0.10, 16), M.mag);
  centre.rotation.x = Math.PI / 2; turbo.add(centre);
  // wastegate (2026: turbo runs a wastegate, no MGU-H)
  const wg = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.024, 0.10, 10), M.steelDark);
  wg.position.set(0.075, 0.02, -0.05); wg.rotation.z = Math.PI / 2.4; turbo.add(wg);
  // compressor + turbine wheels
  anim.compWheel = makeImpeller(0.062, 9, M.aluPolished); anim.compWheel.position.z = 0.055; turbo.add(anim.compWheel);
  anim.turWheel = makeImpeller(0.058, 11, M.inconel); anim.turWheel.position.z = -0.055; turbo.add(anim.turWheel);
  if (reg.mguH) {
    const mguH = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.07, 18), M.copper);
    mguH.rotation.x = Math.PI / 2; mguH.position.z = 0.0; turbo.add(mguH);
  }
  G.turbo = turbo;

  // --------------------------------------------------------------- MGU-K
  const mguk = new THREE.Group(); mguk.name = 'mguk';
  mguk.position.set(0, 0.16, 0.40);
  const mgukBody = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.11, 22), M.copper);
  mgukBody.rotation.x = Math.PI / 2; mguk.add(mgukBody);
  const mgukEnd = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 18), M.aluPolished);
  mgukEnd.rotation.x = Math.PI / 2; mgukEnd.position.z = 0.065; mguk.add(mgukEnd);
  anim.mgukRotor = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.10, 14), M.steel);
  anim.mgukRotor.rotation.x = Math.PI / 2; mguk.add(anim.mgukRotor);
  G.mguk = mguk;

  // --------------------------------------------------------------- exhaust
  const exhaust = new THREE.Group(); exhaust.name = 'exhaust';
  for (let b = 0; b < 2; b++) {
    const dir = bankDir(b);
    for (let i = 0; i < 3; i++) {
      const start = new THREE.Vector3(dir.x * 0.13, 0.30, CYL_Z[i]);
      const mid = new THREE.Vector3(dir.x * 0.20, 0.40, CYL_Z[i] - 0.16);
      const end = new THREE.Vector3(dir.x * 0.05, 0.42, -0.40);
      const curve = new THREE.CatmullRomCurve3([start, mid, end]);
      const m = new THREE.Mesh(tube(curve, t => 0.019 * (1 - 0.25 * t), 14, 8), M.inconel);
      exhaust.add(m);
    }
  }
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.16, 16, 1, true), M.inconel);
  tail.rotation.x = Math.PI / 2; tail.position.set(0, 0.42, -0.55); exhaust.add(tail);
  const wgPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 10, 1, true), M.steelDark);
  wgPipe.rotation.x = Math.PI / 2; wgPipe.position.set(0.09, 0.44, -0.55); exhaust.add(wgPipe);
  G.exhaust = exhaust;

  // --------------------------------------------------------------- energy store
  const es = new THREE.Group(); es.name = 'es';
  es.position.set(0, 0.30, 0.42);
  const esBody = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.22, 0.34), M.battery);
  es.add(esBody);
  for (let i = 0; i < 4; i++) {
    const cell = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.045, 0.30), M.batteryCell);
    cell.position.y = -0.075 + i * 0.05; es.add(cell);
  }
  const esBus = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.03, 0.10), M.copper);
  esBus.position.set(0, 0.12, 0.1); es.add(esBus);
  G.es = es;

  // --------------------------------------------------------------- fuel cell
  const fuel = new THREE.Group(); fuel.name = 'fuelcell';
  fuel.position.set(0, 0.34, -0.02);
  const fuelRings = [];
  for (let i = 0; i <= 8; i++) {
    const z = lerp(0.34, -0.40, i / 8);
    const k = Math.sin(Math.PI * (0.15 + 0.7 * i / 8));
    fuelRings.push(roundedRect(0.30 * (0.55 + 0.45 * k), 0.26 * (0.55 + 0.45 * k), 0.06, 3).map(p => new THREE.Vector3(p[0], p[1], z)));
  }
  fuel.add(new THREE.Mesh(loft(fuelRings, { closed: true, capStart: true, capEnd: true }), M.fuelbag));
  G.fuelcell = fuel;

  // --------------------------------------------------------------- control electronics
  const ce = new THREE.Group(); ce.name = 'ce';
  ce.position.set(0.16, 0.24, 0.30);
  ce.add(new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.16, 0.22), M.ceBox));
  G.ce = ce;

  // anchors for energy flow
  const anchors = {};
  for (const k of ['ice', 'turbo', 'mguk', 'es', 'ce', 'fuelcell']) {
    const o = new THREE.Object3D(); G[k].add(o); anchors[k] = o;
  }
  return { groups: G, anim, anchors, CYL_Z, bankDir, FIRE, shellMat: M.shell, shellMeshes };
}

// crank-slider kinematics: piston distance from crank centre along bank axis
export function pistonPos(crankAngle, bank, i) {
  const pin = [0, 2 * Math.PI / 3, 4 * Math.PI / 3][i];
  const a = crankAngle + pin;
  const s = CRANK_R * Math.sin(a);
  return CRANK_R * Math.cos(a) + Math.sqrt(ROD_L * ROD_L - s * s);
}

function makeSpring(r, h, turns) {
  const pts = [];
  const n = turns * 10;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(new THREE.Vector3(Math.cos(t * turns * 6.283) * r, -t * h, Math.sin(t * turns * 6.283) * r));
  }
  return tube(new THREE.CatmullRomCurve3(pts), 0.0022, n, 5);
}

function makeImpeller(r, blades, mat) {
  const g = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.ConeGeometry(r * 0.45, r * 0.9, 14), mat);
  hub.rotation.x = -Math.PI / 2; g.add(hub);
  const bg = new THREE.BoxGeometry(r * 0.75, 0.004, r * 0.28);
  bg.translate(r * 0.5, 0, 0);
  for (let i = 0; i < blades; i++) {
    const b = new THREE.Mesh(bg, mat);
    b.rotation.z = i / blades * Math.PI * 2;
    b.rotation.y = 0.6;
    g.add(b);
  }
  return g;
}

function mergeGeoms(list) {
  let total = 0;
  const pos = [], nor = [], idx = [];
  for (const g of list) {
    const p = g.attributes.position, nrm = g.attributes.normal || (g.computeVertexNormals(), g.attributes.normal);
    const base = pos.length / 3;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(nrm.getX(i), nrm.getY(i), nrm.getZ(i)); }
    const ix = g.index;
    if (ix) for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + base);
    else for (let i = 0; i < p.count; i++) idx.push(i + base);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
function mergeAll(list) { return mergeGeoms(list); }

function mats() {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  return {
    alu: std({ color: 0x9aa3ad, metalness: 0.85, roughness: 0.42 }),
    aluDark: std({ color: 0x6d747c, metalness: 0.8, roughness: 0.5 }),
    aluPolished: std({ color: 0xd7dde3, metalness: 1.0, roughness: 0.18 }),
    mag: std({ color: 0x7d838a, metalness: 0.7, roughness: 0.55 }),
    steel: std({ color: 0xb9c0c7, metalness: 1.0, roughness: 0.3 }),
    steelDark: std({ color: 0x54595f, metalness: 0.9, roughness: 0.5 }),
    inconel: std({ color: 0x8a7f6a, metalness: 0.9, roughness: 0.45 }),
    copper: std({ color: 0xb0622e, metalness: 0.95, roughness: 0.35 }),
    piston: std({ color: 0xc8ccd2, metalness: 0.95, roughness: 0.25 }),
    valve: std({ color: 0xaeb4bb, metalness: 1.0, roughness: 0.22 }),
    carbonPlain: std({ color: 0x14161a, metalness: 0.3, roughness: 0.45 }),
    shell: std({ color: 0x99a2ab, metalness: 0.82, roughness: 0.42 }),
    battery: std({ color: 0x0f2e22, metalness: 0.4, roughness: 0.5 }),
    batteryCell: std({ color: 0x1d7a4f, metalness: 0.6, roughness: 0.4, emissive: 0x06301c, emissiveIntensity: 0.6 }),
    fuelbag: std({ color: 0x20242b, metalness: 0.2, roughness: 0.7 }),
    ceBox: std({ color: 0x23272e, metalness: 0.5, roughness: 0.5 }),
  };
}

// ---------------------------------------------------------------------------
// per-frame kinematics
// ---------------------------------------------------------------------------
const D2R = Math.PI / 180;
function lobeLift(camDeg, centerDeg, durDeg, max) {
  let d = ((camDeg - centerDeg) % 360 + 540) % 360 - 180;
  if (Math.abs(d) > durDeg / 2) return 0;
  const x = 0.5 + 0.5 * Math.cos(Math.PI * d / (durDeg / 2));
  return max * Math.pow(x, 1.25);
}

export function updatePowerUnit(pu, crankAngle, turboAngle) {
  const { anim, CYL_Z, bankDir, FIRE } = pu;
  anim.crank.rotation.z = crankAngle;
  const crankCenter = new THREE.Vector3(0, 0.16, 0);
  for (const P of anim.pistons) {
    const dir = bankDir(P.b);
    const d = pistonPos(crankAngle, P.b, P.i);
    P.holder.position.copy(crankCenter).addScaledVector(dir, d);
    const pin = [0, 2 * Math.PI / 3, 4 * Math.PI / 3][P.i];
    const a = crankAngle + pin;
    const cp = new THREE.Vector3(Math.sin(a) * CRANK_R, 0.16 + Math.cos(a) * CRANK_R, CYL_Z[P.i]);
    const pp = P.holder.position.clone();
    const v = pp.clone().sub(cp);
    P.rod.position.copy(cp);
    P.rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
  }
  const camDeg = (crankAngle / D2R) / 2;
  for (const C of anim.cams) {
    const phase = FIRE[C.b][C.i0 || 0] || 0;
    C.obj.rotation.z = (C.b === 0 ? BANK : -BANK) + crankAngle / 2;
  }
  for (const V of anim.valves) {
    const phase = FIRE[V.b][V.i] / 2;             // cam degrees
    const c = camDeg - phase;
    const center = V.ie === 0 ? 225 : 130;       // intake / exhaust lobe centres (cam deg)
    const lift = lobeLift(c, center, 118, 0.0105);
    V.obj.position.copy(V.base).addScaledVector(bankDir(V.b), -lift);
    V.lift = lift;
  }
  anim.compWheel.rotation.z = turboAngle;
  anim.turWheel.rotation.z = turboAngle;
  anim.mgukRotor.rotation.z = crankAngle;
}
