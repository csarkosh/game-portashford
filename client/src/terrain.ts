/**
 * Importing this file registers the world the game is played on: the
 * engine's coast with Port Ashford's place laid over it (`coast.ts`: the
 * town's made ground at the cove, `sim/town/place.ts`), and the engine's
 * elevation, clutter and cliff passes plus fitted woodland collisions. A page and a worker each
 * import it before the world is read or prepared. A game that lays a place
 * over the coast registers its own passes after these, under ids of its own.
 */
import "@csarkosh/engine/sim/montane";
import "./coast.js";
import "@csarkosh/engine/sim/passes/elevation";
import { registerPass } from "@csarkosh/engine/sim/chunk";
import { VEGETATION_TUNABLES } from "@csarkosh/engine/sim/vegetation";
import { woodBoxes } from "./highwayVerge/woodBoxes.js";
import "@csarkosh/engine/sim/passes/clutter";
import "@csarkosh/engine/sim/passes/cliffs";

// Replace the coast's generic tree pass in every simulation context.
// Include the collision revision in the level ID so older clients with
// different solids cannot join the same world.
registerPass({
  id: 6,
  name: "trees",
  get tunables() { return { ...VEGETATION_TUNABLES, ASHFORD_WOOD_SHAPE: 1 }; },
  run: woodBoxes,
});
