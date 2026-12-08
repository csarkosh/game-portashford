import "../../src/terrain.js";
import { writeFileSync } from "node:fs";
import { it } from "vitest";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { tablePlan } from "../../src/sim/forest/table.js";
import { minePlan } from "../../src/sim/forest/mine.js";

it("shots", () => {
  const seed = -140166046;
  const g = (x: number, z: number): number => elevationSampleAt(seed, x, z).h;
  const shots: Record<string, unknown>[] = [];
  const add = (name: string, cx: number, cz: number, eyeY: number, ax: number, ay: number, az: number, night = false): void => {
    const rise = Math.max(0, (eyeY - (g(cx, cz) + 1.7)) / 12);
    shots.push({ name, cam: { x: cx, z: cz }, rise, aim: { x: ax, y: ay, z: az }, night });
  };
  const seenT = new Set<number>();
  for (let i = 0; i < 24 && seenT.size < 3; i++) for (let j = -24; j < 24 && seenT.size < 3; j++) {
    const t = tablePlan(seed, i, j);
    if (t === null || seenT.has(t.state)) continue;
    seenT.add(t.state);
    const n = `table-s${t.state}-${i}_${j}`;
    add(`${n}-a-far`, t.x + 9 * t.fx + 5 * t.fz, t.z + 9 * t.fz - 5 * t.fx, t.top + 1.0, t.x, t.top, t.z);
    add(`${n}-b-near`, t.x - 3.2 * t.fz + 1.5 * t.fx, t.z + 3.2 * t.fx + 1.5 * t.fz, t.top + 0.9, t.x, t.top, t.z);
    add(`${n}-c-end`, t.x - 4.2 * t.fx, t.z - 4.2 * t.fz, t.top + 0.8, t.x, t.top, t.z);
    add(`${n}-n-lit45`, t.x + 40 * t.fx + 20 * t.fz, t.z + 40 * t.fz - 20 * t.fx, t.top + 1.0, t.x, t.top, t.z, true);
    add(`${n}-o-out12`, t.x + 11 * t.fx + 5 * t.fz, t.z + 11 * t.fz - 5 * t.fx, t.top + 1.0, t.x, t.top, t.z, true);
  }
  const seenM = new Set<number>();
  for (let i = 0; i < 16 && seenM.size < 3; i++) for (let j = -12; j < 12 && seenM.size < 3; j++) {
    const m = minePlan(seed, i, j);
    if (m === null || seenM.has(m.variant)) continue;
    seenM.add(m.variant);
    const n = `mine-v${m.variant}-${i}_${j}`;
    const sx = -m.fz, sz = m.fx;
    add(`${n}-a-front12`, m.x + 12 * m.fx, m.z + 12 * m.fz, m.sill + 1.2, m.x, m.sill + 1.0, m.z);
    add(`${n}-b-side`, m.x + 7 * m.fx + 6 * sx, m.z + 7 * m.fz + 6 * sz, m.sill + 1.6, m.x + 2 * m.fx, m.sill + 0.8, m.z + 2 * m.fz);
    add(`${n}-c-side2`, m.x + 6 * m.fx - 7 * sx, m.z + 6 * m.fz - 7 * sz, m.sill + 2.2, m.x + 2 * m.fx, m.sill + 0.6, m.z + 2 * m.fz);
    add(`${n}-d-apron`, m.x + 4.2 * m.fx, m.z + 4.2 * m.fz, m.sill + 1.6, m.x, m.sill + 1.0, m.z);
    add(`${n}-e-above`, m.x + 9 * m.fx + 2 * sx, m.z + 9 * m.fz + 2 * sz, m.sill + 5, m.x + 2 * m.fx, m.sill, m.z + 2 * m.fz);
    add(`${n}-n-night`, m.x + 9 * m.fx + 3 * sx, m.z + 9 * m.fz + 3 * sz, m.sill + 1.6, m.x, m.sill + 1.0, m.z, true);
  }
  writeFileSync("/Volumes/CyrusExtSSD/capesorrow-lab/forest-places/sound/shots.json", JSON.stringify(shots, null, 1));
  console.log(shots.length, [...seenT], [...seenM]);
}, 600000);
