// The five acts of the siege. Each phase rebuilds the armies and scripts their moves.
import * as THREE from 'three';
import { CITADEL, BREACH_EDGE, heightAt, shoreX } from './geo.js';
import { mulberry32, clamp } from './utils.js';
import { PLATEAU } from './geo.js';
const PLATEAU_H = ()=>PLATEAU;

const V = new THREE.Vector3();
export function wallSlots(city, every=1, side){
  const out=[];
  for(const w of city.walkPts){
    if(side==='west' && !(w.nx < -0.2)) continue;
    if(side==='south' && !(w.nz > 0.2)) continue;
    out.push({x:w.x, y:w.y, z:w.z, face:Math.atan2(w.nx, w.nz)});
  }
  return out.filter((_,i)=> i%every===0);
}
export function towerSlots(city){
  const out=[];
  for(const t of city.towerTops){
    for(let k=0;k<4;k++){
      const a = k/4*Math.PI*2 + 0.4;
      out.push({x:t.x+Math.cos(a)*(t.s-1.0), y:t.y, z:t.z+Math.sin(a)*(t.s-1.0), face:a+Math.PI/2});
    }
  }
  return out;
}
function townSlots(n, seed, r0=120, r1=330){
  const rng = mulberry32(seed); const out=[];
  for(let i=0;i<n;i++){
    const a=rng()*Math.PI*2, r=r0+rng()*(r1-r0);
    const x=Math.cos(a)*r*1.05, z=Math.sin(a)*r*0.95+30;
    const y=heightAt(x,z);
    if(y<1||y>7){ i--; continue; }
    out.push({x, y, z, face:rng()*Math.PI*2});
  }
  return out;
}
const F = Math.PI/2;   // facing east (+x)

export const PHASES = [
{
  id:'assault', num:'I', title:'I · Battle at the walls',
  hour:9.2, view:'fly',
  desc:'Daylight. The Achaean host advances from the ship-station across the plain of the Scamander while Trojan archers hold the wall-walk and the towers. A Trojan sally pours out of the Scaean Gate to meet the spear-wall in the open.',
  build(ctx){
    const {A, city} = ctx;
    const ph = A.addUnit({fac:'greek', kind:'spear', count:96, form:'phalanx', cols:24, spacing:1.05, x:-620, z:60, face:F, speed:1.9, name:'Achaean spear-wall'});
    A.setRoute(ph, [{t:0,x:-500,z:60,face:F},{t:14,x:-420,z:55,face:F},{t:46,x:-185,z:35,face:F},{t:300,x:-165,z:30,face:F}]);
    A.setOrder(ph,'march');
    const ph2 = A.addUnit({fac:'greek', kind:'spear', count:48, form:'phalanx', cols:24, spacing:1.05, x:-640, z:-70, face:F, speed:1.9, name:'second rank'});
    A.setRoute(ph2, [{t:0,x:-520,z:-70,face:F},{t:16,x:-440,z:-70,face:F},{t:50,x:-200,z:-60,face:F},{t:300,x:-185,z:-55,face:F}]);
    A.setOrder(ph2,'march');
    const arch = A.addUnit({fac:'greek', kind:'bow', count:34, form:'line', spacing:2.2, x:-430, z:130, face:F, name:'Achaean archers'});
    A.setRoute(arch, [{t:0,x:-380,z:130,face:F},{t:40,x:-300,z:120,face:F},{t:300,x:-290,z:120,face:F}]);
    A.setOrder(arch,'shoot');
    const sally = A.addUnit({fac:'trojan', kind:'spear', count:46, form:'phalanx', cols:12, spacing:1.1, x:-70, z:20, face:-F, speed:2.6, name:'Trojan sally from the Scaean Gate'});
    A.setRoute(sally, [{t:0,x:-40,z:10,face:-F},{t:10,x:-40,z:10,face:-F},{t:34,x:-165,z:25,face:-F},{t:120,x:-180,z:30,face:-F},{t:160,x:-60,z:15,face:-F},{t:200,x:-40,z:10,face:-F},{t:260,x:-160,z:25,face:-F},{t:400,x:-170,z:28,face:-F}]);
    A.setOrder(sally,'march');
    const wall = A.addUnit({fac:'trojan', kind:'bow', count:34, form:'wall', x:0,z:0, static:true, pose:'arch', name:'archers on the wall-walk'});
    A.setFixed(wall, wallSlots(city, 2, 'west').concat(wallSlots(city,3,'south')));
    A.setOrder(wall,'shoot');
    const tw = A.addUnit({fac:'trojan', kind:'bow', count:16, form:'wall', static:true, pose:'arch', name:'tower archers'});
    A.setFixed(tw, towerSlots(city));
    A.setOrder(tw,'shoot');
    const guard = A.addUnit({fac:'trojan', kind:'spear', count:22, form:'crowd', radius:26, x:-6, z:-6, y:23.5, static:true, name:'citadel guard'});
    A.setOrder(guard,'idle');
    // chariots
    for(let i=0;i<3;i++){
      const ch = A.addChariot({fac:'trojan', x:-140, z:-120+i*90, face:-F});
      A.setRoute(ch, [{t:0,x:-120,z:-140+i*100,face:-F},{t:20,x:-260,z:-90+i*80,face:-F+0.6},
        {t:45,x:-300,z:60+i*40,face:F+2.4},{t:70,x:-160,z:120,face:F},{t:95,x:-260,z:-40,face:-F+0.5},{t:130,x:-140,z:-120+i*90,face:-F}]);
      const crew = A.addUnit({fac:'trojan', kind:'spear', count:2, form:'line', spacing:0.5, x:-140, z:-120+i*90, speed:9});
      A.setRoute(crew, ch.route); A.setOrder(crew,'ride');
    }
    for(let i=0;i<3;i++){
      const ch = A.addChariot({fac:'greek', x:-520, z:-180+i*40, face:F});
      A.setRoute(ch, [{t:0,x:-560,z:-190+i*50,face:F},{t:25,x:-380,z:-160+i*40,face:F-0.4},
        {t:55,x:-300,z:-40+i*30,face:F+0.9},{t:85,x:-420,z:-140+i*40,face:-F},{t:120,x:-560,z:-190+i*50,face:F}]);
      const crew = A.addUnit({fac:'greek', kind:'spear', count:2, form:'line', spacing:0.5, x:-520, z:-180+i*40, speed:9});
      A.setRoute(crew, ch.route); A.setOrder(crew,'ride');
    }
    A.clash(ph, sally, 0.30); A.clash(ph2, sally, 0.18);
    ctx.volleys = [ {every:2.4, from:wall, to:ph, n:6}, {every:2.4, from:tw, to:ph2, n:3},
                    {every:3.0, from:arch, to:sally, n:6}, {every:5.0, from:sally, to:ph, n:3} ];
  },
  update(ctx, t, dt){
    ctx.city.gates.scaean.target = (t>8 && t<160) || t>250 ? 1 : 0.0;
    ctx.city.gates.south.target = 0; ctx.city.gates.east.target=0; ctx.city.gates.north.target=0;
    ctx.city.setBreach(false);
    ctx.setFleetOnce('beached');
  }
},
{
  id:'siege', num:'II', title:'II · The long siege',
  hour:16.6, view:'camp',
  desc:'Years of stalemate: the Achaeans live behind their ship-wall and palisade, the Trojans behind their walls and the ditch of the lower town. Foraging, herd animals, watchfires — the war settles into routine between battles.',
  build(ctx){
    const {A, city} = ctx;
    const guard = A.addUnit({fac:'greek', kind:'spear', count:44, form:'line', spacing:3.4, x:shoreX(0)+165, z:0, face:F, static:true, name:'watch on the palisade'});
    A.setFixed(guard, Array.from({length:44}, (_,i)=>{ const z=-250+i*13; const x=shoreX(z)+168; return {x, y:heightAt(x,z), z, face:F}; }));
    A.setOrder(guard,'idle');
    const forage = A.addUnit({fac:'greek', kind:'spear', count:30, form:'crowd', radius:70, x:-430, z:-220, static:true, name:'foragers at the river'});
    A.setOrder(forage,'idle');
    const arch = A.addUnit({fac:'greek', kind:'bow', count:10, form:'line', spacing:6, x:shoreX(60)+166, z:60, face:F, static:true, pose:'arch'});
    A.setOrder(arch,'idle');
    const watch = A.addUnit({fac:'trojan', kind:'bow', count:22, form:'wall', static:true, pose:'arch', name:'wall watch'});
    A.setFixed(watch, wallSlots(city, 3));
    A.setOrder(watch,'idle');
    const town = A.addUnit({fac:'trojan', kind:'spear', count:44, form:'crowd', radius:0, x:0, z:0, static:true, name:'people of the lower town'});
    A.setFixed(town, townSlots(44, 5));
    A.setOrder(town,'idle');
    const herd = A.addUnit({fac:'trojan', kind:'spear', count:14, form:'crowd', radius:40, x:150, z:200, static:true, name:'herdsmen beyond the ditch'});
    A.setOrder(herd,'idle');
    const ch = A.addChariot({fac:'trojan', x:-60, z:120, face:2.2});
    const crew = A.addUnit({fac:'trojan', kind:'spear', count:2, form:'line', spacing:0.5, x:-60, z:120});
    A.setRoute(crew, [{t:0,x:-60,z:120,face:2.2},{t:40,x:-140,z:180,face:2.6},{t:80,x:-60,z:220,face:F},{t:120,x:-60,z:120,face:2.2}]);
    A.setRoute(ch, crew.route); A.setOrder(crew,'ride');
    ctx.volleys = [];
  },
  update(ctx, t){
    for(const g of Object.values(ctx.city.gates)) g.target = 0;
    ctx.city.gates.scaean.target = 0.35;
    ctx.city.setBreach(false);
    ctx.setFleetOnce('beached');
  }
},
{
  id:'deception', num:'III', title:'III · The Horse and the empty beach',
  hour:7.6, view:'plain',
  desc:'Morning. The fleet has stood out to Tenedos; the camp smoulders as if abandoned in haste. On the plain stands a great wooden horse with one man bound beside it. From the walls, the Trojans watch and argue: burn it, pierce it, or draw it up to the citadel as an offering to Athena.',
  build(ctx){
    const {A, city} = ctx;
    const watchers = A.addUnit({fac:'trojan', kind:'spear', count:36, form:'wall', static:true, name:'crowds on the wall-walk'});
    A.setFixed(watchers, wallSlots(city, 1, 'west'));
    A.setOrder(watchers,'idle');
    const scouts = A.addUnit({fac:'trojan', kind:'spear', count:14, form:'crowd', radius:14, x:-150, z:-20, speed:1.6, name:'scouts circling the Horse'});
    A.setRoute(scouts, [{t:0,x:-60,z:10,face:-F},{t:25,x:-120,z:-10,face:-F},{t:50,x:-150,z:-45,face:2.6},{t:90,x:-185,z:-5,face:F+2.0},{t:130,x:-150,z:25,face:0.4},{t:170,x:-60,z:10,face:-F}]);
    A.setOrder(scouts,'march');
    const sinon = A.addUnit({fac:'greek', kind:'spear', count:1, form:'line', x:-163, z:-34, face:1.2, static:true, name:'Sinon, left behind (epic)'});
    A.setOrder(sinon,'idle');
    const town = A.addUnit({fac:'trojan', kind:'spear', count:30, form:'crowd', radius:0, x:0,z:0, static:true, name:'townfolk at the gates'});
    A.setFixed(town, townSlots(30, 9, 110, 200));
    A.setOrder(town,'idle');
    ctx.volleys = [];
  },
  update(ctx, t){
    for(const g of Object.values(ctx.city.gates)) g.target = 0;
    ctx.city.setBreach(false);
    ctx.setFleetOnce('sailing');
    ctx.horse.visible = true;
    ctx.horse.setRouteOnce([{t:0,x:-168,z:-30,face:1.35},{t:400,x:-168,z:-30,face:1.35}]);
    ctx.horse.hatchTarget = 0;
  }
},
{
  id:'procession', num:'IV', title:'IV · The Horse is taken inside',
  hour:17.8, view:'walls',
  desc:'Evening. The wall is opened where it faces the plain and the horse is dragged up the tell on its cradle, ropes over the shoulders of the town. Garlands, torches and singing: Ilion takes the offering within its walls as the light fails.',
  build(ctx){
    const {A, city} = ctx;
    const pull = A.addUnit({fac:'trojan', kind:'spear', count:36, form:'phalanx', cols:6, spacing:1.5, x:-180, z:-40, face:1.0, speed:1.15, name:'ropes: dragging the Horse'});
    A.setRoute(pull, [{t:0,x:-186,z:-44,face:1.15},{t:16,x:-140,z:-52,face:1.25},{t:40,x:-72,z:-52,face:1.35},{t:62,x:-30,z:-30,face:1.9},{t:95,x:-14,z:-14,face:2.3},{t:400,x:-14,z:-14,face:2.3}]);
    A.setOrder(pull,'pull');
    const follow = A.addUnit({fac:'trojan', kind:'spear', count:40, form:'crowd', radius:16, x:-150, z:-20, speed:1.2, static:true, pose:'cheer', name:'procession with garlands'});
    A.setRoute(follow, [{t:0,x:-176,z:-24,face:1.2},{t:20,x:-130,z:-36,face:1.3},{t:48,x:-66,z:-40,face:1.5},{t:75,x:-20,z:-16,face:2.2},{t:400,x:-16,z:-10,face:2.4}]);
    A.setOrder(follow,'cheer');
    const cheer = A.addUnit({fac:'trojan', kind:'spear', count:40, form:'crowd', radius:0, x:0,z:0, static:true, pose:'cheer', name:'rejoicing in the citadel'});
    A.setFixed(cheer, wallSlots(city,2).concat(townSlots(16, 21, 100, 160)));
    A.setOrder(cheer,'cheer');
    ctx.volleys = [];
  },
  update(ctx, t){
    for(const g of Object.values(ctx.city.gates)) g.target = 0;
    ctx.city.setBreach(true);
    ctx.setFleetOnce('gone');
    ctx.horse.visible = true;
    ctx.horse.setRouteOnce([{t:0,x:-168,z:-30,face:1.35},{t:14,x:-150,z:-40,face:1.3},
      {t:40,x:-80,z:-50,face:1.35},{t:64,x:-40,z:-30,face:2.0},{t:92,x:-16,z:-12,face:2.35},{t:400,x:-16,z:-12,face:2.35}]);
    ctx.horse.hatchTarget = 0;
    ctx.state.horseInsideWalls = t > 70;
  }
},
{
  id:'sack', num:'V', title:'V · Night: the Horse opens',
  hour:1.6, view:'above',
  desc:'Deep night. The hatch swings open and the men inside climb down: gates are unbarred for the fleet returned from Tenedos, and fire runs along the roofs of the lower town and the citadel. The last night of Ilion.',
  build(ctx){
    const {A, city} = ctx;
    const hidden = A.addUnit({fac:'greek', kind:'spear', count:26, form:'crowd', radius:1.2, x:-16, z:-12, y:24.5, hidden:true, name:'the men inside the Horse'});
    A.setOrder(hidden,'idle');
    ctx.hiddenUnit = hidden;
    const gate1 = A.addUnit({fac:'greek', kind:'spear', count:0, form:'line', x:0,z:0});
    void gate1;
    const land = A.addUnit({fac:'greek', kind:'spear', count:84, form:'phalanx', cols:14, spacing:1.15, x:shoreX(0)+30, z:0, face:F, speed:2.4, name:'the fleet returned: landing party'});
    A.setRoute(land, [{t:0,x:shoreX(0)+20,z:-40,face:F},{t:30,x:shoreX(0)+60,z:-20,face:F},{t:70,x:-160,z:0,face:F},{t:110,x:-95,z:-2,face:1.4},{t:150,x:-40,z:6,face:F+0.4},{t:300,x:-10,z:10,face:F}]);
    A.setOrder(land,'march');
    const land2 = A.addUnit({fac:'greek', kind:'bow', count:22, form:'line', spacing:2.4, x:shoreX(80)+40, z:80, face:F, speed:2.2});
    A.setRoute(land2, [{t:0,x:shoreX(80)+30,z:80,face:F},{t:60,x:-200,z:60,face:F},{t:120,x:-110,z:40,face:F},{t:300,x:-90,z:40,face:F}]);
    A.setOrder(land2,'shoot');
    const defenders = A.addUnit({fac:'trojan', kind:'spear', count:40, form:'crowd', radius:0, x:0,z:0, static:true, name:'Trojans in the streets'});
    A.setFixed(defenders, townSlots(40, 33, 110, 260));
    A.setOrder(defenders,'fight');
    const palace = A.addUnit({fac:'trojan', kind:'spear', count:24, form:'crowd', radius:20, x:0, z:0, y:23.5, static:true, name:'last guard at the palace'});
    A.setOrder(palace,'fight');
    const flee = A.addUnit({fac:'trojan', kind:'spear', count:26, form:'crowd', radius:30, x:120, z:220, speed:2.6, name:'flight to the heights'});
    A.setRoute(flee, [{t:0,x:80,z:160,face:1.0},{t:60,x:260,z:330,face:0.8},{t:200,x:420,z:430,face:0.8}]);
    A.setOrder(flee,'march');
    A.clash(land, defenders, 0.55); A.clash(land, palace, 0.25);
    ctx.volleys = [ {every:2.2, from:land2, to:defenders, n:6}, {every:3.4, from:defenders, to:land, n:4} ];
    // city fires, lit progressively
    ctx.firePlan = [];
    const rng = mulberry32(808);
    const spots = townSlots(34, 55, 115, 320);
    spots.forEach((s,i)=> ctx.firePlan.push({t: 12+i*2.0+rng()*4, x:s.x, y:s.y+3.2, z:s.z, s:2.2+rng()*1.6}));
    ctx.firePlan.push({t:60, x:16, y:26.5, z:-16, s:3.2}, {t:74, x:-22, y:24.5, z:4, s:2.6}, {t:88, x:-2, y:24, z:34, s:2.4});
    // torches by the Horse and at the opened gates from the start of the night action
    ctx.fires.add(-18, 25.5, -14, 0.9, true);
    ctx.fires.add(-13, 25.5, -9, 0.9, true);
    ctx.fires.add(-88, 26.5, 4, 1.0, true);
    ctx.fires.add(2, 26.5, 70, 1.0, true);
  },
  update(ctx, t){
    const g = ctx.city.gates;
    for(const k of Object.values(g)) k.target = 0;
    g.scaean.target = t>38 ? 1 : 0;
    g.south.target = t>50 ? 1 : 0;
    ctx.city.setBreach(true);
    ctx.setFleetOnce('returning');
    ctx.horse.visible = true;
    ctx.horse.setRouteOnce([{t:0,x:-16,z:-12,face:2.35},{t:600,x:-16,z:-12,face:2.35}]);
    ctx.horse.hatchTarget = t>6 ? 1 : 0;
    ctx.state.horseInsideWalls = true;
    if(ctx.hiddenUnit && t>8){
      let k=0;
      for(const s of ctx.hiddenUnit.soldiers){
        if(s.hidden && t > 9 + k*0.9){
          s.hidden = false; s.st='march';
          s.pos.set(ctx.horse.pos.x + (Math.random()-0.5)*2, 24.2, ctx.horse.pos.z + (Math.random()-0.5)*2);
          s.unit.fixed = null;
          s.unit.y = null;
          s.unit.speed = 2.0;
          // send them to the gates
          const tgt = k%2===0 ? [-92, 8] : [4, 74];
          s.off.set((Math.random()-0.5)*8, 0, (Math.random()-0.5)*8);
          s.route2 = tgt;
          k++;
        }
      }
      // move emerged soldiers toward their gate target
      for(const s of ctx.hiddenUnit.soldiers){
        if(!s.hidden && s.route2){
          s.unit.pos.set(s.route2[0], 0, s.route2[1]);
          s.unit.route = null;
          s.unit.face = Math.atan2(s.route2[0]-s.pos.x, s.route2[1]-s.pos.z);
        }
      }
    }
    // ignite
    if(ctx.firePlan){
      while(ctx.firePlan.length && ctx.firePlan[0].t <= t){
        const f = ctx.firePlan.shift();
        ctx.fires.add(f.x, f.y, f.z, f.s, true);
      }
    }
  }
}];

export function enterPhase(ctx, idx){
  const P = PHASES[idx];
  ctx.A.reset();
  ctx.fires.clear();
  ctx.volleys = [];
  ctx.firePlan = null;
  ctx.hiddenUnit = null;
  ctx.state.horseInsideWalls = false;
  // camp fires for every phase
  const rng = mulberry32(12+i0(idx));
  function i0(x){ return x; }
  for(let i=0;i<12;i++){
    const z = -220 + rng()*520;
    const x = shoreX(z) + 70 + rng()*90;
    ctx.fires.add(x, heightAt(x,z)+0.2, z, 0.9+rng()*0.5, false);
  }
  for(let i=0;i<6;i++){
    const a = rng()*Math.PI*2, r = 130+rng()*180;
    const x = Math.cos(a)*r, z = Math.sin(a)*r+30;
    ctx.fires.add(x, heightAt(x,z)+0.4, z, 0.7, false);
  }
  // torches on the wall-walk and at the gates (lit after dark)
  for(let i=0;i<14;i++){
    const w = ctx.city.walkPts[(i*7)%ctx.city.walkPts.length];
    ctx.fires.add(w.x, w.y+1.5, w.z, 0.55, false);
  }
  for(const g of Object.values(ctx.city.gates)) ctx.fires.add(g.pos.x+g.out.x*4, PLATEAU_H(g.pos.x,g.pos.z)+4.6, g.pos.z+g.out.z*4, 0.6, false);
  P.build(ctx);
  return P;
}
export function updatePhase(ctx, idx, t, dt){
  const P = PHASES[idx];
  P.update(ctx, t, dt);
  if(ctx.volleys){
    for(const v of ctx.volleys){
      v.acc = (v.acc||0) + dt;
      if(v.acc > v.every){ v.acc = 0; ctx.A.volley(v.from, v.to, v.n); }
    }
  }
  // torches & night fires glow
  const night = ctx.state.night;
  for(let i=0;i<ctx.fires.emitters.length;i++){
    const e = ctx.fires.emitters[i];
    if(e.base===undefined) e.base = e.lit;
    if(!e.base) e.lit = night > 0.35;
  }
}
