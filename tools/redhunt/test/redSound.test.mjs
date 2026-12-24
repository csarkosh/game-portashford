import { readFileSync } from "node:fs";
import { beforeAll, expect, it, vi } from "vitest";
import { Run } from "../../../client/src/wood/world/run.ts";
import { script } from "../../../client/src/wood/story.ts";
import { createScoreFeed } from "../../../client/src/game/redhunt/scoreFeed.ts";
import { createCapture } from "../../../client/src/game/redhunt/capture.ts";
import { retryAfter } from "../../../client/src/wood/score.ts";

const TAKES = JSON.parse(readFileSync(new URL("../../../client/src/wood/takes.json", import.meta.url), "utf8"));
const DT = 1 / 60;

// A page's audio as far as the hunt's sound uses it: every node keeps what it was given and where it is joined, and time moves by hand.
class Param {
  constructor(value) { this.value = value; this.sets = []; }
  setTargetAtTime(v) { this.value = v; this.sets.push(v); return this; }
  setValueAtTime(v) { this.value = v; return this; }
  linearRampToValueAtTime(v) { this.value = v; return this; }
  exponentialRampToValueAtTime(v) { this.value = v; return this; }
  cancelScheduledValues() { return this; }
}
class Node {
  constructor(ctx, kind) { this.ctx = ctx; this.context = ctx; this.kind = kind; this.to = []; for (const p of ["gain", "frequency", "Q", "pan", "playbackRate", "delayTime", "threshold", "knee", "ratio", "attack", "release", "detune", "positionX", "positionY", "positionZ"]) this[p] = new Param(p === "gain" ? 1 : 0); ctx.nodes.push(this); }
  connect(to) { this.to.push(to); return to; }
  disconnect() { this.to = []; }
  start(at, offset, length) { Object.assign(this, { at, offset, length }); this.ctx.started.push(this); }
  stop(at = this.ctx.currentTime) { this.stopped = at; }
  addEventListener() {}
}
class Context {
  constructor() {
    this.nodes = []; this.started = []; this.currentTime = 0; this.sampleRate = 8000; this.state = "running";
    this.destination = new Node(this, "destination");
    Object.assign(this.destination, { channelCount: 2, maxChannelCount: 2 });
    this.listener = { setPosition() {}, setOrientation() {} };
    for (const kind of ["Gain", "BiquadFilter", "StereoPanner", "Delay", "DynamicsCompressor", "WaveShaper", "ChannelSplitter", "ChannelMerger", "BufferSource", "Panner", "Oscillator", "Convolver", "ConstantSource"]) this["create" + kind] = () => new Node(this, kind);
  }
  createBuffer(channels, length, sampleRate) { const data = new Float32Array(length); return { length, sampleRate, duration: length / sampleRate, numberOfChannels: channels, getChannelData: () => data, copyToChannel() {} }; }
  createPeriodicWave() { return {}; }
  addEventListener() {}
  removeEventListener() {}
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
  close() { this.state = "closed"; return Promise.resolve(); }
}
const VOICE = { name: "voice" };
/** An instrument's buffer, told from the engine's own noise; its length says which it is (`NAMES`). */
class Rendered { constructor(o) { this.length = o?.length; } copyToChannel() {} }
const NAMES = ["piano", "strain", "dread", "bass", "bow", "home", "phone", "bell", "axle", "bellow", "sexton", "shadow", "crackle", "swell",
  ...[0, 1, 2, 3].flatMap((i) => ["wood" + i, "soil" + i, "brush" + i])];
const nameOf = (buffer) => NAMES[buffer.length - 10];

let sound;
beforeAll(async () => {
  vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {}, clearTimeout() {}, setTimeout: () => 0 });
  vi.stubGlobal("document", { addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal("AudioContext", Context);
  // A recording is the voice, or an object that says which file it was.
  vi.stubGlobal("OfflineAudioContext", class { decodeAudioData(data) { return Promise.resolve(data.url.includes("wood.voice") ? VOICE : { recording: data.url.split("/").pop().split(".").slice(0, -1).join(".") }); } });
  vi.stubGlobal("AudioBuffer", Rendered);
  vi.stubGlobal("fetch", (url) => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(Object.assign(new ArrayBuffer(8), { url })) }));
  vi.stubGlobal("Worker", class {
    constructor() {
      const made = (i) => ({ left: new Float32Array(i + 10), right: new Float32Array(i + 10), sampleRate: 22050 });
      queueMicrotask(() => this.onmessage({ data: Object.fromEntries(NAMES.map((n, i) => [n, made(i)])) }));
    }
    terminate() {}
  });
  sound = await import("../../../client/src/game/redhunt/redSound.ts");
  await sound.prepareRedSound();
}, 120000);

function session() {
  const ctx = new Context();
  const bus = sound.redAudio(() => ctx);
  bus.unlock();
  const run = new Run({ seed: 17 });
  const red = sound.redSoundOf(bus);
  const step = (seconds, said = [], line = null, at = run) => {
    const n = Math.max(1, Math.round(seconds / DT));
    for (let i = 0; i < n; i++) {
      red.feed(at, i === 0 ? said : [], line, 0, DT);
      ctx.currentTime += DT;
    }
  };
  /** The voice's sources that are lines (the breaths loop). */
  const lines = () => ctx.started.filter((s) => s.buffer === VOICE && s.loop !== true);
  const notes = () => ctx.started.filter((s) => s.buffer instanceof Rendered);
  return { ctx, bus, run, red, step, lines, notes };
}
/** Whether what leaves `from` reaches `to`. */
function reaches(from, to, seen = new Set()) {
  if (from === to) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  return from.to?.some((n) => reaches(n, to, seen)) ?? false;
}

it("the wind and the engine's other beds are shut, and stay shut as the wind blows", () => {
  const { ctx, bus, step } = session();
  const beds = ctx.started.filter((s) => s.loop === true);
  expect(beds.length).toBeGreaterThanOrEqual(2);
  // The world's bus: the one gain every bed passes, at nothing.
  const shut = () => ctx.nodes.filter((n) => n.kind === "Gain" && n.gain.value === 0 && beds.every((b) => reaches(b, n)));
  expect(shut()).toHaveLength(1);
  const world = shut()[0];
  bus.setWind({ time: 5, speed: 1, dirX: 1, dirZ: 0, gust: 1, x: 0, z: 0, offsetX: 0, offsetZ: 0 });
  step(1);
  expect(world.gain.value).toBe(0);
  bus.dispose();
}, 120000);

it("every line of the story has its recording, and is spoken as it is said", () => {
  const { ctx, bus, step, lines } = session();
  const wrong = [];
  for (const key of Object.keys(script)) {
    const before = lines().length;
    step(6, [{ key, seconds: 4 }], script[key].text);
    const made = lines().slice(before);
    if (made.length !== 1 || made[0].offset !== TAKES[key].start || Math.abs(made[0].length - TAKES[key].duration) > 1e-6 || !reaches(made[0], ctx.destination)) wrong.push(key);
  }
  expect(wrong).toEqual([]);
  bus.dispose();
}, 120000);

it("a newer line takes the last one's place, and a capture cuts it", () => {
  const { bus, run, step, lines } = session();
  step(0.5, [{ key: "arrival", seconds: 4 }]);
  step(0.5, [{ key: "phonePower", seconds: 4 }]);
  const [first, second] = lines();
  expect(first.stopped).toBeDefined();
  expect(second.stopped).toBeUndefined();
  run.phase = "caught";
  step(0.1);
  expect(second.stopped).toBeDefined();
  bus.dispose();
}, 120000);

it("the score plays at night, changes with the hunt, and holds through a pause", () => {
  const { ctx, bus, run, red, step, notes } = session();
  step(5);
  const night = notes().length;
  expect(night).toBeGreaterThanOrEqual(3);
  // Ten minutes on the pause screen: nothing is played, and nothing is owed at once when play comes back.
  for (let i = 0; i < 10; i++) { red.hold(); ctx.currentTime += 60; }
  expect(notes()).toHaveLength(night);
  step(0.05);
  expect(notes().length - night).toBeLessThanOrEqual(1);
  const before = notes().length;
  run.bell.active = true;
  run.bell.cycle = 1;
  run.bell.sinceRing = 0;
  step(1);
  expect(notes().length - before).toBeGreaterThanOrEqual(3);
  bus.dispose();
}, 120000);

it("a pause stops a line and play takes it up where it was", () => {
  const { ctx, bus, red, step, lines } = session();
  step(1.2, [{ key: "phonePower", seconds: 4 }]);
  red.hold();
  ctx.currentTime += 30;
  step(0.1);
  const [first, second] = lines();
  expect(first.stopped).toBeDefined();
  const said = second.offset - TAKES.phonePower.start;
  expect(said).toBeGreaterThan(0.5);
  expect(said).toBeLessThan(1.2);
  expect(second.offset + second.length).toBeCloseTo(TAKES.phonePower.start + TAKES.phonePower.duration, 6);
  bus.dispose();
}, 120000);

it("a death's new run starts with nothing of the last one sounding", () => {
  const { bus, run, step, notes } = session();
  step(5);
  const old = notes();
  run.phase = "caught";
  step(0.5);
  step(0.2, [], null, run.restart());
  expect(old.every((n) => n.stopped !== undefined)).toBe(true);
  expect(notes().length).toBeGreaterThan(old.length);
  bus.dispose();
}, 120000);

it("the score is handed the run's own hunt", () => {
  const run = new Run({ seed: 17 });
  const feed = createScoreFeed();
  run.cues.push("read", "toll", "chain", "connect");
  run.bell.active = true;
  run.bell.cycle = 2;
  const h = feed.read(run, "a line");
  expect({ phase: h.phase, active: h.active, cycle: h.cycle, cues: h.cues, line: h.objectiveThought, count: h.count, grip: h.grip }).toEqual({ phase: "walk", active: true, cycle: 2, cues: ["receiver", "connect"], line: "a line", count: 0, grip: 0 });
  expect(run.cues).toHaveLength(4);
}, 120000);

// ---- the effects ----

/** A session with its helpers for the effects: `go` plays seconds of frames (the cues given on the first), and says which effect sounds began. */
function effects() {
  const base = session();
  const { ctx, run, red } = base;
  // The score and the swell bed are not effects of a frame.
  const score = new Set(["piano", "strain", "dread", "bass", "bow", "swell"]);
  const named = (from) => ctx.started.slice(from).filter((n) => n.buffer instanceof Rendered && !score.has(nameOf(n.buffer))).map((n) => ({ name: nameOf(n.buffer), source: n }));
  const go = (seconds, { cues = [], rang = false, each, at = run, yaw = 0 } = {}) => {
    const from = ctx.started.length;
    const n = Math.max(1, Math.round(seconds / DT));
    for (let i = 0; i < n; i++) {
      if (i === 0) at.cues.push(...cues);
      each?.(i);
      red.feed(at, [], null, yaw, DT, i === 0 && rang);
      ctx.currentTime += DT;
      at.cues.length = 0;
    }
    return named(from);
  };
  /** The level bus a sound was played into (made right after its panner). */
  const gainOf = (source) => ctx.nodes[ctx.nodes.indexOf(source) + 2];
  const count = (list, name) => list.filter((n) => n.name === name).length;
  const near = { x: run.world.tower.x, z: run.world.tower.z + 1.5 };
  return { ...base, named, go, gainOf, count, near };
}

it("the phone rings from the tower, thin from the far start and whole at the phone, and lifting it cuts the ring and clicks the handset", () => {
  const { run, go, gainOf, count, bus, near } = effects();
  const far = go(0.1, { rang: true });
  expect(count(far, "phone")).toBe(1);
  const thin = gainOf(far.find((n) => n.name === "phone").source).gain.value;
  expect(thin).toBeGreaterThan(0.33 * 0.25);
  expect(thin).toBeLessThan(0.33 * 0.5);
  run.player = { ...near };
  const close = go(0.1, { rang: true });
  expect(gainOf(close.find((n) => n.name === "phone").source).gain.value).toBeCloseTo(0.33, 2);
  // The splice's own ring is the same ring.
  const splice = go(0.1, { cues: ["phone"] });
  expect(count(splice, "phone")).toBe(1);
  // Lifted: the ring is cut, the handset knocks and crackles; a record read after is silent.
  const ring = gainOf(splice[0].source);
  run.progress.read = true;
  const lifted = go(0.5, { cues: ["read"] });
  expect(ring.gain.sets.at(-1)).toBe(0);
  expect([count(lifted, "wood2"), count(lifted, "crackle")]).toEqual([1, 1]);
  expect(go(0.5, { cues: ["read"] }).filter((n) => n.name !== "swell")).toHaveLength(0);
  bus.dispose();
}, 120000);

it("answering clicks the handset, cuts the ring, and the guitar plays looped under a dip of the woods", () => {
  const { run, go, count, ctx, bus } = effects();
  run.progress.read = true;
  run.phase = "won";
  const made = go(0.5, { cues: ["answer"] });
  expect([count(made, "wood3"), count(made, "crackle")]).toEqual([1, 1]);
  const guitar = made.find((n) => n.name === "home").source;
  expect(guitar.loop).toBe(true);
  expect(guitar.stopped - guitar.at).toBeCloseTo(27.4, 3);
  expect(ctx.nodes.some((n) => n.kind === "Gain" && n.gain.sets.includes(0.41))).toBe(true);
  bus.dispose();
}, 120000);

it("the bell tolls with the hunt, tolls again as it clears unless nobody saw it, and the chain groans first", () => {
  const { run, go, count, bus, gainOf } = effects();
  expect(count(go(0.1, { cues: ["chain"] }), "axle")).toBe(1);
  const rung = go(1, { cues: ["toll"] });
  const bells = rung.filter((n) => n.name === "bell");
  expect(bells).toHaveLength(2);
  expect(gainOf(bells[0].source).gain.value).toBeGreaterThan(gainOf(bells[1].source).gain.value * 3);
  expect(bells[1].source.at - bells[0].source.at).toBeCloseTo(0.381, 2);
  // The shadows rise under it, late; there is no Sexton yet to bellow.
  expect(count(rung, "brush2")).toBe(1);
  expect(count(rung, "bellow")).toBe(0);
  expect(count(go(0.1, { cues: ["clear"] }), "bell")).toBe(2);
  run.bell.clearedUnseen = true;
  expect(count(go(0.1, { cues: ["clear"] }), "bell")).toBe(0);
  bus.dispose();
}, 120000);

it("the Sexton bellows as the hunt begins and a flanking one bellows where it comes, and their feet are heard", () => {
  const { run, go, count, bus, gainOf, ctx } = effects();
  run.bell.active = true;
  const first = { x: run.player.x + 6, z: run.player.z, age: 0, waiting: false };
  run.monsters.push(first);
  const tolled = go(0.2, { cues: ["toll"] });
  const bellow = tolled.find((n) => n.name === "bellow");
  expect(bellow.source.at - ctx.currentTime).toBeGreaterThan(0.6);
  expect(count(tolled, "bellow")).toBe(1);
  const flank = { x: run.player.x - 7, z: run.player.z + 3, age: 0, waiting: false };
  run.monsters.push(flank);
  const later = go(0.1);
  expect(count(later, "bellow")).toBe(1);
  expect(gainOf(later.find((n) => n.name === "bellow").source).gain.value).toBeCloseTo(0.145, 3);
  // Feet: ten metres of walking, the nearer the louder.
  const feet = go(2, { each: () => { first.x -= 0.05; flank.x += 0.05; } }).filter((n) => n.name.startsWith("brush"));
  expect(feet.length).toBeGreaterThanOrEqual(2);
  expect(feet.length).toBeLessThanOrEqual(5);
  bus.dispose();
}, 120000);

it("a wave of shadows rising is heard, a lone one is not", () => {
  const { run, go, count, bus } = effects();
  run.bell.active = true;
  run.crowd.push({ x: 4, z: 4, pace: 1, area: -1 });
  go(0.1, { cues: ["toll"] });
  run.crowd.push({ x: 5, z: 4, pace: 1, area: -1 });
  expect(count(go(0.1), "brush3")).toBe(0);
  for (let i = 0; i < 5; i++) run.crowd.push({ x: 6 + i, z: 5, pace: 1, area: -1 });
  expect(count(go(0.1), "brush3")).toBe(1);
  expect(count(go(0.1), "brush3")).toBe(0);
  bus.dispose();
}, 120000);

it("the player's steps are one a stride of walking, longer at a sprint, on soil and on the boards by the tower, each with its brush", () => {
  const { run, go, bus, gainOf, near } = effects();
  const walk = (metres, speed) => go(metres / speed, { each: () => { run.player = { x: run.player.x + speed * DT, z: run.player.z }; } });
  run.player = { x: run.world.tower.x + 30, z: run.world.tower.z };
  go(0.1);
  const soil = walk(13.3, 1.8);
  expect(soil.filter((n) => n.name.startsWith("soil")).length).toBeGreaterThanOrEqual(8);
  expect(soil.filter((n) => n.name.startsWith("soil")).length).toBeLessThanOrEqual(12);
  expect(soil.filter((n) => n.name.startsWith("wood"))).toHaveLength(0);
  const steps = soil.filter((n) => n.name.startsWith("soil"));
  expect(gainOf(steps[1].source).gain.value).toBeCloseTo(0.19, 3);
  expect(soil.filter((n) => n.name.startsWith("brush")).length).toBeGreaterThanOrEqual(steps.length);
  const sprint = walk(19.1, 5.6);
  expect(sprint.filter((n) => n.name.startsWith("soil")).length).toBeGreaterThanOrEqual(8);
  expect(sprint.filter((n) => n.name.startsWith("soil")).length).toBeLessThanOrEqual(12);
  expect(gainOf(sprint.find((n) => n.name.startsWith("soil")).source).gain.value).toBeCloseTo(0.26, 3);
  // By the tower the feet are on boards; standing still they make none.
  run.player = { x: near.x - 2.3, z: near.z };
  const boards = walk(4.5, 1.8);
  expect(boards.filter((n) => n.name.startsWith("wood")).length).toBeGreaterThanOrEqual(3);
  expect(go(1).filter((n) => n.name.startsWith("soil") || n.name.startsWith("wood"))).toHaveLength(0);
  bus.dispose();
}, 120000);

it("a twig breaks in the dark now and then while the player walks", () => {
  const { go, bus } = effects();
  const quiet = go(4.5).filter((n) => n.name.startsWith("brush"));
  expect(quiet).toHaveLength(0);
  const heard = go(30).filter((n) => n.name.startsWith("brush"));
  expect(heard.length).toBeGreaterThanOrEqual(2);
  expect(heard.length).toBeLessThanOrEqual(6);
  bus.dispose();
}, 120000);

it("the sites click as the live game's do: a latch for a gate, a stage or a tool, a knock for a wrong one, the crackle for a mended span", () => {
  const { go, bus } = effects();
  const latched = ["gate", "work", "tool"].map((cue) => go(0.5, { cues: [cue] }).map((n) => n.name).sort());
  expect(latched).toEqual([["brush1", "wood2", "wood3"], ["brush1", "wood2", "wood3"], ["brush1", "wood2", "wood3"]]);
  expect(go(0.5, { cues: ["wrong"] }).map((n) => n.name)).toEqual(["wood0"]);
  expect(go(0.5, { cues: ["connect"] }).map((n) => n.name).sort()).toEqual(["crackle", "wood1"]);
  bus.dispose();
}, 120000);

it("the beds: the swell rises with the hunt and its grip, the mill's water is near the mill, the dawn brings birds, and there is no wind", () => {
  const { run, ctx, go, gainOf, bus } = effects();
  go(0.5);
  const loops = ctx.started.filter((n) => n.loop === true && (n.buffer instanceof Rendered || n.buffer.recording !== undefined));
  const bed = (what) => loops.find((n) => (n.buffer.recording ?? nameOf(n.buffer)) === what && (what !== "ambience.surf_cove" || n.playbackRate.value === 0.69));
  const recordings = loops.filter((n) => n.buffer.recording !== undefined).map((n) => n.buffer.recording + "@" + n.playbackRate.value).sort();
  // The water, twice (the mill's wash and the mill's race), the drips and the pump, the lodge's rush at its own rate, the birds: and no air at the wind's rate.
  expect(recordings).toEqual(["ambience.forest_birds@1", "ambience.surf_cove@0.69", "ambience.surf_cove@1.1", "mine.air@1.31", "mine.drips@0.51", "mine.drips@1.18"]);
  const swell = gainOf(bed("swell"));
  const quiet = swell.gain.value;
  expect(quiet).toBeCloseTo(0.05, 2);
  run.bell.active = true;
  run.bell.sinceRing = 5;
  run.monsters.push({ x: run.player.x + 2, z: run.player.z, age: 0, waiting: false });
  go(0.5);
  expect(swell.gain.value).toBeGreaterThan(quiet + 0.1);
  run.pursuit.exposure = 3.15;
  go(0.5);
  expect(swell.gain.value).toBeGreaterThan(quiet + 0.4);
  // The water by the mill is louder than far from it.
  const water = gainOf(bed("ambience.surf_cove"));
  const wide = water.gain.value;
  const mill = run.world.areas[0];
  run.player = { x: mill.origin.x + mill.ahead.x * mill.cell, z: mill.origin.z + mill.ahead.z * mill.cell };
  go(0.5);
  expect(water.gain.value).toBeGreaterThan(wide);
  // The dawn: the birds come in, the swell goes.
  run.phase = "won";
  go(0.1, { cues: ["answer"] });
  go(20);
  expect(gainOf(bed("ambience.forest_birds")).gain.value).toBeCloseTo(0.66, 2);
  expect(swell.gain.value).toBe(0);
  bus.dispose();
}, 120000);

it("a capture plays the scare's silence, the killer's strike and the cut, outside the limiter, and the next life has them whole again", () => {
  const { ctx, red, go, gainOf, bus, named } = effects();
  const layers = { show() {}, clear() {}, size() {}, warm() {}, fit() {}, dispose() {} };
  const results = [];
  for (const [kind, calm] of [["sexton", false], ["shadow", true]]) {
    const at = new Run({ seed: 17 });
    if (kind === "sexton") at.monsters.push({ x: 3, z: 0, age: 0, waiting: false });
    else Object.assign(at.pursuit, { pulling: { x: 3, z: 3 }, exposure: 4 });
    const cap = createCapture({
      canvas: { width: 1280, height: 720 }, calm: () => calm, layers, plates: Promise.resolve(null),
      sounds: { silence: () => red.scare.silence(), strike: (l) => red.scare.strike(cap.killer()?.kind ?? "sexton", l), cut: () => red.scare.cut() },
    }, () => at);
    go(0.1, { at });
    at.phase = "caught";
    go(0.1, { at });
    const from = ctx.started.length;
    cap.start();
    for (let t = 0; t < retryAfter + 0.5; t += 1 / 30) {
      cap.frame(1 / 30);
      ctx.currentTime += 1 / 30;
    }
    const struck = named(from).filter((n) => n.name === kind);
    // The calm strike is softened first (a gain, then a filter); both are heard through the one bus that is cut.
    const first = gainOf(struck[0].source).to[0];
    const impact = calm ? first.to[0].to[0] : first;
    const limiter = ctx.nodes.find((n) => n.kind === "DynamicsCompressor" && n.threshold.value === -12);
    const woods = ctx.nodes.find((n) => n.to.includes(limiter));
    const result = {
      kind, struck: struck.length, level: Math.round(gainOf(struck[0].source).gain.value * 1000) / 1000,
      // Straight to the output: the limiter is not on its way, where the voices and the bell are.
      limited: reaches(struck[0].source, limiter), silenced: woods.gain.sets.at(-1), cut: impact.gain.sets.at(-1),
    };
    cap.dispose();
    // A new life: the strike's bus is whole again.
    go(0.5, { at: at.restart() });
    results.push({ ...result, whole: impact.gain.value, opened: woods.gain.value });
  }
  expect(results).toEqual([
    { kind: "sexton", struck: 1, level: 1, limited: false, silenced: 0, cut: 0, whole: 1, opened: 1 },
    { kind: "shadow", struck: 1, level: 0.45, limited: false, silenced: 0, cut: 0, whole: 1, opened: 1 },
  ]);
  bus.dispose();
}, 120000);
