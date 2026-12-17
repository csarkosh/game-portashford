import { surfaceAt } from "../../sim/car/surface.js";
import { OPEN, PAVED } from "../../sim/car/types.js";
import { DECK_EPS } from "../../sim/town/decks.js";
import { CURB_WIDTH } from "../town/streetGeometry.js";
import { deckTop, timberDeck } from "../town/pileGeometry.js";
import type { TownGround } from "../town/townTypes.js";
import type { StepSurface } from "./sound/steps.js";

// Sample at the footfall, in world coordinates. The road map treats
// every deck as pavement, so check for exposed boards first.
export function footing(g: TownGround) {
  const timber = g.plan.decks.filter(d => timberDeck(g,d));
  // Work in the same local coordinates as streetGeometry. The wheel
  // surface map merges the wharf with pavement and omits sidewalk runs.
  const streets = g.plan.streets.flatMap(street => {
    const edges = g.plan.edges[street.id];
    if (!edges || ["rail","stair","highway"].includes(street.kind)) return [];
    const dx=street.b.x-street.a.x, dz=street.b.z-street.a.z;
    const length=Math.hypot(dx,dz);
    if (length<=.1) return [];
    return [{ street, edges, length, tx:dx/length, tz:dz/length }];
  });
  return (x: number, z: number): StepSurface => {
    const top = g.deckAt(x,z);
    if (Number.isFinite(top) && top + DECK_EPS >= g.heightAt(x,z)) {
      for (const d of timber) {
        const dx=x-g.anchor.x-d.centre.x, dz=z-g.anchor.z-d.centre.z;
        const along=dx*d.axis.x+dz*d.axis.z;
        if (Math.abs(along)<=d.halfAlong+DECK_EPS &&
            Math.abs(dx*d.axis.z-dz*d.axis.x)<=d.halfAcross+DECK_EPS &&
            Math.abs(deckTop(d,along)-top)<=DECK_EPS) return "wood";
      }
    }
    const px=x-g.anchor.x, pz=z-g.anchor.z;
    let verge: StepSurface | undefined;
    for (const {street,edges,tx,tz,length} of streets) {
      const dx=px-street.a.x, dz=pz-street.a.z;
      const along=dx*tx+dz*tz;
      if (along<0 || along>length) continue;
      const lateral=dz*tx-dx*tz, t=Math.abs(lateral);
      const half=street.width/2, curb=street.roadway/2;
      if (t>half) continue;
      if (street.kind==="wharf") return "wood";
      if (street.kind==="alley") {
        // Two loose tracks, with grass between them.
        verge ??= Math.abs(t-.85)<.4 ? "gravel" : "grass";
        continue;
      }
      const side=edges.sides[lateral>0 ? 0 : 1]!;
      if (t<=curb+(side.curb ? CURB_WIDTH : 0)) return "concrete";
      if (t>=half-street.walk && side.runs.some(run=>along>=run.s0 && along<=run.s1)) return "concrete";
      verge = !side.curb && t<=curb+side.verge ? "gravel" : "grass";
    }
    if (verge) return verge;
    const surface=surfaceAt(g.seed,x,z);
    return surface===PAVED ? "concrete" : surface===OPEN ? "grass" : "gravel";
  };
}
