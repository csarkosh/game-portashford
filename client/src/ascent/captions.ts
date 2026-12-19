/**
 * The Ascent's captions in Down Below's framed caption look (`game/captionTone.ts`): her lines and the walk home's
 * thoughts plain, her fear and the creature's taunts dread, her screams and its last word danger. Only spoken lines are
 * named; the HUD's objectives and prompts keep their own look.
 */
import type { CaptionTone } from "../game/captionTone.js";
import { CREATURE_LINES } from "../game/coldOpen/creatureLines.js";
import { HER_LINES, type HerLineId } from "../game/coldOpen/herLines.js";
import { THOUGHTS } from "../game/coldOpen/words.js";

const HER_TONE: Record<HerLineId, CaptionTone> = {
  opening: "plain", v1: "dread", v2: "dread", v3: "dread", v4: "plain", v5: "danger", v6: "danger", v7: "danger",
};
const FOUND = "Found you.";

const TONES = new Map<string, CaptionTone>();
for (const line of THOUGHTS) TONES.set(line, "plain");
for (const line of CREATURE_LINES) TONES.set(line.caption, line.caption === FOUND ? "danger" : "dread");
for (const line of HER_LINES) TONES.set(line.caption, HER_TONE[line.id]);

export function ascentCaptionTone(line: string): CaptionTone | null {
  return TONES.get(line) ?? null;
}
