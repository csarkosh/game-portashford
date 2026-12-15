// The second staff member's day: a sequence of blocks of 20 to 60 s (stock a shelf face, sweep at the door, wipe at the till) that is a pure function of the shop and a hash, cycling every game day, and when the line
// is long enough that they go back to the till. The keeper (the design's own person) is not in this: they never leave the till.
import { HOUR_S } from "../../dayClock.js";
import { hashN } from "../groundNoise.js";
import type { Job } from "./roomClips.js";
import type { NavNode } from "./roomNav.js";
import type { Shop } from "./visits.js";

export type Block = { kind: "shelf" | "sweep" | "wipe"; node: string; length: number; job: Job };

const DAY_S = 24 * HOUR_S;

/** The line at which the second staff member goes to the till, and stays until it is down to one. */
export const RETURN_AT = 3;
export const RELEASE_AT = 1;

const kindOf = (name: string): Block["kind"] => (name === "staffpost:door" ? "sweep" : name === "staffpost:till" ? "wipe" : "shelf");

/** A day of blocks, a little more than a day long, none at the node of the one before it (nor the last at the first's, so the day's seam is clean). None for a room that has no second staff member. */
export function roundsOf(shop: Shop, posts: readonly NavNode[], hash: number): Block[] {
  if (!shop.staff2 || posts.length < 2) return [];
  const blocks: Block[] = [];
  let total = 0;
  let k = 0;
  while (total < DAY_S) {
    const prev = blocks[blocks.length - 1];
    let pick = Math.min(posts.length - 1, Math.floor(hashN(hash, k, 1, 41) * posts.length));
    // The nodes left to pick from are those that are not the one before (and, for the day's last block, not the first block's).
    for (let tries = 0; tries < posts.length; tries++) {
      const name = (posts[pick] as NavNode).name;
      const first = blocks[0];
      if ((prev === undefined || prev.node !== name) && !(total + 60 >= DAY_S && first !== undefined && first.node === name)) break;
      pick = (pick + 1) % posts.length;
    }
    const post = posts[pick] as NavNode;
    const length = Math.round(20 + 40 * hashN(hash, k, 2, 41));
    blocks.push({ kind: kindOf(post.name), node: post.name, length, job: "round" });
    total += length;
    k++;
  }
  return blocks;
}

/** The block in force at a time (s since midnight, cycling) and the seconds into it. */
export function staffNext(blocks: readonly Block[], t: number): { block: Block; into: number } {
  let at = t - Math.floor(t / DAY_S) * DAY_S;
  for (const b of blocks) {
    if (at < b.length) return { block: b, into: at };
    at -= b.length;
  }
  const last = blocks[blocks.length - 1] as Block;
  return { block: last, into: last.length };
}

/** Whether the line is long enough that the staff member leaves the rounds for the till. */
export const staffMustReturn = (lineLength: number): boolean => lineLength >= RETURN_AT;
