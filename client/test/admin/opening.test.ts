import { describe, it, expect } from "vitest";
import { blackOf, deviceRow, lineName, OPENING_WHY, openingLines, whyOf } from "../../src/admin/opening.js";
import { funnelSentence, reachOf } from "../../src/admin/views.js";
import { SAMPLE } from "../../src/admin/sample.js";
import type { Row } from "../../src/admin/source.js";

const line = (o: Row): Row => ({ who: "players", device: "phone", low: "true", carded: 10, cut: 8, failed: 1, hidden: 1, lost: 0, drives: 8, black_s_median: 5.2, black_s_p90: 9.9, ...o });

describe("lineName", () => {
  it("names a device and its tier, a device over every tier, and the whole", () => {
    expect(lineName(line({}))).toBe("Phone, low tier");
    expect(lineName(line({ device: "desktop", low: "false" }))).toBe("Desktop, other tiers");
    expect(lineName(line({ low: "all" }))).toBe("Phone");
    expect(lineName(line({ device: "all", low: "all" }))).toBe("All sessions");
  });
  it("names your own lines \"Your sessions\"", () => {
    expect(lineName(line({ who: "you", device: "all", low: "all" }))).toBe("Your sessions");
    expect(lineName(line({ who: "you" }))).toBe("Your sessions: Phone, low tier");
  });
});

describe("deviceRow", () => {
  it("takes a device's own row over every tier where there is one", () => {
    const rows = [line({ low: "true", drives: 9 }), line({ low: "all", drives: 12, black_s_median: 4 })];
    expect(blackOf(deviceRow(rows, "phone"))).toBe(4);
  });
  it("reads the players' rows alone: your own never speak for a device", () => {
    const rows = [line({ who: "you", low: "all", drives: 40, black_s_median: 9 }), line({ low: "true", drives: 3, black_s_median: 7 })];
    expect(blackOf(deviceRow(rows, "phone"))).toBe(7);
    expect(deviceRow([line({ who: "you", low: "all" })], "phone")).toBeNull();
  });
  it("else the tier with the most cuts, and null for a device with none", () => {
    const rows = [line({ low: "true", drives: 3, black_s_median: 7 }), line({ low: "false", drives: 9, black_s_median: 3 })];
    expect(blackOf(deviceRow(rows, "phone"))).toBe(3);
    expect(deviceRow(rows, "desktop")).toBeNull();
    expect(blackOf(null)).toBeNull();
  });
  it("reads a median that arrives as a string, and a missing one as null", () => {
    expect(blackOf(line({ black_s_median: "6.4" }))).toBe(6.4);
    expect(blackOf(line({ black_s_median: null }))).toBeNull();
  });
});

describe("openingLines", () => {
  it("orders all, then phone before desktop, the low tier first, and counts as numbers", () => {
    const lines = openingLines([line({ device: "desktop", low: "false" }), line({ device: "all", low: "all", carded: "30" }), line({ low: "false" }), line({ low: "true" })]);
    expect(lines.map((l) => l.name)).toEqual(["All sessions", "Phone, low tier", "Phone, other tiers", "Desktop, other tiers"]);
    expect(lines[0]!.carded).toBe(30);
  });
  it("reads each stage's median and 90th percentile, null where no row had the stage", () => {
    const [l] = openingLines([line({ engine_ready_s_median: "1.2", engine_ready_s_p90: 3.4, images_kept_s_median: -2.1 })]);
    const stage = (key: string) => l!.stages.find((s) => s.key === key)!;
    expect(stage("engine_ready")).toMatchObject({ median: 1.2, p90: 3.4 });
    expect(stage("images_kept").median).toBe(-2.1);
    expect(stage("stands")).toMatchObject({ median: null, p90: null });
  });
  it("puts the players' lines before your own", () => {
    const lines = openingLines([line({ who: "you", device: "all", low: "all" }), line({ device: "desktop", low: "false" }), line({ device: "all", low: "all" })]);
    expect(lines.map((l) => l.name)).toEqual(["All sessions", "Desktop, other tiers", "Your sessions"]);
  });
  it("reads the hidden drives and the click's wait", () => {
    const [l] = openingLines([line({ hidden_drives: "2", hid_s_median: 41.5, cut_s_median: 0, cut_s_p90: "1.2" })]);
    expect(l).toMatchObject({ hiddenDrives: 2, hidMedian: 41.5, cutMedian: 0, cutP90: 1.2 });
    expect(openingLines([line({})])[0]).toMatchObject({ hiddenDrives: 0, hidMedian: null, cutMedian: null });
  });
  it("counts how the kept town was found", () => {
    const [l] = openingLines([line({ bound: 2, kept_hit: 5, kept_built: 1, kept_miss: "0" })]);
    expect(l).toMatchObject({ bound: 2, kept: { hit: 5, built: 1, miss: 0 } });
  });
});

describe("where the time went", () => {
  const at = (key: string): number => OPENING_WHY.findIndex((w) => w.key === key);
  it("writes a pair of seconds, a pair of counts, one median, a share and a word, each from the query's own column", () => {
    const why = whyOf(
      line({ black_town_s_median: "0.35", black_town_s_p90: 1.2, compile_s_median: 4.2, compile_s_p90: 6.5, compiles_median: 59, compiles_p90: "64.4", device_kept_share: 0, first_block_max_s_median: 1.97, first_stall_share: "0.62", last: "engineReady", models_left_share: 0.25 }),
    );
    expect(why[at("black_town")]).toBe("0.35 s / 1.20 s");
    expect(why[at("compile_s")]).toBe("4.20 s / 6.50 s");
    expect(why[at("compiles")]).toBe("59 / 64");
    expect(why[at("device_kept_share")]).toBe("0%");
    expect(why[at("first_block_max_s_median")]).toBe("1.97 s");
    expect(why[at("first_stall_share")]).toBe("62%");
    expect(why[at("last")]).toBe("engineReady");
    expect(why[at("models_left_share")]).toBe("25%");
  });
  it("writes a dash for what a line's drives did not say, a pair with one half too", () => {
    const why = whyOf(line({ black_engine_s_median: 1.74, black_engine_s_p90: null }));
    expect(why[at("black_engine")]).toBe("1.74 s / –");
    for (const key of ["black_town", "compiles", "device_kept_share", "last", "compile_last", "handed_block_max_s_median", "handed_stall_share"]) expect(why[at(key)], key).toBe("–");
    expect(why).toHaveLength(OPENING_WHY.length);
    expect(openingLines([line({})])[0]!.why.every((w) => w === "–")).toBe(true);
  });
  it("names every column the query gives for it, once each", () => {
    expect(new Set(OPENING_WHY.map((w) => w.key)).size).toBe(OPENING_WHY.length);
    expect(OPENING_WHY.map((w) => w.key)).toEqual(
      expect.arrayContaining(["black_town", "black_engine", "black_settle", "black_rest", "black_block", "compiles", "compile_s", "wait_pipelines", "device_kept_share", "last", "compile_last", "first_block_s_median", "first_block_max_s_median", "first_stall_share", "handed_block_max_s_median", "handed_stall_share", "models_left_share"]),
    );
  });
});

describe("the sample", () => {
  it("is shaped as the views read it", () => {
    expect(funnelSentence(SAMPLE.funnel[0]!)).toContain("58 drive");
    expect(reachOf(SAMPLE.players[0]!)).toBe("drove");
    expect(reachOf(SAMPLE.players[1]!)).toBe("played");
    expect(openingLines(SAMPLE.transition).length).toBe(SAMPLE.transition.length);
    expect(blackOf(deviceRow(SAMPLE.transition, "phone"))).toBe(6.1);
    expect(whyOf(deviceRow(SAMPLE.transition, "phone")!)[OPENING_WHY.findIndex((w) => w.key === "handed_stall_share")]).toBe("40%");
  });
});
