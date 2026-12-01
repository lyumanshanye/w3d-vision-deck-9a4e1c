// Dye wind tunnel — DOM controls, read-outs and plots.
import { divergingColor, VORT_RANGE, CP_RANGE } from './scene.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const niceRe = re => { re = clamp(re, 10, 10000); return re < 100 ? Math.round(re) : re < 1000 ? Math.round(re / 5) * 5 : Math.round(re / 50) * 50; };
const fmt = (v, d = 2) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);
const cssRGB = c => `rgb(${Math.round(255 * c[0])},${Math.round(255 * c[1])},${Math.round(255 * c[2])})`;

function bindSlider(root, input, toPos, fromPos, onUser, keyStep) {
  const track = root.querySelector('.track'), fill = root.querySelector('.fill'), thumb = root.querySelector('.thumb');
  const paint = () => { const p = clamp(toPos(+input.value), 0, 1); fill.style.width = (p * 100) + '%'; thumb.style.left = (p * 100) + '%'; };
  let drag = false;
  const fromEvent = e => { const r = track.getBoundingClientRect(); input.value = fromPos(clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1)); paint(); onUser(+input.value); };
  input.addEventListener('pointerdown', e => { drag = true; try { input.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } input.focus(); fromEvent(e); e.preventDefault(); });
  input.addEventListener('pointermove', e => { if (drag) fromEvent(e); });
  const end = () => { drag = false; };
  input.addEventListener('pointerup', end); input.addEventListener('pointercancel', end);
  // programmatic / assistive-technology changes arrive as input or change events
  const onEv = () => { if (!drag) { paint(); onUser(+input.value); } };
  input.addEventListener('input', onEv); input.addEventListener('change', onEv);
  input.addEventListener('keydown', e => {
    const dir = (e.key === 'ArrowRight' || e.key === 'ArrowUp') ? 1 : (e.key === 'ArrowLeft' || e.key === 'ArrowDown') ? -1 : 0;
    if (!dir) return;
    e.preventDefault(); input.value = keyStep(+input.value, dir); paint(); onUser(+input.value);
  });
  return { paint };
}

function seg(el, attr, onPick) {
  el.addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.dataset[attr] !== undefined) onPick(b.dataset[attr]); });
  return v => { for (const b of el.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset[attr] === String(v))); };
}

export function createUI(cb, info) {
  const reRange = $('reRange'), aoaRange = $('aoaRange');
  // ---- sliders
  const reTicks = $('reSlider').querySelector('.ticks');
  for (const [v, t] of [[10, '10'], [30, ''], [100, '100'], [300, ''], [1000, '1 000'], [3000, ''], [10000, '10 000']]) { const s = document.createElement('span'); s.textContent = t || '·'; s.style.left = (Math.log10(v / 10) / 3 * 100) + '%'; reTicks.appendChild(s); }
  const aoaTicks = $('aoaSlider').querySelector('.ticks');
  for (const v of [-5, 0, 5, 10, 15, 20]) { const s = document.createElement('span'); s.textContent = v + '°'; s.style.left = ((v + 5) / 25 * 100) + '%'; aoaTicks.appendChild(s); }
  const reS = bindSlider($('reSlider'), reRange, v => Math.log10(clamp(v, 10, 10000) / 10) / 3, p => niceRe(10 * Math.pow(10, 3 * p)),
    v => cb.user({ reynolds: clamp(v, 10, 10000) }), (v, d) => niceRe(clamp(v * Math.pow(10, d * 0.03), 10, 10000) + d * 0.6));
  const aoaS = bindSlider($('aoaSlider'), aoaRange, v => (v + 5) / 25, p => Math.round((-5 + 25 * p) * 2) / 2,
    v => cb.user({ aoa: clamp(v, -5, 20) }), (v, d) => clamp(v + d * 0.5, -5, 20));
  // ---- segmented controls / buttons
  const setBody = seg($('bodySeg'), 'body', v => cb.user({ body: v }));
  const setView = seg($('viewSeg'), 'view', v => cb.user({ view: v }));
  const setSpeed = seg($('speedSeg'), 'rate', v => cb.user({ speed: +v }));
  const setCam = seg($('camSeg'), 'cam', v => cb.camera(v));
  $('btnPause').addEventListener('click', () => cb.user({ paused: 'toggle' }));
  $('btnRestart').addEventListener('click', () => cb.restart());
  $('btnDemo').addEventListener('click', () => cb.demo(true));
  $('btnTake').addEventListener('click', () => cb.demo(false));
  $('btnForces').addEventListener('click', () => cb.user({ forces: 'toggle' }));
  $('btnAbout').addEventListener('click', () => $('about').classList.remove('hidden'));
  $('btnAboutClose').addEventListener('click', () => $('about').classList.add('hidden'));
  $('about').addEventListener('click', e => { if (e.target === $('about')) $('about').classList.add('hidden'); });
  window.addEventListener('keydown', e => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON')) return;
    if (e.key === ' ') { e.preventDefault(); cb.user({ paused: 'toggle' }); }
    else if (e.key === 'r' || e.key === 'R') cb.restart();
    else if (e.key === '1') cb.user({ view: 'dye' }); else if (e.key === '2') cb.user({ view: 'vorticity' }); else if (e.key === '3') cb.user({ view: 'pressure' });
    else if (e.key === 'Escape') $('about').classList.add('hidden');
  });
  $('abGrid').textContent = `${info.NXV} × ${info.NY}`;

  // ---- history ring for the trace plot
  const HN = 1600; const hT = new Float64Array(HN), hCl = new Float32Array(HN), hCd = new Float32Array(HN); let hHead = 0, hCount = 0;
  function pushHistory(arr, reset) {
    if (reset) { hHead = 0; hCount = 0; }
    for (let k = 0; k < arr.length; k += 3) { hT[hHead] = arr[k]; hCl[hHead] = arr[k + 1]; hCd[hHead] = arr[k + 2]; hHead = (hHead + 1) % HN; hCount = Math.min(HN, hCount + 1); }
  }

  // ---- canvases
  function prep(cv) {
    const w = Math.max(10, cv.clientWidth), h = Math.max(10, cv.clientHeight);
    const zoom = cv.isConnected && cv.clientWidth ? (cv.getBoundingClientRect().width / cv.clientWidth) || 1 : 1;     // CSS zoom of the panel
    const dpr = Math.min(3, (window.devicePixelRatio || 1) * zoom);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.font = '9.5px system-ui, sans-serif'; g.lineJoin = 'round';
    return { g, w, h };
  }
  const COL = { grid: 'rgba(150,180,210,0.14)', txt: '#8fa0b0', lift: '#7dff7a', drag: '#ffb347', acc: '#4fd1ff' };
  let yLo = -1, yHi = 2.4;
  const WINDOW = 4800;        // steps shown (30 D/U of the cylinder)
  function drawTrace(cv, st, compact) {
    const { g, w, h } = prep(cv);
    const x0 = compact ? 4 : 26, x1 = w - 4, y0 = 4, y1 = h - (compact ? 4 : 12);
    let lo = -0.6, hi = 1.2;
    const tEnd = hCount ? hT[(hHead - 1 + HN) % HN] : 0, tBeg = tEnd - WINDOW;
    for (let k = 0; k < hCount; k++) { const i = (hHead - 1 - k + HN) % HN; if (hT[i] < tBeg) break; const a = hCl[i], b = hCd[i]; if (a < lo) lo = a; if (a > hi) hi = a; if (b < lo) lo = b; if (b > hi) hi = b; }
    lo = Math.max(lo, -4); hi = Math.min(hi, 8);
    yLo += (lo - 0.15 - yLo) * 0.12; yHi += (hi + 0.55 - yHi) * 0.12;
    const X = t => x0 + (t - tBeg) / WINDOW * (x1 - x0), Y = v => y1 - (v - yLo) / (yHi - yLo) * (y1 - y0);
    g.strokeStyle = COL.grid; g.lineWidth = 1; g.fillStyle = COL.txt; g.textAlign = 'right'; g.textBaseline = 'middle';
    const stepY = (yHi - yLo) > 5 ? 2 : (yHi - yLo) > 2.2 ? 1 : 0.5;
    for (let v = Math.ceil(yLo / stepY) * stepY; v <= yHi; v += stepY) { g.beginPath(); g.moveTo(x0, Y(v)); g.lineTo(x1, Y(v)); g.stroke(); if (!compact) g.fillText(v.toFixed(stepY < 1 ? 1 : 0), x0 - 3, Y(v)); }
    g.strokeStyle = 'rgba(200,220,240,0.35)'; g.beginPath(); g.moveTo(x0, Y(0)); g.lineTo(x1, Y(0)); g.stroke();
    if (!compact) {
      g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      const unit = info.geom.D / info.U0;                 // steps per D/U
      for (let u = Math.ceil(tBeg / unit / 5) * 5; u * unit <= tEnd; u += 5) { if (u < 0) continue; const x = X(u * unit); if (x < x1 - 46) g.fillText(String(u), x, h - 1); g.strokeStyle = COL.grid; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y1); g.stroke(); }
      g.textAlign = 'right'; g.fillText('t·U∞/D', x1, h - 1);
    }
    const line = (arr, col) => {
      g.strokeStyle = col; g.lineWidth = compact ? 2 : 1.6; g.beginPath(); let started = false;
      for (let k = hCount - 1; k >= 0; k--) { const i = (hHead - 1 - k + HN) % HN; if (hT[i] < tBeg) continue; const x = X(hT[i]), y = Y(arr[i]); if (!started) { g.moveTo(x, y); started = true; } else g.lineTo(x, y); }
      g.stroke();
    };
    line(hCd, COL.drag); line(hCl, COL.lift);
    if (st && st.periodSteps > 0 && !compact) {            // one measured shedding period
      const xa = X(tEnd - st.periodSteps), xb = X(tEnd), y = y0 + 6;
      g.strokeStyle = COL.acc; g.lineWidth = 1.2; g.beginPath(); g.moveTo(xa, y - 4); g.lineTo(xa, y + 4); g.moveTo(xb, y - 4); g.lineTo(xb, y + 4); g.moveTo(xa, y); g.lineTo(xb, y); g.stroke();
      g.fillStyle = COL.acc; g.textAlign = 'right'; g.textBaseline = 'top'; g.fillText('T = 1/f', xa - 3, y - 5);
    }
  }

  // regime map: cylinder St(Re) or aerofoil Cl(alpha); surface Cp in the pressure view
  const stPts = new Map(), polar = new Map();
  function drawAxes(g, w, h, xs, ys, xt, yt, xl, yl) {
    const x0 = 24, x1 = w - 5, y0 = 4, y1 = h - 12;
    const X = v => x0 + xs(v) * (x1 - x0), Y = v => y1 - ys(v) * (y1 - y0);
    g.strokeStyle = COL.grid; g.fillStyle = COL.txt; g.lineWidth = 1;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    for (const [v, t] of xt) { g.beginPath(); g.moveTo(X(v), y0); g.lineTo(X(v), y1); g.stroke(); if (t) g.fillText(t, X(v), h - 1); }
    g.textAlign = 'right'; g.textBaseline = 'middle';
    for (const [v, t] of yt) { g.beginPath(); g.moveTo(x0, Y(v)); g.lineTo(x1, Y(v)); g.stroke(); if (t) g.fillText(t, x0 - 3, Y(v)); }
    g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillText(xl, x1, y1 - 3); g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(yl, x0 + 3, y0);
    return { X, Y, x0, x1, y0, y1 };
  }
  function drawMap(cv, S, st, surf) {
    const { g, w, h } = prep(cv);
    if (S.view === 'pressure' && surf) {
      $('mapTitle').textContent = S.body === 'cylinder' ? 'Surface pressure Cp(θ)' : 'Surface pressure −Cp(x/c)';
      const half = surf.cp.length >> 1, cyl = S.body === 'cylinder';
      const a = drawAxes(g, w, h, v => cyl ? v / 180 : v, v => cyl ? (v + 3) / 4.5 : (v + 1.5) / 5.5,
        cyl ? [[0, '0'], [45, ''], [90, '90'], [135, ''], [180, '180°']] : [[0, '0'], [0.25, ''], [0.5, '0.5'], [0.75, ''], [1, '1']],
        cyl ? [[-3, '-3'], [-2, '-2'], [-1, '-1'], [0, '0'], [1, '1']] : [[-1, '-1'], [0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4']], cyl ? 'θ from front' : 'x/c', cyl ? 'Cp' : '−Cp');
      const xOf = k => { const s = k / half; return cyl ? s * 180 : 0.5 * (1 - Math.cos(Math.PI * s)); };
      if (cyl) { g.strokeStyle = 'rgba(200,220,240,0.4)'; g.setLineDash([3, 3]); g.beginPath(); for (let d = 0; d <= 180; d += 4) { const v = Math.max(-3, 1 - 4 * Math.sin(d * Math.PI / 180) ** 2); d ? g.lineTo(a.X(d), a.Y(v)) : g.moveTo(a.X(d), a.Y(v)); } g.stroke(); g.setLineDash([]); }
      const curve = (get, col) => { g.strokeStyle = col; g.lineWidth = 1.6; g.beginPath(); for (let k = 0; k <= half; k++) { const v = get(k) * (cyl ? 1 : -1); const x = a.X(xOf(k)), y = a.Y(clamp(v, cyl ? -3 : -1.5, cyl ? 1.5 : 4)); k ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); };
      curve(k => surf.cp[Math.min(k, half - 1)], '#ff8a65'); curve(k => surf.cp[(surf.cp.length - k) % surf.cp.length], '#64b5f6');
      g.fillStyle = '#ff8a65'; g.textAlign = 'right'; g.textBaseline = 'top'; g.fillText('upper', a.x1 - 2, a.y0 + 1); g.fillStyle = '#64b5f6'; g.fillText('lower', a.x1 - 2, a.y0 + 11);
      if (cyl) { g.fillStyle = COL.txt; g.fillText('- - inviscid', a.x1 - 2, a.y0 + 21); }
      return;
    }
    if (S.body === 'cylinder') {
      $('mapTitle').textContent = 'Strouhal number vs Re';
      const a = drawAxes(g, w, h, v => Math.log10(v / 10) / 3, v => v / 0.3, [[10, '10'], [100, '100'], [1000, '1k'], [10000, '10k']], [[0, '0'], [0.1, '0.1'], [0.2, '0.2'], [0.3, '0.3']], 'Re', 'St');
      g.strokeStyle = 'rgba(200,220,240,0.45)'; g.setLineDash([3, 3]); g.lineWidth = 1.2; g.beginPath();   // free-stream experiments (Roshko / Williamson fit)
      for (let e = Math.log10(48); e <= 4.001; e += 0.05) { const re = Math.pow(10, e), v = re < 1300 ? 0.2 * (1 - 19.5 / re) + 0.012 * Math.exp(-((Math.log10(re) - 2.9) ** 2) / 0.08) : 0.212 - 0.006 * (e - 3.1); e > Math.log10(48) ? g.lineTo(a.X(re), a.Y(v)) : g.moveTo(a.X(re), a.Y(v)); }
      g.stroke(); g.setLineDash([]);
      g.fillStyle = COL.txt; g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.fillText('- - experiments, free stream', a.x1 - 2, a.y1 - 14);
      for (const [re, v] of stPts) { g.fillStyle = 'rgba(79,209,255,0.75)'; g.beginPath(); g.arc(a.X(re), a.Y(v), 2.4, 0, 7); g.fill(); }
      if (st) { g.strokeStyle = '#fff'; g.fillStyle = COL.acc; g.lineWidth = 1.5; g.beginPath(); g.arc(a.X(S.reynolds), a.Y(clamp(st.strouhal, 0, 0.3)), 4, 0, 7); g.fill(); g.stroke(); }
    } else {
      $('mapTitle').textContent = 'Lift & drag vs angle of attack';
      const a = drawAxes(g, w, h, v => (v + 5) / 25, v => (v + 0.5) / 2.5, [[-5, '-5'], [0, '0'], [5, '5'], [10, '10'], [15, '15'], [20, '20°']], [[0, '0'], [0.5, '0.5'], [1, '1'], [1.5, '1.5'], [2, '2']], 'α', 'Cl, Cd');
      g.strokeStyle = 'rgba(200,220,240,0.4)'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(a.X(-4.5), a.Y(-4.5 * 0.1097)); g.lineTo(a.X(18), a.Y(18 * 0.1097)); g.stroke(); g.setLineDash([]);
      g.fillStyle = COL.txt; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText('- - 2πα (inviscid)', a.x0 + 30, a.y0);
      const keys = [...polar.keys()].sort((p, q) => p - q);
      g.strokeStyle = 'rgba(125,255,122,0.5)'; g.lineWidth = 1.2; g.beginPath(); keys.forEach((k, i) => { const p = polar.get(k); i ? g.lineTo(a.X(k), a.Y(p.cl)) : g.moveTo(a.X(k), a.Y(p.cl)); }); g.stroke();
      g.strokeStyle = 'rgba(255,179,71,0.5)'; g.beginPath(); keys.forEach((k, i) => { const p = polar.get(k); i ? g.lineTo(a.X(k), a.Y(p.cd)) : g.moveTo(a.X(k), a.Y(p.cd)); }); g.stroke();
      for (const k of keys) { const p = polar.get(k); g.fillStyle = COL.lift; g.beginPath(); g.arc(a.X(k), a.Y(p.cl), 2.4, 0, 7); g.fill(); g.fillStyle = COL.drag; g.beginPath(); g.arc(a.X(k), a.Y(p.cd), 2, 0, 7); g.fill(); }
      if (st) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.fillStyle = COL.lift; g.beginPath(); g.arc(a.X(st.aoaDeg), a.Y(clamp(st.clMean, -0.5, 2)), 4, 0, 7); g.fill(); g.stroke(); }
    }
  }

  // ---- legend
  const grad = () => { const c = [0, 0, 0], parts = []; for (let i = 0; i <= 20; i++) { const t = -1 + i / 10; divergingColor(Math.sign(t) * Math.pow(Math.abs(t), 0.9), c); parts.push(cssRGB(c) + ' ' + (i * 5) + '%'); } return 'linear-gradient(90deg,' + parts.join(',') + ')'; };
  function setLegend(view, colors) {
    const el = $('legend');
    if (view === 'dye') {
      const seen = [], sw = [];
      for (let k = colors.length / 3 - 1; k >= 0; k--) { const key = colors.slice(3 * k, 3 * k + 3).join(); if (seen.includes(key)) continue; seen.push(key); sw.push(`<span class="sw" style="background:rgb(${colors.slice(3 * k, 3 * k + 3).map(v => Math.round(255 * Math.pow(v, 0.6))).join(',')})"></span>`); }
      el.innerHTML = `<b>Dye streams</b> · 12 needles, 6 dyes<br>${sw.join('')}<br><span style="color:var(--dim)">warm dyes above the model, cool below</span>`;
    } else if (view === 'vorticity') {
      el.innerHTML = `<b>Signed vorticity</b> ω·H/U∞<div class="cbar" style="background:${grad()}"></div><div class="scale"><span>−${VORT_RANGE} ↻</span><span>0</span><span>↺ +${VORT_RANGE}</span></div><span style="color:var(--dim)">blue clockwise · red counter-clockwise</span>`;
    } else {
      el.innerHTML = `<b>Pressure</b> C<sub>p</sub> = (p − p∞)/½ρU∞²<div class="cbar" style="background:${grad()}"></div><div class="scale"><span>−${CP_RANGE} suction</span><span>0</span><span>+${CP_RANGE}</span></div><span style="color:var(--dim)">isobars every 0.25 · needles: suction outward</span>`;
    }
  }

  const api = {
    pushHistory, drawTrace, drawMap, setLegend, stPts, polar,
    sync(S) {
      setBody(S.body); setView(S.view); setSpeed(S.speed);
      if (+reRange.value !== S.reynolds) reRange.value = S.reynolds; reS.paint();
      if (+aoaRange.value !== S.aoa) aoaRange.value = S.aoa; aoaS.paint();
      $('reVal').innerHTML = `Re = ${Math.round(S.reynolds).toLocaleString('en-US').replace(/,/g, ' ')} <small>${S.body === 'cylinder' ? '(D)' : '(chord)'}</small>`;
      $('aoaVal').textContent = `α = ${S.aoa.toFixed(1)}°`;
      $('aoaSlider').classList.toggle('off', S.body !== 'airfoil');
      $('aoaSlider').title = S.body !== 'airfoil' ? 'Angle of attack applies to the airfoil' : '';
      $('btnPause').setAttribute('aria-pressed', String(S.paused)); $('btnPause').textContent = S.paused ? '▶ Resume' : '❚❚ Pause';
      $('btnForces').setAttribute('aria-pressed', String(S.forces));
    },
    setCam,
    readouts(st, d) {
      $('vCd').textContent = st.cd.toFixed(2); $('vCl').textContent = fmt(st.cl);
      $('sCd').textContent = `mean ${st.cdMean.toFixed(2)}`;
      $('sCl').textContent = `mean ${fmt(st.clMean)}` + (st.shedding ? ` · ±${st.clAmp.toFixed(2)}` : '');
      $('vSt').textContent = st.strouhal > 0 ? st.strouhal.toFixed(3) : '0';
      $('sSt').textContent = st.strouhal > 0 ? 'f·h/U∞ — shedding' : 'no periodic shedding';
      $('vF').textContent = st.strouhal > 0 ? (d.fHz >= 10 ? d.fHz.toFixed(1) : d.fHz.toFixed(2)) + ' Hz' : '—';
      $('sF').textContent = st.strouhal > 0 ? `T = ${(1 / st.strouhal).toFixed(2)} h/U∞` : 'shedding frequency';
      $('rigInfo').textContent = `U∞ = ${d.uInf < 1 ? (d.uInf * 100).toFixed(1) + ' cm/s' : d.uInf.toFixed(2) + ' m/s'} in air`;
      $('regime').textContent = d.regime;
      $('traceInfo').textContent = `${Math.round(st.simRate)} steps/s · ${st.backend === 'wasm-simd' ? 'WASM SIMD' : 'JS'}`;
    },
    limits(html) { $('limText').innerHTML = html; },
    caption(step, text, frac, show) {
      const el = $('caption'); el.classList.toggle('hidden', !show);
      if (!show) return; $('capStep').textContent = step; $('capText').textContent = text; $('capBar').style.width = (clamp(frac, 0, 1) * 100) + '%';
      $('btnTake').style.display = step.startsWith('DEMO') ? '' : 'none';
    },
    loading(text) { const el = $('loading'); if (text) { el.textContent = text; el.classList.remove('hidden'); } else el.classList.add('hidden'); },
    // the 3-D canvas occupies the band between the control bar and the instrument panel
    layout() {
      const top = Math.ceil($('top').getBoundingClientRect().height), bot = Math.ceil($('bottom').getBoundingClientRect().height);
      const w = window.innerWidth, h = Math.max(80, window.innerHeight - top - bot), cv = $('scene');
      const z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--z')) || 1;     // UI zoom on large screens
      cv.style.top = top + 'px'; cv.style.height = h + 'px';
      $('cams').style.top = ((top + 8) / z) + 'px'; $('legend').style.bottom = ((bot + 8) / z) + 'px';
      $('caption').style.bottom = ((bot + 8) / z) + 'px'; $('hint').style.top = ((top + 6) / z) + 'px';
      return { w, h };
    }
  };
  return api;
}
