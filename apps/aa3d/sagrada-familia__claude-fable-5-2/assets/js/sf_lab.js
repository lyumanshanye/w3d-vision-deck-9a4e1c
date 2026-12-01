// Geometry lab: small 2D wireframe demonstrations of the ruled surfaces (drawn with straight lines only)
const TAU = Math.PI * 2;
export class Lab {
  constructor(cv) { this.cv = cv; this.g = cv.getContext('2d'); this.sel = null; this.interior = null; this.label = 'twist'; this.value = ''; this.title = ''; }
  set(sel, interior) { this.sel = sel; this.interior = interior; }
  draw(t, val) {
    const g = this.g, W = this.cv.width, H = this.cv.height, sel = this.sel, key = sel ? sel.key : 'hyperboloid';
    g.clearRect(0, 0, W, H);
    const a = t * 0.35, ca = Math.cos(a), sa = Math.sin(a), S = H * 0.36, cx = W * 0.5, cy = H * 0.54;
    const P = (x, y, z) => [cx + S * (x * ca - z * sa), cy - S * (y + 0.32 * (x * sa + z * ca))];
    const line = (A, B, col, w = 1.3) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke(); };
    const curve = (fn, n, col, w = 1.2) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (let i = 0; i <= n; i++) { const p = fn(i / n); if (i) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); } g.stroke(); };
    const GOLD = 'rgba(255,205,90,0.95)', CYAN = 'rgba(90,225,255,0.9)', DIM = 'rgba(255,255,255,0.35)';
    let title = '', label = 'parameter', value = '';
    if (key === 'column' && sel && this.interior) {
      const c = sel.desc.c, prof = this.interior.profiles[c.n], s = Math.min(0.999, Math.max(0, sel.pinnedS !== undefined ? sel.pinnedS : val)), R = H * 0.40, ox = W * 0.36, oy = H * 0.52;
      const tw = prof.twist(s);
      for (const [dir, col] of [[1, GOLD], [-1, CYAN]]) curve(f => { const ph = f * TAU, r = prof.base(ph - dir * tw) * R; return [ox + r * Math.cos(ph), oy + r * Math.sin(ph)]; }, 240, col, 1);
      g.fillStyle = 'rgba(255,255,255,0.16)'; g.beginPath(); for (let i = 0; i <= 360; i++) { const ph = i / 360 * TAU, r = prof.r(ph, s) * R; if (i) g.lineTo(ox + r * Math.cos(ph), oy + r * Math.sin(ph)); else g.moveTo(ox + r * Math.cos(ph), oy + r * Math.sin(ph)); } g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
      // elevation with the halving stages
      const ex = W * 0.80, eb = H * 0.90, eh = H * 0.78;
      g.strokeStyle = DIM; g.lineWidth = 1; g.strokeRect(ex - 9, eb - eh, 18, eh);
      for (let k = 1; k <= 4; k++) { const y = eb - eh * (1 - Math.pow(2, -k)); line([ex - 14, y], [ex + 14, y], DIM, 1); }
      g.fillStyle = '#ffd27a'; g.fillRect(ex - 16, eb - eh * s - 1.5, 32, 3);
      g.fillStyle = 'rgba(255,255,255,0.8)'; g.font = '13px sans-serif'; g.fillText(`${c.n}`, ex + 20, eb - 2); g.fillText(`${c.n * 2}`, ex + 20, eb - eh * 0.5 + 4); g.fillText(`${c.n * 4}`, ex + 20, eb - eh * 0.75 + 4); g.fillText('○', ex + 20, eb - eh + 6);
      const pts = prof.points(s); title = `cross-section at ${(s * c.H).toFixed(1)} m — ${isFinite(pts) ? pts + ' ridges' : 'circle'}`; label = 'section height'; value = (s * c.H).toFixed(1) + ' m';
    } else if (key === 'helicoid') {
      const turns = 0.6 + val * 2.4, N = 34; line(P(0, -1.2, 0), P(0, 1.2, 0), CYAN, 1.5);
      for (let k = 0; k <= N; k++) { const f = k / N, an = f * turns * TAU, y = -1.1 + 2.2 * f; line(P(0, y, 0), P(Math.cos(an), y, Math.sin(an)), GOLD, 1.2); }
      curve(f => { const an = f * turns * TAU; return P(Math.cos(an), -1.1 + 2.2 * f, Math.sin(an)); }, 120, '#fff', 1.6);
      title = 'helicoid: a horizontal line turning as it rises'; label = 'turns'; value = turns.toFixed(1);
    } else if (key === 'junction' || key === 'hypar') {
      const h = 0.25 + val * 0.9, A = [-1, -h, -1], B = [1, h, -1], C = [1, -h, 1], D = [-1, h, 1], N = 11, L = (p, q, f) => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f];
      for (let k = 0; k <= N; k++) { const f = k / N; line(P(...L(A, B, f)), P(...L(D, C, f)), GOLD); line(P(...L(A, D, f)), P(...L(B, C, f)), CYAN); }
      title = 'hyperbolic paraboloid: two families of straight lines'; label = 'warp'; value = h.toFixed(2);
    } else if (key === 'paraboloid') {
      const N = 12; for (let k = 0; k < N; k++) { const an = k / N * TAU; curve(f => { const r = 0.55 * (1 - 0.8 * Math.pow(f, 1.6)); return P(r * Math.cos(an), -1.25 + 2.5 * f, r * Math.sin(an)); }, 24, k % 2 ? DIM : GOLD); }
      for (let j = 0; j <= 6; j++) { const f = j / 6, r = 0.55 * (1 - 0.8 * Math.pow(f, 1.6)); curve(q => P(r * Math.cos(q * TAU), -1.25 + 2.5 * f, r * Math.sin(q * TAU)), 40, CYAN, 1); }
      title = 'tower: slender parabolic profile of revolution'; label = '—'; value = '';
    } else if (key === 'knot') {
      for (let j = 1; j < 6; j++) { const th = j / 6 * Math.PI; curve(q => P(0.8 * Math.sin(th) * Math.cos(q * TAU), 1.05 * Math.cos(th), 0.8 * Math.sin(th) * Math.sin(q * TAU)), 40, CYAN, 1); }
      for (let k = 0; k < 8; k++) { const an = k / 8 * TAU; curve(q => P(0.8 * Math.sin(q * Math.PI) * Math.cos(an), 1.05 * Math.cos(q * Math.PI), 0.8 * Math.sin(q * Math.PI) * Math.sin(an)), 30, GOLD, 1); }
      title = 'ellipsoid knot (not ruled): node where the trunk branches'; label = '—';
    } else {
      // one-sheet hyperboloid as straight lines joining two circles (or ellipses for the window openings)
      const tw = val * Math.PI * 0.94, N = 22, ex = key === 'wopen' || key === 'glass' ? 0.6 : 1;
      for (let k = 0; k < N; k++) { const th = k / N * TAU;
        line(P(ex * Math.cos(th), -1, Math.sin(th)), P(ex * Math.cos(th + tw), 1, Math.sin(th + tw)), GOLD);
        line(P(ex * Math.cos(th), -1, Math.sin(th)), P(ex * Math.cos(th - tw), 1, Math.sin(th - tw)), CYAN); }
      for (const y of [-1, 1]) curve(q => P(ex * Math.cos(q * TAU), y, Math.sin(q * TAU)), 48, '#fff', 1.5);
      const neck = Math.abs(Math.cos(tw / 2)); curve(q => P(ex * neck * Math.cos(q * TAU), 0, neck * Math.sin(q * TAU)), 48, DIM, 1);
      title = key === 'wopen' || key === 'glass' ? 'elliptical hyperboloid opening: straight generators' : 'hyperboloid of one sheet: two families of straight lines'; label = 'twist'; value = Math.round(tw * 180 / Math.PI) + '°';
    }
    g.fillStyle = 'rgba(255,255,255,0.86)'; g.font = '15px sans-serif'; g.fillText(title, 10, 20);
    this.label = label; this.value = value; this.title = title;
  }
}
