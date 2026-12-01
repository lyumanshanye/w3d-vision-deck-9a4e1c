import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as R from './rules.js';

/* ============================== constants ============================== */
const CARD_W = 1.0, CARD_H = 1.4, CARD_T = 0.026, CORNER_R = 0.09;
const COL_X = (i) => (i - 3) * 1.24;
const TOP_Z = -2.78;
const TAB_Z0 = -0.92;
const Z_MAX = 3.55;
const DOWN_OFF = 0.26, UP_OFF = 0.42;
const TABLE_Y = 0;
const FACE_TEX_W = 320, FACE_TEX_H = 448;

const SUIT_COLOR = ['#1b1b1f', '#c22331', '#c22331', '#1b1b1f'];

/* ============================== tiny helpers ============================== */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => { const c1 = 1.20158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const $ = (id) => document.getElementById(id);

/* ============================== texture painting ============================== */
function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSuit(ctx, suit, x, y, s) {
  // s = full height of the glyph, centered at x,y (canvas coords, y down)
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  if (suit === 1) { // heart
    ctx.moveTo(0, 0.40 * s);
    ctx.bezierCurveTo(-0.52 * s, -0.02 * s, -0.36 * s, -0.44 * s, 0, -0.18 * s);
    ctx.bezierCurveTo(0.36 * s, -0.44 * s, 0.52 * s, -0.02 * s, 0, 0.40 * s);
  } else if (suit === 2) { // diamond
    ctx.moveTo(0, -0.44 * s);
    ctx.quadraticCurveTo(0.10 * s, -0.20 * s, 0.34 * s, 0);
    ctx.quadraticCurveTo(0.10 * s, 0.20 * s, 0, 0.44 * s);
    ctx.quadraticCurveTo(-0.10 * s, 0.20 * s, -0.34 * s, 0);
    ctx.quadraticCurveTo(-0.10 * s, -0.20 * s, 0, -0.44 * s);
  } else if (suit === 0) { // spade
    ctx.moveTo(0, -0.42 * s);
    ctx.bezierCurveTo(0.46 * s, -0.02 * s, 0.40 * s, 0.26 * s, 0.10 * s, 0.24 * s);
    ctx.quadraticCurveTo(0.06 * s, 0.34 * s, 0.17 * s, 0.44 * s);
    ctx.lineTo(-0.17 * s, 0.44 * s);
    ctx.quadraticCurveTo(-0.06 * s, 0.34 * s, -0.10 * s, 0.24 * s);
    ctx.bezierCurveTo(-0.40 * s, 0.26 * s, -0.46 * s, -0.02 * s, 0, -0.42 * s);
  } else { // club
    const r = 0.185 * s;
    ctx.arc(0, -0.21 * s, r, 0, Math.PI * 2);
    ctx.moveTo(-0.20 * s + r, 0.10 * s);
    ctx.arc(-0.20 * s, 0.10 * s, r, 0, Math.PI * 2);
    ctx.moveTo(0.20 * s + r, 0.10 * s);
    ctx.arc(0.20 * s, 0.10 * s, r, 0, Math.PI * 2);
    ctx.moveTo(0.09 * s, 0.16 * s);
    ctx.quadraticCurveTo(0.06 * s, 0.34 * s, 0.17 * s, 0.44 * s);
    ctx.lineTo(-0.17 * s, 0.44 * s);
    ctx.quadraticCurveTo(-0.06 * s, 0.34 * s, -0.09 * s, 0.16 * s);
    ctx.closePath();
  }
  ctx.fill();
  ctx.restore();
}

const PIPS = {
  0: [[0.5, 0.5, 1]],
  1: [[0.5, 0.255], [0.5, 0.745]],
  2: [[0.5, 0.255], [0.5, 0.5], [0.5, 0.745]],
  3: [[0.32, 0.255], [0.68, 0.255], [0.32, 0.745], [0.68, 0.745]],
  4: [[0.32, 0.255], [0.68, 0.255], [0.5, 0.5], [0.32, 0.745], [0.68, 0.745]],
  5: [[0.32, 0.255], [0.68, 0.255], [0.32, 0.5], [0.68, 0.5], [0.32, 0.745], [0.68, 0.745]],
  6: [[0.32, 0.255], [0.68, 0.255], [0.32, 0.5], [0.68, 0.5], [0.32, 0.745], [0.68, 0.745], [0.5, 0.3775]],
  7: [[0.32, 0.255], [0.68, 0.255], [0.32, 0.5], [0.68, 0.5], [0.32, 0.745], [0.68, 0.745], [0.5, 0.3775], [0.5, 0.6225]],
  8: [[0.32, 0.235], [0.68, 0.235], [0.32, 0.405], [0.68, 0.405], [0.32, 0.595], [0.68, 0.595], [0.32, 0.765], [0.68, 0.765], [0.5, 0.5]],
  9: [[0.32, 0.235], [0.68, 0.235], [0.32, 0.405], [0.68, 0.405], [0.32, 0.595], [0.68, 0.595], [0.32, 0.765], [0.68, 0.765], [0.5, 0.32], [0.5, 0.68]],
};

function paintFace(ctx, W, H, id) {
  const rank = R.rankOf(id), suit = R.suitOf(id), col = SUIT_COLOR[suit];
  // card stock paper
  const g = ctx.createLinearGradient(0, 0, W * 0.4, H);
  g.addColorStop(0, '#fdfdfb');
  g.addColorStop(0.55, '#f7f6f2');
  g.addColorStop(1, '#eeece6');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // faint paper grain
  ctx.globalAlpha = 0.05;
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = i % 2 ? '#000' : '#fff';
    ctx.fillRect(Math.random() * W, Math.random() * H, 1.4, 1.4);
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(0,0,0,0.10)';
  ctx.lineWidth = Math.max(1, W * 0.012);
  roundRectPath(ctx, W * 0.045, W * 0.045, W * 0.91, H - W * 0.09, W * 0.06);
  ctx.stroke();

  ctx.fillStyle = col;
  ctx.strokeStyle = col;
  const idxSize = W * 0.25;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `bold ${idxSize}px "Liberation Sans", Arial, sans-serif`;
  const rankStr = R.RANK_CHAR[rank];
  // top-left index
  ctx.fillText(rankStr, W * 0.155, H * 0.055 + idxSize * 0.82);
  drawSuit(ctx, suit, W * 0.152, H * 0.055 + idxSize * 0.82 + idxSize * 0.52, idxSize * 0.82);
  // bottom-right index (rotated)
  ctx.save();
  ctx.translate(W, H);
  ctx.rotate(Math.PI);
  ctx.fillText(rankStr, W * 0.155, H * 0.055 + idxSize * 0.82);
  drawSuit(ctx, suit, W * 0.152, H * 0.055 + idxSize * 0.82 + idxSize * 0.52, idxSize * 0.82);
  ctx.restore();

  // baked top-light sheen so unlit cards still read three-dimensional
  const sheen = ctx.createLinearGradient(0, 0, W * 0.25, H);
  sheen.addColorStop(0, 'rgba(255,255,255,0.20)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0.0)');
  sheen.addColorStop(1, 'rgba(60,60,70,0.10)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = col;
  ctx.strokeStyle = col;

  if (rank <= 9) {
    const list = PIPS[rank];
    const ps = rank === 0 ? W * 0.66 : (rank >= 8 ? W * 0.235 : rank >= 6 ? W * 0.26 : W * 0.285);
    for (const p of list) {
      const [px, py, scale] = p;
      ctx.save();
      ctx.translate(W * px, H * py);
      if (py > 0.5) ctx.rotate(Math.PI);
      drawSuit(ctx, suit, 0, 0, ps * (scale || 1));
      ctx.restore();
    }
  } else {
    // court card medallion
    const cx = W * 0.5, cy = H * 0.5;
    const mw = W * 0.66, mh = H * 0.46;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = suit === 1 || suit === 2 ? 'rgba(194,35,49,0.07)' : 'rgba(27,27,31,0.06)';
    roundRectPath(ctx, -mw / 2, -mh / 2, mw, mh, W * 0.03);
    ctx.fill();
    ctx.lineWidth = W * 0.016;
    roundRectPath(ctx, -mw / 2, -mh / 2, mw, mh, W * 0.03);
    ctx.stroke();
    ctx.lineWidth = W * 0.008;
    roundRectPath(ctx, -mw / 2 + W * 0.035, -mh / 2 + W * 0.035, mw - W * 0.07, mh - W * 0.07, W * 0.02);
    ctx.stroke();
    // lattice
    ctx.save();
    roundRectPath(ctx, -mw / 2 + W * 0.035, -mh / 2 + W * 0.035, mw - W * 0.07, mh - W * 0.07, W * 0.02);
    ctx.clip();
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = W * 0.012;
    for (let d = -mh; d < mw + mh; d += W * 0.09) {
      ctx.beginPath(); ctx.moveTo(-mw / 2 + d, -mh / 2); ctx.lineTo(-mw / 2 + d - mh, mh / 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-mw / 2 + d, -mh / 2); ctx.lineTo(-mw / 2 + d + mh, mh / 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    // letter + suits
    ctx.fillStyle = col;
    ctx.font = `bold ${W * 0.40}px "Liberation Serif", "Times New Roman", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(R.RANK_CHAR[rank], 0, W * 0.012);
    drawSuit(ctx, suit, 0, -mh / 2 + W * 0.13, W * 0.19);
    ctx.save(); ctx.rotate(Math.PI); drawSuit(ctx, suit, 0, -mh / 2 + W * 0.13, W * 0.19); ctx.restore();
    ctx.restore();
  }
}

function paintBack(ctx, W, H) {
  ctx.fillStyle = '#f6f4ee';
  ctx.fillRect(0, 0, W, H);
  const m = W * 0.075;
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#9d2233');
  g.addColorStop(0.5, '#7d1626');
  g.addColorStop(1, '#9d2233');
  ctx.fillStyle = g;
  roundRectPath(ctx, m, m, W - 2 * m, H - 2 * m, W * 0.05);
  ctx.fill();
  ctx.save();
  roundRectPath(ctx, m, m, W - 2 * m, H - 2 * m, W * 0.05);
  ctx.clip();
  // diamond lattice
  ctx.strokeStyle = 'rgba(255,235,225,0.30)';
  ctx.lineWidth = W * 0.012;
  const step = W * 0.115;
  for (let d = -H; d < W + H; d += step) {
    ctx.beginPath(); ctx.moveTo(d, 0); ctx.lineTo(d + H, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(d, 0); ctx.lineTo(d - H, H); ctx.stroke();
  }
  // dots at intersections
  ctx.fillStyle = 'rgba(255,240,230,0.35)';
  for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
    ctx.beginPath(); ctx.arc(x + ((y / step) % 2) * step * 0.5, y, W * 0.012, 0, Math.PI * 2); ctx.fill();
  }
  // center rosette
  ctx.translate(W / 2, H / 2);
  ctx.strokeStyle = 'rgba(255,240,230,0.5)';
  ctx.lineWidth = W * 0.014;
  for (let i = 0; i < 8; i++) {
    ctx.save(); ctx.rotate((i * Math.PI) / 4);
    ctx.beginPath(); ctx.ellipse(0, -W * 0.13, W * 0.055, W * 0.13, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(0, 0, W * 0.05, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,240,230,0.55)'; ctx.fill();
  ctx.restore();
  const bsh = ctx.createLinearGradient(0, 0, W * 0.3, H);
  bsh.addColorStop(0, 'rgba(255,255,255,0.14)');
  bsh.addColorStop(0.5, 'rgba(255,255,255,0)');
  bsh.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = bsh;
  ctx.fillRect(0, 0, W, H);
  // inner border line
  ctx.strokeStyle = 'rgba(255,245,235,0.65)';
  ctx.lineWidth = W * 0.014;
  roundRectPath(ctx, m * 1.5, m * 1.5, W - 3 * m, H - 3 * m, W * 0.04);
  ctx.stroke();
}

function paintPlaceholder(ctx, W, H, kind, suit) {
  ctx.clearRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.30)';
  ctx.lineWidth = W * 0.02;
  ctx.setLineDash([W * 0.06, W * 0.045]);
  roundRectPath(ctx, W * 0.03, W * 0.03, W * 0.94, H - W * 0.06, W * 0.08);
  ctx.stroke();
  ctx.setLineDash([]);
  if (kind === 'foundation') {
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    drawSuit(ctx, suit, W / 2, H / 2, W * 0.42);
  } else if (kind === 'stock') {
    ctx.strokeStyle = 'rgba(255,255,255,0.32)';
    ctx.lineWidth = W * 0.045;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, W * 0.20, -0.4, Math.PI * 1.45);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    const a = Math.PI * 1.45, cx = W / 2 + Math.cos(a) * W * 0.20, cy = H / 2 + Math.sin(a) * W * 0.20;
    ctx.beginPath();
    ctx.moveTo(cx + W * 0.07, cy - W * 0.02);
    ctx.lineTo(cx - W * 0.05, cy - W * 0.07);
    ctx.lineTo(cx - W * 0.01, cy + W * 0.07);
    ctx.closePath(); ctx.fill();
  }
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function canvasTexture(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* felt texture (procedural baize) with baked pile guides */
const FELT_W = 11.2, FELT_H = 9.4, FELT_PX = 2048;
function feltUV(x, z) {
  // world table coords -> pixel coords in the felt canvas
  return [((x / FELT_W) + 0.5) * FELT_PX, (0.5 + (z + 0.4) / FELT_H) * FELT_PX];
}
function makeFeltTexture(drawGuides) {
  const S = FELT_PX;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1d6b45';
  ctx.fillRect(0, 0, S, S);
  const img = ctx.getImageData(0, 0, S, S);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 24;
    d[i] = clamp(d[i] + n * 0.7, 0, 255);
    d[i + 1] = clamp(d[i + 1] + n, 0, 255);
    d[i + 2] = clamp(d[i + 2] + n * 0.8, 0, 255);
  }
  ctx.putImageData(img, 0, 0);
  ctx.globalAlpha = 0.05;
  for (let i = 0; i < 130; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = 40 + Math.random() * 200;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, Math.random() > 0.5 ? '#2f8a5c' : '#124b30');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (drawGuides) drawGuides(ctx);
  const tex = canvasTexture(c);
  tex.repeat.set(1 / FELT_W, 1 / FELT_H);
  tex.offset.set(0.5, 0.5);
  tex.anisotropy = 2;
  return tex;
}

/* ============================== card geometry ============================== */
function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function buildCardGeometry() {
  const shape = roundedRectShape(CARD_W, CARD_H, CORNER_R);
  const front = new THREE.ShapeGeometry(shape, 10);
  // remap uv 0..1
  const fp = front.attributes.position, fuv = front.attributes.uv;
  for (let i = 0; i < fuv.count; i++) {
    fuv.setXY(i, (fp.getX(i) + CARD_W / 2) / CARD_W, (fp.getY(i) + CARD_H / 2) / CARD_H);
  }
  front.translate(0, 0, CARD_T / 2);
  const back = front.clone();
  back.rotateX(Math.PI);
  // walls
  const pts = shape.getPoints(10);
  const n = pts.length;
  const wpos = [], wnor = [], wuv = [], widx = [];
  const z0 = -CARD_T / 2, z1 = CARD_T / 2;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = dy / len, ny = -dx / len;
    const base = wpos.length / 3;
    wpos.push(a.x, a.y, z0, b.x, b.y, z0, b.x, b.y, z1, a.x, a.y, z1);
    for (let k = 0; k < 4; k++) wnor.push(nx, ny, 0);
    wuv.push(0, 0, 1, 0, 1, 1, 0, 1);
    widx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(fp.count * 3 * 2 + wpos.length);
  const nor = new Float32Array(pos.length);
  const uv = new Float32Array(fp.count * 2 * 2 + wuv.length);
  pos.set(fp.array, 0);
  pos.set(back.attributes.position.array, fp.count * 3);
  pos.set(wpos, fp.count * 6);
  nor.set(front.attributes.normal.array, 0);
  nor.set(back.attributes.normal.array, fp.count * 3);
  nor.set(wnor, fp.count * 6);
  uv.set(fuv.array, 0);
  uv.set(back.attributes.uv.array, fp.count * 2);
  uv.set(wuv, fp.count * 4);
  const index = [];
  for (let i = 0; i < front.index.count; i++) index.push(front.index.getX(i));
  const fCount = front.index.count;
  for (let i = 0; i < back.index.count; i++) index.push(back.index.getX(i) + fp.count);
  const bCount = back.index.count;
  for (let i = 0; i < widx.length; i++) index.push(widx[i] + fp.count * 2);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.addGroup(0, fCount, 0);
  geo.addGroup(fCount, bCount, 1);
  geo.addGroup(fCount + bCount, widx.length, 2);
  geo.userData.faceVerts = fp.count;
  geo.computeBoundingSphere();
  return geo;
}

/* ============================== main app ============================== */
class Solitaire {
  constructor() {
    this.frame = 0;
    this.t0 = performance.now();
    this.mode = 'attract';
    this.won = false;
    this.moves = 0;
    this.recycles = 0;
    this.startTime = 0;
    this.endTime = 0;
    this.seed = 'FORTUNE-2';
    this.inspect = false;
    this.tweens = [];
    this.undoStack = [];
    this.autoTimer = null;
    this.celebration = null;
    this.cardVis = [];
    this.drag = null;
    this.pointerNdc = new THREE.Vector2();
    this.raycaster = new THREE.Raycaster();
    this.tmpV = new THREE.Vector3();
    this.tmpQ = new THREE.Quaternion();
    this.movingFlags = new Array(52).fill(false);
  }

  async init() {
    const canvas = $('scene');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderScale = 0.85;
    this._ftAcc = 0; this._ftN = 0;
    this.renderer.setPixelRatio((window.devicePixelRatio || 1) * this.renderScale);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07090c);

    this.camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 120);
    this.camera.position.set(0, 8.6, 7.4);
    this.homeCam = { pos: new THREE.Vector3(0, 8.6, 7.4), tgt: new THREE.Vector3(0, 0.1, -0.55) };

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(this.homeCam.tgt);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.minDistance = 3.5;
    this.controls.maxDistance = 20;
    this.controls.minPolarAngle = 0.12;
    this.controls.maxPolarAngle = 1.32;
    this.controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: -1, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.controls.enabled = true;


    this.buildLights();
    this.buildTable();
    this.buildCards();
    this.buildPlaceholders();
    this.buildUI();
    this.bindEvents();

    $('attractseed').textContent = this.seed;
    this.state = R.deal(this.seed);
    this.placeAllInstant();
    this.startDeal(true);

    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.setAnimationLoop(() => this.tick());
    $('loading').classList.add('hidden');
  }

  buildLights() {
    const hemi = new THREE.HemisphereLight(0x54626f, 0x141a16, 1.05);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff1dc, 2.6);
    key.position.set(5.5, 10, 6.5);
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512);
    key.shadow.camera.left = -8.5; key.shadow.camera.right = 8.5;
    key.shadow.camera.top = 8.5; key.shadow.camera.bottom = -8.5;
    key.shadow.camera.near = 1; key.shadow.camera.far = 30;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 2;
    this.scene.add(key);
    this.key = key;

  }

  buildTable() {
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a6a48 });
    const loader = new THREE.TextureLoader();
    const wt = loader.load('./assets/wood049_color.jpg');
    wt.colorSpace = THREE.SRGBColorSpace;
    wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.repeat.set(2.2, 2.0); wt.anisotropy = 2;
    wood.map = wt;

    // wooden slab
    const slabShape = roundedRectShape(12.4, 10.6, 1.1);
    const slabGeo = new THREE.ExtrudeGeometry(slabShape, { depth: 0.55, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2, curveSegments: 10 });
    slabGeo.rotateX(-Math.PI / 2);
    slabGeo.translate(0, -0.62, -0.4);
    const slab = new THREE.Mesh(slabGeo, wood);
    slab.receiveShadow = true;
    this.scene.add(slab);

    // felt inlay with baked pile guides
    const self = this;
    const feltTex = makeFeltTexture((ctx) => self.paintFeltGuides(ctx));
    const feltMat = new THREE.MeshLambertMaterial({ map: feltTex });
    const feltShape = roundedRectShape(FELT_W, FELT_H, 0.7);
    const feltGeo = new THREE.ExtrudeGeometry(feltShape, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.03, bevelSegments: 2, curveSegments: 10 });
    feltGeo.rotateX(-Math.PI / 2);
    feltGeo.translate(0, -0.101, -0.4);
    const feltMesh = new THREE.Mesh(feltGeo, feltMat);
    feltMesh.receiveShadow = true;
    this.scene.add(feltMesh);

  }

  paintFeltGuides(ctx) {
    const px = FELT_PX / FELT_W;      // pixels per world unit (x)
    const pz = FELT_PX / FELT_H;      // pixels per world unit (z)
    const cw = CARD_W * px, ch = CARD_H * pz;
    const guide = (x, z) => {
      const [cx, cy] = feltUV(x, z);
      ctx.strokeStyle = 'rgba(230,255,240,0.20)';
      ctx.lineWidth = px * 0.022;
      ctx.setLineDash([px * 0.07, px * 0.055]);
      roundRectPath(ctx, cx - cw / 2, cy - ch / 2, cw, ch, px * 0.09);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    for (let c = 0; c < 7; c++) guide(COL_X(c), TAB_Z0);
    for (let f = 0; f < 4; f++) {
      const x = COL_X(3 + f);
      guide(x, TOP_Z);
      const [cx, cy] = feltUV(x, TOP_Z);
      ctx.fillStyle = 'rgba(230,255,255,0.16)';
      drawSuit(ctx, f, cx, cy, cw * 0.44);
    }
    // stock recycle glyph
    {
      const [cx, cy] = feltUV(COL_X(0), TOP_Z);
      ctx.strokeStyle = 'rgba(230,255,240,0.22)';
      ctx.lineWidth = px * 0.045;
      ctx.beginPath();
      ctx.arc(cx, cy, cw * 0.20, -0.4, Math.PI * 1.45);
      ctx.stroke();
      ctx.fillStyle = 'rgba(230,255,240,0.22)';
      const a = Math.PI * 1.45, ax = cx + Math.cos(a) * cw * 0.20, ay = cy + Math.sin(a) * cw * 0.20;
      ctx.beginPath();
      ctx.moveTo(ax + cw * 0.07, ay - cw * 0.02);
      ctx.lineTo(ax - cw * 0.05, ay - cw * 0.07);
      ctx.lineTo(ax - cw * 0.01, ay + cw * 0.07);
      ctx.closePath(); ctx.fill();
    }
    // subtle table vignette on the felt
    const [mx, my] = feltUV(0, -0.4);
    const g = ctx.createRadialGradient(mx, my, FELT_PX * 0.18, mx, my, FELT_PX * 0.62);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, FELT_PX, FELT_PX);
  }
  buildCards() {
    this.cardGeoBase = buildCardGeometry();
    const CW = 256, CH = 358, PAD = 5, COLS = 8;
    const atlas = makeCanvas(CW * COLS, CH * 7);
    const actx = atlas.getContext('2d');
    const cellRect = (i) => {
      const c = i % COLS, r = (i / COLS) | 0;
      const u0 = (c * CW + PAD) / (CW * COLS), u1 = ((c + 1) * CW - PAD) / (CW * COLS);
      const v1 = 1 - (r * CH + PAD) / (CH * 7), v0 = 1 - ((r + 1) * CH - PAD) / (CH * 7);
      return [u0, v0, u1, v1];
    };
    for (let id = 0; id < 52; id++) {
      const c = id % COLS, r = (id / COLS) | 0;
      actx.save();
      actx.beginPath(); actx.rect(c * CW, r * CH, CW, CH); actx.clip();
      actx.translate(c * CW + PAD, r * CH + PAD);
      paintFace(actx, CW - PAD * 2, CH - PAD * 2, id);
      actx.restore();
    }
    {
      const c = 52 % COLS, r = (52 / COLS) | 0;
      actx.save(); actx.translate(c * CW + PAD, r * CH + PAD);
      paintBack(actx, CW - PAD * 2, CH - PAD * 2);
      actx.restore();
    }
    {
      const c = 53 % COLS, r = (53 / COLS) | 0;
      const g = actx.createLinearGradient(0, r * CH, 0, (r + 1) * CH);
      g.addColorStop(0, '#efe9dd'); g.addColorStop(0.5, '#f6f1e7'); g.addColorStop(1, '#d9d2c2');
      actx.fillStyle = g; actx.fillRect(c * CW, r * CH, CW, CH);
    }
    this.atlasCanvas = atlas;
    this.atlasTex = canvasTexture(atlas);
    this.atlasTex.anisotropy = 2;
    this.cardMat = new THREE.MeshBasicMaterial({ map: this.atlasTex });

    // ---- all 52 cards in ONE dynamic mesh: one draw call ----
    const base = this.cardGeoBase;
    const vCount = base.attributes.position.count;
    const iCount = base.index.count;
    this.cardVertCount = vCount;
    const pos = new Float32Array(vCount * 3 * 52);
    const nor = new Float32Array(vCount * 3 * 52);
    const uv = new Float32Array(vCount * 2 * 52);
    const idx = new Uint32Array(iCount * 52);
    const bPos = base.attributes.position.array, bNor = base.attributes.normal.array, bUv = base.attributes.uv.array, bIdx = base.index.array;
    const fN = base.userData.faceVerts;
    const map = (r, u, v) => [r[0] + u * (r[2] - r[0]), r[1] + v * (r[3] - r[1])];
    const backRect = cellRect(52), edgeRect = cellRect(53);
    for (let id = 0; id < 52; id++) {
      const rect = cellRect(id);
      const vo = id * vCount, io = id * iCount;
      for (let i = 0; i < vCount; i++) {
        const u = bUv[i * 2], v = bUv[i * 2 + 1];
        const p = i < fN ? map(rect, u, v) : (i < 2 * fN ? map(backRect, u, v) : map(edgeRect, u, v));
        uv[(vo + i) * 2] = p[0]; uv[(vo + i) * 2 + 1] = p[1];
      }
      for (let i = 0; i < iCount; i++) idx[io + i] = bIdx[i] + vo;
    }
    const geo = new THREE.BufferGeometry();
    this.batchPos = new THREE.BufferAttribute(pos, 3); this.batchPos.setUsage(THREE.DynamicDrawUsage);
    this.batchNor = new THREE.BufferAttribute(nor, 3); this.batchNor.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.batchPos);
    geo.setAttribute('normal', this.batchNor);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 30);
    this.batchMesh = new THREE.Mesh(geo, this.cardMat);
    this.batchMesh.castShadow = true;
    this.batchMesh.receiveShadow = false;
    this.batchMesh.frustumCulled = false;
    this.scene.add(this.batchMesh);
    this.cardGroup = new THREE.Group();
    this.scene.add(this.cardGroup);
    this.cardMeshes = [];
    this._lastPos = []; this._lastQuat = [];
    for (let id = 0; id < 52; id++) {
      const obj = new THREE.Object3D();
      this.cardVis.push({ mesh: obj, faceUp: false, anims: [] });
      this._lastPos.push(new THREE.Vector3(Infinity, 0, 0));
      this._lastQuat.push(new THREE.Quaternion(2, 0, 0, 0));
    }
    this.localPos = bPos; this.localNor = bNor;
  }
  syncBatch() {
    const P = this.batchPos.array, N = this.batchNor.array;
    const lp = this.localPos, ln = this.localNor;
    const vc = this.cardVertCount;
    let dirty = false;
    const v = new THREE.Vector3();
    for (let id = 0; id < 52; id++) {
      const o = this.cardVis[id].mesh;
      if (o.position.equals(this._lastPos[id]) && o.quaternion.equals(this._lastQuat[id])) continue;
      dirty = true;
      this._lastPos[id].copy(o.position);
      this._lastQuat[id].copy(o.quaternion);
      const q = o.quaternion, vo = id * vc;
      for (let i = 0; i < vc; i++) {
        v.set(lp[i * 3], lp[i * 3 + 1], lp[i * 3 + 2]).applyQuaternion(q).add(o.position);
        P[(vo + i) * 3] = v.x; P[(vo + i) * 3 + 1] = v.y; P[(vo + i) * 3 + 2] = v.z;
        v.set(ln[i * 3], ln[i * 3 + 1], ln[i * 3 + 2]).applyQuaternion(q);
        N[(vo + i) * 3] = v.x; N[(vo + i) * 3 + 1] = v.y; N[(vo + i) * 3 + 2] = v.z;
      }
    }
    if (dirty) {
      this.batchPos.needsUpdate = true;
      this.batchNor.needsUpdate = true;
      this.renderer.shadowMap.needsUpdate = true;
    }
  }
  buildPlaceholders() {
    // pile guides are baked into the felt; keep an invisible proxy so the
    // empty stock can still be clicked to recycle
    const geo = new THREE.PlaneGeometry(CARD_W, CARD_H);
    geo.rotateX(-Math.PI / 2);
    this.phStock = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ visible: false }));
    this.phStock.position.set(COL_X(0), TABLE_Y + 0.01, TOP_Z);
    this.scene.add(this.phStock);
    // drop-target glow rings
    this.glowMat = new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide });
    this.glows = [];
    for (let i = 0; i < 11; i++) {
      const outer = roundedRectShape(CARD_W * 1.07, CARD_H * 1.06, CORNER_R * 1.2);
      outer.holes.push(new THREE.Path(roundedRectShape(CARD_W * 0.95, CARD_H * 0.96, CORNER_R).getPoints(20)));
      const g = new THREE.ShapeGeometry(outer, 6);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, this.glowMat);
      m.position.y = TABLE_Y + 0.006;
      m.visible = false;
      m.renderOrder = 2;
      this.scene.add(m);
      this.glows.push(m);
    }
  }
  /* ---------------- layout ---------------- */
  slotJitter(id, i) {
    const h = R.hashSeed('j' + id + '_' + i);
    return ((h & 255) / 255 - 0.5) * 0.022;
  }
  computeSlots() {
    const slots = new Array(52);
    const st = this.state;
    // stock
    st.stock.forEach((e, i) => {
      slots[e.c] = { x: COL_X(0) + this.slotJitter(e.c, i) * 0.6, y: TABLE_Y + CARD_T / 2 + i * CARD_T * 0.62, z: TOP_Z + this.slotJitter(e.c, i + 99) * 0.4, u: 0 };
    });
    // waste
    st.waste.forEach((e, i) => {
      const top = i === st.waste.length - 1;
      slots[e.c] = { x: COL_X(1) + this.slotJitter(e.c, i) * (top ? 0.4 : 1), y: TABLE_Y + CARD_T / 2 + i * CARD_T * 0.62, z: TOP_Z + this.slotJitter(e.c, i + 99) * (top ? 0.3 : 1), u: 1 };
    });
    // foundations
    st.foundations.forEach((p, f) => p.forEach((e, i) => {
      slots[e.c] = { x: COL_X(3 + f), y: TABLE_Y + CARD_T / 2 + i * CARD_T * 0.62, z: TOP_Z, u: 1 };
    }));
    // tableau
    st.tableau.forEach((pile, c) => {
      // compression
      let need = 0;
      for (let k = 0; k < pile.length; k++) need += (k < pile.length - 1) ? (pile[k].u ? UP_OFF : DOWN_OFF) : 0;
      const avail = Z_MAX - TAB_Z0;
      const scale = need > avail ? avail / need : 1;
      let z = TAB_Z0;
      pile.forEach((e, k) => {
        slots[e.c] = { x: COL_X(c), y: TABLE_Y + CARD_T / 2 + k * CARD_T * 0.9, z, u: e.u };
        if (k < pile.length - 1) z += (pile[k].u ? UP_OFF : DOWN_OFF) * scale;
      });
    });
    return slots;
  }
  placeAllInstant() {
    const slots = this.computeSlots();
    for (let id = 0; id < 52; id++) {
      const s = slots[id];
      const v = this.cardVis[id];
      v.faceUp = !!s.u;
      v.anims.length = 0;
      v.mesh.position.set(s.x, s.y, s.z);
      v.mesh.quaternion.copy(this.quatFor(s.u));
    }
  }
  quatFor(u) {
    if (!this._qUp) {
      this._qUp = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
      this._qDown = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    }
    return u ? this._qUp : this._qDown;
  }

  /* ---------------- tweening ---------------- */
  addTween(id, to, opt = {}) {
    const v = this.cardVis[id];
    const tw = {
      id,
      fromP: v.mesh.position.clone(),
      toP: to.pos.clone(),
      fromQ: v.mesh.quaternion.clone(),
      toQ: to.quat.clone(),
      t: -(opt.delay || 0),
      dur: opt.dur != null ? opt.dur : 0.34,
      arc: opt.arc != null ? opt.arc : 0.28,
      ease: opt.ease || easeInOut,
      onDone: opt.onDone || null,
    };
    v.anims.push(tw);
    this.tweens.push(tw);
    return tw;
  }
  clearTweens(id) {
    const v = this.cardVis[id];
    this.tweens = this.tweens.filter((t) => t.id !== id);
    v.anims.length = 0;
  }
  stepTweens(dt) {
    if (!this.tweens.length) return;
    const done = [];
    for (const tw of this.tweens) {
      tw.t += dt;
      if (tw.t < 0) { this.movingFlags[tw.id] = true; continue; }
      const v = this.cardVis[tw.id];
      const k = clamp(tw.t / tw.dur, 0, 1);
      const e = tw.ease(k);
      v.mesh.position.lerpVectors(tw.fromP, tw.toP, e);
      if (tw.arc) v.mesh.position.y += Math.sin(Math.PI * clamp(k, 0, 1)) * tw.arc;
      v.mesh.quaternion.slerpQuaternions(tw.fromQ, tw.toQ, e);
      this.movingFlags[tw.id] = true;
      if (k >= 1) done.push(tw);
    }
    for (const tw of done) {
      const v = this.cardVis[tw.id];
      v.anims = v.anims.filter((a) => a !== tw);
      this.tweens = this.tweens.filter((a) => a !== tw);
      v.mesh.position.copy(tw.toP);
      v.mesh.quaternion.copy(tw.toQ);
      if (!v.anims.length) this.movingFlags[tw.id] = false;
      if (tw.onDone) tw.onDone();
    }
    if (this.tweens.length || done.length) this.renderer.shadowMap.needsUpdate = true;
  }

  /* ---------------- game flow ---------------- */
  slotToTarget(s) { return { pos: new THREE.Vector3(s.x, s.y, s.z), quat: this.quatFor(s.u) }; }

  animateToSlots(changed, opt = {}) {
    const slots = this.computeSlots();
    let i = 0;
    for (const id of changed) {
      const s = slots[id];
      const v = this.cardVis[id];
      const flip = !!s.u !== v.faceUp;
      v.faceUp = !!s.u;
      this.clearTweens(id);
      const stagger = (opt.stagger != null ? opt.stagger : 0.045) * i++;
      if (flip && opt.flip !== false) {
        // move first, then flip in place
        const mid = { pos: new THREE.Vector3(s.x, s.y, s.z), quat: v.mesh.quaternion.clone() };
        this.addTween(id, mid, { dur: opt.dur != null ? opt.dur : 0.3, arc: opt.arc != null ? opt.arc : 0.22, delay: stagger, ease: easeInOut });
        this.addTween(id, this.slotToTarget(s), { dur: 0.34, arc: 0.3, delay: stagger + (opt.dur != null ? opt.dur : 0.3) * 0.92, ease: easeInOut });
      } else {
        this.addTween(id, this.slotToTarget(s), { dur: opt.dur != null ? opt.dur : 0.34, arc: opt.arc != null ? opt.arc : 0.3, delay: stagger, ease: easeInOut });
      }
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  findCard(id) {
    const st = this.state;
    for (let c = 0; c < 7; c++) { const i = st.tableau[c].findIndex((e) => e.c === id); if (i >= 0) return { kind: 'tab', c, i }; }
    for (let f = 0; f < 4; f++) { const i = st.foundations[f].findIndex((e) => e.c === id); if (i >= 0) return { kind: 'found', f, i }; }
    { const i = st.stock.findIndex((e) => e.c === id); if (i >= 0) return { kind: 'stock', i }; }
    { const i = st.waste.findIndex((e) => e.c === id); if (i >= 0) return { kind: 'waste', i }; }
    return null;
  }

  pushUndo() {
    this.undoStack.push({ st: R.cloneState(this.state), moves: this.moves, recycles: this.recycles });
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.updateUndoButton();
  }

  performMove(m, opt = {}) {
    const before = {};
    const affected = new Set();
    const collect = (pile) => pile.forEach((e) => affected.add(e.c));
    // cards that will move
    if (m.t === 'draw') affected.add(this.state.stock[this.state.stock.length - 1].c);
    if (m.t === 'recycle') this.state.waste.forEach((e) => affected.add(e.c));
    if (m.t === 'wt' || m.t === 'wf') affected.add(this.state.waste[this.state.waste.length - 1].c);
    if (m.t === 'tf') affected.add(this.state.tableau[m.c][this.state.tableau[m.c].length - 1].c);
    if (m.t === 'tt') for (let i = m.i; i < this.state.tableau[m.c].length; i++) affected.add(this.state.tableau[m.c][i].c);
    if (m.t === 'ft') affected.add(this.state.foundations[m.f][this.state.foundations[m.f].length - 1].c);
    // source column top may flip
    if (m.t === 'tt' || m.t === 'tf') {
      const p = this.state.tableau[m.c];
      const idx = m.t === 'tf' ? p.length - 2 : m.i - 1;
      if (idx >= 0 && !p[idx].u) affected.add(p[idx].c);
    }
    if (opt.record !== false) this.pushUndo();
    R.applyMove(this.state, m);
    if (m.t === 'recycle') this.recycles++;
    if (opt.countMove !== false) this.moves++;
    this.animateToSlots(affected, opt);
    this.updateHUD();
    this.updatePlaceholders();
    if (R.isWon(this.state)) this.onWin();
    return true;
  }

  tryMove(m, opt = {}) {
    // validate then perform, else report
    if (!this.moveIsLegal(m)) { this.toast('Illegal move'); return false; }
    return this.performMove(m, opt);
  }
  moveIsLegal(m) {
    return R.legalMoves(this.state).some((x) => JSON.stringify(x) === JSON.stringify(m));
  }

  undo() {
    if (!this.undoStack.length) { this.toast('Nothing to undo'); return; }
    const snap = this.undoStack.pop();
    this.state = snap.st;
    this.moves = snap.moves;
    this.recycles = snap.recycles;
    this.won = false;
    this.celebration = null;
    $('winpanel').classList.add('hidden');
    const all = [];
    for (let i = 0; i < 52; i++) all.push(i);
    this.animateToSlots(all, { stagger: 0.006, dur: 0.3, arc: 0.18 });
    this.updateHUD();
    this.updatePlaceholders();
    this.updateUndoButton();
  }

  newGame(seed, instant) {
    this.seed = seed != null ? seed : this.seed;
    $('seed').value = this.seed;
    this.stopAuto();
    this.undoStack = [];
    this.moves = 0;
    this.recycles = 0;
    this.won = false;
    this.celebration = null;
    $('winpanel').classList.add('hidden');
    this.state = R.deal(this.seed);
    this.startTime = this.mode === 'player' ? performance.now() : 0;
    this.endTime = 0;
    if (instant) this.placeAllInstant();
    this.startDeal(false);
    this.updateHUD();
    this.updatePlaceholders();
    this.updateUndoButton();
  }

  startDeal(fromAttract) {
    // all cards to stock stack, then fly out in deal order
    const st = this.state;
    const order = [];
    for (let r = 0; r < 7; r++) for (let c = r; c < 7; c++) order.push({ c, r });
    // instant-place everything face down at stock
    const stockSlot = { x: COL_X(0), y: TABLE_Y + CARD_T / 2, z: TOP_Z };
    for (let id = 0; id < 52; id++) {
      const v = this.cardVis[id];
      this.clearTweens(id);
      v.faceUp = false;
      v.mesh.position.set(stockSlot.x + this.slotJitter(id, 3) * 0.5, stockSlot.y, stockSlot.z + this.slotJitter(id, 77) * 0.4);
      v.mesh.quaternion.copy(this.quatFor(0));
      this.movingFlags[id] = false;
    }
    const slots = this.computeSlots();
    let i = 0;
    for (const d of order) {
      const entry = st.tableau[d.c][d.r];
      const s = slots[entry.c];
      const v = this.cardVis[entry.c];
      v.faceUp = !!s.u;
      const delay = 0.15 + i * 0.052;
      this.addTween(entry.c, this.slotToTarget(s), { dur: 0.36, arc: 0.5, delay, ease: easeOut });
      i++;
    }
    this.dealDoneAt = this.tNow() + 0.15 + order.length * 0.052 + 0.4;
    this.renderer.shadowMap.needsUpdate = true;
    this.updatePlaceholders();
  }

  tNow() { return (performance.now() - this.t0) / 1000; }

  /* ---------------- attract mode ---------------- */
  beginAttractPlay() {
    this.attractRnd = R.mulberry32(987654321);
    this.attractMovesLeft = 9;
    this.attractNextAt = this.tNow() + 1.0;
  }
  attractStep() {
    if (this.mode !== 'attract') return;
    const now = this.tNow();
    if (this.dealDoneAt && now < this.dealDoneAt) return;
    if (now < 10) return;
    if (this.attractMovesLeft == null) { this.beginAttractPlay(); return; }
    if (now < this.attractNextAt) return;
    if (this.tweens.length) { this.attractNextAt = now + 0.3; return; }
    if (this.attractMovesLeft <= 0) { this.attractMovesLeft = null; this.attractNextAt = Infinity; return; }
    const m = R.chooseAutoMove(this.state, this.attractRnd);
    if (!m) { this.attractMovesLeft = null; this.attractNextAt = Infinity; return; }
    this.attractMovesLeft--;
    this.attractNextAt = now + 1.05;
    this.performMove(m, { record: false, countMove: false, stagger: 0.02 });
  }

  handOverControl() {
    if (this.mode === 'player') return;
    this.mode = 'player';
    $('attract').classList.add('hidden');
    $('hint').textContent = 'Drag cards to move • double-click sends to foundation • click stock to draw • right-drag orbits';
    this.stopAuto();
    this.undoStack = [];
    this.moves = 0;
    this.recycles = 0;
    this.won = false;
    this.state = R.deal(this.seed);
    this.startTime = performance.now();
    this.endTime = 0;
    // regroup cards to the fresh deal quickly
    const all = []; for (let i = 0; i < 52; i++) all.push(i);
    this.animateToSlots(all, { stagger: 0.004, dur: 0.4, arc: 0.24, flip: true });
    this.updateHUD();
    this.updatePlaceholders();
    this.updateUndoButton();
    this.flyCamera(this.homeCam.pos, this.homeCam.tgt);
    this.toast('Your move — good luck!');
  }

  /* ---------------- win ---------------- */
  onWin() {
    this.won = true;
    this.endTime = performance.now();
    this.stopAuto();
    this.celebration = { started: this.tNow(), launched: 0, bodies: [] };
    // gather all cards from foundations in a launch order
    const order = [];
    for (let f = 0; f < 4; f++) for (let k = this.state.foundations[f].length - 1; k >= 0; k--) order.push(this.state.foundations[f][k].c);
    this.celebration.order = order;
    $('winpanel').classList.remove('hidden');
    $('winmoves').textContent = this.moves;
    $('wintime').textContent = fmtTime((this.endTime - this.startTime) / 1000);
    this.updateHUD();
  }
  celebrationStep(dt) {
    const cel = this.celebration;
    if (!cel) return;
    const now = this.tNow();
    // launch schedule
    const want = Math.min(cel.order.length, Math.floor((now - cel.started) / 0.055));
    while (cel.launched < want) {
      const id = cel.order[cel.launched++];
      const v = this.cardVis[id];
      this.clearTweens(id);
      const m = v.mesh;
      cel.bodies.push({
        id,
        p: m.position.clone(),
        v: new THREE.Vector3((Math.random() - 0.5) * 5.2, 5.0 + Math.random() * 3.6, (Math.random() - 0.5) * 5.0),
        av: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9),
        q: m.quaternion.clone(),
        rest: 0,
      });
      this.movingFlags[id] = true;
    }
    if (!cel.bodies.length) return;
    const g = -16;
    for (const b of cel.bodies) {
      if (b.rest > 1.4) continue;
      b.v.y += g * dt;
      b.p.addScaledVector(b.v, dt);
      // spin
      const dq = new THREE.Quaternion().setFromAxisAngle(b.av.clone().normalize(), b.av.length() * dt);
      b.q.premultiply(dq);
      if (b.p.y < TABLE_Y + CARD_T / 2 && b.v.y < 0) {
        b.p.y = TABLE_Y + CARD_T / 2;
        if (Math.abs(b.v.y) > 1.2) {
          b.v.y = -b.v.y * 0.42;
          b.v.x *= 0.72; b.v.z *= 0.72;
          b.av.multiplyScalar(0.45);
        } else {
          b.v.set(0, 0, 0);
          // settle flat
          b.settle = true;
        }
      }
      // keep on table
      b.p.x = clamp(b.p.x, -5.4, 5.4);
      b.p.z = clamp(b.p.z, -4.4, 4.2);
      const v = this.cardVis[b.id];
      if (b.settle) {
        b.rest += dt;
        const k = clamp(b.rest / 0.5, 0, 1);
        // settle to flat with random yaw
        if (!b.flatQ) {
          b.flatQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * 2.4);
          b.flatQ.multiply(this.quatFor(1));
        }
        v.mesh.quaternion.slerpQuaternions(b.q, b.flatQ, easeOut(k));
        v.mesh.position.lerp(b.p, 0.4);
        v.mesh.position.y = TABLE_Y + CARD_T / 2;
        if (k >= 1) { b.rest = 2; this.movingFlags[b.id] = false; }
      } else {
        v.mesh.position.copy(b.p);
        v.mesh.quaternion.copy(b.q);
      }
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  /* ---------------- auto play ---------------- */
  startAuto() {
    if (this.autoTimer) return;
    this.autoRnd = R.mulberry32((Math.random() * 1e9) | 0);
    const step = () => {
      if (this.mode !== 'player' || this.won) { this.stopAuto(); return; }
      if (this.tweens.length) return;
      const m = R.chooseAutoMove(this.state, this.autoRnd);
      if (!m) { this.stopAuto(); this.toast('No more automatic moves'); return; }
      this.performMove(m, { stagger: 0.02 });
    };
    step();
    this.autoTimer = setInterval(step, 420);
    $('auto').classList.add('active');
  }
  stopAuto() {
    if (this.autoTimer) { clearInterval(this.autoTimer); this.autoTimer = null; }
    $('auto').classList.remove('active');
  }

  sendAllToFoundations() {
    let n = 0;
    for (let guard = 0; guard < 20; guard++) {
      const ms = R.legalMoves(this.state).filter((m) => m.t === 'tf' || m.t === 'wf');
      if (!ms.length) break;
      this.performMove(ms[0], { stagger: 0.0 });
      n++;
    }
    if (!n) this.toast('No card can reach a foundation right now');
    return n;
  }

  /* ---------------- UI ---------------- */
  buildUI() {
    $('newgame').onclick = () => { this.handOverIfNeeded(); this.newGame(randomSeedString()); };
    $('redeal').onclick = () => { this.handOverIfNeeded(); this.newGame($('seed').value.trim() || 'FORTUNE-2'); };
    $('seed').onkeydown = (e) => { if (e.key === 'Enter') { this.handOverIfNeeded(); this.newGame($('seed').value.trim() || 'FORTUNE-2'); } };
    $('undo').onclick = () => { this.handOverIfNeeded(); this.undo(); };
    $('draw').onclick = () => { this.handOverIfNeeded(); this.doStockClick(); };
    $('auto').onclick = () => { this.handOverIfNeeded(); if (this.autoTimer) this.stopAuto(); else this.startAuto(); };
    $('found').onclick = () => { this.handOverIfNeeded(); this.sendAllToFoundations(); };
    $('inspect').onclick = () => this.setInspect(!this.inspect);
    $('inspectoff').onclick = () => this.setInspect(false);
    $('help').onclick = () => $('helpbox').classList.toggle('hidden');
    $('again').onclick = () => { $('winpanel').classList.add('hidden'); this.newGame(randomSeedString()); };
    $('camplay').onclick = () => this.flyCamera(this.homeCam.pos, this.homeCam.tgt);
    $('camtop').onclick = () => this.flyCamera(new THREE.Vector3(0, 12.5, 0.6), new THREE.Vector3(0, 0, -0.5));
    $('camlow').onclick = () => this.flyCamera(new THREE.Vector3(0, 3.4, 9.6), new THREE.Vector3(0, 0.2, -0.9));
  }
  handOverIfNeeded() { if (this.mode === 'attract') this.handOverControl(); }

  setInspect(on) {
    this.inspect = on;
    $('inspect').classList.toggle('active', on);
    $('inspectbar').classList.toggle('hidden', !on);
    this.controls.mouseButtons.LEFT = on ? THREE.MOUSE.ROTATE : null;
    this.controls.touches.ONE = on ? THREE.TOUCH.ROTATE : -1;
    document.body.classList.toggle('inspect', on);
    if (on) this.toast('Inspect mode: drag to orbit, wheel to zoom — card input paused');
  }

  flyCamera(pos, tgt) {
    this.camTween = { fp: this.camera.position.clone(), tp: pos.clone(), ft: this.controls.target.clone(), tt: tgt.clone(), t: 0, dur: 0.9 };
  }

  toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => el.classList.remove('show'), 1900);
  }

  updateUndoButton() { $('undo').disabled = !this.undoStack.length; }

  updateHUD() {
    $('moves').textContent = this.moves;
    const st0 = this.state;
    if (!this.won && !this._finishHinted && !st0.stock.length && !st0.waste.length &&
        st0.tableau.every((p) => p.every((e) => e.u))) {
      this._finishHinted = true;
      this.toast('Every card is face up — press A (Auto) to finish the game');
    }
    const st = this.state;
    $('stock').textContent = st.stock.length ? `${st.stock.length} card${st.stock.length === 1 ? '' : 's'}` : 'empty';
    $('recycles').textContent = this.recycles;
    $('wastecount').textContent = st.waste.length;
    const fc = R.foundationCount(st);
    $('foundcount').textContent = `${fc}/52`;
    $('foundbar').style.width = `${(fc / 52) * 100}%`;
    for (let f = 0; f < 4; f++) {
      const el = $('fs' + f);
      const n = st.foundations[f].length;
      el.textContent = n ? `${R.RANK_CHAR[n - 1]}` : '–';
      el.classList.toggle('done', n === 13);
    }
  }
  updatePlaceholders() { /* guides are baked into the felt */ }
  /* ---------------- input ---------------- */
  bindEvents() {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    window.addEventListener('pointermove', (e) => this.onPointerMove(e));
    window.addEventListener('pointerup', (e) => this.onPointerUp(e));
    canvas.addEventListener('dblclick', (e) => this.onDblClick(e));
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('resize', () => this.onResize());
    window.addEventListener('pointerdown', () => {
      if (this.mode === 'attract') { this._swallowNext = true; this.handOverControl(); }
    }, { capture: true });
  }
  setNdc(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }
  pickCard(e) {
    this.setNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const ray = this.raycaster.ray;
    const qi = new THREE.Quaternion();
    const o = new THREE.Vector3(), d = new THREE.Vector3(), hp = new THREE.Vector3();
    let bestT = Infinity, bestId = -1;
    for (let id = 0; id < 52; id++) {
      const obj = this.cardVis[id].mesh;
      qi.copy(obj.quaternion).invert();
      o.copy(ray.origin).sub(obj.position).applyQuaternion(qi);
      d.copy(ray.direction).applyQuaternion(qi);
      for (const z of [CARD_T / 2, -CARD_T / 2]) {
        if (Math.abs(d.z) < 1e-8) continue;
        const t = (z - o.z) / d.z;
        if (t <= 0 || t >= bestT) continue;
        const hx = o.x + d.x * t, hy = o.y + d.y * t;
        if (Math.abs(hx) <= CARD_W / 2 && Math.abs(hy) <= CARD_H / 2) { bestT = t; bestId = id; }
      }
    }
    if (bestId < 0) return null;
    hp.copy(ray.direction).multiplyScalar(bestT).add(ray.origin);
    return { id: bestId, point: hp };
  }
  onPointerDown(e) {
    this._downX = e.clientX; this._downY = e.clientY; this._moved = false;
    this.pendingStock = false;
    if (this._swallowNext) { this._swallowNext = false; return; }
    if (this.mode === 'attract') return; // capture handler hands over control
    if (this.inspect || this.won || e.button !== 0) return;
    if (this.autoTimer) this.stopAuto();
    const pick = this.pickCard(e);
    if (!pick) {
      // clicking the empty-stock placeholder recycles
      this.setNdc(e);
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      if (this.raycaster.intersectObject(this.phStock, false).length) this.pendingStock = true;
      return;
    }
    const loc = this.findCard(pick.id);
    if (!loc) return;
    if (loc.kind === 'stock') { this.pendingStock = true; return; }
    let cards = null;
    if (loc.kind === 'tab') {
      if (!R.canRunMove(this.state, loc.c, loc.i)) { this.toast('That run cannot be moved'); return; }
      cards = this.state.tableau[loc.c].slice(loc.i).map((x) => x.c);
    } else if (loc.kind === 'waste') {
      if (loc.i !== this.state.waste.length - 1) return;
      cards = [pick.id];
    } else if (loc.kind === 'found') {
      if (loc.i !== this.state.foundations[loc.f].length - 1) return;
      cards = [pick.id];
    } else return;
    this.pushUndo();
    const headVis = this.cardVis[pick.id].mesh;
    this.drag = {
      cards,
      from: loc,
      origin: new THREE.Vector3(headVis.position.x, 0, headVis.position.z),
      grab: new THREE.Vector3(pick.point.x - headVis.position.x, 0, pick.point.z - headVis.position.z),
      plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TABLE_Y + 0.55)),
    };
    cards.forEach((id, k) => {
      const v = this.cardVis[id];
      this.clearTweens(id);
      this.addTween(id, { pos: new THREE.Vector3(v.mesh.position.x, TABLE_Y + 0.55 + k * CARD_T, v.mesh.position.z), quat: this._qHold || (this._qHold = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2 + 0.16)) }, { dur: 0.14, arc: 0.05, ease: easeOut });
    });
    this.updateDropGlows();
    this.renderer.domElement.style.cursor = 'grabbing';
  }
  onPointerMove(e) {
    if (this._downX != null && (Math.abs(e.clientX - this._downX) + Math.abs(e.clientY - this._downY)) > 6) this._moved = true;
    if (!this.drag) { this.hoverCheck(e); return; }
    this.setNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const p = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.drag.plane, p)) return;
    p.sub(this.drag.grab);
    p.x = clamp(p.x, -5.6, 5.6);
    p.z = clamp(p.z, -4.6, 4.4);
    if (!this._qHold) this._qHold = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2 + 0.16);
    this.drag.cards.forEach((id, k) => {
      const v = this.cardVis[id];
      v.mesh.position.set(p.x, TABLE_Y + 0.55 + k * CARD_T, p.z + k * UP_OFF * 0.85);
      v.mesh.quaternion.copy(this._qHold);
      this.movingFlags[id] = true;
    });
    this.renderer.shadowMap.needsUpdate = true;
  }
  updateDropGlows() {
    if (!this.drag) { this.glows.forEach((g) => (g.visible = false)); return; }
    const head = this.drag.cards[0];
    const targets = this.legalTargetsFor(head);
    this.glows.forEach((g, i) => {
      if (i < targets.length) {
        g.visible = true;
        g.position.set(targets[i].x, TABLE_Y + 0.006, targets[i].z);
      } else g.visible = false;
    });
    this.dragTargets = targets;
  }
  legalTargetsFor(cardId) {
    const st = this.state;
    const out = [];
    const slots = this.computeSlots();
    for (let c = 0; c < 7; c++) {
      if (this.drag && this.drag.from.kind === 'tab' && this.drag.from.c === c) continue;
      if (!R.canDropOnTableau(cardId, st.tableau[c])) continue;
      const pile = st.tableau[c];
      if (!pile.length) out.push({ x: COL_X(c), z: TAB_Z0, kind: 'tab', c });
      else {
        const s = slots[pile[pile.length - 1].c];
        const last = pile[pile.length - 1];
        out.push({ x: COL_X(c), z: s.z + (last.u ? UP_OFF : DOWN_OFF), kind: 'tab', c });
      }
    }
    if (this.drag && this.drag.cards.length === 1) {
      for (let f = 0; f < 4; f++) {
        if (this.drag.from.kind === 'found' && this.drag.from.f === f) continue;
        if (R.canDropOnFoundation(cardId, st.foundations[f])) out.push({ x: COL_X(3 + f), z: TOP_Z, kind: 'found', f });
      }
    }
    return out;
  }
  hoverCheck(e) {
    const now = performance.now();
    if (now - (this._hoverT || 0) < 90) return;
    this._hoverT = now;
    if (this.mode !== 'player' || this.inspect || this.won) return;
    const pick = this.pickCard(e);
    let ok = false;
    if (pick) {
      const loc = this.findCard(pick.id);
      if (loc) {
        if (loc.kind === 'stock') ok = true;
        else if (loc.kind === 'tab') ok = R.canRunMove(this.state, loc.c, loc.i);
        else ok = loc.i === (loc.kind === 'waste' ? this.state.waste.length : this.state.foundations[loc.f].length) - 1;
      }
    }
    this.renderer.domElement.style.cursor = ok ? 'grab' : '';
  }
  onPointerUp(e) {
    if (this.pendingStock) {
      const still = !this._moved;
      this.pendingStock = false;
      if (still && !this.drag) this.doStockClick();
    }
    if (!this.drag) { this._moved = false; return; }
    const drag = this.drag;
    this.drag = null;
    this.renderer.domElement.style.cursor = '';
    this.glows.forEach((g) => (g.visible = false));
    const head = drag.cards[0];
    const headPos = this.cardVis[head].mesh.position;
    const moved = Math.hypot(headPos.x - drag.origin.x, headPos.z - drag.origin.z);
    let best = null;
    if (moved > 0.3 && this._moved) {
      // column-snapped target choice
      let cand = (this.dragTargets || []).filter((t) => Math.abs(t.x - headPos.x) < 0.78);
      if (!cand.length) cand = (this.dragTargets || []).filter((t) => Math.abs(t.x - headPos.x) < 1.0);
      let bestD = 1.35;
      for (const t of cand) {
        const d = Math.abs(t.z - headPos.z) + Math.abs(t.x - headPos.x) * 0.25;
        if (d < bestD) { bestD = d; best = t; }
      }
    }
    this.dragTargets = null;
    if (best) {
      let m;
      if (best.kind === 'tab') {
        if (drag.from.kind === 'tab') m = { t: 'tt', c: drag.from.c, d: best.c, i: drag.from.i };
        else if (drag.from.kind === 'waste') m = { t: 'wt', c: best.c };
        else m = { t: 'ft', f: drag.from.f, c: best.c };
      } else {
        if (drag.from.kind === 'tab') m = { t: 'tf', c: drag.from.c, f: best.f };
        else if (drag.from.kind === 'waste') m = { t: 'wf', f: best.f };
        else m = null;
      }
      if (m) { this.performMove(m, { record: false, stagger: 0.015 }); this._moved = false; return; }
    }
    // rejected: return cards to their previous position
    this.undoStack.pop();
    this.updateUndoButton();
    this.animateToSlots(new Set(drag.cards), { stagger: 0.01, dur: 0.28, arc: 0.2 });
    if (moved > 0.3 && this._moved) this.toast('Move rejected — cards returned');
    this._moved = false;
  }
  onDblClick(e) {
    if (this.mode === 'attract' || this.inspect || this.won) return;
    const pick = this.pickCard(e);
    if (!pick) return;
    const loc = this.findCard(pick.id);
    if (!loc || loc.kind === 'stock') return;
    let m = null;
    if (loc.kind === 'tab' && loc.i === this.state.tableau[loc.c].length - 1) {
      for (let f = 0; f < 4; f++) if (R.canDropOnFoundation(pick.id, this.state.foundations[f])) m = { t: 'tf', c: loc.c, f };
    } else if (loc.kind === 'waste' && loc.i === this.state.waste.length - 1) {
      for (let f = 0; f < 4; f++) if (R.canDropOnFoundation(pick.id, this.state.foundations[f])) m = { t: 'wf', f };
    }
    if (m) { if (this.autoTimer) this.stopAuto(); this.performMove(m, { stagger: 0 }); }
    else this.toast('No foundation accepts that card');
  }
  doStockClick() {
    if (this.mode === 'attract' || this.inspect || this.won) return;
    if (this.autoTimer) this.stopAuto();
    if (this.state.stock.length) this.performMove({ t: 'draw' }, { stagger: 0, dur: 0.3, arc: 0.4 });
    else if (this.state.waste.length) { this.performMove({ t: 'recycle' }, { stagger: 0.012, dur: 0.3, arc: 0.25 }); this.toast('Stock recycled from waste'); }
    else this.toast('Stock is empty');
  }
  onKey(e) {
    if (e.target && (e.target.tagName === 'INPUT')) return;
    const k = e.key.toLowerCase();
    if (this.mode === 'attract') { this.handOverControl(); return; }
    if (k === 'u' || (k === 'z' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); this.undo(); }
    else if (k === 'n') this.newGame(randomSeedString());
    else if (k === 'd' || k === ' ') { e.preventDefault(); this.doStockClick(); }
    else if (k === 'a') { if (this.autoTimer) this.stopAuto(); else this.startAuto(); }
    else if (k === 'f') this.sendAllToFoundations();
    else if (k === 'i') this.setInspect(!this.inspect);
    else if (k === 'h') $('helpbox').classList.toggle('hidden');
    else if (k === 'escape') { this.setInspect(false); $('helpbox').classList.add('hidden'); }
  }
  onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    // keep the whole table in frame on narrow windows
    this.camera.fov = w / h < 1.25 ? 52 : 40;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.needsUpdate = true;
  }

  /* ---------------- per-frame ---------------- */
  applyScale() {
    this.renderer.setPixelRatio((window.devicePixelRatio || 1) * this.renderScale);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.needsUpdate = true;
  }
  adaptQuality(dtRaw) {
    if (this._scaleDecided) return;
    // sample only settled frames (no card animation) so the probe measures pure render cost
    if (this.tweens.length || this.drag || this.celebration) return;
    this._ftAcc += dtRaw * 1000; this._ftN++;
    if (this._ftN < 60 || this.tNow() < 3.5) return;
    const avg = this._ftAcc / this._ftN;
    this._ftAcc = 0; this._ftN = 0;
    this._scaleDecided = true;
    let s = 1.0;
    if (avg > 60) s = 0.62;
    else if (avg > 40) s = 0.72;
    else if (avg > 26) s = 0.85;
    if (s !== this.renderScale) { this.renderScale = s; this.applyScale(); }
  }
  tick() {
    const now = performance.now();
    const dtRaw = (now - (this._last || now)) / 1000;
    const dt = Math.min(0.05, dtRaw);
    this._last = now;
    this.frame++;
    this.stepTweens(dt);
    if (this.mode === 'attract') {
      this.attractStep();
      // gentle orbit while attracting
      if (!this.camTween) {
        const a = this.tNow() * 0.06;
        this.camera.position.set(Math.sin(a) * 1.5, 8.6 + Math.sin(a * 0.7) * 0.3, 7.4 + Math.cos(a) * 0.35);
        this.controls.target.lerp(this.homeCam.tgt, 0.05);
      }
    }
    if (this.won) this.celebrationStep(dt);
    if (this.camTween) {
      const c = this.camTween;
      c.t += dt;
      const k = easeInOut(clamp(c.t / c.dur, 0, 1));
      this.camera.position.lerpVectors(c.fp, c.tp, k);
      this.controls.target.lerpVectors(c.ft, c.tt, k);
      if (c.t >= c.dur) this.camTween = null;
    }
    this.controls.update();
    // glow pulse
    if (this.drag) this.glowMat.opacity = 0.42 + Math.sin(now * 0.008) * 0.18;
    // timer
    if (this.mode === 'player' && this.startTime && !this.won) $('time').textContent = fmtTime((now - this.startTime) / 1000);
    else if (this.won && this.endTime) $('time').textContent = fmtTime((this.endTime - this.startTime) / 1000);
    this.syncBatch();
    this.renderer.render(this.scene, this.camera);
    this.adaptQuality(dtRaw);
    this.publishState();
  }
  publishState() {
    const faceUp = new Array(52);
    for (let i = 0; i < 52; i++) faceUp[i] = !!this.cardVis[i].faceUp;
    window.__SCENE_STATE__ = {
      frame: this.frame,
      t: (performance.now() - this.t0) / 1000,
      game: {
        seed: this.seed,
        moves: this.moves,
        foundations: this.state.foundations.map((p) => p.length),
        stock: this.state.stock.length,
        waste: this.state.waste.length,
        won: this.won,
        mode: this.mode,
        recycles: this.recycles,
      },
      cards: {
        faceUp,
        moving: this.movingFlags.slice(),
        faceUpCount: faceUp.filter(Boolean).length,
        movingCount: this.movingFlags.filter(Boolean).length,
      },
    };
  }
}

function fmtTime(s) {
  s = Math.max(0, Math.floor(s));
  const m = Math.floor(s / 60), r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}
function randomSeedString() {
  const words = ['ROSE', 'OAK', 'MOON', 'FERN', 'STAR', 'WAVE', 'PLUM', 'IRIS', 'LYNX', 'OPAL', 'SAGE', 'WREN'];
  return `${words[(Math.random() * words.length) | 0]}-${1000 + ((Math.random() * 9000) | 0)}`;
}

const app = new Solitaire();
window.__KLONDIKE__ = app;
window.__KLONDIKE_RULES__ = R;
// test helper: finish the game instantly to preview the celebration
app.debugWin = function () {
  this.handOverIfNeeded();
  const st = this.state;
  for (let c = 0; c < 7; c++) st.tableau[c] = [];
  for (let f = 0; f < 4; f++) st.foundations[f] = [];
  st.stock = []; st.waste = [];
  for (let id = 0; id < 52; id++) st.foundations[R.suitOf(id)].push({ c: id, u: 1 });
  const all = []; for (let i = 0; i < 52; i++) all.push(i);
  this.animateToSlots(all, { stagger: 0.004, dur: 0.3, arc: 0.2 });
  this.updateHUD();
  this.onWin();
};
app.init().catch((e) => {
  console.error(e);
  $('loading').innerHTML = '<div style="color:#f88;font:14px sans-serif">Failed to start: ' + e.message + '</div>';
});
