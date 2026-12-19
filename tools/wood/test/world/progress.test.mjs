import { expect, it } from "vitest";
import { makeWorld } from "../../../../client/src/wood/world/place.ts";
import {
  actionAt,
  actionsFor,
  apply,
  doorsOf,
  end,
  goalOf,
  mended,
  newProgress,
} from "../../../../client/src/wood/world/progress.ts";
import * as WORDS from "../../../../client/src/wood/world/words.ts";

const seedList = (n) => {
  const out = [];
  for (let s = 0; s < n; s++) out.push(s);
  out.push(4294967295);
  return out;
};
const worlds = new Map();
const worldOf = (seed) => {
  if (!worlds.has(seed)) worlds.set(seed, makeWorld(seed));
  return worlds.get(seed);
};
const lifted = (w) => apply(w, newProgress(), actionsFor(w, newProgress())[0]).progress;
const find = (w, pr, area, kind, part) =>
  actionsFor(w, pr).find(
    (a) => a.area === area && a.kind === kind && (part === undefined || a.part === part),
  );
// The action in an area that moves it on, if there is one.
const advance = (w, pr, area) => {
  for (const a of actionsFor(w, pr)) {
    if (a.area !== area || a.kind === "tool" || a.kind === "gate") continue;
    const c = apply(w, pr, a);
    if (c.cue !== "none" && c.cue !== "wrong") return { a, c };
  }
  return null;
};
// Mend one area from where it stands: read, work, splice. Returns every step taken.
const mend = (w, pr, area) => {
  const taken = [];
  for (let n = 0; n < 30 && ((mended(w, pr) >> area) & 1) === 0; n++) {
    const s = advance(w, pr, area);
    if (!s) throw new Error("no way on in area " + area);
    taken.push(s);
    pr = s.c.progress;
  }
  return { pr, taken };
};

it("the first action is lifting the dead phone", () => {
  for (const seed of seedList(20)) {
    const w = worldOf(seed);
    const acts = actionsFor(w, newProgress());
    const phone = acts.filter((a) => a.kind === "phone");
    expect(phone.length).toBe(1);
    const c = apply(w, newProgress(), phone[0]);
    expect(c.cue).toBe("read");
    expect(c.progress.read).toBe(true);
    expect(goalOf(w, c.progress)).toBe("Mend the line · 0 / 3");
  }
}, 120000);

it("work before the record is refused", () => {
  for (const seed of seedList(50)) {
    const w = worldOf(seed);
    const pr = lifted(w);
    for (const area of w.areas) {
      expect(find(w, pr, area.index, "work")).toBeUndefined();
      expect(find(w, pr, area.index, "splice")).toBeUndefined();
      // a work action made up for the occasion changes nothing
      const read = apply(w, pr, find(w, pr, area.index, "record")).progress;
      const work = actionsFor(w, read).filter((a) => a.area === area.index && a.kind === "work");
      expect(work.length).toBeGreaterThan(0);
      for (const a of work) {
        const c = apply(w, pr, a);
        expect(c.cue).toBe("none");
        expect(c.progress).toEqual(pr);
      }
    }
  }
}, 120000);

it("a tool can be taken before the record", () => {
  for (const seed of seedList(50)) {
    const w = worldOf(seed);
    const pr = lifted(w);
    for (const area of w.areas) {
      const t = find(w, pr, area.index, "tool");
      if (area.tool < 0) {
        expect(t).toBeUndefined();
        continue;
      }
      expect(t.part).toBe(area.tool);
      const c = apply(w, pr, t);
      expect(c.cue).toBe("tool");
      expect(c.progress.tools).toBe(1 << area.tool);
      expect(c.progress.records).toBe(0);
      expect(find(w, c.progress, area.index, "tool")).toBeUndefined();
    }
  }
}, 120000);

it("a locked gate needs its own tool", () => {
  for (const seed of seedList(50)) {
    const w = worldOf(seed);
    const b = w.barred;
    let pr = lifted(w);
    expect(find(w, pr, b, "gate")).toBeUndefined();
    const g0 = { area: b, kind: "gate", part: 0, at: { x: 0, z: 0 }, label: "" };
    // tools is a bit mask, bit k for tool k: tool 1 (mask 2) does not open lock 0
    pr = { ...pr, tools: 2 };
    expect(find(w, pr, b, "gate", 0)).toBeUndefined();
    expect(find(w, pr, b, "gate", 1)).toBeDefined();
    const none = apply(w, pr, g0);
    expect(none.cue).toBe("none");
    expect(none.progress).toEqual(pr);
    // tool 0 (mask 1) opens lock 0, whose bit in `gates` is then 1
    pr = { ...pr, tools: 1 };
    const open = apply(w, pr, find(w, pr, b, "gate", 0));
    expect(open.cue).toBe("gate");
    expect(open.progress.gates).toBe(1);
    expect(doorsOf(w, open.progress).gates).toBe(1);
    expect(find(w, open.progress, b, "gate", 0)).toBeUndefined();
    // only the barred area has gates (mask 3: both tools held)
    for (const a of w.areas) if (a.index !== b) expect(find(w, { ...pr, tools: 3 }, a.index, "gate")).toBeUndefined();
  }
}, 120000);

it("a wrong pick changes nothing", () => {
  let wrong = 0;
  for (const seed of seedList(50)) {
    const w = worldOf(seed);
    let pr = lifted(w);
    for (const area of w.areas) {
      pr = apply(w, pr, find(w, pr, area.index, "record")).progress;
      const work = actionsFor(w, pr).filter((a) => a.area === area.index && a.kind === "work");
      const bad = work.filter((a) => apply(w, pr, a).cue === "wrong");
      const good = work.filter((a) => apply(w, pr, a).cue === "work");
      expect(good.length, `seed ${seed} area ${area.index}`).toBe(1);
      expect(bad.length).toBe(work.length - 1);
      for (const a of bad) {
        const c = apply(w, pr, a);
        expect(c.progress).toEqual(pr);
        expect(c.words.length).toBeGreaterThan(0);
        wrong++;
      }
    }
  }
  expect(wrong).toBeGreaterThan(100);
}, 120000);

it("the record names the fault and the work follows the puzzle", () => {
  for (const seed of seedList(50)) {
    const w = worldOf(seed);
    let pr = lifted(w);
    for (const area of w.areas) {
      const p = area.puzzle;
      const rec = apply(w, pr, find(w, pr, area.index, "record"));
      expect(rec.cue).toBe("read");
      const nth = ["first", "second", "third", "fourth"];
      const n = p.kind === "trace" ? p.line : p.fault;
      expect(rec.words).toContain(nth[n]);
      pr = rec.progress;
      const { taken } = mend(w, pr, area.index);
      const kinds = taken.map((t) => t.a.kind);
      expect(kinds.length).toBe(end(w, area.index));
      expect(kinds.slice(0, -1).every((k) => k === "work")).toBe(true);
      if (p.kind === "sluices") expect(taken[0].a.part).toBe(p.fault);
      if (p.kind === "winch") {
        expect(taken[0].a.part).toBe(p.fault);
        expect(taken.filter((t) => t.a.kind === "work").length).toBe(1 + p.turns);
      }
      if (p.kind === "trace") expect(taken[0].a.part).toBe(p.line);
    }
  }
}, 120000);

it("the splice is the last step and answers connect", () => {
  for (const seed of seedList(50)) {
    const w = worldOf(seed);
    let pr = lifted(w);
    for (const area of w.areas) {
      const i = area.index;
      pr = apply(w, pr, find(w, pr, i, "record")).progress;
      for (let n = 0; n < end(w, i) - 1; n++) {
        expect(find(w, pr, i, "splice"), `seed ${seed} before work ${n}`).toBeUndefined();
        const s = advance(w, pr, i);
        expect(s.c.cue).toBe("work");
        pr = s.c.progress;
      }
      const sp = find(w, pr, i, "splice");
      expect(sp).toBeDefined();
      expect(find(w, pr, i, "work")).toBeUndefined();
      const c = apply(w, pr, sp);
      expect(c.cue).toBe("connect");
      expect(c.progress.last).toBe(i);
      expect(c.progress.stages[i]).toBe(end(w, i));
      expect((mended(w, c.progress) >> i) & 1).toBe(1);
      expect((doorsOf(w, c.progress).done >> i) & 1).toBe(1);
      // nothing is left to do in a mended area, bar a tool still lying there
      for (const a of actionsFor(w, c.progress))
        if (a.area === i) expect(a.kind).toBe("tool");
      pr = c.progress;
    }
    expect(mended(w, pr)).toBe(7);
    expect(goalOf(w, pr)).toBe("Answer the phone");
  }
}, 120000);

it("the phone tells how many spans are dead, then answers", () => {
  const w = worldOf(7);
  let pr = lifted(w);
  const phone = (p) => actionsFor(w, p).find((a) => a.kind === "phone");
  let spans = 3;
  for (const area of w.areas) {
    const c = apply(w, pr, phone(pr));
    expect(c.cue).toBe("none");
    expect(c.progress).toEqual(pr);
    expect(c.words.toLowerCase()).toContain(["no", "one", "two", "three"][spans].toLowerCase());
    pr = mend(w, pr, area.index).pr;
    spans--;
  }
  const c = apply(w, pr, phone(pr));
  expect(c.cue).toBe("answer");
}, 120000);

it("apply never changes its argument", () => {
  for (const seed of seedList(20)) {
    const w = worldOf(seed);
    let pr = lifted(w);
    for (let n = 0; n < 40; n++) {
      for (const a of actionsFor(w, pr)) {
        const before = structuredClone(pr);
        const frozen = structuredClone(a);
        apply(w, pr, a);
        expect(pr).toEqual(before);
        expect(a).toEqual(frozen);
      }
      const s = advance(w, pr, n % 3) ?? advance(w, pr, (n + 1) % 3) ?? advance(w, pr, (n + 2) % 3);
      if (!s) break;
      pr = s.c.progress;
    }
  }
}, 120000);

it("an action that is not listed never advances", () => {
  for (const seed of seedList(30)) {
    const w = worldOf(seed);
    const pr0 = newProgress();
    const pr1 = lifted(w);
    // stale: listed once, not now
    const lift = actionsFor(w, pr0)[0];
    const again = apply(w, pr1, lift);
    expect(again.cue).toBe("none");
    expect(again.progress).toEqual(pr1);
    // made up
    const made = [
      { area: 0, kind: "splice", part: 0 },
      { area: 1, kind: "work", part: 9 },
      { area: 2, kind: "gate", part: 0 },
      { area: 1, kind: "tool", part: 1 },
      { area: 3, kind: "phone", part: 2 },
      { area: 0, kind: "record", part: 5 },
    ].map((a) => ({ ...a, at: { x: 0, z: 0 }, label: "" }));
    for (const a of made) {
      if (actionsFor(w, pr1).some((l) => l.area === a.area && l.kind === a.kind && l.part === a.part)) continue;
      const c = apply(w, pr1, a);
      expect(c.cue).toBe("none");
      expect(c.progress).toEqual(pr1);
    }
    // a mended area's old steps are stale too
    let pr = pr1;
    const first = advance(w, pr, 0);
    pr = mend(w, pr, 0).pr;
    const c = apply(w, pr, first.a);
    expect(c.cue).toBe("none");
    expect(c.progress).toEqual(pr);
  }
}, 120000);

it("a player can only do what is in reach", () => {
  let nearer = 0;
  for (const seed of seedList(50)) {
    const w = worldOf(seed);
    let pr = lifted(w);
    for (let n = 0; n < 12; n++) {
      const acts = actionsFor(w, pr);
      for (const a of acts) {
        const got = actionAt(w, pr, a.at);
        expect(got && got.area === a.area && got.kind === a.kind && got.part === a.part).toBe(true);
        let nulls = 0;
        for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
          const far = { x: a.at.x + dx * 1.6, z: a.at.z + dz * 1.6 };
          const other = actionAt(w, pr, far);
          if (other === null) nulls++;
          else expect(other.kind === a.kind && other.part === a.part && other.area === a.area).toBe(false);
        }
        expect(nulls).toBeGreaterThan(0);
        for (const b of acts) {
          if (b === a) continue;
          const dx = b.at.x - a.at.x, dz = b.at.z - a.at.z;
          const d = Math.sqrt(dx * dx + dz * dz);
          if (d > 2.4) continue;
          const p = { x: a.at.x + dx * 0.4, z: a.at.z + dz * 0.4 };
          const got2 = actionAt(w, pr, p);
          expect(got2.area === a.area && got2.kind === a.kind && got2.part === a.part).toBe(true);
          nearer++;
        }
      }
      const s = advance(w, pr, n % 3) ?? advance(w, pr, (n + 1) % 3) ?? advance(w, pr, (n + 2) % 3);
      if (!s) break;
      pr = s.c.progress;
    }
  }
  expect(nearer).toBeGreaterThan(0);
}, 120000);

it("a stage that is not a whole number from 0 to end lists nothing", () => {
  for (const seed of seedList(20)) {
    const w = worldOf(seed);
    const base = apply(w, lifted(w), find(w, lifted(w), 0, "record")).progress;
    for (const bad of [NaN, -1, 0.5, Infinity, end(w, 0) + 1]) {
      const pr = { ...base, stages: [bad, 0, 0] };
      const left = actionsFor(w, pr).filter((a) => a.area === 0 && a.kind !== "tool");
      expect(left.length, `seed ${seed} stage ${bad}`).toBe(0);
      for (const kind of ["work", "splice"]) {
        const c = apply(w, pr, { area: 0, kind, part: 0, at: { x: 0, z: 0 }, label: "" });
        expect(c.cue).toBe("none");
        expect(c.progress).toEqual(pr);
      }
    }
    // a good stage still lists its work
    expect(actionsFor(w, base).some((a) => a.area === 0 && a.kind === "work")).toBe(true);
  }
}, 120000);

it("no word mentions power", () => {
  const strings = [];
  for (const v of Object.values(WORDS)) {
    if (typeof v === "string") strings.push(v);
    else if (typeof v === "function")
      for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) strings.push(v(a, b));
  }
  expect(strings.length).toBeGreaterThan(30);
  for (const s of strings) {
    expect(typeof s).toBe("string");
    const low = s.toLowerCase();
    for (const bad of ["power", "generator", "fuse", "switch", "circuit"])
      expect(low, s).not.toContain(bad);
  }
  for (const seed of seedList(20)) {
    const w = worldOf(seed);
    let pr = lifted(w);
    for (const a of actionsFor(w, pr)) {
      const low = (a.label + " " + apply(w, pr, a).words).toLowerCase();
      for (const bad of ["power", "generator", "fuse", "switch", "circuit"])
        expect(low).not.toContain(bad);
    }
  }
}, 120000);
