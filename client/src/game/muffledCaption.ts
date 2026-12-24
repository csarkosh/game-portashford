/**
 * A caption for a voice that cannot be made out (a memory's line heard through a wall): the line's real words, each letter in a span of its
 * own, mostly smeared, a few coming nearly into focus for half a second and sinking again, drifting from word to word, so the player almost
 * catches a word and never the sentence. Word shapes and line breaks are the real line's, so the caption is the size of a normal one.
 *
 * What a smeared letter shows is not its own glyph: it is another letter of the same line (`falseLetters`: a deterministic derangement by hash,
 * spaces and punctuation kept where they are), so the script, the word shapes and the rough widths stay but the sentence cannot be read through the
 * blur, only caught where a true letter surfaces. Each letter is one span holding its true glyph (which reserves the width, and is what a copy of
 * the text would give) and the false glyph beside it as a `::before` of its `data-f`, so nothing reflows or jitters as a letter surfaces: the two
 * are cross-faded by opacity.
 *
 * The picking is pure data (`pickLetters`: a hash of position and a slow phase, never a random number) and is done once, when the line
 * starts. The surfacing is then a CSS animation per picked letter (`opacity` and `filter` only: nothing is written per frame).
 */
export const MUFFLED_LABEL = "A muffled voice";

/** One cycle is `STEPS` slots of half a second (3 s); a picked letter surfaces in its slot, once a cycle. */
export const STEPS = 6;
/** The longest run of letters that is one word to the picker: a line without spaces (CJK) is cut into pieces this long. */
const PIECE = 6;

const mix = (a: number, b: number): number => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b + 0x7f4a7c15) | 0, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return h >>> 0;
};

/** The words of a line, as lists of letters (code points); spaces are not letters. */
export function wordsOf(text: string): string[][] {
  return text.split(/\s+/).filter((w) => w !== "").map((w) => Array.from(w));
}

/** The slow phase of a line: a number from its letters, the same every time for the same line. */
export function phaseOf(text: string): number {
  let h = 17;
  for (const ch of text) h = mix(h, ch.codePointAt(0)!);
  return h % 997;
}

/** How many letters of a word of `n` may be clear at once: never the whole word, never a one-letter word at all. */
const limit = (n: number): number => (n <= 1 ? 0 : Math.floor(n / 2));

const isLetter = (ch: string): boolean => /[\p{L}\p{N}]/u.test(ch);

/**
 * The glyph drawn for every character of every word while it is smeared: a derangement of the line's letters (a letter takes another letter's place, by a hash of
 * position and `phase`, and never keeps its own glyph where the line has another to give), and a character that is not a letter (punctuation) as itself.
 */
export function falseLetters(words: readonly (readonly string[])[], phase: number): string[][] {
  const flat = words.flat();
  const at: number[] = [];
  flat.forEach((ch, i) => { if (isLetter(ch)) at.push(i); });
  const n = at.length;
  const drawn = flat.slice();
  if (n >= 2) {
    const order = at.slice().sort((a, b) => mix(a, phase ^ 0x5bd1) - mix(b, phase ^ 0x5bd1) || a - b);
    // A rotation of the letters through a hashed order: nobody keeps its place.
    for (let k = 0; k < n; k++) drawn[order[k]!] = flat[order[(k + 1) % n]!]!;
    // Two places that hold the same letter swap with another place, if the line has one that fits.
    for (let k = 0; k < n; k++) {
      const p = order[k]!;
      if (drawn[p] !== flat[p]) continue;
      for (let m = 1; m < n; m++) {
        const j = order[(k + m) % n]!;
        if (drawn[j] !== flat[p] && drawn[p] !== flat[j]) { [drawn[p], drawn[j]] = [drawn[j]!, drawn[p]!]; break; }
      }
    }
  }
  let i = 0;
  return words.map((w) => w.map(() => drawn[i++]!));
}

/**
 * For each letter of each word, the slot (0 to `STEPS - 1`) in which it comes nearly into focus, or -1 for a letter that stays a smear. About one
 * letter in six is picked, by a hash of its position and `phase`. In any slot, no more than two neighbouring letters are clear together, and
 * fewer than half of a word's (none of a one-letter word's), so no word is ever whole.
 */
export function pickLetters(words: readonly (readonly string[])[], phase: number): number[][] {
  const out: number[][] = [];
  let at = 0, piece = 0;
  for (const word of words) {
    const slots = word.map(() => -1);
    for (let j = 0; j < word.length; j++) {
      const h = mix(at + j, phase);
      // The slot drifts along the line with the word's place in it, and a little by the hash.
      if (h % 6 === 0) slots[j] = (Math.floor(j / PIECE) + piece * 3 + ((h >>> 8) % 3) + phase) % STEPS;
    }
    piece += Math.ceil(word.length / PIECE);
    // The caps: per slot, no run of three clear letters, and under half the word.
    for (let s = 0; s < STEPS; s++) {
      let run = 0, clear = 0;
      for (let j = 0; j < word.length; j++) {
        if (slots[j] !== s) { run = 0; continue; }
        if (run >= 2 || clear >= limit(word.length)) { slots[j] = -1; run = 0; continue; }
        run++;
        clear++;
      }
    }
    out.push(slots);
    at += word.length;
  }
  return out;
}

/**
 * Fills `el` with the muffled caption of `text` (already in the player's language): a span a word, a span a letter. `label` is what a screen
 * reader says in place of the hidden words. With `animate` false (reduced motion, calm flashing) every letter stays a smear.
 */
export function buildMuffled(el: HTMLElement, text: string, label: string, animate: boolean): void {
  const words = wordsOf(text);
  const phase = phaseOf(text);
  const slots = animate ? pickLetters(words, phase) : words.map((w) => w.map(() => -1));
  const drawn = falseLetters(words, phase);
  el.textContent = "";
  words.forEach((word, i) => {
    if (i > 0) el.append(" ");
    const span = document.createElement("span");
    span.className = "mw";
    word.forEach((letter, j) => {
      const l = document.createElement("span");
      const own = isLetter(letter);
      // A mark that is not a letter has no other glyph to cross-fade to: it stays a smear.
      const slot = own ? slots[i]![j]! : -1;
      l.className = (slot < 0 ? "ml" : "ml up s" + slot) + (own ? "" : " mp");
      l.setAttribute("aria-hidden", "true");
      l.setAttribute("data-f", drawn[i]![j]!);
      const glyph = document.createElement("span");
      glyph.className = "mt";
      glyph.textContent = letter;
      l.append(glyph);
      span.append(l);
    });
    el.append(span);
  });
  el.classList.add("muffled");
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", label);
}

/** Puts `el` back to an ordinary caption. */
export function clearMuffled(el: HTMLElement): void {
  el.classList.remove("muffled");
  el.removeAttribute("role");
  el.removeAttribute("aria-label");
}

/** The stylesheet text of the variant, for the HUD's own sheet. */
export const MUFFLED_CSS = `
.walk-hud .heard.muffled .mw { white-space: nowrap; }
.walk-hud .heard.muffled .ml { display: inline-block; position: relative; }
.walk-hud .heard.muffled .ml .mt { display: inline-block; opacity: 0; filter: blur(.015em); }
.walk-hud .heard.muffled .ml::before { content: attr(data-f); position: absolute; left: 50%; top: 0; transform: translateX(-50%); filter: blur(.16em); opacity: .55; }
.walk-hud .heard.muffled .ml.mp .mt { opacity: .55; filter: blur(.16em); }
.walk-hud .heard.muffled .ml.mp::before { content: none; }
.walk-hud .heard.muffled .ml.up .mt { animation: ml-true 3s ease-in-out infinite backwards; }
.walk-hud .heard.muffled .ml.up::before { animation: ml-false 3s ease-in-out infinite backwards; }
${Array.from({ length: STEPS }, (_, s) => `.walk-hud .heard.muffled .ml.s${s}, .walk-hud .heard.muffled .ml.s${s}::before, .walk-hud .heard.muffled .ml.s${s} .mt { animation-delay: ${s * 0.5}s; }`).join("\n")}
@keyframes ml-true {
  0%, 3%, 18%, 100% { opacity: 0; }
  6%, 14% { opacity: 1; }
}
@keyframes ml-false {
  0%, 3%, 18%, 100% { opacity: .55; }
  6%, 14% { opacity: 0; }
}
@media (prefers-reduced-motion: reduce) { .walk-hud .heard.muffled .ml.up .mt, .walk-hud .heard.muffled .ml.up::before { animation: none; } }
`;
