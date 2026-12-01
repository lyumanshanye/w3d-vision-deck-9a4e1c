import {T} from './bio.js';
// UV-aligned, view-independent transport. The local studio environment, area lights,
// sub-surface transmission and microrelief were path-traced offline for each specimen.
// Real-time normals retain a moving wet highlight when the user changes viewing angle.
const tables=[];
export async function loadRadiance(ids){const dl=new T.TextureLoader();await Promise.all(ids.map(async i=>{const [uv,tex]=await Promise.all([fetch('./assets/uv-'+i+'.bin').then(r=>r.arrayBuffer()),dl.loadAsync('./assets/lightmap-'+i+'.jpg')]);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=2;tables[i]={uv:new Uint16Array(uv),tex}}))}
export function paint(root,i){const data=tables[Math.min(4,i)];if(!data)return;const visible=[];root.traverse(o=>{if(o.isMesh&&!o.userData.beadField)visible.push(o)});if(visible.reduce((a,o)=>a+2*o.geometry.attributes.position.count,0)!==data.uv.length)return;let off=0;const cache=new Map();for(const o of visible){const n=o.geometry.attributes.position.count*2;o.geometry.setAttribute('bakeUV',new T.Uint16BufferAttribute(data.uv.subarray(off,off+n),2,true));off+=n;const m=o.material;if(!m.isShaderMaterial||o.userData.liveGeometry)continue;let copy=cache.get(m);if(!copy){copy=m.clone();copy.uniforms.cap.value=m.uniforms.cap.value;copy.uniforms.grain.value=m.uniforms.grain.value;copy.uniforms.irradiance={value:data.tex};copy.vertexShader='attribute vec2 bakeUV;varying vec2 lightUV;\n'+m.vertexShader.replace('void main(){','void main(){lightUV=bakeUV;');copy.fragmentShader=`uniform sampler2D irradiance,cap;varying vec2 lightUV;varying vec3 nV,eye,vC;
#include <fog_pars_fragment>
void main(){vec3 light=texture2D(irradiance,lightUV).rgb;vec3 n=normalize(nV)*(gl_FrontFacing?1.:-1.);float e=1.-abs(dot(n,normalize(eye)));float h=max(0.,dot(n,vec3(-.40,.53,.747)));h*=h;h*=h;h*=h;h*=h;h*=h;float edge=e*e*e;vec3 spec=(.078*h+.055*edge)*sqrt(max(light,vec3(.001)))+vec3(.016,.034,.035)*edge;gl_FragColor=vec4(mix(light*1.07,texture2D(cap,n.xy*.495+.5).rgb*vC,.1)+spec,1.);
#include <fog_fragment>
#include <colorspace_fragment>
}`;cache.set(m,copy)}o.material=copy}}
