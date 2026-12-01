// muscles.js - deformable muscle bundles; merged per layer into one vertex-coloured mesh
import * as THREE from 'three';
import { Loft } from './loft.js';

const clamp=(v,a,b)=>v<a?a:(v>b?b:v);
const smooth=(t)=>{t=clamp(t,0,1);return t*t*(3-2*t);};

function muscleProfile(o){
  const rMax=o.r, tendR=o.tendonR!==undefined?o.tendonR:Math.max(0.0032,rMax*0.28);
  const tendLen=o.tendonLen!==undefined?o.tendonLen:0.17;
  const aspect=Math.min(o.flat||1,3.0), sa=Math.sqrt(aspect);
  const stiff=!!o.stiff;
  return (t,ctx)=>{
    const m=Math.min(t,1-t);
    const s=smooth(m/tendLen);
    const belly=Math.pow(Math.sin(Math.PI*clamp(t,0.001,0.999)),0.44);
    const shape=Math.max(s*0.82+0.18, belly);
    const c=ctx.contraction;
    const vol = stiff? clamp(0.98+0.04*(c-1),0.94,1.04) : clamp(Math.sqrt(c),0.66,1.55);
    const act = stiff? 0 : ctx.act;
    const r=(tendR+(rMax*1.10-tendR)*shape)*vol*(1+0.17*act);
    return [r*sa, r/sa];
  };
}

class LayerMesh {
  constructor(name, material){
    this.name=name; this.bundles=[]; this.material=material;
    this.mesh=null; this.triStart=[];
  }
  addBundle(bundle, inst){
    bundle.inst=inst; bundle.layerMesh=this;
    bundle.vOff=0; bundle.iOff=0;
    const L=bundle.loft, n=L.rings*L.radial;
    bundle.shade=new Float32Array(n);
    const tl = bundle.loft.tendonShade!==undefined?bundle.loft.tendonShade:0.17;
    for(let i=0;i<L.rings;i++){
      const t=i/(L.rings-1); const m=Math.min(t,1-t);
      const s2=Math.min(1,m/tl); const sm=s2*s2*(3-2*s2);
      for(let j=0;j<L.radial;j++) bundle.shade[i*L.radial+j]=0.55+0.45*sm; // tendon ends paler
    }
    this.bundles.push(bundle);
  }
  build(){
    let nv=0, ni=0;
    for(const b of this.bundles){ nv+=b.loft.rings*b.loft.radial; ni+=(b.loft.rings-1)*b.loft.radial*6; }
    this.pos=new Float32Array(nv*3); this.nor=new Float32Array(nv*3);
    this.col=new Float32Array(nv*3); this.uv=new Float32Array(nv*2);
    this.idx = nv>65535? new Uint32Array(ni) : new Uint16Array(ni);
    let vo=0, io=0;
    this.triOwner=[];
    for(const b of this.bundles){
      const L=b.loft, n=L.rings*L.radial;
      b.vOff=vo;
      for(let i=0;i<n;i++){ this.uv[(vo+i)*2]=L.geom.attributes.uv.getX(i); this.uv[(vo+i)*2+1]=L.geom.attributes.uv.getY(i); }
      const src=L.geom.index.array;
      for(let i=0;i<src.length;i++){ this.idx[io+i]=src[i]+vo; }
      const tris=src.length/3;
      for(let t=0;t<tris;t++) this.triOwner.push(b);
      vo+=n; io+=src.length;
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(this.pos,3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal',new THREE.BufferAttribute(this.nor,3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color',new THREE.BufferAttribute(this.col,3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv',new THREE.BufferAttribute(this.uv,2));
    g.setIndex(new THREE.BufferAttribute(this.idx,1));
    g.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,1,0),3);
    this.geom=g;
    this.mesh=new THREE.Mesh(g,this.material);
    this.mesh.frustumCulled=false;
    this.mesh.name=this.name;
    this.mesh.userData={kind:'muscleLayer', layerMesh:this};
    return this.mesh;
  }
  bundleAtTri(tri){ return this.triOwner[tri]; }
  flush(){
    this.geom.attributes.position.needsUpdate=true;
    this.geom.attributes.normal.needsUpdate=true;
    this.geom.attributes.color.needsUpdate=true;
  }
}

const BULK={ trapezius:1.45, latissimus_dorsi:1.35, gluteus_maximus:1.35, deltoid:1.30,
  pectoralis_major:1.30, erector_spinae:1.30, rectus_abdominis:1.15, external_oblique:1.20,
  serratus_anterior:1.25, gastrocnemius:1.15, vastus_lateralis:1.10, vastus_medialis:1.10,
  rectus_femoris:1.10, biceps_femoris:1.12, soleus:1.15, forearm_flexors:1.20, forearm_extensors:1.20,
  triceps_brachii:1.18, biceps_brachii:1.12, gluteus_medius:1.20, adductor_magnus:1.15,
  tibialis_anterior:1.15, fibularis_longus:1.15, sternocleidomastoid:1.15, infraspinatus:1.25,
  supraspinatus:1.2, subscapularis:1.2, teres_major:1.2, rhomboids:1.25, quadratus_lumborum:1.2,
  psoas_major:1.15, iliacus:1.15, internal_oblique:1.15, transversus_abdominis:1.1,
  semitendinosus:1.12, semimembranosus:1.12, sartorius:1.15, gracilis:1.15, adductor_longus:1.15,
  tensor_fasciae_latae:1.15, brachioradialis:1.15, brachialis:1.15, masseter:1.15, temporalis:1.15,
  splenius:1.2, multifidus:1.2, longus_colli:1.15, intercostals:1.3, diaphragm:1.0 };

export class MuscleSystem {
  constructor(rig, defs, materials){
    this.rig=rig; this.defs=defs;
    this.instances=[]; this.family={};
    this.supGroup=new THREE.Group(); this.supGroup.name='muscles-superficial';
    this.deepGroup=new THREE.Group(); this.deepGroup.name='muscles-deep';
    this.layerMeshes={};
    this.build(materials);
  }
  resolveAnchor(id, side){
    const A=this.rig.anchors;
    if(!side||side==='center') return A[id];
    return A[id+'.'+side] || A[id];
  }
  build(materials){
    const supLM=new LayerMesh('muscles-sup', materials.supMerged);
    const deepLM=new LayerMesh('muscles-deep', materials.deepMerged);
    this.layerMeshes={sup:supLM, deep:deepLM};
    for(const def of this.defs){
      const sides = def.side==='both' ? ['L','R'] : [null];
      for(const side of sides){
        const key = def.id + (side? '.'+side : '');
        const inst={id:key, base:def.id, side: side||'center', def, lofts:[], act:0, layer:def.layer,
                    name: def.name + (side==='L'?' · left':side==='R'?' · right':''),
                    contraction:1, length:0, restLength:0, hl:0, tint:new THREE.Color(1,1,1)};
        for(const b of def.bundles){
          if(b.special) continue;
          const anchors=[]; let ok=true;
          for(const aid of b.pts){ const a=this.resolveAnchor(aid, inst.side);
            if(!a){ ok=false; console.warn('missing anchor',aid,'for',key); break; } anchors.push(a); }
          if(!ok||anchors.length<2) continue;
          const bb=BULK[def.id]||1;
          const bo=Object.assign({},b,{r:(b.r||0.012)*bb});
          const loft=new Loft(anchors,{
            rings: b.rings||(anchors.length>3?12:9),
            radial: (b.flat||1)>2?8:7,
            profile: muscleProfile(bo),
            hint: b.hint||'lat',
            hintBone: anchors[Math.floor(anchors.length/2)].parent,
            sideSign: side==='R'?-1:1,
          });
          loft.rMax=bo.r; loft.tendonShade = def.isTendon? 0.02 : undefined;
          inst.lofts.push(loft);
          (def.layer==='deep'?deepLM:supLM).addBundle({loft}, inst);
        }
        if(inst.lofts.length){
          this.instances.push(inst);
          (this.family[def.id]=this.family[def.id]||[]).push(inst);
        }
      }
    }
    this.supMesh=supLM.build(); this.deepMesh=deepLM.build();
    this.supGroup.add(this.supMesh); this.deepGroup.add(this.deepMesh);
    // base vertex colours (static tendon/muscle gradient) computed on calibrate
  }
  calibrate(){
    this.rig.update();
    for(const lm of Object.values(this.layerMeshes)) for(const b of lm.bundles){ b.loft.calibrated=false; b.loft.update(1,0); }
    this._writeColors();
  }
  update(activation, tints){
    for(const inst of this.instances){
      const a = activation[inst.base]===undefined?0:activation[inst.base];
      inst.act=a;
      let tot=0, rest=0;
      for(const l of inst.lofts){ l.update(1,a); tot+=l.length; rest+=l.restLen; }
      inst.length=tot; inst.restLength=rest;
      inst.contraction = rest>0? rest/tot : 1;
    }
    for(const lm of Object.values(this.layerMeshes)){
      for(const b of lm.bundles){
        const L=b.loft, vo=b.vOff*3;
        lm.pos.set(L.geom.attributes.position.array, vo);
        lm.nor.set(L.geom.attributes.normal.array, vo);
      }
      lm.flush();
    }
    if(tints) this._writeColors();
  }
  writeTints(){ this._writeColors(); }
  _writeColors(){
    for(const lm of Object.values(this.layerMeshes)){
      for(const b of lm.bundles){
        const c=b.inst.tint, sh=b.shade, n=b.loft.rings*b.loft.radial;
        for(let i=0;i<n;i++){ const o=(b.vOff+i)*3, k=sh[i];
          lm.col[o]=c.r*k; lm.col[o+1]=c.g*k; lm.col[o+2]=c.b*k; }
      }
      lm.geom.attributes.color.needsUpdate=true;
    }
  }
  pickBundle(layerMesh, triIndex){ return layerMesh.bundleAtTri(triIndex); }
}
