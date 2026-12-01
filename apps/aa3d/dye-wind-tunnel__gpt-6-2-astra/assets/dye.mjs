import {NX,NY,N,BY,D,U} from './flow.mjs';
// MacCormack semi-Lagrangian transport of three independent passive scalars.
// A monotonic limiter prevents negative concentrations and ringing at dye edges.
export const SCALE=3,DX=(NX-1)*SCALE+1,DY=(NY-1)*SCALE+1,DN=DX*DY;
export class Dyes {
 constructor(){
   this.c=new Float32Array(DN*3);this.pred=new Float32Array(DN*3);this.next=new Float32Array(DN*3);
   this.sx=new Float32Array(DN);this.sy=new Float32Array(DN);this.source=new Int32Array(DN);
   this.rake=new Float32Array(DY*3);
 }
 injection(t){
   const gauss=(x,s)=>Math.exp(-.5*x*x/(s*s));
   for(let k=0;k<DY;k++){
    const y=(k/SCALE-BY)/D;
    for(let c=0;c<3;c++){
      let d=c===0?y:c===2?-y:Math.abs(y);
      const e=.012*Math.sin(t*.014+c*2)+.007*Math.sin(t*.023-c);
      const pulse=.91+.09*Math.sin(.032*t+2*c)+.045*Math.cos(t*.087+9*y);
      let val=c===1? .91*gauss(d-.085-e,.037)+.67*gauss(d-.185+e,.031)+.55*gauss(y+e,.044)+.12*gauss(d,.22):
        1.0*gauss(d-.395-e,.062)+.8*gauss(d-.62+e,.034)+.48*gauss(d-.78-e,.029)+.8*gauss(d-1.10+e,.044)+.30*gauss(d-1.26-e,.03)+.15*gauss(d-.53,.23);
      this.rake[k*3+c]=Math.min(1,pulse*val);
    }
   }
 }
 step(flow,dt){
   const ux=flow.ux,uy=flow.uy,old=this.c,P=this.pred,A=this.next,sx=this.sx,sy=this.sy,S=this.source;
   this.injection(flow.time);const speed=dt*SCALE;
   for(let y=0;y<DY;y++){
     const v=y/SCALE,iy=Math.min(NY-2,v|0),fy=v-iy,off=iy*NX;
     for(let x=0,n=y*DX;x<DX;x++,n++){
       let u=x/SCALE,ix=Math.min(NX-2,u|0),fx=u-ix,i=off+ix;
       const a=(1-fx)*(1-fy),b=fx*(1-fy),c=(1-fx)*fy,d=fx*fy;
       let vx=speed*(a*ux[i]+b*ux[i+1]+c*ux[i+NX]+d*ux[i+NX+1]),vy=speed*(a*uy[i]+b*uy[i+1]+c*uy[i+NX]+d*uy[i+NX+1]);
       sx[n]=vx;sy[n]=vy;
       let xx=Math.max(0,Math.min(DX-1.00001,x-vx)),yy=Math.max(0,Math.min(DY-1.00001,y-vy)),j=(xx|0)+(yy|0)*DX;S[n]=j;
       let x1=xx-(xx|0),y1=yy-(yy|0),w0=(1-x1)*(1-y1),w1=x1*(1-y1),w2=(1-x1)*y1,w3=x1*y1;
       for(let ch=0;ch<3;ch++,j+=DN) P[n+ch*DN]=old[j]*w0+old[j+1]*w1+old[j+DX]*w2+old[j+DX+1]*w3;
     }
   }
   for(let y=0;y<DY;y++)for(let x=0,n=y*DX;x<DX;x++,n++){
     let xx=Math.max(0,Math.min(DX-1.00001,x+sx[n])),yy=Math.max(0,Math.min(DY-1.00001,y+sy[n])),i=(xx|0)+(yy|0)*DX;
     let x1=xx-(xx|0),y1=yy-(yy|0),w0=(1-x1)*(1-y1),w1=x1*(1-y1),w2=(1-x1)*y1,w3=x1*y1;
     for(let ch=0,j=S[n],k=n;ch<3;ch++,j+=DN,k+=DN,i+=DN){
       let rev=P[i]*w0+P[i+1]*w1+P[i+DX]*w2+P[i+DX+1]*w3;
       let val=P[k]+.5*(old[k]-rev),lo=Math.min(old[j],old[j+1],old[j+DX],old[j+DX+1]),hi=Math.max(old[j],old[j+1],old[j+DX],old[j+DX+1]);
       A[k]=x<4?this.rake[y*3+ch]:Math.max(lo,Math.min(hi,val))*.99978;
     }
   }
   this.next=old;this.c=A;
 }
 fillUniform(){this.injection(0);for(let c=0;c<3;c++)for(let y=0;y<DY;y++)this.c.fill(this.rake[y*3+c],c*DN+y*DX,c*DN+(y+1)*DX);}
 pack(data){const c=this.c;for(let n=0,i=0;n<DN;n++){data[i++]=Math.min(255,c[n]*255+.5);data[i++]=Math.min(255,c[n+DN]*255+.5);data[i++]=Math.min(255,c[n+2*DN]*255+.5);data[i++]=255;}}
 unpack(data){for(let n=0,i=0;n<DN;n++,i+=4){this.c[n]=data[i]/255;this.c[n+DN]=data[i+1]/255;this.c[n+2*DN]=data[i+2]/255;}}
}
// Encode dimensionless signed curl & static pressure, plus both velocity components.
export function encodeField(sim,out){
 const V=sim.uy,Ux=sim.ux,L=sim.length,rho=sim.rho;
 let ref=0;for(let y=1;y<NY-1;y++)ref+=rho[y*NX+2];ref/=(NY-2);
 for(let y=0;y<NY;y++)for(let x=0,k=y*NX;x<NX;x++,k++){
   let vorticity=0;
   if(x>0&&y>0&&x<NX-1&&y<NY-1)vorticity=(V[k+1]-V[k-1]-Ux[k+NX]+Ux[k-NX])*.5*L/U;
   const cp=(rho[k]-ref)*(2/3)/(U*U);
   out[k*4]=Math.round(127.5+127*Math.max(-1,Math.min(1,vorticity/5)));
   out[k*4+1]=Math.round(127.5+127*Math.max(-1,Math.min(1,cp/4)));
   out[k*4+2]=Math.round(127.5+127*Math.max(-1,Math.min(1,Ux[k]/(2.5*U))));
   out[k*4+3]=Math.round(127.5+127*Math.max(-1,Math.min(1,V[k]/(2*U))));
 }
}
