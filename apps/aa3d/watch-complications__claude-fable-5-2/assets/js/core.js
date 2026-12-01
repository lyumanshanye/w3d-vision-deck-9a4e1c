// Shared registry, materials and builders for the calibre.
import * as THREE from 'three';
import * as G from './geom.js';
export { THREE, G };
export const TAU = Math.PI * 2, D2R = Math.PI / 180;

// ---------- tooth counts (single source of truth for every ratio) ----------
export const Z = {
  barrel: 96, centerPinion: 12, center: 80, thirdPinion: 10, third: 75, cagePinion: 10,
  fourth: 84, escPinion: 7, esc: 20,
  cannon: 12, minuteWheel: 36, minutePinion: 10, hour: 40,
  hourGear: 24, cal24: 48, gmtInterW: 32, gmtInterP: 24, gmt: 36, gmtStar: 24,
  windPinion: 12, crownWheel: 30, ratchet: 60, slidePinion: 12, set1: 18, set2: 40, set3: 40,
  rotorRing: 180, aw1: 12, aw1p: 8, aw2: 72, aw2p: 8, aw3: 72, aw3p: 8, aw4: 64, aw4p: 10,
  chronoDrivePinion: 10, chronoDrive: 108, coupling: 60, chronoRunner: 108, minInter: 30, minCounter: 30, column: 8, columnRatchet: 16,
  prPinion: 12, prSun: 36, prIdler: 12, prOut: 10, prWheel: 45,
  dateStar: 31, dayStar: 7, monthStar: 12, moon: 59,
};
export const BPH = 28800, BEATS_PER_SEC = BPH / 3600, BARREL_HOURS_PER_REV = Z.barrel / Z.centerPinion, MAX_TURNS = 9;
export const RESERVE_MAX_H = MAX_TURNS * BARREL_HOURS_PER_REV; // 72 h

// ---------- textures ----------
function canvasTex(w, h, draw, opts = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = opts.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
  return t;
}
export const TEX = {};
export function makeTextures() {
  // Cotes de Geneve: soft bands with fine grain
  TEX.stripes = canvasTex(256, 64, (g, w, h) => {
    for (let x = 0; x < w; x++) {
      const f = (x % 64) / 64; const v = 196 + 56 * Math.pow(Math.sin(f * Math.PI), 0.8) - (f < 0.04 ? 34 : 0);
      g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 1, h);
    }
    for (let i = 0; i < 500; i++) { const v = Math.random() < 0.5 ? 255 : 0; g.fillStyle = `rgba(${v},${v},${v},0.03)`; g.fillRect(Math.random() * w, 0, 1, h); }
  }, { repeat: [1 / 9.6, 1 / 9.6] });
  // perlage: overlapping circular graining
  TEX.perlage = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#b9b9b9'; g.fillRect(0, 0, w, h);
    const R = 34;
    for (let j = -1; j < 9; j++) for (let i = -1; i < 9; i++) {
      const x = i * 32 + (j % 2 ? 16 : 0), y = j * 32;
      const gr = g.createRadialGradient(x, y, 2, x, y, R);
      gr.addColorStop(0, '#e9e9e9'); gr.addColorStop(0.55, '#c9c9c9'); gr.addColorStop(0.9, '#f4f4f4'); gr.addColorStop(1, '#8f8f8f');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill();
    }
  }, { repeat: [1 / 5, 1 / 5] });
  // circular grain for wheels (subtle radial sunray)
  TEX.sun = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, w, h); g.translate(w / 2, h / 2);
    for (let i = 0; i < 360; i++) { g.rotate(TAU / 360); const v = 190 + Math.random() * 65; g.strokeStyle = `rgba(${v},${v},${v},0.55)`; g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, 0); g.lineTo(200, 0); g.stroke(); }
  });
}

// ---------- materials ----------
export const M = {};
export function makeMaterials() {
  const S = (o) => new THREE.MeshStandardMaterial(o);
  M.plate = S({ color: 0x7d828c, metalness: 1, roughness: 0.5, map: TEX.perlage });
  M.bridge = S({ color: 0xc4c7ce, metalness: 1, roughness: 0.36, map: TEX.stripes });
  M.rhodium = S({ color: 0xb9bdc5, metalness: 1, roughness: 0.34 });
  M.gold = S({ color: 0xe9b95c, metalness: 1, roughness: 0.3 });
  M.gold2 = S({ color: 0xd9a443, metalness: 1, roughness: 0.38 });
  M.rose = S({ color: 0xeaa889, metalness: 1, roughness: 0.16 });
  M.roseBrushed = S({ color: 0xe2a183, metalness: 1, roughness: 0.36 });
  M.steel = S({ color: 0xb4b9c2, metalness: 1, roughness: 0.26 });
  M.steelB = S({ color: 0x8b919b, metalness: 1, roughness: 0.4 });
  M.dark = S({ color: 0x1a1c20, metalness: 0.6, roughness: 0.5 });
  M.blued = S({ color: 0x2046b8, metalness: 1, roughness: 0.22 });
  M.bluedHand = S({ color: 0x1b3fae, metalness: 1, roughness: 0.2, emissive: 0x040a22 });
  M.spring = S({ color: 0x8fa0c8, metalness: 1, roughness: 0.25 });
  M.hair = S({ color: 0x3f6ae0, metalness: 0.9, roughness: 0.3, emissive: 0x06103a });
  M.mainspring = S({ color: 0x9aa7be, metalness: 1, roughness: 0.3 });
  M.ruby = S({ color: 0xe0164f, metalness: 0.0, roughness: 0.06, emissive: 0x5a0018, emissiveIntensity: 0.9 });
  M.gong = S({ color: 0x7f93c9, metalness: 1, roughness: 0.18 });
  M.rotor = S({ color: 0xf0bf62, metalness: 1, roughness: 0.26, map: TEX.stripes });
  M.dialMetal = S({ color: 0xf2efe6, metalness: 0.25, roughness: 0.55 });
  M.lume = S({ color: 0xf4f1e6, metalness: 0, roughness: 0.6 });
  M.red = S({ color: 0xc62020, metalness: 0.3, roughness: 0.4 });
  M.crystal = S({ color: 0xffffff, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.1, depthWrite: false, envMapIntensity: 1.6 });
  for (const k in M) { M[k].name = k; M[k].userData.key = k; }
}

// ---------- registry ----------
export const parts = [];          // every selectable part
export const byId = {};
export const spinners = [];       // {obj, w, ph, src}
export const root = new THREE.Group(); root.name = 'watch';
export const LAYER_D = 7.0, LAYER_K = 1.9;

export function mesh(geo, mat, x = 0, y = 0, z = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (rz) m.rotation.z = rz; return m;
}
export function grp(...ch) { const g = new THREE.Group(); for (const c of ch) if (c) g.add(c); return g; }

// register a part.  o: {pos:[x,y,z], L, lp, parent, exv:[x,y,z], data:{}, anchor:[x,y,z]}
export function P(id, name, groups, desc, obj, o = {}) {
  const pos = o.pos || [0, 0, 0];
  obj.position.set(pos[0], pos[1], pos[2]);
  const part = {
    id, name, groups: Array.isArray(groups) ? groups : [groups], desc, obj,
    base: new THREE.Vector3(pos[0], pos[1], pos[2]),
    L: o.L ?? 0, lp: o.lp ?? 2, data: o.data || {}, anchor: o.anchor ? new THREE.Vector3(...o.anchor) : new THREE.Vector3(),
    ex: new THREE.Vector3(), off: new THREE.Vector3(), side: o.side ?? (pos[2] >= 0 ? 'dial' : 'movement'), exv: o.exv || null, zref: o.zref ?? pos[2],
  };
  part.ex.set(0, 0, part.L * LAYER_D + part.zref * LAYER_K);
  if (o.exv) part.ex.set(o.exv[0], o.exv[1], o.exv[2]);
  obj.name = id;
  obj.traverse(c => { if (c.isMesh) { c.userData.part = part; c.userData.baseMat = c.material; } });
  (o.parent || root).add(obj);
  parts.push(part); byId[id] = part;
  return part;
}
// continuous rotation about z: angle = ph + w * t(src)
export function spin(obj, w, ph = 0, src = 'train') { const s = { obj, w, ph, src }; spinners.push(s); return s; }
// phase needed by a driven gear (z2 at c2) meshing with driver (z1 at c1, phase ph1)
export function meshPh(c1, ph1, z1, c2, z2) {
  const al = Math.atan2(c2[1] - c1[1], c2[0] - c1[0]);
  return al + Math.PI - Math.PI / z2 + (z1 / z2) * (al - ph1);
}

// ---------- common builders ----------
const geoCache = {};
export function screw(r = 0.42, h = 0.22, mat) {
  const k = `s${r}_${h}`;
  if (!geoCache[k]) geoCache[k] = G.screwGeos(r, h);
  const g = grp(mesh(geoCache[k].head, mat || M.blued), mesh(geoCache[k].slot, M.dark, 0, 0, 0));
  g.children[1].position.z = 0; g.children[1].scale.z = 2.3;
  g.rotation.z = Math.random() * 3;
  return g;
}
export function jewel(r = 0.36, h = 0.3, chaton = false) {
  const k = `j${r}_${h}`;
  if (!geoCache[k]) geoCache[k] = G.jewelGeo(r, h);
  const g = grp(mesh(geoCache[k], M.ruby));
  if (chaton) { const ck = `c${r}`; if (!geoCache[ck]) geoCache[ck] = G.ringGeo(r * 0.98, r * 1.5, h * 0.9, { seg: 6 }); g.add(mesh(geoCache[ck], M.gold)); }
  return g;
}
// wheel with optional pinion + arbor; returns group with refs
export function wheel(o) {
  const g = new THREE.Group();
  if (o.z) {
    const w = mesh(G.gearGeo(o.z, o.r, o.th ?? 0.2, { style: o.style || 'wheel', spokes: o.spokes ?? 0, hubR: o.hubR, rimW: o.rimW, spokeW: o.spokeW, bore: o.bore, dir: o.dir }), o.mat || M.gold, 0, 0, o.wz ?? 0);
    g.add(w); g.userData.wheel = w;
  }
  if (o.pin) {
    const p = mesh(G.gearGeo(o.pin.z, o.pin.r, o.pin.th ?? 0.5, { style: 'pinion' }), o.pin.mat || M.steel, 0, 0, o.pin.dz ?? 0);
    g.add(p); g.userData.pinion = p;
  }
  if (o.arbor) { const a = mesh(G.cylGeo(o.arbor.r ?? 0.14, o.arbor.z1 - o.arbor.z0, 10), M.steel, 0, 0, (o.arbor.z0 + o.arbor.z1) / 2); g.add(a); }
  if (o.hub) { g.add(mesh(G.cylGeo(o.hub.r, o.hub.th ?? 0.3, 14), o.hub.mat || M.steel, 0, 0, o.hub.dz ?? 0)); }
  return g;
}
export function hand(len, w, o = {}) {
  // leaf / baton hand pointing +y from origin, with counterweight tail
  const tail = o.tail ?? len * 0.22, hr = o.hub ?? w * 1.6;
  const pts = [];
  const style = o.style || 'leaf';
  if (style === 'leaf') {
    pts.push([-w * 0.3, 0], [-w, len * 0.45], [-w * 0.55, len * 0.8], [0, len], [w * 0.55, len * 0.8], [w, len * 0.45], [w * 0.3, 0], [w * 0.35, -tail], [-w * 0.35, -tail]);
  } else if (style === 'needle') {
    pts.push([-w * 0.5, 0], [-w * 0.12, len], [w * 0.12, len], [w * 0.5, 0], [w * 0.7, -tail], [-w * 0.7, -tail]);
  } else if (style === 'arrow') {
    pts.push([-w * 0.3, 0], [-w * 0.3, len * 0.78], [-w * 1.5, len * 0.78], [0, len], [w * 1.5, len * 0.78], [w * 0.3, len * 0.78], [w * 0.3, 0], [w * 0.3, -tail], [-w * 0.3, -tail]);
  }
  const g = grp(mesh(G.polyGeo(pts, o.th ?? 0.12), o.mat || M.bluedHand), mesh(G.cylGeo(hr, (o.th ?? 0.12) + 0.1, 16), o.hubMat || o.mat || M.bluedHand));
  return g;
}
