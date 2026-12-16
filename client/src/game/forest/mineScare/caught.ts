import captureStill from "../../../../assets/video/mine.catch.jpg?inline";
import { createScareLayers, SCARE_Z, type ScareSurface } from "../../scare/layers.js";
import type { ClipFrames } from "../../scare/frames.js";
import { makeScore, SCARE_FPS, type ScareLook, type ScareState } from "../../scare/score.js";
import { workingScore } from "./workingScore.js";
import { CAUGHT_S } from "../mineInside/stealth.js";

// Story anchors play once, in order. A failed attempt must be repeatable
// without consuming the rush/cage anchors or decoding a second movie.
export function catchLooks(calm: boolean): readonly (ScareLook | null)[] {
  const states: ScareState[] = Array.from({ length: 32 }, (_, i) => {
    const fade = Math.min(1, (32 - i) / 11);
    if (calm) return { solid: true, clip: 0.71, scale: 1.08, edge: 0.57 * fade, opacity: 0.8 * fade * Math.min(1, (i + 1) / 5) };
    const freeze = i >= 15 && i < 19;
    return {
      clip: freeze ? 0.91 : Math.min(0.997, 0.26 + i * 0.046),
      scale: 1.04 + Math.min(1, i / 12) * 0.36 + (i === 6 || i === 17 ? 0.13 : 0),
      dx: freeze ? -0.027 : 0.012 * Math.sin(i * 4.53),
      opacity: fade,
      bright: i < 3 ? 1.39 : 1.1,
      edge: 0.86 * fade,
      tear: i < 3 || i === 6 || freeze,
      // Screen blending exposed the distant figure inside its own mouth.
      // Draw over dark grain, leaving no second silhouette in the throat.
      static: (freeze ? 0.16 : 0.038) * fade,
    };
  });
  const section = { name: "caught", anchor: "caught", cues: [{ at: 0, states }] };
  return makeScore({ sections: [section], calm: [section] }).full[0]!.looks;
}

export function minePoster(): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  const poster = new Image();
  poster.src = captureStill;
  return poster;
}

export class CatchPicture {
  frame = -1;
  private readonly looks: readonly (ScareLook | null)[];
  private readonly warning: readonly (ScareLook | null)[];
  private readonly ending: readonly (ScareLook | null)[];
  private readonly layer: ScareSurface;
  private readonly still: HTMLImageElement | null;
  constructor(
    private readonly frames: ClipFrames | null,
    calm: boolean,
    layer?: ScareSurface,
    still = minePoster(),
  ) {
    this.looks = catchLooks(calm);
    // A half-second intrusion, with a fast push and a soft release.
    this.warning = Array.from({ length: 15 }, (_, i) => {
      const look = this.looks[i < 10 ? i : 22 + (i - 10) * 2]!;
      return { ...look, opacity: look.opacity * Math.min(1, (15 - i) / 5) };
    });
    this.ending = (calm ? workingScore().calm : workingScore().full)[5]!.looks;
    this.layer = layer ?? createScareLayers(document, SCARE_Z + 1, null, { split: false, patternFrame: () => this.frame });
    this.layer.size(640, 360);
    // Bundled with the lazy mine module. Even a stalled or rejected
    // video seek can play the zoom, grain and tears on the same face.
    this.still = still;
  }
  step(left: number, grab = -1, near = -1): void {
    // A confirmed capture owns the screen through lamp failures and
    // changes of view. Visibility only governs the figure in the room.
    const warning = near >= 0 && grab < 0 && left <= 0;
    const f = warning ? Math.floor(near * SCARE_FPS) : grab >= 0 ? Math.floor(grab * SCARE_FPS) : left > 0 ? Math.floor((CAUGHT_S - left) * SCARE_FPS) : -1;
    if (f === this.frame) return;
    const look = (warning ? this.warning : grab >= 0 ? this.ending : this.looks)[f];
    if (!look) {
      if (this.frame >= 0) this.layer.clear();
      this.frame = -1;
      return;
    }
    const frames = this.frames;
    const index = frames && look.clip >= 0 ? Math.round(look.clip * (frames.count - 1)) : -1;
    const image = frames && index >= 0 && index < frames.decoded ? frames.image(index) : null;
    const still = this.still?.naturalWidth ? this.still : null;
    this.frame = f;
    this.layer.show(look, look.clip >= 0 ? image ?? still : null);
  }
  dispose(): void {
    this.layer.dispose();
  }
}
