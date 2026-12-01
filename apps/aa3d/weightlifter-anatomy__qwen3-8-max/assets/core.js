// core.js - math helpers, procedural textures and reusable geometry builders
import * as THREE from 'three';

export const V3 = (x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
export const clamp = (v,a,b)=>v<a?a:(v>b?b:v);
export const lerp = (a,b,t)=>a+(b-a)*t;
export const smoothstep = (t)=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export const ease = (t)=>t<0.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
export const DEG = Math.PI/180;

// smooth periodic interpolation over keyframe array [ [t, value], ... ] with t in 0..1 (wrapping)
export function trackSample(keys, t, wrap=true){
  const n = keys.length;
  if (n===0) return 0;
  if (n===1) return keys[0][1];
  let tt = wrap ? ((t % 1)+1)%1 : clamp(t,0,1);
  let i=0;
  while (i<n-1 && keys[i+1][0] <= tt) i++;
  const a = keys[i], b = keys[Math.min(i+1,n-1)];
  const span = (b[0]-a[0]) || 1e-6;
  let u = clamp((tt-a[0])/span,0,1);
  u = u*u*(3-2*u);
  return lerp(a[1], b[1], u);
}

// ---------- procedural canvas textures ----------
function cnv(size){
  const c = document.createElement('canvas'); c.width=c.height=size;
  return {c, x:c.getContext('2d')};
}
function tex(canvas, repeat=1, srgb=true){
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(repeat,repeat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}
function noiseOverlay(x,size,amount,count){
  for(let i=0;i<count;i++){
    const px=Math.random()*size, py=Math.random()*size, r=Math.random()*2.4+0.3;
    const a=Math.random()*amount;
    x.fillStyle = (Math.random()<0.5?'rgba(255,255,255,':'rgba(0,0,0,')+a+')';
    x.beginPath(); x.arc(px,py,r,0,6.283); x.fill();
  }
}
export function makeMuscleTexture(){
  const S=256, {c,x}=cnv(S);
  x.fillStyle='#8e2f2c'; x.fillRect(0,0,S,S);
  // fibre striations along U
  for(let i=0;i<420;i++){
    const y=Math.random()*S;
    x.strokeStyle = `rgba(${200+Math.random()*40|0},${120+Math.random()*60|0},${100+Math.random()*40|0},${0.03+Math.random()*0.06})`;
    x.lineWidth = 0.6+Math.random()*2.2;
    x.beginPath(); x.moveTo(0,y);
    x.bezierCurveTo(S*0.33,y+(Math.random()-0.5)*6, S*0.66,y+(Math.random()-0.5)*6, S,y+(Math.random()-0.5)*3);
    x.stroke();
  }
  noiseOverlay(x,S,0.05,2400);
  return tex(c,1);
}
export function makeBoneTexture(){
  const S=256,{c,x}=cnv(S);
  x.fillStyle='#efe6cf'; x.fillRect(0,0,S,S);
  for(let i=0;i<900;i++){
    const px=Math.random()*S,py=Math.random()*S;
    x.fillStyle=`rgba(${150+Math.random()*60|0},${130+Math.random()*50|0},${100+Math.random()*40|0},${0.04+Math.random()*0.09})`;
    x.beginPath(); x.ellipse(px,py,Math.random()*4+0.5,Math.random()*2.5+0.4,Math.random()*3,0,6.283); x.fill();
  }
  noiseOverlay(x,S,0.05,1500);
  return tex(c,1);
}
export function makeSkinTexture(){
  const S=256,{c,x}=cnv(S);
  x.fillStyle='#c99277'; x.fillRect(0,0,S,S);
  for(let i=0;i<2600;i++){
    const px=Math.random()*S,py=Math.random()*S;
    x.fillStyle=`rgba(${180+Math.random()*60|0},${120+Math.random()*50|0},${95+Math.random()*40|0},${0.03+Math.random()*0.05})`;
    x.beginPath(); x.arc(px,py,Math.random()*2.2+0.4,0,6.283); x.fill();
  }
  noiseOverlay(x,S,0.035,1800);
  return tex(c,2);
}
export function makeOrganTexture(base){
  const S=128,{c,x}=cnv(S);
  x.fillStyle=base; x.fillRect(0,0,S,S);
  for(let i=0;i<700;i++){
    x.fillStyle=`rgba(255,255,255,${Math.random()*0.06})`;
    x.beginPath(); x.arc(Math.random()*S,Math.random()*S,Math.random()*3+0.5,0,6.283); x.fill();
  }
  noiseOverlay(x,S,0.05,900);
  return tex(c,1);
}
export function makeRubberTexture(){
  const S=256,{c,x}=cnv(S);
  x.fillStyle='#20211f'; x.fillRect(0,0,S,S);
  for(let i=0;i<4000;i++){
    x.fillStyle=`rgba(255,255,255,${Math.random()*0.045})`;
    x.fillRect(Math.random()*S,Math.random()*S,1.5,1.5);
  }
  // concentric ring pattern
  x.strokeStyle='rgba(255,255,255,0.05)'; x.lineWidth=2;
  for(let r=10;r<S;r+=14){x.beginPath();x.arc(S/2,S/2,r,0,6.283);x.stroke();}
  return tex(c,1);
}
export function makeKnurlTexture(){
  const S=256,{c,x}=cnv(S);
  x.fillStyle='#b9bcc0'; x.fillRect(0,0,S,S);
  x.strokeStyle='rgba(60,62,66,0.55)'; x.lineWidth=1.1;
  for(let i=-S;i<S*2;i+=6){
    x.beginPath();x.moveTo(i,0);x.lineTo(i+S,S);x.stroke();
    x.beginPath();x.moveTo(i,S);x.lineTo(i+S,0);x.stroke();
  }
  noiseOverlay(x,S,0.07,2500);
  return tex(c,3);
}
export function makeFloorTexture(){
  const S=512,{c,x}=cnv(S);
  x.fillStyle='#d9cdb4'; x.fillRect(0,0,S,S);
  for(let i=0;i<5000;i++){
    x.fillStyle=`rgba(${120+Math.random()*80|0},${105+Math.random()*70|0},${80+Math.random()*60|0},${Math.random()*0.06})`;
    x.beginPath();x.arc(Math.random()*S,Math.random()*S,Math.random()*5+0.6,0,6.283);x.fill();
  }
  // faint plank lines
  x.strokeStyle='rgba(90,74,54,0.16)';x.lineWidth=2;
  for(let i=0;i<=S;i+=64){x.beginPath();x.moveTo(0,i);x.lineTo(S,i);x.stroke();}
  return tex(c,4);
}
export function makeShadowTexture(){
  const S=256,{c,x}=cnv(S);
  const g=x.createRadialGradient(S/2,S/2,0,S/2,S/2,S/2);
  g.addColorStop(0,'rgba(40,30,20,0.55)');
  g.addColorStop(0.45,'rgba(40,30,20,0.28)');
  g.addColorStop(1,'rgba(40,30,20,0)');
  x.fillStyle=g;x.fillRect(0,0,S,S);
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return t;
}

// ---------- geometry builders ----------
// Tube along a polyline with per-ring radii and an elliptical "flat" factor.
export function tubeFromPoints(pts, radiiIn, opts={}){
  const radial = opts.radial||8;
  const n0 = pts.length;
  let radii;
  if (typeof radiiIn === 'function'){ radii = []; for(let i=0;i<n0;i++) radii.push(radiiIn(i/(n0-1||1), i)); }
  else if (radiiIn.length === n0) radii = radiiIn;
  else { radii=[]; for(let i=0;i<n0;i++){ const t=(radiiIn.length>1)? i*(radiiIn.length-1)/(n0-1||1) : 0; const f=Math.min(radiiIn.length-1,Math.floor(t)); const c=Math.min(radiiIn.length-1,f+1); const u=t-f; radii.push(radiiIn[f]*(1-u)+radiiIn[c]*u); } }
  const flat = opts.flat||1;          // >1 wider along widthAxis
  const widthAxis = opts.widthAxis ? opts.widthAxis.clone().normalize() : null;
  const taperEnds = opts.taperEnds!==false;
  const positions=[], normals=[], uvs=[], idx=[];
  const n = pts.length;
  const P = pts.map(p=>p.clone());
  const T=[];
  for(let i=0;i<n;i++){
    const a=P[Math.max(0,i-1)], b=P[Math.min(n-1,i+1)];
    T.push(new THREE.Vector3().subVectors(b,a).normalize());
  }
  const U=[],W=[];
  let prev=null;
  for(let i=0;i<n;i++){
    let u;
    if (widthAxis) u = widthAxis.clone();
    else if (prev) u = prev.clone();
    else u = new THREE.Vector3(1,0,0);
    u.addScaledVector(T[i], -u.dot(T[i]));
    if (u.lengthSq()<1e-8) u.set(0,0,1).addScaledVector(T[i], -T[i].z);
    u.normalize();
    const w = new THREE.Vector3().crossVectors(T[i],u).normalize();
    U.push(u);W.push(w);prev=u;
  }
  for(let i=0;i<n;i++){
    const s = n>1? i/(n-1):0;
    for(let j=0;j<=radial;j++){
      const th = j/radial*Math.PI*2;
      const ct=Math.cos(th), st=Math.sin(th);
      const ra = radii[i]*(flat>1?flat:1), rb = radii[i]*(flat>1?1/flat:(flat<1?1:1));
      const vx = U[i].x*ra*ct + W[i].x*rb*st;
      const vy = U[i].y*ra*ct + W[i].y*rb*st;
      const vz = U[i].z*ra*ct + W[i].z*rb*st;
      positions.push(P[i].x+vx, P[i].y+vy, P[i].z+vz);
      const nx=U[i].x*ct, ny=U[i].y*ct, nz=U[i].z*ct;
      const mx=W[i].x*st, my=W[i].y*st, mz=W[i].z*st;
      const nl=Math.hypot(nx+mx,ny+my,nz+mz)||1;
      normals.push((nx+mx)/nl,(ny+my)/nl,(nz+mz)/nl);
      uvs.push(s, j/radial);
    }
  }
  for(let i=0;i<n-1;i++)for(let j=0;j<radial;j++){
    const a=i*(radial+1)+j, b=a+radial+1;
    idx.push(a,b,a+1, a+1,b,b+1);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  g.setIndex(idx);
  return g;
}

export function catmullPoints(ctrl, div=6){
  const curve = new THREE.CatmullRomCurve3(ctrl.map(p=>p.clone()), false, 'catmullrom', 0.4);
  return curve.getPoints(div*(ctrl.length-1));
}

// Solid shell from a parametric surface p(u,v) with thickness along the numeric normal.
export function shellSurface(fn, nu, nv, thickness, opts={}){
  const positions=[], normals=[], uvs=[], idx=[];
  const pts=[];
  for(let i=0;i<=nu;i++){
    pts.push([]);
    for(let j=0;j<=nv;j++) pts[i].push(fn(i/nu, j/nv));
  }
  const eps = 1e-4;
  const nrm=[];
  for(let i=0;i<=nu;i++){
    nrm.push([]);
    for(let j=0;j<=nv;j++){
      const u=i/nu, v=j/nv;
      const p=pts[i][j];
      const pu=fn(Math.min(1,u+eps),v).sub(fn(Math.max(0,u-eps),v));
      const pv=fn(u,Math.min(1,v+eps)).sub(fn(u,Math.max(0,v-eps)));
      let nn=new THREE.Vector3().crossVectors(pu,pv);
      if (nn.lengthSq()<1e-12) nn.set(0,1,0); else nn.normalize();
      if (opts.flip) nn.negate();
      nrm[i].push(nn);
    }
  }
  const th = (u,v)=> typeof thickness==='function'? thickness(u,v): thickness;
  // outer
  for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++){
    const p=pts[i][j], nn=nrm[i][j], t=th(i/nu,j/nv)*0.5;
    positions.push(p.x+nn.x*t,p.y+nn.y*t,p.z+nn.z*t);
    normals.push(nn.x,nn.y,nn.z); uvs.push(i/nu,j/nv);
  }
  // inner
  const off=(nu+1)*(nv+1);
  for(let i=0;i<=nu;i++)for(let j=0;j<=nv;j++){
    const p=pts[i][j], nn=nrm[i][j], t=th(i/nu,j/nv)*0.5;
    positions.push(p.x-nn.x*t,p.y-nn.y*t,p.z-nn.z*t);
    normals.push(-nn.x,-nn.y,-nn.z); uvs.push(i/nu,j/nv);
  }
  const ring=(nv+1);
  const face=(a,b,c,d)=>idx.push(a,b,c, c,d,a);
  for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
    const a=i*ring+j, b=a+1, c=a+ring, d=c+1;
    face(a,c,b, b,c,d);            // outer
    face(off+a,off+b,off+c, off+b,off+d,off+c); // inner (reversed)
  }
  // rim
  if (opts.rim!==false){
    for(let j=0;j<nv;j++){ const a=j,b=j+1; face(a,off+a,b, b,off+a,off+b); }
    for(let j=0;j<nv;j++){ const a=nu*ring+j,b=a+1; face(a,b,off+a, b,off+b,off+a); }
    for(let i=0;i<nu;i++){ const a=i*ring,b=a+ring; face(a,off+a,b, b,off+a,off+b); }
    for(let i=0;i<nu;i++){ const a=i*ring+nv,b=a+ring; face(a,b,off+a, b,off+b,off+a); }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  g.setIndex(idx);
  return g;
}

// Deformed sphere helper: returns fn(u,v)->Vector3 for shellSurface / lathe use
export function blobSphere(radius, sx, sy, sz, seg=24, rings=16){
  const g=new THREE.SphereGeometry(radius, seg, rings);
  g.scale(sx,sy,sz);
  return g;
}

export function mergeAll(geos){
  // minimal merge (all must have position/normal/uv + index)
  let vcount=0, icount=0;
  for(const g of geos){ vcount+=g.attributes.position.count; icount+= g.index? g.index.count : g.attributes.position.count; }
  const pos=new Float32Array(vcount*3), nor=new Float32Array(vcount*3), uv=new Float32Array(vcount*2);
  const idx = vcount>65535? new Uint32Array(icount) : new Uint16Array(icount);
  let vo=0, io=0;
  const m=new THREE.Matrix4(), nm=new THREE.Matrix3();
  for(const g of geos){
    const p=g.attributes.position, n=g.attributes.normal, u=g.attributes.uv;
    m.identity(); if (g.userData.matrix) m.copy(g.userData.matrix);
    nm.getNormalMatrix(m);
    const v=new THREE.Vector3(), nv3=new THREE.Vector3();
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).applyMatrix4(m);
      pos[(vo+i)*3]=v.x;pos[(vo+i)*3+1]=v.y;pos[(vo+i)*3+2]=v.z;
      if(n){ nv3.fromBufferAttribute(n,i).applyMatrix3(nm).normalize(); }
      else nv3.set(0,1,0);
      nor[(vo+i)*3]=nv3.x;nor[(vo+i)*3+1]=nv3.y;nor[(vo+i)*3+2]=nv3.z;
      if(u){ uv[(vo+i)*2]=u.getX(i); uv[(vo+i)*2+1]=u.getY(i); }
    }
    if(g.index){ for(let i=0;i<g.index.count;i++) idx[io+i]=g.index.getX(i)+vo; io+=g.index.count; }
    else { for(let i=0;i<p.count;i++) idx[io+i]=i+vo; io+=p.count; }
    vo+=p.count;
  }
  const out=new THREE.BufferGeometry();
  out.setAttribute('position',new THREE.BufferAttribute(pos,3));
  out.setAttribute('normal',new THREE.BufferAttribute(nor,3));
  out.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  out.setIndex(new THREE.BufferAttribute(idx,1));
  return out;
}
export function withMatrix(g, m){ g.userData.matrix = m.clone(); return g; }

// radial profile helper
export function profile(n, fn){ const a=[]; for(let i=0;i<n;i++) a.push(fn(i/(n-1||1),i)); return a; }
// triangular prism between 3 points with thickness
export function triPrism(A,B,C,t){
  const n=new THREE.Vector3().subVectors(B,A).cross(new THREE.Vector3().subVectors(C,A)).normalize().multiplyScalar(t*0.5);
  const pos=[],nor=[],uv=[],idx=[];
  const verts=[A,B,C];
  for(let k=0;k<2;k++){
    const sgn=k? -1:1;
    for(let i=0;i<3;i++){
      pos.push(verts[i].x+n.x*sgn,verts[i].y+n.y*sgn,verts[i].z+n.z*sgn);
      nor.push(n.x*sgn,n.y*sgn,n.z*sgn); uv.push(i/3,k);
    }
  }
  idx.push(0,1,2, 5,4,3);
  for(let i=0;i<3;i++){
    const j=(i+1)%3;
    idx.push(i,j,i+3, j,j+3,i+3);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx); return g;
}
