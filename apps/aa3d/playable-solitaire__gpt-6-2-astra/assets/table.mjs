import * as THREE from 'three';
export const CW=1.71, CH=2.394, T=.018, BED=.027;
const TAU=2*Math.PI, clamp=THREE.MathUtils.clamp, mix=THREE.MathUtils.lerp;
const artwork=['M0 -1 C-.26 -.61 -.95 -.29 -.95 .22 C-.95 .66 -.42 .82 -.12 .46 Q-.14 .74 -.45 1 L.45 1 Q.14 .74 .12 .46 C.42 .82 .95 .66 .95 .22 C.95 -.29 .26 -.61 0 -1Z','M0 1 C-.22 .65 -1 .15 -1 -.39 C-1 -1.02 -.32 -1.13 0 -.6 C.32 -1.13 1 -1.02 1 -.39 C1 .15 .22 .65 0 1Z','M-.13 .4 C-.52 .91 -1.13 .59 -.98 .1 C-.89 -.22 -.53 -.39 -.25 -.18 C-.87 -.94 -.27 -1.17 .02 -1.04 C.52 -1.03 .77 -.59 .24 -.18 C.82 -.55 1.25 .11 .91 .53 C.66 .86 .32 .73 .13 .4 Q.15 .76 .46 1 L-.46 1 Q-.15 .76 -.13 .4Z','M0 -1 Q.41 -.45 .85 0 Q.39 .48 0 1 Q-.4 .47 -.85 0 Q-.42 -.44 0 -1Z'].map(s=>new Path2D(s));
const linCol=new THREE.Color();
function loop(w,h,r,seg){let a=[];r=Math.min(r,w*.49,h*.49);for(let k=0;k<4;k++)for(let j=0;j<=seg;j++){let th=(k-1+j/seg)*Math.PI/2,nx=Math.cos(th),nz=Math.sin(th);a.push({x:(k<2?1:-1)*(w*.5-r)+r*nx,z:(k===0||k===3?-1:1)*(h*.5-r)+r*nz,nx,nz});}return a;}
// A rounded, bevelled paper solid. Both skins, four laminate rings, one draw call.
function slab(w,h,height,r,b,card=-1,hole=null){
 const pos=[],nrm=[],uv=[],cols=[],idx=[],isCard=card>=0,s=6;
 function vertex(x,y,z,nx,ny,nz,u,v,tile,col){pos.push(x,y,z);nrm.push(nx,ny,nz);
  if(isCard){const tx=tile%8,ty=Math.floor(tile/8);uv.push((tx*368+4.5+u*359)/(368*8),1-(ty*512+4.5+(1-v)*503)/(512*7));}else uv.push(u,v);
  linCol.set(col);cols.push(linCol.r,linCol.g,linCol.b);return pos.length/3-1;
 }
 const inset=Math.min(b,.03),topLoop=loop(w-2*inset,h-2*inset,Math.max(.002,r-inset),s),outer=loop(w,h,r,s),N=outer.length,bh=Math.min(height*.23,inset);
 for(let face=0;face<2;face++){
  let n=face?-1:1,y=n*height*.5,tile=face?52:card;
  if(hole&&!face){const inner=loop(hole[0],hole[1],Math.min(.13,r),s),off=pos.length/3;for(const ring of [topLoop,inner])for(const p of ring)vertex(p.x,y,p.z,0,1,0,.5+p.x/w,.5-p.z/h,tile,0xffffff);for(let i=0;i<N;i++){const a=off+i,d=off+(i+1)%N;idx.push(a,a+N,d,d,a+N,d+N);}}
  else{let ci=vertex(0,y,0,0,n,0,.5,.5,tile,0xffffff);
   topLoop.forEach(p=>vertex(p.x,y,p.z,0,n,0,.5+p.x/w*(isCard?n:1),.5-p.z/h,tile,0xffffff));
   for(let i=0;i<N;i++){let a=ci+1+i,d=ci+1+(i+1)%N;idx.push(ci,...(face?[a,d]:[d,a]));}}

 }
 const rings=[[topLoop,height*.5,.85,.52,0xffffff],[outer,height*.5-bh,0,1,isCard?0xf4e1ba:0xffffff],[outer,-height*.11,0,1,isCard?0xe2cba1:0xffffff],[outer,-height*.5+bh,0,1,isCard?0xb7a17f:0xededed],[topLoop,-height*.5,-.85,.52,isCard?0xfcecc9:0xfdf7ed]];
 let first=pos.length/3;for(let j=0;j<rings.length;j++){
  let [l,y,ny,nn,col]=rings[j];l.forEach((p,i)=>vertex(p.x,y,p.z,p.nx*nn,ny,p.nz*nn,isCard?.5:(i/N)*2,isCard?.5:(.45+y*.25),53,col));
  if(j)for(let i=0;i<N;i++){let a=first+(j-1)*N+i,b0=first+(j-1)*N+(i+1)%N;idx.push(a,b0,a+N,b0,b0+N,a+N);}
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nrm,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));g.setIndex(idx);g.computeBoundingSphere();return g;
}
function path(ctx,points,close=false){ctx.beginPath();ctx.moveTo(...points[0]);for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);if(close)ctx.closePath();}
function rule(ctx,x1,y1,x2,y2){path(ctx,[[x1,y1],[x2,y2]]);ctx.stroke();}
function circle(ctx,x,y,r,fill=false){ctx.beginPath();ctx.arc(x,y,r,0,TAU);fill?ctx.fill():ctx.stroke();}
function spaced(ctx,str,x,y,size,space,color,serif=false){ctx.save();ctx.font=`${serif?'normal':'600'} ${size*100}px ${serif?'Georgia,serif':'Arial,sans-serif'}`;ctx.scale(.01,.01);ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillStyle=color;const widths=Array.from(str,c=>ctx.measureText(c).width);let px=x*100-(widths.reduce((a,b)=>a+b,0)+(str.length-1)*space*100)/2;
 Array.from(str).forEach((c,i)=>{ctx.fillText(c,px,y*100);px+=widths[i]+space*100;});ctx.restore();}
function diamond(ctx,x,y,r){path(ctx,[[x,y-r],[x+r*.67,y],[x,y+r],[x-r*.67,y]],true);ctx.fill();}
function decoSun(ctx,x,y,r){ctx.save();ctx.translate(x,y);ctx.strokeStyle='rgba(219,202,151,.60)';ctx.fillStyle='rgba(219,202,151,.62)';ctx.lineWidth=.011;
 for(let k=0;k<32;k++){let n=k%2===0?1:.84;ctx.rotate(TAU/32);path(ctx,[[0,-r*n],[-r*.032,-r*.53],[r*.026,-r*.53]],true);ctx.fill();}circle(ctx,0,0,r*.46);circle(ctx,0,0,r*.40);ctx.scale(r*.28,r*.28);ctx.fill(artwork[0]);ctx.restore();}
function createCloth(l,img,aniso){
 const {W,D,xs,topZ,tabZ,sx,wx,fxs,fZ,portrait}=l;const c=document.createElement('canvas');const density=Math.min(180,Math.max(74,l.w*1.85/W),2880/W,3200/D);c.width=Math.round(W*density);c.height=Math.round(D*density);const ctx=c.getContext('2d',{alpha:false});ctx.setTransform(c.width/W,0,0,c.height/D,c.width/2,c.height/2);
 for(let z=-D/2;z<D/2;z+=4.17)for(let x=-W/2;x<W/2;x+=4.17)ctx.drawImage(img,x,z,4.175,4.175);
 ctx.save();ctx.scale(W*.62,D*.74);let grd=ctx.createRadialGradient(-.32,-.24,0,-.08,-.13,1.12);grd.addColorStop(0,'rgba(106,168,136,.25)');grd.addColorStop(.5,'rgba(24,72,58,.04)');grd.addColorStop(1,'rgba(5,33,28,.52)');ctx.fillStyle=grd;ctx.fillRect(-1,-1,2,2);ctx.restore();
 // The fine double-gilt rule inclines into four engraved fan corners.
 for(const [a,corner,weight,alpha] of [[.18,.36,.018,.70],[.246,.36,.010,.53]]){let x=W/2-a,y=D/2-a;ctx.strokeStyle=`rgba(194,181,125,${alpha})`;ctx.lineWidth=weight;path(ctx,[[-x+corner,-y],[x-corner,-y],[x,-y+corner],[x,y-corner],[x-corner,y],[-x+corner,y],[-x,y-corner],[-x,-y+corner]],true);ctx.stroke();}
 for(let sx of [-1,1])for(let sz of [-1,1]){ctx.save();ctx.translate(sx*(W/2-.225),sz*(D/2-.225));ctx.scale(-sx,-sz);ctx.strokeStyle='rgba(211,194,139,.60)';ctx.lineWidth=.012;
  for(let r of [.45,.51,.64]){ctx.beginPath();ctx.arc(0,0,r,.08,Math.PI/2-.08);ctx.stroke();}for(let i=1;i<8;i++){const a=i/8*Math.PI/2;rule(ctx,Math.cos(a)*.52,Math.sin(a)*.52,Math.cos(a)*.64,Math.sin(a)*.64);}ctx.restore();}
 // Discrete brass sights along each cushion, like a real card-room table.
 for(let d of [-1,1]){ctx.fillStyle='rgba(216,196,141,.65)';for(let i of [-1,0,1])diamond(ctx,d*(W/2-.216),D*i*.23,.045);}
 const labelInk='rgba(248,236,205,.91)',labelY=topZ-CH*.5-.44,fLabel=fZ-CH*.5-(portrait?.36:.44);
 spaced(ctx,'STOCK',sx,labelY,portrait?.222:.166,.036,labelInk);spaced(ctx,'WASTE',wx,labelY,portrait?.222:.166,.036,labelInk);
 let fx=(fxs[0]+fxs[3])/2;spaced(ctx,'FOUNDATIONS',fx,fLabel,portrait?.215:.162,.04,labelInk);ctx.strokeStyle='rgba(200,191,151,.57)';ctx.lineWidth=.012;
 for(let sign of [-1,1]){let ex=sign<0?fxs[0]-CW*.47:fxs[3]+CW*.47;rule(ctx,fx+sign*1.04,fLabel,ex,fLabel);ctx.fillStyle='rgba(213,198,149,.73)';diamond(ctx,ex,fLabel,.034);}
 function slot(x,z,type,id){const ww=CW+.048,hh=CH+.044,ox=x-ww/2,oz=z-hh/2;ctx.save();ctx.fillStyle='rgba(9,35,30,.14)';ctx.strokeStyle=type==='t'?'rgba(194,196,148,.30)':'rgba(211,205,159,.62)';ctx.lineWidth=.015;ctx.beginPath();ctx.roundRect(ox,oz,ww,hh,.095);ctx.fill();ctx.stroke();
  if(type==='f'){ctx.lineWidth=.008;ctx.strokeStyle='rgba(199,196,149,.42)';ctx.beginPath();ctx.roundRect(ox+.052,oz+.052,ww-.104,hh-.104,.064);ctx.stroke();
   ctx.save();ctx.translate(x,z-.085);ctx.scale(.28,.28);ctx.lineWidth=.05;ctx.strokeStyle='rgba(211,203,159,.76)';ctx.fillStyle='rgba(152,168,125,.21)';ctx.fill(artwork[id]);ctx.stroke(artwork[id]);ctx.restore();spaced(ctx,['SPADES','HEARTS','CLUBS','DIAMONDS'][id],x,z+.44,.109,.027,'rgba(225,215,172,.72)');
   for(let k=0;k<2;k++){ctx.save();ctx.translate(x,z);ctx.rotate(k*Math.PI);spaced(ctx,'A',-CW/2+.18,-CH/2+.23,.255,0,'rgba(219,211,169,.64)',true);ctx.restore();}
  }else if(type==='t'){spaced(ctx,'K',x,z,.43,0,'rgba(210,205,158,.28)',true);}
  else if(type==='w'){ctx.strokeStyle='rgba(221,215,176,.28)';ctx.lineWidth=.012;ctx.beginPath();ctx.roundRect(x-.14,z-.2,.28,.4,.025);ctx.stroke();ctx.save();ctx.translate(x,z);ctx.rotate(-.19);ctx.beginPath();ctx.roundRect(-.18,-.195,.28,.4,.025);ctx.stroke();ctx.restore();}
  else{ctx.lineWidth=.048;ctx.strokeStyle='rgba(223,214,174,.7)';ctx.beginPath();ctx.arc(x,z-.035,.203,-1.1,4.2);ctx.stroke();path(ctx,[[x-.16,z-.195],[x-.058,z-.223],[x-.070,z-.124]]);ctx.stroke();spaced(ctx,'RECYCLE',x,z+.38,.12,.024,labelInk);}
  ctx.restore();}
 slot(sx,topZ,'s');slot(wx,topZ,'w');for(let i=0;i<4;i++)slot(fxs[i],fZ,'f',i);
 let sealX=portrait?W*.236:xs[2];decoSun(ctx,sealX,topZ-.09,portrait?.66:.45);spaced(ctx,'DRAW ONE',sealX,topZ+(portrait?.84:.58),portrait?.18:.13,.034,'rgba(238,223,176,.79)');
 // Roman numerals and broken rules divide the tableau from the reserve.
 const ly=tabZ-CH/2-.246;ctx.strokeStyle='rgba(208,205,159,.29)';ctx.lineWidth=.010;
 for(let i=0;i<7;i++){const x=xs[i];spaced(ctx,['I','II','III','IV','V','VI','VII'][i],x,ly,.174,.025,'rgba(224,214,178,.73)',true);rule(ctx,x-CW/2+.02,ly,x-.24,ly);rule(ctx,x+.24,ly,x+CW/2-.02,ly);slot(x,tabZ,'t');}
 // Small maker's signature, printed into the baize, not a screen-space overlay.
 const sy=D/2-.72;ctx.save();ctx.translate(0,sy);ctx.scale(.01,.01);ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='italic 34px Georgia,serif';ctx.fillStyle='rgba(220,207,156,.70)';ctx.fillText('The Helios Deck',0,0);ctx.restore();spaced(ctx,'SOLSTICE  /  FIRST EDITION',0,sy+.265,.09,.039,'rgba(219,207,165,.70)');ctx.strokeStyle='rgba(217,202,150,.57)';ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=.012;for(let sign of [-1,1]){rule(ctx,sign*1.23,sy,sign*1.93,sy);diamond(ctx,sign*2.0,sy,.05);}
 const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=aniso;return tex;
}
function plateMap(){const c=document.createElement('canvas');c.width=560;c.height=96;const g=c.getContext('2d');let grad=g.createLinearGradient(0,0,520,160);grad.addColorStop(0,'#ab8552');grad.addColorStop(.35,'#e1c58b');grad.addColorStop(.65,'#cfaf77');grad.addColorStop(1,'#bc9c61');g.fillStyle=grad;g.fillRect(0,0,560,96);
 for(let y=0;y<96;y++){g.strokeStyle=`rgba(255,246,197,${(.05+.037*Math.sin(y*1.87)).toFixed(3)})`;g.beginPath();g.moveTo(0,y);g.lineTo(560,y);g.stroke();}g.lineWidth=2;g.strokeStyle='#9c804e';g.beginPath();g.roundRect(6,6,548,84,13);g.stroke();g.textAlign='center';g.textBaseline='middle';g.font='600 38px Georgia,serif';g.fillStyle='#f1d7a3';g.fillText('S C C    /    N°  01',282,52);g.fillStyle='#51472f';g.fillText('S C C    /    N°  01',282,49);
 for(const x of [29,531]){g.fillStyle='#8c784e';circle(g,x,48,6,true);g.strokeStyle='#d8ba83';rule(g,x-3,51,x+3,45);}const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=2;return t;}
function haloMap(){const c=document.createElement('canvas');c.width=256;c.height=364;const g=c.getContext('2d');g.lineWidth=4;g.strokeStyle='#fff4c3';g.shadowBlur=8;g.shadowColor='#e3bf5d';g.beginPath();g.roundRect(7,8,242,348,13);g.stroke();const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;}
function shadowMap(){const c=document.createElement('canvas');c.width=180;c.height=240;const g=c.getContext('2d');g.filter='blur(4px)';g.fillStyle='#0d211a';g.beginPath();g.roundRect(13,14,154,212,9);g.fill();const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;return tex;}
const imageFile=url=>new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=url;});
export class Table {
 constructor(canvas){this.canvas=canvas;this.region=canvas.parentElement;this.bgCanvas=document.createElement('canvas');this.bgCanvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:-1';this.bgCanvas.setAttribute('aria-hidden','true');this.region.prepend(this.bgCanvas);this.bgValid=false;this.layered=false;this.scene=new THREE.Scene();this.baseColor=new THREE.Color('#25352b');this.scene.background=this.baseColor;this.camera=new THREE.PerspectiveCamera(18.4,1,.12,130);
  this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.baseDpr=Math.min(devicePixelRatio,1.65);this.renderer.setPixelRatio(this.baseDpr);{const gl=this.renderer.getContext(),di=gl.getExtension('WEBGL_debug_renderer_info');this.soft=!!di&&/swiftshader|llvmpipe|software rasterizer/i.test(gl.getParameter(di.UNMASKED_RENDERER_WEBGL));}this.renderer.shadowMap.enabled=false;this.renderer.shadowMap.type=THREE.PCFShadowMap;this.renderer.shadowMap.autoUpdate=false;
  this.ray=new THREE.Raycaster();this.ndc=new THREE.Vector2();this.groundPlane=new THREE.Plane(new THREE.Vector3(0,1,0),0);this.rayPt=new THREE.Vector3();this.dirty=true;this.inspect=false;this.phi=.46;this.theta=0;this.goalPhi=.46;this.goalTheta=0;this.zoom=1;this.zoomGoal=1;this.focusZ=.18;this.panX=this.panZ=this.goalX=this.goalZ=0;this.dist=30;this.cameraReady=false;this.aniso=Math.min(2,this.renderer.capabilities.getMaxAnisotropy());
  this.scene.add(new THREE.HemisphereLight(0xfffaf0,0x758c7d,1.35));this.scene.add(new THREE.AmbientLight(0xffffff,.33));
  const sun=new THREE.DirectionalLight(0xfff3dd,1.85);sun.position.set(-6,11,-6.4);sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);sun.shadow.bias=-.00010;sun.shadow.normalBias=.007;sun.shadow.radius=2.4;sun.shadow.camera.near=.7;sun.shadow.camera.far=37;this.scene.add(sun);this.sun=sun;
  this.woodwork=new THREE.Group();this.scene.add(this.woodwork);this.meshes=[];this.motions=Array(52).fill(null);this.targets=[];this.carry=null;this.dragging=false;this.moving=0;this.winStart=0;this.ready=false;this.indicators=[];this.activeIds=[];this._mx=new THREE.Object3D();this.matTex=null;
 }
 async load(){const loader=new THREE.TextureLoader();const [deck,wood,nap]=await Promise.all([loader.loadAsync('./assets/helios-play.webp'),loader.loadAsync('./assets/walnut.webp'),imageFile('./assets/baize.jpg')]);this.nap=nap;
  deck.colorSpace=THREE.NoColorSpace;deck.anisotropy=this.aniso;wood.colorSpace=THREE.SRGBColorSpace;wood.wrapS=wood.wrapT=THREE.RepeatWrapping;wood.repeat.set(2.2,1.15);wood.anisotropy=this.aniso;
  // Lithographic inks are sampled in display space. Diffuse paper lighting is
  // interpolated over each bevel; all visible card skins share a single GPU batch.
  this.paper=new THREE.ShaderMaterial({vertexColors:true,uniforms:{sheet:{value:deck}},vertexShader:`
    attribute vec2 printedTile; attribute float frontSkin;
    varying vec2 paperUV; varying vec3 paperLight;
    void main(){
      mat4 transform=modelMatrix*instanceMatrix;
      vec3 n=normalize(mat3(transform)*normal);
      float key=max(0.,dot(n,normalize(vec3(-6.,11.,-6.4))));
      float light=sqrt((.53+.135*(1.+n.y)+.48*key)/1.19);
      paperLight=sqrt(color)*vec3(1.,.985,.953)*light;
      paperUV=uv+frontSkin*printedTile;
      gl_Position=projectionMatrix*viewMatrix*transform*vec4(position,1.);
    }`, fragmentShader:`uniform sampler2D sheet; varying vec2 paperUV; varying vec3 paperLight;
    void main(){gl_FragColor=vec4(texture2D(sheet,paperUV).rgb*paperLight,1.);}`});this.woodMat=new THREE.MeshPhongMaterial({map:wood,color:0xe8ceba,specular:0x443225,shininess:46,vertexColors:true});this.foilMat=new THREE.MeshPhongMaterial({color:0xbda474,specular:0x87734a,shininess:68});this.trimMat=new THREE.MeshLambertMaterial({color:0x47392c});this.clothMat=new THREE.MeshLambertMaterial({});
  const floorMap=wood.clone();floorMap.repeat.set(18,18);const floor=new THREE.Mesh(new THREE.PlaneGeometry(180,180),new THREE.MeshLambertMaterial({map:floorMap,color:0x967e64}));floor.rotation.x=-Math.PI/2;floor.position.y=-.49;floor.receiveShadow=true;floor.renderOrder=8;this.floor=floor;this.scene.add(floor);
  const cardG=slab(CW,CH,T,.087,.0065,0),cu=cardG.attributes.uv;cardG.setAttribute('frontSkin',new THREE.Float32BufferAttribute(Array.from({length:cu.count},(_,i)=>cu.getY(i)>6/7?1:0),1));this.tiles=new THREE.InstancedBufferAttribute(new Float32Array(52*2),2);this.tiles.setUsage(THREE.DynamicDrawUsage);cardG.setAttribute('printedTile',this.tiles);
  this.batch=new THREE.InstancedMesh(cardG,this.paper,52);this.batch.count=0;this.batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.batch.frustumCulled=false;this.batch.renderOrder=-15;this.scene.add(this.batch);this.ray.layers.set(1);
  for(let i=0;i<52;i++){const m=new THREE.Mesh(cardG,this.paper);m.rotation.order='YXZ';m.userData.id=i;m.layers.set(1);this.scene.add(m);this.meshes.push(m);}
  // A mip-filtered cut edge represents the compressed, fully covered portion of each pile.
  // Cards are restored to individual solids before drawing, recycling or celebrating.
  const ec=document.createElement('canvas');ec.width=128;ec.height=16*52;const eg=ec.getContext('2d');for(let j=0;j<ec.height;j++){let k=j>>4,within=j%16;let shade=1-.18*Math.exp(-((within-1)**2)/3)-.028*Math.cos(k*.76)-.062*(k%5===1)-.018*Math.sin(k*1.67);eg.fillStyle=`rgb(${248*shade} ${235*shade} ${208*shade})`;eg.fillRect(0,j,128,1);}
  const blockG=slab(CW-.005,CH-.005,1,.085,.004);const uv=blockG.attributes.uv,ps=blockG.attributes.position;for(let v=0;v<uv.count;v++)uv.setY(v,ps.getY(v)+.5);
  this.blocks=[];for(let j=0;j<6;j++){let et=new THREE.CanvasTexture(ec);et.colorSpace=THREE.SRGBColorSpace;et.wrapT=THREE.RepeatWrapping;const b=new THREE.Mesh(blockG,new THREE.MeshLambertMaterial({map:et}));b.visible=false;b.renderOrder=-13;this.scene.add(b);this.blocks.push(b);}
  let plane=new THREE.PlaneGeometry(CW+.13,CH+.13);plane.rotateX(-Math.PI/2);const ht=haloMap();for(let i=0;i<16;i++){const m=new THREE.Mesh(plane,new THREE.MeshBasicMaterial({map:ht,color:0xffdc90,transparent:true,opacity:.95,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));m.visible=false;m.renderOrder=4;this.scene.add(m);this.indicators.push(m);}
  const sg=new THREE.PlaneGeometry(CW*1.18,CH*1.15);sg.rotateX(-Math.PI/2);this.shadowInk=new THREE.MeshBasicMaterial({map:shadowMap(),transparent:true,opacity:.39,depthWrite:false});this.contact=new THREE.InstancedMesh(sg,this.shadowInk,112);this.contact.frustumCulled=false;this.contact.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.contact.renderOrder=1;this.scene.add(this.contact);this.ready=true;
 }
 dimensions(g){const w=this.region.clientWidth,h=Math.max(this.region.clientHeight,1),aspect=w/h,phi=aspect<1.15?.24:.46,cos=Math.cos(phi);
  const portrait=w<650&&aspect<1.14;let need=0;if(g)for(const p of g.tabs){let offsets=p.slice(0,-1).reduce((s,c)=>s+(g.up[c]?.333:.094),0);need=Math.max(need,offsets);}
  const minD=Math.max(7.85,Math.ceil(((portrait?1.57:1.02)+(portrait?3:2)*CH+(portrait?2.15:.68)+need+.35)*4)/4);
  let D=clamp(((portrait?13.38:15.45)/aspect)/cos-.58,minD,portrait?Math.max(13,Math.min(24,13.38/aspect/cos-.58)):Math.max(minD,12.65));
  for(let k=0;k<12;k++){let space=portrait?Math.max(0,D-11.90):0;
   const head=portrait?1.15+space*.19:.993+clamp((D-8.5)*.10,0,.57),aisle=portrait?1.07+space*.18:.63+clamp((D-8.35)*.16,0,.70);
   const want=head+CH*(portrait?3:2)+aisle*(portrait?2:1)+(portrait?.1:0)+need+.38;if(want<=D+.001)break;D=Math.ceil(want*4)/4;}
  let W=portrait?13.20:clamp((D+.58)*cos*aspect-.52,15.1,21.8);const pitch=portrait?1.85:clamp((W-1.65-CW)/6,1.92,2.32);
  const xs=Array.from({length:7},(_,i)=>(i-3)*pitch);const space=portrait?Math.max(0,D-11.90):0;
  const inset=portrait?1.15+space*.19:.993+clamp((D-8.5)*.10,0,.57),gap=portrait?1.07+space*.18:.63+clamp((D-8.35)*.16,0,.70);
  const topZ=-D/2+inset+CH/2,fZ=portrait?topZ+CH+gap:topZ,tabZ=fZ+CH+(portrait?gap+.1:gap);
  const fxs=portrait?[-3,-1,1,3].map(v=>v*1.39):xs.slice(3),sx=portrait?-W*.336:xs[0],wx=portrait?-W*.107:xs[1];
  return {W,D,xs,topZ,tabZ,w,h,aspect,phi,inset,gap,portrait,sx,wx,fxs,fZ};}
 size(g){if(!this.ready)return;const l=this.dimensions(g),prev=this.layout;this.layout=l;this.bgValid=false;this.renderer.setSize(l.w,l.h,false);this.camera.aspect=l.aspect;this.camera.updateProjectionMatrix();
  if(!prev||Math.abs(l.W-prev.W)>.012||Math.abs(l.D-prev.D)>.012){this.buildBoard(l);}this.refreshFit();this.moveCamera(1,true);this.dirty=true;
 }
 refreshFit(){const l=this.layout;if(!l)return;const tan=Math.tan(this.camera.fov*Math.PI/360);this.fit=Math.max((l.W+.65)/l.aspect,(l.D+.76)*Math.cos(l.phi))/(2*tan);this.camera.far=Math.max(130,this.fit*2.5+30);this.camera.updateProjectionMatrix();this.focusZ=clamp((l.D*.5)**2*Math.sin(l.phi)/this.fit,0,1.2);if(!this.inspect)this.goalPhi=l.phi;}
 buildBoard(l){const {W,D}=l;for(const child of [...this.woodwork.children]){child.geometry.dispose();this.woodwork.remove(child);}if(this.matTex)this.matTex.dispose();this.matTex=createCloth(l,this.nap,this.aniso);this.clothMat.map=this.matTex;this.clothMat.needsUpdate=true;
  const add=(geom,mat,y)=>{const m=new THREE.Mesh(geom,mat);m.position.y=y;m.receiveShadow=true;this.woodwork.add(m);return m;};
  const groundShadow=add(new THREE.PlaneGeometry((W+.83)*1.18,(D+.83)*1.16),this.shadowInk,-.482);groundShadow.rotation.x=-Math.PI/2;groundShadow.position.x=.12;groundShadow.position.z=.21;
  let base=add(slab(W+.8,D+.8,.29,.32,.07,-1,[W-.05,D-.05]),this.woodMat,-.32);base.castShadow=true;add(slab(W+.81,D+.81,.045,.31,.017,-1,[W-.05,D-.05]),this.trimMat,-.215);let rail=add(slab(W+.83,D+.83,.19,.30,.052,-1,[W-.05,D-.05]),this.woodMat,-.128);rail.castShadow=true;
  add(slab(W+.118,D+.118,.048,.172,.012,-1,[W-.05,D-.05]),this.trimMat,-.025);add(slab(W+.075,D+.075,.026,.154,.009,-1,[W-.05,D-.05]),this.foilMat,-.019);add(slab(W,D,.033,.133,.012),this.clothMat,-.015);
  if(!this.plateMat)this.plateMat=new THREE.MeshPhongMaterial({map:plateMap(),specular:0x4f412d,shininess:52});const plate=add(slab(1.46,.247,.022,.043,.009),this.plateMat,-.022);plate.position.x=W*.285;plate.position.z=D*.5+.219;
  // Slotted brass pins in the walnut surround and fine corner mitres.
  const lines=[];for(const sx of [-1,1])for(const sz of [-1,1]){let x=sx*(W/2+.219),z=sz*(D/2+.214);const bh=add(new THREE.CylinderGeometry(.057,.061,.019,16),this.foilMat,-.026);bh.position.x=x;bh.position.z=z;
   let dx=.031,dz=.015*sx*sz;lines.push(x-dx,-.014,z-dz,x+dx,-.014,z+dz,sx*(W/2+.089),-.031,sz*(D/2+.089),sx*(W/2+.333),-.031,sz*(D/2+.333));}
  const ln=new THREE.BufferGeometry();ln.setAttribute('position',new THREE.Float32BufferAttribute(lines,3));if(!this.mitreMat)this.mitreMat=new THREE.LineBasicMaterial({color:0x70543a});this.woodwork.add(new THREE.LineSegments(ln,this.mitreMat));
  let s=this.sun.shadow.camera;const span=Math.max(W*.53,D*.55);s.left=-span;s.right=span;s.top=span*.88;s.bottom=-span*.88;s.updateProjectionMatrix();this.renderer.shadowMap.needsUpdate=true;
 }
 poses(g,selected=[]){const l=this.layout,t=Array(52),sel=new Set(selected);const {xs,topZ,tabZ,D,sx,wx,fxs,fZ}=l;const wob=(id)=>Math.sin((id+17)*19.27+g.seed)*.004;const p=(c,x,y,z,yaw=0)=>{t[c]={x,y:y+BED+(sel.has(c)?.093:0),z,flip:g.up[c]?0:Math.PI,yaw:yaw+wob(c)*.38,tilt:0};};
  g.stock.forEach((c,j)=>p(c,sx+wob(c),T/2+j*(T+.0017),topZ-j*.0005,wob(c)));
  g.waste.forEach((c,j)=>{let f=clamp(3-g.waste.length+j,0,2)*.044;p(c,wx+f,T/2+j*(T+.0012),topZ-wob(c),wob(c)*1.7);});
  g.founds.forEach((a,i)=>a.forEach((c,j)=>p(c,fxs[i]+wob(c),T/2+j*(T+.0018),fZ,wob(c))));
  g.tabs.forEach((a,i)=>{let increments=a.slice(0,-1).map(c=>g.up[c]?.419:.157);let total=increments.reduce((s,v)=>s+v,0);const avail=D*.5-.32-CH*.5-tabZ;
   if(total>avail){let mins=a.slice(0,-1).map(c=>g.up[c]?.333:.094);let m=mins.reduce((s,v)=>s+v,0);const k=clamp((avail-m)/(total-m||1),0,1);increments=increments.map((v,j)=>mix(mins[j],v,k));}
   let z=tabZ;for(let j=0;j<a.length;j++){let c=a[j];p(c,xs[i]+wob(c)*.7,T*.5+j*(T+.003),z,wob(c));z+=increments[j]||0;}
  });return t;}
 poseOf(id){const m=this.meshes[id],p=m.position;return {x:p.x,y:p.y,z:p.z,flip:m.rotation.z,yaw:m.rotation.y,tilt:m.rotation.x};}
 snap(id,p){this.meshes[id].position.set(p.x,p.y,p.z);this.meshes[id].rotation.set(p.tilt||0,p.yaw||0,p.flip||0,'YXZ');}
 shift(id,to,dur=.40,delay=0,arc=.27,swish=0){let p=this.poseOf(id);if(Math.abs(p.x-to.x)+Math.abs(p.y-to.y)+Math.abs(p.z-to.z)+Math.abs(p.flip-to.flip)+Math.abs(p.yaw-to.yaw)<.002){this.snap(id,to);this.motions[id]=null;return;}this.motions[id]={p,to,start:performance.now()/1000+delay,dur,arc,swish};this.dirty=true;}
 sync(g,{selected=[],reveal=null,fast=false,init=false,ordered=null}={}){if(!this.ready)return;this.g=g;let l=this.dimensions(g);if(Math.abs(this.layout.D-l.D)>.02||Math.abs(this.layout.W-l.W)>.02)this.size(g);let n=this.poses(g,selected);this.targets=n;this.carry=null;this.dragging=false;this.winStart=0;
  if(init){let all=g.stock.slice();let order=[];for(let row=0;row<7;row++)for(let i=row;i<7;i++)order.push(g.tabs[i][row]);all.push(...order.slice().reverse());const now=performance.now()/1000;for(let j=0;j<52;j++){let c=all[j];this.motions[c]=null;let p={x:this.layout.sx,y:BED+T*.5+j*(T+.0017),z:this.layout.topZ-j*.0005,flip:Math.PI,yaw:0,tilt:0};this.snap(c,p);}
   g.stock.forEach(c=>this.snap(c,n[c]));order.forEach((c,i)=>this.shift(c,n[c],.49+i*.002,.035+i*.034,.58,.11*(i%2?1:-1)));this.dealUntil=now+1.58;
  }else{
   this.dealUntil=0;const rr=new Set(reveal||[]);for(let c=0;c<52;c++){const m=this.meshes[c],to=n[c],d=Math.hypot(m.position.x-to.x,m.position.z-to.z),flip=Math.abs(m.rotation.z-to.flip)>.09;const dur=fast?.22:clamp(.27+.05*d+(flip?.07:0),.27,.63);const arc=d>.29?(fast?.18:Math.min(.67,.20+d*.067)):0;let delay=0;if(ordered){const k=ordered.indexOf(c);if(k>=0)delay=k*.018;}if(rr.has(c))delay+=.16;this.shift(c,to,dur,delay,arc,d>.4?.055:0);}
  }
  this.refreshContacts();this.dirty=true;
 }
 refreshContacts(){const g=this.g;if(!g)return;this.activeIds=[...g.tabs.flat(),...[g.stock,g.waste,...g.founds].filter(a=>a.length).map(a=>a.at(-1))];}
 startDrag(ids,world){this.carry={ids:ids.slice(),poses:ids.map(c=>this.poseOf(c)),start:{x:world.x,z:world.z},dx:0,dz:0};ids.forEach(c=>this.motions[c]=null);this.dragging=true;this.dirty=true;}
 updateDrag(world){if(this.carry){this.carry.dx=world.x-this.carry.start.x;this.carry.dz=world.z-this.carry.start.z;this.dirty=true;}}
 stopDrag(){this.carry=null;this.dragging=false;}
 setHighlights(items){this.highlights=items.slice(0,16);this.dirty=true;}
 drawHighlights(){let i=0;const t=this.targets;for(const o of this.highlights||[]){if(i>=this.indicators.length)break;const m=this.indicators[i++];let p=o.id!=null?(t[o.id]||this.poseOf(o.id)):this.pilePoint(o.type,o.i,true);let lift=.014;
   m.position.set(p.x,p.y+T*.5+lift,p.z);m.rotation.y=p.yaw||0;m.material.color.set(o.primary?0xffd577:0xddebb8);m.material.opacity=o.primary?.99:.81;m.visible=true;
  }for(;i<this.indicators.length;i++)this.indicators[i].visible=false;
 }
 pilePoint(type,i,top=false){const l=this.layout,g=this.g;let x=type==='s'?l.sx:type==='w'?l.wx:type==='t'?l.xs[i]:l.fxs[i],z=type==='t'?l.tabZ:type==='f'?l.fZ:l.topZ;let pile=type==='t'?g.tabs[i]:type==='f'?g.founds[i]:type==='s'?g.stock:g.waste;if(top&&pile?.length)return this.targets[pile.at(-1)]||{x,y:BED,z};return {x,y:.009,z};}
 setRay(clientX,clientY){const r=this.canvas.getBoundingClientRect();this.ndc.set((clientX-r.left)/r.width*2-1,-(clientY-r.top)/r.height*2+1);this.ray.setFromCamera(this.ndc,this.camera);}
 ground(clientX,clientY,y=0){this.setRay(clientX,clientY);this.groundPlane.constant=-y;return this.ray.ray.intersectPlane(this.groundPlane,this.rayPt)||this.rayPt;}
 pick(clientX,clientY,exclude=[]){this.setRay(clientX,clientY);const hits=this.ray.intersectObjects(this.meshes.filter(m=>m.visible),false);for(const h of hits)if(!exclude.includes(h.object.userData.id))return h.object.userData.id;return -1;}
 slotAt(x,z,padding=.1){let l=this.layout;if(Math.abs(l.topZ-z)<=CH/2+padding){if(Math.abs(l.sx-x)<=CW*.5+padding)return {type:'s',i:0};if(Math.abs(l.wx-x)<=CW*.5+padding)return {type:'w',i:0};}
  if(Math.abs(l.fZ-z)<=CH/2+padding){let i=l.fxs.findIndex(xx=>Math.abs(xx-x)<=CW*.5+padding);if(i>=0)return {type:'f',i};}
  let i=l.xs.reduce((best,xx,j)=>Math.abs(xx-x)<Math.abs(l.xs[best]-x)?j:best,0);if(Math.abs(l.xs[i]-x)>CW/2+padding)return null;
  let end=this.pilePoint('t',i,true).z+CH/2+padding;if(z>=l.tabZ-CH/2-padding&&z<=end)return {type:'t',i};return null;}
 inspectMode(on){if(on)this.detailDeck();this.bgValid=false;this.inspect=on;this.goalTheta=on?-.245:0;this.goalPhi=on?.905:this.layout.phi;this.zoomGoal=1;this.goalX=this.goalZ=0;
  if(on){const l=this.layout,ct=Math.cos(this.goalTheta),st=Math.sin(this.goalTheta),cp=Math.cos(this.goalPhi),sp=Math.sin(this.goalPhi),tf=Math.tan(this.camera.fov*Math.PI/360);let d=0;
   for(const x of [-(l.W+.9)/2,(l.W+.9)/2])for(const z0 of [-(l.D+.9)/2,(l.D+.9)/2])for(const y of [-.48,.05]){const z=z0-this.focusZ,along=x*st+z*ct,right=x*ct-z*st,up=(y-.025)*sp-along*cp,depth=along*sp+(y-.025)*cp;d=Math.max(d,depth+Math.max(Math.abs(right)/(l.aspect*tf),Math.abs(up)/tf));}
   this.inspectHome=d*1.04/this.fit;this.zoomGoal=this.inspectHome;}
  this.dirty=true;}
 inspectCard(id){if(!this.inspect||!this.meshes[id])return;let p=this.meshes[id].position;this.goalX=p.x;this.goalZ=p.z-this.focusZ;this.goalPhi=.56;
  const height=Math.min(this.layout.h*.72,this.layout.w*.98),dist=CH*Math.cos(this.goalPhi)*this.layout.h/(2*Math.tan(this.camera.fov*Math.PI/360)*height);
  this.zoomGoal=clamp(dist/this.fit,.16,.69);this.dirty=true;}
 orbit(dx,dy){this.goalTheta-=dx*.006;this.goalPhi=clamp(this.goalPhi-dy*.006,.09,1.31);this.dirty=true;}
 magnify(a){this.zoomGoal=clamp(this.zoomGoal*a,.16,Math.max(1.70,this.inspectHome||1));this.dirty=true;}
 moveCamera(dt,immediate=false){if(!this.layout)return false;const k=immediate?1:1-Math.exp(-dt*10),d=this.fit*this.zoomGoal;const changed=Math.abs(this.goalTheta-this.theta)+Math.abs(this.goalPhi-this.phi)+Math.abs(d-this.dist)+Math.abs(this.goalX-this.panX)+Math.abs(this.goalZ-this.panZ)>.0007;
  if(changed||immediate){this.theta=mix(this.theta,this.goalTheta,k);this.phi=mix(this.phi,this.goalPhi,k);this.dist=mix(this.dist,d,k);this.panX=mix(this.panX,this.goalX,k);this.panZ=mix(this.panZ,this.goalZ,k);const ds=this.dist*Math.sin(this.phi);this.camera.position.set(this.panX+Math.sin(this.theta)*ds,this.dist*Math.cos(this.phi)+.025,this.panZ+this.focusZ+Math.cos(this.theta)*ds);this.camera.lookAt(this.panX,.025,this.focusZ+this.panZ);this.camera.updateMatrixWorld();}return changed;
 }
 detailDeck(){if(this.detailPending)return;this.detailPending=true;new THREE.TextureLoader().load('./assets/helios-deck.webp',tex=>{tex.colorSpace=THREE.NoColorSpace;tex.anisotropy=this.aniso;const prev=this.paper.uniforms.sheet.value;this.paper.uniforms.sheet.value=tex;this.dirty=true;prev.dispose();});}
 packPiles(){for(const m of this.meshes)m.visible=true;for(const b of this.blocks)b.visible=false;if(this.winStart)return;
  const held=this.carry?.ids||[];[this.g.stock,this.g.waste,...this.g.founds].forEach((p,i)=>{let stable=p.findIndex(c=>this.motions[c]||held.includes(c));if(stable<0)stable=p.length;let n=stable-(i===1?3:1);if(n<2)return;
   const b=this.blocks[i],lo=this.meshes[p[0]].position,hi=this.meshes[p[n-1]].position;b.scale.y=Math.max(T,hi.y-lo.y+T);b.position.set(lo.x,(lo.y+hi.y)/2,lo.z);b.material.map.repeat.y=n/52;b.visible=true;for(let j=0;j<n;j++)this.meshes[p[j]].visible=false;
  });}
 batchCards(){let n=0;const e=this.camera.matrixWorldInverse.elements,depth=m=>m.position.x*e[2]+m.position.y*e[6]+m.position.z*e[10];const order=this.meshes.filter(m=>m.visible).sort((a,b)=>depth(b)-depth(a));
  for(const m of order){m.updateMatrix();let id=m.userData.id;this.tiles.setXY(n,id%8/8,-Math.floor(id/8)/7);this.batch.setMatrixAt(n++,m.matrix);}this.batch.count=n;this.tiles.needsUpdate=true;this.batch.instanceMatrix.needsUpdate=true;}
 gpuBusy(){const gl=this.renderer.getContext();if(!this.fence)return false;const s=gl.clientWaitSync(this.fence,0,0);if(s===gl.TIMEOUT_EXPIRED)return true;gl.deleteSync(this.fence);this.fence=null;return false;}
 cacheBed(){ // Cache only the camera-stationary furniture, not cards or their shadows.
  if(this.renderer.getPixelRatio()!==this.baseDpr)this.renderer.setPixelRatio(this.baseDpr);this.woodwork.visible=this.floor.visible=true;this.scene.background=this.baseColor;
  this.batch.visible=false;for(const m of [...this.meshes,...this.blocks])m.visible=false;for(const m of this.indicators)m.visible=false;this.contact.visible=false;
  this.renderer.render(this.scene,this.camera);this.bgCanvas.width=this.canvas.width;this.bgCanvas.height=this.canvas.height;
  this.bgCanvas.getContext('2d',{alpha:false}).drawImage(this.canvas,0,0);this.bgCanvas.style.visibility='visible';
  for(const m of this.meshes)m.visible=true;this.batch.visible=true;this.contact.visible=true;this.bgValid=true;
 }
 bedLayer(changing){if(changing){this.bgValid=false;this.layered=false;this.woodwork.visible=this.floor.visible=true;this.scene.background=this.baseColor;this.bgCanvas.style.visibility='hidden';}
  else{if(!this.bgValid)this.cacheBed();this.layered=true;this.woodwork.visible=this.floor.visible=false;this.scene.background=null;this.renderer.setClearColor(0x000000,0);}}
 celebrate(){this.winStart=performance.now()/1000;this.winFrom=this.meshes.map((_,i)=>this.poseOf(i));this.setHighlights([]);this.motions.fill(null);this.dirty=true;}
 stepWin(tm){const L=this.layout;let age=tm-this.winStart;
  for(let id=0;id<52;id++){let r=id%13,s=Math.floor(id/13),n=clamp((age-s*.19-(12-r)*.047)/1.28,0,1),e=n*n*(3-2*n),a=(r-6)*.08;let cx=(s-1.5)*(L.W-.95)/4,x=cx+Math.sin(a)*1.98,z=.5+(1-Math.cos(a))*2-.25*Math.cos((s-1.5)*.78);let from=this.winFrom[id],wave=Math.sin(tm*1.85+r*.10+s*.5)*.055;
   this.snap(id,{x:mix(from.x,x,e),z:mix(from.z,z,e),y:mix(from.y,.48+r*.036+wave,e)+Math.sin(n*Math.PI)*2.2,flip:from.flip*(1-e)+TAU*e,yaw:mix(from.yaw,-a*.82,e),tilt:-.07*e});}
 }
 tick(tm,dt){if(!this.ready||!this.layout)return;let changed=this.moveCamera(dt),moving=0;let spin=!!this.winStart;if(spin){this.stepWin(tm);moving=52;}
  else for(let id=0;id<52;id++){const a=this.motions[id];if(!a)continue;let n=clamp((tm-a.start)/a.dur,0,1);if(n>=1){this.snap(id,a.to);this.motions[id]=null;this.dirty=true;continue;}moving++;if(!n)continue;let e=n*n*(3-2*n),s=Math.sin(Math.PI*e),p=a.p,q=a.to,f=mix(p.flip,q.flip,e);let lift=Math.max(0,Math.abs(Math.sin(f))-mix(Math.abs(Math.sin(p.flip)),Math.abs(Math.sin(q.flip)),e))*CW*.51;this.snap(id,{x:mix(p.x,q.x,e),y:mix(p.y,q.y,e)+s*a.arc+lift,z:mix(p.z,q.z,e),flip:f,yaw:mix(p.yaw,q.yaw,e)+a.swish*s,tilt:mix(p.tilt||0,q.tilt||0,e)+s*a.swish*.55});}
  if(this.carry){let {ids,poses,dx,dz}=this.carry;for(let i=0;i<ids.length;i++){let m=this.meshes[ids[i]],p=poses[i];const k=1-Math.exp(-dt*30);m.position.x=mix(m.position.x,p.x+dx,k);m.position.z=mix(m.position.z,p.z+dz,k);m.position.y=mix(m.position.y,Math.max(.63,p.y+.34)+i*.006,k);m.rotation.z=mix(m.rotation.z,0,k);m.rotation.x=mix(m.rotation.x,-.037,k);}moving+=ids.length;}
  this.moving=moving;if(this.dirty||moving||changed||tm-(this.lastDraw||0)>.24){if(this.gpuBusy()){this.dirty=true;return;}const mx=this._mx;let count=0;
   // Soft optical footprints follow the height and orientation of each physical card.
   // Low-cost penumbrae on the baize; a second contact layer is interleaved with each run.
   const put=(c,x,y,z,sx,sz)=>{mx.position.set(x,y,z);mx.rotation.y=this.meshes[c].rotation.y;mx.scale.set(sx,1,sz);mx.updateMatrix();this.contact.setMatrixAt(count++,mx.matrix);};
   const settled=new Set();if(!this.winStart)for(const a of this.g.tabs){if(a.length<2||a.some(c=>this.motions[c]||this.carry?.ids.includes(c)))continue;const p=this.meshes[a[0]].position,q=this.meshes[a.at(-1)].position;let sc=(CH+q.z-p.z)/CH;put(a[0],(p.x+q.x)*.5+.019+q.y*.19,.0041,(p.z+q.z)*.5+.029+q.y*.30,1.006,sc);a.forEach(c=>settled.add(c));}
   for(const c of (this.winStart?[0,3,6,9,12,13,16,19,22,25,26,29,32,35,38,39,42,45,48,51]:this.activeIds)){if(settled.has(c))continue;let m=this.meshes[c],p=m.position,h=p.y;let f=Math.max(.045,Math.abs(Math.cos(m.rotation.z))),sc=1+Math.min(.19,h*.055);put(c,p.x+.018+h*.37,.0033+c*.000009,p.z+.023+h*.49,f*sc,sc);}
   if(!this.winStart)for(const a of this.g.tabs){for(let j=1;j<a.length;j++){let c=a[j];if(!this.g.up[c])continue;let below=this.meshes[a[j-1]].position,p=this.meshes[c].position;if(Math.abs(below.x-p.x)>.24||Math.abs(below.y-p.y)>.085)continue;put(c,p.x+.006,below.y+T*.5+.0008,p.z+.024,.993,1);}}
   this.contact.count=count;this.contact.instanceMatrix.needsUpdate=true;
   this.bedLayer(changed);const {w,h}=this.layout,desired=this.soft&&(moving||changed)?Math.min(this.baseDpr,Math.max(.56,Math.sqrt((changed?320000:394000)/(w*h)))):this.baseDpr;if(Math.abs(desired-this.renderer.getPixelRatio())>.005)this.renderer.setPixelRatio(desired);this.packPiles();this.batchCards();this.drawHighlights();if(this.dirty||moving)this.renderer.shadowMap.needsUpdate=true;this.renderer.render(this.scene,this.camera);this.lastDraw=tm;this.dirty=false;const gl=this.renderer.getContext();this.fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();
  }
 }
}
