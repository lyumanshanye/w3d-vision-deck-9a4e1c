// Pure draw-one Klondike rules. Piles run bottom → top; card identities never change.
export const SUITS = ['Spades','Hearts','Clubs','Diamonds'];
export const RANKS = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
export const rank = c => c%13 + 1;
export const suit = c => Math.floor(c/13);
export const color = c => suit(c)%2;
export const nameOf = c => (['Ace','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Jack','Queen','King'][c%13])+' of '+SUITS[suit(c)];
export const oppositeStep = (lower,upper) => color(lower)!==color(upper) && rank(lower)===rank(upper)+1;
export function deal(seed){
  let s=seed>>>0;
  function random(){s=(s+0x6d2b79f5)>>>0; let t=Math.imul(s^(s>>>15),1|s); t=(t+Math.imul(t^(t>>>7),61|t))^t; return ((t^(t>>>14))>>>0)/4294967296;}
  const stock=Array.from({length:52},(_,i)=>i);
  for(let i=51;i>0;--i){let j=Math.floor(random()*(i+1));[stock[i],stock[j]]=[stock[j],stock[i]];}
  const tabs=Array.from({length:7},()=>[]),up=Array(52).fill(false);
  for(let r=0;r<7;r++) for(let j=r;j<7;j++) {let c=stock.pop(); tabs[j].push(c);up[c]=j===r;}
  return {seed:Number(seed),tabs,up,stock,waste:[],founds:[[],[],[],[]],moves:0};
}
export const copy = g=>({...g,tabs:g.tabs.map(p=>p.slice()),founds:g.founds.map(p=>p.slice()),stock:g.stock.slice(),waste:g.waste.slice(),up:g.up.slice()});
export function where(g,c){
  if(!Number.isInteger(c)||c<0||c>51)return null;
  for(const [type,piles] of [['t',g.tabs],['f',g.founds],['w',[g.waste]],['s',[g.stock]]])
    for(let i=0;i<piles.length;i++){const at=piles[i].indexOf(c);if(at>=0)return {type,i,at,p:piles[i]};}
  return null;
}
export function sequence(g,c){
  if(!g.up[c])return null;
  const l=where(g,c);if(!l||l.type==='s')return null;
  if(l.type!=='t') return l.at===l.p.length-1 ? [c] : null;
  const a=l.p.slice(l.at);
  for(let k=1;k<a.length;k++) if(!g.up[a[k]]||!oppositeStep(a[k-1],a[k])) return null;
  return a;
}
export function accepts(g,c,type,i){
  const a=sequence(g,c);if(!a)return false;
  const l=where(g,c);if(l.type===type && l.i===i)return false;
  if(type==='f'){const p=g.founds[i];return !!p && a.length===1 && i===suit(c) && rank(c)===p.length+1;}
  if(type==='t'){const p=g.tabs[i];return !!p && (!p.length?rank(c)===13:g.up[p.at(-1)] && oppositeStep(p.at(-1),c));}
  return false;
}
export function transfer(g,c,type,i){
  if(!accepts(g,c,type,i))return false;
  const l=where(g,c),a=l.p.splice(l.at);(type==='t'?g.tabs[i]:g.founds[i]).push(...a);
  if(l.type==='t'&&l.p.length)g.up[l.p.at(-1)]=true;
  g.moves++;return true;
}
export function draw(g){
  if(g.stock.length){const c=g.stock.pop();g.waste.push(c);g.up[c]=true;}
  else if(g.waste.length){g.stock=g.waste.reverse();g.waste=[];for(const c of g.stock)g.up[c]=false;}
  else return false;
  g.moves++;return true;
}
export const progress=g=>g.founds.reduce((s,p)=>s+p.length,0);
