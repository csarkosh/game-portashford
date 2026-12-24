/**
 * Every English string The Red Hunt shows a player outside the shell's own words, as the language tables key them (`i18n/catalog.ts`
 * reads `RED_WORDS` and `RED_CAPTIONS`): the prompts and goal lines of `wood/world/words.ts`, the page's few words of its own, and the
 * captions of the story (`wood/dialogue.yaml`). Nothing here is translated: the HUD does that where a line is shown (`tr`, `trf`).
 *
 * The labels `wood/world/words.ts` builds with a function name an ordinal ("Close the first sluice") or a tool; they are listed here as
 * the fixed strings the world can make (a puzzle has two to four parts, a tool is one of two), so a plain `tr()` of a label finds its
 * entry. The one label with a number in it, the goal line, is a template: `goalLine` fills `{n}` after translation.
 */
import { tr, trf } from "../../i18n/tr.js";
import { script } from "../../wood/story.js";
import * as W from "../../wood/world/words.js";

export type ScriptKey = keyof typeof script;

/** The goal line while the line is being mended, with its slot (`W.goalMend(n)` is this with `{n}` filled). */
export const GOAL_MEND = "Mend the line · {n} / 3";

/** The page's own words: the failed load, the session's name, and the lobby's two lines (`lobby.ts` hands them to the shared lobby). */
export const RED_FAILED = "The wood could not load.";
export const RED_SESSION = "Trail";
export const RED_PAIRED = "Together now. Find the tower together.";
export const RED_TOGETHER = "Invite a friend. Walk the wood together.";

const range = (n: number): number[] => Array.from({ length: n }, (_, i) => i);
const PARTS = range(4); // the most a puzzle has: two to four sluices, pawls or runs
const AREAS = range(3);
const TOOLS = range(2); // the tools and the gates they open

/** The hunt's warnings: a hand has the player; the bell has tolled; a Sexton is close. */
export const WARN_PULLED = "The shadows are pulling you in. Run!";
export const WARN_CHURCH = "Run for the church.";
export const WARN_CLOSE = "It's close. Keep running.";
export const RED_WARNINGS: readonly string[] = [WARN_PULLED, WARN_CHURCH, WARN_CLOSE];

const fixed: string[] = [
  W.GOAL_LIFT, W.GOAL_ANSWER, GOAL_MEND,
  W.PHONE_LABEL_LIFT, W.PHONE_LABEL_LISTEN, W.PHONE_LABEL_ANSWER,
  ...AREAS.map(W.recordLabel),
  ...PARTS.map(W.sluiceLabel), ...PARTS.map(W.pawlLabel), W.DRUM_LABEL, ...PARTS.map(W.runLabel),
  W.SPLICE_LABEL,
  ...TOOLS.map(W.toolLabel), ...TOOLS.map(W.gateLabel),
  RED_FAILED, RED_SESSION, RED_PAIRED, RED_TOGETHER,
  ...RED_WARNINGS,
];

/** The English UI and prompt strings, each once. */
export const RED_WORDS: readonly string[] = [...new Set(fixed)];

/**
 * Every text `Run.line` can hold: what a record says and what each thing the player does answers (`progress.ts`, `apply`). The functions of
 * `wood/world/words.ts` choose among a few fixed strings for the values the generator makes (a puzzle has two to four parts, a hunt of
 * three spans, two tools, two gates, three areas), so each string is listed. `sluiceSet` is called only with the (part, left) pairs a
 * sluice puzzle's order gives: the faulty gate first, then the rest in turn, `left` counting down from `gates - 1`.
 */
const SLUICE_STEPS: readonly (readonly [number, number])[] = (() => {
  const seen = new Map<string, readonly [number, number]>();
  for (const gates of [2, 3, 4])
    for (let fault = 0; fault < gates; fault++) {
      const order = [fault, ...PARTS.filter((i) => i < gates && i !== fault)];
      order.forEach((part, stage) => seen.set(part + ":" + (gates - stage - 1), [part, gates - stage - 1]));
    }
  return [...seen.values()];
})();

const clues: string[] = [
  W.PHONE_LIFT, W.PHONE_ANSWER, ...[1, 2, 3].map(W.phoneDead),
  ...PARTS.map(W.sluiceFault), ...PARTS.map(W.pawlFault), ...PARTS.map(W.traceLine),
  ...SLUICE_STEPS.map(([part, left]) => W.sluiceSet(part, left)), W.SLUICE_WAIT,
  W.PAWL_FREED, ...PARTS.map(W.pawlWrong), ...[1, 2, 3].map((done) => W.drumWound(done, 3)),
  ...PARTS.map(W.runPicked), ...PARTS.map(W.runWrong),
  ...AREAS.map(W.spliceDone), ...TOOLS.map(W.toolTaken), ...TOOLS.map(W.gateOpened),
];

/** The English clue and result lines, each once; they are shown as the player reads them (`clue.ts`). */
export const RED_CLUES: readonly string[] = [...new Set(clues)];

/** The caption of a line of the story: Mum's, heard down the phone, in curly quotes as `wood/story.ts` makes them. */
export function redLine(key: ScriptKey): string {
  const line = script[key];
  return line.speaker === "Mum" ? "“" + line.text + "”" : line.text;
}

/** Every caption of `dialogue.yaml`, each once. */
export const RED_CAPTIONS: readonly string[] = [...new Set((Object.keys(script) as ScriptKey[]).map(redLine))];

const MEND = /^Mend the line · (\d+) \/ 3$/;

/** The goal line in the player's language: the mending template with its number put in after translation, any other line by its entry. */
export function goalLine(goal: string): string {
  const mending = MEND.exec(goal);
  return mending === null ? tr(goal) : trf(GOAL_MEND, { n: mending[1]! });
}
