// The anti-fake suite: every grocery's people over two game days, with a scripted player who is sometimes absent, sometimes at the till, in the line, across an aisle or walking through.
// The room's rules are read off what the bodies do, step by step: visits end, the line is first come first served, nobody is crowded, in the furniture or still for long, no two visits are alike, a jump of
// the hour leaves a valid room, and one time reached by different frame sequences is the same room.
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { HOUR_S } from "../../src/game/dayClock.js";
import { acts, fitsDesign } from "../../src/sim/inside/designWalk.js";
import { inRoom, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { hashN } from "../../src/game/town/groundNoise.js";
import { LIFE_S, REST_S, STEP, TURN, advanceTo, newRoomSim, place, suitsSlot, type Actor, type LocalFeed, type RoomSim } from "../../src/game/town/room/roomActors.js";
import { lengthOf } from "../../src/game/town/room/roomQueue.js";
import { arrivalAt, slotsPerDay } from "../../src/game/town/room/visits.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

const DAY = 24 * HOUR_S;

function groceries(): InsideRoom[] {
  const out: InsideRoom[] = [];
  for (const seed of HEAVY_SEEDS) for (const room of insideRooms(seed)) if (room.name === "grocery") out.push(room);
  return out;
}

/** Whether a hull fits at a place of the room, to a centimetre (the walk between two samples of the nav's routes may graze a corner by a millimetre). */
function roomFree(room: InsideRoom, x: number, z: number): boolean {
  const at = inRoom(room, x, z);
  return fitsDesign(room.design, at.s - room.s0, at.d, 0, HULL_RADIUS - 0.01, 0.001);
}

/** The distance of a place from the nearest furniture block that acts at the floor (the design's own blocks), or Infinity. */
function blockDistance(room: InsideRoom, x: number, z: number): number {
  const at = inRoom(room, x, z);
  const s = at.s - room.s0;
  const d = at.d;
  let best = Infinity;
  for (const b of room.design.blocks) {
    if (!acts(b, 0)) continue;
    const o0 = (s - b.s) * b.ax + (d - b.d) * b.ad;
    const o1 = -(s - b.s) * b.ad + (d - b.d) * b.ax;
    const dx = Math.max(Math.abs(o0) - b.ha, 0);
    const dz = Math.max(Math.abs(o1) - b.hb, 0);
    best = Math.min(best, Math.hypot(dx, dz));
  }
  return best;
}

/** The scripted player: by the game hour one of five ways to be there (modes 0 to 4), or, from the game's `first` mode on, the two that walk onto the till and out through its leavers (5 and 6). */
function playerAt(sim: RoomSim, t: number, spots: { aisle: { x: number; z: number }; path: (u: number) => { x: number; z: number; fx: number; fz: number } }, first = 0, modes = 5): LocalFeed | null {
  const hourIdx = Math.floor(t / HOUR_S);
  const u = t - hourIdx * HOUR_S;
  const mode = first + Math.floor(hashN(sim.keyed, hourIdx, 5, modes) * modes);
  const door = sim.door;
  const facing = (x: number, z: number): { fx: number; fz: number } => {
    const d = Math.hypot(door.x - x, door.z - z) || 1;
    return { fx: (door.x - x) / d, fz: (door.z - z) / d };
  };
  if (mode === 0) return null;
  if (mode === 1 && u >= 10 && u < 70) return { x: sim.counter.x, z: sim.counter.z, vx: 0, vz: 0, onFoot: true, ...facing(sim.counter.x, sim.counter.z) };
  if (mode === 2 && u >= 10 && u < 70) {
    const m = sim.marks[Math.min(1, sim.marks.length - 1)]!;
    return { x: m.x, z: m.z, vx: 0, vz: 0, onFoot: true, ...facing(m.x, m.z) };
  }
  if (mode === 3 && u >= 10 && u < 50) return { x: spots.aisle.x, z: spots.aisle.z, vx: 0, vz: 0, onFoot: true, ...facing(spots.aisle.x, spots.aisle.z) };
  if (mode === 4) {
    const p = spots.path(u);
    return { x: p.x, z: p.z, vx: p.fx, vz: p.fz, onFoot: true, fx: p.fx, fz: p.fz };
  }
  // The player steps up to the till along the line's own lane at a walking pace while a shopper is served, and stands there (the counter spot).
  if (mode === 5 && u >= 10 && u < 70) {
    const last = sim.marks[Math.min(2, sim.marks.length - 1)]!;
    const len = Math.hypot(sim.counter.x - last.x, sim.counter.z - last.z) || 1;
    const k = Math.min(1, (u - 10) * 1.4 / len);
    const fx = (sim.counter.x - last.x) / len;
    const fz = (sim.counter.z - last.z) / len;
    const moving = k < 1;
    return { x: last.x + (sim.counter.x - last.x) * k, z: last.z + (sim.counter.z - last.z) * k, vx: moving ? fx * 1.4 : 0, vz: moving ? fz * 1.4 : 0, onFoot: true, fx, fz };
  }
  // The player walks from the till out to the door through whoever is leaving it, and stands in the doorway's lane.
  if (mode === 6 && u >= 10 && u < 70) {
    const len = Math.hypot(sim.door.x - sim.counter.x, sim.door.z - sim.counter.z) || 1;
    const k = Math.min(1, (u - 10) * 1.4 / len);
    const fx = (sim.door.x - sim.counter.x) / len;
    const fz = (sim.door.z - sim.counter.z) / len;
    const moving = k < 1;
    return { x: sim.counter.x + (sim.door.x - sim.counter.x) * k, z: sim.counter.z + (sim.door.z - sim.counter.z) * k, vx: moving ? fx * 1.4 : 0, vz: moving ? fz * 1.4 : 0, onFoot: true, fx, fz };
  }
  return null;
}

function spotsOf(sim: RoomSim): Parameters<typeof playerAt>[2] {
  const stop = sim.nav.nodes.find((n) => n.name.startsWith("stop:"))!;
  const r = sim.nav.route(sim.door, stop)!;
  const mid = { x: (r.pts[0]! + r.pts[r.pts.length - 2]!) / 2, z: (r.pts[1]! + r.pts[r.pts.length - 1]!) / 2 };
  // The roaming walk: from the door to the stop farthest from it and back, at a walking pace.
  let far = stop;
  for (const n of sim.nav.nodes) if (n.name.startsWith("stop:") && Math.hypot(n.x - sim.door.x, n.z - sim.door.z) > Math.hypot(far.x - sim.door.x, far.z - sim.door.z)) far = n;
  const walk = sim.nav.route(sim.door, far)!;
  return {
    aisle: sim.nav.free(mid.x, mid.z) ? mid : { x: stop.x, z: stop.z },
    path: (u) => {
      const len = Math.max(0.1, walk.len);
      const w = (u * 1.2) % (2 * len);
      const out = w <= len;
      let at = out ? w : 2 * len - w;
      let x = walk.pts[0]!;
      let z = walk.pts[1]!;
      let fx = 0;
      let fz = 1;
      for (let k = 0; k + 3 < walk.pts.length; k += 2) {
        const dx = walk.pts[k + 2]! - walk.pts[k]!;
        const dz = walk.pts[k + 3]! - walk.pts[k + 1]!;
        const l = Math.hypot(dx, dz);
        if (l < 1e-6) continue;
        fx = out ? dx / l : -dx / l;
        fz = out ? dz / l : -dz / l;
        if (at <= l || k + 4 >= walk.pts.length) {
          const f = Math.min(1, at / l);
          x = walk.pts[k]! + dx * f;
          z = walk.pts[k + 1]! + dz * f;
          break;
        }
        at -= l;
      }
      return { x, z, fx, fz };
    },
  };
}

const dump = (sim: RoomSim): string => sim.actors.map((a) => `[s${a.slot} v${a.visit} ${a.state} ${a.parked ? "P" : ""} leg ${a.leg} at ${a.at?.name} to ${a.to?.name} prog ${a.prog.toFixed(1)}/${a.route?.len.toFixed(1)} blk ${a.blockT.toFixed(1)} as ${a.aside} sT ${a.standT.toFixed(0)} np ${a.noProgT.toFixed(0)} bp ${a.bestProg.toFixed(1)} age ${a.age.toFixed(0)} gu ${a.gaveUp} ft ${a.failT.toFixed(0)} @${a.x.toFixed(2)},${a.z.toFixed(2)} node ${a.at ? a.at.x.toFixed(2) + "," + a.at.z.toFixed(2) : "-"} rt ${a.at && sim.nav.route(a.at, sim.door) ? "ok" : "none"}]`).join(" ");

type Visit = { serial: number; visit: number; slot: number; start: number; end: number; sig: string; trace: number[]; kind: string };

describe("every grocery over two game days", () => {
  it("keeps every rule of the room, with a player who comes and goes", () => {
    const rooms = groceries();
    expect(rooms.length).toBeGreaterThanOrEqual(8);
    let totalStarted = 0;
    let totalForced = 0;
    let totalJams = 0;
    let quietJams = 0;
    let playerJams = 0;
    let present = 0;
    let presentSteps = 0;
    let longestLine = 0;
    // The busy hours (11:00 to 19:00): how many shoppers are in the room, how often three or more, how often none.
    let busySum = 0;
    let busySteps = 0;
    let busy3 = 0;
    let busy0 = 0;
    const report: string[] = [];
    let steps = 0;
    for (const room of rooms) {
      const sim = newRoomSim(room);
      const spots = spotsOf(sim);
      const tag = `room ${room.id} (${(room.design.width * room.design.depth).toFixed(0)} m2)`;
      const closeS = sim.shop.close * HOUR_S;
      const visits = new Map<number, Visit>();
      const joinOrder = new Map<number, number>();
      const servedOrder: number[] = [];
      const lastEndBySlot: number[] = [-1e9, -1e9, -1e9, -1e9];
      let lastStartSlot = -1;
      let nextJoin = 0;
      let prevPlayer: LocalFeed | null = null;
      let lastPlayerT = -1e9;
      let settle = 0;
      let steady = 0;
      let nearest = Infinity;
      const wasQueued = new Set<number>();
      advanceTo(sim, 0, null);
      const startedBefore = sim.started;
      for (let t = STEP; t <= 2 * DAY + 1e-6; t += STEP) {
        const tod = t - Math.floor(t / DAY) * DAY;
        const me = playerAt(sim, t, spots);
        // The player's own jumps (they appear, or are put somewhere): a moment to settle.
        if ((me === null) !== (prevPlayer === null) || (me !== null && prevPlayer !== null && Math.hypot(me.x - prevPlayer.x, me.z - prevPlayer.z) > 1.0)) settle = 40;
        // How long the player has stood where they are (steps).
        steady = me !== null && prevPlayer !== null && me.vx === 0 && me.vz === 0 && Math.hypot(me.x - prevPlayer.x, me.z - prevPlayer.z) < 1e-9 ? steady + 1 : 0;
        prevPlayer = me;
        if (me !== null) lastPlayerT = t;
        const before = sim.started;
        const jamsBefore = sim.jams;
        advanceTo(sim, t, me);
        if (sim.jams > jamsBefore) {
          if (t - lastPlayerT > 70) quietJams += sim.jams - jamsBefore;
          else playerJams += sim.jams - jamsBefore;
        }
        steps++;
        if (settle > 0) settle--;
        // A visit that began this step.
        if (sim.started > before) {
          for (const a of sim.actors) {
            if (a.parked || visits.has(a.serial)) continue;
            const spec = a.spec;
            visits.set(a.serial, { serial: a.serial, visit: a.visit, slot: a.slot, start: t, end: -1, sig: spec === null ? `staff` : `${spec.speed}|${spec.landing.secs}|${spec.landing.metres}|${spec.landing.pause}|${a.stops.map((s) => `${s.node.name}:${s.dwell}`).join(",")}`, trace: [], kind: spec === null ? "staff" : spec.kind });
            if (a.slot < 4) {
              // (decision 2) not the slot of the visit before when another that suits was free and rested.
              if (a.slot === lastStartSlot) {
                for (let j = 0; j < 4; j++) {
                  if (j === a.slot) continue;
                  const o = sim.actors[j] as Actor;
                  const free = o.parked && t - (lastEndBySlot[j] as number) >= REST_S && a.stops.some((s) => suitsSlot(j, s.job));
                  expect(free, `${tag}: slot ${a.slot} used twice running at ${t} while slot ${j} was free`).toBe(false);
                }
              }
              // (decision 2) a rest of REST_S since this slot's last visit ended.
              expect(t - (lastEndBySlot[a.slot] as number), `${tag}: slot ${a.slot} rest at ${t}`).toBeGreaterThanOrEqual(REST_S - 1e-6);
              lastStartSlot = a.slot;
            }
          }
        }
        let shoppers = 0;
        for (const a of sim.actors) {
          const v = visits.get(a.serial);
          if (a.parked) {
            if (v !== undefined && v.end < 0) {
              v.end = t;
              if (a.slot < 4) lastEndBySlot[a.slot] = t;
            }
            continue;
          }
          if (a.slot < 4) shoppers++;
          // (e) in no furniture or wall, and the body's centre never within the hull of a block.
          // (on its way in from, or out to, the street beyond the open door, a body is outside the room's floor.)
          const outside = (a.leg === "in" || a.leg === "out") && inRoom(room, a.x, a.z).d < 0.7;
          if (!outside) expect(roomFree(room, a.x, a.z), `${tag}: slot ${a.slot} at ${t} not free (${a.state}) off ${a.ox.toFixed(2)},${a.oz.toFixed(2)} to ${a.tox.toFixed(2)},${a.toz.toFixed(2)} base ${a.bx.toFixed(2)},${a.bz.toFixed(2)} baseFree ${sim.nav.free(a.bx, a.bz)} mode ${a.aside} resume ${a.resume} leg ${a.leg} rer ${a.rerouted} ${dump(sim)}`).toBe(true);
          if (!outside) expect(blockDistance(room, a.x, a.z), `${tag}: slot ${a.slot} at ${t} in furniture (${a.state})`).toBeGreaterThanOrEqual(HULL_RADIUS - 0.02);
          // (d) spacing, from the other bodies and from the player.
          for (const o of sim.actors) {
            if (o.slot <= a.slot || o.parked) continue;
            const d = Math.hypot(a.x - o.x, a.z - o.z);
            expect(d, `${tag}: slots ${a.slot}/${o.slot} at ${t} (${a.state}/${o.state}) ${dump(sim)} off ${a.ox.toFixed(2)},${a.oz.toFixed(2)} / ${o.ox.toFixed(2)},${o.oz.toFixed(2)} me ${me === null ? "none" : me.x.toFixed(2) + "," + me.z.toFixed(2)}`).toBeGreaterThanOrEqual(0.75);
            // (a body the player stands on is pushed out of its place in the line, and nearer the next one than the line's 0.95 m, while the player stays there.)
            const playerNear = me !== null && (Math.hypot(a.x - me.x, a.z - me.z) < 1.0 || Math.hypot(o.x - me.x, o.z - me.z) < 1.0);
            if (!playerNear && (a.state === "queue" || a.state === "served") && (o.state === "queue" || o.state === "served") && !a.moving && !o.moving && a.route === null && o.route === null) expect(d, `${tag}: line, slots ${a.slot}/${o.slot} at ${t} ${dump(sim)} me ${me === null ? "none" : me.x.toFixed(2) + "," + me.z.toFixed(2)} marks ${sim.marks.map((m) => m.x.toFixed(2) + "," + m.z.toFixed(2)).join(" ")} q ${sim.queue.members.map((m) => m.who).join(",")}`).toBeGreaterThanOrEqual(0.95 - 1e-6);
          }
          // (To within 3 cm: a body that the player and the line have pinned in a corner is moved as far as the floor lets it be.)
          // A player who stands is kept out of nobody's hull (a body's width more, in the room where the plan asks it, is held by roomActors.test.ts: with three bodies pinned round the till there is no room for more); one who walks onto a body that has nowhere to go (pinned in the lane against the furniture) is not held off it, only kept off its middle.
          // Nobody comes within the player's hull and 0.3 m (to 8 cm: a body pinned between the furniture and the player has nowhere to go) once the player has stood still for a second and a half; and nobody within the hull itself while the player walks.
          if (me !== null && settle === 0) {
            const dp = Math.hypot(a.x - me.x, a.z - me.z);
            nearest = Math.min(nearest, dp);
            expect(dp, `${tag}: slot ${a.slot} at ${t} against the player (${a.state}) me ${me.x.toFixed(2)},${me.z.toFixed(2)} v ${me.vx.toFixed(1)} steady ${steady} settle ${settle} ${dump(sim)}`).toBeGreaterThanOrEqual(steady >= 15 ? HULL_RADIUS + 0.3 - 0.08 : HULL_RADIUS - 0.03);
          }
          // (f) standing: not long at one spot but in the line, in talk, at the board and the coffee table, and the staff member at a post.
          const mayStand = a.state === "queue" || a.state === "served" || a.state === "chat" || a.job === "read" || a.job === "coffee" || a.job === "round" || a.job === "serve";
          // (a body that is trying to get on and cannot, in a crowd, may be held up longer: the room's last resort ends such a visit by 25 s without progress.)
          const held = a.route !== null || a.aside !== 0;
          if (!mayStand && t - lastPlayerT > 70) expect(a.standT, `${tag}: slot ${a.slot} at ${t} stood still in ${a.state} (job ${a.job}) ${dump(sim)}`).toBeLessThanOrEqual(held ? 45 + 1e-6 : 15.5);
          if (!mayStand && t - lastPlayerT <= 70 && !held) expect(a.standT, `${tag}: slot ${a.slot} at ${t} stood still in ${a.state} with the player there ${dump(sim)}`).toBeLessThanOrEqual(75);
          // (decision 3) a shopper's stop suits its slot's one clip.
          if (a.slot < 4 && (a.state === "dwell" || a.state === "chat")) expect(suitsSlot(a.slot, a.job), `${tag}: slot ${a.slot} at ${a.job}`).toBe(true);
          // (b) the line is first come first served.
          if (a.slot < 4) {
            const inLine = sim.queue.members.some((m) => m.who === a.slot);
            if (inLine && !wasQueued.has(a.serial)) {
              wasQueued.add(a.serial);
              joinOrder.set(a.serial, nextJoin++);
            }
            if (a.state === "served" && a.stateT < 0.25 && !servedOrder.includes(a.serial)) servedOrder.push(a.serial);
          }
          if (v !== undefined && (Math.round(t / STEP) % 5) === 0) v.trace.push(a.x, a.z);
          // A visit does not outlast its life by much.
          // (with a player in the way a visit may be held up as long as they are; it is ended at the latest by the close.)
          if (a.slot < 4 && t - lastPlayerT > 70) expect(a.age, `${tag}: slot ${a.slot} at ${t} has stayed ${a.age.toFixed(0)} s ${dump(sim)}`).toBeLessThan(LIFE_S + 90);
        }
        // How full the room is in the day's hours.
        if (tod > 9 * HOUR_S && tod < 20 * HOUR_S) {
          present += shoppers;
          presentSteps++;
        }
        if (tod >= 11 * HOUR_S && tod < 19 * HOUR_S) {
          busySum += shoppers;
          busySteps++;
          if (shoppers >= 3) busy3++;
          if (shoppers === 0) busy0++;
        }
        longestLine = Math.max(longestLine, lengthOf(sim.queue));
        // (c) the count.
        expect(shoppers, `${tag} at ${t}`).toBeLessThanOrEqual(4);
        // (a) at each close, nobody is left and the line is empty.
        if (Math.abs(tod - closeS) < STEP / 2 + 1e-6) {
          // (a body the player is looking at, still on its way out, is not taken away in front of them: it goes on out of the door.)
          expect(sim.actors.every((a) => a.parked || (me !== null && Math.hypot(a.x - me.x, a.z - me.z) < 9)), `${tag}: somebody in the room at close (${t})`).toBe(true);
          expect(lengthOf(sim.queue), `${tag}: the line at close`).toBe(0);
        }
      }
      // No body is ever taken away within 9 m of the player and in front of them (the player here has a facing).
      for (let k = 0; k + 1 < sim.vanishes.length; k += 2) expect(sim.vanishes[k]! < 9 && sim.vanishes[k + 1]! > 0, `${tag}: a body vanished ${sim.vanishes[k]!.toFixed(1)} m from the player, cosine ${sim.vanishes[k + 1]!.toFixed(2)}`).toBe(false);
      // (a) every visit that began ended (the last day's close has passed).
      for (const v of visits.values()) expect(v.end, `${tag}: visit ${v.visit} (serial ${v.serial}) began ${v.start} and never ended`).toBeGreaterThan(0);
      // (b) served in the order they joined the line.
      for (let i = 1; i < servedOrder.length; i++) expect(joinOrder.get(servedOrder[i] as number)!, `${tag}: served out of order`).toBeGreaterThan(joinOrder.get(servedOrder[i - 1] as number)!);
      expect(servedOrder.length, `${tag}: served`).toBeGreaterThan(0);
      // (g) no two visits of one day alike: the same speed, landing and stops with the same dwells.
      const day1 = [...visits.values()].filter((v) => v.start < DAY && v.kind !== "staff");
      const sigs = new Set<string>();
      for (const v of day1) {
        expect(sigs.has(v.sig), `${tag}: two visits alike (${v.sig})`).toBe(false);
        sigs.add(v.sig);
      }
      // ... and no trace repeats: the first 30 s of a long visit are not the same as a later 30 s of it, within 0.2 m.
      for (const v of day1) {
        const n = v.trace.length / 2;
        const win = 60;
        if (n < 2 * win + 10) continue;
        let same = true;
        for (let k = 0; k < win && same; k++) if (Math.hypot((v.trace[2 * k] as number) - (v.trace[2 * (win + 10 + k)] as number), (v.trace[2 * k + 1] as number) - (v.trace[2 * (win + 10 + k) + 1] as number)) > 0.2) same = false;
        expect(same, `${tag}: visit ${v.visit} repeats itself`).toBe(false);
      }
      // The schedule's own visits all came, but for those the cap and the slots could not take.
      let wanted = 0;
      for (let k = 0; k < slotsPerDay(); k++) if (arrivalAt(room, k) !== null) wanted++;
      expect(sim.started - startedBefore, `${tag}: some of the day's ${wanted} arrivals came`).toBeGreaterThan(0);
      totalStarted += sim.started;
      totalForced += sim.forced;
      totalJams += sim.jams;
      report.push(`${tag} visits ${sim.started - startedBefore} forced ${sim.forced} jammed ${sim.jams} skipped ${sim.skipped} why ${sim.skipWhy.join(',')} nearest to the player ${nearest.toFixed(2)}`);
    }
    // A body is sent out by the clock only when something kept it: the player or a very long visit; it should be rare.
    report.push(`quiet jams ${quietJams} player jams ${playerJams} mean shoppers (9h-20h) ${(present / presentSteps).toFixed(2)} longest line ${longestLine}`);
    // The room is alive: shoppers are about at the day's busy hours, and a line forms.
    const busyMean = busySum / busySteps;
    report.push(`busy 11-19h: mean ${busyMean.toFixed(2)} three-or-more ${(busy3 / busySteps).toFixed(3)} empty ${(busy0 / busySteps).toFixed(3)}`);
    expect(busyMean, report.join(' | ')).toBeGreaterThanOrEqual(1.8);
    expect(busyMean, report.join(' | ')).toBeLessThanOrEqual(2.8);
    expect(busy3 / busySteps, report.join(' | ')).toBeGreaterThanOrEqual(0.1);
    expect(busy0 / busySteps, report.join(' | ')).toBeLessThanOrEqual(0.25);
    expect(present / presentSteps, report.join(' | ')).toBeGreaterThan(0.3);
    expect(longestLine, report.join(' | ')).toBeGreaterThanOrEqual(3);
    expect(quietJams, `of ${totalStarted} visits (${totalJams} jammed, ${totalForced} sent out) ${report.join(' | ')}`).toBeLessThanOrEqual(Math.ceil(totalStarted * 0.02));
    expect(steps).toBeGreaterThan(0);
  }, timeLimit(900_000));

  it("leaves a valid room after the hour jumps forward five hours, then back three, and across closing", () => {
    for (const room of groceries().slice(0, 6)) {
      const sim = newRoomSim(room);
      const spots = spotsOf(sim);
      const closeS = sim.shop.close * HOUR_S;
      const check = (t: number, tag: string): void => {
        const seen: number[] = [];
        for (const a of sim.actors) {
          if (a.parked) continue;
          expect(Number.isFinite(a.x + a.z + a.yaw), tag).toBe(true);
          if (!((a.leg === "in" || a.leg === "out") && inRoom(room, a.x, a.z).d < 0.7)) {
            expect(roomFree(room, a.x, a.z), `${tag}: slot ${a.slot} at ${t}`).toBe(true);
            expect(blockDistance(room, a.x, a.z), `${tag}: furniture`).toBeGreaterThanOrEqual(HULL_RADIUS - 0.02);
          }
          expect(seen.includes(a.serial), `${tag}: an actor twice`).toBe(false);
          seen.push(a.serial);
          for (const o of sim.actors) if (o.slot > a.slot && !o.parked) expect(Math.hypot(a.x - o.x, a.z - o.z), `${tag}: spacing`).toBeGreaterThanOrEqual(0.75);
        }
        const visitIds = sim.actors.filter((a) => !a.parked && a.slot < 4).map((a) => a.visit);
        expect(new Set(visitIds).size, `${tag}: a visit twice`).toBe(visitIds.length);
      };
      let t = 10 * HOUR_S;
      advanceTo(sim, t, null);
      check(t, `${room.id} start`);
      for (const jump of [5 * HOUR_S, -3 * HOUR_S, 7 * HOUR_S, 30, 90]) {
        t += jump;
        for (let k = 0; k < 400; k++) {
          t += STEP;
          advanceTo(sim, t, k % 2 === 0 ? playerAt(sim, t, spots) : null);
          if (k % 20 === 0) check(t, `${room.id} after a jump of ${jump}`);
        }
      }
      // Across closing: the room fills at the busy hour, the hour jumps to a minute before close, and by close everyone is out and the line is empty.
      advanceTo(sim, 11 * HOUR_S, null);
      advanceTo(sim, closeS - 60, null);
      for (let u = closeS - 60 + STEP; u <= closeS + 2; u += STEP) {
        advanceTo(sim, u, null);
        if (u > closeS) {
          expect(sim.actors.every((a) => a.parked), `${room.id} closing: somebody left at ${u}`).toBe(true);
          expect(lengthOf(sim.queue)).toBe(0);
        }
      }
    }
  }, timeLimit(300_000));

  it("keeps every body out of the player's hull and 0.3 m, while the player steps up to the till at a walking pace as a shopper is served and while they walk out through those leaving it", () => {
    let served = 0;
    let leaving = 0;
    let nearest = Infinity;
    for (const room of groceries().slice(0, 8)) {
      const sim = newRoomSim(room);
      const spots = spotsOf(sim);
      let prev: LocalFeed | null = null;
      let settle = 0;
      let steady = 0;
      advanceTo(sim, 0, null);
      for (let t = STEP; t <= 2 * DAY + 1e-6; t += STEP) {
        const me = playerAt(sim, t, spots, 5, 2);
        if ((me === null) !== (prev === null) || (me !== null && prev !== null && Math.hypot(me.x - prev.x, me.z - prev.z) > 1.0)) settle = 40;
        steady = me !== null && prev !== null && me.vx === 0 && me.vz === 0 && Math.hypot(me.x - prev.x, me.z - prev.z) < 1e-9 ? steady + 1 : 0;
        prev = me;
        advanceTo(sim, t, me);
        if (settle > 0) settle--;
        if (me === null || settle > 0) continue;
        for (const a of sim.actors) {
          if (a.parked) continue;
          const d = Math.hypot(a.x - me.x, a.z - me.z);
          nearest = Math.min(nearest, d);
          if (a.state === "served" && Math.hypot(me.x - sim.counter.x, me.z - sim.counter.z) < 2) served++;
          if (a.state === "leaving" && Math.hypot(me.x - sim.counter.x, me.z - sim.counter.z) < 3) leaving++;
          expect(d, `room ${room.id} slot ${a.slot} at ${t} against the player (${a.state}) me ${me.x.toFixed(2)},${me.z.toFixed(2)} v ${me.vx.toFixed(1)},${me.vz.toFixed(1)} steady ${steady} ${dump(sim)}`).toBeGreaterThanOrEqual(steady >= 15 ? HULL_RADIUS + 0.3 - 0.08 : HULL_RADIUS - 0.03);
        }
      }
    }
    // The cases were met: a shopper was served with the player near the till, and one was leaving it as the player walked out.
    expect(served, "a shopper was served with the player stepping up").toBeGreaterThan(20);
    expect(leaving, "a shopper was leaving with the player at the till").toBeGreaterThan(5);
    expect(nearest).toBeGreaterThan(HULL_RADIUS - 0.03);
  }, 120_000);

  it("is the same room by two frame sequences to one time, within a centimetre, with no player", () => {
    for (const room of groceries().slice(0, 6)) {
      const T = 9.5 * HOUR_S + 12.3;
      const a = newRoomSim(room);
      advanceTo(a, T, null);
      const b = newRoomSim(room);
      advanceTo(b, T, null);
      let ta = T;
      let tb = T;
      let rng = 7;
      while (tb < T + 300) {
        rng = (rng * 1103515245 + 12345) & 0x7fffffff;
        tb += 0.017 + ((rng % 1000) / 1000) * 1.9;
        advanceTo(b, tb, null);
      }
      while (ta < tb - 1e-9) {
        ta = Math.min(tb, ta + 0.0166);
        advanceTo(a, ta, null);
      }
      advanceTo(a, tb, null);
      for (let s = 0; s < a.actors.length; s++) {
        const x = a.actors[s] as Actor;
        const y = b.actors[s] as Actor;
        expect(x.parked, `${room.id} slot ${s}`).toBe(y.parked);
        expect(Math.hypot(x.x - y.x, x.z - y.z), `${room.id} slot ${s}`).toBeLessThan(0.01);
        expect(x.state).toBe(y.state);
      }
    }
  }, timeLimit(300_000));
});

describe("how the bodies are drawn moving", () => {
  it("never draws a body further than its speed carries it between frames, never turns it faster than it can turn, and never walks it sideways or back", () => {
    let checked = 0;
    let turned = 0;
    let walked = 0;
    for (const room of groceries().slice(0, 5)) {
      const sim = newRoomSim(room);
      const t0 = 11 * HOUR_S;
      advanceTo(sim, t0, null);
      const dt = 1 / 60;
      const last = new Map<number, { x: number; z: number; yaw: number; speed: number; step: number }>();
      const lastStepYaw = new Map<number, number>();
      const sides = new Map<number, number[]>();
      for (let f = 1; f <= 60 * 900; f++) {
        advanceTo(sim, t0 + f * dt, null);
        for (const a of sim.actors) {
          const at = place(sim, a.slot, sim.alpha);
          const was = last.get(a.slot);
          if (!a.parked && was !== undefined && was.step === a.serial) {
            const d = Math.hypot(at.x - was.x, at.z - was.z);
            const v = Math.max(a.speed, was.speed, a.aside !== 0 ? 1 : 0);
            expect(d, `room ${room.id} slot ${a.slot} (${a.state}) jumped at frame ${f}`).toBeLessThanOrEqual(v * dt + 0.05);
            let dy = at.yaw - was.yaw;
            dy -= Math.PI * 2 * Math.round(dy / (Math.PI * 2));
            expect(Math.abs(dy), `room ${room.id} slot ${a.slot} turned at frame ${f}`).toBeLessThanOrEqual(TURN * dt * 1.02 + 1e-6);
            checked++;
          }
          last.set(a.slot, { x: at.x, z: at.z, yaw: at.yaw, speed: a.speed, step: a.parked ? -1 : a.serial });
        }
        // Per step (the sim's own): the way a body went against the way it faces after the step.
        if (f % 6 === 0) {
          for (const a of sim.actors) {
            if (a.parked) continue;
            const dx = a.x - a.px;
            const dz = a.z - a.pz;
            const d = Math.hypot(dx, dz);
            const was = lastStepYaw.get(a.slot);
            lastStepYaw.set(a.slot, a.yaw);
            if (was === undefined || a.state === "landing" || d < 1e-4 || (a.leg === "in" || a.leg === "out")) continue;
            const along = dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw);
            const side = Math.abs(dx * Math.cos(a.yaw) - dz * Math.sin(a.yaw));
            walked++;
            // (Sideways: a little in any step, and in all, over any half second, no more than 0.15 m; backwards, none to speak of.)
            const win = sides.get(a.slot) ?? [];
            win.push(side);
            if (win.length > 5) win.shift();
            sides.set(a.slot, win);
            expect(side, `room ${room.id} slot ${a.slot} sideways in ${a.state}/${a.aside}`).toBeLessThanOrEqual(0.1);
            expect(win.reduce((x, y) => x + y, 0), `room ${room.id} slot ${a.slot} sideways over half a second in ${a.state}/${a.aside}`).toBeLessThanOrEqual(0.2);
            expect(along, `room ${room.id} slot ${a.slot} backwards in ${a.state}/${a.aside}`).toBeGreaterThanOrEqual(-0.05);
            if (Math.abs(a.yaw - a.pyaw) > 1e-6) turned++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
    expect(walked).toBeGreaterThan(100);
    expect(turned).toBeGreaterThan(10);
  }, timeLimit(600_000));
});
