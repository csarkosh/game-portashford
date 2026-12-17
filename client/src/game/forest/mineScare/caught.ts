import captureStill from "../../../../assets/video/mine.catch.jpg?inline";
import type { ScareSurface } from "../../scare/layers.js";
import type { ClipFrames } from "../../scare/frames.js";
import { CatchPicture as SharedPicture } from "../../scare/catchPicture.js";
import { workingScore } from "./workingScore.js";

export { catchLooks } from "../../scare/catchPicture.js";

export function minePoster(): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  const poster = new Image();
  poster.src = captureStill;
  return poster;
}

export class CatchPicture extends SharedPicture {
  constructor(frames: ClipFrames | null, calm: boolean, layer?: ScareSurface, still = minePoster()) {
    super(frames, calm, layer, still, (calm ? workingScore().calm : workingScore().full)[5]!.looks);
  }
}
