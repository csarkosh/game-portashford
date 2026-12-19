import { expect, it } from "vitest";
import { Bell } from "../../../client/src/wood/bell.ts";
import { Hunt } from "../../../client/src/wood/hunt.ts";
import { markers } from "../../../client/src/wood/lines.ts";
import { onChurchGround } from "../../../client/src/wood/region.ts";
import { groan, ringLead, scriptCap, scriptFloor } from "../../../client/src/wood/director.ts";

const DT = 1 / 60;
const base = { dt: DT, repairs: 0, read: true, safe: false, partnerSafe: null };
// Ticks the bell for `seconds`; the events come back with the second they fell on.
function go(bell, seconds, input = {}) {
  const out = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) for (const e of bell.tick({ ...base, ...input })) out.push([e, (i + 1) * DT]);
  return out;
}
// An armed bell: one tick with the phone read.
const armed = (seed = 19) => { const b = new Bell(seed); b.tick(base); return b; };

it("a splice rings, groans and tolls", () => {
  const b = armed();
  expect(b.splice(1)).toEqual(["phone"]);
  expect(b.kind).toBe("script");
  const ev = go(b, 8);
  expect(ev.map((e) => e[0])).toEqual(["chain", "toll"]);
  expect(ev[0][1]).toBeCloseTo(ringLead, 1);
  expect(ev[1][1] - ev[0][1]).toBeCloseTo(groan, 1);
  expect(b.active).toBe(true);
  expect(b.remaining).toBeGreaterThan(scriptCap - 6);
});
it("a scripted hunt lasts at least 6 s and ends when safe", () => {
  const b = armed(); b.splice(1);
  const all = go(b, 20, { safe: true });
  const toll = all.find((e) => e[0] === "toll")[1], clear = all.find((e) => e[0] === "clear")[1];
  expect(clear - toll).toBeGreaterThanOrEqual(scriptFloor - 0.05);
  expect(clear - toll).toBeLessThan(scriptFloor + 0.1);
  expect(b.active).toBe(false); expect(b.kind).toBe("roam");
});
it("it ends at 60 s when never safe", () => {
  const b = armed(); b.splice(1);
  const all = go(b, 90);
  const toll = all.find((e) => e[0] === "toll")[1], clear = all.find((e) => e[0] === "clear")[1];
  expect(clear - toll).toBeGreaterThan(scriptCap - 0.1);
  expect(clear - toll).toBeLessThan(scriptCap + 0.1);
});
it("it waits for a partner in sight", () => {
  const b = armed(); b.splice(1);
  go(b, 4.8, { safe: true, partnerSafe: false });
  expect(b.active).toBe(true);
  expect(go(b, 20, { safe: true, partnerSafe: false }).map((e) => e[0])).not.toContain("clear");
  expect(b.active).toBe(true);
  expect(go(b, 0.1, { safe: true, partnerSafe: true }).map((e) => e[0])).toContain("clear");
  expect(b.active).toBe(false);
});
it("the countdown stands still while safe and no partner is out", () => {
  const b = armed(); const before = b.remaining;
  go(b, 10, { safe: true });
  expect(b.remaining).toBe(before);
  go(b, 10, { safe: true, partnerSafe: false });
  expect(b.remaining).toBeLessThan(before - 9.9);
  const c = armed(); const start = c.remaining;
  go(c, 10, { safe: false });
  expect(c.remaining).toBeLessThan(start - 9.9);
});
it("nothing happens before the phone is read", () => {
  const b = new Bell(19);
  expect(go(b, 300, { read: false })).toEqual([]);
  expect(b.active).toBe(false); expect(b.warned).toBe(false); expect(b.step).toBe(0);
});
it("an adopted beat with a higher step replaces the state", () => {
  const b = armed(); expect(b.step).toBe(0);
  expect(b.adopt({ step: 5, phase: "hunt", script: true, real: true, seconds: 30 })).toEqual(["toll"]);
  expect(b.step).toBe(5); expect(b.active).toBe(true); expect(b.kind).toBe("script"); expect(b.remaining).toBe(30); expect(b.cycle).toBe(1);
  expect(b.adopt({ step: 4, phase: "quiet", script: false, real: true, seconds: 40 })).toEqual([]);
  expect(b.active).toBe(true); expect(b.step).toBe(5);
  expect(b.adopt({ step: 6, phase: "quiet", script: false, real: true, seconds: 40 })).toEqual(["clear"]);
  expect(b.active).toBe(false); expect(b.kind).toBe("roam"); expect(b.remaining).toBe(40); expect(b.step).toBe(6);
});
it("record then new Bell gives the same next events", () => {
  for (const seed of [1, 7, 19]) {
    const a = armed(seed);
    go(a, 31.3);
    const b = new Bell(seed, { record: JSON.parse(JSON.stringify(a.record)) });
    b.paired = a.paired;
    expect(go(b, 120)).toEqual(go(a, 120));
    expect(b.record).toEqual(a.record);
  }
});
it("a Hunt and a bare Bell agree", () => {
  const h = new Hunt({ seed: 19, read: true, last: -1, lit: 0 });
  const bell = new Bell(19);
  const tickBoth = (input) => {
    h.tick(DT, { forward: 0, right: 0, yaw: 0, sprint: false, held: false, ...input });
    bell.tick({ dt: DT, repairs: h.count, read: true, safe: onChurchGround(h.player), partnerSafe: null });
    if (h.kind === "script" && bell.kind !== "script") bell.splice(h.count);
    h.crowd.length = 0; h.monsters.length = 0; h.exposure = 0; h.pulling = null; h.killer = null; h.cues.length = 0;
    expect([h.active, h.kind, h.remaining, h.step]).toEqual([bell.active, bell.kind, bell.remaining, bell.step]);
  };
  for (let i = 0; i < 120; i++) tickBoth({});
  h.stages[0] = h.end(0) - 1; h.player = { ...markers[0].desk };
  for (let i = 0; i < 50; i++) tickBoth({ held: true });
  expect(h.complete(0)).toBe(true); expect(h.kind).toBe("script");
  let tolled = false;
  for (let i = 0; i < 90 / DT; i++) { tickBoth({}); tolled ||= h.active; }
  expect(tolled).toBe(true); expect(h.kind).toBe("roam");
}, 120000);

const OLD = {
  1: [["chain", 5580], ["toll", 5739], ["chain", 6451], ["clear", 6610], ["chain", 10812], ["toll", 10971], ["chain", 11779], ["clear", 11938], ["chain", 13034], ["chain", 16314], ["toll", 16473], ["chain", 16904], ["clear", 17063], ["chain", 19402], ["toll", 19561], ["chain", 20300], ["clear", 20459], ["chain", 25831], ["chain", 28581], ["toll", 28740], ["chain", 29244], ["clear", 29403], ["chain", 33228], ["toll", 33387], ["chain", 33986], ["clear", 34145], ["chain", 35467], ["toll", 35626]],
  7: [["chain", 4283], ["toll", 4442], ["chain", 5334], ["clear", 5493], ["chain", 7285], ["toll", 7444], ["chain", 7967], ["clear", 8126], ["chain", 13129], ["toll", 13288], ["chain", 14105], ["clear", 14264], ["chain", 17173], ["toll", 17332], ["chain", 17746], ["clear", 17905], ["chain", 20007], ["toll", 20166], ["chain", 20555], ["clear", 20714], ["chain", 25285], ["toll", 25444], ["chain", 25958], ["clear", 26117], ["chain", 32302], ["toll", 32461], ["chain", 33312], ["clear", 33471], ["chain", 35146], ["toll", 35305], ["chain", 35664], ["clear", 35823]],
  19: [["chain", 3866], ["toll", 4025], ["chain", 4886], ["clear", 5045], ["chain", 6421], ["toll", 6580], ["chain", 7487], ["clear", 7646], ["chain", 10755], ["toll", 10914], ["chain", 11353], ["clear", 11512], ["chain", 17382], ["toll", 17541], ["chain", 18075], ["clear", 18234], ["chain", 21655], ["toll", 21814], ["chain", 22036], ["clear", 22195], ["chain", 28342], ["toll", 28501], ["chain", 29387], ["clear", 29546], ["chain", 33573], ["toll", 33732], ["chain", 34128], ["clear", 34287]],
};
it("the bell draws nothing it did not draw before", () => {
  // Captured from the Hunt as it stood before the bell moved out: a read phone, no repairs, a player outside the wall, 600 s at 1/60 s.
  for (const seed of [1, 7, 19]) {
    const b = new Bell(seed), seq = [];
    for (let i = 0; i < 36000; i++) for (const e of b.tick({ dt: DT, repairs: 0, read: true, safe: false, partnerSafe: null })) seq.push([e, i]);
    expect(seq).toEqual(OLD[seed]);
  }
});
