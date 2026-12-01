// The 52 card objects: geometry, layout, continuous motion (tweens, drags, flips), soft shadows and the win show.
import * as THREE from 'three';
import { CARD, ATLAS, pileBase, STOCK, WASTE, FOUNDATION, TABLEAU, TAB_Z, TAB_LIMIT_Z, FAN_UP, FAN_DOWN, WASTE_FAN, FELT } from './layout.js';
import { makeLitMaterial, setStencil, LIGHT_DIR } from './scene.js';

const { W, H, T, R } = CARD;
const TAU = Math.PI * 2;
const SH = { x: -LIGHT_DIR.x / LIGHT_DIR.y, z: -LIGHT_DIR.z / LIGHT_DIR.y }; // shadow offset per cm of height
export const DRAG_Y = 2.6;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeInOut = (u) => (u < 0.5 ? 2 * u * u : 1 - ((-2 * u + 2) ** 2) / 2);
const hash = (n) => { let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };

function buildCardGeometry() {
  const hw = W / 2, hh = H / 2, ht = T / 2, seg = 2;
  const outline = [];
  const corners = [[hw - R, hh - R, 0], [-(hw - R), hh - R, 90], [-(hw - R), -(hh - R), 180], [hw - R, -(hh - R), 270]];
  for (const [cx, cz, a0] of corners) for (let i = 0; i <= seg; i++) {
    const a = ((a0 + (90 * i) / seg) * Math.PI) / 180;
    outline.push([cx + Math.cos(a) * R, cz + Math.sin(a) * R, Math.cos(a), Math.sin(a)]);
  }
  const n = outline.length, S = ATLAS.size;
  const pos = [], nor = [], uv = [], face = [], idx = [];
  const backCol = ATLAS.back % ATLAS.cols, backRow = Math.floor(ATLAS.back / ATLAS.cols);
  const bl = backCol * ATLAS.cellW + (ATLAS.cellW - ATLAS.artW) / 2, bt = backRow * ATLAS.cellH + (ATLAS.cellH - ATLAS.artH) / 2;
  const edgeCol = ATLAS.edge % ATLAS.cols, edgeRow = Math.floor(ATLAS.edge / ATLAS.cols);
  const eu = (edgeCol * ATLAS.cellW + ATLAS.cellW / 2) / S, ev = 1 - (edgeRow * ATLAS.cellH + ATLAS.cellH / 2) / S;
  // front (index 0 = centre)
  const addCap = (y, ny, isFace) => {
    const base = pos.length / 3;
    const put = (x, z) => {
      pos.push(x, y, z); nor.push(0, ny, 0);
      const fx = (x + hw) / W, fz = (z + hh) / H;
      if (isFace) { uv.push((fx * ATLAS.artW) / S, (-fz * ATLAS.artH) / S); face.push(1); }
      else { uv.push((bl + fx * ATLAS.artW) / S, 1 - (bt + fz * ATLAS.artH) / S); face.push(0); }
    };
    put(0, 0);
    for (const o of outline) put(o[0], o[1]);
    for (let i = 0; i < n; i++) {
      const a = base + 1 + i, b = base + 1 + ((i + 1) % n);
      if (ny > 0) idx.push(base, b, a); else idx.push(base, a, b);
    }
  };
  addCap(ht, 1, true);
  addCap(-ht, -1, false);
  const sb = pos.length / 3;
  for (const o of outline) {
    pos.push(o[0], ht, o[1], o[0], -ht, o[1]);
    nor.push(o[2], 0, o[3], o[2], 0, o[3]);
    uv.push(eu, ev, eu, ev); face.push(0, 0);
  }
  for (let i = 0; i < n; i++) {
    const t0 = sb + i * 2, b0 = t0 + 1, t1 = sb + ((i + 1) % n) * 2, b1 = t1 + 1;
    idx.push(t0, t1, b0, t1, b1, b0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 1));
  g.setIndex(idx);
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

const RECT_VERT = /* glsl */`
attribute vec4 aRect;  // half width, half height, blur, opacity
attribute float aRing; // 0 = inner vertex of the band, 1 = outer vertex
attribute vec2 aInset; // x: how far the inner edge of the band sits inside the outline, y: 1 = add the anti-aliasing fringe
uniform float uPx;
varying vec2 vP; varying vec4 vRect; varying vec2 vFringe;
void main() {
  vec2 ext = aRing > 0.5 ? aRect.xy + max(aRect.z * 1.6, uPx * 1.5) + 0.02 : max(aRect.xy - aInset.x, vec2(0.0));
  vec3 p = vec3(position.x * ext.x, 0.0, position.z * ext.y);
  vP = p.xz; vRect = aRect;
  vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
  float r = length(vec2(wp.x / 47.0, (wp.z - 1.0) / 37.0));
  vFringe = vec2(aInset.y, 1.0 - 0.24 * smoothstep(0.22, 1.32, r));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const RECT_FRAG = /* glsl */`
uniform vec3 uColor, uPaper; uniform float uRadius, uPulse, uPx;
varying vec2 vP; varying vec4 vRect; varying vec2 vFringe;
void main() {
  float rad = vFringe.x > 1.5 ? min(vRect.x, vRect.y) : min(uRadius, min(vRect.x, vRect.y));
  vec2 q = abs(vP) - (vRect.xy - rad);
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rad;
  #ifdef GLOW
  float a = (1.0 - smoothstep(0.0, vRect.z, abs(d - 0.08))) * uPulse;
  a = a * a;
  #else
  float a = 1.0 - smoothstep(-vRect.z * 0.4, vRect.z, d);
  #endif
  a *= vRect.w;
  // one-pixel coverage fringe in the paper colour: anti-aliases card outlines without multisampling
  float f = (uPx > 0.0 && vFringe.x > 0.5 && vFringe.x < 1.5) ? clamp(1.0 - d / uPx, 0.0, 1.0) : 0.0;
  gl_FragColor = vec4(mix(uColor, uPaper * vFringe.y, f), f + a * (1.0 - f));
  #include <colorspace_fragment>
}`;
/** Instanced soft rounded rectangles (contact shadows, cast shadows, hint glows): a band around the outline. */
function makeRectLayer(count, { glow = false, depthTest = true, stencil = false, order = 10 }) {
  const geo = new THREE.BufferGeometry();
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]], pos = [], ring = [], idx = [];
  for (let k = 0; k < 2; k++) for (const [x, z] of corners) { pos.push(x, 0, z); ring.push(k); }
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; idx.push(i, 4 + i, 4 + j, i, 4 + j, j); }
  idx.push(0, 1, 2, 0, 2, 3); // centre (degenerate unless the inset leaves a hole to fill)
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aRing', new THREE.Float32BufferAttribute(ring, 1));
  geo.setIndex(idx);
  const rect = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4); rect.setUsage(THREE.DynamicDrawUsage);
  const inset = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2); inset.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aRect', rect); geo.setAttribute('aInset', inset);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(glow ? 0xffd66b : 0x000a05) }, uPaper: { value: new THREE.Color(0.93, 0.915, 0.87) }, uRadius: { value: R + 0.05 }, uPulse: { value: 1 }, uPx: { value: 0 } },
    vertexShader: RECT_VERT, fragmentShader: RECT_FRAG, transparent: true, depthWrite: false, depthTest, side: THREE.DoubleSide,
    defines: glow ? { GLOW: 1 } : {},
    blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  if (stencil) { mat.stencilWrite = true; mat.stencilFunc = THREE.EqualStencilFunc; mat.stencilRef = 1; mat.stencilZPass = THREE.KeepStencilOp; mat.stencilFail = THREE.KeepStencilOp; mat.stencilZFail = THREE.KeepStencilOp; }
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.renderOrder = order; mesh.count = 0;
  return { mesh, rect, inset, mat, n: 0 };
}

export class CardTable {
  constructor(scene, atlas) {
    this.scene = scene;
    this.group = new THREE.Group(); this.group.name = 'cards';
    scene.add(this.group);
    const base = buildCardGeometry();
    const layer = (stencilRef) => {
      const g = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'uv', 'aFace']) g.setAttribute(k, base.getAttribute(k));
      g.setIndex(base.index);
      const aCard = new THREE.InstancedBufferAttribute(new Float32Array(52 * 4), 4); aCard.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aCard', aCard);
      const mat = setStencil(makeLitMaterial({ cards: true, map: atlas, spec: 0.055, shine: 60, pool: 0.24 }), stencilRef);
      const mesh = new THREE.InstancedMesh(g, mat, 52);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0;
      this.group.add(mesh);
      return { mesh, aCard, n: 0 };
    };
    this.restLayer = layer(1); // resting cards receive cast shadows (stencil 1)
    this.airLayer = layer(0);  // cards in flight do not
    this.cards = [];
    for (let id = 0; id < 52; id++) {
      const col = id % ATLAS.cols, row = Math.floor(id / ATLAS.cols);
      const mk = () => ({ pile: STOCK, index: id, n: 52, x: 0, y: 0, z: 0, yaw: 0, flip: Math.PI, faceUp: false, strip: H, shadow: false });
      this.cards.push({
        id, mode: 'rest', air: false, rest: mk(), next: mk(), cur: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, flip: Math.PI }, tw: null, drag: null, cel: null, shake: 0, tint: 0, glint: 0, vx: 0, vz: 0,
        matrix: new THREE.Matrix4(), u: (col * ATLAS.cellW + (ATLAS.cellW - ATLAS.artW) / 2) / ATLAS.size, v: 1 - (row * ATLAS.cellH + (ATLAS.cellH - ATLAS.artH) / 2) / ATLAS.size,
      });
    }
    this.contact = makeRectLayer(64, { order: 10 });
    this.drop = makeRectLayer(52, { depthTest: false, stencil: true, order: 12 });
    this.glow = makeRectLayer(20, { glow: true, order: 11 });
    scene.add(this.contact.mesh, this.drop.mesh, this.glow.mesh);
    this._inv = new THREE.Matrix4(); this._lo = new THREE.Vector3(); this._ld = new THREE.Vector3();
    this._m4 = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._v = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1); this._e = new THREE.Euler();
    this._pileH = new Float32Array(13);
    this._order = this.cards.slice(); this._vis = new Int32Array(13); this._pileN = new Int32Array(13); this._fr = []; this._s2 = new THREE.Vector3(1, 1, 1);
    this.seedHash = 1;
    this.moving = 0; this.dealEnd = 0; this.celebrating = false; this.cel = null; this.dragIds = null;
    this.highlight = new Set(); this.glows = [];
    this._buildConfetti();
  }

  // ---- layout: where every card rests for a given game state ----
  _layout(game, out = 'next') {
    const P = game.piles;
    for (let p = 0; p < 13; p++) {
      const a = P[p], base = pileBase(p), n = a.length;
      this._pileN[p] = n;
      let up = FAN_UP, dn = FAN_DOWN, d = 0;
      if (p >= TABLEAU) {
        d = game.down[p - TABLEAU];
        const sd = Math.min(d, Math.max(0, n - 1)), su = Math.max(0, n - 1 - sd);
        const avail = TAB_LIMIT_Z - (TAB_Z - H / 2) - H;
        if (sd * dn + su * up > avail) {
          up = su ? (avail - sd * dn) / su : up;
          if (up < 1.55) { dn = sd ? clamp((avail - su * 1.55) / sd, 0.5, FAN_DOWN) : dn; up = su ? Math.max(1.0, (avail - sd * dn) / su) : up; }
        }
      }
      let z = base.z;
      for (let i = 0; i < n; i++) {
        const card = a[i], r = this.cards[card][out];
        const j1 = hash(card * 131 + this.seedHash) - 0.5, j2 = hash(card * 733 + this.seedHash * 3 + 7) - 0.5;
        r.pile = p; r.index = i; r.n = n; r.y = (i + 0.5) * T; r.strip = H; r.shadow = true;
        if (p === STOCK) { r.x = base.x + j2 * 0.05; r.z = base.z + j1 * 0.05; r.yaw = j1 * 0.012; r.faceUp = false; r.shadow = i === 0; }
        else if (p === WASTE) {
          const off = Math.max(0, i - Math.max(0, n - 3)) * WASTE_FAN;
          r.x = base.x + off; r.z = base.z + j2 * 0.04; r.yaw = j1 * 0.02; r.faceUp = true; r.shadow = i === 0 || i >= n - 2;
        } else if (p < TABLEAU) { r.x = base.x + j2 * 0.06; r.z = base.z + j1 * 0.06; r.yaw = j1 * 0.035; r.faceUp = true; r.shadow = i === 0; }
        else {
          r.faceUp = i >= d; r.x = base.x + j2 * 0.07; r.z = z; r.yaw = j1 * (r.faceUp ? 0.022 : 0.03);
          const step = r.faceUp ? up : dn;
          r.strip = i < n - 1 ? step : H;
          z += step;
        }
        r.flip = r.faceUp ? 0 : Math.PI;
      }
    }
  }
  _copyRest(c) { const r = c.rest, n = c.next; r.pile = n.pile; r.index = n.index; r.n = n.n; r.x = n.x; r.y = n.y; r.z = n.z; r.yaw = n.yaw; r.flip = n.flip; r.faceUp = n.faceUp; r.strip = n.strip; r.shadow = n.shadow; }

  _tween(c, t0, dur, arc, target = null, then = null) {
    const cur = c.cur, r = target || c.rest;
    // pick the turn direction so that the card rolls the way it travels
    let f0 = ((cur.flip + cur.roll) % TAU + TAU) % TAU, f1 = r.flip;
    cur.flip = f0; cur.roll = 0;
    const diff = Math.abs(((f1 - f0 + Math.PI * 3) % TAU) - Math.PI);
    if (diff < 0.02) f1 = f0;
    else if (r.x - cur.x >= -0.5) { while (f1 > f0 - 0.01) f1 -= TAU; while (f1 < f0 - TAU) f1 += TAU; }
    else { while (f1 < f0 + 0.01) f1 += TAU; while (f1 > f0 + TAU) f1 -= TAU; }
    c.tw = { t0, dur, arc, x0: cur.x, y0: cur.y, z0: cur.z, yaw0: cur.yaw, pitch0: cur.pitch, f0, f1, x1: r.x, y1: r.y, z1: r.z, yaw1: r.yaw, flipEnd: r.flip, then };
    c.mode = 'tween';
  }

  /** Moves every card whose resting place changed. kind: move | undo | auto | snap */
  sync(game, now, { kind = 'move' } = {}) {
    this._layout(game);
    const moved = [], firstIdx = new Map(), counts = new Map();
    for (const c of this.cards) {
      const n = c.next, r = c.rest;
      const changed = n.pile !== r.pile || n.index !== r.index || Math.abs(n.x - r.x) > 1e-4 || Math.abs(n.z - r.z) > 1e-4 || Math.abs(n.y - r.y) > 1e-4 || n.flip !== r.flip;
      const pileChanged = n.pile !== r.pile;
      this._copyRest(c);
      if (!changed) continue;
      if (pileChanged) { firstIdx.set(r.pile, Math.min(firstIdx.get(r.pile) ?? 99, r.index)); counts.set(r.pile, (counts.get(r.pile) || 0) + 1); }
      moved.push([c, pileChanged]);
    }
    for (const [c, pileChanged] of moved) {
      if (c.mode === 'drag') continue;
      const r = c.rest, cur = c.cur;
      if (kind === 'snap') { this._snap(c); continue; }
      const dist = Math.hypot(r.x - cur.x, r.z - cur.z);
      const fd = Math.abs((((r.flip - cur.flip - cur.roll) % TAU + Math.PI * 3) % TAU) - Math.PI);
      const flipping = fd > 0.3;
      let dur = Math.min(0.2 + dist * 0.0075, 0.46), arc = dist < 0.6 ? 0.12 : Math.min(1.1 + dist * 0.07, 5.2);
      if (flipping) { dur = Math.max(dur, 0.34); arc = Math.max(arc, 3.9); }
      if (kind === 'auto') dur *= 0.85;
      let delay = 0;
      if (pileChanged) { const cnt = counts.get(r.pile) || 1; delay = (r.index - firstIdx.get(r.pile)) * Math.min(0.032, 0.36 / cnt); }
      this._tween(c, now + delay, dur, arc);
    }
  }
  _snap(c) { const r = c.rest, cur = c.cur; cur.x = r.x; cur.y = r.y; cur.z = r.z; cur.yaw = r.yaw; cur.flip = r.flip; cur.pitch = 0; cur.roll = 0; c.mode = 'rest'; c.tw = null; c.drag = null; }

  /** Gathers the deck on the stock and deals the tableau one card at a time. Returns the time the deal ends. */
  deal(game, now, { collect = true, seedHash = 1 } = {}) {
    this.stopCelebration();
    this.seedHash = seedHash;
    this._layout(game);
    const base = pileBase(STOCK);
    const order = [...game.piles[STOCK], ...game.dealOrder.map((d) => d.card).reverse()];
    const dealIndex = new Map(game.dealOrder.map((d, i) => [d.card, i]));
    const start = now + (collect ? 1.0 : 0.45);
    order.forEach((card, i) => {
      const c = this.cards[card];
      this._copyRest(c);
      const deckPose = { x: base.x, y: (i + 0.5) * T, z: base.z, yaw: 0, flip: Math.PI };
      const k = dealIndex.get(card);
      const then = k === undefined ? null : { t0: start + k * 0.078, dur: 0.42, arc: c.rest.faceUp ? 4.2 : 2.4 };
      if (collect) {
        const dist = Math.hypot(c.cur.x - base.x, c.cur.z - base.z);
        c.cur.pitch = 0;
        this._tween(c, now + hash(card * 17 + 3) * 0.22, 0.42 + dist * 0.004, 1.5 + dist * 0.08, k === undefined ? c.rest : deckPose, then);
      } else {
        const cur = c.cur; cur.x = deckPose.x; cur.y = deckPose.y; cur.z = deckPose.z; cur.yaw = 0; cur.flip = Math.PI; cur.pitch = 0; cur.roll = 0;
        if (then) this._tween(c, then.t0, then.dur, then.arc); else this._snap(c);
      }
    });
    this.dealEnd = start + 27 * 0.078 + 0.42;
    return this.dealEnd;
  }
  /** Skips whatever is still animating (used when the player acts during the deal). */
  finishNow() { for (const c of this.cards) if (c.mode === 'tween') this._snap(c); }

  // ---- dragging ----
  beginDrag(ids, now) {
    this.dragIds = ids.slice();
    ids.forEach((id, k) => { const c = this.cards[id]; c.mode = 'drag'; c.drag = { k, n: ids.length }; c.vx = c.vz = 0; });
    this.dragX = this.cards[ids[0]].cur.x; this.dragZ = this.cards[ids[0]].cur.z;
  }
  dragTo(x, z) { this.dragX = clamp(x, -FELT.W / 2 + 3, FELT.W / 2 - 3); this.dragZ = clamp(z, -FELT.D / 2 + 4, FELT.D / 2 - 3); }
  endDrag(now, { reject = false } = {}) {
    if (!this.dragIds) return;
    this.dragIds.forEach((id, k) => {
      const c = this.cards[id];
      const dist = Math.hypot(c.rest.x - c.cur.x, c.rest.z - c.cur.z);
      this._tween(c, now + k * 0.016, clamp(0.13 + dist * 0.006, 0.13, 0.4), Math.min(0.3 + dist * 0.03, 2.2));
      if (reject) { c.shake = now + c.tw.dur + k * 0.016; c.tint = 1; }
    });
    this.dragIds = null;
  }
  /** A little "no" wobble for cards that cannot move. */
  refuse(ids, now) { for (const id of ids) { const c = this.cards[id]; c.shake = now; c.tint = 1; } }

  // ---- win celebration ----
  startCelebration(now) {
    this.celebrating = true; this.cel = { t0: now };
    for (const c of this.cards) {
      const rank = c.id % 13, suit = (c.id / 13) | 0;
      c.mode = 'free'; c.tw = null; c.drag = null; c.glint = 0;
      c.cel = { k: (12 - rank) * 4 + suit, x: c.cur.x, y: c.cur.y, z: c.cur.z, yaw: c.cur.yaw };
    }
    this.confetti.visible = true; this._confettiReset(now);
  }
  stopCelebration(now = 0) {
    if (!this.celebrating) return;
    this.celebrating = false; this.cel = null; this.confetti.visible = false;
    for (const c of this.cards) if (c.mode === 'free') { c.mode = 'rest'; if (now) this._tween(c, now + (c.id % 13) * 0.012, 0.55, 3.0); }
  }
  _celebrate(c, now) {
    const t = now - this.cel.t0, k = c.cel.k, cur = c.cur, f = c.cel;
    const tau = t - k * 0.05;
    if (tau <= 0) { cur.x = f.x; cur.y = f.y; cur.z = f.z; cur.yaw = f.yaw; cur.pitch = 0; cur.roll = 0; cur.flip = 0; return false; }
    // carousel: a tilted crown of cards turning above the table, with a wave of flips running round it
    const th = (k / 52) * TAU + t * 0.55 + 0.4;
    const rad = 15.5 + 1.3 * Math.sin(t * 0.9 + k * 0.5);
    const rx = Math.sin(th) * rad * 1.18, rz = 1.5 + Math.cos(th) * rad * 0.86, ry = 8.2 + 1.7 * Math.sin(th * 3 + t * 2.1);
    const wave = ((t * 0.22 - k / 52) % 1 + 1) % 1;
    const rroll = wave < 0.18 ? TAU * smooth(wave / 0.18) : 0;
    let s = smooth(tau / 1.15);
    let x = lerp(f.x, rx, s), y = lerp(f.y, ry, s) + Math.sin(Math.PI * Math.min(1, tau / 1.15)) * 4.0, z = lerp(f.z, rz, s);
    let yaw = lerp(f.yaw, th, s), pitch = 0.62 * s, roll = rroll * s;
    // finale: four fans, one per suit
    const fin = t - 9.5 - k * 0.028;
    if (fin > 0) {
      const rank = c.id % 13, suit = (c.id / 13) | 0;
      const u = (rank - 6) / 6;
      const fx = (suit - 1.5) * 12.7 + u * 4.2, fz = 10.5 - Math.cos(u * 1.15) * 4.6 + (suit % 2) * 1.2, fy = (rank + 0.5) * T + suit * 14 * T;
      const s2 = smooth(fin / 0.95);
      const ripple = 0;
      c.glint = s2 >= 1 ? 0.2 * Math.max(0, Math.sin(t * 2.4 - rank * 0.5 - suit * 0.9)) ** 6 : 0; // a glint sweeps along the settled fans
      x = lerp(x, fx, s2); y = lerp(y, fy, s2) + Math.sin(Math.PI * Math.min(1, fin / 0.95)) * 2.0 + ripple; z = lerp(z, fz, s2);
      let dy = ((yaw % TAU) + TAU) % TAU; if (dy > Math.PI) dy -= TAU;
      yaw = lerp(dy, -u * 0.3, s2); pitch = lerp(pitch, ripple * 0.12, s2); roll = lerp(roll, 0, s2);
      if (s2 >= 1) { cur.x = x; cur.y = y; cur.z = z; cur.yaw = yaw; cur.pitch = 0; cur.roll = 0; cur.flip = 0; return true; }
    }
    cur.x = x; cur.y = y; cur.z = z; cur.yaw = yaw; cur.pitch = pitch; cur.roll = roll; cur.flip = 0;
    return false;
  }
  _buildConfetti() {
    const N = 150, g = new THREE.BufferGeometry();
    this._cp = new Float32Array(N * 3); this._cv = new Float32Array(N * 4);
    const col = new Float32Array(N * 3), pal = [[1, 0.82, 0.3], [0.95, 0.25, 0.25], [1, 1, 1], [0.35, 0.75, 1], [1, 0.55, 0.75]];
    for (let i = 0; i < N; i++) col.set(pal[i % pal.length], i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this._cp, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.confetti = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.75, vertexColors: true, sizeAttenuation: true, depthWrite: false }));
    this.confetti.frustumCulled = false; this.confetti.visible = false; this.confetti.renderOrder = 20;
    this.scene.add(this.confetti);
  }
  _confettiReset(now) {
    const N = this._cp.length / 3;
    for (let i = 0; i < N; i++) {
      this._cp[i * 3] = (hash(i * 7 + 1) - 0.5) * 70; this._cp[i * 3 + 1] = 18 + hash(i * 13 + 5) * 60; this._cp[i * 3 + 2] = (hash(i * 29 + 11) - 0.5) * 56;
      this._cv[i * 4] = (hash(i * 3 + 2) - 0.5) * 4; this._cv[i * 4 + 1] = 9 + hash(i * 5 + 9) * 9; this._cv[i * 4 + 2] = hash(i * 11) * TAU; this._cv[i * 4 + 3] = 1.5 + hash(i * 19) * 2.5;
    }
  }
  _confettiUpdate(now, dt) {
    const N = this._cp.length / 3, p = this._cp, v = this._cv;
    for (let i = 0; i < N; i++) {
      p[i * 3 + 1] -= v[i * 4 + 1] * dt;
      p[i * 3] += (v[i * 4] + Math.sin(now * v[i * 4 + 3] + v[i * 4 + 2]) * 3.5) * dt;
      if (p[i * 3 + 1] < 0.15) { p[i * 3 + 1] = 40 + hash(i + Math.floor(now * 10)) * 30; p[i * 3] = (hash(i * 7 + Math.floor(now * 3)) - 0.5) * 70; }
    }
    this.confetti.geometry.attributes.position.needsUpdate = true;
  }

  // ---- highlights ----
  setHighlight(ids) { this.highlight = new Set(ids || []); }
  /** Soft golden outlines (hints, drop targets). items: [{x, z, y, hh?, cz?}] */
  setGlows(items) { this.glows = items || []; }

  /** Nearest card under the ray (analytic test against each card's rectangle), or -1. */
  pick(raycaster) {
    const o = raycaster.ray.origin, d = raycaster.ray.direction, inv = this._inv, lo = this._lo, ld = this._ld;
    let best = -1, bestT = Infinity;
    for (const c of this.cards) {
      inv.copy(c.matrix).invert();
      lo.copy(o).applyMatrix4(inv); ld.copy(d).transformDirection(inv);
      if (Math.abs(ld.y) < 1e-6) continue;
      const t = ((lo.y > 0 ? T / 2 : -T / 2) - lo.y) / ld.y;
      if (t <= 0 || t >= bestT) continue;
      if (Math.abs(lo.x + ld.x * t) <= W / 2 && Math.abs(lo.z + ld.z * t) <= H / 2) { bestT = t; best = c.id; }
    }
    return best;
  }

  // ---- per-frame ----
  update(now, dt) {
    this.clock = now;
    let moving = 0;
    const pileH = this._pileH; pileH.fill(0);
    const RL = this.restLayer, AL = this.airLayer;
    RL.n = 0; AL.n = 0;
    for (const c of this.cards) {
      const cur = c.cur, r = c.rest;
      c.air = false;
      if (c.mode === 'tween') {
        const tw = c.tw, u = (now - tw.t0) / tw.dur;
        moving++;
        if (u >= 1) {
          cur.x = tw.x1; cur.y = tw.y1; cur.z = tw.z1; cur.yaw = tw.yaw1; cur.flip = tw.flipEnd; cur.pitch = 0; cur.roll = 0;
          if (tw.then) { const th = tw.then; this._tween(c, th.t0, th.dur, th.arc); } else { c.mode = 'rest'; c.tw = null; }
        } else if (u > 0) {
          const e = easeInOut(u), sn = Math.sin(Math.PI * u);
          cur.x = lerp(tw.x0, tw.x1, e); cur.z = lerp(tw.z0, tw.z1, e); cur.y = lerp(tw.y0, tw.y1, e) + tw.arc * sn;
          cur.yaw = lerp(tw.yaw0, tw.yaw1, e); cur.flip = lerp(tw.f0, tw.f1, smooth(u)); cur.pitch = tw.pitch0 * (1 - e) + sn * 0.05 * clamp((tw.z1 - tw.z0) * 0.2, -1, 1); cur.roll = 0;
          c.air = true;
        }
      } else if (c.mode === 'drag') {
        moving++; c.air = true;
        const d = c.drag, lead = this.cards[this.dragIds[0]];
        let tx, tz;
        if (d.k === 0) { tx = this.dragX; tz = this.dragZ; } else { const prev = this.cards[this.dragIds[d.k - 1]]; tx = prev.cur.x; tz = prev.cur.z + FAN_UP * 0.92; }
        const rate = 1 - Math.exp(-dt * (d.k === 0 ? 30 : 26));
        const ox = cur.x, oz = cur.z;
        cur.x += (tx - cur.x) * rate; cur.z += (tz - cur.z) * rate;
        cur.y += (DRAG_Y + d.k * T * 1.6 - cur.y) * (1 - Math.exp(-dt * 18));
        if (dt > 0) { c.vx = lerp(c.vx, (cur.x - ox) / dt, 0.3); c.vz = lerp(c.vz, (cur.z - oz) / dt, 0.3); }
        cur.roll = clamp(-c.vx * 0.0042, -0.42, 0.42); cur.pitch = clamp(c.vz * 0.0042, -0.42, 0.42);
        cur.yaw += (0 - cur.yaw) * rate * 0.3; cur.flip = 0;
      } else if (c.mode === 'free') {
        const settled = this.celebrating ? this._celebrate(c, now) : true;
        if (!settled) { moving++; c.air = true; }
      } else {
        cur.x = r.x; cur.y = r.y; cur.z = r.z; cur.yaw = r.yaw; cur.flip = r.flip; cur.pitch = 0; cur.roll = 0;
      }
      // refusal wobble + red flash
      let sx = 0;
      if (c.shake) {
        const ts = (now - c.shake) / 0.42;
        if (ts >= 1) c.shake = 0; else if (ts >= 0) { sx = Math.sin(ts * TAU * 3) * 0.38 * (1 - ts); moving++; }
      }
      if (c.tint > 0) { c.tint = Math.max(0, c.tint - dt * 2.2); }
      this._e.set(cur.pitch, cur.yaw, cur.flip + cur.roll, 'YXZ');
      c.matrix.compose(this._v.set(cur.x + sx, cur.y, cur.z), this._q.setFromEuler(this._e), this._s);
      if (!c.air && c.mode === 'rest') pileH[r.pile] = Math.max(pileH[r.pile], r.y + T / 2);
    }
    // squared piles: cards buried under resting cards are drawn as one stretched block (far fewer triangles)
    const vis = this._vis; vis.fill(99);
    for (const c of this.cards) { const p = c.rest.pile; if (p < TABLEAU && (c.mode !== 'rest' || c.shake)) vis[p] = Math.min(vis[p], c.rest.index - 1); }
    this._fr.length = 0;
    for (let p = 0; p < TABLEAU; p++) {
      const n = this._pileN[p];
      let v = Math.min(vis[p], n - 1);
      if (p === WASTE) v = Math.min(v, n - 3);
      vis[p] = v;
      if (v > 0) {
        const b = pileBase(p), k = RL.n++;
        this._m4.compose(this._v.set(b.x, v * T / 2, b.z), this._q.identity(), this._s2.set(1, v, 1));
        RL.mesh.setMatrixAt(k, this._m4);
        RL.aCard.setXYZW(k, 0, 0, 1, 0);
      }
    }
    // the rest are written highest first so that covered cards fail the depth test before they are shaded
    const order = this._order;
    order.sort((a, b) => b.cur.y - a.cur.y);
    for (const c of order) {
      const r = c.rest;
      if (r.pile < TABLEAU && c.mode === 'rest' && r.index < vis[r.pile]) continue;
      if (r.pile < TABLEAU && c.mode === 'rest' && r.index > 0 && !c.shake) this._fr.push(c);
      const L = c.air ? AL : RL, k = L.n++;
      L.mesh.setMatrixAt(k, c.matrix);
      L.aCard.setXYZW(k, c.u, c.v, (this.highlight.has(c.id) ? 1.09 : 1) + (c.mode === 'free' ? c.glint : 0), c.tint * 0.38);
    }
    for (const L of [RL, AL]) { L.mesh.count = L.n; L.mesh.visible = L.n > 0; L.mesh.instanceMatrix.needsUpdate = true; L.aCard.needsUpdate = true; }
    this.moving = moving;
    this._updateShadows();
    if (this.celebrating) this._confettiUpdate(now, dt);
    return moving;
  }

  _addInst(layer, x, y, z, yaw, hw, hh, blur, op, inset, fringe = 0) {
    const i = layer.n++;
    this._q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    this._m4.compose(this._v.set(x, y, z), this._q, this._s);
    layer.mesh.setMatrixAt(i, this._m4);
    layer.rect.setXYZW(i, hw, hh, blur, op);
    layer.inset.setXY(i, inset, fringe);
  }
  _updateShadows() {
    const pileH = this._pileH, C = this.contact, D = this.drop, G = this.glow;
    C.n = 0; D.n = 0; G.n = 0;
    for (let i = 0; i < 52; i++) {
      const c = this.cards[i], cur = c.cur, r = c.rest;
      const waiting = c.mode === 'tween' && !c.air;
      if (!c.air && !waiting && r.shadow) {
        // contact shadow: hugs the outline of resting cards
        let hw = W / 2, hh = H / 2, cz = 0, blur = 0.4, op = 0.5, ox = 0.05, oz = 0.06, inset = 0.3;
        if (r.pile < TABLEAU && r.index === 0) { const ph = pileH[r.pile]; blur = 0.38 + ph * 0.5; ox = SH.x * ph * 0.75; oz = SH.z * ph * 0.75; op = 0.52; inset = blur * 0.45 + ph * 0.5 + 0.1; }
        else if (r.pile >= TABLEAU && r.index < r.n - 1) { const strip = r.strip + 0.55; hh = strip / 2; cz = -H / 2 + strip / 2; }
        const pileBottom = r.pile < TABLEAU && r.index === 0;
        this._addInst(C, cur.x + ox, cur.y - T / 2 + 0.012, cur.z + oz + cz, cur.yaw, hw, hh, blur, op, inset, pileBottom ? 0 : 1);
        if (pileBottom && r.n === 1) this._addInst(C, cur.x, cur.y - T / 2 + 0.014, cur.z, cur.yaw, W / 2, H / 2, 0.02, 0, 0.3, 1);
      } else if (c.air && !(c.mode === 'drag' && c.drag.k > 0) && !(c.mode === 'free' && cur.y > 2.4)) {
        // cast shadow of airborne cards, projected along the light onto whatever lies below
        const hgt = Math.max(0, cur.y - T / 2);
        let hw = Math.max(0.12, (W / 2) * Math.abs(Math.cos(cur.flip + cur.roll))), hh = Math.max(0.12, (H / 2) * Math.abs(Math.cos(cur.pitch))), cz = 0;
        if (c.mode === 'drag' && c.drag.n > 1) { const ext = (c.drag.n - 1) * FAN_UP * 0.92; hh += ext / 2; cz = ext / 2; }
        const blur = 0.4 + hgt * 0.26, op = 0.5 * (1 - 0.75 * smooth(hgt / 34));
        this._addInst(D, cur.x + SH.x * hgt, 0.02, cur.z + SH.z * hgt + cz, cur.yaw, hw, hh, blur, op, 99);
      }
    }
    if (this.celebrating) {
      // one soft pool of shade under the whole carousel instead of 52 overlapping blurred quads
      const t = this.clock - this.cel.t0, k = smooth((t - 0.5) / 1.6) * (1 - smooth((t - 9.6) / 1.6));
      if (k > 0.01) this._addInst(D, 0.5 + SH.x * 8, 0.02, 1.5 + SH.z * 8, 0, 19, 15.5, 7.5, 0.36 * k, 99, 2);
    }
    for (const c of this._fr) if (C.n < 64) this._addInst(C, c.cur.x, c.cur.y - T / 2 + 0.014, c.cur.z, c.cur.yaw, W / 2, H / 2, 0.02, 0, 0.3, 1);
    const g = this.glows;
    for (let i = 0; i < Math.min(g.length, 20); i++) this._addInst(G, g[i].x, (g[i].y || 0) + 0.03, g[i].z + (g[i].cz || 0), g[i].yaw || 0, W / 2 + 0.14, (g[i].hh || H / 2) + 0.14, 0.85, 1.0, 1.0);
    for (const L of [C, D, G]) {
      L.mesh.count = L.n; L.mesh.visible = L.n > 0;
      if (L.n) { L.mesh.instanceMatrix.needsUpdate = true; L.rect.needsUpdate = true; L.inset.needsUpdate = true; }
    }
  }
}
