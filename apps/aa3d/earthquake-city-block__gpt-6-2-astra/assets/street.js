import * as T from 'three';
import {Batch,rand,choose,canvasTex,texture} from './geometry.js';
import {blocks,floorY} from './buildings.js';
const leafMesh=new T.IcosahedronGeometry(1,1),stoneMesh=new T.IcosahedronGeometry(1,0);
// Mildly faceted, irregular leaf clusters retain light and silhouette detail at
// architectural-model scale, without a separate draw call for each tree.
{
 const p=leafMesh.attributes.position,colors=[];for(let i=0;i<p.count;i++){
  let x=p.getX(i),y=p.getY(i),z=p.getZ(i),rn=Math.sin(x*13.17+y*8.13+z*17.69)*.075+1;
  p.setXYZ(i,x*rn,y*rn,z*rn);let sh=.83+.14*(y+.55)+.035*Math.cos(x*7.16+z*5.3);colors.push(sh,sh,sh*.98);
 }leafMesh.computeVertexNormals();let n=leafMesh.attributes.normal;const q=new T.Vector3(),a=new T.Vector3();for(let i=0;i<p.count;i++){q.fromBufferAttribute(n,i);a.fromBufferAttribute(p,i).normalize();q.lerp(a,.30).normalize();n.setXYZ(i,q.x,q.y,q.z);}leafMesh.setAttribute('color',new T.Float32BufferAttribute(colors,3));
}
function tree(B,x,z,h,v=0,y0=.19){
 let R=h*(v===2?.16:.28),crownY=h*(v===2?.59:.72),colors=v===1?['#acac61','#c7ac58','#b19d61','#c4ad66']:v===2?['#667e60','#708b69','#627c61','#839673']:['#889a6f','#98a879','#829467','#a6ac7d','#788b63'];
 B.cyl(x,y0+h*.265,z,h*.017,h*.032,h*.53,'#746e55',9);
 for(let j=0;j<8;j++){
  let a=rand()*Math.PI*2,b=R*(.37+.30*rand()),dx=Math.cos(a)*b,dz=Math.sin(a)*b,cy=crownY+(rand()-.48)*h*.20,k=R*(.58+.23*rand());
  B.beam([x,y0+h*.31,z],[x+dx,y0+cy,z+dz],h*.029,h*.025,'#726e54');
  B.put(leafMesh,x+dx,y0+cy,z+dz,k,k*(v===2?2.25:1.08),k*.94,choose(colors),new T.Quaternion().setFromEuler(new T.Euler(rand(),rand(),rand()*.5)));
 }
 B.put(leafMesh,x,y0+crownY+R*.49,z,R*.81,R*(v===2?1.70:.94),R*.84,choose(colors));
}
function bush(B,x,y,z,w){B.put(leafMesh,x,y+w*.26,z,w*.51,w*.38,w*.40,choose(['#8a936a','#9b9b6b','#788768']));}
function bench(B,x,z,a=0){
 let ca=Math.cos(a),sa=Math.sin(a);function bx(px,py,pz,w,h,d,c){B.box(x+px*ca+pz*sa,py+.19,z-px*sa+pz*ca,w,h,d,c,0,a);}
 for(let s of [-1,1]){bx(s*.29,.105,0,.066,.21,.29,'#525c54');bx(s*.30,.27,-.125,.045,.31,.06,'#60695c');}
 for(let i=0;i<4;i++)bx(0,.214,-.102+i*.067,.87,.045,.054,'#b38b66');for(let i=0;i<2;i++)bx(0,.34+i*.073,-.137,.85,.055,.046,'#ae8561');
}
function marking(B,x,z,len,angle=0){for(let i=-2;i<=2;i++)B.box(x+.13*i*Math.cos(angle),.017,z-.13*i*Math.sin(angle),.079,.012,len,'#e0ddc9',0,angle);}
const X=25.0,Z=6.15;
export function street(city,props){
 const B=new Batch(),A=new Batch(),S=new Batch(),trees=new Batch();const scope=new T.Group();city.add(scope);
 // Exposed soil at the edge of the specimen. Continuous wavy strata along all
 // four sides read as one physical cutaway, even in the reverse view.
 const V=[],N=110;for(let i=0;i<N;i++)V.push([-X+i*2*X/N,Z]);for(let i=0;i<27;i++)V.push([X,Z-i*2*Z/27]);for(let i=0;i<N;i++)V.push([X-i*2*X/N,-Z]);for(let i=0;i<27;i++)V.push([-X,-Z+i*2*Z/27]);
 const strata=[-.08,-.22,-.45,-.494,-.76,-.85,-1.08,-1.29],colors=['#847565','#bd9877','#d0b797','#bc997a','#d2b693','#b4997e','#a98a70'];
 function yy(k,i){let [x,z]=V[i],y=strata[k];return y+(k===0||k===7?0:(Math.min(1,k*.44)*(.139*Math.sin(x*.26+z*.14)+.059*Math.cos(x*.76+z*.21)+.020*Math.sin(x*2.75+z))+.022*Math.cos(x*.26+k*.41+z*.15)));}
 for(let i=0;i<V.length;i++){
  let j=(i+1)%V.length,[x,z]=V[i],[xx,zz]=V[j];for(let k=0;k<strata.length-1;k++){
   let tint=new T.Color(colors[k]).multiplyScalar(.97+rand()*.054);S.face([x,yy(k+1,i),z],[xx,yy(k+1,j),zz],[xx,yy(k,j),zz],[x,yy(k,i),z],tint);
  }
 }
 // Embedded lithic fragments and fine bedding make the cut face read as earth,
 // not a stack of wooden boards.
 for(let k=0;k<660;k++){const x=(rand()-.5)*49.94,y=-.29-rand()*.96,rad=.013+rand()**2*.055,h=rad*(.18+rand()*.56),z=Z+.001;
  S.face([x-rad,y,z],[x-rad*.28,y-h,z],[x+rad,y+h*.24,z],[x+rad*.35,y+h,z],choose(['#cab495','#a18469','#b49a7d','#c1a58a']));
 }
 S.box(0,-1.30,0,X*2,.045,Z*2,'#ad9882');B.box(0,-.063,0,X*2+.014,.098,Z*2+.015,'#565c59');
 A.face([-X,-.012,Z],[X,-.012,Z],[X,-.012,-Z],[-X,-.012,-Z],'#ffffff',[0,0,18,0,18,5,0,5]);A.mesh(scope,new T.MeshLambertMaterial({vertexColors:true,map:texture('road.jpg')}));
 // Five inner blocks, a loop of two-lane carriageways, and an avenue at the front.
 const pavements=[[-23.57,-9.57],[-8.82,-2.24],[-1.54,5.82],[6.53,12.79],[13.62,23.48]];
 for(const [l,r] of pavements){let w=r-l,c=(l+r)/2;B.box(c,.061,-.46,w,.145,6.96,'#ced0c2');B.box(c,.147,-.46,w-.07,.065,6.89,'#c2beaa');
  for(let x=l+.85;x<r-.05;x+=.85){B.box(x,.182,2.60,.012,.005,.81,'#a5a694');B.box(x,.182,-3.56,.011,.005,.73,'#a8a793');}
  B.box(c,.187,2.90,w-.15,.016,.14,'#d4c9b2');B.box(c,.189,-3.80,w-.15,.016,.13,'#d3cab6');
 }
 B.box(0,.044,Z-.28,X*2,.11,.56,'#d4c9b0');B.box(0,.042,-Z+.23,X*2,.1,.46,'#c5c0ab');
 for(let x=-23.72;x<24.15;x+=1.53){for(let zz of [4.27,-4.92])B.box(x,.007,zz,.79,.014,.047,'#d8c9a3');}
 for(let zz of [3.10,5.49,-4.04,-5.59])B.box(0,.009,zz,X*2-.4,.01,.027,'#d5ccaf');
 for(let xx of [-23.0,-9.42,6.27,21.94]){
  for(let j=0;j<9;j++){B.box(xx,.010,3.32+j*.245,.64,.012,.113,'#e4ddc7');B.box(xx,.010,-5.45+j*.151,.59,.012,.081,'#d7d1b9');}
  B.box(xx-.59,.011,4.91,.077,.012,.96,'#e3dbc3');B.box(xx+.59,.011,3.7,.077,.012,.96,'#e3dbc3');
 }
 // Small paved and planted areas keep each footprint legible.
 for(let [x,z,w,d] of [[-23.0,1.24,.8,2.05],[-17.24,-1.46,.89,3.12],[-10.28,-1.01,.94,3.07],[-2.87,-1.16,.86,2.46],[5.07,-.58,1.0,3.41],[7.18,-.58,.61,3.0],[12.01,-.62,.8,3.22],[14.85,.13,1.24,3.12],[21.66,-1.15,2.03,3.93]]){
  B.box(x,.21,z,w,.12,d,'#d5c9b1');B.box(x,.284,z,w-.12,.031,d-.12,'#a7ac7d');tree(trees,x,z+(rand()-.5)*d*.49,1.64+rand()*.93,rand()<.28?1:0,.29);bush(trees,x-.16,.29,z+d*.32,.51);
 }
 // Height variation and clumps of small street trees (including occasional golden foliage).
 for(const [x,z,h,k] of [[-22.89,-2.85,2.33,2],[-18.21,2.4,1.53,0],[-15.50,2.43,1.88,1],[-11.28,2.47,1.58,0],[-7.97,2.39,1.8,0],[-2.6,2.33,1.74,2],[.23,2.42,1.65,1],[4.56,2.41,1.46,0],[7.02,2.48,1.72,0],[11.84,2.43,1.65,1],[14.64,2.37,1.78,0],[20.68,2.3,1.88,2],[22.65,1.95,2.1,0],[-13.56,-3.3,2.2,0],[-7.38,-3.2,2.16,2],[6.98,-2.95,2.33,2],[16.1,-3.43,2.38,1],[22.66,-2.78,1.96,2]]){
  B.box(x,.187,z,.68,.02,.58,'#99987b');tree(trees,x,z,h,k);
 }
 for(let x of [-21.6,-14.3,-6.9,1.66,8.2,15.37,22.17])bench(B,x,2.57);
 for(let x of [-18.1,3.43,20.94]){B.cyl(x,.37,2.63,.11,.10,.36,'#657569',10);B.cyl(x,.565,2.63,.119,.11,.045,'#838c7b',10);}
 // A curbside shelter with a timber seat and glazed advertising end panel.
 const bx=-14.14,bz=2.18;
 for(let ax of [-.82,.82])for(let az of [-.21,.21])B.box(bx+ax,.74,bz+az,.039,1.10,.043,'#59736e');
 B.box(bx,1.32,bz,1.92,.08,.62,'#5c8b82');B.box(bx,1.37,bz,1.85,.023,.60,'#9aafa2');
 B.box(bx-.83,.75,bz,.042,.75,.39,'#c3956e');B.box(bx+.4,.7,bz-.233,.66,.75,.035,'#9bb3a9');B.box(bx-.19,.68,bz-.24,.46,.48,.042,'#d5b086');
 // Compact street signals at two crossings.
 for(let x of [-9.86,5.68]){B.cyl(x,.89,2.72,.033,.045,1.41,'#6a7970',10);B.box(x,1.66,2.70,.16,.39,.12,'#434e47');
  for(let f=0;f<3;f++)B.put(stoneMesh,x,1.55+f*.104,2.777,.045,.045,.019,f===2?'#b87151':f===1?'#897f58':'#6b8370');}
 // A few people at scale, toned to match the printed architectural model.
 for(let [x,z] of [[-19.6,2.19],[-19.29,2.31],[-12.15,1.09],[-12.45,1.17],[-6.7,2.4],[3.93,1.44],[9.89,2.68],[10.18,2.55],[17.51,1.63],[21.96,1.83]]){
  let h=.51+rand()*.10,coat=choose(['#b77955','#476672','#8a9273','#686667','#bd986e']);B.box(x-.041,floorY+h*.21,z,.057,h*.42,.066,'#4c5554');B.box(x+.043,floorY+h*.21,z+.016,.056,h*.42,.065,'#535c58');B.cyl(x,floorY+h*.59,z,.068,.083,h*.37,coat,8);B.put(stoneMesh,x,floorY+h*.85,z,.060,.079,.062,'#c3a78a');B.put(stoneMesh,x,floorY+h*.91,z,.062,.044,.059,'#645e50');
 }
 const propBatch=new Batch();function putProp(n,x,y,z,size,angle,axis='z',tint='#ffffff'){
  const g=propGeo[n];if(!g)return;let s=g.boundingBox.getSize(new T.Vector3());const f=size/s[axis];propBatch.put(g,x,y,z,f,f,f,tint,new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),angle));
 }
 const propGeo={};if(props){for(let [n,data] of Object.entries(props)){
  let g=new T.BufferGeometry(),cc=new Float32Array(data.c.length),c=new T.Color();for(let i=0;i<data.c.length;i+=3){c.setRGB(data.c[i]/255,data.c[i+1]/255,data.c[i+2]/255,T.SRGBColorSpace);cc[i]=c.r;cc[i+1]=c.g;cc[i+2]=c.b;}
  g.setAttribute('position',new T.Float32BufferAttribute(data.p,3));g.setAttribute('normal',new T.Float32BufferAttribute(data.n,3));g.setAttribute('color',new T.BufferAttribute(cc,3));g.setIndex(data.i);g.computeBoundingBox();propGeo[n]=g;
 }}
 for(let x of [-22.45,-16.05,-9.91,-3.61,3.79,10.92,17.65,22.94])putProp('light-curved',x,.185,2.74,1.48,.05,'y','#ddd9cc');
 for(let x of [-20.67,-5.9,4.3,15.11,21.22])putProp('light-curved',x,.18,-3.68,1.44,Math.PI,'y','#dad6c9');
 for(let [n,x,z,l,ang] of [['sedan',-20.8,4.91,1.04,1],['delivery',-16.3,3.69,1.43,-1],['taxi',-8.03,4.85,1.1,1],['suv',-.52,3.69,1.19,-1],['sedan',4.94,4.93,1.06,1],['taxi',13.35,3.65,1.11,-1],['suv',19.35,4.87,1.2,1],['suv',-19.14,-4.6,1.10,1],['sedan',3.8,-5.24,1.04,-1],['delivery',12.6,-4.55,1.34,1]])putProp(n,x,.021,z,l,ang*Math.PI/2);
 propBatch.mesh(scope);B.mesh(scope);S.mesh(scope);trees.mesh(scope);
 // Contact occlusion below façades (a soft grounding, complementary to sun shadows).
 const aoT=canvasTex(96,96,(c,w,h)=>{let g=c.createRadialGradient(w/2,h/2,4,w/2,h/2,47);g.addColorStop(0,'rgba(52,53,40,.68)');g.addColorStop(.58,'rgba(52,53,40,.46)');g.addColorStop(1,'rgba(52,53,40,0)');c.fillStyle=g;c.fillRect(0,0,w,h);});
 let mat=new T.MeshBasicMaterial({map:aoT,transparent:true,depthWrite:false,opacity:.64});for(let b of blocks){let m=new T.Mesh(new T.PlaneGeometry(b.w*1.65,b.d*1.60),mat);m.rotation.x=-Math.PI/2;m.position.set(b.x,.183,b.z);scope.add(m);}
 const sh=canvasTex(256,128,(c,w,h)=>{c.shadowColor='rgba(70,61,43,.52)';c.shadowBlur=13;c.fillStyle='rgba(70,61,43,.46)';c.fillRect(17,20,w-34,h-40);});let plane=new T.Mesh(new T.PlaneGeometry(X*2*1.16,Z*2*1.47),new T.MeshBasicMaterial({map:sh,transparent:true,depthWrite:false,opacity:.54}));plane.position.set(.28,-1.37,-.15);plane.rotation.x=-Math.PI/2;scope.add(plane);
 return scope;
}
export function failureFX(city){
 const root=new T.Group();root.position.set(blocks[2].x,floorY,blocks[2].z);city.add(root);const B=new Batch();
 for(let k=0;k<52;k++){
  const x=(rand()-.5)*5.20,z=(rand()-.5)*4.13+.35,s=.041+.14*rand();B.put(stoneMesh,x,.08+s*.18,z,s*1.54,s*.64,s,choose(['#bcad98','#ae957a','#cdbaa0','#aaa499']),new T.Quaternion().setFromEuler(new T.Euler(rand(),rand(),rand())));
 }let debris=B.mesh(root);const puff=new T.Group();root.add(puff);const dustMat=new T.MeshBasicMaterial({color:0xc9b99e,transparent:true,depthWrite:false,opacity:0});
 const parts=[];for(let j=0;j<20;j++){
  let m=new T.Mesh(leafMesh,dustMat),a=rand()*Math.PI*2,rr=rand()*.8+.7;parts.push({m,a,rr,phase:rand(),s:.23+.45*rand()});puff.add(m);
 }return function(s,fall){debris.visible=fall>.01;debris.scale.set(1,Math.max(.001,fall),1);puff.visible=s>.1&&s<2.65;if(!puff.visible)return;let t=(s-.1)/2.55;
  dustMat.opacity=(1-Math.cos(t*Math.PI*2))*.13;for(let {m,a,rr,s:ss,phase} of parts){let r=(1.38+t*1.8)*rr;m.position.set(Math.sin(a)*r,.15+t*(.45+phase),Math.cos(a)*r*.86);m.scale.setScalar(ss*(.71+1.4*t));}
 };
}
