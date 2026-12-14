import { describe, expect, it } from "vitest";
import { CYCLE_PEAK, FADE_SECONDS, HUM_PEAK, TILL_PEAK, TILL_SECONDS, cycleAt, grocerySound } from "../../src/game/needs/grocerySound.js";
import { sceneHost, type SceneNode } from "../coldOpen/sceneAudio.js";
import { reaches } from "../car/fakeAudio.js";

function bed() {
  const h = sceneHost();
  h.ctx.createOscillator = () => h.ctx.node("oscillator");
  (h.host as unknown as { noise: unknown }).noise = { duration: 4 };
  const { api, side } = grocerySound();
  side.unlocked(h.host);
  return { ...h, api, side };
}

describe("a grocery's sound", () => {
  it("cycleAt is a triangle of 11 s between 0 and 1", () => {
    expect([cycleAt(0), cycleAt(5.5), cycleAt(11)].map((x) => +x.toFixed(6))).toEqual([0, 1, 0]);
    expect(cycleAt(-5.5)).toBeCloseTo(1, 9);
  });

  it("grocery(true) starts the bed once, ending in the scene bus; a second true makes no new nodes; false fades and lets every node go", () => {
    const { ctx, api, scene } = bed();
    const n0 = ctx.nodes.length;
    api.grocery(true);
    const made = ctx.nodes.length;
    expect(made).toBeGreaterThan(5);
    expect(ctx.nodesOf("oscillator").map((o) => o.frequency.value).sort((a, b) => a - b)).toEqual([60, 120]);
    for (const src of [...ctx.nodesOf("oscillator"), ...ctx.nodesOf("source")]) expect(reaches(src, scene)).toBe(true);
    expect(ctx.nodesOf("source").filter((s) => s.startedAt !== null)).toHaveLength(1);
    api.grocery(true);
    expect(ctx.nodes.length).toBe(made);
    ctx.now = 3;
    api.grocery(false);
    const sources = [...ctx.nodesOf("oscillator"), ...ctx.nodesOf("source")].filter((n) => n.startedAt !== null);
    expect(sources).toHaveLength(3);
    for (const s of sources) {
      expect(s.stoppedAt).toBeGreaterThan(3 + FADE_SECONDS);
      expect(s.stoppedAt).toBeLessThan(3 + FADE_SECONDS + 0.2);
    }
    const fade = ctx.nodesOf("gain").find((g) => g.outputs.has(scene))!;
    expect(fade.gain.target(3 + FADE_SECONDS)).toBe(0);
    // Nothing is cut: the fade is a ramp, and the nodes are let go only when the sources have ended.
    expect(ctx.nodes.filter((n) => n.disconnected > 0 && n !== scene)).toHaveLength(0);
    for (const s of sources) s.onended?.();
    expect(ctx.nodes.slice(n0).filter((n) => n.disconnected === 0)).toHaveLength(0);
    // A second visit makes a new bed.
    api.grocery(true);
    expect(ctx.nodes.length).toBeGreaterThan(made);
  });

  it("starts without a click: the fade begins at 0 and ramps in over FADE_SECONDS", () => {
    const { ctx, api, scene } = bed();
    api.grocery(true);
    const fade = ctx.nodesOf("gain").find((g) => g.outputs.has(scene))!;
    expect(fade.gain.calls[0]).toMatchObject({ value: 0, at: 0, kind: "set" });
    expect(fade.gain.calls[1]).toMatchObject({ value: 1, at: FADE_SECONDS, kind: "ramp" });
  });

  it("the bed never exceeds its peaks: every gain target set is at most HUM_PEAK or CYCLE_PEAK, the swell follows cycleAt and is planned on as time passes", () => {
    const { ctx, api } = bed();
    api.grocery(true);
    const swell = ctx.nodesOf("filter").find((f) => f.frequency.value === 500)!.outputs.values().next().value as SceneNode;
    for (const c of swell.gain.calls) expect(c.value).toBeLessThanOrEqual(CYCLE_PEAK + 1e-12);
    expect(Math.max(...swell.gain.calls.map((c) => c.value))).toBeCloseTo(CYCLE_PEAK, 9);
    expect(swell.gain.calls.find((c) => c.at === 5.5)?.value).toBeCloseTo(CYCLE_PEAK, 9);
    const hum = ctx.nodesOf("gain").find((g) => g.gain.value === HUM_PEAK)!;
    expect(hum).toBeDefined();
    const before = swell.gain.calls.length;
    ctx.now = 40;
    api.grocery(true);
    expect(swell.gain.calls.length).toBeGreaterThan(before);
    expect(Math.max(...swell.gain.calls.map((c) => c.at))).toBeGreaterThan(40);
    for (const g of ctx.nodesOf("gain")) for (const c of g.gain.calls) expect(c.value).toBeLessThanOrEqual(1);
  });

  it("till() makes one source that ends within TILL_SECONDS + 0.05 and disconnects every node it made", () => {
    const { ctx, api, scene } = bed();
    const before = ctx.nodes.length;
    api.till();
    const mine = ctx.nodes.slice(before);
    const osc = mine.find((n) => n.kind === "oscillator")!;
    expect(mine.filter((n) => n.kind === "oscillator")).toHaveLength(1);
    expect(osc.frequency.value).toBe(2300);
    expect((osc as SceneNode).stoppedAt!).toBeLessThanOrEqual(TILL_SECONDS + 0.05);
    const env = mine.find((n) => n.kind === "gain")!;
    expect(Math.max(...env.gain.calls.map((c) => c.value))).toBe(TILL_PEAK);
    expect(env.gain.calls[1]!.at).toBeCloseTo(0.004, 9);
    expect(reaches(osc, scene)).toBe(true);
    osc.onended?.();
    for (const n of mine) expect(n.disconnected, n.kind).toBeGreaterThan(0);
  });

  it("makes nothing before the browser unlocks audio, starts a waiting bed on unlock, and lets everything go on disposed()", () => {
    const h = sceneHost();
    h.ctx.createOscillator = () => h.ctx.node("oscillator");
    (h.host as unknown as { noise: unknown }).noise = { duration: 4 };
    const { api, side } = grocerySound();
    const n0 = h.ctx.nodes.length;
    api.grocery(true);
    api.till();
    expect(h.ctx.nodes.length).toBe(n0);
    side.unlocked(h.host);
    const base = h.ctx.nodes.length;
    expect(base).toBeGreaterThan(n0);
    side.disposed();
    expect(h.ctx.nodes.slice(n0).filter((n) => n.disconnected === 0)).toHaveLength(0);
    const after = h.ctx.nodes.length;
    api.grocery(false);
    api.grocery(true);
    api.till();
    expect(h.ctx.nodes.length).toBe(after);
  });
});
