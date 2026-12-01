// Simulation: escapement, train, mainspring, complications. All displays are derived from the mechanism angles.
import { THREE, G, Z, TAU, D2R, BPH, BEATS_PER_SEC, MAX_TURNS, BARREL_HOURS_PER_REV, spinners, byId } from './core.js';
import { R, POS } from './movement.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const ease = (cur, target, k, dt) => cur + (target - cur) * (1 - Math.exp(-k * dt));
const MLEN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const LIFT = 52 * D2R, FORK_K = 0.2, PSI0 = LIFT / 2 * FORK_K;

export const S = {
  u: 0, Nb: 0, beatsQ: 0, tau: 0, setOffset: 0, Hs: 0, setQueue: 0,
  speed: 1, lapse: null, hack: false, running: true, wall: 0,
  wound: 5.4, arbor: 0, amp: 0, theta: 0, psi: 0, msDrawn: -1,
  windHold: 0, letDown: 0, crownAngle: 0, crownPos: 0, crownPulled: false, wearing: 0,
  rotor: -Math.PI / 2, rotorV: 0, rotorTurns: 0,
  chrono: { colIdx: 0, colAnim: 0, running: false, t: 0, hammerDown: true, hammerAnim: 0, yokeAnim: 1, brakeAnim: 1, resetFrom: null, resetT: 0, pressA: 0, pressB: 0, runAng: 0, minAng: 0, blocked: 0 },
  cal: { dateIdx: 0, dayIdx: 0, month48: 0, year: 2025, moonIdx: 0, day: 0, snap: 0, lastN: 1, pDate: 0, pDay: 0, pMonth: 0, lever: 0, corr: 0 },
  gmt: { offset: 6, anim: 6, press: 0 },
  rep: { active: false, t: 0, events: [], next: 0, h: 0, q: 0, m: 0, slide: 0, rackH: 0, rackQ: 0, rackM: 0, hamLow: 0, hamHigh: 0, gongLow: 0, gongHigh: 0, spin: 0, struck: 0, total: 0, onStrike: null, barrel: 0 },
};

export function monthLen(m48) { return m48 === 37 ? 29 : MLEN[m48 % 12]; }
export function moonAge(date) { const jd = date.getTime() / 86400000 + 2440587.5; let a = (jd - 2451550.26) % 29.530588853; if (a < 0) a += 29.530588853; return a; }

export function initSim(now = new Date()) {
  const secs = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds() + now.getMilliseconds() / 1000;
  const N0 = Math.round(secs * BEATS_PER_SEC);
  S.u = N0 + 0.5; S.Nb = N0; S.beatsQ = N0; S.tau = N0 / BEATS_PER_SEC; S.Hs = S.tau;
  setCalendar(now.getFullYear(), now.getMonth(), now.getDate(), (now.getDay() + 6) % 7, Math.round(moonAge(now)) % 59);
  S.cal.day = 0;
  S.gmt.offset = S.gmt.anim = 6;
  // escape wheel phase so that a tooth rests on the engaged pallet
  const pitch = TAU / Z.esc;
  let phE = R.entryAngle - POS.E_ang0 + 0.035;
  if (R.entrySign > 0) phE += pitch / 2;
  R.escSpin.ph = phE;
  R.escPinion.rotation.z = R.escPinPh - phE;
}
export function setCalendar(year, month, date, dayIdx, moonIdx) {
  const c = S.cal;
  c.year = year; c.month48 = (((year - 1) % 4) + 4) % 4 * 12 + month; c.dateIdx = date - 1;
  if (dayIdx !== undefined) c.dayIdx = dayIdx; else { const d = new Date(year, month, date); c.dayIdx = (d.getDay() + 6) % 7; }
  if (moonIdx !== undefined) c.moonIdx = moonIdx; else c.moonIdx = Math.round(moonAge(new Date(year, month, date, 12))) % 59;
  c.snap = 0;
}
// set the hands (through the setting train) to a time of day without touching the train
export function setTimeOfDay(h, m, s = 0) {
  const want = h * 3600 + m * 60 + s;
  const curDay = Math.floor(S.Hs / 86400);
  const cur = S.Hs - curDay * 86400;
  S.setOffset += Math.ceil((want - cur) / 60 - 1e-9) * 60;
  S.Hs = S.tau + S.setOffset; S.cal.day = Math.floor(S.Hs / 86400);
}
function midnight() {
  const c = S.cal, d = c.dateIdx + 1, L = monthLen(c.month48);
  const n = d >= L ? 32 - d : 1;
  c.dateIdx = (c.dateIdx + n) % 31;
  if (d >= L) { c.month48 = (c.month48 + 1) % 48; if (c.month48 % 12 === 0) c.year++; }
  c.dayIdx = (c.dayIdx + 1) % 7; c.moonIdx = (c.moonIdx + 1) % 59;
  c.lastN = n; c.snap = 1;
}
export function stepsTonight() { const c = S.cal, d = c.dateIdx + 1, L = monthLen(c.month48); return d >= L ? 32 - d : 1; }

// ---------------- chronograph commands ----------------
export function chronoStartStop() {
  const c = S.chrono; c.colIdx++; c.running = !c.running; c.pressA = 1;
  if (c.running) c.hammerDown = false;
}
export function chronoReset() {
  const c = S.chrono; c.pressB = 1;
  if (c.running) { c.blocked = 1; return false; }
  c.hammerDown = true; c.resetFrom = { run: c.runAng, min: c.minAng }; c.resetT = 0; c.t = 0;
  return true;
}
// ---------------- repeater ----------------
export function repeaterRead() {
  // counts are read from the snails: hour snail index and cannon-pinion (quarter / minute snail) angle
  const minF = ((S.Hs % 3600) + 3600) % 3600 / 60;
  const hIdx = Math.floor(((S.Hs % 43200) + 43200) % 43200 / 3600);
  return { h: hIdx === 0 ? 12 : hIdx, q: Math.floor(minF / 15), m: Math.floor(minF % 15) };
}
export function repeaterStart(onStrike) {
  const r = S.rep; if (r.active) return false;
  const c = repeaterRead(); r.h = c.h; r.q = c.q; r.m = c.m;
  r.active = true; r.t = 0; r.next = 0; r.events = []; r.onStrike = onStrike; r.struck = 0;
  let t = 1.25;
  for (let i = 0; i < c.h; i++) { r.events.push({ t, note: 'low', rack: 'H' }); t += 0.56; }
  t += 0.42;
  for (let i = 0; i < c.q; i++) { r.events.push({ t, note: 'high', rack: 'Q' }); r.events.push({ t: t + 0.2, note: 'low', rack: 'Q2' }); t += 0.78; }
  if (c.q) t += 0.36;
  for (let i = 0; i < c.m; i++) { r.events.push({ t, note: 'high', rack: 'M' }); t += 0.5; }
  r.total = r.events.length; r.end = t + 0.5;
  r.rackH = 0; r.rackQ = 0; r.rackM = 0;
  return true;
}

// ---------------- main update ----------------
export function update(dt, wallT, dtReal = dt) {
  S.wall = wallT;
  const c = S.cal;
  // ---- crown / winding ----
  S.crownPos = ease(S.crownPos, S.crownPulled ? 1 : 0, 14, dt);
  S.hack = S.crownPulled;
  let dArbor = 0;
  if (S.windHold > 0 && !S.crownPulled) { const dc = 2.6 * dt; S.crownAngle += dc * TAU; dArbor += dc * Z.windPinion / Z.ratchet; }
  // rotor (pendulum in the plane of the watch, kicked by wrist motion)
  {
    const delta = S.rotor + Math.PI / 2;
    let acc = -22 * Math.sin(delta) - 1.1 * S.rotorV;
    if (S.wearing > 0) { S.wearing -= dt; acc += 60 * Math.sin(wallT * 5.1) + 38 * Math.sin(wallT * 2.3 + 1); }
    S.rotorV += acc * dt; const dr = S.rotorV * dt; S.rotor += dr;
    if (Math.abs(dr) > 1e-5) { dArbor += Math.abs(dr) / TAU / R.rotorRatio; S.rotorTurns += Math.abs(dr) / TAU; }
  }
  if (S.letDown > 0) { S.wound = Math.max(0, S.wound - 1.6 * dt); S.arbor -= 1.6 * dt * TAU; }
  if (dArbor > 0) { S.arbor += dArbor * TAU; S.wound = Math.min(MAX_TURNS, S.wound + dArbor); }
  // ---- setting the hands (crown pulled) ----
  if (S.setQueue !== 0) {
    const rate = Math.max(240, Math.abs(S.setQueue) * 4);
    const d = Math.sign(S.setQueue) * Math.min(Math.abs(S.setQueue), rate * dt);
    S.setOffset += d; S.setQueue -= d; S.crownAngle += d / 3600 * TAU * 2.2;
    if (Math.abs(S.setQueue) < 1e-6) { S.setQueue = 0; S.setOffset = Math.round(S.setOffset); }
  }
  // ---- escapement & train ----
  S.running = !S.hack && S.wound > 0;
  let rate = S.speed, dTau = 0;
  if (S.lapse) rate = S.lapse.rate;
  const targetAmp = (215 + 95 * Math.sqrt(clamp(S.wound / MAX_TURNS, 0, 1))) * D2R * smooth(S.wound / 0.12);
  S.amp = ease(S.amp, targetAmp, 3, dt);
  const tau0 = S.tau;
  if (S.running) {
    let du = (S.lapse ? dt : dtReal) * rate * BEATS_PER_SEC;
    if (S.lapse) { const rem = S.lapse.remaining * BEATS_PER_SEC; if (du >= rem) { du = rem; const cb = S.lapse.done; S.lapse = null; S.u = Math.round(S.u + du) + 0.5 - du; if (cb) setTimeout(cb, 0); } else S.lapse.remaining -= du / BEATS_PER_SEC; }
    S.u += du;
  }
  if (rate <= 4.01) {
    const n = Math.round(S.u), sgn = n % 2 === 0 ? 1 : -1;
    S.theta = S.amp * Math.sin(Math.PI * S.u);
    const thN = Math.max(S.amp, 1.0) * Math.sin(Math.PI * S.u);          // nominal swing for the lift window
    const q = clamp((sgn * thN + LIFT / 2) / LIFT, 0, 1);
    // escape wheel within the beat: recoil during unlocking, impulse, drop
    let gq;
    if (q < 0.22) gq = -0.035 * Math.sin(Math.PI * q / 0.22);
    else if (q < 0.86) gq = 0.88 * smooth((q - 0.22) / 0.64);
    else gq = 0.88 + 0.12 * smooth((q - 0.86) / 0.14);
    S.Nb = n - 1 + gq;
    S.psi = clamp(-thN * FORK_K, -PSI0, PSI0);
    S.q = q;
  } else {
    S.Nb = S.u - 0.5;
    S.theta = S.amp * Math.sin(TAU * 4 * wallT);
    S.psi = clamp(-S.theta * FORK_K, -PSI0, PSI0);
  }
  S.beatsQ = Math.floor(S.u);
  S.tau = S.Nb / BEATS_PER_SEC;
  dTau = S.tau - tau0;
  S.Hs = S.tau + S.setOffset;
  if (S.running && dTau > 0) S.wound = Math.max(0, S.wound - dTau / (BARREL_HOURS_PER_REV * 3600));
  // ---- calendar: one impulse per midnight ----
  const dayNow = Math.floor(S.Hs / 86400);
  let guard = 0;
  while (c.day < dayNow && guard++ < 400) { midnight(); c.day++; }
  if (c.day > dayNow) c.day = dayNow;
  c.snap = Math.max(0, c.snap - dt / 0.22);
  const dayF = S.Hs / 86400 - dayNow;
  const nT = stepsTonight();
  const dStart = 1 - nT / 24;
  const lift = smooth((dayF - dStart) / (1 - dStart));
  const snapE = c.snap * c.snap;
  c.pDate = nT * 0.9 * lift - c.lastN * 0.1 * snapE;
  const lift1 = smooth((dayF - (1 - 1 / 24)) / (1 / 24));
  c.pDay = 0.88 * lift1 - 0.12 * snapE;
  const monthEnd = nT > 1 || (c.dateIdx + 1) >= monthLen(c.month48);
  c.pMonth = (monthEnd ? 0.88 * smooth((dayF - (1 - 0.6 / 24)) / (0.6 / 24)) : 0) - (c.lastN > 1 || c.dateIdx === 0 ? 0.12 * snapE : 0);
  c.lever = (0.35 + 0.16 * nT) * Math.max(lift, 0) + 0.0;
  // ---- chronograph ----
  const ch = S.chrono;
  if (ch.running && dTau > 0) ch.t += dTau;
  ch.colAnim = ease(ch.colAnim, ch.colIdx, 30, dt);
  ch.yokeAnim = ease(ch.yokeAnim, ch.running ? 0 : 1, 26, dt);
  ch.hammerAnim = ease(ch.hammerAnim, ch.hammerDown ? 0 : 1, ch.hammerDown ? 45 : 22, dt);
  ch.brakeAnim = ease(ch.brakeAnim, (!ch.running && !ch.hammerDown) ? 0 : 1, 26, dt);
  ch.pressA = Math.max(0, ch.pressA - dt * 4.5); ch.pressB = Math.max(0, ch.pressB - dt * 4.5); ch.blocked = Math.max(0, ch.blocked - dt * 3);
  const mins = ch.t / 60, mi = Math.floor(mins), mf = mins - mi;
  const drag = mf > 0.965 ? 0.55 * smooth((mf - 0.965) / 0.035) : 0;
  let runT = -TAU * ch.t / 60, minT = -(mi + drag) * TAU / Z.minCounter;
  if (ch.resetFrom) {
    ch.resetT += dt / 0.16; const k = smooth(ch.resetT);
    const home = (a) => Math.round(a / TAU) * TAU;   // heart cam: shortest way to its lowest point
    runT = ch.resetFrom.run + (home(ch.resetFrom.run) - ch.resetFrom.run) * k;
    minT = ch.resetFrom.min + (home(ch.resetFrom.min) - ch.resetFrom.min) * k;
    if (ch.resetT >= 1) { ch.resetFrom = null; runT = 0; minT = 0; }
  }
  ch.runAng = runT; ch.minAng = ease(ch.minAng, minT, ch.resetFrom ? 400 : 60, dt);
  if (ch.resetFrom) ch.minAng = minT;
  // ---- second time zone ----
  S.gmt.anim = ease(S.gmt.anim, S.gmt.offset, 22, dt);
  S.gmt.press = Math.max(0, S.gmt.press - dt * 4.5);
  // ---- repeater ----
  const r = S.rep;
  if (r.active) {
    r.t += dt;
    r.slide = r.t < 0.5 ? smooth(r.t / 0.5) : 1 - smooth((r.t - 0.7) / 0.5);
    const fall = smooth((r.t - 0.42) / 0.25);
    const left = { H: r.h, Q: r.q, M: r.m };
    for (let i = 0; i < r.next; i++) { const e = r.events[i]; if (e.rack === 'H') left.H--; else if (e.rack === 'Q2') left.Q--; else if (e.rack === 'M') left.M--; }
    r.rackH = ease(r.rackH, fall * (0.35 + left.H), 30, dt); r.rackQ = ease(r.rackQ, fall * (0.35 + left.Q), 30, dt); r.rackM = ease(r.rackM, fall * (0.35 + left.M), 30, dt);
    while (r.next < r.events.length && r.t >= r.events[r.next].t) {
      const e = r.events[r.next++]; r.struck++;
      if (e.note === 'low') { r.hamLow = 1; r.gongLow = 1; } else { r.hamHigh = 1; r.gongHigh = 1; }
      if (r.onStrike) r.onStrike(e.note);
    }
    if (r.t > 1.0 && r.t < r.end) r.spin += dt * 48;
    r.barrel = r.t < 0.5 ? smooth(r.t / 0.5) : Math.max(0, 1 - (r.t - 0.5) / Math.max(0.5, r.end - 0.5));
    if (r.t >= r.end) { r.active = false; r.rackH = r.rackQ = r.rackM = 0; r.slide = 0; r.barrel = 0; }
  } else { r.rackH = ease(r.rackH, 0, 20, dt); r.rackQ = ease(r.rackQ, 0, 20, dt); r.rackM = ease(r.rackM, 0, 20, dt); }
  r.hamLow = Math.max(0, r.hamLow - dt * 9); r.hamHigh = Math.max(0, r.hamHigh - dt * 9);
  r.gongLow = Math.max(0, r.gongLow - dt * 0.8); r.gongHigh = Math.max(0, r.gongHigh - dt * 1.0);
  apply(dt, wallT);
}

function apply(dt, wallT) {
  const c = S.cal, ch = S.chrono, r = S.rep;
  // every wheel: angle = phase + speed * time, with speeds computed from tooth counts
  for (const s of spinners) s.obj.rotation.z = s.ph + s.w * (s.src === 'train' ? S.tau : S.Hs);
  // escapement
  R.fork.rotation.z = S.psi;
  R.balance.rotation.z = S.theta; R.roller.rotation.z = S.theta;
  const th = S.theta, studA = R.hairStudA, PH0 = 12 * TAU;
  G.ribbonUpdate(R.hairGeo, (s) => [0.36 + 2.19 * s + 0.05 * Math.sin(s * 9) * (th / 5), studA - (1 - s) * (PH0 - th)]);
  // hands driven by the motion work
  R.minuteHand.rotation.z = -TAU * S.Hs / 3600;
  R.hourHand.rotation.z = -TAU * S.Hs / 43200;
  // mainspring coils follow the state of wind
  if (Math.abs(S.wound - S.msDrawn) > 0.004) {
    S.msDrawn = S.wound;
    const f = S.wound / MAX_TURNS, p = 0.42 + 2.5 * f * f, turns = 13 + S.wound, n = 120;
    const ra = 0.78, rd = 5.05; let acc = 0; const cum = [0];
    for (let i = 1; i <= n; i++) { const sm = (i - 0.5) / n; acc += 1 / (ra + (rd - ra) * Math.pow(sm, p)); cum.push(acc); }
    G.ribbonUpdate(R.mainspringGeo, (s) => { const x = s * n, i0 = Math.min(n - 1, Math.floor(x)), a = (cum[i0] + (cum[i0 + 1] - cum[i0]) * (x - i0)) / acc; return [ra + (rd - ra) * Math.pow(s, p), a * turns * TAU]; });
  }
  // winding works
  R.ratchet.rotation.z = S.arbor; R.barrelArbor.rotation.z = S.arbor;
  R.crownWheel.rotation.z = R.crownWheelPh - S.arbor * Z.ratchet / Z.crownWheel;
  const wpAng = S.arbor * Z.ratchet / Z.windPinion;
  R.windPinion.rotation.x = wpAng;
  const saw = (S.arbor * Z.ratchet / TAU) % 1;
  R.click.rotation.z = 0.16 * (saw < 0 ? saw + 1 : saw);
  for (const a of R.auto) a.obj.rotation.z = a.k * S.arbor;
  R.rotor.rotation.z = S.rotor;
  const cp = S.crownPos;
  byId.crown.off.x = 0.9 * cp; R.crown.rotation.x = S.crownAngle;
  byId.stem.off.x = 0.9 * cp; R.stem.rotation.x = S.crownAngle;
  byId.slidePinion.off.x = -0.75 * cp; R.slidePinion.rotation.x = S.crownAngle;
  R.setLever.rotation.z = -0.22 * cp; R.yoke.rotation.z = 0.16 * cp;
  // chronograph
  R.columnWheel.rotation.z = ch.colAnim * TAU / Z.columnRatchet;
  R.yoke2.rotation.z = R.yokeSign * 0.075 * ch.yokeAnim;
  R.hammer.rotation.z = 0.13 * ch.hammerAnim;
  R.brake.rotation.z = -0.06 * ch.brakeAnim;
  R.runner.rotation.z = ch.runAng; R.chronoHand.rotation.z = ch.runAng;
  R.minCounter.rotation.z = ch.minAng; R.chronoMinHand.rotation.z = ch.minAng;
  R.minInter.rotation.z = -ch.minAng * Z.minCounter / Z.minInter + 0.05;
  R.pushStart.position.x = 24.0 - 0.9 * Math.sin(Math.PI * Math.min(1, ch.pressA));
  R.pushReset.position.x = 24.0 - 0.9 * Math.sin(Math.PI * Math.min(1, ch.pressB)) * (ch.blocked > 0 ? 0.35 : 1);
  R.opLever.rotation.z = 0.1 * Math.sin(Math.PI * Math.min(1, ch.pressA));
  // power reserve differential
  const drumA = R.barrelSpin[0].obj.rotation.z;
  R.prArb.rotation.z = S.arbor; R.prDrum.rotation.z = drumA;
  R.prIdler.rotation.z = -S.arbor * Z.prPinion / Z.prIdler;
  R.prSunA.rotation.z = S.arbor * Z.prPinion / Z.prSun;
  R.prSunB.rotation.z = -drumA * Z.prPinion / Z.prSun;
  const carrier = S.wound * TAU * (Z.prPinion / Z.prSun) / 2;
  R.prCarrier.rotation.z = carrier;
  const out = -carrier * Z.prOut / Z.prWheel;
  R.prWheel.rotation.z = out; R.prHand.rotation.z = 60 * D2R + out;
  // second time zone
  const gA = R.wGmt * S.Hs - S.gmt.anim * TAU / Z.gmtStar;
  R.gmtStar.rotation.z = gA; R.gmtHand.rotation.z = gA;
  const gf = Math.abs(S.gmt.anim - Math.round(S.gmt.anim));
  R.gmtJumper.rotation.z = 0.2 * Math.sin(Math.PI * Math.min(1, gf * 2));
  R.gmtCorrector.rotation.z = -0.035 * Math.sin(Math.PI * Math.min(1, S.gmt.press));
  R.pushGmt.position.x = 23.0 - 0.5 * Math.sin(Math.PI * Math.min(1, S.gmt.press));
  // perpetual calendar & moon
  const dA = -(c.dateIdx + c.pDate) * TAU / Z.dateStar;
  R.dateStar.rotation.z = dA; R.dateHand.rotation.z = dA;
  const yA = -(c.dayIdx + c.pDay) * TAU / Z.dayStar;
  R.dayStar.rotation.z = yA + 0.2; R.dayHand.rotation.z = yA;
  const mA = -(c.month48 + c.pMonth) * TAU / 48;
  R.monthCam.rotation.z = mA; R.monthHand.rotation.z = mA - TAU / 96;
  R.moonWheel.rotation.z = -(c.moonIdx + c.pDay) * TAU / Z.moon;
  const depth = (31 - monthLen(c.month48)) * 0.012;
  R.grandLever.rotation.z = 0.13 * c.lever - depth + 0.03 * c.corr;
  R.monthRocker.rotation.z = 0.06 * Math.sin(Math.PI * clamp(c.pMonth / 0.88, 0, 1));
  c.corr = Math.max(0, c.corr - dt * 5);
  // repeater
  R.hourSnail.rotation.z = -Math.floor(S.Hs / 3600) * TAU / 12 - (TAU / 12) * smooth(((S.Hs % 3600 + 3600) % 3600 - 3480) / 120);
  R.rackH.rotation.z = R.rackSign.H * (r.rackH > 0 ? 0.03 + 0.0195 * r.rackH : 0);
  R.rackQ.rotation.z = R.rackSign.Q * (r.rackQ > 0 ? 0.03 + 0.05 * r.rackQ : 0);
  R.rackM.rotation.z = R.rackSign.M * (r.rackM > 0 ? 0.03 + 0.0135 * r.rackM : 0);
  const hk = (x) => x > 0.6 ? (1 - x) / 0.4 : x / 0.6;
  R.hamLow.rotation.z = R.hamSign.low * 0.085 * hk(r.hamLow) * (r.hamLow > 0 ? 1 : 0);
  R.hamHigh.rotation.z = R.hamSign.high * 0.085 * hk(r.hamHigh) * (r.hamHigh > 0 ? 1 : 0);
  const v1 = r.gongLow * r.gongLow, v2 = r.gongHigh * r.gongHigh;
  R.gongs[0].children[0].rotation.z = 0.004 * v1 * Math.sin(wallT * 150); R.gongs[0].children[0].position.z = 0.05 * v1 * Math.sin(wallT * 173);
  R.gongs[1].children[0].rotation.z = 0.004 * v2 * Math.sin(wallT * 190); R.gongs[1].children[0].position.z = 0.05 * v2 * Math.sin(wallT * 211);
  R.governor.rotation.z = r.spin;
  R.repSlide.rotation.z = -0.2 * r.slide;
  R.repWindLever.rotation.z = -0.22 * r.slide;
  R.repBarrel.rotation.z = 1.1 * r.barrel;
}

export function handsState() {
  const tq = S.beatsQ / BEATS_PER_SEC, hs = tq + S.setOffset;
  const mod = (x, m) => ((x % m) + m) % m;
  return {
    hourDeg: +(mod(hs, 43200) / 43200 * 360).toFixed(4),
    minuteDeg: +(mod(hs, 3600) / 3600 * 360).toFixed(4),
    secondDeg: +(mod(tq, 60) * 6).toFixed(4),
  };
}
export function timeString() {
  const mod = (x, m) => ((x % m) + m) % m; const t = mod(S.beatsQ / BEATS_PER_SEC + S.setOffset, 86400);
  const p = (n) => String(Math.floor(n)).padStart(2, '0');
  return `${p(t / 3600)}:${p((t % 3600) / 60)}:${p(t % 60)}`;
}
