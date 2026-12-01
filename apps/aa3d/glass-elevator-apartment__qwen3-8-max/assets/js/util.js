import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const easeInOut = (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Collects transformed primitive geometries into per-material buckets, merged into single meshes. */
export class Bucket {
  constructor() { this.map = new Map(); }
  /** geom: BufferGeometry (not mutated), mat: matrix or {p,r,s}, key: material key */
  add(geom, xf, key, color) {
    if (xf instanceof THREE.Matrix4) _m.copy(xf);
    else {
      _e.set(xf.rx || 0, xf.ry || 0, xf.rz || 0);
      _q.setFromEuler(_e);
      _v.set(xf.x || 0, xf.y || 0, xf.z || 0);
      _s.set(xf.sx === undefined ? 1 : xf.sx, xf.sy === undefined ? 1 : xf.sy, xf.sz === undefined ? 1 : xf.sz);
      _m.compose(_v, _q, _s);
    }
    const g = geom.index ? geom.toNonIndexed() : geom.clone();
    g.applyMatrix4(_m);
    // normalize attributes
    const keep = ['position', 'normal', 'uv'];
    for (const name of Object.keys(g.attributes)) if (!keep.includes(name)) g.deleteAttribute(name);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const n = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    if (color) {
      const n = g.attributes.position.count;
      const arr = new Float32Array(n * 3);
      const c = color instanceof THREE.Color ? color : new THREE.Color(color);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    if (!this.map.has(key)) this.map.set(key, []);
    this.map.get(key).push(g);
  }
  box(key, x, y, z, w, h, d, color, rot) {
    const g = new THREE.BoxGeometry(w, h, d);
    this.add(g, Object.assign({ x, y, z }, rot || {}), key, color);
    g.dispose();
  }
  plane(key, x, y, z, w, h, rotY, color) {
    const g = new THREE.PlaneGeometry(w, h);
    this.add(g, { x, y, z, ry: rotY || 0 }, key, color);
    g.dispose();
  }
  cyl(key, x, y, z, rTop, rBot, h, color, rot, seg) {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, seg || 12, 1);
    this.add(g, Object.assign({ x, y, z }, rot || {}), key, color);
    g.dispose();
  }
  build(materials, opts = {}) {
    const group = new THREE.Group();
    for (const [key, list] of this.map) {
      if (!list.length) continue;
      let merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (merged.attributes.position.count > 20000) merged = mergeVertices(merged, 1e-4);
      for (const g of list) g.dispose();
      const mat = typeof materials === 'function' ? materials(key) : materials[key];
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = 'bucket:' + key;
      if (opts.castShadow !== false) mesh.castShadow = true;
      if (opts.receiveShadow !== false) mesh.receiveShadow = true;
      mesh.userData.bucketKey = key;
      group.add(mesh);
    }
    return group;
  }
}

/** Canvas texture helper */
export function canvasTexture(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.userData = { cv, ctx, draw };
  return tex;
}

export function redrawTexture(tex, draw) {
  const { cv, ctx } = tex.userData;
  ctx.clearRect(0, 0, cv.width, cv.height);
  (draw || tex.userData.draw)(ctx, cv.width, cv.height);
  tex.needsUpdate = true;
}

/** Orient a unit-Y cylinder between two points; returns matrix */
const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();
export function segmentMatrix(a, b, out) {
  _dir.subVectors(b, a);
  const len = _dir.length();
  _dir.normalize();
  _quat.setFromUnitVectors(_up, _dir);
  (out || new THREE.Matrix4()).compose(
    new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), _quat, new THREE.Vector3(1, len, 1));
  return out || undefined;
}

export function disposeObject(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) {
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach((m) => { for (const k in m) { const v = m[k]; if (v && v.isTexture) v.dispose(); } m.dispose(); });
    }
  });
}
