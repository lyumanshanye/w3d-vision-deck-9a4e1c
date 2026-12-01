// Procedural sky + sun position for the day cycle.
import * as THREE from 'three';

export const LAT = 41.4 * Math.PI / 180;
export const DECL = 14 * Math.PI / 180;

export function sunDirection(hour) {
  const HA = (hour - 12) * Math.PI / 12;
  const sinEl = Math.sin(LAT) * Math.sin(DECL) + Math.cos(LAT) * Math.cos(DECL) * Math.cos(HA);
  const el = Math.asin(Math.max(-1, Math.min(1, sinEl)));
  const azS = Math.atan2(Math.sin(HA), Math.cos(HA) * Math.sin(LAT) - Math.tan(DECL) * Math.cos(LAT));
  const azN = azS + Math.PI;             // from north, clockwise
  const toSun = new THREE.Vector3(Math.sin(azN) * Math.cos(el), Math.sin(el), -Math.cos(azN) * Math.cos(el));
  return { toSun, el, azN };
}

export function makeSky() {
  const uni = {
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uZenith: { value: new THREE.Color(0x2b62b8) },
    uHorizon: { value: new THREE.Color(0xcfd8e2) },
    uSunCol: { value: new THREE.Color(0xffd9a0) },
    uNight: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: uni, side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uSun, uZenith, uHorizon, uSunCol; uniform float uNight;
      float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -1.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.42));
        float s = max(dot(d, uSun), 0.0);
        col += uSunCol * (pow(s, 900.0) * 6.0 + pow(s, 24.0) * 0.35 + pow(s, 4.0) * 0.10);
        // ground haze below horizon
        col = mix(col, uHorizon * 0.32, smoothstep(0.0, -0.12, h));
        // stars
        vec3 g = floor(d * 220.0);
        float st = step(0.9975, hash(g)) * uNight;
        col += vec3(st) * (0.6 + 0.4 * hash(g + 1.0));
        col = mix(col, col * 0.16 + vec3(0.01, 0.02, 0.045), uNight * 0.85);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 20), mat);
  mesh.frustumCulled = false;
  return { mesh, uni };
}

export function dayFactors(el) {
  const s = Math.sin(el);
  const day = THREE.MathUtils.smoothstep(s, -0.10, 0.22);
  const golden = Math.exp(-Math.pow((s - 0.12) / 0.16, 2));
  return { day, golden, s };
}
