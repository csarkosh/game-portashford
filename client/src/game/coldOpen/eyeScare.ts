/**
 * The eye's death as the Ascent shows it: the shared scare layers (`../scare/layers.ts`) drawing the score's looks (`eyeScore.ts`) with the eye's
 * footage (`eyeFrames.ts`), the way the stare's death draws its own (`../scare/catchPicture.ts`). It is not one anchored section of a
 * `createScare` because a death comes again: a section's anchor plays once in a session, and a retry must play it whole every time, so the walk's
 * blackout is the clock (seconds since the death) and this reads the score's table by it.
 *
 * - **The lock's look too** (`hold`): the same surface draws the lock's build-up (`lockLook.ts`) while a lock is on and nothing while it is not, so the
 *   death takes it over on its first frame (a death's look is drawn over whatever the lock left, and `hold` is ignored while a death is on). A retry
 *   starts clean: the death's reset clears the surface and the next lock draws its own.
 * - **Made with the scene**, not at the death: the layers are put on the page (hidden) and warmed under the loading cover, and the footage is decoded
 *   a unit a screen frame (`step`) until `ready`; the scene's loading waits for it. Where either file is absent, or the footage fails, the lock's
 *   death plays the stare's catch picture and impact instead, as any other death does (`plays` false).
 * - **The sound is the score's**: each frame the score passes, its `sound` names are played through the scene's table (the capture's own
 *   instruments: the tear and the crackle on the warnings, the capture's impact, the crack on the finish's runs), once a screen frame at the loudest
 *   of its levels as the scare player does, none lost to a slow frame; and its `duck` holds the scene's sound down for the silence, given back at
 *   once at the hit and on every way out. The walk's seconds do not run in a pause, so neither does this.
 * - **Reduced flashing**: the calm part of the score is chosen as a death begins (`calm`) and kept to its end.
 */
import { createScareLayers, SCARE_Z, SCARE_SIZE, type ScareSurface } from "../scare/layers.js";
import type { ClipFrames } from "../scare/frames.js";
import { SCARE_FPS, type ScareLook, type ScarePart } from "../scare/score.js";
import { eyeScore } from "./eyeScore.js";

/** Whether a death is shown as the eye's: only the lock's (`killer === "eyes"`), and only in the Ascent (where the files are). The stare's is not. */
export const showsEyes = (ascent: boolean, killer: string | null): boolean => ascent && killer === "eyes";

/** What the scene hands it: its table of sounds by the score's names, and its duck (`coldSound.ts`'s). */
export type EyeOut = {
  sounds: Readonly<Record<string, (level: number, calm: boolean) => void>>;
  duck(share: number, holdFor?: number): void;
};

export class EyeDeath {
  /** The score frame on screen; -1 for none. */
  frame = -1;
  private readonly layer: ScareSurface;
  private heard = -1;
  private ducking = false;
  private calm = false;
  private warm = 0;
  private sized = false;
  private gone = false;
  /** The lock's look as last drawn; null for none. */
  private held: ScareLook | null = null;

  constructor(private readonly frames: ClipFrames, private readonly out: EyeOut, layer?: ScareSurface) {
    this.layer = layer ?? createScareLayers(document, SCARE_Z + 1, null, { split: false, patternFrame: () => this.frame });
    this.layer.size(SCARE_SIZE.width, SCARE_SIZE.height);
  }

  /** The footage decoded and the layers warmed (or the footage given up on): the scene's loading may end. */
  get ready(): boolean {
    return this.warm >= 2 && (this.frames.failed || (this.frames.count > 0 && this.frames.decoded >= this.frames.count));
  }

  /** Whether the death is shown as the eye's: the footage is whole. */
  get plays(): boolean {
    return !this.frames.failed && this.frames.count > 0 && this.frames.decoded >= this.frames.count;
  }

  /** One unit of making while the scene loads: the next frame decoded, and once all are, the layers warmed over two frames. */
  load(): void {
    if (this.gone) return;
    this.frames.step();
    // The layers are warmed even where the footage failed: the lock's red and edges are drawn on them.
    if (this.warm < 2 && this.frames.failed) {
      this.layer.warm(this.warm === 0);
      this.warm++;
      return;
    }
    if (!this.sized && this.frames.width > 0) {
      this.sized = true;
      this.layer.size(this.frames.width, this.frames.height);
    }
    if (this.warm < 2 && this.sized && this.frames.count > 0 && this.frames.decoded >= this.frames.count) {
      this.layer.warm(this.warm === 0);
      this.warm++;
    }
  }

  /**
   * The lock's look for this frame, or null for none (`lockLook.ts`): drawn on the surface the death uses, with the footage's frame where it has one. Ignored
   * while a death is on (the death's own look is drawn); a null clears what the lock left.
   */
  hold(look: ScareLook | null): void {
    if (this.gone || this.frame >= 0 || this.warm < 2) return;
    const was = this.held;
    this.held = look;
    if (look === null) {
      if (was !== null) this.layer.clear();
      return;
    }
    if (was !== null && look.clip < 0 && was.clip < 0 && look.snow === 0 && was.tint === look.tint && was.edge === look.edge) return;
    const frames = this.frames;
    const index = look.clip >= 0 && frames.count > 0 ? Math.round(look.clip * (frames.count - 1)) : -1;
    this.layer.show(look, index >= 0 ? frames.image(index) : null);
  }

  private part(): ScarePart {
    return (this.calm ? eyeScore().calm : eyeScore().full)[0] as ScarePart;
  }

  /** The look of frame `f`: none before the death, the held look (black) from the section's end on. */
  look(f: number): ScareLook | null {
    const part = this.part();
    if (f < 0) return null;
    return f >= part.end ? part.held : (part.looks[f - part.from] ?? null);
  }

  /** The seconds since the death, or a negative number for no death; `calm`, read as a death begins. */
  step(elapsed: number, calm = false): void {
    if (this.gone) return;
    if (elapsed < 0) return void this.reset();
    if (this.heard < 0 && this.frame < 0) this.calm = calm;
    const f = Math.floor(elapsed * SCARE_FPS + 1e-9);
    if (f === this.frame) return;
    // The sound of every frame passed, once a name at its loudest (a slow frame loses none), then the duck of the one landed on.
    const names = new Map<string, number>();
    for (let k = this.heard + 1; k <= f; k++) {
      for (const s of this.look(k)?.sounds ?? []) names.set(s.name, Math.max(names.get(s.name) ?? 0, s.level));
    }
    this.heard = f;
    for (const [name, level] of names) this.out.sounds[name]?.(level, this.calm);
    const look = this.look(f);
    if (look !== null && look.duck >= 0) {
      if (!this.ducking) {
        this.ducking = true;
        this.out.duck(look.duck, this.run(f, look.duck) / SCARE_FPS + 0.05);
      }
    } else this.release();
    this.frame = f;
    this.held = null;
    if (look === null) return void this.layer.clear();
    const frames = this.frames;
    const index = look.clip >= 0 && frames.count > 0 ? Math.round(look.clip * (frames.count - 1)) : -1;
    this.layer.show(look, index >= 0 ? frames.image(index) : null);
  }

  /** How many frames from `f` hold the duck `share`. */
  private run(f: number, share: number): number {
    let k = f;
    while ((this.look(k)?.duck ?? -1) === share && k < this.part().end) k++;
    return k - f;
  }

  private release(): void {
    if (!this.ducking) return;
    this.ducking = false;
    this.out.duck(1, 0);
  }

  private reset(): void {
    this.release();
    if (this.frame >= 0) this.layer.clear();
    this.frame = -1;
    this.heard = -1;
  }

  dispose(): void {
    if (this.gone) return;
    this.release();
    this.gone = true;
    this.layer.dispose();
    this.frames.dispose();
  }
}
