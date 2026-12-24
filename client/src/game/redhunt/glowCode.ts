/**
 * The halo card's shader text with the live gradient written into it: the six alpha stops of the live `haloTexture()` (`lamps.ts`, `HALO_STOPS`) as a piecewise-linear function of the card's radius.
 * Pure (no engine), so a test can call it on the file's text and check that every stop is in it. What is left in the text after it is the engine's own slots (`${...}`), filled where the shader is made.
 */
import { HALO_STOPS } from "./lamps.js";

/** `glowShape(r)`: the gradient's alpha at radius `r` (0 at the centre, 1 at the card's edge). */
export function glowShape(): string {
  const lines: string[] = [];
  for (let i = 1; i < HALO_STOPS.length; i++) {
    const [a, va] = HALO_STOPS[i - 1] as readonly [number, number];
    const [b, vb] = HALO_STOPS[i] as readonly [number, number];
    lines.push(`  if(r<${b.toFixed(3)}){return mix(${va.toFixed(3)},${vb.toFixed(3)},(r-${a.toFixed(3)})/${(b - a).toFixed(3)});}`);
  }
  return `fn glowShape(r:f32)->f32{\n${lines.join("\n")}\n  return 0.0;\n}`;
}

export function glowCode(body: string): string {
  return body.replaceAll("__SHAPE__", glowShape());
}

/** The engine's pieces the stages are put together with (`fill` and `onColourPath` of `game/shaders/shaderText` and `game/lite/displayCurve`, and the slots' texts), handed in so this module loads none of them. */
export type GlowTools = {
  fill(text: string, values: Record<string, string>): string;
  onColourPath(wgsl: string, linear: boolean, palette?: boolean): string;
  slots: Record<string, string>;
};

/**
 * The shader's two stages from the file's text. `chained`: the tier draws a post chain, so the stage hands on its linear colour; Low's has none, so its colour goes through the display curve on the material path.
 * The palette is never laid on, even on Low: the engine's material-path palette (`onColourPath(..., false, true)`) leaves an additive card at nothing (it was invisible at any gain); the card's colour is the lamp's own.
 */
export function glowStages(body: string, tools: GlowTools, chained: boolean): { vertex: string; fragment: string } {
  const [vertex, fragment] = glowCode(body).split("/*@fragment*/") as [string, string];
  const used = (text: string): Record<string, string> => Object.fromEntries(Object.entries(tools.slots).filter(([k]) => text.includes("${" + k + "}")));
  return { vertex: tools.fill(vertex, used(vertex)), fragment: tools.onColourPath(tools.fill(fragment, used(fragment)), chained, false) };
}
