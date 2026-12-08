/**
 * The table as bars in the field's own vocabulary (`sim/town/steps/field.ts`): its top, one oriented rectangle the table's own size, which a walker's or a car's hull is held off by (the hull's radius beyond it), and each bench
 * that stands (square or pushed back) and the one standing off (a short bench, or a log round) as a bar of its own: at most four bars. No stand: the top is not walked on, and no walker is let in under it. A bench lying on its side or
 * collapsed, and what stands on the table, are not solid. Handed to the field through the forest's door by `cabinSteps.ts`'s `forestStepsNear`.
 *
 * Simulation code: `+ - * /` only.
 */
import { HULL_RADIUS } from "../town/hull.js";
import type { Bar, Steps } from "../town/steps/field.js";
import { BENCH_DEPTH, LOG_RADIUS, type TablePlan } from "./table.js";

/** The steps of one table: its top, each standing bench and what stands off (at most four bars). */
export function tableSteps(p: TablePlan): Steps {
  const wx = (s: number, f: number): number => p.x - p.fz * s + p.fx * f;
  const wz = (s: number, f: number): number => p.z + p.fx * s + p.fz * f;
  const bars: Bar[] = [];
  bars.push({ cx: wx(p.s, p.f), cz: wz(p.s, p.f), ux: p.fx, uz: p.fz, hu: p.length / 2, hv: p.width / 2, radius: HULL_RADIUS });
  for (const b of p.benches) {
    if (b.pose > 1) continue;
    // Its length lies along `(df, -ds)` in the table's frame.
    bars.push({ cx: wx(b.s, b.f), cz: wz(b.s, b.f), ux: -p.fz * b.df - p.fx * b.ds, uz: p.fx * b.df - p.fz * b.ds, hu: b.length / 2, hv: BENCH_DEPTH / 2, radius: HULL_RADIUS });
  }
  const l = p.loose;
  if (l !== null) {
    if (l.kind === 1) bars.push({ cx: wx(l.s, l.f), cz: wz(l.s, l.f), ux: p.fx, uz: p.fz, hu: LOG_RADIUS, hv: LOG_RADIUS, radius: HULL_RADIUS });
    else bars.push({ cx: wx(l.s, l.f), cz: wz(l.s, l.f), ux: -p.fz * l.df - p.fx * l.ds, uz: p.fx * l.df - p.fz * l.ds, hu: l.length / 2, hv: BENCH_DEPTH / 2, radius: HULL_RADIUS });
  }
  return { stands: [], bars };
}
