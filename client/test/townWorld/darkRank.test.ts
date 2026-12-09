import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { ALWAYS_CODE, OFF_STEPS, ON_STEPS, SIGN_NIGHT_BASE, nightCode, nightShare } from "../../src/game/town/hours.js";
import { buildingGeometry, buildingLitWindows } from "../../src/game/town/buildingGeometry.js";
import { resetLedger } from "../../src/game/town/faceLedger.js";
import { MeshBuilder, SURFACE_FLOATS } from "../../src/game/town/meshBuilder.js";
import { fromHalf, packSurface, toHalf, unpackSurface } from "../../src/game/town/surfacePack.js";
import { drawnBuildings, townGround, townLitWindows } from "../../src/game/town/townGeometry.js";
import { KEEP_TAPER } from "../../src/game/town/townMaterial.js";
import { DARK_BASE, DARK_RANKS, NEVER_CODE, darkGlow, darkRankOf, darkShareAt, isNever, neverCode } from "../../src/game/town/windowNight.js";

/** A never-lit window carries a rank in its night code, so that the CPU can make the choice the shader makes of which are lit red in a film. */

describe("the ranked never codes", () => {
  it("are 2001 to 2040, under the signs' band, and exact through the surface record's 16-bit float", () => {
    expect(DARK_BASE).toBe(2001);
    expect(DARK_RANKS).toBe(40);
    expect(neverCode(DARK_RANKS - 1)).toBeLessThan(SIGN_NIGHT_BASE);
    for (let r = 0; r < DARK_RANKS; r++) {
      const code = neverCode(r);
      expect(fromHalf(toHalf(code))).toBe(code);
      const rec = new Float32Array(SURFACE_FLOATS);
      rec[10] = code;
      const out = new Float32Array(SURFACE_FLOATS);
      unpackSurface(packSurface(rec), 0, out);
      expect(out[10]).toBe(code);
      expect(darkRankOf(code)).toBe(r);
    }
  });

  it("are never lit, as NEVER_CODE is, and nothing else is never lit", () => {
    expect(isNever(NEVER_CODE)).toBe(true);
    for (let r = 0; r < DARK_RANKS; r++) expect(isNever(neverCode(r))).toBe(true);
    expect(isNever(0)).toBe(false);
    expect(isNever(ALWAYS_CODE)).toBe(false);
    expect(isNever(DARK_BASE + DARK_RANKS)).toBe(false);
    expect(isNever(SIGN_NIGHT_BASE)).toBe(false);
    for (let on = 0; on < ON_STEPS; on++) for (let off = 0; off < OFF_STEPS; off++) {
      const code = nightCode(on, off);
      if (code === NEVER_CODE) continue;
      let lit = false;
      for (let q = 0; q < 96; q++) if (nightShare(code, q / 4) > 0) lit = true;
      if (lit) expect(isNever(code), `on ${on} off ${off}`).toBe(false);
    }
    for (let r = 0; r < DARK_RANKS; r++) for (let q = 0; q < 97; q++) expect(nightShare(neverCode(r), q / 4)).toBe(0);
    expect(darkRankOf(NEVER_CODE)).toBe(-1);
  });

  it("are lit by a share exactly where the rank's place is under it", () => {
    for (let r = 0; r < DARK_RANKS; r++) for (const s of [0, 0.05, 0.2, 0.5, 1]) {
      expect(darkGlow(neverCode(r), s) > 0, `rank ${r} share ${s}`).toBe((r + 0.5) / DARK_RANKS < s);
    }
    expect(darkGlow(NEVER_CODE, 1)).toBe(0);
    expect(darkGlow(nightCode(3, 12), 1)).toBe(0);
    // The glow the shader gives: 0.35 + 0.4 * fract(h * 7.31).
    expect(darkGlow(neverCode(0), 1)).toBeCloseTo(0.35 + 0.4 * (((0.5 / 40) * 7.31) % 1), 9);
  });

  it("have the share the shader has: the keep's inside share falling to the outside share over its last KEEP_TAPER metres", () => {
    const keep = { x: 10, z: -4, radius: 80, darkInside: 0.2 };
    expect(darkShareAt(10, -4, 0.01, keep)).toBeCloseTo(0.2, 12);
    expect(darkShareAt(10 + 80 - KEEP_TAPER, -4, 0.01, keep)).toBeCloseTo(0.2, 12);
    expect(darkShareAt(10 + 80, -4, 0.01, keep)).toBeCloseTo(0.01, 12);
    expect(darkShareAt(10 + 200, -4, 0.01, keep)).toBeCloseTo(0.01, 12);
    expect(darkShareAt(10 + 80 - KEEP_TAPER / 2, -4, 0.01, keep)).toBeCloseTo(0.105, 12);
    expect(darkShareAt(3, 3, 0.07, null)).toBe(0.07);
    expect(darkShareAt(3, 3, 0.07, { ...keep, radius: 0 })).toBe(0.07);
  });
});

describe("the town's never-lit windows", () => {
  const SEED = 20261121;
  it("are listed with their rank, a fifth of them lit at a share of 0.2 (plus or minus a twentieth)", () => {
    const all = townLitWindows(townGround(SEED));
    const dark = all.filter((w) => w.dark === true);
    expect(dark.length).toBeGreaterThan(200);
    expect(dark.every((w) => darkRankOf(w.code) >= 0)).toBe(true);
    expect(all.filter((w) => w.dark !== true).every((w) => !isNever(w.code))).toBe(true);
    const share = dark.filter((w) => darkGlow(w.code, 0.2) > 0).length / dark.length;
    expect(share).toBeGreaterThan(0.15);
    expect(share).toBeLessThan(0.25);
  }, timeLimit(300_000));

  it("are drawn with one code over every polygon of a window, the code its opening lists", () => {
    const g = townGround(SEED);
    const near = drawnBuildings(g.plan).slice(0, 40);
    let checked = 0;
    let drawn = 0;
    for (const { b, role } of near) {
      resetLedger();
      const opens = buildingLitWindows(g, b, role).filter((w) => w.dark === true);
      resetLedger();
      const out = new MeshBuilder();
      buildingGeometry(g, b, role, () => out, "full");
      const m = out.finish();
      const seen = new Set<number>();
      for (let v = 0; v < m.positions.length / 3; v++) {
        const code = Math.floor((m.surface[v * 12 + 10] as number) + 0.5);
        if (darkRankOf(code) < 0) continue;
        const at = [m.positions[v * 3] as number, m.positions[v * 3 + 1] as number, m.positions[v * 3 + 2] as number];
        // The window it belongs to: the nearest opening, each a window's own middle (windows stand 2 m or more apart).
        let best = -1;
        let bd = 1e9;
        opens.forEach((o, i) => {
          const d = Math.hypot((at[0] as number) - o.x, (at[1] as number) - o.y, (at[2] as number) - o.z);
          if (d < bd) { bd = d; best = i; }
        });
        expect(best, `a ranked vertex of building ${b.id} with no window near`).toBeGreaterThanOrEqual(0);
        expect(bd, `building ${b.id}`).toBeLessThan(1.6);
        expect(code, `building ${b.id} window ${best}`).toBe((opens[best] as { code: number }).code);
        seen.add(best);
        checked++;
      }
      drawn += seen.size;
    }
    expect(checked).toBeGreaterThan(100);
    expect(drawn).toBeGreaterThan(10);
  }, timeLimit(300_000));
});
