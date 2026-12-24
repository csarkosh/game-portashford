/** The descent is shared by the detective case and the standalone game.
 * Only the detective case persists evidence and continues in the office. */
import type { MineRun } from "./pair.js";
import { waterDepthAt } from "./water.js";
import { flashChoice } from "../../flashing.js";
import { machinery } from "./pursuit.js";
import { RACE, GRAB, RIDE, raceHint, racing, resetRace, startRace, stepRace } from "./race.js";
import { rememberLoss, resetThoughts, stepThoughts } from "./thoughts.js";
import { MINE_WORDS } from "./words.js";
import type { Walker, WalkWorld } from "../../../sim.js";
import { activeWorking, nearestOpenMine, openWorking } from "../../../sim/inside/mineRooms.js";
import { insidePut } from "../../../sim/inside/rules.js";
import { roomOf, type InsideRoom } from "../../../sim/inside/rooms.js";
import type { Descent } from "../../../sim/forest/descent.js";
import { MAZE_CELL, MAZE_COLS, MAZE_ROWS } from "../../../sim/forest/mineMaze.js";
import { CLOCK_ASK } from "../../dayClock.js";
import { bindCrouch, CROUCH, GUARDS, PRONE, resetSneak, RETRY, SNEAK, stepGuard, stepPosture } from "./stealth.js";
import { faceYaw } from "../../doors.js";

const OPERATE = [MINE_WORDS.brake, MINE_WORDS.drain, MINE_WORDS.power, MINE_WORDS.checkLift];
const FOUND = [MINE_WORDS.spool, MINE_WORDS.coat, MINE_WORDS.drill, MINE_WORDS.tracks];
const OPEN = [MINE_WORDS.chain, MINE_WORDS.water, MINE_WORDS.light];
export const CASE = {
  visit: 0,
  opened: 0,
  trail: { s:0, d:0, strength:0 },
  lesson: "approach" as "approach" | "hide" | "hidden" | "past",
  /** How far the mine has turned green for what is coming (0 to 1), and whether the player is low enough under a warning to be passed by: the encounter's, for the guide and the thoughts. */
  omen: 0,
  omenLow: false,
  finds: 0,
  progress: 0,
  space: 0,
  water: 0,
  depth: 0,
  station: -1,
  spur: -1,
  final: false,
  film: 0,
  yaw: 0,
  pitch: 0,
  ended: false,
  paused: false,
  darkness: 0,
  action: 0,
  unavailable: false,
  evidence: false,
  collected: false,
  lift: new Float64Array(3),
  at: new Float64Array(2),
};
export function resetVisit(visit: number, work: Descent): void {
  resetRace();
  resetSneak(work);
  resetThoughts();
  CASE.visit = visit;
  CASE.collected = false;
  CASE.opened = 0;
  CASE.trail.strength=0;
  CASE.lesson = "approach";
  CASE.omen = 0;
  CASE.omenLow = false;
  CASE.progress = CASE.space = CASE.water = CASE.depth = CASE.film = 0;
  CASE.station = -1;
  CASE.spur = -1;
  CASE.final = CASE.ended = false;
  CASE.darkness = 0;
  CASE.action = 0;
  CASE.lift.fill(0);
  for (const g of work.gates) g.y1 = g.y0 + 3.5;
}

// Room coordinates are exact inverses of the mesh's frame. Advance along
// the track, never by time spent in the room or by Euclidean distance.
export function locate(work: Descent, at: Float64Array): void {
  const s = at[0]!,
    d = at[1]!;
  CASE.station = -1;
  CASE.spur = -1;
  // Sound follows the listener back uphill, independent of story progress.
  CASE.space = CASE.water = 0;
  CASE.depth = waterDepthAt(work, at, CASE.lift);
  for (let i = 0; i < work.vaults.length; i++) {
    const v = work.vaults[i]!;
    const gap = Math.max(0,Math.abs(s-v.s)-(v.hunt ? 14 : 0));
    const t = Math.max(0, 1 - (gap * gap + (d - v.d) * (d - v.d)) / 144);
    const amount = t * t * (3 - 2 * t);
    CASE.space = Math.max(CASE.space, amount);
    if (v.style === "lake" || v.style === "rift") CASE.water = Math.max(CASE.water, amount);
  }
  // The last hall's side of the lowest level: a wide mine's upper levels run as far along.
  if(work.finale && s>=116 && d>80) {
    CASE.space=Math.min(1,(s-116)*.12);
    CASE.water=CASE.space*(work.finale.theme==="flood"?.8:.2);
  }
  const flooded = work.spurs[3]!;
  CASE.water = Math.max(CASE.water, 1 - ((s - flooded.s) ** 2 + (d - flooded.d) ** 2) / 32);
  const rail = work.rail;
  // The rail table holds one entry for each cell of the maze, so its length over the rows is the maze's columns.
  const cols = rail ? rail.length / MAZE_ROWS : 0;
  if (rail && s >= 0 && s < cols * MAZE_CELL && d >= 0 && d < MAZE_ROWS * MAZE_CELL) {
    // The standalone's rails wander. Read the way along them from the cell underfoot,
    // and the metres within it toward the next cell of the track.
    const c = Math.floor(s / MAZE_CELL),
      r = Math.floor(d / MAZE_CELL);
    const cell = c + r * cols;
    const n = rail[cell]!;
    if (n >= 0) {
      const x = s - (c + 0.5) * MAZE_CELL,
        z = d - (r + 0.5) * MAZE_CELL;
      const along =
        c + 1 < cols && rail[cell + 1] === n + 1
          ? x
          : c > 0 && rail[cell - 1] === n + 1
            ? -x
            : rail[cell + cols] === n + 1
              ? z
              : rail[cell - cols] === n + 1
                ? -z
                : c > 0 && rail[cell - 1] === n - 1
                  ? x
                  : c + 1 < cols && rail[cell + 1] === n - 1
                    ? -x
                    : z;
      CASE.progress = Math.max(CASE.progress, n * MAZE_CELL + along);
    }
  }
  let startD = 1.5,
    startIndex = 0,
    startS = 61.5;
  for (let i = 0; i < 4; i++) {
    const q = work.landings[i]!,
      spur = work.spurs[i]!;
    if (i === 3) {
      if (Math.abs(s - q.s) < 1.1 && Math.abs(d - q.d) < 1.2) CASE.station = i;
      else if (Math.abs(s - q.s) < 4.1 && Math.abs(d - q.d) < 4.1) CASE.station = -2;
    } else if (Math.abs(s - q.s - q.dir * 2.7) < 3.4 && Math.abs(d - q.d) < 3.8) CASE.station = i;
    if (Math.abs(s - spur.s) < 4.5 && Math.abs(d - spur.d) < 4.5) CASE.spur = i;
    if (!rail && Math.abs(s - startS) < 1.8 && d >= startD && d < q.d)
      CASE.progress = Math.max(CASE.progress, startIndex * 3 + d - startD);
    // Past the last column the final hall's track runs straight on to the lift.
    if ((rail ? i === 3 && s >= MAZE_COLS * MAZE_CELL : true) && Math.abs(d - q.d) < 2.7 && (s - startS) * q.dir >= -1.5 && (s - q.s) * q.dir <= 1.5)
      CASE.progress = Math.max(CASE.progress, q.index * 3 - Math.abs(s - q.s));
    startD = q.d;
    startS = q.s;
    startIndex = q.index;
  }
}

export function animateWorks(work: Descent, dt: number): void {
  for (let i = 0; i < CASE.opened; i++) {
    const g = work.gates[i]!;
    const u = Math.min(1, CASE.lift[i]! + dt * (i === 1 ? 0.32 : 0.8));
    CASE.lift[i] = u;
    if (u >= 0.9) g.y1 = g.y0;
  }
}

export function createCase(setLook: (yaw: number, pitch: number) => void, flash: (line: string, ms: number) => void, onEscape?: () => void, run?: MineRun) {
  let room: InsideRoom | null = null;
  let work: Descent | null = null;
  let latched = false,
    captured = false,
    informed = false,
    down = false,
    atDesk = false,
    completed = false,
    started = false;
  let wasFinal = false;
  let last = 0,
    wait = 0;
  let key = "";
  const params = new URLSearchParams(onEscape && !import.meta.env.DEV && import.meta.env.VITE_MINE_CASE !== "1" ? "" : location.search);
  const descentLine = onEscape ? MINE_WORDS.follow : MINE_WORDS.flashback;
  const unbind = typeof window === "undefined" ? null : bindCrouch(window);
  const investigation = !onEscape && params.get("mineCase") === "return";
  const record = (): void => {
    if (onEscape) return;
    try {
      localStorage.setItem(key, JSON.stringify({ evidence: CASE.evidence, discoveries: CASE.finds }));
    } catch {
      /* private browsing */
    }
  };
  const enter = (world: WalkWorld, p: Walker, visit: number): void => {
    if (!room || !work) return;
    resetVisit(visit, work);
    insidePut(world, p, room.id);
    setLook(faceYaw(room, "back"), 0);
    atDesk = false;
    if (!onEscape) flash(visit === 1 ? descentLine : MINE_WORDS.investigation, 4500);
  };
  const start = (world: WalkWorld, p: Walker): void => {
    started = true;
    const seed = world.forest.seed;
    const near = nearestOpenMine(seed, p.pos.x, p.pos.z, 12);
    if (!near) {
      flash(MINE_WORDS.noMine, 5000);
      return;
    }
    // Pick once per playthrough, never on a checkpoint retry. A numeric
    // layout in the preview URL reproduces a particular run for review.
    const fixed = params.get("mineLayout");
    const layout = fixed && /^\d{1,10}$/.test(fixed) ? Number(fixed) >>> 0 : Math.floor(Math.random() * 4294967296);
    openWorking(seed, near.id, run?.layout ?? layout, !!onEscape);
    RACE.calm = flashChoice.calm();
    room = activeWorking.room;
    work = activeWorking.maze?.descent ?? null;
    if (!room || !work) return;
    key = "portashford.mine.preview." + seed + "." + room.id;
    CASE.finds = 0;
    CASE.evidence = false;
    CASE.unavailable = false;
    if (!onEscape) try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      CASE.finds = (saved?.discoveries ?? 0) & 15;
      CASE.evidence = !!saved?.evidence;
    } catch {
      /* corrupt or unavailable storage */
    }
    enter(world, p, investigation ? 2 : 1);
    if (params.get("mineCase") === "cage") {
      CASE.opened = 3;
      SNEAK.cleared = 3;
      animateWorks(work, 4);
      insidePut(world, p, room.id, "landing3");
      setLook(faceYaw(room, "right"), 0.15);
      informed = true;
      flash(MINE_WORDS.checkLift, 1800);
    } else if (params.get("mineCase") === "pump") {
      CASE.opened = 1;
      animateWorks(work, 4);
      insidePut(world, p, room.id, "pumpApproach");
      setLook(faceYaw(room, "right"), .3);
      informed = true;
    } else if (params.get("mineCase") === "mark") {
      // A measuring tool's start at any named place of the mine, with the gates above it open.
      CASE.opened = Math.max(0, Math.min(3, Number(params.get("mineOpened") ?? 0) | 0));
      SNEAK.cleared = CASE.opened > 2 ? 1 : 0;
      animateWorks(work, 4);
      insidePut(world, p, room.id, params.get("mineMark") ?? "landing0");
      const face = params.get("mineFace");
      // `mineTurn` and `minePitch` (radians) turn the look from that face, for a frame of something off to a side.
      if (face === "left" || face === "right" || face === "back" || face === "front") setLook(faceYaw(room, face) + Number(params.get("mineTurn") ?? 0), Number(params.get("minePitch") ?? 0));
      // The tool may turn the look again afterwards, for frames all round a place.
      (globalThis as { __mineLook?: unknown }).__mineLook = setLook;
      informed = true;
    } else if (params.get("mineCase") === "sneak" || params.get("mineCase") === "deep") {
      const deep = params.get("mineCase") === "deep";
      CASE.opened = deep ? 3 : 2;
      SNEAK.cleared = deep ? 1 : 0;
      animateWorks(work, 4);
      insidePut(world, p, room.id, deep ? "grotto4" : "grotto2");
      setLook(faceYaw(room, deep ? "right" : "left"), 0);
      informed = true;
      flash(MINE_WORDS.slip, 3200);
    }
  };
  const office = (world: WalkWorld, p: Walker, hour: number): void => {
    resetRace();
    resetThoughts();
    resetSneak();
    CASE.visit = 0;
    CASE.darkness = 0;
    CASE.final = CASE.ended = false;
    if (!insidePut(world, p, 4, "room")) insidePut(world, p, 4);
    const hall = roomOf(world.forest.seed, 4);
    if (hall) setLook(faceYaw(hall, "back"), 0);
    CLOCK_ASK.hour = (hour + 6) % 24;
    atDesk = true;
    // Keep the shaft covered while the next room streams in. Start the
    // dissolve only once the new scene has had time to draw.
    RACE.dawn = 1;
    wait = 2.1;
    flash(MINE_WORDS.office, 4400);
  };
  let losses=0;
  const roll = (p: Walker): void => {
    CASE.film = 0;
    CASE.final = true;
    CASE.yaw = p.yaw;
    CASE.pitch = p.pitch;
    const cleared = SNEAK.cleared;
    resetSneak();
    SNEAK.cleared = cleared;
    startRace(p.yaw, p.pitch, flashChoice.calm(), CASE.visit === 2);
    RACE.relief=Math.min(3,losses);
  };
  const act = (world: WalkWorld, p: Walker): void => {
    if (atDesk) {
      if (wait <= 0) enter(world, p, 2);
      return;
    }
    const i = CASE.station;
    if (CASE.spur >= 0) {
      if (CASE.spur === 0 && CASE.visit === 2 && CASE.finds & 1 && CASE.opened === 0 && room && work) {
        if (insidePut(world, p, room.id, "landing1")) {
          CASE.opened = 2;
          CASE.lift[0] = CASE.lift[1] = 1;
          animateWorks(work, 0);
          CASE.spur = -1;
          setLook(faceYaw(room, "back"), 0);
          flash(MINE_WORDS.pump, 2600);
        }
        return;
      }
      CASE.finds |= 1 << CASE.spur;
      record();
      flash(FOUND[CASE.spur]!, 3500);
      return;
    }
    if (i !== CASE.opened || CASE.final) return;
    if (onEscape && i>=2 && !(SNEAK.cleared & (1 << (i-2)))) return;
    if (i < 3) {
      CASE.opened++;
      CASE.action++;
      flash(OPEN[i]!, 2400);
    } else if (CASE.visit === 1) {
      roll(p);
    } else if (!completed) {
      completed = true;
      CASE.collected = true;
      CASE.evidence = true;
      record();
      flash(MINE_WORDS.evidence, 4500);
    } else roll(p);
  };
  return {
    consume(press: boolean): boolean {
      if (!press) latched = captured = false;
      else if (!latched) {
        latched = true;
        captured = atDesk || CASE.visit === 1 || CASE.station >= 0 || CASE.spur >= 0;
        down = captured;
      }
      // The press belongs to its first target until release, even when
      // the next simulation tick sees the far side of a door.
      return captured || atDesk || CASE.visit === 1;
    },
    update(world: WalkWorld, p: Walker, now: number, hour: number, engaged: boolean): string | null {
      const elapsed = Math.min(0.1, now - last);
      let dt = engaged ? elapsed : 0;
      last = now;
      CASE.paused = !engaged;
      if (!started) {
        start(world, p);
        down = false;
      }
      if (!room || !work) return null;
      if (onEscape && CASE.ended) return null;
      wait -= dt;
      if (atDesk) {
        if (wait <= 1.65) RACE.dawn = 0;
        if (down) act(world, p);
        down = false;
        if (atDesk) return wait <= 0 ? MINE_WORDS.reopen : null;
      }
      if (p.inside.place !== room.id) {
        down = false;
        resetRace();
        resetThoughts();
        resetSneak();
        CASE.visit = 0;
        CASE.station = CASE.spur = -1;
        return null;
      }
      if (!CASE.visit) CASE.visit = 2;
      if (!informed && engaged) {
        informed = true;
        if (!onEscape) flash(CASE.visit === 1 ? descentLine : MINE_WORDS.investigation, 4500);
      }
      const x = p.pos.x - room.ox,
        z = p.pos.z - room.oz;
      CASE.at[0] = x * room.tx + z * room.tz;
      CASE.at[1] = -x * room.nx - z * room.nz;
      const pair = run?.pair;
      const team = pair && !pair.closed ? pair : undefined;
      if (team) team.room = room;
      const guest = team && !team.host;
      const reset = team?.tick(CASE, p.pos.y, p.yaw, engaged) ?? 0;
      if (team?.waiting) {
        CASE.paused = true;
        dt = 0;
        down = false;
      }
      if (guest) {
        CASE.final = !!RACE.phase;
        if (CASE.final && !racing()) {
          SNEAK.stance = SNEAK.drop = 0;
          SNEAK.enabled = false;
        }
        if (reset === -1) {
          const [s,d] = CASE.at;
          p.pos.x = room.ox + room.tx*s! - room.nx*d!;
          p.pos.z = room.oz + room.tz*s! - room.nz*d!;
          p.pos.y = team.other.y;
          p.vel.x = p.vel.y = p.vel.z = 0;
          p.grounded = true;
          p.yaw = team.other.yaw;
          setLook(p.yaw, 0);
          if (!CASE.final) {
            SNEAK.stance = team.other.stance;
            SNEAK.drop = team.other.drop;
            SNEAK.under = team.other.under;
          }
          down = false;
        } else if (reset === 3 || (RACE.phase && !wasFinal)) {
          insidePut(world, p, room.id, "landing3");
          CASE.at[0] = work.landings[3]!.s;
          CASE.at[1] = work.landings[3]!.d;
          if (reset === 3) {
            CASE.darkness = CASE.film = 0;
            setLook(faceYaw(room, "right"), .15);
            rememberLoss();
          }
        } else if (reset) {
          const i = GUARDS[reset-1]!;
          insidePut(world, p, room.id, "grotto"+i);
          setLook(faceYaw(room, work.vaults[i]!.dir < 0 ? "left" : "right"), 0);
          SNEAK.stance = CROUCH;
          flash(RETRY, 2000);
          down = false;
          return RETRY;
        }
        wasFinal = CASE.final;
        if (down && engaged) team.press(CASE.at);
        down = false;
      }
      // When only the guest is playing, the host still owns the machinery
      // and encounters. Leave local narration, posture and audio paused.
      const partner = team?.otherActive ? team.other : undefined;
      const guestOnly = !engaged && team?.host ? partner : undefined;
      const worldDt = guestOnly ? elapsed : dt;
      const remote = team?.takePress();
      animateWorks(work, worldDt);
      if (work.finale && (guest || !RACE.phase)) machinery(work.finale,RACE);
      locate(work, CASE.at);
      const facing = CASE.opened === 3 ? Math.sin(p.yaw) * room.tx + Math.cos(p.yaw) * room.tz : 0;
      stepThoughts(CASE, work, facing, dt);
      if (RACE.phase && !CASE.ended) {
        SNEAK.enabled=!!work.finale && engaged && racing();
        if (work.finale) stepPosture(work,CASE.at,dt,performance.now());
        const line = guest ? raceHint(work, CASE.at,true) :
          stepRace(work, room, work.finale ? CASE.at : guestOnly?.at ?? CASE.at, p, worldDt, engaged && down,
            !work.finale && guestOnly ? undefined : partner?.at, remote, SNEAK.stance, partner?.stance, team?.visible ? team.other.at : undefined);
        down = false;
        if(guest && RACE.monster) RACE.distance=Math.hypot(CASE.at[0]!-RACE.ms,CASE.at[1]!-RACE.md);
        if (RACE.retry && !guest) {
          losses++;
          team?.reset(3);
          resetRace();
          CASE.final = false;
          CASE.darkness = CASE.film = 0;
          insidePut(world, p, room.id, "landing3");
          // Refresh interaction and sound at the checkpoint in this frame.
          CASE.at[0] = work.landings[3]!.s;
          CASE.at[1] = work.landings[3]!.d;
          locate(work, CASE.at);
          setLook(faceYaw(room, "right"), 0.15);
          rememberLoss();
          return MINE_WORDS.checkLift;
        }
        if (!racing()) {
          SNEAK.enabled=false;
          SNEAK.stance=SNEAK.drop=0;
          CASE.yaw = RACE.yaw;
          CASE.pitch = RACE.pitch;
          setLook(CASE.yaw, CASE.pitch);
        }
        CASE.darkness = RACE.dark;
        CASE.film = RACE.phase === GRAB ? 15 + RACE.time : RACE.phase === RIDE ? RACE.time : RACE.elapsed;
        if (racing() && SNEAK.blocked && SNEAK.stance!==PRONE) return MINE_WORDS.crawl;
        if (!RACE.done) return line;
        CASE.ended = true;
        if (team?.host) team.tick(CASE, p.pos.y, p.yaw, engaged);
      }
      SNEAK.enabled = engaged && !CASE.final;
      stepPosture(work, CASE.at, dt, performance.now());
      if (!CASE.final && !CASE.unavailable) {
        const hint = guest ? (SNEAK.caught ? "" : SNEAK.warning ? MINE_WORDS.cover : null)
          : guestOnly ? stepGuard(work, CASE.opened, guestOnly.at, worldDt, undefined, guestOnly, CASE.at)
          : stepGuard(work, CASE.opened, CASE.at, dt, partner, undefined, team?.visible && !partner ? team.other.at : undefined);
        if (hint === RETRY) {
          team?.reset(SNEAK.room+1);
          const i = GUARDS[SNEAK.room]!;
          insidePut(world, p, room.id, "grotto" + i);
          setLook(faceYaw(room, work.vaults[i]!.dir < 0 ? "left" : "right"), 0);
          SNEAK.stance = CROUCH;
          SNEAK.alarm = SNEAK.shift = SNEAK.fade = 0;
          SNEAK.warning = SNEAK.seen = false;
          SNEAK.room = -1;
          flash(hint, 2000);
        }
        if (hint !== null) {
          down = false;
          return hint;
        }
      }
      if (CASE.ended) {
        if (onEscape) onEscape();
        else if (CASE.visit === 1) office(world, p, hour);
        else {
          resetRace();
          resetSneak();
          insidePut(world, p, 0);
          CASE.visit = CASE.darkness = 0;
          CASE.ended = CASE.final = false;
          flash(MINE_WORDS.complete, 4000);
        }
        down = false;
        return null;
      }
      if (team?.waiting) return MINE_WORDS.waiting;
      if (remote && !CASE.final) {
        // Validate against the host's generated room. Keep the listener,
        // prompts, personal progress and water depth at the local body.
        const progress = CASE.progress;
        locate(work, remote);
        if (CASE.station === 3 && CASE.opened === 3) {
          insidePut(world, p, room.id, "landing3");
          CASE.at[0] = work.landings[3]!.s;
          CASE.at[1] = work.landings[3]!.d;
        }
        act(world, p);
        CASE.progress = progress;
        locate(work, CASE.at);
      }
      if (down && engaged && !CASE.final) act(world, p);
      down = false;
      if (RACE.phase) return CASE.visit === 1 ? MINE_WORDS.missing : null;
      if (!CASE.visit) return null;
      if (CASE.visit === 2 && CASE.progress < 2 && CASE.at[1]! < 2.1) return MINE_WORDS.exit;
      if (SNEAK.blocked && SNEAK.stance !== PRONE) return MINE_WORDS.crawl;
      if (CASE.station === -2) return MINE_WORDS.position;
      if (CASE.spur === 0 && CASE.visit === 2 && CASE.finds & 1 && CASE.opened === 0) return MINE_WORDS.ride;
      if (CASE.spur >= 0) return CASE.finds & (1 << CASE.spur) ? MINE_WORDS.examineAgain : MINE_WORDS.examine;
      if (CASE.station === CASE.opened)
        return CASE.station === 3 && CASE.visit === 2
          ? completed
            ? MINE_WORDS.leave
            : MINE_WORDS.collect
          : OPERATE[CASE.station]!;
      return null;
    },
    dispose() {
      unbind?.();
      resetRace();
      resetThoughts();
      resetSneak();
      if (started) {
        openWorking(0, 0);
        CASE.visit = 0;
        CASE.station = CASE.spur = -1;
        CASE.darkness = 0;
      }
    },
  };
}
