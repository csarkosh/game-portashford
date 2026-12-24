import { afterEach, describe, expect, it, vi } from "vitest";
import { StandInElement, asHtml, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { flashChoice } from "../../src/game/flashing.js";
import { MUFFLED_CSS, MUFFLED_LABEL, STEPS, buildMuffled, falseLetters, phaseOf, pickLetters, wordsOf } from "../../src/game/muffledCaption.js";
import { useCaptionTone } from "../../src/game/captionTone.js";
import { ascentCaptionTone } from "../../src/ascent/captions.js";
import { MEMORY_LINES } from "../../src/game/coldOpen/memories.js";
import { THOUGHTS } from "../../src/game/coldOpen/words.js";
import { createWalkHud } from "../../src/hud.js";
import { setLanguage } from "../../src/i18n/tr.js";

afterEach(() => {
  useCaptionTone(null);
  setLanguage("en", null);
  vi.restoreAllMocks();
});

const LINES = [...MEMORY_LINES.map((l) => THOUGHTS[l.cue]!), "I", "A I a", "Hello, I am here and so are you, little one.", "家に帰ろう。もうすぐだよ。ここにいるよ、ずっと。"];

describe("the muffled caption's letter picker", () => {
  it("never clears a whole word or a one-letter word, never more than two neighbours at once, and is the same for the same phase", () => {
    for (const line of LINES) for (let phase = 0; phase < 997; phase += 7) {
      const words = wordsOf(line), picked = pickLetters(words, phase);
      expect(pickLetters(words, phase)).toEqual(picked);
      picked.forEach((slots, i) => {
        const n = words[i]!.length;
        expect(slots).toHaveLength(n);
        for (let s = 0; s < STEPS; s++) {
          const clear = slots.filter((x) => x === s).length;
          expect(clear, `${line} phase ${phase} word ${i} slot ${s}`).toBeLessThan(n);
          expect(clear * 2).toBeLessThanOrEqual(n);
          expect(slots.join(",")).not.toMatch(new RegExp(`(?:^|,)${s},${s},${s}(?:,|$)`));
        }
        for (const x of slots) expect(x).toBeGreaterThanOrEqual(-1);
        for (const x of slots) expect(x).toBeLessThan(STEPS);
        if (n === 1) expect(slots).toEqual([-1]);
      });
    }
  });

  it("picks about one letter in six, a different few for another phase, and surfaces them along the line", () => {
    const line = THOUGHTS[MEMORY_LINES[1].cue]!, words = wordsOf(line);
    let picked = 0, all = 0;
    const seen = new Set<string>();
    for (let phase = 0; phase < 400; phase++) {
      const slots = pickLetters(words, phase).flat();
      picked += slots.filter((x) => x >= 0).length;
      all += slots.length;
      seen.add(slots.join(","));
    }
    expect(picked / all).toBeGreaterThan(0.08);
    expect(picked / all).toBeLessThan(0.2);
    expect(seen.size).toBeGreaterThan(100);
    expect(phaseOf(line)).toBe(phaseOf(line));
    expect(phaseOf(line)).not.toBe(phaseOf(THOUGHTS[MEMORY_LINES[0].cue]!));
  });
});

describe("what a smeared letter shows", () => {
  const isLetter = (ch: string) => /[\p{L}\p{N}]/u.test(ch);
  it("is another letter of the same line, never its own where the line has another, with punctuation left where it is", () => {
    for (const line of LINES) for (let phase = 0; phase < 997; phase += 13) {
      const words = wordsOf(line), drawn = falseLetters(words, phase);
      expect(falseLetters(words, phase)).toEqual(drawn);
      const flat = words.flat(), shown = drawn.flat();
      expect(shown).toHaveLength(flat.length);
      const letters = flat.filter(isLetter);
      // The same letters, moved about: a derangement of the line's letters.
      expect(shown.filter(isLetter).slice().sort()).toEqual(letters.slice().sort());
      flat.forEach((ch, i) => {
        if (!isLetter(ch)) expect(shown[i]).toBe(ch);
        else if (new Set(letters).size > 1) expect(shown[i], `${line} phase ${phase} at ${i}`).not.toBe(ch);
      });
    }
  });

  it("differs from phase to phase, and a line of one letter, or of one kind of letter, has nothing else to give", () => {
    const words = wordsOf("We love you.");
    expect(new Set(Array.from({ length: 50 }, (_, p) => falseLetters(words, p).flat().join(""))).size).toBeGreaterThan(20);
    expect(falseLetters(wordsOf("I"), 3)).toEqual([["I"]]);
    expect(falseLetters(wordsOf("aaa a"), 3)).toEqual([["a", "a", "a"], ["a"]]);
  });
});

describe("the muffled caption's markup", () => {
  const made = () => {
    const doc = installStandInDom();
    const el = doc.createElement("div");
    doc.body.append(el);
    return el;
  };
  const letters = (el: StandInElement) => el.descendants().filter((e) => e.className.split(" ").includes("ml"));

  it("keeps the real words in spans hidden from a screen reader, which reads a short label", () => {
    const el = made();
    buildMuffled(asHtml(el), "We love you. You're always welcome here.", "A muffled voice", true);
    expect(el.getAttribute("aria-label")).toBe("A muffled voice");
    expect(el.getAttribute("role")).toBe("img");
    expect(el.textContent).toBe("We love you. You're always welcome here.");
    expect(letters(el)).toHaveLength("We love you. You're always welcome here.".replace(/ /g, "").length);
    for (const l of letters(el)) expect(l.getAttribute("aria-hidden")).toBe("true");
    expect(el.querySelectorAll("span.mw")).toHaveLength(7);
    expect(letters(el).some((l) => l.className.includes(" up "))).toBe(true);
  });

  it("gives every smeared letter another letter's glyph, and a surfacing one its true glyph, both in the same span (one width, no reflow)", () => {
    const line = "We love you. You're always welcome here.";
    const el = made();
    buildMuffled(asHtml(el), line, "A muffled voice", true);
    const words = wordsOf(line), drawn = falseLetters(words, phaseOf(line)).flat(), flat = words.flat();
    const spans = letters(el);
    expect(spans).toHaveLength(flat.length);
    spans.forEach((l, i) => {
      // The true glyph is in the span's one child (it holds the width and is what a copy gives); the false one is its `data-f`.
      expect(l.children.filter((c) => c.className === "mt")).toHaveLength(1);
      expect(l.textContent).toBe(flat[i]);
      expect(l.getAttribute("data-f")).toBe(drawn[i]);
      if (/\p{L}/u.test(flat[i]!)) expect(l.getAttribute("data-f")).not.toBe(flat[i]);
      // Marks are never picked to surface.
      if (!/\p{L}/u.test(flat[i]!)) expect(l.className.includes("up")).toBe(false);
    });
  });

  it("is a still smear with reduced motion: no letter surfaces", () => {
    const el = made();
    buildMuffled(asHtml(el), "We love you. You're always welcome here.", "A muffled voice", false);
    expect(letters(el).some((l) => l.className.includes("up"))).toBe(false);
    expect(el.textContent).toBe("We love you. You're always welcome here.");
  });

  it("drives the surfacing by classes and opacity and filter only", () => {
    expect(MUFFLED_CSS).toContain("filter: blur(.16em)");
    expect(MUFFLED_CSS).not.toContain("blur(.13em)");
    // Only opacity moves in the surfacing: a letter's place and size are the same smeared or clear.
    const frames = [...MUFFLED_CSS.matchAll(/@keyframes [\w-]+ \{([\s\S]*?)\n\}/g)].map((m) => m[1]!);
    expect(frames).toHaveLength(2);
    for (const body of frames) expect(body.replace(/\{[^}]*\}/g, (b) => b.replace(/opacity:\s*[\d.]+;?/g, ""))).not.toMatch(/\b(width|height|margin|padding|top|left|transform|filter)\s*:/);
    expect(MUFFLED_CSS).toContain("prefers-reduced-motion");
  });
});

describe("the walk HUD's muffled caption", () => {
  const hud = () => {
    const doc = installStandInDom();
    const container = doc.createElement("div");
    doc.body.append(container);
    return { container, hud: createWalkHud(asHtml(container), { onPause: () => undefined }) };
  };

  it("wears the same framed look as her own caption, and goes back to a plain one", () => {
    useCaptionTone(ascentCaptionTone);
    vi.spyOn(flashChoice, "calm").mockReturnValue(false);
    setLanguage("en", { words: { [MUFFLED_LABEL]: "Eine gedämpfte Stimme" } });
    const { container, hud: h } = hud();
    const heard = container.querySelectorAll("div.heard")[1]!;
    const line = THOUGHTS[MEMORY_LINES[0].cue]!;
    h.setHeard(line, false, true);
    expect(heard.classList.contains("mine-line")).toBe(true);
    expect(heard.classList.contains("muffled")).toBe(true);
    expect(heard.getAttribute("aria-label")).toBe("Eine gedämpfte Stimme");
    expect(heard.textContent).toBe(line);
    h.setHeard(THOUGHTS[6]!);
    expect(heard.classList.contains("muffled")).toBe(false);
    expect(heard.getAttribute("aria-label")).toBeNull();
    expect(heard.descendants().length).toBe(0);
    expect(heard.textContent).toBe(THOUGHTS[6]);
    h.dispose();
  });

  it("is still under the calm choice", () => {
    useCaptionTone(ascentCaptionTone);
    vi.spyOn(flashChoice, "calm").mockReturnValue(true);
    const { container, hud: h } = hud();
    const heard = container.querySelectorAll("div.heard")[1]!;
    h.setHeard(THOUGHTS[MEMORY_LINES[1].cue]!, false, true);
    expect(heard.descendants().some((e) => e.className.includes("up"))).toBe(false);
    h.dispose();
  });
});
