// All recordings are views of the same uniformly sampled signal history.
const COLORS={ecg:'#86e2c0',ao:'#e8b976',lv:'#ee8f88',la:'#85ade2',pv:'#baa6ee'},mono='"Liberation Mono", Consolas, monospace';
class Plot{
 constructor(id){this.el=document.getElementById(id);this.ctx=this.el.getContext('2d',{willReadFrequently:true});this.resize()}
 resize(){const w=this.el.clientWidth,h=this.el.clientHeight;let d=Math.min(devicePixelRatio||1,2);if(w===this.w&&h===this.h&&d===this.d)return;this.w=w;this.h=h;this.d=d;this.el.width=Math.round(w*d);this.el.height=Math.round(h*d);this.ctx.setTransform(d,0,0,d,0,0)}
 clear(){this.resize();this.ctx.clearRect(0,0,this.w,this.h)}
 text(s,x,y,color='#8394a4',size=8,align='right'){let c=this.ctx;c.fillStyle=color;c.font=`${size}px ${mono}`;c.textAlign=align;c.textBaseline='middle';c.fillText(s,x,y)}
 line(x1,y1,x2,y2,color,width=.6){const c=this.ctx;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.strokeStyle=color;c.lineWidth=width;c.stroke()}
 dot(x,y,color,r=2.5){const c=this.ctx;c.fillStyle=color+'28';c.beginPath();c.arc(x,y,r+2.2,0,Math.PI*2);c.fill();c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
}
export class Scopes{
 constructor(){this.ecg=new Plot('ecg');this.pressure=new Plot('pressure');this.pv=new Plot('pv');this.window=3.35}
 draw(model){let s=model.sample,all=model.history,win=all.filter(a=>a.t>=s.t-this.window-.007);if(win.length<1)return;if(win.at(-1).t<s.t-.001)win.push(s);for(let p of [this.ecg,this.pressure,this.pv])p.clear();this.strip(this.ecg,win,s,true);this.strip(this.pressure,win,s,false);this.loop(all,s,model)}
 strip(plot,data,s,ecg){let ctx=plot.ctx,w=plot.w,h=plot.h;let left=ecg?19:25,right=w-5,top=ecg?9:6,bot=h-(ecg?6:15);if(bot-top<12||right-left<35)return;const t0=s.t-this.window;let X=t=>left+(t-t0)/this.window*(right-left);let vfTrace=ecg&&data.some(a=>a.rhythm==='vf');let ymin=ecg?(vfTrace?-1.02:-.34):-3,ymax=ecg?1.44:Math.max(132,...data.map(a=>Math.max(a.ao,a.lv)+4)),Y=y=>bot-(y-ymin)/(ymax-ymin)*(bot-top);
 // Fine recording-paper grid anchored in time: heavy lines every half second.
 for(let k=Math.ceil(t0*10);k<=Math.floor(s.t*10);k++){let x=X(k/10);plot.line(x,top,x,bot,k%5===0?'#34454f':'#22313b',k%5===0?.65:.45)}
 let stepy=ecg?.25:20;for(let k=ecg?Math.ceil(ymin/stepy):0;k*stepy<=ymax;k++){let yy=Y(k*stepy);plot.line(left,yy,right,yy,ecg?(k%2===0?'#2f4246':'#223136'):(k%3===0?'#32414c':'#232f39'),k%3===0?.65:.5)}
 for(let val of (ecg?[0,1]:[0,60,120]))plot.text(String(val),left-6,Y(val),'#91a1ae',9);
 if(!ecg){for(let k=-3;k<=0;k++){let x=X(s.t+k);plot.text(k===0?'now':`${k} s`,x,bot+9,'#768897',8,k===0?'right':'center')}}
 ctx.save();ctx.beginPath();ctx.rect(left-1,top-1,right-left+5,bot-top+2);ctx.clip();
 for(let key of (ecg?['ecg']:['ao','lv','la'])){ctx.beginPath();data.forEach((a,i)=>{let x=X(a.t),y=Y(a[key]);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y)});ctx.strokeStyle=COLORS[key];ctx.lineWidth=ecg?1.65:key==='la'?1.3:1.5;ctx.lineJoin='round';ctx.lineCap='round';if(ecg){ctx.save();ctx.strokeStyle='#8cedc81a';ctx.lineWidth=4.7;ctx.stroke();ctx.restore()}ctx.stroke();if(ecg){const grd=ctx.createLinearGradient(0,top,0,Y(0));grd.addColorStop(0,'#83ddba19');grd.addColorStop(1,'#83ddba01');ctx.lineTo(X(data.at(-1).t),Y(0));ctx.lineTo(X(data[0].t),Y(0));ctx.closePath();ctx.fillStyle=grd;ctx.fill()}}
 ctx.restore();for(let key of(ecg?['ecg']:['ao','lv','la']))plot.dot(right,Y(s[key]),COLORS[key],ecg?2.45:1.75);
 if(ecg&&s.rhythm==='normal'){let best=null,score=Infinity;for(let a of data){let sc=Math.abs((a.t-t0)/this.window-.46)+12*Math.abs(a.p-.217);if(sc<score&&a.rhythm==='normal'){score=sc;best=a}}
  if(best){let arr=data.filter(a=>a.beat===best.beat&&a.rhythm==='normal');for(const [tag,pp,lev] of [['P',.047,.15],['QRS',.217,1.06],['T',.524,.24]]){let a=arr.reduce((r,v)=>Math.abs(v.p-pp)<Math.abs(r.p-pp)?v:r,arr[0]);if(a&&Math.abs(a.p-pp)<.027){let y=Math.max(7,Y(lev)-(tag==='QRS'?7:8));plot.text(tag,X(a.t),y,'#c4e3d8',9,'center')}}}}
 }
 loop(data,s,model){const p=this.pv,c=p.ctx,h=p.h,w=p.w,l=23,r=w-17,t=12,b=h-17;if(b<t+8||r<l+10)return;const X=v=>l+(v-35)/102*(r-l),pmax=Math.max(135,...data.map(a=>a.lv+5)),Y=v=>b-v/pmax*(b-t);for(let vol=40;vol<=130;vol+=10){let x=X(vol);p.line(x,t,x,b,(vol%40===0)?'#38414e':'#26333c',.55);if(vol%40===0)p.text(String(vol),x,b+9,'#8c99a8',8,'center')}
 for(let y=0;y<=120;y+=30){let yy=Y(y);p.line(l,yy,r,yy,y%60===0?'#38424c':'#25313b',.55);if(y%60===0)p.text(String(y),l-4,yy,'#96a6b4',9)}p.text('mL',w-1,b+9,'#98a2b2',8);p.text('mmHg',0,5,'#8c9cab',8,'left');
 if(s.rhythm!=='vf'){let prior=data.filter(a=>a.rhythm===s.rhythm&&a.beat===s.beat-1&&a.t>=model.traceStart);let arr=data.filter(a=>a.rhythm===s.rhythm&&a.beat===s.beat&&a.t>=model.traceStart);
  const line=(a,stroke,fill,width)=>{if(a.length<2)return;c.beginPath();a.forEach((v,i)=>{if(i)c.lineTo(X(v.vol),Y(v.lv));else c.moveTo(X(v.vol),Y(v.lv))});if(fill){c.save();c.fillStyle=fill;c.fill();c.restore()}c.strokeStyle=stroke;c.lineWidth=width;c.lineJoin='round';c.stroke()};const grd=c.createLinearGradient(0,t,0,b);grd.addColorStop(0,'#bda4f322');grd.addColorStop(1,'#bda4f306');line(prior,'#9b87c8',grd,1.2);line(arr,COLORS.pv,null,1.8);
  for(let ph of [.405,.262,.767]){let pt=prior.findIndex(a=>a.p>ph);if(pt<1)continue;const a=prior[pt],aa=prior[Math.max(0,pt-2)],x=X(a.vol),y=Y(a.lv),ang=Math.atan2(Y(a.lv)-Y(aa.lv),X(a.vol)-X(aa.vol));c.save();c.translate(x,y);c.rotate(ang);c.beginPath();c.moveTo(2.3,0);c.lineTo(-2.4,-2);c.lineTo(-2.4,2);c.closePath();c.fillStyle='#bfa9ed';c.fill();c.restore()}
 }else{let v=data.filter(a=>a.rhythm==='vf'&&a.t>s.t-.8);c.beginPath();v.forEach((a,i)=>c[i?'lineTo':'moveTo'](X(a.vol),Y(a.lv)));c.strokeStyle='#bba6e6';c.lineWidth=1.4;c.stroke()}
 p.dot(X(s.vol),Y(s.lv),COLORS.pv,2.65)
 }
}
