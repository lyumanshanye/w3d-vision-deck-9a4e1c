import * as T from 'three';
export function productFinish(uniforms){return new T.ShaderMaterial({side:T.DoubleSide,uniforms,vertexShader:`attribute vec3 pigment;attribute vec4 surface;attribute vec4 region;attribute vec2 occ;varying vec3 posW;varying vec3 nW;varying vec3 base;varying vec4 surf;varying vec4 texRect;varying vec2 st;varying vec2 ao;void main(){posW=(modelMatrix*vec4(position,1.)).xyz;nW=mat3(modelMatrix)*normal;base=pigment;surf=surface;texRect=region;st=uv;ao=occ;gl_Position=projectionMatrix*viewMatrix*vec4(posW,1.);}`,
 fragmentShader:`uniform sampler2D livery;uniform sampler2D radiance;uniform vec4 heat;uniform float assembly;varying vec3 posW;varying vec3 nW;varying vec3 base;varying vec4 surf;varying vec4 texRect;varying vec2 st;varying vec2 ao;
 vec3 lightbox(vec3 R,float rough){vec3 A=abs(R);vec2 p;float face;if(A.x>A.y && A.x>A.z){face=R.x>0.?0.:1.;p=vec2(-sign(R.x)*R.z,R.y)/A.x;}else if(A.y>A.z){face=R.y>0.?2.:3.;p=vec2(R.x,-sign(R.y)*R.z)/A.y;}else{face=R.z>0.?4.:5.;p=vec2(sign(R.z)*R.x,R.y)/A.z;}p=p*vec2(.5,-.5)+.5;p=(p*128.+1.+vec2(face,floor(rough*5.3))*130.)/780.;vec3 e=texture2D(radiance,p).rgb;return e*e*12.;}
 void main(){vec3 albedo=base;if(surf.z>.5){vec2 u=(surf.z>1.5&&surf.z<2.5)?fract(st):clamp(st,0.,1.);vec4 t=textureGrad(livery,texRect.xy+texRect.zw*u,texRect.zw*dFdx(st),texRect.zw*dFdy(st));if(surf.z>2.5&&t.a<.31)discard;albedo*=t.rgb;}
 vec3 N=normalize(nW);if(!gl_FrontFacing)N=-N;vec3 V=normalize(cameraPosition-posW);vec3 R=reflect(-V,N);float ndv=max(.001,dot(V,N));float F=pow(1.-ndv,5.)*(1.-.75*surf.x);float rough=surf.x,metal=surf.y;
 vec3 light=lightbox(R,rough);float hemi=.25+max(0.,N.y*.5+.5)*.70;float key=max(dot(N,vec3(-.45,.78,.43)),0.);float edge=max(dot(N,vec3(.39,.72,-.57)),0.);float oc=mix(ao.y,ao.x,assembly);vec3 diffuse=albedo*(1.-.76*metal)*(hemi+key*.86+edge*.22);vec3 f0=mix(vec3(.034),albedo*.92,metal);vec3 spec=light*(f0+(max(vec3(1.-rough),f0)-f0)*F);vec3 outcol=diffuse*oc+spec*(.34+.66*oc);
 if(surf.w>.5){float h=surf.w<1.5?heat.x:surf.w<2.5?heat.y:surf.w<3.5?heat.z:heat.w;outcol+=vec3(3.5,.26+.42*h,.008)*h*h;}
 gl_FragColor=vec4(outcol,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
}
