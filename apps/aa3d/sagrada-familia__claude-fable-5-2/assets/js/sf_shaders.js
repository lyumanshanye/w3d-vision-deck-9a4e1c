// GLSL for the Sagrada Familia reconstruction (cheap, software-rasteriser friendly)
export const GLASS_GLSL = /* glsl */`
uniform sampler2D uAtlas;
uniform vec4 uWA[7]; uniform vec4 uWB[7]; uniform vec4 uWC[7]; uniform float uGlowW[7];
float gHitGlow;
// Follow a ray from P towards L until it leaves the church through one of the window walls and
// return the colour of the stained glass it crosses there (black = stone).
vec3 glassExit(vec3 P, vec3 L, float blur) {
  float best = 1e9; vec2 buv = vec2(0.0); gHitGlow = 0.0;
  for (int i = 0; i < 7; i++) {
    vec4 A = uWA[i]; vec4 B = uWB[i];
    bool ax = A.y < 0.5;
    float lc = ax ? L.x : L.z;
    if (lc * A.z < 0.03) continue;
    float pc = ax ? P.x : P.z;
    float t = (A.x - pc) / lc;
    if (t < 0.05 || t > best) continue;
    vec3 H = P + L * t;
    float u = ((ax ? H.z : H.x) - B.x) * B.y;
    float v = (H.y - B.z) * B.w;
    if (u < 0.0 || u > 1.0 || v < 0.0 || v > 1.0) continue;
    if (A.w < 1.5) { if (abs(P.x) > 7.45 || P.z < 7.5) continue; }
    else if (A.w < 2.5) { if (abs(P.x) < 7.5) { float tc = (7.5 * A.z - P.x) / L.x; if (P.y + L.y * tc > 29.0) continue; } }
    best = t; buv = uWC[i].xy + vec2(u, v) * uWC[i].zw; gHitGlow = uGlowW[i];
  }
  if (best > 1e8) return vec3(0.0);
  return textureLod(uAtlas, buv, clamp(log2(1.0 + best * blur), 0.0, 6.0)).rgb;
}
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uAmbE; uniform vec3 uAmbW; uniform vec3 uAmbS; uniform vec3 uAmbN; uniform vec3 uAmbTop; uniform vec3 uLamp;
uniform float uExposure;
vec3 ambient(vec3 P, vec3 N) {
  float e = clamp((P.x + 23.0) / 46.0, 0.0, 1.0);
  float s = clamp((P.z + 30.0) / 90.0, 0.0, 1.0);
  float hy = clamp(P.y / 45.0, 0.0, 1.0);
  vec3 a = uAmbE * (0.08 + 0.92 * e * e) * (0.25 + 0.75 * clamp(N.x * 0.65 + 0.5, 0.0, 1.0));
  a += uAmbW * (0.08 + 0.92 * (1.0 - e) * (1.0 - e)) * (0.25 + 0.75 * clamp(-N.x * 0.65 + 0.5, 0.0, 1.0));
  a += uAmbS * (0.12 + 0.88 * s * s) * (0.3 + 0.7 * clamp(N.z * 0.65 + 0.5, 0.0, 1.0));
  a += uAmbN * (0.12 + 0.88 * (1.0 - s) * (1.0 - s)) * (0.3 + 0.7 * clamp(-N.z * 0.65 + 0.5, 0.0, 1.0));
  a += uAmbTop * (0.4 + 0.6 * hy) * (0.4 + 0.6 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
  a += uLamp * exp(-abs(P.y - 16.0) / 13.0) * (0.55 + 0.45 * clamp(0.5 - N.y * 0.5, 0.0, 1.0));
  return a;
}
vec3 tone(vec3 c) { c = 1.0 - exp(-c * uExposure); return pow(c, vec3(0.4545)); }
`;

export const STONE_VERT = /* glsl */`
attribute vec3 aRule; attribute vec3 aLight;
varying vec3 vL; varying vec3 vC; varying vec2 vUv; varying vec3 vRule; varying vec3 vW;
void main() {
  // lighting (coloured ambient field + sunlight through the stained glass) is baked per vertex on the CPU
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz; vC = color; vUv = uv; vRule = aRule; vL = aLight;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const DEPTH_VERT = /* glsl */`
invariant gl_Position;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * w; }`;
export const DEPTH_FRAG = /* glsl */`void main() { gl_FragColor = vec4(0.0); }`;

export const STONE_FRAG = /* glsl */`
varying vec3 vL; varying vec3 vC; varying vec2 vUv; varying vec3 vRule; varying vec3 vW;
uniform sampler2D uGrain; uniform float uRulings; uniform vec4 uSection; uniform float uExposure;
void main() {
  float grain = texture2D(uGrain, vUv).g;
  vec3 alb = vC * (0.78 + 0.46 * grain);
  float code = vRule.z;
  if (code > 0.5 && code < 1.5) {
    // star facets bounded by the two families of straight generators
    float D = vRule.y - vRule.x; float S = 0.5 * (vRule.x + vRule.y);
    float tier = floor(D); float w = D - tier;
    float xs = abs(2.0 * fract(S + 0.5 * tier) - 1.0);
    alb *= mix(0.84, 1.08, step(xs + w, 1.0));
  }
  vec3 col = alb * vL;
  if (uRulings > 0.01 && code > 0.5 && code < 4.5) {
    vec2 f = abs(fract(vRule.xy - 0.5) - 0.5);
    vec2 fw = fwidth(vRule.xy) * 1.4 + 1e-5;
    vec2 m = 1.0 - smoothstep(vec2(0.0), fw, f);
    if (code > 1.5) m.y = 0.0;
    col = mix(col, m.x > m.y ? vec3(1.6, 1.2, 0.3) : vec3(0.3, 1.3, 1.7), max(m.x, m.y) * uRulings);
  }
  if (uSection.w > 0.5 && code > 1.5 && code < 2.5) {
    float rr = distance(vW.xz, uSection.xy);
    if (rr < 2.6) col += vec3(2.0, 1.5, 0.3) * (1.0 - smoothstep(0.025, 0.075, abs(vW.y - uSection.z)));
  }
  col = col * uExposure; col = col / (col + 0.72);
  gl_FragColor = vec4(sqrt(col), 1.0);
}`;

export const FLOOR_VERT = /* glsl */`
varying vec3 vL; varying vec3 vR; varying vec2 vUv;
${GLASS_GLSL}
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vUv = uv;
  vec3 N = vec3(0.0, 1.0, 0.0);
  vec3 P = w.xyz + vec3(0.0, 0.05, 0.0);
  vL = ambient(P, N) + uSunCol * glassExit(P, uSunDir, 0.35) * max(uSunDir.y, 0.0) * 1.5;
  vec3 V = normalize(cameraPosition - w.xyz);
  vec3 rg = glassExit(P, vec3(-V.x, V.y, -V.z), 0.9) * gHitGlow;
  float fres = 0.05 + 0.6 * pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
  vR = rg * fres + uAmbTop * fres * 0.12;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const FLOOR_FRAG = /* glsl */`
varying vec3 vL; varying vec3 vR; varying vec2 vUv; uniform sampler2D uFloor; uniform float uExposure;
void main() {
  vec3 alb = texture2D(uFloor, vUv).rgb * vec3(0.92, 0.90, 0.86);
  vec2 gq = abs(fract(vUv + 0.5) - 0.5) * 7.5;
  alb *= 0.62 + 0.38 * smoothstep(0.10, 0.16, min(gq.x, gq.y));
  vec3 col = (alb * vL + vR) * uExposure; col = col / (col + 0.72);
  gl_FragColor = vec4(sqrt(col), 1.0);
}`;

export const GLASS_VERT = /* glsl */`
varying vec2 vUv; varying float vG;
void main() { vUv = uv; vG = color.r; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
export const GLASS_FRAG = /* glsl */`
varying vec2 vUv; varying float vG; uniform sampler2D uAtlas; uniform float uGlow[5];
void main() {
  vec3 c = texture2D(uAtlas, vUv).rgb;
  if (c.r + c.g + c.b < 0.012) discard;
  int gi = int(vG + 0.5);
  vec3 col = c * (0.25 + c) * uGlow[gi] * 1.6;
  col = col / (col + 0.55);
  gl_FragColor = vec4(sqrt(col), 1.0);
}`;

// ------------------------------------------------------------------ exterior
// aRule.z: 0 stone | 1,4 ruled surface (xy = ruling coordinates) | 2 apostle-tower louvres | 3 central-tower panels
//          7 glazed mosaic | 8 window | 9 luminous.   uv.x = build status: 0 historic, 1 built 1954-2023, 2 being completed, 3 not yet built
export const EXT_VERT = /* glsl */`
attribute vec3 aRule;
varying vec3 vW; varying vec3 vN; varying vec3 vC; varying vec3 vRule; varying vec3 vL; varying float vFog; varying float vSt;
uniform vec3 uSunDirE; uniform vec3 uSunColE; uniform vec3 uSkyCol; uniform vec3 uGroundCol; uniform float uFogDen; uniform float uNight;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vec3 N = normalize(mat3(modelMatrix) * normal);
  vW = w.xyz; vN = N; vC = color; vRule = aRule; vSt = uv.x;
  float ndl = max(dot(N, uSunDirE), 0.0);
  vL = uSunColE * ndl + mix(uGroundCol, uSkyCol, N.y * 0.5 + 0.5) + uNight * vec3(0.30, 0.24, 0.15) * (0.4 + 0.6 * clamp(w.y / 90.0, 0.0, 1.0)) * step(0.5, w.y);
  vFog = exp(-length(cameraPosition - w.xyz) * uFogDen);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
export const EXT_FRAG = /* glsl */`
varying vec3 vW; varying vec3 vN; varying vec3 vC; varying vec3 vRule; varying vec3 vL; varying float vFog; varying float vSt;
uniform sampler2D uStone;
uniform vec3 uFogCol; uniform float uNight; uniform float uStatus; uniform float uRulings; uniform float uExposureE; uniform float uTime;
void main() {
  float code = vRule.z;
  vec3 alb = vC; vec3 light = vL;
  if (code < 0.5) {
    vec3 an = abs(vN);
    vec2 tuv = an.y > 0.65 ? vW.xz : (an.x > an.z ? vW.zy : vW.xy);
    alb *= 0.58 + 0.9 * texture2D(uStone, tuv * 0.085).g;
  } else if (code < 1.5 || (code > 3.5 && code < 4.5)) {
    if (uRulings > 0.01) {
      vec2 f = abs(fract(vRule.xy - 0.5) - 0.5);
      vec2 fw = fwidth(vRule.xy) * 1.4 + 1e-5;
      vec2 m = 1.0 - smoothstep(vec2(0.0), fw, f);
      alb = mix(alb, m.x > m.y ? vec3(1.6, 1.2, 0.3) : vec3(0.3, 1.3, 1.7), max(m.x, m.y) * uRulings);
    }
  } else if (code < 2.5) {
    float fx = fract(vRule.x);
    float bay = smoothstep(0.16, 0.26, fx) * smoothstep(0.84, 0.74, fx);
    float slot = step(0.5, fract(vRule.y * 0.85 + floor(vRule.x) * 0.1667));
    alb *= 1.0 - 0.62 * bay * slot;
    light += uNight * bay * slot * vec3(0.9, 0.6, 0.25);
  } else if (code < 3.5) {
    vec2 q = fract(vRule.xy);
    float tri = step(abs(q.x - 0.5) * 1.7, 0.74 - q.y) * step(0.14, q.y);
    alb *= (1.0 - 0.5 * tri) * (0.92 + 0.08 * step(0.5, q.x));
    light += uNight * tri * vec3(1.3, 0.9, 0.4);
  } else if (code > 7.5 && code < 8.5) {
    light = light * 0.35 + uNight * vec3(2.4, 1.6, 0.8);
  } else if (code > 8.5) {
    light = light * 0.8 + 0.25 + uNight * 3.0;
  }
  vec3 col = alb * light;
  if (uStatus > 0.01) {
    vec3 sc = vSt < 0.5 ? vec3(0.78, 0.62, 0.40) : (vSt < 1.5 ? vec3(0.88, 0.84, 0.72) : (vSt < 2.5 ? vec3(1.0, 0.70, 0.18) : vec3(0.22, 0.62, 1.0)));
    float lum = dot(col, vec3(0.3, 0.5, 0.2));
    vec3 tinted = sc * (0.22 + lum * 1.15);
    if (vSt > 2.5) tinted *= 0.78 + 0.34 * step(0.5, fract((vW.y + vW.x * 0.6 + vW.z * 0.6) * 0.3 - uTime * 0.2));
    col = mix(col, tinted, uStatus * 0.92);
  }
  col = mix(uFogCol, col, vFog) * uExposureE; col = col / (col + 0.72);
  gl_FragColor = vec4(sqrt(col), 1.0);
}`;

export const GROUND_FRAG = /* glsl */`
varying vec3 vW; varying vec3 vN; varying vec3 vC; varying vec3 vRule; varying vec3 vL; varying float vFog; varying float vSt;
uniform sampler2D uPaving; uniform sampler2D uGrass; uniform vec3 uSkyCol; uniform vec3 uFogCol; uniform float uNight; uniform float uExposureE;
void main() {
  float code = vRule.z;
  vec3 alb = vC; vec3 light = vL;
  if (code < 0.5) alb *= texture2D(uPaving, vW.xz * 0.33).rgb * 1.5;
  else if (code < 1.5) alb *= texture2D(uGrass, vW.xz * 0.1).rgb * 1.8;
  else if (code < 2.5) {
    vec3 V = normalize(cameraPosition - vW);
    alb = mix(alb, uSkyCol * 2.2 / max(light, vec3(0.05)), 0.12 + 0.7 * pow(1.0 - max(V.y, 0.0), 3.0));
  } else if (code < 3.5) {
    vec2 q = fract(vRule.xy);
    float win = step(0.3, q.x) * step(q.x, 0.7) * step(0.25, q.y) * step(q.y, 0.78);
    float lit = step(0.55, fract(sin(dot(floor(vRule.xy), vec2(12.9898, 78.233))) * 43758.5453));
    alb *= 1.0 - 0.45 * win;
    light += uNight * win * lit * vec3(2.0, 1.4, 0.6);
  }
  vec3 col = mix(uFogCol, alb * light, vFog) * uExposureE; col = col / (col + 0.72);
  gl_FragColor = vec4(sqrt(col), 1.0);
}`;

export const SKY_VERT = /* glsl */`
varying vec2 vUv; varying vec3 vDir;
void main() { vUv = uv; vDir = normalize(position); vec4 p = projectionMatrix * viewMatrix * vec4(position * 3000.0 + cameraPosition, 1.0); gl_Position = p.xyww; }`;
export const SKY_FRAG = /* glsl */`
varying vec2 vUv; varying vec3 vDir; uniform sampler2D uSkyA; uniform sampler2D uSkyB; uniform float uSkyMix; uniform float uSkyGain; uniform vec3 uFogCol;
void main() {
  vec2 uv = vec2(vUv.x, clamp(vUv.y, 0.0, 1.0));
  vec3 c = mix(texture2D(uSkyA, uv).rgb, texture2D(uSkyB, uv).rgb, uSkyMix) * uSkyGain;
  float below = smoothstep(0.0, -0.12, vDir.y);
  c = mix(c, pow(uFogCol, vec3(0.4545)) * 0.85, below);
  gl_FragColor = vec4(c, 1.0);
}`;

// ------------------------------------------------------------------ shafts of coloured light through the windows
export const SHAFT_VERT = /* glsl */`
attribute vec3 aAxis; attribute vec2 aST; attribute vec3 aOut;
uniform vec3 uSunDir; uniform vec3 uSunCol;
varying vec3 vCol; varying vec2 vST;
void main() {
  float f = max(dot(uSunDir, aOut), 0.0);
  vec3 dir = -uSunDir;
  float L = 34.0;
  if (dir.y < -0.01) L = min(L, position.y / -dir.y);
  vec3 p = position + dir * (aST.x * L) + aAxis * aST.y * (1.0 + 0.35 * aST.x);
  vST = aST; vCol = color * uSunCol * (f * 0.055);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
export const SHAFT_FRAG = /* glsl */`
varying vec3 vCol; varying vec2 vST;
void main() { float a = (1.0 - vST.x) * (1.0 - vST.y * vST.y); gl_FragColor = vec4(vCol * a, 1.0); }`;
