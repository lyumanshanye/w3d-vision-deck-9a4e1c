// Shared lightweight shading for the whole journey: soft "clay" proteins, lipid membranes, glowing sprites.
import * as THREE from 'three';

export const env = {
  uFogColor: { value: new THREE.Color(0x061018) },
  uFogDensity: { value: 0.0004 },
  uLightDir: { value: new THREE.Vector3(0.3, 0.8, 0.5).normalize() },   // view space, updated per frame
  uKey: { value: new THREE.Color(1.0, 0.95, 0.88) },
  uAmbient: { value: new THREE.Color(0.30, 0.34, 0.44) },
  uRim: { value: new THREE.Color(0.45, 0.7, 1.0) },
  uTime: { value: 0 },
  uClipZ: { value: 1e9 },
  uPixelScale: { value: 500 },
};

// Lighting is evaluated per vertex on software renderers (cheap fragments) and per pixel on real GPUs (define HQ).
const LIGHT = /* glsl */`
uniform vec3 uTint; uniform vec3 uEmissive; uniform float uRimStrength; uniform float uSpec;
uniform float uFogDensity; uniform vec3 uLightDir; uniform vec3 uKey; uniform vec3 uAmbient; uniform vec3 uRim; uniform float uFogMul;
void lighting(vec3 N, vec3 vp, float ao, out vec3 light, out vec3 add, out float fog, out float fres) {
  vec3 V = normalize(-vp);
  float ndl = dot(N, uLightDir); float diff = ndl * 0.5 + 0.5; diff *= diff;
  fres = 1.0 - max(dot(N, V), 0.0); float f3 = fres * fres * fres;
  light = uAmbient * (0.3 + 0.7 * ao) + uKey * diff * (0.45 + 0.55 * ao);
  vec3 H = normalize(uLightDir + V); float sp = max(dot(N, H), 0.0); sp *= sp; sp *= sp; sp *= sp; sp *= sp;
  add = uRim * f3 * uRimStrength * (0.35 + 0.65 * ao) + uKey * sp * uSpec * ao + uEmissive * (0.55 + 0.45 * fres);
  float fx = dot(vp, vp) * uFogDensity * uFogDensity * uFogMul; fx = fx * (1.0 + 0.5 * fx); fog = fx / (1.0 + fx);      // ~1-exp(-x), without the exp
}`;

const VS = /* glsl */`
varying vec3 vAlb;
#ifdef HQ
varying vec3 vN; varying vec3 vVP; varying float vAO;
#else
varying vec3 vLight; varying vec3 vAdd; varying float vFog; varying float vFres;
#endif
#if defined(CLIPZ) || defined(HOLE)
varying vec3 vWP;
#endif
#ifdef USE_MAP2
varying vec2 vUv2;
#endif
uniform float uTime;
#ifdef JITTER
uniform float uJitter;
#endif
#ifdef WRAP
uniform vec3 uWrapCenter; uniform float uWrapHalf; uniform vec4 uMitoCap; uniform vec4 uTrack;
#endif
#ifdef PART
uniform float uPartR;
#endif
${LIGHT}
void main(){
  vec3 p = position; vec3 n = normal;
  #ifdef USE_INSTANCING
    vec3 ic = instanceMatrix[3].xyz;
    vec3 lp = mat3(instanceMatrix) * p; n = mat3(instanceMatrix) * n;
    #ifdef JITTER
      float ph = dot(ic, vec3(12.9898, 78.233, 37.719));
      ic += vec3(sin(uTime * 7.3 + ph), sin(uTime * 8.9 + ph * 1.7), sin(uTime * 6.1 + ph * 2.3)) * uJitter;
    #endif
    #ifdef WRAP
      vec3 w = mod(ic - uWrapCenter + uWrapHalf, 2.0 * uWrapHalf) - uWrapHalf;
      float edge = max(max(abs(w.x), abs(w.y)), abs(w.z)) / uWrapHalf;
      float sc = 1.0 - smoothstep(0.7, 0.98, edge);
      ic = uWrapCenter + w;
      float dm = length(vec2(length(ic.xz), max(abs(ic.y - uMitoCap.x) - uMitoCap.y, 0.0))) - uMitoCap.z;   // keep out of the mitochondrion
      sc *= smoothstep(12.0, 45.0, dm);
      sc *= smoothstep(55.0, 100.0, length(ic.yz - uTrack.xy));                                              // ... and off the kinesin track
      sc *= 1.0 - smoothstep(uTrack.z - 70.0, uTrack.z - 25.0, ic.z);                                        // ... and inside the cell
      sc *= smoothstep(22.0, 48.0, distance(ic, cameraPosition));                                            // never right in the lens
      lp *= sc;
    #endif
    #ifdef PART
      float r2 = dot(ic.xy, ic.xy);
      ic.xy *= sqrt(r2 + uPartR * uPartR) / max(sqrt(r2), 0.001);
    #endif
    p = ic + lp;
  #endif
  vec4 wp = modelMatrix * vec4(p, 1.0);
  #if defined(CLIPZ) || defined(HOLE)
    vWP = wp.xyz;
  #endif
  vec4 mv = viewMatrix * wp;
  vec3 N = normalize(mat3(viewMatrix) * mat3(modelMatrix) * n);
  vec4 col = vec4(1.0);
  #ifdef USE_COLOR_ALPHA
    col = color;
  #elif defined(USE_COLOR)
    col = vec4(color, 1.0);
  #endif
  #ifdef USE_INSTANCING_COLOR
    col.rgb *= instanceColor;
  #endif
  vAlb = col.rgb * uTint;
  #ifdef HQ
    vN = N; vVP = mv.xyz; vAO = col.a;
  #else
    #ifdef DOUBLE_SIDED
      if (dot(N, mv.xyz) > 0.0) N = -N;
    #endif
    #ifdef FLIP_SIDED
      N = -N;
    #endif
    lighting(N, mv.xyz, col.a, vLight, vAdd, vFog, vFres);
  #endif
  #ifdef USE_MAP2
    vUv2 = uv;
  #endif
  gl_Position = projectionMatrix * mv;
}`;

const FS = /* glsl */`
varying vec3 vAlb;
#ifdef HQ
varying vec3 vN; varying vec3 vVP; varying float vAO;
${LIGHT}
#else
varying vec3 vLight; varying vec3 vAdd; varying float vFog; varying float vFres;
#endif
uniform float uOpacity; uniform vec3 uFogColor;
#if defined(CLIPZ) || defined(HOLE)
varying vec3 vWP;
#endif
#ifdef USE_MAP2
varying vec2 vUv2; uniform sampler2D uMap; uniform vec2 uTexScale; uniform vec2 uPatRange;
#endif
#ifdef CLIPZ
uniform float uClipZ;
#endif
#ifdef HOLE
uniform vec4 uHole;   // x, y, half-width, half-height (in the world xy plane), only for z>0
#endif
#ifdef GHOST
uniform float uGhostBase; uniform float uGhostRim;
#endif
#ifdef TWO_TONE
uniform vec3 uToneF; uniform vec3 uToneB;
#endif
void main(){
  #ifdef CLIPZ
    if (vWP.z > uClipZ) discard;
  #endif
  #ifdef HOLE
    if (vWP.z > 0.0 && abs(vWP.x - uHole.x) < uHole.z && abs(vWP.y - uHole.y) < uHole.w) discard;
  #endif
  vec3 alb = vAlb;
  #ifdef TWO_TONE
    alb *= gl_FrontFacing ? uToneF : uToneB;
  #endif
  #ifdef USE_MAP2
    vec3 tx = texture2D(uMap, vUv2 * uTexScale).rgb;
    #ifdef MAP_RGB
      alb *= tx;
    #elif defined(MAP_G)
      alb *= mix(0.72, 1.16, tx.g);
    #else
      alb *= mix(uPatRange.x, uPatRange.y, tx.r);
    #endif
  #endif
  #ifdef HQ
    vec3 N = normalize(vN);
    #ifdef DOUBLE_SIDED
      if (!gl_FrontFacing) N = -N;
    #endif
    #ifdef FLIP_SIDED
      N = -N;
    #endif
    vec3 vLight; vec3 vAdd; float vFog; float vFres;
    lighting(N, vVP, vAO, vLight, vAdd, vFog, vFres);
  #endif
  vec3 c = mix(alb * vLight + vAdd, uFogColor, vFog);
  float a = uOpacity;
  #ifdef GHOST
    a *= clamp(uGhostBase + uGhostRim * vFres * vFres, 0.0, 1.0) * (1.0 - vFog * 0.85);
  #endif
  #ifdef HQ
    gl_FragColor = vec4(c, a);
    #include <colorspace_fragment>
  #else
    gl_FragColor = vec4(sqrt(c), a);       // fast gamma for software rasterisers
  #endif
}`;

export const quality = { hq: true };
export function makeMat(o = {}) {
  const defines = {};
  if (quality.hq || o.hq) defines.HQ = '';
  if (o.map) defines.USE_MAP2 = '';
  if (o.mapRGB) defines.MAP_RGB = '';
  if (o.clipZ) defines.CLIPZ = '';
  if (o.hole) defines.HOLE = '';
  if (o.ghost) defines.GHOST = '';
  if (o.jitter) defines.JITTER = '';
  if (o.mapG) defines.MAP_G = '';
  if (o.tone) defines.TWO_TONE = '';
  if (o.wrap) defines.WRAP = '';
  if (o.part) defines.PART = '';
  const m = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS, defines,
    uniforms: {
      uTint: { value: new THREE.Color(o.tint ?? 0xffffff) },
      uEmissive: { value: new THREE.Color(o.emissive ?? 0x000000) },
      uOpacity: { value: o.opacity ?? 1 },
      uRimStrength: { value: o.rim ?? 0.55 },
      uSpec: { value: o.spec ?? 0.22 },
      uFogMul: { value: o.fogMul ?? 1 },
      uMap: { value: o.map ?? null },
      uTexScale: { value: new THREE.Vector2(o.texScale ?? 1, o.texScaleY ?? o.texScale ?? 1) },
      uPatRange: { value: new THREE.Vector2(...(o.patRange ?? [0.62, 1.12])) },
      uHole: { value: o.hole ?? new THREE.Vector4(0, 0, 0, 0) },
      uGhostBase: { value: o.ghostBase ?? 0.2 }, uGhostRim: { value: o.ghostRim ?? 0.8 },
      uJitter: { value: o.jitter ?? 0 },
      uToneF: { value: new THREE.Color(o.tone?.[0] ?? 0xffffff) }, uToneB: { value: new THREE.Color(o.tone?.[1] ?? 0xffffff) },
      uMottle: { value: o.mottle ?? 0.1 },
      uWrapCenter: { value: o.wrap?.center ?? new THREE.Vector3() }, uWrapHalf: { value: o.wrap?.half ?? 300 },
      uMitoCap: { value: o.wrap?.mito ?? new THREE.Vector4() }, uTrack: { value: o.wrap?.track ?? new THREE.Vector4() },
      uPartR: o.part ?? { value: 0 },
      uFogColor: env.uFogColor, uFogDensity: env.uFogDensity, uLightDir: env.uLightDir,
      uKey: env.uKey, uAmbient: env.uAmbient, uRim: env.uRim, uTime: env.uTime,
      uClipZ: o.clipUniform ?? env.uClipZ,
    },
    vertexColors: o.vertexColors ?? false,
    side: o.side ?? THREE.FrontSide,
    transparent: o.transparent ?? false,
    depthWrite: o.depthWrite ?? true,
    depthTest: o.depthTest ?? true,
  });
  if (o.blending) m.blending = o.blending;
  if (o.polygonOffset) { m.polygonOffset = true; m.polygonOffsetFactor = o.polygonOffset; m.polygonOffsetUnits = o.polygonOffset; }
  return m;
}

// ---------------------------------------------------------------- glyph / glow sprites
export function glyphTexture(text, { core = '#ffffff', glow = '#ff4f9a', fg = '#3a0018', size = 128, font = 'bold 54px system-ui, sans-serif', coreR = 0.36 } = {}) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const g = cv.getContext('2d'); const c = size / 2;
  const gr = g.createRadialGradient(c, c, 0, c, c, c);
  gr.addColorStop(0, glow); gr.addColorStop(coreR * 0.95, glow); gr.addColorStop(coreR * 1.25, hexA(glow, 0.45)); gr.addColorStop(1, hexA(glow, 0));
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const g2 = g.createRadialGradient(c - size * 0.06, c - size * 0.08, 0, c, c, size * coreR);
  g2.addColorStop(0, core); g2.addColorStop(1, glow);
  g.fillStyle = g2; g.beginPath(); g.arc(c, c, size * coreR, 0, Math.PI * 2); g.fill();
  if (text) { g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, c, c + size * 0.02); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; return t;
}
function hexA(hex, a) { const c = new THREE.Color(hex); return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`; }

export function softTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', size = 64) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d'); const c = size / 2;
  const gr = g.createRadialGradient(c, c, 0, c, c, c); gr.addColorStop(0, inner); gr.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.5)')); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; return t;
}

export function labelTexture(text, { color = '#ffffff', bg = 'rgba(8,14,24,0.72)', border = 'rgba(255,255,255,0.35)', font = '600 30px system-ui, sans-serif', pad = 12 } = {}) {
  const cv = document.createElement('canvas'); let g = cv.getContext('2d'); g.font = font;
  const w = Math.ceil(g.measureText(text).width) + pad * 2, h = 46;
  cv.width = w; cv.height = h; g = cv.getContext('2d'); g.font = font;
  g.fillStyle = bg; g.strokeStyle = border; g.lineWidth = 2;
  const r = 12; g.beginPath(); g.roundRect(1, 1, w - 2, h - 2, r); g.fill(); g.stroke();
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 1);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.userData.aspect = w / h; return t;
}

// Size-attenuated point sprites with a per-particle size + alpha (protons, electrons, dust).
const PVS = /* glsl */`
attribute float aSize; attribute float aAlpha; varying float vA; varying float vFog;
uniform float uPixelScale; uniform float uFogDensity; uniform float uMaxPx; uniform float uMinPx;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = max(-mv.z, 0.0001);
  float px = aSize * uPixelScale / d;
  float fd2 = dot(mv.xyz, mv.xyz) * uFogDensity * uFogDensity;
  vFog = 1.0 / (1.0 + fd2 * (1.0 + 0.5 * fd2));
  vA = aAlpha * clamp(px / uMinPx, 0.0, 1.0);
  gl_PointSize = clamp(px, uMinPx, uMaxPx);
  gl_Position = projectionMatrix * mv;
  if (aAlpha <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const PFS = /* glsl */`
uniform sampler2D uMap; uniform vec3 uColor; uniform vec3 uFogColor; uniform float uFogAmt; varying float vA; varying float vFog;
void main(){
  vec4 t = texture2D(uMap, gl_PointCoord);
  float a = t.a * vA * mix(1.0, vFog, uFogAmt * 0.6);
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(sqrt(uFogColor), t.rgb * uColor, mix(1.0, vFog, uFogAmt)), a);     // glyph textures are stored display-referred
}`;
export function makePoints(max, map, o = {}) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(max * 3), size = new Float32Array(max), alpha = new Float32Array(max);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const mat = new THREE.ShaderMaterial({
    vertexShader: PVS, fragmentShader: PFS, transparent: true, depthWrite: false, depthTest: o.depthTest ?? true,
    blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uMap: { value: map }, uColor: { value: new THREE.Color(o.color ?? 0xffffff) }, uPixelScale: env.uPixelScale,
      uFogDensity: env.uFogDensity, uFogColor: env.uFogColor, uFogAmt: { value: o.fog ?? 1 }, uMaxPx: { value: o.maxPx ?? 64 }, uMinPx: { value: o.minPx ?? 2 } },
  });
  const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = o.renderOrder ?? 5;
  pts.userData = { pos, size, alpha, max };
  pts.commit = (n) => { geo.setDrawRange(0, n); geo.attributes.position.needsUpdate = true; geo.attributes.aSize.needsUpdate = true; geo.attributes.aAlpha.needsUpdate = true; };
  return pts;
}
