/**
 * When The Red Hunt's story is said: a pure scheduler. It is fed each frame the run's cues and the frame's seconds and answers with the
 * lines to caption this frame (`Said`: a script key and how long to show it). It has no clock but those seconds, no DOM and no
 * randomness; what varies (which repair line, which whisper) is chosen from the seed as the live hunt (`wood/hunt.ts`) does.
 *
 * What is said, and when, as the live hunt says it (its numbers win wherever the brief and it differ):
 * - `arrival`, 4.5 s, once the player stands within `ARRIVAL_WITHIN` of the tower and the phone's first ring (0.65 s into the game, then every 4.25 s) has ended (`phoneRingSeconds`); then a
 *   `phoneReminderN` (4.5 s) at a ring at least 11 s after the last ring's start or the line, while the phone is still down and no hunt runs;
 * - on lifting the phone: `phoneHello` 0.55 s after, `phonePower` at 3.2 s (`pickupPowerAt`), and on arrival at the locked site the line
 *   of the barred place (`millLocked`, `yardLocked`, `wellLocked`);
 * - on a mended span: `repairFinal` (the seed) or `repairNext` (the seed and the spans mended) for 4.35 s; the phone rings again 4.35 s after the last;
 * - after the phone's first lift, a player walking away from the objective hears an `offTrackN` (3.8 s, 2.75 s and 5 m of straying, 14 s
 *   apart, the three in turn) until they are within 3.2 m of it or do any work;
 * - `return` (4.1 s) at a ring while all three are mended and no hunt runs, for a run first seen with all three mended or a hunt cleared
 *   with all three mended;
 * - the shadows' `shadowN` whispers (3.2 s) while a hunt is on: the first 1.5 s after the toll, then every 8 s;
 * - the final call: each line of `dialogue.yaml` that has an `at`, that many seconds after the phone is answered.
 *
 * A filler line (a reminder, an off-track, `return`) is dropped while a hunt runs or an objective line is still on screen.
 * A death is a new `Run` with the same world: the arrival and the reminders are not repeated (they need the phone down), the off-track
 * cycle starts again and nothing pending is kept; a new game is `reset()`.
 */
import { leavesOf } from "./gates.js";
import { phoneRingSeconds } from "../../wood/region.js";
import { script } from "../../wood/story.js";
import { mended } from "../../wood/world/progress.js";
import type { Run } from "../../wood/world/run.js";
import type { ScriptKey } from "./words.js";

export type Said = { key: ScriptKey; seconds: number } |
  { key:"sexton"; clip:2|4|6|7; seconds:number; x:number; z:number };

// The live hunt's (`wood/hunt.ts`: `pickupPowerAt`, `pickupTurnAt`), copied so the live game's module is not pulled in.
const HELLO_AT = 0.55;
const POWER_AT = 3.2;
const TURN_AT = 5.35;
const LOCKED_SECONDS = 4.9;
/** The player says they must answer once they stand this near the tower, metres (the live game starts them 19 m from it). */
export const ARRIVAL_WITHIN = 16;
const RING_FIRST = 0.65;
const RING_EVERY = 4.25;
const RING_AFTER_LAST = 4.35;
const REMINDER_EVERY = 11;
const OFF_AFTER = 2.75;
const OFF_METRES = 5;
const OFF_EVERY = 14;
const NEAR = 3.2;
const WHISPER_FIRST = 1.5;
const WHISPER_EVERY = 8;
const LAST_CALL_LINE = 5;

const REMINDERS: ScriptKey[] = ["phoneReminder1", "phoneReminder2", "phoneReminder3"];
const OFF_TRACK: ScriptKey[] = ["offTrack1", "offTrack2", "offTrack3"];
const NEXT: ScriptKey[] = ["repairNext1", "repairNext2", "repairNext3"];
const FINAL: ScriptKey[] = ["repairFinal1", "repairFinal2", "repairFinal3"];
const LOCKED: ScriptKey[] = ["millLocked", "wellLocked", "yardLocked"];
const WHISPERS = (Object.keys(script) as ScriptKey[]).filter(k=>script[k].speaker==="Shadows");
/** The final call's lines in the order they come, with their seconds after the answer. */
const CALL = (Object.keys(script) as ScriptKey[])
  .filter((key) => script[key].at !== undefined)
  .map((key) => ({ key, at: script[key].at! }))
  .sort((a, b) => a.at - b.at);

const wrap = (n: number, of: number): number => ((n % of) + of) % of;
const spans = (n: number): number => (n & 1) + ((n >> 1) & 1) + ((n >> 2) & 1);

type Due = { at: number; key: ScriptKey; seconds: number; objective: boolean };

export function createSpeech(seed: number): { feed(cues: readonly string[], run: Run, dt: number): Said[]; reset(seed?: number): void; rang(): boolean } {
  let mine = seed;
  let time = 0;
  let current: Run | null = null;
  // The line on screen: until when, and whether it is an objective (which fillers wait out).
  let until = 0;
  let objective = false;
  let due: Due[] = [];
  let nextRing = Infinity;
  let ringStarted = -Infinity;
  let reminders = 0;
  let nextReminder = 0;
  let lifted = false;
  let guiding = false;
  let strayTime = 0;
  let strayMetres = 0;
  let nextOffTrack = 0;
  let offLine = 0;
  let sawLock = false;
  let returning = false;
  let whisperAt = Infinity;
  let whispers = 0, sextonAt = Infinity, lastClip = 0;
  let from: { x: number; z: number } | null = null;
  let rang = false;

  function reset(next = mine): void {
    mine = next;
    time = 0;
    current = null;
    until = 0;
    objective = false;
    due = [];
    nextRing = Infinity;
    ringStarted = -Infinity;
    reminders = 0;
    nextReminder = 0;
    lifted = false;
    guiding = false;
    strayTime = strayMetres = 0;
    nextOffTrack = 0;
    offLine = 0;
    sawLock = false;
    returning = false;
    whisperAt = Infinity;
    whispers = lastClip = 0;
    sextonAt = Infinity;
    from = null;
  }

  /** A run the scheduler has not seen: the first of a game, or the one a death makes (same world, nothing pending kept). */
  function meet(run: Run): void {
    const first = current === null;
    current = run;
    due = [];
    whisperAt = Infinity;
    guiding = false;
    strayTime = strayMetres = 0;
    offLine = 0;
    from = null;
    lifted = run.progress.read;
    if (lifted) reminders = 1;
    const all = spans(mended(run.world, run.progress)) === 3;
    returning = all;
    nextRing = !lifted || all ? time + RING_FIRST : Infinity;
    if (first) ringStarted = -Infinity;
  }

  function feed(cues: readonly string[], run: Run, dt: number): Said[] {
    const out: Said[] = [];
    rang = false;
    if (run !== current) meet(run);
    if (Number.isFinite(dt) && dt > 0) time += dt;
    const hunt = run.bell.active;

    const say = (key: ScriptKey, seconds: number, asObjective = false): void => {
      if (!asObjective && (hunt || (objective && time < until))) return;
      objective = asObjective;
      until = time + seconds;
      out.push({ key, seconds });
    };
    const later = (after: number, key: ScriptKey, seconds: number, asObjective = false): void => {
      due.push({ at: time + after, key, seconds, objective: asObjective });
    };

    for (const cue of cues) {
      if (cue === "toll") {
        whisperAt = Math.min(whisperAt, time + WHISPER_FIRST);
        sextonAt = time + 5.05;
      }
      else if (cue === "clear") {
        whisperAt = Infinity;
        sextonAt = Infinity;
        if (spans(mended(run.world, run.progress)) === 3) returning = true;
      } else if (cue === "read" && !lifted && run.progress.read) {
        // The phone is lifted for the first time: no more ringing, the guide to the first repair begins.
        lifted = true;
        nextRing = Infinity;
        ringStarted = -Infinity;
        guiding = true;
        from = null;
        later(HELLO_AT, "phoneHello", POWER_AT - HELLO_AT, true);
        later(POWER_AT, "phonePower", TURN_AT - POWER_AT, true);
        nextOffTrack = time + TURN_AT + 1.2;
      } else if (cue === "connect") {
        guiding = false;
        const count = spans(mended(run.world, run.progress));
        if (count === 3) {
          say(FINAL[wrap(mine - 1, 3)]!, 4.35, true);
          nextRing = time + RING_AFTER_LAST;
        } else say(NEXT[wrap(mine + count - 2, 3)]!, 4.35, true);
      } else if (cue === "answer") {
        due = [];
        whisperAt = Infinity;
        for (let i = 0; i < CALL.length; i++) {
          const { key, at } = CALL[i]!;
          const next = CALL[i + 1];
          later(at, key, next === undefined ? LAST_CALL_LINE : next.at - at, true);
        }
      } else if (cue === "work" || cue === "tool" || cue === "gate" || (cue === "read" && lifted)) guiding = false;
    }

    // Lines that were waiting for their moment.
    if (due.length > 0) {
      const ready = due.filter((d) => d.at <= time).sort((a, b) => a.at - b.at);
      due = due.filter((d) => d.at > time);
      for (const d of ready) say(d.key, d.seconds, d.objective);
    }

    if (run.phase === "walk") {
      if (run.progress.read && !lifted) {
        lifted=true;
        nextRing=Infinity;
        due=[];
      }
      if (lifted && !sawLock && !hunt && time >= until && run.progress.gates===0 && run.progress.tools!==3) {
        const area=run.world.areas[run.world.barred];
        const entry=leavesOf(run.world).find(g=>g.kind==="locked" && g.tool===0)!.mid;
        if (Math.hypot(run.player.x-entry.x,run.player.z-entry.z)<5.5) {
          say(LOCKED[area.index]!,LOCKED_SECONDS);
          sawLock=true;
        }
      }
      // The phone: rings, the arrival once the first has ended, reminders at later rings, and the thought of answering.
      if (time >= nextRing) {
        ringStarted = time;
        rang = true;
        if (reminders > 0 && !hunt && !lifted && time >= Math.max(until, nextReminder)) {
          say(REMINDERS[(reminders - 1) % REMINDERS.length]!, 4.5);
          reminders++;
          nextReminder = time + REMINDER_EVERY;
        }
        if (!hunt && returning && time >= until) {
          say("return", 4.1);
          returning = false;
        }
        nextRing = time + RING_EVERY;
      }
      // Not until the player has come up the path and stands by the church: the ring is heard through the wood long before anyone says why.
      const by = Math.hypot(run.player.x - run.world.tower.x, run.player.z - run.world.tower.z) <= ARRIVAL_WITHIN;
      if (by && !lifted && !hunt && reminders === 0 && Number.isFinite(ringStarted) && time - ringStarted >= phoneRingSeconds) {
        say("arrival", 4.5);
        reminders = 1;
        nextReminder = ringStarted + REMINDER_EVERY;
      }
      // The shadows, while a hunt is on.
      if (hunt && time >= whisperAt && time >= until) {
        // Coprime stride through all twelve, including across bells and retries.
        say(WHISPERS[wrap(mine + 5*whispers, WHISPERS.length)]!, 3.2, true);
        whispers++;
        whisperAt = time + WHISPER_EVERY;
      }
      if (hunt && !run.safe && time>=sextonAt && time>=until && whisperAt-time>3.3) {
        let near=null, distance=29;
        for(const m of run.monsters){
          const d=Math.hypot(m.x-run.player.x,m.z-run.player.z);
          if(m.age>0.8 && d<distance){distance=d;near=m}
        }
        if(near){
          const courtyard=Math.hypot(run.player.x-run.world.tower.x,run.player.z-run.world.tower.z)<44;
          const pick=courtyard?2:distance<8?7:4;
          const clip=pick===lastClip?6:pick;
          out.push({key:"sexton",clip,seconds:3.2,x:near.x,z:near.z});
          lastClip=clip;
          until=time+3.2;
          sextonAt=time+14;
        }
      }
      // Walking away from the objective after the first lift.
      const at = { x: run.player.x, z: run.player.z };
      if (guiding && !hunt && !run.bell.warned && from !== null && dt > 0) {
        const moved = Math.hypot(at.x - from.x, at.z - from.z);
        const target = run.target;
        const left = Math.hypot(at.x - target.x, at.z - target.z);
        if (left < NEAR) guiding = false;
        else if (moved / dt < 0.25) strayTime = strayMetres = 0;
        else if (Math.hypot(from.x - target.x, from.z - target.z) - left >= moved * 0.25) strayTime = strayMetres = 0;
        else {
          strayTime += dt;
          strayMetres += moved;
          if (strayTime >= OFF_AFTER && strayMetres >= OFF_METRES && time >= Math.max(until, nextOffTrack)) {
            say(OFF_TRACK[offLine]!, 3.8);
            offLine = (offLine + 1) % OFF_TRACK.length;
            nextOffTrack = time + OFF_EVERY;
            strayTime = strayMetres = 0;
          }
        }
      } else {
        strayTime = strayMetres = 0;
      }
      from = at;
    }
    return out;
  }

  // Whether the phone began to ring in the frame `feed` last ran (the ring's own clock is this scheduler's, which the sound reads).
  return { feed, reset, rang: () => rang };
}
