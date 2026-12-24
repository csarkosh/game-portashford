import { mineThought } from "../mineInside/thoughts.js";
import { MINE_THOUGHTS as T } from "../mineInside/words.js";

// One mono recording with 3.2-second slots, including silence on both
// sides of each take. The lookup key stays English in every locale.
const urls = import.meta.glob("../../../../assets/audio/mine.thoughts.mp3", { query: "?url", import: "default", eager: true });
const url = Object.values(urls)[0] as string | undefined;
export const takes: readonly string[] = [
  T.goal, T.morning, T.steps, T.rift, T.hide, T.heavy, T.light, T.step, T.leave, T.sun, T.lost,
];
/** Thoughts with no take in the recording yet: shown as a caption and not spoken. Each needs a take in the same voice, added to the file's end and to `takes`. */
export const unrecorded: readonly string[] = [T.sneak, T.again, T.omen];
const SLOT = 3.2;

export class ThoughtVoice {
  private buffer: AudioBuffer | null = null;
  private generation = 0;
  private asked = false;
  private line: string | null = null;
  private source: AudioBufferSourceNode | null = null;
  private level: GainNode | null = null;
  private started = 0;
  private offset = 0;

  get speaking(): boolean { return this.source !== null; }

  private async load(ctx: AudioContext): Promise<void> {
    this.asked = true;
    if (!url) return;
    const generation = this.generation;
    try {
      const response = await fetch(url);
      if (!response.ok || generation !== this.generation) return;
      const decoded = await ctx.decodeAudioData(await response.arrayBuffer());
      if (generation === this.generation) this.buffer = decoded;
    } catch {
      // A missing recording never suppresses the translated thought.
    }
  }

  private stop(now: number): void {
    if (!this.source || !this.level) return;
    this.offset += Math.max(0, now - this.started);
    this.level.gain.setTargetAtTime(0, now, 0.009);
    this.source.stop(now + 0.05);
    this.source = this.level = null;
  }

  private begin(ctx: AudioContext, bus: AudioNode, audio: AudioBuffer, slot: number): void {
    const source = ctx.createBufferSource();
    const level = ctx.createGain();
    source.buffer = audio;
    this.started = ctx.currentTime;
    level.gain.value = 0;
    level.gain.setTargetAtTime(0.72, this.started, 0.008);
    source.connect(level).connect(bus);
    source.onended = () => {
      source.disconnect();
      level.disconnect();
      if (source === this.source) {
        this.source = this.level = null;
        this.offset = SLOT;
      }
    };
    this.source = source;
    this.level = level;
    source.start(this.started, slot * SLOT + this.offset, SLOT - this.offset);
  }

  // Only cue changes and resuming a paused line create audio nodes.
  frame(ctx: AudioContext, bus: AudioNode, paused: boolean): void {
    if (!this.asked) void this.load(ctx);
    const line = mineThought.line;
    if (this.line !== line) {
      this.stop(ctx.currentTime);
      this.line = line;
      this.offset = 0;
    }
    if (paused) {
      this.stop(ctx.currentTime);
      return;
    }
    if (!line || this.source || !this.buffer || this.offset >= SLOT) return;
    // Don't start a late download mid-sentence or during a later beat.
    if (!this.offset && mineThought.elapsed > 0.65) return;
    const index = takes.indexOf(line);
    if (index >= 0) this.begin(ctx, bus, this.buffer, index);
  }

  leave(): void {
    if (this.source) this.stop(this.source.context.currentTime);
    this.generation++;
    this.buffer = this.line = null;
    this.asked = false;
    this.offset = 0;
  }
}
