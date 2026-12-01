// Dye wind tunnel — application glue: state, simulation link, demo director, render loop.
import { createScene, probeGL, TS } from './scene.js';
import { createSimLink } from './simlink.js';
import { createUI, niceRe } from './ui.js';

const T0 = performance.now();
const BASE_RATE = 640;                       // lattice steps per second at 1x
const NU_AIR = 1.5e-5;                       // m^2/s
// dye colours, needle 0 (floor) .. 11 (ceiling): cool below the model, warm above
const GREEN = [0.25, 0.95, 0.35], AZURE = [0.2, 0.5, 1.0], CYAN = [0.1, 0.85, 0.95], MAGENTA = [1.0, 0.2, 0.55], ORANGE = [1.0, 0.5, 0.1], YELLOW = [1.0, 0.85, 0.2];
const DYE = [GREEN, AZURE, CYAN, GREEN, AZURE, CYAN, MAGENTA, ORANGE, YELLOW, MAGENTA, ORANGE, YELLOW].flat();

const S = { body: 'cylinder', reynolds: 150, aoa: 0, view: 'dye', paused: false, speed: 1, forces: true };
let frameCount = 0, stats = null, surface = null, lastUi = 0, changedAt = 0, changePending = true, polarRe = 0, modelFrac = 0, reEff = 150;
let demo = null;
window.__SCENE_STATE__ = { frame: 0, t: 0, flow: { reynolds: S.reynolds, body: S.body, aoaDeg: S.aoa, strouhal: 0, cl: 0, cd: 0 } };
// keep the state probe alive while the solver and the scene are being set up
let booted = false;
(function preTick(now) {
  if (booted) return;
  frameCount++;
  window.__SCENE_STATE__ = { frame: frameCount, t: (performance.now() - T0) / 1000, flow: { reynolds: S.reynolds, body: S.body, aoaDeg: S.aoa, strouhal: 0, cl: 0, cd: 0 }, view: S.view, loading: true };
  requestAnimationFrame(preTick);
})();

const canvas = document.getElementById('scene');
const params = new URLSearchParams(location.search);

(async function boot() {
  const glInfo = probeGL(canvas);
  const wpx = window.innerWidth * (glInfo.software ? 1 : Math.min(2, window.devicePixelRatio || 1));
  const dyeScale = glInfo.software ? (wpx > 1500 ? 3 : 2.5) : (wpx > 2400 ? 4 : wpx > 1500 ? 3.5 : 3);
  const link = await createSimLink({ body: S.body, reynolds: S.reynolds, aoa: S.aoa, rate: BASE_RATE * S.speed, colors: DYE }, { ny: 96, dyeScale, forceMain: params.get('sim') === 'main', backend: params.get('backend') || undefined });
  const info = link.info;
  const scene = createScene(canvas, info, DYE, glInfo);
  const ui = createUI({ user: userSet, restart: () => { stopDemo(); restart(); }, demo: on => on ? startDemo() : stopDemo('You have the tunnel — change the model, Reynolds number, angle of attack or view.'), camera: v => { scene.setView(v); ui.setCam(v); } }, info);
  const screen = document.createElement('canvas'); screen.width = 320; screen.height = 200; screen.style.cssText = 'position:fixed;left:-999px;top:0;width:320px;height:200px';
  document.body.appendChild(screen); scene.setScreenCanvas(screen);

  // Start-up resolution: full device resolution on a GPU, a pixel budget on a software rasteriser.
  const startRatio = (w, h) => scene.software ? Math.max(0.5, Math.min(1, Math.sqrt(400000 / (w * h)))) : Math.min(2, window.devicePixelRatio || 1);
  let sized = false;
  function layout() { const r = ui.layout(); if (!sized) { sized = true; scene.setPixelRatio(startRatio(r.w, r.h)); } scene.resize(r.w, r.h); }
  window.addEventListener('resize', layout); layout();
  // no point in advancing the experiment while nobody can see it
  document.addEventListener('visibilitychange', () => link.set({ paused: document.hidden || S.paused }));
  scene.loadState.onProgress = ls => ui.loading(ls.done < ls.total ? `Loading laboratory… ${ls.done}/${ls.total}` : '');
  ui.loading(scene.loadState.done < scene.loadState.total ? 'Loading laboratory…' : '');
  setTimeout(() => ui.loading(''), 9000);

  // ------------------------------------------------------------ state changes
  function apply(ch) {
    const msg = {};
    if (ch.body !== undefined && ch.body !== S.body) { S.body = ch.body; msg.body = S.body; changePending = true; ui.polar.clear(); }
    if (ch.reynolds !== undefined && ch.reynolds !== S.reynolds) { S.reynolds = Math.min(10000, Math.max(10, +ch.reynolds || 10)); msg.reynolds = S.reynolds; changePending = true; }
    if (ch.aoa !== undefined && ch.aoa !== S.aoa) { S.aoa = Math.min(20, Math.max(-5, +ch.aoa || 0)); msg.aoa = S.aoa; changePending = true; }
    if (ch.speed !== undefined) { S.speed = ch.speed; msg.rate = BASE_RATE * S.speed; }
    if (ch.paused !== undefined) { S.paused = ch.paused === 'toggle' ? !S.paused : !!ch.paused; msg.paused = S.paused; }
    if (ch.forces !== undefined) { S.forces = ch.forces === 'toggle' ? !S.forces : !!ch.forces; scene.setForcesVisible(S.forces); }
    if (ch.view !== undefined && ch.view !== S.view) { S.view = ch.view; scene.setMode(S.view); ui.setLegend(S.view, DYE); }
    if (Object.keys(msg).length) link.set(msg);
    if (Math.abs(S.reynolds - polarRe) > 0.08 * polarRe) { ui.polar.clear(); polarRe = S.reynolds; }
    ui.sync(S);
  }
  function userSet(ch) {
    if (demo && (ch.body !== undefined || ch.reynolds !== undefined || ch.aoa !== undefined || ch.view !== undefined || ch.speed !== undefined)) stopDemo();
    apply(ch);
  }
  function restart() { link.restart(); changePending = true; ui.pushHistory([], true); stats = null; }

  // ------------------------------------------------------------ frames from the solver
  let pending = null;
  link.onFrame = f => { if (pending) { if (pending.dye) link.spare.dye = pending.dye; if (pending.fields) link.spare.fields = pending.fields; } pending = f; };
  function consume(f) {
    stats = f.stats; surface = f.surface;
    const kf = stats.steps < 400 ? 1 : 0.06; modelFrac += (stats.sgsFraction - modelFrac) * kf; reEff += (stats.reEff - reEff) * kf;
    if (f.dye) { scene.updateDye(f.dye); link.spare.dye = f.dye; }
    if (f.fields) { scene.updateFields(f.fields); link.spare.fields = f.fields; }
    if (f.outline) scene.updateBody(f.outline);
    scene.updateSurface(f.surface.cp);
    scene.setForces(stats.cl, stats.cd);
    scene.setTurntable(stats.body === 'airfoil' ? stats.aoaDeg : 0);
    ui.pushHistory(f.hist, f.histReset);
    if (changePending) { changedAt = stats.steps; changePending = false; }
    if (stats.steps < changedAt) changedAt = 0;
    record();
  }
  // settled operating points for the regime maps
  function record() {
    const st = stats, since = st.steps - changedAt;
    if (st.body !== S.body || Math.abs(st.reynolds - S.reynolds) > 0.5 || st.geomAge < 600) return;
    if (S.body === 'cylinder') {
      if (st.shedding && since > 6 * st.periodSteps + 1500) ui.stPts.set(S.reynolds, st.strouhal);
      else if (!st.shedding && since > 5000) ui.stPts.set(S.reynolds, 0);
    } else if (since > Math.max(1000, 1.5 * st.periodSteps) && Math.abs(st.aoaDeg - S.aoa) < 0.01) {
      ui.polar.set(Math.round(S.aoa * 2) / 2, { cl: st.clMean, cd: st.cdMean });
    }
  }

  // ------------------------------------------------------------ derived read-outs
  function derived(st) {
    const lrefM = st.body === 'cylinder' ? TS.H / 6 : TS.H * info.geom.chord / info.NY;
    const uInf = S.reynolds * NU_AIR / lrefM, hM = st.frontal / info.NY * TS.H;
    const fHz = st.strouhal * uInf / hM;
    let regime;
    const Re = S.reynolds;
    if (st.body === 'cylinder') {
      if (!st.shedding) regime = Re < 47 ? 'steady wake, twin recirculation eddies' : 'wake unstable — shedding starting';
      else if (Re < 48) regime = 'oscillation dying out';
      else if (Re < 190) regime = 'laminar von Kármán vortex street';
      else if (Re < 1000) regime = 'vortex street (3-D in reality, 2-D here)';
      else regime = 'vortex street — sub-grid model active';
    } else {
      const sep = st.aoaDeg >= 0 ? surface.sepUpper : surface.sepLower;
      if (sep > 0.93) regime = st.shedding ? 'attached flow, unsteady wake' : 'attached flow, steady lift';
      else if (sep > 0.55) regime = `trailing-edge separation at x/c ≈ ${sep.toFixed(2)}`;
      else regime = st.shedding ? `stalled: separated from x/c ≈ ${sep.toFixed(2)}, shedding` : `separated from x/c ≈ ${sep.toFixed(2)}`;
    }
    return { uInf, fHz, regime, hM };
  }
  function limitsHTML(st) {
    const bl = st.lref / Math.sqrt(S.reynolds), ReTxt = Math.round(S.reynolds).toLocaleString('en-US').replace(/,/g, ' ');
    const p1 = `2-D lattice-Boltzmann, ${info.NXV}×${info.NY} cells, model ${st.lref.toFixed(0)} cells long; frictionless walls, blockage <b>${(100 * st.frontal / info.NY).toFixed(0)} %</b>.`;
    let p2;
    if (modelFrac < 0.05 || st.steps < 500) p2 = `<p>Re = ${ReTxt}: boundary layer ≈ <b>${bl.toFixed(1)}</b> cells — resolved directly, no turbulence model active.</p>`;
    else p2 = `<p class="hot">Re = ${ReTxt} is beyond the grid (boundary layer ≈ ${bl.toFixed(2)} cell). A sub-grid model supplies <b>${(100 * modelFrac).toFixed(0)} %</b> of the dissipation: the flow behaves like <b>Re ≈ ${Math.round(reEff / 10) * 10}</b>.</p>`;
    const p3 = st.body === 'airfoil' ? 'No 3-D turbulence: stall is gradual, lift is not lost abruptly.' : 'No 3-D turbulence or drag crisis; lift swings over-predicted above Re ≈ 200.';
    return `<p>${p1}</p>${p2}<p>${p3}</p>`;
  }

  // ------------------------------------------------------------ opening demonstration
  const steps = () => stats ? stats.steps : 0;
  const PH = [
    { n: 'DEMO 1/6', text: 'Cylinder at Re = 150: the dye streams roll up into an alternating von Kármán vortex street.',
      enter() { apply({ body: 'cylinder', reynolds: 150, aoa: 0, view: 'dye', paused: false }); restart(); },
      done: e => (e.steps > 4700 && stats.strouhal > 0.17 && stats.strouhal < 0.25) || e.steps > 7600 || e.wall > 34, span: 4700 },
    { n: 'DEMO 2/6', text: 'Signed vorticity: clockwise (blue) and counter-clockwise (red) vortices leave alternately. Measured St ≈ 0.20.',
      enter() { apply({ view: 'vorticity' }); cam('side'); }, done: e => e.steps > 2300 || e.wall > 9, span: 2300 },
    { n: 'DEMO 3/6', text: 'Slow the tunnel to Re = 25: viscosity wins, shedding dies out and the wake becomes steady.',
      enter() { apply({ view: 'dye' }); cam('section'); this.r0 = S.reynolds; },
      tick(e) { if (e.steps < 620) apply({ reynolds: niceRe(this.r0 * Math.pow(25 / this.r0, Math.min(1, e.steps / 600))) }); else if (S.reynolds !== 25) apply({ reynolds: 25 }); },
      done: e => e.steps > 5200 || e.wall > 16, span: 5200 },
    { n: 'DEMO 4/6', text: 'Speed up to Re = 2 000: the wake destabilises again. Pressure view — suction (blue) in every vortex core.',
      enter() { this.r0 = S.reynolds; },
      tick(e) { if (e.steps < 620) apply({ reynolds: niceRe(this.r0 * Math.pow(2000 / this.r0, Math.min(1, e.steps / 600))) }); else if (S.reynolds !== 2000) apply({ reynolds: 2000 }); if (e.steps > 3300 && S.view !== 'pressure') apply({ view: 'pressure' }); },
      done: e => e.steps > 6600 || e.wall > 20, span: 6600 },
    { n: 'DEMO 5/6', text: 'NACA 0012 airfoil, Re = 1 000. Raising the angle of attack: lift grows while the flow stays attached…',
      enter() { apply({ body: 'airfoil', reynolds: 1000, aoa: 2, view: 'dye' }); restart(); this.k = 0; },
      tick(e) { const k = Math.floor(Math.max(0, e.steps - 2600) / 1500); if (k !== this.k && k <= 4) { this.k = k; apply({ aoa: 2 + 2 * k }); } },
      done: e => e.steps > 2600 + 5 * 1500 || e.wall > 30, span: 2600 + 5 * 1500 },
    { n: 'DEMO 6/6', text: 'Approaching stall: separation spreads over the suction side, the wake sheds vortices, lift and drag fluctuate.',
      enter() { this.k = 0; apply({ aoa: 12 }); },
      tick(e) { const k = Math.min(3, Math.floor(e.steps / 1700)); if (k !== this.k) { this.k = k; apply({ aoa: 12 + 2 * k }); } if (e.steps > 7600 && S.view !== 'vorticity') apply({ view: 'vorticity' }); },
      done: e => e.steps > 10200 || e.wall > 34, span: 10200 }
  ];
  function cam(v) { if (scene.userMoved) return; scene.setView(v); ui.setCam(v); }
  function enterPhase(i) {
    demo.i = i; demo.t0 = performance.now(); demo.s0 = null; demo.wait = 2;
    PH[i].enter();
  }
  let note = null;
  function startDemo() { scene.setView('section'); ui.setCam('section'); note = null; demo = { i: 0 }; enterPhase(0); }
  function stopDemo(msg) { if (!demo && !msg) return; demo = null; note = msg ? { text: msg, until: performance.now() + 7000 } : null; if (!msg) ui.caption('', '', 0, false); }
  function tickDemo() {
    if (!demo || !stats) return;
    const ph = PH[demo.i];
    if (demo.wait > 0) { demo.wait--; return; }                 // let the restart reach the solver
    if (demo.s0 === null || stats.steps < demo.s0) demo.s0 = stats.steps;
    const e = { steps: stats.steps - demo.s0, wall: (performance.now() - demo.t0) / 1000 };
    ph.tick && ph.tick(e);
    ui.caption(ph.n, ph.text, e.steps / ph.span, true);
    if (ph.done(e)) { if (demo.i + 1 < PH.length) enterPhase(demo.i + 1); else stopDemo('Your turn — change the model, Reynolds number, angle of attack or view. ▶ Demo replays this tour.'); }
  }

  // ------------------------------------------------------------ main loop
  apply({}); scene.setMode(S.view); ui.setLegend(S.view, DYE);
  if (params.get('demo') !== '0') startDemo();
  let last = performance.now(), fps = 30, fpsN = 0, fpsT = performance.now(), qualT = 0, lastReq = 0, slow = 0, fast = 0;
  function frame(now) {
    booted = true;
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    fpsN++;
    const wall = performance.now();
    if (wall - fpsT >= 1000) { fps = fpsN * 1000 / (wall - fpsT); fpsN = 0; fpsT = wall; qualT++; }
    link.tick(9);
    if (pending) { const f = pending; pending = null; consume(f); }
    tickDemo();
    scene.setFan(S.paused ? 0 : 2.5 + 4.5 * Math.log10(S.reynolds / 10));
    scene.render(dt);
    if (!S.paused || now - lastReq > 400) { link.request({ dye: S.view === 'dye', fields: S.view !== 'dye' }); lastReq = now; }
    if (stats && now - lastUi > 110) {
      lastUi = now;
      ui.readouts(stats, derived(stats)); ui.limits(limitsHTML(stats));
      ui.drawTrace(document.getElementById('plotTrace'), stats, false);
      ui.drawMap(document.getElementById('plotMap'), S, stats, surface);
      ui.drawTrace(screen, stats, true);
      if (note) { if (now > note.until) { note = null; ui.caption('', '', 0, false); } else ui.caption('', note.text, 0, true); }
    }
    // adaptive resolution keeps the page responsive on software renderers
    if (qualT >= 2) {
      qualT = 0; const pr = scene.pixelRatio, maxPr = Math.min(2, window.devicePixelRatio || 1), minPr = scene.software ? 0.45 : 0.6;
      if (wall - T0 > 7000) {                       // ignore the start-up transient (asset decoding, shader compilation)
        if (fps < 16) { slow++; fast = 0; } else if (fps > 34) { fast++; slow = 0; } else { slow = 0; fast = 0; }
        if (slow >= 2 && pr > minPr + 0.01) { scene.setPixelRatio(Math.max(minPr, pr - (fps < 10 ? 0.25 : 0.15))); slow = 0; }
        else if (fast >= 2 && pr < maxPr) { scene.setPixelRatio(Math.min(maxPr, pr + 0.15)); fast = 0; }
      }
    }
    frameCount++;
    const st = stats;
    window.__SCENE_STATE__ = {
      frame: frameCount, t: (now - T0) / 1000,
      flow: { reynolds: S.reynolds, body: S.body, aoaDeg: S.aoa, strouhal: st ? st.strouhal : 0, cl: st ? st.cl : 0, cd: st ? st.cd : 0 },
      view: S.view, paused: S.paused, demo: demo ? PH[demo.i].n : null, camera: scene.viewName,
      sim: st ? { steps: st.steps, stepsPerSecond: st.simRate, backend: st.backend, mode: link.mode, aoaActualDeg: st.aoaDeg, clMean: st.clMean, cdMean: st.cdMean, clAmplitude: st.clAmp,
        shedding: st.shedding, sheddingPeriodSteps: st.periodSteps, modelDissipationFraction: modelFrac, effectiveReynolds: reEff, resets: st.resets } : null,
      render: { fps, pixelRatio: scene.pixelRatio }
    };
  }
  requestAnimationFrame(frame);

  // small scripting surface for inspection
  window.__WIND_TUNNEL__ = { set: userSet, restart: () => { stopDemo(); restart(); }, startDemo, stopDemo: () => stopDemo(), view: v => { scene.setView(v); ui.setCam(v); }, state: S, scene, link };
})().catch(err => {
  console.error(err);
  const el = document.getElementById('loading'); if (el) { el.textContent = 'The tunnel could not start: ' + (err && err.message || err); el.classList.remove('hidden'); }
  // the pre-boot ticker keeps the state probe alive
});
