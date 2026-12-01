// Cardiac electro-mechanical simulation (lumped-parameter, time-varying elastance, closed loop).
// Shared by the page and by offline tuning scripts.  Units: mL, mmHg, seconds.

export const RHYTHM = {
  NORMAL: 'normal',
  AF: 'atrial_fibrillation',
  CHB: 'complete_heart_block',
  VF: 'ventricular_fibrillation',
};

export const SUB = ['atrial_systole', 'isovolumic_contraction', 'ejection', 'isovolumic_relaxation', 'rapid_filling', 'diastasis', 'fibrillation'];

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const g = (x, mu, s) => { const d = (x - mu) / s; return Math.exp(-0.5 * d * d); };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export const DEFAULTS = {
  // ventricles (time-varying elastance + exponential passive curve)
  lvEes: 2.5, lvV0: 10, lvA: 1.05, lvB: 0.0195,
  rvEes: 0.62, rvV0: 12, rvA: 0.55, rvB: 0.0165,
  // atria (linear min / max elastance)
  laEmin: 0.21, laEmax: 0.46, laV0: 14,
  raEmin: 0.085, raEmax: 0.21, raV0: 14,
  // systemic circulation
  Csa: 2.0, Rsys: 0.98, Zc: 0.038, Csv: 100, Rvr: 0.06,
  // pulmonary circulation
  Cpa: 5.5, Rpul: 0.085, Zcp: 0.012, Cpv: 11, Rpvr: 0.018,
  // valves (open resistance, inertance)
  Rmv: 0.006, Lmv: 0.0004, Rtv: 0.004, Ltv: 0.00028,
  Rav: 0.004, Lav: 0.0006, Rpv: 0.003, Lpv: 0.00035,
  totalVolume: 1335,       // stressed + chamber volume (mL)
  mapTarget: 94, reflexGain: 0.0065, reflexDown: 1.2, reflexUp: 1.2, mapTau: 0.6, rfMin: 0.5, rfMax: 1.6,   // slow regulation of systemic resistance
  escapeBpm: 36,           // ventricular escape rate in complete heart block
  emd: 0.035,              // electro-mechanical delay (s)
};

// steady-state stroke volume (mL) of this model in normal rhythm at 40, 50, … 180 bpm
const SV_STEADY = [94.8, 87.1, 79.9, 73.6, 67.6, 61.8, 56.9, 53.7, 51.2, 49, 46.7, 44.4, 42.1, 39.8, 37.6];

export class HeartSim {
  constructor(bpm = 50, params = {}) {
    this.P = Object.assign({}, DEFAULTS, params);
    this.dt = 0.001;
    this.N = 4096;            // ring buffer: 4 ms per sample → 16 s of history
    this.sampleDt = 0.004;
    const N = this.N;
    this.buf = {
      t: new Float64Array(N), ecg: new Float32Array(N), plv: new Float32Array(N), pao: new Float32Array(N),
      pla: new Float32Array(N), vlv: new Float32Array(N), prv: new Float32Array(N), ppa: new Float32Array(N), pra: new Float32Array(N),
      ph: new Uint8Array(N), mv: new Uint8Array(N), av: new Uint8Array(N), qav: new Float32Array(N), qmv: new Float32Array(N),
    };
    this.onEvent = null;      // optional callback(type, data)
    this.hardReset(bpm);
  }

  // ------------------------------------------------------------------ setup
  hardReset(bpm = 50) {
    const P = this.P;
    this.rand = mulberry32(20240611);
    this.bpm = clamp(bpm, 40, 180);
    this.rhythm = RHYTHM.NORMAL;
    this.time = 0;
    // volumes
    this.V = { lv: 120, la: 55, rv: 125, ra: 50, sa: 0, sv: 0, pa: 0, pv: 0 };
    const rest = P.totalVolume - (120 + 55 + 125 + 50);
    // distribute remaining volume roughly in proportion to expected pressure * compliance
    const w = { sa: 92 * P.Csa, sv: 7 * P.Csv, pa: 15 * P.Cpa, pv: 9 * P.Cpv };
    const ws = w.sa + w.sv + w.pa + w.pv;
    for (const k of ['sa', 'sv', 'pa', 'pv']) this.V[k] = rest * w[k] / ws;
    this.Q = { mv: 0, av: 0, tv: 0, pv: 0, sys: 0, vr: 0, pul: 0, pvr: 0 };
    this.open = { mv: false, av: false, tv: false, pv: false };
    this.backVol = { av: 0, pv: 0 };
    this.Pr = { lv: 8, la: 8, rv: 3, ra: 3, ao: 90, sa: 90, sv: 7, pa: 15, pv: 9, par: 15 };
    this.ea = 0; this.ev = 0;
    this.aTw = [];            // atrial twitches  {t0,T1,T2,amp}
    this.vTw = [];            // ventricular twitches
    this.contractility = 1;   // global scale (post-shock stunning)
    this.Rf = 1;              // systemic resistance factor (reflex)
    // electrical state
    this.nextSA = 0.25;
    this.pendingV = [];       // conducted ventricular activations {t, kind}
    this.nextAFV = Infinity;
    this.nextEsc = Infinity;
    this.lastA = -10; this.lastV = -10; this.prevV = -11;
    this.aEvents = [];        // recent atrial activations {t, conducted}
    this.vEvents = [];        // recent ventricular activations {t, kind(0 normal,1 escape), qt}
    this.ecgEvents = [];      // templates
    this.shockT = -100; this.vfStart = -100; this.afStart = -100;
    this.vfPh = [0, 1.3, 2.9, 4.2, 0.7]; this.vfF = [4.6, 5.9, 3.7, 7.3, 2.6]; this.vfA = [0.42, 0.33, 0.25, 0.16, 0.2];
    this.afPh = [0, 2.1, 4.0]; this.afF = [6.1, 7.7, 4.9];
    this.fibMech = 0;         // smoothed 0..1 ventricular fibrillation mechanical state
    this.afMech = 0;
    this.ecg = 0;
    this.meanRR = 60 / this.bpm;
    // beat metrics
    this.beat = null;
    this.beats = [];          // completed beats {t, sv, rr, edv, esv, sbp, dbp}
    this.m = { sv: 0, edv: 120, esv: 50, ef: 0, sbp: 0, dbp: 0, map: 0, co: 0, ventRate: this.bpm, atrialRate: this.bpm, fillTime: 0, lastSv: 0 };
    this.beatCount = 0;
    this.vSys = false; this.aSys = false;
    this.phase = 'diastole'; this.sub = 'diastasis';
    this.mapAcc = 90;
    this.valveEvents = [];    // {t, valve:'mv'|'av', open:bool, p, v}
    this.si = 0; this.sampleAcc = 0; this.samples = 0;
    this.lastMvOpenT = 0;
    this._silent = true;
    // settle to the periodic steady state for this rate, then restart the clock
    const settle = Math.max(26, 26 * 60 / this.bpm);
    const n = Math.round(settle / this.dt);
    for (let i = 0; i < n; i++) this._step();
    // align: continue until just before an SA discharge so that the page opens in late diastole
    let guard = 0;
    while (this.nextSA - this.time > 0.3 + 1e-9 || this.nextSA - this.time < 0.3 - 0.0015) { this._step(); if (++guard > 5000) break; }
    this._rebase();
    this._silent = false;
  }

  _rebase() {
    const t0 = this.time;
    this.time = 0;
    this.nextSA -= t0; this.lastA -= t0; this.lastV -= t0; this.prevV -= t0;
    this.nextAFV -= t0; this.nextEsc -= t0; this.shockT = -100; this.vfStart = -100; this.afStart = -100;
    for (const e of this.pendingV) e.t -= t0;
    for (const e of this.aEvents) e.t -= t0;
    for (const e of this.vEvents) e.t -= t0;
    for (const e of this.ecgEvents) e.t -= t0;
    for (const e of this.aTw) e.t0 -= t0;
    for (const e of this.vTw) e.t0 -= t0;
    for (const b of this.beats) b.t -= t0;
    if (this.beat) { this.beat.t0 -= t0; }
    this.lastMvOpenT -= t0;
    if (this.lastBeatT0 !== undefined) this.lastBeatT0 -= t0;
    this.valveEvents = [];
    this.si = 0; this.sampleAcc = 0; this.samples = 0;
    this.beatCount = 0;
  }

  // ------------------------------------------------------------------ controls
  setBpm(b) {
    const nb = clamp(Math.round(b), 40, 180);
    if (nb === this.bpm) return;
    this.bpm = nb;
    // until the next beat has been measured, show the stroke volume expected for the new rate (steady-state table)
    if (this.rhythm === RHYTHM.NORMAL && this.m.sv > 0 && this.time - this.shockT > 6) {
      const x = (nb - 40) / 10, i = Math.min(SV_STEADY.length - 2, Math.floor(x));
      this.m.sv = SV_STEADY[i] + (SV_STEADY[i + 1] - SV_STEADY[i]) * (x - i);
      this.m.co = nb * this.m.sv / 1000;
    }
  }

  setRhythm(r) {
    if (r === this.rhythm) return;
    const t = this.time, prev = this.rhythm;
    this.rhythm = r;
    this.pendingV = [];
    this.nextAFV = Infinity; this.nextEsc = Infinity;
    if (r === RHYTHM.NORMAL) {
      if (prev === RHYTHM.AF || prev === RHYTHM.VF) this.nextSA = t + 0.45;
      this.contractility = Math.max(this.contractility, prev === RHYTHM.VF ? 0.8 : 1);
    } else if (r === RHYTHM.AF) {
      this.nextSA = Infinity; this.afStart = t;
      this.nextAFV = Math.max(t + 0.2, this.lastV + this._afRR());
    } else if (r === RHYTHM.CHB) {
      if (prev === RHYTHM.AF || prev === RHYTHM.VF) this.nextSA = t + 0.4;
      this.nextEsc = Math.max(t + 0.7, this.lastV + 60 / this.P.escapeBpm);
    } else if (r === RHYTHM.VF) {
      this.nextSA = Infinity; this.vfStart = t;
      this.beat = null; this.vSys = false;
      this.m.sv = 0; this.m.co = 0; this.m.ef = 0; this.m.ventRate = 0; this.m.lastSv = 0;
      this.beats = [];
    }
    if (prev === RHYTHM.VF && r !== RHYTHM.VF) { this.beats = []; }
    if (this.onEvent && !this._silent) this.onEvent('rhythm', { rhythm: r, prev });
  }

  // Defibrillation: simultaneous depolarisation of the whole heart, then a pause, then sinus rhythm.
  shock(pause = 1.35) {
    const t = this.time;
    const wasVF = this.rhythm === RHYTHM.VF;
    this.shockT = t;
    this.ecgEvents.push({ type: 'shock', t });
    this.rhythm = RHYTHM.NORMAL;
    this.pendingV = []; this.nextAFV = Infinity; this.nextEsc = Infinity;
    this.aTw = []; this.vTw = [];
    this.nextSA = t + pause;
    this.lastV = t; this.lastA = t;
    if (wasVF) { this.contractility = 0.62; this.beats = []; }
    this.beat = null; this.vSys = false;
    if (this.onEvent) this.onEvent('shock', { wasVF });
  }

  // ------------------------------------------------------------------ timing helpers
  _pr() { return clamp(0.16 - 0.04 * (this.bpm - 70) / 110, 0.12, 0.16); }
  _qt(rr) { return 0.39 * Math.sqrt(clamp(rr, 0.3, 1.6)); }
  _afRR() {
    const mean = 60 / this.bpm;
    // irregularly irregular ventricular response; mean equals the set rate
    const tri = 0.5 * (this.rand() + this.rand());                 // triangular on [0,1]
    const f = 0.55 + 0.9 * tri;
    return Math.max(0.27, mean * f);
  }

  _atrialActivation(conducted) {
    const t = this.time;
    const pr = this._pr(), k = pr / 0.16;
    this.aEvents.push({ t, conducted }); if (this.aEvents.length > 6) this.aEvents.shift();
    this.ecgEvents.push({ type: 'P', t });
    this.aTw.push({ t0: t + 0.042 * k, T1: 0.088 * k, T2: 0.115 * k, amp: 1 }); if (this.aTw.length > 3) this.aTw.shift();
    this.lastA = t;
    if (this.onEvent && !this._silent) this.onEvent('atrial', { t, conducted });
  }

  _ventricularActivation(kind) {
    const t = this.time;
    const rr = t - this.lastV;
    this.prevV = this.lastV; this.lastV = t;
    // running estimate of cycle length used for QT / systolic duration
    const target = this.rhythm === RHYTHM.AF ? 60 / this.bpm : (this.rhythm === RHYTHM.CHB ? 60 / this.P.escapeBpm : 60 / this.bpm);
    this.meanRR = clamp(rr > 3 ? target : 0.5 * target + 0.5 * Math.min(rr, 1.6), 0.3, 1.7);
    const qt = this._qt(this.meanRR) * (kind === 1 ? 1.12 : 1);
    let amp = 1;
    if (this.rhythm === RHYTHM.AF) amp = clamp(0.52 + 0.5 * rr / target, 0.66, 1.06);   // mechanical restitution
    const emd = this.P.emd + (kind === 1 ? 0.035 : 0);
    const tw = { t0: t + emd, T1: 0.77 * qt, T2: 0.37 * qt, amp };
    this.vTw.push(tw); if (this.vTw.length > 3) this.vTw.shift();
    this.vEvents.push({ t, kind, qt, rr }); if (this.vEvents.length > 6) this.vEvents.shift();
    this.ecgEvents.push({ type: kind === 1 ? 'QRSw' : 'QRS', t, qt });
    if (this.ecgEvents.length > 24) this.ecgEvents.shift();
    if (this.rhythm === RHYTHM.CHB) this.nextEsc = t + 60 / this.P.escapeBpm;
    if (this.onEvent && !this._silent) this.onEvent('ventricular', { t, kind });
  }

  _twitch(list, t) {
    let e = 0;
    for (let i = 0; i < list.length; i++) {
      const w = list[i], x = t - w.t0;
      if (x <= 0) continue;
      let s = 0;
      if (x < w.T1) s = 0.5 * (1 - Math.cos(Math.PI * x / w.T1));
      else if (x < w.T1 + w.T2) s = 0.5 * (1 + Math.cos(Math.PI * (x - w.T1) / w.T2));
      s *= w.amp;
      if (s > e) e = s;
    }
    return e;
  }

  // ------------------------------------------------------------------ ECG synthesis (lead-II-like)
  _ecgAt(t) {
    let y = 0;
    const ev = this.ecgEvents;
    for (let i = 0; i < ev.length; i++) {
      const e = ev[i], x = t - e.t;
      if (x < -0.05 || x > 1.2) continue;
      if (e.type === 'P') {
        y += 0.13 * g(x, 0.052, 0.021);
      } else if (e.type === 'QRS') {
        y += -0.09 * g(x, 0.017, 0.0065) + 1.15 * g(x, 0.040, 0.0092) - 0.24 * g(x, 0.062, 0.0085);
        const tp = 0.70 * e.qt;
        y += 0.30 * (x < tp ? g(x, tp, 0.17 * e.qt) : g(x, tp, 0.095 * e.qt));
      } else if (e.type === 'QRSw') {
        y += 0.22 * g(x, 0.030, 0.016) + 0.95 * g(x, 0.075, 0.026) - 0.62 * g(x, 0.140, 0.030);
        const tp = 0.80 * e.qt;
        y += -0.36 * (x < tp ? g(x, tp, 0.19 * e.qt) : g(x, tp, 0.11 * e.qt));
      } else if (e.type === 'shock') {
        if (x >= 0) y += (x < 0.012 ? 4.5 : 0) - 3.2 * g(x, 0.03, 0.012) + 0.9 * Math.exp(-x / 0.11) * (x > 0.04 ? 1 : 0);
      }
    }
    if (this.rhythm === RHYTHM.AF) {
      const a = Math.min(1, (t - this.afStart) / 0.4);
      y += a * (0.055 * Math.sin(this.afPh[0]) + 0.04 * Math.sin(this.afPh[1]) + 0.035 * Math.sin(this.afPh[2]));
    }
    if (this.rhythm === RHYTHM.VF) {
      const age = t - this.vfStart;
      const a = Math.min(1, age / 0.25) * (0.55 + 0.45 * Math.exp(-age / 25));
      let s = 0;
      for (let k = 0; k < 5; k++) s += this.vfA[k] * Math.sin(this.vfPh[k]);
      y += a * s * (0.75 + 0.25 * Math.sin(this.vfPh[4] * 0.37));
    }
    return y;
  }

  // ------------------------------------------------------------------ one 1 ms step
  _step() {
    const P = this.P, dt = this.dt, V = this.V, Q = this.Q, O = this.open, Pr = this.Pr;
    const t = (this.time += dt);
    const R = this.rhythm;

    // ---- electrical events
    if (R === RHYTHM.NORMAL || R === RHYTHM.CHB) {
      if (t >= this.nextSA) {
        const conducted = R === RHYTHM.NORMAL;
        this._atrialActivation(conducted);
        this.nextSA = t + 60 / this.bpm;
        if (conducted) this.pendingV.push({ t: t + this._pr(), kind: 0 });
      }
    }
    if (this.pendingV.length && t >= this.pendingV[0].t) {
      const e = this.pendingV.shift();
      this._ventricularActivation(e.kind);
    }
    if (R === RHYTHM.CHB && t >= this.nextEsc) this._ventricularActivation(1);
    if (R === RHYTHM.AF && t >= this.nextAFV) { this._ventricularActivation(0); this.nextAFV = t + this._afRR(); }

    // chaotic oscillator phases (ECG fibrillation waves)
    if (R === RHYTHM.VF) {
      for (let k = 0; k < 5; k++) {
        this.vfF[k] = clamp(this.vfF[k] + (this.rand() - 0.5) * 0.09, 2.2 + k * 0.4, 8.5);
        this.vfPh[k] += 2 * Math.PI * this.vfF[k] * dt;
      }
    } else if (R === RHYTHM.AF) {
      for (let k = 0; k < 3; k++) {
        this.afF[k] = clamp(this.afF[k] + (this.rand() - 0.5) * 0.06, 4.2, 9);
        this.afPh[k] += 2 * Math.PI * this.afF[k] * dt;
      }
    }
    this.fibMech += ((R === RHYTHM.VF ? 1 : 0) - this.fibMech) * Math.min(1, dt / 0.12);
    this.afMech += ((R === RHYTHM.AF ? 1 : 0) - this.afMech) * Math.min(1, dt / 0.15);
    if (this.contractility < 1) this.contractility = Math.min(1, this.contractility + dt * 0.075);

    // ---- activation (mechanical)
    let ea = this._twitch(this.aTw, t) * (1 - this.afMech);
    let ev = this._twitch(this.vTw, t) * (1 - this.fibMech);
    if (this.fibMech > 0.001) ev += this.fibMech * (0.014 + 0.006 * Math.sin(this.vfPh[0] * 1.3) * Math.sin(this.vfPh[2]));
    if (this.afMech > 0.001) ea += this.afMech * (0.02 + 0.012 * Math.sin(this.afPh[0]));
    this.ea = ea; this.ev = ev;

    // ---- pressures
    const c = this.contractility;
    const xl = V.lv - P.lvV0, xr = V.rv - P.rvV0;
    const plv = ev * c * P.lvEes * xl + (1 - ev) * P.lvA * (Math.exp(P.lvB * xl) - 1);
    const prv = ev * c * P.rvEes * xr + (1 - ev) * P.rvA * (Math.exp(P.rvB * xr) - 1);
    // descent of the AV plane during ventricular systole enlarges the atria (x descent)
    const pla = (P.laEmin + (P.laEmax - P.laEmin) * ea) * (V.la - P.laV0 - 5 * ev);
    const pra = (P.raEmin + (P.raEmax - P.raEmin) * ea) * (V.ra - P.raV0 - 6 * ev);
    const psa = V.sa / P.Csa, psv = V.sv / P.Csv, ppa = V.pa / P.Cpa, ppv = V.pv / P.Cpv;

    // ---- valve flows (semi-implicit)
    // aortic
    if (O.av) {
      Q.av += dt * (plv - psa - (P.Rav + P.Zc) * Q.av) / P.Lav;
      if (Q.av < 0) { this.backVol.av -= Q.av * dt; if (this.backVol.av > 1.1 || Q.av < -70) { Q.av = 0; O.av = false; this._valve('av', false, plv); } }
    } else if (plv > psa) { O.av = true; this.backVol.av = 0; Q.av = 0; this._valve('av', true, plv); }
    // pulmonary
    if (O.pv) {
      Q.pv += dt * (prv - ppa - (P.Rpv + P.Zcp) * Q.pv) / P.Lpv;
      if (Q.pv < 0) { this.backVol.pv -= Q.pv * dt; if (this.backVol.pv > 1.0 || Q.pv < -60) { Q.pv = 0; O.pv = false; } }
    } else if (prv > ppa) { O.pv = true; this.backVol.pv = 0; Q.pv = 0; }
    // mitral
    if (O.mv) {
      Q.mv += dt * (pla - plv - P.Rmv * Q.mv) / P.Lmv;
      // closes when the ventricle contracts (not during the brief pressure overshoot that ends rapid filling)
      if (Q.mv <= 0) { Q.mv = 0; if (pla < plv - 1.2 && (ev > 0.03 || pla < plv - 5)) { O.mv = false; this._valve('mv', false, plv); } }
    } else if (pla > plv) { O.mv = true; Q.mv = 0; this._valve('mv', true, plv); }
    // tricuspid
    if (O.tv) {
      Q.tv += dt * (pra - prv - P.Rtv * Q.tv) / P.Ltv;
      if (Q.tv <= 0) { Q.tv = 0; if (pra < prv - 1.0 && (ev > 0.03 || pra < prv - 5)) O.tv = false; }
    } else if (pra > prv) { O.tv = true; Q.tv = 0; }

    Q.sys = (psa - psv) / (P.Rsys * this.Rf);
    Q.vr = (psv - pra) / P.Rvr;
    Q.pul = (ppa - ppv) / P.Rpul;
    Q.pvr = (ppv - pla) / P.Rpvr;

    // ---- volumes
    V.lv += dt * (Q.mv - Q.av);
    V.la += dt * (Q.pvr - Q.mv);
    V.rv += dt * (Q.tv - Q.pv);
    V.ra += dt * (Q.vr - Q.tv);
    V.sa += dt * (Q.av - Q.sys);
    V.sv += dt * (Q.sys - Q.vr);
    V.pa += dt * (Q.pv - Q.pul);
    V.pv += dt * (Q.pul - Q.pvr);

    Pr.lv = plv; Pr.rv = prv; Pr.la = pla; Pr.ra = pra; Pr.sa = psa; Pr.sv = psv; Pr.pa = ppa; Pr.pv = ppv;
    Pr.ao = psa + P.Zc * Q.av; Pr.par = ppa + P.Zcp * Q.pv;
    this.mapAcc += (Pr.ao - this.mapAcc) * dt / P.mapTau;
    if (R !== RHYTHM.VF && (t - this.shockT > 7 || this.mapAcc > P.mapTarget)) { const er = this.mapAcc - P.mapTarget; this.Rf = clamp(this.Rf - dt * P.reflexGain * (er > 0 ? P.reflexDown : P.reflexUp) * er, P.rfMin, P.rfMax); }

    // ---- beat bookkeeping and phases
    this._phases(t, ev, ea);

    // ---- sampling for charts
    this.sampleAcc += dt;
    if (this.sampleAcc >= this.sampleDt - 1e-9) {
      this.sampleAcc -= this.sampleDt;
      this.ecg = this._ecgAt(t) + (this.rand() - 0.5) * 0.012;
      if (!this._silent) {
        const b = this.buf, i = this.si;
        b.t[i] = t; b.ecg[i] = this.ecg; b.plv[i] = plv; b.pao[i] = Pr.ao; b.pla[i] = pla; b.vlv[i] = V.lv;
        b.prv[i] = prv; b.ppa[i] = Pr.par; b.pra[i] = pra; b.qav[i] = Q.av; b.qmv[i] = Q.mv;
        b.ph[i] = this.subIndex; b.mv[i] = O.mv ? 1 : 0; b.av[i] = O.av ? 1 : 0;
        this.si = (i + 1) % this.N; this.samples++;
      }
    }
  }

  _valve(name, open, p) {
    if (this._silent) return;
    this.valveEvents.push({ t: this.time, valve: name, open, p, v: this.V.lv });
    if (this.valveEvents.length > 80) this.valveEvents.shift();
    if (name === 'mv' && open) this.lastMvOpenT = this.time;
  }

  _phases(t, ev, ea) {
    const R = this.rhythm, O = this.open, m = this.m;
    // start of a ventricular beat (mechanical onset)
    const tw = this.vTw.length ? this.vTw[this.vTw.length - 1] : null;
    if (R !== RHYTHM.VF && tw && !tw.started && t >= tw.t0) {
      tw.started = true;
      if (this.beat && !this.beat.done) this._finishBeat(t);
      this.beat = { t0: t, edv: this.V.lv, minV: this.V.lv, sv: 0, sbp: this.Pr.ao, dbp: this.Pr.ao, opened: false, done: false, end: tw.t0 + tw.T1 + tw.T2, rr: t - (this.lastBeatT0 ?? (t - 60 / this.bpm)) };
      this.lastBeatT0 = t;
      this.vSys = true;
      m.fillTime = Math.max(0, t - this.lastMvOpenT);
    }
    const b = this.beat;
    if (b && !b.done) {
      if (this.Q.av > 0) { b.sv += this.Q.av * this.dt; b.opened = true; }
      if (this.Pr.ao > b.sbp) b.sbp = this.Pr.ao;
      if (!b.opened && this.Pr.ao < b.dbp) b.dbp = this.Pr.ao;
      if (this.V.lv < b.minV) b.minV = this.V.lv;
      if (b.opened && !O.av) this._finishBeat(t);              // aortic valve has closed → end of systole
      else if (!b.opened && t > b.end - 0.4 * (b.end - b.t0) && ev < 0.5) this._finishBeat(t);   // non-ejecting beat
    }
    if (R === RHYTHM.VF) { this.vSys = false; }

    // atrial systole: organised atrial contraction in progress
    this.aSys = R !== RHYTHM.AF && R !== RHYTHM.VF && ea > 0.12;
    let phase, sub;
    if (R === RHYTHM.VF) { phase = 'diastole'; sub = 6; }
    else if (this.vSys) { phase = 'ventricular_systole'; sub = O.av ? 2 : 1; }
    else if (this.aSys) { phase = 'atrial_systole'; sub = 0; }
    else {
      phase = 'diastole';
      if (!O.mv) sub = 3; else sub = this.Q.mv > 110 ? 4 : 5;
    }
    this.phase = phase; this.subIndex = sub; this.sub = SUB[sub];

    // displayed rates / output
    if (R === RHYTHM.VF) { m.ventRate = 0; m.atrialRate = 0; m.sv = 0; m.co = 0; m.ef = 0; }
    else {
      m.ventRate = R === RHYTHM.CHB ? this.P.escapeBpm : this.bpm;
      m.atrialRate = R === RHYTHM.AF ? 0 : this.bpm;
      // if no ventricular beat has occurred for a long time (post-shock pause) there is no output
      m.co = m.ventRate * m.sv / 1000;
    }
  }

  _finishBeat(t) {
    const b = this.beat, m = this.m; if (!b || b.done) return;
    b.done = true; this.vSys = false;
    const sv = b.opened ? Math.max(0, b.sv) : 0;
    const rec = { t, sv, rr: b.rr, edv: b.edv, esv: b.edv - sv, sbp: b.sbp, dbp: b.dbp };
    this.beats.push(rec); if (this.beats.length > 12) this.beats.shift();
    this.beatCount++;
    const n = this.rhythm === RHYTHM.AF ? Math.min(6, this.beats.length) : 1;
    let s = 0; for (let i = 0; i < n; i++) s += this.beats[this.beats.length - 1 - i].sv;
    m.sv = s / n; m.lastSv = sv;
    m.edv = b.edv; m.esv = b.edv - sv; m.ef = b.edv > 1 ? sv / b.edv : 0;
    m.sbp = b.sbp; m.dbp = b.dbp;
    if (this.onEvent && !this._silent) this.onEvent('beat', rec);
  }

  // advance by `seconds` of simulated time
  step(seconds) {
    const n = Math.min(400, Math.max(0, Math.round(seconds / this.dt)));
    for (let i = 0; i < n; i++) this._step();
    return n * this.dt;
  }
}
