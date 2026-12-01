// Microtubule + kinesin-1 walking hand over hand: one ATP per 8 nm step, with thermal jitter everywhere.
import * as THREE from 'three';
import { C } from './config.js';
import { makeMat, labelTexture } from './materials.js';
import { MOL, MolPool } from './molecules.js';
import { OU, makeTube, updateTube, ease, clamp, lerp, gauss } from './util.js';

const V3 = THREE.Vector3;
const Y0 = C.MT.y, Z0 = C.MT.z, RB = C.MT.rBead;
const HEAD_Y = Y0 + RB + 2.5 + 1.7;
const siteX = n => 4 + 8 * n;
const POCKET = new V3(0.7, 1.0, 2.25);
const T_ATP = 0.45, T_STROKE = 0.16, T_SWING = 0.52, T_SETTLE = 0.14;

export class Kinesin {
  constructor(ctx, pool, fx) {
    this.ctx = ctx; this.pool = pool; this.fx = fx; const { models, tex } = ctx;
    this.group = new THREE.Group(); ctx.scene.add(this.group); this.pool = pool = new MolPool(this.group);
    this.steps = 0; this.atpUsed = 0; this.n = -36; this.phase = 'wait'; this.timer = 0.8; this.t = 0; this.side = 1; this.jShift = 0; this.wrapDelta = 0;

    // microtubule: long textured tube + a block of individual tubulins that follows the motor (snapped to the 8 nm lattice)
    const tg = new THREE.CylinderGeometry(11.2, 11.2, 3800, 14, 1, true); tg.rotateZ(Math.PI / 2);
    this.tube = new THREE.Mesh(tg, makeMat({ tint: 0x3f8f58, rim: 0.3 })); this.tube.position.set(0, Y0, Z0); this.group.add(this.tube);
    // beyond the block of individual tubulins, a tube painted with the same α/β pattern
    const cv = document.createElement('canvas'); cv.width = 32; cv.height = 64; const g2 = cv.getContext('2d'); g2.fillStyle = '#2f6a43'; g2.fillRect(0, 0, 32, 64);
    for (const [cy, col, hi] of [[16, '#9fd69a', '#d4f5cc'], [48, '#46a866', '#7fd69a']]) { const gr = g2.createRadialGradient(13, cy - 3, 1, 16, cy, 16); gr.addColorStop(0, hi); gr.addColorStop(0.55, col); gr.addColorStop(1, '#2f6a43'); g2.fillStyle = gr; g2.beginPath(); g2.arc(16, cy, 15.5, 0, 7); g2.fill(); }
    const bt = new THREE.CanvasTexture(cv); bt.wrapS = bt.wrapT = THREE.RepeatWrapping; bt.colorSpace = THREE.SRGBColorSpace; if (ctx.soft) bt.minFilter = THREE.LinearMipmapNearestFilter;
    const LEN = 1900, og = new THREE.CylinderGeometry(12.9, 12.9, LEN, 16, 1, true); og.rotateZ(Math.PI / 2);
    const om = makeMat({ map: bt, mapRGB: true, texScale: 13, texScaleY: LEN / 8, rim: 0.35 });
    this.sleeves = [new THREE.Mesh(og, om), new THREE.Mesh(og, om)];
    const M0 = -33, M1 = 33, NP = 13; this.pfs = [];
    const latMat = makeMat({ vertexColors: true, rim: 0.4, spec: 0.25 });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new V3(), s = new V3(1, 1, 1), c = new THREE.Color();
    this.lattice = new THREE.Group(); this.lattice.position.set(0, Y0, Z0); this.group.add(this.lattice);
    this.sleeves[0].position.x = 4 * M0 - LEN / 2 + 1; this.sleeves[1].position.x = 4 * M1 + LEN / 2 + 3; this.lattice.add(this.sleeves[0], this.sleeves[1]);
    for (let pf = 0; pf < NP; pf++) {
      const phi = Math.PI / 2 - 2 * Math.PI * pf / NP; const im = new THREE.InstancedMesh(models.tubulin_cap, latMat, M1 - M0); let k = 0;
      q.setFromAxisAngle(new V3(1, 0, 0), Math.PI / 2 - phi);
      for (let m = M0; m < M1; m++) {
        p.set(4 * m + 0.923 * pf, RB * Math.sin(phi), RB * Math.cos(phi)); m4.compose(p, q, s); im.setMatrixAt(k, m4);
        const beta = (m & 1) !== 0; const v = 0.94 + 0.12 * Math.random();
        c.set(beta ? (pf === 0 ? 0x4fc278 : 0x44a765) : (pf === 0 ? 0xc2ecb8 : 0xa6d8a0)).multiplyScalar(v); im.setColorAt(k, c); k++;
      }
      im.frustumCulled = false; this.lattice.add(im); this.pfs.push({ im, ny: Math.sin(phi), nz: Math.cos(phi) });
    }
    // 8 nm ruler beside the track
    const rl = []; const ry = RB + 6.2, rz = 8.5;
    rl.push(-92, ry, rz, 92, ry, rz);
    for (let n = -12; n <= 11; n++) { const x = siteX(n); rl.push(x, ry - 1.3, rz, x, ry + 1.3, rz); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rl, 3));
    this.ruler = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xeaffef, transparent: true, opacity: 0.75, fog: false })); this.lattice.add(this.ruler);
    const t8 = labelTexture('8 nm', { color: '#eaffef', border: 'rgba(234,255,239,0.6)' });
    this.rulerLabel = new THREE.Sprite(new THREE.SpriteMaterial({ map: t8, transparent: true, depthWrite: false, fog: false })); this.rulerLabel.scale.set(2.6 * t8.userData.aspect, 2.6, 1);
    this.rulerLabel.position.set(siteX(4) + 4, ry + 3.4, rz); this.lattice.add(this.rulerLabel);

    // motor heads (same shape, two tints so "hand over hand" can be followed)
    this.heads = [0xff8a3d, 0xffd45c].map((tint, i) => {
      const mat = makeMat({ vertexColors: true, tint, rim: 0.45 });
      const mesh = new THREE.Mesh(models.kin_head, mat); this.group.add(mesh);
      const nuc = new THREE.Mesh(MOL.ATP.geo, makeMat({ vertexColors: true, emissive: 0x553a00 })); nuc.scale.setScalar(0.95); nuc.position.copy(POCKET); nuc.rotation.z = 0.5; nuc.visible = false; mesh.add(nuc);
      return { mesh, mat, nucMesh: nuc, nuc: null, site: this.n + i, pos: new V3(), glow: 0, ou: new OU(6, 0.05, 1) };
    });
    this.rear = 0; this.front = 1; this.heads[0].nuc = 'ADP'; this._showNuc(this.heads[0]);
    const linkMat = makeMat({ tint: 0xf0e2c8, rim: 0.3 });
    this.linkers = [0, 1].map(() => { const g = makeTube(7, 5); const m = new THREE.Mesh(g, linkMat); m.frustumCulled = false; this.group.add(m); return g; });
    const stalkMat = [makeMat({ tint: 0x5aa9e6, rim: 0.4 }), makeMat({ tint: 0x8fc7f5, rim: 0.4 })];
    this.NS = 26; this.strands = [0, 1].map(i => { const g = makeTube(this.NS, 5); const m = new THREE.Mesh(g, stalkMat[i]); m.frustumCulled = false; this.group.add(m); return g; });
    this._pts = [0, 1].map(() => Array.from({ length: this.NS }, () => new V3())); this._lp = Array.from({ length: 7 }, () => new V3());

    // cargo vesicle
    this.RV = 24; this.vesicle = new THREE.Group(); this.group.add(this.vesicle);
    const vmesh = new THREE.Mesh(new THREE.SphereGeometry(this.RV, 40, 26), makeMat({ tint: 0xb9a6ee, map: tex.lipid, texScale: 2 * Math.PI * this.RV / 28 * 1.0, texScaleY: Math.PI * this.RV / 28, rim: 0.75 }));
    this.vesicle.add(vmesh);
    const bumps = new THREE.InstancedMesh(models.mp_c_lo, makeMat({ vertexColors: true, tint: 0x8f7fd0 }), 11);
    for (let i = 0; i < 11; i++) { const d = new V3(gauss(), gauss(), gauss()).normalize(); p.copy(d).multiplyScalar(this.RV - 0.5); q.setFromUnitVectors(new V3(0, 1, 0), d); s.setScalar(0.85); m4.compose(p, q, s); bumps.setMatrixAt(i, m4); }
    this.vesicle.add(bumps);
    this.adaptor = new THREE.Mesh(models.blob_b, makeMat({ vertexColors: true, tint: 0x5aa9e6 })); this.adaptor.scale.setScalar(0.8); this.group.add(this.adaptor);
    this.vOU = new OU(3, 0.12, 2.6); this.vSlow = new OU(3, 1.1, 3.2); this.bend = new OU(3, 0.2, 2.4); this.vRot = new OU(3, 0.8, 0.5);
    this._dir = new V3(); this.J = new V3(); this.Js = new V3(); this.focus = new V3(); this.vc = new V3(); this.attach = new V3();
    this._placeJ(); this.Js.copy(this.J); this.focus.copy(this.J);

    // free ATP diffusing nearby, plus released ADP / Pi
    this.ambient = []; this.debris = [];
    for (let i = 0; i < 5; i++) this._spawnAmbient(true);
    this.update(0.016);
  }
  // draw only the protofilaments that face the camera
  cull(camera) {
    let dy = camera.position.y - Y0, dz = camera.position.z - Z0; const l = Math.hypot(dy, dz) || 1; dy /= l; dz /= l;
    for (const f of this.pfs) f.im.visible = this.beads && f.ny * dy + f.nz * dz > -0.08;
    this.ruler.visible = this.rulerLabel.visible = this.beads;
  }
  _showNuc(h) { h.nucMesh.visible = !!h.nuc; if (h.nuc) { h.nucMesh.geometry = MOL[h.nuc].geo; h.nucMesh.material.uniforms.uEmissive.value.set(h.nuc === 'ATP' ? 0x664400 : 0x0a0600); h.nucMesh.material.uniforms.uTint.value.set(h.nuc === 'ATP' ? 0xffffff : 0xcbb08a); } }
  _placeJ() { this.J.set(siteX(this.n) + 4.8 + this.jShift, HEAD_Y + 5.6, Z0); }
  _spawnAmbient(initial) {
    const m = this.pool.get('ATP'); const home = new V3((Math.random() - 0.5) * 70 + 8, 6 + Math.random() * 30, 6 + Math.random() * 26);
    const a = { m, home, p: new V3().copy(this.J).add(home), ou: new OU(3, 0.3, 16), age: initial ? 1 : 0 };
    if (!initial) a.p.add(new V3(gauss() * 8, 10 + Math.random() * 10, gauss() * 8));
    this.ambient.push(a); return a;
  }
  _eject(type, from, dir) {
    const m = this.pool.get(type); m.group.position.copy(from);
    this.debris.push({ m, p: from.clone(), v: dir.clone(), t: 0, dur: 1.9, ou: new OU(3, 0.1, 10) });
  }
  pocket(h, out = new V3()) { return out.copy(POCKET).applyQuaternion(h.mesh.quaternion).add(h.pos); }

  update(dt) {
    const H = this.heads, rear = H[this.rear], front = H[this.front]; this.wrapDelta = 0;
    // ---------------- stepping state machine (all times in simulation seconds)
    if (this.phase === 'wait') {
      this.timer -= dt;
      if (this.timer <= 0) {
        let best = null, bd = 1e9; const pk = this.pocket(front);
        for (const a of this.ambient) { const d = a.p.distanceTo(pk); if (d < bd) { bd = d; best = a; } }
        this.inbound = best; this.ambient.splice(this.ambient.indexOf(best), 1); best.from = best.p.clone(); this.phase = 'atp'; this.t = 0;
      }
    } else if (this.phase === 'atp') {
      this.t += dt / T_ATP; const a = this.inbound; const u = ease.io(Math.min(1, this.t)); const pk = this.pocket(front);
      a.p.lerpVectors(a.from, pk, u); a.p.y += Math.sin(u * Math.PI) * 3; const j = a.ou.step(dt); a.p.x += j[0] * 0.04 * (1 - u); a.p.z += j[2] * 0.04 * (1 - u);
      a.m.group.position.copy(a.p);
      if (this.t >= 1) {
        this.pool.release(a.m); this.inbound = null; front.nuc = 'ATP'; this._showNuc(front); front.glow = 1; this.fx.flash(pk, 5, 0.35);
        this._spawnAmbient(false); this.phase = 'stroke'; this.t = 0;
      }
    } else if (this.phase === 'stroke') {       // neck linker docks on the ATP-bound front head and throws the rear head forward
      this.t += dt / T_STROKE; this.jShift = 3 * ease.out(Math.min(1, this.t));
      if (this.t >= 1) { this.phase = 'swing'; this.t = 0; this.side = -this.side; }
    } else if (this.phase === 'swing') {        // tethered diffusional search for the next binding site, 16 nm ahead
      this.t += dt / T_SWING; this.jShift = 3 + 5 * ease.io(Math.min(1, this.t));
      if (this.t >= 1) this._land();
    } else if (this.phase === 'settle') {
      this.t += dt / T_SETTLE; if (this.t >= 1) { this.phase = 'wait'; this.timer = 0.2 + Math.min(1.5, -Math.log(1 - Math.random() * 0.95) * 0.42); }
    }
    // ---------------- head poses
    for (let i = 0; i < 2; i++) {
      const h = H[i]; const j = h.ou.step(dt);
      const moving = (this.phase === 'swing' && i === this.rear);
      if (moving) {
        const u = Math.min(1, this.t), sA = ease.io(u), envl = Math.sin(Math.PI * u);
        const x0 = siteX(h.site);
        h.pos.set(x0 + 16 * sA + j[0] * 1.5 * envl, HEAD_Y + 4.6 * envl + j[1] * 1.2 * envl, Z0 + this.side * 3.6 * envl + j[2] * 1.2 * envl);
        h.mesh.rotation.set(j[3] * 0.45 * envl, j[4] * 0.5 * envl, -0.55 * envl + j[5] * 0.4 * envl);
      } else {
        const lift = (this.phase === 'stroke' && i === this.rear) ? ease.out(Math.min(1, this.t)) : 0;
        h.pos.set(siteX(h.site) + j[0] * 0.1 + lift * 0.8, HEAD_Y + j[1] * 0.08 + lift * 0.9, Z0 + j[2] * 0.1);
        h.mesh.rotation.set(j[3] * 0.02, j[4] * 0.02, j[5] * 0.025 - lift * 0.2);
      }
      h.mesh.position.copy(h.pos);
      h.glow = Math.max(0, h.glow - dt * 1.6); const g = h.glow * h.glow;
      h.mat.uniforms.uEmissive.value.setRGB(0.55 * g, 0.36 * g, 0.05 * g);
    }
    // wrap far down the track (camera followers are shifted by the same amount)
    if (siteX(this.n) > 620 && this.phase === 'wait') {
      const dn = 156; this.n -= dn; for (const h of H) h.site -= dn; this.wrapDelta = -8 * dn;
      for (const a of this.ambient) a.p.x += this.wrapDelta; for (const d of this.debris) d.p.x += this.wrapDelta;
      this.Js.x += this.wrapDelta; this.focus.x += this.wrapDelta; for (const h of H) { h.pos.x += this.wrapDelta; h.mesh.position.copy(h.pos); }
    }
    this._placeJ();
    const kS = 1 - Math.exp(-dt / 0.25); this.Js.lerp(this.J, kS);
    const kF = 1 - Math.exp(-dt / 0.7); this.focus.lerp(this.J, kF);
    this.lattice.position.x = 8 * Math.round(this.focus.x / 8);
    // ---------------- neck linkers
    for (let i = 0; i < 2; i++) {
      const h = H[i]; const root = this._lp[0].set(-0.7, 2.15, 0).applyQuaternion(h.mesh.quaternion).add(h.pos);
      const pts = this._lp; const ax = root.x, ay = root.y, az = root.z;
      for (let k = 0; k < 7; k++) { const u = k / 6; pts[k].set(lerp(ax, this.J.x, u), lerp(ay, this.J.y, u) + Math.sin(u * Math.PI) * 0.9, lerp(az, this.J.z, u)); }
      updateTube(this.linkers[i], pts, 0.46);
    }
    // ---------------- cargo: Brownian vesicle on an elastic coiled-coil tether
    const f = this.vOU.step(dt), sl = this.vSlow.step(dt), bd = this.bend.step(dt), vr = this.vRot.step(dt);
    this.vc.set(this.Js.x - 13 + f[0] + sl[0], this.Js.y + 50 + f[1] * 0.7 + sl[1] * 0.6, this.Js.z - 3 + f[2] + sl[2]);
    this.vesicle.position.copy(this.vc); this.vesicle.rotation.x += vr[0] * dt; this.vesicle.rotation.y += vr[1] * dt; this.vesicle.rotation.z += vr[2] * dt;
    const dir = this._dir.subVectors(this.J, this.vc).normalize(); this.attach.copy(this.vc).addScaledVector(dir, this.RV - 0.3);
    this.adaptor.position.copy(this.attach);
    const ax = this.J, bx = this.attach; const cx = (ax.x + bx.x) / 2 + 3.5 + bd[0], cy = (ax.y + bx.y) / 2 + bd[1] * 0.5, cz = (ax.z + bx.z) / 2 + bd[2];
    const L = ax.distanceTo(bx), turns = L / 14.5;
    for (let k = 0; k < this.NS; k++) {
      const u = k / (this.NS - 1), w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u;
      const px = w0 * ax.x + w1 * cx + w2 * bx.x, py = w0 * ax.y + w1 * cy + w2 * bx.y, pz = w0 * ax.z + w1 * cz + w2 * bx.z;
      const th = u * turns * Math.PI * 2, r = 0.62;
      const ox = Math.cos(th) * r, oz = Math.sin(th) * r;
      this._pts[0][k].set(px + ox, py, pz + oz); this._pts[1][k].set(px - ox, py, pz - oz);
    }
    updateTube(this.strands[0], this._pts[0], 0.58); updateTube(this.strands[1], this._pts[1], 0.58);
    // ---------------- diffusing nucleotides
    for (const a of this.ambient) {
      const v = a.ou.step(dt); a.age += dt;
      a.p.x += (v[0] + (this.focus.x + a.home.x - a.p.x) * 0.9) * dt; a.p.y += (v[1] + (this.J.y + a.home.y - a.p.y) * 0.9) * dt; a.p.z += (v[2] + (this.J.z + a.home.z - a.p.z) * 0.9) * dt;
      a.m.group.position.copy(a.p); a.m.group.scale.setScalar(Math.min(1, a.age * 1.5));
    }
    for (const d of this.debris) {
      d.t += dt; const v = d.ou.step(dt); d.p.x += (d.v.x + v[0]) * dt; d.p.y += (d.v.y + v[1]) * dt; d.p.z += (d.v.z + v[2]) * dt; d.v.multiplyScalar(Math.exp(-dt * 1.2));
      d.m.group.position.copy(d.p); const u = d.t / d.dur; d.m.group.scale.setScalar(u > 0.65 ? Math.max(0.01, (1 - u) / 0.35) : 1);
      if (u >= 1) { this.pool.release(d.m); d.dead = true; }
    }
    if (this.debris.some(d => d.dead)) this.debris = this.debris.filter(d => !d.dead);
  }

  _land() {
    const H = this.heads, mover = H[this.rear], stay = H[this.front];
    mover.site += 2; mover.pos.set(siteX(mover.site), HEAD_Y, Z0);
    // the head that just landed lets go of its ADP ...
    if (mover.nuc === 'ADP') this._eject('ADP', this.pocket(mover), new V3(6 + Math.random() * 6, 9 + Math.random() * 5, 8 + Math.random() * 6));
    mover.nuc = null; this._showNuc(mover);
    // ... while the head now at the rear splits its ATP: this is the energy-consuming event of the step
    const pk = this.pocket(stay); stay.nuc = 'ADP'; this._showNuc(stay); stay.glow = 1.2;
    this._eject('Pi', pk, new V3(-7 - Math.random() * 6, 8 + Math.random() * 5, 9 + Math.random() * 6));
    this.fx.flash(pk, 11, 0.5); this.fx.text('ATP → ADP + Pᵢ', new V3(pk.x - 3, pk.y + 4.5, pk.z + 3), '#ffe27a', 3.2, 1.3, 2.3);
    this.steps++; this.atpUsed++;
    const t = this.rear; this.rear = this.front; this.front = t; this.n++; this.jShift = 0; this.phase = 'settle'; this.t = 0;
  }
}
