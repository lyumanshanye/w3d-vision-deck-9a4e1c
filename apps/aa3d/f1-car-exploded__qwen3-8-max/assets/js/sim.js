// ---------------------------------------------------------------------------
// Vehicle model & lap simulation (2026 Technical Regulations parameter set).
// Public regulation values are used where published; team-private data
// (aero map, tyre curves, gear ratios) is represented by documented stand-ins.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { clamp, lerp } from './util.js';

export const G = 9.81;
export const RHO = 1.2;

export function makeCarModel(reg) {
  const mass = reg.mass;                    // 768 kg (2026 min mass, driver aboard)
  const rearR = reg.rearRollR;              // 0.348 m loaded radius
  const FD = 4.20;                          // final drive
  const GEARS = [5.00, 4.00, 3.30, 2.76, 2.34, 1.99, 1.68, 1.405];  // gearbox ratios
  const overall = GEARS.map(g => g * FD);
  const IDLE = 4200, REV_LIMIT = 15000;

  const rpmForSpeed = (v, g) => Math.abs(v) / (2 * Math.PI * rearR) * 60 * overall[clamp(g | 0, 0, 7)];
  const speedForRpm = (rpm, g) => rpm / 60 / overall[g] * 2 * Math.PI * rearR;

  // aero modes: 0 = Z (high downforce), 1 = X (low drag) - 2026 active aero
  const aero = [
    { CLA: 3.6, CdA: 1.00 },   // Z-mode
    { CLA: 2.1, CdA: 0.60 },   // X-mode
  ];

  const iceTorque = rpm => {
    // ~400 kW ICE under the 2026 fuel-energy-flow limit (public figure)
    const t = rpm < 5000 ? lerp(240, 330, rpm / 5000)
      : rpm < 11000 ? lerp(330, 318, (rpm - 5000) / 6000)
        : lerp(318, 250, (rpm - 11000) / 4000);
    return Math.max(60, t);
  };
  const icePower = rpm => Math.min(400e3, iceTorque(rpm) * rpm / 60 * 2 * Math.PI);
  const mguPower = (rpm, v, override) => {
    if (rpm < 4000) return 0;
    const taper = override ? (v < 93.6 ? 1 : 0) : clamp((78 - v) / 28 + 1, 0, 1) * (v < 78 ? 1 : 0) + (v < 78 ? 0 : 0);
    // standard deployment tapers above ~250 km/h; override (2026 push-to-pass)
    // keeps full 350 kW to 337 km/h.
    const std = v < 69 ? 1 : clamp(1 - (v - 69) / 12, 0, 1);
    return 350e3 * (override ? (v < 93.6 ? 1 : 0) : std);
  };

  const df = (v, mode) => 0.5 * RHO * aero[mode].CLA * v * v;       // N
  const drag = (v, mode) => 0.5 * RHO * aero[mode].CdA * v * v;     // N

  const car = {
    mass, GEARS, overall, FD, rearR, IDLE, REV_LIMIT, aero, mguKCap: reg.mguK,
    iceTorque, icePower, mguPower, df, drag,
    vCap: 96,
    aLatMax: v => Math.min(1.88 * (G + df(v, car.mode || 0) / mass), 48),
    aBrake: v => Math.min(2.00 * (G + df(v, car.mode || 0) / mass), 52),
    aAccel(v) {
      const rpm = rpmForSpeed(v, car.gearNow || 0);
      const pIce = icePower(clamp(rpm, IDLE, REV_LIMIT));
      const pMgu = car.ersDeployKw ? car.ersDeployKw * 1000 : 0;
      const aP = (pIce + pMgu) / (mass * Math.max(v, 6)) - drag(v, car.mode || 0) / mass;
      const aT = 2.15 * (G + df(v, car.mode || 0) / mass) * 0.72;
      return Math.min(aP, aT, 24);
    },
    gearForSpeed(v) {
      for (let g = 7; g >= 0; g--) if (rpmForSpeed(v, g) >= 6300) return g;
      return 0;
    },
    rpmForSpeed, speedForRpm,
  };
  car.mode = 0; car.gearNow = 0; car.ersDeployKw = 0;
  return car;
}

// ---------------------------------------------------------------------------
// Live state integrator: follows the solved lap profile (auto) or the
// driver's inputs (manual).  Produces telemetry for the HUD + state probe.
// ---------------------------------------------------------------------------
export function makeSim(car, track, lap) {
  const { S, N, L } = track;
  const st = {
    s: 0, v: 0, rpm: car.IDLE, gear: 0, throttle: 0, brake: 0, steer: 0,
    ersKw: 0, soc: 0.85, showT: 0, iceKw: 0, latG: 0, lonG: 0, turboRpm: 0, boost: 1.6,
    brakeTemp: [320, 320, 320, 320], tyreTemp: [88, 88, 90, 90],
    override: false, xmode: 0, fuel: 70, lapTime: 0, lap: 1, sector: 0,
    pos: new THREE.Vector3(), heading: 0, onTrack: true, distCentre: 0,
    manual: false, manSteer: 0, manThr: 0, manBrk: 0,
    xTarget: 0, drs: 0,
  };
  let lastIdx = 0;

  function sampleAt(s) {
    s = ((s % L) + L) % L;
    const f = s / L * N;
    const i = Math.floor(f) % N, j = (i + 1) % N, t = f - Math.floor(f);
    return { i, j, t, s };
  }

  st.update = function (dt, inputs) {
    const mode = car.mode;
    // ---- studio / technical-bay mode: engine idles & revs for display
    if (st.studio) {
      st.showT = (st.showT || 0) + dt;
      st.v = 0;
      const blip = Math.pow(Math.max(0, Math.sin(st.showT * 0.85)), 8);
      st.throttle = 0.10 + 0.88 * blip;
      st.brake = 0; st.gear = -1; st.steer = 0;
      st.rpm = clamp(car.IDLE + st.throttle * 8400 + Math.sin(st.showT * 9) * 35, 900, car.REV_LIMIT);
      st.latG = 0; st.lonG = 0;
      st.ersKw = Math.sin(st.showT * 0.5) * 0.42 * car.mguKCap;
      st.soc = clamp(st.soc - st.ersKw * 1000 * dt / 8.5e6, 0.05, 1);
      st.turboRpm = clamp(st.rpm * (2.2 + st.throttle * 6.1), 20000, 125000);
      st.boost = 1.0 + 2.6 * clamp((st.turboRpm - 40000) / 85000, 0, 1);
      st.iceKw = Math.min(400, car.iceTorque(clamp(st.rpm, car.IDLE, car.REV_LIMIT)) * st.rpm / 60 * 2 * Math.PI / 1000) * st.throttle;
      for (let w = 0; w < 4; w++) {
        st.brakeTemp[w] += (70 - st.brakeTemp[w]) * Math.min(1, dt * 0.06);
        st.tyreTemp[w] += (56 - st.tyreTemp[w]) * Math.min(1, dt * 0.04);
      }
      car.mode = 0; st.xmode = 0; st.xTarget = 0;
      st.fuel = Math.max(0, st.fuel - 0.4 * dt / 60);
      return st;
    }
    if (st.gear < 0) st.gear = 0;
    if (!st.manual) {
      const { i, j, t, s } = sampleAt(st.s);
      lastIdx = i;
      const vT = lerp(lap.vProf[i], lap.vProf[j], t);
      const thrT = lerp(lap.thr[i], lap.thr[j], t);
      const brkT = lerp(lap.brk[i], lap.brk[j], t);
      // smooth tracking of the profile
      const dv = (vT - st.v);
      st.v += clamp(dv, -car.aBrake(st.v) * dt, car.aAccel(st.v) * dt) * 0.999 + dv * 0.06;
      st.v = clamp(st.v, 0, car.vCap);
      st.throttle = thrT; st.brake = brkT;
      // sequential shift logic keeps rpm/gear/speed exactly consistent
      const rpmNow0 = car.rpmForSpeed(st.v, st.gear);
      if (st.gear < 7 && rpmNow0 > 14200) st.gear++;
      else if (st.gear > 0 && st.v > 6 && (rpmNow0 < 6400 || (rpmNow0 < 7900 && thrT > 0.3))) st.gear--;
      const sPrev = st.s;
      st.s = (st.s + st.v * dt) % L;
      if (st.s < sPrev - L * 0.5) { st.lap++; st.lapTime = 0; }
      // lateral offset: simple racing line (toward the inside of corners)
      const kappa = lerp(S[i].kappa, S[j].kappa, t);
      const off = clamp(-Math.sign(curvSign(i, j, t)) * Math.min(2.4, kappa * 900), -2.4, 2.4);
      const p = S[i].p.clone().lerp(S[j].p, t);
      const tan = S[i].tan.clone().lerp(S[j].tan, t).normalize();
      const nl = new THREE.Vector3(-tan.z, 0, tan.x);
      st.pos.copy(p).addScaledVector(nl, off * 0.35);
      st.pos.y = lerp(S[i].p.y, S[j].p.y, t);
      st.heading = Math.atan2(tan.x, tan.z);
      st.latG = st.v * st.v * kappa / G * (Math.sign(curvSign(i, j, t)) || 1);
      const v2 = lerp(lap.vProf[j], lap.vProf[(j + 1) % N], 0.5);
      st.lonG = (v2 * v2 - st.v * st.v) / (2 * (L / N)) / G;
      st.steer = clamp(-st.latG / 4.5, -1, 1) * 0.45;
      st.distCentre = off * 0.35;
    } else {
      // ---- manual drive: simple point-mass + kinematic bicycle
      const thr = inputs.throttle, brk = inputs.brake, str = inputs.steer;
      st.throttle = thr; st.brake = brk; st.steer = str;
      const rpm = Math.max(st.rpm, car.IDLE);
      const g = st.gear;
      const pIce = car.icePower(clamp(rpm, car.IDLE, car.REV_LIMIT)) * thr;
      const pMgu = (st.ersKw > 0 ? st.ersKw * 1000 : 0);
      const F = (pIce + pMgu) / Math.max(st.v, 5);
      const Fb = brk * car.aBrake(st.v) * car.mass;
      const Fd = car.drag(st.v, mode) + 30 * st.v;
      let a = (F - Fb - Fd) / car.mass;
      if (!st.onTrack) a -= 6;
      st.v = clamp(st.v + a * dt, 0, car.vCap);
      // steering with grip limit
      const yawWant = st.v / 3.4 * Math.tan(str * 0.42);
      const yawMax = car.aLatMax(st.v) / Math.max(st.v, 4);
      const yaw = clamp(yawWant, -yawMax, yawMax);
      st.heading += yaw * dt;
      st.latG = yaw * st.v / G;
      st.lonG = a / G;
      st.pos.x += Math.sin(st.heading) * st.v * dt;
      st.pos.z += Math.cos(st.heading) * st.v * dt;
      st.pos.y = groundY(st.pos, S, N, st);
      // nearest centreline distance
      const near = nearestSample(st.pos, S, N, lastIdx);
      lastIdx = near.i;
      st.distCentre = near.d;
      st.onTrack = Math.abs(near.d) < 8.5;
      st.s = near.s;
      // shift logic
      const rpmNow = car.rpmForSpeed(st.v, st.gear);
      if (rpmNow > 14600 && st.gear < 7) st.gear++;
      else if (rpmNow < 6000 && st.gear > 0 && st.v > 8) st.gear--;
    }

    // ---- rpm / gear consistency (gear ratios x tyre rolling radius)
    let rpm = car.rpmForSpeed(st.v, st.gear);
    if (rpm < car.IDLE) rpm = lerp(rpm, car.IDLE * (0.55 + 0.45 * st.throttle), clamp(1 - st.v / 14, 0, 1));
    if (st.brake > 0.3 && st.v < 12) rpm = lerp(rpm, car.IDLE, 0.7);
    st.rpm = clamp(rpm, 900, car.REV_LIMIT + 200);
    car.gearNow = st.gear;

    // ---- active aero / DRS zones
    const inX = inAny(st.s, lap.xZones);
    st.xTarget = (!st.manual && inX && st.throttle > 0.5) ? 1 : (st.manual ? (inputs.xmode ?? st.xTarget) : 0);
    car.mode = st.xTarget > 0.5 ? 1 : 0;
    st.xmode = car.mode;

    // ---- ERS energy flow
    let ers = 0;
    if (st.brake > 0.12 && st.v > 12) ers = -Math.min(320, 90 + st.v * 4);          // harvesting
    else if (st.throttle > 0.5 && st.v > 30 && st.soc > 0.02) {
      car.ersDeployKw = 350;
      const std = st.v < 69 ? 1 : clamp(1 - (st.v - 69) / 12, 0, 1);
      ers = 350 * (st.override ? (st.v < 93.6 ? 1 : 0) : std);
      car.ersDeployKw = ers / 1000 * 1;
    } else if (st.throttle < 0.12 && st.v > 45 && st.soc < 0.98) ers = -45;         // lift-off harvest
    else car.ersDeployKw = 0;
    st.ersKw = ers;
    st.soc = clamp(st.soc - ers * 1000 * dt / 8.5e6, 0, 1);
    st.fuel = Math.max(0, st.fuel - (0.9 + st.throttle * 1.5) * dt / 60);
    st.turboRpm = clamp(st.rpm * (2.2 + st.throttle * 6.1), 20000, 125000);
    st.boost = 1.0 + 2.6 * clamp((st.turboRpm - 40000) / 85000, 0, 1);
    st.iceKw = Math.min(400, car.iceTorque(clamp(st.rpm, car.IDLE, car.REV_LIMIT)) * st.rpm / 60 * 2 * Math.PI / 1000) * st.throttle;

    // ---- thermals
    const Pbrk = st.brake * car.aBrake(st.v) * car.mass * st.v;
    const shares = [0.30, 0.30, 0.16, 0.16];
    for (let w = 0; w < 4; w++) {
      const m = w < 2 ? 1.5 : 1.2, c = 900;
      const heat = Pbrk * shares[w] / (m * c);
      const cool = (0.028 + st.v * 0.0011) * (st.brakeTemp[w] - 40);
      st.brakeTemp[w] = clamp(st.brakeTemp[w] + (heat - cool) * dt, 40, 1200);
      const load = clamp(Math.abs(st.latG) / 4 + st.brake * 0.4 + st.throttle * 0.25, 0, 2);
      const tgt = 62 + load * 34 + (w >= 2 ? 4 : 0);
      st.tyreTemp[w] += (tgt - st.tyreTemp[w]) * Math.min(1, dt / 3.5);
    }

    st.lapTime += dt;
    return st;
  };
  return st;
}

function curvSign(i, j, t) { return 1; }  // sign folded into kappa magnitude
function groundY(p, S, N, st) {
  const near = nearestSample(p, S, N, 0);
  return near.y;
}
export function nearestSample(p, S, N, hint) {
  let best = 1e9, bi = hint, bd = 0, bs = 0, by = 0;
  const win = 90;
  for (let k = -win; k <= win; k++) {
    const i = ((hint + k) % N + N) % N;
    const dx = p.x - S[i].p.x, dz = p.z - S[i].p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < best) { best = d2; bi = i; }
  }
  const s = S[bi];
  const nx = -s.tan.z, nz = s.tan.x;
  const dl = Math.hypot(nx, nz) || 1;
  bd = ((p.x - s.p.x) * nx + (p.z - s.p.z) * nz) / dl;
  return { i: bi, d: bd, s: s.s, y: s.p.y };
}
function inAny(s, zones) {
  for (const [a, b] of zones) {
    if (a <= b ? (s >= a && s <= b) : (s >= a || s <= b)) return true;
  }
  return false;
}
