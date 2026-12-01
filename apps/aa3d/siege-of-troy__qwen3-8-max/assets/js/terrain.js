import * as THREE from 'three';
import { heightAt, shoreX } from './geo.js';
import { tex, waterNormal, dryGrassTex } from './textures.js';
import { clamp, smoothstep, lerp, fbm } from './utils.js';

const K = 6.0;
function warp(u, L, C){ return C + (L*0.5)*(u + K*u*u*u)/(1+K); }

export function buildTerrain(scene){
  const NX = 168, NZ = 150;
  const X0=-3000, X1=1800, Z0=-2200, Z1=2200;
  const cx=(X0+X1)/2, cz=(Z0+Z1)/2, LX=X1-X0, LZ=Z1-Z0;
  const pos = new Float32Array((NX+1)*(NZ+1)*3);
  const uv  = new Float32Array((NX+1)*(NZ+1)*2);
  const idx = [];
  let p=0, q=0;
  const H = new Float32Array((NX+1)*(NZ+1));
  for(let j=0;j<=NZ;j++){
    const z = warp(j/NZ*2-1, LZ, cz);
    for(let i=0;i<=NX;i++){
      const x = warp(i/NX*2-1, LX, cx);
      const h = heightAt(x,z);
      H[j*(NX+1)+i] = h;
      pos[p++]=x; pos[p++]=h; pos[p++]=z;
      uv[q++]= x*0.045; uv[q++]= z*0.045;
    }
  }
  for(let j=0;j<NZ;j++) for(let i=0;i<NX;i++){
    const a=j*(NX+1)+i, b=a+1, c=a+NX+1, d=c+1;
    idx.push(a,c,b, b,c,d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos,3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv,2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = g.getAttribute('normal');
  const col = new Float32Array((NX+1)*(NZ+1)*3);
  const C_GRASS=[0.62,0.56,0.30], C_DRY=[0.80,0.68,0.36], C_SAND=[0.88,0.80,0.62],
        C_EARTH=[0.55,0.45,0.32], C_ROCK=[0.46,0.43,0.38], C_GREEN=[0.42,0.50,0.26];
  let ci=0, vi=0;
  for(let j=0;j<=NZ;j++) for(let i=0;i<=NX;i++){
    const x=pos[vi], y=pos[vi+1], z=pos[vi+2]; vi+=3;
    const ny = nrm.getY(j*(NX+1)+i);
    const beach = smoothstep(2.3, 0.6, y) * smoothstep(-430, -640, x);
    const river = smoothstep(1.5, 0.45, y)*(1-beach);
    const town  = smoothstep(330, 120, Math.hypot(x, z-30));
    const slope = 1-smoothstep(0.68, 0.9, ny);
    const patch = fbm(x*0.012, z*0.012, 5);
    let r=C_GRASS[0], gg=C_GRASS[1], b=C_GRASS[2];
    const dry = smoothstep(0.35,0.75,patch);
    r=lerp(r,C_DRY[0],dry); gg=lerp(gg,C_DRY[1],dry); b=lerp(b,C_DRY[2],dry);
    const grn = smoothstep(0.55,0.30,patch)*smoothstep(3.5,1.0,y);
    r=lerp(r,C_GREEN[0],grn*0.7); gg=lerp(gg,C_GREEN[1],grn*0.7); b=lerp(b,C_GREEN[2],grn*0.7);
    const em = clamp(Math.max(town*0.85, slope*0.8),0,1);
    r=lerp(r,C_EARTH[0],em); gg=lerp(gg,C_EARTH[1],em); b=lerp(b,C_EARTH[2],em);
    const sm = clamp(Math.max(beach, river*0.85),0,1);
    r=lerp(r,C_SAND[0],sm); gg=lerp(gg,C_SAND[1],sm); b=lerp(b,C_SAND[2],sm);
    const rm = slope*0.55*(1-sm);
    r=lerp(r,C_ROCK[0],rm); gg=lerp(gg,C_ROCK[1],rm); b=lerp(b,C_ROCK[2],rm);
    const v = 0.88+0.18*fbm(x*0.02, z*0.02, 9);
    col[ci++]=r*v; col[ci++]=gg*v; col[ci++]=b*v;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col,3));

  const grass = dryGrassTex();
  const mat = new THREE.MeshLambertMaterial({ map: grass, vertexColors: true });
  const land = new THREE.Mesh(g, mat);
  land.receiveShadow = true;
  land.name = 'terrain';
  scene.add(land);

  // sea + rivers (one plane: land hides it wherever the ground is higher)
  const wn = waterNormal();
  const wmat = new THREE.MeshPhongMaterial({
    color: 0x17505e, specular: 0x9fb6bd, shininess: 130, transparent: true, opacity: 0.9,
    normalMap: wn, normalScale: new THREE.Vector2(0.25,0.25), depthWrite: false
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(5200, 4600, 1, 1), wmat);
  water.rotation.x = -Math.PI/2;
  water.position.set(-700, 0.32, 0);
  water.renderOrder = 1;
  water.name = 'water';
  scene.add(water);

  return {
    land, water, wn,
    update(dt, t){
      wn.offset.x = t*0.006; wn.offset.y = t*0.0042;
    }
  };
}
