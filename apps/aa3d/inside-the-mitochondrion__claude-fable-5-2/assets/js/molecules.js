// Small molecules (ATP, ADP, Pi, NADH, FADH2, O2, H2O, ubiquinone), glyph particles and transient effects.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeMat, makePoints, glyphTexture, softTexture, labelTexture } from './materials.js';

const lin = (hex) => new THREE.Color(hex);
function balls(parts, detail = 1) {
  const gs = [];
  for (const p of parts) {
    const g = new THREE.IcosahedronGeometry(p.r, detail);
    const n = g.attributes.position.count; const col = new Float32Array(n * 3); const c = lin(p.c);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('normal', g.attributes.position.clone()); const na = g.attributes.normal;
    for (let i = 0; i < n; i++) { const x = na.getX(i), y = na.getY(i), z = na.getZ(i), l = Math.hypot(x, y, z); na.setXYZ(i, x / l, y / l, z / l); }
    g.translate(p.p[0], p.p[1], p.p[2]); g.deleteAttribute('uv'); gs.push(g);
  }
  return mergeVertices(mergeGeometries(gs));
}
const S = 1.25;
const adenosine = [{ p: [-0.9, 0, 0], r: 0.66, c: '#ffd23f' }, { p: [-0.15, 0.25, 0], r: 0.5, c: '#ffc21f' }];
export const MOL = {
  ATP: { geo: balls([...adenosine, { p: [0.55, -0.1, 0], r: 0.42, c: '#ff9f1c' }, { p: [1.2, 0.2, 0], r: 0.42, c: '#ff7b1c' }, { p: [1.85, -0.1, 0], r: 0.42, c: '#ff5a1c' }]), label: 'ATP', lc: '#ffe27a', em: 0x553a00, scale: S },
  ADP: { geo: balls([...adenosine, { p: [0.55, -0.1, 0], r: 0.42, c: '#ff9f1c' }, { p: [1.2, 0.2, 0], r: 0.42, c: '#ff7b1c' }]), label: 'ADP', lc: '#e9b96a', em: 0x1a1000, scale: S, tint: 0xd9b98a },
  Pi: { geo: balls([{ p: [0, 0, 0], r: 0.46, c: '#ff8a4a' }, { p: [0.42, 0.3, 0], r: 0.26, c: '#ffd9c2' }, { p: [-0.42, 0.3, 0], r: 0.26, c: '#ffd9c2' }, { p: [0, -0.45, 0.2], r: 0.26, c: '#ffd9c2' }]), label: 'Pᵢ', lc: '#ffc7a6', em: 0x1a0c00, scale: S },
  NADH: { geo: balls([{ p: [-0.75, 0, 0], r: 0.7, c: '#38e0a0' }, { p: [0.1, 0.35, 0], r: 0.5, c: '#2cc98c' }, { p: [0.85, 0, 0], r: 0.66, c: '#7af0c0' }, { p: [1.45, 0.45, 0], r: 0.36, c: '#e8fff4' }]), label: 'NADH', lc: '#8dffd0', em: 0x0a3a26, scale: 1.3 },
  NAD: { geo: balls([{ p: [-0.75, 0, 0], r: 0.7, c: '#38e0a0' }, { p: [0.1, 0.35, 0], r: 0.5, c: '#2cc98c' }, { p: [0.85, 0, 0], r: 0.66, c: '#7af0c0' }]), label: 'NAD⁺', lc: '#7fae9c', em: 0x000000, scale: 1.3, tint: 0x7f9f92 },
  FADH2: { geo: balls([{ p: [-0.7, 0, 0], r: 0.6, c: '#c77dff' }, { p: [0, 0.1, 0], r: 0.62, c: '#d59bff' }, { p: [0.7, 0, 0], r: 0.6, c: '#b866f5' }, { p: [1.3, 0.45, 0], r: 0.34, c: '#f7eaff' }, { p: [1.3, -0.45, 0], r: 0.34, c: '#f7eaff' }]), label: 'FADH₂', lc: '#e2b8ff', em: 0x2a0a40, scale: 1.3 },
  FAD: { geo: balls([{ p: [-0.7, 0, 0], r: 0.6, c: '#c77dff' }, { p: [0, 0.1, 0], r: 0.62, c: '#d59bff' }, { p: [0.7, 0, 0], r: 0.6, c: '#b866f5' }]), label: 'FAD', lc: '#a48cb8', em: 0x000000, scale: 1.3, tint: 0x9a86aa },
  O2: { geo: balls([{ p: [-0.48, 0, 0], r: 0.6, c: '#ff3b3b' }, { p: [0.48, 0, 0], r: 0.6, c: '#ff4d4d' }]), label: 'O₂', lc: '#ff9a9a', em: 0x400808, scale: 1.25 },
  O: { geo: balls([{ p: [0, 0, 0], r: 0.6, c: '#ff3b3b' }]), label: '', lc: '#ff9a9a', em: 0x400808, scale: 1.25 },
  H2O: { geo: balls([{ p: [0, 0, 0], r: 0.55, c: '#ff5a5a' }, { p: [0.5, 0.38, 0], r: 0.32, c: '#ffffff' }, { p: [-0.5, 0.38, 0], r: 0.32, c: '#ffffff' }]), label: 'H₂O', lc: '#bfe6ff', em: 0x101820, scale: 1.2 },
  Q: { geo: balls([{ p: [0, 0, 0], r: 0.62, c: '#ffe14d' }, { p: [-0.75, 0.15, 0], r: 0.34, c: '#d8c07a' }, { p: [-1.3, -0.15, 0], r: 0.32, c: '#d8c07a' }, { p: [-1.85, 0.15, 0], r: 0.3, c: '#d8c07a' }, { p: [-2.4, -0.12, 0], r: 0.28, c: '#d8c07a' }]), label: 'Q', lc: '#fff0a0', em: 0x1a1500, scale: 1.15 },
};
const labelTex = {}; const mats = {};
function matFor(type) {
  if (!mats[type]) { const d = MOL[type]; mats[type] = makeMat({ vertexColors: true, emissive: d.em, tint: d.tint ?? 0xffffff, rim: 0.35, spec: 0.35 }); }
  return mats[type];
}
function texFor(text, color) {
  const k = text + color;
  if (!labelTex[k]) labelTex[k] = labelTexture(text, { color, border: color });
  return labelTex[k];
}

export class MolPool {
  constructor(parent) { this.parent = parent; this.free = []; this.live = new Set(); this.showLabels = true; }
  get(type, withLabel = true) {
    let o = this.free.pop();
    if (!o) {
      o = { group: new THREE.Group(), mesh: new THREE.Mesh(MOL.ATP.geo, matFor('ATP')), label: new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false })), type: null, spin: new THREE.Vector3() };
      o.group.add(o.mesh); o.group.add(o.label); o.label.renderOrder = 8; this.parent.add(o.group);
    }
    o.group.visible = true; o.group.scale.setScalar(1); o.mesh.rotation.set(0, 0, 0); o.alpha = 1;
    o.spin.set((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2);
    this.setType(o, type, withLabel); this.live.add(o); return o;
  }
  setType(o, type, withLabel = true) {
    const d = MOL[type]; o.type = type; o.mesh.geometry = d.geo; o.mesh.material = matFor(type); o.mesh.scale.setScalar(d.scale);
    if (withLabel && d.label) {
      const t = texFor(d.label, d.lc); o.label.material.map = t; o.label.material.needsUpdate = true; o.label.material.opacity = 1;
      const h = 1.55; o.label.scale.set(h * t.userData.aspect, h, 1); o.label.position.set(0, 1.9 * d.scale, 0); o.label.visible = true;
    } else o.label.visible = false;
  }
  release(o) { if (!this.live.has(o)) return; this.live.delete(o); o.group.visible = false; this.free.push(o); }
  tumble(dt) { for (const o of this.live) { o.mesh.rotation.x += o.spin.x * dt; o.mesh.rotation.y += o.spin.y * dt; o.mesh.rotation.z += o.spin.z * dt; } }
}

// Glyph particle system (protons, electrons): plain JS objects mirrored into a Points buffer.
export class Glyphs {
  constructor(parent, max, tex, opts = {}) {
    this.pts = makePoints(max, tex, opts); parent.add(this.pts); this.max = max; this.items = []; this.size = opts.size ?? 1.6;
  }
  add(x = 0, y = 0, z = 0) { const p = { x, y, z, a: 1, s: 1, dead: false }; if (this.items.length < this.max) this.items.push(p); return p; }
  remove(p) { p.dead = true; }
  commit() {
    const { pos, size, alpha } = this.pts.userData; let n = 0; const it = this.items;
    for (let i = 0; i < it.length; i++) { const p = it[i]; if (p.dead) continue; pos[n * 3] = p.x; pos[n * 3 + 1] = p.y; pos[n * 3 + 2] = p.z; size[n] = this.size * p.s; alpha[n] = p.a; n++; }
    if (it.length > n + 24) this.items = it.filter(p => !p.dead);
    this.pts.commit(n);
  }
}
export function protonTexture() { return glyphTexture('H⁺', { glow: '#ff3f8f', core: '#ffd3e6', fg: '#4a0024', font: 'bold 46px system-ui, sans-serif' }); }
export function electronTexture() { return glyphTexture('e⁻', { glow: '#27d7ff', core: '#e6fbff', fg: '#00303d', font: 'bold 50px system-ui, sans-serif' }); }

// Flashes (additive) and floating captions for discrete chemical events.
export class Effects {
  constructor(parent) {
    this.flashes = new Glyphs(parent, 48, softTexture('rgba(255,236,170,1)', 'rgba(255,200,80,0)'), { additive: true, depthTest: false, maxPx: 220, minPx: 1, fog: 0.3, size: 1, renderOrder: 9 });
    this.list = []; this.texts = []; this.parent = parent; this.freeText = [];
  }
  flash(pos, size = 9, dur = 0.45) { const p = this.flashes.add(pos.x, pos.y, pos.z); p.t = 0; p.dur = dur; p.size0 = size; p.a = 0.9; this.list.push(p); }
  text(str, pos, color = '#ffffff', rise = 4, dur = 1.5, h = 2.0) {
    let s = this.freeText.pop();
    if (!s) { s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false })); s.renderOrder = 10; this.parent.add(s); }
    const t = texFor(str, color); s.material.map = t; s.material.needsUpdate = true; s.scale.set(h * t.userData.aspect, h, 1); s.position.copy(pos); s.visible = true;
    this.texts.push({ s, t: 0, dur, y0: pos.y, rise });
  }
  update(dt) {
    for (const p of this.list) { p.t += dt; const u = p.t / p.dur; p.s = p.size0 * (0.35 + 0.9 * u); p.a = 0.9 * (1 - u) * (1 - u); if (u >= 1) p.dead = true; }
    this.list = this.list.filter(p => !p.dead); this.flashes.commit();
    for (const f of this.texts) { f.t += dt; const u = Math.min(1, f.t / f.dur); f.s.position.y = f.y0 + f.rise * (1 - (1 - u) * (1 - u)); f.s.material.opacity = u < 0.75 ? 1 : (1 - u) * 4; if (u >= 1) { f.s.visible = false; this.freeText.push(f.s); f.dead = true; } }
    this.texts = this.texts.filter(f => !f.dead);
  }
}
