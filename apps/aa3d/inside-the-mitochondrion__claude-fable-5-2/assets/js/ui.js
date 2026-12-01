// HUD: captions, journey timeline, read-outs, locator map, anchored labels, scale bar.
import * as THREE from 'three';
const $ = (id) => document.getElementById(id);
const CHIP = ['Outside', 'Membrane', 'Cytoplasm', 'Kinesin', 'Outer membrane', 'IM space', 'Matrix', 'Crista', 'I', 'II', 'III', 'IV', 'H⁺ gradient', 'ATP synthase', 'Explore'];
const MAPCAP = ['You are here · cell', 'You are here · mitochondrion', 'You are here · crista membrane'];
const _v = new THREE.Vector3();

export class UI {
  constructor(ctx) {
    this.ctx = ctx; this.labEls = {}; this.active = new Set(); this.lastText = 0; this.chips = [];
    const tl = $('timeline'); const stages = ctx.tour.stages; let grp = null, holder = null;
    stages.forEach((s, i) => {
      if (s.group !== grp) {
        grp = s.group; const li = document.createElement('li'); li.className = 'grp';
        const single = stages.filter(x => x.group === grp).length === 1;
        li.innerHTML = `<span>${single ? '&nbsp;' : grp}</span><div class="chips"></div>`; tl.appendChild(li); holder = li.querySelector('.chips');
      }
      const b = document.createElement('button'); b.type = 'button'; b.dataset.stage = s.id; b.textContent = CHIP[i] ?? s.title; b.title = `Stop ${i + 1}: ${s.title}`; b.setAttribute('aria-label', `Go to stop ${i + 1}: ${s.title}`);
      b.addEventListener('click', () => { ctx.tour.goto(i, { cut: i !== ctx.tour.idx + 1 }); if (!s.free) ctx.tour.playing = ctx.tour.playing; this.syncPlay(); });
      holder.appendChild(b); this.chips.push(b);
    });
    $('btn-prev').addEventListener('click', () => ctx.tour.prev());
    $('btn-next').addEventListener('click', () => ctx.tour.next());
    $('btn-play').addEventListener('click', () => this.togglePlay());
    $('oxygen-toggle').addEventListener('click', () => this.toggleOxygen());
    const pace = $('pace'); const onPace = () => { const v = Math.min(4, Math.max(0.25, parseFloat(pace.value) || 1)); ctx.sim.pace = v; $('pace-out').textContent = v.toFixed(2) + '×'; };
    pace.addEventListener('input', onPace); pace.addEventListener('change', onPace);
    addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && e.code !== 'KeyO') return;
      if (e.code === 'Space') { e.preventDefault(); this.togglePlay(); }
      else if (e.code === 'ArrowRight') ctx.tour.next(); else if (e.code === 'ArrowLeft') ctx.tour.prev();
      else if (e.code === 'KeyO') this.toggleOxygen();
    });
    ctx.renderer.domElement.addEventListener('pointerdown', () => ctx.renderer.domElement.focus({ preventScroll: true }));
    setTimeout(() => { $('hint').style.opacity = 0; }, 11000);
    this.placeScale();
  }
  togglePlay() {
    const t = this.ctx.tour;
    if (t.stage.free) { t.goto(0, { cut: true }); t.playing = true; }
    else if (t.free) { t.playing = true; t.resume(); }
    else t.playing = !t.playing;
    this.syncPlay();
  }
  toggleOxygen() {
    const sim = this.ctx.sim; sim.oxygen = !sim.oxygen; this.ctx.mito.setOxygen(sim.oxygen);
    const b = $('oxygen-toggle'); b.setAttribute('aria-pressed', String(sim.oxygen)); b.textContent = sim.oxygen ? 'Remove oxygen (O₂)' : 'Restore oxygen (O₂)';
    $('alert').classList.toggle('on', !sim.oxygen);
  }
  syncPlay() {
    const t = this.ctx.tour; const b = $('btn-play');
    b.textContent = t.stage.free ? 'Replay tour' : (t.playing ? 'Pause tour' : (t.free ? 'Resume tour' : 'Play tour')); b.setAttribute('aria-pressed', String(t.playing));
  }
  setStage(i) {
    const t = this.ctx.tour, s = t.stages[i], c = t.caption(i, t.beat);
    $('cap-step').textContent = `Stop ${i + 1} of ${t.stages.length} · ${s.group}`;
    $('cap-title').textContent = c.title; $('cap-text').innerHTML = c.text;
    $('crumbs').innerHTML = '<span class="pin">◉</span> ' + s.loc.map((x, k) => k === s.loc.length - 1 ? `<b>${x}</b>` : x).join(' › ');
    this.chips.forEach((b, k) => { b.classList.toggle('cur', k === i); b.classList.toggle('done', k < i); if (k === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    const cur = this.chips[i]; if (cur && cur.scrollIntoView) { try { cur.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ignore */ } }
    document.querySelectorAll('#map g.layer').forEach(g => g.classList.toggle('on', +g.dataset.layer === s.map[0]));
    $('marker').style.transform = `translate(${s.map[1]}px, ${s.map[2]}px)`; $('map-cap').textContent = MAPCAP[s.map[0]];
    this.active = new Set(s.labels || []); this.syncPlay(); requestAnimationFrame(() => this.placeScale());
  }
  fade(cb) { const f = $('fade'); f.style.visibility = 'visible'; f.classList.add('on'); clearTimeout(this._ft); setTimeout(() => { cb(); setTimeout(() => { f.classList.remove('on'); this._ft = setTimeout(() => { f.style.visibility = 'hidden'; }, 400); }, 60); }, 270); }
  placeScale() {
    const d = $('dock').getBoundingClientRect(); const z = parseFloat(getComputedStyle($('scalebar')).zoom) || 1; this.zoom = z;
    $('scalebar').style.bottom = ((innerHeight - d.top) / z + 8) + 'px'; $('legend').style.bottom = ((innerHeight - d.top) / z + 44) + 'px'; this.dockTop = d.top; this.panelBox = $('panel').getBoundingClientRect();
  }

  update(now, S) {
    // dial + gauge every frame, text a few times per second
    if (now - this.lastText < 180) return; this.lastText = now;
    $('dial').setAttribute('transform', `rotate(${((S.rotations * 360) % 360).toFixed(0)})`);
    $('r-atp').textContent = S.atp; $('r-atprate').textContent = S.atpRate.toFixed(1); $('r-turns').textContent = S.rotations.toFixed(1);
    $('r-h').textContent = S.nH; $('r-pct').textContent = Math.round(S.gradient * 100) + '%'; $('g-h').style.width = (S.gradient * 100).toFixed(1) + '%'; $('r-mv').textContent = Math.round(S.mv);
    $('etc-dot').classList.toggle('off', S.stalled || !S.oxygen);
    $('etc-state').innerHTML = S.oxygen ? 'electrons flowing to O₂' : (S.stalled ? '<b style="color:#ff7a7a">stalled — no O₂ to accept e⁻</b>' : '<b style="color:#ffb37a">no O₂ — chain backing up…</b>');
    $('r-pairs').textContent = S.pairRate.toFixed(1); $('r-o2').textContent = S.o2; $('r-w').textContent = S.water;
    const m = Math.max(1, S.pumped.c1 + S.pumped.c3 + S.pumped.c4);
    for (const k of ['c1', 'c3', 'c4']) { $('b-' + k).style.width = (100 * S.pumped[k] / m) + '%'; $('n-' + k).textContent = S.pumped[k]; }
    $('r-steps').textContent = S.steps; $('r-dist').textContent = S.steps * 8; $('r-katp').textContent = S.atpUsed;
  }
  setScale(nmPerPx) {
    if (!isFinite(nmPerPx) || nmPerPx <= 0) return; const target = 95 * nmPerPx; const p = Math.pow(10, Math.floor(Math.log10(target))); const m = target / p;
    const nice = (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p; const px = nice / nmPerPx / (this.zoom || 1); if (Math.abs(px - (this._px || 0)) < 0.5 && nice === this._nice) return; this._px = px; this._nice = nice;
    const el = $('scalebar'); el.firstElementChild.style.width = px.toFixed(1) + 'px';
    el.lastElementChild.textContent = nice >= 1000 ? (nice / 1000) + ' µm' : (nice < 1 ? nice.toFixed(1) : nice) + ' nm';
  }
  updateLabels(camera, w, h) {
    const L = this.ctx.tour.labels; const host = $('labels'); const pb = this.panelBox, dockTop = this.dockTop ?? h; const t = this.ctx.tour; const show = t.free || t.phase === 'dwell' || t.u > 0.8;
    for (const id of Object.keys(L)) {
      const d = L[id]; let el = this.labEls[id]; const on = show && this.active.has(id);
      if (!on) { if (el && el._on) { el.classList.remove('on'); el._on = false; } continue; }
      if (!el) {
        el = document.createElement('div'); el.className = 'lab ' + (d.below ? 'dn ' : 'up ') + (d.cls || '');
        el.innerHTML = `<div class="box">${d.text}${d.sub ? `<small>${d.sub}</small>` : ''}</div><div class="stem" style="height:${d.dy ?? 22}px"></div>`;
        host.appendChild(el); this.labEls[id] = el;
      }
      const p = typeof d.at === 'function' ? d.at() : d.at; _v.copy(p).project(camera);
      const x = (_v.x * 0.5 + 0.5) * w, y = (-_v.y * 0.5 + 0.5) * h; const dy = d.dy ?? 22;
      let vis = _v.z > -1 && _v.z < 1 && x > 30 && x < w - 30 && (d.below ? (y > 8 && y + dy + 30 < dockTop) : (y - dy - 34 > (x < 250 ? 46 : 4) && y < dockTop - 6));
      if (vis && x < 120 && y > dockTop - 150) vis = false;      // keep clear of the colour key and scale bar
      if (vis && pb && x > pb.left - 40 && y < pb.bottom + 10) vis = false;
      if (vis !== el._on) { el.classList.toggle('on', vis); el._on = vis; }
      if (vis && (Math.abs(x - (el._x ?? -9)) + Math.abs(y - (el._y ?? -9)) > 0.8)) { el._x = x; el._y = y; el.style.transform = d.below ? `translate(${x.toFixed(1)}px, ${(y + dy).toFixed(1)}px) translate(-50%, 0)` : `translate(${x.toFixed(1)}px, ${(y - dy).toFixed(1)}px) translate(-50%, -100%)`; }
    }
  }
}
