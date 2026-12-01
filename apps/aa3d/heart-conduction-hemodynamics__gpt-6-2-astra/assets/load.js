import * as T from 'three';
export async function loadGeometry(name){
 const data=await fetch('./assets/'+name+'.bin').then(r=>r.arrayBuffer());
 const [n,i]=new Uint32Array(data,0,2);const pos=Float32Array.from(new Int16Array(data,8,n*3),a=>a*.0001),norm=new Int16Array(data,8+n*6,n*3),col=new Uint8Array(data,8+n*12,n*3),index=new Uint32Array(data,Math.ceil((8+n*15)/4)*4,i);const linear=Float32Array.from(col,a=>{a/=255;return a<=.04045?a/12.92:((a+.055)/1.055)**2.4;});
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('normal',new T.BufferAttribute(norm,3,true));g.setAttribute('color',new T.BufferAttribute(linear,3));g.setIndex(new T.BufferAttribute(index,1));return g;
}
