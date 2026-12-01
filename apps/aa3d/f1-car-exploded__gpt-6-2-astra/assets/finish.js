import * as T from 'three';
export function coat(atlas,environment){
 const heat={value:new T.Vector4(0,0,0,0)},assembly={value:1};let material=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{livery:{value:atlas},radiance:{value:environment},heat,assembly},vertexShader:`attribute vec3 pigment;attribute vec4 surface;attribute vec4 region;attribute vec2 occ;uniform vec4 heat;uniform float assembly;uniform sampler2D radiance;varying vec3 tinted;varying vec3 shine;varying vec3 tc;
 vec3 lightbox(vec3 R,float rough){vec3 A=abs(R);vec2 p;float face;if(A.x>A.y && A.x>A.z){face=R.x>0.?0.:1.;p=vec2(-sign(R.x)*R.z,R.y)/A.x;}else if(A.y>A.z){face=R.y>0.?2.:3.;p=vec2(R.x,-sign(R.y)*R.z)/A.y;}else{face=R.z>0.?4.:5.;p=vec2(sign(R.z)*R.x,R.y)/A.z;}p=p*vec2(.5,-.5)+.5;p=(p*128.+1.+vec2(face,floor(rough*5.3))*130.)/780.;vec3 e=texture2D(radiance,p).rgb;return e*e*12.;}
 void main(){vec3 W=(modelMatrix*vec4(position,1.)).xyz;vec3 N=normalize(mat3(modelMatrix)*normal);vec3 V=normalize(cameraPosition-W);float ndv=abs(dot(V,N));N=faceforward(N,-V,N);vec3 R=reflect(-V,N);float rough=surface.x,metal=surface.y,oc=mix(occ.y,occ.x,assembly);float f=pow(1.-ndv,5.)*(1.-.75*rough);vec3 e=lightbox(R,rough)*(.32+.68*oc);float sky=.25+clamp(N.y*.5+.5,0.,1.)*.70;float diffuse=sky+.86*max(0.,dot(N,vec3(-.45,.78,.43)))+.22*max(0.,dot(N,vec3(.39,.72,-.57)));
 tinted=pigment*((1.-metal*.76)*diffuse*oc+e*metal*.92*(1.-f));shine=e*((1.-metal)*.034*(1.-f)+(1.-rough)*f);
 if(surface.w>.5){float h=surface.w<1.5?heat.x:surface.w<2.5?heat.y:surface.w<3.5?heat.z:heat.w;shine+=vec3(3.5,.26+.42*h,.008)*h*h;}
 tc=vec3(region.xy+region.zw*clamp(uv,0.,1.),surface.z);gl_Position=projectionMatrix*viewMatrix*vec4(W,1.);}`,
 fragmentShader:`uniform sampler2D livery;varying vec3 tinted;varying vec3 shine;varying vec3 tc;void main(){vec3 outcol=tinted;if(tc.z>.5){vec4 t=texture2D(livery,tc.xy,-.85);if(tc.z>2.5&&t.a<.29)discard;outcol*=t.rgb;}gl_FragColor=vec4(outcol+shine,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
return {material,heat,assembly};}
