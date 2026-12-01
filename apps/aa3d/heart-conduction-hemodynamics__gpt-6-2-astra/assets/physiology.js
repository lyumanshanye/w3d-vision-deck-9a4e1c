/* One clock and one pressure/volume trajectory feed the specimen, valves and all three recordings. */
export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
export const rhythms={normal:'Normal sinus',af:'Atrial fibrillation',block:'Complete heart block',vf:'Ventricular fibrillation'};
export const fullRhythm={normal:'normal',af:'atrial_fibrillation',block:'complete_heart_block',vf:'ventricular_fibrillation'};
const sin=Math.sin,PI=Math.PI,gauss=(p,m,s)=>Math.exp(-.5*((p-m)/s)**2),mix=(a,b,u)=>a+(b-a)*u;
const CS=.224,EO=.308,EC=.592,MO=.689;
export class HeartCycle{
 constructor(){this.time=0;this.rate=60;this.rhythm='normal';this.p=.705;this.atrial=.705;this.duration=1;this.beat=0;this.running=true;this.recovery=1;this.normSV=72;this.seed=17;this.demo='baseline';this.demoStart=0;this.changed=0;this.traceStart=-4.1;this.nextSV=null;this.carryPressure=null;this.prime=null;this.firstKick=null;this.prevStrength=1;this.shock=-1;this.bufSize=1800;this.records=new Array(this.bufSize);this.n=0;this.rr=[];this.frac=0;this.regulate();this.prehistory();this.sample=this.measure()}
 get history(){const out=[];for(let i=Math.max(0,this.n-780);i<this.n;i++)out.push(this.records[i%this.bufSize]);return out}
 store(s){this.records[this.n++%this.bufSize]=s}
 prehistory(){let p=this.p,t=this.time,b=this.beat;for(let k=720;k>0;k--){let q=p-k/180/this.duration;this.p=((q%1)+1)%1;this.time=t-k/180;this.beat=b+Math.floor(q);this.store(this.measure())}this.p=p;this.time=t;this.beat=b}
 random(){this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;return this.seed/4294967296}
 regulate(next=false){const m=this.rhythm;let factor=1;if(m==='af'){if(next||!this.irregular)this.irregular=.56+.98*this.random();factor=this.irregular}this.duration=m==='block'?60/36:60/this.rate*factor;
  const goal=clamp(72-.155*(this.rate-60),47,78)*(m==='af'?.79*clamp(.60+.4*factor,.72,1.18):m==='block'?.90*(.95+.075*Math.cos(this.atrial*PI*2)):1);this.normSV=next&&this.nextSV!=null?this.nextSV:goal;this.nextSV=goal;this.esv=49+clamp((this.rate-65)*.033,0,5);this.makeAorta(this.carryPressure)}
 // A compliant arterial reservoir drains against peripheral resistance. The measured
 // aortic root pressure adds the characteristic-impedance drop while blood is ejected.
 makeAorta(start){const N=240,dur=this.duration,sv=this.normSV*this.recovery;const flowRef=this.rhythm==='block'?72:clamp(72-.155*(this.rate-60),47,78)*this.rate/60;
  const R=1.24*(72/flowRef)**.88,C=1.78,Z=.053*(72/flowRef)**.84,dt=dur/N,decay=Math.exp(-dt/(R*C)),gain=Math.sqrt(decay)/C;const vout=p=>{let u=clamp((p-EO)/(EC-EO))**.85;return sv*ease(u)};
  this.art=new Float32Array(N+1);let response=0,old=0;for(let j=1;j<=N;j++){let e=vout(j/N);response=response*decay+(e-old)*gain;old=e}let reservoir=Number.isFinite(start)?Math.max(8,start):5+response/(1-Math.exp(-dur/(R*C)));this.art[0]=reservoir;old=0;
  for(let j=1;j<=N;j++){const p=j/N,e=vout(p),dv=e-old;old=e;reservoir=5+(reservoir-5)*decay+dv*gain;let q=(p-EC)*dur;let notch=q>0?(-3.4*gauss(q,.019,.007)+1.55*gauss(q,.041,.011))*sv/72:0;this.art[j]=reservoir+Z*dv/dt+notch}this.endReservoir=reservoir;
 }
 aortic(p){const f=clamp(p)*240,i=Math.min(239,Math.floor(f));return mix(this.art[i],this.art[i+1],f-i)}
 setRate(v){this.demo=null;this.rate=clamp(Math.round(v),40,180);this.regulate();this.sample=this.measure()}
 setRhythm(key,auto=false){if(!auto)this.demo=null;this.shock=-1;if(key==='vf'&&this.rhythm!=='vf'){this.vfInitial=this.sample||this.measure();this.vfStart=this.time}this.rhythm=key;this.rr=[];this.frac=0;this.changed=this.time;this.traceStart=this.time;this.prime=null;this.firstKick=null;this.prevStrength=1;this.nextSV=null;this.carryPressure=this.sample?.ao??null;this.atrial=.43;this.p=.0;this.recovery=1;this.regulate(true);this.sample=this.measure()}
 reset(demo=false){this.rate=60;this.setRhythm('normal');this.p=.70;this.atrial=.70;this.running=true;this.demo=demo?'baseline':null;this.demoStart=this.time;this.seed=17;this.n=0;this.carryPressure=null;this.makeAorta(null);this.traceStart=this.time-4.1;this.prehistory();this.sample=this.measure()}
 intervene(auto=false){if(this.rhythm!=='vf'||this.shock>=0)return;this.demo='intervention';this.running=true;this.shock=this.time;this.changed=this.time;this.sample=this.measure()}
 step(dt){if(!this.running)return;this.frac+=Math.min(dt,.5);let steps=Math.floor(this.frac*180);this.frac-=steps/180;for(let j=0;j<steps;j++){
  this.time+=1/180;this.atrial=(this.atrial+this.rate/(60*180))%1;this.p+=1/(this.duration*180);
  if(this.p>=1){const priming=this.prime;this.firstKick=priming?.kick??null;this.carryPressure=priming?8+(priming.ao-8)*Math.exp(-(1-MO)*this.duration/2.1):this.endReservoir;this.prime=null;this.p-=1;this.beat++;this.rr.push(this.duration);if(this.rr.length>8)this.rr.shift();this.prevStrength=this.recovery;if(!priming&&this.rhythm==='normal'&&this.recovery<1)this.recovery=Math.min(1,this.recovery+.16);this.regulate(true)}
  if(this.demo==='baseline'&&this.time-this.demoStart>=10.0){this.setRhythm('vf',true);this.demo='fibrillation'}
  if(this.demo==='fibrillation'&&this.time-this.vfStart>=5.0)this.intervene(true);
  if(this.shock>=0&&this.time-this.shock>.95){const trapped=this.sample;this.setRhythm('normal',true);this.p=MO;this.atrial=this.p;this.recovery=.36;this.prime={vol:trapped.vol,ao:trapped.ao,kick:clamp((this.esv+this.normSV-trapped.vol)/(this.normSV*.36),0,.157)};this.makeAorta(this.carryPressure);this.demo='recovery'}
  if(this.demo==='recovery'&&this.recovery>=1&&this.time-this.changed>5.2)this.demo='complete';
  this.sample=this.measure();this.store(this.sample);
 }}
 measure(){let p=this.p,t=this.time,m=this.rhythm,ap=m==='block'?this.atrial:p;const af=m==='af',vf=m==='vf',r=this.recovery;const atr=af||vf?0:Math.pow(Math.max(0,sin(PI*clamp((ap-.061)/.152))),1.45);const edv=this.esv+this.normSV;const sv=this.normSV*r;const esv=edv-sv;const kick=af||m==='block'?0:p<CS?(this.firstKick??.157):.157;let vol,lv,ao,la;
  let vwave=p<CS?0:p<EO?1.5*sin(PI*(p-CS)/(EO-CS))-.45*ease((p-CS)/(EO-CS)):p<EC?-.45+2.25*ease((p-EO)/(EC-EO)):p<MO?1.8+1.45*ease((p-EC)/(MO-EC)):3.25*(1-Math.pow(clamp((p-MO)/(1-MO)),.43));
  la=7.25+vwave+atr*(m==='block'&&p>=CS&&p<MO?8.2:5.2)+(af?.45*sin(t*37)+.23*sin(t*61):0);
  ao=this.aortic(p);
  if(p>=EO&&p<EC){let u=(p-EO)/(EC-EO);lv=ao+3.9*r*sin(PI*u);vol=edv-sv*ease(u**.85)}
  else{
   if(p<CS){vol=edv-sv*kick*(1-ease((p-.063)/.146));lv=la-(.8+.88*atr)*(1-ease((p-.208)/.016))}
   else if(p<EO){let u=(p-CS)/(EO-CS);lv=mix(la,ao,ease(u));vol=edv}
   else if(p<MO){let u=(p-EC)/(MO-EC);lv=mix(ao,la,ease(u));vol=esv}
   else{let u=(p-MO)/(1-MO);let nr=r<1?Math.min(1,r+.16):1;const nextED=this.esv+this.nextSV;vol=esv+(nextED-this.nextSV*nr*kick-esv)*(1-(1-u)**2.6);lv=la-(.8+2.3*sin(PI*u))*ease(u/.07)}
  }
  // With AV dissociation only atrial impulses occurring during an open-valve
  // interval contribute to filling. Cannon atrial pressure waves can occur while closed.
  if(m==='block'&&(p<CS||p>=MO)){const len=1+CS-MO,d=(p<CS?p+1:p)-MO,u=clamp(d/len),freq=this.rate*this.duration/60,at0=this.atrial-d*freq;const kicks=q=>Math.floor(q)+ease(((q-Math.floor(q))-.061)/.152);const total=kicks(at0+len*freq)-kicks(at0);const frac=((1-(1-u)**3.1)+.19*(kicks(this.atrial)-kicks(at0)))/(1+.19*total);vol=this.esv+((p<CS?this.normSV:this.nextSV)*clamp(frac))}
  if(this.prime&&p>=MO){let u=clamp((p-MO)/(1-MO));vol=mix(this.prime.vol,edv-sv*this.prime.kick,1-(1-u)**2.6);ao=8+(this.prime.ao-8)*Math.exp(-(p-MO)*this.duration/2.1);lv=Math.min(ao-.18,la-.72-1.35*sin(PI*u))}
  const qrswidth=m==='block'?1.18:1;let ecg=(af?0:.148*gauss(ap,.047,.019))-.155*gauss(p,.201,.0057*qrswidth)+1.055*gauss(p,.217,.0066*qrswidth)-.273*gauss(p,.235,.0076*qrswidth)+.236*gauss(p,.524,.037);
  ecg+=af?.055*sin(t*37+sin(t*6.3))+.031*sin(t*50.9)+.017*sin(t*73):.005*sin(t*3.07)+.003*sin(t*7.4);
  let hr=m==='block'?60/this.duration:m==='af'?(this.rr.length?60*this.rr.length/this.rr.reduce((a,b)=>a+b,0):60/this.duration):this.rate;
  const phase=p>=CS&&p<EC?'ventricular_systole':atr>.015?'atrial_systole':'diastole';let act=af?'Atrial fibrillation':p>=.0&&p<.105?'Atrial activation':p>=.105&&p<.20?'AV nodal delay':p<.265?'Ventricular activation':p<.475?'Ventricular ejection':p<.594?'Repolarization':'Ventricular filling';if(m==='block')act=p>=.19&&p<.27?'Escape activation':'AV dissociation';
  const base={t,beat:this.beat,p,ap,phase,act,lv,la,ao,vol,edv,esv,sv,hr,co:sv*hr/1000,ecg,rhythm:m,atr,vent:clamp((121-vol)/72,-.085,1.02),av:lv<la-.008,sl:lv>ao+.001,rv:2+lv*.211,ra:2+la*.211,pa:2+ao*.211};
  if(this.prime)return {...base,sv:0,co:0};if(!vf)return base;
  const since=Math.max(0,t-(this.vfStart??t)),initial=this.vfInitial||base,ss=this.shock>=0?t-this.shock:-1;
  let w=(.32+.10*sin(3.2*t))*sin(28.2*t+1.74*sin(t*3.1))+.181*sin(42.8*t+.74*sin(t*8.6))+.102*sin(t*57.1+.96*sin(t*4.3));
  if(ss>=0){w=.004*sin(t*12)+1.42*gauss(ss,.062,.014)-.95*gauss(ss,.097,.018)}
  const fal=Math.exp(-since/3.1),vo=initial.vol,patr=8.05+.24*sin(t*7),part=16+(initial.ao-16)*fal,pvent=clamp(9+(initial.lv-9)*Math.exp(-since*5)+w*1.35,patr+.08,part-.11);return {...base,lv:pvent,la:patr,ao:part,rv:2+pvent*.211,ra:2+patr*.211,pa:2+part*.211,vol:vo,sv:0,edv:vo,esv:vo,co:0,hr:0,ecg:w,atr:0,vent:clamp((121-vo)/72),av:false,sl:false,phase:'diastole',act:ss>=0?'Illustrative shock':'Disorganized activation'}
 }
}
