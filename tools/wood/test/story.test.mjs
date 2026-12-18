import { expect, it } from "vitest";
import { call, spoken, whispers, script } from "../../../client/src/wood/story.ts";
import { finishTime, huntDuration, pickupPowerAt, pickupTurnAt } from "../../../client/src/wood/hunt.ts";

it("leaves a pause between phone takes and finishes before the fade", () => {
  expect(call).toHaveLength(7);
  for (const [i, [at, caption]] of call.entries()) {
    const take = spoken.get(caption);
    expect(take, caption).toBeDefined();
    expect(at + take.duration + 0.25).toBeLessThan(call[i + 1]?.[0] ?? finishTime);
  }
});

it("has a take for each self reflection and a separate block of whispers", () => {
  for (const cue of Object.values(script)) {
    if (cue.speaker === "Player") expect(spoken.has(cue.text)).toBe(true);
  }
  expect(whispers).toHaveLength(4);
  for (const take of spoken.values()) expect(take.start + take.duration).toBeLessThan(whispers[0].start);
});

it("only extends the last tier of the hunt", () => {
  for (const cycle of [0, 1]) {
    expect([0, 1, 2, 3].map((n) => huntDuration(n, 1, cycle))).toEqual([14, 17, 20, 34].map((s) => s + cycle));
  }
});

it("fits the phone pickup takes before the camera moves to the next beat", () => {
  expect(0.55 + spoken.get(script.phoneHello.text).duration).toBeLessThan(pickupPowerAt);
  expect(pickupPowerAt + spoken.get(script.phonePower.text).duration).toBeLessThan(pickupTurnAt);
});
