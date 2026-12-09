/**
 * Writes the shelter's and the post's meshes as OBJ files to look at, to the lab folder (`/Volumes/CyrusExtSSD/capesorrow-lab/forest-places/trailheads/obj/`, made if absent, nothing removed): `shelter-<state>.obj` for one shelter of each state, near, and
 * `shelter-far-<state>.obj`, and `post.obj`, each moved so the site (or the post's foot) is the origin in x and z, with `v x y z r g b` (the flat colour), normals and faces. Where the folder cannot be made (the disk is not mounted) it only checks the writer on the meshes in memory.
 */
import "../../src/terrain.js";
import { existsSync, mkdirSync, writeFileSync } from "./labFs.js";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { shelterArrays, type MeshArrays } from "../../src/game/forest/shelterGeometry.js";
import { trailKitOf } from "../../src/game/forest/trailKit.js";
import { postArrays } from "../../src/game/forest/trailPostGeometry.js";
import { shelterPlan } from "../../src/sim/forest/shelter.js";
import { heldWindows } from "../../src/sim/roadside/lookup.js";
import { trailWorlds } from "./trails.js";

const DIR = "/Volumes/CyrusExtSSD/capesorrow-lab/forest-places/trailheads/obj";

/** The OBJ text of a mesh, moved so that `(ox, oz)` is the origin in x and z. */
function objOf(a: MeshArrays, ox: number, oz: number): string {
  const out: string[] = [];
  const n = a.positions.length / 3;
  for (let i = 0; i < n; i++) out.push(`v ${((a.positions[i * 3] as number) - ox).toFixed(4)} ${(a.positions[i * 3 + 1] as number).toFixed(4)} ${((a.positions[i * 3 + 2] as number) - oz).toFixed(4)} ${(a.colors[i * 4] as number).toFixed(3)} ${(a.colors[i * 4 + 1] as number).toFixed(3)} ${(a.colors[i * 4 + 2] as number).toFixed(3)}`);
  for (let i = 0; i < n; i++) out.push(`vn ${(a.normals[i * 3] as number).toFixed(4)} ${(a.normals[i * 3 + 1] as number).toFixed(4)} ${(a.normals[i * 3 + 2] as number).toFixed(4)}`);
  for (let t = 0; t < a.indices.length; t += 3) {
    const f = [0, 1, 2].map((k) => (a.indices[t + k] as number) + 1);
    out.push(`f ${f.map((i) => `${i}//${i}`).join(" ")}`);
  }
  return out.join("\n") + "\n";
}

describe("the trail's OBJ files", () => {
  it("writes one shelter of each state, near and far, and one post", () => {
    let ok = true;
    try {
      mkdirSync(DIR, { recursive: true });
    } catch {
      ok = false;
    }
    ok = ok && existsSync(DIR);
    const worlds = trailWorlds();
    for (const st of [0, 1, 2] as const) {
      const w = worlds.find((q) => q.recs.some((r) => shelterPlan(r).state === st)) as (typeof worlds)[number];
      const rec = w.recs.find((r) => shelterPlan(r).state === st) as (typeof w.recs)[number];
      const plan = shelterPlan(rec);
      for (const lod of [0, 1] as const) {
        const text = objOf(shelterArrays(plan, lod).solid as MeshArrays, plan.x, plan.z);
        expect(text.startsWith("v ")).toBe(true);
        if (ok) writeFileSync(join(DIR, lod === 0 ? `shelter-${st}.obj` : `shelter-far-${st}.obj`), text);
      }
    }
    const w0 = worlds[0] as (typeof worlds)[number];
    const kit = trailKitOf(w0.recs[0] as (typeof w0.recs)[number], heldWindows(w0.seed)[0]!);
    const text = objOf(postArrays(kit.post).solid as MeshArrays, kit.post.x, kit.post.z);
    expect(text.startsWith("v ")).toBe(true);
    if (ok) writeFileSync(join(DIR, "post.obj"), text);
  }, 120_000);
});
