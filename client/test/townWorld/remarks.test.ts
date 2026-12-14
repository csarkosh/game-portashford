import { describe, expect, it } from "vitest";
import { allow, newGate, newRemarkState, note, stepRemarks, type RemarkActor, type RemarkGate, type RemarkIn, type RemarkState } from "../../src/game/town/room/remarks.js";

const actor = (slot: number, x: number, z: number, more: Partial<RemarkActor> = {}): RemarkActor => ({ slot, x, z, job: "browse", state: "dwell", blocked: false, parked: false, ...more });
const base = (more: Partial<RemarkIn> = {}): RemarkIn => ({
  dt: 0.5, now: 1000, entered: 1000, me: { x: 0, z: 0, soaked: false, drunk: 0, bought: false }, inLine: false, behindPlayer: [], behindWaited: [], actors: [], pestered: false, behindCounter: false, ...more,
});
/** Steps `n` frames of `dt`, the clock moving on from `start`, returning the first remark seen and when. */
function run(s: RemarkState, g: RemarkGate, n: number, dt: number, make: (t: number) => Partial<RemarkIn>, start = 1000): { kind: string; slot: number; at: number } | null {
  for (let i = 0; i < n; i++) {
    const now = start + (i + 1) * dt;
    const r = stepRemarks(s, g, base({ dt, now, entered: start, ...make(now) }));
    if (r !== null) return { ...r, at: now - start };
  }
  return null;
}

describe("the gate", () => {
  it("lets one in 8 s and one of a kind in 60 s", () => {
    const g = newGate();
    expect(allow(g, "cut", 0)).toBe(true);
    note(g, "cut", 0);
    expect(allow(g, "close", 7.9)).toBe(false);
    expect(allow(g, "close", 8)).toBe(true);
    expect(allow(g, "cut", 59.9)).toBe(false);
    expect(allow(g, "cut", 60)).toBe(true);
  });
});

describe("the detectors", () => {
  it("close: a browser within 1.2 m for 3 s", () => {
    const s = newRemarkState(5);
    const g = newGate();
    const near = { actors: [actor(2, 1.0, 0)] };
    expect(run(s, g, 5, 0.5, () => near)).toBeNull();
    const r = run(s, g, 1, 0.5, () => near, 1002.5);
    expect(r).toMatchObject({ kind: "close", slot: 2 });
    // At 2.9 s it is not yet: one step of 2.9, then none.
    const s2 = newRemarkState(5);
    expect(stepRemarks(s2, newGate(), base({ dt: 2.9, actors: near.actors }))).toBeNull();
    expect(stepRemarks(s2, newGate(), base({ dt: 0.1, actors: near.actors }))?.kind).toBe("close");
  });
  it("close: breaks if the distance goes to 1.4 m, and needs a browser who is not parked or in line", () => {
    const s = newRemarkState(5);
    const g = newGate();
    stepRemarks(s, g, base({ dt: 2.5, actors: [actor(2, 1.0, 0)] }));
    expect(stepRemarks(s, g, base({ dt: 1, actors: [actor(2, 1.4, 0)] }))).toBeNull();
    expect(stepRemarks(s, g, base({ dt: 1, actors: [actor(2, 1.0, 0)] }))).toBeNull();
    for (const a of [actor(2, 0.8, 0, { parked: true }), actor(2, 0.8, 0, { state: "queue" }), actor(2, 0.8, 0, { job: "read" })]) expect(stepRemarks(newRemarkState(5), newGate(), base({ dt: 5, actors: [a] }))).toBeNull();
  });
  it("block: a blocked body with the player within 1.5 m for over 6 s, and only with no other way round", () => {
    const s = newRemarkState(5);
    const g = newGate();
    const a = { actors: [actor(1, 1.2, 0, { blocked: true })] };
    expect(stepRemarks(s, g, base({ dt: 6, ...a }))).toBeNull();
    expect(stepRemarks(s, g, base({ dt: 0.1, now: 1006.1, ...a }))).toMatchObject({ kind: "block", slot: 1 });
    expect(stepRemarks(newRemarkState(5), newGate(), base({ dt: 9, actors: [actor(1, 1.6, 0, { blocked: true })] }))).toBeNull();
    expect(stepRemarks(newRemarkState(5), newGate(), base({ dt: 9, actors: [actor(1, 1.2, 0)] }))).toBeNull();
    // With another way within 3 m extra they go round, silently.
    expect(stepRemarks(newRemarkState(5), newGate(), base({ dt: 9, actors: [actor(1, 1.2, 0, { blocked: true, other: true })] }))).toBeNull();
    expect(stepRemarks(newRemarkState(5), newGate(), base({ dt: 9, actors: [actor(1, 1.2, 0, { blocked: true, other: false })] }))?.kind).toBe("block");
    // The way found part way through starts the wait again.
    const u = newRemarkState(5);
    stepRemarks(u, newGate(), base({ dt: 5, actors: [actor(1, 1.2, 0, { blocked: true, other: false })] }));
    stepRemarks(u, newGate(), base({ dt: 0.5, actors: [actor(1, 1.2, 0, { blocked: true, other: true })] }));
    expect(stepRemarks(u, newGate(), base({ dt: 2, actors: [actor(1, 1.2, 0, { blocked: true, other: false })] }))).toBeNull();
  });
  it("block: one a minute and a half of its kind, the others a minute", () => {
    const g = newGate();
    note(g, "block", 0);
    expect(allow(g, "block", 60)).toBe(false);
    expect(allow(g, "block", 89.9)).toBe(false);
    expect(allow(g, "block", 90)).toBe(true);
    note(g, "close", 0);
    expect(allow(g, "close", 60)).toBe(true);
  });
  it("cut: the frame the player enters the line with someone behind who waited 1 s", () => {
    const g = newGate();
    const s = newRemarkState(5);
    const actors = [actor(1, 1, 0), actor(3, 2, 0)];
    expect(stepRemarks(s, g, base({ inLine: false, behindPlayer: [1], behindWaited: [5], actors }))).toBeNull();
    expect(stepRemarks(s, g, base({ inLine: true, behindPlayer: [1, 3], behindWaited: [5, 2], actors }))).toMatchObject({ kind: "cut", slot: 1 });
    // A waiter of 0.9 s does not count.
    expect(stepRemarks(newRemarkState(5), newGate(), base({ inLine: true, behindPlayer: [1], behindWaited: [0.9], actors }))).toBeNull();
    // Nobody behind: nothing.
    expect(stepRemarks(newRemarkState(5), newGate(), base({ inLine: true, actors }))).toBeNull();
  });
  it("loiter: over 180 s in the room, never when something was bought, once a visit", () => {
    // (`run`'s `entered` is its `start`.)
    expect(run(newRemarkState(5), newGate(), 359, 0.5, () => ({}), 0)).toBeNull();
    const s2 = newRemarkState(5);
    const r = run(s2, newGate(), 400, 0.5, () => ({}), 0);
    expect(r).toMatchObject({ kind: "loiter", slot: -1 });
    expect(r!.at).toBeGreaterThan(180);
    expect(r!.at).toBeLessThan(181);
    expect(run(s2, newGate(), 600, 0.5, () => ({}), 1000)).toBeNull();
    expect(run(newRemarkState(5), newGate(), 600, 0.5, () => ({ me: { x: 0, z: 0, soaked: false, drunk: 0, bought: true } }), 0)).toBeNull();
  });
  it("pestered: the flag, once while it holds", () => {
    const s = newRemarkState(5);
    const g = newGate();
    expect(stepRemarks(s, g, base({ pestered: true }))?.kind).toBe("pestered");
    expect(stepRemarks(s, g, base({ now: 1100, pestered: true }))).toBeNull();
  });
  it("soaked and drunk: 1.2 s after entering, soaked first, drunk not within 8 s (and not at all while soaked holds)", () => {
    const me = { x: 0, z: 0, soaked: true, drunk: 1 as const, bought: false };
    const s = newRemarkState(5);
    const g = newGate();
    expect(stepRemarks(s, g, base({ dt: 1.1, now: 1001.1, me }))).toBeNull();
    expect(stepRemarks(s, g, base({ dt: 0.1, now: 1001.2, me }))).toMatchObject({ kind: "soaked", slot: -1 });
    for (let t = 1002; t < 1010; t += 1) expect(stepRemarks(s, g, base({ dt: 1, now: t, me }))).toBeNull();
    const d = newRemarkState(5);
    expect(stepRemarks(d, newGate(), base({ dt: 1.2, now: 1001.2, me: { ...me, soaked: false } }))?.kind).toBe("drunk");
  });
  it("behind: behind the counter for 2 s", () => {
    const s = newRemarkState(5);
    const g = newGate();
    expect(stepRemarks(s, g, base({ dt: 1.9, behindCounter: true }))).toBeNull();
    expect(stepRemarks(s, g, base({ dt: 0.1, behindCounter: true }))?.kind).toBe("behind");
    expect(stepRemarks(newRemarkState(5), newGate(), base({ dt: 1.9, behindCounter: true }))).toBeNull();
    const t = newRemarkState(5);
    stepRemarks(t, newGate(), base({ dt: 1.5, behindCounter: true }));
    expect(stepRemarks(t, newGate(), base({ dt: 1, behindCounter: false }))).toBeNull();
    expect(stepRemarks(t, newGate(), base({ dt: 1, behindCounter: true }))).toBeNull();
  });
});

describe("holding and the reset", () => {
  it("a remark whose moment came while the gate was shut is said when it opens, and dropped after 20 s", () => {
    const g = newGate();
    note(g, "cut", 1000);
    const s = newRemarkState(5);
    const near = { actors: [actor(2, 1.0, 0)] };
    // The gate is shut until 1008: the close remark is ready at 1003 and said at 1008.
    const r = run(s, g, 30, 0.5, () => near, 1000);
    expect(r).toMatchObject({ kind: "close" });
    expect(r!.at).toBeGreaterThanOrEqual(8);
    expect(r!.at).toBeLessThan(9);
    // Shut for 40 s: dropped, never said.
    const g2 = newGate();
    note(g2, "block", 1000);
    g2.lastAny = 1040;
    const s2 = newRemarkState(5);
    expect(run(s2, g2, 120, 0.5, () => near, 1000)).toBeNull();
  });
  it("a new state starts with nothing kept", () => {
    const s = newRemarkState(5);
    stepRemarks(s, newGate(), base({ dt: 2, actors: [actor(2, 1.0, 0)], behindCounter: true }));
    const n = newRemarkState(5);
    expect(Array.from(n.closeT)).toEqual([0, 0, 0, 0, 0]);
    expect(n.behindT).toBe(0);
    expect(n.cutSlot).toBe(-1);
    expect(stepRemarks(n, newGate(), base({ dt: 1, actors: [actor(2, 1.0, 0)] }))).toBeNull();
  });
});
