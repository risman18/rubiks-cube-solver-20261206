// Rubik's Cube solver — Kociemba two-phase, written from scratch for
// rubiks-cube-solver-01-run-20261206 (Node 22, stdlib only, no network).
// Deterministic by construction: every search is bounded by a fixed node
// count, never by the wall clock; the program reads no clock, no
// environment variable as a source of variation, and no file outside
// /bot, /input, /output (plus the MAKEFUN_* overrides the harness uses).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';
const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
// Move number: face * 3 + power (0 quarter, 1 half, 2 counter-quarter).

// ---------- basic quarter-turns (cubie model) ----------
// Applying face f once: newCp[to] = cp[BCP[f][to]],
// newCo[to] = (co[BCP[f][to]] + BCO[f][to]) % 3,
// newEp[to] = ep[BEP[f][to]],
// newEo[to] = (eo[BEP[f][to]] + BEO[f][to]) % 2.
// Corners URF UFL ULB UBR DFR DLF DBL DRB (0..7);
// edges UR UF UL UB DR DF DL DB FR FL BL BR (0..11).
const BCP = [
  [3, 0, 1, 2, 4, 5, 6, 7],
  [4, 1, 2, 0, 7, 5, 6, 3],
  [1, 5, 2, 3, 0, 4, 6, 7],
  [0, 1, 2, 3, 5, 6, 7, 4],
  [0, 2, 6, 3, 4, 1, 5, 7],
  [0, 1, 3, 7, 4, 5, 2, 6],
];
const BCO = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 1, 1, 0, 0, 2],
  [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 2, 0, 0, 2, 1, 0],
  [0, 0, 1, 2, 0, 0, 2, 1],
];
const BEP = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11],
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0],
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11],
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11],
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11],
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7],
];
const BEO = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];

// Quarter-turn cycles, derived from BCP/BEP at init: cyc[f] lists the four
// corner (edge) positions a quarter turn of face f rotates, in chain order,
// so a turn is tmp = a[c0]; a[c0] = a[c3]; a[c3] = a[c2]; a[c2] = a[c1];
// a[c1] = tmp. The inverse turn runs the chain the other way.
function chainOf(perm) {
  const moving = [];
  for (let to = 0; to < perm.length; to++) if (perm[to] !== to) moving.push(to);
  // moving has 4 entries; follow perm: p[c0]=c3, p[c3]=c2, p[c2]=c1, p[c1]=c0.
  const c0 = moving[0];
  const c3 = perm[c0];
  const c2 = perm[c3];
  const c1 = perm[c2];
  return [c0, c1, c2, c3];
}
const CYC_C = BCP.map(chainOf);
const CYC_E = BEP.map(chainOf);

// ---------- facelet string (Kociemba order, faces U R F D L B) ----------
const fpos = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET = [
  [fpos('U', 9), fpos('R', 1), fpos('F', 3)],
  [fpos('U', 7), fpos('F', 1), fpos('L', 3)],
  [fpos('U', 1), fpos('L', 1), fpos('B', 3)],
  [fpos('U', 3), fpos('B', 1), fpos('R', 3)],
  [fpos('D', 3), fpos('F', 9), fpos('R', 7)],
  [fpos('D', 1), fpos('L', 9), fpos('F', 7)],
  [fpos('D', 7), fpos('B', 9), fpos('L', 7)],
  [fpos('D', 9), fpos('R', 9), fpos('B', 7)],
];
const EDGE_FACELET = [
  [fpos('U', 6), fpos('R', 2)],
  [fpos('U', 8), fpos('F', 2)],
  [fpos('U', 4), fpos('L', 2)],
  [fpos('U', 2), fpos('B', 2)],
  [fpos('D', 6), fpos('R', 8)],
  [fpos('D', 2), fpos('F', 8)],
  [fpos('D', 4), fpos('L', 8)],
  [fpos('D', 8), fpos('B', 8)],
  [fpos('F', 6), fpos('R', 4)],
  [fpos('F', 4), fpos('L', 6)],
  [fpos('B', 6), fpos('L', 4)],
  [fpos('B', 4), fpos('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function parseFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const cp = new Array(8);
  const co = new Array(8);
  const ep = new Array(12);
  const eo = new Array(12);
  const seenC = new Set();
  const seenE = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const c0 = s[CORNER_FACELET[i][ori]];
    const c1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const c2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === c0 && cc[1] === c1 && cc[2] === c2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j;
    co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    ep[i] = j;
    eo[i] = o;
  }
  return { cp, co, ep, eo };
}

// ---------- coordinates ----------
// twist: co[0..6] as a base-3 number (0..2186); flip: eo[0..10] as bits
// (0..2047); slice: colex index of the sorted positions of the four middle
// edges FR FL BL BR among the 12 edge slots (0..494); cp / ep8 / sp:
// Lehmer codes of the corner permutation (0..40319), the permutation of the
// eight U/D edges in slots 0..7 (0..40319), and the permutation of the four
// middle edges in slots 8..11 (0..23).
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const BINOM = [];
for (let n = 0; n <= 12; n++) {
  BINOM[n] = [];
  for (let k = 0; k <= 4; k++) {
    if (k === 0) BINOM[n][k] = 1;
    else if (k > n) BINOM[n][k] = 0;
    else BINOM[n][k] = BINOM[n - 1][k - 1] + BINOM[n - 1][k];
  }
}

function twistOf(co) {
  let t = 0;
  for (let i = 0; i < 7; i++) t = t * 3 + co[i];
  return t;
}
function twistToCo(t, co) {
  let sum = 0;
  for (let i = 6; i >= 0; i--) {
    co[i] = t % 3;
    sum += co[i];
    t = (t / 3) | 0;
  }
  co[7] = (3 - (sum % 3)) % 3;
}
function flipOf(eo) {
  let x = 0;
  for (let i = 0; i < 11; i++) x = x * 2 + eo[i];
  return x;
}
function flipToEo(x, eo) {
  let sum = 0;
  for (let i = 10; i >= 0; i--) {
    eo[i] = x & 1;
    sum += eo[i];
    x >>= 1;
  }
  eo[11] = sum % 2;
}
function sliceOf(ep) {
  const p = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) p.push(i);
  // Colex index, flipped so the solved cube (middle edges at slots
  // 8..11, colex 494) reads 0.
  return 494 - (BINOM[p[0]][1] + BINOM[p[1]][2] + BINOM[p[2]][3] + BINOM[p[3]][4]);
}
function sliceToEp(s, ep) {
  // Fill ep so edges 8..11 sit at the decoded positions, edges 0..7 in the
  // remaining slots in ascending order (any representative works: only the
  // middle-edge positions matter for the slice coordinate).
  const pos = [];
  let rest = 494 - s;
  for (let k = 4; k >= 1; k--) {
    let p = k - 1;
    while (p + 1 <= 12 && BINOM[p + 1][k] <= rest) p++;
    pos[k - 1] = p;
    rest -= BINOM[p][k];
  }
  const isMid = new Array(12).fill(false);
  for (const p of pos) isMid[p] = true;
  let lo = 0;
  let hi = 8;
  for (let i = 0; i < 12; i++) ep[i] = isMid[i] ? hi++ : lo++;
}
function permToIndex(p, n) {
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++;
    idx = idx * (n - i) + c;
  }
  return idx;
}
function indexToPerm(idx, n, out) {
  let used = 0;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const c = (idx / f) | 0;
    idx -= c * f;
    let v = 0;
    let seen = -1;
    for (;;) {
      if (!(used & (1 << v))) {
        seen++;
        if (seen === c) break;
      }
      v++;
    }
    out[i] = v;
    used |= 1 << v;
  }
}

// ---------- move tables and pruning tables (built once at startup) ----------
let twM; // twistMove[2187*18]
let flM; // flipMove[2048*18]
let slM; // sliceMove[495*18]
let cpM; // phase-2 corner-perm move[40320*10]
let epM; // phase-2 U/D-edge-perm move[40320*10]
let spM; // phase-2 middle-slice-perm move[24*10]
let slFlP; // (slice, flip) prune[495*2048]: exact moves to fix both
let slTwP; // (slice, twist) prune[495*2187]: exact moves to fix both
let spCpP; // (slice-perm, corner-perm) prune[24*40320] (phase 2)
let spEpP; // (slice-perm, U/D-edge-perm) prune[24*40320] (phase 2)

// Phase-2 moves: U U2 U' D D2 D' R2 L2 F2 B2 (move numbers).
const P2 = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const P2_FACE = P2.map((m) => (m / 3) | 0);

function applyCoArr(co, face) {
  const n = new Array(8);
  for (let to = 0; to < 8; to++) n[to] = (co[BCP[face][to]] + BCO[face][to]) % 3;
  return n;
}
function applyEoArr(eo, face) {
  const n = new Array(12);
  for (let to = 0; to < 12; to++) n[to] = (eo[BEP[face][to]] + BEO[face][to]) % 2;
  return n;
}
function applyEpArr(ep, face) {
  const n = new Array(12);
  for (let to = 0; to < 12; to++) n[to] = ep[BEP[face][to]];
  return n;
}
function applyCpArr(cp, face) {
  const n = new Array(8);
  for (let to = 0; to < 8; to++) n[to] = cp[BCP[face][to]];
  return n;
}

function buildTables() {
  // Twist move table.
  twM = new Uint16Array(2187 * 18);
  {
    const co = new Array(8);
    for (let t = 0; t < 2187; t++) {
      twistToCo(t, co);
      for (let face = 0; face < 6; face++) {
        let c = co;
        for (let pw = 0; pw < 3; pw++) {
          c = applyCoArr(c, face);
          twM[t * 18 + face * 3 + pw] = twistOf(c);
        }
      }
    }
  }
  // Flip move table.
  flM = new Uint16Array(2048 * 18);
  {
    const eo = new Array(12);
    for (let x = 0; x < 2048; x++) {
      flipToEo(x, eo);
      for (let face = 0; face < 6; face++) {
        let e = eo;
        for (let pw = 0; pw < 3; pw++) {
          e = applyEoArr(e, face);
          flM[x * 18 + face * 3 + pw] = flipOf(e);
        }
      }
    }
  }
  // Slice move table.
  slM = new Uint16Array(495 * 18);
  {
    const ep = new Array(12);
    for (let s = 0; s < 495; s++) {
      sliceToEp(s, ep);
      for (let face = 0; face < 6; face++) {
        let e = ep;
        for (let pw = 0; pw < 3; pw++) {
          e = applyEpArr(e, face);
          slM[s * 18 + face * 3 + pw] = sliceOf(e);
        }
      }
    }
  }
  // Phase-2 move tables. Generators: U, D quarter turns; R2, L2, F2, B2.
  // gen index 0..5 = U D R L F B; turns: 1 for U/D, 2 for R/L/F/B.
  const GEN_FACE = [0, 3, 1, 4, 2, 5];
  const GEN_TURNS = [1, 1, 2, 2, 2, 2];
  const gCp = new Uint16Array(40320 * 6);
  const gEp = new Uint16Array(40320 * 6);
  {
    const cp = new Array(8);
    const e8 = new Array(8);
    for (let i = 0; i < 40320; i++) {
      indexToPerm(i, 8, cp);
      indexToPerm(i, 8, e8);
      for (let g = 0; g < 6; g++) {
        const face = GEN_FACE[g];
        let c = cp;
        for (let k = 0; k < GEN_TURNS[g]; k++) c = applyCpArr(c, face);
        gCp[i * 6 + g] = permToIndex(c, 8);
        // Edges: apply the whole move to a full 12-slot array. A phase-2
        // move keeps the U/D slots (0..7) and the middle slots (8..11)
        // separate, so the U/D result depends only on e8; the middle slots
        // are fixed to 8..11 here as the representative. (Applying a
        // quarter turn to the 8-slot array alone would be wrong: a quarter
        // turn of R/L/F/B moves edges across the two sets mid-move.)
        let e = e8.concat([8, 9, 10, 11]);
        for (let k = 0; k < GEN_TURNS[g]; k++) e = applyEpArr(e, face);
        gEp[i * 6 + g] = permToIndex(e.slice(0, 8), 8);
      }
    }
  }
  // Expand generators to the 10 phase-2 moves by composition:
  // U=g0, U2=g0∘g0, U'=g0∘g0∘g0, D=g1, D2, D', R2=g2, L2=g3, F2=g4, B2=g5.
  cpM = new Uint16Array(40320 * 10);
  epM = new Uint16Array(40320 * 10);
  const composeInto = (gen, g, col, tab) => {
    for (let i = 0; i < 40320; i++) tab[i * 10 + col] = gen[i * 6 + g];
  };
  const compose2 = (gen, g, col, tab) => {
    for (let i = 0; i < 40320; i++) tab[i * 10 + col] = gen[gen[i * 6 + g] * 6 + g];
  };
  const compose3 = (gen, g, col, tab) => {
    for (let i = 0; i < 40320; i++) {
      const a = gen[i * 6 + g];
      tab[i * 10 + col] = gen[gen[a * 6 + g] * 6 + g];
    }
  };
  for (const [gen, tab] of [[gCp, cpM], [gEp, epM]]) {
    composeInto(gen, 0, 0, tab);
    compose2(gen, 0, 1, tab);
    compose3(gen, 0, 2, tab);
    composeInto(gen, 1, 3, tab);
    compose2(gen, 1, 4, tab);
    compose3(gen, 1, 5, tab);
    composeInto(gen, 2, 6, tab);
    composeInto(gen, 3, 7, tab);
    composeInto(gen, 4, 8, tab);
    composeInto(gen, 5, 9, tab);
  }
  // Middle-slice permutation move table (24 states, direct conversion).
  // Same care as above: apply the whole move to a full 12-slot array.
  spM = new Uint16Array(24 * 10);
  {
    const sp = new Array(4);
    for (let i = 0; i < 24; i++) {
      indexToPerm(i, 4, sp);
      for (let pi = 0; pi < 10; pi++) {
        const m = P2[pi];
        const face = (m / 3) | 0;
        const turns = (m % 3) + 1;
        let e = [0, 1, 2, 3, 4, 5, 6, 7, sp[0] + 8, sp[1] + 8, sp[2] + 8, sp[3] + 8];
        for (let k = 0; k < turns; k++) e = applyEpArr(e, face);
        spM[i * 10 + pi] = permToIndex([e[8] - 8, e[9] - 8, e[10] - 8, e[11] - 8], 4);
      }
    }
  }
  // Combined pruning tables by BFS from solved over coordinate pairs.
  // A pair's distance is the exact minimum to fix both coordinates at
  // once, so it is a far tighter lower bound than the max of the two
  // separate distances (fixing flip and slice together can take more
  // moves than fixing either alone). Any pair left unreached (none is
  // expected: every pair occurs on some valid cube) is set to 30, above
  // every depth the search ever allows, so it can only prune states
  // that cannot be fixed at all.
  const bfsPair = (nA, nB, nMoves, transA, transB) => {
    const size = nA * nB;
    const pr = new Int8Array(size).fill(-1);
    pr[0] = 0;
    const q = new Int32Array(size);
    let head = 0;
    let tail = 0;
    q[tail++] = 0;
    while (head < tail) {
      const s = q[head++];
      const a = (s / nB) | 0;
      const b = s % nB;
      const d = pr[s] + 1;
      for (let m = 0; m < nMoves; m++) {
        const ns = transA[a * nMoves + m] * nB + transB[b * nMoves + m];
        if (pr[ns] < 0) {
          pr[ns] = d;
          q[tail++] = ns;
        }
      }
    }
    for (let i = 0; i < size; i++) if (pr[i] < 0) pr[i] = 30;
    return pr;
  };
  // Index pairs as (first * nSecond + second).
  slFlP = bfsPair(2048, 495, 18, flM, slM);
  slTwP = bfsPair(2187, 495, 18, twM, slM);
  spCpP = bfsPair(40320, 24, 10, cpM, spM);
  spEpP = bfsPair(40320, 24, 10, epM, spM);
}

// ---------- search ----------
// Kociemba two-phase with combined pruning tables and iterative deepening.
// Phase 1 enumerates G1 endpoints at increasing depth d1 (0..12); for each
// endpoint phase 2 is tried at increasing depth d2 from its lower bound, so
// the first solution found for an endpoint is its shortest. The best total
// only ever shrinks, which tightens every later attempt. A fixed node
// budget bounds the whole pass, so the output is a pure function of the
// input: no clock is read anywhere.
const PHASE1_MAX = 12;
const PHASE2_MAX = 18;
const NODE_CAP = 10000000;

let nodes = 0;
let aborted = false;
let bestLen = Infinity;
let bestMoves = null;
let path = new Array(64);
let curCp = new Array(8);
let curEp = new Array(12);
const IN_P2 = new Uint8Array(18);
for (const m of P2) IN_P2[m] = 1;

// Lower bounds: exact pair distances, so each is >= the matching single
// coordinate's distance and far tighter than their max.
const dist1 = (tw, fl, sl) => Math.max(slFlP[fl * 495 + sl], slTwP[tw * 495 + sl]);
const dist2 = (cp, e8, sp) => Math.max(spCpP[cp * 24 + sp], spEpP[e8 * 24 + sp]);

// One forward quarter turn of face on the tracked (cp, ep) state.
function turnState(face, times) {
  const cc = CYC_C[face];
  const ce = CYC_E[face];
  for (let k = 0; k < times; k++) {
    let t = curCp[cc[0]];
    curCp[cc[0]] = curCp[cc[3]];
    curCp[cc[3]] = curCp[cc[2]];
    curCp[cc[2]] = curCp[cc[1]];
    curCp[cc[1]] = t;
    t = curEp[ce[0]];
    curEp[ce[0]] = curEp[ce[3]];
    curEp[ce[3]] = curEp[ce[2]];
    curEp[ce[2]] = curEp[ce[1]];
    curEp[ce[1]] = t;
  }
}

// Phase 2: depth is the absolute depth in the full solution, togo the
// phase-2 moves still allowed. Returns the absolute depth at which the
// cube is solved, or -1.
function phase2(depth, togo, cp, e8, sp, lastFace) {
  if (++nodes > NODE_CAP) {
    aborted = true;
    return -1;
  }
  if (cp === 0 && e8 === 0 && sp === 0) return depth;
  if (togo === 0) return -1;
  if (dist2(cp, e8, sp) > togo) return -1;
  for (let pi = 0; pi < 10; pi++) {
    const face = P2_FACE[pi];
    if (face === lastFace) continue;
    // Opposite faces commute: only one order (U before D, R before L,
    // F before B) is ever tried, so no cube is reached twice this way.
    if (lastFace >= 0 && ((face + 3) % 6) === lastFace && face < lastFace) continue;
    path[depth] = P2[pi];
    const r = phase2(depth + 1, togo - 1, cpM[cp * 10 + pi], epM[e8 * 10 + pi], spM[sp * 10 + pi], face);
    if (r >= 0) return r;
    if (aborted) return -1;
  }
  return -1;
}

function startPhase2(d1) {
  const cp = permToIndex(curCp, 8);
  const e8 = permToIndex(curEp.slice(0, 8), 8);
  const sp = permToIndex([curEp[8] - 8, curEp[9] - 8, curEp[10] - 8, curEp[11] - 8], 4);
  const last = d1 === 0 ? -1 : (path[d1 - 1] / 3) | 0;
  const d2min = dist2(cp, e8, sp);
  for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
    const r = phase2(d1, d2, cp, e8, sp, last);
    if (r >= 0) {
      bestLen = r;
      bestMoves = path.slice(0, r);
      return;
    }
    if (aborted) return;
  }
}

// Phase 1: depth is the phase-1 depth so far, togo the moves left to reach
// exactly the depth the outer loop asked for. G1 is only tested at togo 0:
// shallower depths were covered by earlier outer iterations.
function phase1(depth, togo, tw, fl, sl, lastFace) {
  if (++nodes > NODE_CAP) {
    aborted = true;
    return;
  }
  if (togo === 0) {
    // A G1 state whose last move is itself a phase-2 move is skipped: the
    // same total solution is found one depth earlier, with that move
    // counted as the start of phase 2 instead.
    if (dist1(tw, fl, sl) === 0 && (depth === 0 || !IN_P2[path[depth - 1]])) startPhase2(depth);
    return;
  }
  if (dist1(tw, fl, sl) > togo) return;
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === lastFace) continue;
    if (lastFace >= 0 && ((face + 3) % 6) === lastFace && face < lastFace) continue;
    const p = m % 3;
    turnState(face, p + 1);
    path[depth] = m;
    phase1(depth + 1, togo - 1, twM[tw * 18 + m], flM[fl * 18 + m], slM[sl * 18 + m], face);
    turnState(face, 3 - p);
    if (aborted) return;
  }
}

function solveCube(facelets) {
  const c = parseFacelets(facelets);
  if (!c) return [];
  curCp = c.cp.slice();
  curEp = c.ep.slice();
  const tw = twistOf(c.co);
  const fl = flipOf(c.eo);
  const sl = sliceOf(c.ep);
  nodes = 0;
  aborted = false;
  bestLen = 23; // accept totals up to 22; shorter ones shrink this
  bestMoves = null;
  // Phase-1 depth cannot be under the root's lower bound, so iterations
  // below it are provably fruitless and skipped.
  const d1min = dist1(tw, fl, sl);
  for (let d1 = d1min; d1 <= PHASE1_MAX && d1 < bestLen && !aborted; d1++) {
    phase1(0, d1, tw, fl, sl, -1);
  }
  if (bestMoves) return bestMoves;
  // Safety net (unreachable for a valid cube: phase-1 diameter is 12 and
  // phase-2 diameter is 18): one more pass with a fresh node budget.
  nodes = 0;
  aborted = false;
  bestLen = 31;
  for (let d1 = d1min; d1 <= PHASE1_MAX && d1 < bestLen && !aborted; d1++) {
    phase1(0, d1, tw, fl, sl, -1);
  }
  return bestMoves ?? [];
}

// ---------- main ----------
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
buildTables();
for (const id of readdirSync(I).sort()) {
  let moves = [];
  try {
    const facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
    moves = solveCube(facelets);
  } catch {
    moves = [];
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
