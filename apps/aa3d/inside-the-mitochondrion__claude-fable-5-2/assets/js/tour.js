// The guided journey: stops, camera paths, captions and labels.
import * as THREE from 'three';
import { C } from './config.js';
import { ease, clamp, lerp, catmull } from './util.js';

const V3 = THREE.Vector3, X = C.X, E = C.E, M = C.M;
const v = (x, y, z) => new V3(x, y, z);
const hp = '<b class="hp">H⁺</b>', el = '<b class="el">e⁻</b>', atp = '<b class="atp">ATP</b>';

export function buildStages(ctx) {
  const { kinesin, mito } = ctx; const K = () => kinesin.focus; const st = mito.stats;
  const P = (pos, tgt) => () => ({ pos, tgt });
  return [
    { id: 'outside-cell', group: 'Cell', title: 'Outside the cell', loc: ['Extracellular space'], map: [0, 132, 22],
      text: `A living cell about 12 µm across, seen from the fluid outside. Through its membrane you can already make out the nucleus, a web of microtubules and dozens of mitochondria. We are heading for one of them.`,
      cam: P(v(E.x + 2900, E.y + 3300, 21500), v(C.cellC.x, C.cellC.y - 200, C.cellC.z + 300)), dwell: { min: 5 }, labels: ['cell', 'nucleus', 'mitos', 'mtnet'], scale: 5000 },
    { id: 'cell-membrane', group: 'Cell', title: 'Crossing the cell membrane', loc: ['Cell', 'Plasma membrane'], map: [0, 104, 44],
      text: `The cell's skin is a lipid bilayer only ~5 nm thick: two sheets of phospholipids, heads outward and oily tails inward, studded with channel and receptor proteins. Everything here trembles with thermal motion. We slip between the lipids…`,
      cam: P(v(E.x + 64, E.y + 40, E.z + 112), v(E.x - 4, E.y - 4, E.z)), travel: { dur: 7.5 }, dwell: { min: 4.2 }, labels: ['pm', 'pmprot', 'lipid'], scale: 10 },
    { id: 'cytoplasm', group: 'Cytoplasm', title: 'Into the cytoplasm', loc: ['Cell', 'Cytoplasm'], map: [0, 92, 56],
      text: `Inside: a crowded, watery gel of proteins. A microtubule — a hollow protein tube 25 nm wide — runs across the view like a rail, with a motor hauling cargo along it. Behind it looms our destination, a mitochondrion about 1 µm long.`,
      cam: P(v(E.x - 20, E.y - 10, E.z - 235), v(-20, 70, 250)), travel: { dur: 8, via: [{ pos: v(E.x + 22, E.y + 13, E.z + 60), tgt: v(E.x, E.y, E.z - 20) }, { pos: v(E.x + 7, E.y + 4, E.z + 32), tgt: v(E.x, E.y, E.z - 60) }, { pos: v(E.x + 2, E.y + 1, E.z + 17), tgt: v(E.x, E.y, E.z - 100) },
        { pos: v(E.x, E.y, E.z + 6), tgt: v(E.x - 4, E.y - 3, E.z - 140) }, { pos: v(E.x, E.y, E.z - 7), tgt: v(E.x - 10, E.y - 8, E.z - 200) }, { pos: v(E.x, E.y, E.z - 20), tgt: v(E.x - 20, E.y - 14, E.z - 300) }, { pos: v(E.x - 2, E.y - 1, E.z - 48), tgt: v(E.x - 40, E.y - 30, E.z - 500) }] },
      dwell: { min: 5.5 }, labels: ['mt', 'kin', 'mito'], scale: 200 },
    { id: 'kinesin', group: 'Cytoplasm', title: 'Kinesin hauls its cargo', loc: ['Cell', 'Cytoplasm', 'Microtubule'], map: [0, 78, 62], follow: K,
      beats: [
        { t: 0, title: 'Kinesin hauls its cargo', text: `A kinesin-1 motor drags a membrane vesicle along the microtubule. Its two-stranded coiled-coil stalk tethers the cargo, which never stops jiggling under thermal bombardment from the surrounding water.`,
          cam: () => { const k = K(); return { pos: v(k.x - 30, k.y + 30, k.z + 208), tgt: v(k.x - 2, k.y + 19, k.z) }; } },
        { t: 8.5, title: 'Hand over hand, 8 nm per ATP', text: `Two motor heads take turns. ${atp} binds the leading head; its neck linker zips forward and flings the trailing head — jittering with thermal motion — 16 nm ahead to the next β-tubulin. The cargo advances <b>8 nm</b>, one tubulin dimer, and <b>one ATP</b> is split (ATP → ADP + Pᵢ) per step. Real kinesin takes ~100 steps a second; this is slowed ~150×.`,
          cam: () => { const k = K(); return { pos: v(k.x - 12, k.y + 7, k.z + 66), tgt: v(k.x + 4, k.y - 3.5, k.z) }; } },
      ], travel: { dur: 4.5 }, dwell: { min: 22, max: 45, until: (s) => kinesin.steps - s.steps0 >= 9 }, onEnter: (s) => { s.steps0 = kinesin.steps; },
      labels: ['mt', 'lead', 'trail', 'stalk', 'vesicle'], scale: 20 },
    { id: 'outer-membrane', group: 'Mitochondrion', title: 'The mitochondrion', loc: ['Cell', 'Cytoplasm', 'Mitochondrion'], map: [1, 100, 66],
      beats: [
        { t: 0, title: 'The mitochondrion', text: `The cell's power plant, wrapped in two membranes. It supplies most of the ${atp} that motors like kinesin burn — and to see how, we have to get inside.`, cam: P(v(330, 400, 1120), v(-10, 230, 120)) },
        { t: 5.5, title: 'Outer membrane', text: `The outer membrane is leaky by design: barrel-shaped porins (VDAC) let small molecules — pyruvate, ADP, ATP, O₂ — pass freely. We squeeze through one.`, cam: P(v(27, 48, 307), v(0, 32, 250)) },
      ], travel: { dur: 5 }, dwell: { min: 11 }, labels: ['om', 'porin'], scale: 100 },
    { id: 'intermembrane-space', group: 'Mitochondrion', title: 'Intermembrane space', loc: ['Mitochondrion', 'Intermembrane space'], map: [1, 86, 62],
      text: `Between the two membranes lies a gap about 20 nm wide. The wall ahead is the inner membrane, almost impermeable even to protons. The ${hp} drifting around us were pumped out of the matrix — this is where the gradient builds. The slits above and below open into the cristae.`,
      cam: P(v(0, 32, 236), v(-70, 37, 225)), travel: { dur: 7, via: [{ pos: v(6, 35, 276), tgt: v(0, 32, 220) }, { pos: v(1, 32.5, 264), tgt: v(0, 32, 200) }, { pos: v(0, 32, 256), tgt: v(0, 32, 195) }, { pos: v(0, 32, 249), tgt: v(0, 32, 190) }, { pos: v(0, 32, 243), tgt: v(-6, 32.5, 200) }, { pos: v(0, 32, 239), tgt: v(-30, 34, 214) }] },
      dwell: { min: 6.5 }, labels: ['ims', 'im', 'om2'], scale: 10 },
    { id: 'matrix', group: 'Mitochondrion', title: 'Through the inner membrane', loc: ['Mitochondrion', 'Matrix'], map: [1, 72, 62],
      text: `We are in the matrix, the innermost compartment, where the citric-acid cycle loads electrons onto NADH and FADH₂. The inner membrane folds into shelves — cristae — carpeted with respiratory complexes and lollipop-shaped ATP synthases.`,
      cam: P(v(0, 34, 150), v(-45, 6, 10)), travel: { dur: 7.5, via: [{ pos: v(0, 32, 235.5), tgt: v(-12, 32, 180) }, { pos: v(0, 32, 232), tgt: v(-2, 32, 160) }, { pos: v(0, 32, 227), tgt: v(0, 32, 140) }, { pos: v(0, 32, 222), tgt: v(-2, 31, 120) }, { pos: v(0, 32, 216), tgt: v(-6, 28, 100) }, { pos: v(0, 32.5, 206), tgt: v(-14, 22, 70) }] },
      dwell: { min: 7.5 }, labels: ['matrix6', 'crista', 'synthases'], scale: 50 },
    { id: 'cristae', group: 'Mitochondrion', title: 'A crista in cross-section', loc: ['Mitochondrion', 'Crista'], map: [1, 62, 78], sliced: true,
      text: `We slice the mitochondrion open. A crista is a flattened fold of inner membrane: matrix on the outside, and inside a thin lumen continuous with the intermembrane space. Along it sit complexes I–IV of the respiratory chain and, near the curved rim, ATP synthase.`,
      cam: P(v(0, 64, 266), v(0, -3, 0)), travel: { dur: 4.6 }, dwell: { min: 8.5 }, labels: ['c1', 'c2', 'c3', 'c4', 'as', 'lumen', 'matrix', 'imem'], scale: 50 },
    { id: 'complex-I', group: 'Respiratory chain', title: 'Complex I — NADH dehydrogenase', loc: ['Crista', 'Inner membrane', 'Complex I'], map: [2, 22, 50], sliced: true,
      text: `<b class="nadh">NADH</b> docks at the tip of the arm and hands over two electrons ${el}. They hop down a wire of iron–sulfur clusters to ubiquinone (Q) waiting in the membrane. The energy released pumps <b>4 ${hp}</b> from the matrix into the lumen.`,
      cam: P(v(X.c1 + 8, 17, 92), v(X.c1 + 1, 1, 0)), travel: { dur: 3.6 }, dwell: { min: 9, max: 24, until: (s) => st.nadh - s.n0 >= 2 }, onEnter: (s) => { s.n0 = st.nadh; mito.nudge('nadh'); },
      labels: ['c1d', 'q', 'lumen8', 'matrix8'], scale: 10 },
    { id: 'complex-II', group: 'Respiratory chain', title: 'Complex II — succinate dehydrogenase', loc: ['Crista', 'Inner membrane', 'Complex II'], map: [2, 46, 50], sliced: true,
      text: `<b class="fadh">FADH₂</b> — made when succinate is oxidised in the citric-acid cycle — feeds two lower-energy electrons in here. They also reduce Q to QH₂, but Complex II pumps <b>no protons</b>. That is why FADH₂ ends up yielding less ATP than NADH.`,
      cam: P(v(X.c2 + 4, 15, 78), v(X.c2 + 1, 0, 0)), travel: { dur: 2.8 }, dwell: { min: 9, max: 24, until: (s) => st.fadh2 - s.n0 >= 2 }, onEnter: (s) => { s.n0 = st.fadh2; mito.nudge('fadh2'); },
      labels: ['c2d', 'q'], scale: 10 },
    { id: 'complex-III', group: 'Respiratory chain', title: 'Complex III — cytochrome bc₁', loc: ['Crista', 'Inner membrane', 'Complex III'], map: [2, 70, 50], sliced: true,
      text: `QH₂ slides through the membrane and unloads at Complex III. The electrons leave one at a time on cytochrome c, a small carrier skating along the lumen side, while <b>4 ${hp}</b> are released into the lumen (the Q cycle).`,
      cam: P(v(X.c3 - 3, 10, 80), v(X.c3 + 1.5, -1, 0)), travel: { dur: 2.8 }, dwell: { min: 9, max: 24, until: (s) => st.pumped.c3 - s.n0 >= 8 }, onEnter: (s) => { s.n0 = st.pumped.c3; },
      labels: ['c3d', 'cytc', 'q'], scale: 10 },
    { id: 'complex-IV', group: 'Respiratory chain', title: 'Complex IV — cytochrome c oxidase', loc: ['Crista', 'Inner membrane', 'Complex IV'], map: [2, 94, 50], sliced: true,
      text: `Cytochrome c delivers its electrons to Complex IV, which hands them to <b class="o2">O₂</b> — the final acceptor: 4 ${el} + O₂ + 4 H⁺ → 2 H₂O, and <b>2 ${hp}</b> more are pumped per electron pair. This is the only reason you breathe: without oxygen the whole chain backs up.`,
      cam: P(v(X.c4 - 2, 10, 72), v(X.c4 - 3, -3.5, 0)), travel: { dur: 2.8 }, dwell: { min: 9.5, max: 26, until: (s) => st.water - s.n0 >= 2 }, onEnter: (s) => { s.n0 = st.water; },
      labels: ['c4d', 'cytc', 'o2site'], scale: 10 },
    { id: 'proton-gradient', group: 'Respiratory chain', title: 'The proton gradient', loc: ['Crista', 'Intermembrane space'], map: [2, 60, 78], sliced: true,
      text: `Per NADH the chain moves about 10 ${hp} (4 + 4 + 2); per FADH₂ about 6 (0 + 4 + 2). Protons crowd the lumen while the matrix is depleted — a gradient of charge and pH worth 150–200 mV: a battery charged across a membrane just 5 nm thick.`,
      cam: P(v(-4, 14, 226), v(-4, -9, 0)), travel: { dur: 3.4 }, dwell: { min: 9 }, labels: ['c1', 'c2', 'c3', 'c4', 'as', 'lumen12', 'matrix12'], scale: 50 },
    { id: 'atp-synthase', group: 'ATP synthase', title: 'ATP synthase — a rotary turbine', loc: ['Crista', 'Inner membrane', 'ATP synthase'], map: [2, 124, 50], sliced: true,
      beats: [
        { t: 0, title: 'ATP synthase — a rotary turbine', text: `The protons' only way back is through ATP synthase. Each ${hp} enters a half-channel in the stator, binds one subunit of the c-ring and rides it almost a full circle before leaving to the matrix — nudging the rotor one notch. Eight protons make one turn.`,
          cam: P(v(X.as + 13, 20, 112), v(X.as + 0.5, 6.5, 0)) },
        { t: 9.5, title: 'Three ATP per turn', text: `The bent central stalk turns inside the fixed F₁ head and squeezes its three catalytic β-subunits in sequence: open (ADP + Pᵢ bind) → loose → tight (${atp} forms) → release. One full rotation makes <b>3 ATP</b> on the matrix side. Real enzymes spin more than 100 times a second.`,
          cam: P(v(X.as + 10, 24, 84), v(X.as + 0.5, 11, 0)) },
      ], travel: { dur: 3.6 }, dwell: { min: 20, max: 50, until: (s) => st.rotations - s.n0 >= 2.2 }, onEnter: (s) => { s.n0 = st.rotations; },
      labels: ['f1', 'ring', 'stator', 'lumen13', 'matrix13'], scale: 10 },
    { id: 'explore', group: 'Explore', title: 'Your turn — explore', loc: ['Mitochondrion', 'Crista'], map: [1, 62, 78], sliced: true, free: true,
      text: `The tour is over and the scene is yours: drag to orbit, scroll to zoom, jump to any stop below, change the pace. Try <b>removing oxygen</b> — electron flow jams within seconds, pumping stops, the gradient drains through ATP synthase and ATP production ceases, until you restore it.`,
      cam: P(v(75, 120, 400), v(-8, -18, 0)), travel: { dur: 4 }, dwell: { min: 1e9 }, labels: ['c1', 'c2', 'c3', 'c4', 'as', 'lumen', 'matrix', 'imem', 'omem'], scale: 100 },
  ];
}

export function buildLabels(ctx) {
  const { kinesin, mito, world } = ctx; const A = mito.anchors; const K = kinesin; const cc = C.cellC;
  const t = new V3();
  return {
    cell: { text: 'Cell', sub: 'plasma membrane', at: v(cc.x - 3300, cc.y + 4700, cc.z + 1500) },
    nucleus: { text: 'Nucleus', at: v(cc.x - 1900, cc.y - 1500, cc.z + 900), below: true },
    mitos: { text: 'Mitochondrion', sub: 'our destination', at: v(0, 500, 100), dy: 44 },
    mtnet: { text: 'Microtubules', at: v(cc.x + 2600, cc.y - 1500, cc.z + 3900) },
    pm: { text: 'Plasma membrane', sub: 'lipid bilayer ≈ 5 nm', at: v(E.x - 24, E.y + 4, E.z + 3) },
    pmprot: { text: 'Membrane protein', at: v(E.x + 19, E.y - 13, E.z + 10) },
    lipid: { text: 'Phospholipid', at: v(E.x + 3, E.y - 24, E.z + 3.6) },
    mt: { text: 'Microtubule', sub: '25 nm wide', at: () => t.set(K.focus.x + 62, C.MT.y + 12, C.MT.z).clone() },
    kin: { text: 'Kinesin + cargo', at: () => K.vc.clone().add(v(0, 28, 0)) },
    mito: { text: 'Mitochondrion', at: v(0, 330, 200) },
    lead: { text: 'Leading head', at: () => K.heads[K.front].pos.clone().add(v(2.8, -1.2, 2.3)), below: true, dy: 30 },
    trail: { text: 'Trailing head', at: () => K.heads[K.rear].pos.clone().add(v(-2.8, -1.2, 2.3)), below: true, dy: 58 },
    stalk: { text: 'Coiled-coil stalk', at: () => K.J.clone().lerp(K.attach, 0.55).add(v(1, 0, 1)), side: 1 },
    vesicle: { text: 'Vesicle (cargo)', at: () => K.vc.clone().add(v(0, K.RV, 0)) },
    om: { text: 'Outer membrane', at: v(-24, 56, 251) },
    porin: { text: 'Porin (VDAC)', at: v(0, 38.5, 253) },
    ims: { text: 'Intermembrane space', at: v(-46, 44, 233) },
    im: { text: 'Inner membrane', at: v(-52, 28, 214) },
    om2: { text: 'Outer membrane', at: v(-46, 30, 244.5), below: true },
    matrix6: { text: 'Matrix', at: v(-60, 34, 60) },
    crista: { text: 'Crista', sub: 'fold of the inner membrane', at: v(-118, 3, 40) },
    synthases: { text: 'ATP synthases', at: v(84, 24, 48) },
    c1: { text: 'Complex I', at: A.c1, cls: 'k1' }, c2: { text: 'Complex II', at: A.c2, cls: 'k2' }, c3: { text: 'Complex III', at: A.c3, cls: 'k3' }, c4: { text: 'Complex IV', at: A.c4, cls: 'k4' },
    as: { text: 'ATP synthase', at: A.as, cls: 'k5' },
    c1d: { text: 'Complex I', sub: 'NADH dehydrogenase · pumps 4 H⁺', at: A.c1, cls: 'k1' },
    c2d: { text: 'Complex II', sub: 'succinate dehydrogenase · pumps 0 H⁺', at: A.c2, cls: 'k2' },
    c3d: { text: 'Complex III', sub: 'cytochrome bc₁ · 4 H⁺', at: A.c3, cls: 'k3' },
    c4d: { text: 'Complex IV', sub: 'cytochrome c oxidase · pumps 2 H⁺', at: A.c4, cls: 'k4' },
    asd: { text: 'ATP synthase', sub: 'Complex V', at: v(X.as, 24, 0), cls: 'k5' },
    q: { text: 'Ubiquinone (Q)', at: () => A.q.clone().add(v(0, -0.9, 0)), below: true },
    cytc: { text: 'Cytochrome c', at: () => A.cytc.clone().add(v(0, -2, 0)), below: true },
    o2site: { text: 'O₂ binds here', at: v(X.c4 + 2.2, 2.4, 4), side: 1 },
    lumen: { text: 'Intermembrane space', sub: 'crista lumen · H⁺ accumulate', at: v(-58, -18, -1), below: true, cls: 'kh' },
    lumen8: { text: 'Intermembrane space', sub: 'crista lumen', at: v(X.c1 - 14, -17, -1), below: true, cls: 'kh' },
    lumen13: { text: 'Intermembrane space', at: v(X.as - 22, -13, -1), below: true, cls: 'kh' }, matrix13: { text: 'Matrix', at: v(X.as - 26, 14, -4) },
    matrix: { text: 'Matrix', at: v(-128, 30, -20) }, matrix12: { text: 'Matrix', sub: 'few H⁺ · negative side', at: v(55, 15, -6), dy: 30 },
    lumen12: { text: 'Intermembrane space', sub: 'many H⁺ · positive side', at: v(-58, -18, -1), below: true, cls: 'kh' }, matrix8: { text: 'Matrix', at: v(X.c1 - 20, 15, -4) },
    imem: { text: 'Inner membrane', at: v(-150, 0, 0), below: true }, omem: { text: 'Outer membrane', at: v(-250, 150, 0), side: -1 },
    f1: { text: 'F₁ head (α₃β₃)', sub: 'makes ATP', at: v(X.as - 3.6, 20.2, 2.5), dy: 30 },
    ring: { text: 'c-ring rotor', sub: '8 H⁺ per turn', at: v(X.as - 1.5, -4.6, 3.4), below: true, dy: 30 },
    stator: { text: 'Stator + stalk', at: v(X.as + 8.9, 13.5, -1.5), dy: 52 },
  };
}

const _d0 = new V3(), _d1 = new V3(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion();
function logPolar(A, B, e, et, out) {
  const T1 = B.tgt; _d0.subVectors(A.pos, T1); const r0 = Math.max(_d0.length(), 1e-3); _d0.divideScalar(r0);
  _d1.subVectors(B.pos, T1); const r1 = Math.max(_d1.length(), 1e-3); _d1.divideScalar(r1);
  _q.setFromUnitVectors(_d0, _d1); _qi.identity().slerp(_q, e);
  out.pos.copy(_d0).applyQuaternion(_qi).multiplyScalar(Math.exp(lerp(Math.log(r0), Math.log(r1), e))).add(T1);
  out.tgt.lerpVectors(A.tgt, B.tgt, et); return out;
}

export class Tour {
  constructor(ctx) {
    this.ctx = ctx; this.stages = buildStages(ctx); this.labels = buildLabels(ctx);
    this.idx = 0; this.phase = 'dwell'; this.u = 0; this.dwellT = 0; this.playing = true; this.free = false; this.beat = 0; this.blend = null; this.s = {};
    this.pose = { pos: new V3(), tgt: new V3() }; this.from = { pos: new V3(), tgt: new V3() }; this._tmp = { pos: new V3(), tgt: new V3() };
    this.finished = false; this.swayT = 0; this._anchor = new V3(); this._hasAnchor = false;
    const p = this.station(0, 0); this.pose.pos.copy(p.pos); this.pose.tgt.copy(p.tgt); this._enter(0);
  }
  get stage() { return this.stages[this.idx]; }
  // distance to what the camera is framing (drives the scale bar); blended in log space while travelling
  get focusDist() {
    if (this.free) return this.ctx.camera.position.distanceTo(this.ctx.controls.target);
    if (this.phase === 'travel') { const B = this.station(this.idx, 0); const d0 = Math.max(1, this.fromDist || 1), d1 = Math.max(1, B.pos.distanceTo(B.tgt)); return Math.exp(lerp(Math.log(d0), Math.log(d1), ease.io(this.u))); }
    return this.pose.pos.distanceTo(this.pose.tgt);
  }
  station(i, beat = 0) { const s = this.stages[i]; return s.beats ? s.beats[Math.min(beat, s.beats.length - 1)].cam() : s.cam(); }
  caption(i = this.idx, beat = this.beat) { const s = this.stages[i]; if (s.beats) { const b = s.beats[Math.min(beat, s.beats.length - 1)]; return { title: b.title, text: b.text }; } return { title: s.title, text: s.text }; }
  _enter(i) { const s = this.stages[i]; this.s = {}; if (s.onEnter) s.onEnter(this.s); this.ctx.mito.setSliced(!!s.sliced); this.ctx.onStage && this.ctx.onStage(i); }

  // move to stage i; adjacent forward moves fly, anything else cuts through a quick fade
  goto(i, opts = {}) {
    i = clamp(i, 0, this.stages.length - 1); const fly = (i === this.idx + 1 && !this.free) && !opts.cut;
    const start = () => {
      this.idx = i; this.beat = 0; this.blend = null; this.dwellT = 0; this.finished = false; this.free = false;
      this.fromDist = this.focusDist; this.from.pos.copy(this.ctx.camera.position); this.from.tgt.copy(this.pose.tgt);
      if (fly) { this.phase = 'travel'; this.u = 0; this._enter(i); }
      else { const p = this.station(i, 0); this.pose.pos.copy(p.pos); this.pose.tgt.copy(p.tgt); this.phase = 'dwell'; this.ctx.mito.setSliced(!!this.stages[i].sliced, true); this._enter(i); this._apply(); }
    };
    if (fly) start(); else this.ctx.fade(start);
  }
  next() { if (this.idx < this.stages.length - 1) this.goto(this.idx + 1); }
  prev() { if (this.idx > 0) this.goto(this.idx - 1); }
  setPlaying(p) { this.playing = p; if (p && this.free) this.resume(); this.ctx.onPlay && this.ctx.onPlay(); }
  // user grabbed the camera
  release() { if (this.free) return; this.free = true; this.playing = false; this.ctx.controls.target.copy(this.pose.tgt); this.ctx.onPlay && this.ctx.onPlay(); }
  resume() {            // glide back to the current stop
    this.free = false; this.from.pos.copy(this.ctx.camera.position); this.from.tgt.copy(this.ctx.controls.target);
    this.blend = { u: 0, dur: 1.4 }; this.phase = 'dwell';
  }

  update(dt, dtReal) {
    const s = this.stage, cam = this.ctx.camera; const k = this.ctx.kinesin;
    // followers of the kinesin are carried along when it wraps to the start of its track
    if (k.wrapDelta && s.follow) { this.pose.pos.x += k.wrapDelta; this.pose.tgt.x += k.wrapDelta; this.from.pos.x += k.wrapDelta; this.from.tgt.x += k.wrapDelta; cam.position.x += k.wrapDelta; this.ctx.controls.target.x += k.wrapDelta; this._anchor.x += k.wrapDelta; }
    if (this.free) {      // free look: orbit controls own the camera; keep moving anchors centred
      if (s.follow) { const a = s.follow(); if (this._hasAnchor) { _d0.subVectors(a, this._anchor); cam.position.add(_d0); this.ctx.controls.target.add(_d0); } this._anchor.copy(a); this._hasAnchor = true; }
      this.ctx.controls.update(); this.pose.pos.copy(cam.position); this.pose.tgt.copy(this.ctx.controls.target); return;
    }
    this._hasAnchor = false;
    if (this.phase === 'travel') {
      const tr = s.travel || { dur: 3 }; this.u = Math.min(1, this.u + dt / tr.dur); const B = this.station(this.idx, 0);
      if (tr.via) {
        const e = ease.io(this.u); const ps = [this.from.pos, ...tr.via.map(w => w.pos), B.pos], ts = [this.from.tgt, ...tr.via.map(w => w.tgt), B.tgt];
        catmull(ps, e, this.pose.pos); catmull(ts, e, this.pose.tgt);
      } else logPolar(this.from, B, ease.io5(this.u), ease.io(Math.min(1, this.u * 1.5)), this.pose);
      if (this.u >= 1) { this.phase = 'dwell'; this.dwellT = 0; this.beat = 0; this.blend = null; }
    } else {
      if (this.playing) this.dwellT += dt;
      // beats: a stop can have several captions / framings
      if (s.beats) { let b = 0; for (let i = 0; i < s.beats.length; i++) if (this.dwellT >= s.beats[i].t) b = i; if (b !== this.beat) { this.beat = b; this.from.pos.copy(this.pose.pos); this.from.tgt.copy(this.pose.tgt); this.blend = { u: 0, dur: 2.0 }; this.ctx.onStage && this.ctx.onStage(this.idx); } }
      const B = this.station(this.idx, this.beat);
      if (this.blend) { this.blend.u = Math.min(1, this.blend.u + dtReal / this.blend.dur); const e = ease.io5(this.blend.u); logPolar(this.from, B, e, e, this.pose); if (this.blend.u >= 1) this.blend = null; }
      else { this.pose.pos.copy(B.pos); this.pose.tgt.copy(B.tgt); }
      const d = s.dwell || { min: 6 };
      if (this.playing && !s.free && this.dwellT >= d.min && (!d.until || d.until(this.s) || this.dwellT >= (d.max ?? 1e9))) { if (this.idx < this.stages.length - 1) this.goto(this.idx + 1); }
      if (s.free && !this.finished) { this.finished = true; this.playing = false; this.ctx.onPlay && this.ctx.onPlay(); }
    }
    this._apply(dtReal);
  }
  _apply(dtReal = 0) {
    const cam = this.ctx.camera; this.swayT += dtReal;
    cam.position.copy(this.pose.pos);
    if (this.phase === 'dwell' && !this.blend) {     // a little life while parked
      _d0.subVectors(this.pose.pos, this.pose.tgt); const a = Math.sin(this.swayT * 0.35) * 0.022, b = Math.sin(this.swayT * 0.27 + 1) * 0.012;
      _d0.applyAxisAngle(_d1.set(0, 1, 0), a); _d0.y += _d0.length() * b; cam.position.copy(this.pose.tgt).add(_d0);
    }
    cam.lookAt(this.pose.tgt); this.ctx.controls.target.copy(this.pose.tgt);
  }
}
