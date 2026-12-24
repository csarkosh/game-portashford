/**
 * The eye's death's pictures as the scare's layers want them (`../scare/frames.ts`'s `ClipFrames`): the clip's 79 frames, decoded once by the shared
 * path (`createClipFrames`: the frames are kept at the file's own 560 x 316, 56 MB, the most the scare's 60 MB rule allows at four bytes a pixel), then
 * the four stills of the sheet (each cell cut to the clip's frame and kept at its size, 0.7 MB each) as frames 79 to 82, so a cue's `clip` is a
 * position in one list of 83: `eyeIndex(i)` gives it.
 *
 * Decoded a unit a screen frame while the scene loads (`step`): the clip's own, then the sheet's cells. A clip that is not 79 frames long is a
 * failed one (the score's positions would be wrong), and a sheet that does not load or is not 1920 x 1072 fails the stills. Nothing is made after
 * the last unit: `image` hands back what is kept.
 */
import { createClipFrames, type ClipFrames, type ClipFramesDeps } from "../scare/frames.js";

/** The clip's frames, the sheet's stills (top-left, top-right, bottom-left, bottom-right), and all the positions. */
export const EYE_CLIP_FRAMES = 79;
export const EYE_STILLS = 4;
export const EYE_COUNT = EYE_CLIP_FRAMES + EYE_STILLS;
/** The sheet's size and each cell's. */
export const SHEET_W = 1920, SHEET_H = 1072;

/** A cue's `clip` for position `i` of the list (0 to 78 the clip's frames, 79 to 82 the stills), to the hundred-thousandth. */
export function eyeIndex(i: number): number {
  return Math.round((i / (EYE_COUNT - 1)) * 1e5) / 1e5;
}
/** The still `k` (0 to 3) as a position. */
export const stillAt = (k: number): number => eyeIndex(EYE_CLIP_FRAMES + k);

export type EyeFramesDeps = ClipFramesDeps & {
  /** The sheet, loaded and decoded: stood in by a test. */
  sheet?: (url: string) => Promise<CanvasImageSource & { readonly width: number; readonly height: number }>;
  /** A blank canvas: stood in by a test. */
  canvas?: (width: number, height: number) => { readonly canvas: CanvasImageSource; readonly ctx: CanvasRenderingContext2D };
};

/** What the eye's 83 kept bitmaps may hold, bytes: full size (55.9 MB plus stills) does not fit, three quarters (33.2 MB) does. */
export const EYE_BUDGET = 35e6;

export function createEyeFrames(files: { clip: string; sheet: string }, deps: EyeFramesDeps): ClipFrames {
  const { doc } = deps;
  const clip = createClipFrames(files.clip, { ...deps, budget: deps.budget ?? EYE_BUDGET });
  const canvas = deps.canvas ?? ((w: number, h: number) => {
    const c = doc.createElement("canvas");
    c.width = w;
    c.height = h;
    return { canvas: c as CanvasImageSource, ctx: c.getContext("2d") as CanvasRenderingContext2D };
  });
  const load = deps.sheet ?? (async (url: string) => {
    const img = doc.createElement("img");
    img.src = url;
    await img.decode();
    return img;
  });
  const stills: (CanvasImageSource | null)[] = new Array<CanvasImageSource | null>(EYE_STILLS).fill(null);
  let sheet: (CanvasImageSource & { readonly width: number; readonly height: number }) | null = null;
  let loading = false, sheetFailed = false, gone = false, made = 0;
  const fail = (): void => {
    sheetFailed = true;
  };
  return {
    step() {
      if (gone) return;
      clip.step();
      if (sheet === null && !loading && !sheetFailed) {
        loading = true;
        load(files.sheet).then((s) => {
          if (gone) return;
          const w = "naturalWidth" in s ? (s.naturalWidth as number) : s.width, h = "naturalHeight" in s ? (s.naturalHeight as number) : s.height;
          if (w !== SHEET_W || h !== SHEET_H) return fail();
          sheet = s;
        }, fail);
      }
      // One cell a frame, once the clip's size is known (the stills are kept at it).
      if (sheet !== null && made < EYE_STILLS && clip.width > 0) {
        const cw = SHEET_W / 2, ch = SHEET_H / 2, k = made++;
        const { canvas: c, ctx } = canvas(clip.width, clip.height);
        // The cell cut to the clip's shape (its sides trimmed a few pixels), then scaled to its size.
        const sw = Math.min(cw, ch * (clip.width / clip.height));
        try {
          ctx.drawImage(sheet, (k % 2) * cw + (cw - sw) / 2, Math.floor(k / 2) * ch, sw, ch, 0, 0, clip.width, clip.height);
          stills[k] = c;
        } catch {
          fail();
        }
      }
    },
    image: (i) => (gone ? null : i < EYE_CLIP_FRAMES ? clip.image(i) : (stills[i - EYE_CLIP_FRAMES] ?? null)),
    get count() {
      // A clip that is not the length the score was cut for is not played.
      return clip.count === 0 || clip.count === EYE_CLIP_FRAMES ? EYE_COUNT : 0;
    },
    get decoded() {
      return clip.decoded + stills.filter((s) => s !== null).length;
    },
    get width() {
      return clip.width;
    },
    get height() {
      return clip.height;
    },
    get failed() {
      return clip.failed || sheetFailed || (clip.count > 0 && clip.count !== EYE_CLIP_FRAMES);
    },
    dispose() {
      if (gone) return;
      gone = true;
      clip.dispose();
      stills.fill(null);
      sheet = null;
    },
  };
}

/** No footage at all (the files do not ship): a failed set, so the layers are made and warmed and the lock shows its red and edges, and the death is the stare's. */
export function noFootage(): ClipFrames {
  return { step() {}, image: () => null, count: 0, decoded: 0, width: 0, height: 0, failed: true, dispose() {} };
}
