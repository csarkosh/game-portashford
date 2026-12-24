import captureStill from "../../../../assets/video/mine.catch.jpg?inline";
import type { ScareSurface } from "../../scare/layers.js";
import type { ClipFrames } from "../../scare/frames.js";
import { CatchPicture as SharedPicture } from "../../scare/catchPicture.js";
import { RUSH, workingScore } from "./workingScore.js";

export { catchLooks } from "../../scare/catchPicture.js";

export function minePoster(): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  const poster = new Image();
  poster.src = captureStill;
  return poster;
}

export class CatchPicture extends SharedPicture {
  constructor(frames: ClipFrames | null, calm: boolean, layer?: ScareSurface, still = minePoster()) {
    const looks = calm ? workingScore().calm : workingScore().full;
    // A player who is found and lives gets the rush's picture, never a cut of the death's.
    super(frames, calm, layer, still, looks[5]!.looks, looks[RUSH]!.looks);
  }
}
