import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A Web Audio graph as a record of what was made and joined, enough to read
// a mix's wiring without a browser.
type Fake = { kind: string; id: number; to: Fake[]; [key: string]: unknown };
function param(value = 0) {
  const p = { value, setTargetAtTime(v: number) { p.value = v; } };
  return p;
}
function fakeContext(maxChannelCount = 2) {
  let serial = 0;
  const node = (kind: string, more: object = {}): Fake => {
    const self: Fake = {
      kind, id: ++serial, to: [], ...more,
      connect(next: Fake) { self.to.push(next); return next; },
      disconnect(next?: Fake) {
        if (!next) self.to = [];
        else {
          if (!self.to.includes(next)) throw new Error("not connected");
          self.to = self.to.filter(n => n !== next);
        }
      },
    };
    return self;
  };
  const destination = node("destination", { channelCount: 2, maxChannelCount });
  const ctx = Object.assign(new EventTarget(), {
    currentTime: 0, sampleRate: 48000, state: "running", destination, made: [] as Fake[],
    listener: {},
    createGain: () => node("gain", { gain: param(1) }),
    createBiquadFilter: () => node("filter", { frequency: param(350), gain: param(0), Q: param(1) }),
    createDynamicsCompressor: () => node("compressor", { threshold: param(-24), ratio: param(12), knee: param(30), attack: param(0), release: param(0) }),
    createWaveShaper: () => node("shaper"),
    createDelay: () => node("delay", { delayTime: param(0) }),
    createStereoPanner: () => node("pan", { pan: param(0) }),
    createChannelSplitter: () => node("splitter"),
    createChannelMerger: () => node("merger"),
    createPanner: () => {
      const made = node("hrtf", { setPosition(x: number, y: number, z: number) { made.at = [x, y, z]; } });
      ctx.made.push(made);
      return made;
    },
  });
  return ctx;
}
type Ctx = ReturnType<typeof fakeContext>;
const reaches = (from: Fake, to: Fake, seen = new Set<Fake>()): boolean =>
  from === to || (!seen.has(from) && (seen.add(from), from.to.some(next => reaches(next, to, seen))));

let store: Record<string, string>;
async function load() {
  vi.resetModules();
  const output = await import("../../src/mini/output.js");
  const mix = await import("../../src/mini/deviceMix.js");
  return { ...output, ...mix };
}
beforeEach(() => {
  store = {};
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value; },
  });
  vi.stubGlobal("navigator", { mediaDevices: new EventTarget() });
  // Looked up when called, so a test's fake timers are the ones used.
  vi.stubGlobal("window", Object.assign(new EventTarget(), {
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (id: number) => clearTimeout(id),
  }));
  vi.stubGlobal("document", new EventTarget());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the audio output choice", () => {
  it("offers three mixes, headphones first, and no automatic one", async () => {
    const { OUTPUTS, DEFAULT_OUTPUT, selection, isOutput } = await load();
    expect(OUTPUTS).toEqual(["headphones", "speakers", "surround"]);
    expect(DEFAULT_OUTPUT).toBe("headphones");
    expect(selection()).toBe("headphones");
    expect(isOutput("auto")).toBe(false);
    expect(isOutput("balanced")).toBe(false);
    expect(isOutput("loud")).toBe(false);
  });
  it("takes the default for a stored automatic choice and keeps a real one made in Down Below", async () => {
    store["downbelow.audioOutput"] = "auto";
    expect((await load()).selection()).toBe("headphones");
    store["downbelow.audioOutput"] = "speakers";
    expect((await load()).selection()).toBe("speakers");
    store["portashford.audioOutput"] = "surround";
    expect((await load()).selection()).toBe("surround");
  });
  it("keeps one choice for every episode and tells each view", async () => {
    const { chooseOutput, currentMix, onOutput } = await load();
    const view = vi.fn();
    const release = onOutput(view);
    chooseOutput("speakers");
    expect(currentMix()).toBe("speakers");
    expect(store["portashford.audioOutput"]).toBe("speakers");
    expect(view).toHaveBeenCalledTimes(1);
    release();
    chooseOutput("headphones");
    expect(view).toHaveBeenCalledTimes(1);
  });
  it("never asks the browser what the devices are", async () => {
    const enumerateDevices = vi.fn();
    vi.stubGlobal("navigator", { mediaDevices: Object.assign(new EventTarget(), { enumerateDevices }) });
    const { monitorOutput, refreshOutput } = await load();
    const release = monitorOutput(fakeContext() as unknown as AudioContext);
    refreshOutput();
    release();
    expect(enumerateDevices).not.toHaveBeenCalled();
  });
  it("looks at the device again when the route may have changed, until released", async () => {
    vi.useFakeTimers();
    const { monitorOutput, onOutput } = await load();
    const ctx = fakeContext();
    const view = vi.fn();
    onOutput(view);
    const release = monitorOutput(ctx as unknown as AudioContext);
    navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
    ctx.dispatchEvent(new Event("sinkchange"));
    await vi.advanceTimersByTimeAsync(200);
    expect(view).toHaveBeenCalledTimes(1);
    release();
    navigator.mediaDevices.dispatchEvent(new Event("devicechange"));
    await vi.advanceTimersByTimeAsync(200);
    expect(view).toHaveBeenCalledTimes(1);
  });
});

describe("the mix by output device", () => {
  it("never forces 5.1 onto a stereo endpoint and recovers from a rejected layout", async () => {
    const { layout } = await load();
    const dest = { channelCount: 2, maxChannelCount: 8 } as AudioDestinationNode;
    expect(layout(dest, "surround")).toBe(true);
    expect(dest.channelCount).toBe(6);
    expect(layout(dest, "headphones")).toBe(false);
    expect(dest.channelCount).toBe(2);
    expect(layout(Object.freeze(dest), "surround")).toBe(false);
    expect(layout({ channelCount: 2, maxChannelCount: 2 } as AudioDestinationNode, "surround")).toBe(false);
  });
  it("routes a cue behind the player to the rear pair only on discrete output", async () => {
    const { rearShare } = await load();
    expect(rearShare(-1, false)).toBe(0);
    expect(rearShare(-1, true)).toBe(1);
    expect(rearShare(0, true)).toBeCloseTo(1/3);
    expect(rearShare(1, true)).toBe(0);
  });
  it("has a profile for every choice", async () => {
    const { OUTPUTS, profiles } = await load();
    expect(Object.keys(profiles).sort()).toEqual([...OUTPUTS].sort());
  });
});

describe("the device's stage for a finished mix", () => {
  const master = (ctx: Ctx) => {
    const node = ctx.createGain();
    node.to.push(ctx.destination);
    return node;
  };
  it("takes the master off the device and plays it through the chosen mix", async () => {
    const { createStage, chooseOutput, profiles } = await load();
    const ctx = fakeContext();
    const from = master(ctx);
    const stage = createStage(ctx as unknown as AudioContext, from as unknown as AudioNode);
    expect(from.to).toHaveLength(1);
    expect(from.to[0]!.kind).toBe("filter");
    expect(reaches(from, ctx.destination)).toBe(true);
    const chain: Fake[] = [];
    for (let node = from.to[0]; node && node !== ctx.destination; node = node.to[0]) chain.push(node);
    expect(chain.map(n => n.kind)).toEqual(["filter", "filter", "compressor", "gain", "shaper"]);
    const [bass, , dynamics] = chain as [Fake, Fake, Fake];
    expect((bass.gain as { value: number }).value).toBe(profiles.headphones.bass);
    chooseOutput("speakers");
    expect((bass.gain as { value: number }).value).toBe(profiles.speakers.bass);
    expect((dynamics.threshold as { value: number }).value).toBe(profiles.speakers.threshold);
    stage.dispose();
    expect(from.to).toEqual([ctx.destination]);
  });
  it("holds a scene's level to the mix's share for its kind", async () => {
    const { createStage, chooseOutput, profiles } = await load();
    const ctx = fakeContext();
    const stage = createStage(ctx as unknown as AudioContext, master(ctx) as unknown as AudioNode);
    const room = param(1), hit = param(1);
    stage.follow(room as unknown as AudioParam, "room");
    const release = stage.follow(hit as unknown as AudioParam, "impact", .5);
    expect(room.value).toBe(profiles.headphones.room);
    expect(hit.value).toBeCloseTo(.5 * profiles.headphones.impact);
    chooseOutput("surround");
    expect(room.value).toBe(profiles.surround.room);
    release();
    chooseOutput("speakers");
    expect(room.value).toBe(profiles.speakers.room);
    expect(hit.value).toBeCloseTo(.5 * profiles.surround.impact);
  });
  it("opens six channels only for surround on a device that has them", async () => {
    const { createStage, chooseOutput, hasSurround } = await load();
    const stereo = fakeContext(2), wide = fakeContext(6);
    chooseOutput("surround");
    createStage(stereo as unknown as AudioContext, master(stereo) as unknown as AudioNode);
    expect(stereo.destination.channelCount).toBe(2);
    expect(hasSurround()).toBe(false);
    const stage = createStage(wide as unknown as AudioContext, master(wide) as unknown as AudioNode);
    expect(wide.destination.channelCount).toBe(6);
    expect(hasSurround()).toBe(true);
    vi.useFakeTimers();
    chooseOutput("headphones");
    await vi.advanceTimersByTimeAsync(500);
    expect(wide.destination.channelCount).toBe(2);
    stage.dispose();
  });
});

describe("a placed sound's binaural path", () => {
  it("adds nothing but one gain until the mix is for headphones", async () => {
    const { ears, chooseOutput } = await load();
    chooseOutput("speakers");
    const ctx = fakeContext();
    const feed = ctx.createGain(), to = ctx.createGain();
    const path = ears(ctx as unknown as AudioContext, feed as unknown as AudioNode, to as unknown as AudioNode);
    const flat = path.flat as unknown as Fake;
    expect(ctx.made).toHaveLength(0);
    expect((flat.gain as { value: number }).value).toBe(1);
    expect(flat.to).toEqual([to]);
    chooseOutput("headphones");
    expect(ctx.made).toHaveLength(1);
    expect((flat.gain as { value: number }).value).toBe(0);
    expect(reaches(feed, to)).toBe(true);
    path.stop();
  });
  it("puts the sound to the side and ahead of the listener as it faces", async () => {
    const { ears } = await load();
    const ctx = fakeContext();
    const path = ears(ctx as unknown as AudioContext, ctx.createGain() as unknown as AudioNode, ctx.createGain() as unknown as AudioNode);
    path.aim(1, 0);
    // Web Audio's listener faces -z with +x to its right until it is moved.
    expect(ctx.made[0]!.at).toEqual([1, 0, 0]);
    path.aim(0, 1);
    expect(ctx.made[0]!.at).toEqual([0, 0, -1]);
    path.stop();
  });
  it("keeps to five binaural paths at once and frees one when a sound stops", async () => {
    const { ears } = await load();
    const ctx = fakeContext();
    const make = () => ears(ctx as unknown as AudioContext, ctx.createGain() as unknown as AudioNode, ctx.createGain() as unknown as AudioNode);
    const paths = Array.from({ length: 6 }, make);
    expect(ctx.made).toHaveLength(5);
    expect(((paths[5]!.flat as unknown as Fake).gain as { value: number }).value).toBe(1);
    paths[0]!.stop();
    make();
    expect(ctx.made).toHaveLength(6);
  });
});
