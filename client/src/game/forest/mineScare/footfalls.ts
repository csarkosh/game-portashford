import { bandPass, GRAIN, seeded, tick, type Work } from "../../coldOpen/sound/dsp.js";
import { MATERIALS, type Ground } from "../mineInside/footing.js";
import { reflections, type Field } from "./mineAcoustics.js";

export type FootName = `boot-${Ground}-${number}`;
export const TAKES = 4;
export const DRAGS = 2;
const RATE = 24000;

// Soft heel pressure, a delayed roll onto the ball of the foot and
// irregular little slips of the sole. Render once, including the room.
export function* footfall(surface: Ground, take: number): Work<Field> {
  const source = new Float32Array(RATE * .9);
  const rand = seeded(0x33af + MATERIALS.indexOf(surface) * 100 + take);
  const drag = take >= TAKES;
  const roll = .038 + .035 * rand();
  const wood = surface === "wood", steel = surface === "steel";
  const grit = surface === "gravel", rock = surface === "rock";

  // A rounded attack on every component, even the smallest grain.
  function* rub(start: number, duration: number, hz: number, q: number, amount: number): Work<void> {
    const band = bandPass(hz, q, RATE);
    const from = Math.round(start * RATE), length = Math.ceil(duration * RATE);
    for (let i = 0; i < length; i += GRAIN) {
      const end = Math.min(length, i + GRAIN);
      for (let j = i; j < end; j++) {
        const t = j / length;
        const envelope = 8 * t * (1 - t) ** 4;
        source[from + j]! += tick(band, 2 * rand() - 1) * amount * envelope;
      }
      yield end - i;
    }
  }

  if (!drag) {
    yield* rub(.002, .112, 113 + 27 * rand(), 1.18, .88);
    yield* rub(.008, .083, rock ? 620 : 390, .96, rock ? .41 : .26);
    yield* rub(roll, .128, 205 + rand() * 48, 1.28, .47);
  }
  // Full boards flex under the sole. Iron carries a quieter, longer
  // high resonance. Keep both below the weight of the foot.
  if (wood) {
    yield* rub(.005, .19, 177 + 12 * rand(), 8, drag ? .11 : .64);
    yield* rub(roll, .12, 428, 6, drag ? .07 : .32);
  } else if (steel) {
    yield* rub(.004, .12, 580, 12, drag ? .08 : .31);
    yield* rub(.01, .235, 1680, 44, drag ? .04 : .135);
    yield* rub(roll, .145, 2765, 26, drag ? .025 : .074);
  }

  const start = drag ? .003 : roll * .65;
  yield* rub(start, drag ? .36 : .16, wood ? 650 : 1020, .84, drag ? .31 : .14);
  yield* rub(start + .021, drag ? .27 : .117, steel ? 2820 : 2070, 1.2, grit ? .14 : .067);
  const grains = grit ? 34 : rock ? 9 : 4;
  for (let i = 0; i < grains; i++) {
    const t = rand();
    yield* rub(.012 + t * (drag ? .235 : .145), .006 + .023 * rand(),
      (rock ? 930 : 570) + 3000 * rand(), 1.3 + 3 * rand(), (grit || rock ? .29 : .085) * (1 - .68 * t));
  }
  return yield* reflections(source, RATE);
}
