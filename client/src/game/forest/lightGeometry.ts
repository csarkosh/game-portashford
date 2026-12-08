/**
 * A forest light drawn (`lights.ts` is which places have one and where): a mesh of a few quads of its own, laid over what is already there, lit by the town's night code so that the shader turns it on at dusk and off at dawn and by
 * day it is what the town's lit windows and lamp lenses are by day (the glass of the place, as the static meshes already have it). Nothing registers it but the stream (`placeParts.ts`).
 *
 * - **A cabin's window:** one pane the size of the glass inside the frame, 6 cm out from the wall's face, which is 3 cm proud of the far form's dark quad (3 cm out) and 11 cm in front of the near form's glass, clear of the frame
 *   and the mullions. A pane is a lens (a glow of 1 or more, `CABIN_GLOW`) of a saturated warm orange (`PANE_COLOUR`): the shader shows it as dull grey glass by day and adds the colour times the glow at night.
 * - **A camp's lantern:** a six-sided lens round the glass body, 1.5 cm proud of it at the flats, with the glow of a porch light (`PORCH_GLOW`, a lens: 1 or more): the shader shows a lens as dull grey glass by day, lit at night.
 * - **A table's lamp:** a six-sided lens round the lamp's glass chimney (12 cm across and 22 cm tall, so that it shows across a glade), 1.2 cm proud of it, with a tower's glow (`TOWER_GLOW`) and the camp lantern's hours.
 * - **A tower's cab:** a pane over each window bay that is not behind a closed shutter, 6 cm out from the cab's wall (3 cm proud of the far form's band), glow `TOWER_GLOW` (1.2, a lens too).
 *
 * No word, symbol or figure on any of them, no silhouette: plain panes. All in the standing layer, with the night code `nightCode(0, UNTIL_DAWN)` (the earliest on-step, off at dawn).
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { TOWER_HEIGHT } from "../../sim/forest/tower.js";
import { MeshBuilder, type Rgb, type Vec3 } from "../town/meshBuilder.js";
import { UNTIL_DAWN, nightCode } from "../town/hours.js";
import { withMat } from "../town/materials.js";
import { PORCH, PORCH_GLOW } from "../town/windowNight.js";
import type { PartArrays } from "../town/streamedPart.js";
import { cabinWindow } from "./cabinGeometry.js";
import { LANTERN_GLASS_Y0, LANTERN_GLASS_Y1 } from "./campGeometry.js";
import { LAMP_GLASS_R, LAMP_GLASS_Y0, LAMP_GLASS_Y1 } from "./tableGeometry.js";
import type { ForestLight } from "./lights.js";
import { BAND_HI, BAND_LO, BAND_OUT, cabBays, cabSidePoint, towerWorld } from "./towerGeometry.js";

/** The code of every light: on from the first on-step (half an hour before dusk) until dawn. */
export const LIGHT_CODE = nightCode(0, UNTIL_DAWN);
/** The glows: a cabin's pane, a tower's, and a camp's lens (a porch light's). */
export const CABIN_GLOW = 1.1;
export const TOWER_GLOW = 1.2;
export const CAMP_GLOW = PORCH_GLOW;
/** A pane's colour: a saturated warm orange (by day, being a lens, it is dull grey glass; by night, times its glow, it is the light). */
export const PANE_COLOUR: Rgb = [1, 0.5, 0.14];
/** How far a pane stands out from the wall's face, metres: 3 cm proud of the far form's dark quad, which is 3 cm out. */
export const PANE_OUT = 0.06;
/** How far a pane stands proud of the far form's dark quad or band. */
export const PANE_PROUD = 0.03;
/** A lens's circumradius round the lantern's glass body (its corners are 7.1 cm from the middle; a hexagon of 8.5 has its flats at 7.4). */
export const LENS_R = 0.085;
export const LENS_SIDES = 6;
/** The table lamp's lens: a hexagon whose flats are 1.2 cm over the chimney's own (a hexagon of circumradius `LAMP_GLASS_R` has flats at 0.866 of it), so about 13 cm across the flats. */
export const LAMP_LENS_R = (LAMP_GLASS_R * 0.866 + 0.012) / 0.866;

/** A pane: four corners, hint out. */
function pane(m: MeshBuilder, mx: number, mz: number, ax: number, az: number, nx: number, nz: number, half: number, y0: number, y1: number, out: number): void {
  const px = mx + nx * out;
  const pz = mz + nz * out;
  const c = (s: number, y: number): Vec3 => [px + ax * half * s, y, pz + az * half * s];
  m.poly([c(-1, y0), c(1, y0), c(1, y1), c(-1, y1)], [nx, 0, nz], PANE_COLOUR);
}

function cabinPane(m: MeshBuilder, light: ForestLight): void {
  const w = cabinWindow(light.cabin as NonNullable<ForestLight["cabin"]>);
  withMat("painted", () => m.withHours(LIGHT_CODE, () => m.withGlow(CABIN_GLOW, () => pane(m, w.x, w.z, w.ax, w.az, w.nx, w.nz, w.half, w.y0, w.y1, PANE_OUT))));
}

function campLens(m: MeshBuilder, light: ForestLight): void {
  const y0 = light.y - (LANTERN_GLASS_Y1 - LANTERN_GLASS_Y0) / 2 - 0.01;
  const h = LANTERN_GLASS_Y1 - LANTERN_GLASS_Y0 + 0.02;
  withMat("painted", () =>
    m.withHours(LIGHT_CODE, () =>
      m.withGlow(CAMP_GLOW, () => {
        m.cylinder(light.x, light.z, y0, LENS_R, h, LENS_SIDES, PORCH.colour, PORCH.colour);
        // The underside, so that a lens seen from below is shut.
        const ring: Vec3[] = [];
        for (let k = 0; k < LENS_SIDES; k++) {
          const a = (k / LENS_SIDES) * Math.PI * 2;
          ring.push([light.x + Math.cos(a) * LENS_R, y0, light.z + Math.sin(a) * LENS_R]);
        }
        m.poly(ring, [0, -1, 0], PORCH.colour);
      }),
    ),
  );
}

function tableLens(m: MeshBuilder, light: ForestLight): void {
  const y0 = light.y - (LAMP_GLASS_Y1 - LAMP_GLASS_Y0) / 2 - 0.01;
  const h = LAMP_GLASS_Y1 - LAMP_GLASS_Y0 + 0.02;
  withMat("painted", () =>
    m.withHours(LIGHT_CODE, () =>
      m.withGlow(TOWER_GLOW, () => {
        m.cylinder(light.x, light.z, y0, LAMP_LENS_R, h, LENS_SIDES, PORCH.colour, PORCH.colour);
        const ring: Vec3[] = [];
        for (let k = 0; k < LENS_SIDES; k++) {
          const a = (k / LENS_SIDES) * Math.PI * 2;
          ring.push([light.x + Math.cos(a) * LAMP_LENS_R, y0, light.z + Math.sin(a) * LAMP_LENS_R]);
        }
        m.poly(ring, [0, -1, 0], PORCH.colour);
      }),
    ),
  );
}

function towerPanes(m: MeshBuilder, light: ForestLight): void {
  const p = light.tower as NonNullable<ForestLight["tower"]>;
  const top = p.base + TOWER_HEIGHT;
  withMat("painted", () =>
    m.withHours(LIGHT_CODE, () =>
      m.withGlow(TOWER_GLOW, () => {
        for (let k = 0; k < 4; k++) {
          const state = p.shutters[k] as number;
          // A closed shutter is a board over the glass: nothing to see through.
          if (state === 1) continue;
          cabBays(k === p.doorSide).forEach(([u0, u1], bi) => {
            // The one hanging by a hinge covers the first bay's glass.
            if (state === 2 && bi === 0) return;
            const [na, nb] = cabSidePoint(k, 0, 1);
            const at = (u: number, y: number): Vec3 => {
              const [a, b] = cabSidePoint(k, u, BAND_OUT + PANE_PROUD);
              return towerWorld(p, a, b, top + y);
            };
            const y0 = BAND_LO + 0.03;
            const y1 = BAND_HI - 0.08;
            const hint: Vec3 = [p.fx * na - p.fz * nb, 0, p.fz * na + p.fx * nb];
            m.poly([at(u0, y0), at(u1, y0), at(u1, y1), at(u0, y1)], hint, PANE_COLOUR);
          });
        }
      }),
    ),
  );
}

/** One light's arrays: a few quads in the standing layer, whatever the distance (there is one level of detail). */
export function lightArrays(light: ForestLight): PartArrays {
  const m = new MeshBuilder();
  if (light.kind === 1) cabinPane(m, light);
  else if (light.kind === 2) campLens(m, light);
  else if (light.kind === 4) tableLens(m, light);
  else towerPanes(m, light);
  return { solid: m.vertices > 0 ? m.take() : null, flat: null };
}

/** One light's arrays in the scheduler's slices (it is built in one: a few quads). */
export function* lightSlices(light: ForestLight): Slices<PartArrays> {
  const arrays = lightArrays(light);
  if (sliceDue()) yield;
  return arrays;
}
