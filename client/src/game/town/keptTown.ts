/**
 * The town one session built, kept for the next session of the same page, so that it is not built twice back to back. The cold open's session builds
 * the whole town (`townParts.ts`, `build`), and the session after it (the drive in, or the detective's at the municipal building) is the same world seed
 * and the same plan: without this it built the same arrays again on the main thread, seconds of streets, the dark at the walls' feet, the lettering's
 * canvas text, the buildings and the sidewalks, under the title card's black.
 *
 * What is kept is what a build made that a later build would make again: the batches of `townGeometry` (their arrays, already carried to the fitted
 * atlas), the lettering atlas's plan (its width, the height it was fitted to and the rectangles it paints) and, where it was painted, its pixels. It is
 * one entry, at page level: a new keep replaces the old.
 *
 * - **Only a session asked to keep keeps** (`townPartsWith`'s `keep`: the cold open's game, `coldOpen/coldGame.ts`). An ordinary session never holds
 *   the extra memory. Nor does a machine that may not have it to spare (`keepsHere`): the low tier, or a page whose main pointer is a finger (a phone
 *   or a tablet), where the kept town (about 284 MiB at full detail on the default world) held through the whole cold open could cost the tab.
 * - **Any session's build looks, once** (`townFor`). Where the entry's key is its own (the world seed, the detail, and whether its panes read the frame
 *   behind them, `through`: the only inputs of the arrays but for where the cells are made from, which only orders them), it has the entry, and the
 *   entry is gone from here: it orders the batches by its own start and makes its meshes of them, and lays the kept pixels into its own atlas in place
 *   of painting. Where the key differs, it builds as before, and the entry is dropped all the same.
 * - **Let go** when it is had or replaced; when a town part that never looked is let go (`townParts.ts`, `releaseBodies`: the drive in's session
 *   disposed while its build still waits for the road, before `townFor`); when the drive in's launch fails (`page.ts`, the hand-off's `failed`); and
 *   when the page goes back to the title page or turns the visitor away (`page.ts`, `cold.left`). So it never outlives the session after the one
 *   that kept it.
 * - **The images, decoded ahead** (`decodeImagesAhead`, asked by `townAhead.ts` from Play): kept once they are in, and waited for by the renderer that
 *   claims them while they are still coming (`imagesComing`), so they are never decoded twice; let go with the town, or alone (`dropImagesAhead`).
 * - **Seen** by a measuring tool at `__portAshtonTown` (`TownDebug`): how the last build found the keep, and what it holds.
 *
 * The arrays are not copied: the session that has them reads them only. The atlas's `carry` rewrote the sign batches' UV and indices inside
 * `townGeometry`, before the keep, and is not run again; `createPackedMesh` copies them into GPU buffers and makes new arrays of the packed normals,
 * colours and narrow indices; `packSurface` makes a new array; `leanMesh` only lets go of a mesh's references. Both sessions' meshes may stand on
 * the same arrays (the first's until its leaner drops them, or until it is disposed), and neither writes them.
 */
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import type { SignAtlas, SignRequest } from "./signAtlas.js";
import { createPaintSurface, paintRequest } from "./signPaint.js";
import { orderBatches, type TownBatch } from "./townGeometry.js";
import type { Detail } from "./townTypes.js";

/** What a town's arrays are made from: a build of another key makes other arrays. */
export type TownKey = { readonly seed: number; readonly detail: Detail; readonly through: boolean };

/** The lettering's atlas as the batches' UV address it: its width, the height it was fitted to, and the rectangles painted on it. */
export type LetteringPlan = { readonly width: number; readonly fittedHeight: number; readonly requests: readonly SignRequest[] };

/** A town as a build left it: its batches (in any order), the atlas's plan, and the atlas's pixels where it was painted (RGBA, `width` by `fittedHeight`). */
export type BuiltTown = { readonly batches: readonly TownBatch[]; readonly lettering: LetteringPlan; readonly pixels: Uint8Array | null };

type Entry = BuiltTown & { readonly key: TownKey };

/** The one town kept, or null. */
let kept: Entry | null = null;

const sameKey = (a: TownKey, b: TownKey): boolean => a.seed === b.seed && a.detail === b.detail && a.through === b.through;

/**
 * What a measuring tool may read of the keep (`globalThis.__portAshtonTown`, set the first time a build looks or a town is kept, for the page's life):
 * how the last build that looked found it (`hit`: it had the kept town; `miss`: a town of another key was kept, and dropped; `built`: none was kept),
 * with that build's key and the bytes it had (a hit), dropped (a miss) or built, and what the keep holds now. Copies; nothing is written to the console.
 */
export type TownDebug = {
  last(): { outcome: "hit" | "miss" | "built"; key: TownKey; bytes: number } | null;
  held(): { key: TownKey; bytes: number } | null;
};

let last: { outcome: "hit" | "miss" | "built"; key: TownKey; bytes: number } | null = null;

const DEBUG: TownDebug = {
  last: () => (last === null ? null : { ...last, key: { ...last.key } }),
  held: () => (kept === null ? null : { key: { ...kept.key }, bytes: townBytes(kept) }),
};

/** How the last build that looked found the keep (`TownDebug.last`'s outcome), or null where none has looked: for the page's rows. */
export function lastTownLook(): { outcome: "hit" | "miss" | "built" } | null {
  return last === null ? null : { outcome: last.outcome };
}

function show(): void {
  (globalThis as { __portAshtonTown?: TownDebug }).__portAshtonTown = DEBUG;
}

/** Keeps `town`, built for `key`, for the next build of the page; it replaces whatever was kept. */
/** Whether this machine keeps a town for the next session: not on the low tier, and not where the main pointer is a finger. */
export function keepsHere(low: boolean, coarse: () => boolean = coarsePointer): boolean {
  return !low && !coarse();
}

/** Whether the page's main pointer is a finger (a phone or a tablet). */
export const coarsePointer = (): boolean => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

export function keepTown(key: TownKey, town: BuiltTown): void {
  kept = { key, batches: town.batches.slice(), lettering: town.lettering, pixels: town.pixels };
  show();
}

/** The kept town, where it was built for `key`; it is gone from the keep either way. */
export function claimTown(key: TownKey): BuiltTown | null {
  const entry = kept;
  kept = null;
  if (entry === null || !sameKey(entry.key, key)) return null;
  return { batches: entry.batches, lettering: entry.lettering, pixels: entry.pixels };
}

/** Lets the kept town go, and the images kept or still being decoded ahead with it. */
export function dropKeptTown(): void {
  kept = null;
  dropImagesAhead();
}

/**
 * The town's texture images as one session decoded them (`townTextures.ts`): the colour and the data layers' pixels, at the size they were
 * decoded at. Kept, had once and let go with the town (`dropKeptTown`), so the session after the cold open uploads them at once instead of
 * fetching and decoding the same files again behind the black.
 */
export type KeptImages = { readonly size: number; readonly color: Uint8Array; readonly data: Uint8Array; readonly ahead?: true };

let keptImages: KeptImages | null = null;

/**
 * The images being decoded ahead of the renderer that will claim them (`townAhead.ts`: from Play, under the loading screen): the size they are
 * decoded at, what settles once they are in the keep (or have failed), and what stops them. One at a time.
 */
let coming: { readonly size: number; readonly stop: AbortController; done: Promise<void> } | null = null;

/**
 * Decodes the images ahead with `decode`, at `size`, and keeps them (`keepImages`) once they are in, unless they have been let go meanwhile
 * (`dropImagesAhead`). Nothing where images of that size are kept already or on their way; a decode of another size under way is stopped.
 */
export function decodeImagesAhead(size: number, decode: (signal: AbortSignal) => Promise<KeptImages>): void {
  if (keptImages?.size === size || coming?.size === size) return;
  coming?.stop.abort();
  const entry: { readonly size: number; readonly stop: AbortController; done: Promise<void> } = { size, stop: new AbortController(), done: Promise.resolve() };
  coming = entry;
  entry.done = decode(entry.stop.signal).then(
    (images) => {
      if (coming !== entry) return;
      coming = null;
      keepImages(images);
    },
    () => {
      if (coming === entry) coming = null;
    },
  );
}

/**
 * The decode ahead at `size` still under way: settles once it has (its images in the keep then, for `claimImages`, or none where it failed).
 * Null where none is under way at that size.
 */
export function imagesComing(size: number): Promise<void> | null {
  return coming !== null && coming.size === size ? coming.done : null;
}

/** Whether images are kept, or on their way to the keep, at any size. */
export function imagesKeptOrComing(): boolean {
  return keptImages !== null || coming !== null;
}

/** Stops a decode ahead under way, leaving what is kept: a renderer of another size (a tier that fell back) will never claim it. */
export function stopImagesAhead(): void {
  coming?.stop.abort();
  coming = null;
}

/** Lets the kept images go, and stops a decode ahead under way. */
export function dropImagesAhead(): void {
  coming?.stop.abort();
  coming = null;
  keptImages = null;
}

/** Keeps the decoded images for the next session; one entry, a new keep replaces it. */
export function keepImages(images: KeptImages): void {
  keptImages = images;
}

/** The kept images where they were decoded at `size`, once: the entry is gone either way. */
export function claimImages(size: number): KeptImages | null {
  const had = keptImages;
  keptImages = null;
  return had !== null && had.size === size ? had : null;
}

/** The bytes the keep holds now: every typed array of its batches, and the pixels. */
export function keptTownBytes(): number {
  return (kept === null ? 0 : townBytes(kept)) + (keptImages === null ? 0 : keptImages.color.byteLength + keptImages.data.byteLength);
}

/** The bytes of a built town's typed arrays and pixels. */
export function townBytes(town: BuiltTown): number {
  let bytes = town.pixels?.byteLength ?? 0;
  for (const b of town.batches) {
    // A readout only: an array a batch does not have counts nothing, and never stops the build that asks.
    const a: Partial<TownBatch["arrays"]> = b.arrays;
    bytes += (a.positions?.byteLength ?? 0) + (a.normals?.byteLength ?? 0) + (a.colors?.byteLength ?? 0) + (a.uvs?.byteLength ?? 0) + (a.surface?.byteLength ?? 0) + (a.indices?.byteLength ?? 0);
  }
  return bytes;
}

/**
 * The town for a session's build: the kept one where its key is `key` (ordered from `from`, nothing built), or what `build` makes, with `atlas` (the
 * atlas `build` places its signs on) as its plan. Pixels come only with a kept town that had them.
 */
export function* townFor(key: TownKey, from: { x: number; z: number }, build: () => Slices<TownBatch[]>, atlas: SignAtlas): Slices<BuiltTown & { readonly batches: TownBatch[] }> {
  const was = kept;
  const had = claimTown(key);
  show();
  if (had !== null) {
    last = { outcome: "hit", key, bytes: townBytes(had) };
    return { batches: orderBatches(had.batches.slice(), from), lettering: had.lettering, pixels: had.pixels };
  }
  last = { outcome: was === null ? "built" : "miss", key, bytes: was === null ? 0 : townBytes(was) };
  const batches = yield* build();
  const lettering = { width: atlas.width, fittedHeight: atlas.fittedHeight, requests: atlas.requests.slice() };
  if (was === null) last = { outcome: "built", key, bytes: townBytes({ batches, lettering, pixels: null }) };
  return { batches, lettering, pixels: null };
}

/** What painting the lettering asks for: a 2D canvas of a size (null where there is none), and the painting of one rectangle on it. */
export type LetteringPainter = {
  readonly surface: typeof createPaintSurface;
  readonly paint: (surface: NonNullable<ReturnType<typeof createPaintSurface>>, request: SignRequest) => void;
};

const CANVAS: LetteringPainter = { surface: createPaintSurface, paint: paintRequest };

/**
 * The atlas's pixels: `pixels` where a kept town brought them (nothing painted), else every rectangle of `plan` painted on a canvas, a few a slice, and read
 * back. Null where there is no canvas.
 */
export function* letteringPixels(plan: LetteringPlan, pixels: Uint8Array | null, painter: LetteringPainter = CANVAS): Slices<Uint8Array | null> {
  if (pixels !== null) return pixels;
  const surface = painter.surface(plan.width, plan.fittedHeight);
  if (surface === null) return null;
  for (let k = 0; k < plan.requests.length; k++) {
    painter.paint(surface, plan.requests[k] as SignRequest);
    if (k % 24 === 23) yield;
  }
  const px = surface.ctx.getImageData(0, 0, plan.width, plan.fittedHeight);
  return new Uint8Array(px.data.buffer, px.data.byteOffset, px.data.byteLength);
}
