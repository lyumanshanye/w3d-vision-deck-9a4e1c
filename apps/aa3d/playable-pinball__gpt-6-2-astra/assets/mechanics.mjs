/* Table space: x across the cabinet, z downhill. Fixed 300 Hz contact solver.
   The steel ball rolls, without slip, on a 6.7-degree inclined bed. */
export const R=.228,C=-.47,DT=1/300, TILT=.117, G=115, GZ=G*Math.sin(TILT)*5/7, GY=G*Math.cos(TILT)*5/7;
export const PIV=[C-2.32,C+2.32], FZ=5.12, FL=1.99, REST=.48, UP=-.60;
export const POP=[[-1.89,-3.30],[.57,-3.80],[-.31,-1.55]];
export const BANK=[[2.03,-1.59],[2.92,-1.09]],TA=.51;
export const SLING=[[[-4.28,2.08],[-2.61,3.98],[-3.86,3.23]]];
SLING.push(SLING[0].map(([x,z])=>[2*C-x,z]));
export const GUIDE=[[[-5.12,2.94],[-4.65,3.98],[PIV[0]+.077,FZ-.135]]];
GUIDE.push(GUIDE[0].map(([x,z])=>[2*C-x,z]));
export const BOUND=[[-5.12,7.64],[-5.12,-5.79]];
for(let i=1;i<=12;i++){let a=Math.PI+i*Math.PI/24;BOUND.push([-3.48+1.64*Math.cos(a),-5.79+1.64*Math.sin(a)]);}
BOUND.push([2.61,-7.43]);
for(let i=1;i<=20;i++){let a=-Math.PI/2+i*Math.PI/40;BOUND.push([2.61+2.51*Math.cos(a),-4.92+2.51*Math.sin(a)]);}
BOUND.push([5.12,7.64]);
export const DIV=[[4.16,7.6],[4.16,-4.69]];
export const POSTS=[[-2.64,-6.22],[-.92,-6.24],[1.16,-6.28]];
const rp=[[-3.14,.018,1.39],[-3.94,.38,.06],[-4.30,.91,-1.65],[-4.28,1.23,-3.64],[-3.93,1.38,-4.83],[-3.17,1.41,-5.55],[-2.22,1.23,-5.73],[-1.33,.94,-5.55],[-.66,.51,-5.09],[-.28,.075,-4.55]];
export const track=[];let length=0;
for(let i=0;i<rp.length-1;i++)for(let j=0;j<=(i===rp.length-2?24:23);j++){
 let t=j/24,p0=rp[Math.max(0,i-1)],p1=rp[i],p2=rp[i+1],p3=rp[Math.min(rp.length-1,i+2)];
 let q=[0,1,2].map(k=>.5*(2*p1[k]+(-p0[k]+p2[k])*t+(2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t*t+(-p0[k]+3*p1[k]-3*p2[k]+p3[k])*t*t*t));
 let last=track.at(-1);if(last)length+=Math.hypot(q[0]-last.x,q[1]-last.h,q[2]-last.z);track.push({x:q[0],h:q[1],z:q[2],s:length});
}
export const TRACKLEN=length;
for(let i=0;i<track.length;i++){
 let p=track[i],a=track[Math.max(0,i-1)],b=track[Math.min(track.length-1,i+1)],l=b.s-a.s;
 p.tx=(b.x-a.x)/l;p.th=(b.h-a.h)/l;p.tz=(b.z-a.z)/l;let n=Math.hypot(p.tx,p.tz);p.nx=-p.tz/n;p.nz=p.tx/n;
}
export function trackAt(s){
 if(s<=0)return track[0];if(s>=length)return track.at(-1);
 let i=0,j=track.length-1;while(j-i>1){let k=(i+j)>>1;if(track[k].s>s)j=k;else i=k;}
 let a=track[i],b=track[j],f=(s-a.s)/(b.s-a.s),p={s};for(let k of ['x','z','h','tx','tz','th','nx','nz'])p[k]=a[k]+(b[k]-a[k])*f;return p;
}
const staticSeg=[];
function seg(a,b,r,e,kind='wall',id=0){let x=b[0]-a[0],z=b[1]-a[1];staticSeg.push({x:a[0],z:a[1],dx:x,dz:z,l2:x*x+z*z,r,e,kind,id});}
function line(p,r,e,kind,id){for(let i=1;i<p.length;i++)seg(p[i-1],p[i],r,e,kind,id);}
line(BOUND,.048,.58);line(DIV,.053,.47);for(let p of GUIDE)line(p,.118,.4);
SLING.forEach((p,i)=>line([...p,p[0]],.139,.73,'sling',i));
POSTS.forEach(p=>seg(p,p,.142,.65));
// The raised lamp cups and the supports below the bridge are solid as well.
for(let p of [[-4.91,-3.41],[3.96,-2.70],[-4.92,.87],[4.03,.93],[2.68,-5.62],[-3.66,-6.73]])seg(p,p,.106,.55);
for(let s of [1.23,3.18,5.03,6.37,8.17]){let q=trackAt(s),k=s<1.3?-.39:.30,p=[q.x+q.nx*k,q.z+q.nz*k];seg(p,p,.08,.51);}
for(let sign of [-1,1]){let points=track.filter((p,i)=>i%4===0&&p.h<2*R&&i<track.length/2).map(p=>[p.x+sign*.485*p.nx,p.z+sign*.485*p.nz]);line(points,.043,.4);}
export const SHOOTX=4.65,SHOOTZ=6.64;
export class Mechanics{
 constructor(event=()=>{}){this.event=event;this.mode='attract';this.clock=0;this.start('attract');}
 start(mode='player'){
  this.mode=mode;this.score=0;this.ball=1;this.ballLeft=2;this.mult=1;this.gameover=false;this.controls=[false,false];this.angles=[REST,REST];this.omega=[0,0];this.popHit=[-9,-9,-9];this.slingHit=[-9,-9];this.bankHit=[0,0];this.bankReset=0;this.inputCharge=false;this.charge=0;this.demoRound=0;this.demoReact=[0,0];this.demoHold=[0,0];this.setReady();
 }
 setReady(){this.state='ready';this.x=SHOOTX;this.z=SHOOTZ;this.h=R;this.vx=0;this.vz=0;this.vh=0;this.bankHit=[0,0];this.bankReset=0;this.mult=1;this.charge=0;this.inputCharge=false;this.wait=0;this.stateT=0;this.roll=0;this.rampCD=0;this.serveT=0;this.lastContact=-9;this.shotT=0;this.inLane=true;this.gate=0;this.rampS=0;this.flipNum=0;this.idleTime=0;this.searchX=SHOOTX;this.searchZ=SHOOTZ;}
 get inPlay(){return this.state==='field'||this.state==='ramp';}
 setCharge(on){if(this.state!=='ready')return;if(on){this.inputCharge=true;}else if(this.inputCharge){this.inputCharge=false;this.launch(this.charge);} }
 launch(strength){
  if(this.state!=='ready')return;this.state='field';this.stateT=0;this.vx=0;this.vz=-(20.2+11*strength);this.z=SHOOTZ;this.h=R;this.shotT=0;this.serveT=this.clock;this.launchPower=strength;this.event('launch',0,strength);this.inputCharge=false;this.charge=0;
 }
 award(type,base,id){let v=base*this.mult;this.score+=v;this.event(type,v,id);}
 drain(){this.state='drain';this.stateT=0;this.vx*=.42;this.vz=Math.max(1.4,this.vz*.41);this.vh=-.7;this.event('drain',0,this.ball);}
 controlDemo(dt){
  if(this.state==='ready'){this.wait+=dt;if(this.wait>.24){this.inputCharge=true;if(this.wait>.24+.98*this.demoPower())this.launch(this.demoPower());}return;}
  if(!this.inPlay){this.controls=[false,false];return;}
  for(let i=0;i<2;i++){
   this.demoHold[i]-=dt;this.demoReact[i]-=dt;
   const s=i===0?1:-1,d=(this.x-PIV[i])*s;
   const fl=FZ+Math.max(0,d)*Math.tan(REST)-R-.17;
   if(d>-.32&&d<FL+.24&&this.vz>-.8&&this.z>fl-Math.max(0,this.vz)*.039&&this.z<fl+.28&&this.demoReact[i]<=0){this.demoHold[i]=.13;this.demoReact[i]=.26;this.flipNum++;}
   this.controls[i]=this.demoHold[i]>0;
  }
 }
 demoPower(){return [.2275,.3985,.727,.175,.946][this.demoRound%5];}
 step(dt=DT){
  this.clock+=dt;this.stateT+=dt;this.shotT+=dt;this.rampCD=Math.max(0,this.rampCD-dt);this.gate=Math.max(0,this.gate-dt*3);
  if(this.mode==='attract')this.controlDemo(dt);
  for(let i=0;i<2;i++){
   let a=this.angles[i],to=this.controls[i]?UP:REST,old=a;
   a+=Math.sign(to-a)*Math.min(Math.abs(to-a),dt*(this.controls[i]?15.6:9.1));this.angles[i]=a;this.omega[i]=(a-old)/dt;
   if(old===REST&&a!==REST)this.event('flip',0,i);
  }
  if(this.bankReset>0){this.bankReset-=dt;if(this.bankReset<=0){if(this.state==='field'&&BANK.some(([x,z])=>Math.hypot(this.x-x,this.z-z)<.79))this.bankReset=.1;else{this.bankHit=[0,0];this.event('resetTargets',0,0);}}}
  if(this.state==='ready'){if(this.inputCharge)this.charge=Math.min(1,this.charge+dt/.98);this.z=SHOOTZ+this.charge*.46;return;}
  if(this.state==='over'){if(this.mode==='attract'&&this.stateT>1.1){let round=this.demoRound;this.start('attract');this.demoRound=round+1;this.event('newball',0,1);}return;}
  if(this.state==='drain'){
   this.vh-=26*dt;this.h+=this.vh*dt;if(this.h<=-1.12){this.h=-1.12;this.vh=0;this.vx*=Math.exp(-16*dt);this.vz*=Math.exp(-16*dt);}this.z+=this.vz*dt*.6;this.x+=this.vx*dt*.6;
   if(this.stateT>.97){if(this.ball>=3){this.gameover=true;this.state='over';this.stateT=0;this.vx=this.vh=this.vz=0;this.event('over',this.score,this.ball);}else{this.ball++;this.ballLeft=3-this.ball;this.demoRound++;this.setReady();this.event('newball',0,this.ball);}}return;
  }
  if(this.state==='ramp'){
   const p=trackAt(this.rampS);this.rampV+=(GZ*p.tz-GY*p.th-.085*this.rampV)*dt;this.rampS+=this.rampV*dt;this.offset*=Math.exp(-1.1*dt);let q=trackAt(this.rampS);
   this.x=q.x+q.nx*this.offset;this.z=q.z+q.nz*this.offset;this.h=q.h+R;this.vx=q.tx*this.rampV;this.vz=q.tz*this.rampV;this.vh=q.th*this.rampV;
   if(this.rampS>=length||this.rampS<0){this.state='field';this.rampCD=.28;if(this.rampS<0){this.h=R;this.vh=0;}if(this.rampS>=length)this.award('ramp',1000,0);}
   return;
  }
  const ox=this.x,oz=this.z;this.vz+=GZ*dt;let vv=Math.hypot(this.vx,this.vz),drag=Math.max(0,1-dt*(.078+.12/Math.max(.2,vv)));this.vx*=drag;this.vz*=drag;
  // Sphere travels < 0.11 units per substep, less than half its radius.
  this.x+=this.vx*dt;this.z+=this.vz*dt;
  // Short free flight off the return wire, with a dissipative landing on the bed.
  if(this.h>R||this.vh>0){this.vh-=G*Math.cos(TILT)*dt;this.h+=this.vh*dt;if(this.h<=R){this.h=R;this.vh=this.vh< -1.2?-this.vh*.11:0;}}else{this.h=R;this.vh=0;}
  let entry=track[0];if(!this.rampCD){let dx=this.x-entry.x,dz=this.z-entry.z,s=dx*entry.tx+dz*entry.tz,so=(ox-entry.x)*entry.tx+(oz-entry.z)*entry.tz,lat=dx*entry.nx+dz*entry.nz;
   if(so<=0&&s>0&&Math.abs(lat)<.485-R+.065){this.state='ramp';this.rampS=s;this.rampV=Math.max(.1,this.vx*entry.tx+this.vz*entry.tz);this.offset=lat;this.event('rampEntry',0,0);return;}}
  if(this.inLane&&this.z< -4.72){this.gate=1;if((this.x-4.12)*(-.6265)+(this.z+4.66)*(-.7794)>R+.042)this.inLane=false;}
  for(let iteration=0;iteration<3;iteration++){
   for(let o of staticSeg){let dx=this.x-o.x,dz=this.z-o.z,t=o.l2?Math.max(0,Math.min(1,(dx*o.dx+dz*o.dz)/o.l2)):0;
    dx-=t*o.dx;dz-=t*o.dz;let rr=R+o.r,dd=dx*dx+dz*dz;if(dd>=rr*rr)continue;
    let l=Math.sqrt(dd)||.00001,nx=dx/l,nz=dz/l,imp=this.hit(nx,nz,rr-l,o.e,0,0,.032);
    if(o.kind==='sling'&&imp>1.3&&this.clock-this.slingHit[o.id]>.18&&this.z<4.2&&((o.id===0&&nx>.25)||(o.id===1&&nx<-.25))){this.vx+=nx*4.1;this.vz+=nz*4.1;this.slingHit[o.id]=this.clock;this.event('sling',0,o.id);}
    else if(imp>3.8&&this.clock-this.lastContact>.07){this.lastContact=this.clock;this.event('rail',0,imp);}
   }
   for(let i=0;i<3;i++){
    let dx=this.x-POP[i][0],dz=this.z-POP[i][1],rr=R+.639,dd=dx*dx+dz*dz;if(dd>=rr*rr)continue;let l=Math.sqrt(dd)||.0001,nx=dx/l,nz=dz/l;let imp=this.hit(nx,nz,rr-l,.66,0,0,.035);
    if(imp>.38&&this.clock-this.popHit[i]>.095){let speed=nx*this.vx+nz*this.vz,boost=Math.max(2.6,10.7-speed*.24);this.vx+=nx*boost;this.vz+=nz*boost;this.popHit[i]=this.clock;this.award('pop',100,i);}
   }
   for(let i=0;i<2;i++){
    if(!this.bankHit[i]){
     let cx=BANK[i][0],cz=BANK[i][1],ux=Math.cos(TA),uz=Math.sin(TA),t=Math.max(-.435,Math.min(.435,(this.x-cx)*ux+(this.z-cz)*uz));let dx=this.x-cx-t*ux,dz=this.z-cz-t*uz,l=Math.hypot(dx,dz),rr=R+.085;
     if(l<rr){let nx=dx/(l||1),nz=dz/(l||1),imp=this.hit(nx,nz,rr-l,.52,0,0,.045);if(imp>.25){this.bankHit[i]=1;this.award('target',250,i);if(this.bankHit[1-i]){this.mult=Math.min(5,this.mult+1);this.bankReset=2.35;this.event('bank',0,this.mult);}}}
    }
    let side=i===0?1:-1,a=this.angles[i],ux=side*Math.cos(a),uz=Math.sin(a),t=Math.max(0,Math.min(FL,(this.x-PIV[i])*ux+(this.z-FZ)*uz));
    let dx=this.x-PIV[i]-t*ux,dz=this.z-FZ-t*uz,l=Math.hypot(dx,dz),rad=.263-.102*t/FL,rr=R+rad;
    if(l<rr){let nx=dx/(l||1),nz=dz/(l||1);const da=this.omega[i]*side,ra=t*ux+nx*rad,rb=t*uz+nz*rad;
     let imp=this.hit(nx,nz,rr-l,Math.abs(this.omega[i])>1?.60:.23,-da*rb,da*ra,.12);if(imp>3&&this.clock-this.lastContact>.08){this.lastContact=this.clock;this.event('rubber',0,imp);}}
   }
   // The top shooter gate yields upwards; its inclined face rejects re-entry.
   if(!this.inLane&&this.gate<.75&&this.x>3.84&&this.z> -5.82&&this.z< -4.37){const ax=4.12,az=-4.66,dx=1.07,dz=-.86,t=Math.max(0,Math.min(1,((this.x-ax)*dx+(this.z-az)*dz)/(dx*dx+dz*dz)));
    let bx=this.x-ax-t*dx,bz=this.z-az-t*dz,l=Math.hypot(bx,bz);if(l<R+.032)this.hit(bx/(l||1),bz/(l||1),R+.032-l,.38,0,0,.16);}
  }
  vv=Math.hypot(this.vx,this.vz);if(vv>32){this.vx*=32/vv;this.vz*=32/vv;}
  // Ordinary catches are never disturbed. An idle-ball search is a last-resort
  // mechanical kick, not a teleport, if a non-flipper contact ever holds a ball.
  if(vv<.46&&Math.hypot(this.x-this.searchX,this.z-this.searchZ)<.105){
   const cradled=this.controls.some((held,i)=>held&&Math.hypot(this.x-PIV[i],this.z-FZ)<FL+.48);
   if(!cradled)this.idleTime+=dt;else this.idleTime=0;
   if(this.idleTime>1.75){this.vx=(this.x<C?1:-1)*3.5;this.vz=-4.7;this.idleTime=0;this.event('search',0,0);}
  }else{this.idleTime=0;this.searchX=this.x;this.searchZ=this.z;}
  if(this.z>6.62&&this.x<4.13)this.drain();
  else if(this.z>SHOOTZ&&this.x>4.15&&this.vz>0){this.state='ready';this.stateT=0;this.x=SHOOTX;this.z=SHOOTZ;this.vx=this.vz=this.vh=0;this.h=R;this.inLane=true;this.inputCharge=false;this.charge=0;this.wait=0;this.gate=0;this.idleTime=0;this.event('replunge',0,0);}
 }
 hit(nx,nz,d,e,sx,sz,fr){
  if(nx*nx+nz*nz<.01){let l=Math.hypot(this.vx-sx,this.vz-sz);nx=l?(sx-this.vx)/l:0;nz=l?(sz-this.vz)/l:-1;}
  this.x+=nx*(d+.000018);this.z+=nz*(d+.000018);let vx=this.vx-sx,vz=this.vz-sz,vn=vx*nx+vz*nz;if(vn>=0)return 0;
  let j=-(1+(vn<-.9?e:0))*vn,vt=-vx*nz+vz*nx,jt=Math.sign(vt)*Math.min(Math.abs(vt),j*fr);
  this.vx+=j*nx+nz*jt;this.vz+=j*nz-nx*jt;return -vn;
 }
}
