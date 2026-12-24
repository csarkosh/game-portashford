import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { townStart } from "../../src/sim/town/start.js";
import { activeWorking, openWorking, nearestOpenMine } from "../../src/sim/inside/mineRooms.js";
import { SNEAK } from "../../src/game/forest/mineInside/stealth.js";
import { descentMaze } from "../../src/sim/forest/descent.js";
import { Encounter, EXPOSED_S } from "../../src/game/forest/mineScare/encounter.js";
import { CASE, resetVisit } from "../../src/game/forest/mineInside/case.js";

/** The first figure, at the ore car: seen standing, the brief close picture plays (cue 9, `near` 0); hidden behind the car, it never does. */
describe("the first figure at the ore car", () => {
  const seed = seedFromToken("qabtrmqem"), a = townStart(seed);
  const run = (act: "stand" | "hide" | "walk"): { shown: boolean; hit: number; lesson: string } => {
    openWorking(seed, nearestOpenMine(seed, a.x, a.z, 12)!.id);
    // The standalone game's mine, which has the ore car, in place of the case's.
    (activeWorking as { maze: unknown }).maze = descentMaze(22, 71, 0, true);
    const room = activeWorking.room!, work = activeWorking.maze!.descent!;
    const { bin, dir } = work.opening!;
    resetVisit(1, work);
    SNEAK.stance = act === "hide" ? 1 : 0;
    const e = new Encounter(5, false);
    const eye = new Float64Array(5);
    let shown = false, hit = 0;
    for (let f = 0; f < 60 * (EXPOSED_S + 4); f++) {
      const s = bin.s - dir * (act === "walk" ? 3 - f / 60 : 3), d = bin.d;
      CASE.at[0] = s;
      CASE.at[1] = d;
      eye[0] = room.ox + s * room.tx - d * room.nx;
      eye[1] = room.floorY + 1.6;
      eye[2] = room.oz + s * room.tz - d * room.nz;
      eye[3] = dir * room.tx;
      eye[4] = dir * room.tz;
      const lamps = [{ x: eye[0]! + eye[3]! * 9, y: room.floorY + 2.5, z: eye[2]! + eye[4]! * 9 }];
      e.tick(1 / 60, eye, lamps as never);
      if (e.cue === 7) shown = true;
      if (e.cue === 9 && e.near === 0) hit++;
    }
    SNEAK.stance = 0;
    openWorking(0, 0);
    return { shown, hit, lesson: CASE.lesson };
  };
  it("plays the close picture once for a player who stands in its view", () => {
    expect(run("stand")).toEqual({ shown: true, hit: 1, lesson: "past" });
  });
  it("plays it once for a player who walks on past the car", () => {
    expect(run("walk")).toEqual({ shown: true, hit: 1, lesson: "past" });
  });
  it("plays nothing for a player hidden behind the car", () => {
    expect(run("hide")).toEqual({ shown: true, hit: 0, lesson: "past" });
  });
});
