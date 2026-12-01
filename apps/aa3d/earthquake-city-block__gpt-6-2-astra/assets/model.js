// All distances in the solver are metres; accelerations are m/s².
export const G=9.80665, DT=1/120, END=32, N=Math.round(END/DT)+1, CAP=1.8, MU=.085;
export const specs=[
 {name:'Mercer Works',stories:3,periodS:.28,zeta:.06,system:'Brick shear walls',height:11.1,note:'Short, stiff masonry walls track the high-frequency part of the input.'},
 {name:'Linden Court',stories:7,periodS:.58,zeta:.05,system:'Infilled concrete frame',height:23.1,note:'Masonry infill stiffens this compact apartment block.'},
 {name:'Arcade House',stories:12,periodS:1.12,zeta:.045,system:'Open ground-story frame',height:40.8,note:'An open parking level concentrates 64% of the roof motion in the first story.'},
 {name:'Terrace Exchange',stories:20,periodS:1.55,zeta:.045,system:'Setback moment frame',height:72,note:'A flexible moment frame carries the stepped office floors.'},
 {name:'Meridian Tower',stories:36,periodS:2.45,zeta:.04,system:'Core and outrigger',height:129.6,note:'The central core ties the perimeter columns into a slower lateral mode.'},
 {name:'Apex Tower',stories:60,periodS:3.65,zeta:.03,system:'Braced tube with roof TMD',height:216,note:'A suspended mass in the crown moves relative to the roof, taking energy out of its first mode.'}
];
const twopi=Math.PI*2;
// Smoothly windowed wave packets. Differentiate displacement twice to keep
// displacement, velocity and acceleration compatible (no integration drift).
const packets=[ // onset, duration, period, acceleration amplitude, phase
 [0.03,8.6,.28,.42,.8],[.5,11.1,.48,.35,2.3],[.64,10,.59,.34,-.4],
 [.0,10.5,1.13,.49,.6],[1.75,12.9,.96,.34,1.8],
 [.4,15.2,1.55,.21,3.2],[2.05,19,2.28,.19,2.2],
 [0,27.5,3.65,.24,-.6],[5.4,10.1,.19,.27,2.1],
 [4.35,13.8,.77,.22,4.3],[6.2,12.8,.345,.22,1.3],
 [8.13,11.7,1.85,.20,.9],[13.7,8.7,.52,.17,.7],
 [14.1,10.9,.89,.14,-2.4],[16.7,9.2,.32,.14,3.1],[17.6,9.8,1.29,.15,1.9]
];
const ground=new Float64Array(N),disp=new Float64Array(N);
for(let i=0;i<N;i++){
 const t=i*DT;
 for(const [a,l,T,p,ph] of packets){
  const s=t-a;if(s<=0||s>=l) continue;
  const w=twopi/T,h=twopi/l, S=Math.sin(w*s+ph),C=Math.cos(w*s+ph),env=(1-Math.cos(h*s))*.5;
  const amp=-p/(w*w);
  disp[i]+=amp*env*S;
  ground[i]+=amp*((.5*h*h*Math.cos(h*s)-env*w*w)*S+h*Math.sin(h*s)*w*C);
 }
}
function peak(a){let p=0;for(const x of a)p=Math.max(p,Math.abs(x));return p;}
const norm=peak(ground); for(let i=0;i<N;i++){ground[i]/=norm;disp[i]/=norm;}
// RK4 with the same interpolated base acceleration for every oscillator.
function single(T,zeta){
 let w=twopi/T,c=2*zeta*w,k=w*w,x=0,v=0,out=new Float64Array(N);
 for(let i=1;i<N;i++){
  const a=ground[i-1],b=ground[i],m=(a+b)/2,d=DT/2;
  const v1=v,f1=-c*v-k*x-a,v2=v+d*f1,f2=-c*v2-k*(x+d*v1)-m;
  const v3=v+d*f2,f3=-c*v3-k*(x+d*v2)-m,v4=v+DT*f3,f4=-c*v4-k*(x+DT*v3)-b;
  x+=DT/6*(v1+2*v2+2*v3+v4); v+=DT/6*(f1+2*f2+2*f3+f4);out[i]=x;
 }return out;
}
function coupled(){
 const {periodS:T,zeta}=specs[5],w=twopi/T,wd=w/(1+MU),zd=Math.sqrt(3*MU/(8*(1+MU))),cd=2*zd*wd,kd=wd*wd;
 const q=new Float64Array(N),u=new Float64Array(N);let x=[0,0,0,0];
 function rate([p,v,b,s],ag){let f=cd*(s-v)+kd*(b-p);return [v,-2*zeta*w*v-w*w*p-ag+MU*f,s,-f-ag];}
 for(let i=1;i<N;i++){
  let a=ground[i-1],b=ground[i],m=(a+b)*.5;
  let f1=rate(x,a),f2=rate(x.map((v,j)=>v+f1[j]*DT/2),m),f3=rate(x.map((v,j)=>v+f2[j]*DT/2),m),f4=rate(x.map((v,j)=>v+f3[j]*DT),b);
  x=x.map((v,j)=>v+DT*(f1[j]+2*f2[j]+2*f3[j]+f4[j])/6);q[i]=x[0];u[i]=x[2]-x[0];
 }return {q,u};
}
const linear=specs.map(s=>single(s.periodS,s.zeta)),dam=coupled();
const spectrum=[];for(let i=0;i<=180;i++){const T=.1+(4.9/180)*i;spectrum.push([T,peak(single(T,.05))*(twopi/T)**2]);}
export const periodDamper=specs[5].periodS*(1+MU);
export function experiment(magnitude,distanceKm){
 const pgaG=Math.min(1.15,.36*10**(.44*(magnitude-7.2))*(30/(distanceKm+12))**1.12),sc=pgaG*G;
 const scale=x=>x.map(v=>v*sc),responses=linear.map(scale),damped=scale(dam.q),travel=scale(dam.u);
 const acc=ground.map(v=>v*pgaG),base=scale(disp),spec=spectrum.map(([T,sa])=>[T,sa*pgaG]);
 let fail=N,failSign=1,first=responses[2],dy=4.2;
 for(let i=0;i<N;i++){if(Math.abs(first[i])*.64/dy*100>CAP){fail=i;failSign=Math.sign(first[i]);break;}}
 // Post-limit response is schematic: an irreversible loss of the first story,
 // arrest on the lower slab, and decaying residual vibration of the upper block.
 const col=new Float64Array(N),drifts=responses.map((r,j)=>r.map(v=>Math.abs(v)*(j===2?.64/dy:1.4/specs[j].height)*100));
 if(fail<N){
  const xf=first[fail],vf=fail>0?(xf-first[fail-1])/DT:0,dd=drifts[2][fail];
  for(let i=fail;i<N;i++){
   const s=(i-fail)*DT,f=Math.min(1,s/1.05),fall=f*f*(3-2*f);col[i]=fall;
   first[i]=xf+failSign*.61*fall+vf*.17*Math.sin(s/.17)*Math.exp(-2.3*s);
   drifts[2][i]=dd+(.61/dy*100)*fall;
  }
 }
 const peaks=responses.map(peak),peakD=peak(damped),driftPeaks=drifts.map(peak),damDrift=100*1.4*peakD/specs[5].height;
 return {pgaG,acc,base,responses,damped,travel,spec,failS:fail*DT,failSign,col,drifts,peaks,peakD,driftPeaks,damDrift,benefit:100*(1-peakD/peaks[5])};
}
export function at(a,t){let x=Math.min(N-1,Math.max(0,t/DT)),i=x|0;return a[i]+((a[Math.min(N-1,i+1)]-a[i])*(x-i));}
