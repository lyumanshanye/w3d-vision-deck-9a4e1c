import * as THREE from 'three';
import { Bucket } from './util.js';
import * as L from './layout.js';

const { FLOORS, FH, SLAB, floorY, ROOM_H, TOP_Y, PIT_Y, BX0, BX1, BZ0, BZ1, CUT_X, WALL } = L;

function openingsAlong(from, to, openings) {
  // returns list of solid segments [a,b] and opening list
  const ops = (openings || []).slice().sort((a, b) => a.c - b.c);
  const segs = [];
  let cur = from;
  for (const o of ops) {
    const a = o.c - o.w / 2, b = o.c + o.w / 2;
    if (a > cur) segs.push([cur, a]);
    cur = Math.max(cur, b);
  }
  if (cur < to) segs.push([cur, to]);
  return { segs, ops };
}

/** wall running along Z at X=x, thickness t, y0..y1, with openings {c,w,h0,h1} */
function wallX(b, key, x, z0, z1, y0, y1, t, openings, color) {
  const { segs, ops } = openingsAlong(z0, z1, openings);
  for (const [a, c] of segs) b.box(key, x, (y0 + y1) / 2, (a + c) / 2, t, y1 - y0, c - a, color);
  for (const o of ops) {
    if (o.h0 > y0) b.box(key, x, (y0 + o.h0) / 2, o.c, t, o.h0 - y0, o.w, color);
    if (o.h1 < y1) b.box(key, x, (o.h1 + y1) / 2, o.c, t, y1 - o.h1, o.w, color);
  }
}
/** wall running along X at Z=z */
function wallZ(b, key, z, x0, x1, y0, y1, t, openings, color) {
  const { segs, ops } = openingsAlong(x0, x1, openings);
  for (const [a, c] of segs) b.box(key, (a + c) / 2, (y0 + y1) / 2, z, c - a, y1 - y0, t, color);
  for (const o of ops) {
    if (o.h0 > y0) b.box(key, o.c, (y0 + o.h0) / 2, z, o.w, o.h0 - y0, t, color);
    if (o.h1 < y1) b.box(key, o.c, (o.h1 + y1) / 2, z, o.w, y1 - o.h1, t, color);
  }
}
/** slab with rectangular holes */
function slab(b, key, x0, x1, z0, z1, y0, y1, holes, color) {
  const xs = [x0, x1], zs = [z0, z1];
  for (const h of holes || []) { xs.push(h.x0, h.x1); zs.push(h.z0, h.z1); }
  xs.sort((a, b2) => a - b2); zs.sort((a, b2) => a - b2);
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
    const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
    if (holes && holes.some((h) => cx > h.x0 && cx < h.x1 && cz > h.z0 && cz < h.z1)) continue;
    b.box(key, cx, (y0 + y1) / 2, cz, xs[i + 1] - xs[i], y1 - y0, zs[j + 1] - zs[j], color);
  }
}
function windowPane(b, key, x, y, z, w, h, horiz) {
  if (horiz) b.box(key, x, y, z, w, h, 0.04);
  else b.box(key, x, y, z, 0.04, h, w);
}

export function buildBuilding(M, register) {
  const b = new Bucket();
  const proxies = [];
  const addProxy = (id, x0, x1, y0, y1, z0, z1) => {
    proxies.push({ id, box: new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)) });
  };

  const doorH = 2.1, winSill = 0.95, winH = 1.45;

  // ---------------- ground / exterior ----------------
  b.box('grass', 0, -0.16, 0, 220, 0.12, 220);
  // sidewalk + plaza + road
  b.box('paving', -28.5, -0.02, -8.4, 33, 0.06, 7.5);
  b.box('paving', 18.5, -0.02, -8.4, 53, 0.06, 7.5);
  b.box('paving', -10.05, -0.02, -10.2, 4.1, 0.06, 3.85);
  b.box('paving', -10.05, -0.02, -4.85, 4.1, 0.06, 0.4);
  b.box('paving', 0, -0.01, -13.4, 90, 0.05, 3.4);
  b.box('asphalt', 0, -0.05, -18.5, 90, 0.08, 7.0);
  for (let x = -44; x < 44; x += 6) b.box('paint', x, 0.0, -18.5, 2.4, 0.02, 0.18);
  // kerb
  b.box('concrete', 0, 0.06, -15.2, 90, 0.16, 0.25);
  b.box('concrete', 0, 0.06, -11.6, 90, 0.16, 0.25);

  // ---------------- per floor ----------------
  for (let n = 1; n <= FLOORS; n++) {
    const y0 = floorY(n), y1 = y0 + ROOM_H;
    const lobby = n === 1;

    // structural slab
    slab(b, 'concrete', BX0, BX1, BZ0, BZ1, y0 - SLAB, y0,
      [{ x0: -10.4, x1: -9.1, z0: 2.9, z1: 4.6 }]);
    // floor finishes
    if (lobby) {
      slab(b, 'tiles', -11.75, BX1, BZ0, 5.0, y0, y0 + 0.03, [{ x0: -10.4, x1: -9.1, z0: 2.9, z1: 4.6 }]);
      slab(b, 'tiles', -11.75, BX1, 5.0, BZ1, y0, y0 + 0.03, []);
      slab(b, 'tiles', BX0, -11.75 + 0.0, BZ0, BZ1, y0, y0 + 0.03, [{ x0: -10.4, x1: -9.1, z0: 2.9, z1: 4.6 }]);
    } else {
      slab(b, 'tiles', -11.75, BX1, L.CORR_Z0, L.CORR_Z1, y0, y0 + 0.03, []);         // corridor
      slab(b, 'tiles', -11.75, L.LBX1, BZ0, L.CORR_Z0, y0, y0 + 0.03, []);            // lift lobby
      for (const [a, c] of L.APT_F) slab(b, 'wood', a, c, BZ0, L.CORR_Z0, y0, y0 + 0.03, []);
      for (const [a, c] of L.APT_B) slab(b, 'wood', a, c, L.CORR_Z1, BZ1, y0, y0 + 0.03, []);
      slab(b, 'tiles', BX0, -11.75 + 0.0, BZ0, BZ1, y0, y0 + 0.03, [{ x0: -10.4, x1: -9.1, z0: 2.9, z1: 4.6 }]);
    }

    // stair core (back-left): east + south walls; west/north cut or exterior
    wallX(b, 'plaster', -8.35 + WALL / 2, L.CORE_Z0, BZ1, y0, y1, WALL, []);
    wallZ(b, 'plaster', L.CORE_Z0 - WALL / 2, BX0, -8.35, y0, y1, WALL, [{ c: -10.0, w: 1.0, h0: y0, h1: y0 + doorH }]);
    b.box('steelPaint', -10.0, y0 + doorH / 2, L.CORE_Z0 - 0.06, 0.95, doorH - 0.05, 0.05);
    // switchback stair inside core
    {
      const rA = 8, rB = 9, rise = FH / 17, tread = 0.26;
      for (let i = 0; i < rA; i++) b.box('concrete', -11.05, y0 + rise * (i + 0.5), 3.4 + tread * i + tread / 2, 1.1, rise * (i + 1), tread);
      b.box('concrete', -11.0, y0 + FH / 2 - 0.1, 6.15, 1.2, 0.2, 1.5);
      for (let i = 0; i < rB; i++) b.box('concrete', -9.75, y0 + FH / 2 + rise * (i + 0.5), 6.7 - tread * i - tread / 2, 1.1, FH / 2 + rise * (i + 1), tread);
      b.box('steelDark', -10.42, y0 + FH / 2 + 0.5, 5.1, 0.05, 1.0, 3.4);
      b.box('steelDark', -11.05, y0 + 0.9, 4.5, 0.05, 1.0, 2.2);
      b.box('steelDark', -9.75, y0 + FH / 2 + 0.9, 5.6, 0.05, 1.0, 2.2);
    }

    // facade (front, Z=BZ0): segment behind shaft (with lift doors) + segment right of CUT_X
    wallZ(b, 'plaster', BZ0 + WALL / 2, L.SX0, L.SX1, y0, y1, WALL,
      [{ c: L.DOOR_X, w: L.DOOR_W, h0: y0, h1: y0 + L.DOOR_H }]);
    if (!lobby) {
      const wins = [];
      for (const [a, c] of L.APT_F) {
        if (a < CUT_X) continue;
        wins.push({ c: (a + c) / 2 - 1.4, w: 1.7, h0: y0 + winSill, h1: y0 + winSill + winH });
        wins.push({ c: (a + c) / 2 + 1.4, w: 1.7, h0: y0 + winSill, h1: y0 + winSill + winH });
      }
      wallZ(b, 'brick', BZ0 + WALL / 2, CUT_X, BX1, y0, y1, WALL, wins);
      for (const w of wins) {
        b.box('steelDark', w.c, y0 + winSill + winH / 2, BZ0 + 0.06, w.w + 0.1, winH + 0.1, 0.08);
        b.plane('windowGlass', w.c, y0 + winSill + winH / 2, BZ0 + 0.06, w.w, winH, 0);
        b.box('steelDark', w.c, y0 + winSill + winH / 2, BZ0 + 0.02, 0.06, winH, 0.1);
      }
    } else {
      // lobby storefront: entrance + glazing right of cut
      const ops = [
        { c: 6.2, w: 2.6, h0: y0, h1: y0 + 2.4 },
        { c: 3.4, w: 2.0, h0: y0 + 0.1, h1: y0 + 2.4 },
        { c: 9.4, w: 2.4, h0: y0 + 0.1, h1: y0 + 2.4 },
      ];
      wallZ(b, 'brick', BZ0 + WALL / 2, CUT_X, BX1, y0, y1, WALL, ops);
      for (const o of ops) {
        b.box('steelDark', o.c, y0 + (o.h1) / 2, BZ0 + 0.06, o.w + 0.1, o.h1 + 0.05, 0.08);
        b.plane('windowGlass', o.c, y0 + o.h1 / 2, BZ0 + 0.06, o.w, o.h1 - o.h0, 0);
      }
      b.box('concrete', 6.2, y0 + 2.75, BZ0 - 0.9, 5.0, 0.25, 2.0); // canopy
    }

    // back wall with windows
    {
      const wins = [];
      const ranges = lobby ? [[-8.35, 12]] : [...L.APT_B];
      for (const [a, c] of ranges) {
        wins.push({ c: (a + c) / 2 - 1.5, w: 1.8, h0: y0 + winSill, h1: y0 + winSill + winH });
        wins.push({ c: (a + c) / 2 + 1.5, w: 1.8, h0: y0 + winSill, h1: y0 + winSill + winH });
      }
      wallZ(b, 'plaster', BZ1 - WALL / 2, BX0, BX1, y0, y1, WALL, wins);
      for (const w of wins) {
        b.box('steelDark', w.c, y0 + winSill + winH / 2, BZ1 - 0.06, w.w + 0.1, winH + 0.1, 0.08);
        b.plane('windowGlass', w.c, y0 + winSill + winH / 2, BZ1 - 0.06, w.w, winH, Math.PI);
      }
    }
    // right wall with windows
    {
      const wins = [];
      const zs = lobby ? [[-4, 0], [1, 5], [5.5, 8]] : [[BZ0 + 1.6, -0.6], [1.4, 3.6], [4.4, 7.4]];
      for (const [a, c] of zs) wins.push({ c: (a + c) / 2, w: (c - a), h0: y0 + winSill, h1: y0 + winSill + winH });
      wallX(b, 'brick', BX1 - WALL / 2, BZ0, BZ1, y0, y1, WALL, wins);
      for (const w of wins) {
        b.box('steelDark', BX1 - 0.06, y0 + winSill + winH / 2, w.c, 0.08, winH + 0.1, w.w + 0.1);
        b.plane('windowGlass', BX1 - 0.06, y0 + winSill + winH / 2, w.c, w.w, winH, -Math.PI / 2);
      }
    }

    if (!lobby) {
      // lift lobby east wall
      wallX(b, 'plaster', L.LBX1 + WALL / 2, BZ0, L.CORR_Z0, y0, y1, WALL, []);
      // corridor walls with apartment doors
      const fDoors = L.APT_F.map(([a, c]) => ({ c: (a + c) / 2, w: 1.0, h0: y0, h1: y0 + doorH }));
      wallZ(b, 'plaster', L.CORR_Z0 - WALL / 2, L.PASS_X1, BX1, y0, y1, WALL, fDoors);
      const bDoors = L.APT_B.map(([a, c]) => ({ c: (a + c) / 2, w: 1.0, h0: y0, h1: y0 + doorH }));
      wallZ(b, 'plaster', L.CORR_Z1 + WALL / 2, -8.35, BX1, y0, y1, WALL, bDoors);
      // apartment side partitions
      wallX(b, 'plaster', 1.0, BZ0, L.CORR_Z0, y0, y1, 0.12, []);
      wallX(b, 'plaster', 6.6, BZ0, L.CORR_Z0, y0, y1, 0.12, []);
      wallX(b, 'plaster', -1.0, L.CORR_Z1, BZ1, y0, y1, 0.12, []);
      wallX(b, 'plaster', 5.5, L.CORR_Z1, BZ1, y0, y1, 0.12, []);
      // apartment entry doors (leaf) - front & back
      for (const d of fDoors) b.box('woodDoor', d.c, y0 + doorH / 2, L.CORR_Z0 - 0.06, 0.95, doorH - 0.05, 0.05);
      for (const d of bDoors) b.box('woodDoor', d.c, y0 + doorH / 2, L.CORR_Z1 + 0.06, 0.95, doorH - 0.05, 0.05);
      // core door leaf
      b.box('steelPaint', -8.35 + 0.06, y0 + doorH / 2, -4.1, 0.05, doorH - 0.05, 0.95);

      // bathroom pods
      const pods = [
        { x: L.APT_F[0][0], z: L.CORR_Z0, sx: 1, sz: -1 },
        { x: L.APT_F[1][0], z: L.CORR_Z0, sx: 1, sz: -1 },
        { x: L.APT_F[2][1], z: L.CORR_Z0, sx: -1, sz: -1 },
        { x: L.APT_B[0][0], z: L.CORR_Z1, sx: 1, sz: 1 },
        { x: L.APT_B[1][0], z: L.CORR_Z1, sx: 1, sz: 1 },
        { x: L.APT_B[2][1], z: L.CORR_Z1, sx: -1, sz: 1 },
      ];
      for (const p of pods) {
        const w = 2.1, d = 1.8;
        const x1 = p.x + p.sx * w, z1 = p.z + p.sz * d;
        wallX(b, 'tiles', x1 - p.sx * 0.06, p.z, z1, y0, y1, 0.1, [{ c: (p.z + z1) / 2 + p.sz * 0.5, w: 0.8, h0: y0, h1: y0 + 2.0 }]);
        wallZ(b, 'tiles', z1 - p.sz * 0.06, p.x, x1, y0, y1, 0.1, [{ c: (p.x + x1) / 2 - p.sx * 0.5, w: 0.8, h0: y0, h1: y0 + 2.0 }]);
      }
      addProxy('corridor' + n, -11.75, BX1, y0, y1, L.CORR_Z0, L.CORR_Z1);
      addProxy('liftlobby' + n, -11.75, L.LBX1, y0, y1, BZ0, L.CORR_Z0);
      L.APT_F.forEach(([a, c], i) => addProxy('apt' + n + 'F' + (i + 1), a, c, y0, y1, BZ0, L.CORR_Z0));
      L.APT_B.forEach(([a, c], i) => addProxy('apt' + n + 'B' + (i + 1), a, c, y0, y1, L.CORR_Z1, BZ1));
    } else {
      wallZ(b, 'plaster', 5.0, -8.35, BX1, y0, y1, WALL, [{ c: 2.0, w: 1.0, h0: y0, h1: y0 + doorH }, { c: 8.0, w: 1.0, h0: y0, h1: y0 + doorH }]);
      addProxy('lobby', -11.75, BX1, y0, y1, BZ0, 5.0);
    }
    addProxy('core' + n, BX0, -8.35, y0, y1, L.CORE_Z0, BZ1);

    // ceiling light strips in corridor
    if (!lobby) for (let x = -7; x < 12; x += 3.2) b.box('emissive', x, y1 - 0.02, 2.0, 1.6, 0.04, 0.25);
    else for (let x = -7; x < 12; x += 3.0) b.box('emissive', x, y1 - 0.02, 0.0, 1.4, 0.04, 1.4);
  }

  // ---------------- roof ----------------
  const ry = TOP_Y + ROOM_H;
  slab(b, 'concrete', CUT_X, BX1, BZ0, BZ1, ry, ry + SLAB, []);
  b.box('concrete', (CUT_X + BX1) / 2, ry + SLAB + 0.35, BZ1 - 0.15, BX1 - CUT_X, 0.7, 0.3);
  b.box('concrete', BX1 - 0.15, ry + SLAB + 0.35, (BZ0 + BZ1) / 2, 0.3, 0.7, BZ1 - BZ0);
  b.box('concrete', (CUT_X + BX1) / 2, ry + SLAB + 0.35, BZ0 + 0.15, BX1 - CUT_X, 0.7, 0.3);
  // stair bulkhead
  wallX(b, 'concrete', -8.35 + WALL / 2, L.CORE_Z0, BZ1, ry, ry + 2.4, WALL, [{ c: 0.0, w: 1.0, h0: ry, h1: ry + 2.1 }]);
  wallZ(b, 'concrete', L.CORE_Z0 - WALL / 2, BX0, -8.35, ry, ry + 2.4, WALL, []);
  wallZ(b, 'concrete', BZ0 + WALL / 2, BX0, -8.35, ry, ry + 2.4, WALL, []);
  slab(b, 'concrete', BX0, -8.35, L.CORE_Z0, BZ1, ry + 2.4, ry + 2.7, []);

  // ---------------- hoistway enclosure ----------------
  // rear wall with landing doors (this is the facade segment behind the shaft)
  for (let n = 1; n <= FLOORS; n++) {
    const y0 = floorY(n);
    // landing door frame
    b.box('stainless', L.DOOR_X, y0 + L.DOOR_H / 2 + 0.06, BZ0 + 0.02, L.DOOR_W + 0.24, L.DOOR_H + 0.18, 0.06);
    b.box('stainless', L.DOOR_X - L.DOOR_W / 2 - 0.06, y0 + L.DOOR_H / 2, BZ0 - 0.02, 0.12, L.DOOR_H, 0.1);
    b.box('stainless', L.DOOR_X + L.DOOR_W / 2 + 0.06, y0 + L.DOOR_H / 2, BZ0 - 0.02, 0.12, L.DOOR_H, 0.1);
    b.box('stainless', L.DOOR_X, y0 + L.DOOR_H + 0.06, BZ0 - 0.02, L.DOOR_W + 0.24, 0.12, 0.1);
    // sill
    b.box('stainless', L.DOOR_X, y0 - 0.01, BZ0 - 0.12, L.DOOR_W + 0.1, 0.05, 0.34);
  }
  // right shaft wall (concrete, visible in cutaway as section)
  wallX(b, 'concrete', L.SX1 + WALL / 2, L.SZ0, L.SZ1, PIT_Y - SLAB, L.BEAM_Y + 0.6, WALL, []);
  // pit
  slab(b, 'concrete', L.SX0 - WALL, L.SX1 + WALL, L.SZ0 - WALL, L.SZ1, PIT_Y - SLAB, PIT_Y, []);
  wallX(b, 'concrete', L.SX0 - WALL / 2, L.SZ0, L.SZ1, PIT_Y - SLAB, 0.0, WALL, []);
  wallZ(b, 'concrete', L.SZ0 - WALL / 2, L.SX0 - WALL, L.SX1 + WALL, PIT_Y - SLAB, 0.0, WALL, []);
  wallZ(b, 'concrete', L.SZ1 - WALL / 2, L.SX0 - WALL, L.SX1 + WALL, PIT_Y - SLAB, 0.0, WALL, []);
  // glazed faces: left (X=SX0) and front (Z=SZ0)
  const mull = (x, y, z, w, h, d) => b.box('steelDark', x, y, z, w, h, d);
  const glassTop = L.BEAM_Y + 0.4;
  for (const face of ['left', 'front']) {
    const along = face === 'left' ? [L.SZ0, L.SZ1] : [L.SX0, L.SX1];
    const nBays = 2;
    for (let i = 0; i <= nBays; i++) {
      const t = along[0] + (along[1] - along[0]) * (i / nBays);
      if (face === 'left') mull(L.SX0, (PIT_Y + glassTop) / 2, t, 0.11, glassTop - PIT_Y, 0.13);
      else mull(t, (PIT_Y + glassTop) / 2, L.SZ0, 0.13, glassTop - PIT_Y, 0.11);
    }
    for (let y = PIT_Y; y < glassTop; y += FH) {
      if (face === 'left') mull(L.SX0, y, (along[0] + along[1]) / 2, 0.1, 0.09, along[1] - along[0]);
      else mull((along[0] + along[1]) / 2, y, L.SZ0, along[1] - along[0], 0.09, 0.1);
    }
    // glass panes
    for (let i = 0; i < nBays; i++) {
      const a = along[0] + (along[1] - along[0]) * (i / nBays) + 0.08;
      const c = along[0] + (along[1] - along[0]) * ((i + 1) / nBays) - 0.08;
      for (let y = PIT_Y + 0.05; y < glassTop - 0.05; y += FH) {
        const h = Math.min(FH - 0.1, glassTop - 0.05 - y);
        if (face === 'left') b.plane('shaftGlass', L.SX0, y + h / 2, (a + c) / 2, c - a, h, Math.PI / 2);
        else b.plane('shaftGlass', (a + c) / 2, y + h / 2, L.SZ0, c - a, h, 0);
      }
    }
  }
  // corner post
  mull(L.SX0, (PIT_Y + glassTop) / 2, L.SZ0, 0.2, glassTop - PIT_Y, 0.2);
  // pit ladder + light
  for (let y = PIT_Y + 0.3; y < 0.4; y += 0.35) b.box('steelPaint', L.SX1 + 0.12, y, -6.0, 0.05, 0.05, 0.5);
  b.box('steelPaint', L.SX1 + 0.12, (PIT_Y + 0.4) / 2, -6.28, 0.05, 0.4 - PIT_Y, 0.05);
  b.box('steelPaint', L.SX1 + 0.12, (PIT_Y + 0.4) / 2, -5.72, 0.05, 0.4 - PIT_Y, 0.05);


  // ---------------- exterior context ----------------
  const rng = mulberry(7);
  for (let i = 0; i < 14; i++) {
    const side = i % 4;
    let x, z;
    if (side === 0) { x = -60 + rng() * 120; z = -52 - rng() * 20; }
    else if (side === 1) { x = -60 + rng() * 120; z = 40 + rng() * 24; }
    else if (side === 2) { x = -62 - rng() * 20; z = -40 + rng() * 90; }
    else { x = 40 + rng() * 22; z = -40 + rng() * 90; }
    const w = 8 + rng() * 10, d = 8 + rng() * 10, h = 7 + rng() * 15;
    b.box(i % 3 === 0 ? 'brick' : 'concrete2', x, h / 2, z, w, h, d);
  }
  // trees along sidewalk
  for (let i = 0; i < 10; i++) {
    const x = -34 + i * 7.6 + (rng() - 0.5) * 2;
    const z = -23.5 + (rng() - 0.5) * 2;
    b.cyl('trunk', x, 1.0, z, 0.12, 0.18, 2.0, null, null, 8);
    b.add(new THREE.IcosahedronGeometry(1.5, 1), { x, y: 3.0, z, sx: 1, sy: 1.15, sz: 1 }, 'leaf');
    b.add(new THREE.IcosahedronGeometry(1.05, 1), { x: x + 0.7, y: 3.9, z: z + 0.3 }, 'leaf');
  }
  for (let i = 0; i < 6; i++) {
    const x = -30 + i * 12;
    b.cyl('steelDark', x, 3.0, -14.4, 0.07, 0.09, 6.0, null, null, 8);
    b.box('steelDark', x, 5.95, -13.9, 0.08, 0.08, 1.1);
    b.box('emissive', x, 5.88, -13.6, 0.3, 0.08, 0.5);
  }
  // benches + planters at plaza
  for (const x of [3.5, 8.5]) {
    b.box('woodDoor', x, 0.45, -6.6, 1.8, 0.08, 0.5);
    b.box('steelDark', x - 0.7, 0.22, -6.6, 0.1, 0.44, 0.4);
    b.box('steelDark', x + 0.7, 0.22, -6.6, 0.1, 0.44, 0.4);
    b.box('concrete', x + 2.6, 0.3, -6.6, 0.9, 0.6, 0.9);
    b.add(new THREE.IcosahedronGeometry(0.55, 1), { x: x + 2.6, y: 0.95, z: -6.6 }, 'leaf');
  }

  const mats = {
    concrete: M.concrete, concrete2: M.concrete, concreteCut: M.concreteCut, cutFace: M.cutFace,
    plaster: M.plaster, brick: M.brick, wood: M.woodFloor, tiles: M.tiles, marble: M.marble,
    asphalt: M.asphalt, grass: M.grass, paving: M.paving, paint: M.emissiveCool,
    steelDark: M.steelDark, steelPaint: M.steelPaint, stainless: M.stainless,
    windowGlass: M.windowGlass, shaftGlass: M.glass, woodDoor: M.woodDoorMat,
    emissive: M.emissiveWarm, leaf: M.leaf, trunk: M.woodDoorMat, winStrip: M.winStrip,
  };
  const group = b.build(mats);
  group.name = 'building';
  // glass buckets should not cast shadows & render late
  group.traverse((o) => {
    if (o.userData.bucketKey === 'shaftGlass' || o.userData.bucketKey === 'windowGlass') {
      o.castShadow = false; o.renderOrder = 5;
    }
    if (o.userData.bucketKey === 'winStrip') o.castShadow = false;
    if (o.userData.bucketKey === 'leaf' || o.userData.bucketKey === 'trunk') o.castShadow = false;
  });
  return { group, proxies };
}

function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
