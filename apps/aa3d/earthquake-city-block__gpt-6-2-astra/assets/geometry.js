import * as T from 'three';
const box=new T.BoxGeometry(1,1,1),cyls=new Map();const v1=new T.Vector3(),v2=new T.Vector3(),scale=new T.Vector3(),pos=new T.Vector3(),quat=new T.Quaternion(),mat=new T.Matrix4(),normalMat=new T.Matrix3(),col=new T.Color(),up=new T.Vector3(0,1,0);
export let seed=81571;export const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;},choose=a=>a[Math.floor(rand()*a.length)];
export class Batch{
 constructor(){this.p=[];this.n=[];this.c=[];this.i=[];this.uv=[];}
 put(g,x,y,z,w,h,d,color,q){pos.set(x,y,z);scale.set(w,h,d);mat.compose(pos,q||quat.identity(),scale);return this.add(g,mat,color);}
 add(g,m,color='#ffffff'){
  const p=g.attributes.position,n=g.attributes.normal,vc=g.attributes.color,uv=g.attributes.uv,base=this.p.length/3;col.set(color);normalMat.getNormalMatrix(m);
  for(let i=0;i<p.count;i++){v1.fromBufferAttribute(p,i).applyMatrix4(m);this.p.push(v1.x,v1.y,v1.z);v2.fromBufferAttribute(n,i).applyMatrix3(normalMat).normalize();this.n.push(v2.x,v2.y,v2.z);this.c.push(col.r*(vc?vc.getX(i):1),col.g*(vc?vc.getY(i):1),col.b*(vc?vc.getZ(i):1));this.uv.push(uv?uv.getX(i):0,uv?uv.getY(i):0);}
  if(g.index)for(let i=0;i<g.index.count;i++)this.i.push(base+g.index.getX(i));else for(let i=0;i<p.count;i++)this.i.push(base+i);return this;
 }
 box(x,y,z,w,h,d,c,rx=0,ry=0,rz=0){const q=quat.setFromEuler(new T.Euler(rx,ry,rz));return this.put(box,x,y,z,w,h,d,c,q);}
 cyl(x,y,z,rT,rB,h,c,sides=16){let key=sides+':'+(rT/rB).toFixed(4),g=cyls.get(key);if(!g){g=new T.CylinderGeometry(rT/rB,1,1,sides);cyls.set(key,g);}return this.put(g,x,y,z,rB,h,rB,c);}
 beam(a,b,w,d,c){const p=new T.Vector3(...a),q=new T.Vector3(...b),dir=q.clone().sub(p),l=dir.length(),rot=new T.Quaternion().setFromUnitVectors(up,dir.normalize());p.lerp(q,.5);return this.put(box,p.x,p.y,p.z,w,l,d,c,rot);}
 face(a,b,c,d,color,uv=[0,0,1,0,1,1,0,1]){
  let k=this.p.length/3;let n=new T.Vector3(...b).sub(new T.Vector3(...a)).cross(new T.Vector3(...d).sub(new T.Vector3(...a))).normalize();col.set(color);
  for(const p of [a,b,c,d]){this.p.push(...p);this.n.push(n.x,n.y,n.z);this.c.push(col.r,col.g,col.b);}this.uv.push(...uv);this.i.push(k,k+1,k+2,k,k+2,k+3);
 }
 geometry(){let g=new T.BufferGeometry();for(const [n,a,sz] of [['position',this.p,3],['normal',this.n,3],['color',this.c,3],['uv',this.uv,2]])g.setAttribute(n,new T.Float32BufferAttribute(a,sz));g.setIndex(this.i);g.computeBoundingSphere();return g;}
 mesh(parent,material,name=''){if(!this.p.length)return;const m=new T.Mesh(this.geometry(),material||new T.MeshLambertMaterial({vertexColors:true}));m.name=name;m.castShadow=m.receiveShadow=true;parent.add(m);return m;}
}
export const texLoader=new T.TextureLoader();export function texture(path,repeat=true){let m=texLoader.load('./assets/'+path);m.colorSpace=T.SRGBColorSpace;if(repeat)m.wrapS=m.wrapT=T.RepeatWrapping;m.anisotropy=4;return m;}
export function canvasTex(w,h,draw,repeat=false){let c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);let t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;if(repeat)t.wrapS=t.wrapT=T.RepeatWrapping;return t;}
export function facadeTexture(rows,bays,palette,style){
 const w=bays*40,h=rows*28;
 return canvasTex(w,h,(ctx)=>{
  let tint=new T.Color(),tint2=new T.Color();
  for(let j=0;j<rows;j++)for(let i=0;i<bays;i++){
   // Coherent bands of reflected sky pass across many panes. An occasional
   // warm office or half-drawn blind interrupts the continuous curtain wall.
   const U=i/bays,V=j/rows,light=.52+.22*Math.sin(U*7.2-V*6.8)+.17*Math.cos(U*14+V*4.1)+.2*(1-V);
   tint.set(palette[1]).lerp(tint2.set(palette[0]),.68*light).multiplyScalar(.84+.37*light+rand()*.12);
   let sky=Math.sin(U*9.1+V*7.3)+.45*Math.cos(U*21.2-V*13.4);
   if(sky>.31)tint.lerp(tint2.set(style==='warm'?'#afbcac':style==='slab'?'#bed6cd':'#bed5df'),Math.min(.45,sky*.31));
   let g=ctx.createLinearGradient(i*40,j*28,i*40+12,j*28+28);g.addColorStop(0,tint.getStyle());g.addColorStop(1,tint.multiplyScalar(.78).getStyle());ctx.fillStyle=g;ctx.fillRect(i*40,j*28,40,28);
   if(rand()<.10){ctx.fillStyle=choose(['#c9c7ac','#b3c0b3','#b2c4c0','#d6c29d']);let sh=Math.floor(rand()*13+5);ctx.fillRect(i*40+2,j*28+2,36,sh);ctx.fillStyle='rgba(119,127,115,.3)';for(let k=4;k<sh;k+=3)ctx.fillRect(i*40+2,j*28+k,36,.9);}
   if(rand()<.043){ctx.fillStyle='rgba(239,211,164,.46)';ctx.fillRect(i*40+2,j*28+2,35,22);}
   ctx.fillStyle=style==='warm'?'#ab987c':style==='slab'?'#a6beb5':'#355461';ctx.fillRect(i*40,j*28,style==='warm'?4:1.9,28);ctx.fillRect(i*40,j*28+24,40,style==='slab'?3.6:3.3);
   ctx.fillStyle='rgba(228,235,222,.47)';ctx.fillRect(i*40,j*28,.8,24);ctx.fillRect(i*40,j*28,40,1.2);
   ctx.fillStyle='rgba(37,52,51,.25)';ctx.fillRect(i*40,j*28+6.8,40,1);
  }
 },true);
}
// Four elevations of a volume. Split tall faces so the shader bends the facade
// with height rather than translating a single rigid box.
export function walls(B,x,z,w,d,y0,y1,colsX,colsZ,rows,color='#ffffff',bands=1){
 for(let k=0;k<bands;k++){
  let a=y0+(y1-y0)*k/bands,b=y0+(y1-y0)*(k+1)/bands;
  let L=x-w/2,R=x+w/2,F=z+d/2,K=z-d/2,uv=v=>[0,rows*k/bands,v,rows*k/bands,v,rows*(k+1)/bands,0,rows*(k+1)/bands];
  B.face([L,a,F],[R,a,F],[R,b,F],[L,b,F],color,uv(colsX));B.face([R,a,K],[L,a,K],[L,b,K],[R,b,K],color,uv(colsX));
  B.face([L,a,K],[L,a,F],[L,b,F],[L,b,K],color,uv(colsZ));B.face([R,a,F],[R,a,K],[R,b,K],[R,b,F],color,uv(colsZ));
 }
}
export function sign(parent,text,w,h,x,y,z,background='#234443',ink='#f3e3c5',opts={}){
 const W=768,H=Math.round(W*h/w);let t=canvasTex(W,H,(c)=>{c.fillStyle=background;c.fillRect(0,0,W,H);c.fillStyle=ink;c.textAlign='center';c.textBaseline='middle';c.font='bold '+(H*(opts.size||.59))+'px '+(opts.font||'sans-serif');c.fillText(text,W/2,H*.54,W*.93);});let m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshLambertMaterial({map:t}));m.position.set(x,y,z);parent.add(m);return m;
}
export function rooftop(B,x,y,z,w,d){
 B.box(x,y+.045,z,w+.12,.09,d+.12,'#bcb9a5'); B.box(x,y+.1,z,w-.10,.028,d-.10,'#7c827a');
 for(let s of [-1,1]){B.box(x+s*(w/2-.04),y+.17,z,.09,.18,d,'#c6c1aa');B.box(x,y+.17,z+s*(d/2-.04),w,.18,.09,'#c6c1aa');}
}
export function hvac(B,x,y,z,w=1){
 B.box(x,y+.18*w,z,.85*w,.36*w,.66*w,'#aeb4aa');B.box(x,y+.365*w,z,.88*w,.035*w,.69*w,'#d2d0be');B.cyl(x,y+.393*w,z,.235*w,.235*w,.036*w,'#606e6b',16);B.cyl(x,y+.415*w,z,.075*w,.075*w,.02*w,'#9aa19a',12);
 for(let j=0;j<5;j++)B.box(x+(-.28+j*.14)*w,y+.18*w,z+.337*w,.07*w,.22*w,.014*w,'#6e7975');
}
