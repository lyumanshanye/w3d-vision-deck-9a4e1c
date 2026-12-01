import * as T from 'three';
import {Batch,rand,choose,canvasTex,texLoader,texture,facadeTexture,walls,sign,rooftop,hvac} from './geometry.js';
import {specs} from './model.js';
export const blocks=[
 {x:-20.1,z:-.50,w:5.75,d:3.7,h:2.62,top:3.45},
 {x:-13.05,z:-1.45,w:4.65,d:3.6,h:4.43,top:5.65},
 {x:-5.55,z:.18,w:4.68,d:3.44,h:5.92,top:6.36},
 {x:2.16,z:-1.1,w:5.10,d:4.04,h:7.78,top:8.18},
 {x:9.58,z:.30,w:3.98,d:3.43,h:10.48,top:11.52},
 {x:18.02,z:-.69,w:3.79,d:3.48,h:13.90,top:14.24}
];
export const floorY=.19,weakH=1.48,deckY=11.74,brassCenter=deckY+1.03;
const white='#ece6d3',cream='#d2c9b3',iron='#384f54',blue='#516970',copper='#ad7850';
function deform(material,u){
 const weak=u.uWeak.value>.5;const decl=weak?'attribute vec3 aMode;uniform float uF,uDir;':'attribute float aMode;';
 const def=weak?`transformed.x+=uQ*aMode.x;float lo=aMode.y,dy=aMode.z;
 float a=-uDir*uF*.133*lo;
 transformed.x+=(cos(a)-1.)*position.x-sin(a)*dy+uF*uDir*.26*sin(lo*3.14159265);
 transformed.y+=sin(a)*position.x+(cos(a)-1.)*dy-uF*1.04*lo;`:`transformed.x+=uQ*aMode;`;
 material.onBeforeCompile=s=>{Object.assign(s.uniforms,u);s.vertexShader=decl+'uniform float uQ;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+def);};material.customProgramCacheKey=()=>weak?'soft-mode-v4':'first-mode-v4';
}
function applyDeform(mesh,u){
 const p=mesh.geometry.attributes.position,weak=u.uWeak.value>.5,mode=[];for(let i=0;i<p.count;i++){let y=p.getY(i),h=u.uH.value;if(weak){let lo=Math.min(1,Math.max(0,y/weakH)),dy=Math.max(0,y-weakH);mode.push(.64*lo+.36*Math.min(1,dy/(h-weakH)),lo,dy);}else mode.push(Math.pow(Math.max(0,Math.min(1,y/h)),1.4));}
 mesh.geometry.setAttribute('aMode',new T.Float32BufferAttribute(mode,weak?3:1));deform(mesh.material,u);let depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});deform(depth,u);mesh.customDepthMaterial=depth;mesh.geometry.computeBoundingSphere();mesh.geometry.boundingSphere.radius+=3.5;
}
function rail(B,x,y,z,w,h,c){B.box(x,y+h,z,w,.032,.036,c);B.box(x,y+h*.48,z,w,.020,.027,c);let n=Math.ceil(w/.43);for(let i=0;i<=n;i++)B.box(x-w*.5+i*w/n,y+h*.5,z,.025,h,.035,c);}
function garden(B,x,y,z,w,d){B.box(x,y+.07,z,w,.14,d,'#bdad8d');B.box(x,y+.185,z,w-.09,.15,d-.07,choose(['#7c8962','#788b6e','#8d9b69']));}
function door(B,x,z,w,h){B.box(x,h/2,z,w,h,.05,'#284448');for(const s of [-1,0,1])B.box(x+s*w/2,h/2,z+.03,.035,h,.04,'#a09981');B.box(x,h*.78,z+.03,w,.035,.04,'#aba893');}
function pent(B,x,y,z,w,d,h,c){B.box(x,y+h/2,z,w,h,d,c);B.box(x,y+h,z,w+.11,.065,d+.11,'#b9b8a7');}
const skyMirror=new T.CubeTextureLoader().load(['px','nx','py','ny','pz','nz'].map(n=>'./assets/ref-'+n+'.jpg'));skyMirror.colorSpace=T.SRGBColorSpace;
function glassM(t,i){return i<3?new T.MeshLambertMaterial({map:t,vertexColors:true}):new T.MeshPhongMaterial({map:t,vertexColors:true,envMap:skyMirror,combine:T.MixOperation,reflectivity:i===4?.055:.105,shininess:52,specular:0x293a3c});}
export function makeBuildings(city,irradiance){
 let cursor=0;
 function lightBake(m){
  const vc=m.geometry.attributes.color;for(let i=0;i<vc.count;i++){vc.setXYZ(i,vc.getX(i)*irradiance[cursor++]/135,vc.getY(i)*irradiance[cursor++]/135,vc.getZ(i)*irradiance[cursor++]/135);}
  const src=m.material;m.material=new T.MeshBasicMaterial({vertexColors:true,map:src.map||null,envMap:src.envMap||null,combine:src.combine??T.MultiplyOperation,reflectivity:src.reflectivity??0});src.dispose();
 }
 let out=[],crown;
 blocks.forEach((b,id)=>{
  const p=new T.Group();p.position.set(b.x,floorY,b.z);p.name=specs[id].name;city.add(p);
  const B=new Batch(),F=new Batch(),G=new Batch();const {w,d,h}=b;let fac;
  let u={uQ:{value:0},uH:{value:id===5?deckY:h},uWeak:{value:id===2?1:0},uF:{value:0},uDir:{value:1}};
  // A plinth stays at grade, continuous with the fixed support of the modal shape.
  B.box(0,.055,0,w+.22,.11,d+.22,'#b1ae9c');
  if(id===0){
   fac=texture('mill-bay.jpg');walls(F,0,0,w,d,.11,h,6,4,3,'#fff6e8',3);
   for(let i=0;i<=6;i++)for(let s of [-1,1])B.box(-w/2+w*i/6,h*.5,s*d/2,.09,h,.10,'#ae8267');
   for(let s of [-1,1])B.box(s*w/2,h*.5,0,.11,h,.12,'#aa8169');
   for(let i=0;i<3;i++)B.box(0,.18+i*.84,0,w+.09,.055,d+.09,'#c59c7a');
   B.box(0,h-.05,0,w+.15,.13,d+.15,'#c39d7e');rooftop(B,0,h,0,w,d);
   // North-light sawteeth above an old factory floor.
   for(let j=0;j<3;j++){
    let z=-1.13+j*.97,yy=h+.16,front=z+.37,back=z-.38,l=-2.13,r=2.02;
    B.face([l,yy,front],[r,yy,front],[r,yy+.43,front],[l,yy+.43,front],'#6b8a8c');B.face([l,yy+.43,front],[r,yy+.43,front],[r,yy,back],[l,yy,back],'#8e978d');
    for(let k=0;k<6;k++)B.box(l+(r-l)*k/5,yy+.20,front+.006,.035,.42,.02,cream);
    B.face([r,yy,front],[r,yy,back],[r,yy+.43,front],[r,yy+.43,front],'#84938e');B.face([l,yy,back],[l,yy,front],[l,yy+.43,front],[l,yy+.43,front],'#7a8b85');
    for(let s of [l,r])B.beam([s,yy,back],[s,yy+.43,front],.068,.055,blue);
   }
   for(let xx of [-2.23,-1.65]){B.cyl(xx,h+.49,-1.30,.098,.13,.92,'#925f45',12);B.cyl(xx,h+.98,-1.30,.14,.14,.10,'#66574a',12);}
   B.box(-.8,.72,d/2+.052,2.25,.62,.10,'#9b7858');door(B,-.9,d/2+.13,.72,.90);
   B.box(-.60,1.01,d/2+.27,2.34,.105,.69,'#527c77',-.09);B.box(1.36,1.22,d/2+.03,2.38,.48,.09,'#394e50');
  }
  if(id===1){
   fac=texture('linden-elevations.jpg');fac.repeat.set(.2,1/7);walls(F,0,0,w,d,.11,h,5,4,7,'#fff4e0',7);
   for(let j=0;j<7;j++){let y=.1+j*(h-.11)/7;B.box(0,y,0,w+.065,.052,d+.065,'#c6a483');
    for(let x of [-1.48,1.46]){
     if(j===0)continue;B.box(x,y+.025,d/2+.22,1.12,.07,.47,'#cfba99');rail(B,x,y+.06,d/2+.44,1.09,.20,'#657571');for(let s of [-1,1])B.box(x+s*.545,y+.16,d/2+.23,.03,.18,.42,'#869080');
     if((j+(x>0?0:1))%3===0){B.box(x-.28,y+.18,d/2+.3,.29,.18,.2,'#9e7159');B.box(x-.28,y+.29,d/2+.3,.27,.13,.19,'#718462');}
    }
   }
   for(let sx of [-1,1])for(let sz of [-1,1])B.box(sx*w/2,h*.50,sz*d/2,.12,h,.13,'#c0a68a');

   rooftop(B,0,h,0,w+.18,d+.16);pent(B,-1.02,h+.12,-.55,1.43,1.34,.49,'#bda88b');
   const tx=1.1,tz=-.47;for(let a of [-1,1])for(let s of [-1,1])B.box(tx+a*.30,h+.40,tz+s*.28,.058,.62,.06,'#535c54');
   B.cyl(tx,h+.76,tz,.48,.46,.61,'#966f4e',24);for(const off of [-.20,.02,.24])B.cyl(tx,h+.76+off,tz,.487,.487,.035,'#515958',24);B.cyl(tx,h+1.17,tz,.028,.55,.23,'#74847b',24);
   door(B,0,d/2+.11,.72,.65);B.box(0,.72,d/2+.27,1.01,.07,.62,'#4c7066');
  }
  if(id===2){
   fac=facadeTexture(11,9,['#82938e','#4b696d','#53696d','#788984'],'slab');
   // A genuinely open first story. Splitting columns at their hinge lets the
   // failed shape buckle independently of the rigid upper stories.
   for(let xx of [-1.95,-.68,.68,1.95])for(let zz of [-1.4,1.4]){
    for(let j=0;j<2;j++)B.box(xx,weakH*(.25+.5*j),zz,.17,weakH*.5,.19,'#c5ae90');B.box(xx,.08,zz,.29,.16,.31,'#968e7b');B.box(xx,weakH-.09,zz,.29,.18,.31,'#b6a084');
   }
   B.box(-.25,.64,-1.48,.92,1.28,.32,'#a69d86');B.box(0,weakH,0,w+.34,.18,d+.38,'#d5c6aa');
   walls(F,0,0,w,d,weakH+.07,h,1,1,1,'#fff9e9',11);
   for(let j=0;j<=11;j++){
    const y=weakH+(h-weakH)*j/11;
    B.box(0,y+.045,0,w+.16,.08,d+.15,white);B.box(0,y+.105,d/2+.06,w+.10,.052,.075,'#b18365');
    if(j<11){let xx=-.79+.17*(j%3===0?1:0); B.box(xx,y+.023,d/2+.22,w*.57,.071,.49,cream);B.box(xx,y+.17,d/2+.44,w*.56,.13,.06,'#c9b99f');B.box(xx,y+.248,d/2+.44,w*.56,.022,.046,iron);for(let l=0;l<6;l++)B.box(xx+(l/5-.5)*w*.56,y+.16,d/2+.445,.027,.19,.055,'#9e9f89');}
   }
   for(let s of [-1,1])for(let zz of [-d/2,d/2])B.box(s*w/2,(h+weakH)*.5,zz,.14,h-weakH,.15,'#d5bd9f');
   // A terra-cotta circulation spine distinguishes the stiff upper block
   // from its unbraced parking level.
   B.box(w*.301,(h+weakH)/2,d/2+.10,1.30,h-weakH,.31,'#bc8163');
   for(let j=0;j<11;j++){let y=weakH+(j+.51)*(h-weakH)/11;B.box(w*.301,y,d/2+.264,.47,.237,.028,'#4f6e71');B.box(w*.301,y-.125,d/2+.28,.52,.033,.063,'#c9ab89');B.box(w*.301,y,d/2+.282,.018,.21,.017,'#a7aea2');}
   B.box(w*.301,h+.09,d/2+.10,1.37,.16,.40,'#d0ae8e');
   rooftop(B,0,h+.10,0,w+.08,d+.06);pent(B,-.9,h+.2,-.55,1.75,1.03,.29,'#c5bea7');hvac(B,1.16,h+.24,.39,.80);
  }
  if(id===3){
   fac=facadeTexture(20,14,['#a5c8c0','#4b8c89','#7caaa1','#496f71'],'slab');
   const tiers=[[0,0,w,d,.12,2.73,7],[-.26,-.22,w-.69,d-.45,2.76,5.42,7],[.11,-.36,w-1.39,d-.83,5.45,h,6]];
   for(let ti=0;ti<tiers.length;ti++){
    let [xx,zz,ww,dd,lo,hi,num]=tiers[ti];walls(F,xx,zz,ww,dd,lo,hi,1,1,num/20,'#ffffff',num);
    for(let l=0;l<=num;l++){let yy=lo+(hi-lo)*l/num;B.box(xx,yy,zz,ww+.15,.075,dd+.16,'#d4d7c4');}
    for(let j=0;j<=4;j++){let x=xx+(j/4-.5)*ww;for(let s of [-1,1])B.box(x,(lo+hi)/2,zz+s*dd/2,.055,hi-lo,.055,'#b5c3b7');}
    rooftop(B,xx,hi,zz,ww+.11,dd+.09);
    if(ti<2){garden(B,xx+ww*.31,hi+.14,zz+dd*.43,ww*.24,.23);garden(B,xx-ww*.29,hi+.14,zz+dd*.43,ww*.28,.23);}
   }
   hvac(B,.13,h+.15,-.7,1.05);hvac(B,-.89,h+.15,-.43,.8);garden(B,.82,h+.16,.59,.9,.31);B.box(0,.68,d/2+.27,2.32,.083,.69,'#779087');
  }
  if(id===4){
   fac=facadeTexture(36,10,['#98aaa3','#5a7275','#7c8c85','#51696a'],'warm');
   const tiers=[[w,d,.12,1.20,4],[w-.28,d-.12,1.2,7.7,23],[w-.90,d-.57,7.7,9.26,5],[w-1.53,d-.98,9.26,h,4]];
   for(let k=0;k<tiers.length;k++){
    let [ww,dd,lo,hi,num]=tiers[k];walls(F,0,0,ww,dd,lo,hi,1,1,num/36,'#fff3df',num);
    for(let j=0;j<=6;j++)for(let s of [-1,1]){let xx=(j/6-.5)*ww;
     const bw=j===0||j===6?.16:(j%2?.094:.131);B.box(xx,(lo+hi)/2,s*dd/2,bw,hi-lo+.12,.13,'#c8ad86');B.box(xx,(hi+lo)/2,s*(dd/2+.073),bw*.36,hi-lo+.10,.031,'#ecdbc0');}
    for(let j=1;j<4;j++)for(let s of [-1,1])B.box(s*ww/2,(lo+hi)/2,(j/4-.5)*dd,.12,hi-lo,.11,'#c8aa82');
    B.box(0,hi+.03,0,ww+.09,.11,dd+.10,'#d4c1a3');B.box(0,hi+.10,0,ww+.04,.045,dd+.05,'#749084');
   }
   B.box(0,h+.25,0,1.65,.45,1.56,'#7f978a');B.cyl(0,h+.59,0,.38,.74,.36,'#86a196',4);B.cyl(0,h+.89,0,.04,.13,.31,'#a2997c',8);B.cyl(0,h+1.29,0,.018,.023,.59,'#6b7167',8);
   for(let s of [-1,1])B.box(s*.68,.56,d/2,.33,1.12,.25,'#c9b495');door(B,0,d/2+.045,1.02,1.02);
  }
  if(id===5){
   fac=facadeTexture(56,14,['#749cb0','#2d586e','#456a7d','#5a7f8e','#476d7e'],'tower');
   let ww=w,dd=d;const lo=.16,hi=deckY;
   walls(F,0,0,ww,dd,lo,hi,1,1,1,'#ffffff',36);
   for(let j=0;j<=56;j++)if(j%7===0)B.box(0,lo+(hi-lo)*j/56,0,w+.13,.073,d+.14,'#9baba9');
   for(let j=0;j<=4;j++)for(let s of [-1,1]){
    for(let k=0;k<4;k++){
     const yy=lo+(hi-lo)*(k+.5)/4;B.box((j/4-.5)*w,yy,s*(d/2+.014),j===0||j===4?.127:.050,(hi-lo)/4,.116,'#a8b3ae');
     if(j>0&&j<4)B.box(s*(w/2+.015),yy,(j/4-.5)*d,.070,(hi-lo)/4,.050,'#94a6a3');
    }
   }
   // Four-story-scale diagonals give the braced tube its large-scale rhythm.
   for(let k=0;k<4;k++){
    let a=lo+(hi-lo)*k/4,bh=lo+(hi-lo)*(k+1)/4;
    for(let s of [-1,1]){
     for(let t of [-1,1]){
      B.beam([t*w/2,a,s*(d/2+.09)],[0,(a+bh)*.5,s*(d/2+.09)],.087,.086,'#c1c5ba');
      B.beam([0,(a+bh)*.5,s*(d/2+.09)],[-t*w/2,bh,s*(d/2+.09)],.087,.086,'#c1c5ba');
     }
     B.beam([s*(w/2+.066),a,(k%2?1:-1)*d/2],[s*(w/2+.066),bh,(k%2?-1:1)*d/2],.072,.11,'#b3bdb5');
    }
   }
   B.box(0,hi,0,w+.2,.23,d+.20,'#536e75');B.box(0,hi+.16,0,w+.17,.085,d+.16,'#bfc5ba');
   for(let s of [-1,1])for(let t of [-1,1]){
    B.box(s*w/2,hi+1.15,t*d/2,.17,2.30,.18,'#819499');B.box(s*w/2,hi+1.13,t*(d/2+.11),.082,2.25,.048,'#c4c9be');
    B.box(s*(w/2-.08),hi+.27,t*(d/2-.08),.33,.20,.33,'#9da69f');
   }
   B.box(0,hi+2.28,-d/2,w+.17,.16,.24,'#9dada9');B.box(0,hi+2.28,d/2,w+.17,.17,.24,'#bdc3b8');
   for(let s of [-1,1]){B.box(s*w/2,hi+2.28,0,.2,.17,d+.13,'#aab8b5');
    B.beam([s*w/2,hi+2.23,-d/2],[0,hi+2.23,0],.088,.080,'#8c9e9d');
    B.beam([s*w/2,hi+2.23,d/2],[0,hi+2.23,0],.088,.080,'#8c9e9d');
    B.beam([s*w/2,hi+.18,-d/2],[s*w/2,hi+2.20,d/2],.074,.078,'#8b9e9e');B.box(0,hi+2.32,s*.42,w,.16,.14,'#5b747a');
    B.box(0,hi+.224,s*1.06,w-.19,.04,.064,'#526464');
   }
   for(let j=-9;j<=9;j++)B.box(j*.18,hi+.231,1.27,.018,.018,j%3===0?.29:.13,'#e4c58f');
   B.box(0,hi+.35,-d/2+.34,w-.23,.052,.52,'#687a7b');
   for(let j=0;j<26;j++)B.box(-w*.43+j*w*.86/25,hi+.385,-d/2+.34,.025,.025,.49,'#97a4a0');
   rail(B,0,hi+.38,-d/2+.14,w-.25,.41,'#aab4a9');
   for(let sx of [-1,1]){B.box(sx*(w/2-.22),hi+.40,0,.35,.38,.64,'#51656a');B.box(sx*(w/2-.22),hi+.61,0,.40,.044,.66,'#a8afa0');B.box(sx*w/2,hi+2.19,d/2+.119,.31,.31,.029,'#818e8c');
    for(let ax of [-1,1])for(let ay of [-1,1])B.box(sx*w/2+ax*.105,hi+2.19+ay*.106,d/2+.145,.035,.035,.024,'#d2d0b8');
    // Small connections along the perimeter beams read at chamber scale.
    B.box(.68*sx,hi+2.23,0,.25,.18,1.22,'#86948f');
   }
   for(let ax=0;ax<7;ax++)B.box(-.43+ax*.14,hi+.22,-.18,.063,.021,.33,'#bf9b59',0,-.37);
   B.box(0,.92,d/2+.27,2.4,.12,.72,'#657f85');
  }
  let sol=B.mesh(p),glz=F.mesh(p,glassM(fac,id));lightBake(sol);lightBake(glz);applyDeform(sol,u);applyDeform(glz,u);sol.userData.bid=glz.userData.bid=id;
  if(id===0){const m=sign(p,'MERCER  WORKS',2.30,.40,1.36,1.22,d/2+.083,'#35494a','#e2cfab');/* consolidate label coordinates before deformation */m.geometry.translate(m.position.x,m.position.y,m.position.z);m.position.set(0,0,0);applyDeform(m,u);}
  if(id===5){
   // Separate the moving mass from the frame. All four cables have endpoints
   // on the actual moving mass, rather than a looping decorative animation.
   const fascia=sign(p,'06    /    MASS DAMPER',1.72,.175,0,deckY-.015,d/2+.115,'#384f56','#e2ddc7');
   fascia.geometry.translate(fascia.position.x,fascia.position.y,fascia.position.z);fascia.position.set(0,0,0);applyDeform(fascia,u);
   const carriage=new T.Group();p.add(carriage);const mass=new T.Group();carriage.add(mass);mass.position.y=brassCenter;
   let brass=texture('brass.jpg',false);const brassMat=new T.MeshMatcapMaterial({matcap:brass,color:'#fff7de'});
   const ball=new T.Mesh(new T.SphereGeometry(.647,48,32),brassMat);ball.scale.set(1,.96,1);mass.add(ball);ball.castShadow=true;
   const bands=new Batch();for(let j=-5;j<=5;j++){
    const yy=j*.102,rr=Math.sqrt(.647**2-(yy/.96)**2)+.005;bands.cyl(0,yy,0,rr,rr,.013,j===0?'#b68a4e':'#a47c4b',48);
   }
   bands.cyl(0,.631,0,.222,.22,.10,'#c69850',32);bands.cyl(0,.698,0,.095,.13,.056,'#9a8963',20);const bandMesh=bands.mesh(mass);
   const lowBall=new T.SphereGeometry(.647,22,14),hiBall=ball.geometry;
   const cables=[];let cableMaterial=new T.MeshLambertMaterial({color:'#4d605e'});
   for(let x of [-1,1])for(let z of [-1,1]){let m=new T.Mesh(new T.CylinderGeometry(.018,.018,1,8),cableMaterial);carriage.add(m);cables.push({m,x,z});}
   for(let x of [-1,1]){const roller=new T.Mesh(new T.CylinderGeometry(.11,.11,.41,16),new T.MeshLambertMaterial({color:'#9a9d86'}));roller.rotation.z=Math.PI/2;roller.position.set(.67*x,deckY+2.28,0);carriage.add(roller);}
   const pistons=[];
   // Viscous dampers straddle the mass. Each piston rod telescopes inside its
   // barrel as the coupled coordinate changes; only the front pair are drawn.
   const barrelMat=new T.MeshPhongMaterial({color:0x70888a,shininess:35}),rodMat=new T.MeshPhongMaterial({color:0xcbc9b3,shininess:85});
   for(let sx of [-1,1]){let pair=[];for(let k=0;k<2;k++){let m=new T.Mesh(new T.CylinderGeometry(k===0?.064:.030,k===0?.064:.030,1,12),k===0?barrelMat:rodMat);carriage.add(m);pair.push(m);}pistons.push({sx,pair});}
   const lowBrass=brassMat.clone();lowBrass.onBeforeCompile=s=>{s.vertexShader='varying float vRib;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vRib=position.y;');s.fragmentShader='varying float vRib;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`float a=abs(fract(vRib/.117+.5)-.5);float feather=clamp(fwidth(vRib)/.117,.03,.24);outgoingLight*=.74+.26*smoothstep(.07-feather,.07+feather,a);\n#include <opaque_fragment>`);};
   crown={carriage,mass,cables,pistons,ball,bandMesh,lowBall,hiBall,brassMat,lowBrass};
  }
  out.push({p,u,sol,glz});
 });
 return {buildings:out,crown};
}
