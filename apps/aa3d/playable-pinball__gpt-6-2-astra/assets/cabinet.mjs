import * as THREE from 'three';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {C,R,PIV,FZ,FL,POP,BANK,TA,GUIDE,SLING,POSTS,BOUND,DIV,track,trackAt,TRACKLEN,SHOOTX,SHOOTZ,TILT} from './mechanics.mjs';
const V=(x,y,z)=>new THREE.Vector3(x,y,z),PI=Math.PI;
const mesh=(g,m,p,x=0,y=0,z=0)=>{let o=new THREE.Mesh(g,m);o.position.set(x,y,z);p.add(o);o.castShadow=true;o.receiveShadow=true;return o;};
const group=p=>{const o=new THREE.Group();p.add(o);return o;};
const box=(p,x,y,z,w,h,d,m,round=0)=>mesh(round?new RoundedBoxGeometry(w,h,d,2,round):new THREE.BoxGeometry(w,h,d),m,p,x,y,z);
const cyl=(p,x,y,z,rt,rb,h,m,n=32)=>mesh(new THREE.CylinderGeometry(rt,rb,h,n),m,p,x,y,z);
const mat=(col,metal=0,rough=.45,extra={})=>new THREE.MeshStandardMaterial({color:col,metalness:metal,roughness:rough,...extra});
const basic=color=>new THREE.MeshBasicMaterial({color});
function rod(p,a,b,r,m,n=10){let v=V(...b).sub(V(...a)),l=v.length();if(l<1e-6)return;let q=mesh(new THREE.CylinderGeometry(r,r,l,n,1),m,p,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);q.quaternion.setFromUnitVectors(V(0,1,0),v.multiplyScalar(1/l));return q;}
function tube(p,pts,r,m,smooth=false,rad=8){if(pts.length<2)return;let c;if(smooth){c=new THREE.CatmullRomCurve3(pts.map(q=>V(...q)),false,'centripetal');}else{c=new THREE.CurvePath();for(let i=1;i<pts.length;i++)c.add(new THREE.LineCurve3(V(...pts[i-1]),V(...pts[i])));}
 // At sharp corners, straight segments ensure the wire follows its printed guide.
 return mesh(new THREE.TubeGeometry(c,Math.max(8,Math.min(320,pts.length*(smooth?4:2))),r,rad,false),m,p);
}
function ring(p,x,y,z,r,wire,m,n=48){let o=mesh(new THREE.TorusGeometry(r,wire,9,n),m,p,x,y,z);o.rotation.x=PI/2;return o;}
function lathe(p,x,y,z,profile,m,n=48){return mesh(new THREE.LatheGeometry(profile.map(a=>new THREE.Vector2(...a)),n),m,p,x,y,z);}
function poly(p,points,y,height,m,bev=.0){let s=new THREE.Shape(points.map(([x,z])=>new THREE.Vector2(x,-z)));s.closePath();let geo=new THREE.ExtrudeGeometry(s,{depth:height,bevelEnabled:bev>0,bevelThickness:bev,bevelSize:bev,bevelSegments:2,curveSegments:8});geo.rotateX(-PI/2);return mesh(geo,m,p,0,y,0);}
function hull(circles){let pts=[];for(let [x,z,r] of circles)for(let i=0;i<36;i++){let a=i*PI/18;pts.push([x+r*Math.cos(a),z+r*Math.sin(a)]);}pts.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);const half=a=>{let v=[];for(let q of a){while(v.length>1&&turn(v.at(-2),v.at(-1),q)<=0)v.pop();v.push(q);}v.pop();return v;};return half(pts).concat(half(pts.reverse()));}
function plate(p,x,y,z,w,d,m){let o=mesh(new THREE.PlaneGeometry(w,d),m,p,x,y,z);o.rotation.x=-PI/2;o.castShadow=false;return o;}
function disk(p,x,y,z,r,m){let o=mesh(new THREE.CircleGeometry(r,64),m,p,x,y,z);o.rotation.x=-PI/2;o.castShadow=false;return o;}
function uvQuad(p,pts,uv,m){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pts.flat(),3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv.flat(),2));g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();return mesh(g,m,p);}
function makeCanvas(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);let t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;}
function textMat(t,fg='#f2dab3',bg=null,size=68,mono=false){let texture=makeCanvas(640,100,(x,w,h)=>{if(bg){x.fillStyle=bg;x.fillRect(0,0,w,h);}x.fillStyle=fg;x.font=`bold ${size}px ${mono?'monospace':'Arial'}`;x.textAlign='center';x.textBaseline='middle';x.fillText(t,w/2,h*.52,w-12);});return new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false});}
function batch(root){
 root.updateWorldMatrix(true,true);const inverse=root.matrixWorld.clone().invert(),packs=new Map(),all=[];
 root.traverse(o=>{if(!o.isMesh)return;all.push(o);let key=o.material.uuid+'_'+o.castShadow+'_'+o.receiveShadow+'_'+o.renderOrder;if(!packs.has(key))packs.set(key,{mat:o.material,geos:[],cast:o.castShadow,recv:o.receiveShadow,order:o.renderOrder});
  let g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();for(let k of Object.keys(g.attributes))if(!['position','normal','uv'].includes(k))g.deleteAttribute(k);g.clearGroups();g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse,o.matrixWorld));packs.get(key).geos.push(g);
 });for(let o of all){o.removeFromParent();o.geometry.dispose();}
 for(let v of packs.values()){let g=mergeGeometries(v.geos);let o=new THREE.Mesh(g,v.mat);o.castShadow=v.cast;o.receiveShadow=v.recv;o.renderOrder=v.order;root.add(o);for(let a of v.geos)a.dispose();}
}
export async function createCabinet(host){
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance',preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.55));renderer.setSize(host.clientWidth,host.clientHeight);renderer.setClearColor(0x000000,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.96;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;renderer.shadowMap.autoUpdate=false;host.prepend(renderer.domElement);renderer.domElement.setAttribute('aria-label','High Tide three-dimensional pinball cabinet');
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(34,1,.1,150),root=group(scene);root.rotation.x=TILT;let stat=group(root);scene.add(new THREE.HemisphereLight(0xdffcf5,0x3e4541,.72));
 let key=new THREE.DirectionalLight(0xffebcb,2.05);key.position.set(-7,16,-5.5);scene.add(key);key.castShadow=true;key.shadow.mapSize.set(1536,1536);Object.assign(key.shadow.camera,{left:-10,right:10,top:12,bottom:-12,near:.5,far:42});key.shadow.bias=-.00034;key.shadow.normalBias=.018;key.shadow.radius=2.1;
 let rim=new THREE.DirectionalLight(0xa6dbec,.78);rim.position.set(7,7,-7);scene.add(rim);let fill=new THREE.DirectionalLight(0xffbc92,.63);fill.position.set(1,3,9);scene.add(fill);
 let tl=new THREE.TextureLoader(),tx={};const names=['field','glass','apron','cabinet','pop0','pop1','pop2','target0','target1'];
 let all=await Promise.all([new HDRLoader().loadAsync('./assets/studio.hdr'),...names.map(n=>tl.loadAsync('./assets/'+n+'.webp')),tl.loadAsync('./assets/brushed.jpg'),tl.loadAsync('./assets/brushed-rough.jpg')]);
 all[0].mapping=THREE.EquirectangularReflectionMapping;scene.environment=all[0];scene.environmentIntensity=.55;scene.environmentRotation.y=1.0;
 names.forEach((n,i)=>{tx[n]=all[i+1];tx[n].colorSpace=THREE.SRGBColorSpace;tx[n].anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());});let br=all.at(-2),rr=all.at(-1);br.colorSpace=THREE.SRGBColorSpace;for(let t of [br,rr]){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(1,2.5);}
 let chrome=mat(0xe2e7e8,.94,.17),steel=mat(0xc9d0cb,.83,.27,{map:br,roughnessMap:rr}),gold=mat(0xdba85c,.73,.3),graphite=mat(0x26383c,.69,.31),black=mat(0x101d24,.25,.37),rubber=mat(0x22292c,.04,.63),enamel=mat(0x175459,.36,.35),ocean=mat(0x248c8b,.26,.28),navy=mat(0x153844,.37,.33),ivory=mat(0xf1e4bd,.17,.29),red=mat(0xee663e,.16,.34),rubberR=mat(0xcc512d,.02,.62),slot=mat(0x0a161d,.03,.88),glow=mat(0xffd694,.18,.31,{emissive:0xffab61,emissiveIntensity:.65}),mint=mat(0xb6f0cd,.12,.29,{emissive:0x77e4aa,emissiveIntensity:.52});
 const img=(t,metal=.09,rough=.42,extra={})=>mat(0xffffff,metal,rough,{map:t,...extra});
 const bolt=mat(0xd5d7c4,.48,.35);const phillips=(p,x,y,z,s=.082)=>{lathe(p,x,y,z,[[.001,0],[s,0],[s,.014],[s*.87,.03],[s*.44,.037],[.001,.037]],bolt,20);for(let a of [.64,2.21]){let b=box(p,x,y+.038,z,s*1.25,.003,s*.175,graphite);b.rotation.y=a+Math.sin(x*3+z)*.8;}};
 const shadowTexture=makeCanvas(128,128,(c,w,h)=>{let g=c.createRadialGradient(64,64,2,64,64,63);for(let [n,a] of [[0,'.94'],[.38,'.77'],[.73,'.25'],[1,'0']])g.addColorStop(n,`rgba(0,8,12,${a})`);c.fillStyle=g;c.fillRect(0,0,w,h)});
 let shade=new THREE.MeshBasicMaterial({map:shadowTexture,transparent:true,opacity:.55,depthWrite:false});
 const ao=(p,x,z,w,d,y=.009,m=shade)=>{let o=plate(p,x,y,z,w,d,m);o.receiveShadow=false;o.renderOrder=1;return o;};
 // Countertop chassis, removable service pan, feet, side screen prints and flipper switches.
 for(let side of [-1,1])box(stat,side*5.35,-.79,0,.28,1.49,16.16,enamel,.104);box(stat,0,-.79,-7.90,10.75,1.49,.36,enamel,.105);box(stat,0,-.79,7.90,10.75,1.49,.36,enamel,.105);box(stat,0,-1.52,0,10.85,.15,16.06,black,.048);
 for(let x of [-4.55,4.55])for(let z of [-6.84,6.84]){cyl(stat,x,-1.73,z,.46,.54,.36,rubber);ring(stat,x,-1.65,z,.46,.036,chrome);}
 const sideArt=img(tx.cabinet,.18,.4);for(let s of [-1,1]){let side=mesh(new THREE.PlaneGeometry(15.64,1.22),sideArt,stat,s*5.499,-.75,0);side.rotation.y=s*PI/2;
  let base=cyl(stat,s*5.55,-.57,4.66,.31,.33,.135,chrome);base.rotation.z=PI/2;let button=cyl(stat,s*5.63,-.57,4.66,.236,.25,.18,red);button.rotation.z=PI/2;
  for(let j=0;j<2;j++)for(let i=0;i<7;i++){let ventil=box(stat,s*5.503,-.84+j*.24,-4.4+i*.245,.016,.1,.154,slot,.035);ventil.rotation.x=-.2;}
 }
 let nose=box(stat,0,-.73,8.057,10.32,1.13,.07,navy,.065);let frontTrim=box(stat,0,-1.27,8.093,10.23,.031,.018,gold);
 let frontLbl=mesh(new THREE.PlaneGeometry(3.28,.43),textMat('U N D E R T O W','#e6ddbd',null,67),stat,-.15,-.69,8.11);
 for(let x of [-4.93,-3.31,2.28,3.77]){let o=cyl(stat,x,-.74,8.111,.056,.061,.021,chrome,12);o.rotation.x=PI/2;}
 // A black recessed coin-return door and brass service lock on the front apron.
 box(stat,-3.9,-.71,8.107,1.25,.6,.035,graphite,.055);box(stat,-3.99,-.71,8.132,.65,.13,.019,slot,.021);let lock=cyl(stat,-3.47,-.70,8.145,.1,.11,.04,gold);lock.rotation.x=PI/2;
 // Printed playfield; the rectangular cutout is an actual recessed drain.
 let field=img(tx.field,.016,.48,{envMapIntensity:.63});function bedRect(x0,z0,x1,z1){uvQuad(stat,[[x0,0,z1],[x1,0,z1],[x1,0,z0],[x0,0,z0]],[[x0,z1],[x1,z1],[x1,z0],[x0,z0]].map(([x,z])=>[(x+5.3)/10.6,1-(z+7.8)/15.6]),field);}
 bedRect(-5.3,-7.8,5.3,6.16);bedRect(-5.3,6.16,-2.08,7.8);bedRect(1.14,6.16,5.3,7.8);bedRect(-2.08,7.06,1.14,7.8);
 box(stat,C,-.566,6.50,3.39,.13,1.62,slot,.04);box(stat,C,-.222,6.96,3.36,.64,.19,black,.066);for(let q=0;q<7;q++)box(stat,-1.90+q*.473,-.484,6.51,.043,.031,.76,graphite,.014);rod(stat,[-2.05,-.016,6.17],[1.12,-.016,6.17],.035,graphite,12);
 // Main frame: polished edge lip, enamel cushion, inlaid light strip and fasteners.
 for(let s of [-1,1]){
  box(stat,s*5.33,.195,0,.32,.69,15.98,black,.053);box(stat,s*5.352,.50,0,.29,.13,16.03,steel,.045);
  box(stat,s*5.516,.14,0,.031,.14,15.63,chrome,.014);box(stat,s*5.203,.365,.7,.036,.041,13.88,gold,.012);
  for(let z of [-7.29,-4.7,-.52,3.72,7.31])phillips(stat,s*5.35,.566,z,.061);
 }
 // Curved hardwood perimeter faced in brushed metal with a small rebound band.
 for(let h of [.15,.435])tube(stat,BOUND.map(([x,z])=>[x,h,z]),h<.2?.079:.053,h<.2?rubber:chrome,false,9);
 let bp=BOUND.map(([x,z])=>[x,.27,z]);let wallpos=[],wuv=[],wi=[];for(let j=0;j<bp.length;j++){let [x,h,z]=bp[j];wallpos.push(x,.037,z,x,.421,z);wuv.push(j/5,0,j/5,1);if(j){let k=j*2;wi.push(k-2,k,k-1,k,k+1,k-1);}}
 const skin=new THREE.BufferGeometry();skin.setAttribute('position',new THREE.Float32BufferAttribute(wallpos,3));skin.setAttribute('uv',new THREE.Float32BufferAttribute(wuv,2));skin.setIndex(wi);skin.computeVertexNormals();let skmat=steel.clone();skmat.side=THREE.DoubleSide;mesh(skin,skmat,stat);
 // Trim the unplayable corners behind the upper arc with dark, stepped castings.
 poly(stat,[[-5.19,-7.72],[-3.4,-7.72],...BOUND.slice(1,14).reverse()],.04,.32,navy,.012);
 poly(stat,[[2.57,-7.72],[5.21,-7.72],[5.21,-4.92],...BOUND.slice(14,35).reverse()],.04,.32,navy,.012);
 // A modest backbox, with a glowing illustrated backglass, speaker perforations and a metal surround.
 box(stat,0,1.21,-7.85,11.08,2.46,.73,black,.155);box(stat,0,1.23,-7.52,10.89,2.23,.15,steel,.088);box(stat,0,1.26,-7.44,10.62,2.05,.102,navy,.049);
 let glass=img(tx.glass,.07,.29,{emissive:0xffffff,emissiveMap:tx.glass,emissiveIntensity:.30});mesh(new THREE.PlaneGeometry(10.29,1.91),glass,stat,0,1.265,-7.382);
 for(let s of [-1,1]){for(let h of [.31,2.19]){let o=cyl(stat,s*5.32,h,-7.365,.049,.054,.018,chrome,12);o.rotation.x=PI/2;}}
 box(stat,0,.15,-7.23,10.62,.22,.32,graphite,.067);box(stat,0,2.41,-7.81,10.81,.045,.50,graphite,.02);
 for(let j=0;j<5;j++)for(let x of [-4.22,-4.04,-3.86,-3.68,-3.5,3.5,3.68,3.86,4.04,4.22]){let o=cyl(stat,x,.67+.19*j,-8.222,.052,.052,.021,slot,10);o.rotation.x=PI/2;}
 // Shoreline ramp. An enamel acceleration pan feeds an open two-wire skyway.
 const toTrack=(p,side,h)=>[p.x+p.nx*side,p.h+h,p.z+p.nz*side];
 function ribbon(from,to,w1,w2,dh,material){let pts=[],uv=[],idx=[];const N=Math.ceil((to-from)*11);for(let j=0;j<=N;j++){let s=from+(to-from)*j/N,p=trackAt(s);pts.push(...toTrack(p,w1,dh),...toTrack(p,w2,dh));uv.push(0,j/N,1,j/N);if(j){let n=2*j;idx.push(n-2,n-1,n,n-1,n+1,n);}}let geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));geom.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geom.setIndex(idx);geom.computeVertexNormals();let mt=material.clone();mt.side=THREE.DoubleSide;return mesh(geom,mt,stat);}
 let panLength=4.25;ribbon(0,panLength,-.473,.473,.009,ocean);ribbon(0,panLength,-.437,-.399,.018,ivory);ribbon(0,panLength,.399,.437,.018,ivory);
 let pathTo=(from,to,offset,h)=>{let pts=[],n=Math.ceil((to-from)*7);for(let j=0;j<=n;j++)pts.push(toTrack(trackAt(from+(to-from)*j/n),offset,h));return pts;};
 for(let side of [-1,1]){
  tube(stat,pathTo(0,TRACKLEN,side*.482,.085),.045,chrome,true,9);tube(stat,pathTo(.10,TRACKLEN-.08,side*.493,.39),.041,gold,true,9);
  tube(stat,pathTo(panLength-.08,TRACKLEN,side*.149,.0),.049,chrome,true,10);
 }
 // Individually formed U-shaped hangers and bolted support pylons.
 for(let s=.29;s<TRACKLEN;s+=.76){let p=trackAt(s);tube(stat,[toTrack(p,-.496,.396),toTrack(p,-.499,.13),toTrack(p,-.454,-.056),toTrack(p,.454,-.056),toTrack(p,.499,.13),toTrack(p,.496,.396)],.029,steel,false,8);}
 for(let s of [1.23,3.18,5.03,6.37,8.17]){let p=trackAt(s),k=s<1.3?-.39:.30,x=p.x+p.nx*k,z=p.z+p.nz*k;ao(stat,x,z,.85,.59);cyl(stat,x,p.h*.5,z,.071,.091,p.h,chrome);cyl(stat,x,.059,z,.143,.168,.101,graphite);ring(stat,x,.105,z,.123,.018,gold);}
 // Salmon chevrons are painted on the correct local ramp slope.
 for(let s of [.37,.91,2.75,3.41]){
  let p=trackAt(s),p0=trackAt(s-.14),p1=trackAt(s+.10);for(let sign of [-1,1])rod(stat,toTrack(p0,sign*.256,.033),toTrack(p1,0,.031),.026,s<1.5?ivory:red,6);
 }
 let rpA=trackAt(1.46),rpB=trackAt(2.29),rprint=makeCanvas(240,224,(c,w,h)=>{c.fillStyle='#124753';c.fillRect(0,0,w,h);c.strokeStyle='#c1d4b9';c.lineWidth=4;c.strokeRect(6,6,w-12,h-12);c.fillStyle='#f1e4c3';c.textAlign='center';c.font='bold italic 76px Arial';c.fillText('CURL',120,108);c.fillStyle='#ff9863';c.fillRect(54,125,132,5);c.fillStyle='#f1e4c3';c.font='bold 33px monospace';c.fillText('1,000',120,174);});
 uvQuad(stat,[toTrack(rpA,-.335,.036),toTrack(rpA,.335,.036),toTrack(rpB,.335,.036),toTrack(rpB,-.335,.036)],[[0,0],[1,0],[1,1],[0,1]],img(rprint,.05,.51));let rampLabel=textMat('C U R L    R A M P','#f5e5c1',null,53);let rl=plate(stat,-2.65,.013,1.22,1.47,.27,rampLabel);rl.rotation.z=-.98;
 // Pop bumpers: suspended collars, piston, rubber skirt, separately animated cap and jeweled ring.
 let pops=[];for(let i=0;i<3;i++){
  let [x,z]=POP[i],p=group(root);p.position.set(x,0,z);ao(stat,x+.055,z+.06,2.15,1.96);
  lathe(stat,x,0,z,[[.001,.012],[.72,.012],[.785,.038],[.783,.080],[.70,.125],[.57,.134],[.51,.145]],steel,60);
  cyl(stat,x,.224,z,.513,.54,.204,graphite);ring(stat,x,.187,z,.538,.050,i===1?red:ocean);
  for(let n=0;n<3;n++){let a=n*2*PI/3+.38;rod(stat,[x+Math.cos(a)*.478,.14,z+Math.sin(a)*.478],[x+Math.cos(a)*.478,.57,z+Math.sin(a)*.478],.074,chrome,12);}
  cyl(stat,x,.389,z,.419,.39,.31,ivory);ring(stat,x,.373,z,.53,.079,chrome);
  let lamp=(i===1?glow:mint).clone();lathe(p,0,0,0,[[.31,.463],[.591,.462],[.663,.494],[.681,.55],[.658,.588],[.56,.61]],lamp);
  lathe(p,0,0,0,[[.537,.553],[.667,.573],[.711,.625],[.71,.676],[.685,.716],[.617,.746],[0,.746]],i===1?red:ocean,64);ring(p,0,.629,0,.693,.027,chrome);disk(p,0,.75,0,.616,img(tx['pop'+i],.11,.28));ring(p,0,.75,0,.62,.016,ivory);
  batch(p);pops.push({p,lamp});
 }
 // Upper rollover posts and flush instrument lights. The lit inserts sit below the ball.
 for(let [x,z] of POSTS){ao(stat,x+.02,z+.03,.69,.6);cyl(stat,x,.049,z,.22,.24,.082,steel);cyl(stat,x,.227,z,.131,.14,.296,ivory);ring(stat,x,.20,z,.135,.036,rubber);phillips(stat,x,.385,z,.092);}
 for(let j=0;j<2;j++){let x=(POSTS[j][0]+POSTS[j+1][0])/2,z=-6.26;cyl(stat,x,.013,z,.195,.21,.022,graphite);disk(stat,x,.028,z,.147,j?glow:mint);}
 // Recessed drop bank in a brushed mounting plate. Printed targets disappear below the slots.
 let targets=[];for(let i=0;i<2;i++){
  let [x,z]=BANK[i],p=group(root),mount=group(stat);p.position.set(x,0,z);mount.position.set(x,0,z);p.rotation.y=mount.rotation.y=-TA;
  box(mount,0,.026,0,1.0,.051,.44,steel,.043);box(mount,0,.057,0,.914,.014,.228,slot,.033);phillips(mount,-.415,.056,-.163,.038);phillips(mount,.415,.056,.16,.038);
  box(p,0,.371,0,.861,.718,.145,ivory,.053);box(p,0,.399,.069,.816,.618,.043,red,.03);mesh(new THREE.PlaneGeometry(.767,.566),img(tx['target'+i],.07,.43),p,0,.402,.092);
  batch(p);targets.push(p);ao(stat,x+.07,z+.057,1.42,.68);
 }
 // Lower slings, metal posts underneath wraparound rubber, capped by printed acrylic.
 let slingLamps=[];for(let i=0;i<2;i++){
  let s=SLING[i],outline=r=>hull(s.map(([x,z])=>[x,z,r]));
  poly(stat,outline(.18),.028,.075,graphite,.018);poly(stat,outline(.095),.224,.089,navy,.028);
  for(let [x,z] of s){cyl(stat,x,.276,z,.117,.139,.49,chrome,20);ring(stat,x,.186,z,.15,.049,ivory,30);}
  let ctr=s.reduce((a,p)=>[a[0]+p[0]/3,a[1]+p[1]/3],[0,0]);ao(stat,ctr[0]+.07,ctr[1]+.15,1.96,2.81);let bound=outline(.112);tube(stat,[...bound,bound[0]].map(([x,z])=>[x,.232,z]),.061,ivory,false,9);
  poly(stat,outline(.129),.437,.065,ivory,.02);poly(stat,outline(.078),.511,.019,ocean,.01);
  let [a,b,c]=s,cent=s.reduce((a,p)=>[a[0]+p[0]/3,a[1]+p[1]/3],[0,0]);
  function interp(a,b,t){return[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];}
  for(let j=0;j<4;j++){let q=.24+.155*j;let ax=interp(a,b,q),az=interp(a,c,q*1.15),bx=interp(a,b,q+.067),bz=interp(a,c,(q+.067)*1.15);poly(stat,[ax,bx,bz,az],.546,.003,j===0?red:ivory);}
  let lm=glow.clone(),[xx,zz]=interp(cent,c,.22);cyl(stat,xx,.544,zz,.13,.15,.016,graphite,32);let dot=disk(root,xx,.555,zz,.103,lm);slingLamps.push(lm);
  for(let [x,z] of s)phillips(stat,x,.546,z,.073);
 }
 // Inlanes meet the hinge tangentially; a raised flipper forms a cradling pocket here.
 for(let p of GUIDE){let v=p.map(([x,z])=>[x,.245,z]);tube(stat,v,.113,steel,false,9);tube(stat,p.map(([x,z])=>[x,.387,z]),.042,chrome,false);for(let [x,z] of p)cyl(stat,x,.200,z,.083,.105,.363,graphite,18);}
 // Lower trapezoid service apron and sunken ball-return throat.
 let ap=[[-5.11,3.24],[-4.69,4.12],[-2.89,5.26],[-2.045,6.16],[-1.94,6.77],[1.00,6.77],[1.11,6.16],[1.95,5.26],[3.76,4.12],[4.047,3.39],[4.047,7.78],[-5.11,7.78]];
 poly(stat,ap,.022,.174,navy,.028);tube(stat,ap.slice(0,10).map(([x,z])=>[x,.206,z]),.037,steel,false,8);
 plate(stat,(4.04-5.11)/2,.225,7.218,9.06,1.066,img(tx.apron,.16,.42));
 for(let i=0;i<2;i++){
  let s=i?-1:1,xx=a=>C+s*a;
  for(let j=0;j<3;j++)tube(stat,[[xx(-4.40+j*.117),.216,4.57+j*.11],[xx(-2.72+j*.108),.216,5.68+j*.119],[xx(-2.04+j*.048),.216,6.56+j*.01]],.021,j===1?ivory:ocean,false,7);
  for(let z of [6.6,7.67])phillips(stat,xx(-4.42),.234,z,.078);
 }
 let dr=plate(stat,C,.018,6.047,1.93,.234,textMat('B A L L    R E T U R N','#cfbd93',null,58));
 // Bonus lamps. A short row inside the flippers keeps the multiplier in the player's eyeline.
 const leds=[];for(let j=0;j<5;j++){let x=C+(j-2)*.394,z=4.56+Math.abs(j-2)*.047;cyl(stat,x,.017,z,.158,.166,.025,steel);let m=(j===0?mint:glow).clone();disk(root,x,.033,z,.121,m);leds.push(m);}
 let lab=plate(stat,C,.013,4.24,2.52,.238,textMat('T I D E   M U L T I P L I E R','#c2cbb1',null,66));
 // Tapered flipper bats, a cushioned red rubber band and an inlaid arrow.
 let flips=[];for(let i=0;i<2;i++){
  let pivot=group(root),p=group(pivot);pivot.position.set(PIV[i],0,FZ);pivot.scale.x=i?-1:1;
  let pad=ao(p,FL*.475,.097,FL+.79,.83,.021,shade.clone());pad.material.opacity=.84;cyl(stat,PIV[i],.064,FZ,.301,.34,.121,graphite);ring(stat,PIV[i],.087,FZ,.286,.036,chrome);ao(stat,PIV[i],FZ,.96,.88);
  let f=(rb,rt)=>hull([[0,0,rb],[FL,0,rt]]);poly(p,f(.226,.128),.092,.265,ivory,.024);poly(p,f(.249,.147),.141,.132,rubberR,.015);poly(p,f(.217,.13),.332,.066,ivory,.019);
  poly(p,[[.37,-.077],[1.54,-.056],[1.85,0],[1.52,.058],[1.65,.003],[.37,.037]],.421,.003,ocean);for(let j=0;j<2;j++)poly(p,[[.43+j*.19,-.118],[.51+j*.19,-.113],[.40+j*.19,.094],[.319+j*.19,.098]],.427,.002,red);
  cyl(p,0,.411,0,.142,.157,.028,gold);phillips(p,0,.425,0,.103);batch(p);flips.push(p);
 }
 // Plunger divider, one-way wire gate, real coiled spring and pulling handle.
 box(stat,4.16,.238,1.462,.103,.475,12.31,steel,.041);tube(stat,[[4.16,.482,-4.69],[4.16,.482,7.65]],.039,chrome,false,9);cyl(stat,4.16,.242,-4.69,.074,.074,.476,chrome,20);
 let gate=group(root);gate.position.set(4.16,.36,-4.68);rod(gate,[0,0,0],[.97,0,-.78],.025,chrome,9);cyl(stat,4.16,.414,-4.68,.095,.081,.12,gold,16);
 box(stat,4.644,.278,7.759,.96,.64,.255,steel,.047);let footring=ring(stat,4.65,.26,7.91,.261,.053,chrome);footring.rotation.x=0;
 let plung=group(root);let zz=SHOOTZ+R;let stop=cyl(plung,SHOOTX,.232,zz+.09,.236,.236,.189,rubber);stop.rotation.x=PI/2;rod(plung,[SHOOTX,.232,zz+.125],[SHOOTX,.232,8.39],.087,chrome,18);
 let knob=cyl(plung,SHOOTX,.23,8.36,.265,.285,.25,chrome);knob.rotation.x=PI/2;let tip=mesh(new THREE.SphereGeometry(.342,32,20),red,plung,SHOOTX,.233,8.53);tip.scale.z=.86;
 let spring=group(root);spring.position.set(SHOOTX,.232,7.71);let helix=[];for(let j=0;j<=136;j++){let t=j/136,a=t*PI*18;helix.push([.149*Math.cos(a),.149*Math.sin(a),-t*(7.71-zz-.175)]);}tube(spring,helix,.031,chrome,true,8);batch(plung);batch(spring);
 // Rounded lockdown bar and corners; individually machined, not a single black box.
 box(stat,-.492,.260,7.91,9.943,.39,.41,steel,.126);box(stat,-.492,.015,8.096,9.83,.08,.073,graphite,.026);
 for(let s of [-1,1]){box(stat,s*5.34,.179,7.87,.4,.73,.511,chrome,.087);phillips(stat,s*5.34,.549,7.87,.065);}
 // Dynamic ball and local occlusion, to keep its height legible even on the wireform.
 let ball=mesh(new THREE.SphereGeometry(R,48,32),mat(0xf0f5fa,.962,.102,{envMapIntensity:1.55}),root);ball.castShadow=false;ball.receiveShadow=false;
 let ballShadow=ao(root,0,0,R*3.05,R*2.87,.026,shade.clone());ballShadow.renderOrder=3;
 let glows=makeCanvas(128,128,(ctx)=>{let r=ctx.createRadialGradient(64,64,1,64,64,62);r.addColorStop(0,'rgba(255,243,205,.95)');r.addColorStop(.24,'rgba(255,224,174,.6)');r.addColorStop(.65,'rgba(255,209,162,.1)');r.addColorStop(1,'rgba(255,192,150,0)');ctx.fillStyle=r;ctx.fillRect(0,0,128,128);});
 for(let [x,z,clr,sz] of [[-4.91,-3.41,0xffc37f,.80],[3.96,-2.70,0xa4ffde,.78],[-4.92,.87,0xff9f67,.85],[4.03,.93,0xffc58d,.82],[2.68,-5.62,0xffcf88,.69],[-3.66,-6.73,0x95ebcf,.71]]){
  cyl(stat,x,.094,z,.113,.137,.12,graphite,24);let lamp=mesh(new THREE.SphereGeometry(.096,16,10),clr===0xa4ffde?mint:glow,stat,x,.147,z);lamp.scale.y=.67;let halo=plate(stat,x,.028,z,sz*1.8,sz*1.8,new THREE.MeshBasicMaterial({color:clr,map:glows,blending:THREE.AdditiveBlending,transparent:true,opacity:.54,depthWrite:false}));halo.receiveShadow=false;}
 const hitFX=pops.map((_,i)=>{let [x,z]=POP[i];let m=new THREE.MeshBasicMaterial({color:i===1?0xffb177:0x9af5cd,opacity:0,transparent:true,depthWrite:false});let o=ring(root,x,.037,z,.82,.027,m,48);o.castShadow=false;o.receiveShadow=false;return o;});
 // Soft contact pool under the plinth; environment stays transparent to the chart behind it.
 let ground=group(scene);let floorpool=ao(ground,.29,.59,20,27,-2.75,shade.clone());floorpool.material.opacity=.82;for(let x of [-3.29,3.29]){let q=ao(ground,x+.28,5.82,8.8,10.2,-2.746,shade.clone());q.material.opacity=.80;}

 batch(stat);renderer.shadowMap.needsUpdate=true;
 const orbit=new OrbitControls(camera,renderer.domElement);orbit.enableDamping=false;orbit.dampingFactor=.11;orbit.enablePan=false;orbit.minDistance=8;orbit.maxDistance=39;orbit.maxPolarAngle=PI*.47;orbit.minPolarAngle=.08;orbit.rotateSpeed=.69;orbit.zoomSpeed=.85;orbit.enabled=false;
 let needBake=true,inspect=false,eye=V(.047,.93,1.08).normalize(),target=V(0,-.12,.1),viewD=25,fullTarget=target.clone(),idleT=0,shift=false;
 // Fit the actual cabinet silhouette, with no clipping at different aspect ratios.
 function fit(){needBake=true;let w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();root.updateWorldMatrix(true,false);
  let axisFit=inspect?camera.position.clone().sub(orbit.target).normalize():eye;let bounds=[];for(let x of [-5.54,5.54])for(let [y,z] of [[2.44,-8.23],[.57,-7.4],[.56,7.99],[-1.6,8.10],[-1.65,-8.03]])bounds.push(root.localToWorld(V(x,y,z)));bounds.push(root.localToWorld(V(4.66,-.08,9.16)));
  let t=V(0,-.1,.1),d=27;
  for(let i=0;i<10;i++){
   camera.position.copy(t).addScaledVector(axisFit,d);camera.lookAt(t);camera.updateMatrixWorld();let minx=10,maxx=-10,miny=10,maxy=-10;bounds.forEach(q=>{let a=q.clone().project(camera);minx=Math.min(a.x,minx);maxx=Math.max(a.x,maxx);miny=Math.min(a.y,miny);maxy=Math.max(a.y,maxy);});let mx=(minx+maxx)*.5,my=(miny+maxy)*.5,fs=Math.tan(camera.fov*PI/360)*d;
   t.addScaledVector(V(1,0,0).applyQuaternion(camera.quaternion),mx*fs*camera.aspect);t.addScaledVector(V(0,1,0).applyQuaternion(camera.quaternion),my*fs);
   let ratio=Math.max((maxx-minx)/(inspect?1.84:1.91),(maxy-miny)/(inspect?1.77:1.936));d*=1+(ratio-1)*.74;
  }
  viewD=d;fullTarget.copy(t);camera.position.copy(t).addScaledVector(axisFit,d);target.copy(t);orbit.target.copy(t);camera.lookAt(t);orbit.update();
 }
 const observer=new ResizeObserver(fit);observer.observe(host);fit();
 let powAnim=0,targetY=[0,0],lastOrbit=new THREE.Matrix4();
 function setInspect(on){if(on===inspect)return;inspect=on;orbit.enabled=on;needBake=!on;lastOrbit.identity();if(on){let off=V(.49,.76,1.08).normalize();orbit.target.set(0,-.2,.53);camera.position.copy(orbit.target).addScaledVector(off,viewD*1.10);camera.lookAt(orbit.target);orbit.update();fit();}else{fit();}}
 // Reduced-cost material pass while the inspection lens is moving. The release
 // pass restores brushed PBR, studio reflections, shadow filtering and full resolution.
 const steelCap=tl.load('./assets/steel-ball.webp');steelCap.colorSpace=THREE.SRGBColorSpace;
 const matteCap=makeCanvas(128,128,(ctx,w,h)=>{let im=ctx.createImageData(w,h);for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  let xx=(i+.5)/w*2-1,yy=1-(j+.5)/h*2,zz=Math.sqrt(Math.max(0,1-xx*xx-yy*yy));let l=Math.max(0,-.45*xx+.65*yy+.61*zz);let rim=.10*Math.max(0,xx);let k=186+59*l+13*rim;
  let n=(j*w+i)*4;im.data[n]=k+3*l;im.data[n+1]=k+2*(1-l);im.data[n+2]=k;im.data[n+3]=255;
 }ctx.putImageData(im,0,0);});let quick=new Map(),swaps=[];scene.traverse(o=>{if(!o.isMesh||!o.material.isMeshStandardMaterial)return;let base=o.material;
  if(!quick.has(base)){let fast=new THREE.MeshMatcapMaterial({color:base.color,matcap:base.metalness>.64?steelCap:matteCap,map:base.map,side:base.side,toneMapped:false});quick.set(base,fast);}swaps.push([o,base,quick.get(base)]);
 });let drag=false,lean=false,moved=-1000;const now=()=>performance.now();orbit.addEventListener('start',()=>{drag=true;moved=now();});orbit.addEventListener('end',()=>{drag=false;moved=now();});orbit.addEventListener('change',()=>{moved=now();});
 function moveLOD(on){if(on===lean)return;lean=on;for(let [o,a,b] of swaps)o.material=on?b:a;let w=host.clientWidth,h=host.clientHeight;renderer.setPixelRatio(on?Math.min(.80,Math.sqrt(185000/Math.max(1,w*h))):Math.min(1.55,devicePixelRatio));needBake=true;}
 const axis=V(0,0,0);function update(g,dt,t){
  if(inspect){orbit.update();moveLOD(drag||now()-moved<160);}
  let p=g.charge,decay=Math.exp(-dt*29);powAnim=p+(powAnim-p)*decay;plung.position.z=powAnim*.46;spring.scale.z=1-powAnim*.69;gate.rotation.z=g.gate*.7;
  for(let i=0;i<2;i++){flips[i].rotation.y=-g.angles[i];let to=g.bankHit[i]?-.742:0;targetY[i]=to+(targetY[i]-to)*Math.exp(-dt*(to<0?28:9));targets[i].position.y=targetY[i];targets[i].visible=targetY[i]>-.722;slingLamps[i].emissiveIntensity=.63+2*Math.exp(-12*(g.clock-g.slingHit[i]));}
  for(let i=0;i<3;i++){let p=pops[i],age=g.clock-g.popHit[i];p.p.position.y=-.097*Math.sin(Math.min(PI,age*38))*Math.exp(-age*3);p.lamp.emissiveIntensity=.57+2.7*Math.exp(-age*8)+.095*Math.sin(t*2+i*2);let o=hitFX[i];o.visible=age<.30;if(o.visible){o.scale.setScalar(1+age*2.4);o.material.opacity=.79*(1-age/.30);}}
  for(let i=0;i<5;i++){let l=leds[i],on=i<g.mult;l.color.setHex(on?0xbbf5d4:0x456862);l.emissive.setHex(on?0x64e5ae:0x000000);l.emissiveIntensity=on?.56:0;}
  ball.position.set(g.x,g.h,g.z);ball.visible=g.state!=='over'&&g.h>-.55;let v=Math.hypot(g.vx,g.vz);if(v>0){axis.set(g.vz/v,0,-g.vx/v);ball.rotateOnWorldAxis(axis,v*dt/R);}
  ballShadow.visible=ball.visible&&g.h>0;ballShadow.position.set(g.x+.035+.114*(g.h-R),.029,g.z+.039+.17*(g.h-R));ballShadow.scale.setScalar(1+.64*Math.max(0,g.h-R));ballShadow.material.opacity=.76/(1+Math.max(0,g.h-R)*1.9);
  if(inspect){camera.updateMatrixWorld();if(!needBake&&lastOrbit.equals(camera.matrixWorld))return;lastOrbit.copy(camera.matrixWorld);needBake=false;}renderer.render(scene,camera);
 }
 return {update,setInspect,localToWorld:(x,y,z)=>root.localToWorld(V(x,y,z)),fit,renderer};
}
