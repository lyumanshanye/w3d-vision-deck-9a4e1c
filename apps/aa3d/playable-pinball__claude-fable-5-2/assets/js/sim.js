// NOVA STRIKE pinball — physics + rules. Depends only on a RAPIER module instance (injected) and layout.js,
// so the same code runs in the page and in headless tests.
import { buildLayout, MATS, BALL_R, DEG, UNIT } from './layout.js';

export const DT = 1 / 1000;                 // fixed physics step (s)
export const GRAVITY = 9.81 / UNIT;         // real gravity expressed in layout units
export const SCORES = { bumper: 100, sling: 20, target: 500, bank: 5000, lane: 300, lanes: 4000, inlane: 200, outlane: 1000, ramp: 2500 };
export const MAX_MULT = 5;
const W_UP = 30, W_DOWN = 17;               // flipper angular speeds (rad/s)
const PL_VMIN = 14, PL_VMAX = 70, PL_CHARGE_T = 1.1, PL_OVER = 0.16;
const MAX_SPEED = 140;

function mulberry32(a) {
  return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const qY = (a) => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
function inPoly(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

export class PinballSim {
  constructor(RAPIER, opts = {}) {
    this.R = RAPIER;
    this.L = opts.layout || buildLayout();
    this.rand = mulberry32(opts.seed === undefined ? 1234567 : opts.seed);
    this.time = 0; this.steps = 0;
    this.events = [];
    this.totalBalls = 3;
    this.build();
    this.newGame();
  }

  // ------------------------------------------------------------------ world construction
  build() {
    const R = this.R, L = this.L, slope = L.slopeDeg * DEG;
    const world = this.world = new R.World({ x: 0, y: -GRAVITY * Math.cos(slope), z: GRAVITY * Math.sin(slope) });
    world.timestep = DT;
    this.eq = new R.EventQueue(true);
    this.special = new Map();
    const mk = (desc, mat) => { const m = MATS[mat]; if (!m) throw new Error('mat ' + mat); desc.setFriction(m.f).setRestitution(m.e); return world.createCollider(desc); };
    const wallDesc = (a, b, t, h, y0) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      return R.ColliderDesc.cuboid(len / 2, h / 2, t / 2).setTranslation((a[0] + b[0]) / 2, y0 + h / 2, (a[1] + b[1]) / 2).setRotation(qY(Math.atan2(-dz, dx)));
    };
    const hull = (pts) => { const d = R.ColliderDesc.convexHull(new Float32Array(pts.flat())); if (!d) throw new Error('convex hull failed'); return d; };
    for (const b of L.boxes) mk(R.ColliderDesc.cuboid((b.max[0] - b.min[0]) / 2, (b.max[1] - b.min[1]) / 2, (b.max[2] - b.min[2]) / 2).setTranslation((b.max[0] + b.min[0]) / 2, (b.max[1] + b.min[1]) / 2, (b.max[2] + b.min[2]) / 2), b.mat);
    for (const w of L.archSegs.concat(L.walls)) {
      mk(wallDesc(w.a, w.b, w.t, w.h, w.y0), w.mat);
      if (w.capA) mk(R.ColliderDesc.cylinder(w.h / 2, w.t / 2).setTranslation(w.a[0], w.y0 + w.h / 2, w.a[1]), w.mat);
      if (w.capB) mk(R.ColliderDesc.cylinder(w.h / 2, w.t / 2).setTranslation(w.b[0], w.y0 + w.h / 2, w.b[1]), w.mat);
    }
    for (const p of L.posts) mk(R.ColliderDesc.cylinder(p.h / 2, p.r).setTranslation(p.x, p.y0 + p.h / 2, p.z), p.mat);
    for (const p of L.prisms) mk(hull(p.pts.map((q) => [q[0], p.y0, q[1]]).concat(p.pts.map((q) => [q[0], p.y1, q[1]]))), p.mat);
    for (const h of L.hulls) mk(hull(h.pts), h.mat);
    const EV = R.ActiveEvents.COLLISION_EVENTS;
    // pop bumpers
    this.bumpers = L.bumpers.map((b) => {
      const c = mk(R.ColliderDesc.cylinder(b.h / 2, b.r).setTranslation(b.x, b.h / 2, b.z).setActiveEvents(EV), 'bumper');
      const o = { kind: 'bumper', def: b, idx: b.idx, lastHit: -10, hits: 0 }; this.special.set(c.handle, o); return o;
    });
    // slingshots
    this.slings = L.slings.map((s) => {
      const c = mk(wallDesc(s.a, s.b, s.t, s.h, 0.02).setActiveEvents(EV), 'band');
      const o = { kind: 'sling', def: s, idx: s.idx, lastHit: -10 }; this.special.set(c.handle, o); return o;
    });
    // drop targets
    this.targets = L.targets.map((t) => {
      const c = mk(R.ColliderDesc.cuboid(t.w / 2, t.h / 2, t.t / 2).setTranslation(t.x, t.h / 2, t.z).setRotation(qY(Math.atan2(-t.u[1], t.u[0]))).setActiveEvents(EV), 'target');
      const o = { kind: 'target', def: t, idx: t.idx, col: c, down: false, downAt: -10, upAt: -10 }; this.special.set(c.handle, o); return o;
    });
    // one-way gate at the top of the shooter lane
    this.gateCol = mk(wallDesc(L.gate.a, L.gate.b, 0.1, 0.8, 0), 'metal');
    this.gateCol.setEnabled(false); this.gateClosed = false;
    // flippers (kinematic)
    this.flippers = L.flippers.map((f) => {
      const body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(f.px, 0, f.pz).setRotation(qY(f.rest)));
      const pts = [];
      for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; for (const y of [f.y0, f.y0 + f.h]) { pts.push(f.r0 * Math.cos(a), y, f.r0 * Math.sin(a)); pts.push(f.len + f.r1 * Math.cos(a), y, f.r1 * Math.sin(a)); } }
      const m = MATS.flipper;
      const col = world.createCollider(R.ColliderDesc.convexHull(new Float32Array(pts)).setFriction(m.f).setRestitution(m.e), body);
      return { def: f, body, col, a: f.rest, w: 0, pressed: false, dir: Math.sign(f.up - f.rest), side: f.side };
    });
    // plunger (kinematic)
    { const p = L.plunger;
      const body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.hy + 0.01, p.zRest + p.hz));
      world.createCollider(R.ColliderDesc.cuboid(p.hx, p.hy, p.hz).setFriction(MATS.plunger.f).setRestitution(MATS.plunger.e), body);
      this.pl = { body, z: p.zRest, pull: 0, charging: false, firing: false, returning: false, v: 0, vmax: 0, acc: 0, power: 0 }; }
    // ball
    { const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(L.laneX, BALL_R, L.plunger.zRest - BALL_R - 0.002)
        .setCcdEnabled(true).setCanSleep(false).setLinearDamping(0.03).setAngularDamping(0.25));
      const col = world.createCollider(R.ColliderDesc.ball(BALL_R).setMass(1).setFriction(0).setRestitution(0)
        .setFrictionCombineRule(R.CoefficientCombineRule.Max).setRestitutionCombineRule(R.CoefficientCombineRule.Max), body);
      this.ball = body; this.ballCol = col; }
    this.bp = { x: L.laneX, y: BALL_R, z: L.plunger.zRest - BALL_R };
    this.bv = { x: 0, y: 0, z: 0 };
    this.speed = 0;
    this.lanes = [false, false, false, false];
    this.roState = L.rollovers.map(() => false);
    this._pending = [];
  }

  free() { try { this.eq.free(); this.world.free(); } catch (e) { /* ignore */ } }

  // ------------------------------------------------------------------ game flow
  newGame() {
    this.score = 0; this.ballNum = 1; this.mult = 1; this.phase = 'serve'; this.inPlay = false; this.gameOver = false;
    this.stats = { bumpers: 0, targets: 0, ramps: 0, banks: 0, lanes: 0, slings: 0, launches: 0, flips: 0, rescues: 0, nudges: 0 };
    this.lanes = [false, false, false, false];
    for (const t of this.targets) this.raiseTarget(t);
    this.serve();
    this.emit({ type: 'newgame' });
  }
  get ballsLeft() { return Math.max(0, this.totalBalls - this.ballNum); }
  serve() {
    const L = this.L, pl = this.pl;
    pl.z = L.plunger.zRest; pl.pull = 0; pl.charging = false; pl.firing = false; pl.returning = false; pl.v = 0;
    pl.body.setTranslation({ x: L.plunger.x, y: L.plunger.hy + 0.01, z: pl.z + L.plunger.hz }, true);
    this.ball.setEnabled(true);
    this.ball.setTranslation({ x: L.laneX, y: BALL_R + 0.001, z: L.plunger.zRest - BALL_R - 0.002 }, true);
    this.ball.setLinvel({ x: 0, y: 0, z: 0 }, true); this.ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.bp.x = L.laneX; this.bp.y = BALL_R; this.bp.z = L.plunger.zRest - BALL_R - 0.002; this.bv.x = this.bv.y = this.bv.z = 0; this.speed = 0;
    this.phase = 'serve'; this.inPlay = false; this.mult = 1; this.rampStage = 0; this.stillT = 0; this.lowT = 0;
    this.gateClosed = false; this.gateCol.setEnabled(false);
    this.serveTime = this.time;
    this.emit({ type: 'serve', ball: this.ballNum });
  }
  emit(e) { e.t = this.time; this.events.push(e); if (this.events.length > 400) this.events.splice(0, 200); }
  award(base, label, x, z, extra) {
    const pts = base * this.mult; this.score += pts;
    this.emit(Object.assign({ type: 'score', label, pts, base, mult: this.mult, x, z, y: this.bp.y }, extra || {}));
  }
  addMult(reason) {
    if (this.mult < MAX_MULT) { this.mult++; this.emit({ type: 'mult', value: this.mult, reason }); }
    else this.emit({ type: 'mult', value: this.mult, reason, maxed: true });
  }
  raiseTarget(t) { t.down = false; t.col.setEnabled(true); t.upAt = this.time; }

  // ------------------------------------------------------------------ inputs
  setFlipper(side, down) {
    const f = this.flippers[side === 'L' || side === 0 ? 0 : 1];
    if (f.pressed !== !!down) { f.pressed = !!down; if (down) this.stats.flips++; this.emit({ type: 'flip', side: f.side, on: !!down }); }
  }
  setPlunger(down) {
    const pl = this.pl, L = this.L;
    if (down && !pl.charging) { pl.charging = true; pl.firing = false; pl.returning = false; this.emit({ type: 'charge' }); }
    else if (!down && pl.charging) {
      pl.charging = false; pl.firing = true; pl.power = Math.max(0.04, pl.pull);
      pl.vmax = PL_VMIN + (PL_VMAX - PL_VMIN) * pl.power; pl.v = 0;
      pl.acc = pl.vmax * pl.vmax / (2 * Math.max(0.04, pl.pull * L.plunger.pull));
      const onPl = this.ballInLane() && this.bp.z > L.plunger.zRest - 1.6;
      if (onPl && !this.gameOver && this.phase !== 'drained') {
        if (this.phase === 'serve') { this.phase = 'play'; this.inPlay = true; }
        this.stats.launches++;
        this.emit({ type: 'launch', power: pl.power });
      }
    }
  }
  ballInLane() { return this.bp.x > this.L.XDR - 0.02 && this.bp.z > 5.9; }
  get ballOnPlunger() { return this.ballInLane() && this.bp.z > this.L.plunger.zRest - 1.2 && this.speed < 3; }

  // ------------------------------------------------------------------ simulation step
  step() {
    const L = this.L, dt = DT, ball = this.ball;
    // flippers
    for (const f of this.flippers) {
      const target = f.pressed ? f.def.up : f.def.rest, sp = f.pressed ? W_UP : W_DOWN;
      const diff = target - f.a, maxd = sp * dt;
      if (Math.abs(diff) <= maxd) { f.w = diff / dt; f.a = target; } else { f.a += Math.sign(diff) * maxd; f.w = Math.sign(diff) * sp; }
      f.body.setNextKinematicRotation(qY(f.a));
    }
    // plunger
    { const pl = this.pl, P = L.plunger;
      if (pl.charging) { pl.z = Math.min(P.zRest + P.pull, pl.z + (P.pull / PL_CHARGE_T) * dt); }
      else if (pl.firing) { pl.v = Math.min(pl.vmax, pl.v + pl.acc * dt); pl.z -= pl.v * dt; if (pl.z <= P.zRest - PL_OVER) { pl.z = P.zRest - PL_OVER; pl.firing = false; pl.returning = true; } }
      else if (pl.returning) { pl.z += 3 * dt; if (pl.z >= P.zRest) { pl.z = P.zRest; pl.returning = false; } }
      pl.pull = Math.max(0, (pl.z - P.zRest) / P.pull);
      pl.body.setNextKinematicTranslation({ x: P.x, y: P.hy + 0.01, z: pl.z + P.hz }); }
    // one-way gate
    { const g = L.gate, p = this.bp;
      if (p.x > L.XDR - 0.02 && p.z > 6.0) { if (this.gateClosed) { this.gateClosed = false; this.gateCol.setEnabled(false); } }
      else if (!this.gateClosed) { const sd = (p.x - g.a[0]) * g.n[0] + (p.z - g.a[1]) * g.n[1]; if (sd > BALL_R + 0.09) { this.gateClosed = true; this.gateCol.setEnabled(true); } } }
    const pvx = this.bv.x, pvy = this.bv.y, pvz = this.bv.z;
    this.world.step(this.eq);
    this.steps++; this.time = this.steps * dt;
    const pend = this._pending; pend.length = 0;
    const bh = this.ballCol.handle;
    this.eq.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const o = h1 === bh ? h2 : (h2 === bh ? h1 : -1); if (o < 0) return;
      const el = this.special.get(o); if (el) pend.push(el);
    });
    if (!ball.isEnabled()) { this.afterStepNoBall(); return; }
    const p = ball.translation(), v = ball.linvel();
    let dirty = false;
    for (const el of pend) {
      if (el.kind === 'bumper') {
        if (this.time - el.lastHit < 0.04) continue;
        const dx = p.x - el.def.x, dz = p.z - el.def.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
        const vn = v.x * nx + v.z * nz, K = 31 + 5 * this.rand();
        if (vn < K) { v.x += (K - vn) * nx; v.z += (K - vn) * nz; dirty = true; }
        el.lastHit = this.time; el.hits++; this.stats.bumpers++;
        if (this.inPlay) this.award(SCORES.bumper, 'POP BUMPER', el.def.x, el.def.z, { el: 'bumper', idx: el.idx }); else this.emit({ type: 'hit', el: 'bumper', idx: el.idx });
      } else if (el.kind === 'sling') {
        const n = el.def.n, vn0 = pvx * n[0] + pvz * n[1];
        if (vn0 > -3.5 || this.time - el.lastHit < 0.08) continue;
        const vn = v.x * n[0] + v.z * n[1], K = 21 + 4 * this.rand(), tj = (this.rand() - 0.5) * 4;
        if (vn < K) { v.x += (K - vn) * n[0] - n[1] * tj; v.z += (K - vn) * n[1] + n[0] * tj; dirty = true; }
        el.lastHit = this.time; this.stats.slings++;
        if (this.inPlay) this.award(SCORES.sling, 'SLINGSHOT', (el.def.a[0] + el.def.b[0]) / 2, (el.def.a[1] + el.def.b[1]) / 2, { el: 'sling', idx: el.idx });
      } else if (el.kind === 'target') {
        const n = el.def.n, vn0 = pvx * n[0] + pvz * n[1];
        if (el.down || vn0 > -2.5) continue;
        el.down = true; el.downAt = this.time; el.col.setEnabled(false); this.stats.targets++;
        if (this.inPlay) this.award(SCORES.target, 'DROP TARGET', el.def.x, el.def.z, { el: 'target', idx: el.idx });
        if (this.targets.every((t) => t.down)) {
          this.stats.banks++; this.bankResetAt = this.time + 1.2;
          if (this.inPlay) { this.award(SCORES.bank, 'TARGET BANK CLEARED', el.def.x, el.def.z, { el: 'bank', big: true }); this.addMult('bank'); }
        }
      }
    }
    // speed clamp
    let sp = Math.hypot(v.x, v.y, v.z);
    if (sp > MAX_SPEED) { const k = MAX_SPEED / sp; v.x *= k; v.y *= k; v.z *= k; sp = MAX_SPEED; dirty = true; }
    if (dirty) ball.setLinvel(v, true);
    // knock events for sound (large sudden velocity changes)
    { const dvx = v.x - pvx, dvy = v.y - pvy, dvz = v.z - pvz, dv = Math.hypot(dvx, dvy, dvz);
      if (dv > 9 && this.time - (this._lastKnock || 0) > 0.03) { this._lastKnock = this.time; this.emit({ type: 'knock', dv, x: p.x, z: p.z }); } }
    this.bp.x = p.x; this.bp.y = p.y; this.bp.z = p.z; this.bv.x = v.x; this.bv.y = v.y; this.bv.z = v.z; this.speed = sp;
    this.rules(p, v, sp);
  }

  afterStepNoBall() {
    // ball is parked in the trough; handle timers only
    if (this.bankResetAt && this.time >= this.bankResetAt) { this.bankResetAt = 0; for (const t of this.targets) this.raiseTarget(t); this.emit({ type: 'bankreset' }); }
    if (this.phase === 'drained' && this.time >= this.nextAt) {
      if (this.ballNum < this.totalBalls) { this.ballNum++; this.serve(); }
      else { this.phase = 'over'; this.gameOver = true; this.emit({ type: 'gameover', score: this.score }); }
    }
  }

  rules(p, v, sp) {
    const L = this.L, dt = DT;
    if (this.bankResetAt && this.time >= this.bankResetAt) { this.bankResetAt = 0; for (const t of this.targets) this.raiseTarget(t); this.emit({ type: 'bankreset' }); }
    // rollovers
    const ros = L.rollovers;
    for (let i = 0; i < ros.length; i++) {
      const ro = ros[i], inside = p.y < 0.5 && Math.abs(p.x - ro.x) < ro.hx && Math.abs(p.z - ro.z) < ro.hz;
      if (inside && !this.roState[i]) {
        if (ro.kind === 'lane') {
          const was = this.lanes[ro.idx]; this.lanes[ro.idx] = true; this.stats.lanes++;
          if (this.inPlay) this.award(SCORES.lane, 'LANE ' + ro.label, ro.x, ro.z, { el: 'lane', idx: ro.idx, fresh: !was });
          if (this.lanes.every(Boolean)) {
            this.lanes = [false, false, false, false];
            if (this.inPlay) { this.award(SCORES.lanes, 'N-O-V-A LANES COMPLETE', ro.x, ro.z, { el: 'lanes', big: true }); this.addMult('lanes'); }
          }
        } else if (this.inPlay) this.award(ro.kind === 'inlane' ? SCORES.inlane : SCORES.outlane, ro.kind === 'inlane' ? 'INLANE' : 'OUTLANE', ro.x, ro.z, { el: ro.kind, id: ro.id });
      }
      this.roState[i] = inside;
    }
    // ramp
    { const rp = L.ramp;
      if (p.y > 0.5) {
        this.lowT = 0;
        if (this.rampStage === 0 && p.y > rp.H * 0.8 + BALL_R && Math.hypot(p.x - rp.C[0], p.z - rp.C[1]) < rp.rho + rp.w + 0.35) this.rampStage = 1;
        else if (this.rampStage === 1 && p.z > rp.R0[1] + 2.2 && p.x < rp.C[0] + 0.4) {
          this.rampStage = 2; this.stats.ramps++;
          if (this.inPlay) { this.award(SCORES.ramp, 'WARP RAMP', rp.C[0], rp.C[1] + 2.5, { el: 'ramp', big: true }); this.addMult('ramp'); }
        }
      } else { this.lowT += dt; if (this.lowT > 0.15) this.rampStage = 0; }
    }
    // drain
    if (p.z > L.drainZ && p.x < L.XD && this.phase !== 'drained') {
      if (this.phase === 'play') {
        this.phase = 'drained'; this.inPlay = false; this.nextAt = this.time + 1.6;
        this.ball.setLinvel({ x: 0, y: 0, z: 0 }, false); this.ball.setAngvel({ x: 0, y: 0, z: 0 }, false);
        this.ball.setTranslation({ x: Math.max(-4.5, Math.min(4.5, p.x)), y: BALL_R, z: L.Z1 - 0.5 }, false);
        this.ball.setEnabled(false);
        this.bp.x = Math.max(-4.5, Math.min(4.5, p.x)); this.bp.y = BALL_R; this.bp.z = L.Z1 - 0.5; this.bv.x = this.bv.y = this.bv.z = 0; this.speed = 0;
        this.emit({ type: 'drain', ball: this.ballNum, left: this.ballsLeft, score: this.score });
        return;
      } else { this.serve(); return; }
    }
    // safety net: out of bounds / enclosed pockets / stuck ball
    if (!(p.x > L.XL - 0.3 && p.x < L.XR + 0.3 && p.z > -0.6 && p.z < L.Z1 + 0.3 && p.y > -0.3 && p.y < L.glassY + 0.3) || !isFinite(sp)) { this.rescue('bounds'); return; }
    if (this.steps % 40 === 0) {
      if (p.y < 0.6 && inPoly(p.x, p.z, L.ramp.island)) {
        const rp = L.ramp, rx = p.x - rp.E[0], rz = p.z - rp.E[1], s = rx * rp.d[0] + rz * rp.d[1], q = rx * rp.lf[0] + rz * rp.lf[1];
        if (!(s > -1 && s < rp.Lu + 0.3 && Math.abs(q) < 1.0)) { this.pocketT = (this.pocketT || 0) + 40 * dt; if (this.pocketT > 0.4) { this.rescue('pocket'); return; } } else this.pocketT = 0;
      } else this.pocketT = 0;
    }
    if (this.phase === 'play') {
      if (sp < 0.8 && !this.ballInLane()) {
        let held = false;
        for (const f of this.flippers) if (f.pressed && Math.hypot(p.x - f.def.px, p.z - f.def.pz) < f.def.len + 0.9) held = true;
        if (!held) { this.stillT += dt; if (this.stillT > 3.0) { this.stillT = 0; this.stats.nudges++; const a = (this.rand() - 0.5) * 1.6; this.ball.setLinvel({ x: Math.sin(a) * 14, y: 3, z: -Math.cos(a) * 14 }, true); this.emit({ type: 'nudge', x: p.x, z: p.z }); } }
      } else this.stillT = 0;
    }
  }

  rescue(why) {
    this.stats.rescues++;
    const was = this.phase, wasIn = this.inPlay;
    this.emit({ type: 'rescue', why, x: this.bp.x, y: this.bp.y, z: this.bp.z });
    const m = this.mult; this.serve(); this.mult = m;
    if (was === 'play') { /* ball returns to the plunger without penalty */ this.phase = 'serve'; this.inPlay = false; }
  }

  advance(n) { for (let i = 0; i < n; i++) this.step(); }
  drainEvents() { const e = this.events; this.events = []; return e; }
}
