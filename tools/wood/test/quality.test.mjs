import { expect, it } from "vitest";
import { Resolution } from "../../../client/src/wood/quality.ts";
it("responds to sustained pressure and recovers cautiously at 60 Hz", () => {
  const q = new Resolution();
  function feed(frames, hz) {
    for (let i = 0; i < frames; i++) q.consider(1 / hz);
  }
  feed(300, 60);
  q.consider(0.1);
  expect(q.scale).toBe(1);
  feed(38, 40);
  expect(q.scale).toBeLessThan(1);
  feed(120, 27);
  expect(q.scale).toBe(0.53);
  feed(180, 60);
  expect(q.scale).toBe(0.53);
  feed(1800, 60);
  expect(q.scale).toBe(1);
});
