import { redLink } from "../game/redhunt/redWorld.js";
import { redRun } from "../game/redhunt/run.js";
import { useCaptionTone } from "../game/captionTone.js";

/** Where a game is left (the title coming up, or the page going): what the session made is put back as a first game finds it. */
export function clear() {
  redRun.current = null;
  redLink.current = null;
  useCaptionTone(null);
}
