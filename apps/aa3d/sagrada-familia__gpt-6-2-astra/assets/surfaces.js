import * as THREE from 'three';
import {jdata} from './junction.js';
const TAU=Math.PI*2, V=(x,y,z)=>new THREE.Vector3(x,y,z);
function skin(fn,nt,ny,material,a0=0,a1=TAU){let p=[],uv=[],f=[];for(let i=0;i<=ny;i++){let t=i/ny;for(let j=0;j<=nt;j++){let a=a0+(a1-a0)*j/nt;let v=fn(a,t);p.push(v.x,v.y,v.z);uv.push(j/nt*5,t*3);if(i<ny&&j<nt){let k=i*(nt+1)+j;f.push(k,k+nt+1,k+nt+2,k,k+nt+2,k+1)}}}let g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(f);g.computeVertexNormals();let m=new THREE.Mesh(g,material);m.castShadow=true;m.receiveShadow=true;return m;}
const line=(pts,col,closed=false,overlay=false,dashed=false)=>{let g=new THREE.BufferGeometry().setFromPoints(pts),opts={color:col,transparent:true,opacity:overlay?.86:.95,depthTest:!overlay,toneMapped:false},mat=dashed?new THREE.LineDashedMaterial({...opts,dashSize:.22,gapSize:.12}):new THREE.LineBasicMaterial(opts);let l=closed?new THREE.LineLoop(g,mat):new THREE.Line(g,mat);if(dashed)l.computeLineDistances();if(overlay)l.renderOrder=4;return l;};
function profile(fn,N=97,from=0,to=1){return Array.from({length:N},(_,i)=>fn(from+(to-from)*i/(N-1)))}
function ring(r,y,col,overlay=false){return line(profile(t=>V(r*Math.cos(t*TAU),y,r*Math.sin(t*TAU))),col,true,overlay)}
function metal(hex){return new THREE.MeshStandardMaterial({color:hex,roughness:.72,metalness:.13,side:THREE.DoubleSide})}
export function makeSpecimen(id,tex){
 let main=new THREE.Group(),solids=new THREE.Group(),guides=new THREE.Group(),sections=new THREE.Group(),base=new THREE.Group();main.add(solids,guides,sections,base);let stone=new THREE.MeshStandardMaterial({color:0xdcc6a7,roughness:.9,map:tex,side:THREE.DoubleSide}),inner=new THREE.MeshStandardMaterial({color:0xb59e83,roughness:.93,map:tex,side:THREE.DoubleSide}),brass=metal(0xbfac92),rim=metal(0x5d5868),lilac=0xcfc0ef,bronze=0xffcf94;
 function cylinder(group,y,r0,r1,h,mat,n=80){let m=new THREE.Mesh(new THREE.CylinderGeometry(r1,r0,h,n),mat);m.position.y=y;m.castShadow=true;m.receiveShadow=true;group.add(m);return m}
 let R=id==='hyperboloid'?5.25:id==='stair'?4.7:5.05;let pod=R+1.38;
 cylinder(base,-.65,pod*.96,pod,.42,rim);cylinder(base,-.38,pod,pod,.14,brass);cylinder(base,-.18,pod,pod*.995,.29,metal(0x4a4858));
 base.add(ring(pod-.25,-.02,0x96909d));let tickPos=[];for(let i=0;i<120;i++){let a=TAU*i/120;[pod-.26,pod-(i%10===0?.55:.39)].forEach(r=>tickPos.push(r*Math.cos(a),-.015,r*Math.sin(a)))}let tg=new THREE.BufferGeometry();tg.setAttribute('position',new THREE.Float32BufferAttribute(tickPos,3));base.add(new THREE.LineSegments(tg,new THREE.LineBasicMaterial({color:0x88818e,transparent:true,opacity:.67})));
 if(id==='hyperboloid'){
  let H=11.8,phi=THREE.MathUtils.degToRad(132),cos=Math.cos,sin=Math.sin,rf=t=>R*Math.hypot(cos(phi/2),sin(phi/2)*(2*t-1));let open=.92-.86,end=.92+.86;
  for(let [rad,mat] of [[1,stone],[.958,inner]])solids.add(skin((a,t)=>V(rad*rf(t)*cos(a),H*t,rad*rf(t)*sin(a)),104,48,mat,end,open+TAU));
  for(let a of [open,end]){solids.add(skin((s,t)=>{let r=(1-.042*s)*rf(t);return V(r*cos(a),H*t,r*sin(a))},1,48,brass,0,1));guides.add(line(profile(t=>V(rf(t)*cos(a),H*t,rf(t)*sin(a))),bronze));}
  for(let t of [0,1])solids.add(skin((a,s)=>{let r=rf(t)*(1-.042*s);return V(r*cos(a),t*H,r*sin(a))},104,1,brass,end,open+TAU));
  for(let j=0;j<34;j++)for(let s of [-1,1]){let a=TAU*j/34,r=R*1.0055;guides.add(line([V(r*cos(a),.012,r*sin(a)),V(r*cos(a+s*phi),H,r*sin(a+s*phi))],s>0?lilac:bronze));}
  for(let t of [0,.5,1])sections.add(ring(rf(t)*1.008,H*t,0xffe4be));
  sections.add(line([V(0,0,0),V(0,H+1.05,0)],0xb7acbe,false,false,true));
 }else if(id==='column'){
  const n=5,H=13,r0=2.45;
  function point(a,t,k=1){let count=n,phase=0,tt=t;if(t<.56){tt=t/.56}else if(t<.84){count=n*2;phase=Math.PI/(2*n);tt=(t-.56)/.28}else{count=n*4;phase=3*Math.PI/(4*n);tt=(t-.84)/.16}
   let alpha=Math.PI/count,d=tt*alpha*.5,fold=a=>THREE.MathUtils.euclideanModulo(a+alpha,2*alpha)-alpha;
   let rr=r0*(1-.3*t)*Math.cos(alpha)/Math.max(Math.cos(fold(a-phase+d)),Math.cos(fold(a-phase-d)));return V(k*rr*Math.cos(a),H*t,k*rr*Math.sin(a));}
  solids.add(skin(point,140,84,stone));
  for(let j=0;j<n;j++)for(let s of [-1,1]){let a=j*TAU/n+Math.PI/n;guides.add(line(profile(t=>point(a+s*(t/.56)*Math.PI/(2*n),t,1.008),45,0,.56),s>0?lilac:bronze))}
  for(let j=0;j<10;j++)guides.add(line(profile(t=>point(j*TAU/10+Math.PI/10+(t-.56)*.3,t,1.008),40,.56,1),lilac));
  for(let t of [.003,.56,.84,1])sections.add(line(profile(a=>point(a,t,1.025),161,0,TAU),bronze,true));
  cylinder(solids,.002,r0*.988,r0*.988,.025,inner,5).rotation.y=Math.PI/2;
  cylinder(solids,H,r0*.7,r0*.7,.024,inner,20);
 }else if(id==='junction'){
  const unpack=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;let g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(Float32Array.from(new Int16Array(unpack(jdata[0])),v=>v/1024),3));g.setAttribute('normal',new THREE.BufferAttribute(new Int8Array(unpack(jdata[1])),3,true));g.setIndex(new THREE.BufferAttribute(new Uint16Array(unpack(jdata[2])),1));
  let m=new THREE.Mesh(g,metal(0xd9c7ad));m.castShadow=m.receiveShadow=true;solids.add(m);
  solids.add(skin((a,t)=>{let r=(.954-.096*t)*(1+.03*Math.cos(8*a+.23*t));return V(r*Math.cos(a),1.63*t,r*Math.sin(a));},56,9,stone));
  jdata[3].forEach((p,k)=>guides.add(line(p.map(([x,y,z])=>V(x,y,z)),k%3?0x715493:0xab7449,false,true,true)));
  guides.add(line([V(0,.1,0),V(0,3.95,0)],bronze,false,true,true));
  sections.add(ring(.96,.08,bronze));

 } else{
  let H=12,n=53,turns=1.90,r=.91;for(let j=0;j<n;j++){
   let a=j*TAU*turns/n,b=(j+1)*TAU*turns/n+.003,lo=j*H/n,hi=(j+1)*H/n;
   let s=new THREE.Shape();s.moveTo(r*Math.cos(a),-r*Math.sin(a));s.lineTo(R*Math.cos(a),-R*Math.sin(a));s.absarc(0,0,R,-a,-b,true);s.lineTo(r*Math.cos(b),-r*Math.sin(b));s.absarc(0,0,r,-b,-a,false);s.closePath();
   let g=new THREE.ExtrudeGeometry(s,{depth:H/n+.07,bevelEnabled:false,curveSegments:55});g.rotateX(-Math.PI/2);g.translate(0,lo-.06,0);let m=new THREE.Mesh(g,stone);m.castShadow=m.receiveShadow=true;solids.add(m);
   guides.add(line([V(r*Math.cos(a),hi+.024,r*Math.sin(a)),V(R*Math.cos(a),hi+.024,R*Math.sin(a))],j%2?lilac:bronze));
  }
  // A continuous helicoidal soffit unites the stepped upper treads.
  solids.add(skin((a,t)=>{let rr=r+(R-r)*t;return V(rr*Math.cos(a),a/(turns*TAU)*H-.27,rr*Math.sin(a));},175,1,inner,0,turns*TAU));
  for(let rr of [r,R])solids.add(skin((a,t)=>V(rr*Math.cos(a),a/(turns*TAU)*H-.27+.23*t,rr*Math.sin(a)),175,1,stone,0,turns*TAU));
  for(let rr of [r,R]){for(let h of [.02,.50])sections.add(line(profile(t=>V(rr*Math.cos(t*TAU*turns),h+H*t,rr*Math.sin(t*TAU*turns)),260),rr===r?lilac:bronze));}
  sections.add(line([V(0,0,0),V(0,H+.65,0)],lilac,false,false,true));
 }
 solids.traverse(m=>{if(m.isMesh)m.userData.surface=id==='hyperboloid'?'Hyperboloid vault':id==='column'?'Double-twist column':id==='junction'?'Branch junction':'Spiral stair';});
 main.userData={guides,sections,solids};return main;
}
