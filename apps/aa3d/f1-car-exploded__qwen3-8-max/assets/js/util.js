// ---------------------------------------------------------------------------
// F1 2026 technical demonstrator - geometry & texture utilities
// ---------------------------------------------------------------------------
import * as THREE from 'three';

export const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => t * t * (3 - 2 * t);
export const easeInOut = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
export const damp = (cur, target, lambda, dt) => lerp(cur, target, 1 - Math.exp(-lambda * dt));

/** Generic loft: rings = array of arrays of THREE.Vector3 (equal length).
 *  Builds a triangle-strip surface between consecutive rings. */
export function loft(rings, { closed = true, capStart = false, capEnd = false, flip = false } = {}) {
  const n = rings.length, m = rings[0].length;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i < n; i++) {
    const ring = rings[i];
    const v = i / (n - 1);
    const cnt = closed ? m : m;
    for (let j = 0; j < cnt; j++) {
      const p = ring[j];
      pos.push(p.x, p.y, p.z);
      uv.push(j / (closed ? m : m - 1), v);
    }
  }
  const cols = closed ? m : m - 1;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * m + j, b = i * m + (j + 1) % m;
      const c = (i + 1) * m + j, d = (i + 1) * m + (j + 1) % m;
      if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  if (capStart) capRing(g, idx, rings[0], true);
  if (capEnd) capRing(g, idx, rings[n - 1], false);
  g.computeVertexNormals();
  return g;
}
function capRing(g, idx, ring, start) {
  const base = g.attributes.position.count;
  const c = new THREE.Vector3();
  ring.forEach(p => c.add(p)); c.multiplyScalar(1 / ring.length);
  const pos = Array.from(g.attributes.position.array);
  const uv = Array.from(g.attributes.uv.array);
  pos.push(c.x, c.y, c.z); uv.push(0.5, 0.5);
  for (let j = 0; j < ring.length; j++) {
    const p = ring[j];
    pos.push(p.x, p.y, p.z); uv.push(0.5 + 0.5 * Math.cos(j / ring.length * 6.283), 0.5 + 0.5 * Math.sin(j / ring.length * 6.283));
  }
  for (let j = 0; j < ring.length; j++) {
    const a = base + 1 + j, b = base + 1 + (j + 1) % ring.length;
    if (start) idx.push(base, b, a); else idx.push(base, a, b);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
}

/** Sweep a closed 2-D section list (in local x/y) along +Z. */
export function sweepZ(sections, opts = {}) {
  const rings = sections.map(s => s.pts.map(p => new THREE.Vector3(
    (p[0] + (s.ox || 0)), (p[1] + (s.oy || 0)), s.z)));
  return loft(rings, opts);
}

/** Tube along a curve with per-t radius. */
export function tube(curve, radiusFn, tubular = 48, radial = 10, capped = true) {
  const frames = curve.computeFrenetFrames(tubular, false);
  const rings = [];
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    const p = curve.getPointAt(t);
    const N = frames.normals[i], B = frames.binormals[i];
    const r = typeof radiusFn === 'function' ? radiusFn(t) : radiusFn;
    const ring = [];
    for (let j = 0; j < radial; j++) {
      const a = j / radial * Math.PI * 2;
      ring.push(new THREE.Vector3(
        p.x + (N.x * Math.cos(a) + B.x * Math.sin(a)) * r,
        p.y + (N.y * Math.cos(a) + B.y * Math.sin(a)) * r,
        p.z + (N.z * Math.cos(a) + B.z * Math.sin(a)) * r));
    }
    rings.push(ring);
  }
  return loft(rings, { closed: true, capStart: capped, capEnd: capped });
}

/** Straight tapered strut between two points. */
export function strut(a, b, r0, r1 = r0, radial = 8) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, radial, 1, false);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  g.applyQuaternion(q);
  g.translate(a.x, a.y, a.z);
  return g;
}

/** Airfoil profile (closed, in chord-normalised coords, LE at 0, TE at 1). */
export function airfoil(n = 14, thick = 0.12, camber = 0.06, flat = 0) {
  const pts = [];
  const yt = x => 5 * thick * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  const yc = x => camber * Math.sin(Math.PI * Math.pow(x, 0.85)) * (1 - flat);
  for (let i = 0; i < n; i++) {           // upper surface TE -> LE
    const x = 0.5 - 0.5 * Math.cos(Math.PI * i / (n - 1));
    pts.push([x, yc(x) + yt(x)]);
  }
  for (let i = n - 2; i >= 1; i--) {       // lower surface LE -> TE
    const x = 0.5 - 0.5 * Math.cos(Math.PI * i / (n - 1));
    pts.push([x, yc(x) - yt(x)]);
  }
  return pts;
}

/** Loft an aerofoil surface: stations along span (local x), each with chord,
 *  angle of attack (rad), z-offset and y-offset. Profile in (z, y) plane. */
export function wingSpan(stations, profile, opts = {}) {
  const rings = stations.map(st => {
    const ca = Math.cos(st.aoa || 0), sa = Math.sin(st.aoa || 0);
    return profile.map(p => {
      const cz = p[0] * st.chord, cy = p[1] * st.chord;
      return new THREE.Vector3(st.x, (st.y || 0) + (cy * ca - cz * sa) * (opts.yUp !== false ? 1 : 1), (st.z || 0) + (cz * ca + cy * sa));
    });
  });
  return loft(rings, { closed: true, capStart: true, capEnd: true });
}

/** Rounded-rect closed 2-D section helper. */
export function roundedRect(w, h, r, seg = 4, cy = 0) {
  const pts = [];
  const hw = w / 2, hh = h / 2;
  r = Math.min(r, hw, hh);
  const corner = (cx, cyy, a0) => {
    for (let i = 0; i <= seg; i++) {
      const a = a0 + i / seg * Math.PI / 2;
      pts.push([cx + r * Math.cos(a), cyy + r * Math.sin(a)]);
    }
  };
  corner(hw - r, hh - r, 0);
  corner(-(hw - r), hh - r, Math.PI / 2);
  corner(-(hw - r), -(hh - r), Math.PI);
  corner(hw - r, -(hh - r), Math.PI * 1.5);
  return pts.map(p => [p[0], p[1] + cy]);
}

/** Elliptical section. */
export function ellipse(w, h, n = 20, cy = 0) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    pts.push([Math.cos(a) * w / 2, Math.sin(a) * h / 2 + cy]);
  }
  return pts;
}

/** Canvas texture helper. */
export function canvasTexture(size, draw, opts = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  draw(ctx, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (opts.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
  t.anisotropy = 4;
  return t;
}

/** Carbon-fibre weave texture. */
export function carbonTexture(size = 256, tint = '#0b0d10') {
  return canvasTexture(size, (ctx, s) => {
    ctx.fillStyle = tint; ctx.fillRect(0, 0, s, s);
    const n = 16, w = s / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const over = (i + j) % 2 === 0;
      const g = ctx.createLinearGradient(i * w, j * w, i * w + w, j * w + w);
      if (over) { g.addColorStop(0, '#1a1e24'); g.addColorStop(0.5, '#2b313a'); g.addColorStop(1, '#12151a'); }
      else { g.addColorStop(0, '#0e1116'); g.addColorStop(0.5, '#181c22'); g.addColorStop(1, '#0a0c10'); }
      ctx.fillStyle = g;
      ctx.fillRect(i * w, j * w, w, w);
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.beginPath();
      if (over) { ctx.moveTo(i * w, j * w); ctx.lineTo(i * w + w, j * w + w); }
      else { ctx.moveTo(i * w + w, j * w); ctx.lineTo(i * w, j * w + w); }
      ctx.stroke();
    }
  }, { repeat: [6, 6] });
}

/** Brake disc face texture with drilled holes & vanes (radial layout). */
export function discTexture(size = 512) {
  return canvasTexture(size, (ctx, s) => {
    ctx.fillStyle = '#22262a'; ctx.fillRect(0, 0, s, s);
    // u wraps around the disc, v is radial: draw hole rings
    ctx.fillStyle = '#0a0b0d';
    for (let ring = 0; ring < 5; ring++) {
      const y = s * (0.18 + ring * 0.16);
      const n = 40 + ring * 10;
      for (let i = 0; i < n; i++) {
        const x = (i + (ring % 2) * 0.5) / n * s;
        ctx.beginPath(); ctx.arc(x, y, s * 0.012, 0, 6.283); ctx.fill();
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    for (let i = 0; i < 60; i++) { ctx.beginPath(); ctx.moveTo(i / 60 * s, 0); ctx.lineTo(i / 60 * s + 6, s); ctx.stroke(); }
  }, { srgb: false });
}

export function tyreTexture(size = 512, bandColor = '#d43a2f') {
  return canvasTexture(size, (ctx, s) => {
    ctx.fillStyle = '#141416'; ctx.fillRect(0, 0, s, s);
    // sidewall: v near 0/1 ; tread in middle
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, '#101012'); g.addColorStop(0.25, '#17171a'); g.addColorStop(0.5, '#1d1d21');
    g.addColorStop(0.75, '#17171a'); g.addColorStop(1, '#101012');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
    // compound band
    ctx.fillStyle = bandColor;
    ctx.fillRect(0, s * 0.10, s, s * 0.035);
    ctx.fillRect(0, s * 0.865, s, s * 0.035);
    // lettering
    ctx.fillStyle = 'rgba(230,230,235,0.85)';
    ctx.font = `bold ${Math.floor(s * 0.075)}px sans-serif`;
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 4; i++) {
      ctx.fillText('APEX  P ZERO-SPEC  18"', i * s / 4 + s * 0.02, s * 0.20);
    }
    // tread grooves
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = s * 0.012;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.moveTo(0, s * (0.42 + i * 0.08)); ctx.lineTo(s, s * (0.42 + i * 0.08)); ctx.stroke();
    }
  });
}

export function glowTexture(size = 128, color = [255, 140, 40]) {
  return canvasTexture(size, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, `rgba(${color[0]},${color[1]},${color[2]},1)`);
    g.addColorStop(0.35, `rgba(${color[0]},${color[1]},${color[2]},0.45)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  });
}

export function numberTexture(text, fg = '#e8f4ff', bg = 'rgba(8,10,14,0.85)') {
  return canvasTexture(256, (ctx, s) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = fg; ctx.font = `bold ${s * 0.55}px sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, s / 2, s / 2 + s * 0.02);
  });
}

/** Merge helper re-export */
export { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
