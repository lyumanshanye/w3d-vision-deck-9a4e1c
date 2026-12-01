// organs.js - major internal organs, parented to thorax / abdomen / pelvis / skull
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tubeFromPoints, catmullPoints, profile } from './core.js';

const V=(x,y,z)=>new THREE.Vector3(x,y,z);
function sph(r,p,sx=1,sy=1,sz=1,seg=16,rings=12){
  const g=new THREE.SphereGeometry(r,seg,rings); g.scale(sx,sy,sz); g.translate(p.x,p.y,p.z); return g;
}
function merge(p){ const g=mergeGeometries(p.filter(Boolean),false); g.computeBoundingSphere(); return g; }
function loft(c,div,rf,opts){ const pts=catmullPoints(c,div); return tubeFromPoints(pts,profile(pts.length,t=>rf(t)),opts||{radial:10}); }

export const ORGAN_INFO = {
  brain:{name:'Brain',latin:'Encephalon',note:'About 1.4 kg of tissue inside the cranium. Motor cortex drives every repetition; the cerebellum fine-tunes bar path and balance.'},
  heart:{name:'Heart',latin:'Cor',note:'Four-chambered pump between the lungs. Stroke volume and rate climb steeply during heavy lifts; the Valsalva brace briefly impedes venous return.'},
  lung:{name:'Lungs',latin:'Pulmones',note:'Right lung three lobes, left lung two (the cardiac notch). They inflate as the ribcage elevates and the diaphragm descends.'},
  diaphragm:{name:'Diaphragm',latin:'Diaphragma',note:'Dome-shaped sheet separating thorax from abdomen. Its descent with a closed glottis creates the intra-abdominal pressure that braces the spine.'},
  liver:{name:'Liver',latin:'Hepar',note:'Largest internal organ, under the right dome of the diaphragm. It mobilises glycogen for the working muscle.'},
  stomach:{name:'Stomach',latin:'Gaster',note:'Left upper quadrant, under the diaphragm; compressed by the brace against a full belt line.'},
  spleen:{name:'Spleen',latin:'Lien',note:'Behind the stomach at ribs 9–11; a blood reservoir.'},
  kidney:{name:'Kidneys',latin:'Renes',note:'Retroperitoneal at T12–L3, cushioned by perinephric fat. The left sits slightly higher than the right.'},
  intestine:{name:'Small intestine',latin:'Intestinum tenue',note:'Coiled duodenum, jejunum and ileum suspended by mesentery inside the abdominal cavity that the brace pressurises.'},
  colon:{name:'Large intestine',latin:'Intestinum crassum',note:'Caecum, ascending, transverse, descending and sigmoid colon framing the small bowel.'},
  bladder:{name:'Urinary bladder',latin:'Vesica urinaria',note:'Behind the pubic symphysis; emptying it before a heavy attempt keeps the brace effective.'},
  trachea:{name:'Trachea & oesophagus',latin:'Trachea · Oesophagus',note:'Airway in front of the vertebral column; the glottis closes against it during the Valsalva manoeuvre.'},
  aorta:{name:'Aorta & vena cava',latin:'Aorta · Vena cava inferior',note:'Great vessels running on the front of the vertebral column, pressed by intra-abdominal pressure.'},
};

export function buildOrgans(rig, mats){
  const out=[]; const J=rig.joints;
  const add=(id,parent,geo,pos,rot)=>{
    const m=new THREE.Mesh(geo, mats[id]||mats.organ);
    if(pos)m.position.copy(pos); if(rot)m.rotation.copy(rot);
    m.userData={kind:'organ',id,...ORGAN_INFO[id]};
    parent.add(m); out.push(m); return m;
  };
  const RC=rig.ribcage, AB=rig.abdomen;

  // ---- brain (inside skull)
  const br=[sph(0.070,V(0,0.122,-0.012),0.88,0.92,1.06,18,14)];
  for(let i=0;i<7;i++){ const a=-0.9+i*0.3; br.push(sph(0.014,V(Math.sin(a)*0.052,0.152+Math.cos(a)*0.012,-0.012+Math.cos(a)*0.03),1,0.8,1,8,6)); }
  br.push(sph(0.030,V(0,0.062,-0.036),1.1,0.8,1.0,12,10));   // brainstem/cerebellum
  br.push(sph(0.034,V(0,0.086,-0.052),1.0,0.8,0.9,12,10));   // cerebellum
  add('brain',J.head,merge(br));

  // ---- trachea / oesophagus
  add('trachea',J.neck,merge([
    loft([V(0,-0.030,0.030),V(0,-0.090,0.024),V(0,-0.150,0.016),V(0,-0.200,-0.002)],5,t=>0.0105,{radial:8}),
    loft([V(0,-0.030,0.006),V(0,-0.120,0.000),V(0,-0.220,-0.014)],4,t=>0.011,{radial:8}),
  ]));

  // ---- lungs (in ribcage frame; ribcage origin at T8)
  const lungMat=mats.lung;
  function lung(s){
    const p=[];
    p.push(sph(0.070,V(s*0.062,0.055,0.006),0.72,1.30,0.92,16,12));
    p.push(sph(0.062,V(s*0.066,-0.020,0.010),0.74,1.10,0.95,16,12));
    p.push(sph(0.045,V(s*0.058,0.118,-0.006),0.72,0.80,0.86,14,10));   // apex
    p.push(sph(0.050,V(s*0.058,-0.072,0.006),0.80,0.55,0.95,14,10));   // base
    p.push(sph(0.030,V(s*0.028,0.020,0.026),0.7,1.4,0.7,12,10));       // mediastinal bulge
    return merge(p);
  }
  const lungR=add('lung',RC,lung(-1)); lungR.scale.set(1,1,1);
  const lungL=add('lung',RC,lung(1));
  rig.lungs=[lungR,lungL];
  // cardiac notch on left lung is implied by smaller mediastinal bulge

  // ---- heart
  const hp=[];
  hp.push(sph(0.045,V(0,0,0),1.0,1.15,0.85,18,14));                    // ventricles
  hp.push(sph(0.032,V(-0.012,0.048,-0.004),1.0,0.9,0.9,14,10));        // atria
  hp.push(sph(0.026,V(0.026,0.042,0.002),1.0,0.9,0.9,14,10));
  hp.push(loft([V(0.004,0.052,0.004),V(0.012,0.086,-0.004),V(0.000,0.100,-0.022),V(-0.010,0.070,-0.030)],5,t=>0.0145-0.004*t,{radial:9})); // aortic arch
  hp.push(loft([V(-0.020,0.060,0.010),V(-0.024,0.090,0.004),V(-0.012,0.100,-0.006)],4,t=>0.013,{radial:8}));                            // pulmonary trunk
  hp.push(loft([V(0.010,-0.060,0.020),V(0.000,-0.086,0.010)],3,t=>0.010,{radial:7}));                                                   // apex fat
  const heart=add('heart',RC,merge(hp),V(-0.008,0.058,0.048),new THREE.Euler(0.10,0.20,0.55));
  rig.heart=heart;

  // ---- diaphragm (dome)
  const dg=new THREE.SphereGeometry(0.115,20,12,0,Math.PI*2,0,Math.PI*0.52);
  dg.scale(1.06,0.72,0.96);
  const dia=add('diaphragm',RC,dg,V(0,-0.086,0.008));
  dia.material = mats.diaphragm;
  rig.diaphragm=dia;

  // ---- liver
  const lv=[sph(0.072,V(0,0,0),1.25,0.62,0.86,18,14), sph(0.040,V(0.058,-0.012,0.012),1.4,0.6,0.8,14,10),
            sph(0.030,V(-0.070,0.006,-0.006),1.2,0.55,0.7,12,10)];
  add('liver',AB,merge(lv),V(-0.052,0.086,0.030));

  // ---- stomach
  const stg=[sph(0.040,V(0,0,0),1.0,1.15,0.80,16,12),
             loft([V(-0.020,0.036,0.004),V(0.012,0.030,0.010),V(0.036,-0.006,0.006),V(0.030,-0.040,-0.004)],5,t=>0.017-0.006*t,{radial:9})];
  add('stomach',AB,merge(stg),V(0.046,0.088,0.026),new THREE.Euler(0,0,-0.25));

  // ---- spleen
  add('spleen',AB,sph(0.028,V(0,0,0),0.62,1.15,0.72,14,10),V(0.104,0.078,0.006),new THREE.Euler(0,0,0.3));

  // ---- kidneys + adrenals
  const kidney=merge([sph(0.030,V(0,0,0),0.55,1.25,0.75,14,12)]);
  for(const s of [-1,1]){
    const k=add('kidney',J.spine2,kidney.clone(),V(s*0.048,-0.012-(s>0?0.014:0),-0.036),new THREE.Euler(0,s*0.22,s*0.10));
    k.userData.side = s>0?'L':'R';
    const ad=add('kidney',J.spine2,sph(0.014,V(0,0,0),1.1,0.55,0.7,10,8),V(s*0.046,0.026-(s>0?0.014:0),-0.034));
    ad.material=mats.adrenal; ad.userData.name='Adrenal gland';
  }
  // ---- great vessels
  add('aorta',J.spine2,merge([
    loft([V(-0.008,0.16,-0.026),V(-0.010,0.08,-0.030),V(-0.010,-0.02,-0.032),V(-0.008,-0.14,-0.030),V(-0.006,-0.24,-0.026)],7,t=>0.0115-0.003*t,{radial:8}),
    loft([V(0.018,0.14,-0.014),V(0.020,0.04,-0.018),V(0.018,-0.08,-0.020),V(0.014,-0.20,-0.018)],6,t=>0.0145-0.003*t,{radial:8}),
  ]));

  // ---- large intestine
  const colon=[V(-0.088,-0.140,0.030),V(-0.092,-0.060,0.036),V(-0.086,0.010,0.038),V(-0.060,0.030,0.052),
               V(-0.010,0.034,0.058),V(0.040,0.030,0.054),V(0.076,0.014,0.042),V(0.086,-0.060,0.036),
               V(0.080,-0.132,0.028),V(0.040,-0.176,0.014),V(0.004,-0.196,-0.006)];
  add('colon',AB,loft(colon,8,t=>0.0235-0.006*Math.max(0,t-0.82)*5,{radial:10}));
  // ---- small intestine (coiled)
  const sm=[]; const N=42;
  for(let i=0;i<N;i++){
    const t=i/(N-1);
    const ang=t*Math.PI*7.2;
    const rr=0.062-0.028*t;
    sm.push(V(Math.cos(ang)*rr, -0.030 - t*0.115 + Math.sin(ang*1.7)*0.012, 0.042+Math.sin(ang)*rr*0.55));
  }
  add('intestine',AB,loft(sm,3,t=>0.0125,{radial:7}));
  // ---- bladder
  add('bladder',AB,sph(0.034,V(0,0,0),1.0,0.85,0.95,14,12),V(0,-0.208,0.044));

  return out;
}
