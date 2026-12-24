/**
 * The eye's death's two files, through Vite's glob as the catch clip's is (`catchClipFile.ts`): the hashed url of `assets/video/ascent.eye.mp4` (the
 * clip) and of `assets/video/ascent.eyes.jpg` (a 2 x 2 sheet of four stills), or null where either is absent, and then the lock's death is the black it
 * was without it. The globs name each file exactly. Only the Ascent's side imports this, and a url is no fetch.
 */
const CLIP = import.meta.glob("../../../assets/video/ascent.eye.mp4", { query: "?url", import: "default", eager: true }) as Record<string, string>;
const SHEET = import.meta.glob("../../../assets/video/ascent.eyes.jpg", { query: "?url", import: "default", eager: true }) as Record<string, string>;

/** The eye's two files' addresses, or null where either does not ship (both are needed). */
export function eyeFiles(): { clip: string; sheet: string } | null {
  const clip = Object.values(CLIP)[0], sheet = Object.values(SHEET)[0];
  return clip === undefined || sheet === undefined ? null : { clip, sheet };
}
