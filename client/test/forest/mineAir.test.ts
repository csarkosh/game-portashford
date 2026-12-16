/**
 * The sound of the inside of a mine (`game/forest/mineInside/mineAir.ts`): nothing is fetched until a frame is in a mine, each file that is present is a looping bed (two sources a half buffer apart under windows), the hum's level follows the lamps and the nearest one overhead while the drips and
 * air do not, `quiet` and leaving and re-entering work as written, `dispose` lets everything go, a failed fetch or decode leaves a bed silent, and a frame makes no closure, array or object.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMineAir, RELEASE_S, type MineAirDeps } from "../../src/game/forest/mineInside/mineAir.js";

type Call = { target: number; at: number; tc: number };

class FakeParam {
  value = 0;
  calls: Call[] = [];
  setTargetAtTime(target: number, at: number, tc: number): void {
    this.calls.push({ target, at, tc });
  }
}
class FakeNode {
  connected: unknown[] = [];
  disconnected = 0;
  connect(to: unknown): void {
    this.connected.push(to);
  }
  disconnect(): void {
    this.disconnected++;
  }
}
class FakeGain extends FakeNode {
  gain = new FakeParam();
}
class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  loop = false;
  playbackRate = new FakeParam();
  started: { when: number; offset: number } | null = null;
  stopped = 0;
  start(when: number, offset: number): void {
    this.started = { when, offset };
  }
  stop(): void {
    this.stopped++;
  }
}
class FakeBuffer {
  data: Float32Array;
  constructor(readonly duration: number, length = 0) {
    this.data = new Float32Array(length);
  }
  getChannelData(): Float32Array {
    return this.data;
  }
}
class FakeContext {
  currentTime = 10;
  sampleRate = 48000;
  gains: FakeGain[] = [];
  sources: FakeSource[] = [];
  decodes = 0;
  failDecode = false;
  createGain(): FakeGain {
    const g = new FakeGain();
    this.gains.push(g);
    return g;
  }
  createBufferSource(): FakeSource {
    const s = new FakeSource();
    this.sources.push(s);
    return s;
  }
  createBuffer(_c: number, length: number, rate: number): FakeBuffer {
    return new FakeBuffer(length / rate, length);
  }
  async decodeAudioData(): Promise<FakeBuffer> {
    this.decodes++;
    if (this.failDecode) throw new Error("bad");
    return new FakeBuffer(8);
  }
}

import { MINE_AIR_URLS } from "../../src/game/forest/mineInside/mineAirFiles.js";
import { CASE } from "../../src/game/forest/mineInside/case.js";
it("plays no continuous recording in the solo case, even after audio unlocks", () => {
  const r = rig();
  CASE.visit = 1;
  try {
    r.air.frame(true, 1, 1);
    r.air.frame(true, 0.6, 0);
    expect(r.fetched).toEqual([]);
    expect(r.ctx.sources).toHaveLength(0);
  } finally {
    CASE.visit = 0;
    r.air.dispose();
  }
});
it("ships the cave drips without the continuous tunnel wind", () => {
  expect(MINE_AIR_URLS.air).toBeUndefined();
  expect(MINE_AIR_URLS.drips).toBeTruthy();
});

const URLS = { hum: "/hum.mp3", drips: "/drips.mp3", air: "/air.mp3" };

function rig(urls: MineAirDeps["urls"] = URLS, failFetch = false) {
  const ctx = new FakeContext();
  const out = new FakeNode();
  const fetched: string[] = [];
  const fetcher = (async (url: string) => {
    fetched.push(url);
    if (failFetch) throw new Error("offline");
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(4) };
  }) as unknown as typeof fetch;
  const air = createMineAir({ ctx: () => ctx as unknown as AudioContext, out: () => out as unknown as AudioNode, urls, fetch: fetcher });
  return { ctx, out, fetched, air };
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

/** The beds' own gains: those connected straight to the bus. */
const bedGains = (r: ReturnType<typeof rig>): FakeGain[] => r.ctx.gains.filter((g) => g.connected.length === 1 && g.connected[0] === r.out);
const last = (g: FakeGain): Call => g.gain.calls[g.gain.calls.length - 1] as Call;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("the mine's air", () => {
  it("fetches nothing before the first frame in a mine", async () => {
    const r = rig();
    r.air.frame(false, 1, 0);
    r.air.frame(false, 1, 0);
    await settle();
    expect(r.fetched).toEqual([]);
    expect(r.ctx.sources).toHaveLength(0);
  });

  it("starts three looping beds, each two sources half a buffer apart under windows", async () => {
    const r = rig();
    r.air.frame(true, 1, 0);
    await settle();
    expect(r.fetched.sort()).toEqual(["/air.mp3", "/drips.mp3", "/hum.mp3"]);
    const audio = r.ctx.sources.filter((s) => s.buffer instanceof FakeBuffer && s.buffer.duration === 8);
    expect(audio).toHaveLength(6);
    for (const s of audio) expect(s.loop).toBe(true);
    expect(audio.map((s) => (s.started as { offset: number }).offset).sort()).toEqual([0, 0, 0, 4, 4, 4]);
    expect(bedGains(r)).toHaveLength(3);
  });

  it("makes no bed for an absent file", async () => {
    const r = rig({ hum: "/hum.mp3" });
    r.air.frame(true, 1, 0);
    await settle();
    expect(r.fetched).toEqual(["/hum.mp3"]);
    expect(bedGains(r)).toHaveLength(1);
  });

  it("follows the lamps and the nearest overhead with the hum alone", async () => {
    const r = rig();
    r.air.frame(true, 1, 0);
    await settle();
    r.air.frame(true, 0.6, 1);
    const [hum, drips, air] = bedGains(r) as [FakeGain, FakeGain, FakeGain];
    expect(last(hum).target).toBeCloseTo(0.5 * 0.6 * 1, 6);
    expect(last(drips).target).toBeCloseTo(0.45, 6);
    expect(last(air).target).toBeCloseTo(0.55, 6);
    r.air.frame(true, 1, 0);
    expect(last(hum).target).toBeCloseTo(0.5 * 0.35, 6);
    expect(last(drips).target).toBeCloseTo(0.45, 6);
    expect(last(air).target).toBeCloseTo(0.55, 6);
  });

  it("writes only when a level has moved by more than 0.01", async () => {
    const r = rig();
    r.air.frame(true, 1, 0);
    await settle();
    const [hum] = bedGains(r) as [FakeGain];
    r.air.frame(true, 1, 0);
    const n = hum.gain.calls.length;
    r.air.frame(true, 1, 0.01);
    r.air.frame(true, 1, 0.02);
    expect(hum.gain.calls.length).toBe(n);
    r.air.frame(true, 1, 0.5);
    expect(hum.gain.calls.length).toBe(n + 1);
    expect(last(hum).tc).toBeCloseTo(0.05, 6);
  });

  it("eases going in over 0.4 s, and silences within 20 ms on quiet(0) and restores on quiet(1)", async () => {
    const r = rig();
    r.air.frame(true, 1, 1);
    await settle();
    r.air.frame(true, 1, 1);
    const [hum, drips, air] = bedGains(r) as [FakeGain, FakeGain, FakeGain];
    expect(hum.gain.calls.some((c) => c.tc === 0.4)).toBe(true);
    r.air.quiet(0);
    for (const g of [hum, drips, air]) {
      expect(last(g).target).toBe(0);
      expect(last(g).tc * 5).toBeLessThanOrEqual(0.02);
    }
    r.air.frame(true, 1, 1);
    expect(last(hum).target).toBe(0);
    r.air.quiet(1);
    expect(last(hum).target).toBeCloseTo(0.5, 6);
    expect(last(drips).target).toBeCloseTo(0.45, 6);
  });

  it("fades out on leaving, stops after the release, and restarts on re-entering without refetching", async () => {
    const r = rig();
    r.air.frame(true, 1, 0);
    await settle();
    const first = r.ctx.sources.slice();
    r.air.frame(false, 1, 0);
    const [hum] = bedGains(r) as [FakeGain];
    expect(last(hum).target).toBe(0);
    expect(last(hum).tc).toBeCloseTo(0.4, 6);
    vi.advanceTimersByTime(RELEASE_S * 1000 - 10);
    expect(first.every((s) => s.stopped === 0)).toBe(true);
    vi.advanceTimersByTime(20);
    expect(first.every((s) => s.stopped === 1 && s.disconnected > 0)).toBe(true);
    r.air.frame(true, 1, 0);
    expect(r.fetched).toHaveLength(3);
    expect(r.ctx.decodes).toBe(3);
    expect(r.ctx.sources.length).toBeGreaterThan(first.length);
    const again = r.ctx.sources.slice(first.length).filter((s) => s.started !== null);
    expect(again.length).toBe(12);
  });

  it("keeps the sources when the player comes back before the release", async () => {
    const r = rig();
    r.air.frame(true, 1, 0);
    await settle();
    const n = r.ctx.sources.length;
    r.air.frame(false, 1, 0);
    vi.advanceTimersByTime(500);
    r.air.frame(true, 1, 0);
    vi.advanceTimersByTime(5000);
    expect(r.ctx.sources.length).toBe(n);
    expect(r.ctx.sources.every((s) => s.stopped === 0)).toBe(true);
  });

  it("stops and disconnects everything on dispose", async () => {
    const r = rig();
    r.air.frame(true, 1, 0);
    await settle();
    r.air.dispose();
    expect(r.ctx.sources.every((s) => s.stopped === 1 && s.disconnected > 0)).toBe(true);
    expect(r.ctx.gains.every((g) => g.disconnected > 0)).toBe(true);
    r.air.frame(true, 1, 0);
    vi.advanceTimersByTime(5000);
    expect(r.fetched).toHaveLength(3);
  });

  it("stays silent and throws nothing when a fetch rejects", async () => {
    const r = rig(URLS, true);
    expect(() => r.air.frame(true, 1, 0)).not.toThrow();
    await settle();
    expect(() => r.air.frame(true, 1, 0)).not.toThrow();
    expect(r.ctx.sources).toHaveLength(0);
    expect(r.fetched).toHaveLength(3);
  });

  it("stays silent and throws nothing when a decode rejects", async () => {
    const r = rig();
    r.ctx.failDecode = true;
    expect(() => r.air.frame(true, 1, 0)).not.toThrow();
    await settle();
    expect(() => r.air.frame(true, 1, 0)).not.toThrow();
    expect(r.ctx.sources).toHaveLength(0);
  });

  it("does nothing while there is no context", () => {
    const air = createMineAir({ ctx: () => null, out: () => null, urls: URLS, fetch: (() => {
      throw new Error("no");
    }) as unknown as typeof fetch });
    expect(() => {
      air.frame(true, 1, 0);
      air.quiet(0);
      air.frame(false, 1, 0);
      air.dispose();
    }).not.toThrow();
  });
});

const SOURCE = readFileSync(new URL("../../src/game/forest/mineInside/mineAir.ts", import.meta.url), "utf8");
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

/** The body of the function declared `  function name(` or the constant `  const name = (` inside `createMineAir`, up to its closing line at the same indent. */
function innerBody(name: string): string {
  const m = new RegExp(`\\n  (?:function ${name}\\(|const ${name} = \\()`).exec(SOURCE);
  expect(m, `${name} is in the source`).not.toBeNull();
  const open = SOURCE.indexOf("{\n", (m as RegExpExecArray).index);
  const close = SOURCE.indexOf("\n  }", open);
  return strip(SOURCE.slice(open, close + 4));
}

describe("the mine's air, in source", () => {
  it("frame, apply and the level's target make no closure, array or object", () => {
    for (const name of ["frame", "apply", "targetOf"]) {
      const body = innerBody(name);
      expect(body.length, name).toBeGreaterThan(60);
      for (const re of [/\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /(=|return|\(|,|:|\?)\s*\[/, /(=|return|\(|,|:|\?)\s*\{/, /\.(map|filter|slice|concat|push|forEach|assign)\(|\b(Math\.random|Date|Map|Set|Object|Array|JSON)\b/]) expect(body, `${name} ${String(re)}`).not.toMatch(re);
    }
  });
});

describe("what a measuring tool reads of the mine's air", () => {
  it("says nothing was asked for before a mine is entered, as a copy", () => {
    const air = createMineAir({ ctx: () => null, out: () => null, urls: { hum: "h.mp3" } });
    const seen = air.seen();
    expect(seen).toEqual([{ file: true, state: 0, sounding: false, level: 0 }, { file: false, state: 0, sounding: false, level: 0 }, { file: false, state: 0, sounding: false, level: 0 }]);
    expect(air.seen()).not.toBe(seen);
    air.dispose();
  });
});
