// Case, crystal, dial (canvas-printed), hour & minute hands, strap.
import { THREE, G, M, P, mesh, grp, spin, hand, root, TAU, D2R, TEX } from './core.js';
import { R } from './movement.js';

export const DIAL = { R: 17.9, sub: { chrono: [0, 9.2], date: [9.2, 0], month: [-9.2, 0], secs: [0, -9], day: [-7.78, 7.78], pr: [7.78, 7.78] }, rs: 4.3, ra: 2.45 };
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function drawDial(open) {
  const N = 2048, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d');
  const S = N / (2 * DIAL.R);                 // px per mm
  const X = (x) => N / 2 + x * S, Y = (y) => N / 2 - y * S;
  const serif = 'Georgia, "Times New Roman", "DejaVu Serif", serif';
  const sans = '"Helvetica Neue", Arial, "DejaVu Sans", sans-serif';
  const ink = '#1c2233', blue = '#17306f', red = '#b3202a';
  g.clearRect(0, 0, N, N);
  // base
  const bg = g.createRadialGradient(X(-4), Y(6), 20, X(0), Y(0), DIAL.R * S);
  bg.addColorStop(0, '#fbf9f2'); bg.addColorStop(0.7, '#eeebe1'); bg.addColorStop(1, '#dedacd');
  g.fillStyle = bg; g.beginPath(); g.arc(X(0), Y(0), DIAL.R * S, 0, TAU); g.fill();
  // fine grain
  g.save(); g.globalAlpha = 0.05;
  for (let i = 0; i < 26000; i++) { g.fillStyle = Math.random() < 0.5 ? '#fff' : '#77705c'; g.fillRect(Math.random() * N, Math.random() * N, 1.5, 1.5); }
  g.restore();
  if (open) {
    // open-worked centre: smoked-sapphire window between the chapter ring and the sub-dials
    g.save(); g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.arc(X(0), Y(0), 13.75 * S, 0, TAU); g.fill();
    g.restore();
    g.fillStyle = 'rgba(40,52,84,0.16)'; g.beginPath(); g.arc(X(0), Y(0), 13.75 * S, 0, TAU); g.fill();
    // re-lay solid sub-dials
    const disc = (p, r) => { const gr = g.createRadialGradient(X(p[0]), Y(p[1]), 2, X(p[0]), Y(p[1]), r * S); gr.addColorStop(0, '#fbf9f2'); gr.addColorStop(1, '#e9e5d9'); g.fillStyle = gr; g.beginPath(); g.arc(X(p[0]), Y(p[1]), r * S, 0, TAU); g.fill(); };
    disc(DIAL.sub.chrono, DIAL.rs + 0.25); disc(DIAL.sub.date, DIAL.rs + 0.25); disc(DIAL.sub.month, DIAL.rs + 0.25); disc(DIAL.sub.secs, DIAL.rs + 0.55); disc(DIAL.sub.day, DIAL.ra + 0.2); disc(DIAL.sub.pr, DIAL.ra + 0.2);
    g.strokeStyle = '#b08968'; g.lineWidth = 0.16 * S; g.beginPath(); g.arc(X(0), Y(0), 13.75 * S, 0, TAU); g.stroke();
  }
  const ring = (p, r, w, col) => { g.strokeStyle = col; g.lineWidth = w * S; g.beginPath(); g.arc(X(p[0]), Y(p[1]), r * S, 0, TAU); g.stroke(); };
  const tick = (p, a, r1, r2, w, col) => { // a: clockwise angle from 12
    g.strokeStyle = col; g.lineWidth = w * S; g.beginPath();
    g.moveTo(X(p[0] + r1 * Math.sin(a)), Y(p[1] + r1 * Math.cos(a))); g.lineTo(X(p[0] + r2 * Math.sin(a)), Y(p[1] + r2 * Math.cos(a))); g.stroke();
  };
  const text = (t, p, a, r, size, col, font = serif, weight = '', upright = false) => {
    const x = X(p[0] + r * Math.sin(a)), y = Y(p[1] + r * Math.cos(a));
    g.save(); g.translate(x, y); if (!upright) g.rotate(a);
    g.font = `${weight} ${size * S}px ${font}`; g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 0, 0); g.restore();
  };
  const arcText = (str, p, r, aMid, size, col, spacing = 1, font = serif) => {
    g.font = `${size * S}px ${font}`;
    const widths = [...str].map(ch => g.measureText(ch).width / S + size * 0.12 * spacing);
    const total = widths.reduce((a, b) => a + b, 0);
    let a = aMid - total / r / 2;
    [...str].forEach((ch, i) => { a += widths[i] / r / 2; text(ch, p, a, r, size, col, font); a += widths[i] / r / 2; });
  };
  // ---- 24 h ring (second time zone) ----
  const O = [0, 0];
  g.save();
  g.beginPath(); g.arc(X(0), Y(0), 17.9 * S, 0, TAU); g.arc(X(0), Y(0), 16.45 * S, 0, TAU, true); g.closePath(); g.clip();
  g.fillStyle = '#1b2a57'; g.fillRect(0, 0, N, N / 2); g.fillStyle = '#e7e1d0'; g.fillRect(0, N / 2, N, N / 2);
  g.restore();
  ring(O, 16.45, 0.07, '#8d7a5b');
  for (let h = 1; h <= 24; h++) {
    const a = h / 24 * TAU, night = (h > 18 || h < 6) || h === 24;
    const col = h === 6 || h === 18 ? '#8d7a5b' : night ? '#e9e4d2' : '#1b2a57';
    if (h % 2 === 0) text(String(h), O, a, 17.18, 0.98, col, sans, '600'); else { g.fillStyle = col; g.beginPath(); g.arc(X(17.18 * Math.sin(a)), Y(17.18 * Math.cos(a)), 0.14 * S, 0, TAU); g.fill(); }
  }
  // ---- minute / chronograph seconds track ----
  ring(O, 16.25, 0.05, ink); ring(O, 15.45, 0.05, ink);
  for (let i = 0; i < 480; i++) { const a = i / 480 * TAU; if (i % 8 === 0) tick(O, a, 15.45, 16.25, i % 40 === 0 ? 0.2 : 0.1, ink); else if (i % 2 === 0) tick(O, a, 15.9, 16.25, 0.04, ink); }
  for (let i = 5; i <= 60; i += 5) if (i % 15) text(String(i), O, i / 60 * TAU, 14.95, 0.62, '#6c675c', sans);
  // ---- sub-dials ----
  const sd = DIAL.sub, rs = DIAL.rs;
  const guilloche = (p, r) => { g.save(); g.globalAlpha = 0.16; for (let k = 1; k < 30; k++) ring(p, r * k / 30, 0.03, '#857d66'); g.restore(); };
  // chronograph 30-minute counter (12 o'clock)
  guilloche(sd.chrono, rs - 0.9); ring(sd.chrono, rs, 0.06, ink);
  for (let i = 0; i < 30; i++) tick(sd.chrono, i / 30 * TAU, i % 5 === 0 ? rs - 0.75 : rs - 0.45, rs, i % 5 === 0 ? 0.12 : 0.06, ink);
  for (const n of [10, 20, 30]) text(String(n), sd.chrono, n / 30 * TAU, rs - 1.4, 0.95, ink, serif, '', true);
  text('MIN', sd.chrono, Math.PI, 1.75, 0.5, '#6c675c', sans, '', true);
  // date + moon (3 o'clock)
  ring(sd.date, rs, 0.06, ink);
  for (let i = 1; i <= 31; i++) { const a = (i - 1) / 31 * TAU; if (i % 2) text(String(i), sd.date, a, rs - 0.62, i === 31 || i === 1 ? 0.62 : 0.6, i === 31 ? red : ink, sans, '600'); else { g.fillStyle = ink; g.beginPath(); g.arc(X(sd.date[0] + (rs - 0.62) * Math.sin(a)), Y(sd.date[1] + (rs - 0.62) * Math.cos(a)), 0.09 * S, 0, TAU); g.fill(); } }
  ring(sd.date, rs - 1.2, 0.04, ink);
  // moon aperture ("bosom" window) cut through the dial
  g.save(); g.globalCompositeOperation = 'destination-out';
  g.beginPath(); g.arc(X(sd.date[0]), Y(sd.date[1]), 3.0 * S, Math.PI, TAU); g.closePath(); g.fill();
  g.restore();
  g.save(); g.fillStyle = '#efece2';
  for (const s of [-1, 1]) { g.beginPath(); g.arc(X(sd.date[0] + s * 1.75), Y(sd.date[1] + 0.0), 1.3 * S, 0, TAU); g.fill(); }
  g.restore();
  g.strokeStyle = ink; g.lineWidth = 0.05 * S; g.beginPath(); g.arc(X(sd.date[0]), Y(sd.date[1]), 3.0 * S, Math.PI, TAU); g.stroke();
  text('DATE', sd.date, Math.PI, 1.7, 0.5, '#6c675c', sans, '', true);
  // 48-month / leap-year (9 o'clock)
  ring(sd.month, rs, 0.06, ink); ring(sd.month, rs - 1.25, 0.04, ink);
  for (let i = 0; i < 48; i++) {
    const a = (i + 0.5) / 48 * TAU; tick(sd.month, i / 48 * TAU, rs - (i % 12 === 0 ? 1.25 : 0.35), rs, i % 12 === 0 ? 0.1 : 0.05, ink);
    const m = i % 12; if (m % 3 === 0) text(MONTHS[m][0] + MONTHS[m][1].toLowerCase(), sd.month, a, rs - 0.72, 0.5, m === 1 ? red : ink, sans, '600');
    else { g.fillStyle = ink; g.beginPath(); g.arc(X(sd.month[0] + (rs - 0.72) * Math.sin(a)), Y(sd.month[1] + (rs - 0.72) * Math.cos(a)), 0.07 * S, 0, TAU); g.fill(); }
  }
  ['1', '2', '3', 'L'].forEach((t, i) => text(t, sd.month, (i + 0.5) / 4 * TAU, 2.0, 0.95, t === 'L' ? red : blue, serif, 'italic', true));
  // small seconds around the tourbillon aperture (6 o'clock)
  ring(sd.secs, rs + 0.3, 0.06, ink);
  for (let i = 0; i < 60; i++) tick(sd.secs, i / 60 * TAU, i % 5 === 0 ? rs - 0.42 : rs - 0.12, rs + 0.3, i % 5 === 0 ? 0.11 : 0.05, ink);
  g.save(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(X(sd.secs[0]), Y(sd.secs[1]), (rs - 0.5) * S, 0, TAU); g.fill(); g.restore();
  // day of week (10:30)
  const ra = DIAL.ra;
  ring(sd.day, ra, 0.05, ink);
  ['M', 'T', 'W', 'T', 'F', 'S', 'S'].forEach((t, i) => text(t, sd.day, i / 7 * TAU, ra - 0.6, 0.66, i === 6 ? red : ink, sans, '600', true));
  // power reserve (1:30): 120° fan, 0..72 h
  ring(sd.pr, ra, 0.05, ink);
  g.strokeStyle = red; g.lineWidth = 0.22 * S; g.beginPath(); g.arc(X(sd.pr[0]), Y(sd.pr[1]), (ra - 0.22) * S, -Math.PI / 2 - 60 * D2R, -Math.PI / 2 - 40 * D2R); g.stroke();
  g.strokeStyle = blue; g.lineWidth = 0.1 * S; g.beginPath(); g.arc(X(sd.pr[0]), Y(sd.pr[1]), (ra - 0.22) * S, -Math.PI / 2 - 40 * D2R, -Math.PI / 2 + 60 * D2R); g.stroke();
  for (let i = 0; i <= 6; i++) tick(sd.pr, (-60 + i * 20) * D2R, ra - 0.55, ra - 0.1, 0.07, ink);
  text('0', sd.pr, -60 * D2R, ra - 0.95, 0.55, red, sans, '600', true); text('36', sd.pr, 0, ra - 1.0, 0.55, ink, sans, '600', true); text('72', sd.pr, 60 * D2R, ra - 0.95, 0.55, ink, sans, '600', true);
  text('RÉSERVE', sd.pr, Math.PI, 1.05, 0.42, '#6c675c', sans, '', true);
  // signature
  if (!open) { text('ÉQUINOXE', O, 0, 3.55, 0.92, ink, serif, '', true); text('GRANDE COMPLICATION', O, 0, 2.6, 0.4, '#6c675c', sans, '', true); }
  arcText('QUANTIÈME PERPÉTUEL', O, 13.0, 232.5 * D2R, 0.5, '#6c675c', 1.4, sans);
  arcText('RÉPÉTITION MINUTES', O, 13.0, 127.5 * D2R, 0.5, '#6c675c', 1.4, sans);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

export function buildCasing(strapTex) {
  // ---------------- dial ----------------
  const dialGeo = new THREE.CircleGeometry(DIAL.R, 96);
  const texSolid = drawDial(false), texOpen = drawDial(true);
  const dialMat = new THREE.MeshStandardMaterial({ map: texOpen, transparent: true, alphaTest: 0.03, metalness: 0.15, roughness: 0.6, side: THREE.DoubleSide });
  dialMat.userData.key = 'dial';
  const dial = grp(mesh(dialGeo, dialMat));
  const back = mesh(new THREE.CircleGeometry(DIAL.R, 64), M.rhodium, 0, 0, -0.06); back.rotation.y = Math.PI; back.visible = false; dial.add(back);
  // applied hour markers and sub-dial rims
  const batGeo = G.polyGeo([[-0.28, 13.9], [0.28, 13.9], [0.2, 15.25], [-0.2, 15.25]], 0.22, { bevel: 0.06 });
  const dotGeo = G.cylGeo(0.3, 0.2, 12);
  for (let h = 0; h < 12; h++) {
    const m = h % 3 === 0 ? mesh(dotGeo, M.rose, 14.75 * Math.sin(h / 12 * TAU), 14.75 * Math.cos(h / 12 * TAU), 0.12) : mesh(batGeo, M.rose, 0, 0, 0.12, -h / 12 * TAU);
    dial.add(m);
  }
  const rim = (p, r) => mesh(G.ringGeo(r, r + 0.16, 0.16, { seg: 14, bevel: 0.04 }), M.rose, p[0], p[1], 0.08);
  dial.add(rim(DIAL.sub.chrono, DIAL.rs + 0.06), rim(DIAL.sub.date, DIAL.rs + 0.06), rim(DIAL.sub.month, DIAL.rs + 0.06), rim(DIAL.sub.secs, DIAL.rs + 0.38), rim(DIAL.sub.day, DIAL.ra + 0.05), rim(DIAL.sub.pr, DIAL.ra + 0.05));
  P('dial', 'Dial (silvered, open-worked)', ['case'], 'Silvered dial with applied rose-gold markers. Its centre is open-worked so the calendar works can be seen; apertures reveal the moon disc and the tourbillon.', dial, { pos: [0, 0, 4.35], L: 3, lp: 2, anchor: [-12.5, -9.5, 0] });
  R.dial = { mat: dialMat, texSolid, texOpen, back };

  // ---------------- hands ----------------
  const hh = hand(10.2, 0.62, { style: 'leaf', th: 0.14, hub: 0.9 });
  P('hourHand', 'Hour hand', ['hands', 'motion'], 'Blued-steel leaf hand pressed onto the hour-wheel pipe.', hh, { pos: [0, 0, 5.25], L: 4, lp: 1, anchor: [0, 7, 0] });
  R.hourHand = hh;
  const mh = hand(15.1, 0.5, { style: 'leaf', th: 0.14, hub: 0.75 });
  P('minuteHand', 'Minute hand', ['hands', 'motion'], 'Blued-steel leaf hand pressed onto the cannon pinion.', mh, { pos: [0, 0, 5.55], L: 4, lp: 1, anchor: [0, 11, 0] });
  R.minuteHand = mh;

  // ---------------- case ----------------
  const caseG = grp();
  const mid = mesh(G.latheZ([[19.6, -5.7], [21.3, -5.7], [22.1, -4.6], [22.3, 0], [22.1, 4.8], [21.5, 5.8], [19.6, 5.8], [19.6, -5.7]], 96), M.roseBrushed);
  caseG.add(mid);
  // flange between dial and crystal
  caseG.add(mesh(G.latheZ([[17.75, 4.45], [19.55, 6.3], [19.6, 5.6], [18.0, 4.2]], 96), M.rose));
  const lugP = [[18.5, 3.4], [24.6, 1.6], [27.4, -1.4], [27.6, -3.6], [26.2, -4.8], [18.5, -4.6]];
  const perm = new THREE.Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);
  const lugGeo = G.polyGeo(lugP, 3.3, { bevel: 0.35 }); lugGeo.applyMatrix4(perm);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) { const l = mesh(lugGeo, M.rose, sx * 12.9, 0, 0); l.scale.y = sy; caseG.add(l); }
  P('caseMiddle', 'Case middle & lugs', ['case'], '18-carat rose-gold case, 44.6 mm across. It houses the movement, the peripheral rotor track, the pushers and the repeater slide.', caseG, { pos: [0, 0, 0], L: 0, lp: 2, anchor: [-19.5, -11, 3], side: 'both' });
  R.caseMiddle = caseG;
  const bezel = grp(mesh(G.latheZ([[19.5, 5.8], [21.7, 5.8], [21.5, 6.9], [20.3, 7.5], [19.5, 7.4], [19.5, 5.8]], 96), M.rose));
  P('bezel', 'Bezel', ['case'], 'Polished bezel holding the sapphire crystal.', bezel, { pos: [0, 0, 0], L: 5, lp: 3, zref: 6.6, anchor: [14.5, -15, 7] });
  const cr = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; cr.push([19.5 * Math.sin(t * Math.PI / 2) + 0.001, 7.2 + 1.3 * Math.cos(t * Math.PI / 2)]); }
  const crystal = mesh(G.latheZ(cr, 64), M.crystal);
  crystal.renderOrder = 10;
  P('crystal', 'Sapphire crystal', ['case'], 'Domed synthetic-sapphire glass with anti-reflective coating.', crystal, { pos: [0, 0, 0], L: 5, lp: 3, zref: 9.5, anchor: [8, 8, 8.2] });
  const backRing = grp(mesh(G.latheZ([[17.7, -5.7], [21.2, -5.7], [20.6, -6.7], [17.7, -6.7], [17.7, -5.7]], 96), M.rose));
  const bglass = mesh(new THREE.CircleGeometry(17.7, 64), M.crystal, 0, 0, -6.35); bglass.rotation.y = Math.PI; bglass.renderOrder = 10; backRing.add(bglass);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.3; const s = mesh(G.cylGeo(0.5, 0.2, 10), M.steel, 19.4 * Math.cos(a), 19.4 * Math.sin(a), -6.75); backRing.add(s); }
  P('caseBack', 'Case back with sapphire window', ['case'], 'Screwed display back: a sapphire window shows the tourbillon, chronograph, gongs and rotor.', backRing, { pos: [0, 0, 0], L: -6, lp: 2, zref: -6.4, anchor: [-15, 12, -6.7], side: 'movement' });
  R.crystals = [crystal, bglass];

  // crown (on the stem axis)
  const rotY = (g) => { g.rotateY(Math.PI / 2); return g; };
  const crown = grp(mesh(rotY(G.gearGeo(40, 3.25, 3.0, { style: 'fine', add: 0.14, ded: 0.14 })), M.rose, 1.6, 0, 0), mesh(rotY(G.cylGeo(2.5, 1.0, 20)), M.rose, -0.3, 0, 0), mesh(rotY(G.cylGeo(2.9, 0.3, 24)), M.roseBrushed, 3.2, 0, 0));
  P('crown', 'Crown', ['keyless', 'case'], 'Pushed in, it winds the mainspring by hand; pulled out, it stops the balance and sets the hands.', crown, { pos: [22.9, 0, 0], L: 0, lp: 1, exv: [24, 0, 0], anchor: [2.2, 3.2, 0], side: 'both' });
  R.crown = crown;
  // pushers
  const pushGeo = G.cylGeo(1.55, 3.0, 18), collarGeo = G.cylGeo(2.0, 1.1, 18);
  const mkPush = (id, name, desc, deg, groups) => {
    const a = deg * D2R; const g = grp(mesh(pushGeo, M.rose, 0, 0, 0), mesh(G.cylGeo(1.7, 0.4, 18), M.roseBrushed, 0, 0, 1.55));
    g.children.forEach(c => c.geometry === pushGeo || c.rotation.set(0, 0, 0));
    const holder = grp(g); g.rotation.y = Math.PI / 2; holder.rotation.z = a;
    g.position.x = 24.0;
    const col = mesh(collarGeo, M.roseBrushed, 22.3, 0, 0); col.rotation.y = Math.PI / 2; holder.add(col);
    P(id, name, groups, desc, holder, { pos: [0, 0, 0], L: 0, lp: 1, exv: [13 * Math.cos(a), 13 * Math.sin(a), 0], anchor: [25 * Math.cos(a), 25 * Math.sin(a), 0], side: 'both' });
    return g;
  };
  R.pushStart = mkPush('pusherStart', 'Start / stop pusher', 'Each press advances the column wheel one step, alternately coupling and uncoupling the chronograph.', 30, ['chrono', 'case']);
  R.pushReset = mkPush('pusherReset', 'Reset pusher', 'Drops the hammer onto the heart cams, snapping the chronograph hands back to zero.', -30, ['chrono', 'case']);
  R.pushGmt = mkPush('pusherGmt', 'Time-zone corrector', 'Each press moves the 24-hour hand forward by exactly one hour.', 150, ['gmt', 'case']);
  R.pushGmt.scale.set(0.55, 0.55, 0.7); R.pushGmt.position.x = 23.0;
  // repeater slide on the 9 o'clock flank
  const slide = grp(mesh(G.arcBandGeo(22.2, 23.3, 176 * D2R, 190 * D2R, 2.6, { bevel: 0.25 }), M.rose));
  for (let i = 0; i < 5; i++) slide.add(mesh(G.arcBandGeo(23.3, 23.5, (177.2 + i * 2.6) * D2R, (178.4 + i * 2.6) * D2R, 2.2), M.roseBrushed));
  P('repSlide', 'Repeater slide', ['repeater', 'case'], 'Sliding it along the case winds the small repeater spring and releases the strike train: the watch then chimes the time on its two gongs.', slide, { pos: [0, 0, 0], L: 0, lp: 1, exv: [-12, 0, 0], anchor: [-23.4, -1.2, 0], side: 'both' });
  R.repSlide = slide;

  // ---------------- strap ----------------
  const strapMat = new THREE.MeshStandardMaterial({ color: 0x9a6a48, roughness: 0.7, metalness: 0, map: strapTex || null });
  strapMat.userData.key = 'strap';
  const prof = [], N = 14;
  const cz = (y) => -0.9 - 0.0105 * (y - 21) ** 2, th = (y) => 2.9 - 1.0 * Math.min(1, (y - 21) / 30);
  for (let i = 0; i <= N; i++) { const y = 21 + i * 3.4; prof.push([y, cz(y) + th(y) / 2]); }
  for (let i = N; i >= 0; i--) { const y = 21 + i * 3.4; prof.push([y, cz(y) - th(y) / 2]); }
  const sg = G.polyGeo(prof, 22.2, { bevel: 0.5 }); sg.applyMatrix4(perm);
  const strap = grp(mesh(sg, strapMat), mesh(sg, strapMat)); strap.children[1].scale.y = -1;
  for (const sy of [-1, 1]) { const bar = mesh(new THREE.CylinderGeometry(0.5, 0.5, 23, 8).rotateZ(Math.PI / 2), M.steel, 0, sy * 23.6, -1.2); strap.add(bar); }
  P('strap', 'Alligator-pattern leather strap', ['case'], 'Hand-stitched leather strap on spring bars.', strap, { pos: [0, 0, 0], L: 0, lp: 3, anchor: [0, 34, -1], side: 'both' });
  R.strap = strap;
}
