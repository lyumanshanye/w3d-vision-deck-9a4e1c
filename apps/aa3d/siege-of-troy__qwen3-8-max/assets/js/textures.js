import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const cache = new Map();
export let anisotropy = 1;
export function setAniso(a){ anisotropy = a; }

export function tex(path, {repeat=[1,1], srgb=false, clampWrap=false} = {}){
  const key = path + JSON.stringify([repeat, srgb, clampWrap]);
  if(cache.has(key)) return cache.get(key);
  const t = loader.load(path);
  t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = clampWrap ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  if(srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  cache.set(key, t);
  return t;
}

function canvasTex(size, draw, {srgb=true, repeat=[1,1]} = {}){
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  if(srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
}

// ---- procedural maps -------------------------------------------------------
export function waterNormal(){
  return canvasTex(256, (g,s)=>{
    const img = g.createImageData(s,s);
    for(let y=0;y<s;y++) for(let x=0;x<s;x++){
      const u=x/s*Math.PI*2, v=y/s*Math.PI*2;
      const nx = 0.35*Math.sin(u*3+1.7*Math.sin(v*2)) + 0.18*Math.sin(u*7+v*5);
      const nz = 0.35*Math.sin(v*3+1.5*Math.sin(u*2)) + 0.18*Math.sin(v*6+u*4);
      const i=(y*s+x)*4;
      img.data[i]   = 128+nx*90;
      img.data[i+1] = 128+nz*90;
      img.data[i+2] = 255;
      img.data[i+3] = 255;
    }
    g.putImageData(img,0,0);
  }, {srgb:false, repeat:[46,46]});
}
export function flameTex(){
  return canvasTex(128,(g,s)=>{
    const grd = g.createRadialGradient(s/2,s*0.62,2,s/2,s*0.62,s*0.5);
    grd.addColorStop(0,'rgba(255,246,214,1)');
    grd.addColorStop(0.25,'rgba(255,196,96,0.95)');
    grd.addColorStop(0.55,'rgba(236,110,30,0.55)');
    grd.addColorStop(1,'rgba(120,30,10,0)');
    g.fillStyle=grd; g.fillRect(0,0,s,s);
    g.globalCompositeOperation='lighter';
    for(let i=0;i<26;i++){
      const x=s/2+(Math.random()-0.5)*s*0.42, y=s*0.75-Math.random()*s*0.55;
      const r=2+Math.random()*9;
      const g2=g.createRadialGradient(x,y,0,x,y,r);
      g2.addColorStop(0,'rgba(255,230,160,0.75)'); g2.addColorStop(1,'rgba(255,120,20,0)');
      g.fillStyle=g2; g.beginPath(); g.arc(x,y,r,0,7); g.fill();
    }
  });
}
export function smokeTex(){
  return canvasTex(128,(g,s)=>{
    for(let i=0;i<40;i++){
      const x=s/2+(Math.random()-0.5)*s*0.7, y=s/2+(Math.random()-0.5)*s*0.7;
      const r=s*0.10+Math.random()*s*0.22;
      const gr=g.createRadialGradient(x,y,0,x,y,r);
      gr.addColorStop(0,'rgba(90,86,80,0.16)'); gr.addColorStop(1,'rgba(60,56,52,0)');
      g.fillStyle=gr; g.beginPath(); g.arc(x,y,r,0,7); g.fill();
    }
  });
}
export function glowTex(){
  return canvasTex(64,(g,s)=>{
    const gr=g.createRadialGradient(s/2,s/2,0,s/2,s/2,s/2);
    gr.addColorStop(0,'rgba(255,214,140,0.9)'); gr.addColorStop(0.4,'rgba(255,150,60,0.35)');
    gr.addColorStop(1,'rgba(255,120,30,0)');
    g.fillStyle=gr; g.fillRect(0,0,s,s);
  });
}
export function thatchTex(){
  return canvasTex(256,(g,s)=>{
    g.fillStyle='#8a7440'; g.fillRect(0,0,s,s);
    for(let i=0;i<2600;i++){
      const x=Math.random()*s, y=Math.random()*s, l=3+Math.random()*10;
      const c=110+Math.random()*90;
      g.strokeStyle=`rgba(${c|0},${(c*0.82)|0},${(c*0.45)|0},0.5)`;
      g.lineWidth=1;
      g.beginPath(); g.moveTo(x,y); g.lineTo(x+(Math.random()-0.5)*2, y+l); g.stroke();
    }
    g.fillStyle='rgba(70,55,28,0.35)';
    for(let y=0;y<s;y+=32) g.fillRect(0,y,s,2);
  });
}
export function grainTex(){
  return canvasTex(256,(g,s)=>{
    const img=g.createImageData(s,s);
    for(let y=0;y<s;y++) for(let x=0;x<s;x++){
      let v=0.55+0.45*(Math.sin(x*0.7+Math.sin(y*0.35)*2.0)*0.5+0.5)*0.3;
      v += (Math.random()-0.5)*0.22;
      const c=Math.max(0,Math.min(255, v*255));
      const i=(y*s+x)*4;
      img.data[i]=c; img.data[i+1]=c*0.99; img.data[i+2]=c*0.96; img.data[i+3]=255;
    }
    g.putImageData(img,0,0);
  }, {srgb:true, repeat:[1,1]});
}
export function cloudTex(){
  const s=512, h=256;
  const c=document.createElement('canvas'); c.width=s; c.height=h;
  const g=c.getContext('2d'); const img=g.createImageData(s,h);
  const fb=(x,z)=>{ let t=0,a=0.5,f=1,n=0; for(let o=0;o<5;o++){ t+=a*valueNoiseJS(x*f,z*f,99+o*7); n+=a; a*=0.5; f*=2.1; } return t/n; };
  for(let y=0;y<h;y++){
    const v=y/h;
    for(let x=0;x<s;x++){
      const u=x/s;
      const nx=Math.cos(u*Math.PI*2), nz=Math.sin(u*Math.PI*2);
      let n = fb(nx*2.2+8, nz*2.2 + v*4.5);
      n = Math.pow(Math.max(0,(n-0.46)/0.5), 1.35);
      const i=(y*s+x)*4;
      img.data[i]=255; img.data[i+1]=255; img.data[i+2]=255;
      img.data[i+3]=Math.max(0,Math.min(255, n*255));
    }
  }
  g.putImageData(img,0,0);
  const t=new THREE.CanvasTexture(c);
  t.wrapS=THREE.RepeatWrapping; t.wrapT=THREE.ClampToEdgeWrapping;
  return t;
}
function valueNoiseJS(x,z,seed){
  const ix=Math.floor(x), iz=Math.floor(z), fx=x-ix, fz=z-iz;
  const ux=fx*fx*(3-2*fx), uz=fz*fz*(3-2*fz);
  const h=(a,b)=>{ let q=(a*127.1+b*311.7+seed*74.7); q=Math.sin(q)*43758.5453; return q-Math.floor(q); };
  const a=h(ix,iz), b=h(ix+1,iz), c=h(ix,iz+1), d=h(ix+1,iz+1);
  return (a+(b-a)*ux)+((c+(d-c)*ux)-(a+(b-a)*ux))*uz;
}
export function dryGrassTex(){
  const c=document.createElement('canvas'); c.width=c.height=512;
  const g=c.getContext('2d');
  const t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.generateMipmaps=false; t.minFilter=THREE.LinearFilter;
  t.colorSpace=THREE.SRGBColorSpace;
  loader.load('./assets/textures/grass_color.jpg', (lt)=>{
    g.drawImage(lt.image,0,0,512,512);
    const d=g.getImageData(0,0,512,512);
    for(let i=0;i<d.data.length;i+=4){
      const l=(0.35*d.data[i]+0.5*d.data[i+1]+0.15*d.data[i+2])/255;
      const v=0.5+0.85*l;
      d.data[i]  =Math.min(255, 255*v);
      d.data[i+1]=Math.min(255, 255*v*0.93);
      d.data[i+2]=Math.min(255, 255*v*0.60);
    }
    g.putImageData(d,0,0);
    t.needsUpdate=true;
  });
  return t;
}
export function sailTex(){
  return canvasTex(128,(g,s)=>{
    g.fillStyle='#d8c9a4'; g.fillRect(0,0,s,s);
    for(let i=0;i<500;i++){
      g.fillStyle=`rgba(${140+Math.random()*60|0},${120+Math.random()*50|0},${85+Math.random()*40|0},0.25)`;
      g.fillRect(Math.random()*s, Math.random()*s, 2+Math.random()*8, 1+Math.random()*2);
    }
    g.strokeStyle='rgba(90,70,40,0.6)'; g.lineWidth=2;
    for(let x=0;x<s;x+=16){ g.beginPath(); g.moveTo(x,0); g.lineTo(x,s); g.stroke(); }
  });
}
export function shieldHideTex(){
  // ox-hide / figure-of-eight shield facing
  return canvasTex(128,(g,s)=>{
    g.fillStyle='#7a4a22'; g.fillRect(0,0,s,s);
    for(let i=0;i<220;i++){
      g.strokeStyle=`rgba(${60+Math.random()*70|0},${35+Math.random()*40|0},${15+Math.random()*20|0},0.4)`;
      g.lineWidth=1+Math.random()*2;
      g.beginPath();
      const y=Math.random()*s; g.moveTo(0,y); g.bezierCurveTo(s*0.3,y+8,s*0.6,y-8,s,y+4); g.stroke();
    }
  });
}
