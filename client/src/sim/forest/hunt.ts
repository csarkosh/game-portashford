import { next, type Rng } from "../town/rng.js";
import type { Descent, Vault } from "./descent.js";
import { CHAMBER } from "./mineMaze.js";

export const HUNT_POSTS = 14;
export const HUNT_EDGE = 19.5;
export type Spot = { s: number; d: number };
export type Hunt = {
  theme: "split" | "flood" | "twin" | "cathedral";
  start: number;
  routes: Spot[][];
  water: Spot[];
  chains: Spot[];
  vent: Spot;
  bridge: Spot;
  rock: Uint8Array;
  links: number[][];
  distance: Uint8Array;
};

// Six bays per bank. The odd columns are listening posts, the even
// columns carry the doglegs. Reserve the actual walking paths before
// placing scenery. Two crosscuts connect the banks through the old track.
export function excavate(
  cols: number,
  work: Descent,
  v: Vault,
  rng: Rng,
  kind: Uint8Array,
  depth: Int16Array,
  grade: (w: Descent, s: number, d: number) => number,
): Hunt {
  const hard = v.style === "teeth";
  const pick = (n: number) => Math.floor(next(rng) * n);
  const theme = (["split", "flood", "twin", "cathedral"] as const)[pick(4)]!;
  const start = work.posts.length;
  const spot = (a: number, k: number): Spot => ({ s: v.s + 3 * v.dir * a, d: v.d + 3 * k });
  const cell = (a: number, k: number) => Math.floor(v.s / 3) + a * v.dir + (Math.floor(v.d / 3) + k) * cols;
  const carve = (a: number, k: number) => {
    const i = cell(a, k);
    if (!kind[i]) {
      kind[i] = CHAMBER;
      depth[i] = depth[cell(a, 0)]! + Math.abs(k);
    }
  };
  const post = (p: Spot) => work.posts.push({ ...p, y: grade(work, p.s, p.d) });
  const solid = (p: Spot, ha: number, hb: number) => {
    const y = grade(work, p.s, p.d);
    work.machines.push({ ...p, ha, hb, ax: 1, ad: 0, y0: y - 2, y1: y + 4 });
  };
  const pillar = (p: Spot, radius: number, height = 0, fall = false) => {
    work.outcrops.push(fall ? { ...p, radius, height, fall } : { ...p, radius, height });
    solid(p, radius * 0.86, radius * 0.86);
  };
  const bin = (p: Spot, ha: number, hb: number, height: number) => {
    work.stacks.push({ ...p, ha, hb, height });
    solid(p, ha, hb);
  };
  const routes: Spot[][] = [],
    water: Spot[] = [],
    chains: Spot[] = [];
  const wet = pick(2),
    crawl = pick(2);
  const low = 1 + pick(2) * 2;
  const ventBay = low === 1 ? 4 : 2;
  for (let bank = 0; bank < 2; bank++) {
    const side = bank ? 1 : -1;
    const route = [spot(-6, 0)];
    routes.push(route);
    let last = 0,
      outward = 0;
    for (let j = 0; j < 6; j++) {
      const a = j * 2 - 5;
      const wide = theme === "cathedral" || (theme === "twin" && (j === 1 || j === 4));
      let row = 1 + pick(3);
      if (theme === "flood" && bank === wet) row = j === 0 || j === 5 ? 1 : 2 + pick(2);
      if (theme === "split" && (j === 1 || j === 4)) row = 3;
      if (wide) row = 2 + pick(2);
      if (bank === crawl && j === low) row = 2;
      if (j === 2 && last === 1) row = 2 + pick(2);
      if (hard && j === 4 && last === row) row = row === 3 ? 1 : 3;
      // Six outward cells and the return add at most 36 m to the 36 m spine.
      row = Math.min(row, last + 6 - outward);
      outward += Math.max(0, row - last);
      const cross = a === -1 || a === 3;
      for (let k = cross || wide ? 0 : Math.min(last, row); k <= Math.max(last, row); k++) carve(a - 1, side * k);
      for (let k = 1; k <= 3; k++) if (wide || k === row || (Math.abs(row - k) === 1 && pick(3) === 0)) carve(a, side * k);
      if (last !== row) route.push(spot(a - 1, side * row));
      const p = spot(a, side * row);
      post(p);
      route.push(p, spot(a + 1, side * row));
      // Place cover on the inside of the turn, leaving the outer
      // centreline and both ends of the turn clear for a player capsule.
      const k = row === 1 ? 2 : row - 1;
      carve(a, side * k);
      const hide = spot(a, side * k);
      if (wide || pick(3) === 0) pillar(hide, 1.05 + next(rng) * 0.22, wide ? 0 : 3.9);
      else bin(hide, 0.85 + next(rng) * 0.29, 0.92, pick(2) ? 2.36 : 1.57);
      last = row;
    }
    for (let k = 1; k <= last; k++) carve(6, side * k);
    route.push(spot(6, 0));
  }
  for (const a of [-2, 2]) post(spot(a, 0));
  // Cross the tracks in the gaps between three rock islands. Keep the
  // haulage indices intact for the approach lamps and progress counter.
  for (const a of [-4, 0, 4]) {
    const p = spot(a, 0);
    if (a === 0 && theme === "split") solid(p, 1.56, 1.56);
    // On the track nothing grew: the roof came down on it, and the rails run in under the heap.
    else if (a === 0 || theme === "cathedral") pillar(p, 1.69, 0, true);
    else if (a < 0 === !!wet) {
      work.stacks.push({ ...p, ha: 1.14, hb: 1.52, height: 1.76, cart: true });
      solid(p, 1.14, 1.52);
    } else {
      // A tall-sided car left standing on the track.
      work.stacks.push({ ...p, ha: 1.08, hb: 1.56, height: 2.55, truck: true });
      solid(p, 1.08, 1.56);
    }
    for (const side of [-1, 1]) {
      if (!kind[cell(a, side)]) continue;
      const lane = side < 0 ? 0 : 6;
      const index = lane + (a + 4) / 2;
      if (Math.min(...[index, index + 1].map((i) => Math.abs(work.posts[start + i]!.d - v.d))) >= 6) pillar(spot(a, side), 1.18);
    }
  }
  const get = (bank: number, j: number): Spot => {
    const { s, d } = work.posts[start + bank * 6 + j]!;
    return { s, d };
  };
  // A fallen header guards one crosscut. It never blocks the two bank
  // routes, and crawling underneath buys a concealed change of sides.
  const cross = low === 1 ? -2 : 2;
  const beam = spot(cross, 0);
  const y = grade(work, beam.s, beam.d);
  const header = { ...beam, ax: 0, ad: 1, ha: 0.87, hb: 2.03, y0: y - 1, y1: y + 2 };
  work.beams.push(header);
  for (const sign of [-1, 1]) solid({ s: beam.s + sign * 1.93, d: beam.d }, 0.11, 0.91);
  // The header is parallel to the tracks. The other crosscut
  // remains fully open. Keep the lamp off the fallen timbers.
  const blocked = start + (cross < 0 ? 12 : 13);
  const anchor = work.posts[blocked]!;
  anchor.d += (crawl ? 1 : -1) * 1.85;
  anchor.y = grade(work, anchor.s, anchor.d);
  const bridge = get(wet, 2);
  water.push(bridge);
  if (theme === "flood" || hard) water.push(get(wet, 4), get(wet, 1));
  chains.push(get(1 - wet, 1 + 2 * pick(2)));
  if (hard) chains.push(get(wet, 3));
  const vent = get(1 - wet, ventBay);
  // The monster stands in the vault, clear of the hoist and hot pipe.
  for (const p of [...chains, vent]) {
    const lamp = work.posts.slice(start).find((q) => q.s === p.s && q.d === p.d)!;
    lamp.s += 1.02;
    lamp.y = grade(work, lamp.s, lamp.d);
  }
  vent.s -= 0.62;
  // Distances along the loops are computed once. Search can step to
  // neighbours or intercept at a junction without knowing either player.
  const links: number[][] = Array.from({ length: HUNT_POSTS }, () => []);
  const connect = (a: number, b: number) => {
    if (a === b || links[a]!.includes(b)) return;
    links[a]!.push(b);
    links[b]!.push(a);
  };
  // A hop now goes halfway to the next lamp. Skip shortcuts whose
  // midpoint falls inside cover. The two banks and the open crosscut
  // give the watcher a route around the fallen header.
  const free = (s: number, d: number) => {
    for (const dx of [-.45, .45]) for (const dz of [-.45, .45])
      if (!kind[Math.floor((s + dx) / 3) + cols * Math.floor((d + dz) / 3)]) return false;
    for (const b of work.machines)
      if (Math.abs(s - b.s) < b.ha + .45 && Math.abs(d - b.d) < b.hb + .45) return false;
    if (Math.abs(s - beam.s) < header.hb + .45 && Math.abs(d - beam.d) < header.ha + .45) return false;
    return true;
  };
  const stop = (s: number, d: number) => {
    for (let i = HUNT_POSTS; i < links.length; i++) {
      const p = work.posts[start + i]!;
      if (s === p.s && d === p.d) return i;
    }
    links.push([]);
    work.posts.push({ s, d, y: grade(work, s, d), intermediate: true });
    return links.length - 1;
  };
  const link = (a: number, b: number) => {
    const p = work.posts[start + a]!, q = work.posts[start + b]!;
    const s = (p.s + q.s) / 2, d = (p.d + q.d) / 2;
    if (free(s, d) && (p.s-q.s)*(p.s-q.s)+(p.d-q.d)*(p.d-q.d)<=81) {
      const mid = stop(s, d);
      connect(a, mid);
      connect(mid, b);
      return;
    }
    // Follow the carved dogleg in three-metre steps where a straight
    // midpoint would be inside a rock, or too far from either end.
    const junction = b >= 12;
    const x = junction ? q.s : v.s + v.dir * 3 * (2*(a%6)-4);
    if (junction && x === beam.s && (p.d-v.d)*(q.d-v.d)<0) return;
    let prev = a;
    const dir = p.d < q.d ? 3 : -3;
    for (let z = p.d; ; z += dir) {
      if (!free(x, z)) return;
      const mid = stop(x, z);
      connect(prev, mid);
      prev = mid;
      if (Math.abs(z-q.d) <= (junction ? 3 : 0)) break;
    }
    connect(prev, b);
  };
  for (const lane of [0, 6]) {
    for (let j = 0; j < 5; j++) link(lane + j, lane + j + 1);
    for (const j of [1, 2, 3, 4]) link(lane + j, j < 3 ? 12 : 13);
  }

  // Close each loop on the clear outer turn, rather than leaping
  // across the entire width of the hall.
  for (const end of [0, 5]) {
    const x = v.s + v.dir * (end ? 18 : -18);
    let prev = end;
    const far = work.posts[start + end + 6]!;
    for (let d = work.posts[start + end]!.d; d <= far.d; d += 3) {
      const mid = stop(x, d);
      connect(prev, mid);
      prev = mid;
    }
    connect(prev, end + 6);
  }
  const n = links.length;
  const distance = new Uint8Array(n * n).fill(100);
  for (let i = 0; i < n; i++) {
    distance[i * n + i] = 0;
    for (const j of links[i]!) distance[i * n + j] = 1;
  }
  for (let k = 0; k < n; k++)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) distance[i * n + j] = Math.min(distance[i * n + j]!, distance[i * n + k]! + distance[k * n + j]!);
  return { theme, start, routes, water, bridge, chains, vent, rock: kind, links, distance };
}
