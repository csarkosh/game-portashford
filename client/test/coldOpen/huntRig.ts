import { expect } from "vitest";
import { WalkHome } from "../../src/game/coldOpen/walkHome.js";
import { emptyStage, type DirectorTown, type DirectorView } from "../../src/game/coldOpen/director.js";
import { along } from "../../src/game/coldOpen/passage.js";
import { distance } from "../../src/game/coldOpen/hunt.js";

export const SEED = 1175766972;
/** Night 1: a searcher ground at 341 to 381 m and a statue ground at 403 to 443 m, with no lantern between (the lanterns stand at 164, 321 and 463). */
export const LAYOUT = 1;

export function rig(town: DirectorTown) {
  const walk = new WalkHome(SEED, town, emptyStage(), false, 0);
  walk.planNight(LAYOUT);
  walk.opened = true;
  let path = 0;
  const view = (a: { x: number; z: number }): DirectorView => ({ eye: { x: a.x, y: town.groundAt(a.x, a.z) + 1.7, z: a.z }, inFrame: () => false });
  const step = (dt: number) => {
    const a = along(walk.route, path), b = along(walk.route, path + 1);
    walk.step({ dt, playing: true, x: a.x, z: a.z, yaw: Math.atan2(b.x - a.x, b.z - a.z), view: view(a) });
  };
  const run = (seconds: number, dt = 0.1) => { for (let t = 0; t < seconds - 1e-9; t += dt) step(dt); };
  const go = (to: number) => {
    while (Math.abs(to - path) > 10) { path += Math.sign(to - path) * 10; step(0.001); }
    path = to;
    step(0.001);
  };
  return { walk, step, run, go, lamp: (i: number) => walk.refuges[i]!.path };
}

/** The player in the first searcher ground (the second of the night), the monster aggressive and the player ready to walk on. */
export function hunted(town: DirectorTown) {
  const r = rig(town);
  r.go(r.lamp(0) - 25);
  r.run(4.5);
  r.walk.share(0, false, null, false);
  const [, g1, g2] = r.walk.grounds as [unknown, NonNullable<typeof r.walk.grounds[0]>, NonNullable<typeof r.walk.grounds[0]>];
  r.go(g1.from + 2);
  r.run(0.3);
  const st = r.walk.stalk!;
  (st as unknown as { clear: () => boolean }).clear = () => true;
  for (let p = g1.to; p >= g1.from; p -= 1) {
    const d = distance(along(r.walk.route, p), st.body!);
    if (d > 7 && d < 10) { r.go(p); break; }
  }
  for (let t = 0; t < 8 && st.mode !== "aggressive"; t += 0.05) r.step(0.05);
  expect(st.mode).toBe("aggressive");
  expect(r.walk.ground).toBe(g1);
  return { ...r, g1, g2, st };
}
