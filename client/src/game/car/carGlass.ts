/**
 * The glass of a car someone is in, seen from outside: the shops' glass (`townBlur.ts`), so the cabin and whoever sits in it are seen
 * out of focus, as a shop's room is through its window. On a tier whose renderer keeps the frame as the opaque draws left it (the
 * engine's `behind`), the pane is an opaque draw after the break (`afterBreak`): it reads the cabin from the kept frame, blurred by how
 * far behind the glass each place is, with the shops' taps, glow and haze over a cabin's own distances (`CAR_BLUR_FROM`, `CAR_BLUR_FULL`, `CAR_BLUR_M`, `CAR_LINE_FULL`),
 * lays its own lit colour (the file's tint, the dust, the sky's reflection) over it by the glass's alpha, and writes the whole pixel and
 * its own depth. The frame's alpha says how much of the lines behind it the pane hides, as a shop's pane's does.
 *
 * A car no one is in keeps its blended glass (`carParts.ts`): an empty cabin, as it was. The code is in `shaders/carGlass*.wgsl`.
 */
import type { MaterialPlugin, PluginUniformBlock } from "@babylonjs/lite";
import { FRAME_BLOCK, FRAME_PROJECTION_NAME } from "@csarkosh/engine/game/lite/frameBlock";
import { BLUR_MAX_PX, BLUR_MAX_PX_LOW, GLOW, HAZE, HAZE_BY, HAZE_SHARE, ROOM_GAIN_LOW, ROOM_GAMMA_LOW, TAPS, TAPS_LOW, type FrameBehind } from "../town/townBlur.js";
import defsSource from "./shaders/carGlassDefs.wgsl?raw";
import blurSource from "./shaders/carGlassBlur.wgsl?raw";
import composeSource from "./shaders/carGlassCompose.wgsl?raw";

const f = (n: number): string => n.toFixed(4);

/**
 * A cabin's distances, not a shop's. Whoever sits in a car is 0.3 to 0.9 m behind its glass, where a shop's numbers (soft from 0.25 m,
 * whole by 1.3 m, a 0.45 m disc) leave them all but sharp and their ink outline whole: so the blur starts at the glass and is whole by
 * `CAR_BLUR_FULL`, over a disc a head's width can still be told through. The lines behind the glass are taken away by degrees to none at
 * `CAR_LINE_FULL`, so a rider (0.4 to 0.5 m in) keeps about half of their outline: a light line round a soft shape, as a shop's room keeps
 * one round whoever stands at its counter. With no line at all, a rider is lost in the cabin's dark.
 */
export const CAR_BLUR_FROM = 0.03;
export const CAR_BLUR_FULL = 0.45;
export const CAR_BLUR_M = 0.07;
export const CAR_BLUR_M_LOW = 0.06;
export const CAR_LINE_FULL = 0.9;
export const CAR_LINE_EASE = 1.0;
/**
 * The dark's floor on what is read of the cabin: a read is lifted to `CAR_NIGHT_FLOOR * sqrt(read)` where it is darker than that, which keeps
 * the order of dark things (a figure against its seat and the far window) and leaves alone anything brighter than the floor's crossing
 * (`CAR_NIGHT_FLOOR` squared: 0.0144 linear), so a day's cabin is untouched and a night's shows its riders faintly. The low tier reads the
 * display's colour, whose dark is brighter, by its own floor.
 */
export const CAR_NIGHT_FLOOR = 0.12;
export const CAR_NIGHT_FLOOR_LOW = 0.34;

/** The blur's code for a tier, its numbers written in. */
export function carGlassBlurCode(low: boolean): string {
  const taps = low ? TAPS_LOW : TAPS;
  return blurSource
    .replaceAll("__P__", `${FRAME_BLOCK}.${FRAME_PROJECTION_NAME}`)
    .replaceAll("__BLUR_FROM__", f(CAR_BLUR_FROM))
    .replaceAll("__BLUR_FULL__", f(CAR_BLUR_FULL))
    .replaceAll("__LINE_FULL__", f(CAR_LINE_FULL))
    .replaceAll("__LINE_EASE__", f(CAR_LINE_EASE))
    .replaceAll("__NIGHT_FLOOR__", f(low ? CAR_NIGHT_FLOOR_LOW : CAR_NIGHT_FLOOR))
    .replaceAll("__BLUR_MAX_PX__", f(low ? BLUR_MAX_PX_LOW : BLUR_MAX_PX))
    .replaceAll("__BLUR_M__", f(low ? CAR_BLUR_M_LOW : CAR_BLUR_M))
    // The disc turns by pixel and, off the low tier, by frame (which the renderer's blending of frames in time smooths); the low tier has no such blending.
    .replaceAll("__TURN_CLOCK__", low ? "0.0" : `${FRAME_BLOCK}.moteClock`)
    .replaceAll("__TAPS__", String(taps))
    .replaceAll("__TAPS_F__", taps.toFixed(1))
    .replaceAll("__LOW__", low ? "1.0" : "0.0")
    .replaceAll("__ROOM_GAMMA_LOW__", f(ROOM_GAMMA_LOW))
    .replaceAll("__ROOM_GAIN_LOW__", f(ROOM_GAIN_LOW))
    .replaceAll("__GLOW__", f(GLOW))
    .replaceAll("__HAZE_SHARE__", f(HAZE_SHARE))
    .replaceAll("__HAZE_BY__", f(HAZE_BY))
    .replaceAll("__HAZE__", `vec3<f32>(${HAZE.map(f).join(",")})`);
}

/** The plugin a driven car's glass wears after the vehicle's own (which makes its colour and alpha), where the frame behind the glass is kept. */
export function carGlassPlugin(behind: FrameBehind, shared: PluginUniformBlock, low = false): MaterialPlugin {
  const blur = carGlassBlurCode(low);
  return {
    name: "CarGlass",
    priority: 210,
    getFragmentDirectives: () => "diagnostic(off,derivative_uniformity);",
    getCustomCode: (stage) =>
      stage === "fragment" ? { CUSTOM_FRAGMENT_DEFINITIONS: defsSource, CUSTOM_FRAGMENT_BEFORE_LIGHTS: blur, CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: composeSource } : {},
    getUniformBlocks: () => [shared],
    getSamplers: () => [{ texture: "carKept", sampler: "carKeptSmp" }, { texture: "carKeptDepth", sampleType: "unfilterable-float" as const }],
    bindTextures(out) {
      out.push({ texture: behind.colour() }, { texture: behind.depth(), sampler: false });
    },
  };
}
