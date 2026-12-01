import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import * as L from './layout.js';

const CAR_CX = -9.8, CAR_CZ = -6.0;
const SPOTS = [[-0.48, 0.15, Math.PI], [0.48, 0.1, Math.PI], [-0.45, -0.42, 0], [0.45, -0.45, 0]];

export async function createPeople(scene, carGroup, hooks = {}) {
  const loader = new GLTFLoader();
  const names = ['man_casual', 'woman_casual', 'man_suit', 'woman_formal'];
  const bases = await Promise.all(names.map((n) => loader.loadAsync(`./assets/char/${n}.glb`)));
  for (const g of bases) {
    g.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g.scene);
    g.userData.h = box.getSize(new THREE.Vector3()).y;
    g.userData.clips = {};
    for (const c of g.animations) g.userData.clips[c.name] = c;
  }
  const people = [];
  let idx = 0;

  function make(floor, dest, dir, state) {
    const base = bases[idx++ % bases.length];
    const obj = cloneSkeleton(base.scene);
    const s = 1.75 / base.userData.h;
    obj.scale.setScalar(s);
    obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.material = o.material.clone(); } });
    const mixer = new THREE.AnimationMixer(obj);
    const idle = mixer.clipAction(base.userData.clips['Idle'] || base.animations[0]);
    const walk = base.userData.clips['Walk'] ? mixer.clipAction(base.userData.clips['Walk']) : null;
    idle.play(); if (walk) walk.play();
    idle.weight = 1; if (walk) walk.weight = 0;
    scene.add(obj);
    const p = {
      obj, mixer, idle, walk, state, floor, dest, dir,
      wp: null, t: 0, spot: null, fade: 1, speed: 1.15 + Math.random() * 0.25,
    };
    people.push(p);
    return p;
  }

  const standAt = (n) => new THREE.Vector3(L.DOOR_X + 1.45, L.floorY(n), L.BZ0 + L.WALL + 0.85);
  const doorOut = (n) => new THREE.Vector3(L.DOOR_X + 0.0, L.floorY(n), L.BZ0 + L.WALL + 0.3);
  const doorIn = (n) => new THREE.Vector3(L.DOOR_X + 0.0, L.floorY(n), L.BZ0 - 0.45);

  function setAnim(p, walking) {
    if (!p.walk) return;
    const tw = walking ? 1 : 0, ti = walking ? 0 : 1;
    p.walk.weight += (tw - p.walk.weight) * 0.2;
    p.idle.weight += (ti - p.idle.weight) * 0.2;
  }
  function face(p, target) {
    const d = new THREE.Vector3().subVectors(target, p.obj.position); d.y = 0;
    if (d.lengthSq() < 1e-6) return;
    const yaw = Math.atan2(d.x, d.z);
    let cur = p.obj.rotation.y;
    let diff = yaw - cur;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.obj.rotation.y = cur + diff * 0.25;
  }
  function walkTo(p, target, dt, arrive) {
    const d = new THREE.Vector3().subVectors(target, p.obj.position); d.y = 0;
    const dist = d.length();
    if (dist < 0.06) { arrive && arrive(); return true; }
    d.normalize();
    p.obj.position.addScaledVector(d, Math.min(dist, p.speed * dt));
    face(p, target);
    return false;
  }

  function spawnWaiting(floor, dir, dest) {
    if (people.filter((p) => p.state !== 'gone').length > 9) return null;
    const p = make(floor, dest, dir, 'wait');
    p.obj.position.copy(standAt(floor));
    p.obj.rotation.y = Math.PI; // face the doors (-Z)
    return p;
  }
  function spawnRider(floor, dest, spotI) {
    const p = make(floor, dest, 'up', 'ride');
    p.spot = spotI % SPOTS.length;
    carGroup.add(p.obj);
    p.obj.position.set(SPOTS[p.spot][0], 0, SPOTS[p.spot][2]);
    p.obj.rotation.y = SPOTS[p.spot][3];
    return p;
  }

  function freeSpot() {
    for (let i = 0; i < SPOTS.length; i++) if (!people.some((p) => p.state === 'ride' && p.spot === i)) return i;
    return -1;
  }

  function update(dt, ctrl) {
    for (const p of people) {
      p.mixer.update(dt);
      if (p.state === 'wait') {
        setAnim(p, false);
        const at = ctrl.mode === 'door' && ctrl.stopFloor === p.floor && ctrl.doorF > 0.55;
        const dirOk = (p.dir === 'up' && ctrl.dir !== 'down') || (p.dir === 'down' && ctrl.dir !== 'up') || ctrl.dir === 'idle';
        if (at && dirOk) {
          const s = freeSpot();
          if (s >= 0) { p.state = 'toCar'; p.wp = [doorOut(p.floor), doorIn(p.floor)]; p.spot = s; }
        }
      } else if (p.state === 'toCar') {
        setAnim(p, true);
        if (p.wp.length) {
          if (walkTo(p, p.wp[0], dt)) p.wp.shift();
        } else {
          // step into car
          carGroup.add(p.obj);
          const world = p.obj.position.clone();
          p.obj.position.set(SPOTS[p.spot][0], 0, SPOTS[p.spot][2]);
          p.obj.rotation.y = SPOTS[p.spot][3];
          p.state = 'ride';
          setAnim(p, false);
          if (hooks.onCarCall) hooks.onCarCall(p.dest);
        }
      } else if (p.state === 'ride') {
        setAnim(p, false);
        if (ctrl.mode === 'door' && ctrl.stopFloor === p.dest && ctrl.doorF > 0.5) {
          p.state = 'exit';
          carGroup.remove(p.obj);
          scene.add(p.obj);
          p.obj.position.set(SPOTS[p.spot][0] + CAR_CX, ctrl.pos, SPOTS[p.spot][2] + CAR_CZ);
          p.wp = [doorIn(p.dest), doorOut(p.dest),
            new THREE.Vector3(L.DOOR_X + 2.6, L.floorY(p.dest), L.BZ0 + L.WALL + 0.9),
            new THREE.Vector3(L.DOOR_X + 5.0, L.floorY(p.dest), L.CORR_Z0 + 1.0)];
        }
      } else if (p.state === 'exit') {
        setAnim(p, true);
        if (p.wp.length) { if (walkTo(p, p.wp[0], dt)) p.wp.shift(); }
        else { p.state = 'fading'; }
      } else if (p.state === 'fading') {
        p.fade -= dt * 1.6;
        p.obj.traverse((o) => { if (o.isMesh) { o.material.transparent = true; o.material.opacity = Math.max(0, p.fade); } });
        if (p.fade <= 0) { p.state = 'gone'; scene.remove(p.obj); }
      }
    }
  }
  const riders = () => people.filter((p) => p.state === 'ride' || p.state === 'toCar').length;
  return { spawnWaiting, spawnRider, update, riders, people };
}
