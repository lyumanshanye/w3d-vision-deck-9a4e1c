import {Flow,N,D,U} from './flow.mjs';
import {Dyes,DN,encodeField} from './dye.mjs';
import {Threads} from './filaments.mjs';
const sim=new Flow(),dye=new Dyes(),threads=new Threads();
let paused=false,ready=false,total=0,lastTime=0,credit=0,epoch=0,visible=true;
let initialF,initialDye,initialMeta,initialThreads;
// All boundary conditions, populations and scalars evolve locally. Only one
// developed initial condition is shipped (no time series of saved fields).
async function load(){
 [initialF,initialDye,initialMeta,initialThreads]=await Promise.all([
 fetch('./equilibrium.bin').then(r=>r.arrayBuffer()),fetch('./injection.bin').then(r=>r.arrayBuffer()),fetch('./initial.json').then(r=>r.json()),fetch('./threads.bin').then(r=>r.arrayBuffer())]);
 restore();ready=true;send();lastTime=performance.now();tick();
}
function restore(){
 sim.configure('cylinder',180,0,true);
 threads.p.set(new Float32Array(initialThreads));threads.head=initialMeta.threadHead;sim.f.set(new Float32Array(initialF));Object.assign(sim,structuredClone(initialMeta));
 dye.unpack(new Uint8Array(initialDye));sim.step();total=0;credit=0;
}
let recycled=[];
function send(){
 let slot=recycled.pop();let dyeImg=slot?new Uint8Array(slot[0]):new Uint8Array(DN*4),field=slot?new Uint8Array(slot[1]):new Uint8Array(N*4);
 dye.pack(dyeImg);threads.pack(dyeImg);encodeField(sim,field);
 const t=sim.time*U/D*.5;
 let H=sim.history;let records=[];for(let i=0;i<H.length;i+=2)records.push([H[i][0]*U/D*.5-t,H[i][1],H[i][2],H[i][3]]);
 postMessage({dye:dyeImg,field,cl:sim.cl,cd:sim.cd,st:sim.st,seconds:total*U/D*.5,t,history:records,realRe:U*sim.length/sim.nu,periods:sim.st>0?Math.max(0,sim.lastPeaks.length-1):0,quiet:sim.time-sim.conditionStart>4*sim.length/U&&sim.wakeVar<.00065,epoch},[dyeImg.buffer,field.buffer]);
}
const stepGroup=12,rate=2*D/U;
function tick(){
 const now=performance.now(),dt=Math.min(.12,Math.max(0,(now-lastTime)*.001));lastTime=now;
 if(!paused&&visible){
  credit=Math.min(36,credit+dt*rate);let done=0;
  while(credit>=stepGroup&&done<2){
    for(let i=0;i<stepGroup;i++)sim.step();dye.step(sim,stepGroup);threads.step(sim,stepGroup);credit-=stepGroup;total+=stepGroup;done++;
  }
  if(done){if(!Number.isFinite(sim.cd)){sim.configure(sim.body,sim.re,sim.aoa,true);dye.fillUniform();}send();}
 }
 setTimeout(tick,paused||!visible?45:Math.max(1,(stepGroup-credit)/rate*1000-(performance.now()-now)-1));
}
self.onmessage=({data:d})=>{
 if(d.type==='recycle'){if(recycled.length<4)recycled.push(d.buffers);return;}
 if(d.type==='paused'){paused=d.value;return;}if(d.type==='visible'){visible=d.value;return;}
 if(!ready)return;
 if(d.type==='config'){
   epoch=d.epoch;
   const re=Math.max(10,Math.min(10000,Number(d.re)||180));const a=Math.max(-5,Math.min(20,+d.aoa||0));
   const bb=d.body==='airfoil'?'airfoil':'cylinder';
   // Warm-start the fluid when viscosity or solid links change. Never replay frames.
   sim.configure(bb,re,bb==='airfoil'?a:0,false);
   sim.step();send();
 }
 if(d.type==='reset'){
   epoch=d.epoch;
   if(d.body==='cylinder'&&d.re===180){restore();}
   else {sim.configure(d.body,d.re,d.body==='airfoil'?d.aoa:0,true);dye.c.fill(0);threads.p.fill(-9);total=0;credit=0;sim.step();}
   send();
 }
};
load().catch(e=>postMessage({error:e.message}));
