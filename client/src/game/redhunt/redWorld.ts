/**
 * The Red Hunt's walking rule on the shell: the shell's walker walks the generated world on flat ground at the episode's own speeds
 * (`wood/world/step.ts`), held by the world's `constrain` (walls, shut gates, trunks, poles, the edge of the ground). The engine's own speeds,
 * jump, water, lakes and the town's `constrain` take no part. The episode's `World` and its doors reach the rule only through `redLink`, which
 * the scene sets; until it does, a walker stays where it is.
 */
import { crowdStep, type Shadow } from "../../wood/world/pursuit.js";
import { PLAYER_HALF, TICK_DT } from "@csarkosh/engine/sim/constants";
import type { Forest } from "@csarkosh/engine/sim/forest";
import type { MoveButton } from "@csarkosh/engine/sim/core";
import type { Rules } from "@csarkosh/engine/sim/tick";
import { WALK } from "../../net.js";
import { WALK_RULES, createWalkWorld, type WalkWorld, type Walker } from "../../sim.js";
import type { Point } from "../../wood/region.js";
import { BODY_R } from "../../wood/world/step.js";
import { type Doors } from "../../wood/world/walk.js";
import type { World } from "../../wood/world/types.js";

/** The engine's `MoveButton.Sprint`, written out: a `const enum` is erased where files are transformed one by one (the tools suite), and the type holds the value to the engine's. */
const SPRINT: MoveButton.Sprint = 8;

/** The flat ground's height: a walker's feet stand here, so its centre is `PLAYER_HALF.y` above it. */
export const GROUND_Y = 0;

/** What the rule reads of the hunt: its world, its doors as the run has them now, where the walker starts and which way it faces. */
/** `hand` is the shadow whose hand holds the walker, and for how many seconds it has, or null. */
export type RedLink = { world: World; doors: () => Doors; start: Point; yaw: number; crowd?: () => readonly Shadow[]; hand?: () => { at: Point; exposure: number } | null; /** What stands in the churchyard, which only the walker meets (`yard.ts`): circles a body is pushed out of. */ solids?: readonly { x: number; z: number; r: number }[] };

/** Set by the scene; null before it has. */
export const redLink: { current: RedLink | null } = { current: null };

/** One tick of walking: the shell's command as the hunt's step, held by the world. Pure. */
export function redMove(world: World, doors: Doors, pos: Point, cmd: { moveX: number; moveZ: number; yaw: number; buttons: number }, hand?: { at: Point; exposure: number } | null, crowd: readonly Shadow[] = []): Point {
  const sprint = (cmd.buttons & SPRINT) !== 0;
  // A hand that holds drags the body toward its shadow before the body's own step (`Run.move` does the same).
  return crowdStep(world,doors,pos,{ forward: cmd.moveZ, strafe: cmd.moveX, yaw: cmd.yaw, sprint }, TICK_DT, hand, crowd);
}

/** A body at `p` pushed out of each circle it stands in (the churchyard's stones: few, and far from any wall). */
export function pushedOut(p: Point, solids: readonly { x: number; z: number; r: number }[] | undefined): Point {
  if (solids === undefined) return p;
  let { x, z } = p;
  for (const s of solids) {
    const dx = x - s.x, dz = z - s.z, reach = s.r + BODY_R;
    if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d >= reach) continue;
    if (d < 1e-6) x = s.x + reach;
    else { x = s.x + (dx / d) * reach; z = s.z + (dz / d) * reach; }
  }
  return x === p.x && z === p.z ? p : { x, z };
}

/** The walk's world with no car in it, as the cold open's (`createColdWorld`). */
export function createRedWorld(forest: Forest, authoritative: boolean): WalkWorld {
  const world = createWalkWorld(forest, authoritative);
  world.state.cars = [];
  return world;
}

export const RED_RULES: Rules<WalkWorld, Walker> = {
  ...WALK_RULES,
  spawn: () => {
    const link = redLink.current;
    if (link === null) return { pos: { x: 0, y: GROUND_Y + PLAYER_HALF.y, z: 0 }, yaw: 0 };
    return { pos: { x: link.start.x, y: GROUND_Y + PLAYER_HALF.y, z: link.start.z }, yaw: link.yaw };
  },
  held: () => false,
  move: (_world, p, cmd) => {
    const link = redLink.current;
    if (link === null) return true;
    const from = { x: p.pos.x, z: p.pos.z };
    const to = pushedOut(redMove(link.world, link.doors(), from, cmd, link.hand?.(), link.crowd?.()), link.solids);
    p.pos = { x: to.x, y: GROUND_Y + PLAYER_HALF.y, z: to.z };
    p.vel = { x: (to.x - from.x) / TICK_DT, y: 0, z: (to.z - from.z) / TICK_DT };
    p.grounded = true;
    return true;
  },
};

/** The walk's wire with the hunt's rules, and no press acted on. */
export const RED_WALK: typeof WALK = { ...WALK, rules: RED_RULES, pressed: () => null };
