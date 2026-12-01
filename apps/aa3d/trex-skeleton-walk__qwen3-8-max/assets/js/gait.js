// Shared locomotion helpers: joint aiming, two-bone IK, foot cycle maths.
import * as THREE from 'three';
import { clamp, lerp, smooth } from './bonelib.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _v = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

/* Orient a joint whose bone runs along local -Y so that -Y -> dir and local X (hinge) -> hinge. */
export function aim(joint, dirW, hingeW) {
  const yw = _v.copy(dirW).multiplyScalar(-1).normalize();          // local +Y
  const xw = new THREE.Vector3().copy(hingeW);
  xw.addScaledVector(yw, -xw.dot(yw));
  if (xw.lengthSq() < 1e-8) xw.set(1, 0, 0).addScaledVector(yw, -yw.x);
  xw.normalize();
  const zw = new THREE.Vector3().crossVectors(xw, yw).normalize();
  _m.makeBasis(xw, yw, zw);
  _q.setFromRotationMatrix(_m);
  joint.parent.updateWorldMatrix(true, false);
  const pq = new THREE.Quaternion();
  joint.parent.getWorldQuaternion(pq);
  joint.quaternion.copy(pq.invert()).multiply(_q);
}

/* two-bone IK: returns knee position for hip H, ankle target A */
export function ikKnee(H, A, L1, L2, pole) {
  const d0 = new THREE.Vector3().subVectors(A, H);
  let d = d0.length();
  const maxd = (L1 + L2) * 0.999, mind = Math.abs(L1 - L2) * 1.001 + 1e-4;
  d = clamp(d, mind, maxd);
  const base = d0.normalize();
  const hinge = new THREE.Vector3().crossVectors(base, pole).normalize();
  if (hinge.lengthSq() < 1e-6) hinge.set(0, 0, 1);
  const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const a = Math.acos(cosA);
  const k1 = base.clone().applyAxisAngle(hinge, a).multiplyScalar(L1).add(H);
  const k2 = base.clone().applyAxisAngle(hinge, -a).multiplyScalar(L1).add(H);
  const mid = H.clone().add(A).multiplyScalar(0.5);
  return (k1.clone().sub(mid).dot(pole) >= k2.clone().sub(mid).dot(pole)) ? k1 : k2;
}

/* smootherstep */
export const sstep = t => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };

/* foot cycle: ps in [0,1); returns stance flag and within-phase u */
export function cycle(ps, duty) {
  ps = ((ps % 1) + 1) % 1;
  if (ps < duty) return { stance: true, u: ps / duty };
  return { stance: false, u: (ps - duty) / (1 - duty) };
}

export function attachMeshes(build, material, shadows = true) {
  const out = [];
  for (const { joint, geo } of build.meshes) {
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, material);
    m.castShadow = shadows; m.receiveShadow = false;
    m.frustumCulled = false;
    joint.add(m);
    out.push(m);
  }
  return out;
}

/* Rigid-skin all per-joint geometry into ONE skinned mesh (1 draw call). */
export function makeSkinned(build, material, scene) {
  const { root, meshes } = build;
  root.updateMatrixWorld(true);
  const bones = [];
  const index = new Map();
  root.traverse(o => { if (o !== root) { index.set(o, bones.length); bones.push(o); } });
  const geos = [];
  for (const { joint, geo } of meshes) {
    const g = geo.clone();
    g.applyMatrix4(joint.matrixWorld);
    const n = g.attributes.position.count;
    const bi = index.get(joint);
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    geos.push(g);
  }
  const keep = ['position', 'normal', 'uv', 'color', 'skinIndex', 'skinWeight'];
  for (const g of geos) {
    for (const name of Object.keys(g.attributes)) if (!keep.includes(name)) g.deleteAttribute(name);
    for (const name of keep) if (!g.attributes[name]) {
      const n = g.attributes.position.count;
      if (name === 'skinIndex') g.setAttribute(name, new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
      else if (name === 'skinWeight') g.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(n * 4), 4));
      else if (name === 'color') g.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      else g.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(n * (name === 'uv' ? 2 : 3)), name === 'uv' ? 2 : 3));
    }
    if (!g.index) {
      const n = g.attributes.position.count;
      const arr = n > 65535 ? new Uint32Array(n) : new Uint16Array(n);
      for (let i = 0; i < n; i++) arr[i] = i;
      g.setIndex(new THREE.BufferAttribute(arr, 1));
    }
  }
  const merged = mergeGeometries(geos, false);
  if (!merged) throw new Error('skin merge failed');
  merged.computeBoundingSphere();
  const sk = new THREE.SkinnedMesh(merged, material);
  sk.frustumCulled = false;
  sk.castShadow = true;
  sk.receiveShadow = false;
  scene.add(sk);
  const skeleton = new THREE.Skeleton(bones);
  sk.bind(skeleton, new THREE.Matrix4());
  return { mesh: sk, skeleton };
}
