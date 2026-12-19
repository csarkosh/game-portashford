// One shortest-path search over the 3 m grid of the woods: from every start square at once to the first goal square it
// reaches. Plain arithmetic, a binary heap in typed arrays, ties to the lower square index; the scratch arrays are
// stamped per call, so a search never sees another's leftovers.
export const GSTEP = 3,
  GR = 200;
export const GCOUNT = Math.floor((2 * GR) / GSTEP) + 1;
export const NSQ = GCOUNT * GCOUNT;

export const cellOf = (v: number): number => Math.max(0, Math.min(GCOUNT - 1, Math.floor((v + GR) / GSTEP + 0.5)));
export const sqX = (k: number): number => -GR + Math.floor(k / GCOUNT) * GSTEP;
export const sqZ = (k: number): number => -GR + (k - Math.floor(k / GCOUNT) * GCOUNT) * GSTEP;

export type Seed = { k: number; off: number; id: number };
export type Found = { cells: number[]; from: number; to: number; cost: number };

const DIST = new Float64Array(NSQ),
  PAR = new Int32Array(NSQ),
  SRC = new Int32Array(NSQ),
  SEEN = new Int32Array(NSQ),
  GSEEN = new Int32Array(NSQ),
  GOFF = new Float64Array(NSQ),
  GID = new Int32Array(NSQ);
const HK = new Float64Array(NSQ * 9),
  HV = new Int32Array(NSQ * 9);
let hn = 0,
  gen = 0;

export const searches = { count: 0 };

function push(key: number, val: number): void {
  let i = hn++;
  while (i > 0) {
    const p = (i - 1) >> 1;
    const pk = HK[p] as number,
      pv = HV[p] as number;
    if (pk < key || (pk === key && pv < val)) break;
    HK[i] = pk;
    HV[i] = pv;
    i = p;
  }
  HK[i] = key;
  HV[i] = val;
}

// Removes the smallest entry into POPK / POPV.
let POPK = 0,
  POPV = 0;
function pop(): void {
  POPK = HK[0] as number;
  POPV = HV[0] as number;
  hn--;
  if (hn === 0) return;
  const key = HK[hn] as number,
    val = HV[hn] as number;
  let i = 0;
  for (;;) {
    let c = 2 * i + 1;
    if (c >= hn) break;
    if (c + 1 < hn) {
      const ak = HK[c] as number,
        bk = HK[c + 1] as number;
      if (bk < ak || (bk === ak && (HV[c + 1] as number) < (HV[c] as number))) c++;
    }
    const ck = HK[c] as number,
      cv = HV[c] as number;
    if (key < ck || (key === ck && val < cv)) break;
    HK[i] = ck;
    HV[i] = cv;
    i = c;
  }
  HK[i] = key;
  HV[i] = val;
}

const NBI = [1, 0, -1, 0, 1, -1, -1, 1],
  NBJ = [0, 1, 0, -1, 1, 1, -1, -1];
const DIAG = Math.sqrt(2) * GSTEP;

// `open` marks the squares a route may use, `wc` is each square's cost per metre. A start square costs its `off` to
// begin with, a goal square its `off` to end on; `accept` may turn a pair (start id, goal id) down. The cheapest
// accepted way wins; an equal cost goes to the lower square index.
export function search(
  open: Uint8Array,
  wc: Float32Array,
  starts: Seed[],
  goals: Seed[],
  accept: (from: number, to: number) => boolean,
): Found | null {
  searches.count++;
  gen++;
  hn = 0;
  for (const g of goals) {
    if (GSEEN[g.k] === gen && ((GOFF[g.k] as number) < g.off || ((GOFF[g.k] as number) === g.off && (GID[g.k] as number) < g.id))) continue;
    GSEEN[g.k] = gen;
    GOFF[g.k] = g.off;
    GID[g.k] = g.id;
  }
  for (const s of starts) {
    if (!open[s.k]) continue;
    if (SEEN[s.k] === gen && ((DIST[s.k] as number) < s.off || ((DIST[s.k] as number) === s.off && (SRC[s.k] as number) < s.id))) continue;
    SEEN[s.k] = gen;
    DIST[s.k] = s.off;
    PAR[s.k] = -1;
    SRC[s.k] = s.id;
    push(s.off, s.k);
  }
  let best = Infinity,
    bestK = -1;
  while (hn > 0) {
    pop();
    const key = POPK,
      k = POPV;
    if (key !== (DIST[k] as number)) continue;
    if (key >= best) break;
    if (GSEEN[k] === gen) {
      const total = key + (GOFF[k] as number);
      if (total < best && accept(SRC[k] as number, GID[k] as number)) {
        best = total;
        bestK = k;
      }
    }
    const i = Math.floor(k / GCOUNT),
      j = k - i * GCOUNT;
    for (let d = 0; d < 8; d++) {
      const di = NBI[d] as number,
        dj = NBJ[d] as number;
      const ni = i + di,
        nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= GCOUNT || nj >= GCOUNT) continue;
      const m = ni * GCOUNT + nj;
      if (!open[m]) continue;
      if (di !== 0 && dj !== 0 && (!open[(i + di) * GCOUNT + j] || !open[i * GCOUNT + j + dj])) continue;
      const nd = key + (di !== 0 && dj !== 0 ? DIAG : GSTEP) * (((wc[k] as number) + (wc[m] as number)) / 2);
      if (SEEN[m] === gen && (DIST[m] as number) <= nd) continue;
      SEEN[m] = gen;
      DIST[m] = nd;
      PAR[m] = k;
      SRC[m] = SRC[k] as number;
      push(nd, m);
    }
  }
  if (bestK < 0) return null;
  const cells: number[] = [];
  for (let k = bestK; k >= 0; k = PAR[k] as number) cells.push(k);
  cells.reverse();
  return { cells, from: SRC[bestK] as number, to: GID[bestK] as number, cost: best };
}
