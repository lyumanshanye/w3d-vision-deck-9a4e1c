import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { finishInstrument } from './finishes.mjs';
import { NX,NY,BX,BY,D,CHORD,thickness } from './flow.mjs';
import { DX,DY } from './dye.mjs';

const W=(NX-1)/D,H=(NY-1)/D,LEFT=-W/2,RIGHT=W/2,BODY_X=LEFT+BX/D;
const TAU=Math.PI*2,PI=Math.PI;
export class Tunnel {
 constructor(stage,onOrbit){
 this.stage=stage;this.hitPlane=new T.Plane(new T.Vector3(0,1,0),-.53);this.ray=new T.Raycaster();this.cacheDirty=true;this.fieldDirty=true;
 const scene=this.scene=new T.Scene();scene.background=new T.Color(0x202a2f);
 const renderer=this.renderer=new T.WebGLRenderer({antialias:false,alpha:false,powerPreference:'high-performance'});
 renderer.setPixelRatio(Math.min(1.65,devicePixelRatio));renderer.outputColorSpace=T.SRGBColorSpace;
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
 renderer.domElement.setAttribute('aria-label','Interactive three-dimensional dye wind tunnel. Drag to orbit or choose a camera viewpoint.');
 stage.prepend(renderer.domElement);
 const camera=this.camera=new T.PerspectiveCamera(20,2.5,.15,130);camera.position.set(-4,18,17);
 const orbit=this.orbit=new OrbitControls(camera,renderer.domElement);orbit.target.set(-.38,.3,0);orbit.enablePan=false;
 orbit.enableDamping=true;orbit.dampingFactor=.11;orbit.minPolarAngle=.001;orbit.maxPolarAngle=PI*.421;orbit.minDistance=11;orbit.maxDistance=38;orbit.minZoom=.78;orbit.maxZoom=3.4;orbit.rotateSpeed=.7;orbit.zoomSpeed=.8;orbit.cursorStyle='grab';
 orbit.addEventListener('start',()=>{this.transition=null;this.customOrbit=true;onOrbit?.()});
 this.variant='perspective';this.transition=null;
 const texLoader=new T.TextureLoader();
 let rough=texLoader.load('./assets/satin.jpg',()=>this.cacheDirty=true);rough.wrapS=rough.wrapT=T.RepeatWrapping;rough.repeat.set(2.4,1);
 function metal(color,roughness,metalness=0.7,opts={}){return new T.MeshStandardMaterial({color,roughness,metalness,...opts});}
 const mat={
   black:metal(0x242b2d,.42,.54),powder:metal(0x323b3e,.47,.46),body:metal(0xaebbc2,.29,.88,{roughnessMap:rough}),
   light:metal(0x89969f,.39,.85,{roughnessMap:rough}),bright:metal(0xc0cad0,.26,.92),edge:metal(0x697981,.39,.78),
   slot:metal(0x091014,.66,.22),rubber:metal(0x171c1e,.84,.05),screw:metal(0x9ca8ad,.27,.92),darkBolt:metal(0x404a50,.33,.84),brass:metal(0xa78f61,.30,.80),
   glass:new T.MeshStandardMaterial({color:0x9ac9ce,transparent:true,opacity:.115,roughness:.14,metalness:.33,depthWrite:false}),
   lip:metal(0xaccdcb,.19,.40,{transparent:true,opacity:.59}),decal:new T.MeshBasicMaterial({color:0xb7cdd0}),
   mint:metal(0x7ecbab,.4,.19,{emissive:0x2a674a,emissiveIntensity:.42}),led:new T.MeshBasicMaterial({color:0x99f4b6})};
 const palettes=[0x43dcee,0xffaf49,0xf477a6];
 const liquids=palettes.map(color=>metal(color,.22,.11,{emissive:color,emissiveIntensity:.075}));

 const shell=new T.Group(),cylGroup=this.cylinder=new T.Group(),foilGroup=this.foil=new T.Group();scene.add(shell,cylGroup,foilGroup);
 let group=shell;
 function mesh(g,m,x=0,y=0,z=0,rx=0,ry=0,rz=0){const o=new T.Mesh(g,m);o.position.set(x,y,z);o.rotation.set(rx,ry,rz);group.add(o);return o;}
 function box(x,y,z,w,h,d,m,b=0){return mesh(b?new RoundedBoxGeometry(w,h,d,1,Math.min(b,h/2,d/2,w/2)):new T.BoxGeometry(w,h,d),m,x,y,z);}
 function cyl(x,y,z,rt,rb,h,m,n=24,rz=0){return mesh(new T.CylinderGeometry(rt,rb,h,n),m,x,y,z,0,0,rz);}
 function tube(pts,r,m){const c=new T.CatmullRomCurve3(pts.map(p=>new T.Vector3(...p)),false,'centripetal');return mesh(new T.TubeGeometry(c,22,r,9,false),m);}
 function bolt(x,y,z,scale=1,bright=true){
   cyl(x,y+.006*scale,z,.088*scale,.094*scale,.017*scale,mat.slot,16);
   cyl(x,y+.024*scale,z,.072*scale,.081*scale,.036*scale,bright?mat.screw:mat.darkBolt,18);
   cyl(x,y+.0435*scale,z,.031*scale,.031*scale,.004*scale,mat.slot,6);
 }
 function lathe(x,y,z,path,m,n=48){return mesh(new T.LatheGeometry(path.map(([r,h])=>new T.Vector2(r,h)),n),m,x,y,z);}
 function canvasTexture(w,h,draw){const can=document.createElement('canvas');can.width=w;can.height=h;let ctx=can.getContext('2d');draw(ctx,w,h);const tex=new T.CanvasTexture(can);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());return tex;}
 function print(x,y,z,w,h,tx,front=false){const mm=new T.MeshBasicMaterial({map:tx,transparent:true,depthWrite:false,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1});let o=mesh(new T.PlaneGeometry(w,h),mm,x,y,z,front?0:-PI/2);return o;}
 function roundedDeck(x,y,z,w,h,d,cut,material){ // mitred perimeter with a fine milled bevel
   const s=new T.Shape(),a=w/2,b=d/2,c=cut;
   s.moveTo(-a+c,-b);s.lineTo(a-c,-b);s.lineTo(a,-b+c);s.lineTo(a,b-c);s.lineTo(a-c,b);s.lineTo(-a+c,b);s.lineTo(-a,b-c);s.lineTo(-a,-b+c);s.closePath();
   const g=new T.ExtrudeGeometry(s,{depth:h,bevelEnabled:true,bevelThickness:.027,bevelSize:.027,bevelSegments:2,curveSegments:1});g.rotateX(-PI/2);return mesh(g,material,x,y,z);
 }
 // Instrument bed, isolation feet and layered anodised extrusion.
 const Z=H/2,front=Z+.20,back=-Z-.20;
 for(const x of [LEFT-.66,-1.4,RIGHT+.36])for(const z of [-Z+.25,Z-.25]){
   cyl(x,-.67,z,.315,.345,.23,mat.rubber,36);cyl(x,-.52,z,.31,.31,.14,mat.edge,36);cyl(x,-.445,z,.39,.35,.08,mat.black,36);
 }
 const wellCenter=-.34,fullW=W+2.08;
 roundedDeck(wellCenter,-.46,0,fullW-.12,.22,H+.65,.19,mat.black);
 roundedDeck(wellCenter,-.24,0,fullW,.31,H+.66,.21,mat.powder);
 roundedDeck(wellCenter,.082,0,fullW-.07,.051,H+.61,.18,mat.edge);
 box(0,.165,0,W+.034,.09,H+.08,mat.slot,.035);
 const deck=canvasTexture(2048,768,(c,w,h)=>{
   const grd=c.createLinearGradient(0,0,w,h);grd.addColorStop(0,'#142934');grd.addColorStop(.48,'#142830');grd.addColorStop(1,'#122632');c.fillStyle=grd;c.fillRect(0,0,w,h);
   // Photo-etched half-diameter grid, major registers and a dashed centre line.
   for(let y=-3;y<=3;y+=.5) {const py=h/2-y*h/H;c.strokeStyle=Number.isInteger(y)?'#52697766':'#58728132';c.lineWidth=Number.isInteger(y)?1.2:.9;c.beginPath();c.moveTo(0,py);c.lineTo(w,py);c.stroke();}
   for(let x=-8;x<=8;x+=.5){const px=w/2+x*w/W;c.strokeStyle=Number.isInteger(x)?'#596f7b66':'#53718032';c.lineWidth=1;c.beginPath();c.moveTo(px,0);c.lineTo(px,h);c.stroke();}
   c.strokeStyle='#8ba6b67e';c.lineWidth=1.8;for(let x=-8;x<=8;x++)for(let y=-3;y<=3;y++){const p=w/2+x*w/W,q=h/2+y*h/H;c.beginPath();c.moveTo(p-3,q);c.lineTo(p+3,q);c.moveTo(p,q-3);c.lineTo(p,q+3);c.stroke();}
   c.setLineDash([15,9]);c.strokeStyle='#a8c7d075';c.lineWidth=1.2;c.beginPath();c.moveTo(0,h/2);c.lineTo(w,h/2);c.stroke();c.setLineDash([]);
   c.fillStyle='#94abb486';c.font='16px monospace';c.fillText('X / L',w-85,h-27);c.font='12px monospace';c.fillText('FLOW  →',26,35);c.fillText('CAL. 100 mm',28,h-25);
   c.fillStyle='#9bb5c080';for(let k=0;k<=160;k++){let xx=8+(w-16)*k/160;c.fillRect(xx,6,k%10===0?2.1:1.1,k%10===0?13:k%5===0?9:5);if(k%20===0&&k>0&&k<160){c.font='14px monospace';c.fillText(String(k*10).padStart(3,'0'),xx+4,29);}}
   c.strokeStyle='#8ca8b173';c.lineWidth=2.1;for(let i=0;i<3;i++){const x=100+i*28;c.beginPath();c.moveTo(x,h-62);c.lineTo(x+12,h-52);c.lineTo(x,h-42);c.stroke();} 
 });
 const deckMat=new T.MeshStandardMaterial({map:deck,roughness:.60,metalness:.16,envMapIntensity:.55});mesh(new T.PlaneGeometry(W,H),deckMat,0,.212,0,-PI/2);
 // Under the raised glass is a gasket, an extrusion channel and a thin bright reveal.
 for(const z of [front,back]){
   box(0,.225,z,W+.06,.17,.35,mat.powder,.035);
   box(0,.319,z,W+.015,.022,.18,mat.slot,.009);
   box(0,.349,z,W+.05,.038,.204,mat.edge,.011);
   box(0,.71,z,W+.03,.697,.052,mat.glass,.018);
   box(0,1.07,z,W+.1,.027,.07,mat.lip,.012);
   box(0,-.113,z+Math.sign(z)*.135,W+.12,.038,.026,mat.slot,.009);
   box(0,-.332,z+Math.sign(z)*.11,W-.2,.026,.02,mat.edge);
   for(const x of [LEFT+.13,-W*.26,-.10,W*.26,RIGHT-.13]){
     box(x,.385,z,.285,.34,.37,mat.light,.037);box(x,.47,z,.15,.13,.38,mat.powder,.018);
     bolt(x,.557,z,.83,false);
   }
 }
 // Printed millimetre scale along the front sill.
 const ruler=canvasTexture(2048,56,(c,w,h)=>{c.fillStyle='#202a2d';c.fillRect(0,0,w,h);c.fillStyle='#b8c5c9';for(let i=0;i<=160;i++){let x=9+(w-18)*i/160;let len=i%10===0?24:i%5===0?16:10;c.fillRect(x,.5,i%10===0?2:1.4,len);if(i%10===0&&i<160){c.font='19px monospace';c.fillText(String(i*10).padStart(3,'0'),x+4,48)}}});
 box(0,.324,front+.138,W-.38,.076,.25,mat.black,.018);print(0,.364,front+.165,W-.56,.177,ruler);
 // Inlet and collector flanges. The bodies have separate gaskets and fasteners.
 for(const side of [-1,1]){
    let x=side===-1?LEFT-.10:RIGHT+.10;
    box(x,.60,0,.27,.96,H+.48,mat.light,.065);
    box(x-side*.14,.57,0,.037,.84,H+.18,mat.rubber,.015);
    box(x,.99,0,.29,.16,H+.46,mat.edge,.06);
    for(const z of [-Z-.08,-1.55,1.55,Z+.08]) bolt(x,1.08,z,.87);
    for(const z of [-Z-.10,Z+.10]){
      box(x-side*.12,.80,z,.52,.63,.38,mat.light,.062);
      bolt(x-side*.23,1.122,z,.81,false);
    }
 }
 // Three glazed dye reservoirs, a milled feed manifold and bent steel capillaries.
 const bank=LEFT-.84;
 roundedDeck(bank,.14,0,1.10,.39,H+.28,.11,mat.black);
 box(bank,.55,0,1.05,.085,H+.17,mat.powder,.04);
 for(let c=0;c<3;c++){
   let z=(c-1)*1.59,zc=(c-1)*.68;
   cyl(bank,.619,z,.418,.45,.125,mat.rubber,32);
   cyl(bank,.73,z,.369,.40,.17,mat.light,36);
   cyl(bank,.84,z,.351,.362,.095,mat.darkBolt,36);
   const vol=[.475,.40,.51][c];cyl(bank,.88+vol*.5,z,.296,.293,vol,liquids[c],48);
   cyl(bank,.885+vol,z,.3,.286,.023,liquids[c],40);
   cyl(bank,1.19,z,.333,.333,.70,mat.glass,48);
   cyl(bank,.909,z,.347,.352,.048,mat.edge,40);
   cyl(bank,1.45,z,.306,.306,.042,mat.lip,40);
   cyl(bank,1.55,z,.38,.38,.16,mat.darkBolt,36);
   cyl(bank,1.65,z,.342,.365,.07,mat.edge,36);
   cyl(bank,1.695,z,.263,.266,.032,mat.black,32);
   cyl(bank,1.726,z,.198,.211,.042,mat.edge,32);
   cyl(bank,1.771,z,.117,.117,.071,mat.brass,6);
   tube([[bank,1.78,z],[bank+.002,1.92,z],[bank+.106,2.00,z],[bank+.275,1.971,z],[bank+.345,1.84,z],[bank+.355,1.34,z],[bank+.44,1.15,z],[LEFT-.145,1.08,zc]],.036,mat.bright);
   cyl(LEFT-.147,1.075,zc,.083,.084,.092,mat.brass,6);
   box(bank-.087,1.59,z+.362,.118,.042,.028,liquids[c],.01);
   // Knurls on the cap and calibration bands on the glass.
   for(let j=0;j<18;j++){let phi=TAU*j/18;box(bank+.374*Math.cos(phi),1.548,z+.374*Math.sin(phi),.021,.085,.021,mat.slot);}
   for(let j=0;j<4;j++){box(bank+.05,1.01+j*.09,z+.331,j===0?.11:.067,.011,.01,mat.decal);}
   tube([[bank+.31,.75,z],[bank+.45,.733,z],[LEFT-.43,.64,z*.87],[LEFT-.35,.55,zc],[LEFT+.045,.53,zc]],.078,mat.bright);
   cyl(LEFT+.074,.53,zc,.132,.132,.23,mat.brass,6,PI/2);
   cyl(LEFT+.194,.53,zc,.09,.108,.18,mat.bright,22,PI/2);
   cyl(LEFT+.28,.53,zc,.06,.074,.13,liquids[c],22,PI/2);
 }
 // Printed cartridge identifiers on the service side of the manifold.
 const feed=canvasTexture(512,128,(c,w,h)=>{c.fillStyle='#253032';c.fillRect(0,0,w,h);c.strokeStyle='#8daba6';c.lineWidth=3;c.strokeRect(4,3,w-8,h-7);c.fillStyle='#bbd8c6';c.font='bold 41px Arial';c.fillText('INJECTION',22,57);c.font='26px monospace';c.fillText('MF–03   →',22,101)});
 let bankTag=print(bank,.596,Z-.25,.90,.26,feed);for(let j=0;j<3;j++){let zz=(j-1)*1.59;bolt(bank-.37,.593,zz+.46,.59);bolt(bank+.37,.593,zz-.46,.59);}
 // Reinforced collector take-off, with a turned sleeve and a black return elbow.
 cyl(RIGHT+.75,.19,1.22,.238,.267,.25,mat.light,12,PI/2);
 cyl(RIGHT+.89,.19,1.22,.182,.19,.16,mat.brass,6,PI/2);
 tube([[RIGHT+.90,.19,1.22],[RIGHT+1.04,.19,1.22],[RIGHT+1.19,.13,1.17],[RIGHT+1.26,-.03,1.10],[RIGHT+1.23,-.30,.98],[RIGHT+1.04,-.40,.86],[RIGHT+.68,-.39,.81]],.128,mat.rubber);
 cyl(RIGHT+1.026,.19,1.22,.15,.149,.08,mat.bright,24,PI/2);
 // End collector: black louvre cassette, satin crossbars and flanged outlet.
 roundedDeck(RIGHT+.48,.14,0,.62,.40,H+.30,.10,mat.powder);
 box(RIGHT+.49,.56,0,.53,.055,H-.03,mat.rubber,.022);
 for(let j=0;j<30;j++){
   let z=-Z+.15+(H-.30)*j/29;
   box(RIGHT+.47,.608,z,.48,.074,.067,mat.edge,.018);
 }
 for(const z of [-Z+.04,0,Z-.04]){
   box(RIGHT+.50,.64,z,.54,.07,.18,mat.light,.025);bolt(RIGHT+.51,.678,z,.57,false);
 }
 // Front face panel: removable nameplate, two status lamps and service fasteners.
 const face=Z+.346;
 box(-3.78,-.07,face+.015,3.08,.342,.047,mat.black,.04);
 const tag=canvasTexture(864,98,(c,w,h)=>{c.fillStyle='#141d20';c.fillRect(0,0,w,h);c.strokeStyle='#afc5c2';c.lineWidth=3;c.strokeRect(2,2,w-4,h-4);c.fillStyle='#9cdbb6';c.fillRect(20,18,10,62);c.fillStyle='#c9d8d5';c.font='bold 43px Arial';c.fillText('FLOWBENCH',48,53);c.fillStyle='#b2c0be';c.font='19px monospace';c.fillText('OPTICAL TEST SECTION',49,78);c.textAlign='right';c.font='bold 34px monospace';c.fillText('WT–01',w-23,59);});
 print(-3.78,-.063,face+.040,2.95,.305,tag,true);
 for(let x of [LEFT-.64,LEFT+.8,-.85,2.8,RIGHT+.39]){
   const base=mesh(new T.CylinderGeometry(.053,.055,.025,16),mat.screw,x,-.086,face+.013,PI/2);
   mesh(new T.CylinderGeometry(.022,.022,.008,6),mat.slot,x,-.086,face+.028,PI/2);
 }
 for(let i=0;i<4;i++)box(5.94+i*.115,-.074,face+.024,.061,.094,.014,i<3?mat.mint:mat.rubber,.004);
 const frontLabel=canvasTexture(512,64,(c,w,h)=>{c.fillStyle='#b2bec1';c.font='30px monospace';c.fillText('FLOW   ───→',10,45)});print(4.34,-.075,face+.03,1.67,.21,frontLabel,true);
 // Fine safety chevrons on service end.
 for(let j=0;j<4;j++){const b=box(LEFT-.98+j*.15,.154,front+.008,.07,.012,.26,mat.mint);b.rotation.y=-.5;}
 // Field specimen, with a machined cap and a recessed hex socket.
 group=cylGroup;
 cyl(0,.238,0,.518,.537,.048,mat.rubber,72);
 lathe(0,0,0,[[.48,.258],[.50,.278],[.50,.906],[.495,.949],[.465,.975],[.001,.975]],mat.body,80);
 cyl(0,.963,0,.472,.476,.023,mat.light,72);
 for(const rr of [.46,.364])mesh(new T.TorusGeometry(rr,.007,6,72),mat.edge,0,.977,0,PI/2);
 cyl(0,.987,0,.094,.094,.022,mat.bright,24);cyl(0,1.0,0,.044,.044,.008,mat.slot,6);
 const topMark=canvasTexture(256,128,c=>{c.fillStyle='#34434c';c.textAlign='center';c.font='bold 71px monospace';c.fillText('C1',128,88)});print(0,.979,.202,.302,.154,topMark);
 // Airfoil planform and solid obstacle use exactly the same chord and thickness law.
 group=foilGroup;const shape=new T.Shape(),L=CHORD/D,la=.32;
 for(let i=0;i<=80;i++){let s=(1-Math.cos(i*PI/80))*.5;let p=[(s-la)*L,thickness(s)*L];if(i)shape.lineTo(...p);else shape.moveTo(...p)}
 for(let i=79;i>=0;i--){let s=(1-Math.cos(i*PI/80))*.5;shape.lineTo((s-la)*L,-thickness(s)*L)}shape.closePath();
 const foilG=new T.ExtrudeGeometry(shape,{depth:.51,bevelEnabled:true,bevelThickness:.019,bevelSize:.008,bevelSegments:2,curveSegments:1});foilG.rotateX(-PI/2);mesh(foilG,mat.body,0,.25,0);
 bolt(-.32,.779,0,.77,false);bolt(.77,.779,0,.45,false);
 const foilMark=canvasTexture(512,64,c=>{c.fillStyle='#37474e';c.textAlign='center';c.font='bold 40px monospace';c.fillText('NACA 0018',256,46)});print(.22,.781,0,.66,.085,foilMark);
 // Merge rigid pieces by finish. Hundreds of fasteners share only a few draw calls.
 function bake(grp){let batches=new Map();for(const o of grp.children.slice()){
     if(!o.isMesh)continue;o.updateMatrix();let g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();g.applyMatrix4(o.matrix);g.clearGroups();
     let list=batches.get(o.material);if(!list){list=[];batches.set(o.material,list)}list.push(g);grp.remove(o);o.geometry.dispose();
   }
   for(const [m,geos] of batches){const merged=mergeGeometries(geos);let o=new T.Mesh(merged,m);if(m.transparent)o.renderOrder=m===mat.glass||m===mat.lip?5:3;grp.add(o);for(const g of geos)g.dispose();}
 }
 bake(shell);bake(cylGroup);bake(foilGroup);cylGroup.position.x=foilGroup.position.x=BODY_X;foilGroup.visible=false;
 // Floor with a static soft contact penumbra. The grid is in world space, not screen space.
 const floorMat=new T.ShaderMaterial({vertexShader:`varying vec3 wp;void main(){vec4 w=modelMatrix*vec4(position,1.);wp=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
 fragmentShader:`varying vec3 wp;
 float sdf(vec2 p,vec2 b){vec2 q=abs(p)-b;return length(max(q,vec2(0.)))+min(max(q.x,q.y),0.);}
 void main(){vec2 p=wp.xz;float light=exp(-dot((p-vec2(-2.,-3.))*vec2(.052,.08),(p-vec2(-2.,-3.))*vec2(.052,.08)));
 vec3 col=mix(vec3(.12,.143,.164),vec3(.199,.227,.245),.22+.78*light);
 vec2 q=abs(fract(p*.84+.5)-.5)/max(fwidth(p*.84),vec2(.0001));float line=(1.-min(1.,min(q.x,q.y)));col+=vec3(.022,.026,.029)*line;
 float near=1.-smoothstep(-.12,1.5,sdf(p-vec2(-.10,-.22),vec2(8.93,3.14))-.23);
 float soft=1.-smoothstep(-.25,2.15,sdf(p-vec2(.24,-.45),vec2(8.94,3.16))-.18);
 col*=1.-.26*near-.215*soft;col*=mix(.88,1.,lightAt(wp,vec3(0.,1.,0.)));
 float noise=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);col+=(noise-.5)*.012;
 gl_FragColor=vec4(pow(col,vec3(1.94)),1.);}`});
 let floorMesh=new T.Mesh(new T.PlaneGeometry(200,200),floorMat);floorMesh.rotation.x=-PI/2;floorMesh.position.y=-.80;floorMesh.userData.noCaster=true;scene.add(floorMesh);
 const shadowTex=canvasTexture(256,160,(c,w,h)=>{c.scale(w,h);let gr=c.createRadialGradient(.5,.5,.15,.5,.5,.5);gr.addColorStop(0,'rgba(0,4,7,.65)');gr.addColorStop(.45,'rgba(0,4,7,.52)');gr.addColorStop(1,'rgba(0,4,7,0)');c.fillStyle=gr;c.fillRect(0,0,1,1)});
 const softShadow=this.shadow=new T.Mesh(new T.PlaneGeometry(1.96,1.65),new T.MeshBasicMaterial({map:shadowTex,transparent:true,depthWrite:false,toneMapped:false}));softShadow.rotation.x=-PI/2;softShadow.position.set(BODY_X+.18,.222,-.14);scene.add(softShadow);
 const makeTex=(w,h)=>{const tt=new T.DataTexture(new Uint8Array(w*h*4),w,h);tt.magFilter=tt.minFilter=T.LinearFilter;tt.needsUpdate=true;return tt;};
 this.dyes=makeTex(DX,DY);this.field=makeTex(NX,NY);
 this.uniforms={pigment:{value:this.dyes},scalar:{value:this.field},channels:{value:new T.Vector3(1,1,1)},mode:{value:0},under:{value:0}};
 // Rigid parts, calibration grid, shadows and depth are cached at the actual
 // camera pose. A camera ray intersects the live measurement sheet in
 // the composite pass. The saved depth preserves all specimen/rail occlusion.
 this.rt=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true,stencilBuffer:false});
 this.rt.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);this.rt.depthTexture.minFilter=this.rt.depthTexture.magFilter=T.NearestFilter;
 this.imageScene=new T.Scene();this.imageCamera=new T.Camera();
 const cu=this.cu={...this.uniforms,photo:{value:this.rt.texture},depth:{value:this.rt.depthTexture},vp:{value:new T.Matrix4()},invVP:{value:new T.Matrix4()}};
 const comp=new T.ShaderMaterial({depthTest:false,depthWrite:false,toneMapped:true,uniforms:cu,
 vertexShader:`varying vec2 screenUV;varying vec4 sheetP,reflectionP;uniform mat4 invVP,vp;
 vec4 intersectPlane(vec3 nearP,vec3 ray,float h){vec3 p=nearP+ray*((h-nearP.y)/min(ray.y,-.00001));vec4 clip=vp*vec4(p,1.);
 return vec4((p.x/${W.toFixed(8)}+.5)*ray.y,(.5-p.z/${H.toFixed(8)})*ray.y,clip.z/clip.w*.5+.5,ray.y);}
 void main(){gl_Position=vec4(position.xy,0.,1.);screenUV=uv;vec4 n=invVP*vec4(position.xy,-1.,1.),f=invVP*vec4(position.xy,1.,1.);vec3 ray=f.xyz/f.w-n.xyz/n.w;
 sheetP=intersectPlane(n.xyz/n.w,ray,.53);reflectionP=intersectPlane(n.xyz/n.w,ray,.226);}`,
 fragmentShader:`varying vec2 screenUV;varying vec4 sheetP,reflectionP;uniform sampler2D photo,depth,pigment,scalar;uniform vec3 channels;uniform int mode;
 vec4 ink(vec2 uv){vec4 sampleDye=texture2D(pigment,uv);vec3 d=sampleDye.rgb*channels;float thread=pow(sampleDye.a,.82);float sum=d.r+d.g+d.b;float den=1.-exp(-2.5*sum);
 vec3 c=(d.r*vec3(.20,.875,.99)+d.g*vec3(1.,.691,.28)+d.b*vec3(1.,.38,.66))/max(sum,.001);
 c=mix(c*(.91+.07*min(1.,sum)),vec3(1.,.984,.962),.43*thread)+.07*pow(clamp(sum,0.,1.),4.);return vec4(c,clamp(den*(.985+.33*thread),0.,.985));}
 bool visibleSheet(vec3 v,float z){return all(greaterThanEqual(v.xy,vec2(0.)))&&all(lessThanEqual(v.xy,vec2(1.)))&&v.z<z+.000004;}
 void main(){gl_FragColor=texture2D(photo,screenUV);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 vec3 sheet=vec3(sheetP.xy/sheetP.w,sheetP.z),reflection=vec3(reflectionP.xy/reflectionP.w,reflectionP.z);vec3 c=gl_FragColor.rgb;float z=texture2D(depth,screenUV).r;
 if(mode==0&&visibleSheet(reflection,z)){vec4 a=ink(reflection.xy);c=mix(c,a.rgb*.67,a.a*.25);}
 if(visibleSheet(sheet,z)){
 if(mode==0){vec4 a=ink(sheet.xy);c=mix(c,a.rgb,a.a);}
 else{vec4 S=texture2D(scalar,sheet.xy);float v=mode==1?(S.r-.5)*2.:(S.g-.5)*2.;float b=abs(v);vec3 p=mode==1?vec3(1.,.484,.30):vec3(1.,.773,.344);
 vec3 n=mode==1?vec3(.28,.675,.981):vec3(.28,.726,.86);vec3 co=v>0.?p:n;float shade=1.-exp(-4.*b);
 vec3 base=mode==1?vec3(.13,.181,.219):vec3(.197,.24,.258);
 vec3 col=mix(base,co,clamp(shade,0.,1.));float line=abs(fract(v*12.+.5)-.5);float edge=(1.-smoothstep(.004,min(.25,fwidth(v*12.))+.004,line))*smoothstep(.018,.22,b);
 c=mix(c,col+vec3(.074)*edge,.36+.63*shade);}}
 gl_FragColor=vec4(c,1.);}`});
 this.quad=new T.Mesh(new T.PlaneGeometry(2,2),comp);this.quad.frustumCulled=false;this.imageScene.add(this.quad);
 this.orbit.addEventListener('change',()=>this.cacheDirty=true);
 // Static and moving views share the same image-based metal finishes and shadow map.
 this.illum=finishInstrument(scene,renderer,rough,()=>this.cacheDirty=true);Object.assign(floorMat.uniforms,this.illum.shadowUniforms);floorMat.fragmentShader=this.illum.shadowPars+'\n'+floorMat.fragmentShader;
 this.shadowDirty=true;this.moveStamp=0;orbit.addEventListener('change',()=>this.moveStamp=performance.now());
 this.resize();new ResizeObserver(()=>this.resize()).observe(stage);
 }
 pick(x,y){const b=this.stage.getBoundingClientRect();this.ray.setFromCamera(new T.Vector2((x-b.x)/b.width*2-1,1-(y-b.y)/b.height*2),this.camera);const v=new T.Vector3();if(!this.ray.ray.intersectPlane(this.hitPlane,v))return null;const u=v.x/W+.5,t=.5-v.z/H;return u>=0&&u<=1&&t>=0&&t<=1?[u,t]:null;}
 marker(uv){const p=new T.Vector3((uv[0]-.5)*W,.53,(.5-uv[1])*H).project(this.camera);return [(p.x*.5+.5)*this.width,(.5-p.y*.5)*this.height];}
 setData(dye,field){this.fieldDirty=true;this.dyes.image.data=dye;this.dyes.needsUpdate=true;this.field.image.data=field;this.field.needsUpdate=true;}
 setBody(body,aoa){if(this.cylinder.visible!==(body==='cylinder')||Math.abs(this.foil.rotation.y+aoa*PI/180)>1e-8){this.cacheDirty=true;this.shadowDirty=true;this.moveStamp=performance.now();}this.cylinder.visible=body==='cylinder';this.foil.visible=!this.cylinder.visible;this.foil.rotation.y=-aoa*PI/180;this.shadow.scale.set(body==='airfoil'?1.8:1,body==='airfoil'?.72:1,1);this.shadow.position.x=BODY_X+(body==='airfoil'?.52:.18);}
 setMode(m){this.uniforms.mode.value=m==='vorticity'?1:m==='pressure'?2:0;this.fieldDirty=true;}
 setChannels(a){this.fieldDirty=true;this.uniforms.channels.value.set(...a)}
 fit(){
 const a=this.width/Math.max(1,this.height),view=this.variant;const adapt=Math.max(0,Math.min(1,(a-1.95)/1.15));
 const target=new T.Vector3(-.29,.45,0);let direction=new T.Vector3(-3.32+1.55*adapt,16.-5.7*adapt,15.7);
 if(view==='plan'){direction.set(0,24,.016);target.set(-.34,.4,0);}
 if(view==='detail'){direction.set(-.95,22,8);target.set(-.22,.45,0);}
 let dist=view==='detail'?20.:28.;
 const right=new T.Vector3().crossVectors(new T.Vector3(0,1,0),direction).normalize(),up=new T.Vector3().crossVectors(direction,right).normalize();
 const corners=[];for(const x of [-W/2-1.4,W/2+.83])for(const z of [-H/2-.35,H/2+.35])for(const y of [-.69,x<0?1.7:1.1])corners.push(new T.Vector3(x,y,z).sub(target));
 let mx=0,my=0;direction.normalize();
 let x0=100,x1=-100,y0=100,y1=-100;for(const p of corners){const k=dist/(dist-p.dot(direction)),x=p.dot(right)*k,y=p.dot(up)*k;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
 mx=(x1-x0)*.5;my=(y1-y0)*.5;if(view!=='detail'){target.addScaledVector(right,(x1+x0)*.5);target.addScaledVector(up,(y1+y0)*.5);}
 
 const h= view==='detail'?Math.max(5.8,12.7/a):Math.max(2*my*1.07,2*mx*1.065/a);
 return {h,pos:direction.normalize().multiplyScalar(dist).add(target),target};
 }
 resize(){
 const w=this.stage.clientWidth,h=this.stage.clientHeight;if(!w||!h)return;this.width=w;this.height=h;
 this.renderer.setSize(w,h,false);this.cacheDirty=true;const fit=this.fit();
 if(!this.didFit||!this.customOrbit){this.camera.position.copy(fit.pos);this.orbit.target.copy(fit.target);this.didFit=true;}
 this.setFrustum(fit.h);this.orbit.update();
 }
 setFrustum(h){this.frustum=h;this.camera.aspect=this.width/this.height;const dist=this.camera.position.distanceTo(this.orbit.target);this.camera.fov=2*Math.atan(h/(2*dist))*180/PI;this.camera.updateProjectionMatrix();}
 view(name,snap=false){this.customOrbit=false;this.variant=name;const fit=this.fit();if(snap){this.camera.position.copy(fit.pos);this.orbit.target.copy(fit.target);this.camera.zoom=1;this.setFrustum(fit.h);this.transition=null;}else this.transition={t:0,started:performance.now(),p:this.camera.position.clone(),g:this.orbit.target.clone(),z:this.camera.zoom,h:this.frustum,fit};}
 render(dt){
 if(this.transition){const v=this.transition;v.t=Math.min(1,(performance.now()-v.started)/370);const s=v.t*v.t*(3-2*v.t);this.camera.position.lerpVectors(v.p,v.fit.pos,s);this.orbit.target.lerpVectors(v.g,v.fit.target,s);this.camera.zoom=v.z*(1-s)+s;this.setFrustum(v.h*(1-s)+s*v.fit.h);if(v.t>=1)this.transition=null;}
 this.orbit.update();
 // Keep at most one frame of raster work in flight. In software WebGL a fast
 // pointer sweep must not enqueue a long tail of obsolete camera renders.
 const gl=this.renderer.getContext();
 if(this.fence){const state=gl.clientWaitSync(this.fence,0,0);if(state===gl.TIMEOUT_EXPIRED){return;}gl.deleteSync(this.fence);this.fence=null;}
 if(this.shadowDirty){this.illum.drawShadow();this.shadowDirty=false;}
 const moving=performance.now()-this.moveStamp<155||this.transition;
 const q=moving?.76:1.78;
 if(q!==this.quality){this.quality=q;this.cacheDirty=true;}
 if(this.cacheDirty){
   const sampleScale=Math.min(this.renderer.getPixelRatio()*q,Math.sqrt((moving?740000:2300000)/(this.width*this.height)));this.rt.setSize(Math.floor(this.width*sampleScale),Math.floor(this.height*sampleScale));
   this.camera.updateMatrixWorld();this.cu.vp.value.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse);this.cu.invVP.value.copy(this.cu.vp.value).invert();
   this.renderer.setRenderTarget(this.rt);this.renderer.render(this.scene,this.camera);this.renderer.setRenderTarget(null);this.cacheDirty=false;this.fieldDirty=true;
 }
 if(this.fieldDirty){this.renderer.render(this.imageScene,this.imageCamera);this.fieldDirty=false;this.fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();}
 
 const a=new T.Vector3(0,.53,0).project(this.camera),b=new T.Vector3(1,.53,0).project(this.camera);const scale=Math.hypot((b.x-a.x)*this.width*.5,(b.y-a.y)*this.height*.5);document.getElementById('scale').style.width=scale.toFixed(1)+'px';
 }
}
