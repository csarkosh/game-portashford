import { describe, expect, it } from "vitest";
import manifest from "../../assets/models/people.json" with { type: "json" };
import { MEMORIES, memoryAt, toWorld } from "../../src/game/coldOpen/memories.js";
import { MEMORY_FIGURES, grantBodies, placed, propsDrawn, reachOf } from "../../src/ascent/memoryParts.js";

// A slope the ground function gives, so that a figure's height is its own place's.
const ground = (x: number, z: number): number => 3 + 0.1 * x - 0.05 * z;
const at = (index: number, x: number, z: number, yaw: number, t: number) => ({ index, x, z, yaw, t });

describe("a memory placed in the world", () => {
  it("puts the dinner's father where `toWorld` says, for a spot facing +z and for one turned a quarter", () => {
    const father = MEMORIES[1].figures[0]!;
    // Scene x is the spot's right as it faces +z; the father is on its -x side, which is the spot's left as it faces the road and the right of someone on the road looking at it.
    const flat = placed(at(1, 10, 20, 0, 5), ground);
    expect(flat.figures[0]!.x).toBeCloseTo(10 + father.x, 6);
    expect(flat.figures[0]!.z).toBeCloseTo(20 + father.z, 6);
    expect(father.x).toBeLessThan(0);
    const turned = placed(at(1, 10, 20, Math.PI / 2, 5), ground);
    // A quarter turn: the spot's +x runs along world -z, its +z along world +x.
    expect(turned.figures[0]!.x).toBeCloseTo(10 + father.z, 6);
    expect(turned.figures[0]!.z).toBeCloseTo(20 - father.x, 6);
    // The same arithmetic as the data's own `toWorld`.
    const w = toWorld({ x: 10, z: 20, yaw: Math.PI / 2 }, father.x, father.z);
    expect([turned.figures[0]!.x, turned.figures[0]!.z]).toEqual([w.x, w.z]);
  });

  it("turns each figure by the spot's yaw and its own", () => {
    const p = placed(at(1, 0, 0, 0.4, 5), ground);
    MEMORIES[1].figures.forEach((f, i) => expect(p.figures[i]!.yaw).toBeCloseTo(0.4 + f.yaw, 9));
    MEMORIES[1].props.forEach((q, i) => expect(p.props[i]!.yaw).toBeCloseTo(0.4 + q.yaw, 9));
  });

  it("stands every figure and prop on the ground under it", () => {
    for (let index = 0; index < 3; index++) {
      const p = placed(at(index, 40, -12, 1.1, 6), ground);
      for (const f of p.figures) expect(f.y).toBeCloseTo(ground(f.x, f.z), 9);
      for (const q of p.props) expect(q.y).toBeCloseTo(ground(q.x, q.z), 9);
    }
  });

  it("takes shown and clip time from the memory's own timing, and holds the last frame after its end", () => {
    const early = placed(at(1, 0, 0, 0, 0.2), ground);
    expect(early.figures[1]!.shown).toBe(0);
    const mid = placed(at(1, 0, 0, 0, 3), ground);
    mid.figures.forEach((f, i) => {
      expect(f.shown).toBeCloseTo(memoryAt(MEMORIES[1], 3).figures[i]!.shown, 9);
      expect(f.clipTime).toBeCloseTo(memoryAt(MEMORIES[1], 3).figures[i]!.clipTime, 9);
    });
    const end = placed(at(1, 0, 0, 0, MEMORIES[1].seconds + 1.5), ground);
    const later = placed(at(1, 0, 0, 0, MEMORIES[1].seconds + 30), ground);
    expect(later.figures.map((f) => f.clipTime)).toEqual(end.figures.map((f) => f.clipTime));
    expect(end.figures.every((f) => f.shown === 1)).toBe(true);
  });

  it("gives each figure a head of its own model, and the daughter and the mother different ones", () => {
    const heads: Record<string, readonly string[]> = {
      f: (manifest.people.find((p) => p.id === "person.f-parka") as { heads: string[] }).heads,
      m: (manifest.people.find((p) => p.id === "person.m-workjacket") as { heads: string[] }).heads,
    };
    const whoHead = new Map<string, string>();
    for (let index = 0; index < 3; index++) {
      const p = placed(at(index, 0, 0, 0, 20), ground);
      p.figures.forEach((f, i) => {
        expect(heads[f.model]).toContain(f.head);
        const who = MEMORIES[index]!.figures[i]!.who;
        // Whoever it is, they wear the same head in every memory.
        expect(whoHead.get(who) ?? f.head).toBe(f.head);
        whoHead.set(who, f.head);
      });
    }
    expect(whoHead.get("her")).not.toBe(whoHead.get("mother"));
    expect([...whoHead.keys()].sort()).toEqual(["brother", "father", "her", "mother"]);
    expect(MEMORY_FIGURES.her.head).not.toBe(MEMORY_FIGURES.mother.head);
  });

  it("holds no more bodies of a model than it was made for, in any one memory", () => {
    for (let index = 0; index < 3; index++) {
      const p = placed(at(index, 0, 0, 0, 20), ground);
      for (const model of ["f", "m"] as const) expect(p.figures.filter((f) => f.model === model).length).toBeLessThanOrEqual(model === "f" ? 3 : 2);
    }
  });

  it("draws a scene only near the eye", () => {
    expect(reachOf({ x: 0, z: 0 }, at(0, 3, 4, 0, 1))).toBe(true);
    expect(reachOf({ x: 0, z: 0 }, at(0, 300, 4, 0, 1))).toBe(false);
  });

  describe("who gets a body", () => {
    const room = { f: 3, m: 2 };
    const rows = () => MEMORIES.map((m) => m.figures.map(() => -1));
    // The porch at 5 s has two bodies of the female model (her, the mother); the bench at 4.8 s has three (the mother, her leaving, her sitting down).
    const porch = at(0, 0, 0, 0, 5), bench = at(2, 30, 0, 0, 4.8);
    const bodiesOf = (out: number[][], index: number) => out[index]!.filter((slot) => slot >= 0).length;

    it("serves the scene nearest the eye first, so a far scene never takes a near one's bodies", () => {
      const nearPorch = rows();
      grantBodies([porch, bench], { x: 1, z: 0 }, room, nearPorch);
      expect(bodiesOf(nearPorch, 0)).toBe(2);
      // The bench is left with the one body of the model that remains.
      expect(bodiesOf(nearPorch, 2)).toBe(1);
      const nearBench = rows();
      grantBodies([porch, bench], { x: 29, z: 0 }, room, nearBench);
      expect(bodiesOf(nearBench, 2)).toBe(3);
      expect(bodiesOf(nearBench, 0)).toBe(0);
    });

    it("gives no body, so no shadow, to a figure the model has no room for, and never one body to two figures", () => {
      const out = rows();
      grantBodies([porch, bench], { x: 1, z: 0 }, room, out);
      const slots = [...out[0]!, ...out[2]!].filter((slot) => slot >= 0);
      expect(new Set(slots).size).toBe(slots.length);
      for (const slot of slots) expect(slot).toBeLessThan(room.f);
      // The male model's bodies are untouched by the female's running out.
      const dinner = rows();
      grantBodies([at(1, 60, 0, 0, 5)], undefined, room, dinner);
      expect(dinner[1]!.filter((slot) => slot >= 0).length).toBe(3);
      const none = rows();
      grantBodies([porch], undefined, { f: 0, m: 0 }, none);
      expect(none.flat().every((slot) => slot === -1)).toBe(true);
    });

    it("grants nothing for scenes out of reach, for no scenes, or for figures not yet shown", () => {
      const far = rows();
      grantBodies([porch], { x: 500, z: 0 }, room, far);
      expect(far.flat().every((slot) => slot === -1)).toBe(true);
      const nobody = rows();
      grantBodies(undefined, undefined, room, nobody);
      expect(nobody.flat().every((slot) => slot === -1)).toBe(true);
      const early = rows();
      grantBodies([at(1, 0, 0, 0, 0.2)], undefined, room, early);
      expect(early[1]!.filter((slot) => slot >= 0).length).toBe(1);
    });
  });
});

describe("a memory whose models are not in", () => {
  it("draws no props either: no table fades in alone", () => {
    MEMORIES.forEach((memory, i) => {
      expect(propsDrawn(i, { f: 0, m: 0 })).toBe(false);
      // Drawn as soon as any one of its figures' models has room, and for no other.
      for (const id of ["f", "m"] as const) {
        const other = id === "f" ? "m" : "f";
        expect(propsDrawn(i, { [id]: 3, [other]: 0 } as Record<"f" | "m", number>)).toBe(memory.figures.some((f) => f.model === id));
      }
      expect(propsDrawn(i, { f: 3, m: 3 })).toBe(true);
    });
  });
});
