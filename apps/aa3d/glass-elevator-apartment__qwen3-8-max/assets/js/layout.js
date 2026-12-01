// ---- Global layout constants (metres) ----
export const FLOORS = 9;             // landings 1..9
export const FH = 3.1;               // floor to floor
export const SLAB = 0.3;             // slab thickness
export const floorY = (n) => (n - 1) * FH;       // finished floor level of landing n
export const TOP_Y = floorY(FLOORS);             // 24.8
export const PIT_Y = -1.7;           // pit floor
export const ROOM_H = FH - SLAB;     // 2.8 clear height

// building envelope
export const BX0 = -12, BX1 = 12;    // X extent
export const BZ0 = -5.1, BZ1 = 8.25; // Z extent (front facade at BZ0)
export const CUT_X = 2.0;            // front facade exists only for X >= CUT_X (cutaway)

// hoistway (projects in front of the facade, at the left corner)
export const SX0 = -11.75, SX1 = -8.35;   // shaft interior X
export const SZ0 = -8.0, SZ1 = -5.1;      // shaft interior Z (SZ1 = facade line)
export const WALL = 0.25;

// car / counterweight
export const CAR_X0 = -10.6, CAR_X1 = -9.0;   // car outer
export const CAR_Z0 = -6.8, CAR_Z1 = -5.2;    // car outer (door at CAR_Z1)
export const CAR_H = 2.3;
export const CW_X0 = -11.6, CW_X1 = -11.0;
export const CW_Z0 = -7.6, CW_Z1 = -5.6;
export const CAR_RAIL_X = [-10.75, -8.85];    // car guide rails (X positions), Z = -6.0
export const CAR_RAIL_Z = -6.0;
export const CW_RAIL_X = -11.3;
export const CW_CX = -11.3, CW_CZ = -6.6;
export const CW_RAIL_Z = [-7.7, -5.5];

// machine
export const SHEAVE_Y = 29.05, SHEAVE_R = 0.28, SHEAVE_X = -10.55, SHEAVE_Z = -6.45;
export const GROOVE_Z = [-6.69, -6.53, -6.37, -6.21];
export const BEAM_Y = 28.4;
export const GOV_X = -8.6, GOV_Z = -7.55, GOV_Y = 28.5, GOV_R = 0.16;
export const GOV_ROPE_Z = [-7.7, -7.4];
export const TEN_Y = -1.15;

// doors
export const DOOR_W = 1.1, DOOR_H = 2.1;
export const DOOR_X = -9.8;                 // centre of door opening

// zones per floor
export const CORR_Z0 = 1.0, CORR_Z1 = 3.0;  // middle corridor (X from -11.75 to 12)
export const LBX1 = -6.5;                    // lift lobby east wall
export const CORE_Z0 = 3.0;                  // stair core south wall
export const APT_F = [[-6.5, 1.0], [1.0, 6.6], [6.6, 12.0]];   // front apartments (X ranges), Z in [BZ0, CORR_Z0]
export const APT_B = [[-8.35, -1.0], [-1.0, 5.5], [5.5, 12.0]];// back apartments, Z in [CORR_Z1, BZ1]

export const carTravelTop = TOP_Y;
export const cwBottomFor = (carPos) => (TOP_Y - carPos) - 0.9;
