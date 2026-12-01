import {T,PI,TAU,V,mix,clamp,rnd,field,group,patch,mesh,shade,glob,tube,ring,curvePts,ball,beads,pose,zOrient,bake} from './bio.js';
const mitoA=3.75;
function axis(u){const a=PI*(.0001+u*.9998),x=-mitoA*Math.cos(a),s=Math.sin(a)**.76;return {x,y:.60*(x/mitoA)**2-.28+.13*Math.sin(x*.91),b:1.48*s*(1+.055*Math.sin(2*x)),c:1.2*s*(1+.05*Math.cos(2.1*x))}}
function cut(u){return 1.00+.22*Math.sin(PI*u)-.80*Math.exp(-((u-.14)**2)/.011)+.075*Math.sin(12*u)}
function surface(u,theta,scale=1){let {x,y,b,c}=axis(u),n=1+.015*Math.sin(theta*5+x*2)+.013*Math.cos(theta*3-x*4);return V(x*scale,y+Math.sin(theta)*b*scale*n,Math.cos(theta)*c*scale*n)}
export function makeMito(hi=true){const root=group(),shell=group();root.add(shell);let N=hi?100:28,J=hi?46:14;const wall=(u,v,sc)=>surface(u,mix(cut(u),TAU-cut(u),v),sc);
 patch(shell,'skin',N,J,(u,v)=>{const p=wall(u,v,1);return shade(p,.88+.16*field(p.x,p.y,p.z))},6.5,4.5);
 patch(shell,'lumen',N,J,(u,v)=>shade(wall(u,v,.956),.74+.23*Math.abs(2*v-1)),6,4);
 patch(shell,'fold',N,J,(u,v)=>shade(wall(u,v,.885),.79+.23*Math.abs(2*v-1)),6,4);
 for(const side of [0,1]){patch(shell,'fold',N,3,(u,v)=>wall(u,side,mix(1,.965,v)),6,.3);patch(shell,'matrix',N,5,(u,v)=>shade(wall(u,side,mix(.963,.892,v)),.60),6,.5);tube(shell,'skin',curvePts(u=>wall(u,side,.993),N),.033,N,8);tube(shell,'fold',curvePts(u=>wall(u,side,.890),N),.036,N,8)}
 // Partially opened matrix between the two continuous, nested membrane sleeves.
 patch(shell,'matrix',N,hi?22:12,(u,v)=>{let a=axis(u),yy=(2*v-1);const z=a.c*(-.29+.3*yy**2)+.075*Math.sin(a.x*3.4+v*8)+.06*Math.sin(v*13-a.x);const p=V(a.x*.89,a.y+yy*a.b*.85,z);return shade(p,.64+.21*Math.sin(v*PI)+.13*field(p.x,p.y,p.z))},5,2.6);
 let protein=[],atpBodies=[],atpStems=[],grains=[],textureDots=[],porins=[];
 const centers=[-.83,-.65,-.46,-.28,-.09,.11,.32,.52,.70,.84];let foldAnchor=V(),enzymeAnchor=V();
 centers.forEach((frac,i)=>{let u=Math.acos(-frac)/PI,a=axis(u),sn=i%2?1:-1,rootY=a.y+sn*a.b*.835,L=a.b*(1.02+.29*(.5+.5*Math.sin(i*4.4))),lean=.15*Math.sin(41.4*i)+.09,half=.064+.035*a.b;
 const center=(l,d)=>a.x*.89+lean*l+.172*Math.sin(4.4*l+i*.9)*l+.135*Math.sin(5*d+i)*l+.046*Math.sin(9*l-3*d+i);
 const len=d=>L*(.80+.20*d+.1*Math.sin(d*PI*1.5+i*.45));
 const zAt=(l,d)=>a.c*(-.66+1.14*d)+.19*l*Math.sin(l*4.5+i*.7)+.06*Math.cos(6*d+i)*l;
 function foldPath(t,d){let l,dx,tip=0;if(t<.465){l=t/.465;dx=-1}else if(t>.535){l=(1-t)/.465;dx=1}else{const q=(t-.465)/.07*PI;l=1;dx=-Math.cos(q);tip=half*Math.sin(q)}const width=half*(.74+.54*Math.sin(PI*l*.8));return V(center(l,d)+dx*width,rootY-sn*(l*len(d)+tip),zAt(l,d))}
 patch(shell,'fold',hi?78:22,hi?21:6,(t,d)=>{const p=foldPath(t,d);return shade(p,.67+.31*d+.08*Math.cos(t*TAU*3+i))},3.0,1.2);
 patch(shell,'lumen',hi?38:19,5,(l,h)=>shade(V(center(l,1)+(h*2-1)*half*(.74+.54*Math.sin(PI*l*.8)),rootY-sn*l*len(1),zAt(l,1)-.055),.69),2,.5);
 tube(shell,'fold',curvePts(t=>foldPath(t,1),hi?92:23),hi?.035:.042,hi?80:23,hi?7:5);
 if(hi){for(let k=0;k<70;k++){let t=rnd(.04,.96),d=rnd(.86,1),p=foldPath(t,d);p.x+=t<.5?-.03:.03;const r=rnd(.013,.032);grains.push(pose(p,V(r,r*.84,r*.8),null,rnd(.65,1.08)))}
 // Paired catalytic heads decorate the rim of a lamella on its matrix-facing side.
 for(let j=0;j<11;j++){const t=.09+j*.031,p=foldPath(t,.95);let q=V(-.06,-.014,.12),b=p.clone().add(q);atpStems.push(pose(p.clone().lerp(b,.52),V(.019,.019,.08),zOrient(q),.9));atpBodies.push(pose(b,V(.041,.039,.040),null,rnd(.80,1.05)));if(i===5&&j===5)enzymeAnchor.copy(b)}}
 if(i===5)foldAnchor=foldPath(.37,1);
 });
 for(let i=0;i<(hi?490:30);i++){const u=rnd(.04,.97),v=rnd(-.86,.86),a=axis(u),z=a.c*(-.29+.3*v*v)+.075*Math.sin(a.x*3.4+(v+1)*4)+.06*Math.sin((v+1)*6.5-a.x);const r=rnd(.008,.030)*(hi?1:1.5);grains.push(pose(V(a.x*.89,a.y+v*a.b*.82,z+r*.45),V(r,r*rnd(.65,1.0),r*.74),null,rnd(.5,1.0)))}
 if(hi){for(let j=0;j<4;j++){const x0=rnd(-2.1,2.1),a=axis(Math.acos(-x0/mitoA)/PI);ring(shell,'green',t=>V(x0+.32*Math.cos(TAU*t)+.06*Math.sin(TAU*4*t),a.y+.31*Math.sin(TAU*t)+.10*Math.sin(TAU*3*t+.7),-.14+.095*Math.sin(TAU*2*t)),.015,88)}
 for(let i=0;i<1600;i++){const u=rnd(.025,.976),th=mix(cut(u),TAU-cut(u),rnd()),p=surface(u,th,1.002),sz=rnd(.012,.029);textureDots.push(pose(p,V(sz*1.15,sz,sz*.80),null,rnd(.7,1.10)))}
 for(let i=0;i<110;i++){const u=rnd(.04,.96),th=mix(cut(u),TAU-cut(u),rnd()),p=surface(u,th,1.004),a=axis(u),n=V(a.x*.09,Math.sin(th),Math.cos(th)).normalize(),q=zOrient(n);for(let k=0;k<7;k++){const pt=V(.032*Math.cos(k*TAU/7),.032*Math.sin(k*TAU/7),.012).applyQuaternion(q).add(p);porins.push(pose(pt,V(.017,.015,.013),q,.82))}}
 }
 beads(shell,'skin',textureDots,7,5);beads(shell,'lumen',porins,7,5);beads(shell,'fold',grains,7,5);beads(shell,'mint',atpBodies,10,7);beads(shell,'pearl',atpStems,7,5);
 bake(shell);root.userData.sites={outer:surface(.29,TAU-1.86),inner:surface(.72,cut(.72),.89),ims:surface(.73,cut(.73),.926),fold:foldAnchor,matrix:V(.94,-.28,-.15),enz:enzymeAnchor};return root}

// Organic animal cell cut obliquely through the anterior hemisphere.
const cutT=a=>1.13+.35*Math.sin(a)+.125*Math.cos(3*a+.35)+.075*Math.cos(2*a-.4);
function cellSurface(a,t,sc=1){const st=Math.sin(t),ct=Math.cos(t),cx=st*Math.cos(a),cy=st*Math.sin(a);let n=1+st**2*(.065*Math.sin(3*a+.6)+.046*Math.cos(5*a-.9)+.014*Math.sin(7*a+.3))+.049*field(cx*1.5,cy*1.4,ct,.2);return V(4.25*cx*n*sc,2.73*cy*n*sc,2.48*ct*n*sc)}
function floorAt(r,a){let rim=cellSurface(a,cutT(a),.935),z=-.39+.14*Math.sin(4*a)*r+.12*r*Math.cos(3*a+5*r)+r**4*(rim.z+.20);let p=V(r*rim.x,r*rim.y,z);p.z+=.10*field(p.x,p.y,p.z);return p}
function nucleus(parent){const g=group();parent.add(g);g.position.set(-1.13,.35,.25);g.rotation.set(.14,-.17,.23);const A=1.34,B=1.18,C=1.05,tc=a=>.79+.13*Math.cos(3*a+.35);
 const f=(a,t,s=1)=>{const st=Math.sin(t),x=st*Math.cos(a),y=st*Math.sin(a),z=Math.cos(t),r=1+.059*field(x*1.3,y*1.3,z*1.3,2.5);return V(x*A*r*s,y*B*r*s,z*C*r*s)};
 patch(g,'nuclear',90,44,(u,v)=>{const a=TAU*u,p=f(a,mix(tc(a),PI-.0001,v));return shade(p,.91+.20*field(p.x*2,p.y*2,p.z*2,1.6))},5,2.8);
 ring(g,'er',t=>f(t*TAU,tc(t*TAU)),.033,110);
 patch(g,'chromatin',80,27,(u,v)=>{const p=f(TAU*u,tc(TAU*u));p.x*=v;p.y*=v;p.z=(p.z-.055)*(.71+.29*v*v)+.065*field(p.x*3,p.y*3,.1);return shade(p,.77+.15*field(p.x,p.y,p.z))},3,2);
 const pores=[],ringDot=[],chrom=[],fibers=[];for(let i=0;i<62;i++){const a=rnd(0,TAU),t=rnd(tc(a)+.13,2.05),p=f(a,t,1.002),n=V(p.x/(A*A),p.y/(B*B),p.z/(C*C)).normalize(),q=zOrient(n),r=rnd(.046,.068);pores.push(pose(p,V(r*1.01,r*1.01,r*.26),q,.72));for(let j=0;j<8;j++){const a=j*TAU/8;ringDot.push(pose(V(Math.cos(a)*r,Math.sin(a)*r,.009).applyQuaternion(q).add(p),V(r*.35,r*.33,r*.27),q,rnd(.84,1.05)))}}
 beads(g,'chromatin',pores);beads(g,'er',ringDot,8,6);for(let i=0;i<300;i++){const r=Math.sqrt(rnd())*.90,a=rnd(0,TAU),p=f(a,tc(a));p.x*=r;p.y*=r;p.z=(p.z-.055)*(.71+.29*r*r)+.065*field(p.x*3,p.y*3,.1)+.01;const sz=rnd(.010,.027);chrom.push(pose(p,V(sz*rnd(1,1.5),sz*.8,sz),null,rnd(.75,1.09)))}beads(g,'nuclear',chrom,8,6);
 glob(g,'lumen',V(-.17,.08,.70),V(.39,.33,.30),.13,13);glob(g,'chromatin',V(.34,-.27,.62),V(.16,.14,.13),.11,6);
 for(let i=0;i<15;i++){let a=rnd(0,TAU),r=rnd(.40,.82);let pts=curvePts(t=>{const aa=a+.68*t,rr=r+.09*Math.sin(TAU*t+i),p=f(aa,tc(aa));p.x*=rr;p.y*=rr;p.z=(p.z-.055)*(.71+.29*rr*rr)+.065*field(p.x*3,p.y*3,.1)+.027;return p},16);tube(g,'nuclear',pts,.015,20,6)}return g}
function roughER(parent){const g=group();parent.add(g);const dots=[];for(let i=0;i<6;i++){const lo=1.08+.06*i+rnd(-.15,.15),hi=5.42-.078*i+rnd(-.13,.13);
 const f=(u,v)=>{const a=mix(lo,hi,u),vv=2*v-1;const r=1.24+.145*i+.145*vv+.128*Math.sin(4*a+.32*i)+.052*Math.sin(10*a+.5*i);return V(-1.16+1.18*Math.cos(a)*r,.32+Math.sin(a)*r*.90, .15+.20*Math.sin(2.6*a+.26*i)+.12*Math.sin(6*a-i*.2)+.17*vv+.094*(1-vv*vv)+.034*i)};
 patch(g,'er',86,8,(u,v)=>shade(f(u,v),.72+.30*v+.08*Math.sin(2*PI*u)),3,.5);tube(g,'er',curvePts(t=>f(t,1),67),.030,70,6);
 for(let j=0;j<90;j++){const p=f(rnd(.01,.99),rnd(.1,.99));p.z+=.016;const s=rnd(.019,.035);dots.push(pose(p,V(s,s*.86,s*.9),null,rnd(.61,.95)))}}
 beads(g,'chromatin',dots,8,6);return g}
function golgi(parent){let g=group();parent.add(g);g.position.set(1.03,1.26,.17);g.rotation.set(.17,.17,-.17);for(let i=0;i<5;i++){const w=.85+.11*Math.sin(i*.9),z=i*.062;const f=(u,v)=>{let a=TAU*u,t=PI*v,xx=w*Math.cos(a)*Math.sin(t),yy=.24*Math.sin(a)*Math.sin(t),bend=.20*xx*xx+.06*Math.sin(6*xx+i*.28);return V(xx,yy+bend+(i-2)*.135,z+.10*Math.cos(t)+.15*bend+.03*Math.cos(4*a)*Math.sin(t))};patch(g,'golgi',44,14,f,2,1)}for(let i=0;i<19;i++){const p=V(rnd(.67,1.29)*Math.sign(rnd(-1,1)),rnd(-.34,.35),rnd(-.11,.36)),s=rnd(.055,.12);ball(g,'golgi',p.x,p.y,p.z,s,s*.91,s)}return g}
export function makeCell(){let root=group(),g=group();root.add(g);g.rotation.set(-.430,-.24,.16);const edge=(t,s=1)=>cellSurface(t*TAU,cutT(t*TAU),s);const shellpoint=(u,v,s)=>{const a=TAU*u;return cellSurface(a,mix(cutT(a),PI-.0001,v),s)};
 patch(g,'shell',128,52,(u,v)=>{const p=shellpoint(u,v,1);return shade(p,.89+.14*field(p.x*1.4,p.y*1.4,p.z*1.4))},9,5);
 patch(g,'gel',100,33,(u,v)=>shade(shellpoint(u,v,.938),.74+.22*(1-v)),8,4);
 patch(g,'vesicle',144,6,(u,v)=>{const p=edge(u,mix(.938,1,v));return shade(p,.76+.24*Math.abs(2*v-1))},9,.5);
 ring(g,'lip',t=>edge(t,.941),.039,200);ring(g,'lip',t=>edge(t,.997),.042,200);ring(g,'shell',t=>edge(t,.966),.018,200);
 const ribs=[];for(let i=0;i<21;i++){const a0=rnd(PI*1.01,PI*1.98),q=rnd(.11,.49),span=rnd(.16,.55);tube(g,'shell',curvePts(t=>{const a=a0+span*t,th=cutT(a)+q+.07*Math.sin(PI*t+2*i);return cellSurface(a,th,1.0008)},20),rnd(.009,.017),24,5)}
 const nucleusPos=V(-1.1,.35,0);patch(g,'gel',120,44,(u,v)=>{const p=floorAt(.0001+.9999*v,TAU*u);const occ=clamp((Math.hypot((p.x+1.15)*.92,p.y-.32)-1.04)*1.1,0,1);return shade(p,.69+.24*field(p.x*1.8,p.y*1.8,p.z)+.11*occ-.09*v*v)},7,5);
 const skinGr=[],head=[],gran=[],clear=[],small=[],rib=[];for(let i=0;i<420;i++){const t=i/420;for(let s of [.943,.995])head.push(pose(edge(t,s),V(.032,.032,.030),null,rnd(.79,1.13)))}
 for(let i=0;i<2200;i++){const a=rnd(0,TAU),t=rnd(cutT(a)+.012,2.63),p=cellSurface(a,t,1.002),n=V(p.x/18,p.y/7.5,p.z/6.2).normalize(),s=rnd(.011,.033),q=zOrient(n);skinGr.push(pose(p,V(s*rnd(1,1.65),s*.87,s*.42),q,rnd(.6,1.08)))}
 for(let i=0;i<1050;i++){const a=rnd(0,TAU),r=Math.sqrt(rnd(.001,.996)),p=floorAt(r,a),s=rnd(.010,.029);p.z+=s*.5+rnd(0,.07);gran.push(pose(p,V(s*rnd(.9,1.4),s,s*.85),null,rnd(.52,.93)))}
 for(let i=0;i<114;i++){const a=rnd(0,TAU),r=Math.sqrt(rnd(.08,.95)),p=floorAt(r,a),s=rnd(.016,.052);p.z+=s+rnd(.02,.55);small.push(pose(p,V(s*1.1,s*.92,s),null,rnd(.61,1.08)))}
 for(let i=0;i<84;i++){const a=rnd(0,TAU),r=rnd(.35,.91),p=floorAt(r,a);p.z+=rnd(.04,.43);for(let k=0;k<4;k++){const s=rnd(.023,.049);rib.push(pose(p.clone().add(V(rnd(-.07,.07),rnd(-.06,.06),rnd(-.04,.05))),V(s,s*.74,s*.83),null,rnd(.61,1.11)))}}
 beads(g,'lip',head,9,5);beads(g,'shell',skinGr,7,5);beads(g,'tubulinB',gran,7,5);beads(g,'green',small);beads(g,'vesicle',rib,8,6);
 nucleus(g);roughER(g);golgi(g);
 const mini=makeMito(false);const placeM=(x,y,z,s,rx,ry,rz)=>{const m=mini.clone();m.scale.setScalar(s);m.position.set(x,y,z);m.rotation.set(rx,ry,rz);g.add(m);return m};let dest=placeM(1.40,-.42,.55,.394,.22,-.095,-.22);placeM(-1.1,-1.5,.45,.205,-.21,.1,-.16);placeM(2.73,.7,.25,.188,.23,.66,.90);placeM(-2.43,1.12,.21,.146,.31,.42,-.66);
 // Branching smooth ER tubules and a radial array of distinct cytoskeletal tracks in the cytosol.
 for(let i=0;i<12;i++){const a=mix(.23,1.45,i/12)*PI,rr=rnd(.8,1.4),nx=-1.2,ny=.43;const pts=curvePts(t=>V(nx+Math.cos(a)*rr*(1+t*.65)+.15*Math.sin(8*t+i),ny+Math.sin(a)*rr*(1+.14*t)+.14*Math.sin(t*TAU+i*.6),-.01+.15*Math.cos(t*PI+i)),25);tube(g,'er',pts,.048,32,7)}
 for(let i=0;i<13;i++){let a=mix(-1.18,1.06,i/12),end=V(Math.cos(a)*3.75,Math.sin(a)*2.22,rnd(.0,.27));if(i<3){end.x-=2.2;end.y-=.16}const start=V(-1.95,-.14,-.01);let pts=curvePts(t=>V(mix(start.x,end.x,t),mix(start.y,end.y,t)-.32*Math.sin(t*PI)+.18*Math.sin(t*TAU+.7*i),mix(start.z,end.z,t)+.13*Math.sin(t*PI+i)),30);tube(g,i%3?'tubulinB':'tubulin',pts,.017+rnd(0,.011),52,6)}
 // Lysosomes and secretory vesicles carry small luminal inclusions, rather than being uniform beads.
 for(const [x,y,r] of [[-.1,-1.28,.29],[2.35,-1.33,.19],[-2.84,-.65,.24],[2.48,.02,.14],[-.04,1.72,.17],[-2.91,.3,.15],[.40,-1.88,.13]]){let z=.15;glob(g,'vesicle',V(x,y,z),V(r,r*.93,r*.98),.113,x,.65);const inc=[];for(let i=0;i<37;i++){let a=rnd(0,TAU),b=rnd(.15,PI/2),rr=r*.99,s=r*rnd(.047,.13);inc.push(pose(V(x+Math.sin(b)*Math.cos(a)*rr,y+Math.sin(b)*Math.sin(a)*rr*.93,z+Math.cos(b)*rr*.99),s,null,rnd(.72,1.14)))}beads(g,'motor',inc,7,5)}
 g.updateWorldMatrix(true,true);const at=p=>p.clone().applyMatrix4(g.matrix);let mp=V(.51,-.24,.55).applyMatrix4((dest.updateMatrix(),dest.matrix));
 root.userData.sites={mem:at(edge(.277)),nuc:at(V(-1.56,1.08,.78)),mito:at(mp),entry:at(cellSurface(TAU*.85,cutT(TAU*.85)+.11)),track:at(V(1.4,-1.44,.17))};bake(g);return root}
// Optical ghost of the unsectioned face. Its transparent surface retains the silhouette
// of the living cell without concealing structures in the exposed section.
export function addOpticalEnvelope(root){const mat=new T.ShaderMaterial({vertexShader:`varying vec3 N,E;varying vec2 co;void main(){vec4 p=modelViewMatrix*vec4(position,1.);N=normalize(normalMatrix*normal);E=-p.xyz;co=uv;gl_Position=projectionMatrix*p;}`,fragmentShader:`varying vec3 N,E;varying vec2 co;void main(){vec3 n=normalize(N),v=normalize(E);n=faceforward(n,-v,n);float f=pow(1.-abs(dot(n,v)),2.8),s=pow(max(0.,dot(n,normalize(vec3(-.56,.61,.56)))),62.);float a=.006+f*.29+s*.066;vec3 col=mix(vec3(.059,.235,.217),vec3(.43,.83,.68),f*.74+s*.26);gl_FragColor=vec4(col,a);
#include <colorspace_fragment>
}`,depthWrite:false,transparent:true,side:T.DoubleSide});const g=root.children[0];patch(g,mat,108,39,(u,v)=>{const a=u*TAU;return cellSurface(a,mix(.0001,cutT(a)-.002,v),1.001)})}
