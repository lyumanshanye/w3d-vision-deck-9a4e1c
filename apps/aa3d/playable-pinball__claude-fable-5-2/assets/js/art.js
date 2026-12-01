// Procedural artwork (canvas 2D): playfield, apron cards, bumper caps, backglass.
const FONT = '"Arial Black", "Arial", "Liberation Sans", "Helvetica Neue", Helvetica, sans-serif';
function rng(a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const PF = { ppu: 104, pad: 0.6 };
export function playfieldExtents(L) { return { x0: L.XL - PF.pad, x1: L.XR + PF.pad, z0: -PF.pad, z1: L.Z1 + PF.pad }; }

export function drawPlayfield(L) {
  const ex = playfieldExtents(L), ppu = PF.ppu;
  const c = document.createElement('canvas'); c.width = Math.round((ex.x1 - ex.x0) * ppu); c.height = Math.round((ex.z1 - ex.z0) * ppu);
  const g = c.getContext('2d'); const W = c.width, H = c.height;
  const X = (x) => (x - ex.x0) * ppu, Z = (z) => (z - ex.z0) * ppu, S = (v) => v * ppu;
  const rnd = rng(77);
  // ---- deep space background
  let gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#141a5c'); gr.addColorStop(0.35, '#23125e'); gr.addColorStop(0.7, '#101446'); gr.addColorStop(1, '#070a26');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  const neb = (x, z, r, col, a) => { const q = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), S(r)); q.addColorStop(0, col.replace('A', a)); q.addColorStop(1, col.replace('A', 0)); g.fillStyle = q; g.fillRect(X(x - r), Z(z - r), S(2 * r), S(2 * r)); };
  g.globalCompositeOperation = 'lighter';
  neb(-2.6, 3.2, 4.2, 'rgba(255,60,190,A)', 0.34); neb(3.4, 2.4, 3.6, 'rgba(60,160,255,A)', 0.30); neb(0.4, 6.0, 3.6, 'rgba(255,120,40,A)', 0.22);
  neb(3.2, 10.0, 3.4, 'rgba(40,220,255,A)', 0.26); neb(-1.2, 15.0, 4.4, 'rgba(150,70,255,A)', 0.30); neb(2.6, 17.6, 3.0, 'rgba(50,110,255,A)', 0.28);
  neb(-3.6, 9.5, 3.2, 'rgba(0,255,200,A)', 0.16); neb(0, 19.4, 3.4, 'rgba(255,60,120,A)', 0.20);
  for (let i = 0; i < 1500; i++) { const x = rnd() * W, y = rnd() * H, s = rnd(); g.fillStyle = `rgba(${200 + rnd() * 55 | 0},${200 + rnd() * 55 | 0},255,${0.25 + s * 0.7})`; g.beginPath(); g.arc(x, y, 0.5 + s * s * 1.9, 0, 7); g.fill(); }
  for (let i = 0; i < 26; i++) { const x = rnd() * W, y = rnd() * H, l = 5 + rnd() * 9; g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(x - l, y); g.lineTo(x + l, y); g.moveTo(x, y - l); g.lineTo(x, y + l); g.stroke(); }
  g.globalCompositeOperation = 'source-over';
  const glowStroke = (col, lw, blur) => { g.strokeStyle = col; g.lineWidth = lw; g.shadowColor = col; g.shadowBlur = blur; };
  const noGlow = () => { g.shadowBlur = 0; g.shadowColor = 'transparent'; g.shadowOffsetX = 0; g.shadowOffsetY = 0; };
  // ---- orbit rings around the bumper star system
  g.save(); g.translate(X(0.5), Z(5.7)); g.rotate(-0.12);
  for (const [rx, ry, col] of [[2.9, 2.5, 'rgba(120,220,255,0.55)'], [3.5, 3.0, 'rgba(255,120,220,0.38)'], [4.1, 3.55, 'rgba(160,160,255,0.25)']]) { glowStroke(col, S(0.035), S(0.12)); g.beginPath(); g.ellipse(0, 0, S(rx), S(ry), 0, 0, 7); g.stroke(); }
  g.restore(); noGlow();
  // ---- ringed planet
  { const px = 1.35, pz = 10.6, pr = 1.45;
    const ring = (front) => { g.save(); g.translate(X(px), Z(pz)); g.rotate(-0.33); if (front) { g.beginPath(); g.rect(-S(4), 0, S(8), S(2)); g.clip(); }
      for (const [rr, lw, col] of [[2.75, 0.2, 'rgba(255,225,170,0.75)'], [2.4, 0.12, 'rgba(120,230,255,0.7)'], [3.05, 0.06, 'rgba(255,255,255,0.5)']]) { g.strokeStyle = col; g.lineWidth = S(lw); g.beginPath(); g.ellipse(0, 0, S(rr), S(rr * 0.27), 0, 0, 7); g.stroke(); }
      g.restore(); };
    ring(false);
    const q = g.createRadialGradient(X(px - 0.5), Z(pz - 0.55), S(0.1), X(px), Z(pz), S(pr));
    q.addColorStop(0, '#ffe9a8'); q.addColorStop(0.35, '#ff9a3c'); q.addColorStop(0.75, '#d43a7a'); q.addColorStop(1, '#4a1560');
    g.fillStyle = q; g.beginPath(); g.arc(X(px), Z(pz), S(pr), 0, 7); g.fill();
    g.save(); g.beginPath(); g.arc(X(px), Z(pz), S(pr), 0, 7); g.clip(); g.globalAlpha = 0.22; g.strokeStyle = '#5a1040'; g.lineWidth = S(0.16);
    for (let i = -3; i <= 3; i++) { g.beginPath(); g.ellipse(X(px), Z(pz + i * 0.42), S(pr * 1.2), S(0.22), -0.33, 0, 7); g.stroke(); } g.restore();
    ring(true); }
  // ---- warp island (under the ramp): dark panel + spiral
  { const rp = L.ramp; g.save(); g.beginPath(); rp.island.forEach((p, i) => (i ? g.lineTo(X(p[0]), Z(p[1])) : g.moveTo(X(p[0]), Z(p[1])))); g.closePath(); g.clip();
    g.fillStyle = 'rgba(4,6,30,0.78)'; g.fillRect(0, 0, W, H);
    const cx = rp.C[0], cz = rp.C[1] + 0.1;
    for (let k = 0; k < 3; k++) { g.beginPath(); for (let t = 0; t < 60; t++) { const a = t * 0.22 + k * 2.094, r = 0.06 + t * 0.045; const x = X(cx + Math.cos(a) * r), y = Z(cz + Math.sin(a) * r * 0.9); t ? g.lineTo(x, y) : g.moveTo(x, y); } glowStroke(['#39f', '#f4c', '#6ff'][k], S(0.07), S(0.2)); g.stroke(); }
    noGlow();
    // chevrons up the ramp
    for (let s = 0.5; s < rp.Lu - 0.2; s += 0.62) { const p = [rp.E[0] + rp.d[0] * s, rp.E[1] + rp.d[1] * s], w = 0.34;
      g.beginPath(); g.moveTo(X(p[0] + rp.lf[0] * w - rp.d[0] * 0.2), Z(p[1] + rp.lf[1] * w - rp.d[1] * 0.2)); g.lineTo(X(p[0] + rp.d[0] * 0.14), Z(p[1] + rp.d[1] * 0.14)); g.lineTo(X(p[0] - rp.lf[0] * w - rp.d[0] * 0.2), Z(p[1] - rp.lf[1] * w - rp.d[1] * 0.2));
      glowStroke('rgba(90,235,255,0.9)', S(0.08), S(0.15)); g.stroke(); }
    for (let s = 0.6; s < rp.Lr; s += 0.62) { const p = [rp.R0[0] + rp.h1[0] * s, rp.R0[1] + rp.h1[1] * s], w = 0.3;
      g.beginPath(); g.moveTo(X(p[0] + rp.lf1[0] * w - rp.h1[0] * 0.18), Z(p[1] + rp.lf1[1] * w - rp.h1[1] * 0.18)); g.lineTo(X(p[0] + rp.h1[0] * 0.12), Z(p[1] + rp.h1[1] * 0.12)); g.lineTo(X(p[0] - rp.lf1[0] * w - rp.h1[0] * 0.18), Z(p[1] - rp.lf1[1] * w - rp.h1[1] * 0.18));
      glowStroke('rgba(255,120,230,0.8)', S(0.07), S(0.15)); g.stroke(); }
    noGlow(); g.restore(); }
  // closed left strip
  g.fillStyle = 'rgba(3,4,20,0.85)'; g.fillRect(X(L.XL - 0.1), Z(12.8), S(0.95), S(9));
  // ---- shooter lane
  g.fillStyle = 'rgba(2,3,16,0.72)'; g.fillRect(X(L.XDR), Z(5.6), S(L.XR - L.XDR), S(L.Z1 - 5.6));
  for (let z = 7.2; z < 19.6; z += 0.9) { g.beginPath(); g.moveTo(X(L.laneX - 0.24), Z(z + 0.2)); g.lineTo(X(L.laneX), Z(z - 0.1)); g.lineTo(X(L.laneX + 0.24), Z(z + 0.2)); glowStroke('rgba(255,210,60,0.85)', S(0.07), S(0.1)); g.stroke(); }
  noGlow();
  // ---- helper for text
  const text = (str, x, z, size, col, rot = 0, glow = null, stroke = null) => { g.save(); g.translate(X(x), Z(z)); g.rotate(rot); g.font = `900 ${S(size)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (glow) { g.shadowColor = glow; g.shadowBlur = S(size * 0.35); }
    if (stroke) { g.lineWidth = S(size * 0.09); g.strokeStyle = stroke; g.lineJoin = 'round'; g.strokeText(str, 0, 0); }
    g.fillStyle = col; g.fillText(str, 0, 0); g.restore(); };
  // ---- title
  { const q = g.createLinearGradient(0, Z(12.5), 0, Z(13.9)); q.addColorStop(0, '#fff6b0'); q.addColorStop(0.5, '#ffb300'); q.addColorStop(1, '#ff3d7f');
    text('NOVA', 1.25, 13.15, 1.25, q, -0.04, 'rgba(255,120,60,0.95)', 'rgba(40,0,60,0.9)');
    text('STRIKE', 1.25, 14.2, 0.74, '#bff6ff', -0.04, 'rgba(60,200,255,0.95)', 'rgba(10,0,60,0.9)'); }
  // ---- inserts (unlit look)
  const insert = (x, z, r, col, label, lsize, lcol = 'rgba(255,255,255,0.92)') => { g.beginPath(); g.arc(X(x), Z(z), S(r), 0, 7); g.fillStyle = 'rgba(0,0,0,0.5)'; g.fill(); const q = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), S(r)); q.addColorStop(0, col.replace('A', 0.5)); q.addColorStop(1, col.replace('A', 0.22)); g.fillStyle = q; g.fill(); g.lineWidth = S(0.04); g.strokeStyle = 'rgba(255,255,255,0.7)'; g.stroke(); if (label) text(label, x, z + 0.01, lsize, lcol); };
  L.rollovers.forEach((ro) => { if (ro.kind === 'lane') { insert(ro.x, 3.78, 0.3, 'rgba(90,255,170,A)', ro.label, 0.34); g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = S(0.05); g.beginPath(); g.moveTo(X(ro.x), Z(ro.z - 0.24)); g.lineTo(X(ro.x), Z(ro.z + 0.24)); g.stroke(); }
    else if (ro.kind === 'inlane') insert(ro.x, ro.z, 0.26, 'rgba(80,200,255,A)', '', 0);
    else insert(ro.x, ro.z, 0.26, 'rgba(255,70,70,A)', '', 0); });
  L.multInserts.forEach((mi) => insert(mi.x, mi.z, mi.r, 'rgba(255,200,40,A)', mi.m + 'X', 0.3));
  text('MULTIPLIER', 0, 15.22, 0.25, 'rgba(255,225,150,0.95)', 0, 'rgba(255,160,0,0.8)');
  // arrows toward ramp and targets
  const arrow = (x, z, dx, dz, s, col) => { const nx = -dz, nz = dx; g.beginPath(); g.moveTo(X(x + dx * s), Z(z + dz * s)); g.lineTo(X(x - dx * s * 0.7 + nx * s * 0.8), Z(z - dz * s * 0.7 + nz * s * 0.8)); g.lineTo(X(x - dx * s * 0.7 - nx * s * 0.8), Z(z - dz * s * 0.7 - nz * s * 0.8)); g.closePath(); g.fillStyle = 'rgba(0,0,0,0.5)'; g.fill(); g.fillStyle = col.replace('A', 0.32); g.fill(); g.lineWidth = S(0.04); g.strokeStyle = 'rgba(255,255,255,0.7)'; g.stroke(); };
  { const rp = L.ramp;
    L.rampArrows.forEach((a) => arrow(a.x, a.z, a.dx, a.dz, a.s, 'rgba(60,220,255,A)'));
    text('WARP RAMP', rp.E[0] - rp.d[0] * 1.5 + rp.lf[0] * 0.72, rp.E[1] - rp.d[1] * 1.5 + rp.lf[1] * 0.72, 0.25, 'rgba(160,240,255,0.95)', Math.atan2(rp.d[1], rp.d[0]), 'rgba(0,200,255,0.8)'); }
  L.targetArrows.forEach((a) => arrow(a.x, a.z, a.dx, a.dz, a.s, 'rgba(255,90,90,A)'));
  { const t = L.targets[1]; text('TARGETS', t.x + t.n[0] * 1.75, t.z + t.n[1] * 1.75, 0.25, 'rgba(255,190,190,0.95)', Math.atan2(t.u[1], t.u[0]), 'rgba(255,60,60,0.8)'); }
  // bumper halos
  L.bumpers.forEach((b, i) => { const col = ['rgba(255,80,80,A)', 'rgba(80,170,255,A)', 'rgba(255,210,60,A)'][i];
    for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; g.beginPath(); g.moveTo(X(b.x + Math.cos(a) * 0.86), Z(b.z + Math.sin(a) * 0.86)); g.lineTo(X(b.x + Math.cos(a) * (k % 2 ? 1.12 : 1.3)), Z(b.z + Math.sin(a) * (k % 2 ? 1.12 : 1.3))); glowStroke(col.replace('A', 0.8), S(0.05), S(0.12)); g.stroke(); }
    g.beginPath(); g.arc(X(b.x), Z(b.z), S(0.86), 0, 7); glowStroke(col.replace('A', 0.9), S(0.06), S(0.16)); g.stroke(); noGlow(); });
  text('100', L.bumpers[2].x, L.bumpers[2].z + 1.55, 0.26, 'rgba(255,235,170,0.9)');
  // flipper zone arcs + lane labels
  for (const f of L.flippers) { g.beginPath(); g.arc(X(f.px), Z(f.pz), S(f.len + 0.22), f.side === 'L' ? -0.52 : Math.PI - 0.52, f.side === 'L' ? 0.52 : Math.PI + 0.52); glowStroke('rgba(255,255,255,0.35)', S(0.03), S(0.08)); g.stroke(); }
  noGlow();
  text('PLUNGER', L.laneX, 16.2, 0.24, 'rgba(255,220,120,0.85)', -Math.PI / 2);
  // neon outlines of plastics
  for (const s of L.slings) { g.beginPath(); g.moveTo(X(s.a[0]), Z(s.a[1])); g.lineTo(X(s.b[0]), Z(s.b[1])); g.lineTo(X(s.c[0]), Z(s.c[1])); g.closePath(); glowStroke('rgba(255,80,200,0.55)', S(0.5), S(0.3)); g.stroke(); }
  noGlow();
  // ---- baked contact shadows
  g.save(); g.shadowColor = 'rgba(0,0,0,0.62)'; g.shadowBlur = S(0.3); g.shadowOffsetX = S(0.07); g.shadowOffsetY = S(0.13); g.fillStyle = 'rgba(0,0,0,0.55)';
  const wallShape = (w) => { const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1], l = Math.hypot(dx, dz), nx = -dz / l * w.t / 2, nz = dx / l * w.t / 2; g.beginPath(); g.moveTo(X(w.a[0] + nx), Z(w.a[1] + nz)); g.lineTo(X(w.b[0] + nx), Z(w.b[1] + nz)); g.lineTo(X(w.b[0] - nx), Z(w.b[1] - nz)); g.lineTo(X(w.a[0] - nx), Z(w.a[1] - nz)); g.closePath(); g.fill(); };
  L.walls.forEach(wallShape);
  L.posts.forEach((p) => { g.beginPath(); g.arc(X(p.x), Z(p.z), S(p.r), 0, 7); g.fill(); });
  L.prisms.forEach((p) => { g.beginPath(); p.pts.forEach((q, i) => (i ? g.lineTo(X(q[0]), Z(q[1])) : g.moveTo(X(q[0]), Z(q[1])))); g.closePath(); g.fill(); });
  L.bumpers.forEach((b) => { g.beginPath(); g.arc(X(b.x), Z(b.z), S(0.74), 0, 7); g.fill(); });
  L.ramp.wallPieces.forEach((w) => { if (w.ya0 < 0.05) wallShape({ a: w.a, b: w.b, t: 0.1 }); });
  g.restore();
  // ramp mouth plate
  { const rp = L.ramp; g.beginPath(); g.moveTo(X(rp.ML[0]), Z(rp.ML[1])); g.lineTo(X(rp.MR[0]), Z(rp.MR[1])); g.strokeStyle = 'rgba(200,230,255,0.7)'; g.lineWidth = S(0.06); g.stroke(); }
  return c;
}

export function drawCard(kind) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 300; const g = c.getContext('2d');
  g.fillStyle = '#f3ecd8'; g.fillRect(0, 0, 512, 300); g.strokeStyle = '#1b1f5e'; g.lineWidth = 8; g.strokeRect(8, 8, 496, 284);
  g.fillStyle = '#1b1f5e'; g.textAlign = 'center'; g.font = `900 34px ${FONT}`;
  if (kind === 'play') {
    g.fillText('HOW TO PLAY', 256, 54); g.font = `bold 23px ${FONT}`; g.textAlign = 'left';
    ['←  /  A      LEFT FLIPPER', '→  /  D      RIGHT FLIPPER', 'SPACE  hold = power, release = launch', 'Hold a flipper up to trap the ball', 'C  camera     ·     drag to look around', '3 BALLS PER GAME'].forEach((s, i) => g.fillText(s, 34, 98 + i * 33));
  } else {
    g.fillText('SCORE CARD', 256, 54); g.font = `bold 23px ${FONT}`; g.textAlign = 'left';
    ['POP BUMPER . . . . . . . . . . . 100', 'DROP TARGET . . . . . . . . . . 500', 'TARGET BANK  5,000  +1 MULTIPLIER', 'WARP RAMP    2,500  +1 MULTIPLIER', 'N-O-V-A LANES 4,000 +1 MULTIPLIER', 'ALL AWARDS  ×  MULTIPLIER (max 5X)'].forEach((s, i) => g.fillText(s, 30, 98 + i * 33));
  }
  return c;
}

export function drawBumperCap(color) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const q = g.createRadialGradient(128, 128, 10, 128, 128, 128); q.addColorStop(0, '#ffffff'); q.addColorStop(0.25, color); q.addColorStop(1, '#101020');
  g.fillStyle = q; g.fillRect(0, 0, 256, 256);
  g.translate(128, 128); g.fillStyle = 'rgba(255,255,255,0.92)'; g.beginPath();
  for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8 - Math.PI / 2, r = i % 2 ? 38 : 98; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill();
  g.fillStyle = color; g.beginPath(); g.arc(0, 0, 30, 0, 7); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 7; g.beginPath(); g.arc(0, 0, 114, 0, 7); g.stroke();
  return c;
}

export function drawTargetFace(color, label) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, 128, 128); g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.arc(64, 64, 44, 0, 7); g.fill();
  g.fillStyle = color; g.beginPath(); g.arc(64, 64, 30, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 13, 0, 7); g.fill();
  return c;
}

// backglass with live score display
export class Backglass {
  constructor() {
    const c = this.canvas = document.createElement('canvas'); c.width = 1024; c.height = 768; this.g = c.getContext('2d');
    const b = this.bg = document.createElement('canvas'); b.width = 1024; b.height = 768; const g = b.getContext('2d'); const rnd = rng(5);
    let gr = g.createLinearGradient(0, 0, 0, 768); gr.addColorStop(0, '#0a0e3a'); gr.addColorStop(0.6, '#2a0f55'); gr.addColorStop(1, '#090920'); g.fillStyle = gr; g.fillRect(0, 0, 1024, 768);
    g.globalCompositeOperation = 'lighter';
    for (const [x, y, r, col] of [[230, 180, 330, 'rgba(255,60,190,A)'], [800, 150, 300, 'rgba(60,170,255,A)'], [520, 420, 420, 'rgba(255,140,40,A)']]) { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, col.replace('A', 0.45)); q.addColorStop(1, col.replace('A', 0)); g.fillStyle = q; g.fillRect(0, 0, 1024, 768); }
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + rnd() * 0.7})`; g.beginPath(); g.arc(rnd() * 1024, rnd() * 768, 0.6 + rnd() * 1.8, 0, 7); g.fill(); }
    // starburst
    g.save(); g.translate(512, 300); for (let i = 0; i < 36; i++) { g.rotate(Math.PI / 18); const q = g.createLinearGradient(0, 0, 520, 0); q.addColorStop(0, 'rgba(255,240,170,0.5)'); q.addColorStop(1, 'rgba(255,120,0,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(0, 0); g.lineTo(540, -14 - (i % 3) * 8); g.lineTo(540, 14 + (i % 3) * 8); g.closePath(); g.fill(); } g.restore();
    g.globalCompositeOperation = 'source-over';
    { const q = g.createRadialGradient(470, 250, 10, 512, 300, 150); q.addColorStop(0, '#fffbe0'); q.addColorStop(0.4, '#ffc24a'); q.addColorStop(1, '#ff4d6d'); g.fillStyle = q; g.beginPath(); g.arc(512, 300, 120, 0, 7); g.fill(); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.font = `900 190px ${FONT}`; g.lineWidth = 22; g.strokeStyle = '#1a0540'; g.strokeText('NOVA', 512, 230);
    { const q = g.createLinearGradient(0, 130, 0, 330); q.addColorStop(0, '#ffffff'); q.addColorStop(0.5, '#ffd84a'); q.addColorStop(1, '#ff5a2a'); g.fillStyle = q; g.fillText('NOVA', 512, 230); }
    g.font = `900 120px ${FONT}`; g.lineWidth = 18; g.strokeStyle = '#06123f'; g.strokeText('STRIKE', 512, 400);
    { const q = g.createLinearGradient(0, 340, 0, 460); q.addColorStop(0, '#e8ffff'); q.addColorStop(1, '#35c8ff'); g.fillStyle = q; g.fillText('STRIKE', 512, 400); }
    g.fillStyle = '#04040c'; g.fillRect(92, 520, 840, 200); g.strokeStyle = '#8a7cff'; g.lineWidth = 6; g.strokeRect(92, 520, 840, 200);
    this.last = ''; this.update({ score: 0, ball: 1, ballsLeft: 2, mult: 1, mode: 'attract', msg: '' });
  }
  update(st) {
    const key = [st.score, st.ball, st.ballsLeft, st.mult, st.mode, st.msg].join('|'); if (key === this.last) return false; this.last = key;
    const g = this.g; g.drawImage(this.bg, 0, 0);
    g.textBaseline = 'middle'; g.textAlign = 'right'; g.font = `900 104px "Courier New", "Liberation Mono", monospace`; g.shadowColor = '#ff6a00'; g.shadowBlur = 22; g.fillStyle = '#ffb02e';
    g.fillText(st.score.toLocaleString('en-US'), 904, 588); g.shadowBlur = 10;
    g.font = `900 44px ${FONT}`; g.textAlign = 'left'; g.fillStyle = '#7fe8ff'; g.shadowColor = '#00b7ff';
    g.fillText(st.msg || `BALL ${st.ball} OF 3`, 120, 678); g.textAlign = 'right'; g.fillStyle = '#ffe36a'; g.shadowColor = '#ffae00'; g.fillText(`${st.mult}X`, 904, 678); g.shadowBlur = 0;
    return true;
  }
}
