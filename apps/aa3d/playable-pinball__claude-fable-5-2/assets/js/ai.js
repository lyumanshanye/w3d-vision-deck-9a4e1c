// Attract-mode auto player. Purely state based (reads the sim, presses the same inputs a player has),
// deterministic for a given seed.
import { BALL_R } from './layout.js';

function mulberry32(a) {
  return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class AttractAI {
  constructor(sim, seed = 1, opts = {}) {
    this.sim = sim; this.rand = mulberry32(seed); this.opts = opts;
    const FL = sim.L.FL;
    this.e = [Math.cos(FL.rest), Math.sin(FL.rest)]; this.nup = [this.e[1], -this.e[0]];
    this.fl = [0, 1].map((i) => ({ i, side: i ? 'R' : 'L', st: 'idle', t: 0, aim: 0.7, still: 0, plan: '' }));
    this.pl = { st: 'idle', t: 0, n: 0 };
    this.intent = '';          // human readable, used for demo captions
    this.shots = 0;
  }
  holdTime() {
    const seq = this.opts.launchHolds || [0.62, 0.74, 0.55, 0.68];
    return seq[this.pl.n % seq.length] + (this.rand() - 0.5) * 0.06;
  }
  update() {
    const s = this.sim, t = s.time, pl = this.pl;
    if (s.gameOver || s.phase === 'drained') { if (pl.st === 'hold') { s.setPlunger(false); } pl.st = 'idle'; for (const f of this.fl) { if (f.st !== 'idle') { s.setFlipper(f.side, false); f.st = 'idle'; } } return; }
    // ---- plunger
    if (pl.st === 'idle') { if (s.ballOnPlunger) { pl.st = 'wait'; pl.t = t + (s.phase === 'serve' ? (this.opts.firstDelay ?? 0.5) : 0.7); } }
    else if (pl.st === 'wait') { if (!s.ballOnPlunger) pl.st = 'idle'; else if (t >= pl.t) { s.setPlunger(true); pl.st = 'hold'; pl.t = t + this.holdTime(); this.intent = 'launch'; } }
    else if (pl.st === 'hold') { if (t >= pl.t) { s.setPlunger(false); pl.n++; pl.st = 'cool'; pl.t = t + 1.2; } }
    else if (pl.st === 'cool') { if (t >= pl.t) pl.st = 'idle'; }
    // ---- flippers
    if (s.phase !== 'play') return;
    const FL = s.L.FL, b = s.bp, v = s.bv;
    for (const f of this.fl) {
      const sg = f.i ? -1 : 1;                       // mirror the right side onto the left
      const bx = b.x * sg, vx = v.x * sg;
      const rx = bx + FL.px, rz = b.z - FL.pz;       // relative to the (left) pivot
      const sl = (rx * this.e[0] + rz * this.e[1]) / FL.len;     // 0 at pivot .. 1 at tip
      const up = rx * this.nup[0] + rz * this.nup[1];             // height above the rest centre line
      const rf = FL.r0 + (FL.r1 - FL.r0) * Math.max(0, Math.min(1, sl));
      const gap = up - rf - BALL_R;
      const vdown = -(vx * this.nup[0] + v.z * this.nup[1]);      // closing speed toward the rest face
      const valong = vx * this.e[0] + v.z * this.e[1];
      const low = b.y < 0.62;
      const dist = Math.hypot(rx, rz);
      if (f.st === 'idle') {
        const inInlane = low && bx < -3.2 && bx > -4.08 && b.z > 13.9 && b.z < 17.2 && v.z > 0 && s.speed < 30;
        const rolling = low && gap < 0.12 && gap > -0.3 && sl > 0.05 && sl < 1.05 && s.speed < 16 && valong > 0;
        if (inInlane || (rolling && sl < 0.45 && s.speed < 9)) { s.setFlipper(f.side, true); f.st = 'trap'; f.t = t; f.still = 0; }
        else if (low && sl > 0.22 && sl < 1.12 && gap < 0.22 + 0.011 * Math.max(0, vdown) && gap > -0.35 && (vdown > 1.5 || (rolling && sl >= f.aim))) {
          // reactive flip; when the ball is slowly rolling along the flipper wait until the aim point
          if (!(rolling && sl < f.aim && s.speed < 12)) { s.setFlipper(f.side, true); f.st = 'fire'; f.t = t; this.shots++; f.aim = 0.5 + this.rand() * 0.4; }
        }
      } else if (f.st === 'trap') {
        if (dist < 1.6 && s.speed < 0.7) f.still += s.dt || 0.001; else f.still = 0;
        if (f.still > 0.22) {
          const r = this.rand();
          if (f.i === 1) { f.plan = r < 0.8 ? 'ramp' : 'bumpers'; f.aim = f.plan === 'ramp' ? 0.70 + (this.rand() - 0.5) * 0.03 : 0.5; }
          else { f.plan = r < 0.75 ? 'targets' : 'bumpers'; f.aim = f.plan === 'targets' ? 0.80 + (this.rand() - 0.5) * 0.06 : 0.6; }
          this.intent = 'trap>' + f.plan;
          s.setFlipper(f.side, false); f.st = 'aim'; f.t = t;
        } else if (t - f.t > 3.0 || dist > 4.5 || (!low && dist > 2)) { s.setFlipper(f.side, false); f.st = 'cool'; f.t = t + 0.07; }
        else if (sl > 0.8 && valong > 5 && t - f.t > 0.25) { s.setFlipper(f.side, false); f.st = 'cool'; f.t = t + 0.06; }
      } else if (f.st === 'aim') {
        if (sl >= f.aim && gap < 0.3) { s.setFlipper(f.side, true); f.st = 'fire'; f.t = t; this.shots++; this.intent = 'shot>' + f.plan; }
        else if (t - f.t > 1.6 || dist > 3.5) { f.st = 'idle'; }
      } else if (f.st === 'fire') {
        if (t - f.t > 0.15) { s.setFlipper(f.side, false); f.st = 'cool'; f.t = t + 0.07; }
      } else if (f.st === 'cool') { if (t >= f.t) f.st = 'idle'; }
    }
  }
}
