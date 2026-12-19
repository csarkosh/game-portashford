/**
 * The tone of a line of play's words, which gives it Down Below's framed caption look (`.mine-line` in `hud.ts`):
 * plain, dread or danger, or null for the town's plain caption box. Down Below's lines are known here; another episode
 * names its own with `useCaptionTone` before its HUD is made (Ascent's `session.ts`), so its captions look the same.
 * The tone is read from the English key, before translation, so every language gets the same look.
 */
import { mineTone } from "./forest/mineInside/captions.js";

export type CaptionTone = "danger" | "dread" | "plain";

let episodeTone: ((line: string) => CaptionTone | null) | null = null;

/** The episode's own lines' tones; null to go back to Down Below's alone (the town, a test). */
export function useCaptionTone(tone: ((line: string) => CaptionTone | null) | null): void {
  episodeTone = tone;
}

export function captionTone(line: string): CaptionTone | null {
  return mineTone(line) ?? episodeTone?.(line) ?? null;
}
