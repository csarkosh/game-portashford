import { readFileSync } from "node:fs";
import * as T from "three";
import { describe, expect, it } from "vitest";
import { stalkers, shadow } from "../../../client/src/wood/figures.ts";
import { sextonParts } from "../../../client/src/game/redhunt/sexton.ts";
import { shadeParts, EYES_AT, EYES_SIZE } from "../../../client/src/game/redhunt/shade.ts";
import { linearOf } from "../../../client/src/game/redhunt/colour.ts";

// The live recipe is the proof: three.js is imported HERE (tests only) to build the live creatures, and the pure parts must match them vertex for vertex.
// The counts below are written as arithmetic from the primitives, not pinned numbers.
const SPHERE = (14 * 10 * 2 - 14 * 2) * 3; // 14 x 10 sphere: two triangles a quad, the poles drop one each
const ROD = (8 * 2 + 8 + 8) * 3; // 8 sides (2 triangles each) and two 8-triangle caps
const HAIR_LIMBS = 224,
  HAIR_FILAMENTS = 79,
  RODS = (limbs, spans) => limbs * spans * ROD;
const TIP_RODS = (n, keep) => Array.from({ length: n }, (_, i) => i).filter((i) => i % 3 === 0 && keep(i)).length;
const everyOther = (i) => i % 2 === 0;
const all = () => true;
const counts = (keep) => ({
  body: 3 * SPHERE + RODS(Array.from({ length: HAIR_LIMBS }, (_, i) => i).filter(keep).length, 3),
  hair: RODS(Array.from({ length: HAIR_FILAMENTS }, (_, i) => i).filter(keep).length, 3) + TIP_RODS(HAIR_FILAMENTS, keep) * ROD,
});
const LEG = {
  upper: SPHERE + RODS(1, 5) + RODS(11, 3),
  lower: RODS(1, 4) + ROD + RODS(11, 3),
  hand: SPHERE + RODS(5, 2),
};

const live = stalkers(new T.MeshBasicMaterial(), 1)[0];
const liveBody = live.root.children[0];
const liveHead = liveBody.children[0];
const meshOf = (g) => g.children.find((c) => c.isMesh);
const liveParts = {
  body: meshOf(liveBody).geometry,
  cranium: liveHead.children[0].geometry,
  hair: liveHead.children[1].geometry,
};
const liveLegs = [];
for (let i = 1; i < live.root.children.length; i += 3)
  liveLegs.push({ upper: meshOf(live.root.children[i]).geometry, lower: meshOf(live.root.children[i + 1]).geometry, hand: meshOf(live.root.children[i + 2]).geometry });

const high = sextonParts("high"),
  low = sextonParts("low");

/** Indices of the entries where two arrays differ by more than the tolerance (collected, never asserted one by one). */
const offenders = (a, b, tol) => {
  const bad = [];
  if (a.length !== b.length) return [`length ${a.length} vs ${b.length}`];
  for (let i = 0; i < a.length; i++) if (!(Math.abs(a[i] - b[i]) <= tol)) bad.push(i);
  return bad.slice(0, 5);
};
const vertexCount = (p) => p.positions.length / 3;
const attr = (g, name) => g.getAttribute(name).array;

describe("the Sexton's parts against the live recipe", () => {
  it("has the vertex counts the primitives give, on the high tier", () => {
    const want = counts(all);
    expect(vertexCount(high.body)).toBe(want.body);
    expect(vertexCount(high.hair)).toBe(want.hair);
    expect(high.legs.length).toBe(6);
    const bad = [];
    for (const leg of high.legs) for (const k of ["upper", "lower", "hand"]) if (vertexCount(leg[k]) !== LEG[k]) bad.push(`${leg.side}/${leg.pair}/${k}`);
    expect(bad).toEqual([]);
  });

  it("matches the live meshes vertex for vertex (positions, normals, colours), on the high tier", () => {
    const bad = [];
    const compare = (name, part, geo) => {
      for (const [k, a, tol] of [
        ["position", part.positions, 2e-5],
        ["normal", part.normals, 2e-4],
        ["color", part.colours, 2e-5],
      ]) {
        const o = offenders(a, attr(geo, k), tol);
        if (o.length) bad.push(`${name}.${k} ${o}`);
      }
    };
    for (const k of ["body", "hair"]) compare(k, high[k], liveParts[k]);
    high.legs.forEach((leg, i) => {
      if (leg.side !== (i < 3 ? -1 : 1) || leg.pair !== (i % 3) - 1) bad.push(`order ${i}`);
      for (const k of ["upper", "lower", "hand"]) compare(`leg${i}.${k}`, leg[k], liveLegs[i][k]);
    });
    expect(bad).toEqual([]);
  });

  it("makes the skull the way the live skull is made: same vertices, UVs, indices and smooth normals", () => {
    const c = high.cranium,
      g = liveParts.cranium;
    const bad = [];
    for (const [k, a, tol] of [
      ["position", c.positions, 2e-5],
      ["normal", c.normals, 2e-3],
      ["uv", c.uvs, 2e-5],
    ]) {
      const o = offenders(a, attr(g, k), tol);
      if (o.length) bad.push(`${k} ${o}`);
    }
    if (offenders(Array.from(c.indices), Array.from(g.index.array), 0).length) bad.push("indices");
    expect(bad).toEqual([]);
  });

  it("keeps the skull's UVs in the beak texture's range (u 0.51 +- 0.2, v 0 to 1)", () => {
    const u = [],
      v = [];
    for (let i = 0; i < high.cranium.uvs.length; i += 2) {
      u.push(high.cranium.uvs[i]);
      v.push(high.cranium.uvs[i + 1]);
    }
    expect(u.filter((x) => Math.abs(x - 0.51) > 0.2)).toEqual([]);
    expect(v.filter((x) => x < 0 || x > 1)).toEqual([]);
    expect([Math.min(...v), Math.max(...v)]).toEqual([expect.closeTo(0.025, 6), 1]);
  });

  it("has the live body's bounds", () => {
    const box = (p) => {
      const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = 0; i < p.length; i += 3)
        for (let a = 0; a < 3; a++) {
          b[a] = Math.min(b[a], p[i + a]);
          b[a + 3] = Math.max(b[a + 3], p[i + a]);
        }
      return b;
    };
    const g = liveParts.body;
    g.computeBoundingBox();
    const want = [g.boundingBox.min.x, g.boundingBox.min.y, g.boundingBox.min.z, g.boundingBox.max.x, g.boundingBox.max.y, g.boundingBox.max.z];
    expect(offenders(box(high.body.positions), want, 1e-5)).toEqual([]);
  });

  it("paints every vertex a patina shade (0.7 to 1.0 of a base colour of the part), uniformly across the three channels", () => {
    // The live rule is 0.85 + 0.15 sin(...): 0.7 to 1.0. (The brief says 0.85; the live recipe is what is matched.)
    const BASES = {
      body: [0x21171a, 0x070709, 0x141416],
      hair: [0x070709, 0x6d6258],
      upper: [0x21171a, 0x141416, 0x453737],
      lower: [0x141416, 0x554640, 0x403538, 0x716960],
      hand: [0x21171a, 0x534944],
    };
    const bad = [];
    const check = (name, part, hexes) => {
      const bases = hexes.map(linearOf);
      for (let i = 0; i < part.colours.length; i += 3) {
        const ok = bases.some((b) => {
          const f = part.colours[i] / b[0];
          return f >= 0.7 - 1e-4 && f <= 1 + 1e-4 && Math.abs(part.colours[i + 1] - b[1] * f) < 1e-5 && Math.abs(part.colours[i + 2] - b[2] * f) < 1e-5;
        });
        if (!ok) bad.push(`${name}[${i / 3}]`);
      }
    };
    check("body", high.body, BASES.body);
    check("hair", high.hair, BASES.hair);
    for (const k of ["upper", "lower", "hand"]) check(k, high.legs[0][k], BASES[k]);
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it("keeps every second hair limb of both hair loops on the low tier, and nothing else changes", () => {
    const want = counts(everyOther);
    expect(vertexCount(low.body)).toBe(want.body);
    expect(vertexCount(low.hair)).toBe(want.hair);
    const bad = [];
    const same = (name, a, b) => {
      for (const k of ["positions", "normals", "colours"]) if (offenders(a[k], b[k], 0).length) bad.push(`${name}.${k}`);
    };
    same("cranium", low.cranium, high.cranium);
    low.legs.forEach((leg, i) => {
      for (const k of ["upper", "lower", "hand"]) same(`leg${i}.${k}`, leg[k], high.legs[i][k]);
    });
    // Every kept limb is the high tier's own (position, normal, colour): the body's three ovals, then high limbs 0, 2, 4, ...; the hair's limb (and tip rod) of each even i.
    const pick = (part, sizes, lead) => {
      const out = { positions: [], normals: [], colours: [] };
      let at = lead * 3;
      for (const k of Object.keys(out)) out[k].push(...part[k].subarray(0, lead * 3));
      sizes.forEach(([i, n]) => {
        if (everyOther(i)) for (const k of Object.keys(out)) out[k].push(...part[k].subarray(at, at + n * 3));
        at += n * 3;
      });
      return out;
    };
    const bodySizes = Array.from({ length: HAIR_LIMBS }, (_, i) => [i, 3 * ROD]);
    const hairSizes = Array.from({ length: HAIR_FILAMENTS }, (_, i) => [i, 3 * ROD + (i % 3 === 0 ? ROD : 0)]);
    for (const [name, sizes, lead] of [["body", bodySizes, 3 * SPHERE], ["hair", hairSizes, 0]]) {
      const want = pick(high[name], sizes, lead);
      for (const k of ["positions", "normals", "colours"]) if (offenders(low[name][k], want[k], 0).length) bad.push(`${name}.${k} kept limbs`);
    }
    expect(bad).toEqual([]);
  });

  it("hands the pose clean arrays: finite numbers, unit normals, no indices on the baked forms", () => {
    const bad = [];
    const check = (name, p) => {
      if (p.positions.length !== p.normals.length || p.positions.length !== p.colours.length) bad.push(`${name} lengths`);
      if (![...p.positions, ...p.normals, ...p.colours].every(Number.isFinite)) bad.push(`${name} finite`);
      for (let i = 0; i < p.normals.length; i += 3) {
        if (Math.abs(Math.hypot(p.normals[i], p.normals[i + 1], p.normals[i + 2]) - 1) > 1e-3) {
          bad.push(`${name} unit ${i / 3}`);
          break;
        }
      }
    };
    for (const [name, d] of [["high", high], ["low", low]]) {
      for (const k of ["body", "hair", "cranium"]) check(`${name}.${k}`, d[k]);
      for (const leg of d.legs) for (const k of ["upper", "lower", "hand"]) check(`${name}.${k}`, leg[k]);
      for (const k of ["body", "hair"]) if (d[k].indices !== null || d[k].uvs !== null) bad.push(`${name}.${k} extras`);
    }
    expect(bad).toEqual([]);
  });

  it("is the same every time", () => {
    const again = sextonParts("high");
    expect([offenders(again.body.positions, high.body.positions, 0), offenders(again.legs[5].hand.positions, high.legs[5].hand.positions, 0)]).toEqual([[], []]);
  });
});

describe("the shadow figure's parts against the live recipe", () => {
  const liveShade = shadow(new T.MeshBasicMaterial());
  const shade = shadeParts();

  it("has the vertex count the primitives give, and the live bones", () => {
    // 3 ovals + 2 spine rods + per side (2 leg rods, 3 arm rods, 1 hand oval, 5 fingers x 3 rods + 1 rib rod each, 9 strands x 3 rods)
    const want = 3 * SPHERE + 2 * ROD + 2 * (2 * ROD + 3 * ROD + SPHERE + 5 * (3 * ROD + ROD) + 9 * 3 * ROD);
    expect(vertexCount(shade.bones)).toBe(want);
    const g = meshOf(liveShade).geometry;
    const bad = [];
    for (const [k, a, tol] of [
      ["position", shade.bones.positions, 2e-5],
      ["normal", shade.bones.normals, 2e-4],
      ["color", shade.bones.colours, 2e-5],
    ]) {
      const o = offenders(a, attr(g, k), tol);
      if (o.length) bad.push(`${k} ${o}`);
    }
    expect(bad).toEqual([]);
  });

  it("puts the eye plane 0.46 x 0.246 at (0, 1.313, 0.279), facing +z, as the live plane", () => {
    const eyes = liveShade.children.find((c) => c.isMesh && c.renderOrder === 2);
    expect(EYES_SIZE).toEqual([0.46, 0.246]);
    expect(EYES_AT).toEqual([0, 1.313, 0.279]);
    const g = eyes.geometry,
      at = eyes.position;
    const want = Array.from(attr(g, "position")).map((v, i) => v + [at.x, at.y, at.z][i % 3]);
    const bad = [];
    if (offenders(shade.eyes.positions, want, 1e-6).length) bad.push("positions");
    if (offenders(shade.eyes.normals, attr(g, "normal"), 0).length) bad.push("normals");
    if (offenders(shade.eyes.uvs, attr(g, "uv"), 0).length) bad.push("uvs");
    if (offenders(Array.from(shade.eyes.indices), Array.from(g.index.array), 0).length) bad.push("indices");
    expect(bad).toEqual([]);
  });
});

describe("the creature modules", () => {
  it("never import three", () => {
    const bad = [];
    for (const f of ["form.ts", "sexton.ts", "shade.ts"]) if (/from\s+["']three/.test(readFileSync(new URL(`../../../client/src/game/redhunt/${f}`, import.meta.url), "utf8"))) bad.push(f);
    expect(bad).toEqual([]);
  });
});
