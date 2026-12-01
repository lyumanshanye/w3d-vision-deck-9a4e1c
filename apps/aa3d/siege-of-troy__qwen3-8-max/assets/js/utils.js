// Small math / noise helpers shared by the scene builders.
export function mulberry32(seed){
  let a = seed >>> 0;
  return function(){
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2(ix, iz, seed){
  let h = ix * 374761393 + iz * 668265263 + seed * 1442695040888963407 % 2147483647;
  h = (h ^ (h >> 13)) * 1274126177;
  h = (h ^ (h >> 16));
  return (h >>> 0) / 4294967296;
}
export function clamp(x,a,b){ return x<a?a:(x>b?b:x); }
export function lerp(a,b,t){ return a+(b-a)*t; }
export function smoothstep(e0,e1,x){ const t=clamp((x-e0)/(e1-e0),0,1); return t*t*(3-2*t); }
export function sstep(x){ return x*x*(3-2*x); }
export function valueNoise(x, z, seed){
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx*fx*(3-2*fx), uz = fz*fz*(3-2*fz);
  const a = hash2(ix, iz, seed), b = hash2(ix+1, iz, seed);
  const c = hash2(ix, iz+1, seed), d = hash2(ix+1, iz+1, seed);
  return lerp(lerp(a,b,ux), lerp(c,d,ux), uz);
}
export function fbm(x, z, seed, oct=4){
  let s=0, amp=0.5, f=1, norm=0;
  for(let i=0;i<oct;i++){ s += amp*valueNoise(x*f, z*f, seed+i*17); norm+=amp; amp*=0.5; f*=2.03; }
  return s/norm;
}
export function angLerp(a,b,t){
  let d = (b-a) % (Math.PI*2);
  if(d > Math.PI) d -= Math.PI*2;
  if(d < -Math.PI) d += Math.PI*2;
  return a + d*t;
}
export function fmtHour(h){
  h = ((h%24)+24)%24;
  const hh = Math.floor(h), mm = Math.floor((h-hh)*60);
  return String(hh).padStart(2,'0')+':'+String(mm).padStart(2,'0');
}
// deterministic jitter helper
export function jrnd(seed){ const r = mulberry32(seed); return r; }
