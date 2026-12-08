/**
 * The mine's entrance as walked ground and walls, in the field's own vocabulary (`sim/town/steps/field.ts`). The walked ground is a height field (the higher of the land and every stand's top): the apron is one level stand of kind
 * `"porch"` at the sill's height, its inner end buried in the bank (where the land is higher the land is what is walked), its outer end on piers over the falling ground (its high sides are walls, as a cabin's porch's are); a flight of
 * timber steps down one side is a `"porch steps"` stand, and so is each earth ramp at an inner corner, which runs down from the apron's edge to where it is under the land, so that the apron is got onto at grade. Nothing can be tunnelled:
 * the boarded opening (a bar across it), the jambs, the cribbed wings that hold the bank and the buffer's beam are bars, and the cart where it stands on the rails is one too; the hill behind is the land and is not entered.
 * The tipped cart, the barrow, the drums, the props, the cable, the shovel and the rails are walked over or round as the drawing's things (none is solid but the cart on the rails).
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { HULL_RADIUS } from "../town/hull.js";
import type { Bar, Stand, Steps } from "../town/steps/field.js";
import { APRON_L, APRON_W, BUFFER_F, BUFFER_T, JAMB_BACK, JAMB_FRONT, JAMB_HALF, OPEN_W, BOARD_T, RAMP_GRADE, STEP_TREAD, STEPS_W, WING_DF, WING_DS, WING_LEN, WING_THICK, type MinePlan } from "./mine.js";

/** The apron's grade and how far past the last tread it may run, as the cabin's. */
const APRON_GRADE = 0.7;
const APRON_MOST = 1.2;
/** The buffer's half width in `s`. */
export const BUFFER_HALF = 0.55;
/** How far the apron's stand runs back into the bank (the land is higher there), metres. */
const INTO_BANK = 0.6;

/** A box of the mine's frame as a bar: `s` from `s0` to `s1`, `f` from `f0` to `f1`, held off by the hull's radius. */
function barSF(p: MinePlan, s0: number, s1: number, f0: number, f1: number): Bar {
  const s = (s0 + s1) / 2;
  const f = (f0 + f1) / 2;
  return { cx: p.x - p.fz * s + p.fx * f, cz: p.z + p.fx * s + p.fz * f, ux: -p.fz, uz: p.fx, hu: (s1 - s0) / 2, hv: (f1 - f0) / 2, radius: HULL_RADIUS };
}

/** A wing's bar: from the post's outer face `post` out along `(sg * WING_DS, WING_DF)`, `WING_LEN` long and `WING_THICK` thick, held off by the hull's radius. */
function wingBar(p: MinePlan, sg: number, post: number): Bar {
  const as = sg * WING_DS;
  const mid = WING_LEN / 2;
  const s = sg * post + as * mid;
  const f = WING_DF * mid;
  return { cx: p.x - p.fz * s + p.fx * f, cz: p.z + p.fx * s + p.fz * f, ux: -p.fz * as + p.fx * WING_DF, uz: p.fx * as + p.fz * WING_DF, hu: mid, hv: WING_THICK / 2, radius: HULL_RADIUS };
}

/** A stand's frame at the mine's `(s, f)`, `n` going out along the direction `(ds, df)` of the frame and `t` its quarter turn (`t = (-nz, nx)`, as the cabin's). */
function frameSF(p: MinePlan, s: number, f: number, ds: number, df: number): Stand["w"] {
  const nx = -p.fz * ds + p.fx * df;
  const nz = p.fx * ds + p.fz * df;
  return { ax: p.x - p.fz * s + p.fx * f, az: p.z + p.fx * s + p.fz * f, tx: -nz, tz: nx, nx, nz };
}

/** The steps of one mine. */
export function mineSteps(p: MinePlan): Steps {
  const stands: Stand[] = [];
  const bars: Bar[] = [];
  const hw = APRON_W / 2;
  // The apron: level at the sill, from the bank to its outer end.
  stands.push({ kind: "porch", building: -2, w: frameSF(p, 0, 0, 0, 1), s0: -hw, s1: hw, top: [[-INTO_BANK, p.sill], [APRON_L, p.sill]], drawn: [0, APRON_L], sides: true });
  // The earth ramps: from the apron's edge down to where they are under the land.
  for (const r of p.ramps) {
    const w = frameSF(p, r.side * hw, (r.f0 + r.f1) / 2, r.side, 0);
    const reach = Math.max(r.reach, 0.05);
    stands.push({ kind: "porch steps", building: -2, w, s0: -(r.f1 - r.f0) / 2, s1: (r.f1 - r.f0) / 2, top: [[0, p.sill], [reach, p.sill - RAMP_GRADE * reach]], drawn: [0, reach], sides: true });
  }
  // The flight of timber steps: a slope along the treads' lips, sunk a quarter of a rise past the first, then the apron on to the land.
  const st = p.steps;
  if (st !== null) {
    const w = frameSF(p, st.side * hw, st.f, st.side, 0);
    const groundAt = (s: number, o: number): number => elevationSampleAt(p.seed, w.ax + w.tx * s + w.nx * o, w.az + w.tz * s + w.nz * o).h;
    const n = st.count;
    const last: [number, number] = [n * STEP_TREAD, p.sill - n * st.rise - st.rise / 4];
    const top: [number, number][] = [[0, p.sill], [STEP_TREAD, p.sill - st.rise - st.rise / 4], last];
    let reach = APRON_MOST;
    for (let k = 0; k <= 12; k++) {
      const d = (APRON_MOST * k) / 12;
      const at = last[1] - APRON_GRADE * d;
      if (at <= groundAt(-STEPS_W / 2, last[0] + d) && at <= groundAt(0, last[0] + d) && at <= groundAt(STEPS_W / 2, last[0] + d)) {
        reach = d;
        break;
      }
    }
    top.push([last[0] + reach, last[1] - APRON_GRADE * reach]);
    stands.push({ kind: "porch steps", building: -2, w, s0: -STEPS_W / 2, s1: STEPS_W / 2, top, drawn: [0, last[0]], sides: true });
  }
  // The boarded opening, the jambs, the wings, the buffer's beam and the cart on the rails.
  const jh = JAMB_HALF[p.variant] as number;
  const half = OPEN_W / 2;
  bars.push(barSF(p, -half, half, -JAMB_BACK, BOARD_T));
  bars.push(barSF(p, half, half + 2 * jh, -JAMB_BACK, JAMB_FRONT));
  bars.push(barSF(p, -half - 2 * jh, -half, -JAMB_BACK, JAMB_FRONT));
  bars.push(wingBar(p, 1, half + 2 * jh), wingBar(p, -1, half + 2 * jh));
  bars.push(barSF(p, -BUFFER_HALF, BUFFER_HALF, BUFFER_F, BUFFER_F + BUFFER_T));
  if (p.cart.mode === 1) bars.push(barSF(p, -p.cart.hs, p.cart.hs, p.cart.f - p.cart.hf, p.cart.f + p.cart.hf));
  return { stands, bars };
}
