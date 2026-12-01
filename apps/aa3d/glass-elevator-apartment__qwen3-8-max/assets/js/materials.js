import * as THREE from 'three';

const T = (path, srgb, rep) => {
  const tex = new THREE.TextureLoader().load(path);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  if (rep) tex.repeat.set(rep[0], rep[1]);
  tex.anisotropy = 4;
  return tex;
};

function pbr(base, maps, rep, extra = {}) {
  // Lambert: cheap diffuse shading for large static surfaces (software WebGL budget)
  const params = Object.assign({}, extra);
  delete params.metalness; delete params.roughness;
  if (maps && maps.Color) params.map = T(`./assets/tex/${base}_Color.jpg`, true, rep);
  return new THREE.MeshLambertMaterial(params);
}

export function buildMaterials() {
  const M = {};
  // structure / shell
  M.concrete = pbr('Concrete032', { Color: 1, NormalGL: 1, Roughness: 1 }, [6, 6], { color: 0xbdb9b2 });
  M.concreteCut = new THREE.MeshLambertMaterial({ color: 0x8f8b84 });
  M.plaster = pbr('PaintedPlaster017', { Color: 1, NormalGL: 1, Roughness: 1 }, [6, 6], { color: 0xe8e2d6 });
  M.plasterWarm = pbr('PaintedPlaster017', { Color: 1, NormalGL: 1, Roughness: 1 }, [6, 6], { color: 0xd9c9ae });
  M.woodFloor = pbr('WoodFloor051', { Color: 1, NormalGL: 1, Roughness: 1 }, [8, 8], { color: 0xc9a983 });
  M.tiles = pbr('Tiles107', { Color: 1, NormalGL: 1, Roughness: 1 }, [10, 10], { color: 0xe6e4df });
  M.marble = pbr('Marble012', { Color: 1, NormalGL: 1, Roughness: 1 }, [2, 2], { color: 0xffffff });
  M.brick = pbr('Bricks075A', { Color: 1, NormalGL: 1, Roughness: 1 }, [8, 5], { color: 0xc9a08c });
  M.asphalt = pbr('Asphalt019', { Color: 1, NormalGL: 1, Roughness: 1 }, [14, 14], { color: 0x9a9a9a });
  M.paving = pbr('PavingStones070', { Color: 1, NormalGL: 1, Roughness: 1 }, [36, 6], { color: 0xcfc9c0 });
  M.grass = pbr('Grass003', { Color: 1, NormalGL: 1, Roughness: 1 }, [24, 24], { color: 0x9fb08a });

  // simple non-textured
  M.steel = new THREE.MeshStandardMaterial({ color: 0x6d747c, metalness: 0.85, roughness: 0.45 });
  M.steelDark = new THREE.MeshStandardMaterial({ color: 0x3b4046, metalness: 0.8, roughness: 0.5 });
  M.steelPaint = new THREE.MeshStandardMaterial({ color: 0xc8452e, metalness: 0.35, roughness: 0.55 }); // machine red
  M.steelBlue = new THREE.MeshStandardMaterial({ color: 0x2f5d8a, metalness: 0.4, roughness: 0.5 });
  M.stainless = new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 0.95, roughness: 0.28 });
  M.stainlessBrush = new THREE.MeshStandardMaterial({ color: 0xb7bbc0, metalness: 0.9, roughness: 0.42 });
  M.railSteel = new THREE.MeshStandardMaterial({ color: 0x8e959c, metalness: 0.9, roughness: 0.35 });
  M.rope = new THREE.MeshStandardMaterial({ color: 0x4a4a48, metalness: 0.7, roughness: 0.55 });
  M.rubber = new THREE.MeshStandardMaterial({ color: 0x24262a, metalness: 0.1, roughness: 0.85 });
  M.glass = new THREE.MeshLambertMaterial({
    color: 0xbfd8d8, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false,
  });
  M.glassTint = new THREE.MeshLambertMaterial({
    color: 0x9fc4c8, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false,
  });
  M.windowGlass = new THREE.MeshLambertMaterial({
    color: 0x7e9aa6, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false,
  });
  M.furniture = new THREE.MeshLambertMaterial({ vertexColors: true });
  M.leaf = new THREE.MeshLambertMaterial({ color: 0x4d7a3a, side: THREE.DoubleSide });
  M.emissiveWarm = new THREE.MeshLambertMaterial({ color: 0xfff2d8, emissive: 0xffe6b0, emissiveIntensity: 2.2 });
  M.emissiveCool = new THREE.MeshLambertMaterial({ color: 0xeaf4ff, emissive: 0xdfeeff, emissiveIntensity: 1.6 });
  M.screen = new THREE.MeshStandardMaterial({ color: 0x0a0d10, emissive: 0x123a52, emissiveIntensity: 0.9, roughness: 0.3 });
  M.woodDoorMat = new THREE.MeshLambertMaterial({ color: 0x8a6a44 });
  M.winStrip = new THREE.MeshLambertMaterial({ color: 0x33454f });
  M.probe = new THREE.MeshBasicMaterial({ visible: false });
  M.cutFace = new THREE.MeshLambertMaterial({ color: 0x6e6a63 });
  return M;
}
