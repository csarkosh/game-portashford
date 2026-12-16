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

export class CatchPicture {
  frame = -1;
  private readonly looks: readonly (ScareLook | null)[];
  private readonly ending: readonly (ScareLook | null)[];
  private readonly layer: ScareSurface;
  constructor(
    private readonly frames: ClipFrames,
    calm: boolean,
    layer?: ScareSurface,
  ) {
    this.looks = catchLooks(calm);
    this.ending = (calm ? workingScore().calm : workingScore().full)[5]!.looks;
    this.layer = layer ?? createScareLayers(document, SCARE_Z + 1, null, { split: false });
    this.layer.size(640, 360);
  }
  step(left: number, visible: boolean, grab = -1): void {
    const f = grab >= 0 ? Math.floor(grab * SCARE_FPS) : visible && left > 0 ? Math.floor((CAUGHT_S - left) * SCARE_FPS) : -1;
    if (f === this.frame) return;
    const look = (grab >= 0 ? this.ending : this.looks)[f];
    if (!look) {
      if (this.frame >= 0) this.layer.clear();
      this.frame = -1;
      return;
    }
    const available = this.frames.decoded;
    if (!available) return;
    const index = Math.min(available - 1, Math.round(look.clip * (this.frames.count - 1)));
    this.layer.show(look, this.frames.image(index));
    this.frame = f;
  }
  dispose(): void {
    this.layer.dispose();
  }
}
