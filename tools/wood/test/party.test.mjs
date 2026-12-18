import { expect, it } from "vitest";
import { Hunt } from "../../../client/src/wood/hunt.ts";
import { WoodPair } from "../../../client/src/wood/pair.ts";

function link() {
  const packets = [];
  const wire = {
    open: true, close() { this.open = false; },
    onEvent(fn) { this.event = fn; },
    onState(fn) { this.state = fn; },
    sendState(value) { packets.push(value); },
    sendEvent(value) { this.last = value; },
  };
  return { wire, packets, pair: new WoodPair(wire, true, 19, "lobby") };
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
