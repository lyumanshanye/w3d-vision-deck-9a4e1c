// rig.js - articulated skeleton hierarchy, anatomical anchors, IK + pose solver
import * as THREE from 'three';

const X = new THREE.Vector3(1,0,0), Y = new THREE.Vector3(0,1,0), Z = new THREE.Vector3(0,0,1);
const DOWN = new THREE.Vector3(0,-1,0);
const D2R = Math.PI/180, R2D = 180/Math.PI;

// --------------------------------------------------------------- joint tree
// [name, parent, x, y, z]  rest pose: standing, facing +Z, arms at sides, palms forward
const TREE = [
  ['pelvis',   null,     0,      0,      0     ],
  ['spine1',  'pelvis',  0,      0.060, -0.004 ],   // L4/L5
  ['spine2',  'spine1',  0,      0.110,  0.002 ],   // T12
  ['spine3',  'spine2',  0,      0.110,  0.010 ],   // T8   (ribcage parent)
  ['chest',   'spine3',  0,      0.160,  0.006 ],   // T1/C7
  ['neck',    'chest',   0,      0.062,  0.006 ],   // C4
  ['head',    'neck',    0,      0.078,  0.012 ],   // atlanto-occipital joint
  ['jaw',     'head',    0,     -0.026,  0.024 ],
  ['clavL',   'chest',   0.024,  0.014,  0.050 ],
  ['clavR',   'chest',  -0.024,  0.014,  0.050 ],
  ['scapL',   'clavL',   0.098, -0.032, -0.068 ],
  ['scapR',   'clavR',  -0.098, -0.032, -0.068 ],
  ['shL',     'scapL',   0.056,  0.016,  0.010 ],
  ['shR',     'scapR',  -0.056,  0.016,  0.010 ],
  ['elbL',    'shL',     0.016, -0.300, -0.008 ],
  ['elbR',    'shR',    -0.016, -0.300, -0.008 ],
  ['pronL',   'elbL',    0,      0,      0     ],
  ['pronR',   'elbR',    0,      0,      0     ],
  ['wristL',  'pronL',  -0.006, -0.252,  0.010 ],
  ['wristR',  'pronR',   0.006, -0.252,  0.010 ],
  ['handL',   'wristL',  0.002, -0.030,  0.004 ],
  ['handR',   'wristR', -0.002, -0.030,  0.004 ],
  ['hipL',    'pelvis',  0.094, -0.058,  0.000 ],
  ['hipR',    'pelvis', -0.094, -0.058,  0.000 ],
  ['kneeL',   'hipL',    0.004, -0.438,  0.000 ],
  ['patL',    'hipL',    0.002, -0.398,  0.050 ],
  ['patR',    'hipR',   -0.002, -0.398,  0.050 ],
  ['kneeR',   'hipR',   -0.004, -0.438,  0.000 ],
  ['ankleL',  'kneeL',  -0.006, -0.424,  0.000 ],
  ['ankleR',  'kneeR',   0.006, -0.424,  0.000 ],
  ['footL',   'ankleL',  0.000, -0.020,  0.030 ],
  ['footR',   'ankleR',  0.000, -0.020,  0.030 ],
];

// leg segment lengths (must match tree offsets)
export const THIGH = 0.438, SHANK = 0.424, UPPER_ARM = 0.300, FOREARM = 0.252;

// --------------------------------------------------------------- anchors
// [id, jointBase, x,y,z, mirror]
const ANCHORS = [
  ['psis','pelvis', 0.052, 0.092,-0.072, 1],
  ['asis','pelvis', 0.112, 0.070, 0.058, 1],
  ['iliacCrest','pelvis', 0.140, 0.112,-0.014, 1],
  ['iliacFossa','pelvis', 0.096, 0.046, 0.004, 1],
  ['aiis','pelvis', 0.082, 0.012, 0.076, 1],
  ['acetabulum','pelvis', 0.094,-0.058, 0.000, 1],
  ['pubicTub','pelvis', 0.020,-0.072, 0.076, 1],
  ['pubicCrest','pelvis', 0.036,-0.082, 0.068, 1],
  ['ischialTub','pelvis', 0.054,-0.116,-0.046, 1],
  ['sacrumLat','pelvis', 0.034, 0.030,-0.084, 1],
  ['sacrumTop','pelvis', 0.000, 0.098,-0.080, 0],
  ['coccyx','pelvis', 0.000,-0.028,-0.090, 0],
  ['l5Transverse','spine1', 0.048, 0.000,-0.018, 1],
  ['l5Spinous','spine1', 0.000,-0.014,-0.072, 0],
  ['l1Transverse','spine2', 0.044,-0.032,-0.020, 1],
  ['t12Transverse','spine2', 0.046, 0.008,-0.020, 1],
  ['t12Spinous','spine2', 0.000,-0.012,-0.070, 0],
  ['t10Spinous','spine3', 0.000,-0.060,-0.078, 0],
  ['t8Transverse','spine3', 0.048,-0.012,-0.022, 1],
  ['t6Spinous','spine3', 0.000, 0.030,-0.080, 0],
  ['t4Spinous','chest', 0.000,-0.090,-0.082, 0],
  ['t2Spinous','chest', 0.000,-0.030,-0.084, 0],
  ['c7Spinous','chest', 0.000, 0.010,-0.086, 0],
  ['c4Transverse','neck', 0.030, 0.010,-0.026, 1],
  ['c2Transverse','neck', 0.034, 0.050,-0.020, 1],
  // rib cage
  ['rib1Lat','ribcage', 0.096, 0.150,-0.012, 1],
  ['rib3Lat','ribcage', 0.150, 0.112, 0.028, 1],
  ['rib5Lat','ribcage', 0.162, 0.072, 0.050, 1],
  ['rib7Lat','ribcage', 0.166, 0.028, 0.058, 1],
  ['rib9Lat','ribcage', 0.156,-0.018, 0.052, 1],
  ['rib10Lat','ribcage', 0.140,-0.050, 0.036, 1],
  ['costalMargin','ribcage', 0.086,-0.078, 0.086, 1],
  ['xiphoid','ribcage', 0.000,-0.052, 0.106, 0],
  ['sternumMid','ribcage', 0.000, 0.040, 0.112, 0],
  ['manubrium','ribcage', 0.000, 0.106, 0.100, 0],
  ['sternalAngle','ribcage', 0.000, 0.074, 0.112, 0],
  ['ribBack6','ribcage', 0.070, 0.050,-0.078, 1],
  // head / neck
  ['occiput','head', 0.000, 0.030,-0.076, 0],
  ['occiputLat','head', 0.030, 0.014,-0.074, 1],
  ['mastoid','head', 0.046,-0.016,-0.022, 1],
  ['temporalSq','head', 0.074, 0.052,-0.010, 1],
  ['zygomatic','head', 0.060, 0.002, 0.046, 1],
  ['mandibleAng','jaw', 0.048,-0.014,-0.028, 1],
  ['mandibleBody','jaw', 0.026,-0.022, 0.034, 1],
  ['chin','jaw', 0.000,-0.026, 0.068, 0],
  ['hyoid','neck', 0.000,-0.010, 0.046, 0],
  ['larynx','neck', 0.000,-0.034, 0.048, 0],
  ['sternoNotch','ribcage', 0.000, 0.128, 0.096, 0],
  ['throat','neck', 0.000, 0.020, 0.036, 0],
  // scapula
  ['acromion','scap', 0.048, 0.020, 0.046, 1],
  ['scapSpine','scap', 0.016, 0.006,-0.006, 1],
  ['scapSupAngle','scap',-0.046, 0.050,-0.028, 1],
  ['scapMedial','scap',-0.056,-0.024,-0.034, 1],
  ['scapInfAngle','scap',-0.036,-0.104,-0.022, 1],
  ['coracoid','scap', 0.048,-0.004, 0.060, 1],
  ['glenoid','scap', 0.056, 0.014, 0.012, 1],
  ['supraspinFossa','scap', 0.004, 0.034,-0.036, 1],
  ['infraspinFossa','scap', 0.000,-0.044,-0.042, 1],
  ['subscapFossa','scap', 0.010,-0.040,-0.004, 1],
  // humerus (shoulder node)
  ['humHead','sh', 0.000, 0.000, 0.000, 1],
  ['greaterTub','sh', 0.030,-0.036, 0.004, 1],
  ['lesserTub','sh', 0.008,-0.050, 0.026, 1],
  ['bicipitalGroove','sh', 0.020,-0.100, 0.019, 1],
  ['latCrest','sh', 0.018,-0.108, 0.008, 1],
  ['deltoidTub','sh', 0.030,-0.150, 0.000, 1],
  ['medialEpicond','sh',-0.024,-0.284, 0.000, 1],
  ['lateralEpicond','sh', 0.028,-0.284,-0.004, 1],
  ['latSupraRidge','sh', 0.030,-0.240,-0.002, 1],
  ['olecranonFossa','sh', 0.000,-0.278,-0.024, 1],
  ['humMidAnt','sh', 0.006,-0.150, 0.020, 1],
  // forearm (elbow node)
  ['olecranon','elb', 0.002, 0.012,-0.026, 1],
  ['coronoid','elb',-0.004,-0.030, 0.012, 1],
  ['radialHead','pron', 0.024,-0.012, 0.000, 1],
  ['radialTub','pron', 0.014,-0.042, 0.010, 1],
  ['ulnarShaftMid','elb',-0.002,-0.130,-0.010, 1],
  ['radialShaftMid','pron', 0.020,-0.130, 0.002, 1],
  ['ulnarStyloid','wrist', 0.004,-0.004,-0.012, 1],
  ['radialStyloid','wrist', 0.028,-0.002, 0.002, 1],
  ['radialTuberosity2','pron', 0.016,-0.052, 0.010, 1],
  ['pisiform','wrist',-0.002, 0.004,-0.006, 1],
  // hand
  ['carpus','hand', 0.002, 0.006, 0.000, 1],
  ['mc2Base','hand', 0.016,-0.044, 0.004, 1],
  ['mc5Base','hand',-0.018,-0.042,-0.002, 1],
  ['mc3Head','hand', 0.014,-0.100, 0.006, 1],
  ['digit2Tip','hand', 0.018,-0.170, 0.010, 1],
  ['digit5Tip','hand',-0.020,-0.156,-0.004, 1],
  ['thumbTip','hand', 0.034,-0.082, 0.028, 1],
  ['palmCenter','hand', 0.000,-0.062, 0.004, 1],
  // femur (hip node)
  ['greaterTroch','hip', 0.056,-0.034,-0.012, 1],
  ['lesserTroch','hip',-0.028,-0.080,-0.016, 1],
  ['glutealTub','hip', 0.012,-0.136,-0.036, 1],
  ['lineaAsperaProx','hip', 0.006,-0.192,-0.034, 1],
  ['lineaAsperaMid','hip', 0.004,-0.282,-0.032, 1],
  ['lineaAsperaDist','hip', 0.006,-0.360,-0.028, 1],
  ['adductorTub','hip',-0.018,-0.410,-0.020, 1],
  ['latFemCondyle','hip', 0.042,-0.426,-0.006, 1],
  ['medFemCondyle','hip',-0.042,-0.426,-0.006, 1],
  ['latSupracond','hip', 0.044,-0.390, 0.000, 1],
  ['medSupracond','hip',-0.044,-0.390, 0.000, 1],
  ['intercondFossa','hip', 0.000,-0.418,-0.026, 1],
  ['femMidAnt','hip', 0.002,-0.220, 0.030, 1],
  ['femMidLat','hip', 0.040,-0.230, 0.006, 1],
  ['femMidMed','hip',-0.038,-0.230, 0.004, 1],
  // tibia / fibula (knee node)
  ['patellaTop','knee', 0.000,-0.012, 0.050, 1],
  ['patellaBot','knee', 0.000,-0.050, 0.046, 1],
  ['tibialTuberosity','knee', 0.000,-0.062, 0.044, 1],
  ['tibMedCondyle','knee',-0.032,-0.014, 0.000, 1],
  ['tibLatCondyle','knee', 0.032,-0.014, 0.000, 1],
  ['gerdysTub','knee', 0.036,-0.056, 0.008, 1],
  ['pesAnserinus','knee',-0.028,-0.078, 0.012, 1],
  ['fibularHead','knee', 0.040,-0.034,-0.010, 1],
  ['solealLine','knee',-0.006,-0.062,-0.026, 1],
  ['tibAntShaft','knee', 0.006,-0.190, 0.018, 1],
  ['tibPostShaft','knee',-0.004,-0.200,-0.020, 1],
  ['tibMedShaft','knee',-0.024,-0.230,-0.002, 1],
  ['fibShaftMid','knee', 0.034,-0.210,-0.012, 1],
  ['medialMall','ankle',-0.028, 0.004,-0.004, 1],
  ['lateralMall','ankle', 0.034, 0.000,-0.010, 1],
  // foot (ankle node local)
  ['calcaneus','ankle', 0.000,-0.034,-0.050, 1],
  ['achillesIns','ankle', 0.000,-0.024,-0.056, 1],
  ['sustentaculum','ankle',-0.020,-0.046,-0.024, 1],
  ['navicular','ankle',-0.012,-0.054, 0.046, 1],
  ['medCuneiform','ankle',-0.016,-0.060, 0.072, 1],
  ['met1Base','ankle',-0.018,-0.064, 0.096, 1],
  ['met1Head','ankle',-0.020,-0.068, 0.138, 1],
  ['met5Base','ankle', 0.034,-0.058, 0.054, 1],
  ['met5Head','ankle', 0.040,-0.066, 0.122, 1],
  ['toeTip','ankle', 0.006,-0.068, 0.186, 1],
  ['toe2Tip','ankle',-0.004,-0.070, 0.196, 1],
  ['plantarAponeur','ankle', 0.004,-0.070, 0.088, 1],
  ['cuboid','ankle', 0.026,-0.058, 0.046, 1],
  // --- added: posterior humerus, extra ribs, abdominal wall, patella, fascia
  ['humMidPost','sh', 0.002,-0.150,-0.028, 1],
  ['humDistPost','sh', 0.002,-0.240,-0.026, 1],
  ['humMidMed','sh',-0.014,-0.160,-0.010, 1],
  ['rib2Lat','ribcage', 0.128, 0.132, 0.010, 1],
  ['rib4Lat','ribcage', 0.157, 0.094, 0.040, 1],
  ['rib6Lat','ribcage', 0.165, 0.050, 0.055, 1],
  ['rib8Lat','ribcage', 0.162, 0.004, 0.056, 1],
  ['ribBack3','ribcage', 0.062, 0.108,-0.070, 1],
  ['ribBack9','ribcage', 0.072,-0.010,-0.076, 1],
  ['abUpper','abdomen', 0.030, 0.092, 0.090, 1],
  ['abMid','abdomen', 0.034, 0.012, 0.098, 1],
  ['abLow','abdomen', 0.036,-0.068, 0.092, 1],
  ['obliqueUp','abdomen', 0.100, 0.058, 0.066, 1],
  ['obliqueMid','abdomen', 0.116,-0.016, 0.056, 1],
  ['obliqueLow','abdomen', 0.104,-0.070, 0.040, 1],
  ['transverseWall','abdomen', 0.108,-0.040, 0.020, 1],
  ['diaphragmDome','abdomen', 0.000, 0.150, 0.030, 0],
  ['diaphragmRim','abdomen', 0.120, 0.120, 0.020, 1],
  ['thoracolumbar','spine2', 0.052,-0.030,-0.062, 1],
  ['nuchalLig','neck', 0.000, 0.030,-0.056, 0],
  ['c7Transverse','chest', 0.032, 0.006,-0.030, 1],
  ['patellaBase','pat', 0.000, 0.021, 0.004, 1],
  ['patellaApex','pat', 0.000,-0.023, 0.000, 1],
  ['patellaMid','pat', 0.000, 0.000, 0.014, 1],
  ['scalpTop','head', 0.000, 0.190,-0.010, 0],
  ['inion','head', 0.000, 0.088,-0.076, 0],
  ['templePt','head', 0.072, 0.098,-0.020, 1],
  ['latPec','ribcage', 0.130, 0.090, 0.070, 1],
  ['clavAcrom','clav', 0.146,-0.026,-0.070, 1],
  // --- skin surface control anchors
  ['perineum','pelvis', 0.000,-0.108, 0.012, 0],
  ['gluteBack','pelvis', 0.076,-0.052,-0.088, 1],
  ['hipSide','pelvis', 0.146, 0.030, 0.000, 1],
  ['waistSide','abdomen', 0.142, 0.000, 0.004, 1],
  ['bellyBtn','abdomen', 0.000,-0.030, 0.106, 0],
  ['abCenterLow','abdomen', 0.000,-0.072, 0.098, 0],
  ['abCenterMid','abdomen', 0.000, 0.008, 0.104, 0],
  ['abCenterUp','abdomen', 0.000, 0.090, 0.088, 0],
  ['pecNipple','ribcage', 0.056, 0.052, 0.104, 1],
  ['chestSide','ribcage', 0.168, 0.060, 0.012, 1],
  ['shoulderTop','scap', 0.040, 0.030, 0.020, 1],
  ['armpit','scap', 0.046,-0.030, 0.030, 1],
  ['armSkinMid','sh', 0.006,-0.150, 0.000, 1],
  ['forearmSkinMid','elb', 0.010,-0.130, 0.000, 1],
  ['calfBack','knee', 0.000,-0.170,-0.040, 1],
  ['shinFront','knee', 0.004,-0.200, 0.030, 1],
  ['thighFront','hip', 0.004,-0.210, 0.048, 1],
  ['thighBack','hip', 0.000,-0.220,-0.046, 1],
  ['heelBack','ankle', 0.000,-0.040,-0.062, 1],
  ['toeEnd','ankle', 0.006,-0.062, 0.200, 1],
  ['neckFront','neck', 0.000,-0.010, 0.052, 0],
  ['neckBack','neck', 0.000, 0.000,-0.058, 0],
  ['jawSkin','jaw', 0.000,-0.036, 0.030, 0],
  ['faceFront','head', 0.000, 0.060, 0.086, 0],
  ['crownTop','head', 0.000, 0.198,-0.016, 0],
  // --- body-surface centreline anchors (skin lofts)
  ['torsoC0','pelvis', 0.000,-0.030, 0.006, 0],
  ['torsoC1','abdomen', 0.000,-0.062, 0.012, 0],
  ['torsoC2','abdomen', 0.000, 0.014, 0.014, 0],
  ['torsoC3','ribcage', 0.000,-0.046, 0.010, 0],
  ['torsoC4','ribcage', 0.000, 0.048, 0.004, 0],
  ['torsoC5','chest', 0.000, 0.016,-0.002, 0],
  ['neckBase','chest', 0.000, 0.052, 0.006, 0],
  ['neckSide','chest', 0.058, 0.036,-0.004, 1],
  ['neckMid','neck', 0.000, 0.020, 0.004, 0],
  ['headBase','head', 0.000, 0.006,-0.006, 0],
  ['hipSideLow','pelvis', 0.132,-0.030, 0.002, 1],
  ['groinL','pelvis', 0.062,-0.098, 0.030, 1],
  ['gluteLow','pelvis', 0.072,-0.098,-0.070, 1],
  ['thighUp','hip', 0.012,-0.060, 0.012, 1],
  ['thighLow','hip', 0.006,-0.330, 0.006, 1],
  ['kneeFront','knee', 0.000,-0.020, 0.050, 1],
  ['shankUp','knee', 0.000,-0.080,-0.004, 1],
  ['shankLow','ankle', 0.000, 0.010, 0.000, 1],
  ['shoulderCap','scap', 0.052, 0.006, 0.006, 1],
  ['chestWall','ribcage', 0.108, 0.088, 0.058, 1],
];




const _v1=new THREE.Vector3(), _v2=new THREE.Vector3(), _v3=new THREE.Vector3();
const _v4=new THREE.Vector3(), _v5=new THREE.Vector3(), _v6=new THREE.Vector3();
const _q1=new THREE.Quaternion(), _q2=new THREE.Quaternion(), _q3=new THREE.Quaternion();
const _m1=new THREE.Matrix4(), _m2=new THREE.Matrix4();
const _e1=new THREE.Euler();

export class Rig {
  constructor(){
    this.joints = {}; this.anchors = {}; this.nodes = [];
    this.root = new THREE.Object3D(); this.root.name='root';
    const byName = {};
    for (const [name,parent,x,y,z] of TREE){
      const o = new THREE.Object3D();
      o.name=name; o.position.set(x,y,z);
      o.userData.rest = new THREE.Vector3(x,y,z);
      byName[name]=o;
      if (parent) byName[parent].add(o); else this.root.add(o);
      this.joints[name]=o; this.nodes.push(o);
    }
    this.ribcage = new THREE.Object3D(); this.ribcage.name='ribcage';
    byName.spine3.add(this.ribcage); this.joints.ribcage=this.ribcage; this.nodes.push(this.ribcage);
    this.abdomen = new THREE.Object3D(); this.abdomen.name='abdomen';
    byName.spine2.add(this.abdomen); this.joints.abdomen=this.abdomen; this.nodes.push(this.abdomen);

    for (const [id,jn,x,y,z,mirror] of ANCHORS){
      const mk=(name,sx)=>{
        const a=new THREE.Object3D(); a.name=name; a.position.set(x*sx,y,z);
        let host = null;
        if (jn==='ribcage') host=this.ribcage;
        else if (jn==='abdomen') host=this.abdomen;
        else if (mirror){ host = byName[jn+(sx>0?'L':'R')] || byName[jn]; }
        else host = byName[jn];
        if(!host) throw new Error('anchor host missing: '+jn+' for '+id);
        host.add(a); this.anchors[name]=a; this.nodes.push(a);
      };
      if (mirror){ mk(id+'.L',1); mk(id+'.R',-1); } else mk(id,1);
    }
    this.handCtrl = {L:null,R:null};
    this.telemetry = {};
    this.fingerCurl = {L:0,R:0};
  }
  addAnchor(name, jointName, x,y,z){
    const host = this.joints[jointName];
    if(!host) throw new Error('no joint '+jointName);
    const a=new THREE.Object3D(); a.name=name; a.position.set(x,y,z);
    host.add(a); this.anchors[name]=a; this.nodes.push(a); return a;
  }
  worldPos(id,out){ const a=this.anchors[id]; if(!a) throw new Error('no anchor '+id); return a.getWorldPosition(out||new THREE.Vector3()); }
  jointWorld(name,out){ return this.joints[name].getWorldPosition(out||new THREE.Vector3()); }

  defaultPose(){
    const arm=()=>({shFlex:5,shAbd:7,shRot:0,elbow:8,pron:0,wristExt:0,wristDev:0,grip:0.1,
                    scapPro:null,scapEle:null,scapRot:null,pole:null,poleSide:1});
    const leg=()=>({hipAbd:4,hipRot:6,toeOut:11,ik:null});
    return {
      rootX:0, rootY:0.99, rootZ:0, rootRotX:0, rootRotY:0, rootRotZ:0,
      pelvisTilt:0, pelvisRotY:0, pelvisList:0,
      lumbarFlex:-6, lumbarSide:0, lumbarTwist:0,
      thoracicFlex:4, thoracicSide:0, thoracicTwist:0,
      cervicalFlex:-4, cervicalSide:0, headFlex:2, headYaw:0, jaw:0,
      breath:0, brace:0,
      arm:{L:arm(),R:arm()},
      leg:{L:leg(),R:leg()},
      footFlat:true
    };
  }

  // ---- core pose application (no IK) -------------------------------------
  applyPose(p){
    const J=this.joints;
    J.pelvis.position.set(p.rootX,p.rootY,p.rootZ);
    _e1.set(p.rootRotX + p.pelvisTilt*D2R, p.rootRotY + p.pelvisRotY*D2R, p.rootRotZ + p.pelvisList*D2R,'YXZ');
    J.pelvis.quaternion.setFromEuler(_e1);
    J.pelvis.updateMatrixWorld(true);

    const lum=p.lumbarFlex*D2R, tho=p.thoracicFlex*D2R;
    J.spine1.rotation.set(lum*0.42, p.lumbarTwist*D2R*0.30, p.lumbarSide*D2R*0.5);
    J.spine2.rotation.set(lum*0.58+tho*0.22, p.lumbarTwist*D2R*0.40+p.thoracicTwist*D2R*0.30, p.lumbarSide*D2R*0.5);
    J.spine3.rotation.set(tho*0.42, p.thoracicTwist*D2R*0.40, p.thoracicSide*D2R*0.6);
    J.chest.rotation.set(tho*0.36 - p.cervicalFlex*D2R*0.20, p.thoracicTwist*D2R*0.30, p.thoracicSide*D2R*0.4);
    J.neck.rotation.set(p.cervicalFlex*D2R*0.80, p.headYaw*D2R*0.25, p.cervicalSide*D2R*0.7);
    J.head.rotation.set(p.headFlex*D2R + p.cervicalFlex*D2R*0.20, p.headYaw*D2R*0.75, 0);
    J.jaw.rotation.set(p.jaw*D2R*0.9,0,0);

    const br=p.breath, bz=p.brace;
    this.ribcage.rotation.x = -br*0.05;
    this.ribcage.scale.set(1+br*0.026+bz*0.020, 1+br*0.014, 1+br*0.032+bz*0.026);
    this.abdomen.scale.set(1+bz*0.050+br*0.018, 1+br*0.010, 1+bz*0.062+br*0.026);
    this.breath=br; this.brace=bz;

    for (const side of ['L','R']){
      const s = side==='L'?1:-1;
      const a=p.arm[side];
      const clav=J['clav'+side], scap=J['scap'+side];
      const ab=a.shAbd*D2R, fl=a.shFlex*D2R;
      const scapRot = a.scapRot!==null&&a.scapRot!==undefined ? a.scapRot : (0.34*Math.max(0,ab)+0.16*Math.max(0,fl)*D2R*0+0.10*Math.max(0,fl));
      const scapPro = a.scapPro!==null&&a.scapPro!==undefined ? a.scapPro : (0.20*Math.max(0,fl) - 0.16*Math.max(0,-fl));
      const scapEle = a.scapEle!==null&&a.scapEle!==undefined ? a.scapEle : 0.5*Math.max(0,ab-1.1);
      clav.position.copy(clav.userData.rest); clav.position.y += scapEle*0.014;
      clav.rotation.set(-scapPro*0.10, 0, s*(0.04 + scapRot*0.42 + scapEle*0.35));
      scap.position.copy(scap.userData.rest);
      scap.position.z += scapPro*0.032; scap.position.x += s*scapPro*0.008; scap.position.y -= scapEle*0.012;
      _e1.set(-0.10-scapPro*0.45, -s*(0.10+scapPro*0.30), s*scapRot,'XYZ');
      scap.quaternion.setFromEuler(_e1);

      const sh=J['sh'+side];
      _q1.setFromAxisAngle(Z,s*ab); _q2.setFromAxisAngle(X,-fl); _q3.setFromAxisAngle(Y,s*a.shRot*D2R);
      sh.quaternion.copy(_q1).multiply(_q2).multiply(_q3);
      J['elb'+side].rotation.set(-a.elbow*D2R, 0, 0);
      J['pron'+side].rotation.set(0, -s*a.pron*D2R, 0);
      J['wrist'+side].rotation.set(a.wristExt*D2R, 0, -s*a.wristDev*D2R);
      if(this.handCtrl[side]) this.handCtrl[side](a.grip);
      if (this.handCtrl[side]) this.handCtrl[side](a.grip);
    }
    return this;
  }

  // ---- leg IK: place ankle at world target, feet flat on floor ------------
  solveLegs(p, footTargets){
    const J=this.joints, pelvis=J.pelvis;
    pelvis.updateMatrixWorld(true);
    _m1.copy(pelvis.matrixWorld).invert();
    const dmax = THIGH+SHANK-0.004, dmin = Math.abs(THIGH-SHANK)+0.02;
    // reachability correction on pelvis position (keeps feet planted)
    let cx=0,cy=0,cz=0,n=0;
    for(const side of ['L','R']){
      const hip=J['hip'+side];
      _v1.copy(hip.position);                       // hip in pelvis frame
      _v2.copy(footTargets[side]).applyMatrix4(_m1); // ankle target in pelvis frame
      _v3.subVectors(_v2,_v1);
      const d=_v3.length();
      if(d>dmax){
        const k=(d-dmax)/d;
        // move pelvis toward ankle in world space by k*_v3 (converted to world dir)
        _v4.copy(_v3).applyQuaternion(pelvis.quaternion).multiplyScalar(k);
        cx+=_v4.x;cy+=_v4.y;cz+=_v4.z;n++;
      }
    }
    if(n){ pelvis.position.x+=cx/n; pelvis.position.y+=cy/n; pelvis.position.z+=cz/n;
           pelvis.updateMatrixWorld(true); _m1.copy(pelvis.matrixWorld).invert(); }

    for(const side of ['L','R']){
      const s = side==='L'?1:-1;
      const hip=J['hip'+side], knee=J['knee'+side], ankle=J['ankle'+side];
      _v1.copy(hip.position);
      _v2.copy(footTargets[side]).applyMatrix4(_m1);
      _v3.subVectors(_v2,_v1);
      let d=_v3.length();
      d=Math.min(dmax,Math.max(dmin,d));
      _v3.normalize();
      const ca=(THIGH*THIGH+d*d-SHANK*SHANK)/(2*THIGH*d);
      const a=Math.acos(Math.max(-1,Math.min(1,ca)));
      // pole: knee points forward (+Z of pelvis frame) and slightly out
      _v4.set(s*0.10,0,1).normalize();
      _v5.copy(_v3).multiplyScalar(-_v4.dot(_v3)).add(_v4);
      if(_v5.lengthSq()<1e-8) _v5.set(0,0,1);
      _v5.normalize();
      // thigh dir = v3 rotated by +a about axis (v3 x v5)  -> toward the pole
      _v6.crossVectors(_v3,_v5).normalize();
      _q1.setFromAxisAngle(_v6, a);
      const thighDir=_v4.copy(_v3).applyQuaternion(_q1);   // unit
      // hip quaternion: align DOWN->thighDir, then twist about thigh axis
      _q2.setFromUnitVectors(DOWN,thighDir);
      _q3.setFromAxisAngle(Y, s*(p.leg[side].hipRot||0)*D2R);
      hip.quaternion.copy(_q2).multiply(_q3);
      // knee position (pelvis frame)
      _v5.copy(_v1).addScaledVector(thighDir,THIGH);
      // shank dir in pelvis frame
      _v6.subVectors(_v2,_v5).normalize();
      // express in thigh (hip) frame
      hip.updateMatrixWorld(true);
      _q1.copy(hip.quaternion).invert();
      const shankLocal=_v6.clone().applyQuaternion(_q1);
      knee.quaternion.setFromUnitVectors(DOWN,shankLocal);
      // ankle: keep sole flat & on the floor
      knee.updateMatrixWorld(true);
      ankle.quaternion.identity(); ankle.updateMatrixWorld(true);
      if(p.footFlat!==false){
        ankle.getWorldQuaternion(_q1);
        _q2.setFromAxisAngle(Y, (p.leg[side].toeOut||10)*D2R);
        ankle.quaternion.copy(_q1.invert().multiply(_q2));
      } else {
        ankle.rotation.set(-(p.leg[side].ankle||0)*D2R,0,0);
      }
      ankle.updateMatrixWorld(true);
    }
    return this;
  }

  // ---- arm IK: place wrist at world target --------------------------------
  solveArm(side, wristTargetWorld, poleDirWorld, opts={}){
    const J=this.joints, s = side==='L'?1:-1;
    const sh=J['sh'+side], elb=J['elb'+side], pron=J['pron'+side], wrist=J['wrist'+side];
    sh.parent.updateWorldMatrix(true,false);
    const parentWorldQ=new THREE.Quaternion(); sh.parent.getWorldQuaternion(parentWorldQ);
    const S=sh.getWorldPosition(_v1.clone());
    const T=_v2.copy(wristTargetWorld);
    let d=S.distanceTo(T);
    const dmax=UPPER_ARM+FOREARM-0.004, dmin=Math.abs(UPPER_ARM-FOREARM)+0.02;
    d=Math.min(dmax,Math.max(dmin,d));
    _v3.subVectors(T,S); const dl=_v3.length()||1e-6; _v3.divideScalar(dl);
    _v3.multiplyScalar(d);                     // clamped vector
    T.copy(S).add(_v3); _v3.normalize();
    const ca=(UPPER_ARM*UPPER_ARM+d*d-FOREARM*FOREARM)/(2*UPPER_ARM*d);
    const a=Math.acos(Math.max(-1,Math.min(1,ca)));
    const pole=_v4.copy(poleDirWorld).normalize();
    _v5.copy(_v3).multiplyScalar(-pole.dot(_v3)).add(pole);
    if(_v5.lengthSq()<1e-9) _v5.set(0,0,1).addScaledVector(_v3,-_v3.z);
    _v5.normalize();
    _v6.crossVectors(_v3,_v5).normalize();
    _q1.setFromAxisAngle(_v6, (opts.elbowSign||-1)*a);
    const upDir=_v4.copy(_v3).applyQuaternion(_q1).normalize();
    // shoulder world quaternion: align DOWN -> upDir, plus axial twist
    _q2.setFromUnitVectors(DOWN,upDir);
    const twist=(opts.twist||0)*D2R;
    _q3.setFromAxisAngle(Y,s*twist);
    const shWorldQ=_q2.multiply(_q3);
    sh.quaternion.copy(parentWorldQ.clone().invert().multiply(shWorldQ));
    sh.updateMatrixWorld(true);
    // elbow
    const E=elb.getWorldPosition(_v5.clone());
    const foreDir=_v6.subVectors(T,E).normalize();
    _q1.copy(shWorldQ).invert();
    const foreLocal=foreDir.clone().applyQuaternion(_q1);
    elb.quaternion.setFromUnitVectors(DOWN,foreLocal);
    elb.updateMatrixWorld(true);
    // pronation + wrist
    pron.rotation.set(0,-s*((opts.pron||0)*D2R),0);
    pron.updateMatrixWorld(true);
    // wrist orientation: align hand so palm faces the grip direction
    if (opts.handQ){
      pron.getWorldQuaternion(_q1);
      wrist.quaternion.copy(_q1.invert().multiply(opts.handQ));
    } else {
      wrist.rotation.set((opts.wristExt||0)*D2R,0,-s*(opts.wristDev||0)*D2R);
    }
    wrist.updateMatrixWorld(true);
    return {S:S.clone(),T:T.clone(),E:E.clone()};
  }

  update(){ this.root.updateMatrixWorld(true); }
}
