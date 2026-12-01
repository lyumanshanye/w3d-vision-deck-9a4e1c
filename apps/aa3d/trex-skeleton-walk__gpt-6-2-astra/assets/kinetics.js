import * as T from 'three';
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),down=v(0,-1,0),forward=v(1,0,0),UP=v(0,1,0);
const {sin,cos,PI,abs,sqrt,min,max}=Math,tau=2*PI;
export const period=1.86,stride=2.62,encLen=6.15;
export const sat=x=>max(0,min(1,x)),fract=x=>x-Math.floor(x),smooth=x=>(x=sat(x),x*x*(3-2*x));
const ss=(a,b,x)=>smooth((x-a)/(b-a));
export function keyed(x,keys){if(x<=keys[0][0])return keys[0][1];for(let i=1;i<keys.length;i++){const [b,w]=keys[i],[a,h]=keys[i-1];if(x<=b)return h+(w-h)*ss(a,b,x);}return keys.at(-1)[1]}
const cadenceKeys=[[0,1],[.68,.94],[1.44,.55],[1.91,.32],[2.22,.94],[2.51,1.65],[2.93,1.14],[3.68,.71],[4.53,.89],[5.50,1],[encLen,1]];
const preySpeedKeys=[[0,.25],[1.45,.25],[1.92,.085],[2.40,.09],[2.61,.32],[2.97,2.07],[3.57,3.8],[5.35,4.15],[encLen,4.28]];
function integral(t,k){let total=0;for(let i=1;i<k.length;i++){const[a,h]=k[i-1],[b,w]=k[i],u=sat((t-a)/(b-a));total+=(b-a)*(h*u+(w-h)*(u*u*u-.5*u*u*u*u));if(t<=b)break}return total}
export const encounterCycles=(t,lead=0)=>integral(t,cadenceKeys)/period+lead*smooth(t/2.56);
export const cadence=(t,lead=0)=>{const u=sat(t/2.56);return t<0?1:keyed(t,cadenceKeys)+lead*(6*u*(1-u)/2.56)*period};
export const chapter=t=>t<1.14?'Approach':t<2.04?'Weight shift':t<2.58?'Lunge':t<3.04?'Contact':t<3.72?'Release':'Recovery';
function rig(model,materials){const bank={};model.scene.traverse(o=>{if(o.isMesh)bank[o.name]=o.geometry});return (name,parent,mat=materials.fossil)=>{if(!bank[name])throw Error('Missing osteological part: '+name);const m=new T.Mesh(bank[name],mat);m.name=name;m.castShadow=m.receiveShadow=true;parent.add(m);return m}}
function group(parent,name){const o=new T.Group();parent.add(o);o.name=name||'';return o}
function axis(mesh,a,b,unit=down){mesh.position.copy(a);mesh.quaternion.setFromUnitVectors(unit,v().subVectors(b,a).normalize());}
const clampCos=x=>Math.max(-1,Math.min(1,x));
function IK(a,b,l1,l2,fwd){const dir=b.clone().sub(a),D=dir.length();dir.divideScalar(D);const dst=min(l1+l2-.00001,max(abs(l1-l2)+.00001,D)),d=(l1*l1-l2*l2+dst*dst)/(2*dst),h=sqrt(max(0,l1*l1-d*d));const perp=fwd.clone().addScaledVector(dir,-fwd.dot(dir)).normalize();return a.clone().addScaledVector(dir,d).addScaledVector(perp,h)}
function step(p,duty=.61){const u=sat((p-duty)/(1-duty)),s=u*u*u*(u*(u*6-15)+10);return{advance:duty*.5-p+s, lift:sin(PI*u)**2,stance:p<duty,progress:p/duty,swing:u}}
// Preserve rigid bone surfaces: no interpolated skinning across a suture or joint.
export function axialWeights(g){if(g.attributes.skinIndex)return;const col=g.getAttribute('color'),n=g.attributes.position.count,ix=new Uint16Array(n*4),wt=new Float32Array(n*4);for(let i=0;i<n;i++){ix[4*i]=Math.min(39,Math.max(0,Math.round(col.getW(i)*255)));wt[4*i]=1}g.setAttribute('skinIndex',new T.Uint16BufferAttribute(ix,4));g.setAttribute('skinWeight',new T.Float32BufferAttribute(wt,4))}
function thoracicColumn(body,geom,mat){axialWeights(geom);const mesh=new T.SkinnedMesh(geom,mat);mesh.name='Trunk';mesh.castShadow=mesh.receiveShadow=true;body.add(mesh);const bones=[new T.Bone()],rests=[v()];mesh.add(bones[0]);bones[0].name='Sacral block';const ys=[3.378,3.37,3.358,3.344,3.327,3.308,3.282,3.252,3.220,3.188,3.158,3.131,3.111];for(let j=0;j<13;j++){const o=new T.Bone(),rest=v(.346+(2.339-.426)*j/12,ys[j],0);o.position.copy(rest).sub(rests.at(-1));bones.at(-1).add(o);o.name='Dorsal '+(j+1);bones.push(o);rests.push(rest)}const ribs=[];for(let j=0;j<13;j++)for(const s of [-1,1]){const b=new T.Bone();bones[j+1].add(b);b.name='Costovertebral joint';b.position.set(.077,.080,s*.161);bones.push(b);ribs.push({b,s,j})}mesh.updateWorldMatrix(true,true);mesh.bind(new T.Skeleton(bones));const chest=group(bones[13],'Pectoral reference');chest.position.copy(rests[13]).negate();return{mesh,chest,axis:bones.slice(1,14),ribs}}
export function makeRex(model,materials,scene){
 const root=group(scene,'Tyrannosaurus rex'),get=rig(model,materials),pivot=group(root,'Pelvic axis'),body=group(pivot,'Axial skeleton');body.position.y=-2.725;const ref=get('Trunk',body);body.remove(ref);const thorax=thoracicColumn(body,ref.geometry,ref.material),chest=thorax.chest;
 const cervs=Array.from({length:10},(_,i)=>get(i===9?'Atlas':i===8?'Axis':'Cervical',chest));const atlas=[.178,.179,.172,.164,.156,.15,.142,.137,.12,.099],cervA=[-.007,.185,.41,.671,.891,.969,.83,.594,.325,.119];
 const cran=group(chest,'Occipital joint'),brain=get('Cranium',cran);get('MaxillaryTeeth',cran,materials.enamel);const jaw=group(cran,'Mandibular hinge');jaw.position.set(-.124,-.303,0);get('Dentary',jaw);get('MandibularTeeth',jaw,materials.enamel);
 const tail=[];let tailLength=.0;for(let i=0;i<43;i++){
  const t=i/42,kind=i<10?0:i<25?1:2,nomL=[.218,.177,.131][kind],rad=[.094,.061,.035][kind],L=.222-.148*t,R=.091*(1-t)**.9+.0065;
  const b=get(['CaudalProximal','CaudalMiddle','CaudalDistal'][kind],body);b.scale.set(L/nomL,R/rad,R/rad);const c=i<34?get('Chevron',body):null;if(c)c.scale.setScalar((1-.90*t)*(.99-.58*ss(.11,.65,t)));tail.push({b,c,t,L,R});tailLength+=L;
 }
 const legs=[],arms=[];
 for(const s of [-1,1]){
  const fem=get('Femur',root),tib=get('Crus',root),met=get('Metatarsus',root);fem.scale.z=tib.scale.z=met.scale.z=s;
  const pes=group(root,'Pedal fan'),toes=[];let tip=null;for(let r=0;r<3;r++){const side=r-1,L=r===1?.604:r===0?.492:.49,A=(r===0?.448:.52)*side,rat=r===0?[.43,.30,.27]:r===1?[.344,.255,.185,.216]:[.295,.232,.174,.131,.168];let node=pes,offset=v(0,0,side*.111);const arc=[];for(let j=0;j<rat.length;j++){const m=get('Digit'+(2+r)+'P'+j,node);m.position.copy(offset);const q=rat[j];offset=v(cos(A)*q*L,-.055*q*(j===0?1.5:1),sin(A)*q*L);node=m;arc.push(m);if(r===1&&j===rat.length-1)tip=offset.clone().add(v(.017,-.007,0))}toes.push(arc)}pes.scale.z=s;legs.push({s,fem,tib,met,pes,toes,tip,ball:v()});
  const hu=get('Humerus',chest),fa=get('Forearm',chest),ma=get('Manus',chest);for(const o of [hu,fa,ma])o.scale.z=s;arms.push({s,hu,fa,ma});
 }
 function update(cycles,aTime=-1,weight=1){
  const phi=fract(cycles),h=tau*phi,active=aTime>=0,t=aTime;const K=k=>active?weight*keyed(t,k):0;
  const brace=K([[0,0],[.60,.04],[1.71,1],[2.0,.94],[2.48,.12],[3.15,.09],[4.32,0]]),hit=K([[0,0],[1.37,.04],[1.98,.09],[2.23,.46],[2.53,1],[2.85,.97],[3.14,.78],[3.62,.25],[4.56,0]]),intent=K([[0,0],[1.0,.56],[1.82,1],[3.34,1],[4.96,0]]),pulse=K([[0,0],[2.64,0],[2.79,1],[2.99,-.33],[3.31,0]]);
  const open=K([[0,0],[1.30,.035],[1.89,.17],[2.34,.47],[2.49,.48],[2.68,-.161],[2.92,-.16],[3.18,.195],[3.64,.09],[4.63,0]]),surge=K([[0,0],[1.16,-.042],[1.92,-.168],[2.18,-.065],[2.51,.354],[2.83,.318],[3.29,.156],[4.39,0]]);
  // A stiff but articulated dorsal chain transmits the pelvic rotation forward.
  // The small costovertebral excursion reverses on the opposite chest wall.
  thorax.axis.forEach((b,j)=>{const u=(j+.5)/13;b.rotation.set((.010*sin(h-.29+u*.31)+.007*hit)/13,(.043*cos(h-.55+u*.43)+.013*intent)/13,(.012*cos(2*h+.35)+.026*brace-.020*hit+.021*pulse)/13,'YXZ')});
  for(const{b,s,j}of thorax.ribs)b.rotation.x=s*(.013*sin(h-.45+j*.045)-.015*brace-.011*hit);
  pivot.position.set(.037*sin(2*h-.38)+surge,2.729-.041*cos(2*h-.46)-.183*brace-.218*hit,.077*sin(h-.285)-.049*intent-.056*hit);
  pivot.rotation.order='YXZ';pivot.rotation.set(.019*sin(h-.45)+.021*hit,-.028*cos(h-.34)+.064*intent+.024*pulse,.015*cos(2*h+.24)-.072*brace-.205*hit+.020*pulse,'YXZ');pivot.updateWorldMatrix(true,true);
  for(const leg of legs){const {s,fem,tib,met,pes}=leg;const p=fract(phi+(s>0?0:.5)),k=step(p),sway=sin(PI*k.swing),roll=.258*ss(.69,1,k.progress)*(k.stance?1:1-ss(0,.44,k.swing))+.097*k.lift;
   // Pivot about the tip of digit III as the heel rises. Holding this world
   // point fixed, rather than just the ankle, prevents toe skid at push-off.
   pes.position.set(0,0,0);pes.rotation.set(-s*.014*k.lift,-s*(.055+.072*k.lift),-roll);leg.toes.forEach((arc,r)=>arc.forEach((o,j)=>{o.rotation.z=(j===0?-.25:j===1?.39:.19)*roll-(j===0?.044:.11)*k.lift;o.rotation.y=j===0?(r-1)*.067*k.lift:0}));
   const tip=leg.toes[1].at(-1).localToWorld(leg.tip.clone());const ball=v(.13+stride*k.advance+.621*cos(.055),.006+.322*k.lift,s*(.321+.621*sin(.055)+.082*sway)).sub(tip);pes.position.copy(ball);const lean=.17+.22*ss(0,.82,k.progress)+.52*ss(.68,1,k.progress)-.74*ss(.08,.91,k.swing)+.05*hit;
   const hip=body.localToWorld(v(0,2.806,s*.477));const towardsHip=hip.clone().sub(ball),D=towardsHip.length();towardsHip.multiplyScalar(1/D);
   const md=v(-sin(lean),cos(lean),s*.031).normalize(),mL=.625;const reach=ball.clone().addScaledVector(md,mL).distanceTo(hip),R=2.398;
   // Solve the admissible ankle cone before the two-link knee. Near toe-off
   // the hock yields gradually rather than letting a straight knee separate.
   const allowed=Math.min(R,reach)-Math.max(0,.085-Math.abs(R-reach))**2/.34;
   if(reach>allowed+.000001){const co=clampCos((D*D+mL*mL-allowed*allowed)/(2*D*mL)),along=md.dot(towardsHip);md.addScaledVector(towardsHip,-along).normalize().multiplyScalar(Math.sqrt(Math.max(0,1-co*co))).addScaledVector(towardsHip,co)}
   const ankle=ball.clone().addScaledVector(md,mL);const knee=IK(hip,ankle,1.31,1.14,v(1,0,s*.072));
   axis(fem,hip,knee);axis(tib,knee,ankle);axis(met,ankle,ball);leg.ball.copy(ball);leg.planted=k.stance;
  }
  let end=v(-.892,3.268,0);let total=0;
  for(const {b,c,t,L,R} of tail){const sl=-.17-.045*sin(PI*t)-.044*cos(t*tau*.80)+.291*ss(.48,1,t)+.049*sin(h*2-.69-t*3.6)*(t+.18)+.062*brace-.108*hit;const ya=.095*sin(h-t*3.72-.39)*(.48+.52*t)-.102*sin(t*5.5)+.153*hit*cos(t*3.2)-.042*pulse;
   const dir=v(-cos(sl)*cos(ya),sin(sl),sin(ya)).normalize(),next=end.clone().addScaledVector(dir,L);b.position.lerpVectors(end,next,.5);b.quaternion.setFromUnitVectors(forward,dir.clone().negate());if(c){c.position.copy(next);c.position.y-=.81*R;c.quaternion.copy(b.quaternion)}end=next;total+=L;
  }
  let pos=v(2.421,3.101,0);let lastDir=forward;
  for(let i=0;i<cervs.length;i++){const b=cervs[i],u=i/9;const pitch=cervA[i]-.034+.031*cos(2*h+.52+u*.39)-pivot.rotation.z*.40+.197*brace*sin(PI*u)-(.29+.20*sin(PI*u))*hit-.068*intent*(.3+u);const yaw=.037*cos(h-.61)*(u-.20)-.095*intent-.034*hit+.058*pulse;const dir=v(cos(pitch)*cos(yaw),sin(pitch),cos(pitch)*sin(yaw));const next=pos.clone().addScaledVector(dir,atlas[i]);b.position.lerpVectors(pos,next,.5);b.quaternion.setFromUnitVectors(forward,dir);const sz=1.18-.235*u+.108*sin(PI*u);b.scale.set(atlas[i]/(i===9?.098:i===8?.127:.147),sz,sz);pos=next;lastDir=dir;}
  cran.position.copy(pos).addScaledVector(lastDir,.193);cran.rotation.set(-.017*sin(h-.8)-.035*hit+.095*pulse,-pivot.rotation.y*.55+.124*intent+.044*pulse,-.025-.68*pivot.rotation.z+.012*cos(h*2+.21)-.158*brace-.238*hit-.059*pulse,'YXZ');jaw.rotation.z=-.192-.012*sin(2*h+.30)-open;
  for(const {s,hu,fa,ma} of arms){const shoulder=v(2.302,2.254,s*.582),a=-.389+.102*sin(h+s*1.57)+.196*brace+.29*hit;const elbow=shoulder.clone().add(v(.377*sin(a),-.377*cos(a),s*.015));const b=1.18-.06*cos(h+s*1.57)+.41*brace+.235*hit;const wrist=elbow.clone().add(v(.252*sin(b),-.252*cos(b),-s*.021));axis(hu,shoulder,elbow);axis(fa,elbow,wrist);ma.position.copy(wrist);ma.rotation.set(.30*s,0,.39+.228*brace-.155*hit,'XYZ');}
  root.updateWorldMatrix(true,true);
 }
 return{root,body,cran,legs,tail,brain,update,get,anchor:(name)=>name==='cranium'?cran.localToWorld(v(.48,.323,.242)):name==='tail'?tail[13].b.localToWorld(v(0,0,.04)):name==='hip'?body.localToWorld(v(-.14,3.407,.336)):legs[1].pes.localToWorld(v(.14,0,0))};
}
export function makeCol(model,rex,materials,scene){
 const root=group(scene,'Triceratops'),ax=group(root,'Ceratopsian axis'),body=group(ax),get=rig(model,materials);body.position.y=-1.05;get('ColBody',body,materials.prey);const head=get('ColSkull',body,materials.prey);const tail=[];for(let i=0;i<17;i++){const b=rex.get('CaudalMiddle',body,materials.prey);tail.push(b)}const legs=[];for(const s of [-1,1])for(const hind of [false,true]){const n='Col'+(hind?'Hind':'Fore');const a=get(n+'Upper',root,materials.prey),b=get(n+'Lower',root,materials.prey),c=get(n+'Foot',root,materials.prey);a.scale.z=b.scale.z=c.scale.z=s;legs.push({a,b,c,hind,s})}root.visible=false;
 const gaitTable=[0];for(let j=1;j<622;j++){const tt=(j-.5)*.01;gaitTable[j]=gaitTable[j-1]+keyed(tt,preySpeedKeys)*.01/(.972+.565*ss(2.61,3.41,tt))}
 function update(t,w=1,exiting=false,lead=0){root.visible=t>=0&&w>.002;if(!root.visible)return;const esc=exiting?1-w:0;materials.prey.uniforms.reveal.value=smooth(t/.53)*(1-smooth((t-5.61)/.54))*(1-smooth((esc-.27)/.73));const travelled=integral(t,preySpeedKeys)+3.94*esc*esc,phi=fract((gaitTable[Math.floor(t*100)]||0)+3.94*esc*esc/1.537+.23),h=phi*tau;const duck=keyed(t,[[0,0],[1.11,.01],[2.17,.25],[2.56,.87],[2.73,1],[2.95,.04],[3.27,0]]),flinch=keyed(t,[[0,0],[2.53,0],[2.77,-.043],[3.07,.106],[3.30,-.025],[3.65,0]]),run=Math.max(ss(2.61,3.41,t),esc);const path=keyed(t,[[0,-1.13],[1.41,-.95],[2.55,-.835],[2.85,-.88],[4.6,-1.75],[encLen,-2.31]]);root.position.set(8.44+lead*stride+travelled-encounterCycles(t,lead)*stride,0,path);root.rotation.y=-.139+.397*run+.083*duck;
  ax.position.set(0,1.040-.022*cos(h*2)-.076*duck-.039*run,.025*sin(h));ax.rotation.set(.026*sin(h+.4),.023*cos(h),.021*cos(h*2)+flinch);
  head.position.set(1.015,1.208,0);head.rotation.set(-.034*sin(h),-.189-.39*duck+.138*run,.022*sin(2*h-.83)-.293*duck+.48*flinch-.092,'YXZ');let end=v(-.941,1.200,0);tail.forEach((b,i)=>{const u=i/16,L=.143-.089*u,ang=-.39+.153*u+.072*sin(h-u*2.8)*u,ya=.13*sin(h-.7-u*3.2)+.173*u;const dir=v(-cos(ang)*cos(ya),sin(ang),sin(ya)).normalize(),next=end.clone().addScaledVector(dir,L);b.position.lerpVectors(end,next,.5);b.quaternion.setFromUnitVectors(forward,dir.negate());const k=1.05-.86*u;b.scale.set(L/.177,k,1.12*k);end=next});ax.updateWorldMatrix(true,true);
  let settle=0;for(const l of legs){const {hind,s}=l;const p=fract(phi+(hind?.03:.41)+(s>0?.5:0)),k=step(p,.639-run*.10);l.foot=v((hind?-.535:.743)+(.972+.565*run)*k.advance,.158+.134*k.lift+run*k.lift*.065,s*((hind?.254:.304)+.011*k.lift));l.swingLift=k.lift;l.shoulder=v(hind?-.538:.743,hind?1.018:.954,s*(hind?.281:.335));body.localToWorld(l.shoulder);root.worldToLocal(l.shoulder);const d=l.shoulder.clone().sub(l.foot),L=(hind?.921:.858)-.013;settle=Math.max(settle,d.y-Math.sqrt(Math.max(.0001,L*L-d.x*d.x-d.z*d.z)))}
  ax.position.y-=settle;for(const {a,b,c,hind,s,foot,shoulder,swingLift} of legs){shoulder.y-=settle;const knee=IK(shoulder,foot,hind?.482:.41,hind?.439:.448,v(hind?1:-1,0,s*.10));axis(a,shoulder,knee);axis(b,knee,foot);c.position.copy(foot);c.rotation.z=-.09*swingLift;}

 }
 return {root,update,frill:()=>head.localToWorld(v(-.13,.69,.17))};
}
