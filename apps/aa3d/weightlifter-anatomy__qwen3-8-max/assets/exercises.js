// exercises.js - lift definitions: kinematic keyframe tracks, bar path, breathing, phases
import * as THREE from 'three';
const clamp=(v,a,b)=>v<a?a:(v>b?b:v);
const D2R=Math.PI/180;

function makeTrack(keys){ // keys: [[u,v],...] sorted, wraps
  return (u)=>{
    const n=keys.length;
    let uu=((u%1)+1)%1;
    if(uu<keys[0][0]){ // wrap segment from last to first
      const a=keys[n-1], b=keys[0];
      const span=(1-a[0])+b[0]; const t=((1-a[0])+uu)/span;
      const s=t*t*(3-2*t); return a[1]+(b[1]-a[1])*s;
    }
    let i=0; while(i<n-2 && keys[i+1][0]<=uu) i++;
    const a=keys[i], b=keys[i+1];
    const t=clamp((uu-a[0])/((b[0]-a[0])||1e-6),0,1);
    const s=t*t*(3-2*t);
    return a[1]+(b[1]-a[1])*s;
  };
}
const T = (o)=>{ const r={}; for(const k in o) r[k]=makeTrack(o[k]); return r; };

// phases: [u0,u1,name,kind]
function phaseAt(u, phases){
  const uu=((u%1)+1)%1;
  for(const p of phases) if(uu>=p[0] && uu<p[1]) return p;
  return phases[phases.length-1];
}

export const EXERCISES = {
squat:{
  id:'squat', label:'Back squat', short:'SQUAT', equipment:'rack',
  load:'100 kg', tempo:'3 s down · 1 s pause · 2 s up', cycle:4.6,
  bar:{grip:0.42, restY:1.40, onBack:true},
  phases:[[0.00,0.10,'Setup · brace','setup'],[0.10,0.46,'Lowering (eccentric)','lowering'],
          [0.46,0.54,'Bottom · reversal','bottom'],[0.54,0.92,'Lifting (concentric)','lifting'],
          [0.92,1.00,'Lockout','lockout']],
  tracks:T({
    pelvisY:[[0.00,0.988],[0.10,0.986],[0.30,0.760],[0.46,0.560],[0.54,0.560],[0.72,0.760],[0.92,0.988],[1.00,0.988]],
    barWantZ:[[0.00,0.014],[1.00,0.014]],
    lean:[[0.00,9],[0.10,11],[0.30,32],[0.46,44],[0.54,44],[0.72,32],[0.80,20],[0.92,9],[1.00,9]],
    lumbar:[[0.00,-6],[0.46,12],[0.54,12],[0.92,-6],[1.00,-6]],
    pelvisTilt:[[0.00,4],[0.46,16],[0.54,16],[0.92,4],[1.00,4]],
    neckFlex:[[0.00,-6],[0.46,-14],[0.54,-14],[0.92,-6],[1.00,-6]],
    headFlex:[[0.00,6],[0.46,14],[0.54,14],[0.92,6],[1.00,6]],
    kneeOut:[[0.00,10],[0.46,17],[0.54,17],[0.92,10],[1.00,10]],
    breath:[[0.00,0.15],[0.09,0.95],[0.46,0.80],[0.54,0.78],[0.80,0.30],[0.92,0.10],[1.00,0.15]],
    brace:[[0.00,0.25],[0.10,0.95],[0.46,1.00],[0.54,1.00],[0.88,0.70],[0.94,0.25],[1.00,0.25]],
    armAbd:[[0.00,42],[1.00,42]],
    armFlex:[[0.00,-32],[0.46,-24],[0.54,-24],[0.92,-32],[1.00,-32]],
    armRot:[[0.00,-8],[1.00,-8]],
    elbowBend:[[0.00,72],[1.00,72]],
    wristExt:[[0.00,42],[1.00,42]],
  }),
  feet:{x:0.155,z:-0.040,toeOut:20},
  camera:{target:[0,1.05,0], dist:3.4, az:0.55, pol:1.35},
},

deadlift:{
  id:'deadlift', label:'Deadlift', short:'DEADLIFT', equipment:'platform',
  load:'140 kg', tempo:'2 s pull · 1 s lockout · 2 s lower', cycle:5.2,
  bar:{grip:0.30, restY:0.225, onBack:false},
  phases:[[0.00,0.12,'Set-up · slack out','setup'],[0.12,0.20,'First pull (floor)','lifting'],
          [0.20,0.52,'Lifting (concentric)','lifting'],[0.52,0.62,'Lockout','lockout'],
          [0.62,0.95,'Lowering (eccentric)','lowering'],[0.95,1.00,'Bar docked','setup']],
  tracks:T({
    // bar height drives everything: 0.225 = plates on floor, 0.78 = lockout at hips
    barY:[[0.00,0.225],[0.12,0.225],[0.52,0.760],[0.62,0.760],[0.95,0.225],[1.00,0.225]],
    barZ:[[0.00,0.012],[0.20,0.020],[0.40,0.006],[0.52,-0.004],[0.62,-0.004],[0.80,0.012],[0.95,0.012],[1.00,0.012]],
    pelvisZ:[[0.00,-0.115],[0.12,-0.115],[0.34,-0.055],[0.52,-0.010],[0.62,-0.010],[0.90,-0.100],[0.95,-0.115],[1.00,-0.115]],
    lean:[[0.00,46],[0.12,46],[0.34,26],[0.52,4],[0.62,2],[0.90,42],[0.95,46],[1.00,46]],
    lumbar:[[0.00,10],[0.12,10],[0.52,-8],[0.62,-8],[0.95,10],[1.00,10]],
    pelvisTilt:[[0.00,14],[0.12,14],[0.52,-4],[0.62,-4],[0.95,14],[1.00,14]],
    neckFlex:[[0.00,-2],[0.52,-8],[0.62,-8],[0.95,-2],[1.00,-2]],
    headFlex:[[0.00,8],[0.52,4],[0.62,4],[0.95,8],[1.00,8]],
    kneeOut:[[0.00,8],[0.52,8],[1.00,8]],
    breath:[[0.00,0.20],[0.10,1.00],[0.12,1.00],[0.52,0.92],[0.60,0.55],[0.70,0.20],[0.95,0.25],[1.00,0.20]],
    brace:[[0.00,0.30],[0.11,1.00],[0.52,1.00],[0.62,0.90],[0.90,0.85],[0.96,0.30],[1.00,0.30]],
    armAbd:[[0.00,7],[1.00,7]],
    armFlex:[[0.00,4],[0.52,-2],[1.00,4]],
    armRot:[[0.00,0],[1.00,0]],
    elbowBend:[[0.00,6],[0.52,4],[1.00,6]],
    wristExt:[[0.00,12],[1.00,12]],
    shoulderY:[[0.00,0.98],[0.12,0.98],[0.52,1.42],[0.62,1.44],[0.95,0.98],[1.00,0.98]],
  }),
  feet:{x:0.135,z:-0.045,toeOut:12},
  armReach:0.615,
  camera:{target:[0,0.95,0], dist:3.5, az:0.62, pol:1.40},
},

bench:{
  id:'bench', label:'Bench press', short:'BENCH PRESS', equipment:'bench',
  load:'80 kg', tempo:'2 s lower · 1 s pause · 1.5 s press', cycle:4.4,
  bar:{grip:0.41, restY:1.30, onBack:false},
  supine:true,
  phases:[[0.00,0.08,'Unrack · set','setup'],[0.08,0.46,'Lowering (eccentric)','lowering'],
          [0.46,0.54,'Chest touch','bottom'],[0.54,0.92,'Lifting (concentric)','lifting'],
          [0.92,1.00,'Lockout','lockout']],
  tracks:T({
    barY:[[0.00,1.175],[0.08,1.175],[0.46,0.665],[0.54,0.665],[0.92,1.175],[1.00,1.175]],
    barZ:[[0.00,0.000],[0.08,0.004],[0.46,0.062],[0.54,0.062],[0.92,0.000],[1.00,0.000]],
    elbowBend:[[0.00,8],[0.08,8],[0.46,100],[0.54,100],[0.92,8],[1.00,8]],
    armAbd:[[0.00,52],[0.46,68],[0.54,68],[0.92,52],[1.00,52]],
    armFlex:[[0.00,-8],[0.46,16],[0.54,16],[0.92,-8],[1.00,-8]],
    wristExt:[[0.00,26],[1.00,26]],
    arch:[[0.00,10],[0.46,16],[0.54,16],[0.92,10],[1.00,10]],
    legDrive:[[0.00,0],[0.46,0.35],[0.54,0.4],[0.92,0],[1.00,0]],
    breath:[[0.00,0.30],[0.08,0.95],[0.46,0.85],[0.54,0.85],[0.80,0.35],[0.92,0.20],[1.00,0.30]],
    brace:[[0.00,0.30],[0.08,0.95],[0.46,1.00],[0.54,1.00],[0.88,0.60],[0.94,0.30],[1.00,0.30]],
  }),
  feet:{x:0.20,z:0.30,toeOut:24},
  bench:{top:0.44, z:-0.10, padLen:1.22, padW:0.29},
  camera:{target:[0,0.78,0], dist:3.0, az:1.15, pol:1.25},
},

ohp:{
  id:'ohp', label:'Overhead press', short:'OVERHEAD PRESS', equipment:'rack',
  load:'50 kg', tempo:'2 s press · 2 s lower', cycle:4.0,
  bar:{grip:0.31, restY:1.40, onBack:false},
  phases:[[0.00,0.08,'Rack position · brace','setup'],[0.08,0.46,'Lifting (concentric)','lifting'],
          [0.46,0.56,'Lockout overhead','lockout'],[0.56,0.94,'Lowering (eccentric)','lowering'],
          [0.94,1.00,'Back on shoulders','setup']],
  tracks:T({
    barY:[[0.00,1.400],[0.08,1.400],[0.46,2.045],[0.56,2.050],[0.94,1.400],[1.00,1.400]],
    barZ:[[0.00,0.055],[0.08,0.058],[0.22,0.030],[0.40,-0.030],[0.46,-0.045],[0.56,-0.045],
          [0.72,-0.020],[0.86,0.040],[0.94,0.055],[1.00,0.055]],
    elbowBend:[[0.00,95],[0.08,95],[0.46,6],[0.56,4],[0.94,95],[1.00,95]],
    armAbd:[[0.00,26],[0.46,12],[0.56,10],[0.94,26],[1.00,26]],
    armFlex:[[0.00,-6],[0.20,4],[0.46,178],[0.56,180],[0.80,120],[0.94,-6],[1.00,-6]],
    wristExt:[[0.00,30],[0.46,10],[1.00,30]],
    lean:[[0.00,4],[0.20,-8],[0.46,-2],[0.56,2],[0.80,4],[0.94,4],[1.00,4]],
    lumbar:[[0.00,-4],[0.20,-14],[0.46,-6],[0.56,-2],[0.94,-4],[1.00,-4]],
    pelvisTilt:[[0.00,2],[0.20,-6],[0.46,0],[1.00,2]],
    kneeBend:[[0.00,6],[0.06,14],[0.16,8],[0.46,3],[0.56,3],[0.94,6],[1.00,6]],
    headFlex:[[0.00,0],[0.20,-22],[0.46,-8],[0.56,6],[0.80,-6],[0.94,0],[1.00,0]],
    neckFlex:[[0.00,0],[0.20,14],[0.46,6],[0.56,-4],[0.94,0],[1.00,0]],
    breath:[[0.00,0.35],[0.07,0.95],[0.30,0.85],[0.46,0.30],[0.56,0.20],[0.80,0.55],[0.94,0.35],[1.00,0.35]],
    brace:[[0.00,0.40],[0.08,1.00],[0.46,0.85],[0.56,0.55],[0.80,0.80],[0.94,0.45],[1.00,0.40]],
    kneeOut:[[0.00,8],[1.00,8]],
  }),
  feet:{x:0.145,z:-0.035,toeOut:14},
  camera:{target:[0,1.35,0], dist:3.4, az:0.60, pol:1.35},
},

curl:{
  id:'curl', label:'Biceps curl', short:'BICEPS CURL', equipment:'platform',
  load:'40 kg', tempo:'1.5 s curl · 2 s lower', cycle:3.4,
  bar:{grip:0.20, restY:0.76, onBack:false},
  phases:[[0.00,0.06,'Start · arms long','setup'],[0.06,0.44,'Lifting (concentric)','lifting'],
          [0.44,0.54,'Top squeeze','lockout'],[0.54,0.94,'Lowering (eccentric)','lowering'],
          [0.94,1.00,'Arms long','setup']],
  tracks:T({
    curlAng:[[0.00,6],[0.06,6],[0.44,132],[0.54,134],[0.94,6],[1.00,6]],
    armAbd:[[0.00,9],[0.44,6],[1.00,9]],
    armFlex:[[0.00,2],[0.44,-14],[0.54,-14],[0.94,2],[1.00,2]],
    supination:[[0.00,35],[0.20,70],[0.44,95],[0.54,95],[0.94,35],[1.00,35]],
    wristExt:[[0.00,8],[1.00,8]],
    lean:[[0.00,2],[0.44,-4],[0.54,-4],[0.94,2],[1.00,2]],
    lumbar:[[0.00,-6],[0.44,-10],[1.00,-6]],
    breath:[[0.00,0.25],[0.06,0.55],[0.44,0.20],[0.54,0.30],[0.94,0.60],[1.00,0.25]],
    brace:[[0.00,0.30],[0.44,0.55],[0.54,0.50],[0.94,0.35],[1.00,0.30]],
    kneeBend:[[0.00,5],[1.00,5]],
    kneeOut:[[0.00,7],[1.00,7]],
  }),
  feet:{x:0.140,z:-0.035,toeOut:12},
  curlArc:{r:0.305, elbowZ:0.012},
  camera:{target:[0,1.05,0], dist:2.9, az:0.42, pol:1.40},
},
};
export const EX_ORDER=['squat','deadlift','bench','ohp','curl'];
export {makeTrack, phaseAt};
