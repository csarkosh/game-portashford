import { describe, expect, it } from "vitest";
import { CLOTHES, DASH_GLOW, FACE, FIGURE, HAIR, STAND_IN, ridersProblem, withStandIns, SEAT_COUNT, figureGeometry, figureMatrix, occupied, placeRiders, ridersOf, seatInModel } from "../../src/game/car/carRiders.js";
import { CAR_BLUR_FROM, CAR_BLUR_FULL, CAR_LINE_EASE, CAR_LINE_FULL, CAR_NIGHT_FLOOR, carGlassBlurCode } from "../../src/game/car/carGlass.js";
import { BLUR_FULL } from "../../src/game/town/townBlur.js";
import { SEATS } from "../../src/sim/car/seats.js";
import { CAR_HEIGHT, CAR_WIDTH } from "../../src/sim/car/tuning.js";

/** A matrix that only moves: the identity with its place at (x, y, z). */
function moved(x: number, y: number, z: number): Float32Array {
  const m = new Float32Array(16);
  m[0] = 1; m[5] = 1; m[10] = 1; m[15] = 1;
  m[12] = x; m[13] = y; m[14] = z;
  return m;
}

describe("who is seen in a car", () => {
  it("shows a figure in each seat the record holds a player in, and in no empty seat", () => {
    const out: number[] = [];
    expect(ridersOf([7, 0, 0, 0], out)).toBe(1);
    expect(out).toEqual([0]);
    // The driver and as many passengers as there are.
    expect(ridersOf([7, 9, 0, 0], out)).toBe(2);
    expect(out).toEqual([0, 1]);
    expect(ridersOf([7, 9, 11, 13], out)).toBe(4);
    expect(out).toEqual([0, 1, 2, 3]);
    // A passenger with no driver is still a passenger: a parked car with someone waiting in it.
    expect(ridersOf([0, 0, 0, 5], out)).toBe(1);
    expect(out).toEqual([3]);
  });

  it("shows no one in a parked car no one is in", () => {
    const out = [99];
    expect(ridersOf([0, 0, 0, 0], out)).toBe(0);
    expect(out).toEqual([]);
    expect(occupied([0, 0, 0, 0])).toBe(false);
    expect(occupied([0, 0, 4, 0])).toBe(true);
  });

  it("puts each figure at its own seat: the driver's front left, the passengers' where theirs are", () => {
    // The model's +z is the car's left, the seats' negative right.
    expect(seatInModel(0)).toEqual({ x: SEATS[0]!.along, z: 0.38 });
    expect(seatInModel(1).z).toBeLessThan(0);
    expect(seatInModel(2).x).toBeLessThan(seatInModel(0).x);
    const out = new Float32Array(16);
    figureMatrix(moved(10, 2, -3), 0, out, 0);
    expect([out[12], out[13], out[14]].map((v) => Number(v!.toFixed(4)))).toEqual([10 + SEATS[0]!.along, 2, -3 + 0.38]);
  });

  it("turns a figure with its car: a car heading +z has its driver's seat on the -x side", () => {
    // The model's x (the nose) along +z, its z (the left) along -x, its y up: a car heading +z.
    const m = new Float32Array(16);
    m[2] = 1; m[5] = 1; m[8] = -1; m[15] = 1;
    const out = new Float32Array(16);
    figureMatrix(m, 0, out, 0);
    expect(out[12]).toBeCloseTo(-0.38, 6);
    expect(out[14]).toBeCloseTo(SEATS[0]!.along, 6);
  });

  it("writes every drawn car's figures one after another, and no more than there is room for", () => {
    const out = new Float32Array(16 * 16);
    const cars = [
      { matrix: moved(0, 0, 0), seats: [1, 0, 0, 0] },
      { matrix: moved(50, 0, 0), seats: [0, 0, 0, 0] },
      { matrix: moved(100, 0, 0), seats: [2, 3, 0, 4] },
    ];
    expect(placeRiders(cars, out)).toBe(4);
    expect(out[12]).toBeCloseTo(SEATS[0]!.along, 5);
    // The third car's driver, then its front passenger, then its rear right passenger; nothing of the empty car between.
    expect(out[16 + 12]).toBeCloseTo(100 + SEATS[0]!.along, 5);
    expect(out[32 + 14]).toBeCloseTo(-SEATS[1]!.right, 5);
    expect(out[48 + 12]).toBeCloseTo(100 + SEATS[3]!.along, 5);
    expect(placeRiders(cars, new Float32Array(16 * 2))).toBe(2);
    expect(placeRiders([], out)).toBe(0);
    expect(SEAT_COUNT).toBe(SEATS.length);
  });
});

describe("the console's stand-in passengers", () => {
  it("fills empty passenger seats in order, front right first, only where someone drives", () => {
    const out = [0, 0, 0, 0];
    withStandIns([7, 0, 0, 0], 2, out);
    expect(out).toEqual([7, STAND_IN, STAND_IN, 0]);
    // A real passenger keeps their seat; the stand-ins take the empty ones.
    withStandIns([7, 9, 0, 0], 3, out);
    expect(out).toEqual([7, 9, STAND_IN, STAND_IN]);
    withStandIns([0, 0, 0, 0], 3, out);
    expect(out).toEqual([0, 0, 0, 0]);
    withStandIns([7, 0, 0, 0], 0, out);
    expect(out).toEqual([7, 0, 0, 0]);
    const shown: number[] = [];
    withStandIns([7, 0, 0, 0], 3, out);
    expect(ridersOf(out, shown)).toBe(4);
  });

  it("takes 0 to 3 and nothing else", () => {
    expect(ridersProblem(["2"])).toBeNull();
    expect(ridersProblem(["4"])).not.toBeNull();
    expect(ridersProblem([])).not.toBeNull();
  });
});

describe("the figure's shape", () => {
  it("sits inside the cabin: under the roof and within the body's width from any seat", () => {
    const g = figureGeometry();
    expect(g.indices.length % 3).toBe(0);
    expect(g.colors.length / 4).toBe(g.positions.length / 3);
    for (const i of g.indices) expect(i).toBeLessThan(g.positions.length / 3);
    let top = -Infinity;
    let side = 0;
    for (let i = 0; i < g.positions.length; i += 3) {
      top = Math.max(top, g.positions[i + 1]!);
      side = Math.max(side, Math.abs(g.positions[i + 2]!));
    }
    expect(top).toBeLessThan(CAR_HEIGHT - 0.1);
    expect(top).toBeCloseTo(FIGURE.head.y + FIGURE.head.ry, 5);
    // The outer seats' figures stay inside the body's sides.
    expect(0.38 + side).toBeLessThan(CAR_WIDTH / 2);
    for (let i = 0; i < g.normals.length; i += 3) expect(Math.hypot(g.normals[i]!, g.normals[i + 1]!, g.normals[i + 2]!)).toBeCloseTo(1, 4);
  });
});

describe("the driven car's glass", () => {
  it("has every number written into its code, on both tiers", () => {
    for (const low of [false, true]) {
      const code = carGlassBlurCode(low);
      expect(code).not.toMatch(/__[A-Z_]+__/);
      expect(code).toContain(low ? "cgI<16" : "cgI<28");
    }
  });

  it("softens a rider and lightens their outline over a cabin's depth, not a shop's", () => {
    // A rider's head sits at its seat's side, about 0.4 m behind the side glass: wholly soft and with no line there.
    const headBehind = CAR_WIDTH / 2 - 0.1 - Math.abs(SEATS[0]!.right);
    // About half of the outline is kept there: enough to tell the shape by, too little to read as a drawing.
    const t = Math.min(1, Math.max(0, (headBehind - CAR_BLUR_FROM) / (CAR_LINE_FULL - CAR_BLUR_FROM)));
    const hidden = Math.pow(t * t * (3 - 2 * t), CAR_LINE_EASE);
    expect(hidden).toBeGreaterThan(0.35);
    expect(hidden).toBeLessThan(0.65);
    expect(CAR_BLUR_FULL).toBeLessThan(BLUR_FULL);
    expect(carGlassBlurCode(false)).toContain(`smoothstep(0.0300,${CAR_BLUR_FULL.toFixed(4)},cgDeep)`);
  });

  it("lifts only reads darker than a day's cabin", () => {
    // The floor crosses a read at its square: brighter than that, nothing changes.
    expect(CAR_NIGHT_FLOOR * CAR_NIGHT_FLOOR).toBeLessThan(0.02);
    expect(carGlassBlurCode(false)).toContain(`*${CAR_NIGHT_FLOOR.toFixed(4)});`);
  });

  it("gives a rider tones the dark cabin can be told from, and a dash glow only as faint as a lit dial", () => {
    const lum = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    expect(lum(FACE)).toBeGreaterThan(lum(CLOTHES));
    expect(lum(CLOTHES)).toBeGreaterThan(3 * lum(HAIR));
    expect(lum(DASH_GLOW)).toBeLessThan(0.1);
  });
});
