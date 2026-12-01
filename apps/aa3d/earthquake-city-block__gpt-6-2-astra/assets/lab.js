import {experiment,specs,at,END,CAP,periodDamper} from './model.js';
import {createScene} from './scene.js';
import {plotInstrument} from './plots.js';
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s)),text=(s,v)=>{let el=$(s);if(el.textContent!==v)el.textContent=v;};
let magnitude=7.2,distanceKm=18,sim=experiment(magnitude,distanceKm),time=0,playing=true,enabled=false,autoPair=true,hold=0,speed=1,chart='motion',scene=null,camView='block',focus=-1,scrubbing=false;
let savedChart='motion';let last=performance.now(),frame=0,lastUi=-1000,modal=null,runToken=0;
const stage=$('#stage'),dialog=$('#dialog');
const icons={block:'cube',elevation:'view',plan:'plan',damper:'mass',inspect:'view'},names={block:'Block view',elevation:'Street elevation',plan:'Plan view',damper:'Damper chamber',inspect:'Structure view'};
const signed=(n,d=1)=>(Math.abs(n)<.5*10**(-d)?'':n<0?'−':'+')+Math.abs(n).toFixed(d),padTime=t=>t.toFixed(1).padStart(4,'0');
function viewChanged(v,idx){
 const prev=focus;camView=v;focus=idx;if(prev!==focus){if(focus>=0){if(prev<0)savedChart=chart;chart='roof';}else chart=savedChart;chartUI();}text('#viewname',names[v]);$('#viewicon').setAttribute('href','#ic-'+icons[v]);$('#specimen').hidden=idx<0;text('#figlabel',v==='block'?'BLOCK ASSEMBLY':v==='plan'?'PLAN STUDY':v==='elevation'?'STREET ELEVATION':v==='damper'?'DAMPER SECTION':'STRUCTURE DETAIL');
 $$('#viewmenu button').forEach(b=>b.classList.toggle('active',b.dataset.view===v));if(idx>=0){let b=specs[idx],isMass=v==='damper';text('#sp-kicker',isMass?'STRUCTURE 06  /  APEX TOWER':`STRUCTURE 0${idx+1}  /  ${b.stories} STORIES`);text('#sp-title',isMass?'Damper chamber':b.name);text('#sp-type',isMass?'A passive tuned mass damper in the crown.':b.system);text('#sp-mainlabel',isMass?'TRAVEL RELATIVE TO ROOF':'ROOF MOTION AT THIS INSTANT');$('#travel-track').hidden=!isMass;}
 lastUi=-1000;
}
function inspect(i){scene?.setView(i===5?'damper':'inspect',i);closeMenu();}
function closeMenu(){$('#viewmenu').hidden=true;$('#viewbutton').setAttribute('aria-expanded','false');}
$('#viewbutton').onclick=e=>{e.stopPropagation();let open=$('#viewmenu').hidden;$('#viewmenu').hidden=!open;$('#viewbutton').setAttribute('aria-expanded',String(open));};
$$('#viewmenu button').forEach(b=>b.onclick=()=>{scene?.setView(b.dataset.view);closeMenu();});$('#reframe').onclick=()=>scene?.setView(camView,focus);$('#return').onclick=()=>scene?.setView('block');$('#nav-experiment').onclick=()=>scene?.setView('block');
window.addEventListener('click',e=>{if(!e.target.closest('#viewtools'))closeMenu();});window.addEventListener('keydown',e=>{if(e.key==='Escape'){closeMenu();if(!dialog.open&&focus>=0)scene?.setView('block');}});
$$('.pin').forEach(b=>b.onclick=()=>inspect(+b.dataset.id));$('#inspect-tmd').onclick=()=>inspect(5);
function playUI(){
 text('#tmdlbl',enabled?'TMD on':'TMD off');$('.pin.tmd').classList.toggle('engaged',enabled);
 $('#playglyph').setAttribute('href',playing?'#ic-pause':'#ic-play');$('#play').setAttribute('aria-label',playing?'Pause earthquake':'Play earthquake');text('#runmeta',(!playing?(time>=END?'COMPLETE':'PAUSED'):'RUN')+' '+(enabled?'02':'01')+' / 02');text('#runname',enabled?'Damped replay':'Undamped run');$('#runlight').className=playing?(enabled?'active':''):'paused';text('#switch-label',enabled?'Replay without TMD':'Replay with TMD');$('#switch-run').setAttribute('aria-label',enabled?'Replay identical earthquake without tuned mass damper':'Replay identical earthquake with tuned mass damper');
}
function run(damp,auto=false){enabled=damp;time=0;hold=0;playing=true;autoPair=auto;runToken++;last=performance.now();lastUi=-1000;playUI();}
$('#play').onclick=()=>{if(time>=END&&!playing){run(enabled,!enabled);return;}playing=!playing;hold=0;last=performance.now();lastUi=-1000;playUI();};
$('#restart').onclick=()=>run(enabled,!enabled);$('#switch-run').onclick=()=>run(!enabled,enabled);$('#speed').onchange=e=>{speed=Number(e.target.value);};
const scrub=$('#scrub');scrub.onpointerdown=()=>{scrubbing=true;};window.addEventListener('pointerup',()=>{scrubbing=false;});window.addEventListener('pointercancel',()=>{scrubbing=false;});
function seek(t){time=Math.min(END,Math.max(0,t));hold=0;last=performance.now();lastUi=-1000;if(time<END&&!playing)playUI();}
scrub.oninput=e=>seek(+e.target.value);const graph=plotInstrument($('#plot'),seek);
function chartUI(){
 const drift=chart==='roof'&&focus===2,other=chart==='roof'&&focus>=0&&focus<5&&!drift;const kind=drift?'drift':other?'structure':chart;
 text('[data-chart="roof"]',focus===2?'Drift':'Roof');
 text('#charttitle',drift?'Ground-story drift':other?'Roof response':chart==='motion'?'Ground acceleration':chart==='spectrum'?'Response spectrum':'Roof displacement');$('#graphlegend').innerHTML=drift?'<i></i>Drift before capacity loss':other?'<i class="green"></i>'+specs[focus].name:chart==='motion'?'<i></i>Horizontal acceleration':chart==='spectrum'?'<i class="green"></i>5% damped · period (s)':'<i></i>Without TMD <i class="green"></i>With TMD';
 text('#graphstat',drift?'LIMIT 1.80%':other?'T '+specs[focus].periodS.toFixed(2)+' s · cm':chart==='motion'?`PGA ${sim.pgaG.toFixed(2)} g`:chart==='spectrum'?'Sa / g':'APEX · cm');$('#plot').setAttribute('aria-label',drift?'Pre-limit first-story drift versus time, with ground-story drift capacity and failure point':other?'Relative roof displacement in centimeters for '+specs[focus].name:chart==='motion'?'Ground acceleration in g versus event time in seconds':chart==='spectrum'?'5 percent damped pseudo-acceleration spectrum in g versus natural period in seconds, with six building periods marked':'Paired relative roof displacement histories at Apex Tower, in centimeters');
 $$('[data-chart]').forEach(b=>{b.classList.toggle('on',b.dataset.chart===chart);b.setAttribute('aria-pressed',String(b.dataset.chart===chart));});graph.set(sim,kind,focus);lastUi=-1000;
}
$$('[data-chart]').forEach(b=>b.onclick=()=>{chart=b.dataset.chart;chartUI();});
function parameterUI(){
 $('#magval').innerHTML=`${magnitude.toFixed(1)} <small>Mw</small>`;$('#distval').innerHTML=`${distanceKm} <small>km</small>`;
 for(let sel of ['#magnitude','#distance']){const el=$(sel);el.style.setProperty('--val',100*(el.value-el.min)/(el.max-el.min)+'%');}
 $('#peakoff').innerHTML=(100*sim.peaks[5]).toFixed(1)+' <small>cm</small>';$('#peakon').innerHTML=(100*sim.peakD).toFixed(1)+' <small>cm</small>';$('#onbar').style.width=(100*sim.peakD/sim.peaks[5]).toFixed(2)+'%';text('#benefit',sim.benefit.toFixed(1)+'%');$('#fail-notch').hidden=sim.failS>END;$('#fail-notch').style.left=(sim.failS/END*100)+'%';$('#fail-notch').title=`Ground-story capacity reached at ${sim.failS.toFixed(2)} s`;
 chartUI();
}
function changeSource(){magnitude=+$('#magnitude').value;distanceKm=+$('#distance').value;sim=experiment(magnitude,distanceKm);parameterUI();run(enabled,!enabled);}
$('#magnitude').oninput=changeSource;$('#distance').oninput=changeSource;$('#reset-all').onclick=()=>{savedChart='motion';$('#magnitude').value='7.2';$('#distance').value='18';enabled=false;speed=1;$('#speed').value='1';chart='motion';changeSource();scene?.setView('block');};
function modalOpen(k){
 closeMenu();modal=k;const notes=k==='notes';text('#dialog-kicker',notes?'EXPERIMENT 01 / TECHNICAL NOTES':'EXPERIMENT 01 / STRUCTURAL DATA');text('#dialog-title',notes?'Model notes':'Building register');$('#notes-content').hidden=!notes;$('#register-content').hidden=notes;
 if(!notes){
  text('#reg-source',`Mw ${magnitude.toFixed(1)}   /   ${distanceKm} km   /   PGA ${sim.pgaG.toFixed(2)} g`);text('#reg-run',enabled?'TMD ENABLED':'TMD BYPASSED');
  $('#reg-body').innerHTML=specs.map((b,i)=>{let fail=i===2&&time>=sim.failS;return `<tr tabindex="0" data-reg="${i}" aria-label="Inspect ${b.name}"><td><small>0${i+1}</small>${b.name}</td><td>${b.stories}</td><td><span class="period-cell">${b.periodS.toFixed(2)} s<i style="--period:${100*b.periodS/3.65}%"></i></span></td><td>${(100*(enabled&&i===5?sim.peakD:sim.peaks[i])).toFixed(1)} cm</td><td>${(enabled&&i===5?sim.damDrift:sim.driftPeaks[i]).toFixed(2)}%</td><td><span class="state-tag ${fail?'err':''}">${fail?'Failed':'Elastic'}</span></td><td><svg><use href="#ic-ne"/></svg></td></tr>`;}).join('');
  $$('[data-reg]').forEach(row=>{const open=()=>{dialog.close();inspect(+row.dataset.reg);};row.onclick=open;row.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}};});
 }
 if(!dialog.open)dialog.showModal();
}
$('#nav-notes').onclick=()=>modalOpen('notes');$('#nav-register').onclick=$('#datafooter').onclick=()=>modalOpen('register');$('#close-dialog').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{modal=null;last=performance.now();});dialog.addEventListener('click',e=>{if(e.target===dialog){let r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
function inspectUI(snap,states){if(focus<0)return;let mass=camView==='damper',b=specs[focus],drift=states[focus].driftPct;
 let q=100*(mass?snap.travel:snap.roofs[focus]);$('#sp-main').innerHTML=signed(q)+' <span>cm</span>';
 let rows=mass?[['Mass state',enabled?'Coupled':'Parked'],['Damper period',periodDamper.toFixed(2)+' s'],['Roof motion',signed(snap.roofs[5]*100)+' cm']]:[['Natural period',b.periodS.toFixed(2)+' s'],[focus===2?'Ground-story drift':'Interstory drift',drift.toFixed(2)+'%'],[focus===2?'Drift capacity':'Peak roof motion',focus===2?CAP.toFixed(2)+'%':(100*sim.peaks[focus]).toFixed(1)+' cm']];
 $('#sp-rows').innerHTML=rows.map(([a,v])=>`<div><span>${a}</span><b>${v}</b></div>`).join('');$('#travel-track b').style.left=50+45*Math.tanh(snap.travel*.55)+'%';text('#sp-note',mass?(enabled?'The suspended mass lags the roof. Relative motion dissipates energy in the damper.':'The mass is parked for the baseline. Replay with TMD to release it under identical shaking.'):(focus===2&&time>=sim.failS?`Capacity exceeded at ${sim.failS.toFixed(2)} s. The open ground story has lost lateral support.`:b.note));
}
function ui(snap,states){text('#seconds',padTime(time));scrub.value=time;$('#timeline').style.setProperty('--val',(100*time/END).toFixed(2)+'%');const failed=time>=sim.failS;$('.pin.weak').style.setProperty('--util',Math.min(100,states[2].driftPct*100/CAP).toFixed(1)+'%');$('#eventnote').hidden=!failed||focus>=0;text('#eventnote',failed?'L1 CAPACITY EXCEEDED @ '+sim.failS.toFixed(2)+' s':'');$('.pin.weak').classList.toggle('failed',failed);text('#weaklabel',failed?'Story failed':'Soft story');graph.draw(time,enabled);inspectUI(snap,states);}
parameterUI();playUI();scene=await createScene(stage,inspect,viewChanged);$('#loading').hidden=true;last=performance.now();
function animate(now){
 const dt=Math.max(0,Math.min(.25,(now-last)/1000));last=now;
 if(playing&&!modal&&!scrubbing){
  if(time<END){time=Math.min(END,time+dt*speed);}
  if(time>=END){if(!enabled&&autoPair){hold+=dt;if(hold>1.0){run(true,false);chart='roof';chartUI();}}else{playing=false;playUI();}}
 }
 const roofs=sim.responses.map((a,i)=>at(i===5&&enabled?sim.damped:a,time)),snap={ground:at(sim.base,time),roofs,travel:enabled?at(sim.travel,time):0,fall:at(sim.col,time),sign:sim.failSign,after:time-sim.failS,playing:playing&&!modal};
 const states=specs.map((b,i)=>({name:b.name,stories:b.stories,periodS:b.periodS,driftPct:i===5&&enabled?Math.abs(roofs[5])*140/b.height:at(sim.drifts[i],time),collapsed:i===2&&time>=sim.failS,roofDispCm:roofs[i]*100,peakRoofCm:(enabled&&i===5?sim.peakD:sim.peaks[i])*100}));
 scene.update(snap,now);if(now-lastUi>60){ui(snap,states);lastUi=now;}
 window.__SCENE_STATE__={frame:++frame,t:now/1000,quake:{magnitude,distanceKm,timeS:time,pgaG:sim.pgaG,accelG:at(sim.acc,time)},buildings:states,damper:{enabled,roofDispCm:roofs[5]*100,travelCm:snap.travel*100,peakOffCm:sim.peaks[5]*100,peakOnCm:sim.peakD*100},view:camView,playing:playing&&!modal};requestAnimationFrame(animate);
}
document.addEventListener('visibilitychange',()=>{last=performance.now();});requestAnimationFrame(animate);
