import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const A='./assets/',tau=Math.PI*2,{sin,cos,abs,max,min}=Math,clamp=(x,a,b)=>min(b,max(a,x));
const ld=new T.TextureLoader(),rnd=(seed=9463)=>()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
function texture(name,col=true){const m=ld.load(A+name);m.wrapS=m.wrapT=T.RepeatWrapping;if(col)m.colorSpace=T.SRGBColorSpace;m.anisotropy=2;return m}
export function materials(){
 const mineral=texture('mineral.jpg',false);
 // Irradiance and a broad specular lobe are evaluated per vertex. The cortex stays
 // matte while tooth enamel has a narrower highlight. Mineral detail is object-locked.
 function bone(enamel=0,companion=0){const m=new T.ShaderMaterial({lights:true,vertexColors:true,uniforms:T.UniformsUtils.merge([T.UniformsLib.lights,{mineral:{value:mineral},enamel:{value:enamel},companion:{value:companion},reveal:{value:1},tone:{value:new T.Vector3(companion?.87:1,companion?.93:1,companion?.90:1)}}]),vertexShader:`
 #include <common>
 #include <skinning_pars_vertex>
 #include <shadowmap_pars_vertex>
 uniform float enamel;varying vec3 vP;varying vec3 vBlend;varying vec3 vShade;varying vec3 vKey;varying vec3 vAo;
 void main(){vec3 n=normal;vec4 p=vec4(position,1.);
 #ifdef USE_SKINNING
 mat4 rigid=bindMatrixInverse*getBoneMatrix(skinIndex.x)*bindMatrix;p=rigid*p;n=mat3(rigid)*n;
 #endif
 #ifdef USE_INSTANCING
 mat3 im=mat3(instanceMatrix);n=im*(n/vec3(dot(im[0],im[0]),dot(im[1],im[1]),dot(im[2],im[2])));p=instanceMatrix*p;
 #endif
 vec4 wp=modelMatrix*p;vec3 nv=normalize(normalMatrix*n);vec3 nw=normalize((vec4(nv,0.)*viewMatrix).xyz);vec3 eye=normalize(cameraPosition-wp.xyz);
 vec3 L=normalize(vec3(3.4,8.0,4.8)),back=normalize(vec3(-.49,.68,-.52));float sun=max(0.,dot(nw,L));float edge=pow(1.-max(0.,dot(eye,nw)),3.);float sky=nw.y*.5+.5;float glint=pow(max(0.,dot(nw,normalize(L+eye))),mix(23.,60.,enamel));
 vShade=vec3(.414,.382,.349)+sky*vec3(.158,.154,.146)+max(0.,dot(back,nw))*vec3(.398,.383,.358)+edge*vec3(.127,.126,.121);
 vKey=vec3(.741,.708,.653)*pow(sun,.91)+glint*vec3(.12,.13,.13)*(1.+1.47*enamel);
 vP=position*1.17;vec3 an=abs(normal);vBlend=an*an*an*an;vBlend/=max(.001,dot(vBlend,vec3(1.)));vAo=color.rgb;
 #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
 vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*(wp+vec4(nw*.014,0.));
 #endif
 gl_Position=projectionMatrix*viewMatrix*wp;}`,fragmentShader:`
 uniform sampler2D mineral;uniform float reveal;uniform float companion;uniform vec3 tone;uniform float enamel;varying vec3 vP;varying vec3 vBlend;varying vec3 vShade;varying vec3 vKey;varying vec3 vAo;
 #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
 varying vec4 vDirectionalShadowCoord[NUM_DIR_LIGHT_SHADOWS];
 #ifdef SHADOWMAP_TYPE_PCF
 uniform sampler2DShadow directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
 #else
 uniform sampler2D directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
 #endif
 #endif
 void main(){if(reveal<.999 && fract(dot(floor(gl_FragCoord.xy),vec2(.75487767,.569840296)))>reveal)discard;float lit=1.;
 #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
 vec3 sh=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w;sh.z-=.00030;
 if(all(greaterThan(sh,vec3(0.)))&&all(lessThan(sh,vec3(1.)))){
 #ifdef SHADOWMAP_TYPE_PCF
 lit=texture(directionalShadowMap[0],sh);
 #else
 lit=step(sh.z,texture2D(directionalShadowMap[0],sh.xy).r);
 #endif
 }
 #endif
 vec3 patina=texture2D(mineral,vP.zy).rgb*vBlend.x+texture2D(mineral,vP.xz+.17).rgb*vBlend.y+texture2D(mineral,vP.xy+.53).rgb*vBlend.z;
 patina=mix(patina,.17*patina+vec3(.711,.667,.588),enamel);
 patina=mix(patina,dot(patina,vec3(.299,.587,.114))*vec3(.96,1.,1.),companion*.83);vec3 c=patina*tone*(vShade+vKey*mix(.095,1.,lit))*mix(vec3(.23),vec3(1.),clamp(vAo,0.,1.));
 c=c/(1.+max(vec3(0.),c-.83)*.60);gl_FragColor=vec4(c,1.);
 }`});m.uniforms.mineral.value=mineral;return m}
 return {fossil:bone(),enamel:bone(1,0),prey:bone(0,1)};
}

export function setLights(scene,renderer){
 scene.fog=new T.Fog(0x203637,17.5,43);const hemi=new T.HemisphereLight(0xd4e4e8,0x5a4c46,.95);scene.add(hemi);const key=new T.DirectionalLight(0xffedcf,2.7);key.position.set(3.4,9.55,4.8);key.target.position.set(.1,1.55,.0);scene.add(key,key.target);key.castShadow=true;key.shadow.mapSize.set(1024,1024);Object.assign(key.shadow.camera,{left:-9,right:9,top:5.7,bottom:-5.7,near:.1,far:28});key.shadow.camera.updateProjectionMatrix();key.shadow.bias=-.00022;key.shadow.normalBias=.015;key.shadow.radius=2;
 const rim=new T.DirectionalLight(0xffe3b8,1.73);rim.position.set(-2.9,6.2,-5.6);scene.add(rim);const fill=new T.DirectionalLight(0xb6cfd5,.41);fill.position.set(-4,2.8,5.1);scene.add(fill);
 return key;
}
function indexed(pos,idx,uv=null,col=null){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));if(uv)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));if(col)g.setAttribute('color',new T.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals();return g}
function shadeBlob(){const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d'),g=x.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(0,0,0,.61)');g.addColorStop(.23,'rgba(0,0,0,.41)');g.addColorStop(.58,'rgba(0,0,0,.135)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,128,128);return new T.CanvasTexture(c)}
function printTex(){const c=document.createElement('canvas');c.width=128;c.height=128;const x=c.getContext('2d');x.filter='blur(1.4px)';x.fillStyle='rgba(10,19,19,.62)';x.strokeStyle='rgba(142,157,142,.17)';x.lineWidth=2;x.beginPath();x.moveTo(16,62);x.quadraticCurveTo(25,50,51,45);x.quadraticCurveTo(70,25,105,19);x.quadraticCurveTo(91,30,81,43);x.lineTo(57,54);x.quadraticCurveTo(93,50,120,61);x.quadraticCurveTo(111,64,89,65);x.lineTo(56,68);x.quadraticCurveTo(82,79,97,103);x.quadraticCurveTo(73,91,57,83);x.lineTo(39,78);x.quadraticCurveTo(10,82,16,62);x.fill();x.stroke();return new T.CanvasTexture(c)}
export function habitat(scene){
 const L=34,K=tau/L,seg=L/4;const smoother=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
 function ledge(x){return 2.61+.175*sin(K*x*4)+.103*cos(K*x*11)+.06*sin(K*x*17)}
 function elev(x,z){const q=x*K,mag=abs(z),noise=.13*sin(q*5+z*1.25)+.073*sin(q*9-z*1.7)+.023*sin(q*26+z*4.8),edge=smoother(.99,2.46,mag);let y=-.014+edge*(.086+noise)+.005*sin(q*6+z*2.5);if(z<0){const s=-z;y+=smoother(2.16,4.8,s)*(.246+.117*sin(q*4+.73*s))+.25*Math.exp(-((s-5.4)**2)/4.6)*(1+.69*cos(q*2))-.92*smoother(6.8,12.0,s)}else{const a=z-ledge(x);y-=.342*smoother(-.02,.37,a);y+=.057*sin(z*4.68-q*7)*smoother(.4,1.4,a)-.36*smoother(5.6,10.2,z)}return y}
 const albedo=ld.load(A+'transect.jpg');albedo.wrapS=T.RepeatWrapping;albedo.anisotropy=2;
 // Baked mineral, leaf litter and local shadow atlas; world-space strata lie below
 // a level contact corridor. Static diffuse light avoids per-pixel terrain BRDFs.
 const ground=new T.ShaderMaterial({lights:true,uniforms:T.UniformsUtils.merge([T.UniformsLib.lights,{atlas:{value:albedo}}]),vertexShader:`
 #include <shadowmap_pars_vertex>
 attribute vec3 color;varying vec2 vU;varying vec3 tint;varying float haze;void main(){vU=uv;tint=color;vec4 wp=modelMatrix*vec4(position,1.);vec4 vp=viewMatrix*wp;
 float pool=exp(-dot(wp.xz*vec2(.096,.33),wp.xz*vec2(.096,.33)));tint*=.765+.30*pool;haze=smoothstep(19.,38.,-vp.z)*.45;
 #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
 vDirectionalShadowCoord[0]=directionalShadowMatrix[0]*(wp+vec4(0.,.007,0.,0.));
 #endif
 gl_Position=projectionMatrix*vp;}`,fragmentShader:`uniform sampler2D atlas;varying vec2 vU;varying vec3 tint;varying float haze;
 #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
 varying vec4 vDirectionalShadowCoord[NUM_DIR_LIGHT_SHADOWS];
 #ifdef SHADOWMAP_TYPE_PCF
 uniform sampler2DShadow directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
 #else
 uniform sampler2D directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
 #endif
 #endif
 void main(){float lit=1.;
 #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
 vec3 sh=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w;sh.z-=.00033;
 if(all(greaterThan(sh,vec3(0.)))&&all(lessThan(sh,vec3(1.)))){
 #ifdef SHADOWMAP_TYPE_PCF
 lit=(texture(directionalShadowMap[0],sh+vec3(.00075,.00061,0.))+texture(directionalShadowMap[0],sh+vec3(-.00088,-.00044,0.)))*.5;
 #else
 lit=step(sh.z,texture2D(directionalShadowMap[0],sh.xy).r);
 #endif
 }
 #endif
 gl_FragColor=vec4(mix(texture2D(atlas,vU).rgb*tint*mix(vec3(.61,.69,.72),vec3(1.),lit),vec3(.129,.208,.215),haze),1.);}`});ground.uniforms.atlas.value=albedo;
 const blocks=[],copies=[];const Z=[-13,-10,-8,-7.2,-6.5,-6,-5.5,-5,-4.5,-4.05,-3.65,-3.3,-3,-2.73,-2.45,-2.17,-1.9,-1.63,-1.37,-1.12,-.8,-.38,0,.4,.85,1.13,1.4,1.71,1.96,2.18,2.35,2.48,2.61,2.75,2.92,3.09,3.28,3.52,3.84,4.2,4.65,5.16,5.78,6.5,7.2,9.1,11.6];
 for(let n=0;n<4;n++){const left=-17+n*seg,p=[],uv=[],idx=[],c=[],nx=36;const bz=new T.Group();bz.name='Alluvial transect';for(let i=0;i<=nx;i++){const x=left+seg*i/nx;for(let j=0;j<Z.length;j++){let z=Z[j],h=elev(x,z);p.push(x,h,z);let dx=(elev(x+.013,z)-h)/.013,dz=(elev(x,z+.013)-h)/.013;const nn=new T.Vector3(-dx,1,-dz).normalize(),cosine=nn.dot(new T.Vector3(.38,.83,.41).normalize());let shade=.65+.30*cosine+.046*sin(x*K*6-z*.59);if(z<-5.4)shade*=1-.12*smoother(5.4,11,-z);c.push(shade*.995,shade*1.017,shade*1.023);let v=(z+8)/15;if(v<0)v=-v;if(v>1)v=2-v;uv.push((x+17)/34,1-v);if(i<nx&&j<Z.length-1){const q=i*Z.length+j;idx.push(q,q+1,q+Z.length,q+1,q+Z.length+1,q+Z.length)}}}const bed=new T.Mesh(indexed(p,idx,uv,c),ground);bed.receiveShadow=true;bz.add(bed);blocks.push(bz)}
 // A light, printed survey line follows the undisturbed front margin.
 for(let b=0;b<4;b++){const l=[],start=-17+b*seg;for(let i=0;i<34;i++){const x=start+i*.25,z=1.265,major=((i+34*b)%4)===0;const high=elev(x,z)+.010;l.push(x,high,z,x,elev(x,z+(major?.137:.057))+.011,z+(major?.137:.057));l.push(x,high,z,x+.25,elev(x+.25,z)+.010,z)}const m=new T.LineSegments(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(l,3)),new T.LineBasicMaterial({color:0xcbd3bc,transparent:true,opacity:.26,depthWrite:false,toneMapped:false}));blocks[b].add(m)}
 for(let i=-1;i<=1;i++){const root=new T.Group();scene.add(root);const parts=blocks.map(b=>{const r=b.clone();root.add(r);return r});copies.push({i,root,parts})}
 const panorama=ld.load(A+'floodplain.jpg');panorama.wrapS=T.RepeatWrapping;const mural=new T.Mesh(new T.CylinderGeometry(51,51,51.5,86,1,true),new T.ShaderMaterial({uniforms:{m:{value:panorama}},side:T.BackSide,depthWrite:false,vertexShader:`varying vec2 vU;void main(){vU=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform sampler2D m;varying vec2 vU;void main(){vec3 c=texture2D(m,vU).rgb;float edge=smoothstep(0.,.12,vU.y)*(1.-smoothstep(.84,1.,vU.y));gl_FragColor=vec4(mix(vec3(.065,.12,.13),c,edge),1.);}`}));mural.position.y=1.4;mural.renderOrder=12;scene.add(mural);
 const shade=shadeBlob(),contact=[0,1].map(()=>{const m=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false,opacity:.74,color:0x131919}));m.rotation.x=-Math.PI/2;m.renderOrder=1;scene.add(m);return m});const imp=printTex(),pm=new T.MeshBasicMaterial({map:imp,color:0x9ea794,transparent:true,depthWrite:false,opacity:.66,toneMapped:false});const prints=Array.from({length:13},()=>{const m=new T.Mesh(new T.PlaneGeometry(.83,.59),pm);m.rotation.x=-Math.PI/2;scene.add(m);return m});
 const windTime={value:0};function propMaterial(tex,k){const m=new T.MeshBasicMaterial({map:tex,color:k==='F'?0xcbd5b9:k==='B'?0xb7bcb1:0xabb2a7,side:k==='F'?T.DoubleSide:T.FrontSide,alphaTest:k==='F'?.36:0,toneMapped:false,fog:false});m.onBeforeCompile=sh=>{sh.uniforms.windTime=windTime;sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nuniform float windTime;varying vec3 vTint;').replace('#include <begin_vertex>',`#include <begin_vertex>
 ${k==='F'?'float flex=max(0.,position.y);float gust=sin(windTime*.95+instanceMatrix[3].x*.931+position.x*.87);transformed.x+=flex*flex*.129*gust;transformed.z+=flex*flex*.071*gust;':''}
 mat3 im=mat3(instanceMatrix);vec3 n=normalize(mat3(modelMatrix)*im*(normal/vec3(dot(im[0],im[0]),dot(im[1],im[1]),dot(im[2],im[2]))));float a=clamp(dot(n,normalize(vec3(.44,.85,.33))),0.,1.);vTint=vec3(.40,.45,.46)+vec3(.75,.71,.62)*a+vec3(.10,.12,.12)*max(0.,n.y); ${k==='F'?'vTint=vTint*1.45+vec3(.12,.13,.09)*max(0.,-n.y);':''}`);sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vTint;').replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=vTint;')};m.customProgramCacheKey=()=>`survey-${k}`;return m}
 // Short-lived sediment displaced at each footfall. The deterministic plume
 // stays at the contact position and can be inspected in either scrub direction.
 const NP=24,dp=new Float32Array(NP*3),da=new Float32Array(NP),ds=new Float32Array(NP),dg=new T.BufferGeometry();dg.setAttribute('position',new T.BufferAttribute(dp,3).setUsage(T.DynamicDrawUsage));dg.setAttribute('strength',new T.BufferAttribute(da,1).setUsage(T.DynamicDrawUsage));dg.setAttribute('radius',new T.BufferAttribute(ds,1).setUsage(T.DynamicDrawUsage));const dm=new T.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:`attribute float strength;attribute float radius;uniform float viewportHeight;varying float op;void main(){vec4 v=modelViewMatrix*vec4(position,1.);op=strength;gl_Position=projectionMatrix*v;gl_PointSize=clamp(radius*projectionMatrix[1][1]*viewportHeight/max(1.,-v.z),1.,112.);}`,fragmentShader:`varying float op;void main(){vec2 p=(gl_PointCoord-.5)*2.;float d=dot(p,p);float f=exp(-d*3.45)*(1.-smoothstep(.54,1.,d));gl_FragColor=vec4(.65,.615,.525,op*f);}`,uniforms:{viewportHeight:{value:480}}});const dust=new T.Points(dg,dm);dust.frustumCulled=false;dust.renderOrder=2;scene.add(dust);
 const loader=new GLTFLoader();const ready=Promise.all([loader.loadAsync(A+'fronds.glb'),loader.loadAsync(A+'landforms.glb'),fetch(A+'banks.json').then(r=>r.json())]).then(([flora,props,plan])=>{const bank={},ferns=[],br=[];flora.scene.traverse(o=>{if(o.isMesh)ferns.push(o)});ferns.forEach((o,i)=>bank['F'+i]=o);props.scene.traverse(o=>{if(o.isMesh){if(o.name.includes('rock'))bank.S=o;else br.push(o)}});br.forEach((o,i)=>bank['B'+i]=o);
 // Pebbles are never burdened with the topology of a large scanned boulder.
 const peb=new T.IcosahedronGeometry(.125,0);peb.scale(1,.72,.85);peb.translate(0,.063,0);const pm=new T.MeshBasicMaterial({color:0x717469,toneMapped:false});bank.P=new T.Mesh(peb,pm);
 plan.forEach(a=>{if(a[0]==='S'&&a[3]<.41)a[0]='P'});
 const tmp=new T.Object3D();for(const key in bank){const o=bank[key],k=key[0];o.geometry.computeBoundingBox();let mat=k==='P'?pm:propMaterial(o.material.map,k);for(let n=0;n<4;n++){const p=plan.filter((a,idx)=>!(k==='F'&&idx%5===0)&&a[0]===key&&Math.floor((a[1]+17)/seg)===n);if(!p.length)continue;const ins=new T.InstancedMesh(o.geometry,mat,p.length);p.forEach(([_,x,z,sx,sy,sz,ry,lean,tint],i)=>{const low=o.geometry.boundingBox.min.y;tmp.position.set(x,elev(x,z)-low*sy-(k==='S'?sy*.039:k==='B'?sy*.026:.015),z);tmp.rotation.set(lean,ry,0,'YXZ');tmp.scale.set(sx,sy,sz);tmp.updateMatrix();ins.setMatrixAt(i,tmp.matrix);ins.setColorAt(i,new T.Color(tint*1.03,tint,tint*.974))});ins.computeBoundingSphere();copies.forEach(c=>c.parts[n].add(ins.clone()))}}});
 function move(cycles,stride,legs){windTime.value=cycles*1.86;const dist=cycles*stride,d=((dist+L*.5)%L+L)%L-L*.5;for(const part of copies)part.root.position.x=part.i*L-d;legs.forEach((l,i)=>{const b=contact[i],h=max(0,l.ball.y-.089);b.position.set(l.ball.x+.21,.0025,l.ball.z);b.scale.set(1.1+h*.76,.61+h*.29,1);b.material.opacity=.77*max(.10,1-h*2.67)});const half=Math.floor(cycles*2);prints.forEach((m,j)=>{const k=half-j,s=k%2===0?1:-1;m.position.set((k*.5-cycles)*stride+stride*.305+.36,-.0006,s*.32);m.rotation.z=s*.044;m.visible=cycles-k*.5>.29&&m.position.x>-13.2});dm.uniforms.viewportHeight.value=document.getElementById('webgl').height;for(let i=0;i<NP;i++){const k=half-Math.floor(i/8),seed=i%8,s=k%2===0?1:-1,a=cycles-k*.5-seed*.006,u=max(0,a/.43),theta=seed*2.3991+k*.72,o=i*3;
 dp[o]=(k*.5-cycles)*stride+.13+stride*.305+.21+.076*cos(theta)+u*cos(theta)*.23;dp[o+1]=.025+.022*sin(seed)+u*(.115+.066*sin(theta));dp[o+2]=s*.321+.066*sin(theta)+u*(.12+.144*sin(theta));ds[i]=.076+u*.154;da[i]=a<0||u>=1?0:.103*smoother(0,.115,u)*(1-smoother(.11,1,u))}dg.attributes.position.needsUpdate=dg.attributes.strength.needsUpdate=dg.attributes.radius.needsUpdate=true}

 move.ready=ready;return move;
}
