// Klondike (draw-one) rules engine. Pure logic: no DOM, no rendering.
// Card id = suit * 13 + rank, suit order ♠ ♥ ♣ ♦ (odd suits are red), rank 0 = Ace … 12 = King.

export const SUIT_SYMBOLS = ['♠', '♥', '♣', '♦'];
export const SUIT_NAMES = ['spades', 'hearts', 'clubs', 'diamonds'];
export const RANK_LABELS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const RANK_NAMES = ['Ace', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King'];

export const STOCK = 0, WASTE = 1, FOUNDATION = 2, TABLEAU = 6, PILE_COUNT = 13;
export const isFoundation = (p) => p >= FOUNDATION && p < TABLEAU;
export const isTableau = (p) => p >= TABLEAU && p < PILE_COUNT;

export const suitOf = (card) => (card / 13) | 0;
export const rankOf = (card) => card % 13;
export const isRed = (card) => (suitOf(card) & 1) === 1;
export const cardLabel = (card) => RANK_LABELS[rankOf(card)] + SUIT_SYMBOLS[suitOf(card)];
export const cardName = (card) => `${RANK_NAMES[rankOf(card)]} of ${SUIT_NAMES[suitOf(card)]}`;
export function pileName(p) {
  if (p === STOCK) return 'stock';
  if (p === WASTE) return 'waste';
  if (isFoundation(p)) return `${SUIT_NAMES[p - FOUNDATION]} foundation`;
  return `column ${p - TABLEAU + 1}`;
}

// ---- seeded shuffle -------------------------------------------------------------------------
export function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) return Math.abs(Math.trunc(seed));
  const s = String(seed ?? '').trim();
  if (/^\d{1,15}$/.test(s)) return Number(s);
  return s.length ? s : 1;
}
export function seedToUint32(seed) {
  const s = String(normalizeSeed(seed));
  let h = 2166136261 >>> 0; // FNV-1a over the text form, so 42 and "42" deal identically
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  // final avalanche
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16;
  return h >>> 0;
}
export function mulberry32(a) {
  a >>>= 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffledDeck(seed) {
  const rng = mulberry32(seedToUint32(seed));
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = deck[i]; deck[i] = deck[j]; deck[j] = t;
  }
  return deck;
}

// ---- game -----------------------------------------------------------------------------------
export class Klondike {
  constructor(seed = 1) {
    this.version = 0;
    this.newGame(seed);
  }

  newGame(seed) {
    this.seed = normalizeSeed(seed);
    const deck = shuffledDeck(this.seed);
    this.piles = Array.from({ length: PILE_COUNT }, () => []);
    this.down = [0, 0, 0, 0, 0, 0, 0]; // face-down cards at the bottom of each tableau column
    this.dealOrder = [];
    for (let row = 0; row < 7; row++) {
      for (let col = row; col < 7; col++) {
        const card = deck.pop();
        this.piles[TABLEAU + col].push(card);
        this.dealOrder.push({ card, col, row, faceUp: col === row });
      }
    }
    for (let col = 0; col < 7; col++) this.down[col] = col;
    this.piles[STOCK] = deck; // 24 cards, top of stock = end of array
    this.moves = 0;
    this.recycles = 0;
    this.history = [];
    this.version++;
    return this;
  }

  // -- queries --
  top(p) { const a = this.piles[p]; return a.length ? a[a.length - 1] : -1; }
  foundationCounts() { return [2, 3, 4, 5].map((p) => this.piles[p].length); }
  foundationTotal() { return this.piles[2].length + this.piles[3].length + this.piles[4].length + this.piles[5].length; }
  isWon() { return this.foundationTotal() === 52; }
  allRevealed() { return this.down.every((d) => d === 0); }
  canUndo() { return this.history.length > 0; }
  isFaceUp(p, index) {
    if (p === STOCK) return false;
    if (isTableau(p)) return index >= this.down[p - TABLEAU];
    return true;
  }
  faceUpCount() {
    let n = this.piles[WASTE].length + this.foundationTotal();
    for (let c = 0; c < 7; c++) n += this.piles[TABLEAU + c].length - this.down[c];
    return n;
  }
  locate(card) {
    for (let p = 0; p < PILE_COUNT; p++) {
      const i = this.piles[p].indexOf(card);
      if (i >= 0) return { pile: p, index: i, faceUp: this.isFaceUp(p, i) };
    }
    return null;
  }
  canDraw() { return this.piles[STOCK].length > 0 || this.piles[WASTE].length > 0; }

  /** Returns '' when the move is legal, otherwise a short human-readable reason. */
  whyNot(from, to, count = 1) {
    const src = this.piles[from], dst = this.piles[to];
    if (!src || !dst || from === to) return 'That is not a move.';
    if (from === STOCK) return 'Cards leave the stock one at a time onto the waste.';
    if (to === STOCK || to === WASTE) return 'Cards cannot be placed on the stock or the waste.';
    if (count < 1 || count > src.length) return 'There is no card to move.';
    if (!isTableau(from) && count !== 1) return 'Only the top card can be moved from there.';
    const lead = src[src.length - count];
    if (isTableau(from) && src.length - count < this.down[from - TABLEAU]) return 'Face-down cards cannot be moved.';
    if (isFoundation(to)) {
      if (count !== 1) return 'Foundations take one card at a time.';
      const suit = to - FOUNDATION;
      if (suitOf(lead) !== suit) return `The ${cardLabel(lead)} belongs on the ${SUIT_NAMES[suitOf(lead)]} foundation.`;
      if (rankOf(lead) !== dst.length) {
        return dst.length === 0
          ? `Foundations start with an Ace, so the ${cardLabel(lead)} must wait.`
          : `The ${SUIT_NAMES[suit]} foundation needs the ${RANK_LABELS[dst.length]}${SUIT_SYMBOLS[suit]} next, not the ${cardLabel(lead)}.`;
      }
      return '';
    }
    // tableau target
    if (dst.length === 0) {
      return rankOf(lead) === 12 ? '' : `Only a King can start an empty column, not the ${cardLabel(lead)}.`;
    }
    const onto = dst[dst.length - 1];
    if (isRed(onto) === isRed(lead)) return `Colours must alternate: the ${cardLabel(lead)} cannot go on the ${cardLabel(onto)}.`;
    if (rankOf(onto) !== rankOf(lead) + 1) return `Columns build downwards: the ${cardLabel(lead)} cannot go on the ${cardLabel(onto)}.`;
    return '';
  }
  canMove(from, to, count = 1) { return this.whyNot(from, to, count) === ''; }

  // -- actions --
  draw() {
    const stock = this.piles[STOCK], waste = this.piles[WASTE];
    if (stock.length) {
      const card = stock.pop();
      waste.push(card);
      return this._record({ type: 'draw', card, from: STOCK, to: WASTE, count: 1, flipped: -1 });
    }
    if (waste.length) {
      const n = waste.length;
      while (waste.length) stock.push(waste.pop());
      this.recycles++;
      return this._record({ type: 'recycle', from: WASTE, to: STOCK, count: n, flipped: -1 });
    }
    return null;
  }

  move(from, to, count = 1) {
    if (this.whyNot(from, to, count) !== '') return null;
    const src = this.piles[from], dst = this.piles[to];
    const cards = src.splice(src.length - count, count);
    for (const c of cards) dst.push(c);
    let flipped = -1;
    if (isTableau(from)) {
      const col = from - TABLEAU;
      if (src.length > 0 && this.down[col] >= src.length) { this.down[col] = src.length - 1; flipped = src[src.length - 1]; }
    }
    return this._record({ type: 'move', from, to, count, cards, flipped });
  }

  /** Sends a card to the foundation of its suit when that is legal. */
  toFoundation(from) {
    const card = this.top(from);
    if (card < 0 || from === STOCK || isFoundation(from)) return null;
    return this.move(from, FOUNDATION + suitOf(card), 1);
  }

  _record(m) {
    this.history.push(m);
    this.moves++;
    this.version++;
    return m;
  }

  undo() {
    const m = this.history.pop();
    if (!m) return null;
    const P = this.piles;
    if (m.type === 'draw') {
      P[STOCK].push(P[WASTE].pop());
    } else if (m.type === 'recycle') {
      while (P[STOCK].length) P[WASTE].push(P[STOCK].pop());
      this.recycles--;
    } else {
      if (m.flipped >= 0) this.down[m.from - TABLEAU] = P[m.from].length; // turn it face down again
      const cards = P[m.to].splice(P[m.to].length - m.count, m.count);
      for (const c of cards) P[m.from].push(c);
    }
    this.moves--;
    this.version++;
    return m;
  }

  // -- move suggestions (hints, auto-play, attract mode fallback) --
  /** True when sending this card up can never hurt: both opposite-colour cards one rank lower are already up. */
  isSafeForFoundation(card) {
    const r = rankOf(card);
    if (r <= 1) return true;
    const red = isRed(card);
    let min = 13;
    for (let s = 0; s < 4; s++) if (((s & 1) === 1) !== red) min = Math.min(min, this.piles[FOUNDATION + s].length);
    return min >= r;
  }

  /** All sensible moves, best first. Each: {type, from, to, count, score, text}. */
  suggestions() {
    const P = this.piles, out = [];
    const emptyCols = [];
    for (let c = 0; c < 7; c++) if (P[TABLEAU + c].length === 0) emptyCols.push(c);
    // is there a King that would benefit from an empty column?
    const kingWaiting = () => {
      const w = this.top(WASTE);
      if (w >= 0 && rankOf(w) === 12) return true;
      for (let c = 0; c < 7; c++) {
        const col = P[TABLEAU + c], d = this.down[c];
        if (d > 0 && col.length > d && rankOf(col[d]) === 12) return true;
      }
      return false;
    };
    const add = (m) => out.push(m);
    const w = this.top(WASTE);
    // to foundations
    for (const from of [WASTE, 6, 7, 8, 9, 10, 11, 12]) {
      const card = this.top(from);
      if (card < 0) continue;
      const f = FOUNDATION + suitOf(card);
      if (rankOf(card) !== P[f].length) continue;
      let score = from === WASTE ? 84 : 88;
      if (this.isSafeForFoundation(card)) score += 12; else score -= 30;
      if (isTableau(from)) {
        const col = P[from], d = this.down[from - TABLEAU];
        if (col.length - 1 === d && d > 0) score += 14; // reveals a card
      }
      add({ type: 'move', from, to: f, count: 1, score, text: `Send the ${cardLabel(card)} to its foundation` });
    }
    // tableau runs
    for (let c = 0; c < 7; c++) {
      const from = TABLEAU + c, col = P[from], d = this.down[c];
      for (let i = d; i < col.length; i++) {
        const lead = col[i], count = col.length - i;
        const wholeRun = i === d;
        for (let t = 0; t < 7; t++) {
          if (t === c) continue;
          const to = TABLEAU + t, dst = P[to];
          if (dst.length === 0) {
            if (rankOf(lead) !== 12) continue;
            if (!wholeRun || d === 0) continue; // moving a King from one bare column to another is pointless
            if (t !== emptyCols[0]) continue; // empty columns are interchangeable
            add({ type: 'move', from, to, count, score: 66 + d, text: `Move the ${cardLabel(lead)} to the empty column` });
            continue;
          }
          const onto = dst[dst.length - 1];
          if (isRed(onto) === isRed(lead) || rankOf(onto) !== rankOf(lead) + 1) continue;
          let score;
          if (wholeRun && d > 0) score = 70 + d; // turns a card over
          else if (wholeRun) score = kingWaiting() ? 58 : -1; // empties a column
          else {
            // partial run: only worthwhile when it frees a card for the foundations
            const under = col[i - 1];
            score = rankOf(under) === P[FOUNDATION + suitOf(under)].length ? 40 : -1;
          }
          if (score < 0) continue;
          const what = count > 1 ? `the ${cardLabel(lead)} run (${count} cards)` : `the ${cardLabel(lead)}`;
          add({ type: 'move', from, to, count, score, text: `Move ${what} onto the ${cardLabel(onto)}` });
        }
      }
    }
    // waste to tableau
    if (w >= 0) {
      for (let t = 0; t < 7; t++) {
        const to = TABLEAU + t, dst = P[to];
        if (dst.length === 0) {
          if (rankOf(w) === 12 && t === emptyCols[0]) add({ type: 'move', from: WASTE, to, count: 1, score: 56, text: `Place the ${cardLabel(w)} in the empty column` });
          continue;
        }
        const onto = dst[dst.length - 1];
        if (isRed(onto) !== isRed(w) && rankOf(onto) === rankOf(w) + 1) {
          add({ type: 'move', from: WASTE, to, count: 1, score: 60, text: `Play the ${cardLabel(w)} onto the ${cardLabel(onto)}` });
        }
      }
    }
    if (P[STOCK].length) add({ type: 'draw', from: STOCK, to: WASTE, count: 1, score: 20, text: 'Turn a card from the stock' });
    else if (P[WASTE].length > 1 || (P[WASTE].length === 1 && out.length === 0)) add({ type: 'draw', from: STOCK, to: WASTE, count: 1, score: 10, text: 'Recycle the waste back into the stock' });
    out.sort((a, b) => b.score - a.score);
    return out;
  }

  /** Applies a suggestion-like move object. */
  apply(m) {
    if (!m) return null;
    if (m.type === 'draw' || m.type === 'recycle') return this.draw();
    return this.move(m.from, m.to, m.count || 1);
  }

  /** Next step of the automatic finish (every tableau card face up), or null. */
  autoFinishStep() {
    if (this.isWon()) return null;
    for (const from of [6, 7, 8, 9, 10, 11, 12, WASTE]) {
      const card = this.top(from);
      if (card >= 0 && rankOf(card) === this.piles[FOUNDATION + suitOf(card)].length) {
        return { type: 'move', from, to: FOUNDATION + suitOf(card), count: 1 };
      }
    }
    if (this.canDraw()) return { type: 'draw' };
    return null;
  }

  /** Compact text form used by tests and the debug probe. */
  describe() {
    const P = this.piles;
    const col = (c) => P[TABLEAU + c].map((card, i) => (i < this.down[c] ? '[' + cardLabel(card) + ']' : cardLabel(card))).join(' ');
    return [
      `stock ${P[STOCK].length} | waste ${P[WASTE].map(cardLabel).slice(-3).join(' ')} | found ${this.foundationCounts().join(',')}`,
      ...[0, 1, 2, 3, 4, 5, 6].map((c) => `T${c + 1}: ${col(c)}`),
    ].join('\n');
  }
}

// compact move encoding for stored solutions: "d" draw/recycle, otherwise from,to,count as three base-36 chars
export function encodeMoves(list) {
  return list.map((m) => (m.type === 'move' ? m.from.toString(36) + m.to.toString(36) + (m.count || 1).toString(36) : 'd')).join(' ');
}
export function decodeMoves(text) {
  return text.trim().split(/\s+/).filter(Boolean).map((tok) => (tok === 'd'
    ? { type: 'draw' }
    : { type: 'move', from: parseInt(tok[0], 36), to: parseInt(tok[1], 36), count: parseInt(tok[2], 36) }));
}
