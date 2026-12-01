import * as THREE from 'three';
// Four colour keys store ambient, albedo, directional visibility, and the sun's
// raking light. Interpolating these plates leaves the exterior cheap to orbit.
const keys=[7,11,15,19];const basis=keys.map(H=>{let f=(H-7)/12,mid=Math.max(0,Math.sin(f*Math.PI)),x=Math.cos(f*Math.PI)*1.5,y=.27+mid,z=.38+f*.14,l=Math.hypot(x,y,z);return{x:x/l,y:y/l,z:z/l,mid}});
const enc=v=>{v=Math.max(0,v)/(1+.225*Math.max(0,v));return Math.min(255,Math.round(255*(v<.0031308?12.92*v:1.055*Math.pow(v,1/2.4)-.055)))};
export function bakePlates(attrs){let n=attrs.position.count,N=attrs.normal.array,C=attrs.color.array,W=attrs.visibility.array;let plates=basis.map(()=>new Uint8Array(n*3));
 for(let j=0;j<n;j++){let i=j*3,x=N[i]/126,y=N[i+1]/126,z=N[i+2]/126,nh=y*.5+.5,k=Math.max(0,(.71*x+1.38*y-.76*z)/1.7315)*(.11+.89*W[j]/255),fill=Math.max(0,(-.62*x+.52*y+z)/1.2867);let r=.163+.337*nh+.203*fill,g=.151+.342*nh+.230*fill,b=.196+.387*nh+.330*fill;
  for(let h=0;h<4;h++){let a=basis[h],m=a.mid,s=Math.max(0,x*a.x+y*a.y+z*a.z),o=plates[h];o[i]=enc(C[i]/255*(r+(1.38+.16*m)*k+s*(.68-.19*m)));o[i+1]=enc(C[i+1]/255*(g+(1.135+.095*m)*k+s*(.37+.07*m)));o[i+2]=enc(C[i+2]/255*(b+(.84+.065*m)*k+s*(.194+.189*m)));}
 }for(let j=0;j<4;j++)attrs['plate'+j]=new THREE.BufferAttribute(plates[j],3,true);
}
export function plateMaterial(kind,tex,mixWeights,sh){let map=kind==='stone'?tex.ashlarRaw:kind==='paving'?tex.tileRaw:kind==='door'?tex.doorRaw:null;let defs={};if(map)defs.SURFACE_MAP=1;if(kind==='plinth'||kind==='paving')defs.SITE_PRINT=1;
 let mat=new THREE.ShaderMaterial({defines:defs,uniforms:{weight:mixWeights,image:{value:map},shadowPrint:{value:sh},tint:{value:new THREE.Color(1,1,1)}},vertexShader:`attribute vec3 plate0;attribute vec3 plate1;attribute vec3 plate2;attribute vec3 plate3; uniform vec4 weight;varying vec3 tone;varying vec2 uvw;varying vec2 siteUv;void main(){tone=plate0*weight.x+plate1*weight.y+plate2*weight.z+plate3*weight.w;uvw=uv;siteUv=position.xz/320.+.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`varying vec3 tone;varying vec2 uvw;varying vec2 siteUv;uniform sampler2D image;uniform sampler2D shadowPrint;uniform vec3 tint;
 void main(){vec3 c=tone*tint;
 #ifdef SURFACE_MAP
 c*=mix(vec3(1.),texture2D(image,uvw).rgb,.86);
 #endif
 #ifdef SITE_PRINT
 c*=1.-texture2D(shadowPrint,siteUv).r*.245;
 #endif
 gl_FragColor=vec4(c,1.);}`,side:THREE.DoubleSide,toneMapped:false});mat.color=mat.uniforms.tint.value;return mat;}
