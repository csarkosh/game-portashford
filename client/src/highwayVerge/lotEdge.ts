import type { P2 } from "../game/town/surface.js";
import type { Cut, Shade } from "../game/town/townSurface.js";

// Each lot strip runs from the drive side to the back. Measure the distance
// to the three exposed sides, never the strip joins or the entrance apron.
// Cut only along the bisectors where the nearest side changes. Negative
// fractions of the unused ground height channel stay clear of wire codes.
export function lotEdge(piece: readonly P2[], centre: number, halfLength: number): Shade {
  const [x0,z0] = piece[1]!;
  const [x1,z1] = piece[2]!;
  const slope = (x1-x0)/(z1-z0);
  const back = x0 - slope*z0;
  const cuts: Cut[] = [];
  const end = z0+z1 < 2*centre ? -1 : 1;
  const edgeZ = centre + end*halfLength;
  // Only points within the outer 2 m need an accurate distance.
  if (Math.min(Math.abs(z0-edgeZ), Math.abs(z1-edgeZ)) < x0-piece[0]![0]) {
    cuts.push([-1,0,slope+end,back-end*edgeZ]);
  }
  return {
    cuts,
    at: ([x,,z]) => {
      const depth = Math.min(back+slope*z-x, end*(edgeZ-z));
      return [-0.125-Math.max(0,depth)/128,0];
    },
  };
}
