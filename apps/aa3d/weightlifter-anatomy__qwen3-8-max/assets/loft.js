// loft.js - generic swept surface through moving anchor points
import * as THREE from 'three';

const HINT = { ant:new THREE.Vector3(0,0,1), post:new THREE.Vector3(0,0,-1),
               lat:new THREE.Vector3(1,0,0), med:new THREE.Vector3(-1,0,0),
               sup:new THREE.Vector3(0,1,0), inf:new THREE.Vector3(0,-1,0) };
const _t=new THREE.Vector3(), _u=new THREE.Vector3(), _w=new THREE.Vector3(), _h=new THREE.Vector3();
const _q=new THREE.Quaternion(), _pp=new THREE.Vector3(), _zero=new THREE.Vector3();

function catmull(p0,p1,p2,p3,t,out){
  const t2=t*t,t3=t2*t;
  out.x=0.5*((2*p1.x)+(-p0.x+p2.x)*t+(2*p0.x-5*p1.x+4*p2.x-p3.x)*t2+(-p0.x+3*p1.x-3*p2.x+p3.x)*t3);
  out.y=0.5*((2*p1.y)+(-p0.y+p2.y)*t+(2*p0.y-5*p1.y+4*p2.y-p3.y)*t2+(-p0.y+3*p1.y-3*p2.y+p3.y)*t3);
  out.z=0.5*((2*p1.z)+(-p0.z+p2.z)*t+(2*p0.z-5*p1.z+4*p2.z-p3.z)*t2+(-p0.z+3*p1.z-3*p2.z+p3.z)*t3);
  return out;
}

export class Loft {
  /**
   * pts      : array of anchor sources - THREE.Object3D | Vector3 | ()=>Vector3
   * profile  : (t, ctx)=>[ra, rb]  semi-axes of the elliptical cross-section
   */
  constructor(pts, opts={}){
    this.pts = pts;
    this.n = pts.length;
    this.rings = opts.rings||10;
    this.radial = opts.radial||10;
    this.profile = opts.profile || ((t)=>{const r=0.02*Math.sin(Math.PI*t);return [r,r];});
    this.hintKey = opts.hint||'lat';
    this.hintBone = opts.hintBone||null;
    this.sideSign = opts.sideSign||1;
    this.rollFn = opts.roll||null;
    this.offsetFn = opts.offset||null;
    this.closed = opts.closed!==false;
    this.bulge = 1;
    this.ctx = {len:1, restLen:1, contraction:1, act:0, t:0, extra:null};
    const rings=this.rings, radial=this.radial, nv=rings*radial;
    this.pos=new Float32Array(nv*3);
    this.nor=new Float32Array(nv*3);
    const uv=new Float32Array(nv*2), idx=[];
    for(let i=0;i<rings-1;i++)for(let j=0;j<radial;j++){
      const j2=(j+1)%radial;
      idx.push(i*radial+j, i*radial+j2, (i+1)*radial+j, i*radial+j2, (i+1)*radial+j2, (i+1)*radial+j);
    }
    for(let i=0;i<rings;i++)for(let j=0;j<radial;j++){ uv[(i*radial+j)*2]=i/(rings-1); uv[(i*radial+j)*2+1]=j/radial; }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.BufferAttribute(this.pos,3));
    g.setAttribute('normal',new THREE.BufferAttribute(this.nor,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setIndex(idx);
    this.geom=g;
    this.centers=new Float32Array(rings*3);
    this.cp = this.pts.map(p=> p instanceof THREE.Vector3 ? p.clone() : new THREE.Vector3());
    this.mid=new THREE.Vector3();
    this.length=1; this.restLen=0; this.calibrated=false;
    this.startPoint=new THREE.Vector3(); this.endPoint=new THREE.Vector3();
  }
  readCP(out){
    for(let i=0;i<this.n;i++){
      const p=this.pts[i];
      if(p instanceof THREE.Object3D) p.getWorldPosition(out[i]);
      else if(p instanceof THREE.Vector3) out[i].copy(p);
      else if(typeof p==='function') out[i].copy(p());
      else out[i].copy(p);
    }
  }
  update(bulge=1, act=0, extra=null){
    const rings=this.rings, radial=this.radial, n=this.n;
    this.readCP(this.cp);
    const cp=this.cp;
    if(this.hintBone) this.hintBone.getWorldQuaternion(_q); else _q.identity();
    _h.copy(HINT[this.hintKey]||HINT.lat);
    if(this.sideSign<0 && (this.hintKey==='lat'||this.hintKey==='med')) _h.x*=-1;
    _h.applyQuaternion(_q);
    const C=this.centers; let L=0; const segs=n-1;
    for(let i=0;i<rings;i++){
      const t=i/(rings-1), g=t*segs;
      const si=Math.min(segs-1,Math.floor(g)), lt=g-si;
      catmull(cp[Math.max(0,si-1)],cp[si],cp[si+1],cp[Math.min(n-1,si+2)],lt,_pp);
      C[i*3]=_pp.x;C[i*3+1]=_pp.y;C[i*3+2]=_pp.z;
      if(i>0){ const dx=C[i*3]-C[(i-1)*3],dy=C[i*3+1]-C[(i-1)*3+1],dz=C[i*3+2]-C[(i-1)*3+2]; L+=Math.sqrt(dx*dx+dy*dy+dz*dz); }
    }
    this.length=L;
    if(!this.calibrated){ this.restLen=L||1e-4; this.calibrated=true; }
    this.ctx.len=L; this.ctx.restLen=this.restLen; this.ctx.contraction=this.restLen/Math.max(1e-4,L);
    this.ctx.act=act; this.ctx.extra=extra; this.ctx.bulge=bulge;
    const half=Math.floor(rings/2);
    this.mid.set(C[half*3],C[half*3+1],C[half*3+2]);
    this.startPoint.set(C[0],C[1],C[2]);
    this.endPoint.set(C[(rings-1)*3],C[(rings-1)*3+1],C[(rings-1)*3+2]);
    const pos=this.pos, nor=this.nor;
    const roll0 = this.rollFn? this.rollFn(0,this.ctx):0;
    for(let i=0;i<rings;i++){
      const t=i/(rings-1);
      const i0=Math.max(0,i-1), i1=Math.min(rings-1,i+1);
      _t.set(C[i1*3]-C[i0*3],C[i1*3+1]-C[i0*3+1],C[i1*3+2]-C[i0*3+2]);
      if(_t.lengthSq()<1e-12) _t.set(0,1,0); else _t.normalize();
      _u.copy(_h).addScaledVector(_t,-_h.dot(_t));
      if(_u.lengthSq()<1e-8){ _u.set(0,1,0).addScaledVector(_t,-_t.y); if(_u.lengthSq()<1e-8)_u.set(1,0,0); }
      _u.normalize(); _w.crossVectors(_t,_u).normalize();
      let roll = this.rollFn? this.rollFn(t,this.ctx) : roll0;
      if(roll){ const cr=Math.cos(roll), sr=Math.sin(roll); const ux=_u.x*cr+_w.x*sr, uy=_u.y*cr+_w.y*sr, uz=_u.z*cr+_w.z*sr;
                const wx=_w.x*cr-_u.x*sr, wy=_w.y*cr-_u.y*sr, wz=_w.z*cr-_u.z*sr; _u.set(ux,uy,uz); _w.set(wx,wy,wz); }
      const pr=this.profile(t,this.ctx);
      const ra=Math.max(1e-5,pr[0]*bulge), rb=Math.max(1e-5,(pr[1]!==undefined?pr[1]:pr[0])*bulge);
      let oU=0,oW=0;
      if(this.offsetFn){ const o=this.offsetFn(t,this.ctx); oU=o[0]||0; oW=o[1]||0; }
      const drdt=(()=>{ const d=0.05; const a=this.profile(Math.min(1,t+d),this.ctx)[0], b=this.profile(Math.max(0,t-d),this.ctx)[0];
                        return (a-b)/(2*d*Math.max(1e-4,L)); })();
      for(let j=0;j<radial;j++){
        const ang=(j/radial)*Math.PI*2;
        const ca=Math.cos(ang), sa=Math.sin(ang);
        const ox=_u.x*ca*ra+_w.x*sa*rb, oy=_u.y*ca*ra+_w.y*sa*rb, oz=_u.z*ca*ra+_w.z*sa*rb;
        const o=(i*radial+j)*3;
        pos[o]=C[i*3]+ox+_u.x*oU+_w.x*oW; pos[o+1]=C[i*3+1]+oy+_u.y*oU+_w.y*oW; pos[o+2]=C[i*3+2]+oz+_u.z*oU+_w.z*oW;
        let nx=_u.x*ca/rb + _w.x*sa/ra, ny=_u.y*ca/rb + _w.y*sa/ra, nz=_u.z*ca/rb + _w.z*sa/ra;
        nx-=_t.x*drdt*Math.max(ra,rb); ny-=_t.y*drdt*Math.max(ra,rb); nz-=_t.z*drdt*Math.max(ra,rb);
        const nl=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
        nor[o]=nx/nl; nor[o+1]=ny/nl; nor[o+2]=nz/nl;
      }
    }
    this.geom.attributes.position.needsUpdate=true;
    this.geom.attributes.normal.needsUpdate=true;
    return this;
  }
  calibrate(){ this.calibrated=false; this.update(1,0); }
}
