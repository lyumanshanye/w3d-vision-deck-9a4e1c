// Geography of the Troad in the Late Bronze Age and the plan of the citadel at Hisarlik.
// Distances in metres. Axes: +X = east, +Z = south, Y = up. Sea level = 0.
// The Bronze-Age coastline lay far closer to the tell than today's shore (~6 km west):
// the bay of the Scamander mouth reached to within ~0.8 km of the citadel.
import { fbm, smoothstep, lerp, clamp } from './utils.js';

export const PLATEAU = 21.0;      // top of the tell / citadel floor
export const PLAIN   = 3.0;       // mean height of the alluvial plain

// Irregular circuit of the Troy VI/VIIa citadel wall (approximate excavated outline).
export const CITADEL = [
  [ 10,-95],[ 45,-85],[ 75,-60],[ 88,-25],[ 92, 10],[ 80, 45],[ 55, 72],[ 20, 88],
  [-20, 92],[-55, 80],[-80, 55],[-92, 20],[-95,-15],[-85,-50],[-60,-78],[-25,-92]
].map(p => [p[0]*0.80, p[1]*0.80]);

export const GATE_EDGES   = { scaean: 11, south: 7, east: 3, north: 15 };
export const BREACH_EDGE  = 13;                 // west-north-west: opened to drag the Horse in (epic)
export const TOWER_VERTS  = [0,2,3,4,6,7,8,10,11,12,14,15];
export const GREAT_TOWER  = 4;

export function edgeMid(i){
  const n = CITADEL.length;
  const a = CITADEL[i], b = CITADEL[(i+1)%n];
  return [(a[0]+b[0])/2, (a[1]+b[1])/2, Math.atan2(b[0]-a[0], b[1]-a[1])];
}

// signed distance to the citadel polygon (negative inside)
export function distToCitadel(x, z){
  const n = CITADEL.length;
  let inside = false, best = 1e9;
  for(let i=0, j=n-1; i<n; j=i++){
    const xi = CITADEL[i][0], zi = CITADEL[i][1], xj = CITADEL[j][0], zj = CITADEL[j][1];
    if(((zi > z) !== (zj > z)) && (x < (xj-xi)*(z-zi)/(zj-zi) + xi)) inside = !inside;
    // distance to segment
    const dx = xj-xi, dz = zj-zi;
    const L2 = dx*dx+dz*dz;
    let t = ((x-xi)*dx + (z-zi)*dz)/L2; t = clamp(t,0,1);
    const px = xi+dx*t - x, pz = zi+dz*t - z;
    const d = Math.hypot(px,pz);
    if(d < best) best = d;
  }
  return inside ? -best : best;
}
function insideScaled(x, z, s){
  const n = CITADEL.length; let inside = false;
  for(let i=0, j=n-1; i<n; j=i++){
    const xi = CITADEL[i][0]*s, zi = CITADEL[i][1]*s, xj = CITADEL[j][0]*s, zj = CITADEL[j][1]*s;
    if(((zi > z) !== (zj > z)) && (x < (xj-xi)*(z-zi)/(zj-zi) + xi)) inside = !inside;
  }
  return inside;
}
export function insideCitadel(x,z){ return insideScaled(x,z,1.0); }

// Bronze-Age shoreline: x of the waterline at a given z (west of the city).
export function shoreX(z){
  let s = -820 + 0.10*z + 70*Math.sin(z*0.0035 + 2.0);
  const az = Math.abs(z);
  s -= 300*Math.exp(-Math.pow((az-1350)/300, 2));   // Rhoeteion / Sigeion headlands flank the bay
  return s;
}

// Rivers: Scamander (Karamenderes) from the SE, Simois from the NE; they join north of Troy.
export const SCAMANDER = [[1600,-520],[900,-400],[300,-330],[-150,-300],[-520,-340],[-820,-430],[-1150,-560]];
export const SIMOIS    = [[1300,-1150],[800,-820],[420,-560],[120,-360],[-150,-300]];
function distPolyline(x, z, pts){
  let best = 1e9;
  for(let i=0;i<pts.length-1;i++){
    const ax=pts[i][0], az=pts[i][1], bx=pts[i+1][0], bz=pts[i+1][1];
    const dx=bx-ax, dz=bz-az, L2=dx*dx+dz*dz;
    let t = ((x-ax)*dx+(z-az)*dz)/L2; t = clamp(t,0,1);
    const px=ax+dx*t-x, pz=az+dz*t-z;
    const d=Math.hypot(px,pz);
    if(d<best) best=d;
  }
  return best;
}

export function heightAt(x, z){
  // alluvial plain with gentle undulation, rising to the Ida foothills east & south
  let h = PLAIN + 1.5*(fbm(x*0.0035, z*0.0035, 11)-0.5)*2 + 0.5*(fbm(x*0.02, z*0.02, 23)-0.5)*2;
  const townR = Math.hypot(x, z-40);
  if(townR < 420) h = lerp(h, PLAIN + 0.5*(fbm(x*0.02, z*0.02, 23)-0.5), smoothstep(420, 180, townR));
  h += smoothstep(650, 1700, x) * (60*fbm(x*0.0016+7, z*0.0016, 31) + 18);
  h += smoothstep(800, 1900, z) * (70*fbm(x*0.0016, z*0.0016+3, 37) + 20);
  h += smoothstep(1000, 2000, -z) * (40*fbm(x*0.002+9, z*0.002, 41) + 10);
  h += smoothstep(1700, 2600, x) * 210*fbm(x*0.0011, z*0.0011, 53);   // foothills of Ida
  // defensive ditch of the lower town (excavated 1988-94, Korfmann): rock-cut, ~4 m wide, 1.5-2 m deep
  const ang = Math.atan2(z, x)*180/Math.PI;
  const r = Math.hypot(x, z);
  if(ang > 8 && ang < 172 && r > 300){
    const dd = Math.abs(r - 400);
    if(dd < 7) h -= 1.9*(1 - smoothstep(2.6, 6.5, dd));
  }
  // river channels
  let dr = Math.min(distPolyline(x,z,SCAMANDER), distPolyline(x,z,SIMOIS));
  const me = 6*Math.sin(x*0.01+z*0.013);
  dr = Math.abs(dr + me*0.3);
  if(dr < 34) h = lerp(-1.0, h, smoothstep(7, 34, dr));
  // the tell of Hisarlik: steep artificial mound with a flat citadel floor
  const d = distToCitadel(x, z);
  if(d < 60){
    let ph = PLATEAU + (insideScaled(x,z,0.55) ? 2.6 : 0.0);
    ph += 0.35*(fbm(x*0.05, z*0.05, 71)-0.5)*2;
    const t = smoothstep(1.0, 58.0, d);
    h = lerp(ph, h, t);
    h += 1.2*Math.exp(-Math.pow((d-4)/9, 2));      // rampart toe outside the wall
  }
  // bay of the Scamander: shelving Bronze-Age beach
  const dxs = shoreX(z) - x;
  if(dxs > -40){
    const sea = -0.7 - 0.022*Math.max(0, dxs);
    h = lerp(h, sea, smoothstep(-30, 40, dxs));
  }
  return h;
}
export function groundY(x, z){ return heightAt(x, z); }
