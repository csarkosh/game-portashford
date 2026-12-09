/**
 * A body's change of clip, faded: the pose it was in when its clip changed is held in the second of its two clips (`CLIP_FLOATS`) as one row
 * that never moves, mixed over its new clip by a share that falls from 1 to 0 in `FADE_S`. Pure. A body's fade is kept by the body (`Fades`, by
 * the index `peopleParts.ts` keeps each person and walker at), not by the slot it is drawn in, and its hold is written again every frame of the
 * fade, so a body drawn in another slot when the set shown changes, or whose own clip is written again (a new rate, the clock folded back),
 * goes on fading from the same pose.
 */
import { CLIP_FLOATS, blendShare, clipRowPair } from "@csarkosh/engine/game/skinInstances";

/** Seconds a change of clip takes to fade in. */
export const FADE_S = 0.25;

/**
 * The row an instance shows now: of the two rows a mixed body stands between, the nearer; for a clip read as the nearest row, the row read
 * (its offset already carries the half frame). Read before its clip is written again: the second clip's flag says how the first is drawn.
 */
export function heldRow(params: Float32Array, index: number, clock: number): number {
  const { row, next, share } = clipRowPair(params, index, clock);
  const mixed = (params[index * CLIP_FLOATS + 6] as number) < -0.5;
  return mixed && share > 0.5 ? next : row;
}

/** Each body's fade: the clock's run when it began (-1 for none), the row it holds, and whether the body's own clip's rows are mixed. */
export type Fades = { readonly at: Float64Array; readonly row: Float32Array; readonly mixed: Uint8Array };

export function newFades(count: number): Fades {
  return { at: new Float64Array(count).fill(-1), row: new Float32Array(count), mixed: new Uint8Array(count) };
}

/** Whether body `i` is fading in a change of clip. */
export const fading = (f: Fades, i: number): boolean => (f.at[i] as number) >= 0;

/** Remembers whether body `i`'s own clip, just written at instance `k` by `writeClipParams` (which leaves its flag in the second clip), has its rows mixed. */
export function noteMixed(f: Fades, i: number, params: Float32Array, k: number): void {
  f.mixed[i] = (params[k * CLIP_FLOATS + 6] as number) < -0.5 ? 1 : 0;
}

/**
 * Gives body `i`, drawn at instance `k`, a new clip (`write`), and where `fade` is asked fades it in from the row it showed until then, at the
 * clock's run `run`. With no fade asked (the set written afresh re-giving a body what it already played) it is only written.
 */
export function changeClip(f: Fades, i: number, params: Float32Array, k: number, clock: number, run: number, write: () => void, fade: boolean): void {
  const row = heldRow(params, k, clock);
  write();
  noteMixed(f, i, params, k);
  if (!fade) return;
  f.at[i] = run;
  f.row[i] = row;
}

/** Writes the fades going on among the bodies drawn (`[instance, body]`) at the clock's run `run`, ending those that are over. True where any was written. */
export function stepFades(f: Fades, drawn: Iterable<readonly [number, number]>, params: Float32Array, run: number): boolean {
  let wrote = false;
  for (const [k, i] of drawn) {
    if (!fading(f, i)) continue;
    if (!stepFade(params, k, f.row[i] as number, run - (f.at[i] as number), f.mixed[i] === 1)) f.at[i] = -1;
    wrote = true;
  }
  return wrote;
}

/** The held pose's share `elapsed` seconds into a fade: 1 at its start, 0 from `FADE_S` on, falling smoothly between. */
export function fadeShare(elapsed: number): number {
  if (elapsed <= 0) return 1;
  if (elapsed >= FADE_S) return 0;
  const t = elapsed / FADE_S;
  return 1 - t * t * (3 - 2 * t);
}

/**
 * Writes instance `index`'s second clip as the held `row` at the share for `elapsed`, its rows mixed or not as the body's own clip's are
 * (`ownMixed`). True while the fade goes on; at its end the second clip is the first again by nothing, as `writeClipParams` leaves it.
 */
export function stepFade(params: Float32Array, index: number, row: number, elapsed: number, ownMixed: boolean): boolean {
  const at = index * CLIP_FLOATS;
  const share = fadeShare(elapsed);
  if (share <= 0) {
    params[at + 4] = params[at] as number;
    params[at + 5] = params[at + 1] as number;
    params[at + 6] = blendShare(0, ownMixed);
    params[at + 7] = params[at + 3] as number;
    return false;
  }
  params[at + 4] = row;
  params[at + 5] = row;
  params[at + 6] = blendShare(share, ownMixed);
  params[at + 7] = 0;
  return true;
}
