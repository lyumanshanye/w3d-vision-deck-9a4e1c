// Gait + behaviour controller for the T. rex rig.
import * as THREE from 'three';
import { aim, ikKnee, cycle, sstep } from './gait.js';
import { clamp, lerp, smooth, bump } from './bonelib.js';

export const ATTACK_DUR = 8.2;
const V = THREE.Vector3;
const UP = new V(0, 1, 0);

export class RexController {
  constructor(build) {
    this.J = build.joints; this.dim = build.dim; this.root = build.root;
    this.phase = 0.15; this.speed = 1.7; this.timeScale = 1;
    this.attackT = -1;
    this.plant = { L: new V(0.9, 0, 0.34), R: new V(-0.5, 0, -0.34) };
    this.wasStance = { L: true, R: false };
    this.prevPs = { L: 0.15, R: 0.65 };
    this.rootDrift = 0;
    this.preyAnchor = new V(8, 1.6, 1.2);   // world point the head tracks during attack
    this.preyVisible = false;
    this.state = { gaitPhase: 0, speedMs: 1.7, attacking: false };
    this.tailDyn = new Float32Array(40); this.tailVel = new Float32Array(40);
    this.headYaw = 0; this.headPitch = 0; this.jawOpen = 0.06;
    this.shakePhase = 0;
  }
  startAttack() { if (this.attackT < 0 || this.attackT > ATTACK_DUR * 0.75) this.attackT = 0; }
  get attacking() { return this.attackT >= 0 && this.attackT < ATTACK_DUR; }

  envelopes(t) {
    if (t < 0 || t >= ATTACK_DUR) return null;
    return {
      stalk: bump(t, -0.2, 1.6),
      charge: bump(t, 1.1, 3.1),
      lunge: bump(t, 2.75, 4.0),
      bite: smooth(3.45, 3.75, t) * (1 - smooth(5.0, 5.6, t)),
      shake: smooth(3.7, 4.0, t) * (1 - smooth(5.3, 6.1, t)),
      recover: bump(t, 5.2, 7.9),
      t
    };
  }

  update(dt, world) {
    const J = this.J, D = this.dim;
    let env = this.envelopes(this.attackT);
    if (this.attackT >= 0) { this.attackT += dt; if (this.attackT >= ATTACK_DUR) this.attackT = -1; env = this.envelopes(this.attackT); }
    const E = env || { stalk: 0, charge: 0, lunge: 0, bite: 0, shake: 0, recover: 0, t: 0 };

    /* ---- speed & stride ---- */
    const speedMul = 1 + 0.35 * E.stalk + 1.05 * E.charge + 0.5 * E.lunge - 0.55 * E.bite - 0.35 * E.shake - 0.5 * E.recover;
    const v = Math.max(0.05, this.speed * speedMul);
    const stride = clamp(1.55 + 0.52 * v, 1.5, 3.8);
    const duty = lerp(0.62, 0.44, smooth(1.2, 4.2, v)) + 0.25 * E.lunge;
    this.phase = (this.phase + dt * v / stride) % 1;
    const p = this.phase;

    /* ---- whole-body motion ---- */
    const bounce = 0.055 * (0.4 + 0.6 * smooth(0.6, 3, v)) * Math.cos(4 * Math.PI * (p - 0.3)) * -1;
    const sway = 0.085 * Math.cos(2 * Math.PI * (p - 0.3));
    const roll = 0.045 * Math.cos(2 * Math.PI * (p - 0.3)) * (0.5 + 0.5 * smooth(0.4, 2.5, v));
    const pelvisYaw = 0.05 * Math.sin(2 * Math.PI * p) * (0.4 + 0.6 * smooth(0.4, 2.5, v));
    let pitch = -0.05 - 0.03 * smooth(1.5, 4, v) + 0.02 * Math.cos(4 * Math.PI * (p - 0.05));
    // attack overlays
    pitch += -0.05 * E.stalk - 0.15 * E.charge - 0.34 * E.lunge + 0.22 * E.bite + 0.1 * E.shake - 0.06 * E.recover;
    const rootX = 0.45 * E.lunge - 0.35 * E.bite - 0.1 * E.shake + 0.15 * E.charge;
    const rootY = 3.02 + bounce - 0.16 * E.lunge - 0.22 * E.bite - 0.1 * E.shake + 0.05 * E.recover;
    const rootZ = sway * 0.8 + 0.25 * E.shake * Math.sin(E.t * 7);
    let yaw = pelvisYaw + 0.1 * E.shake * Math.sin(E.t * 6.3);

    const root = this.root;
    root.position.set(rootX, rootY + (world.groundY ? world.groundY(rootX, 0) : 0), rootZ);
    root.rotation.order = 'YXZ';
    root.rotation.set(roll, yaw, pitch);
    root.updateMatrixWorld(true);

    const fwd = new V(1, 0, 0).applyQuaternion(root.quaternion); fwd.y = 0; fwd.normalize();
    const lat = new V(0, 0, 1).applyQuaternion(root.quaternion); lat.y = 0; lat.normalize();
    const back = fwd.clone().negate();

    /* ---- legs ---- */
    const liftH = 0.26 + 0.1 * smooth(1, 4, v) + 0.25 * E.lunge;
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? 1 : -1;
      let ps = (p + (s > 0 ? 0 : 0.5)) % 1;
      // during lunge & brace both legs hold planted extended / crouched poses
      const brace = clamp(E.lunge * 1.2 + E.bite * 0.9 + E.shake * 0.7, 0, 1);
      if (brace > 0.01) {
        const lockTarget = s > 0 ? 0.12 : 0.42;
        ps = lerp(ps, lockTarget, brace);
      }
      const c = cycle(ps, clamp(duty, 0.3, 0.85));
      const hipJ = J['hip' + side];
      const hipW = hipJ.getWorldPosition(new V());
      let F; // toe-tip target
      const reach = stride * 0.5 * clamp(duty, 0.3, 0.85);
      if (c.stance) {
        const xo = reach * (1 - 2 * c.u);
        const gy = world.groundY ? world.groundY(root.position.x + fwd.x * xo, root.position.z + lat.z * s * 0.34) : 0;
        F = new V(root.position.x + fwd.x * xo + lat.x * s * 0.34, gy, root.position.z + fwd.z * xo + lat.z * s * 0.34);
      } else {
        const u = c.u;
        const xo = lerp(-reach, reach, sstep(u));
        const lift = liftH * Math.pow(Math.sin(Math.PI * clamp(u * 1.02, 0, 1)), 1.25);
        const gy = world.groundY ? world.groundY(root.position.x + fwd.x * xo, root.position.z + lat.z * s * 0.34) : 0;
        F = new V(
          root.position.x + fwd.x * xo + lat.x * s * 0.34,
          gy + lift,
          root.position.z + fwd.z * xo + lat.z * s * 0.34
        );
      }
      // metatarsus angle from vertical (ankle behind toe when +)
      let m;
      if (c.stance) m = lerp(-0.22, 0.62, sstep(c.u)) ;
      else m = lerp(0.62, -0.3, sstep(c.u)) - 0.18 * Math.sin(Math.PI * c.u);
      m += 0.25 * E.lunge * (c.stance ? 1 : 0.3);
      const toeFwd = 0.30, toeUp = 0.14;
      const toeJ = F.clone().addScaledVector(fwd, -toeFwd).addScaledVector(UP, toeUp);
      const upDir = UP.clone().multiplyScalar(Math.cos(m)).addScaledVector(back, Math.sin(m));
      const A = toeJ.clone().addScaledVector(upDir, D.meta);
      const pole = back.clone().multiplyScalar(1).addScaledVector(UP, -0.35).addScaledVector(lat, s * 0.12).normalize();
      const knee = ikKnee(hipW, A, D.femur, D.tibia, pole);
      // hinge axes (lateral)
      const dH = knee.clone().sub(hipW).normalize();
      const hingeH = new V().crossVectors(dH, pole).normalize();
      aim(hipJ, dH, hingeH);
      const dK = A.clone().sub(knee).normalize();
      const hingeK = new V().crossVectors(dK, pole).normalize();
      aim(J['knee' + side], dK, hingeK);
      const dA = toeJ.clone().sub(A).normalize();
      const hingeA = new V().crossVectors(dA, back.clone().addScaledVector(UP, -0.2)).normalize();
      aim(J['ankle' + side], dA, hingeA);
      // toes: point forward-down, curl in swing
      const dT = fwd.clone().multiplyScalar(0.92).addScaledVector(UP, -0.4).addScaledVector(lat, s * 0.08).normalize();
      const hingeT = new V().crossVectors(dT, UP).normalize();
      aim(J['toes' + side], dT, hingeT);
      J['toes' + side].rotateX(c.stance ? -0.1 - 0.25 * sstep(c.u) : -0.55 * Math.sin(Math.PI * c.u) - 0.1);
    }

    /* ---- spine ---- */
    for (let i = 0; i < 10; i++) {
      const j = J['dorsal' + i];
      const w = 0.016 * smooth(0.5, 3, v);
      j.rotation.set(0.012 * Math.sin(2 * Math.PI * p - i * 0.55 + 2.2) * (0.4 + 0.6 * smooth(0.5, 3, v)),
        -pelvisYaw * 0.22 * (1 - i / 10) + 0.05 * E.shake * Math.sin(E.t * 8 - i * 0.3),
        w * Math.sin(2 * Math.PI * p - i * 0.5) - 0.012 * E.charge + 0.02 * E.bite);
    }
    /* ---- tail: counterbalancing wave + lag dynamics ---- */
    const tailLift = 0.012 * smooth(1.5, 4, v) + 0.05 * E.charge + 0.16 * E.lunge + 0.1 * E.bite;
    const yawAmp = 0.028 + 0.02 * smooth(1, 3.5, v);
    for (let i = 0; i < 34; i++) {
      const t = i / 33;
      const j = J['caud' + i];
      const wave = Math.sin(2 * Math.PI * p - i * 0.20);
      const wave2 = Math.sin(2 * Math.PI * p * 1 - i * 0.20 + Math.PI);
      let yw = yawAmp * (0.25 + 0.9 * t) * wave * (0.5 + 0.5 * smooth(0.3, 2.5, v));
      yw += -pelvisYaw * 1.6 * t * 0.35;                    // inertia lag against pelvis yaw
      yw += 0.16 * E.shake * Math.sin(E.t * 11 - i * 0.25) * t;
      yw += 0.05 * E.lunge * Math.sin(E.t * 5 - i * 0.2) * t;
      let pu = tailLift * (0.3 + 0.7 * t) + 0.012 * (0.3 + t) * wave2;
      pu += 0.02 * Math.sin(2 * Math.PI * p - i * 0.3 + 1.0) * smooth(0.5, 3, v);
      j.rotation.set(0.01 * Math.sin(i * 1.7), yw, -pu);
    }
    /* ---- neck ---- */
    const headDrop = 0.1 * E.stalk + 0.3 * E.charge + 0.5 * E.lunge - 0.55 * E.recover * 0.6;
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const j = J['cerv' + i];
      j.rotation.set(0.015 * Math.sin(2 * Math.PI * p - i * 0.5 + 1.5),
        -pelvisYaw * 0.3 - 0.02 * Math.sin(2 * Math.PI * p - i * 0.45),
        0.035 * Math.sin(2 * Math.PI * p - i * 0.55 + 0.8) * smooth(0.4, 3, v) - headDrop / 9 - 0.02 * E.charge);
    }
    /* ---- arms ---- */
    for (const s of [1, -1]) {
      const S = s > 0 ? 'L' : 'R';
      const sw = 0.1 * Math.sin(2 * Math.PI * p + (s > 0 ? 0 : Math.PI)) * smooth(0.4, 3, v);
      J['humerus' + S].rotation.set(s * 0.3, s * 0.1, -0.42 + sw - 0.5 * E.lunge - 0.3 * E.bite);
      J['forearm' + S].rotation.set(0, s * 0.15, -0.55 - 0.2 * E.lunge);
      J['manus' + S].rotation.set(0.1, 0, -0.5 - 0.3 * E.lunge);
    }
    /* ---- jaw ---- */
    const openT = 0.05 + 0.12 * E.stalk + 0.42 * E.charge + 0.62 * E.lunge - 0.75 * E.bite + 0.25 * E.recover;
    this.jawOpen = clamp(openT, 0.02, 0.62) + 0.02 * Math.sin(2 * Math.PI * p * 2);
    J.jaw.rotation.set(0.04 * E.shake * Math.sin(E.t * 13), 0.06 * E.shake * Math.sin(E.t * 9), -this.jawOpen);

    /* ---- head stabilisation / aim ---- */
    root.updateMatrixWorld(true);
    const headJ = J.head;
    let wantYaw = -yaw * 0.9 - 0.0;   // cancel pelvis+spine yaw so skull tracks the path
    let wantPitch = 0.1 + 0.02 * Math.sin(2 * Math.PI * p + 1.0) - 0.1 * E.charge + 0.2 * E.recover;
    if (this.preyVisible && (E.stalk + E.charge + E.lunge + E.bite + E.shake) > 0.02) {
      const hw = headJ.getWorldPosition(new V());
      const d = this.preyAnchor.clone().sub(hw);
      const ty = Math.atan2(-d.z, d.x) - Math.atan2(-fwd.z, fwd.x);
      const fl = Math.hypot(d.x, d.z);
      const tp = Math.atan2(d.y - 0.05, fl) + 0.06;
      const wgt = clamp(E.stalk + E.charge + E.lunge + E.bite, 0, 1);
      wantYaw = lerp(wantYaw, clamp(ty, -1.1, 1.1), wgt * 0.9);
      wantPitch = lerp(wantPitch, clamp(tp, -0.9, 0.7), wgt * 0.9);
    }
    this.headYaw = lerp(this.headYaw, wantYaw, 1 - Math.exp(-dt * 9));
    this.headPitch = lerp(this.headPitch, wantPitch, 1 - Math.exp(-dt * 9));
    const qd = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.0, this.headYaw, this.headPitch, 'YZX'));
    // add shake roll
    const qshake = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12 * E.shake * Math.sin(E.t * 12), 0, 0));
    qd.multiply(qshake);
    headJ.parent.updateWorldMatrix(true, false);
    const pq = new THREE.Quaternion(); headJ.parent.getWorldQuaternion(pq);
    headJ.quaternion.copy(pq.invert()).multiply(qd);

    this.state.gaitPhase = p; this.state.speedMs = v; this.state.attacking = this.attacking;
    this.env = E;
  }
}
