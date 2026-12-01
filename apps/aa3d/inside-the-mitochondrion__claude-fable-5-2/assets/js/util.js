import * as THREE from 'three';
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const ease = {
  io: u => u * u * (3 - 2 * u),
  io5: u => u * u * u * (u * (u * 6 - 15) + 10),
  out: u => 1 - (1 - u) * (1 - u),
  out3: u => 1 - Math.pow(1 - u, 3),
  inn: u => u * u,
};
export function mulberry32(a) {
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export const rand = mulberry32(20240611);
export const rr = (a, b) => a + (b - a) * rand();
export function gauss() { let u = 0, v = 0; while (u === 0) u = Math.random(); while (v === 0) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

// Tiny sequencer: callbacks advanced with simulation time.
export class Anims {
  constructor() { this.list = []; }
  add(dur, update, done) { const a = { t: 0, dur: Math.max(dur, 1e-4), update, done, dead: false }; this.list.push(a); if (update) update(0); return a; }
  wait(dur, done) { return this.add(dur, null, done); }
  update(dt) {
    const l = this.list;
    for (let i = 0; i < l.length; i++) {
      const a = l[i]; if (a.dead) continue;
      a.t += dt; const u = Math.min(1, a.t / a.dur);
      if (a.update) a.update(u);
      if (u >= 1) { a.dead = true; if (a.done) a.done(); }
    }
    if (l.length > 64 || l.some(a => a.dead)) this.list = l.filter(a => !a.dead);
  }
}
// Ornstein–Uhlenbeck process: band-limited thermal noise.
export class OU {
  constructor(n, tau, sigma) { this.v = new Float32Array(n); this.tau = tau; this.sigma = sigma; }
  step(dt) {
    if (dt <= 0) return this.v;
    const a = Math.exp(-dt / this.tau), s = this.sigma * Math.sqrt(1 - a * a);
    for (let i = 0; i < this.v.length; i++) this.v[i] = this.v[i] * a + s * gauss();
    return this.v;
  }
}
// Dynamic tube with fixed topology (used for the kinesin stalk and neck linkers).
export function makeTube(nPts, radial) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(nPts * radial * 3), nor = new Float32Array(nPts * radial * 3), idx = [];
  for (let i = 0; i < nPts - 1; i++) for (let j = 0; j < radial; j++) {
    const a = i * radial + j, b = i * radial + (j + 1) % radial, c = (i + 1) * radial + (j + 1) % radial, d = (i + 1) * radial + j;
    idx.push(a, d, b, b, d, c);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(idx); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  geo.userData = { nPts, radial };
  return geo;
}
const _t = new THREE.Vector3(), _n = new THREE.Vector3(), _b = new THREE.Vector3(), _prevT = new THREE.Vector3(), _q = new THREE.Quaternion(), _v = new THREE.Vector3();
export function updateTube(geo, pts, radius) {
  const { nPts, radial } = geo.userData; const pos = geo.attributes.position.array, nor = geo.attributes.normal.array;
  for (let i = 0; i < nPts; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(nPts - 1, i + 1)];
    _t.subVectors(b, a).normalize();
    if (i === 0) { _n.set(0, 0, 1); if (Math.abs(_t.z) > 0.9) _n.set(1, 0, 0); _b.crossVectors(_t, _n).normalize(); _n.crossVectors(_b, _t).normalize(); }
    else { _q.setFromUnitVectors(_prevT, _t); _n.applyQuaternion(_q); _b.crossVectors(_t, _n).normalize(); _n.crossVectors(_b, _t).normalize(); }
    _prevT.copy(_t);
    const r = typeof radius === 'function' ? radius(i / (nPts - 1)) : radius;
    for (let j = 0; j < radial; j++) {
      const an = j / radial * Math.PI * 2, cs = Math.cos(an), sn = Math.sin(an), k = (i * radial + j) * 3;
      _v.copy(_n).multiplyScalar(cs).addScaledVector(_b, sn);
      nor[k] = _v.x; nor[k + 1] = _v.y; nor[k + 2] = _v.z;
      pos[k] = p.x + _v.x * r; pos[k + 1] = p.y + _v.y * r; pos[k + 2] = p.z + _v.z * r;
    }
  }
  geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
}
// Catmull-Rom through an array of Vector3 (uniform), u in [0,1]
export function catmull(pts, u, out) {
  const n = pts.length - 1; const f = clamp(u, 0, 1) * n; const i = Math.min(n - 1, Math.floor(f)); const t = f - i;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n, i + 2)];
  const t2 = t * t, t3 = t2 * t;
  for (const k of ['x', 'y', 'z']) {
    out[k] = 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
  }
  return out;
}
