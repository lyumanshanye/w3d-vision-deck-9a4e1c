import {at,END,N,DT,CAP,specs} from './model.js';
const nice=v=>{let p=10**Math.floor(Math.log10(Math.max(.00001,v))),n=v/p;return (n<=1?1:n<=2?2:n<=2.5?2.5:n<=3?3:n<=4?4:n<=5?5:n<=7.5?7.5:10)*p;},fmt=(n,d)=>Number(n.toFixed(d)).toString();
export function plotInstrument(canvas,seek){
 const ctx=canvas.getContext('2d'),bg=document.createElement('canvas'),g=bg.getContext('2d');let w=0,h=0,dpr=1,sim=null,kind='motion',subject=-1,max=1,domain=END,L=32,R=6,T=7,B=18,hover=null;const mono='9px "Liberation Mono", monospace';
 function measure(){let rect=canvas.getBoundingClientRect();w=Math.max(1,Math.round(rect.width));h=Math.max(1,Math.round(rect.height));dpr=Math.min(2,devicePixelRatio||1);canvas.width=bg.width=Math.round(w*dpr);canvas.height=bg.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);g.setTransform(dpr,0,0,dpr,0,0);if(sim)bake();}
 function x(v){return L+(w-L-R)*v/domain;}function positive(){return kind==='spectrum'||kind==='drift';}function y(v){return T+(h-T-B)*(positive()?1-v/max:(1-v/max)/2);}
 function line(c,x1,y1,x2,y2,col,ww=1){c.strokeStyle=col;c.lineWidth=ww;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();}
 function text(c,txt,xx,yy,align='left',col='#718071'){c.font=mono;c.textAlign=align;c.textBaseline='middle';c.fillStyle=col;c.fillText(txt,xx,yy);}
 function trace(c,series,col,width=1,amp=1,fill=false,end=END){
  c.beginPath();let last=Math.min(N-1,Math.round(end/DT)),step=Math.max(1,Math.floor(last/Math.max(1,w*2.65)));
  for(let i=0;i<=last;i+=step){let X=x(i*DT),Y=y(series[i]*amp);if(!i)c.moveTo(X,Y);else c.lineTo(X,Y);}c.lineTo(x(Math.min(end,END)),y(series[last]*amp));c.strokeStyle=col;c.lineWidth=width;c.lineJoin='round';c.stroke();if(fill){c.lineTo(x(Math.min(end,END)),y(0));c.lineTo(x(0),y(0));c.closePath();c.fillStyle='rgba(184,126,86,.10)';c.fill();}
 }
 function bake(){
  if(!w||!sim)return;g.clearRect(0,0,w,h);const isRoof=kind==='roof'||kind==='structure';domain=kind==='spectrum'?5:kind==='drift'?Math.min(END,Math.ceil(sim.failS/2)*2+2):END;max=nice(kind==='spectrum'?Math.max(...sim.spec.map(s=>s[1])):isRoof?100*sim.peaks[kind==='roof'?5:subject]:kind==='drift'?CAP*1.19:sim.pgaG);L=isRoof?28:32;
  for(let val of (positive()?[0,max/2,max]:[max,max/2,0,-max/2,-max])){let Y=y(val);line(g,L,Y,w-R,Y,val===0?'#b7beb0':'#dce1d4',.8);if(positive()||val===0||Math.abs(val)===max)text(g,(val<0?'−':'')+fmt(Math.abs(val),3)+(kind==='drift'?'%':''),L-6,Y,'right');}
  const ticks=kind==='spectrum'?5:4;for(let j=0;j<=ticks;j++){let val=domain*j/ticks,X=x(val);line(g,X,T,X,h-B,'#e2e5d9',.65);text(g,fmt(val,1)+'s',X,h-5.5,j===0?'left':j===ticks?'right':'center');}
  if(kind==='motion'){trace(g,sim.acc,'#b57450',1.27,1,true);}
  if(kind==='roof'){trace(g,sim.responses[5],'#b88361',1.55,100);trace(g,sim.damped,'#59856c',1.55,100);}
  if(kind==='structure'){trace(g,sim.responses[subject],'#63866e',1.45,100);}
  if(kind==='drift'){
   let hit=sim.failS<=END;trace(g,sim.drifts[2],'#b57652',1.55,1,true,hit?sim.failS:END);
   g.setLineDash([3,3]);line(g,L,y(CAP),w-R,y(CAP),'#986b51');g.setLineDash([]);text(g,'CAPACITY',L+5,y(CAP)-6,'left','#997158');
   if(hit){let X=x(sim.failS);g.fillStyle='rgba(176,137,106,.07)';g.fillRect(X,T,x(domain)-X,h-T-B);line(g,X,y(CAP),X,y(0),'#b48362',.85);g.beginPath();g.fillStyle='#946247';g.arc(X,y(CAP),2.6,0,Math.PI*2);g.fill();text(g,'LIMIT '+sim.failS.toFixed(2)+' s',Math.min(X+5,w-7),T+5,X>w-88?'right':'left','#805b41');}
  }
  if(kind==='spectrum'){
   g.beginPath();sim.spec.forEach(([tt,sa],i)=>{i?g.lineTo(x(tt),y(sa)):g.moveTo(x(tt),y(sa));});g.lineWidth=1.6;g.strokeStyle='#6e8970';g.stroke();g.lineTo(x(5),y(0));g.lineTo(x(.1),y(0));g.closePath();g.fillStyle='rgba(116,146,104,.12)';g.fill();
   specs.forEach((s,i)=>{const [tt,sa]=sim.spec.reduce((a,b)=>Math.abs(a[0]-s.periodS)<Math.abs(b[0]-s.periodS)?a:b);g.fillStyle='#ad7655';g.beginPath();g.arc(x(tt),y(sa),2.35,0,Math.PI*2);g.fill();text(g,'0'+(i+1),x(tt)+2,Math.min(h-B-5,Math.max(T+4,y(sa)+(i%2?9:-8))),'center','#6c735f');});
  }
 }
 function value(tx,enabled){switch(kind){case 'motion':return at(sim.acc,tx);case 'drift':return at(sim.drifts[2],tx);case 'structure':return at(sim.responses[subject],tx)*100;case 'roof':return at(enabled?sim.damped:sim.responses[5],tx)*100;default:return sim.spec[Math.max(0,Math.min(sim.spec.length-1,Math.round((tx-.1)/4.9*(sim.spec.length-1))))][1];}}
 function draw(t,enabled){
  if(!sim||!w)return;ctx.clearRect(0,0,w,h);ctx.drawImage(bg,0,0,w,h);let cursor=kind==='drift'?Math.min(sim.failS,t):t,X=x(cursor);
  if(kind!=='spectrum'){
   ctx.fillStyle='rgba(119,139,111,.045)';ctx.fillRect(L,T,Math.max(0,X-L),h-T-B);line(ctx,X,T,X,h-B,'#496558',.95);ctx.fillStyle='#354f40';ctx.beginPath();ctx.arc(X,y(value(cursor,enabled)),2.65,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.moveTo(X-3,T-3);ctx.lineTo(X+3,T-3);ctx.lineTo(X,T+.8);ctx.fill();
  }
  if(hover!==null){let frac=Math.max(0,Math.min(1,(hover-L)/(w-L-R))),tx=frac*domain,X=x(tx),val=value(tx,enabled),unit=kind==='drift'?'%':kind==='roof'||kind==='structure'?'cm':'g';
   ctx.setLineDash([2,2]);line(ctx,X,T,X,h-B,'#65765c');ctx.setLineDash([]);let str=(kind==='spectrum'?'T ':'t ')+tx.toFixed(2)+'s  ·  '+(kind==='drift'&&tx>sim.failS?'post-limit':val.toFixed(unit==='cm'?1:2)+' '+unit);ctx.font=mono;let bw=ctx.measureText(str).width+12,xx=Math.min(w-bw,Math.max(0,X-bw/2));ctx.fillStyle='#354b3e';ctx.fillRect(xx,1,bw,16);text(ctx,str,xx+6,9,'left','#f3f5e7');
  }
 }
 canvas.onpointermove=e=>{hover=e.clientX-canvas.getBoundingClientRect().left;};canvas.onpointerleave=()=>{hover=null;};canvas.onclick=e=>{if(kind!=='spectrum')seek(Math.max(0,Math.min(domain,(e.clientX-canvas.getBoundingClientRect().left-L)/(w-L-R)*domain)));};
 new ResizeObserver(measure).observe(canvas);measure();return{set(s,k,idx=-1){sim=s;kind=k;subject=idx;bake();},draw};
}
