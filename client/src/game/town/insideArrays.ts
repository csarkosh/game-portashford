/**
 * A hidden room's arrays from its work: the heavy half of `insideGeometry.ts`, in a module of its own that imports only what makes arrays (the design's builder, the street's room builder and the mesh builder), because
 * the rooms' build worker (`insideBuild.worker.ts`) loads it and must not load the town's plan, the building shell or the villages that `insideGeometry.ts`'s `insideWork` reads (`test/townWorld/insideBuildImports.test.ts`).
 */
import { designMesh, type DrawIn } from "./designGeometry.js";
import { MeshBuilder, type MeshArrays } from "./meshBuilder.js";
import { roomGeometry } from "./roomGeometry.js";
import type { RoomIn } from "./roomShell.js";

/** The room's arrays, as built into: what `insideArrays` returns. */
export type InsideArrays = MeshArrays & { readonly through?: MeshArrays | null; readonly outside?: MeshArrays | null };

/**
 * What a room is built from, made on the page's thread (it reads the plan and the terrain) and plain data all through, so that it can be posted to a worker (`insideBuild.ts`): a designed room's `DrawIn`
 * (with no `report`), or the converter's room's `RoomIn`. `insideArrays` makes the arrays from it and reads nothing else.
 */
export type InsideWork = { readonly kind: "designed"; readonly drawIn: DrawIn } | { readonly kind: "legacy"; readonly roomIn: RoomIn };

/** The hidden room's arrays from its work: the heavy half of `insideGeometry`, pure (the worker runs it). `report` is told what each part took, for a measuring read-out. */
export function insideArrays(work: InsideWork, report?: (part: string, vertices: number) => void): InsideArrays {
  if (work.kind === "designed") return designMesh(report === undefined ? work.drawIn : { ...work.drawIn, report });
  const out = new MeshBuilder(true);
  roomGeometry(out, work.roomIn);
  return out.take();
}

