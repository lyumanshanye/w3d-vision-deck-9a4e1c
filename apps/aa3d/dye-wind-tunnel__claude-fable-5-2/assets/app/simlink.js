// Link between the page and the flow solver: Web Worker when available, in-page stepping otherwise.
function loadScript(src) {
  return new Promise((res, rej) => {
    if (self.FlowSolver) return res();
    const s = document.createElement('script'); s.src = src; s.onload = () => res(); s.onerror = () => rej(new Error('script load failed'));
    document.head.appendChild(s);
  });
}

export async function createSimLink(initial, opts = {}) {
  const link = { mode: 'worker', info: null, onFrame: null, busy: false, spare: { dye: null, fields: null }, lastFrameAt: 0, askedAt: 0 };
  const current = Object.assign({}, initial);       // everything the solver has been told (for a restart in-page)
  let worker = null, runner = null;

  async function startMain() {
    await loadScript('./assets/flow-solver.js');
    const sim = await self.FlowSolver.create(opts);
    runner = self.FlowSolver.createRunner(sim);
    runner.set(initial); runner.restart();
    link.mode = 'main'; link.info = runner.info();
  }
  function startWorker() {
    return new Promise((resolve, reject) => {
      let settled = false;
      const fail = e => { if (!settled) { settled = true; try { worker && worker.terminate(); } catch (_) { /* ignore */ } worker = null; reject(e); } };
      try { worker = new Worker('./assets/flow-worker.js'); } catch (e) { return fail(e); }
      const timer = setTimeout(() => fail(new Error('worker timeout')), 8000);
      worker.onerror = e => { e.preventDefault && e.preventDefault(); fail(new Error('worker error')); };
      worker.onmessage = ev => {
        const m = ev.data;
        if (m.type === 'ready') { clearTimeout(timer); settled = true; link.info = m.info; resolve(); }
        else if (m.type === 'error') { clearTimeout(timer); fail(new Error(m.message)); }
        else if (m.type === 'frame') { link.busy = false; link.lastFrameAt = performance.now(); link.onFrame && link.onFrame(m); }
      };
      worker.postMessage({ type: 'init', opts, set: initial });
    });
  }
  if (opts.forceMain || typeof Worker === 'undefined') await startMain();
  else { try { await startWorker(); } catch (e) { console.warn('Simulation worker unavailable, running in page:', e.message); await startMain(); } }

  link.set = msg => { Object.assign(current, msg); if (worker) worker.postMessage(Object.assign({ type: 'set' }, msg)); else runner.set(msg); };
  link.restart = set => { if (worker) worker.postMessage({ type: 'restart', set }); else { if (set) runner.set(set); runner.restart(); } };
  // Ask for a display frame.  Buffers handed back in `spare` are recycled by the solver.
  link.request = want => {
    if (link.busy) return;
    const bufs = { dye: link.spare.dye, fields: link.spare.fields };
    link.spare.dye = null; link.spare.fields = null;
    if (worker) {
      link.busy = true; link.askedAt = performance.now();
      const tr = []; if (bufs.dye) tr.push(bufs.dye); if (bufs.fields) tr.push(bufs.fields);
      worker.postMessage({ type: 'frame', want, bufs }, tr);
    } else if (runner) {
      const out = runner.makeFrame(want, bufs);
      link.lastFrameAt = performance.now(); link.onFrame && link.onFrame(out.frame);
    }
  };
  link.tick = budgetMs => {
    if (runner) { runner.tick(budgetMs); return; }
    // watchdog: a worker that stops answering is replaced by the in-page solver
    if (worker && link.busy && !link.recovering && performance.now() - link.askedAt > 6000) {
      link.recovering = true;
      try { worker.terminate(); } catch (_) { /* ignore */ }
      worker = null; link.busy = false; link.spare.dye = null; link.spare.fields = null;
      console.warn('Simulation worker stopped responding; continuing in page.');
      loadScript('./assets/flow-solver.js').then(() => self.FlowSolver.create(opts)).then(sim => {
        const r = self.FlowSolver.createRunner(sim); r.set(current); r.restart(); link.mode = 'main'; runner = r; link.recovering = false;
      });
    }
  };
  return link;
}
