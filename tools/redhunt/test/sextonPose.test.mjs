import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { newSextonFrame, poseSexton, LEG_SIDE, LEG_PAIR, SEXTON_SCALE } from "../../../client/src/game/redhunt/sextonPose.ts";
import { HEAD_AT, HEAD_SCALE, sextonParts } from "../../../client/src/game/redhunt/sexton.ts";

// The live formula (`wood/figures.ts` animate().pose, `wood/view.ts` root) written out here in three's own frame (right-handed, z the rules' z negated), then
// negated into the engine's axes. No three import: the helpers below are plain rotations applied to points.
const flat = () => 0;
const slope = (x) => 0.2 * x;
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const rx = ([x, y, z], a) => [x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)];
const ry = ([x, y, z], a) => [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)];
const rz = ([x, y, z], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z];
const euler = (p, [a, b, c]) => rx(ry(rz(p, c), b), a);

/** The live pose's points for one Sexton at `at`: body origin and axes are in three's world, returned in the engine's (z negated). */
function live(at, t, stride, ground) {
  const s = 1.35;
  const rise = 1 - smooth(0, 0.82, at.age);
  const yaw = Math.PI - at.facing;
  const root = [at.x, ground(at.x, at.z) - 6 * rise, -at.z];
  const toWorld = (p) => {
    const q = ry([p[0] * s, p[1] * s, p[2] * s], yaw);
    return [root[0] + q[0], root[1] + q[1], root[2] + q[2]];
  };
  const engine = (p) => [p[0], p[1], -p[2]];
  const cycle = stride / (s * 2.66);
  const sway = Math.sin(cycle * Math.PI * 2);
  const bodyAt = [0.085 * sway, 2.29 + 0.067 * Math.cos(4 * Math.PI * cycle), 0];
  const bodyRot = [-0.09 + 0.03 * sway, 0.435 + 0.11 * Math.sin(t * 0.9), -0.07 * sway];
  const floor = ground(at.x, at.z);
  const legs = [];
  for (let n = 0; n < 6; n++) {
    const side = n < 3 ? -1 : 1, pair = (n % 3) - 1;
    const phase = (cycle + 1 + (side < 0 ? 0.5 : 0) + pair * 0.36) % 1;
    const lift = Math.max(0, -Math.sin(phase * Math.PI * 2));
    const swing = phase < 0.5 ? 0.665 - 2.66 * phase : 0.665 * Math.cos(phase * Math.PI * 2);
    const sock = euler([0.39 * side, -0.19 + pair * 0.24, pair * 0.56], bodyRot);
    const socket = [sock[0] + bodyAt[0], sock[1] + bodyAt[1], sock[2] + bodyAt[2]];
    const joint = [side * (1.34 + 0.19 * pair + 0.18 * lift + 0.094 * sway), 1.155 + 0.185 * pair + 0.29 * lift - 0.07 * side * sway, pair * 1.07 - 0.41 + 0.48 * swing];
    const foot = [side * (0.876 + 0.205 * pair), 0.28 * lift, 1.54 * pair + swing];
    const w = toWorld(foot);
    foot[1] += (ground(w[0], -w[2]) - floor) / s;
    legs.push({ socket: engine(toWorld(socket)), joint: engine(toWorld(joint)), foot: engine(toWorld(foot)), lift });
  }
  return { root: engine(root), body: engine(toWorld(bodyAt)), legs };
}

const col = (m, o, c) => [m[o + c * 4], m[o + c * 4 + 1], m[o + c * 4 + 2]];
const origin = (m, o = 0) => col(m, o, 3);
const apply = (m, o, p) => [0, 1, 2].map((r) => m[o + r] * p[0] + m[o + 4 + r] * p[1] + m[o + 8 + r] * p[2] + m[o + 12 + r]);
const near = (a, b, tol = 1e-4) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const AT = { x: 7.5, z: -3.25, facing: 1.1, age: 5 };

describe("the Sextons' pose", () => {
  it("rises from 6 m under the ground over 0.82 s of age, on flat ground and on a slope, and stands on it after", () => {
    const f = newSextonFrame();
    const bad = [];
    for (const [ground, name] of [[flat, "flat"], [slope, "slope"]]) {
      for (const [age, share] of [[0, 1], [0.41, 1 - smooth(0, 0.82, 0.41)], [0.82, 0], [3, 0]]) {
        poseSexton({ ...AT, age }, 1, 2, ground, f);
        const expected = ground(AT.x, AT.z) - 6 * share;
        if (Math.abs(f.root[13] - expected) > 1e-5) bad.push([name, age, f.root[13], expected]);
      }
    }
    expect(bad).toEqual([]);
    poseSexton({ ...AT, age: 0 }, 1, 2, flat, f);
    expect(f.root[13]).toBeCloseTo(-6, 5);
  });

  it("puts each hand on the ground at the bottom of its step (flat and 0.2 x slope), never below it, never higher than its lift", () => {
    const f = newSextonFrame();
    const bad = [];
    let planted = 0;
    for (const [ground, name] of [[flat, "flat"], [slope, "slope"]])
      for (const facing of [0, 1.1, 2.5, -2])
        for (let k = 0; k < 120; k++) {
          const stride = k * 0.11, at = { x: 7.5, z: -3.25, facing, age: 5 };
          poseSexton(at, 0.3 * k, stride, ground, f);
          const want = live(at, 0.3 * k, stride, ground);
          for (let n = 0; n < 6; n++) {
            const h = origin(f.hand, n * 16);
            const above = h[1] - ground(h[0], h[2]);
            if (above < -0.01 || above > 1.35 * 0.28 * want.legs[n].lift + 0.01) bad.push([name, facing, k, n, above]);
            if (want.legs[n].lift === 0) {
              planted++;
              if (Math.abs(above) > 0.01) bad.push([name, facing, k, n, "planted", above]);
            }
          }
        }
    expect(planted).toBeGreaterThan(500);
    expect(bad).toEqual([]);
  });

  it("spans socket to joint with upper and joint to foot with lower: the matrix's y axis is the span, its origin the start", () => {
    const f = newSextonFrame();
    const bad = [];
    for (const ground of [flat, slope])
      for (let k = 0; k < 60; k++) {
        poseSexton(AT, k * 0.37, k * 0.23, ground, f);
        for (let n = 0; n < 6; n++) {
          const o = n * 16;
          const su = origin(f.upper, o), yu = col(f.upper, o, 1), sl = origin(f.lower, o), yl = col(f.lower, o, 1);
          const foot = origin(f.hand, o);
          if (!near(sl, [su[0] + yu[0], su[1] + yu[1], su[2] + yu[2]])) bad.push(["joint", k, n]);
          if (!near([sl[0] + yl[0], sl[1] + yl[1], sl[2] + yl[2]], foot)) bad.push(["foot", k, n]);
          for (const m of [f.upper, f.lower]) {
            const x = col(m, o, 0), z = col(m, o, 2);
            // Unit-length x and z axes times the root's scale; perpendicular to y.
            if (Math.abs(Math.hypot(...x) - SEXTON_SCALE) > 1e-4 || Math.abs(Math.hypot(...z) - SEXTON_SCALE) > 1e-4) bad.push(["scale", k, n]);
            if (Math.abs(x[0] * col(m, o, 1)[0] + x[1] * col(m, o, 1)[1] + x[2] * col(m, o, 1)[2]) > 1e-3) bad.push(["square", k, n]);
          }
        }
      }
    expect(bad).toEqual([]);
  });

  it("matches the live formula's numbers at three samples (socket, joint, foot, body and root places; the head's place and size)", () => {
    const f = newSextonFrame();
    const bad = [];
    for (const [t, stride, ground, at] of [
      [0, 0, flat, { x: 0, z: 0, facing: 0, age: 9 }],
      [2.7, 3.9, slope, { x: 12, z: 5, facing: 2.2, age: 1.5 }],
      [11.3, 41.7, slope, { x: -4, z: 8.5, facing: -1.3, age: 0.3 }],
    ]) {
      poseSexton(at, t, stride, ground, f);
      const want = live(at, t, stride, ground);
      if (!near(origin(f.root), want.root)) bad.push(["root", t]);
      if (!near(origin(f.body), want.body)) bad.push(["body", t]);
      for (let n = 0; n < 6; n++) {
        const o = n * 16, w = want.legs[n];
        if (!near(origin(f.upper, o), w.socket)) bad.push(["socket", t, n]);
        if (!near(origin(f.lower, o), w.joint)) bad.push(["joint", t, n]);
        if (!near(origin(f.hand, o), w.foot)) bad.push(["foot", t, n]);
        if (!near(col(f.upper, o, 1), sub(w.joint, w.socket))) bad.push(["upper span", t, n]);
        if (!near(col(f.lower, o, 1), sub(w.foot, w.joint))) bad.push(["lower span", t, n]);
      }
      // The head: its origin is the body's matrix applied to HEAD_AT, its axes the body's turned by the head rotation, times HEAD_SCALE.
      if (!near(origin(f.head), apply(f.body, 0, HEAD_AT))) bad.push(["head at", t]);
      const hx = col(f.head, 0, 0), hy = col(f.head, 0, 1), hz = col(f.head, 0, 2);
      const by = Math.hypot(...col(f.body, 0, 1));
      for (const a of [hx, hy, hz]) if (Math.abs(Math.hypot(...a) - HEAD_SCALE * by) > 1e-4) bad.push(["head scale", t]);
    }
    expect(bad).toEqual([]);
  });

  it("keeps the head's rotation: its axes are the body's turned by the live head angles", () => {
    const f = newSextonFrame();
    const t = 4.2;
    poseSexton(AT, t, 6, flat, f);
    // The head's local +z, as the engine sees it, is the body's matrix applied to the head's direction.
    const angles = [0.49 + 0.105 * Math.sin(2.07 * t), 0.29 + 0.26 * Math.sin(t * 0.81), -0.015 + 0.14 * Math.sin(t * 0.65)];
    const local = euler([0, 0, 1], angles);
    const want = [0, 1, 2].map((r) => (f.body[r] * local[0] + f.body[4 + r] * local[1] + f.body[8 + r] * local[2]) * HEAD_SCALE);
    expect(near(col(f.head, 0, 2), want)).toBe(true);
  });

  it("maps the rules' facing to the drawn world: facing +x in the rules faces +x, facing +z faces +z, and the live game's z is negated", () => {
    const f = newSextonFrame();
    const bad = [];
    for (const [facing, dir] of [[Math.PI / 2, [1, 0]], [0, [0, 1]], [Math.PI, [0, -1]], [-Math.PI / 2, [-1, 0]]]) {
      poseSexton({ x: 2, z: 3, facing, age: 5 }, 0, 0, flat, f);
      // The front is the root's local +z; the front pair's feet are further ahead than the back pair's.
      const ahead = col(f.root, 0, 2);
      if (Math.abs(ahead[0] - 1.35 * dir[0]) > 1e-5 || Math.abs(ahead[2] - 1.35 * dir[1]) > 1e-5) bad.push(["front", facing, ahead]);
      const front = origin(f.hand, 2 * 16), back = origin(f.hand, 0), mid = origin(f.hand, 16);
      const along = (p) => (p[0] - 2) * dir[0] + (p[2] - 3) * dir[1];
      if (!(along(front) > along(mid) && along(mid) > along(back))) bad.push(["order", facing]);
      if (Math.abs(f.root[12] - 2) > 1e-6 || Math.abs(f.root[14] - 3) > 1e-6) bad.push(["place", facing]);
    }
    expect(bad).toEqual([]);
    // The head sits on the front of the body, not behind it.
    poseSexton({ x: 0, z: 0, facing: Math.PI / 2, age: 5 }, 0, 0, flat, f);
    expect(origin(f.head)[0]).toBeGreaterThan(origin(f.body)[0]);
  });

  it("has the six legs in the order of the geometry's legs", () => {
    const legs = sextonParts("low").legs;
    expect(legs.map((l) => [l.side, l.pair])).toEqual(LEG_SIDE.map((s, i) => [s, LEG_PAIR[i]]));
  });

  it("allocates nothing: it returns the frame it was given, keeps its arrays, and its source makes no object, array or closure", () => {
    const f = newSextonFrame();
    const held = [f.root, f.body, f.head, f.upper, f.lower, f.hand];
    const back = poseSexton(AT, 1, 1, flat, f);
    expect(back).toBe(f);
    expect(held.map((a, i) => a === [f.root, f.body, f.head, f.upper, f.lower, f.hand][i])).toEqual(held.map(() => true));
    const text = readFileSync(new URL("../../../client/src/game/redhunt/sextonPose.ts", import.meta.url), "utf8");
    const body = text.slice(text.indexOf("const s = SEXTON_SCALE"));
    const offenders = [...body.matchAll(/\bnew\b|\.map\(|\.slice\(|\.concat\(|\[\.\.\.|=>|\{\s*x:/g)].map((m) => m[0]);
    expect(offenders).toEqual([]);
  });
});
