// Shared table geometry (centimetres). x → right, z → towards the player, y → up.
export const CARD = { W: 6.35, H: 8.89, T: 0.085, R: 0.42 };
export const FELT = { W: 88, D: 68, R: 5 };
export const RAIL = { W: 6.5, H: 1.7 };
export const COL_PITCH = 7.9;
export const TOP_Z = -16.6;        // centre of the stock / waste / foundation row
export const TAB_Z = -5.85;        // centre of the first card of every tableau column
export const TAB_LIMIT_Z = 22.4;   // a column may not extend past this line
export const FAN_UP = 2.45;        // z step after a face-up card
export const FAN_DOWN = 1.22;      // z step after a face-down card
export const WASTE_FAN = 1.4;      // x step between the three visible waste cards
export const STOCK = 0, WASTE = 1, FOUNDATION = 2, TABLEAU = 6;
export const colX = (c) => (c - 3) * COL_PITCH;
/** Base (first card) position of a pile. */
export function pileBase(p) {
  if (p === STOCK) return { x: colX(0), z: TOP_Z };
  if (p === WASTE) return { x: colX(1), z: TOP_Z };
  if (p < TABLEAU) return { x: colX(3 + p - FOUNDATION), z: TOP_Z };
  return { x: colX(p - TABLEAU), z: TAB_Z };
}
export const PLAY_BOUNDS = { x0: colX(0) - CARD.W / 2, x1: colX(6) + CARD.W / 2, z0: TOP_Z - CARD.H / 2, z1: TAB_LIMIT_Z };
export const PROPS = {
  cup: { x: 35.4, z: 6.5, rot: 2.4 },
  watch: { x: -35.6, z: 12.5, rot: 0.38 },
};
// texture atlas produced by work/atlas (9 x 6 cells)
export const ATLAS = { size: 4096, cols: 9, cellW: 455, cellH: 682, artW: 432, artH: 605, back: 52, edge: 53 };
export const LIGHT = { x: -0.40, y: 0.84, z: -0.36 }; // direction towards the key light (normalised in code)
