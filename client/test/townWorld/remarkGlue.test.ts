// The remarks as the room's hook says them: cutting the line, standing at a browser's elbow, a soaked or drunk entry, with the room's gate and its holds.
import "../../src/terrain.js";
import { beforeEach, describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { HOUR_S } from "../../src/game/dayClock.js";
import { newReact, stepReact, type ReactSet, type Seen } from "../../src/game/town/peopleReact.js";
import { wayRound } from "../../src/game/town/room/roomActors.js";
import { navOf, type Nav } from "../../src/game/town/room/roomNav.js";
import { currentRoomLife, forgetRoomLife, stepRoomLife } from "../../src/game/town/room/roomLife.js";
import { clearSaid } from "../../src/game/town/room/roomLifeDebug.js";
import { setFeedPlayer } from "../../src/game/town/room/roomFeed.js";
import { resetTalkFeed, TALK_FEED } from "../../src/game/town/room/talkFeed.js";
import { resetRemarks } from "../../src/game/town/room/talkTarget.js";
import { waitOf } from "../../src/game/town/room/roomQueue.js";
import { REMARK } from "../../src/game/town/talkWords.js";
import { insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

const DT = 0.1;
const hour = (t: number): number => 12 + t / HOUR_S;
const groceries = (): InsideRoom[] => HEAVY_SEEDS.flatMap((s) => insideRooms(s).filter((r) => r.name === "grocery" && r.site === undefined));
const placeOf = (r: InsideRoom): number => r.building * 64 + r.unit;
const ALL_REMARKS: readonly string[] = Object.values(REMARK).flat();
const saidRemarks = (set: ReactSet): string[] => set.said.filter((q) => q.kind === "talk").map((q) => q.text);

/** The room's slots (consecutive keys), and one keeper beside the till. */
function peopleOf(room: InsideRoom, first: number): Seen[] {
  const nav = navOf(room);
  const at = nav.nodeAt("door")!;
  const counter = nav.nodeAt("counter")!;
  const out: Seen[] = [];
  const staff2 = room.design.width * room.design.depth >= 64;
  for (let i = 0; i < (staff2 ? 5 : 4); i++) out.push({ key: first + i, x: at.x, y: room.floorY, z: at.z, yaw: 0, scale: 1, walking: false, seated: false, sheltered: true, fixed: true, partner: -1, venue: "shop", staff: i === 4, place: placeOf(room) });
  out.push({ key: first + 9, x: counter.x - counter.fx * 0.9, y: room.floorY, z: counter.z - counter.fz * 0.9, yaw: 0, scale: 1, walking: false, seated: false, sheltered: true, fixed: true, partner: -1, venue: "shop", staff: true, place: -1 });
  return out;
}

type Me = { x: number; z: number };
/** One frame of the people's clock and the room's hook, the player standing at `me` on foot. */
function frame(set: ReactSet, people: Seen[], room: InsideRoom, me: Me | null, t: number, leave?: (k: number) => boolean): void {
  const p = me === null ? null : { x: me.x, y: room.floorY, z: me.z, vx: 0, vz: 0, onFoot: true };
  setFeedPlayer(p);
  stepReact(set, people, [], p, DT, hour(t), () => false);
  stepRoomLife(set, people, room, () => false, leave);
}

beforeEach(() => {
  resetTalkFeed();
  resetRemarks();
  forgetRoomLife();
  clearSaid();
});

describe("a way round the player", () => {
  const to = { name: "stop:a", kind: "stop", x: 5, z: 0, fx: 0, fz: 1, id: 1 };
  const nav = (direct: number | null, around: number | null): Pick<Nav, "detour"> => ({
    detour: (_x, _z, _to, avoid) => {
      const len = avoid.length === 0 ? direct : around;
      return len === null ? null : { pts: new Float32Array([0, 0, 5, 0]), len };
    },
  });
  it("is one within 3 m more than the direct way, and not a longer one, none, or no destination", () => {
    expect(wayRound(nav(6, 8.9), 0, 0, to, 1, 0)).toBe(true);
    expect(wayRound(nav(6, 9.1), 0, 0, to, 1, 0)).toBe(false);
    expect(wayRound(nav(6, null), 0, 0, to, 1, 0)).toBe(false);
    expect(wayRound(nav(null, 5), 0, 0, to, 1, 0)).toBe(false);
    expect(wayRound(nav(6, 6), 0, 0, null, 1, 0)).toBe(false);
  });
});

describe("remarks in a grocery", () => {
  it("someone cut in front of says a cut line once; a browser at the elbow says a close line; never twice in 8 s", () => {
    const room = groceries().find((r) => r.design.width * r.design.depth > 90) as InsideRoom;
    const set = newReact();
    const people = peopleOf(room, 100);
    const nav = navOf(room);
    const marks = [1, 2, 3, 4].map((k) => nav.nodeAt(`queue${k}`)!);
    TALK_FEED.me.onFoot = true;
    TALK_FEED.me.inRoom = room.id;
    TALK_FEED.me.bought = true;
    const far = nav.nodes.filter((n) => n.name.startsWith("stop:"))[0]!;
    let me: Me = { x: far.x, z: far.z };
    let t = 0;
    let cutAt = -1;
    let cutSaid: string | null = null;
    let closeSaid: string | null = null;
    let closeFrom = -1;
    let lastKind = "";
    const log: { t: number; text: string }[] = [];
    // A caption is one object: `say` makes a new one for each line said and the set only ages it, so identity (not a float time) tells one caption from the next.
    const seen = new WeakSet<object>();
    for (; t < 2400 && closeSaid === null; t += DT) {
      frame(set, people, room, me, t);
      for (const q of set.said) if (q.kind === "talk" && !seen.has(q)) {
        seen.add(q);
        log.push({ t, text: q.text });
        if ((REMARK.cut as readonly string[]).includes(q.text)) {
          cutSaid = q.text;
          const rows = (globalThis as { __portAshtonRoomLife?: { said(): { text: string }[] } }).__portAshtonRoomLife!.said();
          expect(rows.some((r) => r.text === q.text), "the read-out lists it").toBe(true);
        }
        if ((REMARK.close as readonly string[]).includes(q.text)) closeSaid = q.text;
        lastKind = q.text;
      }
      const life = currentRoomLife();
      if (life === null || life.sim.warming) continue;
      if (cutAt < 0) {
        // Somebody has waited 3 s in the line at a mark: the player steps in at that mark.
        for (const m of life.sim.queue.members) {
          if (m.who >= 0 && m.place >= 1 && waitOf(life.sim.queue, m.who) >= 3 && (life.sim.actors[m.who] as { state: string }).state === "queue") {
            const mark = marks[m.place - 1]!;
            me = { x: mark.x, z: mark.z };
            cutAt = t;
            break;
          }
        }
      } else if (cutSaid !== null && closeFrom < 0) {
        // Then a dwelling browser's elbow, 0.8 m off (after the gate's 8 s).
        for (const a of life.sim.actors) {
          if (a.slot < 4 && !a.parked && a.job === "browse" && a.state === "dwell" && a.standT < 0.5) {
            me = { x: a.x + 0.8, z: a.z };
            closeFrom = t;
            break;
          }
        }
      }
    }
    expect(cutAt, "somebody had waited in the line").toBeGreaterThanOrEqual(0);
    expect(cutSaid, `the cut line (log ${JSON.stringify(log)})`).not.toBeNull();
    expect(ALL_REMARKS).toContain(cutSaid);
    void lastKind;
    // Never two within 8 s.
    for (let i = 1; i < log.length; i++) expect((log[i] as { t: number }).t - (log[i - 1] as { t: number }).t, "the room's gate").toBeGreaterThanOrEqual(8 - 0.2);
    expect(closeFrom, "a browser was found at its shelf").toBeGreaterThanOrEqual(0);
    expect(closeSaid, `the close line (log ${JSON.stringify(log)})`).not.toBeNull();
    expect(t - closeFrom, "within the gate and the 3 s").toBeLessThan(40);
  }, timeLimit(240_000));
});

describe("the cut remark with a forced queue", () => {
  it("fires when the player steps in at the first waiting shopper's mark, between them and the till", () => {
    const room = groceries().find((r) => r.design.width * r.design.depth > 90) as InsideRoom;
    const set = newReact();
    const people = peopleOf(room, 100);
    const nav = navOf(room);
    const marks = [1, 2, 3, 4].map((k) => nav.nodeAt(`queue${k}`)!);
    TALK_FEED.me.onFoot = true;
    TALK_FEED.me.inRoom = room.id;
    TALK_FEED.me.bought = true;
    const far = nav.nodes.filter((n) => n.name.startsWith("stop:"))[0]!;
    let me: Me = { x: far.x, z: far.z };
    let cut: string | null = null;
    let forced = false;
    let stepped = -1;
    let t = 0;
    for (; t < 900 && cut === null; t += DT) {
      frame(set, people, room, me, t);
      for (const q of set.said) if (q.kind === "talk" && (REMARK.cut as readonly string[]).includes(q.text)) cut = q.text;
      const life = currentRoomLife();
      if (life === null || life.sim.warming) continue;
      const dbg = (globalThis as { __portAshtonRoomLife?: { hold(on: boolean): void; talk: { queue(n: number): number } } }).__portAshtonRoomLife!;
      if (!forced) {
        dbg.hold(true);
        dbg.talk.queue(2);
        forced = true;
      } else if (stepped < 0) {
        for (const m of life.sim.queue.members) {
          if (m.who >= 0 && m.place >= 1 && waitOf(life.sim.queue, m.who) >= 3 && (life.sim.actors[m.who] as { state: string }).state === "queue") {
            const mark = marks[m.place - 1]!;
            me = { x: mark.x, z: mark.z };
            stepped = t;
            break;
          }
        }
      }
    }
    expect(forced).toBe(true);
    expect(stepped, "somebody waited in the forced line").toBeGreaterThanOrEqual(0);
    expect(cut, "the cut line").not.toBeNull();
    expect(t - stepped).toBeLessThan(20);
  }, timeLimit(240_000));
});

describe("remarks in the other rooms and the street", () => {
  const cafe = (): InsideRoom => {
    for (const seed of HEAVY_SEEDS) {
      const r = insideRooms(seed).find((x) => x.name === "cafe");
      if (r !== undefined) return r;
    }
    throw new Error("no cafe");
  };
  const staff = (room: InsideRoom, key = 10): Seen => ({ key, x: 0, y: room.floorY, z: 2, yaw: 0, scale: 1, walking: false, seated: false, sheltered: true, fixed: true, partner: -1, venue: "shop", staff: true, place: -1 });

  it("the keeper of a cafe says a soaked line once 1.2 s after the player comes in soaked", () => {
    const room = cafe();
    const set = newReact();
    const people = [staff(room)];
    TALK_FEED.me.onFoot = true;
    TALK_FEED.me.inRoom = room.id;
    TALK_FEED.me.soaked = true;
    const me = { x: 0, z: 0 };
    const said: { t: number; text: string }[] = [];
    for (let t = 0; t < 30; t += DT) {
      frame(set, people, room, me, t);
      for (const q of set.said) if (q.kind === "talk" && q.age === 0) said.push({ t, text: q.text });
    }
    expect(said).toHaveLength(1);
    expect((REMARK.soaked as readonly string[]).includes(said[0]!.text)).toBe(true);
    expect(said[0]!.t).toBeGreaterThanOrEqual(1.2 - 1e-6);
    expect(said[0]!.t).toBeLessThan(1.6);
  });
  it("a body a reaction holds never speaks, and the street says nothing", () => {
    const room = cafe();
    const set = newReact();
    const people = [staff(room)];
    TALK_FEED.me.onFoot = true;
    TALK_FEED.me.inRoom = room.id;
    TALK_FEED.me.soaked = true;
    for (let t = 0; t < 30; t += DT) frame(set, people, room, { x: 0, z: 0 }, t, () => true);
    expect(saidRemarks(set)).toHaveLength(0);
    const set2 = newReact();
    for (let t = 0; t < 30; t += DT) {
      setFeedPlayer({ x: 0, y: 0, z: 0, vx: 0, vz: 0, onFoot: true });
      stepReact(set2, people, [], null, DT, 12, () => false);
      stepRoomLife(set2, people, undefined, () => false);
    }
    expect(set2.said).toHaveLength(0);
  });
  it("soaked and pestered together: the first at once, the second only when the room's gate opens 8 s later", () => {
    const room = cafe();
    const set = newReact();
    const people = [staff(room, 10), staff(room, 11)];
    TALK_FEED.me.onFoot = true;
    TALK_FEED.me.inRoom = room.id;
    TALK_FEED.me.soaked = true;
    TALK_FEED.pestered = 11;
    const at: number[] = [];
    for (let t = 0; t < 14; t += DT) {
      frame(set, people, room, { x: 0, z: 0 }, t);
      for (const q of set.said) if (q.kind === "talk" && q.age === 0) at.push(t);
    }
    expect(at.length).toBe(2);
    expect((at[1] as number) - (at[0] as number)).toBeGreaterThanOrEqual(8 - 0.2);
  });
});
