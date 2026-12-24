import "../../src/terrain.js";
import { expect, it } from "vitest";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { townStart } from "../../src/sim/town/start.js";
import { activeWorking, openWorking, nearestOpenMine } from "../../src/sim/inside/mineRooms.js";
import { CASE, locate, resetVisit } from "../../src/game/forest/mineInside/case.js";
import { SNEAK } from "../../src/game/forest/mineInside/stealth.js";
import { Encounter } from "../../src/game/forest/mineScare/encounter.js";

/** The rails of the standalone game's mines walked end to end: every warning a standing player ignores ends in one hit, and none does for a player who gets low. */
const walk = (id: number, seed: number, layout: number, stance: 0 | 1): { warnings: number; hits: number } => {
  openWorking(seed, id, layout, true);
  const room = activeWorking.room!, m = activeWorking.maze!, work = m.descent!, h = m.haulage;
  const x = (s: number, d: number): number => room.ox + s * room.tx - d * room.nx;
  const z = (s: number, d: number): number => room.oz + s * room.tz - d * room.nz;
  const along = (n: number): number => 1.5 + 3 * (n % m.cols);
  const across = (n: number): number => 1.5 + 3 * Math.floor(n / m.cols);
  const lamps: { x: number; y: number; z: number }[] = [];
  for (let k = 1; k < h.length; k += 2) lamps.push({ x: x(along(h[k]!), across(h[k]!)), y: 0, z: z(along(h[k]!), across(h[k]!)) });
  resetVisit(1, work);
  // The ore car's own lesson has its test (`mineIntroScare.test.ts`).
  CASE.lesson = "past";
  SNEAK.stance = stance;
  const e = new Encounter(5, false), eye = new Float64Array(5);
  let warnings = 0, hits = 0, green = false;
  const tick = (s: number, d: number, ds: number, dd: number): void => {
    CASE.at[0] = s;
    CASE.at[1] = d;
    locate(work, CASE.at);
    eye[0] = x(s, d);
    eye[2] = z(s, d);
    eye[3] = ds * room.tx - dd * room.nx;
    eye[4] = ds * room.tz - dd * room.nz;
    e.tick(1 / 30, eye, lamps as never);
    // The green is asked for whole from a warning's first moment (the air eases to it), never by degrees.
    expect(e.dread === 0 || e.dread === 1).toBe(true);
    if (e.dread > 0 && !green) warnings++;
    green = e.dread > 0;
    if ((e.cue >= 1 && e.cue <= 4) || (e.cue === 9 && e.near === 0)) hits++;
  };
  for (let k = 1; k < h.length; k++) {
    const p = h[k - 1]!, q = h[k]!, ds = (along(q) - along(p)) / 3, dd = (across(q) - across(p)) / 3;
    for (let f = 1; f <= 30; f++) tick(along(p) + (ds * f) / 10, across(p) + (dd * f) / 10, ds, dd);
    const stop = work.landings[CASE.opened]!;
    if (stop.index !== k) continue;
    if (CASE.opened === 3) break;
    CASE.opened++;
    for (let f = 0; f < 200; f++) tick(stop.s, stop.d, -stop.dir, 0);
  }
  // Whatever was under way at the end of the rails is let run out.
  const last = h[h.length - 1]!;
  for (let f = 0; f < 600; f++) tick(along(last), across(last), 1, 0);
  SNEAK.stance = 0;
  openWorking(0, 0);
  return { warnings, hits };
};

it("ends every ignored warning in one hit, and no heeded one", () => {
  const seed = seedFromToken("qabtrmqem"), a = townStart(seed), id = nearestOpenMine(seed, a.x, a.z, 12)!.id;
  for (let layout = 0; layout < 16; layout++) {
    const stood = walk(id, seed, layout, 0);
    expect(stood.warnings, `warnings of layout ${layout}`).toBeGreaterThanOrEqual(3);
    expect(stood.hits, `hits of layout ${layout}`).toBe(stood.warnings);
    expect(walk(id, seed, layout, 1).hits, `hits on a low player of layout ${layout}`).toBe(0);
  }
});
