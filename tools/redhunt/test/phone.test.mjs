import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { Run } from "../../../client/src/wood/world/run.ts";
import { actionAt, actionsFor, end, newProgress } from "../../../client/src/wood/world/progress.ts";
import { churchFrame } from "../../../client/src/game/redhunt/churchFrame.ts";
import {
  PHONE_LENS, SITE_PLAQUES, callsBoard, emergencyPlate, handsetGeometry, ALL_LIT, lampsLit, litMask, phoneGeometry, phoneLamps, phoneSigns, plaqueFor, powerBadge,
} from "../../../client/src/game/redhunt/phone.ts";

const SEEDS = [1, 7, 13, 17, 29, 48];
const T = 120000;
const worlds = new Map();
const worldOf = (seed) => {
  if (!worlds.has(seed)) worlds.set(seed, makeWorld(seed));
  return worlds.get(seed);
};
const dot = (a, b) => a.x * b.x + a.z * b.z;
const rel = (world, p) => ({ x: p.x - world.tower.x, z: p.z - world.tower.z });
/** Vertices of a geometry as church-frame points (x right, y up, z forward). */
function inFrame(world, g) {
  const f = churchFrame(world);
  const out = [];
  for (let i = 0; i < g.positions.length; i += 3) {
    const d = { x: g.positions[i] - f.origin.x, z: g.positions[i + 2] - f.origin.z };
    out.push([dot(d, f.right), g.positions[i + 1], dot(d, f.forward)]);
  }
  return out;
}
const everything = (w, tier = "high") => [phoneGeometry(w, tier), handsetGeometry(w, tier), ...phoneLamps(w).map((l) => l.geometry), ...phoneSigns(w).map((s) => s.geometry)];
const verts = (gs) => gs.reduce((n, g) => n + g.positions.length / 3, 0);

describe("the phone's place", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": the plate faces forward, the action spot is in front of it and the switchboard is on the right", () => {
      const w = worldOf(seed);
      const f = churchFrame(w);
      const plate = phoneSigns(w).find((s) => s.id === "plate");
      expect(dot(plate.normal, f.forward)).toBeGreaterThan(0.99);
      expect(dot(plate.normal, plate.normal)).toBeCloseTo(1, 6);
      // The phone's action spot: where the rules take the phone (accepted by the rules' own reach), in front of the post.
      const run = new Run({ seed });
      const spot = actionsFor(run.world, run.progress).find((a) => a.kind === "phone").at;
      expect(actionAt(w, newProgress(), spot)?.kind).toBe("phone");
      const along = dot(rel(w, spot), f.forward);
      expect(along).toBeGreaterThan(0.9);
      expect(along).toBeLessThan(2.05);
      // ... and the rules' reach is what lets a player there do it: a step beyond reach of the spot (and 0.6 m beyond the post) does nothing.
      const far = { x: spot.x + f.forward.x * 3, z: spot.z + f.forward.z * 3 };
      expect(actionAt(w, newProgress(), far)).toBeNull();
      // The switchboard's centre (the board's box) is on the right of the post.
      const board = phoneSigns(w).find((s) => s.id === "calls");
      const c = rel(w, board.centre);
      expect(dot(c, f.right) / Math.hypot(c.x, c.z)).toBeGreaterThan(0.5);
    }, T);
  }
});

describe("the phone's geometry", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": stands within the live bounds, in the church frame", () => {
      const w = worldOf(seed);
      const pts = inFrame(w, phoneGeometry(w, "high"));
      const ys = pts.map((p) => p[1]);
      // The post runs from y -0.28 (centre 1.02, height 2.60) to the cage's top plate (2.76).
      expect(Math.min(...ys)).toBeGreaterThan(-0.33);
      expect(Math.min(...ys)).toBeLessThan(-0.23);
      expect(Math.max(...ys)).toBeGreaterThan(2.75);
      expect(Math.max(...ys)).toBeLessThan(2.85);
      for (const p of pts) {
        const nearPost = Math.hypot(p[0], p[2]) <= 0.9;
        const board = p[0] > 0 && p[0] <= 1.4 && Math.abs(p[2]) <= 0.9;
        expect(nearPost || board, "point " + p.join(",")).toBe(true);
      }
      expect(Math.max(...pts.map((p) => p[0]))).toBeGreaterThan(1.3);
    }, T);
  }

  it("is under 6,000 vertices on either tier, all its meshes together", () => {
    const w = worldOf(7);
    for (const tier of ["high", "low"]) expect(verts(everything(w, tier))).toBeLessThan(6000);
  });

  it("puts the handset in front of the box, at rest, in a mesh of its own", () => {
    const w = worldOf(7);
    const pts = inFrame(w, handsetGeometry(w, "high"));
    expect(Math.max(...pts.map((p) => p[2]))).toBeGreaterThan(0.4);
    expect(Math.min(...pts.map((p) => p[1]))).toBeGreaterThan(0.6);
    expect(Math.max(...pts.map((p) => p[1]))).toBeLessThan(1.8);
  });

  it("keeps the lamp's place for the next piece", () => {
    expect(PHONE_LENS).toEqual({ y: 2.49, r: 0.216, h: 0.46 });
  });
});

describe("the signs", () => {
  it("paints EMERGENCY as the live plate is", () => {
    expect(emergencyPlate("Emergency")).toEqual({
      w: 512, h: 112, ground: "#302d26", rule: { colour: "#f9d4a0", width: 3, inset: 7 },
      lines: [{ text: "EMERGENCY", font: "bold 53px Georgia", colour: "#f9d4a0", x: 256, y: 75, max: undefined }], specks: 0,
    });
  });

  it("paints the calls board and the LINE badge as the live ones are", () => {
    const board = callsBoard({ title: "Sunday calls", sub: "✓   ✓   ✓   ✓   ___" });
    expect(board).toMatchObject({ w: 512, h: 232, ground: "#182320", rule: { colour: "#dfcda6", width: 4, inset: 9 }, specks: 3800 });
    expect(board.lines).toEqual([
      { text: "SUNDAY CALLS", font: "bold 62px Georgia", colour: "#dfcda6", x: 256, y: 87, max: 451 },
      { text: "✓   ✓   ✓   ✓   ___", font: "italic 43px Georgia", colour: "#dfcda6", x: 256, y: 168, max: 462 },
    ]);
    expect(powerBadge()).toEqual({ w: 128, h: 40, ground: "#282420", rule: null, lines: [{ text: "LINE", font: "bold 26px sans-serif", colour: "#e3d3ad", x: 64, y: 29, max: undefined }], specks: 0 });
  });

  it("names the three plaques by the world's sites, in the world's order, in English lettering", () => {
    expect(SITE_PLAQUES).toEqual({ mill: "MILL", well: "WELL", lodge: "LODGE" });
    for (const seed of SEEDS) {
      const w = worldOf(seed);
      const plaques = phoneSigns(w).filter((s) => s.id.startsWith("site"));
      expect(plaques).toHaveLength(3);
      plaques.forEach((s, i) => expect(s.layout.lines[0].text).toBe(plaqueFor(w, i)));
      expect(plaques.map((s) => s.layout.lines[0].text)).toEqual(w.areas.map((a) => SITE_PLAQUES[a.theme]));
    }
  });
});

describe("the switchboard's lamps", () => {
  const w = worldOf(7);
  const repaired = (sites) => {
    const pr = newProgress();
    for (const i of sites) pr.stages[i] = end(w, i);
    return pr;
  };
  it("are dark with no repairs, one lamp for one site, and all three when all are repaired", () => {
    expect(lampsLit(w, repaired([]))).toEqual([false, false, false]);
    for (const i of [0, 1, 2]) expect(lampsLit(w, repaired([i]))).toEqual([0, 1, 2].map((k) => k === i));
    expect(lampsLit(w, repaired([0, 1, 2]))).toEqual([true, true, true]);
    // The array is built from the allocation-free mask, the one owner of the rule.
    expect(litMask(w, repaired([]))).toBe(0);
    for (const i of [0, 1, 2]) expect(litMask(w, repaired([i]))).toBe(1 << i);
    expect(litMask(w, repaired([0, 1, 2]))).toBe(ALL_LIT);
  });
  it("count a site only when its span is mended, not when its work has begun", () => {
    const pr = newProgress();
    pr.stages[1] = end(w, 1) - 1;
    expect(lampsLit(w, pr)).toEqual([false, false, false]);
  });
});
