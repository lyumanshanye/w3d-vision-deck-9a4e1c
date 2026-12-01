import * as THREE from 'three';
// The nave and its light are separate passes. A stationary observer reuses the
// stone, normal and depth plate: scrubbing the sun never rebuilds the forest.
export function naveMaterial(kind,tex){let luminous=['westGlass','eastGlass','oculus','crest','opal'].includes(kind);let map=kind==='eastGlass'?tex.east:kind==='westGlass'?tex.west:kind==='oculus'?tex.oculus:kind==='crest'?tex.crest:kind==='floor'?tex.floor:kind==='veined'?tex.veined:kind==='stone'||kind==='vault'?tex.plaster:null;
 return new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,defines:map?{SURFACE:1}:{},uniforms:{surfaceTex:{value:map},marker:{value:luminous?1:kind==='floor'?.31:kind==='vault'?.62:.06},emission:{value:kind==='oculus'?2.5:kind==='crest'?1.08:1.0}},vertexShader:`precision highp float;in vec3 position;in vec3 normal;in vec3 color;in vec2 uv;uniform mat4 modelViewMatrix;uniform mat4 projectionMatrix;out vec3 norm;out vec3 pigment;out vec2 st;void main(){norm=normal;pigment=color;st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`precision highp float;in vec3 norm;in vec3 pigment;in vec2 st;uniform float marker;uniform float emission;uniform sampler2D surfaceTex;layout(location=0) out vec4 gStone;layout(location=1) out vec4 gNormal;void main(){vec3 base=pigment;
 #ifdef SURFACE
 base*=texture(surfaceTex,st).rgb;
 #endif
 gStone=vec4(sqrt(min(base*emission,vec3(1.))),marker);gNormal=vec4(normalize(norm)*.5+.5,1.);}`,side:THREE.DoubleSide,vertexColors:true});
}
const screenVert=`varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`;
function screenPass(mat){let s=new THREE.Scene(),g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));let mesh=new THREE.Mesh(g,mat);mesh.frustumCulled=false;s.add(mesh);return s;}
const illumination=`varying vec2 vUv;uniform sampler2D plateAlbedo;uniform sampler2D plateNormal;uniform sampler2D plateDepth;uniform sampler2D eastPane;uniform sampler2D westPane;uniform mat4 invVP;uniform vec3 eye;uniform vec4 beam;uniform vec2 texel;
vec3 projectGlass(vec3 P,vec3 N,float side){float slope=beam.x;float skew=beam.y;float d=22.5-side*P.x,d2=7.5-side*P.x;
 vec2 a=vec2((P.z+38.+d*skew)/24.,(P.y+d*slope-2.3)/15.2);vec2 b=vec2((P.z+38.+d2*skew)/24.,(P.y+d2*slope-28.5)/9.25);
 float lod=clamp(.72+log2(1.+length(P-eye)*.12),1.35,4.7);vec3 col1=side>0.?textureLod(eastPane,a,lod).rgb:textureLod(westPane,a,lod).rgb;
 vec3 col2=side>0.?textureLod(eastPane,b,lod).rgb:textureLod(westPane,b,lod).rgb;
 float ds=14.5-side*P.x;float axis=abs(mod(P.z+42.+ds*skew,8.)-4.);float shadow=1.-.70*smoothstep(0.,1.75,ds)*(1.-smoothstep(.65,1.35+max(0.,ds)*.016,axis))*(1.-smoothstep(14.5,17.6,P.y+ds*slope));
 return (col1*smoothstep(-.2,.18,d)*shadow+col2*smoothstep(-.2,.18,d2)*.80)*(.19+1.21*max(0.,dot(N,normalize(vec3(side,slope,skew)))));}
void main(){float z=texture2D(plateDepth,vUv).r;vec4 A=texture2D(plateAlbedo,vUv);if(z>.999999){gl_FragColor=vec4(.48,.46,.41,1.);return;}
 vec4 P4=invVP*vec4(vUv*2.-1.,z*2.-1.,1.);vec3 P=P4.xyz/P4.w;vec3 N=normalize(texture2D(plateNormal,vUv).rgb*2.-1.);vec3 base=A.rgb*A.rgb;
 float dz=length(P-eye);float flag=A.a;vec3 result;
 if(flag>.9){result=base;}
 else{float nh=N.y*.5+.5;float dawn=beam.z,dusk=beam.w;vec3 sky=mix(vec3(.13,.134,.157),vec3(.38,.37,.355),nh);vec3 west=mix(vec3(.31,.275,.25),vec3(.58,.295,.138),.22+.78*dusk);vec3 east=mix(vec3(.245,.257,.28),vec3(.18,.36,.51),.31+.69*dawn);
 vec3 shade=(sky+west*max(0.,dot(N,normalize(vec3(-1.,.6,-.41))))+east*max(0.,dot(N,normalize(vec3(1.,.8,.48)))))*mix(.96,1.16,smoothstep(18.,44.,P.y));
 if(flag>.50){float localZ=mod(P.z+38.,8.)-4.,x=abs(P.x);x=x<7.5?x:x<14.5?x-11.:x-18.5;float h=exp(-.52*length(vec2(x,localZ)));float rake=max(0.,dot(N,normalize(vec3(-.68,-.56,.51))));shade+=vec3(.25,.225,.168)*(.31+1.24*rake)+h*vec3(.42,.34,.20);}
 vec3 light=projectGlass(P,N,1.)*(.32+2.64*dawn)+projectGlass(P,N,-1.)*(.36+2.72*dusk);result=base*(shade+light);
 if(flag>.2&&flag<.43){float zcol=mod(P.z+42.,8.)-4.;float xcol=min(abs(abs(P.x)-7.5),abs(abs(P.x)-14.5));float occl=1.-.50*exp(-.42*(xcol*xcol+zcol*zcol));float inPews=(1.-smoothstep(32.,35.,P.z))*smoothstep(-23.,-20.,P.z)*(1.-smoothstep(-13.,-11.,P.z)*(1.-smoothstep(-3.,-1.,P.z)));float benchZ=abs(mod(P.z+22.59,3.18)-1.59);float benchX=min(max(0.,abs(abs(P.x)-4.86)-1.45),max(0.,abs(abs(P.x)-11.)-2.14));occl*=1.-.40*exp(-1.45*(benchX*benchX+benchZ*benchZ))*inPews;result*=occl;
 vec3 R=normalize(reflect(normalize(P-eye),vec3(0.,1.,0.)));float rd=(22.5-sign(R.x)*P.x)/max(.012,abs(R.x));vec2 rp=vec2((P.z+38.+rd*R.z)/24.,(rd*R.y-2.3)/15.2);vec3 reflectance=R.x>0.?textureLod(eastPane,rp,5.3).rgb:textureLod(westPane,rp,5.3).rgb;result+=reflectance*pow(1.-abs(R.y),3.)*.19*occl;}
 result=result/(vec3(1.)+.24*result);}
 result=mix(result,vec3(.49,.46,.402),min(.22,1.-exp(-dz*.0018)));
 gl_FragColor=vec4(result,1.);
 #include <colorspace_fragment>
}`;
export function compositor(renderer,textures,beam){let cache=null,buf=new THREE.WebGLRenderTarget(2,2,{count:2,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:true});buf.depthTexture=new THREE.DepthTexture(2,2,THREE.UnsignedIntType);buf.depthTexture.minFilter=buf.depthTexture.magFilter=THREE.NearestFilter;const screenCam=new THREE.Camera();let m=new THREE.ShaderMaterial({uniforms:{plateDepth:{value:buf.depthTexture},plateAlbedo:{value:buf.textures[0]},plateNormal:{value:buf.textures[1]},eastPane:{value:textures.eastLight},westPane:{value:textures.westLight},beam,invVP:{value:new THREE.Matrix4()},eye:{value:new THREE.Vector3()},texel:{value:new THREE.Vector2()}},vertexShader:screenVert,fragmentShader:illumination,depthTest:false,depthWrite:false,toneMapped:false});let post=screenPass(m),blit=new THREE.ShaderMaterial({uniforms:{lastFrame:{value:null}},vertexShader:screenVert,fragmentShader:`varying vec2 vUv;uniform sampler2D lastFrame;void main(){gl_FragColor=texture2D(lastFrame,vUv);}`,depthTest:false,depthWrite:false,toneMapped:false}),poster=screenPass(blit),key='',cacheReady=false;
 return {get saved(){return cacheReady},invalidate(){key='';cacheReady=false},nave(scene,cam,lod){let w=renderer.domElement.width,h=renderer.domElement.height;cam.updateMatrixWorld(true);let stamp=w+','+h+':'+lod+cam.matrixWorld.elements.join(',')+':'+cam.projectionMatrix.elements.join(',');if(key!==stamp){key=stamp;if(buf.width!==w||buf.height!==h)buf.setSize(w,h);renderer.setRenderTarget(buf);renderer.render(scene,cam);renderer.setRenderTarget(null);m.uniforms.invVP.value.multiplyMatrices(cam.matrixWorld,cam.projectionMatrixInverse);m.uniforms.eye.value.copy(cam.position);m.uniforms.texel.value.set(1/w,1/h);}renderer.render(post,screenCam)},save(){let w=renderer.domElement.width,h=renderer.domElement.height;if(!cache||w!==cache.image.width||h!==cache.image.height){cache?.dispose();cache=new THREE.FramebufferTexture(w,h);cache.generateMipmaps=false;blit.uniforms.lastFrame.value=cache;}renderer.copyFramebufferToTexture(cache);cacheReady=true},present(){renderer.render(poster,screenCam)}};
}
