// The hero mitochondrion: membranes, slice-open view, respiratory chain (complexes I-IV, Q, cytochrome c),
// proton gradient in the crista lumen (= intermembrane space) and the rotary ATP synthase.
import * as THREE from 'three';
import { C } from './config.js';
import { makeMat } from './materials.js';
import { MOL, MolPool, Glyphs, protonTexture, electronTexture } from './molecules.js';
import { makeLipidPatch, cullPatch } from './world.js';
import { Anims, OU, ease, clamp, lerp, smoothstep, gauss, mulberry32 } from './util.js';

const V3 = THREE.Vector3, X = C.X, L = C.LUMEN, TH = C.M.TH;
MOL.QH2 = { ...MOL.Q, label: 'QH₂', lc: '#fff7c0', em: 0x4a3c00 };
const T_NADH = 2.6, T_FADH = 5.2, BG_PUMP = 15, N_SYN = 6, W_MAX = 0.36, LEAK = 1.2;
const D3 = new V3(X.c3 + 2.7, -9.7, 0.5), D4 = new V3(X.c4 + 0.6, -9.5, 0.5);
const QDOCK = { c1: new V3(X.c1 + 10.6, 0.2, 1.3), c2: new V3(X.c2 + 4.5, 0.2, 1.3), c3: new V3(X.c3 - 7.3, -0.5, 1.3) };
const QSITE = { c1: new V3(X.c1 + 6.2, 0.6, 0), c2: new V3(X.c2 + 1.6, 0.8, 0) };
const EPATH = {
  c1: [[X.c1 + 12.6, 17.0], [X.c1 + 10.6, 14.2], [X.c1 + 8.6, 9.6], [X.c1 + 7.2, 5.0], [X.c1 + 6.2, 0.6]],
  c2: [[X.c2 - 3.4, 12.4], [X.c2 - 0.6, 10.2], [X.c2 + 0.5, 5.4], [X.c2 + 1.6, 0.8]],
  c3: [[X.c3 - 5.0, -0.6], [X.c3 - 1.5, -2.2], [X.c3 + 1.6, -4.4], [X.c3 + 2.7, -6.8]],
  c4: [[X.c4 + 0.6, -7.4], [X.c4 + 0.5, -4.6], [X.c4 + 0.1, -1.6], [X.c4 + 0.4, 0.0]],
};
const O2SITE = new V3(X.c4 + 2.0, 1.4, 3.9);
const AS0 = new V3(X.as, 0, 0), RHO = -Math.PI / 6, ORDER = [2, 0, 1], RIDE_R = 4.45;
const MOUTH = new V3(X.as + 4.4, -6.2, -1.0), EXITP = new V3(X.as + 4.6, 7.2, 1.6);
const tmp = new V3(), tmp2 = new V3();
function pathAt(path, u, out) { const f = clamp(u, 0, 1) * (path.length - 1); const i = Math.min(path.length - 2, Math.floor(f)), t = f - i; out.x = lerp(path[i][0], path[i + 1][0], t); out.y = lerp(path[i][1], path[i + 1][1], t); return out; }
function moveToward(p, target, speed, dt) { const dx = target.x - p.x, dy = target.y - p.y, dz = target.z - p.z; const d = Math.hypot(dx, dy, dz); const s = speed * dt; if (d <= s || d < 1e-4) { p.x = target.x; p.y = target.y; p.z = target.z; return true; } const k = s / d; p.x += dx * k; p.y += dy * k; p.z += dz * k; return false; }

export class Mito {
  constructor(ctx, pool, fx) {
    this.ctx = ctx; this.pool = pool; this.fx = fx; const { scene, models, mitoGeo: mito, tex } = ctx; const M = C.M;
    this.anims = new Anims(); this.oxygen = true; this.activity = 1; this.time = 0;
    this.group = new THREE.Group(); scene.add(this.group); this.hero = new THREE.Group(); scene.add(this.hero); this.pool = pool = new MolPool(this.hero);
    this.stats = { atp: 0, rotations: 0, pumped: { c1: 0, c3: 0, c4: 0 }, pairs: 0, nadh: 0, fadh2: 0, o2: 0, water: 0, rate: 0, atpRate: 0, lastFlow: 0, stalled: false };

    // ------------------------------------------------------------ membranes
    this.clip = { value: 1e9 }; this.slice = 0; this.sliceTarget = 0; this.partInner = { value: 0 };
    const ts = M.TILE / 28;
    const TONE = [0x9a6a86, 0xffffff];      // lumen / intermembrane side is cooler and darker than the matrix side
    const inner = (front, textured = true) => makeMat({ vertexColors: true, side: THREE.DoubleSide, tint: 0xe39a55, map: textured ? tex.lipid : null, texScale: ts, rim: 0.4, spec: 0.14, tone: TONE,
      clipZ: front, clipUniform: this.clip, hole: front ? this._hole(17.6) : undefined });
    const outer = (front, textured) => makeMat({ vertexColors: true, side: THREE.DoubleSide, tint: textured ? 0xd67c45 : 0xc9713d, map: textured ? tex.lipid : null, texScale: ts, rim: 0.6, spec: 0.14,
      clipZ: front, clipUniform: this.clip, hole: front ? this._hole(19.6) : undefined });
    this.front = new THREE.Group(); this.group.add(this.front); this.holes = [];
    this.innerMeshes = [new THREE.Mesh(mito.inner_front, inner(true)), new THREE.Mesh(mito.inner_back, inner(false))];
    this.innerBackMats = { near: this.innerMeshes[1].material, far: inner(false, false) };
    this.outerMeshes = [new THREE.Mesh(mito.outer_front, outer(true, false)), new THREE.Mesh(mito.outer_back, outer(false, false))];
    this.outerMats = { far: this.outerMeshes.map(m => m.material), near: [outer(true, true), outer(false, true)] };
    this.front.add(this.innerMeshes[0], this.outerMeshes[0]); this.group.add(this.innerMeshes[1], this.outerMeshes[1]);
    const cutMat = makeMat({ map: tex.cut, mapRGB: true, tint: 0xffd9b0, side: THREE.DoubleSide, rim: 0, spec: 0.04 });
    this.cuts = new THREE.Group(); this.cuts.add(new THREE.Mesh(mito.cut_inner, cutMat));
    const cutOut = makeMat({ map: tex.cut, mapRGB: true, tint: 0xf0b48a, side: THREE.DoubleSide, rim: 0, spec: 0.04 }); this.cuts.add(new THREE.Mesh(mito.cut_outer, cutOut));
    this.group.add(this.cuts);
    this.group.add(new THREE.Mesh(mito.hero_matrix_face, makeMat({ side: THREE.DoubleSide, tint: 0xe39a55, map: tex.lipid, texScale: ts, rim: 0.35, spec: 0.16 })));
    this.group.add(new THREE.Mesh(mito.hero_lumen_face, makeMat({ side: THREE.DoubleSide, tint: 0x8f6079, map: tex.lipid, texScale: ts, rim: 0.3, spec: 0.1 })));

    // lipid patches where the camera crosses the outer and inner membranes
    const pors = [{ x: 0, y: 0, r: 6.4 }, { x: -13, y: 11.5, r: 6.4 }, { x: 12.5, y: -12, r: 6.4 }];
    this.patches = new THREE.Group(); this.front.add(this.patches);
    const po = makeLipidPatch({ hw: 21, hh: 21, curveR: M.RO, exclude: pors, seed: 11, tintOut: 0xc98556, tintIn: 0xb9764b, backTint: 0xa8643a }); this.patchOuter = po;
    po.position.set(C.ENTRY.x, C.ENTRY.y, M.RO); this.patches.add(po);
    const porMat = makeMat({ vertexColors: true, tint: 0x9fd0c0, rim: 0.4 });
    for (const p of pors) { const m = new THREE.Mesh(models.porin, porMat); m.position.set(C.ENTRY.x + p.x, C.ENTRY.y + p.y, Math.sqrt(M.RO * M.RO - p.x * p.x)); m.rotation.x = Math.PI / 2; this.patches.add(m); }
    const pi = makeLipidPatch({ hw: 21, hh: 19, curveR: M.RI, seed: 12, tintOut: 0xcc8f52, tintIn: 0xbf8048, part: this.partInner, backTint: 0xac6f3e }); this.patchInner = pi;
    pi.position.set(C.ENTRY.x, C.ENTRY.y, M.RI); this.patches.add(pi);

    // ------------------------------------------------------------ distant machines on the cristae (instanced, low detail)
    this._buildDecor(models);

    // ------------------------------------------------------------ hero machines (centred on the cut plane)
    const mk = (name, x) => { const mat = makeMat({ vertexColors: true, rim: 0.5 }); const m = new THREE.Mesh(models[name], mat); m.position.set(x, 0, 0); this.hero.add(m); return { mesh: mat && m, mat, pulse: 0 }; };
    this.c1 = Object.assign(mk('c1', X.c1), { busy: false, hold: null, stall: 0 });
    this.c2 = Object.assign(mk('c2', X.c2), { busy: false, hold: null });
    this.c3 = Object.assign(mk('c3', X.c3), { held: [], sending: false });
    this.c4 = Object.assign(mk('c4', X.c4), { held: [], o2: null, o2mol: null, inbound: false, busy: false, receiving: false });
    const as = new THREE.Group(); as.position.copy(AS0); this.hero.add(as); this.as = as;
    this.statorMat = makeMat({ vertexColors: true, rim: 0.5 }); as.add(new THREE.Mesh(models.as_stator, this.statorMat));
    this.rotor = new THREE.Mesh(models.as_rotor, makeMat({ vertexColors: true, rim: 0.5 })); as.add(this.rotor);
    const f1 = new THREE.Group(); f1.rotation.y = RHO; as.add(f1);
    f1.add(new THREE.Mesh(models.as_alpha, makeMat({ vertexColors: true, rim: 0.5 })));
    this.betas = [0, 1, 2].map(k => {
      const mat = makeMat({ vertexColors: true, tint: 0x8fd14f, rim: 0.5 }); const m = new THREE.Mesh(models.as_beta, mat); m.rotation.y = k * 2 * Math.PI / 3; f1.add(m);
      const ang = k * 2 * Math.PI / 3 + RHO; const out = new V3(Math.cos(ang), 0, -Math.sin(ang));
      return { mesh: m, mat, out, site: new V3().copy(AS0).addScaledVector(out, 6.1).add(new V3(0, 17.2, 0)), state: 'L', mols: [], glow: 0, open: 0 };
    });
    this.phi = 0.2; this.omega = 0; this.rotorWob = new OU(1, 0.08, 0.035);

    // ------------------------------------------------------------ particles
    this.H = new Glyphs(this.group, 360, protonTexture(), { size: 2.9, maxPx: 60, minPx: 5 });
    this.HT = new Glyphs(this.hero, 96, protonTexture(), { size: 2.6, maxPx: 60, minPx: 4, depthTest: false, renderOrder: 7 });
    this.EG = new Glyphs(this.hero, 64, electronTexture(), { size: 1.9, maxPx: 52, minPx: 4, depthTest: false, renderOrder: 8, color: 0xffffff });
    this.lumen = []; this.matrixH = []; this.ims = [];
    for (let i = 0; i < 74; i++) this._addLumen(lerp(L.x0, L.x1, Math.random()), lerp(L.y0, L.y1, Math.random()), lerp(L.z0, L.z1, Math.random()), 1);
    const rng = mulberry32(5);
    for (let i = 0; i < 56; i++) {      // protons seen in the intermembrane gap when we cross it
      const x = (rng() - 0.5) * 150, r = lerp(M.RI + 5, M.RO - 5, rng()); const p = this.H.add(x, lerp(-10, 74, rng()), Math.sqrt(r * r - x * x)); p.s = 0.8; p.ph = rng() * 6.28; p.x0 = p.x; p.y0 = p.y; p.z0 = p.z; this.ims.push(p);
    }
    this.riders = new Array(8).fill(null);
    for (let i = 1; i < 8; i++) { this.riders[i] = this.HT.add(); }

    // carriers
    this.qs = ['c1', 'c1', 'c2'].map((home, i) => {
      const m = pool.get('Q'); const p = QDOCK[home].clone(); p.x -= i === 1 ? 3.6 : 0; p.y += i === 1 ? 1.1 : 0;
      return { m, home, p, state: 'home', pair: null, seq: 0, idx: i, ou: new OU(2, 0.15, 0.25) };
    });
    this.cyts = [0, 1, 2, 3].map(i => {
      const mat = makeMat({ vertexColors: true, rim: 0.5 }); const mesh = new THREE.Mesh(models.cytc, mat); this.hero.add(mesh);
      const p = new V3(lerp(D3.x, D4.x, i / 3), -12.5, 0.5);
      return { mesh, mat, p, red: i >= 2, e: null, seq: i, ou: new OU(3, 0.12, 0.35), busy: false };
    });
    for (const c of this.cyts) if (c.red) { c.e = this.EG.add(); }
    this.seq = 10;
    this.nadhT = 0.6; this.fadhT = 1.8; this.bgAcc = 0; this.synAcc = 0; this.leakAcc = 0; this.waiting = [];
    this.o2s = []; for (let i = 0; i < 5; i++) this._spawnO2(true);
    this.flying = [];   // free molecules drifting away (NAD+, FAD, H2O, ATP)
    this.rateWin = [];
    this.anchors = {
      c1: new V3(X.c1 + 9, 19.5, 0), c2: new V3(X.c2, 15.5, 0), c3: new V3(X.c3, 14.8, 0), c4: new V3(X.c4, 7.6, 0), as: new V3(X.as, 23.5, 0),
      q: this.qs[0].p, cytc: this.cyts[0].p, lumen: new V3(-52, -17, -1), matrix: new V3(-20, 34, -30), membrane: new V3(-126, 0, 0), rim: new V3(C.M.RIM + 2, -16, 0),
      f1: new V3(X.as - 4, 17, 5), ring: new V3(X.as - 3.5, -1.5, 3.6), stator: new V3(X.as + 8.2, 9, 0),
    };
    this.update(0.001, { position: new V3(0, 0, 500) });
  }

  _hole(hh) { const h = new THREE.Vector4(C.ENTRY.x, C.ENTRY.y, 19.6, hh); this.holes.push(h); return h; }

  _buildDecor(models) {
    const rng = mulberry32(31); const M = C.M; const items = { lod_as: [], lod_rotor: [], lod_c1: [], lod_c2: [], lod_c3: [], lod_c4: [] }; this.rotorInst = [];
    const corridor = (x, y, z) => z > 70 && Math.abs(x - C.ENTRY.x) < 44;
    const put = (type, x, y, z, flip) => { if (corridor(x, y, z)) return; const it = { x, y, z, flip, rot: (type === 'lod_as' || type === 'lod_rotor') ? 0 : (rng() < 0.5 ? 0 : Math.PI) + (rng() - 0.5) * 0.5, ph: rng() * 6.28 }; items[type].push(it); if (type === 'lod_as') items.lod_rotor.push({ ...it }); };
    const zmax = (x) => Math.sqrt(Math.max(0, (M.RI - 16) ** 2 - x * x));
    const sheet = (y, flip, dir, zs, zsyn) => {      // dir=+1: rim on the +x side (hero-like), -1: mirrored
      for (const z of zs) {
        const jz = () => z + (rng() - 0.5) * 9; const jx = (x) => dir * x + (rng() - 0.5) * 12;
        for (const [t, x] of [['lod_c1', X.c1], ['lod_c2', X.c2], ['lod_c3', X.c3], ['lod_c4', X.c4]]) { const xx = jx(x), zz = jz(); if (Math.abs(zz) < zmax(xx)) put(t, xx, y, zz, flip); }
      }
      for (const z of zsyn) { const xx = dir * (X.as + 8 + (rng() - 0.5) * 4); if (Math.abs(z) < zmax(xx)) put('lod_as', xx, y, z, flip); }
    };
    const hy = 0;
    sheet(hy, false, 1, [-54, -100, 40, 84, 128], [-32, -60, -90, 26, 52, 80, 108]);        // hero crista, top sheet
    sheet(hy - 2 * M.hc, true, 1, [-34, 44], [-44, -88, 40]);                                // hero crista, bottom sheet
    sheet(hy + M.DY - 2 * M.hc, true, -1, [-90, -36, 24, 84], [-96, -50, 28, 76]);           // crista above (its lower face)
    sheet(hy - M.DY, false, -1, [-40], [-70, -20]);                                          // crista below (its upper face)
    this.decor = { back: new THREE.Group(), front: new THREE.Group() }; this.group.add(this.decor.back); this.front.add(this.decor.front);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new V3(1, 1, 1), p = new V3();
    const tints = { lod_as: 0xffffff, lod_rotor: 0xffffff, lod_c1: 0xffffff, lod_c2: 0xffffff, lod_c3: 0xffffff, lod_c4: 0xffffff };
    for (const type of Object.keys(items)) {
      for (const half of ['back', 'front']) {
        const list = items[type].filter(it => half === 'front' ? it.z > 0 : it.z <= 0); if (!list.length) continue;
        const im = new THREE.InstancedMesh(models[type], makeMat({ vertexColors: true, tint: tints[type], rim: 0.4, clipZ: half === 'front', clipUniform: this.clip }), list.length);
        list.forEach((it, i) => { e.set(it.flip ? Math.PI : 0, it.rot, 0, 'XYZ'); q.setFromEuler(e); p.set(it.x, it.y, it.z); m4.compose(p, q, s); im.setMatrixAt(i, m4); it.i = i; });
        im.frustumCulled = false; this.decor[half].add(im);
        if (type === 'lod_rotor') this.rotorInst.push({ im, list });
      }
    }
    this._m4 = m4; this._q = q; this._e = e;
  }

  // ---------------------------------------------------------------- particles helpers
  _addLumen(x, y, z, a = 0) { const p = this.H.add(x, y, z); p.a = a; p.vx = gauss() * 12; p.vy = gauss() * 8; p.vz = gauss() * 12; p.fade = 1; this.lumen.push(p); return p; }
  get nH() { return this.lumen.length; }
  get gradient() { return clamp(this.lumen.length / C.N_MAX, 0, 1); }
  _removeLumen(pred) {
    const l = this.lumen; if (!l.length) return null; let i = -1;
    if (pred) { let bd = 1e9; for (let k = 0; k < l.length; k++) { const d = pred(l[k]); if (d < bd) { bd = d; i = k; } } } else i = Math.floor(Math.random() * l.length);
    const p = l[i]; l[i] = l[l.length - 1]; l.pop(); return p;
  }
  // a proton pumped across the membrane through a complex, ending up in the lumen
  _pump(x, delay, who) {
    this.anims.wait(delay, () => {
      const t = this.HT.add(x, 8.5, 0.4); t.a = 0;
      this.anims.add(0.62, u => { const e2 = ease.io(u); t.y = lerp(8.5, -5.6, e2); t.a = Math.min(1, u * 5); t.s = 1 + 0.25 * Math.sin(u * Math.PI); }, () => {
        this.HT.remove(t); const p = this._addLumen(x + gauss() * 0.4, -5.8, -1.4 - Math.random() * 2.5, 1); p.vy = -26 - Math.random() * 14; p.vz = -8 - Math.random() * 20;
      });
    });
  }
  _pulse(c, v = 1) { c.pulse = Math.max(c.pulse, v); }
  _pair() { return [this.EG.add(), this.EG.add()]; }
  _setPair(pr, x, y, z = 0) { pr[0].x = x - 0.62; pr[0].y = y; pr[0].z = z; pr[1].x = x + 0.62; pr[1].y = y + 0.25; pr[1].z = z; }
  _fly(m, vel, dur = 2.0, sigma = 7) { this.flying.push({ m, p: m.group.position.clone(), v: vel, t: 0, dur, ou: new OU(3, 0.12, sigma) }); }
  _spawnO2(initial) {
    const m = this.pool.get('O2'); const home = new V3(X.c4 + lerp(-22, 30, Math.random()), lerp(9, 30, Math.random()), lerp(2, 20, Math.random()));
    const o = { m, home, p: home.clone().add(new V3(gauss() * 3, gauss() * 3 + (initial ? 0 : 12), gauss() * 3)), ou: new OU(3, 0.35, 9), age: initial ? 1 : 0, out: false, taken: false };
    this.o2s.push(o); return o;
  }
  setOxygen(on) { this.oxygen = on; if (!on) for (const o of this.o2s) if (!o.taken) o.out = true; }
  nudge(what) { if (what === 'nadh') this.nadhT = Math.min(this.nadhT, 0.25); if (what === 'fadh2') this.fadhT = Math.min(this.fadhT, 0.25); }
  setSliced(on, instant = false) { this.sliceTarget = on ? 1 : 0; if (instant) this.slice = this.sliceTarget; }

  // ---------------------------------------------------------------- sources
  _spawnNADH() {
    const c = this.c1; c.busy = true; const dock = tmp.set(EPATH.c1[0][0] + 0.8, EPATH.c1[0][1] + 1.6, 1.2).clone();
    let m, from; const w = this.waiting.shift();
    if (w) { m = w.m; from = w.p.clone(); } else { m = this.pool.get('NADH'); from = dock.clone().add(new V3(8 + Math.random() * 16, 13 + Math.random() * 9, 6 + Math.random() * 10)); }
    this.anims.add(1.05, u => { const e2 = ease.io(u); m.group.position.lerpVectors(from, dock, e2); m.group.position.y += Math.sin(u * Math.PI) * 2.2; m.group.scale.setScalar(Math.min(1, 0.3 + u * 3)); }, () => {
      const pr = this._pair(); this.fx.flash(dock, 4.5, 0.3); this.pool.setType(m, 'NAD'); this.stats.nadh++;
      this._fly(m, new V3(6 + Math.random() * 5, 8 + Math.random() * 4, 6 + Math.random() * 5), 2.0);
      this.anims.add(0.78, u => { pathAt(EPATH.c1, ease.io(u), tmp); this._setPair(pr, tmp.x, tmp.y); }, () => { c.hold = pr; });
    });
  }
  _spawnFADH2() {
    const c = this.c2; c.busy = true; const dock = new V3(EPATH.c2[0][0] - 1.0, EPATH.c2[0][1] + 1.4, 1.6);
    const m = this.pool.get('FADH2'); const from = dock.clone().add(new V3(-8 - Math.random() * 12, 12 + Math.random() * 8, 6 + Math.random() * 10));
    this.anims.add(1.05, u => { const e2 = ease.io(u); m.group.position.lerpVectors(from, dock, e2); m.group.position.y += Math.sin(u * Math.PI) * 2.2; m.group.scale.setScalar(Math.min(1, 0.3 + u * 3)); }, () => {
      const pr = this._pair(); this.fx.flash(dock, 4.5, 0.3); this.pool.setType(m, 'FAD'); this.stats.fadh2++;
      this._fly(m, new V3(-6 - Math.random() * 5, 8 + Math.random() * 4, 6 + Math.random() * 5), 2.0);
      this.anims.add(0.6, u => { pathAt(EPATH.c2, ease.io(u), tmp); this._setPair(pr, tmp.x, tmp.y); }, () => { c.hold = pr; });
    });
  }

  // ---------------------------------------------------------------- main update
  update(dt, camera) {
    const st = this.stats; this.time += dt; const g0 = this.gradient;
    this.anims.update(dt);
    this.activity = clamp(this.activity + (this.oxygen ? dt / 1.5 : -dt / 1.0), 0, 1);
    const bp = 1 - smoothstep(0.8, 1.0, g0);

    // ---- substrates arrive (respiratory control: a steep gradient slows the pumps)
    this.nadhT -= dt * bp; this.fadhT -= dt * bp;
    if (!this.c1.busy && this.nadhT <= 0) { this._spawnNADH(); this.nadhT = T_NADH * (0.8 + 0.4 * Math.random()); }
    if (!this.c2.busy && this.fadhT <= 0) { this._spawnFADH2(); this.fadhT = T_FADH * (0.8 + 0.4 * Math.random()); }
    // NADH with nowhere to unload piles up beside complex I when the chain is blocked
    this.c1.stall = this.c1.hold ? this.c1.stall + dt : 0;
    if (this.c1.stall > 3.5 && this.waiting.length < 3 && (this.c1.stall - 3.5) > this.waiting.length * 2.2) {
      const m = this.pool.get('NADH'); const k = this.waiting.length; const p = new V3(X.c1 + 20 + k * 5.5, 24 - k * 2.5, 5 + k * 2); m.group.position.copy(p).add(new V3(10, 12, 6));
      const w = { m, p: m.group.position, home: p, ou: new OU(3, 0.2, 5) }; this.waiting.push(w);
    }
    for (const w of this.waiting) { const v = w.ou.step(dt); w.p.x += ((w.home.x - w.p.x) * 1.4 + v[0]) * dt; w.p.y += ((w.home.y - w.p.y) * 1.4 + v[1]) * dt; w.p.z += ((w.home.z - w.p.z) * 1.4 + v[2]) * dt; }

    // ---- ubiquinone shuttles electron pairs from I and II to III inside the membrane
    let loadedAhead = this.qs.filter(q => q.state === 'toC3').sort((a, b) => a.seq - b.seq);
    for (const q of this.qs) {
      const n = q.ou.step(dt); let target;
      if (q.state === 'home') {
        target = tmp.copy(QDOCK[q.home]); if (q.idx === 1 && this.qs[0].state === 'home') { target.x -= 3.6; target.y += 1.1; }
        const arrived = moveToward(q.p, target, 58, dt); const c = this[q.home];
        if (arrived && c.hold && !q.taking && (q.idx !== 1 || this.qs[0].state !== 'home')) {
          q.taking = true; const pr = c.hold; c.hold = null; const site = QSITE[q.home]; const who = q.home;
          this.anims.add(0.26, u => { this._setPair(pr, lerp(site.x, q.p.x, u), lerp(site.y, q.p.y + 1.1, u), lerp(0, q.p.z, u)); }, () => {
            q.taking = false; q.pair = pr; q.state = 'toC3'; q.seq = this.seq++; this.pool.setType(q.m, 'QH2'); c.busy = false; this._pulse(c);
            if (who === 'c1') { [X.c1 - 12.6, X.c1 - 7.6, X.c1 - 2.6, X.c1 + 2.4].forEach((x, i) => this._pump(x, i * 0.11, 'c1')); st.pumped.c1 += 4; this.fx.text('4 H⁺', new V3(X.c1 - 5, -9, 3), '#ff8fc0', -3.5, 1.3, 2.2); }
            else this.fx.text('0 H⁺', new V3(X.c2, -7.5, 3), '#c9b8e8', -3, 1.3, 2.0);
          });
        }
      } else if (q.state === 'toC3') {
        const k = loadedAhead.indexOf(q); target = tmp.copy(QDOCK.c3); target.x -= 3.5 * k; target.y += k ? (k % 2 ? 1.1 : -1.1) : 0;
        const arrived = moveToward(q.p, target, 58, dt);
        if (arrived && k === 0 && this.c3.held.length === 0 && !this.c3.loading) {
          this.c3.loading = true; const pr = q.pair; q.pair = null; q.state = 'return'; this.pool.setType(q.m, 'Q');
          this.anims.add(0.26, u => { this._setPair(pr, lerp(q.p.x, EPATH.c3[0][0], u), lerp(q.p.y + 1.1, EPATH.c3[0][1], u), lerp(q.p.z, 0, u)); }, () => {
            this.c3.loading = false; this.c3.held = [pr[0], pr[1]]; this._pulse(this.c3);
            [X.c3 - 4.6, X.c3 - 1.6, X.c3 + 1.6, X.c3 + 4.6].forEach((x, i) => this._pump(x, i * 0.1, 'c3')); st.pumped.c3 += 4; this.fx.text('4 H⁺', new V3(X.c3, -13.5, 3), '#ff8fc0', -3.5, 1.3, 2.2);
          });
        }
      } else if (q.state === 'return') { target = tmp.copy(QDOCK[q.home]); target.y = 0.9; if (moveToward(q.p, target, 58, dt)) q.state = 'home'; }
      q.m.group.position.set(q.p.x, q.p.y + n[0] * 0.6, q.p.z + n[1] * 0.4);
      if (q.pair && !q.taking) this._setPair(q.pair, q.p.x, q.p.y + 1.15 + n[0] * 0.6, q.p.z + 0.3);
    }

    // ---- cytochrome c ferries single electrons from III to IV along the lumen side
    const c3 = this.c3, c4 = this.c4;
    const ox = this.cyts.filter(c => !c.red && !c.busy).sort((a, b) => a.seq - b.seq), red = this.cyts.filter(c => c.red && !c.busy).sort((a, b) => a.seq - b.seq);
    for (const c of this.cyts) {
      const n = c.ou.step(dt);
      if (!c.busy) {
        const list = c.red ? red : ox, k = list.indexOf(c), dock = c.red ? D4 : D3;
        const target = tmp.set(dock.x + (c.red ? -4.3 : -4.3) * k, dock.y - 1.3 * k - (k ? 1.4 : 0), dock.z - 1.6 * k);
        if (Math.abs(target.x - c.p.x) > 5) { tmp2.set(c.p.x + Math.sign(target.x - c.p.x) * 5, -14.2, 0.2); moveToward(c.p, tmp2, 72, dt); }
        else {
          const arrived = moveToward(c.p, target, 40, dt);
          if (arrived && k === 0) {
            if (!c.red && c3.held.length && !c3.sending) {           // take one electron from complex III
              c3.sending = true; c.busy = true; const e = c3.held.pop(); const sx = e.x, sy = e.y;
              this.anims.add(0.42, u => { const e2 = ease.io(u); pathAt(EPATH.c3, e2, tmp2); e.x = lerp(sx, tmp2.x, Math.min(1, u * 3)); e.y = lerp(sy, tmp2.y, Math.min(1, u * 3)); if (u > 0.82) { const v = (u - 0.82) / 0.18; e.x = lerp(tmp2.x, c.p.x, v); e.y = lerp(tmp2.y, c.p.y + 0.4, v); e.z = lerp(0, c.p.z + 1.5, v); } },
                () => { c3.sending = false; c.busy = false; c.red = true; c.e = e; c.seq = this.seq++; });
            } else if (c.red && c4.held.length < 2 && !c4.receiving) { // hand the electron to complex IV
              c4.receiving = true; c.busy = true; const e = c.e; c.e = null; const sx = e.x, sy = e.y, sz = e.z;
              this.anims.add(0.36, u => { pathAt(EPATH.c4, ease.io(u), tmp2); const v = Math.min(1, u * 4); e.x = lerp(sx, tmp2.x + (c4.held.length ? 0.7 : -0.7), v); e.y = lerp(sy, tmp2.y, v); e.z = lerp(sz, 0, v); },
                () => { c4.receiving = false; c.busy = false; c.red = false; c.seq = this.seq++; c4.held.push(e); });
            }
          }
        }
      }
      c.mesh.position.set(c.p.x + n[0] * 0.5, c.p.y + n[1] * 0.4, c.p.z + n[2] * 0.5);
      c.mesh.rotation.set(n[0] * 0.3, n[1] * 0.3 + (c.red ? 0 : 0.4), n[2] * 0.3);
      c.mat.uniforms.uEmissive.value.setRGB(c.red ? 0.02 : 0, c.red ? 0.22 : 0, c.red ? 0.3 : 0);
      if (c.e && !c.busy) { c.e.x = c.mesh.position.x; c.e.y = c.mesh.position.y + 0.4; c.e.z = c.mesh.position.z + 1.5; }
    }
    // electrons parked inside complex III jiggle in place
    c3.held.forEach((e, i) => { if (!c3.sending || i < c3.held.length) { e.x += (X.c3 - 4.4 + i * 1.5 - e.x) * Math.min(1, dt * 8); e.y += (-0.9 - i * 0.5 - e.y) * Math.min(1, dt * 8); e.z = 0; } });

    // ---- complex IV: oxygen is the final electron acceptor
    if (!c4.o2 && !c4.inbound && this.oxygen) {
      let best = null, bd = 1e9; for (const o of this.o2s) { if (o.out || o.taken || o.age < 0.6) continue; const d = o.p.distanceTo(O2SITE); if (d < bd) { bd = d; best = o; } }
      if (best) {
        best.taken = true; c4.inbound = true; const from = best.p.clone();
        this.anims.add(0.7, u => { best.p.lerpVectors(from, O2SITE, ease.io(u)); best.p.y += Math.sin(u * Math.PI) * 2; }, () => { c4.inbound = false; c4.o2 = 'O2'; c4.o2mol = best.m; this.o2s.splice(this.o2s.indexOf(best), 1); best.m.group.position.copy(O2SITE); best.m.label.visible = false; });
      }
    }
    if (c4.held.length === 2 && c4.o2 && !c4.busy) {
      c4.busy = true; const es = c4.held; c4.held = [];
      this.anims.add(0.3, u => { for (const e of es) { e.x = lerp(e.x, O2SITE.x, u * 0.5); e.y = lerp(e.y, O2SITE.y, u * 0.5); e.z = lerp(e.z, O2SITE.z, u * 0.5); e.a = 1 - u * 0.7; } }, () => {
        for (const e of es) this.EG.remove(e);
        this._pulse(c4); this._pump(X.c4 - 2.8, 0, 'c4'); this._pump(X.c4 - 4.6, 0.12, 'c4'); st.pumped.c4 += 2; this.fx.text('2 H⁺', new V3(X.c4 - 4, -13, 3), '#ff8fc0', -3.5, 1.3, 2.2);
        this.fx.flash(O2SITE, 6, 0.35);
        const w = this.pool.get('H2O'); w.group.position.copy(O2SITE); this._fly(w, new V3(4 + Math.random() * 6, 9 + Math.random() * 4, 6 + Math.random() * 6), 2.2); st.water++;
        if (c4.o2 === 'O2') { c4.o2 = 'O'; this.pool.setType(c4.o2mol, 'O', false); } else { c4.o2 = null; this.pool.release(c4.o2mol); c4.o2mol = null; st.o2++; }
        st.pairs++; st.lastFlow = this.time; this.rateWin.push(this.time); c4.busy = false;
      });
    }
    // parked electrons in complex IV
    c4.held.forEach((e, i) => { const tx = X.c4 + (i ? 0.9 : -0.9), ty = -1.4 + i * 0.3; e.x += (tx - e.x) * Math.min(1, dt * 8); e.y += (ty - e.y) * Math.min(1, dt * 8); });
    // free oxygen in the matrix
    const wantO2 = this.oxygen ? 5 : 0;
    if (this.o2s.filter(o => !o.out).length < wantO2 && Math.random() < dt * 2.5) this._spawnO2(false);
    for (const o of this.o2s) {
      o.age += dt; if (!o.taken) { const v = o.ou.step(dt); o.p.x += ((o.home.x - o.p.x) * 0.8 + v[0]) * dt; o.p.y += ((o.home.y - o.p.y) * 0.8 + v[1]) * dt; o.p.z += ((o.home.z - o.p.z) * 0.8 + v[2]) * dt; }
      if (o.out) { o.fade = (o.fade ?? 1) - dt * 1.6; if (o.fade <= 0) { this.pool.release(o.m); o.dead = true; } }
      o.m.group.position.copy(o.p); o.m.group.scale.setScalar(o.out ? Math.max(0.01, o.fade) : Math.min(1, o.age * 1.6));
    }
    if (this.o2s.some(o => o.dead)) this.o2s = this.o2s.filter(o => !o.dead);

    // ---- neighbouring chains further back in the same crista also pump into this lumen
    this.bgAcc += BG_PUMP * bp * this.activity * dt;
    while (this.bgAcc >= 1) { this.bgAcc -= 1; const top = Math.random() < 0.6; const p = this._addLumen(lerp(L.x0 + 20, L.x1 - 30, Math.random()), top ? L.y1 : L.y0, lerp(L.z0, -9, Math.random()), 0); p.vy = top ? -22 : 22; }

    // ---- ATP synthase: the gradient drives the rotor; 8 H+ per turn, one ATP per 120 degrees
    const g = this.gradient; const drive = clamp((g - 0.05) / 0.6, 0, 1.15);
    const wTarget = this.nH > 0 ? W_MAX * drive : 0; this.omega += (wTarget - this.omega) * Math.min(1, dt * 5);
    let dphi = 2 * Math.PI * this.omega * dt; const STEP = Math.PI / 4, OFF = Math.PI / 8;
    const k0 = Math.floor((this.phi - OFF) / STEP), k1 = Math.floor((this.phi + dphi - OFF) / STEP);
    if (k1 > k0) {
      if (this.nH > 0) this._ringStep(k1); else dphi = Math.max(0, (k1 * STEP + OFF) - this.phi - 1e-4);
    }
    const a0 = Math.floor(this.phi / (2 * Math.PI / 3)); this.phi += dphi; const a1 = Math.floor(this.phi / (2 * Math.PI / 3));
    if (a1 > a0) this._atpEvent(a1);
    st.rotations = this.phi / (2 * Math.PI);
    this.rotor.rotation.y = this.phi + this.rotorWob.step(dt)[0];
    // background synthases + leak drain the same pool
    this.synAcc += (N_SYN - 1) * 8 * this.omega * dt; this.leakAcc += (this.nH > 0 ? LEAK : 0) * dt;
    while (this.synAcc >= 1) { this.synAcc -= 1; const p = this._removeLumen(q => (q.z > -12 ? 500 : 0) + Math.random() * 100); if (p) this._fadeOut(p, 0, 16); }
    while (this.leakAcc >= 1) { this.leakAcc -= 1; const p = this._removeLumen(); if (p) this._fadeOut(p, 0, 10); }
    // riders on the c-ring
    for (let i = 0; i < 8; i++) { const r = this.riders[i]; if (!r || r.free) continue; const a = -(i * STEP + this.phi); r.x = AS0.x + RIDE_R * Math.cos(a); r.y = 0.5; r.z = RIDE_R * Math.sin(a); r.a = Math.sin(a) > -0.25 ? 1 : 0.28; r.s = 0.9; }
    // beta subunits: open -> loose -> tight
    for (const b of this.betas) {
      b.glow = Math.max(0, b.glow - dt * 1.2); const tgt = b.state === 'O' ? 1 : 0; b.open += (tgt - b.open) * Math.min(1, dt * 6);
      const T = b.state === 'T' ? 1 : 0; const u = b.mat.uniforms;
      u.uTint.value.setRGB(lerp(0.50, 0.86, T) + 0.1 * b.open, lerp(0.80, 0.93, T), lerp(0.27, 0.22, T) + 0.25 * b.open);
      u.uEmissive.value.setRGB(0.35 * b.glow + 0.05 * T, 0.3 * b.glow + 0.05 * T, 0.02 * b.glow);
      b.mesh.position.set(0, 0, 0); b.mesh.translateX(0.45 * b.open);
    }

    // ---- proton diffusion in the lumen (Langevin) and stragglers
    const drag = Math.exp(-dt * 5), kick = 62 * Math.sqrt(Math.max(dt, 1e-5));
    for (const p of this.lumen) {
      p.vx = p.vx * drag + gauss() * kick; p.vy = p.vy * drag + gauss() * kick * 0.8; p.vz = p.vz * drag + gauss() * kick;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.x < L.x0) { p.x = L.x0; p.vx = Math.abs(p.vx); } else if (p.x > L.x1) { p.x = L.x1; p.vx = -Math.abs(p.vx); }
      if (p.y < L.y0) { p.y = L.y0; p.vy = Math.abs(p.vy); } else if (p.y > L.y1) { p.y = L.y1; p.vy = -Math.abs(p.vy); }
      if (p.z < L.z0) { p.z = L.z0; p.vz = Math.abs(p.vz); } else if (p.z > L.z1) { p.z = L.z1; p.vz = -Math.abs(p.vz); }
      if (p.a < 1) p.a = Math.min(1, p.a + dt * 3.5);
    }
    const sliced = this.slice > 0.02;
    for (const p of this.ims) { p.x = p.x0 + Math.sin(this.time * 1.7 + p.ph) * 1.6; p.y = p.y0 + Math.sin(this.time * 2.1 + p.ph * 2) * 1.6; p.a = sliced ? 0 : Math.min(1, g * 1.5) * 0.9; }
    for (const f of this.flying) {
      f.t += dt; const v = f.ou.step(dt); f.p.x += (f.v.x + v[0]) * dt; f.p.y += (f.v.y + v[1]) * dt; f.p.z += (f.v.z + v[2]) * dt; f.v.multiplyScalar(Math.exp(-dt * 0.9));
      f.m.group.position.copy(f.p); const u = f.t / f.dur; f.m.group.scale.setScalar(u > 0.7 ? Math.max(0.01, (1 - u) / 0.3) : 1); if (u >= 1) { this.pool.release(f.m); f.dead = true; }
    }
    if (this.flying.some(f => f.dead)) this.flying = this.flying.filter(f => !f.dead);

    // ---- emissive pulses on working complexes
    for (const [c, col] of [[this.c1, [0.25, 0.5, 1.0]], [this.c2, [0.6, 0.4, 1.0]], [this.c3, [0.2, 0.9, 0.7]], [this.c4, [1.0, 0.4, 0.3]]]) { c.pulse = Math.max(0, c.pulse - dt * 1.8); const v = c.pulse * c.pulse * 0.4; c.mat.uniforms.uEmissive.value.setRGB(col[0] * v, col[1] * v, col[2] * v); }

    // ---- read-outs
    while (this.rateWin.length && this.rateWin[0] < this.time - 6) this.rateWin.shift();
    st.rate = this.rateWin.length / Math.min(6, Math.max(1, this.time));
    st.atpRate = 3 * this.omega;
    st.stalled = !this.oxygen && (this.time - st.lastFlow) > 1.2;

    // ---- slicing the mitochondrion open / closing it again
    if (this.slice !== this.sliceTarget) { this.slice = clamp(this.slice + Math.sign(this.sliceTarget - this.slice) * dt / 1.7, 0, 1); }
    this.clip.value = this.slice <= 0 ? 1e9 : lerp(262, 0.02, ease.io(this.slice));
    // lipids part as the camera pushes through the inner membrane
    const cp = camera.position; const lat = Math.hypot(cp.x - C.ENTRY.x, cp.y - C.ENTRY.y);
    this.partInner.value = 6.5 * smoothstep(26, 8, Math.abs(cp.z - C.M.RI)) * smoothstep(24, 7, lat);
    this.front.visible = this.slice < 1; this.cuts.visible = this.slice > 0;
    const pv = this.slice <= 0 && Math.hypot(camera.position.x - C.ENTRY.x, camera.position.y - C.ENTRY.y, camera.position.z - C.M.RO) < 430;
    this.patches.visible = pv; for (const u of this.holes) u.z = pv ? 19.6 : 0;
    if (pv) {
      cullPatch(this.patchOuter, camera); cullPatch(this.patchInner, camera);
      this.patchOuter.userData.backHole.set(C.ENTRY.x, C.ENTRY.y, 2.6, 2.6);                                   // the porin's pore stays open
      const r = this.partInner.value * 0.9; this.patchInner.userData.backHole.set(C.ENTRY.x, C.ENTRY.y, r, r);   // lipids part for the camera
    }
    const near = Math.hypot(camera.position.x, camera.position.z) < 430 ? 'near' : 'far';      // lipid texture only when close enough to resolve it
    if (this._lod !== near) { this._lod = near; this.outerMeshes.forEach((m, i) => { m.material = this.outerMats[near][i]; }); }
    const ib = (this.slice < 1 || camera.position.z < 70) ? this.innerBackMats.near : this.innerBackMats.far; if (this.innerMeshes[1].material !== ib) this.innerMeshes[1].material = ib;
    // background rotors turn with the same gradient
    if (this.hero.visible) for (const r of this.rotorInst) {
      if (!r.im.parent.visible || !this.front.visible && r.im.parent === this.decor.front) continue;
      for (const it of r.list) { this._e.set(it.flip ? Math.PI : 0, this.phi + it.ph, 0, 'XYZ'); this._q.setFromEuler(this._e); tmp.set(it.x, it.y, it.z); this._m4.compose(tmp, this._q, tmp2.set(1, 1, 1)); r.im.setMatrixAt(it.i, this._m4); }
      r.im.instanceMatrix.needsUpdate = true;
    }
    this.H.commit(); this.HT.commit(); this.EG.commit();
  }

  _fadeOut(p, dx, dy) { this.anims.add(0.35, u => { p.a = 1 - u; p.y += dy * 0.016 * (1 - u); }, () => this.H.remove(p)); }

  // one 45-degree step of the c-ring: a lumen proton binds, another is released into the matrix
  _ringStep(k) {
    const STEP = Math.PI / 4; const iIn = ((-k % 8) + 8) % 8, iOut = ((-k - 1) % 8 + 8) % 8;
    // release towards the matrix
    const out = this.riders[iOut];
    if (out) {
      this.riders[iOut] = null; out.free = true; const sx = out.x, sy = out.y, sz = out.z;
      this.anims.add(0.5, u => { const e2 = ease.io(u); out.x = lerp(sx, EXITP.x, e2); out.y = lerp(sy, EXITP.y, e2); out.z = lerp(sz, EXITP.z, e2); out.a = 1; out.s = 1; }, () => {
        const vx = 5 + Math.random() * 8, vy = 10 + Math.random() * 6, vz = 3 + Math.random() * 6;
        this.anims.add(1.1, u => { out.x += vx * 0.016 * (1 - u * 0.5); out.y += vy * 0.016 * (1 - u * 0.5); out.z += vz * 0.016; out.a = 1 - u; }, () => this.HT.remove(out));
      });
    }
    // pick up from the lumen
    const p = this._removeLumen(q => Math.hypot(q.x - MOUTH.x, q.y - MOUTH.y, q.z - MOUTH.z));
    if (p) {
      this.H.remove(p); const r = this.HT.add(p.x, p.y, p.z); r.free = true; const sx = p.x, sy = p.y, sz = p.z; const slot = iIn;
      this.anims.add(0.3, u => { const e2 = ease.io(u); r.x = lerp(sx, MOUTH.x, e2); r.y = lerp(sy, MOUTH.y, e2); r.z = lerp(sz, MOUTH.z, e2); }, () => {
        this.anims.add(0.22, u => { const a = -(slot * STEP + this.phi); r.x = lerp(MOUTH.x, AS0.x + RIDE_R * Math.cos(a), u); r.y = lerp(MOUTH.y, 0.5, u); r.z = lerp(MOUTH.z, RIDE_R * Math.sin(a), u); r.a = lerp(1, 0.4, u); },
          () => { r.free = false; if (this.riders[slot]) this.HT.remove(this.riders[slot]); this.riders[slot] = r; });
      });
    }
  }

  // every 120 degrees one beta subunit releases a finished ATP and reloads with ADP + Pi
  _atpEvent(j) {
    const rel = this.betas[ORDER[j % 3]], nxt = this.betas[ORDER[(j + 1) % 3]];
    // release
    for (const m of rel.mols) this.pool.release(m); rel.mols = [];
    const atp = this.pool.get('ATP'); atp.group.position.copy(rel.site);
    const v = new V3().copy(rel.out).multiplyScalar(7 + Math.random() * 4); v.y = 8 + Math.random() * 4; v.z += 5 + Math.random() * 3;
    this._fly(atp, v, 2.8, 5); this.fx.flash(rel.site, 10, 0.5); this.stats.atp++; rel.glow = 1; rel.state = 'O';
    // reload the emptied site
    const adp = this.pool.get('ADP'), pi = this.pool.get('Pi'); rel.inbound = [adp, pi]; rel.token = j;
    const fromA = rel.site.clone().addScaledVector(rel.out, 12 + Math.random() * 8).add(new V3(gauss() * 3, 9 + Math.random() * 6, 6 + Math.random() * 6));
    const fromP = rel.site.clone().addScaledVector(rel.out, 10 + Math.random() * 8).add(new V3(gauss() * 3, 4 + Math.random() * 8, 9 + Math.random() * 6));
    const sA = rel.site.clone().add(new V3(0, 0.9, 0)), sP = rel.site.clone().add(new V3(0, -0.9, 0));
    const dur = clamp(0.6 / Math.max(0.12, this.omega * 3), 0.5, 1.6);
    this.anims.wait(dur * 0.35, () => this.anims.add(dur, u => { if (rel.token !== j) return; const e2 = ease.io(u); adp.group.position.lerpVectors(fromA, sA, e2); pi.group.position.lerpVectors(fromP, sP, e2); const sc = Math.min(1, 0.2 + u * 3); adp.group.scale.setScalar(sc); pi.group.scale.setScalar(sc); },
      () => { if (rel.token !== j) return; rel.inbound = null; rel.mols = [adp, pi]; rel.state = 'L'; adp.label.visible = false; pi.label.visible = false; }));
    adp.group.position.copy(fromA); pi.group.position.copy(fromP); adp.group.scale.setScalar(0.01); pi.group.scale.setScalar(0.01);
    // the next site clamps shut: ADP + Pi are squeezed into ATP
    if (nxt.inbound) { nxt.mols = nxt.inbound; nxt.inbound = null; nxt.token = -1; nxt.mols[0].group.position.copy(nxt.site); }
    if (nxt.mols.length === 2) { this.pool.release(nxt.mols[1]); this.pool.setType(nxt.mols[0], 'ATP', false); nxt.mols[0].group.position.copy(nxt.site); nxt.mols = [nxt.mols[0]]; }
    else if (nxt.mols.length === 0) { const m = this.pool.get('ATP', false); m.group.position.copy(nxt.site); nxt.mols = [m]; }
    nxt.state = 'T'; nxt.glow = 0.6;
  }
}
