import * as THREE from 'three';
import {TILT,R,POP,BANK,C,PIV,FZ,REST,UP,FL,trackAt,TRACKLEN} from './mechanics.mjs';
/* A view-dependent 3D cache of this exact cabinet. Its baked studio pass includes
   a registered 24-bit depth buffer. The orbiting camera uses the complete model.
   In play view the moving hardware writes real camera depth; the projected chrome
   ball can pass behind wire, in front of a bat, or down through the return. */
const V=(x,y,z)=>new THREE.Vector3(x,y,z),PI=Math.PI;
export async function createPlay(host){
 const folder='./assets/',loader=new THREE.TextureLoader(),tallQuery=matchMedia('(max-aspect-ratio:1/1)'),sets=new Map();
 function loadSet(tall){let k=tall?'v-':'';if(!sets.has(k))sets.set(k,Promise.all([fetch(folder+k+'projection.json').then(r=>r.json()),...[tall?'vertical-depth.png':'cabinet-depth.png',k+'hardware.webp',k+'hardware-depth.png',k+'steel-ball.webp'].map(n=>loader.loadAsync(folder+n))]).then(arr=>{for(let i of [1,3]){let t=arr[i];t.minFilter=t.magFilter=THREE.NearestFilter;t.generateMipmaps=false;t.colorSpace=THREE.NoColorSpace;}arr[2].colorSpace=THREE.NoColorSpace;arr[2].minFilter=THREE.LinearFilter;arr[2].generateMipmaps=false;arr[4].colorSpace=THREE.SRGBColorSpace;return arr;}));return sets.get(k);}
 let [meta,depth,art,hardwareZ,ballMatcap]=await loadSet(tallQuery.matches);
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
 const canvas=renderer.domElement;canvas.style.cssText='position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:100%;height:100%;pointer-events:none';canvas.setAttribute('aria-label','Live three-dimensional pinball playfield');host.append(canvas);
 const camera=new THREE.PerspectiveCamera(meta.fov,meta.size/(meta.height||meta.size),.1,150);camera.position.fromArray(meta.eye);camera.quaternion.fromArray(meta.q);camera.updateMatrixWorld(true);const scene=new THREE.Scene(),root=new THREE.Group();scene.add(root);root.rotation.x=TILT;root.updateMatrixWorld(true);
 let dims=new THREE.Vector2(),drawW=0,drawH=0,needRender=true;const cacheUniform={value:depth},pixelUniform={value:new THREE.Vector2(1,1)};
 function resize(){let ar=meta.size/(meta.height||meta.size);drawH=Math.round(Math.min(host.clientHeight,host.clientWidth/ar));drawW=Math.round(drawH*ar);if(!drawW||!drawH)return;renderer.setPixelRatio(Math.min(devicePixelRatio,1.5,Math.sqrt(540000/(drawW*drawH))));renderer.setSize(drawW,drawH);renderer.getDrawingBufferSize(dims);pixelUniform.value.set(1/dims.x,1/dims.y);needRender=true;}
 new ResizeObserver(resize).observe(host);resize();
 const decode='float unpackZ(vec3 c){return dot(c,vec3(16711680.,65280.,255.))/16777215.;}';
 const zClip=`uniform sampler2D fixedZ;uniform vec2 texel;${decode}\n`;
 function depthAware(m){m.onBeforeCompile=shader=>{shader.uniforms.fixedZ=cacheUniform;shader.uniforms.texel=pixelUniform;shader.fragmentShader=zClip+shader.fragmentShader.replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(gl_FragCoord.z>unpackZ(texture2D(fixedZ,gl_FragCoord.xy*texel).rgb)+.0000012)discard;');};m.customProgramCacheKey=()=> 'cabinet-depth';return m;}
 let frames=Object.entries(meta.frames);let lastIds={};const pp=new Float32Array(frames.length*12),uvs=new Float32Array(frames.length*8),geo=new THREE.BufferGeometry();
 geo.setAttribute('position',new THREE.BufferAttribute(pp,3).setUsage(THREE.DynamicDrawUsage));geo.setAttribute('uv',new THREE.BufferAttribute(uvs,2).setUsage(THREE.DynamicDrawUsage));const idx=[];for(let i=0;i<frames.length;i++){let a=i*4;idx.push(a,a+1,a+2,a,a+2,a+3);}geo.setIndex(idx);const sm=new THREE.ShaderMaterial({uniforms:{fixedZ:cacheUniform,texel:pixelUniform,tArt:{value:art},tZ:{value:hardwareZ}},vertexShader:'varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:zClip+`uniform sampler2D tArt;uniform sampler2D tZ;varying vec2 at;
 void main(){vec4 c=texture2D(tArt,at);if(c.a<.006)discard;float z=unpackZ(texture2D(tZ,at).rgb);float bed=unpackZ(texture2D(fixedZ,gl_FragCoord.xy*texel).rgb);if(z>.99999)z=bed-.000002;if(z>bed+.000002)discard;gl_FragDepth=clamp(z,0.,1.);gl_FragColor=c;}`,transparent:true,depthWrite:true,depthTest:true,toneMapped:false});
 let parts=new THREE.Mesh(geo,sm);parts.frustumCulled=false;parts.renderOrder=2;scene.add(parts);
 function pose(i,n){let [name,fs]=frames[i];if(n>=0)n=Math.max(0,Math.min(fs.length-1,Math.round(n*(fs.length-1))));if(lastIds[name]===n)return false;lastIds[name]=n;let k=i*12,a=i*8;if(n<0){pp.fill(0,k,k+12);return true;}
  let [x,y,w,h,ax,ay]=fs[n],N=meta.size,H=meta.height||N,aw=meta.atlas[0],ah=meta.atlas[1];let l=x*2/N-1,r=(x+w)*2/N-1,t=1-y*2/H,b=1-(y+h)*2/H;pp.set([l,t,0,l,b,0,r,b,0,r,t,0],k);l=ax/aw;r=(ax+w)/aw;t=1-ay/ah;b=1-(ay+h)/ah;uvs.set([l,t,l,b,r,b,r,t],a);return true;
 }
 let polish=document.createElement('canvas');polish.width=128;polish.height=64;let ct=polish.getContext('2d');ct.fillStyle='#ffffff';ct.fillRect(0,0,128,64);ct.strokeStyle='#d9dfe2';ct.lineWidth=.7;ct.beginPath();ct.moveTo(27,17);ct.quadraticCurveTo(30,21,32,28);ct.stroke();let scuff=new THREE.CanvasTexture(polish);scuff.colorSpace=THREE.SRGBColorSpace;
 let ball=new THREE.Mesh(new THREE.SphereGeometry(R,40,24),depthAware(new THREE.MeshMatcapMaterial({matcap:ballMatcap,map:scuff,toneMapped:false})));root.add(ball);
 let c=document.createElement('canvas');c.width=128;c.height=128;let ct2=c.getContext('2d'),g0=ct2.createRadialGradient(64,64,2,64,64,63);for(let [n,a] of [[0,.95],[.38,.77],[.73,.24],[1,0]])g0.addColorStop(n,'rgba(0,8,13,'+a+')');ct2.fillStyle=g0;ct2.fillRect(0,0,128,128);let tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
 tallQuery.addEventListener('change',async()=>{let chosen=tallQuery.matches;canvas.hidden=true;let next=await loadSet(chosen);if(chosen!==tallQuery.matches)return;[meta,depth,art,hardwareZ,ballMatcap]=next;frames=Object.entries(meta.frames);lastIds={};cacheUniform.value=depth;sm.uniforms.tArt.value=art;sm.uniforms.tZ.value=hardwareZ;ball.material.matcap=ballMatcap;camera.position.fromArray(meta.eye);camera.quaternion.fromArray(meta.q);camera.fov=meta.fov;camera.aspect=meta.size/(meta.height||meta.size);camera.updateProjectionMatrix();camera.updateMatrixWorld(true);resize();canvas.hidden=inspect;needRender=true;});
 const shad=new THREE.Mesh(new THREE.PlaneGeometry(R*3.27,R*3.02),depthAware(new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,opacity:.79})));shad.rotation.x=-PI/2;root.add(shad);shad.renderOrder=1;
 let rings=POP.map(([x,z],i)=>{let o=new THREE.Mesh(new THREE.TorusGeometry(.819,.029,6,52),depthAware(new THREE.MeshBasicMaterial({color:i===1?0xffbc8b:0xa8efd0,transparent:true,depthWrite:false})));o.position.set(x,.039,z);o.rotation.x=-PI/2;o.renderOrder=3;root.add(o);return o;});
 let inspect=false,viewer=null,loadingModel=null,viewHost=document.createElement('div');viewHost.style.cssText='position:absolute;inset:0;';viewHost.hidden=true;host.append(viewHost);let burn=document.getElementById('loading');let trackingY=[0,0],pull=0,ageVec=new THREE.Vector3(),lastState='';
 function setInspect(on){if(inspect===on)return;inspect=on;needRender=true;canvas.hidden=on&&!!viewer;document.getElementById('cabinet-photo').hidden=on&&!!viewer;viewHost.hidden=!on;
  if(on&&!viewer){burn.textContent='FOCUSING INSPECTION LENS';burn.hidden=false;if(!loadingModel)loadingModel=import('./cabinet.mjs').then(m=>m.createCabinet(viewHost)).then(v=>{viewer=v;burn.hidden=true;if(inspect){v.setInspect(true);v.fit();}});}else {burn.hidden=true;viewer?.setInspect(on);if(on)viewer?.fit();}
 }
 function update(g,dt,t){if(inspect){if(viewer){viewer.update(g,dt,t);canvas.hidden=true;document.getElementById('cabinet-photo').hidden=true;}return;}
  let st=g.state,chg=false;for(let i=0;i<frames.length;i++){let [name,fs]=frames[i],n=0;
   if(name.startsWith('bat'))n=(g.angles[+name[3]]-REST)/(UP-REST);
   else if(name.startsWith('drop')){let j=+name[4],to=g.bankHit[j]?1:0;trackingY[j]=to+(trackingY[j]-to)*Math.exp(-dt*(to?28:9));n=trackingY[j]>.993?-1:trackingY[j];}
   else if(name==='plunger'){pull=g.charge+(pull-g.charge)*Math.exp(-dt*29);n=pull;}
   else if(name==='gate')n=g.gate;
   else if(name.startsWith('light'))n=+name[5]<g.mult?0:-1;
   else if(name.startsWith('bumper')){let age=g.clock-g.popHit[+name[6]];n=age>.19?-1:Math.sin(Math.min(1,age/.19)*PI);}
   chg=pose(i,n)||chg;
  }
  if(chg){geo.attributes.position.needsUpdate=true;geo.attributes.uv.needsUpdate=true;}
  let sphereMoved=Math.hypot(g.x-ball.position.x,g.z-ball.position.z,g.h-ball.position.y)>.000003;ball.position.set(g.x,g.h,g.z);ball.visible=st!=='over'&&g.h>-.61;shad.visible=ball.visible&&g.h>0;
  let vv=Math.hypot(g.vx,g.vz);if(vv>.001&&sphereMoved){ageVec.set(g.vz/vv,0,-g.vx/vv);ball.rotateOnWorldAxis(ageVec,vv*dt/R);}
  shad.position.set(g.x+.039+.11*(g.h-R),.019,g.z+.048+.18*(g.h-R));shad.scale.setScalar(1+.62*Math.max(0,g.h-R));shad.material.opacity=.81/(1+1.9*Math.max(0,g.h-R));
  let effects=false;for(let i=0;i<3;i++){let age=g.clock-g.popHit[i],o=rings[i];if(o.visible)effects=true;o.visible=age<.33;if(o.visible){o.scale.setScalar(1+age*2.62);o.material.opacity=.72*(1-age/.33);effects=true;}}
  if(needRender||chg||sphereMoved||effects||st!==lastState){renderer.render(scene,camera);needRender=false;lastState=st;}
 }
 function showAward(type,id,value){if(inspect)return;let p=type==='pop'?POP[id]:type==='target'?BANK[id]:[-.28,-4.55];let q=root.localToWorld(V(p[0],type==='pop'?.96:.86,p[1])).project(camera);let tag=document.createElement('span');tag.className='points-pop';tag.textContent=(type==='ramp'?'CURL  ':'')+'+'+value.toLocaleString('en-US');tag.style.left='calc(50% + '+(q.x*drawW*.5)+'px)';tag.style.top='calc(50% - '+(q.y*drawH*.5)+'px)';host.append(tag);setTimeout(()=>tag.remove(),750);}
 return {update,setInspect,showAward,localToWorld:(x,y,z)=>root.localToWorld(V(x,y,z)),renderer};
}
