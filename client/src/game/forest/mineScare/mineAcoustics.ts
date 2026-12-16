import { finishWork, GRAIN, highPass, large, tick, type Stereo, type Work } from "../../coldOpen/sound/dsp.js";

/** Point source and stereo room return are separate. Only the point is
 * panned. The long return is already scattered around the listener. */
export type Field = Stereo & { direct: Float32Array<ArrayBuffer> };

export function directLevel(metres: number, screened: boolean): number {
  return (screened ? .43 : 1) / (1 + .18 * Math.max(0, metres - 1));
}

export function roomLevel(metres: number, openness: number): number {
  return (.19 + .22 * openness) / (1 + .039 * metres);
}

export function cutoff(metres: number, screened: boolean): number {
  return (screened ? 1850 : 16400) / (1 + .086 * metres);
}

// Four incommensurate paths. A lossless mixing matrix scatters the energy
// between walls before absorption. The high end dies first. Render once
// per source in the same small slices as the rest of the mine sounds.
export function* reflections(source: Float32Array<ArrayBuffer>, rate: number): Work<Field> {
  yield* large(source.length);
  const left = new Float64Array(source.length), right = new Float64Array(source.length);
  const a = new Float64Array(Math.round(.0311 * rate)), b = new Float64Array(Math.round(.0413 * rate));
  const c = new Float64Array(Math.round(.0547 * rate)), d = new Float64Array(Math.round(.0709 * rate));
  const nearL = Math.round(.0117 * rate), nearR = Math.round(.0163 * rate);
  const farL = Math.round(.0281 * rate), farR = Math.round(.0237 * rate);
  const rumble = highPass(89, .72, rate);
  const damp = 1 - Math.exp(-2 * Math.PI * 4200 / rate);
  let x = 0, y = 0, z = 0, w = 0, peak = 0, dryPeak = 0;
  for (let start = 0; start < source.length; start += GRAIN) {
    const end = Math.min(source.length, start + GRAIN);
    for (let i = start; i < end; i++) {
      const sa = i % a.length, sb = i % b.length, sc = i % c.length, sd = i % d.length;
      x += damp * (a[sa]! - x);
      y += damp * (b[sb]! - y);
      z += damp * (c[sc]! - z);
      w += damp * (d[sd]! - w);
      const l = .49 * (source[i - nearL] ?? 0) - .31 * (source[i - farL] ?? 0);
      const r = .46 * (source[i - nearR] ?? 0) + .29 * (source[i - farR] ?? 0);
      const input = tick(rumble, source[i]!);
      const scatter = .5 * (x + y + z + w);
      a[sa] = input + .83 * (scatter - x);
      b[sb] = l + .81 * (scatter - y);
      c[sc] = r - .6 * input + .77 * (scatter - z);
      d[sd] = r - l + .73 * (scatter - w);
      const fade = Math.min(1, (source.length - 1 - i) / (.17 * rate));
      left[i] = fade * (l + .38 * (x + y - z - w));
      right[i] = fade * (r + .38 * (x - y - z + w));
      peak = Math.max(peak, Math.abs(left[i]!), Math.abs(right[i]!));
      dryPeak = Math.max(dryPeak, Math.abs(source[i]!));
    }
    yield end - start;
  }
  const scale = .78 / Math.max(.001, dryPeak);
  for (let start = 0; start < source.length; start += GRAIN) {
    const end = Math.min(source.length, start + GRAIN);
    for (let i = start; i < end; i++) source[i] = source[i]! * scale;
    yield end - start;
  }
  const tail = yield* finishWork(left, right, .76 / Math.max(.001, peak), rate);
  return { ...tail, direct: source };
}
