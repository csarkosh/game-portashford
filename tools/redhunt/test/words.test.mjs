import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { catalog } from "../../../client/src/i18n/catalog.ts";
import { setLanguage, tr, trf } from "../../../client/src/i18n/tr.ts";
import { redCaptionTone } from "../../../client/src/redhunt/captions.ts";
import { GOAL_MEND, RED_WARNINGS, RED_CAPTIONS, RED_CLUES, RED_WORDS, goalLine, redLine } from "../../../client/src/game/redhunt/words.ts";
import { script } from "../../../client/src/wood/story.ts";
import * as W from "../../../client/src/wood/world/words.ts";
import { Run } from "../../../client/src/wood/world/run.ts";
import { actionsFor, apply, newProgress } from "../../../client/src/wood/world/progress.ts";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { pointerFeed } from "../../../client/src/game/redhunt/frame.ts";

const IDS = ["de", "es", "fr", "ja", "ko", "ru", "zh-Hans"];
const tableOf = (id) => JSON.parse(readFileSync(new URL(`../../../client/src/i18n/tables/${id}.json`, import.meta.url), "utf8"));
const TABLES = Object.fromEntries(IDS.map((id) => [id, tableOf(id)]));
const CATALOG = catalog();
const MAIN = CATALOG.filter((e) => e.kind !== "sign-pattern" && e.talk !== true);
const MINE = [...RED_WORDS.map((text) => ({ text, kind: "ui" })), ...RED_CLUES.map((text) => ({ text, kind: "subtitle" })), ...RED_CAPTIONS.map((text) => ({ text, kind: "subtitle" }))];
const slots = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

// The client's own table test (`client/test/i18n/tables.test.ts`) measures a string by its letters; this is its measure, for these strings.
function ems(s) {
  let w = 0;
  for (const ch of s) {
    if (/[ᄀ-ᇿ⺀-鿿가-힯豈-﫿＀-￯]/u.test(ch)) w += 1;
    else if (/\p{Lu}/u.test(ch)) w += 0.7;
    else if (ch === " ") w += 0.3;
    else w += 0.55;
  }
  return w;
}
const wrapped = (s, box) => Math.ceil((ems(s) * 1.12) / box);

afterEach(() => setLanguage("en", null));

describe("the catalog", () => {
  it("holds every string of the episode once, as a ui line or a subtitle", () => {
    for (const { text, kind } of MINE) {
      const found = CATALOG.filter((e) => e.text === text);
      expect(found.map((e) => e.kind), text).toEqual([kind]);
    }
    expect(new Set(MINE.map((e) => e.text)).size).toBe(MINE.length);
  });

  it("lists every label the world can make, as the fixed string or the goal template", () => {
    const labels = new Set();
    for (let seed = 1; seed <= 60; seed++) {
      const run = new Run({ seed });
      const progress = { ...run.progress };
      for (const read of [false, true])
        for (const records of [0, 7])
          for (const tools of [0, 3])
            for (const stage of [0, 1, 2])
              for (const a of actionsFor(run.world, { ...progress, read, records, tools, gates: 0, stages: [stage, stage, stage] })) labels.add(a.label);
    }
    expect(labels.size).toBeGreaterThan(15);
    for (const label of labels) expect(RED_WORDS, label).toContain(label);
    for (const goal of [W.GOAL_LIFT, W.GOAL_ANSWER]) expect(RED_WORDS).toContain(goal);
  }, 120000);

  it("every line a run can say is in the catalog, and in all seven tables", () => {
    const said = new Set();
    // Plays each world through, trying every action at every step (right and wrong) and following the first one that moves on.
    for (let seed = 1; seed <= 60; seed++) {
      const world = makeWorld(seed);
      for (const order of [1, -1]) {
        let progress = newProgress();
        for (let step = 0; step < 120; step++) {
          const actions = actionsFor(world, progress);
          for (const a of actions) said.add(apply(world, progress, a).words);
          const moves = actions.map((a) => apply(world, progress, a)).filter((c) => c.cue !== "none" && c.cue !== "wrong" && c.cue !== "answer");
          if (moves.length === 0) break;
          progress = moves[order === 1 ? 0 : moves.length - 1].progress;
        }
      }
    }
    said.delete("");
    expect(said.size).toBeGreaterThan(40);
    const catalogued = new Set(CATALOG.map((e) => e.text));
    expect([...said].filter((t) => !catalogued.has(t))).toEqual([]);
    expect([...said].filter((t) => !RED_CLUES.includes(t))).toEqual([]);
    for (const id of IDS) expect([...said].filter((t) => typeof TABLES[id].words[t] !== "string" || TABLES[id].words[t].trim() === ""), id).toEqual([]);
    // Every phone line too (the phone is lifted, listened to and answered through `apply` as well).
    for (const t of [W.PHONE_LIFT, W.PHONE_ANSWER, W.phoneDead(1), W.phoneDead(2), W.phoneDead(3)]) expect(RED_CLUES).toContain(t);
    // The list holds nothing a run cannot say.
    expect(RED_CLUES.filter((t) => !said.has(t) && !t.startsWith("The phone") && !t.startsWith("The old phone") && !t.includes("span"))).toEqual([]);
  }, 120000);

  it("makes the goal line from a template with {n}", () => {
    expect(RED_WORDS).toContain(GOAL_MEND);
    for (const n of [0, 1, 2]) expect(trf(GOAL_MEND, { n })).toBe(W.goalMend(n));
  });

  it("names every dialogue.yaml line, Mum's in curly quotes", () => {
    expect(RED_CAPTIONS.length).toBe(new Set(Object.keys(script).map(redLine)).size);
    for (const key of Object.keys(script)) {
      const line = redLine(key);
      expect(RED_CAPTIONS).toContain(line);
      if (script[key].speaker === "Mum") expect(line).toBe("“" + script[key].text + "”");
      else expect(line).toBe(script[key].text);
    }
  });
});

describe.each(IDS)("the %s table", (id) => {
  const words = TABLES[id].words;

  it("has a non-empty translation for every string the episode adds", () => {
    expect(MINE.filter(({ text }) => typeof words[text] !== "string" || words[text].trim() === "").map((e) => e.text)).toEqual([]);
  });

  it("holds nothing the catalog does not (no stale key)", () => {
    const known = new Set(MAIN.map((e) => e.text));
    expect(Object.keys(words).filter((k) => !known.has(k))).toEqual([]);
  });

  it("keeps every slot, and adds none", () => {
    for (const { text } of MINE) expect(slots(words[text]), text).toEqual(slots(text));
  });

  it("wraps a heard line in brackets (none of these is one) and keeps Mum's quotes", () => {
    for (const { text, kind } of MINE) {
      if (kind === "heard") expect(words[text]).toMatch(/^\[.*\]$/u);
      if (text.startsWith("“")) expect(words[text], text).toMatch(/^[„“«「‘]|^« /u);
    }
  });

  it("fits where each string is shown", () => {
    const over = [];
    for (const { text, kind } of MINE) {
      const said = words[text];
      if (kind === "subtitle" && wrapped(said, 28) > Math.max(2, wrapped(text, 28) + 1)) over.push(text + " -> " + said);
      if (kind === "ui" && ems(said) > Math.max(14, ems(text) * 2)) over.push(text + " -> " + said);
    }
    expect(over).toEqual([]);
  });
});

describe("the lookup", () => {
  it("redLine is the English key, looked up through tr() at show time: a language change changes the shown text", () => {
    const key = redLine("shadow1");
    expect(key).toBe(script.shadow1.text);
    setLanguage("de", TABLES.de);
    const german = tr(key);
    setLanguage("es", TABLES.es);
    const spanish = tr(key);
    expect(german).toBe("Du hast es versprochen.");
    expect(spanish).toBe("Lo prometiste.");
    expect(redLine("shadow1")).toBe(key);
    setLanguage("en", null);
    expect(tr(key)).toBe(key);
  });

  it("the goal line is translated as a template and filled after", () => {
    const run = new Run({ seed: 7 });
    run.progress = { ...run.progress, read: true };
    expect(run.goal).toBe(W.goalMend(0));
    expect(pointerFeed(run).title).toBe("Mend the line · 0 / 3");
    setLanguage("de", TABLES.de);
    expect(goalLine(W.goalMend(2))).toBe("Leitung flicken · 2 / 3");
    expect(pointerFeed(run).title).toBe("Leitung flicken · 0 / 3");
    expect(goalLine(W.GOAL_ANSWER)).toBe("Ans Telefon gehen");
    setLanguage("ja", TABLES.ja);
    expect(goalLine(W.goalMend(1))).toBe("回線を直す · 1 / 3");
  });

  it("a label is translated by its own entry", () => {
    setLanguage("fr", TABLES.fr);
    expect(tr(W.sluiceLabel(1))).toBe("Fermer la deuxième vanne");
  });
});

describe("the captions' tones", () => {
  it("every caption has a tone or is plain: Mum and the thoughts plain, whispers dread, the last whisper danger", () => {
    for (const key of Object.keys(script)) {
      const tone = redCaptionTone(redLine(key));
      const whisper = script[key].speaker === "Shadows";
      expect(tone, key).toBe(!whisper ? "plain" : key === "shadow4" ? "danger" : "dread");
    }
    // The prompts wear the framed look too, plain; the hunt's warnings danger; a line the episode never shows has none.
    expect(RED_WORDS.filter((w) => !RED_WARNINGS.includes(w)).map(redCaptionTone).every((t) => t === "plain")).toBe(true);
    expect(RED_WARNINGS.map(redCaptionTone)).toEqual(["danger", "danger", "danger"]);
    expect(redCaptionTone("A line nobody says")).toBeNull();
  });
});
