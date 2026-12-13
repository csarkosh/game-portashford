/**
 * The room's geometry made off the page's thread (`insideBuild.ts`): what is posted to the worker must clone whole, and the arrays made from the clone must be the arrays made directly.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { insideArrays, insideGeometry, insideWork } from "../../src/game/town/insideGeometry.js";
import type { MeshArrays } from "../../src/game/town/meshBuilder.js";
import { buildKey, serveBuild, transferOf, type BuildReply } from "../../src/game/town/insideBuild.js";
import { insideRooms } from "../../src/sim/inside/rooms.js";
import { groundOf } from "./roomMeshes.js";

function fnv(h: number, a: ArrayBufferView): number {
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ (b[i] as number), 16777619) >>> 0;
  return h;
}

/** The counts and the digest of one set of arrays, with its panes and its outside. */
export function digest(a: (MeshArrays & { through?: MeshArrays | null; outside?: MeshArrays | null }) | null | undefined): string {
  if (a === null || a === undefined) return "none";
  const one = (m: MeshArrays | null | undefined): string => {
    if (m === null || m === undefined) return "none";
    let h = 2166136261;
    for (const arr of [m.positions, m.normals, m.colors, m.uvs, m.surface, m.indices]) h = fnv(h, arr);
    return `${m.positions.length / 3}v ${m.indices.length / 3}t ${h.toString(16)}`;
  };
  return `${one(a)} | through ${one(a.through)} | outside ${one(a.outside)}`;
}

describe("a room's work is plain data", () => {
  it("clones whole, and the arrays made from the clone are the arrays made directly (every room of two seeds)", () => {
    for (const seed of [1175766972, 6]) {
      const g = groundOf(seed);
      for (const room of insideRooms(seed)) {
        const work = insideWork(g, room, "full", true);
        const clone = structuredClone(work);
        expect(clone, `${seed}:${room.id}`).toEqual(work);
        expect(digest(insideArrays(clone)), `${seed}:${room.id}:${room.name}`).toBe(digest(insideGeometry(g, room, "full", undefined, true)));
      }
    }
  });
});

describe("serveBuild", () => {
  it("posts the arrays of the work with every typed array in the transfer list, and the same arrays as made directly", () => {
    const g = groundOf(6);
    const room = insideRooms(6)[1]!;
    const work = insideWork(g, room, "full", true);
    const posted: { reply: BuildReply; transfer: Transferable[] }[] = [];
    let t = 0;
    serveBuild({ op: "build", key: "k", work: structuredClone(work) }, (reply, transfer) => posted.push({ reply, transfer }), () => (t += 5));
    expect(posted).toHaveLength(1);
    const { reply, transfer } = posted[0]!;
    if (reply.op !== "built") throw new Error("not built");
    expect(reply.ms).toBe(5);
    expect(digest(reply.arrays)).toBe(digest(insideGeometry(g, room, "full", undefined, true)));
    expect(transfer).toEqual(transferOf(reply.arrays));
    expect(transfer.length).toBeGreaterThanOrEqual(6);
    expect(buildKey(6, room.id, "full", true)).not.toBe(buildKey(6, room.id, "full", false));
  });

  it("posts a failed reply, with the reason, when the work throws", () => {
    const posted: BuildReply[] = [];
    serveBuild({ op: "build", key: "k", work: { kind: "legacy", roomIn: null as never } }, (r) => posted.push(r), () => 0);
    expect(posted).toHaveLength(1);
    expect(posted[0]!.op).toBe("failed");
  });
});
