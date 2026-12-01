import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadEnv } from './env.js';
import { buildCity, cp, Y2, RX, RZ } from './build.js';
import { buildProps, Fx } from './props.js';
import { loadArmy } from './army.js';
import { PHASES, ABOUT } from './story.js';

const $ = (s) => document.querySelector(s);
const q = new URLSearchParams(location.search);
const S = { frame: 0, t0: performance.now(), phase: 0, hour: PHASES[0].hour, hourTarget: PHASES[0].hour, view: 'fly', ready: false, playTime: false, labels: true, pr: Math.min(window.devicePixelRatio || 1, 1.25), dtAvg: 33, paused: false };
window.__SCENE_STATE__ = { frame: 0, t: 0, siege: { phase: PHASES[0].id, phaseIndex: 0, hour: S.hour, horseInsideWalls: false }, troops: { trojan: 0, greek: 0 } };

const renderer = new THREE.WebGLRenderer({ antialias: q.get('aa') === '1', powerPreference: 'high-performance' });
renderer.setPixelRatio(S.pr); renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = q.get('shadow') !== 'off'; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = q.get('shadow') === 'pcf' ? THREE.PCFShadowMap : THREE.BasicShadowMap;
$('#stage').appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9fb8d2);
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.7, 70000); camera.position.set(-990, 95, -1190); camera.lookAt(0, 30, 0);
const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enabled = false; controls.zoomSpeed = 0.9; controls.rotateSpeed = 0.55; controls.panSpeed = 0.8; controls.screenSpacePanning = false;

let env = null, city = null, props = null, army = null, fx = null; const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const setLoad = (msg, f) => { $('#loadmsg').textContent = msg; $('#loadbar i').style.width = Math.round(f * 100) + '%'; };

// ---------- camera views ----------
let VIEWS = {}; const cam = { tween: null, fly: null, focus: V3(0, 30, 0) };
function defineViews() {
  const H = env.H, W = env.W; const g = W.gates.west, gp = g.p, gn = g.n, gt = [-gn[1], gn[0]]; const at = (a, b, y) => { const x = gp[0] + gn[0] * a + gt[0] * b, z = gp[1] + gn[1] * a + gt[1] * b; return V3(x, H(x, z) + y, z); };
  const tw = city.posts.gateTowers.filter(p => p.gate === 'west'); const twr = V3((tw[2].x + tw[3].x) / 2, tw[2].y + 1.75, (tw[2].z + tw[3].z) / 2).add(V3(-gn[0] * 1.3, 0, -gn[1] * 1.3));
  const ts = city.towerS; const south = V3(ts.x - 1.5, ts.y + 1.75, ts.z + 2.5); const c = props.camp; const sm = props.shore(0.5); const campMid = V3(sm[0] - c.sea[0] * 60, 4, sm[1] - c.sea[1] * 60);
  const nwc = cp(238 * Math.PI / 180, 3); const nwTower = V3(nwc[0], 38.4 + 1.75, nwc[1]);
  const horse = () => { const p = army.horsePos || [campMid.x, campMid.z]; return V3(p[0], H(p[0], p[1]) + 5, p[1]); };
  const plazaT = V3(W.plaza[0], H(W.plaza[0], W.plaza[1]) + 4, W.plaza[1]);
  VIEWS = {
    walls: (ph) => ph === 2 ? { pos: nwTower, look: campMid.clone().setY(10), fp: true } : (ph >= 4 ? { pos: south, look: plazaT, fp: true } : { pos: twr, look: ph === 3 ? at(26, 3, 3) : at(88, -6, 1.5), fp: true }),
    plain: (ph) => ph === 2 ? { pos: horse().add(V3(c.sea[0] * 34 + c.dir[0] * 16, -1.5, c.sea[1] * 34 + c.dir[1] * 16)), look: horse() } : ph === 3 ? { pos: at(46, 13, 2.6), look: at(6, 0, 5.5) } : ph === 4 ? { pos: V3(W.plaza[0] - 30, plazaT.y - 0.5, W.plaza[1] + 24), look: horse() } : ph === 5 ? { pos: at(150, 40, 5), look: V3(-120, 34, 90) } : { pos: at(ph === 1 ? 196 : 126, 22, 3.0), look: at(ph === 1 ? 120 : 62, 0, 5) },
    above: (ph) => ph === 2 ? { pos: horse().add(V3(-150, 250, -250)), look: horse().add(V3(120, -5, 160)) } : ph >= 3 ? { pos: V3(-380, 215, 400), look: V3(-90, 28, 120) } : { pos: V3(-640, 215, -120), look: V3(-300, 12, 120) },
    camp: () => ({ pos: campMid.clone().add(V3(c.sea[0] * 150 + c.dir[0] * 120, 52, c.sea[1] * 150 + c.dir[1] * 120)), look: campMid }),
    citadel: () => ({ pos: V3(118, 62, 176), look: V3(0, 33, 22) }),
    horse: (ph) => ({ pos: horse().add(ph === 2 ? V3(c.sea[0] * 20 - 24, 4, c.sea[1] * 20 + 22) : V3(-26, 6, 24)), look: horse() }),
  };
  cam.flyPath = () => { const P = [V3(-1010, 96, -1215), V3(-820, 74, -1010), V3(-690, 60, -640), V3(-560, 48, -250), at(250, 30, 30), at(150, 26, 3.4)]; const L = [V3(-300, 20, -200), V3(-200, 20, -100), V3(-120, 26, -10), at(40, 0, 10), at(50, 0, 8), at(60, 0, 6)];
    return { pos: new THREE.CatmullRomCurve3(P, false, 'catmullrom', 0.5), look: new THREE.CatmullRomCurve3(L, false, 'catmullrom', 0.5), dur: 27, t: 0 }; };
}
const ease = (t) => t < 0 ? 0 : (t > 1 ? 1 : t * t * t * (t * (6 * t - 15) + 10));
function applyViewLimits(fp) { if (fp) { controls.minDistance = controls.maxDistance = 0.6; controls.minPolarAngle = 0.5; controls.maxPolarAngle = 2.4; controls.enablePan = false; controls.enableZoom = false; controls.rotateSpeed = -0.3; } else { controls.minDistance = 10; controls.maxDistance = 2600; controls.minPolarAngle = 0.08; controls.maxPolarAngle = 1.535; controls.enablePan = true; controls.enableZoom = true; controls.rotateSpeed = 0.55; } }
function goView(name, instant) {
  if (!S.ready) return; S.view = name; document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', b.dataset.v === name));
  if (name === 'fly') { cam.fly = cam.flyPath(); cam.tween = null; controls.enabled = false; camera.fov = 50; camera.updateProjectionMatrix(); $('#skip').style.display = 'block'; return; }
  $('#skip').style.display = 'none'; cam.fly = null; const v = VIEWS[name](S.phase); const look = v.fp ? v.pos.clone().add(v.look.clone().sub(v.pos).setLength(0.6)) : v.look.clone();
  const curLook = controls.target.clone(); if (cam.lastFp) curLook.copy(camera.position).add(camera.getWorldDirection(V3(0, 0, 0)).multiplyScalar(60));
  cam.track = (name === 'walls' && S.phase === 3);
  cam.tween = { p0: camera.position.clone(), l0: curLook, p1: v.pos.clone(), l1: look, lf: v.look.clone(), t: 0, dur: instant ? 0.01 : 2.2, fp: !!v.fp }; controls.enabled = false; camera.fov = 50; camera.updateProjectionMatrix();
}
function endFly() { if (!cam.fly) return; const dir = camera.getWorldDirection(V3(0, 0, 0)); cam.fly = null; $('#skip').style.display = 'none'; S.view = 'plain'; document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', b.dataset.v === 'plain'));
  const t = camera.position.clone().addScaledVector(dir, 110); t.y = env.H(t.x, t.z) + 4; controls.target.copy(t); applyViewLimits(false); cam.lastFp = false; controls.enabled = true; controls.update(); }
function updateCamera(dt) {
  if (cam.fly) { const f = cam.fly; f.t += dt; const u = ease(Math.min(1, f.t / f.dur)); const k = 0.08 + 0.92 * u; f.pos.getPoint(k, camera.position); const l = f.look.getPoint(k, V3(0, 0, 0)); camera.lookAt(l); cam.focus.copy(l); if (f.t >= f.dur) endFly(); return; }
  if (cam.tween) { const w = cam.tween; w.t += dt; const u = ease(w.t / w.dur); camera.position.lerpVectors(w.p0, w.p1, u); const mid = Math.sin(Math.PI * u) * Math.min(120, w.p0.distanceTo(w.p1) * 0.12); camera.position.y += mid;
    const l = (w.fp ? w.lf : w.l1); const lk = V3(0, 0, 0).lerpVectors(w.l0, l, u); camera.lookAt(lk); cam.focus.copy(w.fp ? w.p1 : w.l1);
    if (w.t >= w.dur) { controls.target.copy(w.l1); applyViewLimits(w.fp); cam.lastFp = w.fp; controls.enabled = true; cam.tween = null; controls.update(); } return; }
  if (cam.track && cam.lastFp && army.horsePos) { const hp = army.horsePos; tmpV.set(hp[0], env.H(hp[0], hp[1]) + 5, hp[1]).sub(camera.position).setLength(0.6); controls.target.copy(camera.position).add(tmpV); }
  controls.update(); const gy = env.H(camera.position.x, camera.position.z) + 1.3; if (camera.position.y < gy) camera.position.y = gy; if (!cam.lastFp) cam.focus.copy(controls.target); else cam.focus.copy(camera.position);
}

// ---------- labels ----------
const LAB = []; const labRoot = $('#labels');
function addLabel(kind, title, sub, pos, o = {}) { const el = document.createElement('div'); el.className = 'lab ' + kind; el.innerHTML = `<b>${title}</b>${sub ? `<span>${sub}</span>` : ''}`; labRoot.appendChild(el); LAB.push({ el, pos, kind, max: o.max || 900, min: o.min || 0, phases: o.phases, dyn: o.dyn, on: false }); }
function defineLabels() {
  const H = env.H, W = env.W; const g = W.gates.west; const P = (x, z, y) => V3(x, H(x, z) + y, z); const c = (deg, off, y) => { const p = cp(deg * Math.PI / 180, off); return V3(p[0], y, p[1]); };
  addLabel('arch', 'Citadel wall, Troy VI', 'sloping limestone face with vertical offsets', c(150, 3, 38.5), { max: 300 });
  addLabel('arch', 'South Gate VIT · Tower VIi', 'main gate; stelae at the tower foot', V3(city.towerS.x, city.towerS.y + 4, city.towerS.z), { max: 260 });
  addLabel('arch', 'East Gate VIS', 'entrance between overlapping walls', c(14, 6, 39.5), { max: 200 });
  addLabel('arch', 'North-east Bastion VIg', 'tower over the citadel’s well', V3(city.bastion.x, city.bastion.y + 4, city.bastion.z), { max: 300 });
  addLabel('arch', 'Gate VIU, walled up', 'blocked at the end of Troy VI', c(196, 5, 37.5), { max: 220 });
  addLabel('arch', 'House VIM', '', V3(city.buildings.VIM.x, city.buildings.VIM.y + 2.5, city.buildings.VIM.z), { max: 260 });
  addLabel('arch', 'Pillar House', '', V3(city.buildings.pillar.x, city.buildings.pillar.y + 2.5, city.buildings.pillar.z), { max: 260 });
  addLabel('recon', 'Palace (conjectural)', 'summit levelled in antiquity', V3(city.buildings.palace.x, city.buildings.palace.y + 3, city.buildings.palace.z), { max: 260 });
  addLabel('arch', 'Lower town', 'houses and streets traced 1988–2005', P(60, 330, 14), { max: 1300, min: 150 });
  { const d = W.ditch[Math.floor(W.ditch.length * 0.3)]; addLabel('arch', 'Rock-cut ditch', '3–4 m wide, causeways at the gates', P(d[0], d[1], 4), { max: 520 }); }
  addLabel('recon', 'Town wall and west gate', 'mudbrick on stone footing — reconstruction', V3(g.p[0], H(g.p[0], g.p[1]) + 15, g.p[1]), { max: 620, min: 30 });
  addLabel('arch', 'Scamander', 'Karamenderes', P(-1150, 250, 8), { max: 2600, min: 200 });
  addLabel('arch', 'Simois', 'Dümrek Su', P(260, -760, 8), { max: 2600, min: 200 });
  addLabel('arch', 'Bay of Troy', 'Late Bronze Age shoreline from sediment cores', V3(-1330, 6, -900), { max: 3200, min: 200 });
  { const s = props.shore(0.42); addLabel('epic', 'Greek camp and ships', 'Iliad: beached galleys, huts, wall and ditch', V3(s[0] - props.camp.sea[0] * 70, 22, s[1] - props.camp.sea[1] * 70), { max: 3000, min: 80, phases: [0, 1, 4, 5] }); addLabel('epic', 'The camp, abandoned and burnt', '', V3(s[0] - props.camp.sea[0] * 70, 22, s[1] - props.camp.sea[1] * 70), { max: 3000, min: 80, phases: [2, 3] }); }
  addLabel('epic', 'The fig tree', 'where the wall is easiest to scale (Il. 6.433)', V3(props.figTree[0], H(props.figTree[0], props.figTree[1]) + 9, props.figTree[1]), { max: 300, phases: [0, 1] });
  addLabel('epic', 'The Wooden Horse', 'Odyssey 8 · Little Iliad · Aeneid 2', V3(0, 0, 0), { max: 2600, phases: [2, 3, 4, 5], dyn: () => { const p = army.horsePos; return p ? V3(p[0], H(p[0], p[1]) + 11.5, p[1]) : null; } });
  addLabel('epic', 'Fleet sailing for Tenedos', '', V3(-1700, 20, -1750), { max: 5000, phases: [2] });
  addLabel('epic', 'Refugees leave for Mount Ida', '', P(W.gates.east.p[0] + 40, W.gates.east.p[1], 14), { max: 900, phases: [5] });
}
const tmpV = V3(0, 0, 0);
function updateLabels() {
  const w = window.innerWidth, h = window.innerHeight; const used = [];
  for (const L of LAB) { let show = S.labels && S.ready && (!L.phases || L.phases.includes(S.phase)); let x = 0, y = 0;
    if (show) { const p = L.dyn ? L.dyn() : L.pos; if (!p) show = false; else { const d = p.distanceTo(camera.position); if (d > L.max || d < L.min) show = false; else { tmpV.copy(p).project(camera); if (tmpV.z > 1 || tmpV.z < -1) show = false; else { x = (tmpV.x * 0.5 + 0.5) * w; y = (-tmpV.y * 0.5 + 0.5) * h; const lx = document.body.classList.contains('noinfo') ? 110 : 345; if (x < lx || x > w - 250 || y < 60 || y > h - 130) show = false; else { for (const u of used) if (Math.abs(u[0] - x) < 150 && Math.abs(u[1] - y) < 34) { show = false; break; } } } } } }
    if (show) { used.push([x, y]); L.el.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-100%)`; }
    if (show !== L.on) { L.on = show; L.el.style.opacity = show ? 1 : 0; } }
}

// ---------- UI ----------
const fmtHour = (h) => { const hh = Math.floor(h) % 24, mm = Math.floor((h - Math.floor(h)) * 60); return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'); };
function setPhase(k, keepView) {
  k = Math.max(0, Math.min(PHASES.length - 1, k)); S.phase = k; const P = PHASES[k]; army.setPhase(k); S.hourTarget = P.hour; S.hourAnim = true;
  document.querySelectorAll('#phases button').forEach((b, i) => b.classList.toggle('on', i === k));
  $('#ptitle').textContent = `${k + 1}. ${P.name}`; $('#pwhen').textContent = P.when; $('#pepic').textContent = P.epic; $('#parch').textContent = P.arch; $('#precon').textContent = P.recon;
  env.shadowDirty = true; if (!keepView && S.view !== 'fly') goView(S.view === 'camp' && k !== 0 && k !== 1 ? 'above' : S.view);
}
function buildUI() {
  const ph = $('#phases'); PHASES.forEach((P, i) => { const b = document.createElement('button'); b.innerHTML = `<i>${i + 1}</i>${P.short}`; b.title = P.name; b.onclick = () => { if (S.view === 'fly') { endFly(); S.view = 'plain'; } setPhase(i); }; ph.appendChild(b); });
  $('#prev').onclick = () => { if (S.view === 'fly') endFly(); setPhase(S.phase - 1); }; $('#next').onclick = () => { if (S.view === 'fly') endFly(); setPhase(S.phase + 1); };
  document.querySelectorAll('#views button').forEach(b => b.onclick = () => goView(b.dataset.v));
  const sl = $('#hour'); sl.addEventListener('input', () => { S.hour = S.hourTarget = parseFloat(sl.value); S.hourAnim = false; env.setHour(S.hour); $('#hourtxt').textContent = fmtHour(S.hour); });
  $('#playtime').onclick = () => { S.playTime = !S.playTime; $('#playtime').classList.toggle('on', S.playTime); $('#playtime').textContent = S.playTime ? '❚❚' : '▶'; };
  $('#lab').onclick = () => { S.labels = !S.labels; $('#lab').classList.toggle('on', S.labels); };
  $('#info-toggle').onclick = () => { document.body.classList.toggle('noinfo'); };
  $('#skip').onclick = () => endFly();
  $('#aphase').textContent = ABOUT.phase; $('#atext').textContent = ABOUT.text; $('#ascale').textContent = ABOUT.scale;
  const cancelFly = () => { if (cam.fly) endFly(); }; renderer.domElement.addEventListener('pointerdown', () => { cancelFly(); cam.track = false; window.focus(); $('#hint').classList.add('gone'); }); renderer.domElement.addEventListener('wheel', (e) => { cancelFly(); if (cam.lastFp && !cam.tween) { camera.fov = Math.max(22, Math.min(70, camera.fov + e.deltaY * 0.03)); camera.updateProjectionMatrix(); } }, { passive: true });
  window.addEventListener('keydown', (e) => { if (!S.ready) return; const k = e.key.toLowerCase(); if (k >= '1' && k <= '6') { if (cam.fly) endFly(); setPhase(parseInt(k) - 1); } else if (k === 'w') goView('walls'); else if (k === 'p') goView('plain'); else if (k === 'a') goView('above'); else if (k === 'c') goView('camp'); else if (k === 'h') goView('horse'); else if (k === 'f') goView('fly'); else if (k === 'l') $('#lab').click();
    else if (k === 'arrowright') { if (cam.fly) endFly(); setPhase(S.phase + 1); } else if (k === 'arrowleft') { if (cam.fly) endFly(); setPhase(S.phase - 1); } else if (k === ']' || k === '[') { S.hour = S.hourTarget = (S.hour + (k === ']' ? 0.5 : 23.5)) % 24; S.hourAnim = false; env.setHour(S.hour); } });
}
window.addEventListener('resize', () => { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight); });

// ---------- main loop ----------
let last = performance.now(), shadowT = 0, lastShadowFocus = V3(1e9, 0, 0), labT = 0, prT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const rdt = Math.min(0.25, (now - last) / 1000); last = now; const dt = Math.min(0.1, rdt); S.frame++; const t = (now - S.t0) / 1000; S.dtAvg += (rdt * 1000 - S.dtAvg) * 0.08;
  if (S.ready) {
    if (S.hourAnim) { let d = S.hourTarget - S.hour; if (d > 12) d -= 24; if (d < -12) d += 24; if (Math.abs(d) < 0.02) { S.hour = S.hourTarget; S.hourAnim = false; } else S.hour = (S.hour + d * Math.min(1, dt * 1.6) + 24) % 24; env.setHour(S.hour); }
    else if (S.playTime) { S.hour = (S.hour + dt * 0.5) % 24; S.hourTarget = S.hour; env.setHour(S.hour); }
    if (S.hourAnim || S.playTime) { $('#hour').value = S.hour.toFixed(2); $('#hourtxt').textContent = fmtHour(S.hour); }
    updateCamera(dt); camera.updateMatrixWorld();
    if (!S.paused) army.update(dt, camera);
    fx.mat.uniforms.uScale.value = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360)); const lk = 0.12 + 0.88 * env.dayK; fx.mat.uniforms.uLight.value.setRGB(lk, lk, lk * 1.02); fx.update(dt, camera.position);
    env.update(t, camera);
    // static shadow map: refresh when the sun or the area of interest changes (and while the horse moves)
    shadowT -= dt; const fmove = cam.focus.distanceTo(lastShadowFocus); if (shadowT <= 0 && (env.shadowDirty || fmove > 70 || army.horseMoving)) { env.shadowFocus.set(Math.round(cam.focus.x / 20) * 20, 20, Math.round(cam.focus.z / 20) * 20); const far = cam.lastFp || camera.position.distanceTo(cam.focus) < 500; if (!far) env.shadowFocus.lerp(V3(camera.position.x, 20, camera.position.z), 0.25); lastShadowFocus.copy(cam.focus); env.placeShadow(); shadowT = army.horseMoving ? 0.6 : 0.35; }
    if (--labT <= 0) { updateLabels(); labT = 2; }
    // dynamic resolution keeps software renderers interactive
    prT += rdt; if (prT > 1.5 && S.frame > 40 && !S.prLock) { prT = 0; const maxPr = Math.min(window.devicePixelRatio || 1, 1.25); let pr = S.pr; if (S.dtAvg > 85 && pr > 0.6) pr = Math.max(0.6, pr - 0.1); else if (S.dtAvg < 42 && pr < maxPr) pr = Math.min(maxPr, pr + 0.1); if (pr !== S.pr) { S.pr = pr; renderer.setPixelRatio(pr); } }
  }
  renderer.render(scene, camera);
  window.__SCENE_STATE__ = { frame: S.frame, t, siege: { phase: PHASES[S.phase].id, phaseIndex: S.phase, phaseName: PHASES[S.phase].name, hour: Math.round(S.hour * 100) / 100, horseInsideWalls: !!(army && army.horseInside) }, troops: { trojan: army ? army.counts.trojan : 0, greek: army ? army.counts.greek : 0 },
    view: S.view, ready: S.ready, fps: Math.round(1000 / S.dtAvg), pixelRatio: S.pr, troyPhase: 'Troy VIIa (VIi), c. 1180 BCE', draw: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles } };
}
requestAnimationFrame(frame);

(async () => {
  try {
    buildUI(); setLoad('Shaping the plain of the Scamander…', 0.1);
    env = await loadEnv(scene, renderer); setLoad('Raising the walls of Troy…', 0.4); await new Promise(r => setTimeout(r, 0));
    city = buildCity(scene, env); setLoad('Beaching the ships…', 0.6); await new Promise(r => setTimeout(r, 0));
    props = buildProps(scene, env, city); fx = new Fx(scene); setLoad('Mustering the armies…', 0.8);
    army = await loadArmy(scene, env, city, props, fx); defineViews(); defineLabels();
    const p0 = parseInt(q.get('phase') || '0'); S.ready = true; setPhase(p0, true); S.hour = S.hourTarget; S.hourAnim = false; if (q.get('hour')) { S.hour = S.hourTarget = parseFloat(q.get('hour')); } env.setHour(S.hour); $('#hour').value = S.hour; $('#hourtxt').textContent = fmtHour(S.hour);
    const v0 = q.get('view') || 'fly'; if (v0 === 'fly') goView('fly'); else goView(v0, true);
    if (q.get('cam')) { const c = q.get('cam').split(',').map(Number); cam.tween = null; cam.fly = null; camera.position.set(c[0], c[1], c[2]); controls.target.set(c[3], c[4], c[5]); applyViewLimits(false); controls.enabled = true; controls.update(); S.view = 'free'; }
    setLoad('Ready', 1); const done = () => { document.body.classList.add('ready'); }; let fired = false; THREE.DefaultLoadingManager.onLoad = () => { if (!fired) { fired = true; done(); env.shadowDirty = true; } }; setTimeout(() => { if (!fired) { fired = true; done(); } }, 2500);
    window.__TROY__ = { S, env, city, props, army, fx, scene, camera, controls, setPhase, goView, renderer };
  } catch (e) { console.error(e); setLoad('Could not start: ' + e.message, 1); }
})();
