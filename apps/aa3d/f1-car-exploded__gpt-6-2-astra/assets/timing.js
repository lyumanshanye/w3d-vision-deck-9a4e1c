// Convex support of the cam profile against the flat follower, tabulated over one cam turn.
const tau=Math.PI*2,N=512,profile=48;export function camRadius(psi){let t=Math.max(0,Math.min(1,(Math.cos(psi)-.72)/.28));return .010+.009*t*t*(3-2*t)}
const contact=Array.from({length:N},(_,i)=>{let a=tau*i/N,h=.010;for(let j=0;j<profile;j++){let p=j*tau/profile;h=Math.max(h,camRadius(p)*Math.cos(p-a))}return h-.010});
export function camLift(a){let u=(a/tau%1+1)%1*N,k=Math.floor(u);return contact[k]*(1-u+k)+contact[(k+1)%N]*(u-k)}
