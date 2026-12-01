import * as T from 'three';
// The street is a rigid body under an orthographic camera. Between changes of
// viewpoint its projection changes ONLY by translation. Cache color *and depth*
// of the live, fully lit street so that trees still occlude moving façades.
// Camera drags always render the original geometry. No camera-specific artwork.
export function groundCache(renderer,scene,city,street,camera){
 let target=null,cached=false,refX=0,streak=0,oldW=0,oldH=0,stamp='',prevFall=-1,tick=0;
 const dsize=new T.Vector2(),mvp=new T.Matrix4(),temp= new T.Vector3();
 const mat=new T.ShaderMaterial({uniforms:{colorTex:{value:null},depthTex:{value:null},shift:{value:new T.Vector3()},rect:{value:new T.Vector4(0,0,1,1)}},depthTest:true,depthWrite:true,blending:T.NoBlending,
  vertexShader:`uniform vec4 rect;uniform vec3 shift;varying vec2 vUv;void main(){vUv=rect.xy+uv*rect.zw;gl_Position=vec4(2.*vUv-1.+shift.xy,0.,1.);}`,
  fragmentShader:`uniform sampler2D colorTex,depthTex;uniform vec3 shift;varying vec2 vUv;void main(){vec4 c=texture2D(colorTex,vUv);if(c.a<.001)discard;gl_FragColor=vec4(c.rgb/c.a,c.a);gl_FragDepth=clamp(texture2D(depthTex,vUv).r+shift.z,0.,1.);\n#include <colorspace_fragment>\n gl_FragColor.rgb*=c.a;}`});
 const quad=new T.Mesh(new T.PlaneGeometry(2,2),mat);quad.frustumCulled=false;quad.renderOrder=-1e6;quad.visible=false;scene.add(quad);
 street.traverse(o=>o.layers.enable(1));scene.traverse(o=>{if(o.isLight)o.layers.enable(1);});
 function dirty(){cached=false;streak=0;}
 function render(fall,refresh=false){
  tick++;renderer.getDrawingBufferSize(dsize);const w=dsize.x,h=dsize.y;let s=[...camera.matrixWorld.elements.slice(0,15),camera.projectionMatrix.elements[0]].map(x=>x.toFixed(6)).join(',');
  if(s!==stamp||w!==oldW||h!==oldH||prevFall!==Math.floor(fall+.0001)||refresh){dirty();stamp=s;oldW=w;oldH=h;prevFall=Math.floor(fall+.0001);}
  if(!cached){
   street.visible=true;quad.visible=false;streak++;
   if(streak>=2&&tick>1){
    if(!target){target=new T.WebGLRenderTarget(w,h,{samples:4,minFilter:T.LinearFilter,magFilter:T.LinearFilter,generateMipmaps:false});target.texture.colorSpace=T.SRGBColorSpace;target.depthTexture=new T.DepthTexture(w,h,T.UnsignedIntType);}
    if(target.width!==w||target.height!==h)target.setSize(w,h);
    // Originals have already cast into the shared sun shadow map. Render only
    // the rigid layer to the cache, using that same map (building shadows too).
    let layers=camera.layers.mask;camera.layers.set(1);renderer.shadowMap.needsUpdate=false;renderer.setRenderTarget(target);renderer.render(scene,camera);renderer.setRenderTarget(null);camera.layers.mask=layers;
    mat.uniforms.colorTex.value=target.texture;mat.uniforms.depthTex.value=target.depthTexture;refX=city.position.x;cached=true;
    let minx=1,miny=1,maxx=0,maxy=0;for(let x of [-29,29])for(let y of [-1.5,3.50])for(let z of [-9.3,9.3]){temp.set(x+refX,y,z).project(camera);const a=.5*temp.x+.5,b=.5*temp.y+.5;minx=Math.min(minx,a);miny=Math.min(miny,b);maxx=Math.max(maxx,a);maxy=Math.max(maxy,b);}
    minx=Math.max(0,minx-.015);miny=Math.max(0,miny-.015);maxx=Math.min(1,maxx+.015);maxy=Math.min(1,maxy+.015);mat.uniforms.rect.value.set(minx,miny,Math.max(0,maxx-minx),Math.max(0,maxy-miny));
   }
  }
  if(cached){
   street.visible=false;quad.visible=true;mvp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);const e=mvp.elements,dx=city.position.x-refX;mat.uniforms.shift.value.set(e[0]*dx,e[1]*dx,e[2]*dx*.5);
  }
  renderer.render(scene,camera);
 }
 return {render,dirty};
}
