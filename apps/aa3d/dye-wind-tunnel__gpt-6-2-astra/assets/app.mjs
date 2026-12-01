import {Tunnel} from './tunnel.mjs';
import {D,U,CHORD,NX,NY,BX,BY,thickness} from './flow.mjs';
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
let flow={re:180,body:'cylinder',aoa:0},mode='dye',channels=[1,1,1],paused=false,aoaMemo=6,epoch=0,workerReady=false;
let tour=0,tourAt=0,guideT=0,measured={cl:0,cd:0,st:0,seconds:0,t:0,history:[],realRe:0,periods:0};
let lastBuffers=null,pending='config',lastAppliedAoa=0,activeSignal='lift',uiTime=0,ready=false;
let hasField=false,probeOn=false,probeUV=[(BX+3.1*D)/(NX-1),.5],chartCursor=null,queuedConfig=0;
const w=new Worker(new URL('./solver.mjs',import.meta.url),{type:'module'});
if(matchMedia('(pointer: coarse)').matches)document.querySelector('.nav-hint span').textContent='Drag to orbit · Pinch to zoom';
const tunnel=new Tunnel($('#stage'),()=>{if(!ready)return;endGuide();$('#camera-label').textContent='Orbit view';$('#camera').selectedIndex=-1;});
function recycle(b){if(b&&b[0].byteLength)w.postMessage({type:'recycle',buffers:b},b);}
function pushState(kind='config'){
 pending=kind;epoch++;
 if(!workerReady)return;
 if(kind==='reset'){clearTimeout(queuedConfig);queuedConfig=0;w.postMessage({type:kind,...flow,epoch});}
 else if(!queuedConfig){queuedConfig=setTimeout(()=>{queuedConfig=0;w.postMessage({type:'config',...flow,epoch});},24);}
}
function apply(body,re,aoa,kind='config'){
 const newSection=body!==flow.body;let changed=newSection||re!==flow.re||aoa!==flow.aoa;
 flow={body,re:Math.round(clamp(re,10,10000)),aoa:body==='cylinder'?0:clamp(aoa,-5,20)};
 if(changed||kind==='reset'){
   measured.st=0;if(newSection||kind==='reset')measured.history=[];measured.periods=0;measured.quiet=false;
   tunnel.setBody(flow.body,flow.aoa);pushState(kind);
 }
 reflect();updateTelemetry();
}
function reflect(){
 const cyl=flow.body==='cylinder';$('#cylinder').setAttribute('aria-pressed',cyl);$('#airfoil').setAttribute('aria-pressed',!cyl);$('#body-code').textContent=cyl?'C–01':'NACA 0018';
 $('#re').value=flow.re;$('#re-num').value=flow.re;$('#re-num').style.width=Math.max(3.2,String(flow.re).length+.15)+'ch';$('#re-track').style.setProperty('--pos',((Math.log10(flow.re)-1)/3*100)+'%');
 $('#aoa').value=flow.aoa;$('#aoa-num').value=flow.aoa;$('#aoa').disabled=cyl;$('#aoa-num').disabled=cyl;$('#aoa-track').style.setProperty('--pos',(flow.aoa+5)*4+'%');$('#angle-block').classList.toggle('disabled',cyl);$('#airfoil-only').hidden=!cyl;
 $('#scale-length').textContent=cyl?'100':'235';$('#body-detail').textContent=cyl?'Circular section · smooth surface':'Symmetric section · 18% thickness';$('#ref-name').textContent=cyl?'Cylinder diameter':'Airfoil chord';$('#ref-value').textContent=cyl?'100 mm':'235 mm';updateGuide();
}
function manualTitle(){if(flow.re<=40)return 'Steady viscous flow';if(flow.body==='airfoil')return flow.aoa>=13?'Separated airfoil wake':'Airfoil flow study';return flow.re<60?'Wake transition':'Cylinder shedding';}
function updateGuide(){
 const manual=tour<0;$('#guide').classList.toggle('manual',manual);$('#guide-label').textContent=manual?'MANUAL RUN':'GUIDED RUN';$('#guideIcon').setAttribute('href',manual?'#i-sliders':'#i-play');
 $('#guide-title').textContent=manual?manualTitle():['Cylinder shedding','Viscous damping','Approach to stall'][tour];$('#tour-count').textContent=`0${tour+1} / 03`;$('#guide-copy').textContent=manual?'':['Follow the alternating vortices into the wake.','Lower Reynolds number damps the oscillation.','Increasing incidence separates the upper shear layer.'][tour];
}
function endGuide(){if(tour>=0){tour=-1;updateGuide();}}
const durations=[12,12,21];
function stageTour(i){
 if(i>2){endGuide();notify('Guide complete · Explore the controls');return;}
 tour=i;tourAt=measured.seconds;guideT=0;
 if(i===1)apply('cylinder',18,0);
 if(i===2){lastAppliedAoa=2;apply('airfoil',2400,2);}
 if(i===0){setProbe(false);measured.seconds=0;tourAt=0;apply('cylinder',180,0,'reset');setMode('dye',false);channels=[1,1,1];setChannels();view('perspective');}
 updateGuide();
}
function guideStep(){
 if(tour<0)return;
 guideT=Math.max(0,measured.seconds-tourAt);
 if(tour===2){const a=2+Math.round(16*clamp((guideT-2.5)/8,0,1));if(a!==lastAppliedAoa){lastAppliedAoa=a;apply('airfoil',2400,a);}}
 const seg=all('.progress i');seg.forEach((e,i)=>e.style.setProperty('--amount',i<tour?'1':i===tour?String(clamp(guideT/durations[tour],.055,1)):'0'));
 if(guideT>=durations[tour])stageTour(tour+1);
}
function setProbe(on){probeOn=on;$('#probe').setAttribute('aria-pressed',on);$('#probe-meter').classList.toggle('show',on);$('#probe-target').classList.toggle('show',on);if(on)endGuide();}
$('#probe').onclick=()=>setProbe(!probeOn);
let press=null;const cnv=tunnel.renderer.domElement;
cnv.addEventListener('pointerdown',e=>press=[e.clientX,e.clientY]);cnv.addEventListener('pointerup',e=>{
 if(probeOn&&press&&Math.hypot(e.clientX-press[0],e.clientY-press[1])<5){const p=tunnel.pick(e.clientX,e.clientY);if(p)probeUV=p;}press=null;
});
function sampleField(){
 if(!probeOn||!hasField)return;const d=tunnel.field.image.data;const x=probeUV[0]*(NX-1),y=probeUV[1]*(NY-1),ix=clamp(x|0,0,NX-2),iy=clamp(y|0,0,NY-2),fx=x-ix,fy=y-iy,k=4*(ix+iy*NX);
 const read=ch=>((d[k+ch]*(1-fx)+d[k+4+ch]*fx)*(1-fy)+(d[k+NX*4+ch]*(1-fx)+d[k+(NX+1)*4+ch]*fx)*fy-127.5)/127;
 const a=flow.aoa*Math.PI/180,lx=((x-BX)*Math.cos(a)-(y-BY)*Math.sin(a))/CHORD+.32,ly=((x-BX)*Math.sin(a)+(y-BY)*Math.cos(a))/CHORD;
 const solid=flow.body==='cylinder'?Math.hypot(x-BX,y-BY)<=D*.5:lx>=0&&lx<=1&&Math.abs(ly)<=thickness(lx);
 $('#probe-values').textContent=solid?'Solid boundary':fmt(.2*Math.hypot(read(2)*2.5,read(3)*2),2)+' m/s   ·   Cₚ '+fmt(read(1)*4,2)+'   ·   ωL/U '+fmt(read(0)*5,2);
}
function togglePause(){paused=!paused;w.postMessage({type:'paused',value:paused});$('#pauseText').textContent=paused?'Resume':'Pause';$('#pause').setAttribute('aria-label',paused?'Resume simulation':'Pause simulation');$('#pause-icon').setAttribute('href',paused?'#i-play':'#i-pause');$('#live').textContent=paused?'HOLD':'LIVE';$('#statusText').textContent=paused?'Solver paused':'Solver online';all('.statusdot').forEach(d=>d.style.background=paused?'#e4bd75':'');}
function setMode(m,manual=true){
 if(manual)endGuide();mode=m;tunnel.setMode(m);all('[data-mode]').forEach(e=>e.setAttribute('aria-pressed',e.dataset.mode===mode));
 $('#field-key').classList.toggle('show',m!=='dye');$('#keytitle').textContent=m==='pressure'?'Pressure · Cₚ':'Vorticity · ωL/U';$('#keylo').textContent=m==='pressure'?'−4':'−5';$('#keyhi').textContent=m==='pressure'?'+4':'+5';
 $('#ramp').style.background=m==='pressure'?'linear-gradient(90deg,#48b9db,#323d42,#ffc558)':'linear-gradient(90deg,#47acfa,#212e38,#ff7b4c)';
}
function setChannels(){tunnel.setChannels(channels);all('[data-ch]').forEach(e=>e.setAttribute('aria-pressed',!!channels[+e.dataset.ch]));$('#channel-count').textContent=channels.reduce((a,b)=>a+b,0)+' / 3';}
function view(v){$('#camera').value=v;$('#camera-label').textContent=$('#camera').selectedOptions[0]?.textContent||'Perspective';tunnel.view(v);}
function numericChange(){if(flow.body==='cylinder')apply('cylinder',parseInt($('#re').value)||10,0);else apply('airfoil',parseInt($('#re').value)||10,parseFloat($('#aoa').value)||0);}
$('#cylinder').onclick=()=>{endGuide();if(flow.body==='airfoil')aoaMemo=flow.aoa;apply('cylinder',flow.re,0);};$('#airfoil').onclick=()=>{endGuide();apply('airfoil',flow.re,flow.body==='airfoil'?flow.aoa:aoaMemo);};
for(const id of ['re','aoa']){
 const el=$('#'+id),num=$('#'+id+'-num');
 el.addEventListener('input',()=>{endGuide();numericChange();});
 function commit(){const val=num.valueAsNumber;if(Number.isFinite(val)){el.value=clamp(val,+el.min,+el.max);endGuide();numericChange();}else reflect();}
 num.addEventListener('change',commit);num.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();commit();num.blur();}});
 // Keep physical values on the range element, but make its pointer response logarithmic in Re.
 let pid=null;
 function point(e){const r=el.getBoundingClientRect(),frac=clamp((e.clientX-r.left)/r.width,0,1);el.value=id==='re'?Math.round(10**(1+3*frac)):Math.round(2*(-5+25*frac))/2;el.dispatchEvent(new Event('input',{bubbles:true}));}
 el.addEventListener('pointerdown',e=>{if(el.disabled||e.button!==0)return;e.preventDefault();el.focus({preventScroll:true});pid=e.pointerId;el.setPointerCapture(pid);point(e);});
 el.addEventListener('pointermove',e=>{if(e.pointerId===pid){e.preventDefault();point(e);}});
 el.addEventListener('pointerup',e=>{if(e.pointerId===pid){e.preventDefault();pid=null;}});el.addEventListener('pointercancel',()=>pid=null);
}
all('[data-mode]').forEach(e=>e.onclick=()=>setMode(e.dataset.mode));all('[data-ch]').forEach(e=>e.onclick=()=>{endGuide();if(mode!=='dye')setMode('dye');const n=Number(e.dataset.ch);channels[n]=1-channels[n];setChannels();});
$('#camera').onchange=()=>{endGuide();view($('#camera').value);};$('#pause').onclick=togglePause;$('#restart').onclick=()=>{endGuide();if(paused)togglePause();measured.seconds=0;apply(flow.body,flow.re,flow.aoa,'reset');notify('Experiment restarted');};
$('#end').onclick=endGuide;$('#next').onclick=()=>{if(paused)togglePause();stageTour(tour+1);};$('#replay').onclick=()=>{if(paused)togglePause();stageTour(0);};
function notify(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(notify.timer);notify.timer=setTimeout(()=>t.classList.remove('show'),1750);}
const physicalRate=()=>flow.body==='cylinder'?2:2*D/CHORD;
const fmt=(x,n=3)=>Number.isFinite(x)?x.toFixed(n).replace('-','−'):'—';
const signed=x=>x>=.0005?'+'+fmt(x):fmt(x);
const hasFreq=()=>measured.st>.000001&&measured.periods>0;
const steady=()=>!hasFreq()&&!!measured.quiet;
function clock(x){const s=Math.floor(x%60);return String(Math.floor(x/60)).padStart(2,'0')+':'+String(s).padStart(2,'0')+'.'+Math.floor((x%1)*10);}
function plot(el,idx,color,full=false){
 const cw=el.clientWidth,ch=el.clientHeight;if(cw<1||ch<1)return;const dpr=Math.min(2,window.devicePixelRatio),w=Math.floor(cw*dpr),h=Math.floor(ch*dpr);if(el.width!==w||el.height!==h){el.width=w;el.height=h;}
 const c=el.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,cw,ch);let records=measured.history.filter(r=>r[0]>=-12&&Number.isFinite(r[idx]));
 if(records.length===0)return;let vals=records.map(p=>p[idx]),lo=Math.min(...vals),hi=Math.max(...vals),range=Math.max(hi-lo,idx===3?.033:.08),mean=(lo+hi)/2;lo=mean-range*.57;hi=mean+range*.57;
 const top=full?6:2,bottom=ch-(full?7:2);const Y=v=>bottom-(v-lo)/(hi-lo)*(bottom-top);const X=t=>Math.max(0,Math.min(1,(t+12)/12))*(cw-3)+1.5;
 c.strokeStyle='#5f707a42';c.lineWidth=.7;c.setLineDash([2,3]);if(full){for(let i=0;i<=4;i++){c.beginPath();c.moveTo(cw*i/4,0);c.lineTo(cw*i/4,ch);c.stroke();}for(let j=1;j<=3;j++){c.beginPath();c.moveTo(0,ch*j/4);c.lineTo(cw,ch*j/4);c.stroke();}}else{c.beginPath();c.moveTo(0,ch*.5);c.lineTo(cw,ch*.5);c.stroke();}
 c.setLineDash([]);const path=new Path2D();let first=records[0],last=records[records.length-1];path.moveTo(X(first[0]),Y(first[idx]));for(let i=1;i<records.length;i++)path.lineTo(X(records[i][0]),Y(records[i][idx]));
 const area=new Path2D(path);area.lineTo(X(last[0]),ch);area.lineTo(X(first[0]),ch);area.closePath();const grad=c.createLinearGradient(0,0,0,ch);grad.addColorStop(0,color+'28');grad.addColorStop(1,color+'00');c.fillStyle=grad;c.fill(area);c.lineJoin='round';c.lineWidth=full?1.65:1.35;c.strokeStyle=color;c.stroke(path);
 c.fillStyle=color;c.beginPath();c.arc(X(last[0]),Y(last[idx]),full?2.1:1.45,0,Math.PI*2);c.fill();
 if(full&&chartCursor!==null){const tt=chartCursor*12-12,rec=records.reduce((a,b)=>Math.abs(a[0]-tt)<Math.abs(b[0]-tt)?a:b);c.beginPath();c.setLineDash([3,3]);c.moveTo(X(rec[0]),0);c.lineTo(X(rec[0]),ch);c.strokeStyle='#e0eee68c';c.stroke();c.setLineDash([]);c.beginPath();c.arc(X(rec[0]),Y(rec[idx]),3,0,Math.PI*2);c.fillStyle=color;c.fill();$('#chart-sample').classList.add('show');$('#chart-sample').textContent=fmt(rec[0],2)+' s  ·  '+(idx===1?'Cₗ ':idx===2?'Cᴅ ':'St ')+fmt(rec[idx]);}
}
$('#bigplot').onpointermove=e=>{const r=e.currentTarget.getBoundingClientRect();chartCursor=clamp((e.clientX-r.x)/r.width,0,1);updateInspector();};$('#bigplot').onpointerleave=()=>{chartCursor=null;$('#chart-sample').classList.remove('show');updateInspector();};
const signalInfo={lift:{i:1,col:'#8ee8bc',title:'Lift coefficient',formula:'Cₗ = 2Fᵧ / (ρU²L)',desc:'The signed transverse force on a unit span of the body, normalized by dynamic pressure and reference length. Alternating shedding produces an oscillating lift trace.'},drag:{i:2,col:'#f2b665',title:'Drag coefficient',formula:'Cᴅ = 2Fₓ / (ρU²L)',desc:'The streamwise force is obtained by summing the momentum of lattice populations reflected by the solid boundary. The graph shows the measured coefficient, not a prescribed drag curve.'},frequency:{i:3,col:'#a7bce9',title:'Shedding frequency',formula:'St = fL / U',desc:'Successive rising crossings of transverse velocity at the wake probe give the shedding period. We report the inverse median period; the trace shows the corresponding Strouhal number. A steady wake has no resolved periodic frequency.'}};
function updateInspector(){if(!$('#inspector').open)return;const v=signalInfo[activeSignal];$('#insValue').textContent=activeSignal==='lift'?signed(measured.cl):activeSignal==='drag'?fmt(measured.cd):(hasFreq()?fmt(measured.st*physicalRate()):steady()?'0.000':'—')+' Hz';$('#insCond').textContent=(flow.body==='cylinder'?'Cylinder':'Airfoil '+fmt(flow.aoa,1)+'°')+' · Re '+flow.re.toLocaleString('en-US');$('#insSt').textContent=hasFreq()?fmt(measured.st):steady()?'No periodic signal':'Acquiring period…';$('#insPeriods').textContent=measured.periods;plot($('#bigplot'),v.i,v.col,true);const windowVals=measured.history.filter(r=>r[0]>=-12).map(r=>r[v.i]);$('#insRange').textContent=windowVals.length?fmt(Math.min(...windowVals))+' / '+fmt(Math.max(...windowVals)):'Acquiring…';}
function chooseSignal(sig){activeSignal=sig;const v=signalInfo[sig];$('#insTitle').textContent=v.title;$('#formula').textContent=v.formula;$('#insDesc').textContent=v.desc;all('[data-ins]').forEach(e=>e.classList.toggle('active',e.dataset.ins===sig));updateInspector();}
all('[data-signal]').forEach(e=>e.onclick=()=>{endGuide();$('#inspector').showModal();chooseSignal(e.dataset.signal);});all('[data-ins]').forEach(e=>e.onclick=()=>chooseSignal(e.dataset.ins));
$('#notes').onclick=$('#footNotes').onclick=()=>$('#notebook').showModal();all('.close').forEach(e=>e.onclick=()=>e.closest('dialog').close());all('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const b=d.getBoundingClientRect();if(e.clientX<b.x||e.clientX>b.right||e.clientY<b.y||e.clientY>b.bottom)d.close();}}));
function updateTelemetry(){
 $('#cl').textContent=hasField?signed(measured.cl):'—';$('#cd').textContent=hasField?fmt(measured.cd):'—';$('#frequency').textContent=hasFreq()?fmt(measured.st*physicalRate(),2):steady()?'0.00':'—';$('#st').textContent=hasFreq()?'St '+fmt(measured.st):steady()?'St 0.000':hasField?'Sampling…':'St —';
 $('#timestamp').textContent=clock(measured.seconds);$('#effective').textContent=flow.re.toLocaleString('en-US')+' / '+Math.round(measured.realRe).toLocaleString('en-US');
 sampleField();plot($('#sparkCl'),1,'#8ee8bc');plot($('#sparkCd'),2,'#f2b665');updateInspector();
}
w.onmessage=({data})=>{
 if(data.error){$('#statusText').textContent='Solver unavailable';notify('Unable to initialize the solver');return;}
 const buffers=[data.dye.buffer,data.field.buffer];
 if(!workerReady){workerReady=true;if(epoch!==0)w.postMessage({type:pending,...flow,epoch});}
 if(epoch!==data.epoch){recycle(buffers);return;}
 tunnel.setData(data.dye,data.field);let prev=lastBuffers;lastBuffers=buffers;recycle(prev);
 const {cl,cd,st,seconds,t,history,realRe,periods,quiet}=data;measured={cl,cd,st,seconds,t,history,realRe,periods,quiet};hasField=true;
 if($('#loading'))$('#loading').remove();
};
reflect();updateTelemetry();
ready=true;let frame=0,last=performance.now();
document.addEventListener('visibilitychange',()=>w.postMessage({type:'visible',value:!document.hidden}));
function tick(now){
 const dt=Math.max(.001,Math.min(.15,(now-last)*.001));last=now;
 if(hasField&&!paused)guideStep();if(now-uiTime>105){updateTelemetry();uiTime=now;}
 tunnel.render(dt);if(probeOn){const pos=tunnel.marker(probeUV);$('#probe-target').style.transform=`translate(${(pos[0]-9).toFixed(1)}px,${(pos[1]-9).toFixed(1)}px)`;}frame++;
 window.__SCENE_STATE__={frame,t:now*.001,flow:{reynolds:flow.re,body:flow.body,aoaDeg:flow.aoa,strouhal:measured.st,cl:measured.cl,cd:measured.cd},frequencyHz:measured.st*physicalRate(),view:mode,paused,simulationTime:measured.seconds,guideStage:tour>=0?tour+1:0};
 requestAnimationFrame(tick);
}requestAnimationFrame(tick);
