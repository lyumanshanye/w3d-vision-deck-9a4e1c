// D2Q9 isothermal lattice Boltzmann flow, in lattice units. Row +y is lift-positive.
// The outer ring holds the inlet, outlet and free-slip ghost populations.
export const NX=226, NY=86, N=NX*NY, D=14, U=.09, BX=49.5, BY=(NY-1)/2, CHORD=2.35*D;
const EX=[0,1,0,-1,0,1,-1,-1,1], EY=[0,0,1,0,-1,1,1,-1,-1], W=[4/9,1/9,1/9,1/9,1/9,1/36,1/36,1/36,1/36];
export function thickness(s){return .9*(.2969*Math.sqrt(Math.max(s,0))-.126*s-.3516*s*s+.2843*s*s*s-.1036*s*s*s*s)} // NACA 0018
export class Flow {
 constructor(){
  this.f=new Float32Array(N*9);this.g=new Float32Array(N*9);this.ux=new Float32Array(N);this.uy=new Float32Array(N);this.rho=new Float32Array(N);this.mask=new Uint8Array(N);
  this.time=0;this.re=180;this.body='cylinder';this.aoa=0;this.history=[];this.histClock=0;this.lastPeaks=[];this.st=0;this.cl=0;this.cd=0;this.fxSmooth=0;this.fySmooth=0;
  this.configure('cylinder',180,0,true);
 }
 configure(body,re,aoa,reset=false){
  const sameSection=!reset&&body===this.body;
  this.body=body;this.re=re;this.aoa=aoa;this.length=body==='cylinder'?D:CHORD;
  this.nu=Math.hypot(U*this.length/re,.0044); // smooth grid-scale viscosity floor
  this.omega=1/(.5+3*this.nu);
  if(!sameSection){this.history=[];this.histClock=0;}this.lastPeaks=[];this.st=0;this.peakArmed=false;this.meanCl=this.cl;this.conditionStart=this.time;this.wakeMean=0;this.wakeVar=0;this.lastProbe=0;this.phaseMin=1e5;this.phaseMax=-1e5;this.phaseAmps=[];
  const a=aoa*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  for(let y=0;y<NY;y++) for(let x=0;x<NX;x++){
    let dx=x-BX,dy=y-BY,idx=y*NX+x,was=this.mask[idx],solid=false;
    if(body==='cylinder')solid=dx*dx+dy*dy<=D*D/4;
    else {let j=(c*dx-s*dy)/CHORD+.32,k=(s*dx+c*dy)/CHORD;solid=j>=0&&j<=1&&Math.abs(k)<=thickness(j)}
    this.mask[idx]=solid?1:0;
    if(reset||was!==this.mask[idx]){
      let u=U,v=0;
      if(reset){ // A small asymmetric initial perturbation breaks exact lattice symmetry.
        const rr=dx*dx+dy*dy,h=(D*D/4)/Math.max(D*D/4,rr);
        u=U*(1-h*(dx*dx-dy*dy)/Math.max(1,rr));v= -U*h*2*dx*dy/Math.max(1,rr)+.012*Math.exp(-((dx-1.2*D)**2+dy*dy)/(D*D));
      }
      if(solid){u=0;v=0}
      this.ux[idx]=u;this.uy[idx]=v;this.rho[idx]=1;
      for(let d=0;d<9;d++){let eu=EX[d]*u+EY[d]*v;this.f[d*N+idx]=this.g[d*N+idx]=W[d]*(1+3*eu+4.5*eu*eu-1.5*(u*u+v*v));}
    }
  }
  if(reset){this.time=0;this.fxSmooth=0;this.fySmooth=0;this.meanCl=0;this.cl=0;this.cd=0;}
 }
 step(){
  const f=this.f,g=this.g,m=this.mask,om=this.omega,om1=1-om,ux=this.ux,uy=this.uy,rd=this.rho;
  let fx=0,fy=0;
  for(let y=1;y<NY-1;y++){
    const end=(y+1)*NX-1;
    for(let k=y*NX+1;k<end;k++){
      const a=f[k], b=f[k+N-1], c=f[k+2*N-NX], d=f[k+3*N+1], e=f[k+4*N+NX], h=f[k+5*N-NX-1], j=f[k+6*N-NX+1], l=f[k+7*N+NX+1], p=f[k+8*N+NX-1];
      if(m[k]){
        // Full-way bounce back; integrate the exchanged momentum on all links.
        g[k]=a;g[k+N]=d;g[k+2*N]=e;g[k+3*N]=b;g[k+4*N]=c;g[k+5*N]=l;g[k+6*N]=p;g[k+7*N]=h;g[k+8*N]=j;
        fx+=2*(b-d+h-j-l+p);fy+=2*(c-e+h+j-l-p);ux[k]=uy[k]=0;rd[k]=1;continue;
      }
      const r=a+b+c+d+e+h+j+l+p,ir=1/r,u=(b-d+h-j-l+p)*ir,v=(c-e+h+j-l-p)*ir;
      const t=1-1.5*(u*u+v*v),x=3*u,z=3*v,plus=x+z,minus=z-x,r9=r*om/9,r36=r9*.25;
      const tx=t+.5*x*x,ty=t+.5*z*z,tp=t+.5*plus*plus,tm=t+.5*minus*minus;
      g[k]=om1*a+4*r9*t;
      g[k+N]=om1*b+r9*(tx+x);g[k+2*N]=om1*c+r9*(ty+z);g[k+3*N]=om1*d+r9*(tx-x);g[k+4*N]=om1*e+r9*(ty-z);
      g[k+5*N]=om1*h+r36*(tp+plus);g[k+6*N]=om1*j+r36*(tm+minus);g[k+7*N]=om1*l+r36*(tp-plus);g[k+8*N]=om1*p+r36*(tm-minus);
      ux[k]=u;uy[k]=v;rd[k]=r;
    }
  }
  // Non-equilibrium extrapolation at the velocity inlet. At the exit, extrapolate
  // the wake and absorb the incoming area-averaged acoustic characteristic.
  let rb=0,ub=0;for(let row=1;row<NY-1;row++){const k=(row+1)*NX-2;rb+=rd[k];ub+=ux[k];}rb/=NY-2;ub/=NY-2;
  const cs=.57735026919,outDr=.5*((ub-U)/cs-(rb-1)),outDu=-cs*outDr;
  for(let y=1;y<NY-1;y++){
    let k=y*NX,ko=k+NX-1,r=rd[k+1],u=ux[k+1],v=uy[k+1],rout=rd[ko-1];
    for(let n=0;n<9;n++){
      const eu=EX[n]*u+EY[n]*v,ev=EX[n]*U;
      g[n*N+k]=g[n*N+k+1]+W[n]*r*(3*(ev-eu)+4.5*(ev*ev-eu*eu)-1.5*(U*U-u*u-v*v));
      const ou=ux[ko-1],ov=uy[ko-1],ae=EX[n]*ou+EY[n]*ov,be=ae+EX[n]*outDu;
      g[n*N+ko]=g[n*N+ko-1]+W[n]*((rout+outDr)*(1+3*be+4.5*be*be-1.5*((ou+outDu)**2+ov*ov))-rout*(1+3*ae+4.5*ae*ae-1.5*(ou*ou+ov*ov)));
    }
    ux[k]=U;uy[k]=0;rd[k]=r;ux[ko]=ux[ko-1]+outDu;uy[ko]=uy[ko-1];rd[ko]=rout+outDr;
  }
  const mirror=[0,1,4,3,2,8,7,6,5];
  for(let n=0;n<9;n++){
    let a=n*N,b=mirror[n]*N;
    g.set(g.subarray(b+NX,b+NX*2),a);g.set(g.subarray(b+N-2*NX,b+N-NX),a+N-NX);
  }
  this.f=g;this.g=f;this.time++;
  // A short low-pass removes lattice-scale impulses, not the shedding cycle.
  this.fxSmooth+=.025*(fx-this.fxSmooth);this.fySmooth+=.025*(fy-this.fySmooth);
  this.cl=2*this.fySmooth/(U*U*this.length);this.cd=2*this.fxSmooth/(U*U*this.length);
  if(++this.histClock>=8){
    this.histClock=0; const t=this.time;
    const H=this.history;H.push([t,this.cl,this.cd,this.st]);if(H.length>520)H.shift();
    this.meanCl+=.013*(this.cl-this.meanCl);
    const probe=this.uy[Math.round(BY)*NX+Math.min(NX-2,Math.round(BX+2.35*this.length))]/U;
    this.wakeMean+=.023*(probe-this.wakeMean);this.wakeVar+=.023*((probe-this.wakeMean)**2-this.wakeVar);
    let q=H.length-1;
    this.phaseMin=Math.min(this.phaseMin,probe);this.phaseMax=Math.max(this.phaseMax,probe);
    if(q>=2&&this.time-this.conditionStart>2.2*this.length/U&&this.wakeVar>.00049){
      // Hysteretic rising crossings of the transverse wake velocity, with interpolation.
      const amplitude=.025;
      if(probe<this.wakeMean-amplitude)this.peakArmed=true;
      if(this.peakArmed&&probe>this.wakeMean+amplitude){
        let ct=t-8*Math.max(0,Math.min(1,(probe-this.wakeMean-amplitude)/(probe-this.lastProbe+1e-12)));
        let peaks=this.lastPeaks;
        if(!peaks.length||ct-peaks[peaks.length-1]>1.2*this.length/U){peaks.push(ct);if(peaks.length>5)peaks.shift();this.phaseAmps.push(this.phaseMax-this.phaseMin);if(this.phaseAmps.length>4)this.phaseAmps.shift();this.phaseMin=this.phaseMax=probe;}
        this.peakArmed=false;
      }
    }
    this.lastProbe=probe;let pk=this.lastPeaks;
    if(pk.length>=3&&this.wakeVar>.00049&&this.time-pk[pk.length-1]<13*this.length/U){
      let vals=[];for(let j=1;j<pk.length;j++)vals.push(pk[j]-pk[j-1]);vals.sort((a,b)=>a-b);let mid=(vals.length-1)/2,period=(vals[Math.floor(mid)]+vals[Math.ceil(mid)])/2;
      const last=pk.length-1,am=this.phaseAmps,amLast=am[am.length-1];
      const sustained=amLast>.08&&amLast>.48*am[am.length-2]&&(pk[last]-pk[last-1])>period*.63&&(pk[last]-pk[last-1])<period*1.59;
      this.st=sustained&&this.time-pk[last]<1.6*period?this.length/(U*period):0;
    }else this.st=0;
  }
 }
}
