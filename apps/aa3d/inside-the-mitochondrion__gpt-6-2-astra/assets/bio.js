import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
export {T};
export const PI=Math.PI,TAU=2*PI,V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t,sm=t=>t*t*(3-2*t),group=()=>new T.Group();
let seed=0x13b8899;
export function reseed(x){seed=x>>>0}
export function rnd(a=0,b=1){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return a+(b-a)*(seed/4294967296)}
export function field(x,y,z,s=0){return .39*Math.sin(2.74*x+1.98*y-2.31*z+s)+.24*Math.sin(4.18*y-3.71*x+3.15*z+.7*s)+.18*Math.cos(5.67*z-4.28*y+1.72*x+s)+.1*Math.cos(9.96*x+6.24*y-7.65*z+1.9*s)+.07*Math.sin(10.3*z+14.98*y+10.15*x+s)}
const names='shell lip gel nuclear chromatin er golgi skin fold lumen matrix tubulin tubulinB motor vesicle blue violet pink green pearl sun mint'.split(' ');
export const mats={};
const impostors={},spherical={};
const tissueVert=`varying vec2 tUV; varying vec3 nV, eye, vC;
#include <fog_pars_vertex>
void main(){vec4 mvPosition=modelViewMatrix*vec4(position,1.);eye=-mvPosition.xyz;nV=normalize(normalMatrix*normal);vC=color;tUV=uv;gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`;
const tissueFrag=`uniform sampler2D cap;uniform sampler2D grain;varying vec2 tUV; varying vec3 nV,eye,vC;
#include <fog_pars_fragment>
void main(){vec3 view=normalize(eye),xx=normalize(vec3(view.z,0.,-view.x)),yy=cross(view,xx);vec3 n=normalize(nV)*(gl_FrontFacing?1.:-1.);vec3 g=texture2D(grain,tUV).xyz;vec2 pert=(g.rg*2.-1.)*.166; n=normalize(n+xx*pert.x+yy*pert.y);vec2 cf=vec2(dot(n,xx),dot(n,yy))*.495+.5;vec3 tex=texture2D(cap,cf).rgb;gl_FragColor=vec4(tex*vC*(.90+.10*g.b),1.);
#include <fog_fragment>
#include <colorspace_fragment>
}`;
const beadVert=`attribute vec3 cPos,axisA,axisB,axisC;attribute float beadColor; varying vec2 disc;varying vec3 chol0,chol1;varying float zView,bc;varying vec2 projZ;varying float ortho;
#include <fog_pars_vertex>
void main(){vec4 mvPosition=modelViewMatrix*vec4(cPos,1.);vec3 A=mat3(modelViewMatrix)*axisA,B=mat3(modelViewMatrix)*axisB,C=mat3(modelViewMatrix)*axisC;vec3 R=vec3(A.x,B.x,C.x),S=vec3(A.y,B.y,C.y),U=vec3(A.z,B.z,C.z);float ex=max(length(R),.00001),lx=dot(S,R)/ex,ly=sqrt(max(dot(S,S)-lx*lx,.00000000008)),zx=dot(U,R)/ex,zy=(dot(U,S)-zx*lx)/ly,zz=sqrt(max(dot(U,U)-zx*zx-zy*zy,.00000000008));chol0=vec3(ex,lx,ly);chol1=vec3(zx,zy,zz);disc=position.xy;bc=beadColor;zView=mvPosition.z;projZ=vec2(projectionMatrix[2][2],projectionMatrix[3][2]);ortho=projectionMatrix[3][3];mvPosition.xy+=vec2(ex*disc.x,lx*disc.x+ly*disc.y);gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`;
const beadFrag=`uniform sampler2D cap;varying vec2 disc;varying vec3 chol0,chol1;varying float zView,bc;varying vec2 projZ;varying float ortho;
#include <fog_pars_fragment>
void main(){float v=dot(disc,disc);if(v>1.)discard;float q=sqrt(1.-v),nz=q/chol1.z,ny=(disc.y-chol1.y*nz)/chol0.z,nx=(disc.x-chol0.y*ny-chol1.x*nz)/chol0.x;float z=zView+dot(vec3(disc,q),chol1);gl_FragDepth=clamp((projZ.x*z+projZ.y)/mix(-z,1.,ortho)*.5+.5,0.,1.);vec2 co=normalize(vec3(nx,ny,nz)).xy*.495+.5;gl_FragColor=vec4(texture2D(cap,co).rgb*bc,1.);
#include <fog_fragment>
#include <colorspace_fragment>
}`;
// Near-spherical tubulin dimers use a single capture lookup. The matte disk is the
// exact projected silhouette of a sphere; depth ordering follows the protofilaments.
const fastVertex=`attribute vec3 cPos,axisA;attribute float beadColor;varying vec2 d;varying float energy;
#include <fog_pars_vertex>
void main(){vec4 mvPosition=modelViewMatrix*vec4(cPos,1.);float rad=length(mat3(modelViewMatrix)*axisA);d=position.xy;energy=beadColor;mvPosition.xy+=d*rad;mvPosition.z+=rad*.47;gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`;
const fastFragment=`uniform sampler2D cap;varying vec2 d;varying float energy;
#include <fog_pars_fragment>
void main(){if(dot(d,d)>1.)discard;gl_FragColor=vec4(texture2D(cap,d*.495+.5).rgb*energy,1.);
#include <fog_fragment>
#include <colorspace_fragment>
}`;
export async function loadMats(){const ld=new T.TextureLoader();const tex=await Promise.all(['tissue-n',...names].map(n=>ld.loadAsync('./assets/'+n+'.jpg')));tex[0].wrapS=tex[0].wrapT=T.RepeatWrapping;names.forEach((name,i)=>{const cap=tex[i+1];cap.colorSpace=T.SRGBColorSpace;const uniforms=T.UniformsUtils.merge([T.UniformsLib.fog,{}]);uniforms.cap={value:cap};uniforms.grain={value:tex[0]};mats[name]=new T.ShaderMaterial({vertexShader:tissueVert,fragmentShader:tissueFrag,vertexColors:true,side:T.DoubleSide,fog:true,uniforms});mats[name].name=name;impostors[name]=new T.ShaderMaterial({vertexShader:beadVert,fragmentShader:beadFrag,uniforms:{...uniforms},fog:true});impostors[name].name=name+' beads';mats[name+'Bead']=impostors[name];spherical[name]=new T.ShaderMaterial({vertexShader:fastVertex,fragmentShader:fastFragment,uniforms:{...uniforms},fog:true})})}
function white(g){if(!g.getAttribute('color')){const c=new Float32Array(g.attributes.position.count*3);c.fill(1);g.setAttribute('color',new T.BufferAttribute(c,3))}return g}
export function mesh(g,m,par){const obj=new T.Mesh(white(g),typeof m==='string'?mats[m]:m);if(par)par.add(obj);return obj}
// Retain a silhouette-preserving second tessellation of each parametric patch. Both
// index buffers address the same light-map UVs, so moving parts never lose their texture.
function gridLOD(g,nu,nv){const a=g.index?.array;if(!a||a.length<144)return g;const out=[],nx=Math.min(nu,Math.max(5,Math.ceil(nu*.53))),ny=Math.min(nv,Math.max(5,Math.ceil(nv*.53))),C=nu+1;let sign=1;for(let j=0;j<Math.min(60,a.length);j+=3){const u=a[j],v=a[j+1],w=a[j+2],d=((v%C)-(u%C))*(Math.floor(w/C)-Math.floor(u/C))-((w%C)-(u%C))*(Math.floor(v/C)-Math.floor(u/C));if(d){sign=Math.sign(d);break}}for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const r0=Math.round(j*nv/ny)*C,r1=Math.round((j+1)*nv/ny)*C,c0=Math.round(i*nu/nx),c1=Math.round((i+1)*nu/nx),p=r0+c0,q=r0+c1,r=r1+c0,t=r1+c1;if(sign>0)out.push(p,q,r,q,t,r);else out.push(p,r,q,q,r,t)}g.userData.coarse=out;return g}
// A two-parameter surface. Optional fourth component is a local occlusion value.
export function patch(par,m,nu,nv,point,tu=1,tv=1){nu=Math.max(4,Math.round(nu*.86));nv=Math.max(3,Math.round(nv*.86));const p=[],uv=[],idx=[],col=[];for(let j=0;j<=nv;j++){for(let i=0;i<=nu;i++){const u=i/nu,v=j/nv,q=point(u,v);p.push(q.x,q.y,q.z);uv.push(u*tu,v*tv);const k=q.ao??1;col.push(k,k,k);if(i<nu&&j<nv){const a=j*(nu+1)+i,b=a+1,c=a+nu+1;idx.push(a,b,c,b,c+1,c)}}}const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();const n=g.attributes.normal,avg=(a,b)=>{const v=V().fromBufferAttribute(n,a).add(V().fromBufferAttribute(n,b)).normalize();n.setXYZ(a,v.x,v.y,v.z);n.setXYZ(b,v.x,v.y,v.z)};for(let j=0;j<=nv;j++){let a=j*(nu+1),b=a+nu;if(Math.abs(p[a*3]-p[b*3])+Math.abs(p[a*3+1]-p[b*3+1])+Math.abs(p[a*3+2]-p[b*3+2])<.00001)avg(a,b)}for(let i=0;i<=nu;i++){let a=i,b=nv*(nu+1)+i;if(Math.abs(p[a*3]-p[b*3])+Math.abs(p[a*3+1]-p[b*3+1])+Math.abs(p[a*3+2]-p[b*3+2])<.00001)avg(a,b)}return mesh(gridLOD(g,nu,nv),m,par)}
export function shade(p,c){p.ao=c;return p}
const sg={};export function sphereGeo(seg=16,rows=12){const id=seg+':'+rows;return sg[id]||(sg[id]=white(gridLOD(new T.SphereGeometry(1,seg,rows),seg,rows)))}
export function ball(par,mat,x,y,z,sx,sy=sx,sz=sx){const o=mesh(sphereGeo(24,16),mat,par);o.position.set(x,y,z);o.scale.set(sx,sy,sz);return o}
export function glob(par,mat,pos,sc,rough=.07,seed=0,detail=1){return patch(par,mat,Math.round(42*detail),Math.round(28*detail),(u,v)=>{let phi=TAU*u,th=(.00005+v*.9999)*PI;let x=Math.cos(phi)*Math.sin(th),y=Math.sin(phi)*Math.sin(th),z=Math.cos(th);const n=field(x*1.55,y*1.55,z*1.55,seed),r=1+n*rough;return shade(V(pos.x+x*sc.x*r,pos.y+y*sc.y*r,pos.z+z*sc.z*r),.84+.17*n+.07*z)},2.5,1.7)}
export function tube(par,m,pts,rad=.03,seg=60,sides=8,closed=false){let c=pts.isCurve?pts:new T.CatmullRomCurve3(pts,closed,'centripetal');const geo=new T.TubeGeometry(c,seg,rad,sides,closed);return mesh(gridLOD(geo,sides,seg),m,par)}
export function curvePts(fn,n){return Array.from({length:n+1},(_,i)=>fn(i/n))}
export function ring(par,m,fn,rad,seg=100){const pts=Array.from({length:seg},(_,i)=>fn(i/seg));return tube(par,m,pts,rad,seg,7,true)}
export const pose=(p,s,q=null,b=1)=>({p,s,q,b});const qId=new T.Quaternion(),dmy=new T.Object3D();
export function beads(par,mat,data,seg=9,rows=7,geo=null){if(!data.length)return null;if(impostors[mat]&&!geo){const geom=new T.InstancedBufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));geom.setIndex([0,1,2,0,2,3]);const pp=[],aa=[],bb=[],cc=[],colors=[];let box=new T.Box3();for(const d of data){let {p,s,q,b}=d;if(typeof s==='number')s=V(s,s,s);q=q||qId;pp.push(...p.toArray());aa.push(...V(s.x,0,0).applyQuaternion(q).toArray());bb.push(...V(0,s.y,0).applyQuaternion(q).toArray());cc.push(...V(0,0,s.z).applyQuaternion(q).toArray());colors.push(b??1);box.expandByPoint(p)}for(const [id,a,n] of [['cPos',pp,3],['axisA',aa,3],['axisB',bb,3],['axisC',cc,3],['beadColor',colors,1]])geom.setAttribute(id,new T.InstancedBufferAttribute(new Float32Array(a),n));geom.instanceCount=data.length;geom.boundingSphere=box.expandByScalar(.3).getBoundingSphere(new T.Sphere());let o=new T.Mesh(geom,data[0].sphere&&spherical[mat]?spherical[mat]:impostors[mat]);o.userData.noBake=true;o.userData.beadField=true;par.add(o);return o}const o=new T.InstancedMesh(geo||sphereGeo(seg,rows),mats[mat+'Bead']||mats[mat],data.length);const color=new T.Color();data.forEach(({p,s,q,b},i)=>{dmy.position.copy(p);typeof s==='number'?dmy.scale.setScalar(s):dmy.scale.copy(s);dmy.quaternion.copy(q||qId);dmy.updateMatrix();o.setMatrixAt(i,dmy.matrix);const v=b??1;color.setRGB(v,v,v);o.setColorAt(i,color)});o.instanceMatrix.needsUpdate=true;par.add(o);return o}
export function zOrient(n){return new T.Quaternion().setFromUnitVectors(V(0,0,1),n.clone().normalize())}
export function yOrient(n){return new T.Quaternion().setFromUnitVectors(V(0,1,0),n.clone().normalize())}
export function bake(root){root.updateWorldMatrix(true,true);const inv=new T.Matrix4().copy(root.matrixWorld).invert(),byMat=new Map(),remove=[];root.traverse(o=>{if(!o.isMesh||o.isInstancedMesh||Array.isArray(o.material)||o.userData.noBake)return;let g=o.geometry.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inv,o.matrixWorld));if(!byMat.has(o.material))byMat.set(o.material,[]);byMat.get(o.material).push(g);remove.push(o)});for(const o of remove)o.removeFromParent();for(const [m,gs] of byMat){const g=gs.length===1?gs[0]:mergeGeometries(gs,false);if(gs.length>1){const ids=[];let off=0;for(const sub of gs){let ii=sub.userData.coarse||sub.index.array;for(let k=0;k<ii.length;k++)ids.push(off+ii[k]);off+=sub.attributes.position.count}g.userData.coarse=ids}root.add(new T.Mesh(g,m));if(gs.length>1)gs.forEach(i=>i.dispose())}return root}
export function dotTexture(){let c=document.createElement('canvas');c.width=c.height=64;const ctx=c.getContext('2d'),g=ctx.createRadialGradient(32,32,0,32,32,31);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.24,'rgba(255,255,255,.88)');g.addColorStop(.53,'rgba(255,255,255,.22)');g.addColorStop(1,'rgba(255,255,255,0)');ctx.fillStyle=g;ctx.fillRect(0,0,64,64);return new T.CanvasTexture(c)}
export function atmosphere(parent,n=120){const p=[],c=[];for(let i=0;i<n;i++){p.push(rnd(-15,15),rnd(-6.5,6.5),rnd(-8,2));const k=rnd(.35,.82);c.push(k*.65,k,k*.87)}const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(p,3));geo.setAttribute('color',new T.Float32BufferAttribute(c,3));const m=new T.PointsMaterial({map:dotTexture(),size:.055,transparent:true,opacity:.48,depthWrite:false,vertexColors:true,blending:T.AdditiveBlending});const dust=new T.Points(geo,m);parent.add(dust);return dust}
