// Tyrannosaurus rex: articulated skeleton built from procedural bone geometry.
// Units: metres. Local frames: +X forward, +Y up, +Z left. Limb bones run along -Y.
import * as THREE from 'three';
import { V3, tube, plate, shaft, vertebra, rib, claw, tooth, merge, tint, xform, lathe, lerp, clamp, smooth } from './bonelib.js';

export const REX_DIM = {
  femur: 1.28, tibia: 1.16, meta: 0.74,
  hipZ: 0.44, hipHeight: 3.02,
};

const COL = { bone: 0xd3c5a6, bone2: 0xbda98a, dark: 0xa8977a, tooth: 0xe6dfc8, spine: 0xc9bb9c };

function mirror(fn) { for (const s of [1, -1]) fn(s); }
const mir = mirror;

/* ============================ SKULL ============================ */
export function buildSkull() {
  // skull-local: origin = occipital condyle, +X to snout tip (~1.55 m), +Y up, +Z left
  const U = [], L = [];
  const B = COL.bone, B2 = COL.bone2, T = COL.tooth;

  /* braincase + occiput */
  const bc = new THREE.SphereGeometry(1, 10, 8); bc.scale(0.22, 0.18, 0.17);
  xform(bc, { pos: [0.12, 0.06, 0] }); U.push(tint(bc, B, 0.05, 11));
  const occ = plate([[-0.06, -0.16], [0.12, -0.18], [0.18, 0.1], [0.08, 0.3], [-0.08, 0.2]], [], 0.16, 0.03);
  occ.rotateY(Math.PI / 2); xform(occ, { pos: [-0.02, 0.04, 0], rot: [0, 0, -0.35] }); U.push(tint(occ, B2, 0.06, 12));
  const crest = plate([[-0.06, 0.2], [0.3, 0.24], [0.24, 0.38], [0.06, 0.42], [-0.1, 0.32]], [], 0.045, 0.02);
  crest.rotateY(Math.PI / 2); xform(crest, { pos: [0.06, 0.0, 0] }); U.push(tint(crest, B2, 0.06, 13));
  U.push(tint(shaft(V3(0.1, -0.06, 0), V3(0.44, -0.26, 0), 0.085, 0.065, { knob: 1.2 }), B, 0.05, 14));
  mir(s => U.push(tint(shaft(V3(0.34, 0.06, s * 0.07), V3(0.5, 0.14, s * 0.1), 0.045, 0.04), B2, 0.05, 15 + s)));

  /* skull roof */
  const roofL = plate([[0.05, 0.02], [0.4, 0.03], [0.6, 0.12], [0.8, 0.15], [0.82, 0.04], [0.6, -0.02], [0.3, -0.02]], [], 0.05, 0.02);
  roofL.rotateX(-Math.PI / 2); xform(roofL, { pos: [0, 0.26, 0] }); U.push(tint(roofL, B, 0.05, 16));
  const roofR = roofL.clone(); roofR.scale(1, 1, -1); U.push(tint(roofR, B, 0.05, 17));

  mir(s => {
    /* postorbital / jugal column framing the orbit */
    U.push(tint(tube({ pts: [V3(0.52, 0.24, s * 0.13), V3(0.46, 0.11, s * 0.17), V3(0.5, -0.03, s * 0.18), V3(0.66, -0.14, s * 0.19), V3(0.9, -0.16, s * 0.18), V3(1.02, -0.11, s * 0.16)], rad: t => 0.034 + 0.012 * Math.sin(t * 4), radial: 7, seed: 20, flat: () => 0.8 }), B, 0.06, 20 + s));
    /* lacrimal bar + brow horn */
    U.push(tint(tube({ pts: [V3(0.64, 0.25, s * 0.12), V3(0.68, 0.13, s * 0.17), V3(0.74, 0.02, s * 0.18)], rad: 0.045, radial: 8, seed: 22 }), B, 0.06, 22 + s));
    const horn = new THREE.SphereGeometry(0.07, 10, 8); horn.scale(1.6, 0.6, 1.0);
    xform(horn, { pos: [0.7, 0.26, s * 0.14], rot: [0, 0, -0.25] }); U.push(tint(horn, B2, 0.07, 24 + s));
    /* nasals */
    U.push(tint(tube({ pts: [V3(0.76, 0.21, s * 0.06), V3(1.0, 0.23, s * 0.07), V3(1.26, 0.2, s * 0.06), V3(1.46, 0.13, s * 0.05)], rad: t => lerp(0.055, 0.036, t), radial: 8, seed: 26, lump: 0.08 }), B, 0.05, 26 + s));
    /* maxilla with antorbital fenestra */
    const out = [[0.74, -0.26], [1.5, -0.2], [1.52, -0.02], [1.34, 0.06], [1.02, 0.1], [0.84, 0.08], [0.72, -0.06]];
    const hole = [[0.92, -0.12], [1.32, -0.08], [1.18, 0.05], [0.96, 0.0]];
    const hole2 = [[0.79, -0.1], [0.87, -0.08], [0.85, -0.01], [0.78, -0.03]];
    const g = plate(out, [hole, hole2], 0.05, 0.018);
    xform(g, { pos: [0, 0, s * 0.15], rot: [s * 0.15, 0, 0] });
    U.push(tint(g, B, 0.05, 28 + s));
    /* premaxilla */
    const pm = plate([[1.44, -0.18], [1.56, -0.12], [1.57, 0.04], [1.48, 0.1], [1.42, 0.0]], [[1.47, -0.02], [1.52, 0.0], [1.49, 0.06]], 0.05, 0.015);
    xform(pm, { pos: [0, 0, s * 0.07], rot: [s * 0.25, 0, 0] });
    U.push(tint(pm, B, 0.05, 30 + s));
    /* quadrate + quadratojugal */
    U.push(tint(tube({ pts: [V3(0.32, -0.27, s * 0.2), V3(0.54, -0.25, s * 0.21), V3(0.72, -0.21, s * 0.19)], rad: 0.03, radial: 7, seed: 34 }), B2, 0.06, 34 + s));
    U.push(tint(tube({ pts: [V3(0.16, 0.0, s * 0.15), V3(0.22, -0.2, s * 0.19), V3(0.26, -0.4, s * 0.185)], rad: t => lerp(0.05, 0.042, t), radial: 8, seed: 36, flat: () => 0.75 }), B2, 0.06, 36 + s));
    /* palate */
    U.push(tint(tube({ pts: [V3(0.42, -0.24, s * 0.09), V3(0.82, -0.22, s * 0.1), V3(1.18, -0.18, s * 0.08)], rad: 0.032, radial: 7, seed: 38 }), B2, 0.06, 38 + s));
    U.push(tint(tube({ pts: [V3(0.64, -0.2, s * 0.1), V3(0.8, -0.12, s * 0.17)], rad: 0.026, radial: 6, seed: 40 }), B2, 0.06, 40 + s));
    /* teeth: 4 premaxillary + 12 maxillary */
    for (let i = 0; i < 4; i++) {
      const x = 1.46 + i * 0.026, z = s * (0.05 + i * 0.006);
      const tg = tooth(0.14 + 0.02 * (i === 1 ? 1 : 0), 0.028, 60 + i, 0.3);
      xform(tg, { pos: [x, -0.16, z], rot: [s * 0.12, 0, -0.35] });
      U.push(tint(tg, T, 0.03, 60 + i));
    }
    for (let i = 0; i < 12; i++) {
      const t = i / 11, x = lerp(1.42, 0.82, t), z = s * lerp(0.1, 0.155, Math.sin(t * 2.2));
      const len = (0.24 - 0.09 * Math.abs(t - 0.3)) * (1 + 0.08 * Math.sin(i * 7));
      const tg = tooth(len, 0.036 * (1 - 0.25 * t), 70 + i, 0.28);
      xform(tg, { pos: [x, -0.21 - 0.01 * Math.sin(t * 3), z], rot: [s * 0.1, 0, 0.06 * Math.sin(t * 6)] });
      U.push(tint(tg, T, 0.03, 70 + i));
    }
  });

  /* ================= lower jaw ================= */
  const J = V3(0.26, -0.42, 0);
  mir(s => {
    const out = [[0.26, -0.12], [0.72, -0.17], [1.22, -0.15], [1.5, -0.08], [1.52, 0.0], [1.15, 0.03], [0.66, 0.02], [0.3, 0.05]];
    const hole = [[0.52, -0.08], [0.8, -0.09], [0.78, -0.01], [0.54, -0.01]];
    const g = plate(out, [hole], 0.045, 0.015);
    xform(g, { pos: [0, -0.14, s * 0.125], rot: [s * 0.2, 0, 0] });
    L.push(tint(g, B, 0.05, 90 + s));
    L.push(tint(tube({ pts: [V3(0.72, -0.26, s * 0.15), V3(0.46, -0.3, s * 0.16), V3(0.26, -0.36, s * 0.15)], rad: 0.042, radial: 8, seed: 92 }), B, 0.06, 92 + s));
    L.push(tint(tube({ pts: [V3(0.7, -0.38, s * 0.12), V3(0.42, -0.4, s * 0.13), V3(0.24, -0.4, s * 0.12)], rad: 0.032, radial: 7, seed: 94 }), B2, 0.06, 94 + s));
    L.push(tint(tube({ pts: [V3(0.56, -0.28, s * 0.08), V3(0.9, -0.26, s * 0.09), V3(1.16, -0.22, s * 0.08)], rad: 0.028, radial: 6, seed: 96, flat: () => 0.6 }), B2, 0.06, 96 + s));
    L.push(tint(tube({ pts: [V3(0.56, -0.14, s * 0.11), V3(0.48, -0.22, s * 0.13)], rad: 0.03, radial: 6, seed: 98 }), B2, 0.06, 98 + s));
    // retroarticular process
    L.push(tint(tube({ pts: [V3(0.26, -0.38, s * 0.13), V3(0.14, -0.34, s * 0.12)], rad: 0.035, radial: 6, seed: 99 }), B2, 0.06, 99 + s));
    for (let i = 0; i < 14; i++) {
      const t = i / 13, x = lerp(1.44, 0.36, t), z = s * lerp(0.09, 0.13, Math.sin(t * 2.4));
      const len = 0.17 * (1 - 0.3 * t) * (1 + 0.08 * Math.sin(i * 5));
      const tg = tooth(len, 0.028 * (1 - 0.2 * t), 100 + i, 0.25);
      xform(tg, { pos: [x, -0.13, z], rot: [s * -0.08, 0, Math.PI + 0.05] });
      L.push(tint(tg, T, 0.03, 100 + i));
    }
  });
  const sym = new THREE.SphereGeometry(0.07, 10, 8); sym.scale(1.2, 0.8, 0.9);
  xform(sym, { pos: [1.5, -0.26, 0] }); L.push(tint(sym, B, 0.05, 120));

  const SC = new THREE.Vector3(1.05, 1.12, 1.0);
  for (const g of U) g.scale(SC.x, SC.y, SC.z);
  for (const g of L) { g.scale(SC.x, SC.y, SC.z); g.translate(-J.x * SC.x, -J.y * SC.y, -J.z * SC.z); }
  return { upper: merge(U), lower: merge(L), jawJoint: new THREE.Vector3(J.x * SC.x, J.y * SC.y, J.z * SC.z) };
}

/* ============================ BODY ============================ */
export function buildTRex() {
  const root = new THREE.Object3D(); root.name = 'rex_root';
  const J = {}; // joints
  const add = (name, parent, x, y, z) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); parent.add(o); J[name] = o; return o; };
  const meshes = []; // {joint, geo}
  const put = (joint, geo) => meshes.push({ joint, geo });

  const pelvis = add('pelvis', root, 0, 0, 0);

  /* ---- spine chain offsets (sacrum -> dorsals -> cervicals) ---- */
  const dorsalOff = [
    [0.16, 0.02], [0.17, 0.03], [0.17, 0.04], [0.17, 0.05], [0.16, 0.05],
    [0.16, 0.05], [0.15, 0.04], [0.15, 0.04], [0.14, 0.03], [0.14, 0.03]
  ];
  const neckOff = [
    [0.14, 0.05], [0.14, 0.06], [0.14, 0.08], [0.13, 0.09], [0.13, 0.1],
    [0.12, 0.1], [0.12, 0.09], [0.11, 0.08], [0.1, 0.07]
  ];
  // sacrum (fused block) attached to pelvis
  {
    const geos = [];
    for (let i = 0; i < 5; i++) {
      const v = vertebra({ centrum: 0.15, cr: 0.1, spineH: 0.16, spineT: 0.05, transW: 0.24, transDrop: -0.02, seed: 200 + i, color: COL.spine });
      xform(v, { pos: [-0.42 + i * 0.15, 0.02 + i * 0.005, 0] });
      geos.push(v);
    }
    // ilium blades
    for (const s of [1, -1]) {
      const out = [[-0.78, -0.06], [-0.5, 0.16], [0.0, 0.24], [0.5, 0.2], [0.76, 0.04], [0.6, -0.14], [0.1, -0.2], [-0.4, -0.18], [-0.72, -0.16]];
      const g = plate(out, [], 0.06, 0.025);
      g.rotateY(Math.PI / 2);           // into sagittal plane
      g.rotateX(0);
      // flare outward: rotate about X a little then offset
      const gg = g.clone();
      xform(gg, { pos: [0, 0.1, s * 0.3], rot: [s * -0.28, 0, 0] });
      geos.push(tint(gg, COL.bone2, 0.06, 210 + s));
      // ischium
      geos.push(tint(shaft(V3(-0.3, -0.12, s * 0.24), V3(-0.82, -0.72, s * 0.2), 0.075, 0.05, { knob: 1.25, bend: 0.06, side: V3(-0.4, -1, 0) }), COL.bone2, 0.06, 212 + s));
      // pubis (opisthopubic with boot)
      const pub = tube({ pts: [V3(0.16, -0.14, s * 0.2), V3(0.2, -0.6, s * 0.18), V3(0.12, -1.0, s * 0.16), V3(-0.16, -1.08, s * 0.15)], rad: t => lerp(0.06, 0.045, t) * (1 + 1.1 * Math.exp(-Math.pow((t - 1) / 0.16, 2))), radial: 8, seed: 214 });
      geos.push(tint(pub, COL.bone2, 0.06, 214 + s));
    }
    put(pelvis, merge(geos));
  }

  /* ---- dorsals + ribs ---- */
  let parent = pelvis;
  const ribLen = [0.9, 1.15, 1.35, 1.48, 1.52, 1.5, 1.42, 1.28, 1.08, 0.85];
  for (let i = 0; i < 10; i++) {
    const [dx, dy] = dorsalOff[i];
    const j = add('dorsal' + i, parent, dx, dy, 0);
    const geos = [vertebra({
      centrum: 0.17, cr: 0.12, spineH: lerp(0.46, 0.28, i / 9), spineT: 0.055, spineBack: 0.2,
      transW: 0.3, transDrop: 0.07, zygo: true, ribFacet: true, seed: 230 + i, color: COL.spine
    })];
    // rib pair
    const L = ribLen[i];
    for (const s of [1, -1]) {
      const r = rib(L, 0.62 * (0.55 + 0.45 * Math.sin((i / 9) * Math.PI + 0.3)), 0.34, 240 + i * 2 + s, 0.05);
      xform(r, { pos: [0.02, -0.06, s * 0.26], rot: [s * 0.16, 0, 0] });
      geos.push(tint(r, COL.bone2, 0.07, 240 + i * 2 + s));
    }
    put(j, merge(geos));
    parent = j;
  }
  // sternal plate + gastralia on last dorsal (belly region)
  {
    const geos = [];
    const st = plate([[0, 0], [0.3, 0.02], [0.34, 0.16], [0.06, 0.22], [-0.04, 0.1]], [], 0.16, 0.02);
    st.rotateX(-Math.PI / 2); xform(st, { pos: [-0.5, -1.5, 0] });
    geos.push(tint(st, COL.bone2, 0.06, 260));
    for (let i = 0; i < 9; i++) {
      const y = -1.16 + i * -0.075, x = -0.55 + i * 0.055;
      for (const s of [1, -1]) {
        const g = tube({ pts: [V3(x, y, 0), V3(x + 0.06, y - 0.02, s * 0.28), V3(x + 0.02, y + 0.01, s * 0.5)], rad: 0.018, radial: 6, seed: 262 + i, flat: () => 0.6 });
        geos.push(tint(g, COL.bone2, 0.08, 262 + i * 2 + s));
      }
    }
    put(J.dorsal6, merge(geos));
  }

  /* ---- neck + head ---- */
  for (let i = 0; i < 9; i++) {
    const [dx, dy] = neckOff[i];
    const j = add('cerv' + i, parent, dx * 0.95, dy, 0);
    const cr = lerp(0.115, 0.085, i / 8);
    const geos = [vertebra({
      centrum: 0.145, cr, spineH: 0.09, spineT: 0.045, spineBack: 0.13,
      transW: 0.2, transDrop: -0.03, seed: 280 + i, color: COL.spine
    })];
    for (const s2 of [1, -1]) {
      const crib = tube({ pts: [V3(0.02, -0.02, s2 * cr * 1.6), V3(-0.1, -0.14, s2 * cr * 1.5), V3(-0.24, -0.2, s2 * cr * 1.1)], rad: t => lerp(0.028, 0.014, t), radial: 6, seed: 290 + i });
      geos.push(tint(crib, COL.bone2, 0.07, 290 + i * 2 + s2));
    }
    put(j, merge(geos));
    parent = j;
  }
  const head = add('head', parent, 0.11, 0.05, 0);
  const skull = buildSkull();
  put(head, skull.upper);
  const jaw = add('jaw', head, skull.jawJoint.x, skull.jawJoint.y, skull.jawJoint.z);
  put(jaw, skull.lower);

  /* ---- tail ---- */
  parent = pelvis;
  const NT = 34;
  for (let i = 0; i < NT; i++) {
    const t = i / (NT - 1);
    const dx = -lerp(0.195, 0.125, t) * (1 - 0.2 * t);
    const dy = -0.05 * (1 - smooth(0.35, 0.85, t)) + 0.028 * smooth(0.5, 1, t);
    const j = add('caud' + i, parent, dx, dy, 0);
    const cr = lerp(0.115, 0.026, Math.pow(t, 0.75));
    const g = vertebra({
      centrum: lerp(0.18, 0.09, t), cr, spineH: lerp(0.5, 0.03, Math.pow(t, 0.8)), spineT: lerp(0.055, 0.015, t),
      spineBack: lerp(0.24, 0.03, t), transW: lerp(0.22, 0.03, t), transDrop: 0.02,
      chevD: lerp(0.36, 0.02, Math.pow(t, 0.7)), zygo: t < 0.85, seed: 320 + i, color: COL.spine, ball: t > 0.05
    });
    put(j, g);
    parent = j;
  }

  /* ---- shoulder girdle + arms ---- */
  for (const s of [1, -1]) {
    const scap = add('scap' + (s > 0 ? 'L' : 'R'), J.dorsal1, -0.12, -0.42, s * 0.68);
    const geos = [];
    const blade = plate([[-0.5, -0.1], [0.3, -0.14], [0.55, -0.02], [0.5, 0.1], [-0.2, 0.14], [-0.52, 0.06]], [], 0.05, 0.02);
    xform(blade, { rot: [Math.PI / 2 * s * 0.94, 0, -0.5] });
    geos.push(tint(blade, COL.bone2, 0.06, 360 + s));
    const cor = plate([[-0.14, -0.12], [0.12, -0.14], [0.18, 0.06], [0.0, 0.16], [-0.14, 0.08]], [], 0.05, 0.02);
    xform(cor, { pos: [0.5, -0.12, 0], rot: [Math.PI / 2 * s * 0.9, 0, -0.4] });
    geos.push(tint(cor, COL.bone2, 0.06, 362 + s));
    put(scap, merge(geos));
    const hum = add('humerus' + (s > 0 ? 'L' : 'R'), scap, 0.52, -0.2, s * 0.06);
    put(hum, tint(shaft(V3(0, 0, 0), V3(0.06, -0.4, s * 0.05), 0.06, 0.05, { knob: 1.4, bend: 0.03, side: V3(1, 0, s) }), COL.bone, 0.05, 364 + s));
    const fore = add('forearm' + (s > 0 ? 'L' : 'R'), hum, 0.06, -0.4, s * 0.05);
    {
      const geos = [
        tint(shaft(V3(0, 0, 0), V3(0.02, -0.32, 0), 0.042, 0.035, { knob: 1.3 }), COL.bone, 0.05, 366),
        tint(shaft(V3(0, -0.02, s * 0.03), V3(0.02, -0.3, s * 0.02), 0.028, 0.024, { knob: 1.2 }), COL.bone2, 0.05, 368)
      ];
      put(fore, merge(geos));
    }
    const manus = add('manus' + (s > 0 ? 'L' : 'R'), fore, 0.02, -0.32, 0);
    {
      const geos = [];
      for (let d = 0; d < 2; d++) {
        const zz = s * (0.03 + d * 0.05);
        geos.push(tint(shaft(V3(0, 0, zz * 0.4), V3(0.05, -0.14, zz), 0.03, 0.024, { knob: 1.3 }), COL.bone, 0.05, 370 + d));
        let px = 0.05, py = -0.14, pz = zz;
        for (let ph = 0; ph < 3 - d; ph++) {
          const nl = 0.1 - ph * 0.02;
          geos.push(tint(shaft(V3(px, py, pz), V3(px + 0.04, py - nl, pz + s * 0.01), 0.024 - ph * 0.004, 0.02 - ph * 0.004, { knob: 1.35 }), COL.bone, 0.05, 374 + d * 4 + ph));
          px += 0.04; py -= nl; pz += s * 0.01;
        }
        const cl = claw(0.14, 0.028, 0.09, 380 + d);
        xform(cl, { pos: [px, py, pz], rot: [0, 0, -1.2] });
        geos.push(tint(cl, COL.tooth, 0.04, 380 + d));
      }
      put(manus, merge(geos));
    }
  }

  /* ---- hind limbs ---- */
  const D = REX_DIM;
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R';
    const hip = add('hip' + S, pelvis, -0.02, -0.06, s * D.hipZ);
    put(hip, tint(shaft(V3(0, 0, 0), V3(0.1, -D.femur, s * 0.03), 0.135, 0.11, { knob: 1.3, bend: 0.05, side: V3(0.5, 0, s * 0.6) }), COL.bone, 0.05, 400 + s));
    const knee = add('knee' + S, hip, 0.1, -D.femur, s * 0.03);
    {
      const geos = [
        tint(shaft(V3(0, 0, 0), V3(-0.06, -D.tibia, 0), 0.11, 0.08, { knob: 1.35, bend: -0.04, side: V3(-1, 0, 0) }), COL.bone, 0.05, 402),
        tint(shaft(V3(-0.02, -0.06, -s * 0.07), V3(-0.05, -D.tibia * 0.92, -s * 0.05), 0.035, 0.028, { knob: 1.2 }), COL.bone2, 0.05, 404),
        tint(new THREE.SphereGeometry(0.075, 10, 8), COL.bone2, 0.05, 406) // cnemial crest blob
      ];
      xform(geos[2], { pos: [0.02, -0.08, s * 0.02], scale: [1, 1.6, 0.8] });
      put(knee, merge(geos));
    }
    const ankle = add('ankle' + S, knee, -0.06, -D.tibia, 0);
    {
      // metatarsus: III central, II & IV flanking (arctometatarsalian)
      const geos = [];
      for (let m = -1; m <= 1; m++) {
        geos.push(tint(shaft(V3(0, 0, m * 0.06), V3(0.02, -D.meta, m * 0.065), 0.052, 0.044, { knob: 1.25, bend: 0.02, side: V3(1, 0, 0) }), m === 0 ? COL.bone : COL.bone2, 0.05, 410 + m));
      }
      put(ankle, merge(geos));
    }
    const toes = add('toes' + S, ankle, 0.02, -D.meta, 0);
    {
      const geos = [];
      const digits = [
        { z: -s * 0.13, len: [0.16, 0.13, 0.11], splay: -0.42 },
        { z: 0.0, len: [0.18, 0.15, 0.12, 0.1], splay: 0.0 },
        { z: s * 0.13, len: [0.15, 0.12, 0.1], splay: 0.42 }
      ];
      let di = 0;
      for (const d of digits) {
        let px = 0, py = 0, pz = d.z;
        for (let ph = 0; ph < d.len.length; ph++) {
          const L = d.len[ph];
          const nx = px + L * 0.82, ny = py - L * 0.35, nz = pz + Math.sin(d.splay) * L * 0.7;
          geos.push(tint(shaft(V3(px, py, pz), V3(nx, ny, nz), 0.05 - ph * 0.007, 0.042 - ph * 0.007, { knob: 1.4 }), COL.bone, 0.05, 420 + di * 6 + ph));
          px = nx; py = ny; pz = nz;
        }
        const cl = claw(0.24, 0.052, 0.15, 430 + di);
        xform(cl, { pos: [px, py, pz], rot: [0, -d.splay, -1.9] });
        geos.push(tint(cl, COL.tooth, 0.04, 430 + di));
        di++;
      }
      // dew claw (digit I)
      const dc = claw(0.09, 0.026, 0.06, 440);
      xform(dc, { pos: [0.02, -0.16, -s * 0.07], rot: [0, 0, -2.4] });
      geos.push(tint(dc, COL.tooth, 0.04, 440));
      put(toes, merge(geos));
    }
  }

  return { root, joints: J, meshes, dim: D };
}
