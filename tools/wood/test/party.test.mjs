import { expect, it } from "vitest";
import { Hunt } from "../../../client/src/wood/hunt.ts";
import { WoodPair, encodeBeat, decodeBeat } from "../../../client/src/wood/pair.ts";
import { markers } from "../../../client/src/wood/lines.ts";

function link() {
  const packets = [], events = [];
  const wire = {
    open: true, close() { this.open = false; },
    onEvent(fn) { this.event = fn; },
    onState(fn) { this.state = fn; },
    sendState(value) { packets.push(value); },
    sendEvent(value) { this.last = value; events.push(value); },
  };
  return { wire, packets, events, pair: new WoodPair(wire, true, 19, "lobby") };
}

it("combines concurrent repairs without transferring the other player's checkpoint", () => {
  const a = link(), b = link();
  const h = new Hunt({ seed:19, lit:1, last:0, gates:1, checkpoint:{ x:3, z:5 } });
  let g = new Hunt({ seed:19, lit:2, last:1, gates:2, checkpoint:{ x:8, z:2 } });
  a.pair.update(h,0,1,0);
  b.pair.update(g,0,2,0);
  a.wire.event(b.wire.last);
  b.wire.event(a.wire.last);
  g.phase = "caught";
  b.pair.update(g,1,2,0);
  expect(g.phase).toBe("caught");
  g = g.restart();
  a.pair.update(h,60,1,0);
  b.pair.update(g,60,2,0);
  expect(g.stages).toEqual([4,3,0]);
  expect(h.stages).toEqual(g.stages);
  expect(h.gates).toBe(3);
  expect(g.lit).toBe(3);
  expect(g.save.checkpoint).toEqual({ x:8,z:2 });
  expect(h.save.checkpoint).toEqual({ x:3,z:5 });
  a.wire.event(new Uint8Array([1,3,4,3,6,1]).buffer);
  a.pair.update(h,70,1,0);
  expect(h.phase).toBe("won");
  b.wire.event(a.wire.last);
  b.pair.update(g,85,2,0);
  expect(g.phase).toBe("won");
});

it("keeps newer motion, rejects malformed progress and shares the first phone pickup", () => {
  const a = link(), h = new Hunt();
  a.pair.update(h,0,1,0);
  a.pair.update(h,80,2,0.4);
  a.wire.state(a.packets[1]);
  a.wire.state(a.packets[0]);
  a.wire.state(new Float32Array([3,NaN,2,3,0,1]).buffer);
  expect(a.pair.other.yaw).toBe(2);
  a.wire.event(new Uint8Array([1,0,4,3,7,1]).buffer);
  a.pair.update(h,95,1,0);
  expect(h.read).toBe(false);
  a.wire.event(new Uint8Array([1,0,0,0,0,0]).buffer);
  a.pair.update(h,115,1,0);
  expect(h.read).toBe(true);
  expect(h.selected).toBeGreaterThanOrEqual(0);
});

const outside = { x: 0, z: -19 };
// An idle player outside church ground is killed in about five seconds; thinning the pursuers lets a test wait out the six-second floor.
const quiet = (...games) => { for (const x of games) { x.crowd.length = 0; x.monsters.length = 0; } };
const idle = { forward: 0, right: 0, yaw: 0, sprint: false, held: false };
function two(lit = 0) {
  const a = link(), b = link();
  const h = new Hunt({ seed: 19, read: true, lit, last: -1 }), g = new Hunt({ seed: 19, read: true, lit, last: -1 });
  h.player = { ...outside }; g.player = { x: 5, z: -19 };
  let now = 0;
  const pump = (seconds) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      now += 1000 / 60;
      for (const x of [h, g]) x.tick(1 / 60, { forward: 0, right: 0, yaw: 0, sprint: false, held: false });
      a.pair.update(h, now, 0, 0); b.pair.update(g, now, 0, 0);
      for (const e of a.events.splice(0)) b.wire.event(e);
      for (const e of b.events.splice(0)) a.wire.event(e);
      for (const s of a.packets.splice(0)) b.wire.state(s);
      for (const s of b.packets.splice(0)) a.wire.state(s);
    }
  };
  return { a, b, h, g, pump };
}

it("a beat survives the wire and malformed ones are dropped", () => {
  const beat = { step: 7, phase: "hunt", script: true, real: true, seconds: 60 };
  expect(decodeBeat(encodeBeat(beat))).toEqual(beat);
  expect(encodeBeat(beat).byteLength).toBe(8);
  const bad = new DataView(encodeBeat(beat)); bad.setUint8(2, 3);
  expect(decodeBeat(bad.buffer)).toBeNull();
  bad.setUint8(2, 2); bad.setFloat32(4, 111);
  expect(decodeBeat(bad.buffer)).toBeNull();
});
it("both players get the groan, the toll and the clearing together, each with their own pursuers", () => {
  const { h, g, pump } = two();
  h.tollIn(1); pump(0.2);
  expect(g.warned).toBe(true); expect(g.step).toBe(h.step);
  pump(1); expect(h.active).toBe(true); expect(g.active).toBe(true);
  expect(g.monsters).toHaveLength(1); expect(g.monsters[0]).not.toBe(h.monsters[0]);
  expect(Math.abs(g.remaining - h.remaining)).toBeLessThan(0.1);
  h.tollIn(0.05); pump(0.2);
  expect(h.active).toBe(false); expect(g.active).toBe(false); expect(g.crowd).toHaveLength(0);
  expect(g.step).toBe(h.step); expect(Math.abs(g.remaining - h.remaining)).toBeLessThan(0.1);
});
it("a partner's splice hunts both, and a repair arriving alone hunts nobody", () => {
  const { h, g, pump } = two();
  h.stages[0] = h.end(0) - 1; h.player = { x: 32, z: -7 };
  for (let i = 0; i < 54; i++) h.tick(1 / 60, { forward: 0, right: 0, yaw: 0, sprint: false, held: true });
  expect(h.complete(0)).toBe(true);
  pump(0.1); expect(g.complete(0)).toBe(true); expect(g.kind).toBe("script");
  pump(4.7); expect(g.active).toBe(true); expect(h.active).toBe(true);
  const lone = new Hunt({ seed: 19, read: true, lit: 0, last: -1 });
  lone.shareRepairs({ read: true, gates: 0, stages: [4, 0, 0], won: false });
  expect(lone.complete(0)).toBe(true); expect(lone.kind).toBe("roam");
  for (let i = 0; i < 360; i++) lone.tick(1 / 60, { forward: 0, right: 0, yaw: 0, sprint: false, held: false });
  expect(lone.active).toBe(false);
});
it("a scripted hunt waits for both players, and the timer runs while either is outside", () => {
  const { h, g, pump } = two();
  h.player = { x: 0, z: -5 }; pump(0.1);
  const left = h.remaining; pump(2);
  expect(h.remaining).toBeCloseTo(left - 2, 1);        // g is still outside
  h.tollIn(0.05); pump(0.1); h.kind = "script"; g.kind = "script";
  pump(1); expect(h.active).toBe(true);                // h is home, g is not
  for (let i = 0; i < 52; i++) { pump(0.1); quiet(g); }   // g idles outside church ground; h is safe at the church
  g.player = { x: 3, z: -5 }; pump(0.2);
  expect(h.active).toBe(false); expect(g.active).toBe(false);
});
it("a silent partner cannot hold a scripted hunt open", () => {
  const { a, h, pump } = two();
  pump(0.1); expect(h.partner).not.toBeNull();          // g is outside and has been heard from
  let now = 1e6;                                         // g falls silent: only h's side runs from here
  const alone = (seconds) => { for (let i = 0; i < Math.round(seconds * 60); i++) { now += 1000 / 60; h.tick(1 / 60, idle); a.pair.update(h, now, 0, 0); } };
  alone(0.1); expect(h.partner).toBeNull();              // nothing heard for over 2 s
  h.tollIn(0.02); alone(0.05); h.kind = "script"; expect(h.active).toBe(true);
  h.player = { x: 0, z: -5 }; alone(0.05);
  for (let i = 0; i < 56; i++) alone(0.1);
  expect(h.active).toBe(true);                           // the six-second floor still holds it
  alone(0.5);
  expect(h.active).toBe(false);
});
it("crossing beats settle on one step", () => {
  const { h, g, pump } = two();
  h.tollIn(0.5); g.tollIn(0.5); pump(1);
  expect(h.active).toBe(true); expect(g.active).toBe(true); expect(h.step).toBe(g.step);
  expect(h.cues.filter((c) => c === "toll")).toHaveLength(1); expect(g.cues.filter((c) => c === "toll")).toHaveLength(1);
});
it("a paired player caught in a repair's scripted hunt keeps the repair complete", () => {
  const { h, g, pump } = two();
  h.stages[0] = h.end(0) - 1; h.player = { x: 32, z: -7 };
  for (let i = 0; i < 54; i++) h.tick(1 / 60, { forward: 0, right: 0, yaw: 0, sprint: false, held: true });
  pump(0.1); expect(h.complete(0)).toBe(true); expect(h.paired).toBe(true);
  g.phase = "caught"; h.phase = "caught";
  for (const x of [h, g]) { const back = x.restart(); expect(back.complete(0)).toBe(true); expect(back.stages[0]).toBe(back.end(0)); }
});
it("a caught partner returns into the hunt still running", () => {
  const { b, h, g, pump } = two();
  h.tollIn(0.05); pump(0.3); expect(g.active).toBe(true); expect(g.paired).toBe(true);
  g.phase = "caught"; pump(1);
  const back = g.restart();
  expect(back.paired).toBe(true); expect(back.step).toBe(g.step); expect(back.monsters).toHaveLength(0);
  back.tick(1 / 60, idle); b.pair.update(back, 7e6, 0, 0);   // the pair starts a restored hunt once it has applied any held beat
  expect(back.active).toBe(true); expect(back.monsters).toHaveLength(1);
});

it("step moves only when a beat is recorded, and only a paired save carries the director", () => {
  const h = new Hunt({ seed: 19, read: true, lit: 0, last: -1 });
  h.player = { ...outside };
  expect(h.save.director).toBeUndefined();
  h.tollIn(3);
  expect(h.step).toBe(1); expect(h.takeBeat()).toEqual({ step: 1, phase: "warn", script: false, real: true, seconds: 3 });
  expect(h.takeBeat()).toBeNull();
  for (let i = 0; i < 60; i++) h.tick(1 / 60, idle);   // crosses 2.65 s inside a committed countdown
  expect(h.step).toBe(1); expect(h.takeBeat()).toBeNull();
  h.paired = true;
  expect(h.save.director).toMatchObject({ step: 1, active: false, kind: "roam" });
  expect(new Hunt(h.save).paired).toBe(true);
});

// The one place that reads the director's private fields.
const director = (x) => ({
  step: x.step, kind: x.kind, lastThird: x.lastThird, lastFalse: x.lastFalse, lastEcho: x.lastEcho, lastLength: Math.round(x.lastLength * 1000) / 1000,
  groaned: x.groaned, realGroan: x.realGroan, pendingReal: x.pendingReal, armed: x.armed, everywhere: x.everywhere, committed: x.committed,
});

it("a splice during a hunt leaves both games drawing the same next numbers", () => {
  const { h, g, pump } = two(1);
  h.tollIn(0.05); pump(0.3); expect(h.active && g.active).toBe(true);
  h.splice(); pump(0.1);
  expect(g.kind).toBe("script"); expect(g.lastLength).toBe(h.lastLength);
  h.player = { x: 0, z: -5 }; g.player = { x: 3, z: -5 };
  for (let i = 0; i < 50; i++) pump(0.1);
  expect(h.active).toBe(true); expect(g.active).toBe(true);   // the floor
  pump(1);
  expect(h.active).toBe(false); expect(g.active).toBe(false);
  expect(g.step).toBe(h.step); expect(g.kind).toBe(h.kind);
  expect(Math.abs(g.remaining - h.remaining)).toBeLessThan(0.1);
  h.player = { ...outside }; g.player = { x: 5, z: -19 };
  for (let i = 0; i < 120 && !(h.warned && g.warned); i++) pump(1);
  expect(h.warned && g.warned).toBe(true);
  expect(g.realGroan).toBe(h.realGroan); expect(director(g)).toEqual(director(h));
});
it("a game that sat out a scripted hunt comes back to a roaming one", () => {
  const { h, g, pump } = two();
  g.phase = "caught"; h.player = { x: 0, z: -5 };
  h.splice();
  for (let i = 0; i < 110; i++) pump(0.1);
  expect(h.active).toBe(false); expect(h.step).toBeGreaterThan(2);
  g.phase = "walk"; pump(0.1);
  expect(g.step).toBe(h.step); expect(g.kind).toBe("roam");
});
it("a scripted warn adopted during a hunt stays scripted", () => {
  const g = new Hunt({ seed: 19, read: true, lit: 0, last: -1 });
  g.player = { ...outside }; g.tollIn(0.05);
  for (let i = 0; i < 6; i++) g.tick(1 / 60, idle);
  expect(g.active).toBe(true);
  g.adopt({ step: g.step + 1, phase: "warn", script: true, real: true, seconds: 4.65 });
  expect(g.active).toBe(false); expect(g.kind).toBe("script");
});
it("a hunt beat adopted without its warn leaves the same director state", () => {
  const { h, g, pump } = two(1);
  h.tollIn(0.05); pump(0.2);
  expect(g.active).toBe(true);
  expect(director(g)).toEqual(director(h));
});

// Final review fixes.
function joined(h, g, held = {}) {
  const a = link(), b = link();
  let now = 1000;
  const beats = { a: 0, b: 0 };
  const frame = (x = h, y = g) => {
    now += 1000 / 60;
    x.tick(1 / 60, { ...idle, ...(held.h ?? {}) }); y.tick(1 / 60, { ...idle, ...(held.g ?? {}) });
    a.pair.update(x, now, 0, 0); b.pair.update(y, now, 0, 0);
    beats.a += a.events.filter((e) => e.byteLength === 8).length; beats.b += b.events.filter((e) => e.byteLength === 8).length;
    for (const e of a.events.splice(0)) b.wire.event(e);
    for (const e of b.events.splice(0)) a.wire.event(e);
    for (const s of a.packets.splice(0)) b.wire.state(s);
    for (const s of b.packets.splice(0)) a.wire.state(s);
  };
  const pump = (seconds) => { for (let i = 0; i < Math.round(seconds * 60); i++) frame(); };
  return { a, b, frame, pump, beats };
}
const reader = (seed = 19) => new Hunt({ seed, read: true, lit: 0, last: -1 });
const settle = (h, seconds = 0.6) => { for (let i = 0; i < seconds * 60; i++) h.tick(1 / 60, idle); };

it("a caught partner who returns after the hunt ended sees no hunt start and stop", () => {
  const { h, g, pump, b } = two();
  h.tollIn(0.05); pump(0.3); expect(g.active).toBe(true);
  g.phase = "caught"; h.tollIn(0.05); pump(0.5);
  expect(h.active).toBe(false);
  const back = g.restart();
  let now = 5e6;
  for (let i = 0; i < 5; i++) { now += 17; back.tick(1 / 60, idle); b.pair.update(back, now, 0, 0); }
  for (const cue of ["sexton", "shadows", "toll", "return"]) expect(back.cues).not.toContain(cue);
  expect(back.active).toBe(false); expect(back.hell).toBeLessThan(0.01); expect(back.monsters).toHaveLength(0);
  expect(back.step).toBe(h.step);
});
it("a caught partner returns into a hunt that is still running on its first frame", () => {
  const { h, g, pump, b } = two();
  h.tollIn(0.05); pump(0.3); g.phase = "caught"; pump(1);
  expect(h.active).toBe(true);
  const back = g.restart();
  back.tick(1 / 60, idle); b.pair.update(back, 6e6, 0, 0);
  expect(back.active).toBe(true); expect(back.monsters).toHaveLength(1); expect(back.crowd.length).toBeGreaterThan(0);
});
it("a game that pairs with nothing waiting is brought into the other's running hunt", () => {
  const h = reader(), g = reader();
  h.player = { ...outside }; g.player = { x: 5, z: -19 };
  for (let cycle = 0; cycle < 2; cycle++) {
    h.tollIn(0.05); settle(h, 0.3); expect(h.active).toBe(true);
    if (cycle === 0) { h.tollIn(0.05); settle(h, 0.3); expect(h.active).toBe(false); }
  }
  expect(h.step).toBe(5); h.takeBeat();                  // the last beat was sent long ago and the wire dropped since
  const { pump } = joined(h, g);
  pump(0.2);
  expect(g.active).toBe(true); expect(g.step).toBe(5); expect(g.monsters).toHaveLength(1);
  expect(Math.abs(g.remaining - h.remaining)).toBeLessThan(0.2);
  expect(h.step).toBe(5);
});
it("a game that pairs with nothing waiting takes the other's quiet moment and is not hunted alone", () => {
  const h = reader(), g = reader();
  h.player = { ...outside }; g.player = { x: 5, z: -19 };
  for (let cycle = 0; cycle < 2; cycle++) { h.tollIn(0.05); settle(h, 0.3); h.tollIn(0.05); settle(h, 0.3); }
  expect(h.active).toBe(false); expect(h.step).toBe(6); h.takeBeat();
  const { pump } = joined(h, g);
  pump(0.2);
  expect(g.step).toBe(6); expect(Math.abs(g.remaining - h.remaining)).toBeLessThan(0.2); expect(g.active).toBe(false);
  pump(h.remaining - 3.5); expect(g.cues).not.toContain("chain");
  pump(1.2); expect(h.warned && g.warned).toBe(true);
  expect(h.step).toBe(g.step);
});
it("a snapshot does not raise the step and is not echoed back", () => {
  const h = reader(), g = reader();
  h.player = { ...outside }; g.player = { x: 5, z: -19 };
  h.tollIn(3); h.takeBeat();
  const { pump, beats } = joined(h, g);
  pump(0.5);
  expect(h.step).toBe(1); expect(g.step).toBe(1); expect(g.warned || g.committed).toBe(true);
  expect(beats.a).toBe(1); expect(beats.b).toBe(0);
});
it("a scripted beat wins an equal-step tie, and no game takes the other's beat back", () => {
  const h = reader(), g = reader();
  for (const x of [h, g]) { x.stages[0] = x.end(0) - 1; x.player = { ...markers[0].desk }; }
  // Hold the repair until it completes on h (the real action), then g's natural groan lands in that same frame.
  for (let n = 0; !h.complete(0) && n < 200; n++) { h.tick(1 / 60, { ...idle, held: true }); g.tick(1 / 60, idle); }
  expect(h.complete(0)).toBe(true); expect(h.kind).toBe("script"); expect(h.step).toBe(1);
  g.tollIn(4); expect(g.step).toBe(1); expect(g.kind).toBe("roam");
  const { pump } = joined(h, g);
  pump(0.1);
  expect(g.kind).toBe("script"); expect(h.kind).toBe("script"); expect(g.step).toBe(1); expect(h.step).toBe(1);
  expect(g.takeBeat()).toBeNull();
  pump(6);
  expect(h.active && g.active).toBe(true); expect(g.kind).toBe("script"); expect(g.step).toBe(h.step);
  expect(h.cues.filter((c) => c === "toll")).toHaveLength(1); expect(g.cues.filter((c) => c === "toll")).toHaveLength(1);
});
it("a paired save keeps the hunt's length, not the time left, for the next echo draw", () => {
  const h = reader(); h.player = { ...outside };
  h.tollIn(0.05); settle(h, 0.3); settle(h, 3);
  expect(h.active).toBe(true); expect(h.lastLength).toBeGreaterThan(h.remaining + 2);
  h.paired = true;
  expect(h.save.director.lastLength).toBe(h.lastLength);
  expect(new Hunt(h.save).lastLength).toBe(h.lastLength);
  h.paired = false;
});
