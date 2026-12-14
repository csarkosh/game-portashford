/**
 * How the people's clips are baked into their models' table (`peopleParts.ts`, `SkinnedModelOptions.clipBake`): the rows for a second of the
 * file's clip, and whether a body stands between two rows or on the nearest. Pure; the models' test counts the table's rows by it.
 *
 * - **What people do standing and sitting, and the arms put up over it** (the shield and the covered ears): 30 rows, mixed. The files hold these
 *   two and a half times too fast, so that is twelve rows to a second of movement; mixed, a body moves as smoothly as it is drawn, and no point
 *   of one is more than 12 mm from where 24 rows had it (a hand, in `sit_table`).
 * - **The dive**: 30 rows, not mixed. The file has a key for each thirtieth of a second, some of them with a leg turned nearly half round from the
 *   one before: a row between two such keys had a foot 0.3 m away for a sixtieth of a second, and mixing two such rows would squeeze the leg.
 * - **The walk and the run**: 30 rows, mixed. They are keyed at 30 a second, so their rows are their keys and a body moves between them as
 *   smoothly as it is drawn, where 60 rows drawn on the nearest stepped from key to key.
 * - **The falls and the shove**: as they were, 60 rows and the nearest.
 */
export type ClipBakeSpec = { readonly fps: number; readonly mixed: boolean };

/** The clips baked as they always were: sixty rows for a second of the file's clip, the nearest one drawn. */
export const WHOLE_CLIPS: ReadonlySet<string> = new Set(["fall_back", "fall_front", "fall_left", "fall_right", "shove"]);

/** How the clip of this name is baked; undefined for one of `WHOLE_CLIPS`. */
export function clipBake(name: string): ClipBakeSpec | undefined {
  if (WHOLE_CLIPS.has(name)) return undefined;
  return { fps: 30, mixed: name !== "dive" };
}

/** The rows a clip of `seconds` (the file's) takes in the table. */
export function bakedRows(name: string, seconds: number): number {
  return Math.max(1, Math.round(seconds * (clipBake(name)?.fps ?? 60)) + 1);
}

/**
 * The rate a walk is played at for a body walking `speed` metres a second at `scale` times its model's size: a cycle of the clip (`cycle`
 * seconds of the file, `stored` of them to a second of the movement) covers `stride` metres at scale 1, so the feet keep to the ground.
 */
export function walkRate(speed: number, walk: { readonly stride: number; readonly cycle: number; readonly stored: number }, scale: number): number {
  return (speed * walk.cycle * walk.stored) / (walk.stride * scale);
}

/** The slowest ground speed (m/s) a body is drawn walking at: below it the feet would shuffle on the spot, so it stands (`standing`). */
export const MIN_WALK_PACE = 0.35;

/** The standing clips a room's people may be given by name (`Nudge.stand`), in the order their codes are numbered: those the models carry and a body does on its feet. */
export const STAND_CLIPS: readonly string[] = ["idle", "browse", "till", "phone", "talk", "drink", "wipe", "fold", "wait", "arms", "listen", "look", "call", "cup", "lean"];

/** Where in `STAND_CLIPS` a clip is, or -1 for one that is not a standing clip. */
export const standIndex = (name: string): number => STAND_CLIPS.indexOf(name);

/** The ground speed a walk is played for: held to a twentieth of a metre a second, so the clip's rate is rewritten only when the pace has really changed. */
export const paceBin = (pace: number): number => Math.round(pace * 20) / 20;

/** Whether a body at `pace` m/s walks, in the walk clip (`MIN_WALK_PACE`), or stands. */
export const walksAt = (pace: number): boolean => pace >= MIN_WALK_PACE;
