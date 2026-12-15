/**
 * The small interface the map draws through, so that a test can give it a recording fake and the game gives it a canvas (`canvasCtx`).
 * A call to `fill`, `stroke`, `fillRect` or `text` is one drawing operation; the paths are built in the caller's own units, and drawn under
 * the transform last set.
 */

/** What a path of the map is built with: the calls of a `Path2D` that the map uses. */
export interface PathLike {
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  closePath(): void;
  arc(x: number, y: number, r: number, a0: number, a1: number, anticlockwise?: boolean): void;
  rect(x: number, y: number, w: number, h: number): void;
}

export type StrokeOptions = { readonly dash?: readonly number[]; readonly cap?: "butt" | "round"; readonly alpha?: number };
export type TextOptions = {
  readonly size: number;
  readonly colour: string;
  /** The colour of the outline that keeps the words readable over any ground, or none. */
  readonly halo?: string | null;
  readonly align?: "left" | "center" | "right";
  readonly bold?: boolean;
  /** Turned about its anchor by this many radians. */
  readonly angle?: number;
};

export type Raster = { width: number; height: number; pixels: Uint8Array };

export interface MapCtx {
  raster?(r: Raster, x: number, z: number, step: number, palette: readonly number[]): void;
  newPath(): PathLike;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  fillRect(x: number, y: number, w: number, h: number, colour: string): void;
  fill(path: PathLike, colour: string, alpha?: number): void;
  stroke(path: PathLike, colour: string, width: number, options?: StrokeOptions): void;
  text(s: string, x: number, y: number, options: TextOptions): void;
  measure(s: string, size: number, bold?: boolean): number;
}

const FONT = "ui-sans-serif, system-ui, 'Segoe UI', sans-serif";

/** A canvas as the map's context. `dpr` is the device pixels to a unit of the screen transform the drawer sets (text turns about its anchor and returns to it). */
export function canvasCtx(ctx: CanvasRenderingContext2D, dpr: () => number): MapCtx {
  const images = new WeakMap<Raster, { image: HTMLCanvasElement; palette: readonly number[] }>();
  const font = (size: number, bold: boolean | undefined): string => `${bold === true ? "600 " : ""}${size}px ${FONT}`;
  return {
    newPath: () => new Path2D(),
    raster(r, x, z, step, palette) {
      const cached = images.get(r);
      const image = cached?.image ?? document.createElement("canvas");
      if (cached?.palette !== palette) {
        image.width = r.width;
        image.height = r.height;
        const surface = image.getContext("2d");
        if (!surface) return;
        const data = surface.createImageData(r.width, r.height);
        const rgba = data.data;
        for (let i = 0; i < r.pixels.length; i++) {
          const ink = r.pixels[i]!;
          if (!ink) continue;
          const rgb = palette[ink]!;
          rgba[4 * i] = rgb >> 16;
          rgba[4 * i + 1] = (rgb >> 8) & 255;
          rgba[4 * i + 2] = rgb & 255;
          rgba[4 * i + 3] = 255;
        }
        surface.putImageData(data, 0, 0);
        images.set(r, { image, palette });
      }
      const smoothing = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = false;
      // The pause map is north-up. Adjacent tiles share the same rounded
      // device pixel at each edge, even during a fractional-pixel pan.
      const m = ctx.getTransform();
      const X = (u: number): number => (Math.round(m.a * u + m.e) - m.e) / m.a;
      const Z = (v: number): number => (Math.round(m.d * v + m.f) - m.f) / m.d;
      const sx = X(x), sz = Z(z);
      ctx.drawImage(image, sx, sz, X(x + r.width * step) - sx, Z(z + r.height * step) - sz);
      ctx.imageSmoothingEnabled = smoothing;
    },
    setTransform: (a, b, c, d, e, f) => ctx.setTransform(a, b, c, d, e, f),
    fillRect(x, y, w, h, colour) {
      ctx.fillStyle = colour;
      ctx.fillRect(x, y, w, h);
    },
    fill(path, colour, alpha = 1) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = colour;
      ctx.fill(path as Path2D);
      ctx.globalAlpha = 1;
    },
    stroke(path, colour, width, o) {
      ctx.globalAlpha = o?.alpha ?? 1;
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      ctx.lineCap = o?.cap ?? "butt";
      ctx.lineJoin = "round";
      ctx.setLineDash(o?.dash === undefined ? [] : [...o.dash]);
      ctx.stroke(path as Path2D);
      if (o?.dash !== undefined) ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    },
    text(s, x, y, o) {
      const k = dpr();
      const a = o.angle ?? 0;
      if (a !== 0) ctx.setTransform(k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a), k * Math.cos(a), k * x, k * y);
      const at = a !== 0 ? { x: 0, y: 0 } : { x, y };
      ctx.font = font(o.size, o.bold);
      ctx.textAlign = o.align ?? "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      if (o.halo !== null && o.halo !== undefined) {
        ctx.strokeStyle = o.halo;
        ctx.lineWidth = Math.max(2.5, o.size * 0.3);
        ctx.strokeText(s, at.x, at.y);
      }
      ctx.fillStyle = o.colour;
      ctx.fillText(s, at.x, at.y);
      if (a !== 0) ctx.setTransform(k, 0, 0, k, 0, 0);
    },
    measure(s, size, bold) {
      ctx.font = font(size, bold);
      return ctx.measureText(s).width;
    },
  };
}

/** How many strings the map measures or draws for the first time in a frame, when it is held to it (`TextGate.max`): the first frame of a map form has hundreds of street names, and a canvas pays for each new string (its glyphs, its font) the first time. */
export const TEXT_NEW_MAX = 12;

/**
 * A context's text, held to a few new strings a frame. It remembers the width of every string it has measured (by size and weight) and which it has drawn; a string not yet measured, over `max` of them in the frame, is given a width by estimate (not kept), and one not yet
 * drawn, over `max` of them, is not drawn this frame: `deferred` says some were left, and the caller draws the frame again (the names come in over a few frames, and those already in stay). With `max` unlimited it is a plain cache.
 */
export class TextGate implements MapCtx {
  max = Infinity;
  /** Strings measured for the first time and strings drawn for the first time this frame, and whether some were left for the next. */
  measures = 0;
  fresh = 0;
  deferred = false;
  private readonly widths = new Map<string, number>();
  private readonly seen = new Set<string>();

  constructor(private readonly inner: MapCtx) {}

  /** A frame begins. */
  begin(): void {
    this.measures = 0;
    this.fresh = 0;
    this.deferred = false;
  }

  raster(r: Raster, x: number, z: number, step: number, palette: readonly number[]): void {
    this.inner.raster?.(r, x, z, step, palette);
  }
  newPath(): PathLike {
    return this.inner.newPath();
  }
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.inner.setTransform(a, b, c, d, e, f);
  }
  fillRect(x: number, y: number, w: number, h: number, colour: string): void {
    this.inner.fillRect(x, y, w, h, colour);
  }
  fill(path: PathLike, colour: string, alpha?: number): void {
    this.inner.fill(path, colour, alpha);
  }
  stroke(path: PathLike, colour: string, width: number, options?: StrokeOptions): void {
    this.inner.stroke(path, colour, width, options);
  }
  text(s: string, x: number, y: number, options: TextOptions): void {
    const key = `${options.size}|${options.bold === true ? 1 : 0}|${s}`;
    if (!this.seen.has(key)) {
      if (this.fresh >= this.max) {
        this.deferred = true;
        return;
      }
      this.fresh++;
      if (this.seen.size > 4096) this.seen.clear();
      this.seen.add(key);
    }
    this.inner.text(s, x, y, options);
  }
  measure(s: string, size: number, bold?: boolean): number {
    const key = `${size}|${bold === true ? 1 : 0}|${s}`;
    const kept = this.widths.get(key);
    if (kept !== undefined) return kept;
    if (this.measures >= this.max) {
      this.deferred = true;
      return s.length * size * 0.55;
    }
    this.measures++;
    const w = this.inner.measure(s, size, bold);
    if (this.widths.size > 4096) this.widths.clear();
    this.widths.set(key, w);
    return w;
  }
}
