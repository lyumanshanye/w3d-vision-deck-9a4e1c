import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Bucket } from './util.js';
import * as L from './layout.js';

const LIST = ['bedDouble', 'bedSingle', 'loungeSofa', 'loungeSofaLong', 'loungeDesignChair', 'tableCoffee',
  'televisionModern', 'cabinetTelevision', 'kitchenCabinet', 'kitchenCabinetUpper', 'kitchenSink',
  'kitchenFridge', 'table', 'chair', 'plantSmall1', 'pottedPlant',
  'lampRoundFloor', 'toilet', 'rugRectangle', 'bench', 'tableRound'];

export async function buildFurniture(M) {
  const loader = new GLTFLoader();
  const lib = {};
  await Promise.all(LIST.map(async (n) => {
    const g = await loader.loadAsync(`./assets/furn/${n}.glb`);
    // pre-bake each mesh geometry with its node transform + color
    const items = [];
    g.scene.updateMatrixWorld(true);
    g.scene.traverse((o) => {
      if (o.isMesh) {
        const geo = o.geometry.clone();
        geo.applyMatrix4(o.matrixWorld);
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const col = mats[0] && mats[0].color ? mats[0].color.clone() : new THREE.Color(0xcccccc);
        items.push({ geo, col });
      }
    });
    lib[n] = items;
  }));

  const b = new Bucket();
  const put = (name, x, y, z, ry = 0, s = 1, tint) => {
    const items = lib[name];
    if (!items) return;
    for (const it of items) {
      const c = (tint ? it.col.clone().lerp(new THREE.Color(tint), 0.45) : it.col.clone()).multiplyScalar(0.82);
      b.add(it.geo, { x, y, z, ry, sx: s, sy: s, sz: s }, 'furn', c);
    }
  };

  // ---------- apartments ----------
  const tints = [0x9c6b52, 0x6b7f9c, 0x7d9c6b, 0x9c6b86, 0x8a8a6b, 0x6b9c93];
  let ti = 0;
  for (let n = 2; n <= L.FLOORS; n++) {
    const y = L.floorY(n);
    const tint = tints[(ti++) % tints.length];
    const apts = [];
    for (const [a, c] of L.APT_F) apts.push({ x0: a, x1: c, z0: L.BZ0, z1: L.CORR_Z0, front: true });
    for (const [a, c] of L.APT_B) apts.push({ x0: a, x1: c, z0: L.CORR_Z1, z1: L.BZ1, front: false });
    for (let ai = 0; ai < apts.length; ai++) {
      const A = apts[ai];
      const w = A.x1 - A.x0, d = A.z1 - A.z0;
      const cx = (A.x0 + A.x1) / 2;
      // local frame: u across width, v depth from corridor side
      const P = (u, v) => A.front ? [cx + u, A.z1 - v] : [cx + u, A.z0 + v];
      const rot = A.front ? Math.PI : 0;   // face into apartment
      const t = (ai + n) % 4;
      // living zone near door
      let [x, z] = P(-w * 0.22, 2.2); put('loungeSofa', x, y, z, rot + (t % 2 ? 0.0 : 0.0), 1, tint);
      [x, z] = P(-w * 0.22, 3.3); put('tableCoffee', x, y, z, rot, 1);
      [x, z] = P(w * 0.28, 3.3); put('cabinetTelevision', x, y, z, rot + Math.PI, 1);
      [x, z] = P(w * 0.28, 3.15); put('televisionModern', x, y + 0.5, z, rot + Math.PI, 1);
      [x, z] = P(-w * 0.3, 1.2); put('rugRectangle', x, y + 0.02, z, rot, 1.2, tint);
      [x, z] = P(w * 0.36, 1.4); put('table', x, y, z, rot, 0.9);
      [x, z] = P(w * 0.36 - 0.6, 1.4); put('chair', x, y, z, rot + Math.PI / 2, 0.9);
      // sleeping zone at window end
      [x, z] = P(-w * 0.18, d - 1.6); put(ai % 3 === 2 ? 'bedSingle' : 'bedDouble', x, y, z, rot + Math.PI, 1);
      [x, z] = P(-w * 0.4, d - 0.7); put('lampRoundFloor', x, y, z, 0, 1);
      [x, z] = P(w * 0.1, d - 0.5); put('plantSmall1', x, y, z, 0, 1.2);
      // kitchen run along one side near door
      for (let k = 0; k < 2; k++) { [x, z] = P(-w * 0.44, 1.0 + k * 0.62); put('kitchenCabinet', x, y, z, rot - Math.PI / 2, 1); }
      [x, z] = P(-w * 0.44, 2.4); put('kitchenSink', x, y, z, rot - Math.PI / 2, 1);
      [x, z] = P(-w * 0.42, 3.4); put('kitchenFridge', x, y, z, rot - Math.PI / 2, 1);
      [x, z] = P(-w * 0.45, 1.2); put('kitchenCabinetUpper', x, y + 1.5, z, rot - Math.PI / 2, 1);
      // bathroom pod fixtures
      const podU = (ai % 3 === 2) ? w * 0.42 : -w * 0.42;
      [x, z] = P(podU, 0.6); put('toilet', x, y, z, rot + (podU > 0 ? -Math.PI / 2 : Math.PI / 2), 1);
    }
  }
  // ---------- lobby ----------
  {
    const y = 0;
    put('loungeSofaLong', -4.5, y, -2.6, Math.PI / 2, 1, 0x8a5a44);
    put('loungeSofaLong', -1.5, y, -2.6, Math.PI / 2, 1, 0x8a5a44);
    put('tableRound', -3.0, y, -1.4, 0, 1);
    put('pottedPlant', -7.5, y, -4.2, 0, 1.4);
    put('pottedPlant', 1.5, y, -4.2, 0, 1.4);
    put('pottedPlant', 10.5, y, -4.0, 0, 1.4);
    put('bench', 4.5, y, 0.2, 0, 1);
    put('bench', 8.0, y, 0.2, 0, 1);
    put('loungeDesignChair', 6.5, y, -3.0, Math.PI, 1, 0x556b8a);
    put('loungeDesignChair', 7.6, y, -3.0, Math.PI, 1, 0x556b8a);
    // reception desk
    b.box('desk', 2.6, 0.55, 2.2, 3.2, 1.1, 0.7, 0x6b4a33);
    b.box('desk', 2.6, 1.12, 2.0, 3.4, 0.06, 0.9, 0x8a6a44);
    b.box('desk', -3.0, 0.4, 3.6, 1.2, 0.8, 0.6, 0x6b4a33);
  }
  const group = b.build({ furn: M.furniture, desk: M.woodDoorMat });
  group.name = 'furniture';
  group.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  return group;
}
