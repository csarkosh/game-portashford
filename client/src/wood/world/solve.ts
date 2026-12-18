import type { Point } from "../region.js";
import { actionsFor, apply, doorsOf, mended, newProgress, type Action } from "./progress.js";
import { dist } from "./rand.js";
import type { World } from "./types.js";
import { route } from "./walk.js";

// The most steps a solve takes before it gives up.
const LIMIT = 400;

function length(from: Point, way: Point[]): number {
  let total = 0,
    at = from;
  for (const p of way) {
    total += dist(at, p);
    at = p;
  }
  return total;
}

// Play the world as a player would: lift the phone, then mend the areas in the given order, always doing the
// nearest thing that can be reached and is allowed. Ends at the phone's answer, or says what it could not reach.
export function solve(
  world: World,
  order: readonly number[],
):
  | { ok: true; walked: number; steps: Action[] }
  | { ok: false; stuck: string } {
  let pr = newProgress();
  let pos: Point = world.start;
  let walked = 0;
  const steps: Action[] = [];
  let trying = "the phone";
  for (let n = 0; n < LIMIT; n++) {
    const m = mended(world, pr);
    const useful = (a: Action): boolean => {
      if (a.kind === "phone" && a.part === 1) return false;
      const c = apply(world, pr, a).cue;
      return c !== "none" && c !== "wrong";
    };
    const all = actionsFor(world, pr).filter(useful);
    let wanted: Action[];
    if (!pr.read) {
      wanted = all.filter((a) => a.kind === "phone");
      trying = "the phone under the bell";
    } else if (m === 7) {
      wanted = all.filter((a) => a.kind === "phone");
      trying = "the phone's answer";
    } else {
      const next = order.find((i) => ((m >> i) & 1) === 0);
      const area = next === undefined ? undefined : world.areas[next];
      if (next === undefined || !area)
        return { ok: false, stuck: "the order leaves an area unmended" };
      if (area.barred && pr.tools !== 3) {
        wanted = all.filter((a) => a.kind === "tool");
        const missing = (pr.tools & 1) === 0 ? 0 : 1;
        trying = "the tool for gate " + missing + " of area " + next;
      } else {
        wanted = all.filter((a) => a.area === next && a.kind !== "tool");
        trying = "something to do in area " + next + (area.barred ? " past its gate" : "");
      }
    }
    const doors = doorsOf(world, pr);
    let pick: Action | null = null,
      pickLen = Infinity;
    for (const a of wanted) {
      const way = route(world, doors, pos, a.at);
      if (way.length === 0) continue;
      const len = length(pos, way);
      if (len < pickLen) {
        pick = a;
        pickLen = len;
      }
    }
    if (!pick) return { ok: false, stuck: "cannot reach " + trying + ": a gate or a wall is in the way" };
    walked += pickLen;
    pos = pick.at;
    steps.push(pick);
    const change = apply(world, pr, pick);
    if (change.cue === "answer") return { ok: true, walked, steps };
    pr = change.progress;
  }
  return { ok: false, stuck: "gave up after " + LIMIT + " steps while trying to reach " + trying };
}
