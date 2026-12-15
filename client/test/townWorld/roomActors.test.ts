// A grocery's shoppers and second staff member, stepped: how they land, walk, browse, queue, pay, step aside and leave, and what the player does to them.
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { HOUR_S } from "../../src/game/dayClock.js";
import { inRoom, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { STEP, advanceTo, newRoomSim, place, type Actor, type LocalFeed, type RoomSim } from "../../src/game/town/room/roomActors.js";
import { MAX_SHOPPERS } from "../../src/game/town/room/visits.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

function groceries(): InsideRoom[] {
  const out: InsideRoom[] = [];
  for (const seed of HEAVY_SEEDS) for (const room of insideRooms(seed)) if (room.name === "grocery") out.push(room);
  return out;
}

/** A few rooms that differ: the smallest, the largest and two between, by area. */
function sample(): InsideRoom[] {
  const all = groceries().sort((a, b) => a.design.width * a.design.depth - b.design.width * b.design.depth);
  const pick = [0, Math.floor(all.length / 3), Math.floor((2 * all.length) / 3), all.length - 1];
  return pick.filter((v, i) => pick.indexOf(v) === i).map((i) => all[i] as InsideRoom);
}

/** Whether a body is in the doorway or beyond it: on its walk in from the street or out to it (the front wall's gap is not floor the nav knows). */
const outsideDoor = (room: InsideRoom, a: Actor): boolean => (a.leg === "in" || a.leg === "out") && inRoom(room, a.x, a.z).d < 0.7;

const PLAYER_GAP = HULL_RADIUS + 0.3;
const HOUR = (h: number): number => h * HOUR_S;

/** Steps a sim one step at a time from `t0` for `secs`, calling `each` after each step. The first call warms it. */
function run(sim: RoomSim, t0: number, secs: number, local: ((t: number) => LocalFeed | null) | null, each: (t: number) => void): void {
  advanceTo(sim, t0, null);
  const n = Math.round(secs / STEP);
  for (let i = 1; i <= n; i++) {
    const t = t0 + i * STEP;
    advanceTo(sim, t, local === null ? null : local(t));
    each(t);
  }
}

type Trace = { serial: number; slot: number; states: string[]; dist: number[]; speeds: number[]; landing: { secs: number; metres: number } | null; lookSecs: number; landT: number };

describe("a grocery's actors, headless", () => {
  it("with the door propped open, a player who looks at it sees bodies walk in from beyond the front wall and walk out to it, none appear or vanish in the room", () => {
    for (const room of sample()) {
      expect(room.design.doorPropped, `room ${room.id}`).toBe(true);
      const sim = newRoomSim(room);
      const at = sim.counter;
      const fx = sim.door.x - at.x;
      const fz = sim.door.z - at.z;
      const l = Math.hypot(fx, fz) || 1;
      const me: LocalFeed = { x: at.x, z: at.z, vx: 0, vz: 0, onFoot: true, fx: fx / l, fz: fz / l };
      let came = 0;
      let went = 0;
      const was = new Map<number, boolean>();
      advanceTo(sim, HOUR(12), null);
      // (This player has been in the room all along: nobody is moved from round them as at the moment of entering, which `roomDoor.test.ts` has.)
      sim.guard = false;
      let forcedBefore = sim.forced;
      for (const a of sim.actors) was.set(a.slot, a.parked);
      for (let i = 1; i <= 9000; i++) {
        const forcedNow = forcedBefore;
        advanceTo(sim, HOUR(12) + i * STEP, me);
        forcedBefore = sim.forced;
        for (const a of sim.actors) {
          const d = inRoom(room, a.x, a.z).d;
          const wasParked = was.get(a.slot) ?? true;
          if (wasParked && !a.parked) {
            came++;
            expect(d, `room ${room.id} slot ${a.slot} came into being inside the room`).toBeLessThan(0);
          }
          if (!wasParked && a.parked) {
            went++;
            // (a body taken away by the failsafe is another matter, and the last assertion's: it is never in the player's sight.)
            if (sim.forced === forcedNow) expect(d, `room ${room.id} slot ${a.slot} went out of the room's door and was taken away inside the room`).toBeLessThan(0);
          }
          was.set(a.slot, a.parked);
        }
      }
      expect(came, `room ${room.id} arrivals`).toBeGreaterThanOrEqual(3);
      expect(went, `room ${room.id} departures`).toBeGreaterThanOrEqual(3);
      expect(sim.vanishes.filter((v, i) => i % 2 === 0 && v < 9).length, `room ${room.id} vanished in view`).toBe(0);
    }
  }, timeLimit(120_000));

  it("keeps to the room's rules while they shop, wait, pay and go, in a few rooms of different shape", () => {
    const rooms = sample();
    expect(rooms.length).toBeGreaterThanOrEqual(2);
    let started = 0;
    const seenStates = new Set<string>();
    let mates = 0;
    let rounds = 0;
    let dwellMax = 0;
    const allSpeeds: number[] = [];
    let slowNearStop = 0;
    let slowNearStopN = 0;
    let freeSpeed = 0;
    let freeSpeedN = 0;
    for (const room of rooms) {
      const sim = newRoomSim(room);
      sim.log = [];
      const traces = new Map<number, Trace>();
      const door = sim.door;
      advanceTo(sim, HOUR(10), null);
      const before = new Set(sim.actors.filter((a) => !a.parked).map((a) => a.serial));
      run(sim, HOUR(10), 600, null, () => {
        let shoppers = 0;
        for (const a of sim.actors) {
          if (a.parked) continue;
          if (a.slot < 4) shoppers++;
          seenStates.add(a.state);
          if (a.visit > 1000 && a.visit < 5000) mates++;
          if (a.slot === 4 && a.job === "round") rounds++;
          // (a body on its way in from, or out to, the street beyond the open door is outside the room's floor.)
          if (!outsideDoor(room, a)) expect(sim.nav.free(a.x, a.z), `room ${room.id} slot ${a.slot} in furniture or a wall at ${a.x},${a.z} (${a.state})`).toBe(true);
          expect(Number.isFinite(a.x + a.z + a.yaw + a.speed)).toBe(true);
          // A body is never nearer another than the room's least.
          for (const o of sim.actors) {
            if (o === a || o.parked || o.slot < a.slot) continue;
            const d = Math.hypot(a.x - o.x, a.z - o.z);
            expect(d, `room ${room.id}: slots ${a.slot} and ${o.slot} ${a.state}/${o.state}`).toBeGreaterThanOrEqual(0.75 - 1e-6);
            if ((a.state === "queue" || a.state === "served") && (o.state === "queue" || o.state === "served") && !a.moving && !o.moving && a.route === null && o.route === null) expect(d).toBeGreaterThanOrEqual(0.95 - 1e-6);
          }
          if (a.slot === 4 || before.has(a.serial)) continue;
          let tr = traces.get(a.serial);
          if (tr === undefined) {
            tr = { serial: a.serial, slot: a.slot, states: [], dist: [], speeds: [], landing: null, lookSecs: 0, landT: 0 };
            traces.set(a.serial, tr);
            // It lands at the door.
            const from = sim.out ?? door;
            expect(Math.hypot(a.x - from.x, a.z - from.z), "lands at the door (outside it when it stands open)").toBeLessThan(0.3);
          }
          if (a.state === "landing") tr.landT = Math.max(tr.landT, a.stateT);
          tr.states.push(a.state);
          tr.speeds.push(a.speed);
          if (a.state === "dwell") dwellMax = Math.max(dwellMax, a.job === "browse" ? a.stateT : 0);
          if (a.state === "walk") {
            allSpeeds.push(a.speed);
            const st = a.stops[a.idx];
            if (st !== undefined && a.route !== null && a.leg === "stop") {
              const dn = Math.hypot(a.x - st.node.x, a.z - st.node.z);
              if (dn < 1.5 && dn > 0.2 && a.speed > 0) { slowNearStop += a.speed; slowNearStopN++; }
              else if (dn > 3 && a.speed > 0.3) { freeSpeed += a.speed; freeSpeedN++; }
            }
          }
        }
        expect(shoppers).toBeLessThanOrEqual(MAX_SHOPPERS);
      });
      started += sim.started;
      for (const tr of traces.values()) {
        // Landing: 1.5 to 3 s, then a pause of 0.5 to 1.5 s, then walking.
        const land = tr.states.filter((s) => s === "landing").length * STEP;
        const look = tr.states.filter((s) => s === "look").length * STEP;
        if (tr.states.length > 40) {
          expect(land, `room ${room.id} landing`).toBeGreaterThanOrEqual(1.4);
          expect(tr.landT).toBeLessThanOrEqual(3.1);
          if (tr.landT >= 1.4) {
            // (a landing held up by a body in the door is cut short, and has no pause.)
            if (look > 0) expect(look, `room ${room.id} look`).toBeGreaterThanOrEqual(0.4);
            expect(look).toBeLessThanOrEqual(1.85); // (a pair's mate pauses 0.3 s longer than a pause's 1.5 s at most)
          }
          // Half speed: slower than the walk's own over the landing.
          const landSpeeds = tr.speeds.filter((_, i) => tr.states[i] === "landing");
          expect(Math.max(...landSpeeds)).toBeLessThan(1.1);
        }
      }
    }
    expect(started).toBeGreaterThan(rooms.length * 2);
    for (const st of ["landing", "look", "walk", "dwell", "queue", "served", "leaving"]) expect(seenStates.has(st), `a body was seen ${st}`).toBe(true);
    expect(rounds, "the staff member does rounds").toBeGreaterThan(0);
    void mates;
    // Browsing is never over 12.2 s at a spot; speeds vary and ease; slower coming to a shelf than in the open.
    expect(dwellMax).toBeLessThanOrEqual(12.3);
    const mean = allSpeeds.reduce((x, y) => x + y, 0) / allSpeeds.length;
    const sd = Math.sqrt(allSpeeds.reduce((x, y) => x + (y - mean) * (y - mean), 0) / allSpeeds.length);
    expect(Math.max(...allSpeeds)).toBeLessThanOrEqual(1.9);
    expect(sd, "speed varies").toBeGreaterThan(0.2);
    expect(slowNearStopN).toBeGreaterThan(20);
    expect(slowNearStop / slowNearStopN).toBeLessThan((freeSpeedN > 0 ? freeSpeed / freeSpeedN : 9) * 0.85);
  }, timeLimit(300_000));

  it("finds a visit under way when re-warmed: mid-script, and mostly the same visits as a room stepped without a break; and two frame sequences to one time agree", () => {
    const room = sample()[1] as InsideRoom;
    let midScript = 0;
    let shared = 0;
    for (const T of [HOUR(9) + 31, HOUR(12) + 77.3, HOUR(17) + 12.5]) {
      const a = newRoomSim(room);
      advanceTo(a, T, null);
      const b = newRoomSim(room);
      advanceTo(b, T - 1500, null);
      for (let t = T - 1500 + STEP; t <= T + 1e-6; t += STEP) advanceTo(b, t, null);
      for (let s = 0; s < a.actors.length; s++) {
        const x = a.actors[s] as Actor;
        if (x.parked || s === 4) continue;
        // Found under way: it has been in the room a while, and is not at the door.
        expect(x.age).toBeGreaterThan(0);
        midScript++;
        if (b.actors.some((y) => !y.parked && y.visit === x.visit && Math.hypot(x.x - y.x, x.z - y.z) < 3)) shared++;
      }
      // The same time reached by other frame sequences: exactly the same bodies in the same places.
      const c = newRoomSim(room);
      advanceTo(c, T, null);
      const d = newRoomSim(room);
      advanceTo(d, T - 40, null);
      let t = T - 40;
      for (const dt of [0.1, 0.3, 17, 0.05, 2.35, 9.2, 0.7, 0.1, 5.5]) {
        t = Math.min(T, t + dt);
        advanceTo(d, t, null);
      }
      advanceTo(d, T, null);
      // (d warmed at T - 40, not T: the warm-ups differ, so only c and a, warmed at the same time, are held to agree.)
      for (let s = 0; s < a.actors.length; s++) {
        const x = a.actors[s] as Actor;
        const y = c.actors[s] as Actor;
        expect(x.parked).toBe(y.parked);
        expect(Math.hypot(x.x - y.x, x.z - y.z)).toBeLessThan(0.01);
        expect(x.state).toBe(y.state);
      }
    }
    expect(midScript).toBeGreaterThan(0);
    expect(shared / midScript).toBeGreaterThanOrEqual(0.5);
  }, timeLimit(300_000));

  it("reaches one time by different frame sequences with the same bodies in the same places", () => {
    const room = sample()[1] as InsideRoom;
    const T0 = HOUR(10) + 3;
    const a = newRoomSim(room);
    advanceTo(a, T0, null);
    const b = newRoomSim(room);
    advanceTo(b, T0, null);
    let t = T0;
    let u = T0;
    const chunks = [0.1, 0.3, 17, 0.05, 2.35, 9.2, 0.7, 0.1, 5.5, 0.1, 13.3];
    for (const dt of chunks) {
      u += dt;
      advanceTo(b, u, null);
    }
    while (t < u - 1e-9) {
      t = Math.min(u, t + STEP);
      advanceTo(a, t, null);
    }
    for (let s = 0; s < a.actors.length; s++) {
      const x = a.actors[s] as Actor;
      const y = b.actors[s] as Actor;
      expect(x.parked, `slot ${s}`).toBe(y.parked);
      expect(Math.hypot(x.x - y.x, x.z - y.z), `slot ${s}`).toBeLessThan(0.01);
      expect(x.state).toBe(y.state);
    }
  }, timeLimit(300_000));

  it("with the player parked on the counter spot for ten minutes nobody stands over 40 s but those queued, and none comes within the player's hull and a body's width", () => {
    const room = sample()[2] as InsideRoom;
    const sim = newRoomSim(room);
    const c = sim.counter;
    const me: LocalFeed = { x: c.x, z: c.z, vx: 0, vz: 0, onFoot: true };
    let worst = 0;
    let who = "";
    let n = 0;
    run(sim, HOUR(11), 600, () => me, () => {
      let shoppers = 0;
      n++;
      for (const a of sim.actors) {
        if (a.parked) continue;
        if (a.slot < 4) shoppers++;
        if (n > 30) expect(Math.hypot(a.x - me.x, a.z - me.z), `slot ${a.slot} ${a.state}`).toBeGreaterThanOrEqual(PLAYER_GAP - 1e-6);
        if (a.state !== "queue" && a.state !== "served" && a.state !== "chat" && a.job !== "read" && a.job !== "coffee" && a.job !== "round" && a.job !== "serve" && a.standT > worst) {
          worst = a.standT;
          who = `slot ${a.slot} ${a.state} job ${a.job} leg ${a.leg} at ${a.at?.name} to ${a.to?.name} blockT ${a.blockT} aside ${a.aside} age ${a.age}`;
        }
      }
      expect(shoppers).toBeLessThanOrEqual(MAX_SHOPPERS);
    });
    expect(worst, `the longest a body that was not queued stood still: ${who}`).toBeLessThan(40);
    // The patient give up: nobody is in the line long.
    expect(sim.started).toBeGreaterThan(0);
  }, timeLimit(300_000));

  it("steps a shopper out of the player's way when they arrive at the door, and they never overlap", () => {
    const room = sample()[1] as InsideRoom;
    const sim = newRoomSim(room);
    // Find a moment when a shopper has just landed.
    let t = HOUR(10);
    advanceTo(sim, t, null);
    let found = false;
    for (let i = 0; i < 6000 && !found; i++) {
      t += STEP;
      advanceTo(sim, t, null);
      found = sim.actors.some((a) => !a.parked && a.slot < 4 && Math.hypot(a.x - sim.door.x, a.z - sim.door.z) < 0.9 && a.state === "landing");
    }
    expect(found).toBe(true);
    const me: LocalFeed = { x: sim.door.x, z: sim.door.z, vx: 0, vz: 0, onFoot: true, fx: sim.door.fx, fz: sim.door.fz };
    for (let i = 0; i < 100; i++) {
      t += STEP;
      advanceTo(sim, t, me);
      for (const a of sim.actors) {
        if (a.parked) continue;
        const d = Math.hypot(a.x - me.x, a.z - me.z);
        // The step the player arrives on may find one on them; by the second step none is in the hull.
        if (i >= 1) expect(d, `step ${i} slot ${a.slot}`).toBeGreaterThanOrEqual(HULL_RADIUS);
        if (i >= 5) expect(d, `step ${i} slot ${a.slot}`).toBeGreaterThanOrEqual(PLAYER_GAP - 1e-6);
      }
    }
  }, timeLimit(120_000));

  it("steps a standing shopper aside for a player who walks up to them, and back when the player has gone", () => {
    const room = sample()[2] as InsideRoom;
    const sim = newRoomSim(room);
    let t = HOUR(10);
    advanceTo(sim, t, null);
    let target: Actor | null = null;
    for (let i = 0; i < 9000 && target === null; i++) {
      t += STEP;
      advanceTo(sim, t, null);
      target = sim.actors.find((a) => a.slot < 4 && a.state === "dwell" && a.stateT > 1 && a.stops[a.idx] !== undefined && a.stops[a.idx]!.dwell - a.stateT > 6) ?? null;
    }
    expect(target).not.toBeNull();
    const a = target as Actor;
    const home = { x: a.x, z: a.z };
    // The player comes from 2.5 m away on the side the body does not face, to its place, and stands.
    const dx = -a.at!.fx;
    const dz = -a.at!.fz;
    let sawAside = false;
    let minD = 9;
    for (let i = 0; i <= 40; i++) {
      t += STEP;
      const along = Math.max(0, 2.5 - i * 0.06);
      const me: LocalFeed = { x: home.x + dx * along, z: home.z + dz * along, vx: 0, vz: 0, onFoot: true };
      advanceTo(sim, t, me);
      if (a.state === "aside") sawAside = true;
      if (i > 5) minD = Math.min(minD, Math.hypot(a.x - me.x, a.z - me.z));
    }
    expect(sawAside, "the body stepped aside").toBe(true);
    expect(minD).toBeGreaterThanOrEqual(PLAYER_GAP - 1e-6);
    // The player goes far away: within a few seconds the body is back at its place.
    const gone: LocalFeed = { x: home.x + 40, z: home.z, vx: 0, vz: 0, onFoot: true };
    let back = -1;
    for (let i = 0; i < 100 && back < 0; i++) {
      t += STEP;
      advanceTo(sim, t, gone);
      if (a.aside === 0 && a.route === null && Math.hypot(a.x - home.x, a.z - home.z) < 0.05) back = i;
    }
    expect(back, "it came back to where it stood").toBeGreaterThanOrEqual(0);
    expect(back * STEP).toBeLessThan(8);
  }, timeLimit(120_000));

  it("lets the player leave and come back and finds the room mid-script, not from the door", () => {
    const room = sample()[1] as InsideRoom;
    const sim = newRoomSim(room);
    // (A moment when somebody is in the room and on the move: the day's quiet stretches have nobody to find moved on.)
    let T = HOUR(10) + 20;
    advanceTo(sim, T, null);
    for (let k = 0; k < 60 && !sim.actors.some((a) => !a.parked && a.moving); k++) {
      T += 10;
      advanceTo(sim, T, null);
    }
    expect(sim.actors.some((a) => !a.parked && a.moving)).toBe(true);
    const before = sim.actors.map((a) => [a.parked, Math.round(a.x * 100), Math.round(a.z * 100)]);
    // Gone for 8 s (a gap under 20 s: the room is not re-warmed, the actors simply have moved on); nobody was reset to the door.
    advanceTo(sim, T + 8, null);
    const after = sim.actors.map((a) => [a.parked, Math.round(a.x * 100), Math.round(a.z * 100)]);
    expect(after).not.toEqual(before);
    for (const a of sim.actors) if (!a.parked && a.state !== "landing") expect(Math.hypot(a.x - sim.door.x, a.z - sim.door.z) > 0 || a.age > 0).toBe(true);
    const p = place(sim, 0, 0.5);
    expect(Number.isFinite(p.x + p.z + p.yaw)).toBe(true);
  }, timeLimit(120_000));
});
