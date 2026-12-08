/**
 * What a village can say, held to the owner's rules: nothing taboo (no liquor, beer, wine, spirits, tobacco, lottery, pull tabs or other gambling, firearms or hunting, cannabis) in a name, a board, a shelf or a window of any building,
 * with one exception made by the owner's word: the one building that is a bar says BAR (its trade is the town's tavern and its room the town's bar). No hall of any kind. The boards are geometry, lettered from the sign font, and no atlas sign
 * is placed.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";
import { textRuns } from "../../src/game/town/signFont.js";
import {
  ATLAS_ASKS, BOARD_BAR, BOARD_CAFE, BOARD_STORE, TRADE_BAR, TRADE_CAFE, TRADE_STORE, boardWords, buildingInto, recordOf, villageRecords,
} from "../../src/game/town/villageBuildings.js";
import { KIND_BAR, KIND_CAFE, KIND_HOUSE, KIND_STORE } from "../../src/sim/villages/record.js";
import { VILLAGE_SUFFIXES, VILLAGE_WORDS } from "../../src/sim/villages/names.js";
import { drawnVillages } from "./drawn.js";
import { census, KS, SEEDS } from "./census.js";

/** The taboo (the gas stations' own, `test/roadside/stationWords.test.ts`, with hunting added): a word that nothing a village draws may carry, but for the bar's own words. */
const TABOO = /beer|\bale\b|lager|wine|liquor|spirits|whisk|vodka|\brum\b|tobacco|cigar|smok|vape|nicotine|lotter|gambl|casino|poker|bet\b|pull.?tab|firearm|\bguns?\b|ammo|rifle|pistol|cannabis|marijuana|\bweed\b|\bpot\b|hemp|420|hunt|\bhall\b|tavern|\bbar\b|\bpub\b|saloon/i;

const BAR_WORDS = /\bbar\b|tavern/gi;

describe("the boards", () => {
  it("say GENERAL STORE, CAFE and BAR, one each, and nothing else: no hall of any kind", () => {
    expect(boardWords(KIND_STORE)).toBe("GENERAL STORE");
    expect(boardWords(KIND_CAFE)).toBe("CAFE");
    expect(boardWords(KIND_BAR)).toBe("BAR");
    expect(boardWords(KIND_HOUSE)).toBeNull();
    expect([BOARD_STORE, BOARD_CAFE, BOARD_BAR]).toEqual(["GENERAL STORE", "CAFE", "BAR"]);
    for (const w of [BOARD_STORE, BOARD_CAFE, BOARD_BAR]) expect(w).not.toMatch(/hall|fire|community|lodge/i);
    for (const { v } of drawnVillages()) expect(v.kinds).toEqual([v.kinds[0], 1, 1, 1]);
  });

  it("are lettered in geometry: a slab and one quad for each run of lit pixels of the words, and no atlas sign is placed", () => {
    MeshBuilder.trace = true;
    try {
      for (const { seed, v } of drawnVillages()) {
        for (let i = 0; i < v.buildingCount; i++) {
          const r = recordOf(v, i);
          const words = boardWords(r.kind);
          const m = new MeshBuilder();
          const sign = new MeshBuilder();
          buildingInto(m, seed, v, i, "full", { sign });
          const a = m.take();
          const board = (MeshBuilder.traced.get(a) ?? []).filter(([, t]) => t.includes("boardInto")).length;
          // The slab is six faces, each letter run one quad.
          expect(board, `${v.name} #${i}`).toBe(words === null ? 0 : 6 + textRuns(words).length);
          expect(sign.vertices).toBe(0);
        }
      }
    } finally {
      MeshBuilder.trace = false;
    }
  });
});

describe("what a village's rooms and windows hold", () => {
  it("is the hardware store's, the cafe's and the bar's (the town's tavern trade), and no unit or building carries a sign", () => {
    for (const { seed, v } of drawnVillages()) {
      for (let i = 0; i < v.buildingCount; i++) {
        const r = recordOf(v, i);
        const rec = villageRecords(seed, v, i);
        for (const u of rec.use.units) {
          expect(u.signs).toEqual([]);
          const want = r.kind === KIND_STORE ? TRADE_STORE : r.kind === KIND_CAFE ? TRADE_CAFE : r.kind === KIND_BAR ? TRADE_BAR : null;
          if (want !== null) expect(u.tenant?.trade, `${v.name} #${i}`).toBe(want);
        }
        expect(rec.use.signs).toEqual([]);
      }
    }
  });

  it("says nothing taboo anywhere, but BAR on the bar: every string of every building's use and room, every line a window card would carry, the names and the boards", () => {
    let barSeen = 0;
    const kinds = new Set<string>();
    for (const { seed, v } of drawnVillages()) {
      expect(v.name, "the village's name").not.toMatch(TABOO);
      for (let i = 0; i < v.buildingCount; i++) {
        const r = recordOf(v, i);
        const rec = villageRecords(seed, v, i);
        ATLAS_ASKS.record = true;
        ATLAS_ASKS.lines.length = 0;
        buildingInto(new MeshBuilder(), seed, v, i, "full");
        ATLAS_ASKS.record = false;
        const strings: string[] = [rec.building.kind, rec.building.material, rec.building.state, ...ATLAS_ASKS.lines, boardWords(r.kind) ?? ""];
        for (const u of rec.use.units) {
          strings.push(u.tenant?.name ?? "", u.tenant?.trade ?? "", u.interior.type, u.state, ...u.past.map((p) => p.name + p.trade));
          for (const f of u.interior.furnishings) {
            strings.push(f.kind);
            kinds.add(`${r.kind === KIND_BAR ? "bar" : "other"}:${f.kind}`);
          }
          for (const l of u.interior.lights) strings.push(l.kind);
        }
        for (const w of rec.use.windows) strings.push(JSON.stringify(w));
        for (const s of strings) {
          // The bar's own words are the one exception: on the bar building alone, "bar" and "tavern" are allowed, nothing else of the list.
          const text = r.kind === KIND_BAR ? s.replace(BAR_WORDS, "") : s;
          expect(text, `"${s}" of ${v.name} #${i}`).not.toMatch(TABOO);
        }
        if (r.kind === KIND_BAR) barSeen++;
      }
    }
    expect(barSeen).toBe(3);
    // No building but the bar has a bar's room.
    for (const k of kinds) if (k.startsWith("other:")) expect(k).not.toMatch(/bottle|keg|\btap\b|backbar/);
  });

  it("never lets the words BAR or TAVERN into a village's name, and none of the lists' words is taboo", () => {
    for (const w of [...VILLAGE_WORDS, ...VILLAGE_SUFFIXES]) expect(w, w).not.toMatch(TABOO);
    for (const seed of SEEDS) census(seed).forEach((v, i) => v === null || expect(v.name, `${seed} ${KS[i]}`).not.toMatch(TABOO));
  });

  it("has no hall in the sources", () => {
    for (const f of ["game/town/villageBuildings.ts", "game/town/villageGeometry.ts", "game/town/villageParts.ts", "sim/villages/record.ts", "sim/town/villageTuning.ts"]) {
      const text = readFileSync(new URL(`../../src/${f}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
      expect(text, f).not.toMatch(/hall/i);
    }
  });
});
