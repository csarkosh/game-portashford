/**
 * Measurement for the mixed coast (not part of the game): one world, one setting, in a fresh process.
 *   tsx measure/mixed.ts <seed> <on|off> <outDir> [label]
 * Writes raw-B-<seed>-<label>.json and grid-B-<seed>-<label>.f32 (and valley-B-...f32) to outDir. The setting "off" registers the same place with the foothill stage skipped (`shapeDOf`).
 * The label names the valley keep in use ("none", "wide", "narrow": the constants `FOOT_VALLEY_KEEP`, `FOOT_VALLEY_EASE` of the build measured).
 */
import "@csarkosh/engine/sim/montane";
import { registerOlympic, roadCenterXAt, roadGradeAt, valleyZAt, bridgeSpansIn, COVE_Z } from "./olympicShim.js";
import { inlandRoadAt } from "@csarkosh/engine/sim/olympic";
import { eligibleStops, spotsBehind } from "../test/townGround/footBench.js";
import { roadStartOf } from "../src/sim/town/valleyRoad.js";
import { holdFarWindow } from "../src/sim/roadside/farWalk.js";
import "@csarkosh/engine/sim/passes/elevation";
import "@csarkosh/engine/sim/passes/trees";
import "@csarkosh/engine/sim/passes/clutter";
import "@csarkosh/engine/sim/passes/cliffs";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { writeFileSync } from "node:fs";
import { registerForestHooks } from "../src/sim/forest/hooks.js";
import { registerRoadsideHooks } from "../src/sim/roadside/hooks.js";
import { PORTASHTON_PLACE, cliffKeepOf, shapeDOf } from "../src/sim/town/place.js";
import { foothillD, FOOT_REACH } from "../src/sim/town/foothill.js";
import { ensureStops } from "../src/sim/roadside/prepare.js";
import { stopsFor } from "../src/sim/roadside/lookup.js";
import { walkWindow } from "../src/sim/roadside/farWalk.js";
import { highwayVillageOf, villageOf } from "../src/sim/villages/lookup.js";
import { TIER_CUT } from "../src/sim/town/roadsideTuning.js";
import type { StopTable } from "../src/sim/roadside/stops.js";

const seed = Number(process.argv[2]);
const mode = process.argv[3] as string;
const foot = mode !== "off";
const outDir = process.argv[4] as string;
const label = process.argv[5] ?? "x";
const far = true;
const tag = `B-${seed}-${mode}-${label}`;

registerRoadsideHooks();
registerForestHooks();
registerOlympic({
  ...PORTASHTON_PLACE,
  shapeD: (s, x, z, u, uDz, base) => shapeDOf(s, x, z, u, uDz, base, foot),
  cliffKeepD: (u, uDz, z, s) => cliffKeepOf(u, uDz, z, s),
});

const roadX = (z: number): number => roadCenterXAt(seed, z);
const at = (u: number, z: number) => elevationSampleAt(seed, roadX(z) + u, z);
const grad = (s: { dx: number; dz: number }): number => Math.sqrt(s.dx * s.dx + s.dz * s.dz);
const cls = (z: number): number => {
  const f = foothillD(z, seed).v;
  return f > 0.9 ? 0 : f < 0.1 ? 2 : 1; // 0 foothill, 1 transition, 2 wall
};

/** FNV-1a over a list of doubles' bits. */
function digest(vals: ArrayLike<number>): string {
  const f = new Float64Array(1);
  const u = new Uint32Array(f.buffer);
  let h = 0x811c9dc5;
  for (let i = 0; i < vals.length; i++) {
    f[0] = vals[i] as number;
    h = Math.imul(h ^ (u[0] as number), 16777619);
    h = Math.imul(h ^ (u[1] as number), 16777619);
  }
  return (h >>> 0).toString(16);
}
function digestAny(o: unknown): string {
  const nums: number[] = [];
  const walk = (v: unknown, depth: number): void => {
    if (typeof v === "number") nums.push(v);
    else if (typeof v === "boolean") nums.push(v ? 1 : 0);
    else if (typeof v === "string") for (let i = 0; i < v.length; i++) nums.push(v.charCodeAt(i));
    else if (ArrayBuffer.isView(v)) for (let i = 0; i < (v as unknown as ArrayLike<number>).length; i++) nums.push(Number((v as unknown as ArrayLike<number>)[i]));
    else if (Array.isArray(v)) for (const e of v) walk(e, depth + 1);
    else if (v !== null && typeof v === "object" && depth < 6) for (const k of Object.keys(v)) { nums.push(k.length); walk((v as Record<string, unknown>)[k], depth + 1); }
  };
  walk(o, 0);
  return digest(nums);
}

const out: Record<string, unknown> = { seed, foot };
ensureStops(seed);

// (a) road height along z every 20 m: the grade line and the ground at the centre line.
{
  const grade: number[] = [];
  const centre: number[] = [];
  for (let z = -20000; z <= 20000; z += 20) {
    grade.push(roadGradeAt(seed, z).h);
    centre.push(at(0, z).h);
  }
  out.roadGrade = grade;
  out.roadCentre = centre;
}

// (b) the town's ground: a grid over the town.
{
  const vals: number[] = [];
  const rows: string[] = [];
  for (let z = COVE_Z - 2600; z <= COVE_Z + 2600; z += 40) {
    const row: number[] = [];
    for (let u = -500; u <= 1500; u += 40) {
      const s = at(u, z);
      row.push(s.h, s.dx, s.dz);
    }
    rows.push(digest(row));
    vals.push(...row);
  }
  out.townDigest = digest(vals);
  const near: number[] = [];
  for (let z = COVE_Z - 2100, r = 0; z <= COVE_Z + 2100; z += 40, r++) { const i0 = (z - (COVE_Z - 2600)) / 40; for (let k = 0; k < 51 * 3; k++) near.push(vals[i0 * 51 * 3 + k] as number); void r; }
  out.townDigestInner = digest(near);
  out.townRows = rows;
}

// (c) the share of steep ground 110 to 400 m from the centre line, by stretch class. Two definitions: 4 m grid in u (z every 40), and the 10 m grid of summary.md.
{
  const mk = () => [0, 1, 2].map(() => ({ n: 0, o25: 0, o35: 0, o50: 0 }));
  const g4 = mk();
  const g10 = mk();
  for (let z = -20000; z <= 20000; z += 40) {
    const c = cls(z);
    for (let u = 112; u <= 400; u += 4) {
      const g = grad(at(u, z));
      const b = g4[c] as { n: number; o25: number; o35: number; o50: number };
      b.n++; if (g > 0.25) b.o25++; if (g > 0.35) b.o35++; if (g > 0.5) b.o50++;
    }
    for (let u = 110; u <= 400; u += 10) {
      const g = grad(at(u, z));
      const b = g10[c] as { n: number; o25: number; o35: number; o50: number };
      b.n++; if (g > 0.25) b.o25++; if (g > 0.35) b.o35++; if (g > 0.5) b.o50++;
    }
  }
  out.rock4 = g4;
  out.rock10 = g10;
}

// (c2) shares in foothill stretches: 400 to 1200 m (over 0.35 and 0.5), the belt 110 to 205 m (no steeper than 0.10 and 0.08), pooled over z every 40 m with u every 4 m.
{
  const far4 = { n: 0, o35: 0, o50: 0 };
  const belt = { n: 0, le10: 0, le08: 0 };
  const farGrid: number[] = [];
  for (let z = -20000; z <= 20000; z += 40) {
    if (cls(z) !== 0) continue;
    for (let u = 404; u <= 1200; u += 8) { const sm = at(u, z); const g = grad(sm); farGrid.push(sm.h, g); far4.n++; if (g > 0.35) far4.o35++; if (g > 0.5) far4.o50++; }
    for (let u = 110; u <= 205; u += 4) { const g = grad(at(u, z)); belt.n++; if (g <= 0.1) belt.le10++; if (g <= 0.08) belt.le08++; }
  }
  out.far4 = far4;
  writeFileSync(`${outDir}/far-${tag}.f32`, Buffer.from(new Float32Array(farGrid).buffer));
  out.belt = belt;
  let cover = 0, total = 0;
  for (let z = -20000; z <= 20000; z += 20) { total++; cover += foothillD(z, seed).v; }
  out.coverage = cover / total;
}

// (d) a profile straight inland from the road at the middle of the longest foothill stretch.
{
  let best = 0, bestLo = 0, runLo = NaN;
  for (let z = -20000; z <= 20020; z += 20) {
    const inRun = z <= 20000 && foothillD(z, seed).v > 0.9;
    if (inRun && runLo !== runLo) runLo = z;
    if (!inRun && runLo === runLo) { if (z - runLo > best) { best = z - runLo; bestLo = runLo; } runLo = NaN; }
  }
  const zc = seed === -140166046 ? 18120 : bestLo + best / 2;
  const us: number[] = [];
  for (let u = 0; u <= 100; u += 20) us.push(u);
  for (let u = 200; u <= 2200; u += 100) us.push(u);
  for (const u of [110, 150, 205]) us.push(u);
  us.sort((a, b) => a - b);
  out.profile = { z: zc, run: [bestLo, bestLo + best], rows: us.map((u) => { const s = at(u, zc); return { u, h: s.h, g: grad(s) }; }) };
}

// (e) the grid of heights within 3 km of the road, for the greatest cut and rise (compared by the combiner).
{
  const hs: number[] = [];
  for (let z = -20000; z <= 20000; z += 100) for (let u = -500; u <= 3000; u += 50) hs.push(at(u, z).h);
  writeFileSync(`${outDir}/grid-${tag}.f32`, Buffer.from(new Float32Array(hs).buffer));
  out.gridN = hs.length;
}

// (f) the stops.
function tableOut(t: StopTable): Record<string, number[]> {
  const o: Record<string, number[]> = { kind: [], side: [], slot: [], z: [], tier: [], cut: [], near: [], depth: [], length: [], h0: [], f: [], elig: [] };
  for (let i = 0; i < t.n; i++) {
    o.kind!.push(t.kind[i] as number); o.side!.push(t.side[i] as number); o.slot!.push(t.slot[i] as number); o.z!.push(t.z[i] as number);
    o.tier!.push(t.tier[i] as number); o.cut!.push(t.cut[i] as number); o.near!.push(t.near[i] as number); o.depth!.push(t.depth[i] as number);
    o.length!.push(t.length[i] as number); o.h0!.push(t.h0[i] as number);
    o.f!.push(foothillD(t.z[i] as number, seed).v);
    o.elig!.push(t.kind[i] === 0 && t.side[i] === 1 && (TIER_CUT[t.tier[i] as number] as number) <= 6 ? 1 : 0);
  }
  return o;
}
const home = stopsFor(seed);
out.stops = tableOut(home);
if (far) {
  const fw: Record<string, unknown> = {};
  for (let w = -3; w <= 2; w++) {
    try { fw[String(w)] = tableOut(walkWindow(seed, w)); } catch (e) { fw[String(w)] = String(e); }
  }
  out.farStops = fw;
}
// the profile straight inland from the back of up to 6 pull-offs on the land side standing in a foothill stretch (f over 0.5), 0 to 60 m in 4 m steps.
{
  const pads: unknown[] = [];
  for (let i = 0; i < home.n && pads.length < 6; i++) {
    if (home.kind[i] !== 0 || home.side[i] !== 1) continue;
    const z = home.z[i] as number;
    if (foothillD(z, seed).v <= 0.5) continue;
    const back = (home.near[i] as number) + (home.depth[i] as number);
    const rows: { d: number; h: number; g: number }[] = [];
    for (let d = 0; d <= 60; d += 4) { const s = at(back + d, z); rows.push({ d, h: s.h, g: grad(s) }); }
    pads.push({ slot: home.slot[i], z, back, tier: home.tier[i], cut: home.cut[i], rows });
  }
  out.padProfiles = pads;
}

// (g) highway villages (the real builders, the stops' tables held first), valley villages, valleys and bridges.
{
  const hv: Record<string, unknown> = {};
  stopsFor(seed);
  for (let w = -6; w <= 6; w++) {
    try {
      for (let q = w - 1; q <= w + 1; q++) holdFarWindow(seed, q);
      const v = highwayVillageOf(seed, w) as unknown as { zLo: number; zHi: number; name: string } | null;
      hv[String(w)] = v === null ? null : { digest: digestAny(v), zLo: v.zLo, zHi: v.zHi, name: v.name, f: foothillD((v.zLo + v.zHi) / 2, seed).v };
    } catch (e) { hv[String(w)] = String(e); }
  }
  out.highwayVillages = hv;
  const vv: Record<string, unknown> = {};
  const vz: Record<string, unknown> = {};
  for (let k = -6; k <= 6; k++) {
    try { const z = valleyZAt(seed, k); vz[String(k)] = z; if (z !== null && Math.abs(z) < 21000) { const v = villageOf(seed, k); vv[String(k)] = v === null ? null : digestAny(v); } } catch (e) { vz[String(k)] = String(e); }
  }
  out.valleyZ = vz;
  out.valleyVillages = vv;
  try {
    out.bridges = bridgeSpansIn(seed, -21000, 21000).map((b) => ({ k: b.k, zA: b.zA, zB: b.zB, len: b.zB - b.zA, gradeA: b.gradeA, gradeB: b.gradeB, f: foothillD((b.zA + b.zB) / 2, seed).v }));
  } catch (e) { out.bridges = String(e); }
}

// (g2) item 3: the valley road's centre, grade and ground along its first 3,000 m, and the valley's floor grid (z within 1,800 m of the mouth, u 0 to 2,400 m), for each valley within 20 km.
{
  const roads: Record<string, unknown> = {};
  const floors: number[] = [];
  for (let k = -6; k <= 6; k++) {
    const zk = valleyZAt(seed, k);
    if (zk === null || Math.abs(zk) > 20000) continue;
    const st = roadStartOf(seed, k);
    const hs: number[] = [];
    let fMax = 0;
    if (st !== null) {
      for (let x = st.x; x <= st.x + 3000; x += 20) {
        const r = inlandRoadAt(seed, k, x);
        if (r === null) continue;
        const s2 = elevationSampleAt(seed, x, r.centreZ);
        hs.push(s2.h, s2.dx, s2.dz, r.grade, r.centreZ);
        fMax = Math.max(fMax, foothillD(r.centreZ, seed).v);
      }
    }
    roads[String(k)] = { z: zk, n: hs.length / 5, digest: digest(hs), fAlongRoadMax: fMax, fAtMouth: foothillD(zk, seed).v };
    for (let z = zk - 1800; z <= zk + 1800; z += 40) for (let u = 0; u <= 2400; u += 40) floors.push(elevationSampleAt(seed, roadX(z) + u, z).h);
  }
  out.valleyRoads = roads;
  out.floorN = floors.length;
  writeFileSync(`${outDir}/valley-${tag}.f32`, Buffer.from(new Float32Array(floors).buffer));
}

// (i) item 7: the height at u = 150 every 20 m of z across the first transition (f crossing 0.5) beyond 3 km of the cove.
{
  let zt = NaN;
  for (let z = 3000; z < 19000; z += 10) { const a = foothillD(z, seed).v, b = foothillD(z + 10, seed).v; if ((a - 0.5) * (b - 0.5) <= 0 && a !== b) { zt = z; break; } }
  const rows: { z: number; f: number; h: number; hg: number }[] = [];
  if (zt === zt) for (let z = zt - 400; z <= zt + 400; z += 20) rows.push({ z, f: foothillD(z, seed).v, h: at(150, z).h, hg: roadGradeAt(seed, z).h });
  out.transition = { zt, rows };
}

// (j) item 1: the spots behind each eligible land pull-off in a foothill stretch (4 m grid), the home table.
if (foot) {
  const res: unknown[] = [];
  for (const i of eligibleStops(home, seed)) {
    const r = spotsBehind(seed, home, i, 4);
    res.push({ i, z: home.z[i], ok: r.ok, spots: r.spots.length, reached: r.reached, level: r.level, why: r.why });
  }
  out.spotRows = res;
}

writeFileSync(`${outDir}/raw-${tag}.json`, JSON.stringify(out));
console.log("done", tag, FOOT_REACH);
