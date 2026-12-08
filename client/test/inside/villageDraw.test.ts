/** The drawing of a village's bar and cafe rooms: every one of seed 20261121 (valleys and highway windows -6 to 6) builds its room without throwing, with its door where the shop's opening puts it and geometry in it; and the screen stays dark for a village room not yet resolvable. */
import { describe, expect, it } from "vitest";
import { roomShown, hidesTown } from "../../src/game/town/insideParts.js";
import { insideGeometry, unitDrawIn } from "../../src/game/town/insideGeometry.js";
import { planeGround } from "../../src/game/town/villageBuildings.js";
import { INSIDE, roomOf, VILLAGE_PLACE, type Inside } from "../../src/sim/inside/rooms.js";
import { buildingOf, planIdOf, recordOf, shopOpening } from "../../src/sim/villages/shopFrame.js";
import { shops, type Shop } from "./villageRoomsHelp.js";

const SEED = 20261121;
const all = shops([SEED]);

function drawn(s: Shop) {
  const room = roomOf(SEED, s.place);
  if (room === undefined) return null;
  return { room, g: planeGround(SEED, s.v) };
}

describe("village rooms drawn", () => {
  it("has bars and cafes to draw", () => {
    expect(all.length).toBeGreaterThan(10);
  });

  it("builds every bar and cafe room, door where the shop's opening puts it", () => {
    let built = 0;
    for (const s of all) {
      const d = drawn(s);
      if (d === null) continue;
      const { room, g } = d;
      const r = recordOf(s.v, s.index);
      const { frame, geo } = shopOpening(buildingOf(r, planIdOf(r)), r.seed);
      const draw = unitDrawIn(g, room, "full");
      // The design's frame starts at the unit's left end: the door is `door.s - s0` along it.
      const px = draw.xf.ox + draw.xf.tx * (geo.door.s - geo.s0);
      const pz = draw.xf.oz + draw.xf.tz * (geo.door.s - geo.s0);
      expect(px, s.label).toBeCloseTo(frame.origin.x + frame.t.x * geo.door.s, 4);
      expect(pz, s.label).toBeCloseTo(frame.origin.z + frame.t.z * geo.door.s, 4);
      expect(room.design.doorS, s.label).toBeCloseTo(geo.door.s - geo.s0, 4);
      expect(draw.floorY).toBe(room.floorY);
      const a = insideGeometry(g, room, "full");
      expect(a.positions.length, s.label).toBeGreaterThan(0);
      expect(a.indices.length, s.label).toBeGreaterThan(0);
      built++;
    }
    console.log(`built ${built} of ${all.length}`);
    expect(built).toBeGreaterThan(10);
  }, 120000);

  it("keeps the screen dark for a village room not resolvable yet", () => {
    expect(roomShown(0, 0, undefined)).toBe(true);
    expect(roomShown(3, 3, undefined)).toBe(true);
    // A town room that does not exist: nothing to wait for. A village's: wait.
    expect(roomShown(3, 0, undefined)).toBe(true);
    expect(roomShown(VILLAGE_PLACE + 40, 0, undefined)).toBe(false);
    expect(roomShown(VILLAGE_PLACE + 40, VILLAGE_PLACE + 40, undefined)).toBe(true);
    const first = all.find((s) => roomOf(SEED, s.place) !== undefined) as Shop;
    expect(roomShown(first.place, 0, roomOf(SEED, first.place))).toBe(false);
  });

  it("hides the town while inside a village room as in a town's", () => {
    const inside = { phase: INSIDE, place: VILLAGE_PLACE + 40, ticks: 0, spot: 0 } as unknown as Inside;
    expect(hidesTown(inside)).toBe(true);
  });
});
