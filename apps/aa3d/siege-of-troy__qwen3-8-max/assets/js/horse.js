// The Trojan Horse — epic tradition only (no archaeological trace). Built of planks,
// hollow, with a side hatch; dragged on a wheeled cradle.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const _ni = g => g.index ? g.toNonIndexed() : g;
const mergeGeos = (list, groups) => mergeGeometries(list.map(_ni), groups);
import { heightAt } from './geo.js';
import { tex } from './textures.js';

function bx(w,h,d,x,y,z,rx=0,ry=0,rz=0){
  const g=new THREE.BoxGeometry(w,h,d);
  if(rx||ry||rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx,ry,rz)));
  g.translate(x,y,z); return g;
}
function cyl(rt,rb,h,x,y,z,seg=8,rx=0,ry=0,rz=0){
  const g=new THREE.CylinderGeometry(rt,rb,h,seg);
  if(rx||ry||rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx,ry,rz)));
  g.translate(x,y,z); return g;
}

export function buildHorse(scene){
  const wood = new THREE.MeshLambertMaterial({ map: tex('./assets/textures/wood_color.jpg',{srgb:true, repeat:[2,2]}), color:0xc8a877 });
  const dark = new THREE.MeshLambertMaterial({ map: tex('./assets/textures/wood_color.jpg',{srgb:true}), color:0x7a5c38 });
  const rope = new THREE.MeshLambertMaterial({ color:0x8a7448 });

  const body = mergeGeos([
    cyl(1.45,1.25,4.4, 0,3.5,0, 10, Math.PI/2),
    new THREE.SphereGeometry(1.35,10,8).scale(1,1.05,0.9).translate(0,3.7,-2.0),
    new THREE.SphereGeometry(1.2,10,8).scale(1,1,0.8).translate(0,3.5,2.1),
    cyl(0.55,0.8,2.5, 0,5.1,-2.5, 8, -0.62),
    bx(0.62,0.75,1.25, 0,6.35,-3.5, -0.5),
    bx(0.4,0.35,0.5, 0,6.15,-4.15, -0.4),
    new THREE.ConeGeometry(0.14,0.5,5).translate(-0.22,6.8,-3.3),
    new THREE.ConeGeometry(0.14,0.5,5).translate(0.22,6.8,-3.3),
    cyl(0.16,0.3,2.2, 0,3.6,2.9, 6, 0.9),
    // mane & plank ribs
    ...[0,1,2,3,4,5].map(i=>bx(0.12,0.5,0.35, 0, 5.0+Math.sin(i*0.5)*0.4 - i*0.28, -1.6-i*0.42, -0.6)),
    ...[0,1,2,3].map(i=>cyl(1.5,1.5,0.16, 0,3.5, -1.5+i*1.05, 10, Math.PI/2))
  ], true);
  const legs = mergeGeos([
    ...[[ -0.85,-1.6],[0.85,-1.6],[-0.85,1.6],[0.85,1.6]].map(p=>
      mergeGeos([ cyl(0.26,0.32,2.6, p[0],1.5,p[1], 7, p[1]>0?0.10:-0.08), bx(0.4,0.35,0.5, p[0],0.18,p[1]) ], true))
  ], true);
  const cradle = mergeGeos([
    bx(2.6,0.35,5.6, 0,0.75,0),
    bx(0.3,0.7,5.6, -1.25,0.5,0), bx(0.3,0.7,5.6, 1.25,0.5,0),
    bx(3.4,0.35,0.35, 0,0.8,-3.4),
    ...[[-1.3,-2.2],[1.3,-2.2],[-1.3,2.2],[1.3,2.2]].map(p=>
      cyl(0.62,0.62,0.22, p[0],0.62,p[1], 10, 0, 0, Math.PI/2))
  ], true);
  const hatch = bx(1.0,1.3,0.1, 0.5,-0.05, 0);   // pivot at left edge
  const ropes = mergeGeos([
    cyl(0.05,0.05,7.5, -0.9,1.0,-6.6, 5, Math.PI/2-0.12),
    cyl(0.05,0.05,7.5, 0.9,1.0,-6.6, 5, Math.PI/2-0.12),
    bx(2.2,0.18,0.18, 0,1.05,-3.6)
  ], true);

  const g = new THREE.Group(); g.name='trojanHorse';
  const mBody = new THREE.Mesh(body, wood);
  const mLegs = new THREE.Mesh(legs, dark);
  const mCradle = new THREE.Mesh(cradle, dark);
  const mHatch = new THREE.Mesh(hatch, dark);
  mHatch.position.set(-1.28, 3.4, 0.9);
  const mRopes = new THREE.Mesh(ropes, rope);
  for(const m of [mBody,mLegs,mCradle,mHatch,mRopes]){ m.castShadow = true; m.receiveShadow=true; g.add(m); }
  scene.add(g);

  const H = { group:g, ropes:mRopes, hatch:mHatch, pos:new THREE.Vector3(-150,0,-10), face:Math.PI/2,
              route:null, wheel:0, hatchOpen:0, hatchTarget:0, dragging:false, visible:true };
  H.setRoute = kf => { H.route = kf; };
  const V2 = new THREE.Vector3();
  H.update = (dt, t)=>{
    if(H.route && H.route.length){
      const r=H.route;
      let px=r[0].x, pz=r[0].z, pf=r[0].face??H.face, moving=false;
      if(t > r[0].t){
        px=r[r.length-1].x; pz=r[r.length-1].z; pf=r[r.length-1].face??pf;
        for(let i=0;i<r.length-1;i++){
          if(t>=r[i].t && t<=r[i+1].t){
            const f=(t-r[i].t)/Math.max(0.001, r[i+1].t-r[i].t);
            const e=f*f*(3-2*f);
            const nx=THREE.MathUtils.lerp(r[i].x, r[i+1].x, e);
            const nz=THREE.MathUtils.lerp(r[i].z, r[i+1].z, e);
            moving = Math.hypot(nx-px, nz-pz) > 0.001;
            px=nx; pz=nz;
            if(r[i].face!==undefined && r[i+1].face!==undefined)
              pf = THREE.MathUtils.lerp(r[i].face, r[i+1].face, e);
            break;
          }
        }
      }
      const dx=px-H.pos.x, dz=pz-H.pos.z, d=Math.hypot(dx,dz);
      if(d>0.05){ H.wheel += d/0.62; H.face = Math.atan2(dx,dz); H.dragging = true; }
      else H.dragging = false;
      H.pos.set(px, heightAt(px,pz), pz);
      void pf; void moving;
    }
    H.hatchOpen += (H.hatchTarget - H.hatchOpen)*Math.min(1, dt*1.5);
    mHatch.rotation.y = -H.hatchOpen*1.9;
    mRopes.visible = H.dragging;
    g.position.copy(H.pos);
    g.rotation.y = H.face;
    g.visible = H.visible;
    // wheel spin
    mCradle.children; 
  };
  return H;
}
