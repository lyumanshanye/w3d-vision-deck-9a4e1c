// ============================================================================
// model.js — simplified structural dynamics for the "Earthquake City Block"
//
// Dependency-free ES module shared by the page and by offline Node tests, so
// the numbers shown in the interface are exactly the numbers simulated.
//
// Units: SI (m, s, kg, N). Ground acceleration stored in m/s^2.
// ============================================================================

export const G = 9.80665;

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// ---------------------------------------------------------------------------
// deterministic PRNG (mulberry32) — identical (M, R) always gives the record
// ---------------------------------------------------------------------------
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFrom(magnitude, distanceKm) {
  const s = Math.round(magnitude * 1000) * 7919 + Math.round(distanceKm * 10) * 104729;
  return (s ^ 0x9e3779b9) >>> 0;
}

// ---------------------------------------------------------------------------
// Ground motion
//
// Simplified stochastic point-source model:
//   * omega-square style source spectrum, magnitude-dependent corner frequency
//   * anelastic path attenuation exp(-pi f R / (Q v)) — distance removes high
//     frequencies, so short stiff buildings feel distant quakes differently
//   * duration grows with magnitude and distance
//   * smooth build-up / plateau / decay envelope, zero mean
//   * scaled to a simple attenuation-relation PGA
// ---------------------------------------------------------------------------
export function groundMotionPGA(magnitude, distanceKm) {
  const R = Math.max(1, distanceKm);
  const pga = 0.32 * Math.exp(0.62 * (magnitude - 6.5)) * Math.pow((R + 12) / 35, -1.25);
  return clamp(pga, 0.004, 1.15); // in g
}

export function groundMotionDuration(magnitude, distanceKm) {
  return Math.min(90, 6 + 17 * (magnitude - 5.5) + distanceKm / 8);
}

export function generateGroundMotion(magnitude, distanceKm) {
  const dt = 0.01;
  const duration = groundMotionDuration(magnitude, distanceKm);
  const n = Math.round(duration / dt) + 1;
  const R = Math.max(1, distanceKm);

  const rng = mulberry32(seedFrom(magnitude, distanceKm));

  const fc = 1.25 * Math.pow(10, -0.45 * (magnitude - 6)); // source corner (Hz)
  const fmax = 9.0;      // site / anelastic high-cut (Hz)
  const Qv = 620;        // Q * wave speed (km/s)

  const K = 180;
  const f0 = 0.12, f1 = 26.0;
  const ratio = Math.pow(f1 / f0, 1 / (K - 1));

  const freq = new Float64Array(K);
  const amp = new Float64Array(K);
  const phase = new Float64Array(K);
  let f = f0;
  for (let k = 0; k < K; k++) {
    freq[k] = f;
    const src = (f * f) / (f * f + fc * fc);
    const site = 1 / Math.sqrt(1 + Math.pow(f / fmax, 2));
    const path = Math.exp((-Math.PI * f * R) / Qv);
    amp[k] = src * site * path;
    phase[k] = rng() * Math.PI * 2;
    f *= ratio;
  }

  let norm = 0;
  for (let k = 0; k < K; k++) norm += amp[k] * amp[k];
  norm = Math.sqrt(norm) || 1;

  const tr = 0.16 * duration;
  const tp = 0.42 * duration;

  const env = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    env[i] = t < tr ? (t / tr) * (t / tr)
      : t < tr + tp ? 1
        : Math.exp(-(t - tr - tp) / (0.16 * duration));
  }

  const acc = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i * dt;
    let s = 0;
    for (let k = 0; k < K; k++) s += amp[k] * Math.sin(2 * Math.PI * freq[k] * t + phase[k]);
    acc[i] = (env[i] * s) / norm;
  }

  let mean = 0;
  for (let i = 0; i < n; i++) mean += acc[i];
  mean /= n;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    acc[i] -= mean * env[i];
    peak = Math.max(peak, Math.abs(acc[i]));
  }

  const pgaG = groundMotionPGA(magnitude, distanceKm);
  const scale = (pgaG * G) / (peak || 1);
  for (let i = 0; i < n; i++) acc[i] *= scale;

  return {
    magnitude, distanceKm, dt, duration, acc, env,
    pgaG, pgaSI: pgaG * G, cornerHz: fc,
    seed: seedFrom(magnitude, distanceKm),
  };
}

// ground acceleration at time t (linear interpolation), 0 outside the record
export function accelAt(record, t) {
  const { acc, dt } = record;
  if (!Number.isFinite(t)) return 0;
  const x = t / dt;
  if (!(x > 0)) return 0;
  if (x >= acc.length - 1) return 0;
  const i = Math.floor(x);
  const w = x - i;
  return acc[i] * (1 - w) + acc[i + 1] * w;
}

// ---------------------------------------------------------------------------
// Buildings — lumped-mass shear building: one horizontal DOF per story.
// Story stiffness is scaled so the first mode matches the target period.
// ---------------------------------------------------------------------------
export const BUILDING_DEFS = [
  {
    name: 'Brick Walk-up', tag: 'Unreinforced masonry', stories: 3, storyH: 3.2,
    footprint: [26, 20], periodTarget: 0.26, zeta: 0.045,
    strength: 0.0028, ui: '#c98b5e',
  },
  {
    name: 'Riverside Clinic', tag: 'RC frame, 1980s', stories: 5, storyH: 3.6,
    footprint: [30, 24], periodTarget: 0.52, zeta: 0.035,
    strength: 0.0042, ui: '#8fb8c8',
  },
  {
    name: 'Vista Court', tag: 'Soft ground story', stories: 8, storyH: 3.4,
    footprint: [28, 22], periodTarget: 1.05, zeta: 0.030,
    strength: 0.0075, weakStory: true, weakStiffness: 0.55,
    weakYield: 0.010, weakCollapse: 0.022,
    ui: '#e0a458',
  },
  {
    name: 'Marisol Hotel', tag: 'RC shear walls', stories: 13, storyH: 3.3,
    footprint: [34, 26], periodTarget: 1.55, zeta: 0.028,
    strength: 0.0095, ui: '#b9c6a8',
  },
  {
    name: 'Civic Offices', tag: 'Dual frame-core', stories: 22, storyH: 3.7,
    footprint: [38, 30], periodTarget: 2.35, zeta: 0.024,
    strength: 0.0115, ui: '#c8b7d6',
  },
  {
    name: 'Harbor Tower', tag: 'Steel moment frame', stories: 34, storyH: 3.8,
    footprint: [36, 32], periodTarget: 3.35, zeta: 0.020,
    strength: 0.0135, ui: '#9db6d8',
  },
  {
    name: 'Apex Tower', tag: 'Steel core + TMD', stories: 60, storyH: 3.85,
    footprint: [42, 36], periodTarget: 5.15, zeta: 0.012,
    strength: 0.0155, hasDamper: true, zeta: 0.012, ui: '#7fd3c9',
  },
];

// ---------------------------------------------------------------------------
// Tri-diagonal (Thomas) solver
// ---------------------------------------------------------------------------
function solveTri(a, b, c, d) {
  const n = d.length;
  const cp = new Float64Array(n);
  const dp = new Float64Array(n);
  const m0 = b[0] || 1e-12;
  cp[0] = c[0] / m0;
  dp[0] = d[0] / m0;
  for (let i = 1; i < n; i++) {
    const m = b[i] - a[i] * cp[i - 1];
    const mm = Math.abs(m) < 1e-12 ? 1e-12 : m;
    cp[i] = c[i] / mm;
    dp[i] = (d[i] - a[i] * dp[i - 1]) / mm;
  }
  const x = new Float64Array(n);
  x[n - 1] = dp[n - 1];
  for (let i = n - 2; i >= 0; i--) x[i] = dp[i] - cp[i] * x[i + 1];
  return x;
}

export class ShearBuilding {
  constructor(def, index) {
    this.def = def;
    this.index = index;
    this.name = def.name;
    this.N = def.stories;
    this.h = def.storyH;
    this.zeta = def.zeta;
    this.hasDamper = !!def.hasDamper;

    const [W, D] = def.footprint;
    this.W = W; this.D = D;
    this.height = this.N * this.h;

    const floorArea = W * D * 0.86;
    this.mStory = floorArea * 1150;
    this.m = new Float64Array(this.N).fill(this.mStory);

    let mtot = 0;
    for (let i = 0; i < this.N; i++) mtot += this.m[i];
    this.massTotal = mtot;

    // uniform-ish story stiffness, scaled so that T1 = target period
    this.k = new Float64Array(this.N).fill(1);
    this.k[0] = def.weakStory ? def.weakStiffness : (this.N > 4 ? 1.6 : 1.2);
    const w1 = this._omega1(this.k);
    const scale = Math.pow((2 * Math.PI / def.periodTarget) / w1, 2);
    for (let i = 0; i < this.N; i++) this.k[i] *= scale;
    this.period = def.periodTarget;

    this.mode1 = this._modeShape(this.k);
    let modalMass = 0, ms = 0;
    for (let i = 0; i < this.N; i++) {
      const phi = this.mode1[i];
      modalMass += this.m[i] * phi * phi;
      ms += this.m[i] * phi;
    }
    this.modalMass = modalMass;
    this.modalParticipation = ms / modalMass;

    // Rayleigh damping calibrated at w1 and a higher reference frequency
    const w1f = (2 * Math.PI) / def.periodTarget;
    const wRef = clamp(2 * Math.PI / 0.35, w1f * 1.5, w1f * 12);
    this.rayA = (2 * def.zeta * w1f * wRef) / (w1f + wRef);
    this.rayB = (2 * def.zeta) / (w1f + wRef);

    // elastic drift limit used for the damage indicator
    this.yieldDrift = def.strength;
    if (def.weakStory) {
      this.weakYield = def.weakYield;
      this.weakCollapse = def.weakCollapse;
    }

    // --- tuned mass damper (tallest building only) -------------------------
    if (this.hasDamper) {
      const mu = 0.030;                        // mass ratio vs. modal mass
      this.tmdMu = mu;
      this.tmdMass = mu * this.modalMass;
      this.tmdOmega = w1f / (1 + mu);          // classical tuning
      this.tmdZeta = Math.sqrt((3 * mu) / (8 * Math.pow(1 + mu, 3)));
      this.tmdK = this.tmdMass * this.tmdOmega * this.tmdOmega;
      this.tmdC = 2 * this.tmdZeta * this.tmdMass * this.tmdOmega;
      this.tmdPeriod = (2 * Math.PI) / this.tmdOmega;
    }

    // scratch buffers reused every step
    const nd = this.N + (this.hasDamper ? 1 : 0);
    this.nd = nd;
    this._fi = new Float64Array(this.N);
    this._Kup = new Float64Array(this.N);
    this._rhs = new Float64Array(nd);
    this._aa = new Float64Array(nd);
    this._bb = new Float64Array(nd);
    this._cc = new Float64Array(nd);

    this.damperEnabled = this.hasDamper;
    this.reset();
  }

  // --- eigen helpers -------------------------------------------------------
  _omega1(k) {
    const n = this.N;
    let x = new Float64Array(n).fill(1);
    for (let it = 0; it < 40; it++) {
      const b = new Float64Array(n);
      for (let i = 0; i < n; i++) b[i] = this.m[i] * x[i];
      x = this._solveK(k, b);
      let nrm = 0;
      for (let i = 0; i < n; i++) nrm += x[i] * x[i];
      nrm = Math.sqrt(nrm) || 1;
      for (let i = 0; i < n; i++) x[i] /= nrm;
    }
    let num = 0, den = 0;
    const Kx = this._applyK(k, x);
    for (let i = 0; i < n; i++) {
      num += x[i] * Kx[i];
      den += this.m[i] * x[i] * x[i];
    }
    return Math.sqrt(Math.max(num, 0) / Math.max(den, 1e-300));
  }

  _applyK(k, x) {
    const n = this.N;
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const rel = x[i] - (i > 0 ? x[i - 1] : 0);
      let f = k[i] * rel;
      if (i < n - 1) f -= k[i + 1] * (x[i + 1] - x[i]);
      out[i] = f;
    }
    return out;
  }

  _solveK(k, b) {
    const n = this.N;
    const a = new Float64Array(n), bb = new Float64Array(n), c = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const kn = i < n - 1 ? k[i + 1] : 0;
      a[i] = i > 0 ? -k[i] : 0;
      bb[i] = k[i] + kn;
      c[i] = -kn;
    }
    return solveTri(a, bb, c, b);
  }

  _modeShape(k) {
    const n = this.N;
    let x = new Float64Array(n).fill(1);
    for (let it = 0; it < 60; it++) {
      const b = new Float64Array(n);
      for (let i = 0; i < n; i++) b[i] = this.m[i] * x[i];
      x = this._solveK(k, b);
      let nrm = 0;
      for (let i = 0; i < n; i++) nrm = Math.max(nrm, Math.abs(x[i]));
      nrm = nrm || 1;
      for (let i = 0; i < n; i++) x[i] /= nrm;
    }
    if (x[0] < 0) for (let i = 0; i < n; i++) x[i] = -x[i];
    return x;
  }

  // effective fundamental period from the current (tangent) stiffness
  effectivePeriod() {
    if (!this.def.weakStory || !this.yielded) return this.period;
    const kt = this.k.slice();
    kt[0] = this._groundStoryTangent(this.u[0]);
    return (2 * Math.PI) / this._omega1(kt);
  }

  // --- state ---------------------------------------------------------------
  reset() {
    this.u = new Float64Array(this.nd);
    this.up = new Float64Array(this.nd);
    this.v = new Float64Array(this.nd);
    this.drift = new Float64Array(this.N);
    this.maxDrift = 0;
    this.peakRoof = 0;
    this.peakDrift = 0;
    this.peakStoryDrift = new Float64Array(this.N);
    this.collapsed = false;
    this.collapsing = false;
    this.collapseT = -1;
    this.collapseTheta = 0;
    this.collapseOmega = 0;
    this.collapseSign = 1;
    this.crush = 0;
    this.impact = false;
    this.yielded = false;
    this.damaged = 0;
    this.tmdStroke = 0;
    this.peakTmd = 0;
    this.blowup = false;
    this.steps = 0;
    if (this.damperEnabled === undefined) this.damperEnabled = this.hasDamper;
  }

  get roofDisp() { return this.u[this.N - 1]; }
  get tmdRel() { return this.hasDamper ? this.u[this.N] - this.u[this.N - 1] : 0; }

  // --- nonlinear ground story (bilinear + P-delta) --------------------------
  _groundStoryForce(rel) {
    const k1 = this.k[0];
    const ay = Math.abs(rel);
    const sy = rel < 0 ? -1 : 1;
    const relY = this.weakYield * this.h;
    if (ay <= relY) return k1 * rel;
    const fy = k1 * relY;
    let f = sy * (fy + 0.05 * k1 * (ay - relY));
    f -= ((this.massTotal * G) / this.h) * 0.16 * rel;   // P-delta
    return f;
  }

  _groundStoryTangent(rel) {
    const k1 = this.k[0];
    const ay = Math.abs(rel);
    const relY = this.weakYield * this.h;
    let kt = ay <= relY ? k1 : 0.05 * k1;
    if (ay > relY) kt -= ((this.massTotal * G) / this.h) * 0.16;
    return Math.max(kt, 0.02 * k1);
  }

  // one explicit central-difference step; ag in m/s^2 applied at the base
  step(ag, dt) {
    if (this.collapsing || this.collapsed) {
      this._advanceCollapse(dt);
      return;
    }
    const n = this.N;
    const nd = this.nd;
    const u = this.u, up = this.up, v = this.v;
    const m = this.m, k = this.k;
    const a0 = this.rayA, a1 = this.rayB;
    const idt = 1 / dt, idt2 = 1 / (dt * dt);

    // elastic K u_{n-1} (Rayleigh damping uses the elastic stiffness operator)
    const Kup = this._applyK(k, up);
    this._Kup.set(Kup);

    // internal restoring force at u_n (nonlinear ground story if present)
    const fi = this._fi;
    for (let i = 0; i < n; i++) {
      const rel = u[i] - (i > 0 ? u[i - 1] : 0);
      let f = (i === 0 && this.def.weakStory) ? this._groundStoryForce(rel) : k[i] * rel;
      if (i < n - 1) f -= k[i + 1] * (u[i + 1] - u[i]);
      fi[i] = f;
    }

    // --- tuned mass damper -----------------------------------------------
    // The damper dashpot is treated exactly like the Rayleigh damping
    // (implicit in the LHS, +C u_{n-1}/(2dt) on the RHS) and the coupling
    // spring is part of f_int at u_n.  "Damper disabled" locks the mass to
    // the roof, so the tower moves as one and only the extra mass remains.
    const useTmd = this.hasDamper && this.damperEnabled;
    const neq = useTmd ? nd : n;
    const mTopEff = (this.hasDamper && !useTmd) ? m[n - 1] + this.tmdMass : m[n - 1];

    if (useTmd) {
      fi[n - 1] += this.tmdK * (u[n - 1] - u[n]);
    }

    const rhs = this._rhs;
    for (let i = 0; i < n; i++) {
      const mi = (i === n - 1) ? mTopEff : m[i];
      let cup = a0 * m[i] * up[i] + a1 * Kup[i];
      if (useTmd && i === n - 1) cup += this.tmdC * (up[n - 1] - up[n]);
      rhs[i] = -mi * ag - fi[i] + mi * (2 * u[i] - up[i]) * idt2 + 0.5 * idt * cup;
    }
    if (useTmd) {
      const i = n;
      const fd = this.tmdK * (u[n] - u[n - 1]);
      const cup = a0 * this.tmdMass * up[i] + this.tmdC * (up[n] - up[n - 1]);
      rhs[i] = -this.tmdMass * ag - fd + this.tmdMass * (2 * u[i] - up[i]) * idt2 + 0.5 * idt * cup;
    }

    // tri-diagonal LHS:  M/dt^2 + C/(2 dt),  C = a0 M + a1 K + TMD dashpot
    const A = this._aa, B = this._bb, C = this._cc;
    A.fill(0); B.fill(0); C.fill(0);
    for (let i = 0; i < n; i++) {
      const mi = (i === n - 1) ? mTopEff : m[i];
      const kn = i < n - 1 ? k[i + 1] : 0;
      let cii = a0 * mi + a1 * (k[i] + kn);
      let cij = 0, cji = 0;
      if (useTmd && i === n - 1) { cii += this.tmdC; cij = -this.tmdC; }
      A[i] = i > 0 ? -a1 * k[i] * 0.5 * idt : 0;
      C[i] = -a1 * kn * 0.5 * idt + cij * 0.5 * idt;
      B[i] = mi * idt2 + 0.5 * idt * cii;
    }
    if (useTmd) {
      const i = n;
      B[i] = this.tmdMass * idt2 + 0.5 * idt * (a0 * this.tmdMass + this.tmdC);
      A[i] = -this.tmdC * 0.5 * idt;
    }

    const un = solveTri(A, B, C, rhs);

    for (let i = 0; i < neq; i++) {
      if (!Number.isFinite(un[i])) { un[i] = up[i]; this.blowup = true; }
      up[i] = u[i];
      u[i] = un[i];
    }
    if (this.hasDamper && !useTmd) {
      // locked damper: follows the roof exactly
      up[nd - 1] = u[nd - 1];
      u[nd - 1] = u[n - 1];
    }
    for (let i = 0; i < nd; i++) v[i] = (u[i] - up[i]) * idt;

    // story drifts
    let maxd = 0;
    for (let i = 0; i < n; i++) {
      const rel = u[i] - (i > 0 ? u[i - 1] : 0);
      const d = Number.isFinite(rel) ? rel / this.h : 0;
      this.drift[i] = d;
      const ad = Math.abs(d);
      if (ad > this.peakStoryDrift[i]) this.peakStoryDrift[i] = ad;
      if (ad > maxd) maxd = ad;
    }
    this.maxDrift = maxd;
    if (maxd > this.peakDrift) this.peakDrift = maxd;
    const roof = Math.abs(u[n - 1]);
    if (roof > this.peakRoof) this.peakRoof = roof;
    if (this.hasDamper) {
      this.tmdStroke = useTmd ? u[n] - u[n - 1] : 0;
      const st = Math.abs(this.tmdStroke);
      if (st > this.peakTmd) this.peakTmd = st;
    }

    // damage / collapse logic for the soft ground story
    if (this.def.weakStory) {
      const d = Math.abs(this.drift[0]);
      if (d > this.weakYield) { this.yielded = true; this.damaged = Math.max(this.damaged, 0.35); }
      if (d > this.weakYield * 1.5) this.damaged = Math.max(this.damaged, 0.7);
      if (d > this.weakCollapse && !this.collapsing) {
        this.collapsing = true;
        this.collapseT = 0;
        this.collapseTheta = 0;
        this.collapseSign = this.drift[0] < 0 ? -1 : 1;
        this.collapseOmega = this.collapseSign * clamp(d / dt * 0.55, 0.05, 1.6);
        this.damaged = 1;
      }
    } else if (maxd > this.yieldDrift) {
      this.yielded = true;
      this.damaged = Math.min(1, Math.max(this.damaged,
        clamp((maxd - this.yieldDrift) / (this.yieldDrift * 2.2), 0, 1)));
    }

    this.steps++;
  }

  // rigid-body overturning of the upper block: triggered by the drift that
  // exceeded capacity, launched with the drift velocity at failure and then
  // driven by gravity — the collapse follows the structural response.
  _advanceCollapse(dt) {
    if (dt > 0) {
      this.collapseT += dt;
      const H = Math.max(6, (this.N - 1) * this.h);
      const thetaMax = this.collapseSign * Math.atan2(H * 0.62, H);
      const g = 9.81;
      const drive = (g / (H * 0.62)) * Math.sin(clamp(this.collapseTheta * 1.6, -1.2, 1.2) + this.collapseSign * 0.05);
      const acc = this.collapseSign * Math.abs(drive) - 2.4 * this.collapseOmega;
      this.collapseOmega += acc * dt;
      this.collapseTheta += this.collapseOmega * dt;

      const over = this.collapseSign > 0
        ? this.collapseTheta > thetaMax
        : this.collapseTheta < thetaMax;
      if (over) {
        this.collapseTheta = thetaMax;
        if (!this.impact) this.impact = true;
        this.collapseOmega *= -0.14;
      }
      this.crush = clamp(Math.abs(this.collapseTheta / thetaMax), 0, 1);
      if (this.crush > 0.86 && Math.abs(this.collapseOmega) < 0.25) this.collapsed = true;
      if (this.collapseT > 6) this.collapsed = true;
    }
  }
}

// ---------------------------------------------------------------------------
// Response spectrum (pseudo-acceleration Sa in g)
// ---------------------------------------------------------------------------
export function responseSpectrum(acc, dt, periods, zeta = 0.05) {
  const out = new Float64Array(periods.length);
  const dtp = Math.min(dt, 0.01);
  for (let p = 0; p < periods.length; p++) {
    const w = (2 * Math.PI) / periods[p];
    const kk = w * w;
    const c = 2 * zeta * w;
    const n = Math.ceil((acc.length * dt) / dtp) + 1;
    let x = 0, v = 0, peak = 0;
    for (let i = 0; i < n; i++) {
      const t = i * dtp;
      const idx = Math.min(acc.length - 1, Math.round(t / dt));
      const a = acc[idx];
      const aa = -a - c * v - kk * x;
      const xn = x + dtp * v + 0.5 * dtp * dtp * aa;
      const an = -a - c * (v + dtp * aa) - kk * xn;
      const vn = v + 0.5 * dtp * (aa + an);
      x = xn; v = vn;
      const ax = Math.abs(x);
      if (ax > peak) peak = ax;
    }
    out[p] = (kk * peak) / G;
  }
  return out;
}
