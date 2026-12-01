export const parts=[
 ['Glass car','Carriage','The glazed cabin carries passengers in a steel sling, guided by rails on either side.'],
 ['Counterweight','Balance','Stacked filler weights balance the car and part of its rated load. They travel exactly as far in the opposite direction.'],
 ['Hoist ropes','Suspension','Five steel ropes connect the car sling to the counterweight. Friction in the sheave grooves transmits the driving force.'],
 ['Traction sheave','Transmission','A grooved wheel on the motor shaft grips the hoist ropes. A second, smaller sheave redirects them to the counterweight.'],
 ['Gearless machine','Drive assembly','A permanent-magnet motor turns the traction sheave directly, without a gearbox. Controlled torque gives the car a smooth start and stop.'],
 ['Disc brake','Holding brake','Spring-applied calipers grip a disc on the motor shaft when the car stops. Electrical release allows the machine to run.'],
 ['Guide rails','Guidance','A pair of fixed steel T-rails keeps the sling aligned in the shaft. Separate rails guide the counterweight.'],
 ['Speed governor','Overspeed protection','A separate rope loop follows the car. Excess speed trips the governor and actuates the safety gear on the car rails.'],
 ['Spring buffers','Pit protection','Compression springs in the pit absorb energy at the limit of overtravel. The car and counterweight clear them in normal service.'],
 ['Landing doors','Landing interlock','Each landing has its own locked door pair. The car-door operator couples to it only when the cabin is level at that floor.'],
 ['Car doors','Door operator','A belt-driven operator retracts the two glazed leaves into side pockets. Both car and landing doors must close before the lift can travel.']
];
const front='#dfc9a5',side='#a8b6a6',top='#e3e4cf',tint='#d0ded1',ink='#586e5e',accent='#ae6b40';
const path=(d,fill='none',more='')=>`<path d="${d}" fill="${fill}" ${more}/>`;
const circle=(x,y,r,fill='none',more='')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`;
function box(x,y,w,h,d,col=front){let u=d*.61;return path(`M${x} ${y}l${w} ${w*.22}v${h}l-${w} -${w*.22}Z`,col)+path(`M${x+w} ${y+w*.22}l${d} -${u}v${h}l-${d} ${u}Z`,side)+path(`M${x} ${y}l${d} -${u} ${w} ${w*.22} -${d} ${u}Z`,top)}
function wheel(x,y,r){let g=circle(x+4,y-2,r,'#b7bda5')+circle(x,y,r,front)+circle(x,y,r*.78,tint)+circle(x,y,r*.6);for(let i=0;i<6;i++){let a=i*Math.PI/3;g+=path(`M${x+Math.cos(a)*r*.25} ${y+Math.sin(a)*r*.25}L${x+Math.cos(a)*r*.72} ${y+Math.sin(a)*r*.72}`)}return g+circle(x,y,r*.22,'#af956e')}
export function diagram(i){let k='';if(i===0){k=box(18,27,32,35,15,tint)+box(16,24,35,4,16,front)+box(16,62,35,4,16,front)+path('M22 30v32m24-27v32m7-34v32M22 52l23 5m11-2 7-4M32 19V9m4 12V10m4 12V11')+path('m28 40 6-6m-4 10 8-9m19 5 4-6','none','stroke="#91aa9b"')}
 if(i===1){k=box(26,20,19,45,14,side);for(let j=0;j<9;j++)k+=box(23,24+j*4.5,22,3.3,13,'#a4b29d');k+=path('M22 19v49m3-47v47m22-43v47m12-53v46M36 16V6m4 9V5')+box(21,18,27,4,14)+box(21,67,27,4,14)}
 if(i===2){for(let j=0;j<5;j++)k+=path(`M${22+j*3.5} 69V28q1-16 13-16q15 0 15 15v29`,'none',`stroke="${j%2?ink:accent}" stroke-width="1.9"`);k+=box(18,64,22,6,8)}
 if(i===3){k=wheel(38,36,22)+wheel(59,62,11)+path('M16 69V36a22 22 0 0 1 39-14l13 30q2 5 2 13v9', 'none',`stroke="${accent}" stroke-width="2"`)}
 if(i===4){k=box(13,55,41,6,16)+box(24,49,19,8,15);for(let j=0;j<7;j++)k+=circle(33+j*2.8,34+j*1.0,16,j%2?front:'#ac956e');k+=wheel(54,42,17)+box(26,14,14,5,9,front)}
 if(i===5){k=wheel(43,41,23)+box(16,35,11,21,10,front)+box(55,27,10,19,8,front)+path('M20 58v7l12 3m29-19v7')}
 if(i===6){for(let x of [18,50]){k+=path(`M${x} 16l9-4 8 2-7 4 5 1-4 3-6-2-7 3-4-2 6-3Z`,top)+path(`M${x-6} 21v46l5 2 7-4 5 1 4-3V19l-4 3-6-2-7 3Z`,front)+path(`M${x-1} 23v45m7-48v45m5-42v42`)}}
 if(i===7){k=path('M22 63l19 6 19-8-19-6Z',side)+box(37,39,10,23,7)+wheel(40,33,16)+path('M24 72V33m32 35V33','none',`stroke="${accent}" stroke-width="1.8"`)+circle(37,28,4,front)+circle(45,38,4,front)}
 if(i===8){k=box(22,63,28,5,14)+box(36,29,10,34,7,side);for(let j=0;j<7;j++)k+=path(`M26 ${27+j*5}c0-7 31-8 31-2 0 3-8 4-15 6-11 2-16 4-16 6`,'none',`stroke="${accent}" stroke-width="2.2"`);k+=box(23,19,28,4,11,front)}
 if(i===9||i===10){k=box(16,22,41,46,10,side)+path('M20 28l32 7v34l-32-7Z',tint)+path('m35.7 32 .1 33m-10-24 5-6m10 12 6-8M21 55l30 7')+box(15,20,43,5,10)+box(15,66,44,3,10);if(i===9)k+=box(62,43,5,11,2)+circle(64.2,47,1.3,front);}
 return `<svg viewBox="0 0 82 82" aria-hidden="true"><g fill="none" stroke="#a5af9b" stroke-width=".6"><path d="M8 12v5m-2.5-2.5h5m61 54v5m-2.5-2.5h5M9 73h53" stroke-dasharray="2 2"/></g><g stroke="${ink}" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">${k}</g></svg>`
}
