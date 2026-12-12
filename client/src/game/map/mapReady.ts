/**
 * What the map needs the first time it is wanted, made beforehand and a little each frame, so that no key press finds it all to do: the streets' graph (routes and
 * the list's distances), the paths of every tile, and the phone's elements. `minimap.ts` steps it once a frame; the first frames of play make all of it in a second or two.
 *
 * A step is one piece of bounded work, whatever the size of the town (with a frame's budget, `mapBudget.ts`, a step is as many pieces as fit in it, one at least): a slice of the graph (`PAIRS_A_SLICE` pairs of streets), one tile's paths, or the phone. Where the map is
 * already shown the tiles in its view come first, one a frame beside the step, and the map draws those it has.
 */
import { CELL, type MapData } from "./mapData.js";
import { TILE_CELLS, type MapDrawer, type Tile } from "./mapDraw.js";
import { graphIfMade, graphJob } from "./mapRoute.js";
import type { FrameBudget } from "./mapBudget.js";

export type MapReady = {
  readonly data: MapData;
  /** Does this frame's piece. `shown` are the tiles the map shows now (none where it is not shown): the nearest to (`x`, `z`) is made first. */
  step(shown: readonly Tile[], x?: number, z?: number, budget?: FrameBudget): void;
  /** Whether everything is made. */
  done(): boolean;
};

function nearestFirst(tiles: readonly Tile[], x: number, z: number): Tile[] {
  const half = (TILE_CELLS * CELL) / 2;
  const d = (t: Tile): number => Math.hypot(t.x0 + half - x, t.z0 + half - z);
  return [...tiles].sort((a, b) => d(a) - d(b));
}

export function createMapReady(data: MapData, drawer: Pick<MapDrawer, "makeNext"> & Partial<Pick<MapDrawer, "makeExtra">>, makePhone: () => void): MapReady {
  const graph = graphJob(data);
  let graphDone = graphIfMade(data) !== null;
  let tilesDone = false;
  let phoneDone = false;
  /** One unit of work: the view's far parts, a tile, a slice of the graph or the phone. Answers whether there was one. */
  const one = (shown: readonly Tile[], x: number, z: number, budget?: FrameBudget): boolean => {
    // What the view's far parts need (the town's overview, a chunk of the coast, a village up close) before anything else: it is what the player is looking at.
    if (drawer.makeExtra?.(budget) === true) return true;
    if (shown.length > 0 && !tilesDone) {
      // The view's tiles before the graph: they are what the player is looking at.
      if (drawer.makeNext(data, nearestFirst(shown, x, z))) return true;
      tilesDone = true;
    }
    if (!graphDone) {
      graphDone = graph.next().done === true;
      return true;
    }
    if (!tilesDone) {
      tilesDone = !drawer.makeNext(data);
      return true;
    }
    if (!phoneDone) {
      phoneDone = true;
      makePhone();
      return true;
    }
    return false;
  };
  return {
    data,
    step(shown, x = 0, z = 0, budget) {
      if (budget === undefined) {
        one(shown, x, z);
        return;
      }
      // With a frame's budget: units until it is spent (the first always, a unit being what it is: a chunk's or a village's step is held to its own time).
      do {
        if (!one(shown, x, z, budget)) break;
        budget.units++;
      } while (!budget.exhausted());
    },
    done: () => graphDone && tilesDone && phoneDone,
  };
}
