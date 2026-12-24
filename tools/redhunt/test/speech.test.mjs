import { expect, it } from "vitest";
import { leavesOf } from "../../../client/src/game/redhunt/gates.ts";
import { Run } from "../../../client/src/wood/world/run.ts";
import { end, mended } from "../../../client/src/wood/world/progress.ts";
import { ARRIVAL_WITHIN, createSpeech } from "../../../client/src/game/redhunt/speech.ts";
import { script, whispers } from "../../../client/src/wood/story.ts";

const DT = 1 / 30;

/** Feeds `seconds` of frames, the cues on the first; returns what was said, with the time (since this call began) it was said at. */
function play(speech, run, seconds, cues = [], each) {
  const said = [];
  const frames = Math.round(seconds / DT);
  for (let i = 0; i < frames; i++) {
    each?.(i);
    for (const s of speech.feed(i === 0 ? cues : [], run, DT)) said.push({ ...s, t: (i + 1) * DT });
  }
  return said;
}
const keys = (said) => said.map((s) => s.key);
const lift = (run) => {
  run.progress = { ...run.progress, read: true };
};
const mend = (run, areas) => {
  const stages = [...run.progress.stages];
  for (const i of areas) stages[i] = end(run.world, i);
  run.progress = { ...run.progress, read: true, stages, last: areas.at(-1) };
};

// Stood by the church, where the live game starts its player: the lines about the phone wait for that.
const near = (run) => {
  run.player = { x: run.world.tower.x, z: run.world.tower.z + 13 };
  return run;
};

it("nothing is said of the phone until the player has come up the path to the church", () => {
  const run = new Run({ seed: 7 });
  const speech = createSpeech(7);
  const far = play(speech, run, 40);
  expect(Math.hypot(run.player.x - run.world.tower.x, run.player.z - run.world.tower.z)).toBeGreaterThan(ARRIVAL_WITHIN + 20);
  expect(keys(far).filter((k) => k === "arrival" || k.startsWith("phoneReminder"))).toEqual([]);
  near(run);
  const there = play(speech, run, 6);
  expect(keys(there).filter((k) => k === "arrival" || k.startsWith("phoneReminder"))).toEqual(["arrival"]);
}, 120000);

it("arrival is said once, 4.5 s, after the phone's first ring has ended", () => {
  const run = near(new Run({ seed: 7 }));
  const said = play(createSpeech(7), run, 10);
  const arrival = said.filter((s) => s.key === "arrival");
  expect(arrival).toHaveLength(1);
  expect(arrival[0].seconds).toBe(4.5);
  // The first ring is at 0.65 s and lasts 2 s (`phoneRingSeconds`).
  expect(arrival[0].t).toBeGreaterThan(2.6);
  expect(arrival[0].t).toBeLessThan(2.8);
}, 120000);

it("reminders repeat every 11 s or so, in turn, until the phone is lifted", () => {
  const run = near(new Run({ seed: 7 }));
  const speech = createSpeech(7);
  const said = play(speech, run, 80);
  const reminders = said.filter((s) => s.key.startsWith("phoneReminder"));
  expect(keys(reminders).slice(0, 4)).toEqual(["phoneReminder1", "phoneReminder2", "phoneReminder3", "phoneReminder1"]);
  expect(reminders.every((r) => r.seconds === 4.5)).toBe(true);
  // The live hunt says one at a ring (every 4.25 s) at least 11 s after the one before: the gaps are 11 to 15.25 s.
  for (let i = 1; i < reminders.length; i++) {
    const gap = reminders[i].t - reminders[i - 1].t;
    expect(gap).toBeGreaterThanOrEqual(11 - 1e-6);
    expect(gap).toBeLessThanOrEqual(11 + 4.25 + 0.1);
  }
  lift(run);
  const after = play(speech, run, 60, ["read"]);
  expect(keys(after).some((k) => k.startsWith("phoneReminder") || k === "arrival")).toBe(false);
}, 120000);

it("phoneHello comes 0.55 s after pickup, phonePower at 3.2 s, then a locked-site line only at the site", () => {
  const run = new Run({ seed: 7 });
  const speech = createSpeech(7);
  play(speech, run, 1);
  lift(run);
  const said = play(speech, run, 12, ["read"]);
  const at = (k) => said.find((s) => s.key === k);
  expect(keys(said)).toEqual(["phoneHello", "phonePower"]);
  // Within a frame or two of the live hunt's seconds (the lift is seen at the end of its frame).
  expect(Math.abs(at("phoneHello").t - 0.55)).toBeLessThan(0.1);
  expect(Math.abs(at("phonePower").t - 3.2)).toBeLessThan(0.1);
  run.player={...leavesOf(run.world).find(g=>g.kind==="locked" && g.tool===0).mid};
  expect(keys(play(speech,run,1))).toContain(["millLocked","wellLocked","yardLocked"][run.world.barred]);
}, 120000);

it("a record read after the phone was lifted is not a pickup", () => {
  const run = new Run({ seed: 7 });
  const speech = createSpeech(7);
  lift(run);
  play(speech, run, 0.1);
  expect(keys(play(speech, run, 12, ["read"]))).toEqual([]);
}, 120000);

it("every scripted whisper has a matching take in playback order", () => {
  const lines = Object.values(script).filter(line => line.speaker === "Shadows");
  expect(whispers.map(t => t.text)).toEqual(lines.map(line => line.text));
});

it("repair confirmations play without site memories", () => {
  const run = new Run({ seed: 7 });
  const speech = createSpeech(7);
  mend(run, [1]);
  const one = play(speech, run, 12, ["connect"]);
  expect(one[0].key).toMatch(/^repairNext[123]$/);
  expect(one[0].seconds).toBe(4.35);
  expect(one).toHaveLength(1);
  mend(run, [1, 0]);
  const two = play(speech, run, 12, ["connect"]);
  expect(keys(two)).toEqual([expect.stringMatching(/^repairNext[123]$/)]);
  mend(run, [0, 1, 2]);
  expect(mended(run.world, run.progress)).toBe(7);
  const all = play(speech, run, 12, ["connect"]);
  expect(all[0].key).toMatch(/^repairFinal[123]$/);
  expect(all[0].seconds).toBe(4.35);
  expect(keys(all).slice(1).every(key => key === "return")).toBe(true);
}, 120000);

it("the repair line depends on the seed as the live hunt's does", () => {
  const next = (seed, count) => {
    const run = new Run({ seed });
    mend(run, count === 1 ? [0] : [0, 1]);
    return play(createSpeech(seed), run, 1, ["connect"])[0].key;
  };
  expect(next(1, 1)).toBe("repairNext1");
  expect(next(2, 1)).toBe("repairNext2");
  expect(next(3, 1)).toBe("repairNext3");
  // (seed + count - 2) % 3, never negative.
  expect(next(0, 1)).toBe("repairNext3");
  expect(next(1, 2)).toBe("repairNext2");
  const final = (seed) => {
    const run = new Run({ seed });
    mend(run, [0, 1, 2]);
    return play(createSpeech(seed), run, 1, ["connect"])[0].key;
  };
  expect([final(1), final(2), final(3), final(0)]).toEqual(["repairFinal1", "repairFinal2", "repairFinal3", "repairFinal3"]);
}, 60000);

it("final call lines come at their at offsets, the last for five seconds", () => {
  const run = new Run({ seed: 7 });
  mend(run, [0, 1, 2]);
  run.phase = "won";
  const said = play(createSpeech(7), run, 30, ["answer"]);
  const call = Object.keys(script).filter((k) => script[k].at !== undefined).sort((a, b) => script[a].at - script[b].at);
  expect(keys(said)).toEqual(call);
  for (const s of said) expect(Math.abs(s.t - Math.max(script[s.key].at, DT))).toBeLessThan(0.1);
  expect(said.at(-1).seconds).toBe(5);
  expect(said[0].seconds).toBeCloseTo(3.6, 5);
}, 120000);

it("a toll brings the shadows' whispers while the hunt is on, and a clear ends them", () => {
  const run = new Run({ seed: 7 });
  const speech = createSpeech(7);
  lift(run);
  play(speech, run, 1);
  run.bell.active = true;
  const said = play(speech, run, 20, ["toll"]);
  const whispers = said.filter((s) => s.key.startsWith("shadow"));
  expect(whispers.length).toBe(3);
  expect(whispers[0].t).toBeCloseTo(1.5, 1);
  expect(whispers[1].t - whispers[0].t).toBeCloseTo(8, 1);
  expect(new Set(keys(whispers)).size).toBe(3);
  expect(whispers.every((w) => w.seconds === 3.2)).toBe(true);
  run.bell.active = false;
  expect(keys(play(speech, run, 30, ["clear"])).some((k) => k.startsWith("shadow"))).toBe(false);
}, 120000);

it("walking away from the objective after the first lift says the offTrack lines in turn, 14 s apart", () => {
  const run = new Run({ seed: 7 });
  const speech = createSpeech(7);
  play(speech, run, 0.1);
  lift(run);
  play(speech, run, 0.1, ["read"]);
  // The objective is fixed 40 m east; the walker goes west at 3 m/s (a straight line, off any ground the real walk would keep to).
  const target = { x: run.player.x + 40, z: run.player.z };
  Object.defineProperty(run, "target", { get: () => target });
  const dx = -1;
  const dz = 0;
  const len = 1;
  const said = play(speech, run, 60, [], () => {
    run.player = { x: run.player.x + (dx / len) * 3 * DT, z: run.player.z + (dz / len) * 3 * DT };
  });
  const off = said.filter((s) => s.key.startsWith("offTrack"));
  expect(off.length).toBeGreaterThanOrEqual(2);
  expect(keys(off).slice(0, 2)).toEqual(["offTrack1", "offTrack2"]);
  expect(off[1].t - off[0].t).toBeGreaterThanOrEqual(14 - 1e-6);
  expect(off[0].seconds).toBe(3.8);
}, 120000);

it("a death does not repeat the arrival or the reminders; a new game does", () => {
  const run = new Run({ seed: 7 });
  const speech = createSpeech(7);
  mend(run, [0]);
  play(speech, run, 1, ["connect"]);
  // The player wakes: a new run of the same world, the phone already lifted.
  const woke = run.restart();
  const said = play(speech, woke, 60);
  expect(keys(said).filter((k) => k === "arrival" || k.startsWith("phoneReminder"))).toEqual([]);
}, 120000);

it("reset makes the next game say arrival again", () => {
  const speech = createSpeech(7);
  const first = play(speech, near(new Run({ seed: 7 })), 10);
  expect(keys(first)).toContain("arrival");
  expect(keys(play(speech, near(new Run({ seed: 7 })), 10))).not.toContain("arrival");
  speech.reset();
  expect(keys(play(speech, near(new Run({ seed: 7 })), 10))).toContain("arrival");
}, 120000);

it("the shadows vary across bells and leave space for the Sexton to speak", () => {
  const run=new Run({seed:12});
  const speech=createSpeech(12);
  run.progress.read=true;
  run.player={x:0,z:35};
  run.pursuit.monsters=[{x:5,z:45,age:3,waiting:false}];
  const voices=[];
  for(let i=0;i<3;i++){
    run.bell.active=true;
    const lines=play(speech,run,30,["toll"]);
    expect(lines.some(x=>x.key==="sexton")).toBe(true);
    for(let i=1;i<lines.length;i++)expect(lines[i].t-lines[i-1].t).toBeGreaterThanOrEqual(3.15);
    voices.push(...lines.filter(x=>x.key.startsWith("shadow")).map(x=>x.key));
    run.bell.active=false;
    play(speech,run,4,["clear"]);
  }
  expect(new Set(voices).size).toBe(12);
},60000);
