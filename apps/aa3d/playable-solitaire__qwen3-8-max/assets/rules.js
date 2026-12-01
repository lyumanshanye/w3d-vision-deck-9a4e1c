// Klondike (draw one) rules engine - pure logic, no rendering.
// Cards: id 0..51, rank = id % 13 (0 = Ace .. 12 = King), suit = (id / 13) | 0
// suits: 0 = spades, 1 = hearts, 2 = diamonds, 3 = clubs

export const SUIT_CHAR = ['\u2660', '\u2665', '\u2666', '\u2663'];
export const SUIT_NAME = ['Spades', 'Hearts', 'Diamonds', 'Clubs'];
export const RANK_CHAR = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export const rankOf = (id) => id % 13;
export const suitOf = (id) => (id / 13) | 0;
export const isRed = (id) => { const s = suitOf(id); return s === 1 || s === 2; };
export const cardLabel = (id) => RANK_CHAR[rankOf(id)] + SUIT_CHAR[suitOf(id)];

// ---------- deterministic RNG ----------
export function hashSeed(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^= h >>> 16) >>> 0;
}
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function rngFromSeed(seed) { return mulberry32(hashSeed(String(seed))); }

// ---------- state ----------
export function deal(seed) {
  const rnd = rngFromSeed(seed);
  const ids = [];
  for (let i = 0; i < 52; i++) ids.push(i);
  for (let i = 51; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = ids[i]; ids[i] = ids[j]; ids[j] = t; }
  const st = {
    seed: String(seed),
    tableau: [[], [], [], [], [], [], []],
    foundations: [[], [], [], []],
    stock: [],
    waste: [],
  };
  let k = 0;
  for (let c = 0; c < 7; c++) {
    for (let r = 0; r <= c; r++) {
      st.tableau[c].push({ c: ids[k++], u: r === c ? 1 : 0 });
    }
  }
  while (k < 52) st.stock.push({ c: ids[k++], u: 0 });
  return st;
}

export function cloneState(st) {
  return {
    seed: st.seed,
    tableau: st.tableau.map((p) => p.map((e) => ({ c: e.c, u: e.u }))),
    foundations: st.foundations.map((p) => p.map((e) => ({ c: e.c, u: e.u }))),
    stock: st.stock.map((e) => ({ c: e.c, u: e.u })),
    waste: st.waste.map((e) => ({ c: e.c, u: e.u })),
  };
}

export const foundationCount = (st) => st.foundations.reduce((a, p) => a + p.length, 0);
export const isWon = (st) => st.foundations.every((p) => p.length === 13);

// ---------- legality ----------
export function canRunMove(st, col, idx) {
  const pile = st.tableau[col];
  if (idx < 0 || idx >= pile.length) return false;
  for (let i = idx; i < pile.length; i++) {
    if (!pile[i].u) return false;
    if (i > idx) {
      const a = pile[i - 1].c, b = pile[i].c;
      if (rankOf(b) !== rankOf(a) - 1 || isRed(a) === isRed(b)) return false;
    }
  }
  return true;
}
export function canDropOnTableau(cardId, pile) {
  if (pile.length === 0) return rankOf(cardId) === 12; // kings only on empty columns
  const top = pile[pile.length - 1];
  if (!top.u) return false;
  return rankOf(cardId) === rankOf(top.c) - 1 && isRed(cardId) !== isRed(top.c);
}
export function canDropOnFoundation(cardId, pile) {
  if (pile.length === 0) return rankOf(cardId) === 0;
  const top = pile[pile.length - 1];
  return suitOf(cardId) === suitOf(top.c) && rankOf(cardId) === rankOf(top.c) + 1;
}

export function legalMoves(st) {
  const out = [];
  if (st.stock.length > 0) out.push({ t: 'draw' });
  else if (st.waste.length > 0) out.push({ t: 'recycle' });
  // waste
  if (st.waste.length) {
    const wc = st.waste[st.waste.length - 1].c;
    for (let f = 0; f < 4; f++) if (canDropOnFoundation(wc, st.foundations[f])) out.push({ t: 'wf', f });
    for (let c = 0; c < 7; c++) if (canDropOnTableau(wc, st.tableau[c])) out.push({ t: 'wt', c });
  }
  // tableau
  for (let c = 0; c < 7; c++) {
    const pile = st.tableau[c];
    if (!pile.length) continue;
    const top = pile[pile.length - 1];
    if (top.u) {
      for (let f = 0; f < 4; f++) if (canDropOnFoundation(top.c, st.foundations[f])) out.push({ t: 'tf', c, f });
    }
    for (let i = 0; i < pile.length; i++) {
      if (!canRunMove(st, c, i)) continue;
      const head = pile[i].c;
      for (let d = 0; d < 7; d++) {
        if (d === c) continue;
        if (!canDropOnTableau(head, st.tableau[d])) continue;
        // skip no-op shuffles: moving a whole pile to an empty column changes nothing
        if (i === 0 && st.tableau[d].length === 0) continue;
        out.push({ t: 'tt', c, d, i });
      }
    }
  }
  // foundations back to tableau (rarely useful but legal)
  for (let f = 0; f < 4; f++) {
    if (!st.foundations[f].length) continue;
    const fc = st.foundations[f][st.foundations[f].length - 1].c;
    for (let c = 0; c < 7; c++) if (canDropOnTableau(fc, st.tableau[c])) out.push({ t: 'ft', f, c });
  }
  return out;
}

export function applyMove(st, m) {
  switch (m.t) {
    case 'draw': {
      const e = st.stock.pop(); e.u = 1; st.waste.push(e); return true;
    }
    case 'recycle': {
      if (!st.stock.length && st.waste.length) { st.stock = st.waste.reverse().map((e) => ({ c: e.c, u: 0 })); st.waste = []; return true; }
      return false;
    }
    case 'wt': {
      const e = st.waste.pop(); st.tableau[m.c].push(e); return true;
    }
    case 'wf': {
      const e = st.waste.pop(); st.foundations[m.f].push(e); return true;
    }
    case 'tf': {
      const e = st.tableau[m.c].pop(); st.foundations[m.f].push(e); maybeFlip(st, m.c); return true;
    }
    case 'tt': {
      const run = st.tableau[m.c].splice(m.i);
      st.tableau[m.d].push(...run); maybeFlip(st, m.c); return true;
    }
    case 'ft': {
      const e = st.foundations[m.f].pop(); st.tableau[m.c].push(e); return true;
    }
    default: return false;
  }
}
function maybeFlip(st, col) {
  const p = st.tableau[col];
  if (p.length && !p[p.length - 1].u) p[p.length - 1].u = 1;
}

// ---------- autoplay policy (attract mode demo, auto button, seed search) ----------
export function chooseAutoMove(st, rnd) {
  const moves = legalMoves(st);
  if (!moves.length) return null;
  let best = null, bestScore = -Infinity;
  for (const m of moves) {
    let s = 0;
    if (m.t === 'tf' || m.t === 'wf') s = 100 + rankOf(st.tableau[m.c] ? st.tableau[m.c][st.tableau[m.c].length - 1].c : st.waste[st.waste.length - 1].c);
    else if (m.t === 'tt') {
      const pile = st.tableau[m.c];
      const reveals = m.i > 0 && !pile[m.i - 1].u;
      const empties = m.i === 0;
      const head = pile[m.i].c;
      if (reveals) s = 80 + rankOf(head) * 0.1;
      else if (empties && rankOf(head) === 12 && st.tableau[m.d].length === 0) s = -50; // pointless king shuffle
      else if (empties && rankOf(head) === 12) s = 55;
      else if (st.tableau[m.d].length === 0 && m.i > 0) s = 45; // free a column with a king run
      else s = 8; // lateral move, small value
      if (m.i === pile.length - 1 && st.tableau[m.d].length && rankOf(head) === rankOf(st.tableau[m.d][st.tableau[m.d].length - 1].c)) s -= 4;
    } else if (m.t === 'wt') s = 62;
    else if (m.t === 'draw') s = 20;
    else if (m.t === 'recycle') s = 6;
    else if (m.t === 'ft') s = -80;
    s += (rnd ? rnd() : 0.5) * 4;
    if (s > bestScore) { bestScore = s; best = m; }
  }
  return best;
}

export function stateHash(st) {
  let h = 2166136261;
  const push = (n) => { h ^= n; h = Math.imul(h, 16777619); };
  for (const p of st.tableau) { push(p.length); for (const e of p) { push(e.c * 2 + e.u); } }
  for (const p of st.foundations) { push(p.length); for (const e of p) push(e.c); }
  push(st.stock.length); push(st.waste.length);
  for (const e of st.waste) push(e.c);
  return h >>> 0;
}
