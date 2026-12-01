import * as T from 'three';
// Pre-integrated photographic studio illumination. Only two filtered radiance
// lookups per surface; the metal keeps its world-space reflections during orbit.
export function finishInstrument(scene,renderer,satin,onReady){
 const atlas=new T.TextureLoader().load('./assets/studio-lobes.png',onReady);atlas.flipY=false;atlas.generateMipmaps=false;atlas.minFilter=atlas.magFilter=T.LinearFilter;
 const shadow=new T.WebGLRenderTarget(1536,1024,{depthBuffer:true,stencilBuffer:false});shadow.depthTexture=new T.DepthTexture(1536,1024,T.UnsignedIntType);shadow.depthTexture.minFilter=shadow.depthTexture.magFilter=T.NearestFilter;
 const cam=new T.OrthographicCamera(-11,11,7.5,-7.5,.1,55);cam.position.set(-6.5,21,9.7);cam.lookAt(-.3,0,0);cam.updateMatrixWorld();const lvp=new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
 const u={studio:{value:atlas},shMap:{value:shadow.depthTexture},LVP:{value:lvp},grain:{value:satin}};
 const shadowPars=`uniform sampler2D shMap;uniform mat4 LVP;
 float lightAt(vec3 pos,vec3 n){vec4 sc=LVP*vec4(pos+n*.013,1.);vec3 p=sc.xyz/sc.w*.5+.5;if(p.x<0.||p.y<0.||p.x>1.||p.y>1.)return 1.;float bias=.00027;
 vec2 tx=vec2(.00110,.00165);float t=0.;t+=step(p.z-bias,texture2D(shMap,p.xy+tx*vec2(-.72,-.26)).r);t+=step(p.z-bias,texture2D(shMap,p.xy+tx*vec2(.31,-.84)).r);t+=step(p.z-bias,texture2D(shMap,p.xy+tx*vec2(.19,.75)).r);t+=step(p.z-bias,texture2D(shMap,p.xy+tx*vec2(.92,.12)).r);return t*.25;}`;
 const vertexShader=`varying vec3 world,Nworld;varying vec2 tc;void main(){vec4 w=modelMatrix*vec4(position,1.);world=w.xyz;Nworld=mat3(modelMatrix)*normal;tc=uv;gl_Position=projectionMatrix*viewMatrix*w;}`;
 const frag=`varying vec3 world,Nworld;varying vec2 tc;uniform vec3 base,emission;uniform float metal,rough,layer,alpha,textureFinish;uniform sampler2D studio,grain;
 #ifdef PAINTED
 uniform sampler2D paint;
 #endif
 ${shadowPars}
 vec3 env(vec3 d,float tile){d/=abs(d.x)+abs(d.y)+abs(d.z);vec2 v=d.xy;if(d.z<0.)v=(1.-abs(v.yx))*vec2(v.x>=0.?1.:-1.,v.y>=0.?1.:-1.);
 vec2 uv=((v*.5+.5)*191.+.5)/192.;uv=(uv+vec2(mod(tile,4.),floor(tile*.25)))*vec2(.25,.5);vec4 rgbm=texture2D(studio,uv);return rgbm.rgb*(24.*rgbm.a);}
 void main(){vec3 N=normalize(Nworld),V=isOrthographic?vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):normalize(cameraPosition-world);
 vec3 b=base;
 #ifdef PAINTED
 b*=texture2D(paint,tc).rgb;
 #endif
 float patina=1.;
 #ifdef BRUSH
 float s=texture2D(grain,tc*vec2(2.8,1.)).g-.407;patina=1.+s*1.25;N=normalize(N+vec3(.032*s,0.,.135*s));
 #endif
 float NoV=max(.001,dot(N,V));float fres=pow(1.-NoV,5.);vec3 ir=env(N,7.);vec3 rad=env(reflect(-V,N),layer);
 float vis=lightAt(world,N),nd=max(0.,dot(N,normalize(vec3(-.31,1.,.46))));
 vec3 F0=mix(vec3(.041),b,metal),F=F0+(max(vec3(1.-rough),F0)-F0)*fres;
 vec3 diffuse=b*(1.-metal)*(ir*(.47+.28*vis)+.115+nd*.70*vis);
 vec3 spec=rad*F*(1.-.26*rough)*(.78+.22*vis)*.69;
 #ifdef PAINTED
 spec*=.052;
 #endif
 vec3 col=(diffuse+spec)*patina+emission;
 #ifdef GLAZED
 float rim=pow(1.-NoV,2.);float op=alpha*(.23+.72*rim)+.045*length(rad);gl_FragColor=vec4(col,clamp(op,.032,.40));
 #else
 gl_FragColor=vec4(col,alpha);
 #endif
 }`;
 const cache=new Map();scene.traverse(o=>{if(!o.isMesh||!o.material?.isMeshStandardMaterial)return;let m=o.material;if(cache.has(m)){o.material=cache.get(m);return;}
   let r=m.roughness;const arr=[.08,.175,.26,.34,.435,.54,.70];let l=0;for(let j=1;j<arr.length;j++)if(Math.abs(r-arr[j])<Math.abs(r-arr[l]))l=j;
   let defs={};if(m.map)defs.PAINTED='';if(m.roughnessMap)defs.BRUSH='';if(m.transparent&&m.opacity<=.12)defs.GLAZED='';
   let fin=new T.ShaderMaterial({defines:defs,uniforms:{...u,base:{value:m.color},metal:{value:m.metalness},rough:{value:r},layer:{value:l},alpha:{value:m.opacity},emission:{value:m.emissive.clone().multiplyScalar(m.emissiveIntensity)},paint:{value:m.map}},vertexShader,fragmentShader:frag,transparent:m.transparent,depthWrite:m.depthWrite});
   cache.set(m,fin);o.material=fin;
 });
 const depthMat=new T.MeshDepthMaterial();depthMat.side=T.DoubleSide;
 return {shadowUniforms:u,shadowPars,drawShadow(){const hidden=[];scene.traverse(o=>{if(o.isMesh&&o.visible&&(o.material.transparent||o.userData.noCaster)){hidden.push(o);o.visible=false;}});
 scene.overrideMaterial=depthMat;renderer.setRenderTarget(shadow);renderer.render(scene,cam);renderer.setRenderTarget(null);scene.overrideMaterial=null;hidden.forEach(o=>o.visible=true);}};
}
