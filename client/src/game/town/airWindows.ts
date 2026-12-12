/**
 * A scene's red windows as lights in the air: the engine throws a shaft of light from each `AirLight` that has a size (`@csarkosh/engine/game/airLights`),
 * the shape of the window's own opening, straight out of its wall, and this builds the list from exactly the windows a scene draws red: the lit windows its light keeps (`redInScene`, thinned by a keep's
 * circle as `townWindowLight.wgsl` thins them), the never-lit ones its dark share lights (`darkGlow`, `townDarkWindows.wgsl`) and the places
 * a keep names lit red (`townForcedRed.wgsl`). Pure: no engine but the light's type.
 */
import type { AirLight } from "@csarkosh/engine/game/airLights";
import { hoursShare } from "./hours.js";
import { flankPoolSites, poolSites } from "./poolLight.js";
import { townGround, townLitWindows } from "./townGeometry.js";
import { inForced, FORCED_GLOW, keptSteps, type ForcedBox, type SceneKeep, type WindowLight } from "./townMaterial.js";
import type { LitOpening } from "./windowGeometry.js";
import { darkGlow, darkShareAt, onStepOf, redInScene } from "./windowNight.js";

/** A light's soft size where it has no opening's size to be a shaft by, metres; how far out of its wall a light stands (just clear of the glass); a lit window's strength before the look's scatter. */
export const AIR_WINDOW_RADIUS = 2.2;
export const AIR_WINDOW_OUT = 0.05;
export const AIR_WINDOW_STRENGTH = 1;

const OPENINGS = new Map<number, readonly LitOpening[]>();

/** The town's openings for a seed, made once: what `townLitWindows(townGround(seed))` gives. */
export function townOpenings(seed: number): readonly LitOpening[] {
  const kept = OPENINGS.get(seed);
  if (kept !== undefined) return kept;
  const made = townLitWindows(townGround(seed));
  OPENINGS.set(seed, made);
  return made;
}

type Made = { readonly windows: WindowLight; readonly keep: SceneKeep | null; readonly skip: number | undefined; readonly lights: AirLight[] };
/** The lights made so far, per seed; found by the identity of `windows` and `keep` (a scene's own objects, made once) and `skip`; kept for the page's life. */
const MADE = new Map<number, Made[]>();

/** Every window the scene draws red, as lights: the lit windows red under `windows` (thinned by the keep's circle where there is one), the never-lit ones the share lights, and the keep's forced places. `skip` is a building left out (home). */
export function redWindowLights(seed: number, windows: WindowLight, keep: SceneKeep | null, skip?: number): AirLight[] {
  const list = MADE.get(seed) ?? [];
  const found = list.find((m) => m.windows === windows && m.keep === keep && m.skip === skip);
  if (found !== undefined) return found.lights;
  const lights = build(seed, windows, keep, skip);
  list.push({ windows, keep, skip, lights });
  MADE.set(seed, list);
  return lights;
}

function build(seed: number, windows: WindowLight, keep: SceneKeep | null, skip: number | undefined): AirLight[] {
  const peak = Math.max(windows.colour[0], windows.colour[1], windows.colour[2]);
  const k = peak > 0 ? 1 / peak : 0;
  const [r, g, b] = [windows.colour[0] * k, windows.colour[1] * k, windows.colour[2] * k];
  // A window's light is a shaft the size of its opening (`wide`, `tall`); a place with no size given is a soft light of `AIR_WINDOW_RADIUS`.
  const make = (x: number, y: number, z: number, nx: number, nz: number, strength: number, wide?: number, tall?: number): AirLight => ({
    x: x + nx * AIR_WINDOW_OUT, y, z: z + nz * AIR_WINDOW_OUT, nx, ny: 0, nz, radius: AIR_WINDOW_RADIUS, r, g, b, strength,
    ...(wide === undefined || tall === undefined ? {} : { width: wide, height: tall }),
  });
  const forced: readonly ForcedBox[] = keep?.forced ?? [];
  const out: AirLight[] = [];
  // Under a keep, the circle sets which lit windows stay (their on-step against the kept steps); else the scene's own thinning does.
  const unthinned: WindowLight = { ...windows, litSteps: undefined };
  const share = windows.darkWindows ?? 0;
  for (const w of townOpenings(seed)) {
    if (w.building === skip) continue;
    // A window box relights the window itself, so its own light stands for it; a room box relights only the room behind, the window keeps its own.
    if (forced.some((f) => !f.room && inForced(f, w.x, w.y, w.z))) continue;
    if (w.dark === true) {
      const glow = darkGlow(w.code, keep === null ? share : darkShareAt(w.x, w.z, keep.darkOutside, keep));
      if (glow > 0) out.push(make(w.x, w.y, w.z, w.nx, w.nz, glow, w.wide, w.tall));
      continue;
    }
    const red = keep === null ? redInScene(w.code, windows) : redInScene(w.code, unthinned) && onStepOf(w.code) < keptSteps(Math.hypot(w.x - keep.x, w.z - keep.z), keep.radius, keep.litSteps);
    if (red) out.push(make(w.x, w.y, w.z, w.nx, w.nz, AIR_WINDOW_STRENGTH, w.wide, w.tall));
  }
  // A storefront's room seen through its front glass takes the film's red where the room shader does: `townRoomLight.wgsl:5` (`rooms` > 0) on the room's glow, which
  // `hoursCodeFor` (`townMaterial.ts`, the room branch) keeps by the unit's hours share at the lights hour (`hoursShareCode`: `hh` is `townOtherLight.y`, the lights hour, with the
  // film's window light on) times `townKeep.x` (`shops`). The share is `hoursShare(code, hour)` of `hours.ts`; the room is lit when it is half or more. `shops` 0 keeps no storefront lit. A corner unit's return window looks onto the same room (`flankGeometry.ts`), so `flankPoolSites` is listed too.
  const shops = windows.shops ?? 1;
  const rooms = windows.rooms ?? 0;
  if (rooms > 0 && shops !== 0 && windows.lightsHour !== undefined) {
    const ground = townGround(seed);
    for (const p of [...poolSites(ground), ...flankPoolSites(ground)]) {
      if (p.building === skip) continue;
      if (hoursShare(p.code, windows.lightsHour) * shops < 0.5) continue;
      out.push(make(p.x, p.floorY + p.windowHeight / 2, p.z, p.nx, p.nz, rooms * shops, p.halfAlong * 2, p.windowHeight));
    }
  }
  for (const f of forced) {
    const s = (f.s0 + f.s1) / 2;
    out.push(make(f.ox + f.tx * s, (f.y0 + f.y1) / 2, f.oz + f.tz * s, f.nx, f.nz, FORCED_GLOW, f.s1 - f.s0, f.y1 - f.y0));
  }
  return out;
}
