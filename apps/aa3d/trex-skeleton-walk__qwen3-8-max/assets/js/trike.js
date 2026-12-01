// Triceratops horridus skeleton (prey) + behaviour controller.
import * as THREE from 'three';
import { V3, tube, plate, shaft, vertebra, rib, claw, merge, tint, xform, lerp, clamp, smooth, bump } from './bonelib.js';
import { aim, ikKnee, cycle, sstep } from './gait.js';

const C = { bone: 0xcabb9c, bone2: 0xb3a184, horn: 0xe2dac2, spine: 0xc0b294 };
const V = THREE.Vector3, UP = new V(0, 1, 0);
const mir = fn => { for (const s of [1, -1]) fn(s); };

export function buildTrike() {
  const root = new THREE.Object3D(); root.name = 'trike_root';
  const J = {}; const meshes = [];
  const add = (n, p, x, y, z) => { const o = new THREE.Object3D(); o.name = n; o.position.set(x, y, z); p.add(o); J[n] = o; return o; };
  const put = (j, g) => meshes.push({ joint: j, geo: g });
  const pelvis = add('pelvis', root, 0, 0, 0);

  /* pelvis + sacrum */
  {
    const g = [];
    for (let i = 0; i < 4; i++) {
      const v = vertebra({ centrum: 0.16, cr: 0.1, spineH: 0.2, spineT: 0.05, transW: 0.26, transDrop: -0.03, seed: 500 + i, color: C.spine });
      xform(v, { pos: [-0.3 + i * 0.17, 0.02, 0] }); g.push(v);
    }
    mir(s => {
      const out = [[-0.72, -0.05], [-0.4, 0.18], [0.1, 0.26], [0.62, 0.18], [0.8, 0.0], [0.55, -0.16], [0.0, -0.22], [-0.5, -0.18]];
      const il = plate(out, [], 0.06, 0.025); il.rotateY(Math.PI / 2);
      const il2 = il.clone(); xform(il2, { pos: [0, 0.06, s * 0.32], rot: [-s * 0.3, 0, 0] });
      g.push(tint(il2, C.bone2, 0.06, 510 + s));
      g.push(tint(shaft(V3(-0.3, -0.12, s * 0.24), V3(-0.72, -0.62, s * 0.18), 0.07, 0.045, { bend: 0.05, side: V3(-1, 0, 0) }), C.bone2, 0.06, 512 + s));
      g.push(tint(shaft(V3(0.2, -0.12, s * 0.2), V3(0.3, -0.66, s * 0.14), 0.05, 0.035, { bend: 0.04, side: V3(1, 0, 0) }), C.bone2, 0.06, 514 + s));
    });
    put(pelvis, merge(g));
  }
  /* dorsals with tall shoulder spines + ribs */
  let parent = pelvis;
  const ribLen = [1.0, 1.25, 1.45, 1.55, 1.55, 1.45, 1.3, 1.1, 0.85, 0.6];
  for (let i = 0; i < 10; i++) {
    const j = add('dorsal' + i, parent, 0.17, lerp(0.03, 0.06, Math.sin(i / 9 * 2)), 0);
    const g = [vertebra({
      centrum: 0.17, cr: 0.11, spineH: lerp(0.3, 0.62, Math.pow(1 - i / 9, 1.4)) + (i < 3 ? 0.1 : 0), spineT: 0.05, spineBack: 0.22,
      transW: 0.3, transDrop: 0.05, ribFacet: true, seed: 530 + i, color: C.spine
    })];
    const L = ribLen[i];
    mir(s => {
      const r = rib(L, 0.75, 0.3, 540 + i * 2 + s, 0.05);
      xform(r, { pos: [0.02, -0.05, s * 0.28], rot: [s * 0.34, 0, 0] });
      g.push(tint(r, C.bone2, 0.07, 540 + i * 2 + s));
    });
    put(j, merge(g)); parent = j;
  }
  /* neck: curves down & forward */
  const neckOff = [[0.14, 0.02], [0.14, -0.01], [0.14, -0.05], [0.14, -0.09], [0.13, -0.12], [0.13, -0.14], [0.12, -0.15], [0.12, -0.15], [0.11, -0.14]];
  for (let i = 0; i < 9; i++) {
    const j = add('cerv' + i, parent, neckOff[i][0], neckOff[i][1], 0);
    put(j, vertebra({ centrum: 0.14, cr: lerp(0.1, 0.08, i / 8), spineH: 0.12, spineT: 0.04, transW: 0.18, transDrop: -0.02, seed: 560 + i, color: C.spine }));
    parent = j;
  }
  /* skull */
  const head = add('head', parent, 0.1, -0.1, 0);
  const skull = buildTrikeSkull();
  put(head, skull.upper);
  const jaw = add('jaw', head, skull.jawJoint.x, skull.jawJoint.y, skull.jawJoint.z);
  put(jaw, skull.lower);
  /* tail: short, deep-based */
  parent = pelvis;
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const j = add('caud' + i, parent, -lerp(0.17, 0.1, t), -lerp(0.03, 0.01, t));
    put(j, vertebra({
      centrum: lerp(0.16, 0.06, t), cr: lerp(0.1, 0.02, Math.pow(t, 0.8)), spineH: lerp(0.3, 0.02, t), spineT: 0.04,
      transW: lerp(0.18, 0.02, t), chevD: lerp(0.26, 0.02, t), zygo: t < 0.8, seed: 580 + i, color: C.spine
    }));
    parent = j;
  }
  /* forelimbs (columnar, semi-sprawling) */
  mir(s => {
    const S = s > 0 ? 'L' : 'R';
    const scap = add('scap' + S, J.dorsal1, -0.05, -0.3, s * 0.72);
    const bl = plate([[-0.45, -0.1], [0.3, -0.16], [0.55, -0.04], [0.45, 0.12], [-0.2, 0.16], [-0.5, 0.06]], [], 0.05, 0.02);
    xform(bl, { rot: [s * 1.35, 0, -0.45] });
    put(scap, tint(bl, C.bone2, 0.06, 600 + s));
    const hum = add('humerus' + S, scap, 0.45, -0.35, s * 0.1);
    put(hum, tint(shaft(V3(0, 0, 0), V3(-0.05, -0.55, s * 0.06), 0.09, 0.075, { knob: 1.4, bend: 0.04, side: V3(-1, 0, s) }), C.bone, 0.05, 602 + s));
    const elb = add('elbow' + S, hum, -0.05, -0.55, s * 0.06);
    put(elb, merge([
      tint(shaft(V3(0, 0, 0), V3(0.06, -0.45, 0), 0.06, 0.05, { knob: 1.3 }), C.bone, 0.05, 604),
      tint(shaft(V3(-0.03, -0.02, -s * 0.05), V3(0.04, -0.42, -s * 0.03), 0.035, 0.03), C.bone2, 0.05, 606)
    ]));
    const wr = add('wrist' + S, elb, 0.06, -0.45, 0);
    {
      const g = [];
      for (let d = 0; d < 3; d++) {
        const zz = (d - 1) * 0.09;
        g.push(tint(shaft(V3(0, -0.02, zz), V3(0.02, -0.24, zz * 1.2), 0.04, 0.035, { knob: 1.3 }), C.bone, 0.05, 610 + d));
        g.push(tint(shaft(V3(0.02, -0.24, zz * 1.2), V3(0.06, -0.4, zz * 1.4), 0.035, 0.03, { knob: 1.3 }), C.bone, 0.05, 614 + d));
        const hf = new THREE.ConeGeometry(0.05, 0.12, 8); xform(hf, { pos: [0.09, -0.44, zz * 1.4], rot: [0, 0, -2.6] });
        g.push(tint(hf, C.horn, 0.04, 618 + d));
      }
      put(wr, merge(g));
    }
  });
  /* hindlimbs */
  mir(s => {
    const S = s > 0 ? 'L' : 'R';
    const hip = add('hip' + S, pelvis, 0, -0.05, s * 0.46);
    put(hip, tint(shaft(V3(0, 0, 0), V3(0.12, -0.85, s * 0.02), 0.11, 0.09, { knob: 1.35, bend: 0.05, side: V3(1, 0, s) }), C.bone, 0.05, 630 + s));
    const knee = add('knee' + S, hip, 0.12, -0.85, s * 0.02);
    put(knee, merge([
      tint(shaft(V3(0, 0, 0), V3(-0.1, -0.66, 0), 0.08, 0.06, { knob: 1.3, bend: -0.03, side: V3(-1, 0, 0) }), C.bone, 0.05, 632),
      tint(shaft(V3(-0.02, -0.05, -s * 0.06), V3(-0.08, -0.6, -s * 0.04), 0.03, 0.025), C.bone2, 0.05, 634)
    ]));
    const ank = add('ankle' + S, knee, -0.1, -0.66, 0);
    put(ank, tint(shaft(V3(0, 0, 0), V3(0.02, -0.3, 0), 0.05, 0.045, { knob: 1.25 }), C.bone, 0.05, 636));
    const ft = add('foot' + S, ank, 0.02, -0.3, 0);
    {
      const g = [];
      for (let d = 0; d < 3; d++) {
        const zz = (d - 1) * 0.1;
        g.push(tint(shaft(V3(0, 0, zz), V3(0.14, -0.1, zz * 1.3), 0.045, 0.04, { knob: 1.35 }), C.bone, 0.05, 640 + d));
        g.push(tint(shaft(V3(0.14, -0.1, zz * 1.3), V3(0.24, -0.14, zz * 1.5), 0.038, 0.033, { knob: 1.3 }), C.bone, 0.05, 644 + d));
        const hf = new THREE.ConeGeometry(0.055, 0.13, 8); xform(hf, { pos: [0.3, -0.15, zz * 1.5], rot: [0, 0, -1.9] });
        g.push(tint(hf, C.horn, 0.04, 648 + d));
      }
      put(ft, merge(g));
    }
  });
  return { root, joints: J, meshes, dim: { femur: 0.85, tibia: 0.66, meta: 0.3, humerus: 0.55, radius: 0.45, manus: 0.42, hipZ: 0.46, shZ: 0.82, hipH: 2.15 } };
}

function buildTrikeSkull() {
  const U = [], L = [];
  // origin at occiput; +X toward beak (~1.5 m), frill sweeps up/back
  // --- frill: big sagittal-extruded shield (built in XY then rotated), two fenestrae
  const frillOut = [[0.16, 0.06], [0.2, 0.34], [0.06, 0.62], [-0.24, 0.82], [-0.56, 0.86], [-0.78, 0.68], [-0.72, 0.36], [-0.4, 0.12], [-0.16, 0.0]];
  const f1 = [[0.02, 0.3], [0.0, 0.56], [-0.28, 0.68], [-0.44, 0.5], [-0.3, 0.26]];
  const fr = plate(frillOut, [f1], 0.5, 0.03);
  fr.rotateY(Math.PI / 2); // thickness along X? rotate so plate spans Z width
  xform(fr, { pos: [0.02, 0.1, 0], rot: [0, 0, 0] });
  U.push(tint(fr, C.bone, 0.05, 660));
  // epoccipital frills (rim spikes)
  for (let i = 0; i < 9; i++) {
    const a = -0.5 + i * 0.32;
    const px = 0.18 - 0.1 * i * 0.35, py = 0.3 + i * 0.075;
    const sp = new THREE.ConeGeometry(0.05, 0.14, 6);
    xform(sp, { pos: [0.2 - i * 0.105, 0.28 + i * 0.075 - (i > 5 ? (i - 5) * 0.1 : 0), (i % 2 ? 0.26 : -0.26)], rot: [i % 2 ? 0.9 : -0.9, 0, 0.6 - i * 0.1] });
    U.push(tint(sp, C.bone2, 0.06, 670 + i));
  }
  // --- braincase + skull roof
  const bc = new THREE.SphereGeometry(1, 12, 9); bc.scale(0.3, 0.24, 0.24); xform(bc, { pos: [0.12, 0.06, 0] });
  U.push(tint(bc, C.bone, 0.05, 680));
  const roof = plate([[0.1, 0.02], [0.5, 0.04], [0.8, 0.0], [0.8, -0.02], [0.4, -0.04], [0.1, -0.04]], [], 0.3, 0.02);
  roof.rotateX(-Math.PI / 2); xform(roof, { pos: [0, 0.2, 0] });
  U.push(tint(roof, C.bone, 0.05, 682));
  // --- nasals + nasal horn
  U.push(tint(tube({ pts: [V3(0.6, 0.16, 0.05), V3(0.95, 0.12, 0.04), V3(1.25, 0.02, 0.03)], rad: 0.05, radial: 8, seed: 684 }), C.bone, 0.05, 684));
  const nh = tube({ pts: [V3(0.72, 0.18, 0), V3(0.8, 0.36, 0), V3(0.84, 0.5, 0)], rad: t => lerp(0.075, 0.008, t), radial: 9, seed: 686 });
  U.push(tint(nh, C.horn, 0.04, 686));
  // --- brow horns (long, curved forward)
  mir(s => {
    const bh = tube({ pts: [V3(0.42, 0.16, s * 0.16), V3(0.62, 0.34, s * 0.17), V3(0.92, 0.52, s * 0.16), V3(1.22, 0.6, s * 0.13)], rad: t => lerp(0.085, 0.006, Math.pow(t, 0.9)), radial: 10, seed: 688 + s, lump: 0.05 });
    U.push(tint(bh, C.horn, 0.04, 688 + s));
    // orbit rim + jugal bar
    U.push(tint(tube({ pts: [V3(0.44, 0.12, s * 0.15), V3(0.5, 0.0, s * 0.19), V3(0.62, -0.08, s * 0.17)], rad: 0.04, radial: 7, seed: 690 }), C.bone2, 0.06, 690 + s));
    U.push(tint(tube({ pts: [V3(0.6, -0.1, s * 0.18), V3(0.9, -0.14, s * 0.15), V3(1.15, -0.1, s * 0.1)], rad: 0.045, radial: 7, seed: 692 }), C.bone2, 0.06, 692 + s));
    U.push(tint(tube({ pts: [V3(0.2, -0.02, s * 0.14), V3(0.3, -0.2, s * 0.16), V3(0.42, -0.3, s * 0.15)], rad: 0.04, radial: 7, seed: 694 }), C.bone2, 0.06, 694 + s));
    // maxilla with tooth battery
    const mx = plate([[0.5, -0.06], [1.1, -0.1], [1.2, -0.02], [1.0, 0.06], [0.6, 0.04]], [], 0.09, 0.02);
    xform(mx, { pos: [0, -0.12, s * 0.12], rot: [s * 0.12, 0, 0] });
    U.push(tint(mx, C.bone, 0.05, 696 + s));
    for (let i = 0; i < 7; i++) {
      const tb = new THREE.BoxGeometry(0.07, 0.09, 0.05);
      xform(tb, { pos: [0.62 + i * 0.075, -0.24, s * 0.11], rot: [0, 0, 0.05] });
      U.push(tint(tb, C.horn, 0.05, 700 + i + s * 20));
    }
    // rostral beak (hooked)
    const bk = plate([[1.2, 0.06], [1.42, 0.0], [1.46, -0.12], [1.34, -0.16], [1.2, -0.08]], [], 0.1, 0.02);
    xform(bk, { pos: [0, 0.02, 0] });
    if (s > 0) U.push(tint(bk, C.horn, 0.04, 730));
  });
  // --- lower jaw
  const Jp = V3(0.3, -0.3, 0);
  mir(s => {
    const dn = plate([[0.34, -0.06], [0.8, -0.1], [1.25, -0.06], [1.3, 0.02], [0.9, 0.04], [0.4, 0.04]], [], 0.05, 0.015);
    xform(dn, { pos: [0, -0.1, s * 0.1], rot: [s * 0.16, 0, 0] });
    L.push(tint(dn, C.bone, 0.05, 740 + s));
    L.push(tint(tube({ pts: [V3(0.34, -0.12, s * 0.1), V3(0.28, -0.2, s * 0.12), V3(0.26, -0.26, s * 0.1)], rad: 0.035, radial: 7, seed: 742 }), C.bone2, 0.06, 742 + s));
    for (let i = 0; i < 7; i++) {
      const tb = new THREE.BoxGeometry(0.065, 0.08, 0.045);
      xform(tb, { pos: [0.6 + i * 0.075, -0.02, s * 0.1] });
      L.push(tint(tb, C.horn, 0.05, 744 + i + s * 20));
    }
    const pd = new THREE.ConeGeometry(0.07, 0.16, 7); xform(pd, { pos: [1.32, -0.02, 0], rot: [0, 0, -1.9] });
    if (s > 0) L.push(tint(pd, C.horn, 0.04, 760));
  });
  for (const g of L) g.translate(-Jp.x, -Jp.y, -Jp.z);
  return { upper: merge(U), lower: merge(L), jawJoint: Jp };
}

/* ================= controller ================= */
export class TrikeController {
  constructor(build) {
    this.J = build.joints; this.dim = build.dim;
    this.phase = 0; this.speed = 1.0;
    this.plant = { FL: new V(2, 0, 0.8), FR: new V(1.4, 0, -0.8), HL: new V(0.2, 0, 0.46), HR: new V(-0.4, 0, -0.46) };
    this._ws = {};
    this.root = build.root;
    this.yaw = 0; this.rollFall = 0; this.fallY = 0;
    this.state = 'graze';
    this.jawOpen = 0;
  }
  update(dt, ctx) {
    // ctx: {groundY, attackT, rexJawWorld(Vector3), gapX, gapZ, rexSpeed, time}
    const J = this.J, D = this.dim;
    const at = ctx.attackT;
    const E_dead = t => smooth(6.6, 7.4, t);
    const E = {
      alert: at >= 0 ? smooth(0.9, 1.9, at) : 0,
      brace: at >= 0 ? bump(at, 2.5, 3.9) : 0,
      impact: at >= 0 ? smooth(3.5, 3.7, at) * (1 - smooth(4.0, 4.5, at)) : 0,
      held: at >= 0 ? smooth(3.6, 3.9, at) * (1 - smooth(5.3, 5.8, at)) : 0,
      fall: at >= 0 ? smooth(5.5, 6.6, at) : 0,
      dead: at >= 0 ? E_dead(at) : 0,
    };
    this.state = at < 0 ? 'graze' : (E.dead > 0.5 ? 'dead' : E.held > 0.3 ? 'held' : E.alert > 0.3 ? 'alert' : 'graze');

    /* --- speed of the animal relative to ground --- */
    const own = 1.0 - 0.5 * E.alert + 0.6 * E.brace * 0 - 1.0 * E.held - 1.0 * E.dead;
    const v = Math.max(0, this.speed * (1 - 0.85 * E.alert) * (1 - E.held) * (1 - E.dead));
    const stride = 1.5;
    this.phase = (this.phase + dt * v / stride) % 1;
    const p = this.phase;
    const duty = 0.72;

    /* --- root transform --- */
    let yaw = 0;
    yaw = lerp(yaw, Math.PI * 0.94, clamp(E.alert * 1.2, 0, 1));       // turn to face the rex
    yaw += 0.12 * Math.sin(ctx.time * 0.7);
    let x = ctx.gapX, z = ctx.gapZ;
    let y = D.hipH;
    // held by the frill: pin to rex jaw
    if (E.held > 0.01) {
      const frillLocal = new V(1.05, 0.95, 0).applyAxisAngle(UP, yaw);
      const target = ctx.rexJawWorld.clone().addScaledVector(frillLocal, -1).addScaledVector(UP, -0.15);
      x = lerp(x, target.x, E.held); z = lerp(z, target.z, E.held);
      y = lerp(y, D.hipH - 0.28, E.held * 0.5);
    }
    y -= 0.02 * Math.cos(4 * Math.PI * p);
    // collapse
    this.rollFall = lerp(this.rollFall, -1.45, E.fall);
    this.fallY = lerp(this.fallY, -(D.hipH - 0.75), E.fall);
    y += this.fallY;
    x += 0.35 * E.impact; z += 0.3 * E.impact + 1.2 * E.fall;
    const gy = ctx.groundY ? ctx.groundY(x, z) : 0;
    this.root.position.set(x, y + gy, z);
    this.root.rotation.order = 'YXZ';
    this.root.rotation.set(this.rollFall + 0.03 * Math.cos(2 * Math.PI * p), yaw + 0.08 * E.held * Math.sin(ctx.time * 9), -0.04 + 0.1 * E.brace + 0.18 * E.impact + 0.35 * E.fall);
    this.root.updateMatrixWorld(true);
    const fwd = new V(1, 0, 0).applyQuaternion(this.root.quaternion); fwd.y = 0; fwd.normalize();
    const lat = new V(0, 0, 1).applyQuaternion(this.root.quaternion); lat.y = 0; lat.normalize();
    const back = fwd.clone().negate();

    /* --- legs --- */
    const legs = [
      { key: 'HL', off: 0.0, hip: 'hipL', knee: 'kneeL', ank: 'ankleL', ft: 'footL', L1: D.femur, L2: D.tibia, L3: D.meta + 0.16, pole: fwd, s: 1 },
      { key: 'HR', off: 0.5, hip: 'hipR', knee: 'kneeR', ank: 'ankleR', ft: 'footR', L1: D.femur, L2: D.tibia, L3: D.meta + 0.16, pole: fwd, s: -1 },
      { key: 'FL', off: 0.3, hip: 'humerusL', knee: 'elbowL', ank: 'wristL', ft: 'wristL', L1: D.humerus, L2: D.radius, L3: D.manus, pole: back, s: 1, front: true },
      { key: 'FR', off: 0.8, hip: 'humerusR', knee: 'elbowR', ank: 'wristR', ft: 'wristR', L1: D.humerus, L2: D.radius, L3: D.manus, pole: back, s: -1, front: true },
    ];
    const scramble = E.held * 2.6 + E.impact;
    for (const leg of legs) {
      const ps = (p * (1 + scramble) + leg.off) % 1;
      const c = cycle(ps, duty);
      const hipJ = J[leg.hip];
      const hipW = hipJ.getWorldPosition(new V());
      let F;
      const gz = leg.s * (leg.front ? D.shZ * 0.95 : D.hipZ * 0.95);
      const reach = stride * (leg.front ? 0.30 : 0.40);
      if (c.stance) {
        const xo = reach * (1 - 2 * c.u);
        const gy2 = ctx.groundY ? ctx.groundY(this.root.position.x + fwd.x * xo, this.root.position.z + lat.z * gz) : 0;
        F = new V(this.root.position.x + fwd.x * xo + lat.x * gz, gy2, this.root.position.z + fwd.z * xo + lat.z * gz);
      } else {
        const u = c.u;
        const xo = lerp(-reach, reach, sstep(u));
        const lift = (leg.front ? 0.14 : 0.18) * Math.pow(Math.sin(Math.PI * u), 1.2);
        const gy2 = ctx.groundY ? ctx.groundY(this.root.position.x + fwd.x * xo, this.root.position.z + lat.z * gz) : 0;
        F = new V(this.root.position.x + fwd.x * xo + lat.x * gz, gy2 + lift, this.root.position.z + fwd.z * xo + lat.z * gz);
        if (E.fall > 0.2) F.y = lerp(F.y, gy2 + 0.25, E.fall);
      }
      const toeF = leg.front ? 0.24 : 0.28, toeU = leg.front ? 0.42 : 0.16;
      const toeJ = F.clone().addScaledVector(fwd, -toeF).addScaledVector(UP, toeU);
      const A = toeJ.clone().addScaledVector(UP, leg.L3);
      const pole = leg.pole.clone().addScaledVector(UP, leg.front ? -0.5 : -0.3).addScaledVector(lat, leg.s * 0.1).normalize();
      const knee = ikKnee(hipW, A, leg.L1, leg.L2, pole);
      const dH = knee.clone().sub(hipW).normalize();
      aim(hipJ, dH, new V().crossVectors(dH, pole).normalize());
      const dK = A.clone().sub(knee).normalize();
      aim(J[leg.knee], dK, new V().crossVectors(dK, pole).normalize());
      const dA = toeJ.clone().sub(A).normalize();
      aim(J[leg.ank], dA, new V().crossVectors(dA, back).normalize());
      if (!leg.front) {
        const dF = fwd.clone().multiplyScalar(0.9).addScaledVector(UP, -0.45).normalize();
        aim(J[leg.ft], dF, new V().crossVectors(dF, UP).normalize());
      }
    }

    /* --- spine / tail / neck / head --- */
    for (let i = 0; i < 10; i++) J['dorsal' + i].rotation.set(0, 0, 0.012 * Math.sin(2 * Math.PI * p - i * 0.5) + 0.01 * E.brace);
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      J['caud' + i].rotation.set(0, 0.03 * (0.3 + t) * Math.sin(2 * Math.PI * p - i * 0.35) + 0.1 * E.held * Math.sin(ctx.time * 8 - i * 0.3) * t, -0.06 * E.brace * t - 0.1 * E.alert * t);
    }
    const graze = 0.5 + 0.5 * Math.sin(ctx.time * 0.45);
    const headLift = -0.35 * graze * (1 - E.alert) + 0.75 * E.alert + 0.5 * E.brace - 0.3 * E.held;
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      J['cerv' + i].rotation.set(0.02 * Math.sin(2 * Math.PI * p - i * 0.5), 0.03 * Math.sin(ctx.time * 0.4 - i * 0.4) * (1 - E.alert), 0.02 * Math.sin(2 * Math.PI * p - i * 0.5) + headLift / 9);
    }
    this.root.updateMatrixWorld(true);
    const headJ = J.head;
    let wy = -yaw * 0.85 + 0.1 * Math.sin(ctx.time * 0.5), wp = 0.28 - 0.3 * graze * (1 - E.alert) - 0.25 * E.brace + 0.2 * E.held;
    if (E.held > 0.1) { wy += 0.5 * E.held * Math.sin(ctx.time * 10); wp += 0.3 * E.held * Math.sin(ctx.time * 7 + 1); }
    if (E.fall > 0.1) wp = lerp(wp, -1.2, E.fall);
    const qd = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, wy, wp, 'YZX'));
    headJ.parent.updateWorldMatrix(true, false);
    const pq = new THREE.Quaternion(); headJ.parent.getWorldQuaternion(pq);
    headJ.quaternion.copy(pq.invert()).multiply(qd);
    this.jawOpen = 0.04 + 0.3 * E.alert + 0.2 * E.held;
    J.jaw.rotation.z = -this.jawOpen;
    this.env = E;
  }
}
