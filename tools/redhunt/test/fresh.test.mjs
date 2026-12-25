import { expect, it } from "vitest";
import { Run } from "../../../client/src/wood/world/run.ts";
import { actionsFor, end } from "../../../client/src/wood/world/progress.ts";
import { createSpeech } from "../../../client/src/game/redhunt/speech.ts";
import { HAND_SWITCH, resetHand } from "../../../client/src/game/hand/handSwitch.ts";
import { redLink } from "../../../client/src/game/redhunt/redWorld.ts";
import { redRun } from "../../../client/src/game/redhunt/run.ts";
import { DAWN_SECONDS, DAY_HOUR, NIGHT_HOUR, createDawn, dawn, pushHour } from "../../../client/src/game/redhunt/ending.ts";
import { clear } from "../../../client/src/redhunt/clear.ts";
import { captionTone, useCaptionTone } from "../../../client/src/game/captionTone.ts";
import { script } from "../../../client/src/wood/story.ts";

const DT = 1 / 30;
const arrive=(run)=>{run.player={...run.world.gates[0].at};return run;};
const feedFor = (speech, run, seconds) => {
  const said = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) said.push(...speech.feed([], run, DT).map((s) => s.key));
  return said;
};

it("two sessions back to back: the second starts with arrival unsaid, torch off, no link", () => {
  const first = new Run({ seed: 7 });
  const speech = createSpeech(7);
  expect(feedFor(speech, first, 8)).not.toContain("arrival");
  expect(feedFor(speech, arrive(first), 8)).toContain("arrival");
  // A session's end, as `leave()` and the side's `dispose` do it.
  HAND_SWITCH.on = true;
  redLink.current = { world: first.world };
  redRun.current = first;
  useCaptionTone(() => "plain");
  expect(captionTone("a line of this episode")).toBe("plain");
  resetHand();
  // The session's own path (`redhunt/clear.ts`), which `leave` calls.
  clear();
  expect(captionTone("a line of this episode")).toBeNull();
  speech.reset(7);
  expect(HAND_SWITCH.on).toBe(false);
  expect(redLink.current).toBeNull();
  expect(redRun.current).toBeNull();
  // A second game: arrival is said again.
  expect(feedFor(speech, arrive(new Run({ seed: 7 })), 8)).toContain("arrival");
  // A fresh scheduler for the same seed says the same.
  expect(feedFor(createSpeech(7), arrive(new Run({ seed: 7 })), 8)).toContain("arrival");
}, 60000);

it("a scheduler fed a run already past the phone's lift does not say arrival or remind", () => {
  const run = new Run({ seed: 17 });
  run.progress = { ...run.progress, read: true };
  const said = feedFor(createSpeech(17), run, 40);
  expect(said).not.toContain("arrival");
  expect(said.filter((k) => k.startsWith("phoneReminder"))).toEqual([]);
});

it("only reaching the restored phone ends the hunt, and answering remains a separate press", () => {
  const run = new Run({ seed: 7 });
  const phone = actionsFor(run.world, run.progress).find(a => a.kind === "phone").at;
  const idle = {forward: 0, strafe: 0, use: false, sprint: false, yaw: 0};
  run.tick(idle, DT, phone);
  expect(run.home).toBe(false);
  run.progress = { ...run.progress, read: true, stages: [0,1,2].map(i => end(run.world,i)), last: 2 };
  run.tick(idle, DT, run.world.gates[0].at);
  expect(run.home).toBe(false);
  run.tick(idle, DT, phone);
  expect(run.home).toBe(true);
  expect(run.phase).toBe("walk");
  for (let i=0; i<60; i++) run.tick({...idle, use:true}, DT, phone);
  expect(run.phase).toBe("won");
});

it("the final call's lines come at their offsets after the answer", () => {
  const run = new Run({ seed: 7 });
  const speech = createSpeech(7);
  run.progress = { ...run.progress, read: true, stages: [end(run.world, 0), end(run.world, 1), end(run.world, 2)], last: 2 };
  run.phase = "won";
  const said = [];
  for (let i = 0; i < Math.round(30 / DT); i++) for (const s of speech.feed(i === 0 ? ["answer"] : [], run, DT)) said.push({ ...s, t: (i + 1) * DT });
  const key = said.find((s) => s.key === "key");
  expect(key).toBeDefined();
  expect(Math.abs(key.t - script.key.at)).toBeLessThan(0.1);
});

it("dawn goes from night to day monotonically and ends at the day's hour", () => {
  expect(dawn(0)).toBe(NIGHT_HOUR);
  let last = -Infinity;
  for (let t = 0; t <= DAWN_SECONDS + 5; t += 0.1) {
    const h = dawn(t);
    expect(h).toBeGreaterThanOrEqual(last);
    last = h;
  }
  expect(dawn(DAWN_SECONDS) % 24).toBeCloseTo(DAY_HOUR, 9);
  expect(dawn(1e6)).toBe(dawn(DAWN_SECONDS));
  expect(dawn(-3)).toBe(NIGHT_HOUR);
  expect(DAWN_SECONDS).toBeLessThan(4);
  expect(DAY_HOUR).toBeGreaterThan(8);
});

it("pushHour tells the renderer a moved hour once, wrapped, and keeps what it applied", () => {
  const set = [];
  const host = { renderer: { setView: (h, w) => set.push([h, w]) }, appliedHour: NIGHT_HOUR, appliedWeather: { rain: 1, cloudCover: 0.9, mist: 0.9, wetness: 0.8, dread: 0 } };
  expect(pushHour(host, NIGHT_HOUR)).toBe(false);
  expect(pushHour(host, 25.5)).toBe(true);
  expect(host.appliedHour).toBeCloseTo(1.5, 9);
  expect(set).toEqual([[host.appliedHour, host.appliedWeather]]);
  expect(pushHour(host, 25.5)).toBe(false);
  pushHour(host, DAY_HOUR);
  expect(set.at(-1)[1]).toMatchObject({cloudCover: 0.04, mist: 0.09, rain: 0});
  pushHour(host, NIGHT_HOUR);
  expect(set.at(-1)[1].rain).toBe(1);
});

it("the dawn pushes the sky at most ten times a second, at least five, ends on the last hour, and only wraps once", () => {
  const pushed = [];
  const host = { renderer: { setView: (h) => pushed.push(h) }, appliedHour: NIGHT_HOUR, appliedWeather: {} };
  const sky = createDawn(host);
  const times = [];
  const dt = 1 / 60;
  let t = 0;
  while (t < DAWN_SECONDS + 3) {
    t += dt;
    const before = pushed.length;
    sky.feed(t, dt);
    if (pushed.length > before) times.push(t);
  }
  for (let s = 0; s + 1 <= DAWN_SECONDS; s++) {
    const inSecond = times.filter((x) => x > s && x <= s + 1).length;
    expect(inSecond, "second " + s).toBeLessThanOrEqual(10);
    // The ramp eases in and out: where it is flat the hour has not moved past the gate and nothing is pushed.
    if (s >= 3 && s <= 20) expect(inSecond, "second " + s).toBeGreaterThanOrEqual(5);
  }
  // The last value is the day's hour, pushed once, and nothing after it.
  expect(pushed.at(-1)).toBeCloseTo(DAY_HOUR, 6);
  expect(times.at(-1)).toBeLessThanOrEqual(DAWN_SECONDS + dt * 2);
  let wraps = 0;
  for (let i = 1; i < pushed.length; i++) {
    if (pushed[i] < pushed[i - 1]) {
      wraps++;
      expect(pushed[i - 1]).toBeGreaterThan(23);
      expect(pushed[i]).toBeLessThan(1);
    }
  }
  expect(wraps).toBe(1);
});

it("keeps the last warning audible at the phone while a partner is still outside", () => {
  const run = new Run({ seed: 7 });
  const phone = actionsFor(run.world, run.progress).find(a => a.kind === "phone").at;
  const idle = { forward: 0, strafe: 0, use: false, sprint: false, yaw: 0 };
  run.bell.paired = true;
  run.partner = { ...run.player };
  run.progress = { ...run.progress, read: true, stages: [0, 1, 2].map(i => end(run.world, i)), last: 2 };
  run.adopt({ step: 1, script: true, real: true, phase: "warn", seconds: 2 });
  run.tick(idle, DT, phone);
  expect(run.cues).toContain("chain");
  expect(run.home).toBe(false);
});
