// Terrain (height field + baked albedo), bay water, sky dome, sun/moon lighting by hour.
import * as THREE from 'three';

const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
export const TEX = './assets/tex/';

export function loadTex(name, opt = {}) {
  const t = new THREE.TextureLoader().load(TEX + name, opt.onLoad);
  if (opt.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (opt.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  if (opt.flipY === false) t.flipY = false;
  t.anisotropy = 1;
  return t;
}

export async function loadEnv(scene, renderer) {
  const [W, hbuf] = await Promise.all([
    fetch('./assets/data/world.json').then(r => r.json()),
    fetch('./assets/data/height.bin').then(r => r.arrayBuffer())]);
  const hg = new Uint16Array(hbuf); const N = W.grid.n, STEP = W.grid.step; const [X0, Z0, X1, Z1] = W.ext;
  const hsc = (W.grid.hmax - W.grid.hmin) / 65535, hmin = W.grid.hmin;
  const gridH = (x, z) => {
    let fx = (x - X0) / STEP, fz = (z - Z0) / STEP; fx = fx < 0 ? 0 : (fx > N - 1.001 ? N - 1.001 : fx); fz = fz < 0 ? 0 : (fz > N - 1.001 ? N - 1.001 : fz);
    const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, i = iz * N + ix;
    return hmin + hsc * ((hg[i] * (1 - tx) + hg[i + 1] * tx) * (1 - tz) + (hg[i + N] * (1 - tx) + hg[i + N + 1] * tx) * tz);
  };
  // non-uniform mesh axes: fine at the citadel, medium in the town, growing outward
  const axis = (min, max, c0, c1, t0, t1) => {
    const pts = []; let v = c0; while (v < c1 - 0.5) { pts.push(v); v += 7; } pts.push(c1);
    v = c1; while (v < t1 - 0.5) { v = Math.min(t1, v + 12); pts.push(v); }
    while (v < max - 0.5) { const st = 12 + 0.11 * (v - t1); v = v + st; if (max - v < st * 0.6) v = max; pts.push(v); }
    const left = []; v = c0; while (v > t0 + 0.5) { v = Math.max(t0, v - 12); left.push(v); }
    while (v > min + 0.5) { const st = 12 + 0.11 * (t0 - v); v = v - st; if (v - min < st * 0.6) v = min; left.push(v); }
    return Float32Array.from(left.reverse().concat(pts));
  };
  const ax = axis(X0, X1, -147, 147, -530, 490), az = axis(Z0, Z1, -126, 126, -300, 620);
  const nx = ax.length, nz = az.length; const mh = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) mh[j * nx + i] = gridH(ax[i], az[j]);
  const lutX = new Int16Array(Math.ceil(X1 - X0) + 2), lutZ = new Int16Array(Math.ceil(Z1 - Z0) + 2);
  { let k = 0; for (let i = 0; i < lutX.length; i++) { const x = X0 + i; while (k < nx - 2 && ax[k + 1] <= x) k++; lutX[i] = k; }
    k = 0; for (let i = 0; i < lutZ.length; i++) { const z = Z0 + i; while (k < nz - 2 && az[k + 1] <= z) k++; lutZ[i] = k; } }
  // exact height of the rendered triangle mesh
  const H = (x, z) => {
    if (x <= X0) x = X0 + 0.01; else if (x >= X1) x = X1 - 0.01; if (z <= Z0) z = Z0 + 0.01; else if (z >= Z1) z = Z1 - 0.01;
    let i = lutX[(x - X0) | 0], j = lutZ[(z - Z0) | 0];
    while (i < nx - 2 && ax[i + 1] <= x) i++; while (j < nz - 2 && az[j + 1] <= z) j++;
    const u = (x - ax[i]) / (ax[i + 1] - ax[i]), v = (z - az[j]) / (az[j + 1] - az[j]); const o = j * nx + i;
    const ha = mh[o], hb = mh[o + 1], hc = mh[o + nx], hd = mh[o + nx + 1];
    return (u + v <= 1) ? ha + u * (hb - ha) + v * (hc - ha) : hd + (1 - u) * (hc - hd) + (1 - v) * (hb - hd);
  };

  // ---- terrain material: baked 4k albedo x tiling detail ----
  const albedo = loadTex('terrain.jpg', { flipY: false, aniso: 4 });
  const detail = loadTex('detail.jpg', { repeat: true, srgb: false, aniso: 2 });
  const tmat = new THREE.MeshLambertMaterial({ map: albedo });
  tmat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = { value: detail };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vDUv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDUv = position.xz * 0.14;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uDetail;\nvarying vec2 vDUv;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      { float fd = clamp(1.0 - length(vViewPosition) / 300.0, 0.0, 1.0); if (fd > 0.0) { vec3 dt = texture2D(uDetail, vDUv).rgb; diffuseColor.rgb *= mix(vec3(1.0), dt * 2.0, 0.75 * fd); } }`);
  };
  const terrain = new THREE.Group(); terrain.name = 'terrain';
  const CH = 6;
  for (let cj = 0; cj < CH; cj++) for (let ci = 0; ci < CH; ci++) {
    const i0 = Math.floor(ci * (nx - 1) / CH), i1 = Math.floor((ci + 1) * (nx - 1) / CH), j0 = Math.floor(cj * (nz - 1) / CH), j1 = Math.floor((cj + 1) * (nz - 1) / CH);
    const w = i1 - i0 + 1, h = j1 - j0 + 1; const pos = new Float32Array(w * h * 3), nor = new Float32Array(w * h * 3), uv = new Float32Array(w * h * 2); const idx = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = ax[i0 + i], z = az[j0 + j], k = j * w + i; pos[k * 3] = x; pos[k * 3 + 1] = mh[(j0 + j) * nx + i0 + i]; pos[k * 3 + 2] = z;
      const e = 5, dx = gridH(x + e, z) - gridH(x - e, z), dz = gridH(x, z + e) - gridH(x, z - e); const il = 1 / Math.hypot(dx, 2 * e, dz);
      nor[k * 3] = -dx * il; nor[k * 3 + 1] = 2 * e * il; nor[k * 3 + 2] = -dz * il;
      uv[k * 2] = (x - X0) / (X1 - X0); uv[k * 2 + 1] = (z - Z0) / (Z1 - Z0);
    }
    for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i, b = a + 1, c = a + w, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = new THREE.Mesh(g, tmat); m.receiveShadow = true; m.matrixAutoUpdate = false; terrain.add(m);
  }
  scene.add(terrain);

  // ---- apron: low-detail land out to the horizon so the model has no visible edge ----
  {
    const ring = []; // perimeter loop with outward direction
    for (let i = 0; i < nx; i++) ring.push([ax[i], Z0, 0, -1]); for (let j = 1; j < nz; j++) ring.push([X1, az[j], 1, 0]);
    for (let i = nx - 2; i >= 0; i--) ring.push([ax[i], Z1, 0, 1]); for (let j = nz - 2; j >= 1; j--) ring.push([X0, az[j], -1, 0]);
    const cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2; const dist = [0, 350, 1500, 7000, 22000]; const P = [], C = [], I = []; const n = ring.length;
    const hill = (a) => 30 + 26 * Math.sin(a * 3 + 1) + 18 * Math.sin(a * 7 + 2) + 60 * Math.exp(-Math.pow((a - 0.75) / 0.5, 2)) + 30 * Math.exp(-Math.pow((a + 2.9) / 0.4, 2));
    for (let k = 0; k < n; k++) {
      const [x, z] = ring[k]; const h0 = H(x, z); let dx = x - cx, dz = z - cz; const l = Math.hypot(dx, dz); dx /= l; dz /= l; const a = Math.atan2(dz, dx);
      for (let r = 0; r < dist.length; r++) {
        const px = x + dx * dist[r], pz = z + dz * dist[r]; const t = r / (dist.length - 1);
        let h = h0 < 0.3 ? h0 - r * 3 : lerp(h0, hill(a) * (0.35 + t * 1.3), Math.min(1, t * 1.6));
        if (h0 >= 0.3 && pz < -1500 && px > -2300) h = lerp(h0, -12, Math.min(1, t * 3)); // open strait to the north
        P.push(px, h, pz);
        const col = h0 < 0.3 ? [0.10, 0.2, 0.26] : (h0 > 16 ? [0.34, 0.30, 0.13] : [0.27, 0.27, 0.10]); const hz = 1 - t * 0.25; C.push(col[0] * hz, col[1] * hz, col[2] * hz);
      }
    }
    const m = dist.length; for (let k = 0; k < n; k++) { const k2 = (k + 1) % n; for (let r = 0; r < m - 1; r++) { const a = k * m + r, b = k2 * m + r, c = a + 1, d = b + 1; I.push(a, b, c, b, d, c); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })); mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; scene.add(mesh);
  }

  // ---- sky dome ----
  const clouds = loadTex('clouds.jpg', { srgb: false }); clouds.wrapS = THREE.RepeatWrapping; clouds.minFilter = THREE.LinearFilter; clouds.generateMipmaps = false;
  const skyU = { uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uMoonDir: { value: new THREE.Vector3(0, 1, 0) }, uMoon: { value: 0 },
    uCloudCol: { value: new THREE.Color() }, uCloudShade: { value: new THREE.Color() }, uStars: { value: 0 }, uTime: { value: 0 }, uClouds: { value: clouds }, uGround: { value: new THREE.Color() } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(26000, 40, 20), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: `varying vec3 vDir; varying vec2 vUv; void main(){ vDir = position; vUv = uv; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform vec3 uZenith, uHorizon, uSunDir, uSunCol, uMoonDir, uCloudCol, uCloudShade, uGround; uniform float uStars, uTime, uMoon; uniform sampler2D uClouds; varying vec3 vDir; varying vec2 vUv;
      float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main(){ vec3 d = normalize(vDir); float h = max(d.y, 0.0);
        vec3 col = mix(uHorizon, uZenith, sqrt(h));
        float sd = max(dot(d, uSunDir), 0.0); float s2 = sd * sd; float s8 = s2 * s2; s8 *= s8; float s32 = s8 * s8; s32 *= s32;
        col += uSunCol * (smoothstep(0.99955, 0.9999, sd) * 5.0 + s32 * s8 * 0.35 + s8 * 0.1);
        if (uMoon > 0.01) { float md = dot(d, uMoonDir); col += vec3(0.95, 0.97, 1.0) * smoothstep(0.99975, 0.99987, md) * 1.6 * uMoon; }
        if (uStars > 0.01 && d.y > 0.0) { vec3 q = d * 260.0; vec3 c = floor(q); float s = hash(c); float pt = smoothstep(0.45, 0.0, length(fract(q) - 0.5)); col += vec3(0.9, 0.95, 1.0) * step(0.9965, s) * pt * uStars * smoothstep(0.0, 0.15, d.y); }
        if (d.y > 0.0) { float c = texture2D(uClouds, vec2(vUv.x + uTime * 0.0006, (1.0 - vUv.y) * 2.0)).r * smoothstep(0.0, 0.07, d.y);
          vec3 cc = mix(uCloudShade, uCloudCol, clamp(c * 1.4, 0.0, 1.0)) + uSunCol * s8 * 0.2; col = mix(col, cc, clamp(c * 1.15, 0.0, 1.0)); }
        else col = mix(col, uGround, smoothstep(0.0, -0.06, d.y));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }` }));
  sky.renderOrder = -100; sky.frustumCulled = false; scene.add(sky);

  // distant silhouettes: Ida (SE), Samothrace & Imbros (NW), the Chersonese across the strait (N), Tenedos (SW)
  const bcv = document.createElement('canvas'); bcv.width = 2048; bcv.height = 128;
  { const g = bcv.getContext('2d'); g.clearRect(0, 0, 2048, 128);
    const prof = (x) => { let a = Math.PI / 2 - x / 2048 * Math.PI * 2; a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); // a = atan2(z, x): 0 east, +pi/2 south
      let h = 5 + 3 * Math.sin(a * 9) + 2 * Math.sin(a * 23 + 1);
      h += 52 * Math.exp(-Math.pow((a - 0.8) / 0.28, 2)) + 20 * Math.exp(-Math.pow((a - 1.25) / 0.35, 2)); // Ida range, south-east
      h += 40 * Math.exp(-Math.pow((a - 4.05) / 0.05, 2)) + 13 * Math.exp(-Math.pow((a - 3.95) / 0.16, 2)); // Samothrace over Imbros, north-west
      h += 9 * Math.exp(-Math.pow((a - 4.9) / 0.5, 2)); // Thracian Chersonese, north
      h += 12 * Math.exp(-Math.pow((a - 2.55) / 0.06, 2)); // Tenedos, south-west
      return h; };
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(0, 128); for (let x = 0; x <= 2048; x += 4) g.lineTo(x, 126 - prof(x) * 1.0); g.lineTo(2048, 128); g.closePath(); g.fill(); }
  const btex = new THREE.CanvasTexture(bcv); btex.wrapS = THREE.RepeatWrapping;
  const bgeo = new THREE.CylinderGeometry(21000, 21000, 2400, 48, 1, true); bgeo.translate(0, 1195, 0);
  const backdrop = new THREE.Mesh(bgeo, new THREE.MeshBasicMaterial({ map: btex, transparent: true, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: true }));
  backdrop.renderOrder = -90; backdrop.frustumCulled = false; backdrop.rotation.y = 0; scene.add(backdrop);

  // ---- water ----
  const depthTex = loadTex('depth.png', { srgb: false, flipY: false }); depthTex.minFilter = THREE.LinearFilter; depthTex.generateMipmaps = false;
  const mkWater = (river) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true, polygonOffset: !!river, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uDepth: { value: null }, uExt: { value: new THREE.Vector4(X0, Z0, 1 / (X1 - X0), 1 / (Z1 - Z0)) }, uDeep: { value: new THREE.Color() }, uShallow: { value: new THREE.Color() }, uSky: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() }, uTime: { value: 0 }, uRiver: { value: river ? 1 : 0 }, uFoam: { value: 1 } }]),
    vertexShader: `varying vec3 vW; 
      #include <fog_pars_vertex>
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D uDepth; uniform vec4 uExt; uniform vec3 uDeep, uShallow, uSky, uSunDir, uSunCol; uniform float uTime, uRiver, uFoam; varying vec3 vW;
      #include <fog_pars_fragment>
      void main(){ vec2 uv = (vW.xz - uExt.xy) * uExt.zw; float dep = 1.0; if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) dep = texture2D(uDepth, uv).r; dep = mix(dep, 0.3, uRiver);
        vec2 p = vW.xz; float t = uTime;
        vec2 g = vec2(cos(p.x * 0.23 + t * 1.1) * 0.5 + cos(p.x * 0.083 - p.y * 0.05 + t * 0.6) + 0.5 * cos(p.x * 0.63 + p.y * 0.41 + t * 1.7), cos(p.y * 0.19 - t * 0.9) * 0.5 + cos(p.y * 0.071 + p.x * 0.06 + t * 0.5) + 0.5 * cos(p.y * 0.57 - p.x * 0.37 - t * 1.5)) * 0.045;
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y)); vec3 v = normalize(cameraPosition - vW);
        float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
        vec3 col = mix(uShallow, uDeep, smoothstep(0.0, 0.55, dep)); col = mix(col, uSky, 0.12 + 0.8 * fres);
        float sp = pow(max(dot(reflect(-uSunDir, n), v), 0.0), 120.0); col += uSunCol * sp * 1.6;
        float foam = smoothstep(0.04, 0.0, dep) * (0.55 + 0.45 * sin(p.x * 0.9 + p.y * 0.7 + t * 1.8)) * (1.0 - uRiver);
        col = mix(col, vec3(0.85) * uFoam, foam * 0.6);
        float a = max(max(mix(0.5, 0.96, smoothstep(0.0, 0.22, dep)), fres), foam);
        gl_FragColor = vec4(col, a);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }` });
  const seaMat = mkWater(false), riverMat = mkWater(true); seaMat.uniforms.uDepth.value = depthTex; riverMat.uniforms.uDepth.value = depthTex;
  { const g = new THREE.BufferGeometry(); const xa = X0 - 24000, xb = X1 + 24000, za = Z0 - 26000, zb = -560;
    g.setAttribute('position', new THREE.Float32BufferAttribute([xa, 0, za, xb, 0, za, xa, 0, zb, xb, 0, zb], 3)); g.setIndex([0, 2, 1, 1, 2, 3]);
    const sea = new THREE.Mesh(g, seaMat); sea.frustumCulled = false; sea.renderOrder = 2; scene.add(sea); }
  for (const [key, wd] of [['scamander', 15], ['simois', 7]]) {
    const pl = W.rivers[key]; const P = [], I = []; let cnt = 0;
    for (let i = 0; i < pl.length; i++) { const p = pl[i], a = pl[Math.max(0, i - 1)], b = pl[Math.min(pl.length - 1, i + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz); tx /= l; tz /= l;
      if (p[0] < X0 + 5 || p[0] > X1 - 5 || p[1] < Z0 + 5 || p[1] > Z1 - 5) continue;
      for (const s of [-1, 1]) { const x = p[0] - tz * wd * s, z = p[1] + tx * wd * s; P.push(x, Math.max(0.02, Math.min(H(x, z), H(p[0], p[1])) + 0.45), z); } cnt++; }
    for (let i = 0; i < cnt - 1; i++) { const a = i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    const m = new THREE.Mesh(g, riverMat); m.renderOrder = 1; scene.add(m);
  }

  // ---- lights ----
  const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -330; sc.right = 330; sc.top = 330; sc.bottom = -330; sc.near = 50; sc.far = 2400; sun.shadow.bias = -0.0012; sun.shadow.normalBias = 0.5;
  scene.add(sun); scene.add(sun.target); renderer.shadowMap.needsUpdate = true;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); scene.add(hemi);
  scene.fog = new THREE.FogExp2(0xa9c8e8, 0.00022);

  const env = { W, H, gridH, sun, hemi, sky, skyU, seaMat, riverMat, hour: 12, sunDir: new THREE.Vector3(), lightDir: new THREE.Vector3(), night: 0, dayK: 1, shadowFocus: new THREE.Vector3(0, 30, 60), shadowDirty: true, ext: [X0, Z0, X1, Z1], terrain };
  const LAT = 39.95 * Math.PI / 180, DEC = 13 * Math.PI / 180;
  const celestial = (hAng, dec, out) => out.set(-Math.cos(dec) * Math.sin(hAng), Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(hAng), Math.cos(dec) * Math.sin(LAT) * Math.cos(hAng) - Math.sin(dec) * Math.cos(LAT)).normalize();
  const cA = new THREE.Color(), cB = new THREE.Color(), tmp = new THREE.Color(), moonDir = new THREE.Vector3();
  const grad = (stops, x, out) => { // stops: [[x, hex], ...] ascending
    if (x <= stops[0][0]) return out.set(stops[0][1]); for (let i = 1; i < stops.length; i++) if (x <= stops[i][0]) { const t = (x - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]); cA.set(stops[i - 1][1]); cB.set(stops[i][1]); return out.copy(cA).lerp(cB, t); } return out.set(stops[stops.length - 1][1]); };
  env.setHour = (hour) => {
    env.hour = hour; const hAng = (hour - 12) / 24 * Math.PI * 2;
    celestial(hAng, DEC, env.sunDir); celestial(hAng + Math.PI * 0.97, -DEC - 0.1, moonDir);
    const e = env.sunDir.y; // sine of solar elevation
    const day = ss(-0.08, 0.12, e); const night = 1 - ss(-0.28, -0.05, e); env.night = night; env.dayK = day;
    grad([[-0.3, '#03050b'], [-0.12, '#111a36'], [0.0, '#2c4a86'], [0.15, '#2f66b6'], [0.5, '#2a66c0']], e, skyU.uZenith.value);
    grad([[-0.3, '#0b1222'], [-0.14, '#2a2a48'], [-0.04, '#b06a58'], [0.03, '#f0aa6a'], [0.14, '#d9cdb4'], [0.4, '#a8c6e6']], e, skyU.uHorizon.value);
    grad([[-0.1, '#000000'], [-0.02, '#ff5a1a'], [0.06, '#ff9a48'], [0.2, '#ffd9a8'], [0.5, '#fff3de']], e, skyU.uSunCol.value);
    grad([[-0.3, '#1a2236'], [-0.1, '#4a4660'], [0.0, '#f2a680'], [0.12, '#fff0e0'], [0.4, '#ffffff']], e, skyU.uCloudCol.value);
    grad([[-0.3, '#080c16'], [-0.1, '#25283e'], [0.0, '#6a5a70'], [0.15, '#8f9cb4'], [0.4, '#9fb2cc']], e, skyU.uCloudShade.value);
    skyU.uSunDir.value.copy(env.sunDir); skyU.uMoonDir.value.copy(moonDir); skyU.uMoon.value = night * (moonDir.y > -0.05 ? 1 : 0); skyU.uStars.value = night;
    skyU.uGround.value.copy(skyU.uHorizon.value).multiplyScalar(0.8);
    // key light: sun by day, moon by night (cross-fades through twilight when both are dim)
    const useMoon = e < -0.07;
    if (useMoon) { env.lightDir.copy(moonDir.y > 0.08 ? moonDir : tmpV.set(moonDir.x, 0.08, moonDir.z).normalize()); sun.color.set('#a9c0f0'); sun.intensity = 1.45 * ss(-0.07, -0.2, e); }
    else { env.lightDir.copy(env.sunDir.y > 0.035 ? env.sunDir : tmpV.set(env.sunDir.x, 0.035, env.sunDir.z).normalize()); grad([[-0.07, '#ff6a2a'], [0.05, '#ffa860'], [0.25, '#ffe2c0'], [0.6, '#fff6ea']], e, sun.color); sun.intensity = 2.0 * ss(-0.07, 0.22, e) + 0.25 * ss(-0.07, 0.0, e); }
    grad([[-0.3, '#3a4c7c'], [-0.1, '#5a5c86'], [0.0, '#a8a4b8'], [0.2, '#bcd0f0'], [0.5, '#c4dcff']], e, hemi.color);
    grad([[-0.3, '#1a1c26'], [-0.05, '#2c2824'], [0.2, '#8a7a60'], [0.5, '#a89878']], e, hemi.groundColor);
    hemi.intensity = lerp(1.9, 2.7, day);
    scene.fog.color.copy(skyU.uHorizon.value).lerp(tmp.copy(skyU.uZenith.value), 0.25); scene.fog.density = lerp(0.00034, 0.00021, day);
    backdrop.material.color.copy(scene.fog.color).lerp(tmp.copy(skyU.uZenith.value), 0.35).multiplyScalar(lerp(0.75, 0.82, day));
    for (const m of [seaMat, riverMat]) { const u = m.uniforms; grad([[-0.3, '#04101c'], [0.0, '#12384a'], [0.3, '#0e4a6a']], e, u.uDeep.value); grad([[-0.3, '#0a1c26'], [0.0, '#3a6a6a'], [0.3, '#4fa29a']], e, u.uShallow.value);
      u.uSky.value.copy(skyU.uHorizon.value).lerp(tmp.copy(skyU.uZenith.value), 0.45); u.uSunDir.value.copy(env.lightDir); u.uSunCol.value.copy(sun.color).multiplyScalar(useMoon ? 0.35 * night : day); u.uFoam.value = lerp(0.25, 1, day); }
    renderer.toneMappingExposure = lerp(1.05, 0.92, day);
    env.shadowDirty = true;
  };
  const tmpV = new THREE.Vector3();
  env.placeShadow = () => { // (re)centre the static shadow frustum on the focus and re-render it once
    const f = env.shadowFocus; sun.target.position.copy(f); sun.position.copy(f).addScaledVector(env.lightDir, 1200); sun.target.updateMatrixWorld(); sun.updateMatrixWorld();
    sun.shadow.camera.updateProjectionMatrix(); renderer.shadowMap.needsUpdate = true; env.shadowDirty = false; };
  env.update = (t, cam) => { skyU.uTime.value = t; seaMat.uniforms.uTime.value = t; riverMat.uniforms.uTime.value = t; sky.position.copy(cam.position); backdrop.position.set(cam.position.x, -40, cam.position.z); };
  env.setHour(10);
  return env;
}
