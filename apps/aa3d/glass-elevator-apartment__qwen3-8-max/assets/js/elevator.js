import * as THREE from 'three';
import { Bucket, canvasTexture, redrawTexture, segmentMatrix } from './util.js';
import * as L from './layout.js';

const CAR_CX = (L.CAR_X0 + L.CAR_X1) / 2;   // -9.8
const CAR_CZ = (L.CAR_Z0 + L.CAR_Z1) / 2;   // -6.0
const CW_CX = (L.CW_X0 + L.CW_X1) / 2;      // -11.3
const CW_CZ = (L.CW_Z0 + L.CW_Z1) / 2;      // -6.6
const ROPE_R = 0.016;

export function buildElevator(M, register) {
  const b = new Bucket();
  const G = new THREE.Group();
  G.name = 'elevator';
  const dyn = [];      // per-frame updaters
  const railsTop = L.BEAM_Y + 0.3;

  // ================= guide rails =================
  const railH = railsTop - (L.PIT_Y + 0.15);
  for (const x of L.CAR_RAIL_X) {
    const sgn = x < CAR_CX ? -1 : 1;
    b.box('rail', x, (railsTop + L.PIT_Y + 0.15) / 2, L.CAR_RAIL_Z, 0.016, railH, 0.10);
    b.box('rail', x + sgn * 0.033, (railsTop + L.PIT_Y + 0.15) / 2, L.CAR_RAIL_Z, 0.07, railH, 0.016);
    for (let y = 0.4; y < railsTop; y += 2.6) {
      b.box('steel', x + sgn * 0.12, y, L.CAR_RAIL_Z, 0.18, 0.12, 0.14);
      b.box('steel', x + sgn * 0.22, y, L.CAR_RAIL_Z, 0.06, 0.3, 0.22);
    }
    b.box('steel', x + sgn * 0.05, L.PIT_Y + 0.25, L.CAR_RAIL_Z, 0.2, 0.5, 0.24);
  }
  for (const z of L.CW_RAIL_Z) {
    const sgn = z < CW_CZ ? -1 : 1;
    b.box('rail', L.CW_RAIL_X, (railsTop + L.PIT_Y + 0.15) / 2, z, 0.10, railH, 0.016);
    b.box('rail', L.CW_RAIL_X, (railsTop + L.PIT_Y + 0.15) / 2, z + sgn * 0.033, 0.016, railH, 0.07);
    for (let y = 0.9; y < railsTop; y += 2.6) b.box('steel', L.CW_RAIL_X, y, z + sgn * 0.14, 0.2, 0.12, 0.2);
    b.box('steel', L.CW_RAIL_X, L.PIT_Y + 0.25, z + sgn * 0.05, 0.24, 0.5, 0.2);
  }

  // ================= buffers =================
  const buffer = (x, z, h, r) => {
    b.cyl('steelPaint', x, L.PIT_Y + h / 2, z, r, r * 1.15, h, null, null, 14);
    b.cyl('stainless', x, L.PIT_Y + h + 0.16, z, r * 0.45, r * 0.45, 0.34, null, null, 10);
    b.cyl('rubber', x, L.PIT_Y + h + 0.35, z, r * 0.8, r * 0.8, 0.05, null, null, 12);
  };
  buffer(-10.25, L.CAR_RAIL_Z, 0.62, 0.10);
  buffer(-9.35, L.CAR_RAIL_Z, 0.62, 0.10);
  buffer(CW_CX, CW_CZ, 0.5, 0.11);

  // ================= machine room steel =================
  for (const x of [-11.45, -8.7]) {
    b.box('steel', x, L.BEAM_Y - 0.13, -6.45, 0.16, 0.03, 2.9);
    b.box('steel', x, L.BEAM_Y - 0.25, -6.45, 0.03, 0.22, 2.9);
    b.box('steel', x, L.BEAM_Y - 0.37, -6.45, 0.16, 0.03, 2.9);
  }
  b.box('steel', -10.55, L.BEAM_Y - 0.02, -6.45, 2.9, 0.05, 1.7);
  // service platform + guard rail (right side, above car travel)
  b.box('steelDark', -9.0, L.BEAM_Y + 0.02, -6.45, 0.85, 0.05, 2.9);
  for (const [px, pz] of [[-8.62, -7.85], [-8.62, -5.05], [-9.4, -7.85], [-9.4, -5.05]]) b.cyl('steelPaint', px, L.BEAM_Y + 0.55, pz, 0.025, 0.025, 1.1, null, null, 6);
  b.box('steelPaint', -9.0, L.BEAM_Y + 1.08, -7.85, 0.85, 0.05, 0.05);
  b.box('steelPaint', -9.0, L.BEAM_Y + 1.08, -5.05, 0.85, 0.05, 0.05);
  b.box('steelPaint', -8.62, L.BEAM_Y + 1.08, -6.45, 0.05, 0.05, 2.9);
  // controller cabinet on right shaft wall
  b.box('steelBlue', -8.5, 26.6, -6.45, 0.22, 1.5, 0.9);
  b.box('steelBlue', -8.37, 26.6, -6.45, 0.03, 1.4, 0.8);
  b.box('emissive', -8.36, 27.1, -6.1, 0.02, 0.06, 0.06);

  // ================= governor rope (static loop) + tension sheave =================
  for (const z of L.GOV_ROPE_Z) b.cyl('rope', L.GOV_X, (L.GOV_Y + L.TEN_Y) / 2, z, ROPE_R * 0.7, ROPE_R * 0.7, L.GOV_Y - L.TEN_Y, null, null, 6);
  b.box('steel', L.SX1 + 0.1, L.TEN_Y + 0.3, L.GOV_Z, 0.25, 0.5, 0.3);

  const statics = b.build({
    rail: M.railSteel, steel: M.steel, steelDark: M.steelDark, steelPaint: M.steelPaint,
    steelBlue: M.steelBlue, stainless: M.stainless, rubber: M.rubber, rope: M.rope,
    emissive: M.emissiveCool,
  });
  G.add(statics);
  register(statics.children.find((c) => c.userData.bucketKey === 'rail'), 'rails', 'Car & counterweight guide rails');
  register(statics.children.find((c) => c.userData.bucketKey === 'steelPaint'), 'buffers', 'Pit buffers');

  // ================= drive machine =================
  const machine = new THREE.Group(); machine.position.set(L.SHEAVE_X, L.SHEAVE_Y, L.SHEAVE_Z);
  const sheave = new THREE.Group();
  {
    const core = new THREE.Mesh(new THREE.CylinderGeometry(L.SHEAVE_R - 0.035, L.SHEAVE_R - 0.035, 0.62, 28, 1, false), M.steelDark);
    core.rotation.x = Math.PI / 2; sheave.add(core);
    for (let i = -4; i <= 4; i++) {
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(L.SHEAVE_R, L.SHEAVE_R, i % 2 === 0 ? 0.055 : 0.02, 28, 1, false), i % 2 === 0 ? M.steel : M.steelDark);
      rim.rotation.x = Math.PI / 2; rim.position.z = i * 0.08; sheave.add(rim);
    }
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.05, L.SHEAVE_R * 1.7, 0.5), M.steelDark);
      sp.rotation.z = (i / 6) * Math.PI * 2; sheave.add(sp);
    }
  }
  machine.add(sheave);
  const gearbox = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, 0.4), M.steelPaint); gearbox.position.set(0, -0.05, 0.55); machine.add(gearbox);
  const brakeDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.05, 24), M.stainless);
  brakeDisc.rotation.x = Math.PI / 2; brakeDisc.position.set(0, 0, 0.82); machine.add(brakeDisc);
  const caliperL = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.3, 0.12), M.steelDark); caliperL.position.set(-0.12, 0.16, 0.82); machine.add(caliperL);
  const caliperR = caliperL.clone(); caliperR.position.x = 0.12; machine.add(caliperR);
  const brakeLamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2200, emissiveIntensity: 2 }));
  brakeLamp.position.set(0.2, 0.28, 0.82); machine.add(brakeLamp);
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 1.0, 20), M.steelBlue);
  motor.rotation.x = Math.PI / 2; motor.position.set(0, 0, 1.45); machine.add(motor);
  for (let i = 0; i < 10; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.56, 0.9), M.steelBlue);
    const a = (i / 10) * Math.PI * 2;
    fin.position.set(Math.cos(a) * 0.27, Math.sin(a) * 0.27, 1.45); fin.rotation.z = a; machine.add(fin);
  }
  const fan = new THREE.Group(); fan.position.set(0, 0, 2.0);
  const fanHub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 10), M.steelDark); fanHub.rotation.x = Math.PI / 2; fan.add(fanHub);
  for (let i = 0; i < 5; i++) {
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.05), M.steelDark);
    bl.rotation.z = (i / 5) * Math.PI * 2; bl.position.set(Math.cos(bl.rotation.z) * 0.12, Math.sin(bl.rotation.z) * 0.12, 0); fan.add(bl);
  }
  machine.add(fan);
  G.add(machine);
  register(machine, 'machine'); register(sheave, 'sheave'); register(brakeDisc, 'brake'); register(caliperL, 'brake'); register(caliperR, 'brake'); register(gearbox, 'machine'); register(motor, 'machine');

  // governor wheel
  const gov = new THREE.Group(); gov.position.set(L.GOV_X, L.GOV_Y, L.GOV_Z);
  const govWheel = new THREE.Mesh(new THREE.CylinderGeometry(L.GOV_R, L.GOV_R, 0.09, 20), M.steel);
  govWheel.rotation.z = Math.PI / 2; gov.add(govWheel);
  const govBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.3, 0.25), M.steelPaint); govBox.position.set(0.2, 0.1, 0); gov.add(govBox);
  G.add(gov);
  register(gov, 'gov');
  // tension sheave
  const ten = new THREE.Group(); ten.position.set(L.GOV_X, L.TEN_Y, L.GOV_Z);
  const tenWheel = new THREE.Mesh(new THREE.CylinderGeometry(L.GOV_R, L.GOV_R, 0.08, 18), M.steel);
  tenWheel.rotation.z = Math.PI / 2; ten.add(tenWheel);
  const tenWeight = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.4, 12), M.steelDark); tenWeight.position.y = -0.35; ten.add(tenWeight);
  G.add(ten);
  register(ten, 'tension');

  // ================= counterweight =================
  const cw = new THREE.Group(); cw.position.set(CW_CX, 0, CW_CZ);
  {
    const fb = new Bucket();
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) fb.box('steel', sx * 0.27, 1.15, sz * 0.97, 0.07, 2.3, 0.07);
    fb.box('steel', 0, 0.08, 0, 0.62, 0.16, 2.0);
    fb.box('steel', 0, 2.22, 0, 0.62, 0.16, 2.0);
    for (let i = 0; i < 12; i++) fb.box('cwFill', 0, 0.28 + i * 0.165, 0, 0.5, 0.15, 1.85);
    fb.box('steel', 0, 2.36, 0.15, 0.5, 0.08, 0.9);
    for (const gz of L.GROOVE_Z) fb.cyl('stainless', 0, 2.4, gz - CW_CZ, 0.035, 0.05, 0.1, null, null, 8);
    for (const sz of [-1, 1]) for (const sy of [0.25, 2.05]) {
      fb.box('shoe', 0, sy, sz * 1.06, 0.3, 0.22, 0.12);
    }
    const g = fb.build({ steel: M.steel, cwFill: M.steelDark, stainless: M.stainless, shoe: M.rubber });
    cw.add(g);
    register(g, 'cw');
  }
  G.add(cw);

  // ================= car =================
  const car = new THREE.Group(); car.position.set(CAR_CX, 0, CAR_CZ);
  const carGlass = [], rollers = [];
  {
    const fb = new Bucket();
    // platform / sling
    fb.box('steel', 0, -0.09, 0, 1.72, 0.14, 1.72);
    fb.box('steel', 0, -0.2, 0, 1.5, 0.08, 1.5);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) fb.box('steel', sx * 0.79, 1.15, sz * 0.79, 0.09, 2.3, 0.09);
    fb.box('steel', 0, 2.36, -0.45, 1.7, 0.16, 0.22);           // crosshead
    fb.box('steel', 0, 2.36, 0.5, 1.7, 0.12, 0.16);
    for (const gz of L.GROOVE_Z) fb.cyl('stainless', 0, 2.46, gz - CAR_CZ, 0.035, 0.05, 0.12, null, null, 8);
    // safety plank & gear
    for (const sx of [-1, 1]) {
      fb.box('steelPaint', sx * 0.86, 0.18, -0.0, 0.1, 0.42, 0.3);
      fb.box('steel', sx * 0.9, 0.06, 0, 0.06, 0.16, 0.24);
    }
    fb.box('steel', 0.95, 0.5, 0.4, 0.35, 0.05, 0.05);          // governor rope lever arm
    fb.cyl('steel', 1.18, 0.5, 0.4, 0.03, 0.03, 0.3, null, { rz: 0 }, 8);
    // ceiling + lights
    fb.box('stainless', 0, 2.26, 0, 1.62, 0.06, 1.62);
    fb.box('emissive', 0, 2.22, 0, 1.2, 0.02, 1.2);
    // kick plates + handrails
    for (const [px, pz, w, d] of [[-0.79, 0, 0.03, 1.5], [0.79, 0, 0.03, 1.5], [0, -0.79, 1.5, 0.03]]) {
      fb.box('stainless', px, 0.2, pz, w, 0.4, d);
      fb.cyl('stainless', px * 0.94, 1.05, pz * 0.94, 0.025, 0.025, d > w ? 1.4 : 1.4, null, { rx: d > w ? Math.PI / 2 : 0, rz: d > w ? 0 : Math.PI / 2 }, 8);
    }
    // rear transom + door jambs
    fb.box('stainless', 0, 2.2, 0.79, 1.62, 0.2, 0.06);
    for (const sx of [-1, 1]) fb.box('stainless', sx * 0.68, 1.05, 0.79, 0.26, 2.1, 0.06);
    // door operator on crosshead
    fb.box('steelDark', 0, 2.2, 0.66, 1.3, 0.18, 0.2);
    const g = fb.build({
      steel: M.stainlessBrush, steelPaint: M.steelPaint, stainless: M.stainless,
      emissive: M.emissiveWarm, steelDark: M.steelDark,
    });
    car.add(g);
    register(g, 'sling');
    // glass walls
    const gm = M.glass;
    const mk = (w, h, x, y, z, ry, id) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), gm);
      m.position.set(x, y, z); m.rotation.y = ry; m.renderOrder = 6; car.add(m); register(m, id); return m;
    };
    mk(1.5, 1.85, -0.79, 1.32, 0, Math.PI / 2, 'carCab');
    mk(1.5, 1.85, 0.79, 1.32, 0, -Math.PI / 2, 'carCab');
    mk(1.5, 1.85, 0, 1.32, -0.79, 0, 'carCab');
    carGlass.push(...car.children);
    // floor
    const fl = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.03, 1.56), M.marble);
    fl.position.y = 0.015; fl.receiveShadow = true; car.add(fl); register(fl, 'carCab');
    // roller guide assemblies
    for (const sx of [-1, 1]) for (const sy of [0.4, 2.0]) {
      const asm = new THREE.Group(); asm.position.set(sx * 0.86, sy, 0);
      const br = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 0.16), M.steel); asm.add(br);
      for (const dz of [-0.11, 0.11]) {
        const r = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 12), M.rubber);
        r.rotation.x = Math.PI / 2; r.position.set(sx * 0.06, 0, dz); asm.add(r); rollers.push(r);
      }
      car.add(asm); register(asm, 'rollers');
    }
  }
  // car doors
  const carDoorL = new THREE.Group(), carDoorR = new THREE.Group();
  for (const [grp, sgn] of [[carDoorL, -1], [carDoorR, 1]]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.56, 2.1, 0.05), M.stainlessBrush);
    p.position.set(sgn * 0.28, 1.05, 0);
    const v = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.6), M.glassTint); v.position.set(sgn * 0.28, 1.5, 0.035); v.renderOrder = 6;
    grp.add(p, v); car.add(grp); register(grp, 'carDoors');
  }
  carDoorL.position.set(0, 0, 0.775); carDoorR.position.set(0, 0, 0.775);
  // COP
  const cop = new THREE.Group(); cop.position.set(0.74, 0, 0.42);
  const copPanel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.25, 0.42), M.stainless);
  copPanel.position.y = 1.35; cop.add(copPanel); register(copPanel, 'cop');
  const copButtons = {};
  const btnMat = () => new THREE.MeshStandardMaterial({ color: 0x2b2e33, emissive: 0x000000, roughness: 0.4, metalness: 0.3 });
  for (let f = 1; f <= L.FLOORS; f++) {
    const col = (f - 1) % 3, row = Math.floor((f - 1) / 3);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.03, 12), btnMat());
    m.rotation.z = Math.PI / 2;
    m.position.set(-0.035, 1.05 + row * 0.11, -0.12 + col * 0.12);
    m.userData = { type: 'car', floor: f };
    cop.add(m); copButtons[f] = m; register(m, 'cop');
  }
  const doorOpenBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.03, 12), btnMat());
  doorOpenBtn.rotation.z = Math.PI / 2; doorOpenBtn.position.set(-0.035, 1.45, -0.12);
  doorOpenBtn.userData = { type: 'doorOpen' }; cop.add(doorOpenBtn); register(doorOpenBtn, 'cop');
  const doorCloseBtn = doorOpenBtn.clone(); doorCloseBtn.position.z = 0.12;
  doorCloseBtn.userData = { type: 'doorClose' }; cop.add(doorCloseBtn); register(doorCloseBtn, 'cop');
  car.add(cop);
  // car position indicator
  const carIndTex = canvasTexture(256, 96, (c, w, h) => {
    c.fillStyle = '#05080c'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffb347'; c.font = 'bold 60px monospace'; c.textAlign = 'center';
    c.fillText('1', 70, 70);
    c.fillStyle = '#57d7ff'; c.font = 'bold 44px monospace'; c.fillText('—', 180, 66);
  });
  const carInd = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.21), new THREE.MeshBasicMaterial({ map: carIndTex }));
  carInd.position.set(0, 2.14, 0.72); carInd.rotation.y = Math.PI; car.add(carInd); register(carInd, 'indicator');
  G.add(car);

  // ================= landing doors / hall stations / indicators =================
  const landing = [];
  for (let n = 1; n <= L.FLOORS; n++) {
    const y0 = L.floorY(n);
    const grp = new THREE.Group();
    const mkPanel = (sgn) => {
      const g = new THREE.Group();
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.56, 2.1, 0.05), M.stainlessBrush);
      p.position.set(sgn * 0.28, 1.05, 0); p.castShadow = true;
      const v = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.6), M.glassTint);
      v.position.set(sgn * 0.28, 1.5, -0.035); v.renderOrder = 6;
      g.add(p, v); register(g, 'landingDoors');
      return g;
    };
    const pl = mkPanel(-1), pr = mkPanel(1);
    pl.position.set(0, y0, BZ0m()); pr.position.set(0, y0, BZ0m());
    grp.add(pl, pr);
    // hall station
    const hs = new THREE.Group(); hs.position.set(L.DOOR_X + 0.95, y0 + 1.2, BZ0m() + L.WALL + 0.05);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.44, 0.035), M.stainless); hs.add(plate); register(plate, 'hallStation');
    const mkBtn = (dy, dir) => {
      if ((dir === 'up' && n === L.FLOORS) || (dir === 'down' && n === 1)) return null;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 12), btnMat());
      m.rotation.x = Math.PI / 2; m.position.set(0, dy, 0.03);
      m.userData = { type: 'hall', floor: n, dir };
      hs.add(m); register(m, 'hallStation');
      return m;
    };
    const upB = mkBtn(0.1, 'up'), dnB = mkBtn(-0.1, 'down');
    grp.add(hs);
    // landing indicator
    const tex = canvasTexture(192, 96, (c, w, h) => {
      c.fillStyle = '#05080c'; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#2a3138'; c.strokeRect(2, 2, w - 4, h - 4);
      c.fillStyle = '#ffb347'; c.font = 'bold 56px monospace'; c.textAlign = 'center';
      c.fillText(String(n), 60, 68);
      c.fillStyle = '#20303a'; c.font = 'bold 48px monospace';
      c.fillText('▲', 130, 66); c.fillText('▼', 168, 66);
    });
    const ind = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: tex }));
    ind.position.set(L.DOOR_X, y0 + 2.42, BZ0m() + L.WALL + 0.06);
    grp.add(ind); register(ind, 'indicator');
    G.add(grp);
    landing.push({ n, pl, pr, upB, dnB, tex, ind, last: '' });
  }
  function BZ0m() { return L.BZ0 - 0.06; }

  // ================= hoist ropes =================
  const ropeGeo = new THREE.CylinderGeometry(ROPE_R, ROPE_R, 1, 7, 1, true);
  const ropes = [];
  for (let i = 0; i < 4; i++) {
    const a = new THREE.Mesh(ropeGeo, M.rope); const c = new THREE.Mesh(ropeGeo, M.rope);
    G.add(a, c); register(a, 'ropes'); register(c, 'ropes');
    ropes.push([a, c]);
  }
  // governor rope clamp on car (moves with car)
  const govClamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.1), M.steelPaint);
  car.add(govClamp); govClamp.position.set(1.2, 0.5, 0.4); register(govClamp, 'govRope');

  // traveling cable
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.7 });
  let cableMesh = new THREE.Mesh(new THREE.BufferGeometry(), cableMat);
  G.add(cableMesh); register(cableMesh, 'cable');
  const cableA = new THREE.Vector3(L.SX1 + 0.12, 12.4, -6.5);
  b.box('steelDark', L.SX1 + 0.1, 12.4, -6.5, 0.15, 0.5, 0.3);
  const jb = b.build({ steelDark: M.steelDark }); G.add(jb);
  let cableLast = -99;

  // ================= per-frame update =================
  const _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _pc = new THREE.Vector3(), _pd = new THREE.Vector3();
  const _mat = new THREE.Matrix4();
  const C = new THREE.Vector2(L.SHEAVE_X, L.SHEAVE_Y);
  function tangent(P, side) {
    // P: Vector2 below/above circle; returns tangent point Vector2
    const d = new THREE.Vector2().subVectors(C, P).normalize();
    const p1 = new THREE.Vector2(-d.y, d.x), p2 = new THREE.Vector2(d.y, -d.x);
    const R = L.SHEAVE_R + ROPE_R;
    const T1 = new THREE.Vector2().copy(C).addScaledVector(p1, R);
    const T2 = new THREE.Vector2().copy(C).addScaledVector(p2, R);
    return T1.distanceToSquared(P) < T2.distanceToSquared(P) ? T1 : T2;
  }
  const _v2a = new THREE.Vector2(), _v2b = new THREE.Vector2();

  let sheaveAng = 0, govAng = 0, fanAng = 0, rollerAng = 0, brakeOn = true;

  function update(ctrl, dt) {
    const pos = ctrl.pos, vel = ctrl.vel;
    car.position.y = pos;
    const cwY = L.cwBottomFor(pos);
    cw.position.y = cwY;

    // doors
    const f = ctrl.stopFloor;
    const open = THREE.MathUtils.smoothstep(ctrl.doorF, 0, 1);
    for (const ld of landing) {
      const o = ld.n === f ? open * 0.55 : 0;
      ld.pl.position.x = -o; ld.pr.position.x = o;
    }
    carDoorL.position.x = -open * 0.55; carDoorR.position.x = open * 0.55;

    // ropes
    const carTop = pos + 2.5, cwTop = cwY + 2.42;
    for (let i = 0; i < 4; i++) {
      const gz = L.GROOVE_Z[i];
      _v2a.set(CAR_CX, carTop); const T1 = tangent(_v2a);
      _pa.set(CAR_CX, carTop, gz); _pb.set(T1.x, T1.y, gz);
      ropes[i][0].matrixAutoUpdate = false;
      segmentMatrix(_pa, _pb, _mat); ropes[i][0].matrix.copy(_mat);
      _v2b.set(CW_CX, cwTop); const T2 = tangent(_v2b);
      _pc.set(CW_CX, cwTop, gz); _pd.set(T2.x, T2.y, gz);
      segmentMatrix(_pc, _pd, _mat); ropes[i][1].matrix.copy(_mat);
    }
    // rotations
    sheaveAng += (vel * dt) / L.SHEAVE_R;
    sheave.rotation.z = sheaveAng;
    brakeDisc.rotation.z = sheaveAng * 1.0;
    fanAng += THREE.MathUtils.clamp(vel * 14, -22, 22) * dt;
    fan.rotation.z = fanAng;
    govAng += (vel * dt) / L.GOV_R;
    govWheel.rotation.z = govAng; tenWheel.rotation.z = govAng;
    rollerAng += (vel * dt) / 0.075;
    for (const r of rollers) r.rotation.y = rollerAng;
    // brake
    const wantBrake = Math.abs(vel) < 0.02 && ctrl.mode !== 'run';
    if (wantBrake !== brakeOn) {
      brakeOn = wantBrake;
      caliperL.position.x = -0.12 - (brakeOn ? 0 : 0.02);
      caliperR.position.x = 0.12 + (brakeOn ? 0 : 0.02);
      brakeLamp.material.emissive.setHex(brakeOn ? 0xff2200 : 0x22ff44);
    }
    // traveling cable
    if (Math.abs(pos - cableLast) > 0.04) {
      cableLast = pos;
      const B = new THREE.Vector3(CAR_CX + 0.75, pos - 0.18, -6.4);
      const Lc = 2 * (cableA.y - (L.PIT_Y + 0.55));
      const dist = Math.abs(cableA.y - B.y);
      const bottom = (cableA.y + B.y) / 2 - (Lc - dist) / 2;
      const pts = [];
      const N = 14;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const y = cableA.y + (B.y - cableA.y) * t;
        const dip = Math.max(0, Math.sin(Math.PI * t)) * (cableA.y + B.y) / 2;
        const yy = Math.max(bottom, Math.min(y, Math.max(cableA.y, B.y)));
        const w = Math.sin(Math.PI * t);
        const y2 = y - w * (y - bottom) * 0.98;
        pts.push(new THREE.Vector3(
          cableA.x + (B.x - cableA.x) * t - w * 0.06,
          y2,
          cableA.z + (B.z - cableA.z) * t - w * 0.22));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const g = new THREE.TubeGeometry(curve, 20, 0.035, 6, false);
      cableMesh.geometry.dispose();
      cableMesh.geometry = g;
    }
    // indicators
    const arrow = ctrl.mode === 'run' ? (ctrl.dir === 'up' ? '▲' : '▼') : (ctrl.doors === 'open' || ctrl.doors === 'opening' ? '●' : '—');
    for (const ld of landing) {
      const near = Math.abs(pos - (ld.n - 1) * L.FH) < L.FH * 0.5;
      const key = (near ? String(ld.n) : '·') + arrow + (near ? ctrl.doors[0] : '');
      if (key !== ld.last) {
        ld.last = key;
        redrawTexture(ld.tex, (c, w, h) => {
          c.fillStyle = '#05080c'; c.fillRect(0, 0, w, h);
          c.strokeStyle = '#2a3138'; c.strokeRect(2, 2, w - 4, h - 4);
          c.fillStyle = near ? '#ffb347' : '#4a4038'; c.font = 'bold 56px monospace'; c.textAlign = 'center';
          c.fillText(near ? String(ld.n) : '·', 60, 68);
          c.font = 'bold 44px monospace';
          c.fillStyle = (near && ctrl.dir === 'up') ? '#57d7ff' : '#20303a'; c.fillText('▲', 128, 64);
          c.fillStyle = (near && ctrl.dir === 'down') ? '#57d7ff' : '#20303a'; c.fillText('▼', 166, 64);
        });
      }
    }
    {
      const key = ctrl.floor + arrow + ctrl.doors;
      if (carInd.userData.last !== key) {
        carInd.userData.last = key;
        redrawTexture(carIndTex, (c, w, h) => {
          c.fillStyle = '#05080c'; c.fillRect(0, 0, w, h);
          c.fillStyle = '#ffb347'; c.font = 'bold 60px monospace'; c.textAlign = 'center';
          c.fillText(String(ctrl.floor), 70, 70);
          c.fillStyle = '#57d7ff'; c.font = 'bold 44px monospace';
          c.fillText(arrow === '●' ? '◄►' : arrow, 180, 66);
        });
      }
    }
    // COP button lamps
    for (let i = 1; i <= L.FLOORS; i++) {
      const lit = ctrl.carCalls.has(i);
      const m = copButtons[i].material;
      m.emissive.setHex(lit ? 0xff9a1f : 0x000000);
      m.emissiveIntensity = lit ? 1.6 : 0;
    }
    for (const ld of landing) {
      if (ld.upB) ld.upB.material.emissive.setHex(ctrl.hallUp.has(ld.n) ? 0xff9a1f : 0x000000);
      if (ld.dnB) ld.dnB.material.emissive.setHex(ctrl.hallDown.has(ld.n) ? 0xff9a1f : 0x000000);
    }
    return { sheaveAng, brakeOn };
  }

  return {
    group: G, car, cw, update, copButtons, landing,
    carCenter: new THREE.Vector3(CAR_CX, 0, CAR_CZ),
    cwCenter: new THREE.Vector3(CW_CX, 0, CW_CZ),
    doorOpenBtn, doorCloseBtn,
    machinePos: new THREE.Vector3(L.SHEAVE_X, L.SHEAVE_Y, L.SHEAVE_Z),
  };
}
