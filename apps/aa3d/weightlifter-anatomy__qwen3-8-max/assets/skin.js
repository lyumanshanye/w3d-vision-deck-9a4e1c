// skin.js - the outer body surface ("normal view"), driven by the same rig anchors
import * as THREE from 'three';
import { Loft } from './loft.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tubeFromPoints, catmullPoints, profile } from './core.js';

const V=(x,y,z)=>new THREE.Vector3(x,y,z);
const clamp=(v,a,b)=>v<a?a:(v>b?b:v);
const sm=(t)=>{t=clamp(t,0,1);return t*t*(3-2*t);};
function sph(r,p,sx=1,sy=1,sz=1,seg=16,rings=12){const g=new THREE.SphereGeometry(r,seg,rings);g.scale(sx,sy,sz);g.translate(p.x,p.y,p.z);return g;}
function merge(p){const g=mergeGeometries(p.filter(Boolean),false);g.computeBoundingSphere();return g;}
function orient(a,b,r0,r1,seg=10){
  const d=a.distanceTo(b); if(d<1e-6) return null;
  const g=new THREE.CylinderGeometry(r0,r1,d,seg,1,false);
  const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),b.clone().sub(a).divideScalar(d));
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5),q,new THREE.Vector3(1,1,1)));
  return g;
}

export function buildSkin(rig, mats){
  const A=(id)=>rig.anchors[id];
  const group=new THREE.Group(); group.name='skin';
  const lofts=[];
  const add=(pts,opts,mat,extraFn)=>{
    const l=new Loft(pts,opts);
    const m=new THREE.Mesh(l.geom, mat);
    m.frustumCulled=false;
    m.userData={kind:'skin', id:opts.id||'skin', noSelect:true};
    group.add(m);
    lofts.push({loft:l, mesh:m, extraFn});
    return l;
  };

  // ------------------------------------------------------------------ torso
  add([A('torsoC0'),A('torsoC1'),A('torsoC2'),A('torsoC3'),A('torsoC4'),A('torsoC5'),A('neckBase')],{
    id:'torso', rings:22, radial:18, hint:'lat', hintBone:rig.joints.spine2,
    profile:(t,ctx)=>{
      const e=ctx.extra||{breath:0,brace:0};
      const br=1+e.breath*0.030+e.brace*0.024;
      // hips -> waist -> chest -> clavicular -> neck
      const w=[0.138,0.132,0.128,0.146,0.152,0.122,0.060];
      const d=[0.104,0.099,0.101,0.112,0.104,0.092,0.062];
      const n=w.length-1; const g=t*n; const i=Math.min(n-1,Math.floor(g)); const f=g-i;
      const s=f*f*(3-2*f);
      let rw=w[i]+(w[i+1]-w[i])*s, rd=d[i]+(d[i+1]-d[i])*s;
      const chestZone=Math.exp(-Math.pow((t-0.60)/0.13,2));
      rw+=chestZone*0.012; rd+=chestZone*0.014;
      const bellyZone=Math.exp(-Math.pow((t-0.26)/0.16,2));
      rw+=bellyZone*0.006; rd+=bellyZone*(0.012+0.030*e.brace+0.014*e.breath);
      const hipZone=Math.exp(-Math.pow((t-0.03)/0.09,2));
      rw+=hipZone*0.008; rd+=hipZone*0.006;
      // lats / serratus flare
      const latZone=Math.exp(-Math.pow((t-0.48)/0.14,2));
      rw+=latZone*0.016; rd-=latZone*0.006;
      if(t>0.90){ const k=(t-0.90)/0.10; rw=rw*(1-k)+0.058*k; rd=rd*(1-k)+0.060*k; }
      return [rw*br, rd*br];
    },
    offset:(t,ctx)=>{ const e=ctx.extra||{breath:0}; return [0, Math.sin(t*Math.PI)*0.006 + e.breath*0.004*Math.sin(t*Math.PI*1.4)]; }
  }, mats.skin, ()=>({breath:rig.breath||0, brace:rig.brace||0}));

  // ------------------------------------------------------------------ neck
  add([A('neckBase'),A('neckMid'),A('headBase')],{
    id:'neck', rings:9, radial:14, hint:'lat', hintBone:rig.joints.neck,
    profile:(t,ctx)=>{const e=ctx.extra||{brace:0};const b=1+e.brace*0.03;
      return [(0.058-0.010*t+0.012*Math.exp(-Math.pow((t-0.5)/0.3,2)))*b,(0.062-0.012*t)*b];}
  }, mats.skin, ()=>({brace:rig.brace||0}));
  // trapezius slope over the shoulders
  for(const s of ['L','R']){
    add([A('neckBase'),A('neckSide.'+s),A('shoulderCap.'+s)],{
      id:'shoulderYoke'+s, rings:9, radial:12, hint:'lat', sideSign:s==='L'?1:-1,
      profile:(t)=>{const r=0.058-0.024*sm(t)+0.016*Math.exp(-Math.pow((t-0.55)/0.3,2));return [r*1.25,r*0.95];}
    }, mats.skin);
  }

  // ------------------------------------------------------------------ arms
  for(const s of ['L','R']){
    const sgn=s==='L'?1:-1;
    add([A('shoulderCap.'+s), rig.joints['sh'+s], A('armSkinMid.'+s), rig.joints['elb'+s]],{
      id:'upperArm'+s, rings:14, radial:14, hint:'lat', sideSign:sgn,
      profile:(t,ctx)=>{
        const e=ctx.extra||{elbow:0,act:0};
        const flex=clamp(e.elbow/140,0,1);
        let r=0.063-0.023*sm(t);
        r+=0.020*Math.exp(-Math.pow((t-0.30)/0.20,2))*Math.sin(Math.PI*clamp(0.25+flex*0.9,0,1)); // deltoid
        r+=0.016*Math.exp(-Math.pow((t-0.52)/0.20,2))*(0.25+flex*1.15);                            // biceps bulge
        r-=0.008*Math.exp(-Math.pow((t-0.92)/0.10,2));
        return [r*1.02, r*(0.96+0.06*flex)];
      }
    }, mats.skin, ()=>({elbow:rig._elbowAng?rig._elbowAng[s]:0, act:0}));
    add([rig.joints['elb'+s], A('forearmSkinMid.'+s), rig.joints['wrist'+s]],{
      id:'forearm'+s, rings:12, radial:12, hint:'lat', sideSign:sgn,
      profile:(t,ctx)=>{const e=ctx.extra||{grip:0};
        let r=0.046-0.019*sm(t)+0.009*Math.exp(-Math.pow((t-0.25)/0.22,2))*(1+e.grip*0.35);
        return [r*1.05,r*0.92];}
    }, mats.skin, ()=>({grip:rig._grip?rig._grip[s]:0}));
  }

  // ------------------------------------------------------------------ legs
  for(const s of ['L','R']){
    const sgn=s==='L'?1:-1;
    add([A('hipSideLow.'+s), rig.joints['hip'+s], A('thighUp.'+s), A('thighFront.'+s), A('thighLow.'+s), rig.joints['knee'+s]],{
      id:'thigh'+s, rings:18, radial:16, hint:'lat', sideSign:sgn,
      profile:(t,ctx)=>{
        const e=ctx.extra||{knee:0};
        const f=clamp(e.knee/130,0,1);
        let r=0.087-0.037*sm(t);
        r+=0.010*Math.exp(-Math.pow((t-0.22)/0.18,2));          // quad sweep
        r+=0.009*Math.exp(-Math.pow((t-0.10)/0.14,2))*(1-f*0.3);// upper thigh / glute fold
        r-=0.010*Math.exp(-Math.pow((t-0.94)/0.08,2));
        return [r*1.02,r*(0.98+0.05*f)];
      },
      offset:(t)=>[0, 0.010*Math.sin(Math.PI*t)-0.006*Math.sin(Math.PI*clamp(t*1.4,0,1))]
    }, mats.skin, ()=>({knee:rig._kneeAng?rig._kneeAng[s]:0}));
    add([rig.joints['knee'+s], A('shankUp.'+s), A('calfBack.'+s), A('shankLow.'+s), rig.joints['ankle'+s]],{
      id:'shank'+s, rings:14, radial:14, hint:'lat', sideSign:sgn,
      profile:(t,ctx)=>{
        const e=ctx.extra||{ankle:0};
        let r=0.050-0.018*sm(t);
        r+=0.016*Math.exp(-Math.pow((t-0.28)/0.20,2))*(1+e.ankle*0.25);   // calf
        r-=0.006*Math.exp(-Math.pow((t-0.05)/0.08,2));
        return [r*0.98,r*1.05];
      },
      offset:(t)=>[0, -0.012*Math.sin(Math.PI*clamp(t*1.25,0,1))]
    }, mats.skin, ()=>({ankle:rig._ankleAng?rig._ankleAng[s]:0}));
  }
  // groin / gluteal bridge between the thighs
  add([A('gluteLow.L'),A('perineum'),A('gluteLow.R')],{
    id:'perineum', rings:9, radial:12, hint:'lat',
    profile:(t)=>{const r=0.056-0.022*Math.abs(t-0.5)*2;return [r*1.3,r*1.0];}
  }, mats.skin);

  // ------------------------------------------------------------------ head
  const head=new THREE.Group(); rig.joints.head.add(head);
  const hm=mats.skin;
  const skullParts=[
    sph(0.090,V(0,0.108,-0.008),0.90,1.00,1.02,20,16),
    sph(0.064,V(0,0.100,0.052),1.02,0.78,0.78,18,14),
    sph(0.055,V(0,0.048,0.052),0.96,0.86,0.90,16,12),
    sph(0.070,V(0,0.140,-0.030),0.95,0.85,0.92,18,14),
  ];
  // nose
  skullParts.push(orient(V(0,0.078,0.072),V(0,0.036,0.098),0.012,0.017,8));
  skullParts.push(sph(0.017,V(0,0.034,0.096),1.0,0.85,0.9,10,8));
  // ears
  for(const sd of [1,-1]){
    skullParts.push(sph(0.021,V(sd*0.084,0.086,-0.012),0.36,1.25,0.85,10,8));
  }
  // brow + cheeks + lips
  skullParts.push(sph(0.030,V(0,0.086,0.070),1.5,0.42,0.5,12,8));
  for(const sd of [1,-1]) skullParts.push(sph(0.026,V(sd*0.040,0.040,0.066),1.0,0.8,0.7,10,8));
  skullParts.push(sph(0.020,V(0,0.006,0.076),1.5,0.5,0.6,12,8));
  const headMesh=new THREE.Mesh(merge(skullParts),hm);
  headMesh.userData={kind:'skin',id:'head',noSelect:true};
  head.add(headMesh);
  // eyes / brows / hair
  const eyeMat=mats.eye, hairMat=mats.hair;
  for(const sd of [1,-1]){
    const eye=new THREE.Mesh(new THREE.SphereGeometry(0.0125,12,10),mats.eyeWhite);
    eye.position.set(sd*0.033,0.076,0.076); eye.scale.set(1,0.85,0.6); head.add(eye);
    const iris=new THREE.Mesh(new THREE.SphereGeometry(0.0062,10,8),eyeMat);
    iris.position.set(sd*0.033,0.075,0.0845); iris.scale.set(1,1,0.5); head.add(iris);
    const brow=new THREE.Mesh(new THREE.BoxGeometry(0.032,0.0075,0.012),hairMat);
    brow.position.set(sd*0.034,0.098,0.078); brow.rotation.set(-0.15,0,sd*-0.14); head.add(brow);
    const lid=new THREE.Mesh(new THREE.SphereGeometry(0.0138,10,8,0,Math.PI*2,0,Math.PI*0.5),hm);
    lid.position.set(sd*0.033,0.077,0.0755); lid.scale.set(1,0.8,0.62); head.add(lid);
  }
  // hair cap
  const hair=new THREE.Mesh(new THREE.SphereGeometry(0.0925,20,16,0,Math.PI*2,0,Math.PI*0.60),hairMat);
  hair.scale.set(0.92,1.0,1.03); hair.position.set(0,0.108,-0.010); head.add(hair);
  const hairBack=new THREE.Mesh(new THREE.SphereGeometry(0.080,16,12,0,Math.PI*2,Math.PI*0.35,Math.PI*0.45),hairMat);
  hairBack.scale.set(0.92,1.0,1.0); hairBack.position.set(0,0.098,-0.020); hairBack.rotation.x=0.2; head.add(hairBack);
  // jaw / chin (follows jaw bone)
  const jawGrp=new THREE.Group(); rig.joints.jaw.add(jawGrp);
  const jawMesh=new THREE.Mesh(merge([
    sph(0.060,V(0,0.006,0.024),0.94,0.80,1.00,16,12),
    sph(0.030,V(0,-0.020,0.060),1.1,0.75,0.9,12,10),
    sph(0.028,V(0.050,0.000,0.006),0.7,0.9,1.0,10,8),
    sph(0.028,V(-0.050,0.000,0.006),0.7,0.9,1.0,10,8),
  ]),hm);
  jawMesh.userData={kind:'skin',id:'jaw',noSelect:true};
  jawGrp.add(jawMesh);
  // teeth line hint (mouth)
  const mouth=new THREE.Mesh(new THREE.BoxGeometry(0.036,0.006,0.010),mats.mouth);
  mouth.position.set(0,-0.004,0.078); jawGrp.add(mouth);

  // ------------------------------------------------------------------ hands
  const hands={};
  for(const s of ['L','R']){
    const sgn=s==='L'?1:-1;
    const hg=new THREE.Group(); rig.joints['hand'+s].add(hg);
    const palm=new THREE.Mesh(merge([
      sph(0.032,V(0,-0.048,0.002),1.05,1.25,0.52,12,10),
      sph(0.022,V(sgn*0.026,-0.026,0.006),0.9,1.0,0.7,10,8),
    ]),hm);
    hg.add(palm);
    const fingers=new THREE.Group(); fingers.position.set(0,-0.082,0.002); hg.add(fingers);
    const fparts=[];
    for(let i=0;i<4;i++){
      const x=sgn*(-0.024+i*0.016);
      const c1=new THREE.CapsuleGeometry(0.0072,0.030,3,7); c1.translate(x,-0.020,0.002); fparts.push(c1);
      const c2=new THREE.CapsuleGeometry(0.0066,0.022,3,7); c2.translate(x,-0.050,0.006); fparts.push(c2);
      const c3=new THREE.CapsuleGeometry(0.0058,0.016,3,6); c3.translate(x,-0.072,0.010); fparts.push(c3);
    }
    const fmesh=new THREE.Mesh(merge(fparts),hm); fingers.add(fmesh);
    const th1=new THREE.Mesh(merge([
      (()=>{const g=new THREE.CapsuleGeometry(0.0090,0.026,3,7); g.rotateZ(sgn*0.7); g.rotateX(-0.4); g.translate(sgn*0.030,-0.028,0.014); return g;})(),
      (()=>{const g=new THREE.CapsuleGeometry(0.0080,0.020,3,7); g.rotateZ(sgn*0.4); g.rotateX(-0.5); g.translate(sgn*0.042,-0.052,0.024); return g;})(),
    ]),hm);
    hg.add(th1);
    hands[s]={hg,fingers,th1,th2:th1};
  }

  // ------------------------------------------------------------------ feet + shoes
  const feet={};
  for(const s of ['L','R']){
    const sgn=s==='L'?1:-1;
    const fg=new THREE.Group(); rig.joints['ankle'+s].add(fg);
    const footMesh=new THREE.Mesh(merge([
      sph(0.038,V(0,-0.038,-0.030),0.72,0.72,1.05,14,10),                 // heel
      sph(0.034,V(sgn*0.004,-0.048,0.030),1.05,0.62,1.55,14,10),          // midfoot
      sph(0.030,V(sgn*0.006,-0.052,0.110),1.25,0.55,1.1,14,10),           // forefoot
      orient(V(sgn*-0.018,-0.050,0.130),V(sgn*-0.020,-0.056,0.185),0.014,0.011,8), // big toe
      orient(V(sgn*0.000,-0.052,0.130),V(sgn*0.002,-0.058,0.180),0.011,0.009,7),
      orient(V(sgn*0.016,-0.052,0.126),V(sgn*0.020,-0.058,0.170),0.010,0.008,7),
      orient(V(sgn*0.030,-0.050,0.118),V(sgn*0.034,-0.056,0.156),0.009,0.007,7),
      sph(0.024,V(0,-0.020,0.010),0.9,0.9,1.1,12,10),                     // ankle bulk
      sph(0.016,V(sgn*-0.030,-0.006,-0.004),1,1,1,8,6),
      sph(0.015,V(sgn*0.034,-0.010,-0.008),1,1,1,8,6),
    ]),hm);
    footMesh.userData={kind:'skin',id:'foot'+s,noSelect:true};
    fg.add(footMesh);
    // lifting shoe
    const shoe=new THREE.Group();
    const upper=new THREE.Mesh(merge([
      sph(0.046,V(sgn*0.004,-0.030,0.040),1.0,0.72,1.55,14,10),
      sph(0.040,V(sgn*0.006,-0.032,0.110),1.15,0.62,1.0,14,10),
      sph(0.036,V(0,-0.010,-0.010),0.95,1.0,1.0,12,10),
    ]),mats.shoe);
    shoe.add(upper);
    const soleG=new THREE.BoxGeometry(0.092,0.026,0.235); soleG.translate(sgn*0.005,-0.060,0.062);
    const heelG=new THREE.BoxGeometry(0.086,0.020,0.075); heelG.translate(sgn*0.004,-0.048,-0.030);
    shoe.add(new THREE.Mesh(merge([soleG,heelG]),mats.shoeSole));
    const strapG=new THREE.BoxGeometry(0.094,0.012,0.026); strapG.translate(sgn*0.005,-0.018,0.040);
    shoe.add(new THREE.Mesh(strapG,mats.shoeAccent));
    fg.add(shoe);
    feet[s]={fg,shoe,footMesh};
  }

  // ------------------------------------------------------------------ shorts
  const shortsGrp=new THREE.Group();
  const shortsLofts=[];
  {
    const l1=new Loft([A('torsoC0'),A('hipSideLow.L'),A('thighUp.L'),A('thighFront.L')],{
      rings:12,radial:14,hint:'lat',sideSign:1,
      profile:(t)=>{const r=0.118-0.028*sm(t);return [r*1.06,r*1.02];},
      offset:(t)=>[0,0.006]});
    const m1=new THREE.Mesh(l1.geom,mats.cloth); m1.frustumCulled=false; m1.userData={kind:'skin',noSelect:true};
    const l2=new Loft([A('torsoC0'),A('hipSideLow.R'),A('thighUp.R'),A('thighFront.R')],{
      rings:12,radial:14,hint:'lat',sideSign:-1,
      profile:(t)=>{const r=0.118-0.028*sm(t);return [r*1.06,r*1.02];},
      offset:(t)=>[0,0.006]});
    const m2=new THREE.Mesh(l2.geom,mats.cloth); m2.frustumCulled=false; m2.userData={kind:'skin',noSelect:true};
    // waist band
    const l3=new Loft([A('torsoC1'),A('torsoC2')],{rings:5,radial:16,hint:'lat',
      profile:(t,ctx)=>{const e=ctx.extra||{brace:0};const b=1+e.brace*0.03;return [(0.146)*b,(0.106)*b];}});
    const m3=new THREE.Mesh(l3.geom,mats.clothDark); m3.frustumCulled=false; m3.userData={kind:'skin',noSelect:true};
    shortsGrp.add(m1,m2,m3);
    shortsLofts.push({loft:l1,mesh:m1},{loft:l2,mesh:m2},{loft:l3,mesh:m3,extraFn:()=>({brace:rig.brace||0})});
  }

  // belt (lifting belt) - part of the normal view kit
  const beltLoft=new Loft([A('torsoC1'),A('torsoC2')],{rings:6,radial:18,hint:'lat',
    profile:(t,ctx)=>{const e=ctx.extra||{brace:0};const b=1+e.brace*0.035;
      return [(0.152+0.006*Math.sin(Math.PI*t))*b,(0.112+0.006*Math.sin(Math.PI*t))*b];}});
  const beltMesh=new THREE.Mesh(beltLoft.geom,mats.belt); beltMesh.frustumCulled=false;
  beltMesh.userData={kind:'skin',noSelect:true};
  shortsGrp.add(beltMesh);
  group.add(shortsGrp);

  // collect every mesh so the layer system can fade the whole body surface
  const allMeshes=[];
  group.traverse(o=>{ if(o.isMesh) allMeshes.push(o); });
  head.traverse(o=>{ if(o.isMesh) allMeshes.push(o); });
  jawGrp.traverse(o=>{ if(o.isMesh) allMeshes.push(o); });
  for(const s of ['L','R']){ hands[s].hg.traverse(o=>{ if(o.isMesh) allMeshes.push(o); });
                             feet[s].fg.traverse(o=>{ if(o.isMesh) allMeshes.push(o); }); }
  const api={
    group, head, jawGrp, hands, feet, meshes:allMeshes,
    calibrate(){ rig.update(); for(const L of lofts) L.loft.calibrate(); for(const L of shortsLofts) L.loft.calibrate(); beltLoft.calibrate(); },
    update(state){
      rig._elbowAng=state.elbowAng; rig._kneeAng=state.kneeAng; rig._ankleAng=state.ankleAng; rig._grip=state.grip;
      for(const L of lofts){
        const extra=L.extraFn?L.extraFn():null;
        const bulge=1;
        L.loft.update(bulge,0,extra);
      }
      for(const L of shortsLofts){ const extra=L.extraFn?L.extraFn():null; L.loft.update(1,0,extra); }
      beltLoft.update(1,0,{brace:rig.brace||0});
      // hand grip
      for(const s of ['L','R']){
        const g=state.grip?state.grip[s]:0.6;
        hands[s].fingers.rotation.x=-g*1.25;
        hands[s].th1.rotation.x=-0.4-g*0.5;
        hands[s].th2.rotation.x=-0.5-g*0.6;
      }
    }
  };
  return api;
}
