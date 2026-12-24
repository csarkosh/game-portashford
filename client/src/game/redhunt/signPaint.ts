/**
 * Paints a `SignLayout` (`phone.ts`) on a 2D canvas and hands back its pixels: the one place in the phone that touches a canvas. The canvas is the town's (`createPaintSurface`: an offscreen
 * canvas, or a page's own where there is none). The recipe is the live game's `enamel` and plate: the ground, an inset rule, centred lettering, then specks of dirt in two colours alternately.
 * Null where there is no canvas: the sign is then drawn without its picture.
 */
import { createPaintSurface } from "../town/signPaint.js";
import type { SignLayout } from "./phone.js";

/** A generator of numbers in [0, 1) from a seed (mulberry32): the specks lie the same on every paint. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The specks' two colours, in turn (the live enamel's). */
const SPECKS = ["#170e0966", "#9976482a"] as const;

export type Painted = { pixels: Uint8Array; width: number; height: number };

export function paintSign(layout: SignLayout): Painted | null {
  const surface = createPaintSurface(layout.w, layout.h);
  if (surface === null) return null;
  const ctx = surface.ctx;
  ctx.fillStyle = layout.ground;
  ctx.fillRect(0, 0, layout.w, layout.h);
  if (layout.rule !== null) {
    const { colour, width, inset } = layout.rule;
    ctx.lineWidth = width;
    ctx.strokeStyle = colour;
    ctx.strokeRect(inset, inset, layout.w - 2 * inset, layout.h - 2 * inset);
  }
  ctx.textAlign = "center";
  for (const line of layout.lines) {
    ctx.font = line.font;
    ctx.fillStyle = line.colour;
    if (line.max === undefined) ctx.fillText(line.text, line.x, line.y);
    else ctx.fillText(line.text, line.x, line.y, line.max);
  }
  const next = rng(25);
  for (let i = 0; i < layout.specks; i++) {
    ctx.fillStyle = SPECKS[i % 2] as string;
    ctx.fillRect(layout.w * next(), layout.h * next(), next() * 5, next() * 6);
  }
  const data = ctx.getImageData(0, 0, layout.w, layout.h).data;
  return { pixels: new Uint8Array(data.buffer, data.byteOffset, data.byteLength), width: layout.w, height: layout.h };
}
