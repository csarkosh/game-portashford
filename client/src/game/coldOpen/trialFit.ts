import { DECKS, REACH, type Crossing, type Trial } from "./passage.js";
import type { Ground } from "./searchGround.js";
import { standsClear } from "./home.js";

const EDGE_AT = 4.8;
type Stands = (seed: number, x: number, z: number) => boolean;

// The side of the street whose edge strip a tower can stand on along the band's whole run: the side away from the row's window first. 0 if neither.
export function towerSide(seed: number, row: Crossing, stands: Stands = standsClear): -1 | 0 | 1 {
  const at = (row.window.x - row.x) * row.dz - (row.window.z - row.z) * row.dx;
  const away: -1 | 1 = at > 0 ? -1 : 1;
  for (const side of [away, away === 1 ? -1 : 1] as const) {
    let clear = true;
    for (let slide = -23; slide <= 5 && clear; slide += 2) {
      const across = side * EDGE_AT;
      clear = stands(seed, row.x + across * row.dz + slide * row.dx, row.z - across * row.dx + slide * row.dz);
    }
    if (clear) return side;
  }
  return 0;
}

// Street a player has to see a long band's whole run coming, past its reach: the row before it goes dark 6 m after its point and the next goes live.
const MARGIN = 8;
const long = (kind?: Trial) => kind === "wave" || kind === "tower";
const needs = (kind?: Trial) => (REACH[kind as Trial] ?? 0) + MARGIN;

// The clear street behind each row's point: to the previous row's point and to the far end of a search ground, on the same leg. The leg's start counts as clear.
export function gapBehind(rows: readonly Crossing[], grounds: readonly Ground[] = []): number[] {
  return rows.map(r => {
    let back = -Infinity;
    for (const o of rows) if (o !== r && o.leg === r.leg && o.path < r.path && o.path > back) back = o.path;
    for (const g of grounds) if (g.leg === r.leg && g.to <= r.path && g.to > back) back = g.to;
    return back === -Infinity ? Infinity : r.path - back;
  });
}

// Every other row is returned as it is, and so are the rows' places. A wave or a tower with too little clear street behind it trades kinds with the nearest row on its leg
// that has the room and holds a short-reach kind (the earlier row on a tie); with none, it takes the leg's first known short-reach kind. A tower with no clear side to stand on then becomes a search.
export function fitted(seed: number, rows: Crossing[], stands: Stands = standsClear, grounds: readonly Ground[] = []): Crossing[] {
  const gaps = gapBehind(rows, grounds), kinds = rows.map(r => r.kind);
  rows.forEach((row, i) => {
    const kind = kinds[i];
    if (!long(kind) || gaps[i]! >= needs(kind)) return;
    let best = -1;
    rows.forEach((o, j) => {
      const k = kinds[j];
      if (j === i || o.leg !== row.leg || !k || k === "watch" || long(k) || gaps[j]! < needs(kind)) return;
      if (kind === "tower" && !towerSide(seed, o, stands)) return;
      if (best < 0 || Math.abs(o.path - row.path) < Math.abs(rows[best]!.path - row.path)) best = j;
    });
    if (best >= 0) [kinds[i], kinds[best]] = [kinds[best], kinds[i]];
    else kinds[i] = [...(DECKS[row.leg]?.known ?? []), ...(DECKS[row.leg]?.fresh ?? [])].find(k => !long(k)) ?? "search";
  });
  const placed = rows.map((r, i) => kinds[i] === r.kind ? r : { ...r, kind: kinds[i] });
  return placed.map(r => r.kind === "tower" && !towerSide(seed, r, stands) ? { ...r, kind: "search" } : r);
}
