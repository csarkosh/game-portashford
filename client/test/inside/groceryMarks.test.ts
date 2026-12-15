import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { aisleDesign, type AisleSite } from "../../src/sim/inside/designs/aisle.js";
import { edgeDistance } from "../../src/sim/inside/designMarks.js";
import { fitsDesign } from "../../src/sim/inside/designWalk.js";
import type { Block, Design, Mark } from "../../src/sim/inside/design.js";
import { arrivalOf } from "../../src/sim/inside/convert.js";
import { fitsInRoom, fromRoom, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { CELL, centre, flood, floodOf, roomOfDesign } from "./designHelpers.js";
import { ALL_SEEDS } from "./seeds.js";

const small: AisleSite = { id: 77, width: 6.5, maxDepth: 7, height: 3.0, doorS: 3.25, doorWidth: 1.8, name: "TEST GROCERY" };

function groceries(): InsideRoom[] {
  const out: InsideRoom[] = [];
  for (const seed of ALL_SEEDS) for (const room of insideRooms(seed)) if (room.name === "grocery") out.push(room);
  return out;
}

const marks = (d: Design, kind: string): Mark[] => (d.marks ?? []).filter((m) => m.kind === kind);
const reached = (d: Design, m: { s: number; d: number }, f = floodOf(d)): boolean => f.states.some((st) => Math.abs(centre(st.i, st.j).s - m.s) < CELL && Math.abs(centre(st.i, st.j).d - m.d) < CELL);

function checkRoom(room: InsideRoom, label: string): void {
  const d = room.design;
  const all = d.marks ?? [];
  const arr = arrivalOf(d.width, d.doorS);
  // Every mark is a place a hull stands, looks along a unit axis, and has a kind.
  for (const m of all) {
    expect(m.kind, `${label} ${m.name}: kind`).toBeDefined();
    expect(m.face, `${label} ${m.name}: face`).toBeDefined();
    expect(Math.abs(m.face!.s) + Math.abs(m.face!.d), `${label} ${m.name}: a unit axis`).toBe(1);
    expect(fitsInRoom(room, fromRoom(room, room.s0 + m.s, m.d)), `${label} ${m.name} at (${m.s}, ${m.d}) fits`).toBe(true);
    expect(reached(d, m), `${label} ${m.name} is reached from the arrival`).toBe(true);
  }
  expect(new Set(all.map((m) => m.name)).size, `${label}: names are distinct`).toBe(all.length);

  const queue = marks(d, "queue");
  expect(queue.length, `${label}: the line`).toBeGreaterThanOrEqual(4);
  expect(queue.length).toBeLessThanOrEqual(8);
  queue.forEach((q, i) => {
    expect(q.name).toBe(`queue${i + 1}`);
    expect(fitsDesign(d, q.s, q.d, 0, 0.45, 0.001), `${label} ${q.name} 0.45 m clear`).toBe(true);
    expect(Math.hypot(q.s - arr.s, q.d - arr.d), `${label} ${q.name} from the arrival`).toBeGreaterThanOrEqual(1.4);
    // Each looks toward the one before it (the first toward the counter's place).
    const prev = i === 0 ? all.find((m) => m.name === "counter")! : queue[i - 1]!;
    const dist = Math.hypot(q.s - prev.s, q.d - prev.d);
    // The line's pitch keeps two waiting people at least the room's line spacing (0.95 m) apart, and no further than a metre.
    expect(dist, `${label} ${q.name} pitch`).toBeGreaterThanOrEqual(0.95);
    expect(dist).toBeLessThan(1.0);
    expect((prev.s - q.s) * q.face!.s + (prev.d - q.d) * q.face!.d, `${label} ${q.name} faces the one before`).toBeGreaterThan(0.5);
    for (let j = 0; j < i; j++) expect(Math.hypot(q.s - queue[j]!.s, q.d - queue[j]!.d), `${label} ${q.name} apart`).toBeGreaterThanOrEqual(0.8);
  });
  // With the line standing as 0.3 m blocks the counter's place is still reached from the arrival.
  const blocks: Block[] = queue.map((q) => ({ s: q.s, d: q.d, ax: 1, ad: 0, ha: 0.3, hb: 0.3, y0: 0, y1: 1.8 }));
  const stood: Design = { ...d, blocks: [...d.blocks, ...blocks] };
  const counter = all.find((m) => m.name === "counter")!;
  expect(counter.kind).toBe("till");
  expect(reached(stood, counter, flood(stood, d.arrive)), `${label}: the counter is reached past the line`).toBe(true);

  const stops = all.filter((m) => m.name.startsWith("stop:"));
  expect(stops.length, `${label}: stops`).toBeGreaterThanOrEqual(3);
  expect(new Set(stops.map((m) => m.kind)).size, `${label}: kinds of stop`).toBeGreaterThanOrEqual(2);
  for (const s of stops) {
    expect(s.name).toBe(`stop:${s.kind}:${stops.filter((o) => o.kind === s.kind).indexOf(s) + 1}`);
    const e = edgeDistance(d, s.s, s.d, s.face!.s, s.face!.d);
    expect(e, `${label} ${s.name} stands 0.55 to 0.7 m from its face`).toBeGreaterThanOrEqual(0.55 - 1e-6);
    expect(e).toBeLessThanOrEqual(0.7 + 1e-6);
  }
  expect(marks(d, "notice").length, `${label}: the notice board`).toBeGreaterThanOrEqual(1);
  // A shop whose door is by the right wall has no room for the bins (they keep off the door's zone): its stops are before whatever bins it has.
  if (d.items.some((i) => i.kind === "produce_bin")) expect(marks(d, "produce").length, `${label}: the produce bins`).toBeGreaterThanOrEqual(1);
  expect(marks(d, "aside").length, `${label}: places to step aside`).toBe(4);
  const posts = all.filter((m) => m.name.startsWith("staffpost:"));
  expect(posts.length).toBeGreaterThanOrEqual(2);
  expect(posts.length).toBeLessThanOrEqual(6);
  expect(posts.some((m) => m.name === "staffpost:till"), `${label}: the till's post`).toBe(true);
  for (const p of posts) expect(p.kind).toBe("stop");

  expect(d.people.length, `${label}: only the keeper is fixed`).toBe(1);
  expect(d.people[0]!.activity).toBe("till");
  expect(d.people[0]!.role).toBe("staff");
}

describe("the grocery's marks", () => {
  it("gives every grocery of every seed a line, stops, places to step aside and the staff's posts, all reached and in clear floor", () => {
    const arrangements = new Set<string>();
    for (const room of groceries()) {
      arrangements.add(`${room.design.dressing!.arrangement}`);
      checkRoom(room, `room ${room.id} ${room.design.dressing!.arrangement}:${room.design.dressing!.character}`);
    }
    expect([...arrangements].sort()).toEqual(["island", "side-counter", "straight"]);
  }, timeLimit(300_000));

  it("gives the smallest grocery a line of four and a stop", () => {
    const room = roomOfDesign(aisleDesign(small));
    checkRoom(room, "smallest");
    expect(marks(room.design, "queue").length).toBeGreaterThanOrEqual(4);
  }, timeLimit(120_000));

  it("is the same on every call", () => {
    expect(JSON.stringify(aisleDesign(small).marks)).toBe(JSON.stringify(aisleDesign(small).marks));
  });
});
