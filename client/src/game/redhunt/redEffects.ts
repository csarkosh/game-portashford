/**
 * The hunt's effects: what the player hears the world and the hunt do, as the live game mixes them (`wood/sound.ts`, `update`), read off the run each frame
 * instead of off a `Hunt`. The run's cues are the triggers where it has them (`toll`, `clear`, `chain`, `phone`, `gate`, `work`, `tool`, `wrong`, `connect`,
 * `read`, `answer`); what it lacks is told from its state between one frame and the next (a Sexton that was not there, a crowd that grew, a foot that has
 * walked its stride). Every level, rate and delay below is the live game's; where this world is larger than the live one the distances are the world's own
 * (`reach`).
 *
 * - **The phone** rings as `speech.ts`'s clock says (from the start of play until it is lifted, and again after the last repair), from the tower, a thin
 *   ring far off and the whole of it at the phone. A splice's own ring (the `phone` cue) is the same ring. Lifting the phone cuts it and clicks the handset;
 *   answering clicks again.
 * - **The bell** tolls with the hunt (`toll`) and again as it clears (`clear`, unless nobody saw it start), the chain groans before the toll (`chain`); both
 *   come from the tower's side, with a second, fainter copy off the other. The Sexton bellows toward where it stands as the hunt begins, and a flanking one
 *   bellows where it appears. The shadows rise with a low rustle as the hunt begins and as each wave comes up.
 * - **The walk**: a step each 1.33 m (1.91 m at a sprint) on soil, on wood by the tower, each with the brush of the undergrowth; a twig every 6 to 15 s; a
 *   Sexton's feet every 2.05 m it covers, as near as it is.
 * - **The sites**: a latch for a gate, a stage or a tool, a knock for a wrong one, the crackle and the knock of a mended span.
 * - **The beds**, each at the live gain: the mill's water, the drips, the swell under the hunt (`undertow`), the sites' own (water at the mill, the thin rush at
 *   the lodge, the pump's rain at the well) and, over the dawn, the birds. There is no wind: the live canopy bed is not made.
 * - **The capture** (`scare`): the silence, the strike and the cut the scare's score names (`wood/score.ts`), on the bus outside the limiter.
 *
 * Nothing is made in a frame but a sound that is begun, and only where a record of something new is kept.
 */
import { smooth, type Point } from "../../wood/region.js";
import { cellDist } from "../../wood/world/geom.js";
import { mended } from "../../wood/world/progress.js";
import type { Run } from "../../wood/world/run.js";
import type { Sexton } from "../../wood/world/pursuit.js";

/** How a sound is placed or kept, beyond its level, rate, pan and delay. */
export type Placing = { start?: number; duration?: number; loop?: boolean; stopAfter?: number; ahead?: number };

/** What the effects need of the scene's sound. */
export type Kit = {
  has(name: string): boolean;
  play(name: string, level: number, rate: number, pan: number, delay: number, to: AudioNode, placing?: Placing): GainNode | null;
  mix(param: AudioParam, value: number, time?: number): void;
  now(): number;
  woods: GainNode;
  returns: GainNode;
  /** The strike's bus, outside the limiter, and the calm strike's filter before it. */
  impact: GainNode;
  quiet: GainNode;
};

export type Effects = {
  /** A frame of play: `near` and `grip` are the score's (how close the Sexton is, how far a shadow's grip has gone), `rang` that the phone began to ring. */
  frame(run: Run, yaw: number, dt: number, near: number, grip: number, rang: boolean): void;
  /** A run not heard before (a new game, or the life a capture wakes): nothing of the last is kept. */
  reset(run: Run): void;
  /** What the capture's score calls (`wood/score.ts`). */
  scare: { silence(): void; strike(kind: "sexton" | "shadow", level: number): void; cut(): void };
};

/** The guitar over the dawn (s), its loop. */
const HOME_SECONDS = 27.4;
/** The live walk's strides (m), a Sexton's (m), and the soil's and the wood's reach about the tower (m). */
const WALK = 1.33, SPRINT = 1.91, STRIDE = 2.05, BOARDS = 2.8;
/** The order the foot's variants are taken in. */
const ORDER = [0, 3, 2, 1, 2, 3, 0, 1];
/** A move faster than this (m/s) in one frame is a put-down (a respawn), not a walk. */
const JUMP = 14;

type Gait = { x: number; z: number; stride: number; n: number };

export function createEffects(kit: Kit): Effects {
  const { woods, returns, impact, quiet, mix, play } = kit;
  const beds: { [name in "water" | "drips" | "undertow" | "morning" | "race" | "whisper" | "pump"]: GainNode | null } = { water: null, drips: null, undertow: null, morning: null, race: null, whisper: null, pump: null };
  /** The bed `name` of `buffer` at `rate`, made as soon as its buffer is: at nothing, looped, on the woods. */
  const bed = (name: keyof typeof beds, buffer: string, rate: number): GainNode | null => {
    if (beds[name] === null && kit.has(buffer)) beds[name] = play(buffer, 0, rate, 0, 0, woods, { loop: true });
    return beds[name];
  };

  let ringing: GainNode | null = null;
  let runTime = 0, walked = 0, next = 0.2, steps = 0, twig = 4.7, nextContact = 0;
  let seen: Point | null = null;
  let wasRead = false, crowdSeen = 0, answered = false, since = 0;
  let gaits = new WeakMap<Sexton, Gait>();
  // Where the last placed sound is from the listener's facing: pan (right positive) and how far ahead.
  let pan = 0, ahead = 1;
  // How far this world's tower is heard from: the live wood's 53 m, here the trailhead's distance.
  let reach = 53;

  const place = (run: Run, at: Point, yaw: number): void => {
    const from = Math.atan2(at.x - run.player.x, at.z - run.player.z) - yaw;
    pan = Math.sin(from);
    ahead = Math.cos(from);
  };
  /** The bell's and the groan's strength by how far the tower is: the live law over this world's reach. */
  const bellStrength = (d: number): number => 1 - 0.37 * smooth(2, reach, d);
  /** The phone's: faint from the far start, whole at the phone. */
  const ringStrength = (d: number): number => 1 - 0.7 * smooth(2, reach, d);
  const toTower = (run: Run): number => Math.hypot(run.world.tower.x - run.player.x, run.world.tower.z - run.player.z);

  function toll(run: Run, yaw: number): void {
    place(run, run.world.tower, yaw);
    const strength = bellStrength(toTower(run));
    play("bell", 0.26 * strength, 1, pan * 0.64, 0, returns, { ahead });
    play("bell", 0.068 * strength, 0.996, -pan * 0.73, 0.381, returns);
  }
  function ring(run: Run, yaw: number): void {
    place(run, run.world.tower, yaw);
    ringing = play("phone", 0.33 * ringStrength(toTower(run)), 1, pan * 0.79, 0, returns, { ahead });
  }
  const cutRing = (): void => {
    if (ringing !== null) mix(ringing.gain, 0, 0.009);
    ringing = null;
  };
  function track(m: Sexton): Gait {
    const gait = { x: m.x, z: m.z, stride: 0, n: 0 };
    gaits.set(m, gait);
    return gait;
  }

  function cue(name: string, run: Run, yaw: number): void {
    switch (name) {
      case "phone":
        ring(run, yaw);
        break;
      case "read":
        // Lifting the phone for the first time: the ring is cut and the handset clicks. A record read has no sound of its own in the live game.
        if (wasRead || !run.progress.read) break;
        cutRing();
        play("wood2", 0.34, 0.97, 0, 0, returns);
        play("crackle", 0.13, 0.82, 0.17, 0.13, returns);
        break;
      case "wrong":
        play("wood0", 0.22, 1.45, 0, 0, returns);
        break;
      case "gate":
      case "work":
      case "tool":
        play("wood2", 0.34, 0.63, 0, 0, returns);
        play("brush1", 0.26, 0.79, -0.14, 0.07, returns);
        play("wood3", 0.19, 1.22, 0.15, 0.19, returns);
        break;
      case "connect":
        play("crackle", 0.23, 0.64, 0.13, 0.11, returns);
        play("wood1", 0.4, 0.81, -0.12, 0.03, returns);
        break;
      case "chain":
        place(run, run.world.tower, yaw);
        play("axle", 0.26 * bellStrength(toTower(run)), 0.98, pan * 0.64, 0, returns, { ahead });
        break;
      case "toll": {
        toll(run, yaw);
        play("brush2", 0.29, 0.23, -0.22, 0.74, returns);
        crowdSeen = run.crowd.length;
        for (const m of run.monsters) track(m);
        const first = run.monsters[0];
        if (first !== undefined) {
          place(run, first, yaw);
          play("bellow", 0.18, 0.72, pan, 0.9, returns, { ahead });
        }
        break;
      }
      case "clear":
        crowdSeen = 0;
        if (!run.bell.clearedUnseen) toll(run, yaw);
        break;
      case "answer": {
        cutRing();
        play("wood3", 0.43, 0.88, 0, 0, returns);
        play("crackle", 0.12, 0.62, 0.17, 0.18, returns);
        answered = true;
        since = 0;
        const undertow = beds.undertow;
        if (undertow !== null) mix(undertow.gain, 0, 0.105);
        // The guitar, looped for its whole length, the woods drawn in under it and let go.
        const home = play("home", 0.95, 0.91, 0, 0, woods, { loop: true, stopAfter: HOME_SECONDS });
        const now = kit.now();
        if (home !== null) {
          home.gain.setValueAtTime(0.95, now);
          home.gain.linearRampToValueAtTime(1.95, now + 0.48);
          home.gain.linearRampToValueAtTime(2.85, now + 7.5);
          home.gain.setValueAtTime(2.85, now + 23);
          home.gain.linearRampToValueAtTime(0, now + HOME_SECONDS);
        }
        mix(woods.gain, 0.41, 1.1);
        woods.gain.setTargetAtTime(1, now + 5, 4);
        break;
      }
    }
  }

  return {
    frame(run, yaw, dt, near, grip, rang) {
      runTime += dt;
      const { world, bell, player } = run;
      const won = run.phase === "won";
      if (answered) since += dt;
      const dawn = answered ? smooth(1, 17, since) : 0, night = 1 - dawn, hell = bell.hell;

      // The beds.
      const done = mended(world, run.progress);
      const water = bed("water", "flood", 0.69), drips = bed("drips", "rain", 1.18), undertow = bed("undertow", "swell", 0.91);
      const morning = bed("morning", "birds", 1), race = bed("race", "flood", 1.1), whisper = bed("whisper", "air", 1.31), pump = bed("pump", "rain", 0.51);
      const mill = world.areas[0], well = world.areas[1], lodge = world.areas[2];
      if (water !== null) mix(water.gain, 0.036 + night * (hell * 0.09 + 0.1 * (1 - smooth(0, 26, cellDist(mill, player)))));
      if (drips !== null) mix(drips.gain, night * (1 - hell) * 0.68);
      if (undertow !== null && !won) mix(undertow.gain, night * (0.05 + 0.11 * hell + 0.17 * near + 0.28 * grip));
      if (race !== null) mix(race.gain, (1 - smooth(5, 21, cellDist(mill, player))) * (done & 1 ? 0.31 : 0.12));
      if (pump !== null) mix(pump.gain, (1 - smooth(5, 21, cellDist(well, player))) * (done & 2 ? 0.34 : 1.48));
      if (whisper !== null) mix(whisper.gain, (1 - smooth(5, 21, cellDist(lodge, player))) * (done & 4 ? 1.26 : 0.48));
      if (morning !== null) mix(morning.gain, 0.66 * dawn);

      // How fast and how far the player is walking, from where the run has them.
      let speed = 0;
      if (seen !== null && dt > 0) {
        const moved = Math.hypot(player.x - seen.x, player.z - seen.z);
        if (moved / dt < JUMP) {
          walked += moved;
          speed = moved / dt;
        }
      }
      if (seen === null) seen = { x: player.x, z: player.z };
      else {
        seen.x = player.x;
        seen.z = player.z;
      }

      if (walked > next && speed > 0.2 && !won) {
        const sprint = speed > 3;
        const boards = toTower(run) < BOARDS;
        const i = ORDER[steps % 8]!;
        play((boards ? "wood" : "soil") + i, sprint ? 0.26 : 0.19, 0.74 + 0.14 * Math.random(), steps % 2 ? -0.115 : 0.115, 0, woods);
        play("brush" + i, sprint ? 0.22 : 0.14, 0.82 + Math.random() * 0.27, steps % 2 ? 0.13 : -0.13, 0.024, woods);
        next = walked + (sprint ? SPRINT : WALK) * (0.91 + 0.17 * Math.random());
        steps++;
      }
      if (runTime > twig && run.phase === "walk") {
        twig = runTime + 6 + Math.random() * 9;
        play("brush" + Math.floor(Math.random() * 4), 0.12, 0.62 + Math.random() * 0.19, Math.random() > 0.5 ? -0.77 : 0.77, 0, returns);
      }

      // The cues the run gave (the bell, the phone and the sites).
      if (rang) ring(run, yaw);
      for (const name of run.cues) cue(name, run, yaw);
      wasRead = run.progress.read;

      // A Sexton the run did not have a frame ago bellows where it comes; every one's feet are heard as it covers its stride.
      for (const m of run.monsters) {
        let gait = gaits.get(m);
        if (gait === undefined) {
          gait = track(m);
          if (bell.active && !won) {
            place(run, m, yaw);
            play("bellow", 0.145, 0.68, pan, 0, returns, { ahead });
          }
        }
        const moved = Math.hypot(m.x - gait.x, m.z - gait.z);
        gait.x = m.x;
        gait.z = m.z;
        if (moved < 4) gait.stride += moved;
        const n = Math.floor(gait.stride / STRIDE);
        if (n < 1 || n === gait.n) continue;
        gait.n = n;
        const volume = 1 - smooth(1, 27, Math.hypot(m.x - player.x, m.z - player.z));
        if (volume <= 0 || runTime < nextContact) continue;
        nextContact = runTime + 0.42 + 0.28 * Math.random();
        place(run, m, yaw);
        play("brush" + (n % 4), volume * 0.24, 0.54 + Math.random() * 0.11, pan, 0, woods, { ahead });
      }

      // A wave of shadows coming up: heard at the newest.
      const count = run.crowd.length;
      if (bell.active && count - crowdSeen >= 3) {
        place(run, run.crowd[count - 1]!, yaw);
        play("brush3", 0.155, 0.27, pan, 0, returns, { ahead });
      }
      crowdSeen = count;
    },
    reset(run) {
      runTime = walked = 0;
      next = 0.2;
      steps = 0;
      twig = 4.7;
      nextContact = 0;
      seen = null;
      ringing = null;
      wasRead = run.progress.read;
      crowdSeen = 0;
      answered = false;
      since = 0;
      gaits = new WeakMap();
      reach = Math.max(40, Math.hypot(run.world.start.x - run.world.tower.x, run.world.start.z - run.world.tower.z));
      const now = kit.now();
      impact.gain.cancelScheduledValues(now);
      impact.gain.setValueAtTime(1, now);
      // The beds are made again (the sound stops the old): a new life begins with none of the last one's swell.
      for (const name of Object.keys(beds) as (keyof typeof beds)[]) beds[name] = null;
    },
    scare: {
      silence: () => mix(woods.gain, 0, 0.004),
      strike: (kind, level) => { play(kind, level, 1, 0, 0, level < 1 ? quiet : impact); },
      cut: () => mix(impact.gain, 0, 0.009),
    },
  };
}
