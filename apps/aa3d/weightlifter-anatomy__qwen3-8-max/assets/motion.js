// motion.js - drives the rig from an exercise definition: pose tracks, IK, bar path, breathing
import * as THREE from 'three';
import { EXERCISES, phaseAt } from './exercises.js';

const D2R=Math.PI/180;
const clamp=(v,a,b)=>v<a?a:(v>b?b:v);
const HAND_LEN=0.076;
export const ARM_REACH=0.300+0.252+HAND_LEN;

const _v1=new THREE.Vector3(),_v2=new THREE.Vector3(),_v3=new THREE.Vector3();
const _q1=new THREE.Quaternion(),_q2=new THREE.Quaternion();
const _m1=new THREE.Matrix4();

export const MUSCLE_IDS=[];
export function indexWork(defs){
  MUSCLE_IDS.length=0;
  for(const d of defs) MUSCLE_IDS.push(d.id);
  for(const k in EXERCISES){
    const ex=EXERCISES[k]; ex.work={};
    for(const d of defs) if(d.work && d.work[k]) ex.work[d.id]=d.work[k];
  }
}

export class Lifter {
  constructor(rig){
    this.rig=rig;
    this.ex=EXERCISES.squat;
    this.u=0; this.rep=1; this.speed=1; this.playing=true;
    this.phase='Setup · brace'; this.phaseKind='setup';
    this.barPos=new THREE.Vector3(0,1.36,-0.12);
    this.barQuat=new THREE.Quaternion();
    this.grip={L:new THREE.Vector3(),R:new THREE.Vector3()};
    this.breath=0.2; this.brace=0.2;
    this.activation={}; this._smoothAct={};
    this.footTargets={L:new THREE.Vector3(),R:new THREE.Vector3()};
    this.pole={L:new THREE.Vector3(),R:new THREE.Vector3()};
    this.telemetry={};
  }
  setExercise(id){ const ex=EXERCISES[id]; if(!ex) return; this.ex=ex; this.u=0; this.rep=1; }

  step(dt){
    const ex=this.ex;
    if(this.playing){
      this.u += dt*this.speed/ex.cycle;
      while(this.u>=1){ this.u-=1; this.rep++; }
    }
    const u=this.u;
    const ph=phaseAt(u,ex.phases);
    this.phase=ph[2]; this.phaseKind=ph[3];
    this.pose(u);
    this.updateActivation(dt);
  }

  // ------------------------------------------------------------------ posing
  pose(u){
    const rig=this.rig, ex=this.ex, t=ex.tracks;
    const p=this.poseObj || (this.poseObj=rig.defaultPose());
    const g=(k,d)=> t[k]? t[k](u) : (d===undefined?0:d);

    this.breath=g('breath',0.2); this.brace=g('brace',0.25);
    p.breath=this.breath; p.brace=this.brace;

    const lean=g('lean',4);
    p.pelvisTilt=g('pelvisTilt',3);
    p.lumbarFlex=g('lumbar',-6)+lean*0.32;
    p.thoracicFlex=lean*0.70+3;
    p.cervicalFlex=g('neckFlex',-4);
    p.headFlex=g('headFlex',2);
    p.headYaw=g('headYaw',0);
    p.jaw=0.12+0.6*this.brace;
    p.pelvisRotY=0; p.pelvisList=0; p.rootRotY=0; p.rootRotZ=0;

    const f=ex.feet;
    p.leg.L.toeOut=f.toeOut; p.leg.R.toeOut=f.toeOut;
    p.leg.L.hipRot=g('kneeOut',8); p.leg.R.hipRot=g('kneeOut',8);
    p.leg.L.hipAbd=2.5; p.leg.R.hipAbd=2.5;

    const ab=g('armAbd',8), fl=g('armFlex',4), rot=g('armRot',0), eb=g('elbowBend',8);
    for(const s of ['L','R']){
      p.arm[s].shAbd=ab; p.arm[s].shFlex=fl; p.arm[s].shRot=rot;
      p.arm[s].elbow=eb; p.arm[s].wristExt=g('wristExt',10); p.arm[s].wristDev=0;
      p.arm[s].pron = ex.id==='curl'? 90-g('supination',60) : (ex.id==='ohp'? 25 : 95);
      p.arm[s].grip=1.0;
      p.arm[s].scapPro=null; p.arm[s].scapEle=null; p.arm[s].scapRot=null;
    }
    p.rootRotX=0;

    if(ex.supine){
      /* ---------------- bench press ---------------- */
      const B=ex.bench;
      p.rootRotX=-Math.PI/2;
      p.rootY=B.top+0.108;
      p.rootZ=-0.105+0.435;
      p.rootX=0;
      p.pelvisTilt=-g('arch',10)*0.35;
      p.lumbarFlex=-g('arch',10)*0.9+2;
      p.thoracicFlex=-g('arch',10)*0.25;
      p.cervicalFlex=2; p.headFlex=-2;
      this.footTargets.L.set( f.x,0.0755,0.74);
      this.footTargets.R.set(-f.x,0.0755,0.74);
      p.leg.L.hipRot=22; p.leg.R.hipRot=22;
      this.barPos.set(0, g('barY',1.18), -0.105 + g('barZ',0));
      this.barQuat.identity();
      this.pole.L.set(-0.80,-0.52,0.30).normalize();
      this.pole.R.set( 0.80,-0.52,0.30).normalize();
      this.barMode='ik';
    } else if(ex.id==='deadlift'){
      /* ---------------- deadlift: bar path drives the body ---------------- */
      const barY=g('barY',0.225), barZ=g('barZ',0.012);
      this.barPos.set(0,barY,barZ); this.barQuat.identity();
      this.footTargets.L.set( f.x,0.0755, f.z);
      this.footTargets.R.set(-f.x,0.0755, f.z);
      p.rootY=0.99; p.rootZ=-0.10; p.rootX=0;
      rig.applyPose(p); rig.update();
      const off=this._shoulderOffset();
      p.rootY=(barY+ARM_REACH*0.995) - off.y;
      p.rootZ=(barZ+0.014) - off.z;
      p.rootX=-off.x*0.0;
      this.pole.L.set(-0.10,-0.25,-0.96).normalize();
      this.pole.R.set( 0.10,-0.25,-0.96).normalize();
      this.barMode='ik';
    } else if(ex.id==='squat'){
      /* ---------------- back squat: bar carried on the upper back --------- */
      p.rootY=g('pelvisY',0.99); p.rootZ=0; p.rootX=0;
      this.footTargets.L.set( f.x,0.0755, f.z);
      this.footTargets.R.set(-f.x,0.0755, f.z);
      this.pole.L.set(-0.42,-0.42,-0.80).normalize();
      this.pole.R.set( 0.42,-0.42,-0.80).normalize();
      this.barMode='back';

    } else if(ex.id==='ohp'){
      /* ---------------- overhead press ---------------- */
      const kb=g('kneeBend',4);
      p.rootY=0.990-kb*0.0026; p.rootZ=g('pelvisZ',0); p.rootX=0;
      this.footTargets.L.set( f.x,0.0755, f.z);
      this.footTargets.R.set(-f.x,0.0755, f.z);
      this.barPos.set(0,g('barY',1.42),g('barZ',0.055));
      this.barQuat.identity();
      this.pole.L.set(-0.30,-0.55,0.78).normalize();
      this.pole.R.set( 0.30,-0.55,0.78).normalize();
      this.barMode='ik';
    } else {
      /* ---------------- biceps curl: arms drive, bar follows hands -------- */
      const kb=g('kneeBend',4);
      p.rootY=0.990-kb*0.0020; p.rootZ=0; p.rootX=0;
      this.footTargets.L.set( f.x,0.0755, f.z);
      this.footTargets.R.set(-f.x,0.0755, f.z);
      this.barMode='fk';
      const ca=g('curlAng',6);
      for(const s of ['L','R']){ p.arm[s].elbow=ca; p.arm[s].shFlex=g('armFlex',2); p.arm[s].shAbd=g('armAbd',9); }
    }
    this._pose=p; this._u=u;
  }

  _shoulderOffset(){
    const rig=this.rig;
    rig.joints.shL.getWorldPosition(_v1);
    rig.joints.shR.getWorldPosition(_v2);
    const P=rig.joints.pelvis.position;
    return _v3.set((_v1.x+_v2.x)/2-P.x, (_v1.y+_v2.y)/2-P.y, (_v1.z+_v2.z)/2-P.z).clone();
  }

  // -------------------------------------------------------------- assembly
  assemble(){
    const rig=this.rig, ex=this.ex, p=this._pose;
    rig.applyPose(p);
    rig.solveLegs(p,this.footTargets);
    rig.update();

    if(this.barMode==='back'){
      // squat: bar rests on the mid-traps, level in world space
      const a=rig.anchors['t4Spinous'];
      a.getWorldPosition(_v1);
      this.barPos.set(0, _v1.y+0.012, _v1.z-0.030);
      this.barQuat.identity();
      // keep the bar over the mid-foot: shift the trunk horizontally
      const wantZ = ex.tracks.barWantZ? ex.tracks.barWantZ(this._u) : 0.014;
      const dz = wantZ - this.barPos.z;
      if(Math.abs(dz)>1e-4){
        p.rootZ += dz;
        rig.applyPose(p); rig.solveLegs(p,this.footTargets); rig.update();
        a.getWorldPosition(_v1);
        this.barPos.set(0,_v1.y+0.012,_v1.z-0.030);
      }
    } else if(this.barMode==='fk'){
      // curl: place the bar between the palms after FK of the arms
      rig.applyPose(p); rig.solveLegs(p,this.footTargets); rig.update();
      const pl=rig.anchors['palmCenter.L'].getWorldPosition(_v1.clone());
      const pr=rig.anchors['palmCenter.R'].getWorldPosition(_v2.clone());
      this.barPos.set(0,(pl.y+pr.y)/2,(pl.z+pr.z)/2);
      this.barQuat.identity();
      this._finishHands(p,false);
      rig.update();
      return;
    }

    const gw=ex.bar.grip;
    this.grip.L.set( gw,this.barPos.y,this.barPos.z);
    this.grip.R.set(-gw,this.barPos.y,this.barPos.z);
    for(const side of ['L','R']){
      const target=(side==='L'?this.grip.L:this.grip.R);
      let d=new THREE.Vector3(0,-1,0);
      let wrist=target.clone().addScaledVector(d,-HAND_LEN);
      for(let it=0;it<4;it++){
        rig.solveArm(side,wrist,this.pole[side],{elbowSign:1,pron:p.arm[side].pron,twist:p.arm[side].shRot});
        const E=rig.joints['elb'+side].getWorldPosition(_v1.clone());
        const W=rig.joints['wrist'+side].getWorldPosition(_v2.clone());
        d.subVectors(W,E);
        if(d.lengthSq()<1e-9){ d.set(0,-1,0); } else d.normalize();
        wrist.copy(target).addScaledVector(d,-HAND_LEN);
      }
      rig.solveArm(side,wrist,this.pole[side],{elbowSign:1,pron:p.arm[side].pron,twist:p.arm[side].shRot});
      this._foreDir=this._foreDir||{}; this._foreDir[side]=d.clone();
    }
    this._finishHands(p,true);
    rig.update();
    // patella tracking
    for(const side of ['L','R']){
      const knee=rig.joints['knee'+side], hip=rig.joints['hip'+side];
      knee.getWorldQuaternion(_q1); hip.getWorldQuaternion(_q2);
      const ang=2*Math.acos(clamp(Math.abs(_q1.dot(_q2)),0,1));
      const pat=rig.joints['pat'+side];
      if(pat){ const s=side==='L'?1:-1, f=clamp(ang/2.2,0,1);
        pat.position.set(s*0.002,-0.398+0.030*f,0.050-0.026*f); }
      this.telemetry['knee'+side]=ang/D2R;
    }
  }
  _finishHands(p,alignToBar){
    const rig=this.rig;
    const gq=new THREE.Quaternion();
    for(const side of ['L','R']){
      if(alignToBar) this._alignHand(side);
      gq.setFromAxisAngle(new THREE.Vector3(1,0,0), -0.62*p.arm[side].grip);
      rig.joints['hand'+side].quaternion.multiply(gq);
    }
  }
  _alignHand(side){
    const rig=this.rig;
    const hand=rig.joints['hand'+side];
    const Wq=hand.parent.getWorldQuaternion(_q1.clone());
    // finger direction: from the wrist over the top of the bar
    const W=rig.joints['wrist'+side].getWorldPosition(_v2.clone());
    const grip=(side==='L'?this.grip.L:this.grip.R);
    const d=_v3.subVectors(grip,W);
    if(d.lengthSq()<1e-9) d.set(0,-1,0);
    d.normalize();
    const yAx=d.clone().negate();
    let xAx=new THREE.Vector3(1,0,0);
    const hq=hand.getWorldQuaternion(new THREE.Quaternion());
    const curX=new THREE.Vector3(1,0,0).applyQuaternion(hq);
    if(curX.dot(xAx)<0) xAx.negate();
    xAx.addScaledVector(yAx,-xAx.dot(yAx));
    if(xAx.lengthSq()<1e-6) xAx.set(0,0,1).addScaledVector(yAx,-yAx.z);
    xAx.normalize();
    const zAx=new THREE.Vector3().crossVectors(xAx,yAx).normalize();
    _m1.makeBasis(xAx,yAx,zAx);
    _q2.setFromRotationMatrix(_m1);
    hand.quaternion.copy(Wq.invert().multiply(_q2));
    hand.updateMatrixWorld(true);
  }

  updateActivation(dt){
    const ex=this.ex, kind=this.phaseKind;
    const wC = kind==='lifting'?1:(kind==='lowering'?0:0.45);
    const wE = kind==='lowering'?1:(kind==='lifting'?0:0.45);
    const iso = (kind==='setup'||kind==='lockout'||kind==='bottom');
    const out=this.activation;
    const k=1-Math.exp(-dt*8);
    for(const id of MUSCLE_IDS){
      const w=ex.work[id];
      let a=0;
      if(w){
        a=w.c*wC+w.e*wE;
        if(iso) a=Math.max(a, Math.min(w.c,w.e)*0.72);
        a*=0.55+0.45*Math.min(1,this.brace+0.25);
      }
      const prev=this._smoothAct[id]!==undefined?this._smoothAct[id]:0;
      a=prev+(a-prev)*k;
      this._smoothAct[id]=a; out[id]=a;
    }
  }
}
