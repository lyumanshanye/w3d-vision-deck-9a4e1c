import {NX,NY,D,BY} from './flow.mjs';
import {DX,DY,DN,SCALE} from './dye.mjs';
// Resolved material threads inside the dye: ordered Lagrangian parcels, sampled
// with midpoint back-to-back velocity interpolations, not instant streamlines.
const ring=1024,mask=ring-1;
const ys=[.318,.373,.43,.579,.626,.76,1.055,1.118,1.245,-.197,-.132,-.077,-.037,-.009,.024,.08,.132,.183,-.316,-.381,-.448,-.582,-.635,-.783,-1.06,-1.121,-1.25];
const num=ys.length*ring;
export class Threads {
 constructor(){this.p=new Float32Array(num*2);this.p.fill(-9);this.head=0;this.raster=new Uint8Array(DN);}
 step(sim,dt){
 const p=this.p,ux=sim.ux,uy=sim.uy;
 for(let j=0;j<num;j++){
  let x=p[j],y=p[j+num];if(x<0)continue;
  let ix=x|0,iy=y|0,fx=x-ix,fy=y-iy,k=ix+iy*NX,a=(1-fx)*(1-fy),b=fx*(1-fy),c=(1-fx)*fy,d=fx*fy;
  const mx=x+.5*dt*(ux[k]*a+ux[k+1]*b+ux[k+NX]*c+ux[k+NX+1]*d),my=y+.5*dt*(uy[k]*a+uy[k+1]*b+uy[k+NX]*c+uy[k+NX+1]*d);
  if(mx<1||mx>=NX-1||my<1||my>=NY-1){p[j]=-9;continue;}
  ix=mx|0;iy=my|0;fx=mx-ix;fy=my-iy;k=ix+iy*NX;a=(1-fx)*(1-fy);b=fx*(1-fy);c=(1-fx)*fy;d=fx*fy;
  x+=dt*(ux[k]*a+ux[k+1]*b+ux[k+NX]*c+ux[k+NX+1]*d);y+=dt*(uy[k]*a+uy[k+1]*b+uy[k+NX]*c+uy[k+NX+1]*d);
  p[j]=x>=NX-1||x<0||y<1||y>=NY-1?-9:x;p[j+num]=y;
 }
 // Four release times per field update, with the same small inlet fluctuation as the dye.
 for(let q=0;q<4;q++){
  this.head=(this.head+1)&mask;
  for(let j=0;j<ys.length;j++){
   let k=this.head+j*ring;const ch=j<9?0:j<18?1:2;
   p[k]=1.2+(3-q)*dt*.09/4;
   p[k+num]=BY+D*(ys[j]+.011*Math.sin((sim.time-(3-q)*dt/4)*.014+ch*2)+.006*Math.sin(sim.time*.023-ch));
  }
 }
 }
 pack(data){
  const out=this.raster;out.fill(0);const p=this.p;
  for(let j=0;j<ys.length;j++){
   const offset=j*ring;
   for(let i=0;i<ring;i++){
    if(i===this.head)continue;let k=offset+i,l=offset+((i+1)&mask),x=p[k],xx=p[l];if(x<0||xx<0)continue;
    let y=p[k+num],yy=p[l+num];x*=SCALE;y*=SCALE;let dx=xx*SCALE-x,dy=yy*SCALE-y;
    const len=Math.max(Math.abs(dx),Math.abs(dy));if(len>19)continue;
    let steps=Math.max(1,Math.ceil(len*1.38));dx/=steps;dy/=steps;
    let energy=(1-Math.max(0,len-6)/13)*(.66+.34*Math.cos(i*.072+j*.8))*232;
    for(let s=0;s<steps;s++,x+=dx,y+=dy){let a=x|0,b=y|0,idx=a+b*DX,fx=x-a,fy=y-b;
     const w=1-fx,v=1-fy;out[idx]=Math.max(out[idx],energy*w*v);out[idx+1]=Math.max(out[idx+1],energy*fx*v);out[idx+DX]=Math.max(out[idx+DX],energy*w*fy);out[idx+DX+1]=Math.max(out[idx+DX+1],energy*fx*fy);
    }
   }
  }
  for(let i=0;i<DN;i++)data[i*4+3]=out[i];
 }
}
