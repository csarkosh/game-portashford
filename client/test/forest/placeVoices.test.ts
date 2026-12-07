/**
 * The lit places' voices (`game/forest/placeVoices.ts`): each builder makes a graph on a context whose sources `stop()` ends and whose nodes it lets go; the knock loop is deterministic, 9 to 13 s long, has silent gaps, peaks under 1
 * and joins itself without a click.
 */
import { describe, expect, it } from "vitest";
import { CREAK_PEAK, CREAK_S, creakOf, creakSamples, KNOCK_GAP, KNOCK_LOOP_S, KNOCK_PEAK, knockSamples, lanternVoice, radioVoice, shutterVoice } from "../../src/game/forest/placeVoices.js";
import { FakeContext, FakeNode, reaches } from "../car/fakeAudio.js";

/** The fake context with the buffers the voices read. */
class Ctx extends FakeContext {
  sampleRate = 8000;
  createBuffer(_c: number, n: number, rate: number): unknown {
    const data = new Float32Array(n);
    return { length: n, sampleRate: rate, getChannelData: () => data };
  }
}

const BUILDERS = { radio: radioVoice, lantern: lanternVoice, shutter: shutterVoice };

describe("the voices", () => {
  for (const [name, build] of Object.entries(BUILDERS)) {
    it(`${name}: a graph that reaches its output and is stopped and let go whole`, () => {
      const ctx = new Ctx();
      const v = build(ctx as never);
      const sources = ctx.nodes.filter((n) => n.started > 0);
      expect(sources.length).toBeGreaterThan(0);
      for (const s of ctx.of("source").concat(ctx.of("oscillator"))) expect(s.started).toBe(1);
      const out = v.output as unknown as FakeNode;
      const carriers = ctx.of("source").length > 0 ? ctx.of("source") : ctx.of("oscillator");
      expect(carriers.some((n) => reaches(n, out))).toBe(true);
      expect(sources.every((s) => s.stopped === 0)).toBe(true);
      v.stop();
      expect(sources.every((s) => s.stopped === 1)).toBe(true);
      expect(ctx.nodes.every((n) => n.disconnected >= 1)).toBe(true);
    });
  }

  it("the radio has noise and a whine; the lantern noise; the shutter a looped buffer", () => {
    const radio = new Ctx();
    radioVoice(radio as never);
    expect(radio.of("source").length).toBe(1);
    expect(radio.of("oscillator").length).toBeGreaterThanOrEqual(3);
    const lantern = new Ctx();
    lanternVoice(lantern as never);
    expect(lantern.of("source").every((n) => n.loop)).toBe(true);
    const shutter = new Ctx();
    shutterVoice(shutter as never);
    expect(shutter.of("source")[0]?.loop).toBe(true);
  });
});

describe("the knock loop", () => {
  const rate = 8000;
  const a = knockSamples(rate);

  it("is the same each time", () => {
    const b = knockSamples(rate);
    expect(b.length).toBe(a.length);
    for (let i = 0; i < a.length; i += 97) expect(b[i]).toBe(a[i]);
    expect(Buffer.from(b.buffer).equals(Buffer.from(a.buffer))).toBe(true);
  });

  it("is 9 to 13 seconds long", () => {
    expect(a.length / rate).toBe(KNOCK_LOOP_S);
    expect(KNOCK_LOOP_S).toBeGreaterThanOrEqual(9);
    expect(KNOCK_LOOP_S).toBeLessThanOrEqual(13);
  });

  it("peaks under 1 and is not silent", () => {
    let peak = 0;
    for (const v of a) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeGreaterThan(0.3);
    expect(peak).toBeLessThanOrEqual(KNOCK_PEAK + 1e-6);
    expect(peak).toBeLessThan(1);
  });

  it("has gaps of silence of several seconds, and knocks in groups", () => {
    // Runs of samples under 0.002.
    let run = 0, longest = 0, knocks = 0, quiet = true;
    for (const v of a) {
      if (Math.abs(v) < 0.002) {
        run++;
        longest = Math.max(longest, run);
        quiet = true;
      } else {
        if (quiet && run > 0.08 * rate) knocks++;
        run = 0;
        quiet = false;
      }
    }
    expect(longest / rate).toBeGreaterThan((KNOCK_GAP[0] as number) - 0.5);
    expect(knocks).toBeGreaterThanOrEqual(4);
  });

  it("begins and ends in silence so that it joins itself", () => {
    for (let i = 0; i < 0.3 * rate; i++) expect(a[i]).toBe(0);
    for (let i = a.length - Math.round(0.3 * rate); i < a.length; i++) expect(Math.abs(a[i] as number)).toBeLessThan(0.002);
  });
});

describe("the door's creak", () => {
  const rate = 8000;
  const a = creakSamples(rate);

  it("is the same each time and about 1.8 s long", () => {
    const b = creakSamples(rate);
    expect(Buffer.from(b.buffer).equals(Buffer.from(a.buffer))).toBe(true);
    expect(a.length).toBe(Math.round(CREAK_S * rate));
    expect(CREAK_S).toBeGreaterThan(1.6);
    expect(CREAK_S).toBeLessThan(2);
  });

  it("peaks under 0.8 and is not silent, with no non-finite sample", () => {
    let peak = 0;
    for (const v of a) {
      expect(Number.isFinite(v)).toBe(true);
      peak = Math.max(peak, Math.abs(v));
    }
    expect(peak).toBeCloseTo(CREAK_PEAK, 5);
    expect(peak).toBeLessThan(0.8);
  });

  it("rises slowly: the first 150 ms stay under a quarter of the peak, and the last 50 ms are quiet", () => {
    let early = 0;
    for (let i = 0; i < 0.15 * rate; i++) early = Math.max(early, Math.abs(a[i] as number));
    expect(early).toBeLessThan(CREAK_PEAK / 4);
    let late = 0;
    for (let i = a.length - 0.05 * rate; i < a.length; i++) late = Math.max(late, Math.abs(a[i] as number));
    expect(late).toBeLessThan(CREAK_PEAK / 4);
  });

  it("is a train of bursts: the burst rate rises and falls, with gaps between them", () => {
    // Count envelope peaks in the first and middle thirds' stretches of 0.3 s.
    const bursts = (from: number): number => {
      let n = 0;
      let high = false;
      let top = 0;
      for (let i = 0; i < a.length; i++) top = Math.max(top, Math.abs(a[i] as number));
      for (let i = Math.round(from * rate); i < Math.round((from + 0.3) * rate); i++) {
        const v = Math.abs(a[i] as number) > 0.12 * top;
        if (v && !high) n++;
        high = v;
      }
      return n;
    };
    expect(bursts(0.8)).toBeGreaterThan(bursts(0.2));
  });

  it("is made once to a context", () => {
    const ctx = new Ctx();
    expect(creakOf(ctx as never)).toBe(creakOf(ctx as never));
  });
});
