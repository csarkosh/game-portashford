import type { CASE } from "./case.js";
import type { Descent } from "../../../sim/forest/descent.js";
import { mineCaption } from "./captions.js";
import { RACE, REVEAL, RIDE } from "./race.js";
import { GUARDS, SNEAK } from "./stealth.js";
import { MINE_THOUGHTS as T, MINE_SOUNDS } from "./words.js";

// A single internal voice, independent of captions for sounds and controls.
// Skip a missed observation instead of queuing it for the wrong room.
export const mineThought = { line: null as string | null, left: 0, elapsed: 0, rest: 0, beat: 0, omen: false };

/** The beats of the two lines said on entering a watched room: each falls between the thought before its room and the one said midway through it. */
const ENTER_FIRST = 4.5;
const ENTER_SECOND = 7.5;

export function resetThoughts(): void {
  const m = mineThought;
  m.line = null;
  m.left = m.elapsed = m.beat = 0;
  m.rest = 0.65;
  m.omen = false;
}

function say(beat: number, line: string, duration = 3.6): void {
  const m = mineThought;
  m.beat = beat;
  m.line = line;
  m.elapsed = 0;
  m.left = duration;
  m.rest = duration + 3.8;
}

// Wait for the cut to finish. The player can retry immediately.
export function rememberLoss(): void {
  say(10, T.lost, 2.6);
}

export function stepThoughts(c: typeof CASE, work: Descent, facing: number, dt: number): void {
  if (c.visit !== 1 || dt <= 0) return;
  const m = mineThought;
  if (m.line) m.elapsed += dt;
  if (m.left > 0 && (m.left -= dt) <= 0) m.line = null;
  m.rest -= dt;
  if (RACE.phase === RIDE) {
    // The standalone victory plays this take in the two-person exchange.
    if (!work.finale && RACE.time >= 6.1 && m.beat < 11) say(11, T.sun, 2.6);
    return;
  }
  if ((RACE.phase && RACE.phase !== REVEAL) || SNEAK.caught > 0 || SNEAK.warning) {
    m.line = null;
    return;
  }
  const s = c.at[0]!, d = c.at[1]!;
  if (c.opened === 3) {
    const lift = work.landings[3]!;
    const near = Math.abs(d - lift.d) < 2.5 && Math.abs(s - lift.s) < 9;
    if (m.beat < 10 && (RACE.phase === REVEAL || (near && facing > 0.7 && SNEAK.room < 0))) say(10, T.leave, 3.15);
    if (m.beat >= 10) return;
  }
  const cry = m.beat > 0 && mineCaption.line === MINE_SOUNDS.cry;
  // The first time the mine turns green she says what it means, once, whatever else was due: it is the rule of the game.
  if (!m.omen && c.omen > 0.3 && SNEAK.room < 0 && !m.line) {
    m.omen = true;
    say(m.beat, T.omen, 3.2);
    return;
  }
  if (SNEAK.room >= 0) {
    if (SNEAK.departing || cry) return;
    const first = SNEAK.room === 0;
    // As the lights come back on the figure she says what the room asks of her, whatever was said last: it is the one
    // line that tells a player this room is crossed unseen. What she thinks of it waits for the far half of the room.
    if (m.beat < (first ? ENTER_FIRST : ENTER_SECOND)) {
      if (SNEAK.fade > 0.6 && !m.line) say(first ? ENTER_FIRST : ENTER_SECOND, first ? T.sneak : T.again, 2.8);
      return;
    }
    const v = work.vaults[GUARDS[SNEAK.room]!]!;
    if (m.rest <= 2 && m.beat < (first ? 5 : 8) && (s - v.s) * v.dir >= 0) say(first ? 5 : 8, first ? T.hide : T.step);
    return;
  }
  if (m.rest > 0 || cry) return;
  if (c.opened === 0) {
    if (!m.beat) {
      say(1, T.goal, 4.2);
      m.rest = 6.1;
    } else if (m.beat === 2 && mineCaption.line === MINE_SOUNDS.step) say(3, T.steps);
    else if (m.beat < 2 && c.progress >= 15 && c.station < 0) say(2, T.morning);
  } else if (c.opened === 1 && m.beat < 4 && c.water > 0.4) {
    say(4, T.rift);
  } else if (c.opened === 2 && m.beat < 6 && (SNEAK.cleared & 1) && c.station < 0) {
    say(6, T.heavy);
  } else if (c.opened === 3 && m.beat < 7 && c.water > 0.45) {
    say(7, T.light);
  }
}
