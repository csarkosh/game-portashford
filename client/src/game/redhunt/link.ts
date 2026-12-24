/**
 * How a game is asked for by its address, and where a preview link puts the player.
 *
 * - `?run=<n>` picks the world's seed, in every build, as the live page's does: an integer 0 to 4294967295.
 * - `?scene=mill|well|lodge` (development or preview builds only, as Ascent's `?night=`) starts the game already at that site's beat. With no `?run=`
 *   the world is the scene's pinned seed (the live page's: 17 for the mill and the lodge, 1 for the well); with one, any world. The beat is reached
 *   by play, never patched in: the phone lifted and, for a barred site, its tools taken and gates opened, each as a press does it; the walker then
 *   stands 2 to 5 m from the site's record with the room in view. Everything is found in the world itself, so a change to the generator's layouts moves
 *   the scenes with it.
 */
import type { Point } from "../../wood/region.js";
import { actionsFor, doorsOf, type Action, type Progress } from "../../wood/world/progress.js";
import { Run, type RunInput } from "../../wood/world/run.js";
import { cellCentre } from "../../wood/world/geom.js";
import { BODY_R } from "../../wood/world/step.js";
import { blocked, onGround } from "../../wood/world/walk.js";
import type { World } from "../../wood/world/types.js";

export type SceneName = "mill" | "well" | "lodge";
/** A scene made on a world: the run at its beat (a fresh one: the script's own bell and hunt are not kept), where the walker stands, its facing, and the script's steps. */
export type SceneAt = { run: Run; pos: Point; yaw: number; steps: { action: Action; before: Progress }[] };
export type Scene = { seed: number; at: (world: World) => SceneAt };

const MAX_SEED = 4294967295;
const AREA: Record<SceneName, 0 | 1 | 2> = { mill: 0, well: 1, lodge: 2 };
/** The distances the walker may stand from the site's record, furthest first (metres), and the directions tried at each. */
const LOOK_FROM = [5, 4.5, 4, 3.5, 3, 2.5, 2];
const DIRECTIONS = 36;
/** How far past the walker the room's free ground is counted, to prefer the view with the most room in it. */
const ROOM_AHEAD = 10;
const DT = 1 / 30;
const IDLE: RunInput = { forward: 0, strafe: 0, yaw: 0, sprint: false, use: false };

/** `?run=<n>`: a whole number 0 to 4294967295 as the world's seed; null for anything else (empty, text, signed, spaced, fractional, too large). A repeated key reads its first. */
export function parseRun(search: string): number | null {
  const value = new URLSearchParams(search).get("run");
  if (value === null || !/^\d{1,10}$/.test(value)) return null;
  const n = Number(value);
  return n <= MAX_SEED ? n >>> 0 : null;
}

/** One action done as a player does it: stood at its place and held until it lands (`Run.tick` with `use`), then released. */
function perform(run: Run, action: Action): void {
  const body = { x: action.at.x, z: action.at.z };
  const before = run.progress;
  for (let i = 0; i < 60 && run.progress === before; i++) run.tick({ ...IDLE, use: true }, DT, body);
  run.tick(IDLE, DT, body);
  if (run.progress === before) throw new Error("action " + action.kind + " in area " + action.area + " did nothing");
  // What the play would have heard of it is not for the preview.
  run.cues.length = 0;
}

/**
 * Where the walker looks at a site's record from: on ground, 2 to 5 m from it (the furthest the room allows), with a straight walkable line to it,
 * the direction with the most free ground behind the walker so the room is in view, facing the record.
 */
function stand(world: World, progress: Progress, record: Point): { pos: Point; yaw: number } {
  const doors = doorsOf(world, progress);
  for (const d of LOOK_FROM) {
    let best: { pos: Point; room: number } | null = null;
    for (let k = 0; k < DIRECTIONS; k++) {
      const a = (k / DIRECTIONS) * Math.PI * 2;
      const dir = { x: Math.sin(a), z: Math.cos(a) };
      const pos = { x: record.x + dir.x * d, z: record.z + dir.z * d };
      if (!onGround(world, pos, BODY_R) || blocked(world, doors, pos, record)) continue;
      if (!walkable(world, pos, record)) continue;
      // Free ground in the facing direction's opposite is what stands behind the walker; the view is toward the record and beyond it.
      let room = 0;
      for (let m = d; m < d + ROOM_AHEAD; m += 0.5) {
        if (!onGround(world, { x: record.x - dir.x * (m - d), z: record.z - dir.z * (m - d) }, BODY_R)) break;
        room += 0.5;
      }
      if (best === null || room > best.room) best = { pos, room };
    }
    if (best !== null) return { pos: best.pos, yaw: Math.atan2(record.x - best.pos.x, record.z - best.pos.z) };
  }
  throw new Error("no place to look at the record from in world " + world.seed);
}

/** Every half metre of the straight line on ground with the body's width. */
function walkable(world: World, a: Point, b: Point): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5));
  for (let i = 0; i <= n; i++) if (!onGround(world, { x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }, BODY_R)) return false;
  return true;
}

/**
 * A site's beat reached as play reaches it: on a scratch run the phone is lifted and, where the site is barred, its tools are taken and its
 * gates opened, each by the rules' own action done at its place; then the run is made anew from that run's save (its progress and checkpoint),
 * so no bell or hunt the script ticked is kept and nothing was said. Stops on arrival, before the site's own record is read.
 */
function sceneAt(name: SceneName, world: World): SceneAt {
  const area = AREA[name];
  const scratch = new Run({ seed: world.seed }, undefined, world);
  const steps: SceneAt["steps"] = [];
  const next = (want: (a: Action) => boolean): Action | undefined => actionsFor(world, scratch.progress).find(want);
  const step = (a: Action): void => {
    steps.push({ action: a, before: scratch.progress });
    perform(scratch, a);
  };
  const phone = next((a) => a.kind === "phone");
  if (phone === undefined) throw new Error("scene " + name + ": no phone");
  step(phone);
  if (world.areas[area].layout.locked.length > 0) {
    for (let a = next((x) => x.kind === "tool"); a !== undefined; a = next((x) => x.kind === "tool")) step(a);
    for (let a = next((x) => x.kind === "gate" && x.area === area); a !== undefined; a = next((x) => x.kind === "gate" && x.area === area)) step(a);
  }
  const run = new Run(scratch.save, undefined, world);
  const record = actionsFor(world, run.progress).find((a) => a.area === area && a.kind === "record");
  if (record === undefined) throw new Error("scene " + name + ": no record in world " + world.seed);
  const { pos, yaw } = stand(world, run.progress, record.at);
  run.player = { ...pos };
  return { run, pos, yaw, steps };
}

// Review the exterior and the working parts without replaying the approach.
// Use the regular record action so the clue and the next waypoint agree.
export function worksEntry(name:SceneName,world:World):SceneAt {
  const scene=sceneAt(name,world);
  const {run,steps}=scene;
  const a=world.areas[AREA[name]];
  const record=actionsFor(world,run.progress).find(x=>x.area===a.index && x.kind==="record")!;
  steps.push({action:record,before:run.progress});
  perform(run,record);
  const room=cellCentre(a,a.layout.main.at(-1)!);
  let pos=cellCentre(a,a.layout.main.at(-2)!);
  const doors=doorsOf(world,run.progress);
  for(let i=a.layout.main.length-3;i>=0;i--){
    const candidate=cellCentre(a,a.layout.main[i]!);
    if(blocked(world,doors,candidate,room)||!walkable(world,candidate,room))break;
    pos=candidate;
  }
  run.player={...pos};
  return {steps,run,pos,yaw:Math.atan2(room.x-pos.x,room.z-pos.z)};
}

export const SCENES: Record<SceneName, Scene> = {
  mill: { seed: 17, at: (world) => sceneAt("mill", world) },
  well: { seed: 1, at: (world) => sceneAt("well", world) },
  lodge: { seed: 17, at: (world) => sceneAt("lodge", world) },
};

/** `?scene=<name>` where the build honours it (`dev`); null for anything else. */
export function parseScene(search: string, dev: boolean): SceneName | null {
  if (!dev) return null;
  const name = new URLSearchParams(search).get("scene");
  return name !== null && Object.hasOwn(SCENES, name) ? (name as SceneName) : null;
}

/** Whether this build honours `?scene=`: development, or a preview build. */
export const sceneBuild = (): boolean => import.meta.env.DEV || import.meta.env.MODE === "preview";

/** A new game's layout number (its world's seed): the address's `?run=`, else a scene's pinned seed, else a random 32-bit one. */
export function newRun(search = location.search, dev = sceneBuild()): number {
  const asked = parseRun(search);
  if (asked !== null) return asked;
  const scene = parseScene(search, dev);
  return scene === null ? crypto.getRandomValues(new Uint32Array(1))[0]! : SCENES[scene].seed;
}
