// Instanced skinned crowds: bone matrices are baked per animation frame into a float texture
// (3 texels per bone = 3x4 matrix, one row per frame). Each instance picks a row.
import * as THREE from 'three';

export function makeAnimTexture(f32, w, h) {
  const t = new THREE.DataTexture(f32, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.flipY = false; t.needsUpdate = true;
  return t;
}

export function patchSkinMaterial(mat, animTex) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uAnim = { value: animTex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec3 aSkin;
attribute float aRow;
uniform highp sampler2D uAnim;
mat4 trBone(float b, float row){
  int x = int(b + 0.5) * 3; int y = int(row + 0.5);
  vec4 r0 = texelFetch(uAnim, ivec2(x, y), 0);
  vec4 r1 = texelFetch(uAnim, ivec2(x + 1, y), 0);
  vec4 r2 = texelFetch(uAnim, ivec2(x + 2, y), 0);
  return mat4(r0.x, r1.x, r2.x, 0.0, r0.y, r1.y, r2.y, 0.0, r0.z, r1.z, r2.z, 0.0, r0.w, r1.w, r2.w, 1.0);
}`)
      .replace('#include <beginnormal_vertex>', `
mat4 trSkin = trBone(aSkin.x, aRow);
if (aSkin.z < 0.995) { trSkin = trSkin * aSkin.z + trBone(aSkin.y, aRow) * (1.0 - aSkin.z); }
vec3 objectNormal = normalize(mat3(trSkin) * normal);
#ifdef USE_TANGENT
vec3 objectTangent = vec3( tangent.xyz );
#endif`)
      .replace('#include <begin_vertex>', `vec3 transformed = (trSkin * vec4(position, 1.0)).xyz;
#ifdef USE_ALPHAHASH
vPosition = vec3( position );
#endif`);
  };
  mat.customProgramCacheKey = () => 'trskin';
  return mat;
}

// geometry from baked buffers: 14 floats per vertex (pos3 nrm3 uv2 skin3 col3)
export function geomFromBaked(f32, vOff, vCount, idxArr) {
  const g = new THREE.BufferGeometry();
  const ib = new THREE.InterleavedBuffer(f32.subarray(vOff, vOff + vCount * 14), 14);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 3));
  g.setAttribute('uv', new THREE.InterleavedBufferAttribute(ib, 2, 6));
  g.setAttribute('aSkin', new THREE.InterleavedBufferAttribute(ib, 3, 8));
  g.setAttribute('color', new THREE.InterleavedBufferAttribute(ib, 3, 11));
  g.setIndex(new THREE.BufferAttribute(idxArr, 1));
  return g;
}

// An instanced batch with a per-instance animation row.
export class SkinBatch {
  constructor(geom, mat, cap) {
    this.cap = cap;
    this.mesh = new THREE.InstancedMesh(geom, mat, cap);
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
    this.rows = new Float32Array(cap);
    this.rowAttr = new THREE.InstancedBufferAttribute(this.rows, 1);
    this.rowAttr.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    geom.setAttribute('aRow', this.rowAttr);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.m = this.mesh.instanceMatrix.array; this.c = this.mesh.instanceColor.array;
    this.n = 0; this.mesh.count = 0;
  }
  begin() { this.n = 0; }
  // position, yaw (cos/sin), scale, anim row, tint
  push(x, y, z, cs, sn, s, row, r, g, b) {
    const i = this.n; if (i >= this.cap) return;
    const m = this.m, o = i * 16;
    m[o] = cs * s; m[o + 1] = 0; m[o + 2] = -sn * s; m[o + 3] = 0;
    m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0;
    m[o + 8] = sn * s; m[o + 9] = 0; m[o + 10] = cs * s; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    this.rows[i] = row;
    const c = this.c, q = i * 3; c[q] = r; c[q + 1] = g; c[q + 2] = b;
    this.n = i + 1;
  }
  // full matrix variant (for tilted things like chariots on slopes)
  pushM(e, row, r, g, b) {
    const i = this.n; if (i >= this.cap) return;
    this.m.set(e, i * 16); this.rows[i] = row;
    const c = this.c, q = i * 3; c[q] = r; c[q + 1] = g; c[q + 2] = b;
    this.n = i + 1;
  }
  end() {
    this.mesh.count = this.n; this.mesh.visible = this.n > 0;
    if (this.n > 0) {
      const a = this.mesh.instanceMatrix; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 16); a.needsUpdate = true;
      this.rowAttr.clearUpdateRanges(); this.rowAttr.addUpdateRange(0, this.n); this.rowAttr.needsUpdate = true;
      const c = this.mesh.instanceColor; c.clearUpdateRanges(); c.addUpdateRange(0, this.n * 3); c.needsUpdate = true;
    }
  }
}
