/**
 * The table as a bar in the field's own vocabulary (`sim/town/steps/field.ts`): its top, one oriented rectangle the table's own size, which a walker's or a car's hull is held off by (the hull's radius beyond it). No stand: the
 * top is not walked on, and no walker is let in under it. The chairs and what stands on the table are not solid. Handed to the field through the forest's door by `cabinSteps.ts`'s `forestStepsNear`.
 *
 * Simulation code: `+ - * /` only.
 */
import { HULL_RADIUS } from "../town/hull.js";
import type { Bar, Steps } from "../town/steps/field.js";
import type { TablePlan } from "./table.js";

/** The steps of one table: a single bar (the field asks for at most four). */
export function tableSteps(p: TablePlan): Steps {
  const bars: Bar[] = [];
  bars.push({ cx: p.x - p.fz * p.s + p.fx * p.f, cz: p.z + p.fx * p.s + p.fz * p.f, ux: p.fx, uz: p.fz, hu: p.length / 2, hv: p.width / 2, radius: HULL_RADIUS });
  return { stands: [], bars };
}
