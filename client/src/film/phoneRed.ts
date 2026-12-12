/**
 * The red light a phone held upright sees in a film. The films are recorded 2:1 and drawn to cover the screen (`object-fit: cover`), so a
 * phone held upright (about 9:20) shows only the middle strip of each, under a quarter of its width, and the red windows the film lights by
 * the hour and its scatter all stand to either side of that strip. No window in the strip reads red by itself (those there are far, or
 * seen along their wall), but a red window throws a shaft of light straight out of its wall (`game/town/airWindows.ts`), and a shaft
 * thrown across the strip does. So, without moving the camera, the film lights red by name (`SceneKeep`'s `forced`) the dark windows whose
 * shaft the strip sees most of over the whole of the camera's path, up to `MAX_FORCED`, no two close together. Nothing else of the scene's
 * light changes: the keep's circle is empty and its shares are the film's own.
 */
import { samplePath, type CameraPath } from "@csarkosh/engine/game/film/cameraPath";
import { directorTown } from "../game/coldOpen/coldTown.js";
import { townOpenings } from "../game/town/airWindows.js";
import { ON_STEPS } from "../game/town/hours.js";
import { MAX_FORCED, type ForcedBox, type SceneKeep, type WindowLight } from "../game/town/townMaterial.js";
import { darkGlow, redInScene } from "../game/town/windowNight.js";
import { walkGround } from "../sim/car/start.js";

/** The film's frame, width over height (1280 by 640). */
export const FILM_ASPECT = 2;
/**
 * How far either side of the middle a point may stand and still be on a phone held upright, as a share of the half width the film's
 * frame spans: a screen of 9:20 covered by a 2:1 frame shows 0.225 of it; a little less, to be off its edge.
 */
export const PHONE_STRIP = 0.2;
/** How far up or down the frame a point may stand, as a share of its half height: kept off the edges. */
export const PHONE_HEIGHT = 0.85;
/** How many times over the film's path a shaft is tested, evenly from its start to its end. */
export const PHONE_SAMPLES = 9;
/** How far along its shaft a window's light is looked for, metres out of its wall. */
export const SHAFT_AT: readonly number[] = [2, 4, 6, 9, 12];
/** How far from the eye a shaft may be and still be chosen, metres: past it a shaft is a few pixels. */
export const PHONE_FAR = 90;
/** How near each other two chosen windows may stand, metres. */
export const PHONE_APART = 5;
/** How far into its wall a named window's box reaches, metres: its backing. */
const BOX_DEPTH = 0.6;

/** A window lit red for the phone: its box, its middle, and how much of its shaft the strip sees (the seen samples, each weighed by how near the eye it is). */
export type PhoneWindow = { readonly box: ForcedBox; readonly x: number; readonly y: number; readonly z: number; readonly seen: number };

/** Where a point falls in a view's frame: x and y from -1 to 1 across the frame, and whether it is in front of the eye. */
export function frameAt(
  view: { x: number; y: number; z: number; yaw: number; pitch: number; fov?: number }, fov: number, aspect: number, p: { x: number; y: number; z: number },
): { x: number; y: number; ahead: boolean } {
  const cp = Math.cos(view.pitch);
  const fx = Math.sin(view.yaw) * cp;
  const fy = -Math.sin(view.pitch);
  const fz = Math.cos(view.yaw) * cp;
  const rx = Math.cos(view.yaw);
  const rz = -Math.sin(view.yaw);
  // Up is the forward crossed with the right, in the engine's left-handed frame.
  const ux = fy * rz;
  const uy = fz * rx - fx * rz;
  const uz = -fy * rx;
  const dx = p.x - view.x;
  const dy = p.y - view.y;
  const dz = p.z - view.z;
  const depth = dx * fx + dy * fy + dz * fz;
  const t = Math.tan((view.fov ?? fov) / 2);
  return { x: (dx * rx + dz * rz) / (depth * t * aspect), y: (dx * ux + dy * uy + dz * uz) / (depth * t), ahead: depth > 0.5 };
}

/**
 * The dark windows of `seed`'s town whose shaft a phone held upright sees over the whole of `path`, the most seen first: at every one of
 * `PHONE_SAMPLES` moments some point of the shaft (`SHAFT_AT`) is in the strip (`strip`, `PHONE_HEIGHT`), within `PHONE_FAR` and in sight
 * of the eye. A window the film already draws red is left out.
 */
export function phoneWindows(seed: number, path: CameraPath, windows: WindowLight, fov: number, strip: number = PHONE_STRIP): PhoneWindow[] {
  const first = path.keys[0]?.t ?? 0;
  const last = path.keys[path.keys.length - 1]?.t ?? first;
  const views = Array.from({ length: PHONE_SAMPLES }, (_, i) => samplePath(path, first + ((last - first) * i) / (PHONE_SAMPLES - 1)));
  const town = directorTown(seed, walkGround(seed));
  const share = windows.darkWindows ?? 0;
  const out: PhoneWindow[] = [];
  for (const w of townOpenings(seed)) {
    if (w.dark === true ? darkGlow(w.code, share) > 0 : redInScene(w.code, windows)) continue;
    if (w.dark !== true) continue;
    let seen = 0;
    let always = true;
    for (const v of views) {
      let here = 0;
      for (const d of SHAFT_AT) {
        const p = { x: w.x + w.nx * d, y: w.y, z: w.z + w.nz * d };
        const far = Math.hypot(p.x - v.x, p.y - v.y, p.z - v.z);
        if (far > PHONE_FAR) continue;
        const at = frameAt(v, fov, FILM_ASPECT, p);
        if (!at.ahead || Math.abs(at.x) > strip || Math.abs(at.y) > PHONE_HEIGHT) continue;
        if (town.blocked(v.x, v.y, v.z, p.x, p.y, p.z)) continue;
        here += 1 / far;
      }
      if (here === 0) { always = false; break; }
      seen += here;
    }
    if (!always) continue;
    const tx = -w.nz;
    const tz = w.nx;
    const box: ForcedBox = { ox: w.x, oz: w.z, tx, tz, nx: w.nx, nz: w.nz, s0: -w.wide / 2, s1: w.wide / 2, y0: w.y - w.tall / 2, y1: w.y + w.tall / 2, depth: BOX_DEPTH, room: false };
    out.push({ box, x: w.x, y: w.y, z: w.z, seen });
  }
  return out.sort((a, b) => b.seen - a.seen);
}

/** The most seen of `list`, up to `MAX_FORCED`, no two within `PHONE_APART` of each other. */
export function phoneChosen(list: readonly PhoneWindow[]): PhoneWindow[] {
  const chosen: PhoneWindow[] = [];
  for (const w of list) {
    if (chosen.length >= MAX_FORCED) break;
    if (chosen.some((c) => Math.hypot(c.x - w.x, c.y - w.y, c.z - w.z) < PHONE_APART)) continue;
    chosen.push(w);
  }
  return chosen;
}

/**
 * The film's keep: `phoneChosen` of `phoneWindows` lit red by name, and nothing else changed (no circle, every lit window's on-step kept,
 * the never-lit windows at the film's own share). Null where the strip sees no shaft.
 */
export function phoneKeep(seed: number, path: CameraPath, windows: WindowLight, fov: number): SceneKeep | null {
  const chosen = phoneChosen(phoneWindows(seed, path, windows, fov));
  if (chosen.length === 0) return null;
  const share = windows.darkWindows ?? 0;
  return { x: 0, z: 0, radius: 0, litSteps: windows.litSteps ?? ON_STEPS, darkInside: share, darkOutside: share, forced: chosen.map((w) => w.box) };
}

/** What the phone's windows are chosen by, as the film digests read it: a change refuses frames recorded under the old choice. */
export const PHONE_RED = { strip: PHONE_STRIP, height: PHONE_HEIGHT, samples: PHONE_SAMPLES, shaft: SHAFT_AT, far: PHONE_FAR, apart: PHONE_APART, most: MAX_FORCED };

/**
 * The film's keep for each world seed, made once and kept: the same object each time it is asked for, as the town's part and the air's
 * lights (`redWindowLights`, which finds its lights by the keep's identity) both read it.
 */
export function phoneKeepOf(path: CameraPath, windows: WindowLight, fov: number): (seed: number) => SceneKeep | null {
  const made = new Map<number, SceneKeep | null>();
  return (seed) => {
    if (!made.has(seed)) made.set(seed, phoneKeep(seed, path, windows, fov));
    return made.get(seed) ?? null;
  };
}
