// A hint's words for the device in use.
//
// A hint that names a key ("Tap C to crouch") names the controller's button instead while a
// controller is the device in use. The key's name is a token the translations keep as it is
// ("C antippen zum Ducken"), so it is swapped in the translated line, in every language. A hint
// that names the mouse ("Click to take the gear") has no such token: it is reworded in English,
// and left as the keyboard's line in the other languages until those lines are translated.

import { inputDevice, padGlyph } from "@csarkosh/engine/game/inputDevice";
import { currentLanguage, tr } from "../i18n/tr.js";

/** The keys named in a line, by the English line: only these lines have a token swapped. */
const NAMED: Readonly<Record<string, readonly string[]>> = {
  "WASD · Move": ["WASD"],
  "Tap C to crouch": ["C"],
  "Tap C to stand": ["C"],
  "Tap C to return to a crouch": ["C"],
  "Hold C to crawl under the timbers": ["C"],
  "Tap C to crouch  ·  Hold C to go prone": ["C"],
  "Hold Shift to sprint": ["Shift"],
};

/** English lines said another way to a controller: the left side is matched whole or as a part. */
const ENGLISH: readonly (readonly [RegExp, (glyph: (key: string) => string) => string])[] = [
  [/^Move the mouse to look$/, () => "Right stick to look"],
  [/^WASD · Move$/, () => "Left stick · Move"],
  [/^Hold Shift to sprint$/, (g) => `Press ${g("Shift")} to sprint`],
  [/\bClick to /g, (g) => `Press ${g("Click")} to `],
];

/** A key's name as a whole word: not a letter inside a word, nor before an apostrophe ("C'est"). */
function token(key: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])${key}(?![\\p{L}\\p{N}'’])`, "gu");
}

/** The line to show for an English line: translated, and for a controller naming its buttons. */
export function shown(english: string): string {
  if (inputDevice() !== "pad") return tr(english);
  const glyph = (key: string): string => padGlyph(key) ?? key;
  let line = english;
  let reworded = false;
  if (currentLanguage() === "en") {
    for (const [from, to] of ENGLISH) {
      const next = line.replace(from, to(glyph));
      if (next !== line) reworded = true;
      line = next;
    }
  }
  let out = reworded ? line : tr(english);
  for (const key of NAMED[english] ?? []) out = out.replace(token(key), glyph(key));
  return out;
}
