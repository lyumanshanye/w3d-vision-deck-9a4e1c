import {H} from './world.js';
const K=Math.PI/(2*1.18), MAX=1.8; // cosine acceleration profile, peak acceleration 1.18 m/s²
export class Lift{
 constructor(){this.reset()}
 reset(){this.pos=2*H;this.speed=0;this.dir=1;this.at=3;this.opening=0;this.doors='closed';this.requests=new Set([5,8,2]);this.leg=null;this.wait=.34;this.dwell=0}
 floor(){return Math.max(1,Math.min(8,Math.round(this.pos/H)+1))}
 motionDir(){return this.leg?(this.dir>0?'up':'down'):'idle'}
 ordered(){const v=[...this.requests];const first=this.leg?.to;const p=first||this.pos/H+1,dir=this.dir||1;const rest=v.filter(x=>x!==first);const a=rest.filter(x=>(x-p)*dir>=0).sort((a,b)=>(a-b)*dir);const b=rest.filter(x=>(x-p)*dir<0).sort((a,b)=>(b-a)*dir);return [...(first&&v.includes(first)?[first]:[]),...a,...b]}
 request(f){if(!Number.isInteger(f)||f<1||f>8)return;if(!this.leg&&this.at===f){this.wait=0;if(this.doors==='open'){this.dwell=2.4}else{this.doors='opening'}return}
  if(this.requests.has(f))return;this.requests.add(f);
  if(this.leg){const ahead=((f-1)*H-this.pos)*this.dir;const earlier=(this.leg.to-f)*this.dir>0;const minBrake=.5*K*this.speed*this.speed+.13;if(earlier&&ahead>minBrake)this.start(f,this.speed)}
 }
 start(to,u=0){const end=(to-1)*H,d=Math.abs(end-this.pos);if(d<.001){this.arrive(to);return}this.dir=end>this.pos?1:-1;this.at=0;const peak=Math.min(MAX,Math.sqrt(d/K+u*u/2));const ta=Math.max(0,K*(peak-u)),td=K*peak;const da=.5*(u+peak)*ta,dd=.5*peak*td;const tc=Math.max(0,(d-da-dd)/peak);this.leg={from:this.pos,to,u,peak,ta,td,da,dd,tc,t:0};this.doors='closed'}
 arrive(f){this.pos=(f-1)*H;this.speed=0;this.at=f;this.requests.delete(f);this.leg=null;this.opening=0;this.doors='opening';this.dwell=2.4}
 step(dt){if(this.leg){const L=this.leg;L.t+=dt;let {u,peak,ta,td,da,tc,t}=L,delta=0;if(t<ta){const phi=Math.PI*t/ta;this.speed=u+.5*(peak-u)*(1-Math.cos(phi));delta=u*t+.5*(peak-u)*(t-ta/Math.PI*Math.sin(phi))}else if(t<ta+tc){this.speed=peak;delta=da+peak*(t-ta)}else if(t<ta+tc+td){const s=t-ta-tc,phi=Math.PI*s/td;this.speed=.5*peak*(1+Math.cos(phi));delta=da+peak*tc+.5*peak*(s+td/Math.PI*Math.sin(phi))}else{this.arrive(L.to);return}this.pos=L.from+this.dir*delta;return}
  if(this.doors==='opening'){this.opening=Math.min(1,this.opening+dt/.95);if(this.opening===1){this.doors='open';this.dwell=2.4}}
  else if(this.doors==='open'){if((this.dwell-=dt)<=0)this.doors='closing'}
  else if(this.doors==='closing'){this.opening=Math.max(0,this.opening-dt/1.05);if(this.opening===0){this.doors='closed';this.wait=.32}}
  else if(this.wait>0){this.wait-=dt}
  else if(this.requests.size){this.start(this.ordered()[0])}
 }
 advance(t){while(t>1e-6){const dt=Math.min(t,1/45);this.step(dt);t-=dt}}
}
