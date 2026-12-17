/**
 * What `dock.ts` and `home.ts` share, in a module of its own because the two import each other through `coldWorld.ts` (the dock's last
 * fallback is the bar's door, whose start asks for home), and a constant one reads from the other while the cycle loads would be undefined.
 */
import type { Building } from "../../sim/town/types.js";

/** The kinds of building a flat may be home in: the plan's apartment buildings, boarding houses and hotels. The one list. */
export const FLAT_KINDS: readonly Building["kind"][] = Object.freeze(["apartment", "boarding house", "hotel"] as const);

/** A dwelling is on a pier's inland line when it lies within this angle of it, degrees: the narrow corridor home is first looked for in. The one number. */
export const CORRIDOR_DEGREES = 18;
