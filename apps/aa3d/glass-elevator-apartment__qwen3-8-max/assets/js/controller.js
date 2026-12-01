import { FH } from './layout.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Collective (SCAN) dispatch + jerk-limited motion profile for a single traction car. */
export class Controller {
  constructor(nFloors) {
    this.N = nFloors;
    this.pos = 0;            // car floor height above landing 1 (m)
    this.vel = 0;            // m/s signed (+ up)
    this.acc = 0;
    this.dir = 'idle';       // 'up' | 'down' | 'idle'
    this.mode = 'idle';      // 'idle' | 'run' | 'door'
    this.doorPhase = 'closed';
    this.doorF = 0;          // 0 closed .. 1 open
    this.doorT = 0;
    this.dwell = 0;
    this.stopFloor = 1;
    this.target = 0;
    this.carCalls = new Set();
    this.hallUp = new Set();
    this.hallDown = new Set();
    this.vMax = 1.9; this.aMax = 1.05; this.jMax = 1.6;
    this.prof = null; this.runT = 0; this.profStart = 0; this.profD = 0;
    this.tOpen = 2.3; this.tClose = 2.7; this.dwellTime = 4.6;
    this.holdOpen = 0;       // external hold request seconds
    this.trips = 0; this.distance = 0;
    this.log = [];
  }
  get floor() { return clamp(Math.round(this.pos / FH) + 1, 1, this.N); }
  get exactFloor() { return this.pos / FH + 1; }
  get doors() {
    if (this.doorPhase === 'opening') return 'opening';
    if (this.doorPhase === 'closing') return 'closing';
    if (this.doorPhase === 'open') return 'open';
    return 'closed';
  }
  requestCar(f) { if (f >= 1 && f <= this.N) { this.carCalls.add(f); this.wake(); return true; } return false; }
  requestHall(f, dir) {
    if (f < 1 || f > this.N) return false;
    if (dir === 'up') { if (f === this.N) return false; this.hallUp.add(f); }
    else { if (f === 1) return false; this.hallDown.add(f); }
    this.wake(); return true;
  }
  wake() { if (this.mode === 'idle') this.mode = 'think'; }
  hasAnyRequest() { return this.carCalls.size || this.hallUp.size || this.hallDown.size; }

  /** stops ahead in a travel direction */
  ahead(dir) {
    const f = this.exactFloor - 1e-6;
    const out = [];
    if (dir === 'up') {
      for (let i = Math.max(1, Math.ceil(f)); i <= this.N; i++) {
        if (i < f) continue;
        if (this.carCalls.has(i) || this.hallUp.has(i)) out.push(i);
      }
    } else {
      for (let i = Math.min(this.N, Math.floor(f)); i >= 1; i--) {
        if (i > f) continue;
        if (this.carCalls.has(i) || this.hallDown.has(i)) out.push(i);
      }
    }
    return out;
  }
  anyBelow(f) { for (let i = 1; i < f; i++) if (this.carCalls.has(i) || this.hallUp.has(i) || this.hallDown.has(i)) return true; return false; }
  anyAbove(f) { for (let i = f + 1; i <= this.N; i++) if (this.carCalls.has(i) || this.hallUp.has(i) || this.hallDown.has(i)) return true; return false; }

  /** ordered upcoming stops for display */
  queue() {
    const q = [];
    let dir = this.dir;
    if (this.mode === 'door' && !q.includes(this.stopFloor)) q.push(this.stopFloor);
    if (dir === 'idle') {
      const f = this.floor;
      if ((this.carCalls.has(f) || this.hallUp.has(f) || this.hallDown.has(f)) && !q.includes(f)) q.push(f);
      dir = this.anyAbove(f) ? 'up' : (this.anyBelow(f) ? 'down' : 'idle');
    }
    if (dir !== 'idle') {
      for (const s of this.ahead(dir)) if (!q.includes(s)) q.push(s);
      const rev = dir === 'up' ? 'down' : 'up';
      // after reversing, serve everything remaining in reverse order
      const rest = [];
      for (let i = 1; i <= this.N; i++) {
        if (q.includes(i)) continue;
        if (this.carCalls.has(i) || this.hallUp.has(i) || this.hallDown.has(i)) rest.push(i);
      }
      rest.sort((a, b) => rev === 'up' ? a - b : b - a);
      for (const s of rest) q.push(s);
    }
    return q;
  }

  /** choose next stop & direction; returns floor or null */
  decide() {
    const f = this.exactFloor;
    if (this.dir === 'up' || this.dir === 'down') {
      const a = this.ahead(this.dir);
      if (a.length) return a[0];
      // nothing ahead: reverse if anything else pending
      const rev = this.dir === 'up' ? 'down' : 'up';
      const b = this.ahead(rev);
      if (b.length) { this.dir = rev; return b[0]; }
      const cur = Math.round(f);
      if (Math.abs(f - cur) < 0.02 && (this.carCalls.has(cur) || this.hallUp.has(cur) || this.hallDown.has(cur))) return cur;
      this.dir = 'idle';
      return null;
    }
    // idle: pick a direction
    const cur = this.floor;
    if (this.carCalls.has(cur) || this.hallUp.has(cur) || this.hallDown.has(cur)) return cur;
    if (this.anyAbove(cur)) { this.dir = 'up'; return this.ahead('up')[0] ?? null; }
    if (this.anyBelow(cur)) { this.dir = 'down'; return this.ahead('down')[0] ?? null; }
    return null;
  }

  update(dt) {
    if (this.mode === 'think') {
      const s = this.decide();
      if (s == null) { this.mode = 'idle'; }
      else {
        this.stopFloor = s;
        this.target = (s - 1) * FH;
        if (Math.abs(this.target - this.pos) < 0.01) { this.arrive(); }
        else {
          this.profD = this.target - this.pos;
          this.prof = this.makeProfile(Math.abs(this.profD), this.vMax, this.aMax, this.jMax);
          this.profStart = this.pos; this.runT = 0;
          this.mode = 'run';
        }
      }
      return;
    }
    if (this.mode === 'door') { this.updateDoors(dt); return; }
    if (this.mode === 'run') { this.updateRun(dt); return; }
    // idle: gentle re-levelling drift guard
    this.vel = 0; this.acc = 0;
  }

  /** jerk-limited (S-curve) profile builder: returns sampler {sample(t)->{s,v,a}, T} */
  makeProfile(D, vm, am, jm) {
    const accelDist = (v) => {
      let t1, t2;
      if (v >= am * am / jm) { t1 = am / jm; t2 = v / am - t1; } else { t1 = Math.sqrt(v / jm); t2 = 0; }
      const t3 = t1;
      const v1 = jm * t1 * t1 / 2, s1 = jm * t1 * t1 * t1 / 6;
      const v2 = v1 + am * t2, s2 = v1 * t2 + am * t2 * t2 / 2;
      const s3 = v2 * t1 + am * t1 * t1 / 2 - jm * t1 * t1 * t1 / 6;
      return { d: s1 + s2 + s3, t1, t2, t3 };
    };
    let v = vm;
    let A = accelDist(v);
    if (2 * A.d > D) {
      let lo = 0.0001, hi = vm;
      for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (2 * accelDist(mid).d > D) hi = mid; else lo = mid; }
      v = (lo + hi) / 2; A = accelDist(v);
    }
    const { t1, t2, t3 } = A;
    const tc = Math.max(0, (D - 2 * A.d) / v);
    const segs = [];
    const push = (t, j) => { if (t > 1e-9) segs.push({ t, j }); };
    push(t1, jm); push(t2, 0); push(t3, -jm); push(tc, 0); push(t1, -jm); push(t2, 0); push(t3, jm);
    // precompute segment start states
    let tt = 0, ss = 0, vv = 0, aa = 0;
    for (const sg of segs) {
      sg.t0 = tt; sg.s0 = ss; sg.v0 = vv; sg.a0 = aa;
      tt += sg.t; vv += aa * sg.t + sg.j * sg.t * sg.t / 2;
      ss += vv * 0 + (vv - (aa * sg.t + sg.j * sg.t * sg.t / 2)) * sg.t + 0; // placeholder
      // recompute properly below
    }
    tt = 0; ss = 0; vv = 0; aa = 0;
    for (const sg of segs) {
      sg.t0 = tt; sg.s0 = ss; sg.v0 = vv; sg.a0 = aa;
      const t = sg.t;
      ss = ss + vv * t + aa * t * t / 2 + sg.j * t * t * t / 6;
      vv = vv + aa * t + sg.j * t * t / 2;
      aa = aa + sg.j * t;
      tt += t;
    }
    const T = tt;
    return {
      T, D,
      sample(t) {
        if (t <= 0) return { s: 0, v: 0, a: 0 };
        if (t >= T) return { s: D, v: 0, a: 0 };
        let sg = segs[segs.length - 1];
        for (let i = 0; i < segs.length; i++) if (t < segs[i].t0 + segs[i].t) { sg = segs[i]; break; }
        const u = t - sg.t0;
        return {
          s: sg.s0 + sg.v0 * u + sg.a0 * u * u / 2 + sg.j * u * u * u / 6,
          v: sg.v0 + sg.a0 * u + sg.j * u * u / 2,
          a: sg.a0 + sg.j * u,
        };
      },
    };
  }

  updateRun(dt) {
    this.runT += dt;
    const p = this.prof.sample(this.runT);
    this.pos = this.profStart + Math.sign(this.profD) * p.s;
    this.vel = Math.sign(this.profD) * p.v;
    this.acc = Math.sign(this.profD) * p.a;
    this.distance += Math.abs(this.vel) * dt;
    if (Math.abs(this.vel) > 0.02) this.dir = this.vel > 0 ? 'up' : 'down';
    if (this.runT >= this.prof.T - 1e-6) {
      this.pos = this.target; this.vel = 0; this.acc = 0;
      this.arrive();
    }
  }

  arrive() {
    const f = this.stopFloor;
    this.trips++;
    if (this.dir === 'idle') this.dir = this.hallUp.has(f) ? 'up' : (this.hallDown.has(f) ? 'down' : 'idle');
    this.carCalls.delete(f);
    if (this.dir === 'up') this.hallUp.delete(f);
    if (this.dir === 'down') this.hallDown.delete(f);
    if (this.dir === 'idle') { this.hallUp.delete(f); this.hallDown.delete(f); }
    // a hall call of the other direction at this floor also gets answered now
    this.mode = 'door'; this.doorPhase = 'opening'; this.doorT = 0; this.dwell = 0;
  }

  updateDoors(dt) {
    const f = this.stopFloor;
    const dirWant = (this.dir === 'up' && this.hallUp.has(f)) || (this.dir === 'down' && this.hallDown.has(f)) ||
      (this.dir === 'idle' && (this.hallUp.has(f) || this.hallDown.has(f)));
    const wantsHere = this.carCalls.has(f) || dirWant;
    if (this.doorPhase === 'opening') {
      this.doorT += dt; this.doorF = clamp(this.doorT / this.tOpen, 0, 1);
      if (this.doorF >= 1) { this.doorPhase = 'open'; this.doorT = 0; this.dwell = 0; }
    } else if (this.doorPhase === 'open') {
      this.dwell += dt;
      const need = this.dwellTime + this.holdOpen;
      if (wantsHere) this.dwell = 0;
      if (this.dwell > need) { this.doorPhase = 'closing'; this.doorT = 0; }
    } else if (this.doorPhase === 'closing') {
      this.doorT += dt; this.doorF = 1 - clamp(this.doorT / this.tClose, 0, 1);
      if (wantsHere) { this.doorPhase = 'opening'; this.doorT = this.doorF * this.tOpen; }
      if (this.doorF <= 0) {
        this.doorPhase = 'closed'; this.doorF = 0;
        this.carCalls.delete(f);
        this.mode = 'think';
      }
    }
  }
}
