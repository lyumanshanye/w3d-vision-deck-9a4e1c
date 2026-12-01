// World layout (nanometres). Y is up. The hero crista's upper membrane lies in the plane y=0,
// the mitochondrion is sliced open along z=0, and the camera arrives from +z.
import * as THREE from 'three';
const V3 = THREE.Vector3;
export const C = {
  E: new V3(140, 150, 2000),          // where we cross the plasma membrane
  cellR: 6000,
  MT: { y: 215, z: 420, rBead: 10.6 },   // microtubule axis runs along x
  M: { MY: -16, HC: 330, RI: 222, RO: 250, hc: 16, RIM: 115, DY: 95, TH: 3.5, TILE: 24.5 },
  ENTRY: { x: 0, y: 32 },             // axis along which we cross the two mitochondrial membranes
  X: { c1: -88, c2: -44, c3: -6, c4: 34, as: 76 },
  LUMEN: { x0: -200, x1: 106, y0: -27.6, y1: -4.4, z0: -48, z1: -1.2 },
  N_MAX: 110,                          // lumen protons at "100 %" gradient
};
C.cellC = new V3(C.E.x, C.E.y, C.E.z - C.cellR);

export function sdMito(p, R = C.M.RO) {
  const r = Math.hypot(p.x, p.z), dy = Math.max(Math.abs(p.y - C.M.MY) - C.M.HC, 0);
  return Math.hypot(r, dy) - R;
}
export function sdCell(p) { return p.distanceTo(C.cellC) - C.cellR; }
