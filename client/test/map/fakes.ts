/** What the map's tests draw into and read: a context that records, and a window and document that stand in for a page's. */
import type { MapCtx, PathLike, TextOptions } from "../../src/game/map/mapCtx.js";

export type Drawn = { kind: "fill" | "stroke"; colour: string; alpha: number; width: number; arcs: { x: number; y: number; r: number }[]; matrix: number[]; /** The points the path was given (x, z pairs, as moveTo and lineTo). */ pts: number[] };

/** A word as it was drawn: where, and as what (`o.angle` is there for a street's name only). */
export type Word = { s: string; x: number; y: number; o: TextOptions };

export type Rec = { rasters: number; drawn: Drawn[]; fillsDrawn: { colour: string; alpha: number }[]; rectColours: string[]; fills: number; strokes: number; rects: number; texts: string[]; words: Word[]; transforms: number; paths: number };

/** A recording `MapCtx`: it counts the drawing operations (`ops`) and keeps the words drawn. */
export class RecordingCtx implements MapCtx {
  rec: Rec = { rasters: 0, drawn: [], fillsDrawn: [], rectColours: [], fills: 0, strokes: 0, rects: 0, texts: [], words: [], transforms: 0, paths: 0 };
  /** Throws on the next drawing operation (a fault in the map). */
  failNext = false;
  get ops(): number {
    return this.rec.rasters + this.rec.fills + this.rec.strokes + this.rec.rects + this.rec.texts.length;
  }
  reset(): void {
    this.rec = { rasters: 0, drawn: [], fillsDrawn: [], rectColours: [], fills: 0, strokes: 0, rects: 0, texts: [], words: [], transforms: 0, paths: 0 };
  }
  private check(): void {
    if (this.failNext) throw new Error("the context failed");
  }
  newPath(): PathLike {
    this.rec.paths++;
    const arcs: { x: number; y: number; r: number }[] = [];
    const pts: number[] = [];
    return { arcs, pts, moveTo: (x: number, y: number) => void pts.push(x, y), lineTo: (x: number, y: number) => void pts.push(x, y), closePath: () => undefined, arc: (x: number, y: number, r: number) => void arcs.push({ x, y, r }), rect: () => undefined } as PathLike;
  }
  /** The transform last set (a, b, c, d, e, f). */
  matrix: number[] = [1, 0, 0, 1, 0, 0];
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void {
    this.matrix = [a, b, c, d, e, f];
    this.rec.transforms++;
  }
  raster(): void {
    this.check();
    this.rec.rasters++;
  }
  fillRect(x: number, y: number, w: number, h: number, colour: string): void {
    void [x, y, w, h];
    this.check();
    this.rec.rects++;
    this.rec.rectColours.push(colour);
  }
  fill(path: PathLike, colour: string, alpha = 1): void {
    this.check();
    this.rec.fills++;
    this.rec.drawn.push({ kind: "fill", colour, alpha, width: 0, arcs: (path as unknown as { arcs: { x: number; y: number; r: number }[] }).arcs.slice(), matrix: this.matrix.slice(), pts: (path as unknown as { pts: number[] }).pts.slice() });
    this.rec.fillsDrawn.push({ colour, alpha });
  }
  stroke(path: PathLike, colour: string, width: number, o?: { alpha?: number }): void {
    this.check();
    this.rec.strokes++;
    this.rec.drawn.push({ kind: "stroke", colour, alpha: o?.alpha ?? 1, width, arcs: (path as unknown as { arcs: { x: number; y: number; r: number }[] }).arcs.slice(), matrix: this.matrix.slice(), pts: (path as unknown as { pts: number[] }).pts.slice() });
  }
  text(s: string, x = 0, y = 0, o: TextOptions = { size: 11, colour: "" }): void {
    this.check();
    this.rec.texts.push(s);
    this.rec.words.push({ s, x, y, o });
  }
  /** How many strings were measured (a test's count of what the map paid the canvas for). */
  measures = 0;
  measure(s: string, size: number, bold?: boolean): number {
    void bold;
    this.measures++;
    return s.length * size * 0.55;
  }
}
