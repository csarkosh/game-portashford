import { MINE_SOUNDS as sound, MINE_WORDS as word } from "./words.js";

// Same numbered cues as Encounter. One voice at a time, even when several
// layers strike together. Use the encounter clock so pausing holds the line.
const sounds: readonly string[] = [
  sound.step, sound.cry, sound.water, sound.cry, sound.cry, sound.cry, sound.near,
  sound.step, sound.breath, sound.cry, sound.cage, sound.key, sound.rock, sound.near, sound.breath, sound.gear,
  sound.bell, sound.steam, sound.gate, sound.cart,
];
export const mineCaption = { line: null as string | null, left: 0 };

export function clearMineCaption(): void {
  mineCaption.line = null;
  mineCaption.left = 0;
}

export function stepMineCaption(dt: number, cue: number): void {
  const c = mineCaption;
  if (c.left > 0 && (c.left -= dt) <= 0) clearMineCaption();
  const next = sounds[cue];
  if (!next || (next === sound.step && c.line !== null)) return;
  c.line = next;
  c.left = next === sound.cry ? 1.32 : 1.85;
}

const directions = new Set<string>(Object.values(word));
const clues = new Set<string>([word.tracks, word.drill, word.listen, word.slip, word.missing, word.fetch, sound.near, sound.breath]);
export function mineTone(line: string): "danger" | "dread" | "plain" | null {
  if (line === word.run || line === word.cover || line === word.retry || line === sound.cry) return "danger";
  if (clues.has(line)) return "dread";
  return directions.has(line) || sounds.includes(line) ? "plain" : null;
}
