/**
 * The Red Hunt's captions in Down Below's framed caption look (`game/captionTone.ts`): Mum's voice on the phone and the player's own
 * words plain, the shadows' whispers dread, and the last of them danger; the prompts at the things a player works plain, and the hunt's
 * warnings danger. Keyed by the English line, as Ascent's `captions.ts` is, so a prompt is handed to the HUD in English and translated there.
 */
import type { CaptionTone } from "../game/captionTone.js";
import { RED_WARNINGS, RED_WORDS, redLine, type ScriptKey } from "../game/redhunt/words.js";
import { script } from "../wood/story.js";

const LAST_WHISPER: ScriptKey = "shadow4";
const TONES = new Map<string, CaptionTone>();
for (const key of Object.keys(script) as ScriptKey[]) {
  const whisper = script[key].speaker === "Shadows";
  TONES.set(redLine(key), !whisper ? "plain" : key === LAST_WHISPER ? "danger" : "dread");
}

for (const word of RED_WORDS) TONES.set(word, "plain");
for (const word of RED_WARNINGS) TONES.set(word, "danger");

export function redCaptionTone(line: string): CaptionTone | null {
  return TONES.get(line) ?? null;
}
