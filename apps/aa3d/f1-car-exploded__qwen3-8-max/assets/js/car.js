// ---------------------------------------------------------------------------
// 2026-spec Formula One car, built procedurally.  Every assembly is a named
// part with a home transform, an explosion direction (its assembly direction)
// and a stagger window so nothing inter-penetrates while exploding.
// Dimensions follow the published 2026 FIA Technical Regulations:
//   overall length 5630 mm, width 1900 mm, wheelbase 3400 mm, min mass 768 kg,
//   18-inch wheels, narrower tyres, active aero front+rear, halo mandated.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import {
  loft, sweepZ, tube, strut, wingSpan, airfoil, roundedRect, ellipse,
  carbonTexture, tyreTexture, discTexture, numberTexture, clamp, lerp, easeInOut
} from './util.js';
import { buildPowerUnit, updatePowerUnit } from './pu.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const CAR_DIMS = {
  wheelbase: 3.40, length: 5.63, width: 1.90,
  frontAxleZ: 1.66, rearAxleZ: -1.74,
  frontX: 0.81, rearX: 0.75, frontR: 0.335, rearR: 0.355,
  frontW: 0.28, rearW: 0.40, rimR: 0.2286,   // 18-inch rim
};

export function buildCar(reg) {
  const D = CAR_DIMS;
  const parts = [];
  const root = new THREE.Group();
  root.name = 'car';

  // ------------------------------------------------------------ materials
  const carbon = carbonTexture(256);
  const matCarbon = new THREE.MeshStandardMaterial({
    color: 0xffffff, map: carbon, roughness: 0.38, metalness: 0.45, envMapIntensity: 1.2
  });
  const paint = (c, rough = 0.32) => new THREE.MeshStandardMaterial({
    color: c, roughness: rough, metalness: 0.5, envMapIntensity: 1.35
  });
  const L1 = paint(0x0f5468);          // petrol teal (main livery)
  const L2 = paint(0x12e0c0, 0.25);    // plasma teal accent
  const L3 = paint(0xf2f5f7, 0.28);    // white
  const carbonBare = new THREE.MeshStandardMaterial({ color: 0x181b20, map: carbon, roughness: 0.48, metalness: 0.4, envMapIntensity: 1.1 });
  const titanium = new THREE.MeshStandardMaterial({ color: 0x8d939b, metalness: 0.9, roughness: 0.42 });
  const steelDark = new THREE.MeshStandardMaterial({ color: 0x3c4046, metalness: 0.85, roughness: 0.5 });
  const alu = new THREE.MeshStandardMaterial({ color: 0xa8b0b8, metalness: 0.85, roughness: 0.4 });
  const black = new THREE.MeshStandardMaterial({ color: 0x0a0b0d, roughness: 0.85, metalness: 0.1 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x131316, roughness: 0.9, metalness: 0.0 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x101820, roughness: 0.12, metalness: 0.6, transparent: true, opacity: 0.8 });

  const tyreTexF = tyreTexture(512, reg.tyreBand);
  const tyreTexR = tyreTexture(512, reg.tyreBand);
  tyreTexF.repeat.set(3, 1); tyreTexR.repeat.set(3, 1);
  const matTyreF = new THREE.MeshStandardMaterial({ map: tyreTexF, roughness: 0.88, metalness: 0.0 });
  const matTyreR = new THREE.MeshStandardMaterial({ map: tyreTexR, roughness: 0.88, metalness: 0.0 });
  const discTex = discTexture(512);
  const makeDiscMat = () => new THREE.MeshStandardMaterial({
    color: 0x2a2d31, map: discTex, roughness: 0.6, metalness: 0.5,
    emissive: 0xff4400, emissiveIntensity: 0.0
  });

  const mesh = (geo, mat, parent, name) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name || '';
    m.castShadow = true; m.receiveShadow = true;
    (parent || root).add(m);
    return m;
  };

  function addPart(id, label, group, offset, t0, t1, desc) {
    group.name = id;
    group.userData.partId = id;
    root.add(group);
    const rec = { id, label, group, home: group.position.clone(), offset: new THREE.Vector3(...offset), t0, t1, desc, basePos: group.position.clone() };
    parts.push(rec);
    return rec;
  }

  // ------------------------------------------------------------ survival cell
  const mono = new THREE.Group();
  // open-top survival cell ("bath"): sections are open arcs so the driver,
  // seat, halo and energy store lift straight out of the tub.
  const bathSec = (z, hw, top, bot) => {
    const s = (top - bot) * 0.42, hh = (top - bot) * 0.58, cy = top - s;
    const pts = [[-hw, top], [-hw, cy]];
    const n = 10;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI + i / n * Math.PI;
      pts.push([hw * Math.cos(a) * 0.98, cy + hh * Math.sin(a)]);
    }
    pts.push([hw, cy], [hw, top]);
    return { z, pts };
  };
  const tubProfile = [
    [0.62, 0.26, 0.60, 0.13], [0.40, 0.29, 0.62, 0.12], [0.10, 0.30, 0.63, 0.11],
    [-0.20, 0.30, 0.63, 0.11], [-0.45, 0.29, 0.62, 0.12], [-0.58, 0.26, 0.60, 0.13],
  ];
  mesh(sweepZ(tubProfile.map(a => bathSec(a[0], a[1], a[2], a[3])), { closed: false }), matCarbon, mono, 'tub');
  // nose + front deck (closed)
  const noseSections = [
    [2.82, 0.10, 0.07, 0.245], [2.62, 0.15, 0.10, 0.240], [2.32, 0.21, 0.13, 0.235],
    [2.00, 0.27, 0.17, 0.230], [1.70, 0.32, 0.21, 0.230], [1.30, 0.37, 0.27, 0.250],
    [0.95, 0.43, 0.34, 0.280], [0.62, 0.52, 0.47, 0.365],
  ].map(s => ({ z: s[0], pts: roundedRect(s[1], s[2], Math.min(s[2] * 0.45, s[1] * 0.4), 3, s[3]) }));
  mesh(sweepZ(noseSections, { closed: true, capStart: true, capEnd: true }), matCarbon, mono, 'nose');
  // rear deck / bulkhead (closed)
  const rearDeck = [
    [-0.58, 0.52, 0.47, 0.365], [-0.72, 0.46, 0.42, 0.36], [-0.86, 0.38, 0.36, 0.35],
  ].map(s => ({ z: s[0], pts: roundedRect(s[1], s[2], Math.min(s[2] * 0.45, s[1] * 0.4), 3, s[3]) }));
  mesh(sweepZ(rearDeck, { closed: true, capStart: true, capEnd: true }), matCarbon, mono, 'rearDeck');
  // nose tip cap & livery stripe
  const stripe = mesh(new THREE.BoxGeometry(0.055, 0.02, 2.2), L2, mono, 'noseStripe');
  stripe.position.set(0, 0.315, 1.75);
  // cockpit opening: recessed interior + padded surround
  const interior = mesh(new THREE.BoxGeometry(0.44, 0.30, 0.86), black, mono, 'cockpitInterior');
  interior.position.set(0, 0.50, 0.02);
  const surround = mesh(new THREE.TorusGeometry(0.30, 0.035, 8, 20), L1, mono, 'cockpitSurround');
  surround.rotation.x = Math.PI / 2; surround.scale.set(0.80, 1.45, 1);
  surround.position.set(0, 0.635, 0.02);
  // roll hoop structure (part of the survival cell)
  const hoop = mesh(tube(new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.16, 0.60, -0.42), new THREE.Vector3(-0.13, 0.92, -0.46),
    new THREE.Vector3(0, 1.00, -0.48), new THREE.Vector3(0.13, 0.92, -0.46), new THREE.Vector3(0.16, 0.60, -0.42)
  ]), 0.028, 20, 8), carbonBare, mono, 'rollHoop');
  // side impact structures
  for (const s of [1, -1]) {
    const sis = mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.28, 10), carbonBare, mono, 'sis');
    sis.rotation.z = Math.PI / 2 * s; sis.position.set(s * 0.42, 0.35, -0.15);
  }
  // front impact structure inside nose
  const fis = mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.5, 12), carbonBare, mono, 'fis');
  fis.rotation.x = Math.PI / 2; fis.position.set(0, 0.24, 2.62);
  addPart('monocoque', 'Survival cell (monocoque) + nose', mono, [0, 0, 0], 0, 1,
    'Carbon-fibre monocoque: driver survival cell, front impact structure, side impact structures and roll hoop. 2026 regs keep the halo and a stronger side-intrusion panel.');

  // ------------------------------------------------------------ halo
  const halo = new THREE.Group();
  const haloMat = titanium;
  const halfHalo = [
    new THREE.Vector3(0, 0.62, 0.50), new THREE.Vector3(0, 0.90, 0.40), new THREE.Vector3(0.10, 0.955, 0.20),
    new THREE.Vector3(0.30, 0.95, -0.05), new THREE.Vector3(0.30, 0.90, -0.40), new THREE.Vector3(0.16, 0.80, -0.50),
  ];
  for (const s of [1, -1]) {
    const pts = halfHalo.map(p => new THREE.Vector3(p.x * s, p.y, p.z));
    mesh(tube(new THREE.CatmullRomCurve3(pts), t => 0.020 - 0.006 * t, 26, 10), haloMat, halo, 'haloTube');
  }
  const rearStrut = mesh(tube(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.94, -0.10), new THREE.Vector3(0, 0.86, -0.40), new THREE.Vector3(0, 0.66, -0.50)
  ]), 0.020, 12, 8), haloMat, halo, 'haloStrut');
  const haloFair = mesh(tube(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.955, 0.30), new THREE.Vector3(0, 0.985, 0.0), new THREE.Vector3(0, 0.965, -0.25)
  ]), 0.026, 14, 8), L1, halo, 'haloFairing');
  addPart('halo', 'Halo (titanium, FIA-homologated)', halo, [0, 1.75, 0.45], 0.50, 0.78,
    'Grade-5 titanium hoop, ~9 kg, must pass a 125 kN static load test. Bolted to three points on the survival cell.');

  // ------------------------------------------------------------ cockpit / driver
  const cockpit = new THREE.Group();
  const seat = mesh(new THREE.BoxGeometry(0.42, 0.34, 0.72), carbonBare, cockpit, 'seat');
  seat.position.set(0, 0.42, -0.10); seat.rotation.x = -0.28;
  const headrest = mesh(new THREE.BoxGeometry(0.30, 0.16, 0.26), L1, cockpit, 'headrest');
  headrest.position.set(0, 0.66, -0.30);
  const torso = mesh(new THREE.SphereGeometry(0.17, 14, 10), L3, cockpit, 'driverTorso');
  torso.scale.set(1.25, 1.0, 0.8); torso.position.set(0, 0.55, -0.05);
  const helmet = mesh(new THREE.SphereGeometry(0.115, 18, 14), L2, cockpit, 'helmet');
  helmet.scale.set(0.95, 1.0, 1.15); helmet.position.set(0, 0.74, 0.02);
  const visor = mesh(new THREE.SphereGeometry(0.108, 16, 10, -0.9, 1.8, 1.1, 0.7), glass, cockpit, 'visor');
  visor.scale.set(0.98, 1.0, 1.18); visor.position.copy(helmet.position);
  const shoulders = mesh(new THREE.BoxGeometry(0.46, 0.12, 0.24), L3, cockpit, 'shoulders');
  shoulders.position.set(0, 0.60, 0.02); shoulders.rotation.x = 0.2;
  // steering wheel
  const wheelPivot = new THREE.Group(); wheelPivot.position.set(0, 0.60, 0.42); wheelPivot.rotation.x = -0.35;
  const sw = mesh(new THREE.BoxGeometry(0.26, 0.14, 0.05), carbonBare, wheelPivot, 'steeringWheel');
  for (const s of [1, -1]) {
    const grip = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.11, 10), rubber, wheelPivot, 'grip');
    grip.position.set(s * 0.14, 0, 0); grip.rotation.z = Math.PI / 2;
  }
  const swDisplay = mesh(new THREE.BoxGeometry(0.12, 0.06, 0.012), new THREE.MeshBasicMaterial({ color: 0x101418 }), wheelPivot, 'wheelDisplay');
  swDisplay.position.set(0, 0.03, 0.03);
  cockpit.add(wheelPivot);
  addPart('cockpit', 'Cockpit: seat, driver, wheel', cockpit, [0, 1.15, 0.60], 0.55, 0.82,
    'Six-point harness, moulded seat and removable steering wheel (display, shift lights, rotary maps). Driver heads are protected by the halo.');

  // ------------------------------------------------------------ floor
  const floor = new THREE.Group();
  const planPts = [];
  const planHalf = [[1.02, 0.16], [0.95, 0.36], [0.80, 0.52], [0.50, 0.66], [0.10, 0.73],
  [-0.60, 0.76], [-1.10, 0.74], [-1.36, 0.66], [-1.42, 0.40], [-1.42, 0.0]];
  for (const [z, x] of planHalf) planPts.push(new THREE.Vector2(x, z));
  for (let i = planHalf.length - 2; i >= 0; i--) planPts.push(new THREE.Vector2(-planHalf[i][0], planHalf[i][1]));
  const floorShape = new THREE.Shape(planPts);
  const floorGeo = new THREE.ExtrudeGeometry(floorShape, { depth: 0.035, bevelEnabled: false });
  floorGeo.rotateX(Math.PI / 2);
  const floorMesh = mesh(floorGeo, carbonBare, floor, 'floorPlate');
  floorMesh.position.y = 0.012;
  // plank
  const plank = mesh(new THREE.BoxGeometry(0.30, 0.012, 2.3), new THREE.MeshStandardMaterial({ color: 0x6b5a3a, roughness: 0.8 }), floor, 'plank');
  plank.position.set(0, 0.006, -0.2);
  // edge wings (curled outer edge, 2026 style)
  for (const s of [1, -1]) {
    const st = [];
    for (let i = 0; i <= 8; i++) {
      const z = lerp(0.6, -1.35, i / 8);
      st.push({ x: s * (0.70 + 0.05 * Math.sin(i / 8 * 2.2)), y: 0.045, z, chord: 0.10, aoa: s * 0.5 });
    }
    const ew = mesh(wingSpan(st, airfoil(8, 0.10, 0.30), {}), carbonBare, floor, 'floorEdgeWing');
    floor.add(ew);
  }
  addPart('floor', 'Floor + edge wings (ground effect)', floor, [0, -1.25, 0.15], 0.15, 0.50,
    'Underfloor venturi tunnels generate most of the downforce. 2026 floors are ~150 mm narrower than 2025 with a simpler edge.');

  // ------------------------------------------------------------ diffuser
  const diff = new THREE.Group();
  const dRings = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8, z = lerp(-1.38, -2.42, t);
    const yTop = lerp(0.10, 0.46, Math.pow(t, 1.35));
    const w = lerp(0.72, 0.52, t);
    const ring = [];
    const n = 10;
    for (let j = 0; j <= n; j++) {
      const x = lerp(-w, w, j / n);
      const y = yTop - 0.05 * Math.cos(x / w * Math.PI / 2) + 0.02 * Math.pow(Math.abs(x / w), 3);
      ring.push(new THREE.Vector3(x, y, z));
    }
    dRings.push(ring);
  }
  mesh(loft(dRings, { closed: false }), carbonBare, diff, 'diffuserRoof');
  for (const s of [1, -1]) {
    const wall = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8, z = lerp(-1.38, -2.42, t);
      const yTop = lerp(0.10, 0.46, Math.pow(t, 1.35));
      wall.push([new THREE.Vector3(s * lerp(0.72, 0.52, t), yTop, z), new THREE.Vector3(s * lerp(0.72, 0.52, t), 0.02, z)]);
    }
    const rings = [];
    for (let i = 0; i <= 8; i++) rings.push([wall[i][0], new THREE.Vector3(wall[i][0].x, (wall[i][0].y + 0.02) / 2, wall[i][0].z), wall[i][1], new THREE.Vector3(wall[i][0].x - s * 0.012, (wall[i][0].y + 0.02) / 2, wall[i][0].z)]);
    mesh(loft(rings, { closed: true }), carbonBare, diff, 'diffuserWall');
  }
  for (const fx of [-0.24, 0.24]) {
    const fin = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6, z = lerp(-1.45, -2.40, t);
      const yTop = lerp(0.11, 0.44, Math.pow(t, 1.35));
      fin.push([new THREE.Vector3(fx, yTop, z), new THREE.Vector3(fx, 0.03, z)]);
    }
    const rings = [];
    for (let i = 0; i <= 6; i++) rings.push([fin[i][0], new THREE.Vector3(fx, (fin[i][0].y + 0.03) / 2, fin[i][0].z), fin[i][1], new THREE.Vector3(fx + 0.010, (fin[i][0].y + 0.03) / 2, fin[i][0].z)]);
    mesh(loft(rings, { closed: true }), carbonBare, diff, 'diffuserFence');
  }
  addPart('diffuser', 'Diffuser', diff, [0, -0.85, -1.55], 0.25, 0.55,
    'Expands the underfloor flow back to ambient pressure, sealing the venturi tunnels. Strakes/fences manage the vortex structure.');

  // ------------------------------------------------------------ sidepods + radiators
  const sidepodSecs = [
    [0.62, 0.26, 0.30, 0.40, 0.36], [0.34, 0.38, 0.36, 0.40, 0.34], [-0.20, 0.42, 0.38, 0.38, 0.32],
    [-0.70, 0.40, 0.34, 0.34, 0.30], [-1.20, 0.32, 0.28, 0.28, 0.28], [-1.72, 0.20, 0.18, 0.22, 0.26],
  ];
  for (const s of [1, -1]) {
    const g = new THREE.Group();
    const secs = sidepodSecs.map(a => ({
      z: a[0], pts: roundedRect(a[1], a[2], Math.min(a[1], a[2]) * 0.42, 3).map(p => [p[0] * s + s * a[3], p[1] + a[4]])
    }));
    mesh(sweepZ(secs, { closed: true, capStart: true, capEnd: true }), L1, g, 'sidepodBody');
    // inlet mouth
    const mouth = mesh(new THREE.TorusGeometry(0.13, 0.022, 8, 16), L2, g, 'inletLip');
    mouth.scale.set(1.0, 1.15, 1);
    mouth.position.set(s * 0.40, 0.40, 0.615);
    const mouthHole = mesh(new THREE.CircleGeometry(0.125, 16), black, g, 'inletHole');
    mouthHole.position.set(s * 0.40, 0.40, 0.612);
    // cooling outlet
    const outlet = mesh(new THREE.BoxGeometry(0.16, 0.10, 0.30), black, g, 'outlet');
    outlet.position.set(s * 0.30, 0.30, -1.55); outlet.rotation.x = 0.3;
    addPart(s > 0 ? 'sidepodL' : 'sidepodR', `Sidepod ${s > 0 ? 'left' : 'right'} bodywork`, g,
      [s * 1.35, 0.75, -0.10], 0.30, 0.55,
      'Bodywork ducting: feeds the radiators and shapes the flow to the beam wing/diffuser. 2026 pods are slimmer with a taller inlet.');

    const rad = new THREE.Group();
    const radCore = mesh(new THREE.BoxGeometry(0.05, 0.30, 0.42), new THREE.MeshStandardMaterial({ color: 0x9fb2bd, metalness: 0.9, roughness: 0.35 }), rad, 'radiatorCore');
    radCore.position.set(s * 0.40, 0.40, 0.20);
    radCore.rotation.y = s * 0.35;
    for (let i = 0; i < 6; i++) {
      const fin = mesh(new THREE.BoxGeometry(0.045, 0.28, 0.006), alu, rad, 'radFin');
      fin.position.set(s * 0.40, 0.40, 0.02 + i * 0.07);
      fin.rotation.y = s * 0.35;
    }
    addPart(s > 0 ? 'radiatorL' : 'radiatorR', `Radiator + cooling loop ${s > 0 ? 'L' : 'R'}`, rad,
      [s * 0.75, 1.35, 0.10], 0.45, 0.75,
      'Water/coolant radiators for the ICE and MGU-K inverters. Angled cores dump air through the top outlet.');
  }

  // ------------------------------------------------------------ engine cover
  const cover = new THREE.Group();
  const coverSecs = [
    [-0.30, 0.60, 0.44, 0.56], [-0.80, 0.50, 0.42, 0.56], [-1.30, 0.36, 0.35, 0.53],
    [-1.80, 0.24, 0.27, 0.51], [-2.28, 0.13, 0.16, 0.50],
  ].map(a => ({ z: a[0], pts: roundedRect(a[1], a[2], Math.min(a[1], a[2]) * 0.5, 4, a[3]) }));
  mesh(sweepZ(coverSecs, { closed: true, capStart: true, capEnd: true }), L1, cover, 'engineCover');
  // airbox intake above driver
  const intake = mesh(tube(new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.86, -0.20), new THREE.Vector3(0, 0.90, -0.34), new THREE.Vector3(0, 0.88, -0.50)
  ]), t => 0.13 - 0.02 * t, 10, 14), L1, cover, 'airbox');
  const intakeHole = mesh(new THREE.CircleGeometry(0.105, 18), black, cover, 'airboxHole');
  intakeHole.position.set(0, 0.875, -0.195); intakeHole.rotation.x = -0.25;
  const intakeLip = mesh(new THREE.TorusGeometry(0.105, 0.014, 8, 18), L2, cover, 'airboxLip');
  intakeLip.position.copy(intakeHole.position); intakeLip.rotation.x = Math.PI / 2 - 0.25;
  // dorsal fin
  const finShape = new THREE.Shape();
  finShape.moveTo(-0.95, 0.66); finShape.lineTo(-2.25, 0.60); finShape.lineTo(-2.30, 0.98);
  finShape.lineTo(-1.10, 0.98); finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.014, bevelEnabled: false });
  finGeo.rotateY(-Math.PI / 2);
  const fin = mesh(finGeo, L1, cover, 'sharkFin');
  fin.position.x = 0.007;
  const numTex = numberTexture('26');
  const numMat = new THREE.MeshBasicMaterial({ map: numTex, transparent: true });
  for (const s of [1, -1]) {
    const np = mesh(new THREE.PlaneGeometry(0.20, 0.20), numMat, cover, 'carNumber');
    np.position.set(s * 0.20, 0.60, -1.05); np.rotation.y = s * Math.PI / 2;
  }
  addPart('engineCover', 'Engine cover, airbox, fin', cover, [0, 1.55, -0.90], 0.40, 0.70,
    'Bodywork over the PU: airbox feeds the turbo compressor, dorsal fin aids yaw stability. Removed as one piece in the pit lane.');

  // ------------------------------------------------------------ front wing
  const fw = new THREE.Group();
  const fwProfile = airfoil(12, 0.10, 0.35);
  const mkStations = (chord, z, y, aoa, twist = 0) => {
    const st = [];
    for (let i = 0; i <= 8; i++) {
      const x = lerp(-0.775, 0.775, i / 8);
      const edge = Math.pow(Math.abs(x) / 0.775, 3);
      st.push({ x, chord: chord * (1 - 0.10 * edge), z: z + 0.02 * edge, y: y + 0.045 * edge, aoa: aoa + twist * edge });
    }
    return st;
  };
  mesh(wingSpan(mkStations(0.30, 2.44, 0.075, 0.16), fwProfile), matCarbon, fw, 'fwMain');
  mesh(wingSpan(mkStations(0.17, 2.60, 0.105, 0.42), fwProfile), L1, fw, 'fwFlap1');
  const fwFlap2Pivot = new THREE.Group();
  fwFlap2Pivot.position.set(0, 0.135, 2.665);
  const fwFlap2 = mesh(wingSpan(mkStations(0.15, 0, 0, 0.62), fwProfile), L2, fwFlap2Pivot, 'fwFlap2');
  fwFlap2Pivot.add(fwFlap2); fw.add(fwFlap2Pivot);
  for (const s of [1, -1]) {
    const ep = mesh(new THREE.BoxGeometry(0.014, 0.24, 0.52), L3, fw, 'fwEndplate');
    ep.position.set(s * 0.782, 0.16, 2.62); ep.rotation.x = -0.10;
    const dive = mesh(new THREE.BoxGeometry(0.10, 0.012, 0.30), carbonBare, fw, 'fwDive');
    dive.position.set(s * 0.74, 0.05, 2.50);
  }
  for (const s of [1, -1]) {
    const pylon = mesh(new THREE.BoxGeometry(0.03, 0.10, 0.24), carbonBare, fw, 'fwPylon');
    pylon.position.set(s * 0.10, 0.17, 2.62);
  }
  addPart('frontWing', 'Front wing (active, 3 elements)', fw, [0, -0.25, 1.85], 0.05, 0.35,
    '2026 active aero: the upper flap rotates with the rear wing between Z-mode (downforce) and X-mode (low drag).');

  // ------------------------------------------------------------ rear wing + beam wing
  const rw = new THREE.Group();
  const rwProfile = airfoil(12, 0.11, 0.42);
  const rwSt = (chord, z, y, aoa) => {
    const st = [];
    for (let i = 0; i <= 6; i++) {
      const x = lerp(-0.46, 0.46, i / 6);
      st.push({ x, chord, z, y: y - 0.02 * Math.pow(Math.abs(x) / 0.46, 2), aoa });
    }
    return st;
  };
  mesh(wingSpan(rwSt(0.30, -2.30, 0.760, 0.30), rwProfile), matCarbon, rw, 'rwMain');
  const rwFlapPivot = new THREE.Group(); rwFlapPivot.position.set(0, 0.885, -2.365);
  const rwFlap = mesh(wingSpan(rwSt(0.22, 0, 0, 0.62), rwProfile), L1, rwFlapPivot, 'rwFlap');
  rwFlapPivot.add(rwFlap); rw.add(rwFlapPivot);
  for (const s of [1, -1]) {
    const ep = mesh(new THREE.BoxGeometry(0.014, 0.40, 0.44), L3, rw, 'rwEndplate');
    ep.position.set(s * 0.475, 0.86, -2.34);
  }
  const pylon = mesh(new THREE.BoxGeometry(0.05, 0.34, 0.16), carbonBare, rw, 'rwPylon');
  pylon.position.set(0, 0.62, -2.28);
  const actuator = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 8), steelDark, rw, 'drsActuator');
  actuator.position.set(0, 0.80, -2.20); actuator.rotation.x = 0.5;
  addPart('rearWing', 'Rear wing (active flap + actuator)', rw, [0, 0.95, -1.60], 0.10, 0.40,
    'Single movable flap: X-mode open on straights, Z-mode closed for corners. Actuator moves it in <0.4 s.');
  const bw = new THREE.Group();
  mesh(wingSpan(rwSt(0.17, -2.46, 0.40, 0.55), rwProfile), carbonBare, bw, 'beamWing');
  addPart('beamWing', 'Beam wing', bw, [0, 0.45, -2.10], 0.05, 0.30,
    'Lower rear element working with the diffuser; trimmed or removed for low-drag circuits.');

  // ------------------------------------------------------------ gearbox
  const gb = new THREE.Group();
  const gbSecs = [
    [-1.28, 0.36, 0.34, 0.30], [-1.60, 0.34, 0.32, 0.30], [-2.00, 0.30, 0.28, 0.30], [-2.34, 0.24, 0.22, 0.31],
  ].map(a => ({ z: a[0], pts: roundedRect(a[1], a[2], 0.07, 3, a[3]) }));
  mesh(sweepZ(gbSecs, { closed: true, capStart: true, capEnd: true }), new THREE.MeshStandardMaterial({ color: 0x6f757c, metalness: 0.75, roughness: 0.5 }), gb, 'gearboxCase');
  const ris = mesh(new THREE.BoxGeometry(0.16, 0.16, 0.42), carbonBare, gb, 'rearImpact');
  ris.position.set(0, 0.32, -2.55);
  const rainLight = mesh(new THREE.BoxGeometry(0.10, 0.05, 0.02), new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff1111, emissiveIntensity: 1.2 }), gb, 'rainLight');
  rainLight.position.set(0, 0.32, -2.77);
  const diffOut = mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.10, 12), steelDark, gb, 'diffHousing');
  diffOut.rotation.x = Math.PI / 2; diffOut.position.set(0, 0.30, -2.30);
  addPart('gearbox', 'Gearbox (8-speed seamless) + RIS', gb, [0, 0.05, -2.00], 0.55, 0.85,
    'Carbon-cased 8-speed seamless-shift gearbox, hydraulic actuation; carries the rear suspension and the rear impact structure.');

  // ------------------------------------------------------------ suspension
  function suspension(front, s) {
    const g = new THREE.Group();
    const zx = front ? D.frontAxleZ : D.rearAxleZ;
    const wx = (front ? D.frontX : D.rearX) - 0.10;
    const inX = front ? 0.335 : 0.19;
    const up = {
      uIn: [inX, front ? 0.40 : 0.44, zx + 0.09], uIn2: [inX, front ? 0.40 : 0.44, zx - 0.09],
      uOut: [wx, front ? 0.40 : 0.44, zx],
      lIn: [inX, front ? 0.13 : 0.16, zx + 0.09], lIn2: [inX, front ? 0.13 : 0.16, zx - 0.09],
      lOut: [wx, front ? 0.10 : 0.12, zx],
    };
    const V = a => new THREE.Vector3(a[0] * s, a[1], a[2]);
    const rod = (a, b, r) => mesh(strut(V(a), V(b), r), titanium, g, 'susRod');
    rod(up.uIn, up.uOut, 0.016); rod(up.uIn2, up.uOut, 0.016);
    rod(up.lIn, up.lOut, 0.019); rod(up.lIn2, up.lOut, 0.019);
    rod([inX, front ? 0.26 : 0.28, zx + (front ? -0.16 : 0.16)], [wx, front ? 0.25 : 0.27, zx], 0.014); // track rod
    if (front) rod([wx, 0.11, zx + 0.05], [0.26, 0.52, zx - 0.16], 0.015); // push-rod
    else rod([wx, 0.43, zx - 0.04], [0.17, 0.16, zx + 0.14], 0.015);                        // pull-rod
    if (!front) {
      const ds = mesh(new THREE.CylinderGeometry(0.030, 0.030, wx - inX + 0.05, 10), steelDark, g, 'driveshaft');
      ds.rotation.z = Math.PI / 2; ds.position.set(s * (inX + wx) / 2, 0.29, zx);
      g.userData.driveshaft = ds;
    }
    const upright = mesh(new THREE.BoxGeometry(0.06, 0.34, 0.10), alu, g, 'upright');
    upright.position.set(s * wx, front ? 0.25 : 0.28, zx);
    return g;
  }
  for (const s of [1, -1]) {
    addPart(s > 0 ? 'suspFL' : 'suspFR', `Front suspension ${s > 0 ? 'L' : 'R'} (push-rod)`, suspension(true, s),
      [s * 0.95, -0.60, 0.35], 0.18, 0.48,
      'Carbon wishbones, push-rod to an inboard rocker + torsion bar. 2026 keeps push-rod front layout.');
    addPart(s > 0 ? 'suspRL' : 'suspRR', `Rear suspension ${s > 0 ? 'L' : 'R'} (pull-rod)`, suspension(false, s),
      [s * 0.95, -0.60, -0.35], 0.18, 0.48,
      'Pull-rod rear suspension mounted on the gearbox case; driveshaft passes through the upper wishbone.');
  }

  // ------------------------------------------------------------ brakes
  const brakeDiscs = [];
  const discMeshes = [];
  for (const [front, s] of [[true, 1], [true, -1], [false, 1], [false, -1]]) {
    const g = new THREE.Group();
    const R = front ? 0.164 : 0.140, TH = front ? 0.032 : 0.030;
    const x = (front ? D.frontX : D.rearX) - (front ? 0.115 : 0.10) ;
    const disc = mesh(new THREE.CylinderGeometry(R, R, TH, 32, 1, true), makeDiscMat(), g, 'brakeDisc');
    disc.rotation.z = Math.PI / 2; disc.position.set(s * x, front ? D.frontR : D.rearR, front ? D.frontAxleZ : D.rearAxleZ);
    const hat = mesh(new THREE.CylinderGeometry(R * 0.55, R * 0.55, TH + 0.02, 20), steelDark, g, 'discHat');
    hat.rotation.z = Math.PI / 2; hat.position.copy(disc.position);
    const cal = mesh(new THREE.TorusGeometry(R + 0.02, 0.045, 8, 14, 1.5), new THREE.MeshStandardMaterial({ color: 0x0a6b5c, metalness: 0.6, roughness: 0.4 }), g, 'caliper');
    cal.rotation.y = Math.PI / 2; cal.position.copy(disc.position); cal.rotation.x = 0.7;
    const duct = mesh(new THREE.CylinderGeometry(R + 0.06, R + 0.08, 0.09, 18, 1, true), carbonBare, g, 'brakeDuct');
    duct.rotation.z = Math.PI / 2; duct.position.copy(disc.position);
    brakeDiscs.push(disc.material);
    discMeshes.push(disc);
    const tag = front ? (s > 0 ? 'FL' : 'FR') : (s > 0 ? 'RL' : 'RR');
    addPart('brake' + tag, `Brake ${tag}: carbon disc, caliper, duct`, g,
      [s * 1.55, 0.10, 0], front ? 0.10 : 0.12, 0.40,
      'Carbon-carbon disc (front ~328 mm) running 400-1000 degC; brake-by-wire on the rear axle blends MGU-K harvesting.');
  }

  // ------------------------------------------------------------ wheels & tyres
  const wheels = [];
  function wheel(front, s) {
    const g = new THREE.Group();
    const R = front ? D.frontR : D.rearR, W = front ? D.frontW : D.rearW;
    const spin = new THREE.Group(); g.add(spin);
    const prof = [];
    const bead = D.rimR;
    const pts = [[bead, -W / 2], [bead + 0.05, -W / 2], [bead + 0.075, -W / 2 + 0.02], [R - 0.03, -W / 2 + 0.05],
    [R, -W / 2 + 0.09], [R, W / 2 - 0.09], [R - 0.03, W / 2 - 0.05], [bead + 0.075, W / 2 - 0.02], [bead + 0.05, W / 2], [bead, W / 2]];
    for (const [r, xx] of pts) prof.push(new THREE.Vector2(r, xx));
    const tyreGeo = new THREE.LatheGeometry(prof, 30);
    tyreGeo.rotateZ(Math.PI / 2);
    const tyre = new THREE.Mesh(tyreGeo, front ? matTyreF : matTyreR);
    tyre.castShadow = true; spin.add(tyre);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(bead + 0.004, bead + 0.004, W - 0.03, 22, 1, true), new THREE.MeshStandardMaterial({ color: 0x20242a, metalness: 0.8, roughness: 0.35, side: THREE.DoubleSide }));
    rim.rotation.z = Math.PI / 2; spin.add(rim);
    const face = new THREE.Mesh(new THREE.CircleGeometry(bead, 18), new THREE.MeshStandardMaterial({ color: 0x14171b, metalness: 0.7, roughness: 0.4 }));
    face.rotation.y = s * Math.PI / 2; face.position.x = s * (W / 2 - 0.035); spin.add(face);
    for (let i = 0; i < 5; i++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.03, bead * 1.6, 0.03), new THREE.MeshStandardMaterial({ color: 0x2b3138, metalness: 0.8, roughness: 0.4 }));
      sp.rotation.x = i / 5 * Math.PI * 2;
      sp.position.x = s * (W / 2 - 0.05);
      spin.add(sp);
    }
    const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 6), L2);
    nut.rotation.z = Math.PI / 2; nut.position.x = s * (W / 2 - 0.02); spin.add(nut);
    g.userData.spin = spin;
    g.position.set(s * (front ? D.frontX : D.rearX), R, front ? D.frontAxleZ : D.rearAxleZ);
    return g;
  }
  for (const [front, s] of [[true, 1], [true, -1], [false, 1], [false, -1]]) {
    const w = wheel(front, s);
    wheels.push({ group: w, spin: w.userData.spin, front, s });
    const tag = front ? (s > 0 ? 'FL' : 'FR') : (s > 0 ? 'RL' : 'RR');
    addPart('wheel' + tag, `Wheel & tyre ${tag} (18", ${front ? '280' : '400'} mm)`, w,
      [s * 2.20, 0, 0], 0.0, 0.30,
      '18-inch magnesium wheel with Pirelli-spec slick. 2026 tyres are narrower: 280 mm front / 400 mm rear.');
  }

  // ------------------------------------------------------------ power unit parts
  const pu = buildPowerUnit(reg);
  const puParts = [
    ['ice', 'ICE: 1.6 L 90° V6 turbo', [0, 1.25, -0.55], 0.68, 0.95,
      '1.6 L 90-degree V6, 80 mm bore / 53.1 mm stroke, max 15,000 rpm, ~400 kW under the 2026 fuel-flow limit.'],
    ['turbo', reg.mguH ? 'Turbocharger + MGU-H' : 'Turbocharger + wastegate', [0, 2.15, -1.75], 0.60, 0.88,
      reg.mguH ? 'Single turbo behind the engine with the MGU-H on its shaft (2025 pack), up to ~125,000 rpm.'
        : 'Single turbo behind the engine, up to ~125,000 rpm. 2026: no MGU-H, boost is controlled by a wastegate.'],
    ['mguk', `MGU-K (${reg.mguK} kW)`, [0, 1.35, -1.35], 0.80, 1.00,
      `Motor-generator unit on the crankshaft: ${reg.mguK} kW of deployment/harvesting under the ${reg.year} rules.`],
    ['es', 'Energy store (battery)', [0.45, 1.45, 0.55], 0.60, 0.85,
      'Lithium-ion energy store in the survival cell; ~8.5 MJ of deployment per lap in 2026 form.'],
    ['fuelcell', 'Fuel cell (sustainable fuel)', [-0.45, 1.45, 0.35], 0.60, 0.85,
      'Safety fuel cell, 70 kg max of 100% advanced sustainable fuel for a race distance.'],
    ['exhaust', 'Exhaust + wastegate pipes', [-0.70, 1.50, -0.90], 0.60, 0.85,
      'Six primary pipes into the turbine, single central exit plus wastegate tailpipes.'],
    ['ce', 'Control electronics', [0.45, 1.30, -0.50], 0.62, 0.87,
      'Power electronics: MGU-K inverter, DC-DC and ECU for the standard electronic control unit set.'],
  ];
  const INSTALLED = {
    ice: [0, 0.14, -1.02, 0.80], mguk: [0, 0.30, -0.70, 1], turbo: [0, 0.56, -1.40, 1],
    es: [0, 0.20, -0.28, 1], fuelcell: [0, 0.50, -0.42, 0.62], exhaust: [0, 0.14, -1.02, 0.80],
    ce: [0.26, 0.22, -0.18, 1],
  };
  for (const [id, label, off, t0, t1, desc] of puParts) {
    const g = pu.groups[id];
    const ins = INSTALLED[id];
    g.position.set(ins[0], ins[1], ins[2]);
    if (ins[3] !== 1) g.scale.set(1, 1, ins[3]);
    addPart(id, label, g, off, t0, t1, desc);
  }

  consolidate(root);

  return {
    root, parts, pu, wheels, brakeDiscs, discMeshes,
    wingFlaps: { front: fwFlap2Pivot, rear: rwFlapPivot },
    steeringWheel: wheelPivot,
    rainLight: gb.getObjectByName('rainLight'),
    materials: { matCarbon, L1, L2, L3, black, alu, titanium },
    update: (st) => updatePowerUnit(pu, st.crankAngle, st.turboAngle),
  };
}

// Merge static meshes that share a parent + material: fewer draw calls,
// identical look. Animated nodes keep their own meshes.
function consolidate(root) {
  const parents = [];
  root.traverse(o => parents.push(o));
  for (const par of parents) {
    const meshes = par.children.filter(c => c.isMesh && !c.userData.noMerge);
    if (meshes.length < 2) continue;
    const byMat = new Map();
    for (const m of meshes) {
      if (!byMat.has(m.material.uuid)) byMat.set(m.material.uuid, []);
      byMat.get(m.material.uuid).push(m);
    }
    for (const [, list] of byMat) {
      if (list.length < 2) continue;
      const geos = list.map(m => {
        let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        m.updateMatrix();
        g = g.clone(); g.applyMatrix4(m.matrix);
        return g;
      });
      const merged = mergeGeometries(geos, false);
      if (!merged) continue;
      const nm = new THREE.Mesh(merged, list[0].material);
      nm.name = list[0].name + '+m';
      nm.castShadow = true; nm.receiveShadow = true;
      par.add(nm);
      for (const m of list) par.remove(m);
    }
  }
}
