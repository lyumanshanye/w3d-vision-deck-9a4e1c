import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {groundCache} from './ground-cache.js';
import {street,failureFX} from './street.js';
import {makeBuildings,blocks,floorY,weakH,brassCenter,deckY} from './buildings.js';
import {specs} from './model.js';
const RAD=Math.PI/180,V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
export async function createScene(stage,select,viewChange){
 const [props,irradiance]=await Promise.all([fetch('./assets/street-props.json').then(r=>r.json()),fetch('./assets/irradiance.bin').then(r=>r.arrayBuffer()).then(b=>new Uint8Array(b))]);
 const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});renderer.setClearColor(0x000000,0);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65));renderer.outputColorSpace=T.SRGBColorSpace;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
 const canvas=renderer.domElement;canvas.className='city-canvas';canvas.setAttribute('aria-label','Interactive 3D city block. Drag to orbit or select a numbered structure to inspect.');canvas.setAttribute('tabindex','0');stage.prepend(canvas);
 const scene=new T.Scene(),city=new T.Group();scene.add(city);
 scene.add(new T.HemisphereLight(0xf1f6ff,0xd6d0b9,1.94));
 const sun=new T.DirectionalLight(0xffecce,2.32);sun.position.set(-28,37,16);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-28.5,right:28.5,top:25.5,bottom:-24.5,near:1,far:100});sun.shadow.normalBias=.026;sun.shadow.bias=-.00014;sun.shadow.radius=2;scene.add(sun);
 const fill=new T.DirectionalLight(0xd7edf7,.49);fill.position.set(17,12,-18);scene.add(fill);
 const pavement=street(city,props);const {buildings,crown}=makeBuildings(city,irradiance),fx=failureFX(city);
 const camera=new T.OrthographicCamera(-26,26,10,-10,.1,220),control=new OrbitControls(camera,canvas);control.enableDamping=true;control.dampingFactor=.11;control.enablePan=false;control.minPolarAngle=.08;control.maxPolarAngle=Math.PI/2-.035;control.minZoom=.62;control.maxZoom=5.7;control.rotateSpeed=.60;control.zoomSpeed=.80;
 const pins=Array.from(document.querySelectorAll('.pin')),hint=document.querySelector('#axis-needle');let WW=1,HH=1,frust=20,view='block',focusIdx=-1,camTween=null,shTime=-100,lastFall=-1;
 const cache=groundCache(renderer,scene,city,pavement,camera);let refreshShadow=true;T.DefaultLoadingManager.onLoad=()=>{cache.dirty();refreshShadow=true;};
 const points=[];for(let x of [-25,25])for(let z of [-6.15,6.15])for(let y of [-1.35,.1])points.push(V(x,y,z));
 for(let b of blocks)for(let x of [-1,1])for(let z of [-1,1])points.push(V(b.x+x*b.w/2,b.top+.27,b.z+z*b.d/2));
 function projection(){camera.left=-frust*WW/HH/2;camera.right=-camera.left;camera.top=frust/2;camera.bottom=-camera.top;camera.updateProjectionMatrix();}
 function targetCam(v,idx){
  let th=(v==='elevation'?0:v==='plan'?0:v==='damper'?16:19)*RAD,ph=(v==='elevation'?3:v==='plan'?82:v==='damper'?7:v==='inspect'?13:16.6)*RAD;
  const dir=V(Math.sin(th)*Math.cos(ph),Math.sin(ph),Math.cos(th)*Math.cos(ph)),right=V(Math.cos(th),0,-Math.sin(th)),up=V().crossVectors(dir,right).normalize();let size,target;
  if(idx<0){
   let xs=points.map(p=>p.dot(right)),ys=points.map(p=>p.dot(up)),l=Math.min(...xs),r=Math.max(...xs),t=Math.max(...ys),b=Math.min(...ys);
   const topPad=WW<650?100:v==='plan'?90:HH<351?17:26,botPad=WW<650?45:HH<351?17:22,sidePad=WW<650?13:36;
   size=Math.max((r-l)*HH/(WW-2*sidePad),(t-b)*HH/(HH-botPad-topPad));target=V().addScaledVector(right,(r+l)/2).addScaledVector(up,(t+b)/2+(topPad-botPad)*size/(2*HH));
  }else{
   let b=blocks[idx];size=v==='damper'?5.7:Math.max(b.top*1.50,6.2);if(WW<690)size*=1.22;
   target=V(b.x, v==='damper'?deckY+.95:b.top*.49,b.z);target.addScaledVector(right,-size*WW/HH*(WW<670?.13:.13));if(WW<650)target.addScaledVector(up,.62);
  }
  return {target,dir,size};
 }
 function setView(v,idx=-1,animate=true){
  if(v==='damper')idx=5;view=v;focusIdx=idx;const next=targetCam(v,idx);
  for(let i=0;i<pins.length;i++)pins[i].classList.toggle('invisible',idx!==-1);
  for(let i=0;i<buildings.length;i++)buildings[i].p.visible=v!=='damper'||i===idx;
  stage.classList.toggle('focus-view',idx>=0);stage.dataset.view=v;fx(0,0);cache.dirty();refreshShadow=true;renderer.shadowMap.needsUpdate=true;
  const currentSize=frust/camera.zoom;camera.zoom=1;frust=currentSize;projection();
  if(!animate){frust=next.size;control.target.copy(next.target);camera.position.copy(next.target).addScaledVector(next.dir,66);projection();control.update();camTween=null;}
  else{camTween={start:performance.now(),old:control.target.clone(),pos:camera.position.clone(),size:currentSize,next};}
  viewChange?.(v,idx);
 }
 function resize(){WW=stage.clientWidth;HH=stage.clientHeight;renderer.setSize(WW,HH,false);setView(view,focusIdx,false);}
 resize();new ResizeObserver(resize).observe(stage);
 control.addEventListener('start',()=>{camTween=null;});
 let startPointer=null;canvas.addEventListener('pointerdown',e=>{startPointer=[e.clientX,e.clientY];canvas.focus({preventScroll:true});});canvas.addEventListener('pointerup',e=>{if(e.button!==0||!startPointer||Math.hypot(e.clientX-startPointer[0],e.clientY-startPointer[1])>4||focusIdx>=0)return;
  let rect=canvas.getBoundingClientRect(),ray=new T.Raycaster();ray.setFromCamera(new T.Vector2(2*(e.clientX-rect.left)/WW-1,1-2*(e.clientY-rect.top)/HH),camera);let hits=ray.intersectObjects([...buildings.flatMap(b=>[b.sol,b.glz]),crown.ball],false);if(hits[0])select(hits[0].object===crown.ball?5:hits[0].object.userData.bid);
 });
 canvas.addEventListener('dblclick',()=>setView('block'));
 const land=document.querySelector(".landscape");let lastTheta=-100,lastPitch=-100;
 const endA=V(),endB=V(),axis=V(0,1,0),p3=V(),diff=V();
 const annotation=document.querySelector('#detail-annotations'),axLine=document.querySelector('#rest-axis'),parts=['#annot-a','#annot-b'].map(sel=>{const g=document.querySelector(sel);return{g,path:g.querySelector('path'),circle:g.querySelector('circle'),rect:g.querySelector('rect'),label:g.querySelector('text')};});
 function screenPt(x,y,z){tempPoint.set(x+city.position.x,y+floorY,z).project(camera);return[(tempPoint.x*.5+.5)*WW,(.5-tempPoint.y*.5)*HH];}
 const tempPoint=V();
 function leader(id,p,title,goalY,width){
  const {g,path,circle,rect,label}=parts[id],Y=Math.min(HH-39,Math.max(63,goalY)),X=Math.max(WW*.77,Math.min(WW-width-18,p[0]+WW*.104));
  if(p[0]<WW*.33||p[0]>WW-20||p[1]<9||p[1]>HH-10){g.style.display='none';return;}
  g.style.display='';const left=Math.min(WW-14-width,X),knee=left-14;
  path.setAttribute('d',`M${p[0].toFixed(1)},${p[1].toFixed(1)} L${knee.toFixed(1)},${Y.toFixed(1)} H${left.toFixed(1)}`);circle.setAttribute('cx',p[0]);circle.setAttribute('cy',p[1]);rect.setAttribute('x',left);rect.setAttribute('y',Y-9);rect.setAttribute('width',width);label.setAttribute('x',left+width/2);label.setAttribute('y',Y+.5);if(label.textContent!==title)label.textContent=title;
 }
 function update(snap,now){
  if(camTween){const tr=camTween,v=Math.min(1,(now-tr.start)/590),k=v*v*(3-2*v);control.target.copy(tr.old).lerp(tr.next.target,k);p3.copy(tr.next.target).addScaledVector(tr.next.dir,66);camera.position.copy(tr.pos).lerp(p3,k);frust=tr.size+(tr.next.size-tr.size)*k;projection();if(v>=1)camTween=null;}
  control.update();camera.updateMatrixWorld();
  let pitch=90-control.getPolarAngle()/RAD,theta=control.getAzimuthalAngle();if(Math.abs(theta-lastTheta)>.001||Math.abs(pitch-lastPitch)>.09){
   land.style.transform='translateY('+(-Math.max(0,pitch-16.6)*1.54)+'%)';land.style.backgroundPosition=(50+Math.sin(theta-.332)*42)+'% center';lastTheta=theta;lastPitch=pitch;
  }city.position.x=1.40*Math.tanh(snap.ground/1.1);
  for(let i=0;i<6;i++){
   const u=buildings[i].u,b=blocks[i],amp=snap.roofs[i]*(i===2?b.h/specs[i].height*11:b.h/specs[i].height*15),q=2.8*Math.tanh(amp/2.8);
   u.uQ.value=q;u.uF.value=i===2?snap.fall:0;u.uDir.value=snap.sign;
   if(i===5){
    const detail=focusIdx===5||camera.zoom>1.7;
    crown.ball.geometry=detail?crown.hiBall:crown.lowBall;crown.ball.material=detail?crown.brassMat:crown.lowBrass;crown.bandMesh.visible=detail;
    crown.carriage.position.x=q;let cx=.97*Math.tanh(snap.travel*.47/.97);crown.mass.position.x=cx;crown.mass.position.y=brassCenter+cx*cx*.11;
    for(let {m,x,z} of crown.cables){endA.set(x*.71,deckY+2.27,z*.42);endB.set(cx+x*.17,crown.mass.position.y+.60,z*.13);diff.copy(endB).sub(endA);m.scale.y=diff.length();m.quaternion.setFromUnitVectors(axis,diff.normalize());m.position.copy(endA).lerp(endB,.5);}
    for(let {sx,pair} of crown.pistons){let A=V(sx*(b.w/2-.22),deckY+.62,.22),E=V(cx+sx*.46,crown.mass.position.y-.31,.22);diff.copy(E).sub(A);const len=diff.length(),br=Math.min(.51,len*.76);diff.normalize();
     for(let k=0;k<2;k++){let m=pair[k];m.quaternion.setFromUnitVectors(axis,diff);m.scale.y=k===0?br:Math.max(.02,len-br);m.position.copy(A).addScaledVector(diff,k===0?br*.5:(len+br)*.5);}
    }

   }
   if(focusIdx<0){
    let px=b.x+q+city.position.x,py=b.top+floorY,pz=b.z;
    if(i===2){let ang=-snap.sign*.133*snap.fall;px-=Math.sin(ang)*(b.top-weakH);py+= (Math.cos(ang)-1)*(b.top-weakH)-1.04*snap.fall;}
    if(i===5&&WW>620){px+=b.w*.59;py=brassCenter+.10;pz+=.4;}
    p3.set(px,py,pz).project(camera);const x=(.5+p3.x*.5)*WW,y=(.5-p3.y*.5)*HH;
    pins[i].style.left=x.toFixed(1)+'px';pins[i].style.top=y.toFixed(1)+'px';pins[i].style.visibility=(x<4||x>WW-4||y<2||y>HH-6)?'hidden':'visible';
   }
  }
  annotation.toggleAttribute('hidden',focusIdx<0||WW<751||!!camTween);
  if(focusIdx>=0&&WW>750&&!camTween){const b=blocks[focusIdx],q=buildings[focusIdx].u.uQ.value;
   if(view==='damper'){
    const center=screenPt(b.x+q+crown.mass.position.x+.39,crown.mass.position.y+.25,b.z+.44),link=screenPt(b.x+q+b.w*.37,deckY+.66,b.z+.22);
    leader(0,center,'SUSPENDED MASS',center[1]-36,109);leader(1,link,'VISCOUS LINK',Math.max(center[1]+24,link[1]+21),94);
    const a=screenPt(b.x+q,deckY+.21,b.z-.55),c=screenPt(b.x+q,deckY+.73,b.z-.55);axLine.setAttribute('d',snap.travel!==0?`M${a}L${c}`:'');
   }else if(focusIdx===2){
    const p=screenPt(b.x+q*.54+1.52,weakH*.43-snap.fall*.45,b.z+1.42);leader(0,p,snap.fall>0?'FAILED GROUND STORY':'OPEN GROUND STORY',p[1]-36,140);parts[1].g.style.display='none';axLine.setAttribute('d','');
   }else{
    const a=screenPt(b.x,b.h,b.z+b.d*.5),p=screenPt(b.x+q,b.h,b.z+b.d*.5),c=screenPt(b.x,0,b.z+b.d*.5);leader(0,p,'ROOF RESPONSE',p[1]-21,99);parts[1].g.style.display='none';axLine.setAttribute('d',`M${c}L${a}`);
   }
  }
  fx(focusIdx<0||focusIdx===2?snap.after:-10,focusIdx<0||focusIdx===2?snap.fall:0);hint.style.transform=`rotate(${(control.getAzimuthalAngle()*180/Math.PI).toFixed(1)}deg)`;
  const refresh=refreshShadow||lastFall<0||(snap.fall===1&&lastFall!==1)||(snap.fall===0&&lastFall!==0);
  lastFall=snap.fall;if(refresh){renderer.shadowMap.needsUpdate=true;refreshShadow=false;}
  cache.render(snap.fall,refresh);
 }
 return {update,setView,renderer,control,get view(){return view;},get focus(){return focusIdx;}};
}
