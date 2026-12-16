import { bandPass, GRAIN, highPass, large, seeded, smoothNoise, tick, tune, type Work } from "../../coldOpen/sound/dsp.js";
import { SCARE_FPS } from "../../scare/score.js";
import { reflections, type Field } from "./mineAcoustics.js";

// The same throat at different stages of a breath. The close cuts follow
// the picture in workingScore and caught, including the held jaw and the
// break into static. Keep the bass centred and out of the diffuse return.
export const FLASH_FRAMES = { surge: 8, behind: 11, rush: 16, caught: 32, cage: 45 } as const;
export type Flash = keyof typeof FLASH_FRAMES;

export function* intrusion(name: Flash, rate: number): Work<Field> {
  const seconds = FLASH_FRAMES[name] / SCARE_FPS;
  const n = Math.round(seconds * rate);
  yield* large(n);
  const direct = new Float32Array(n);
  const rand = seeded(2903 + FLASH_FRAMES[name]);
  const cage = name === "cage", caught = name === "caught", behind = name === "behind";
  const motion = smoothNoise(rand, 8, rate), flutter = smoothNoise(rand, 44, rate);
  const chest = bandPass(181, 2.2, rate), throat = bandPass(570, 4, rate);
  const mouth = bandPass(1440, 5, rate), edge = bandPass(2750, 4, rate);
  const shear = bandPass(4170, 1.15, rate), grit = bandPass(815, 1.16, rate);
  const sub = bandPass(cage ? 49 : 59, 1.8, rate);
  const dc = highPass(29, .76, rate);
  // A higher, strained register breaks away from the low growl as
  // the mouth opens. The two pitches drift independently.
  const upper = bandPass(2260, 6.1, rate);
  let cord = 0, second = 0, strain = 0, base = 0, jitter = 1, fracture = 0;
  for (let start = 0; start < n; start += GRAIN) {
    const end = Math.min(n, start + GRAIN);
    const open = Math.min(1, start / (n * .4));
    tune(throat, 410 + 330 * open, 3.8, rate);
    tune(mouth, (behind ? 1510 : 1130) + 310 * open, 5.3, rate);
    for (let i = start; i < end; i++) {
      const t = i / rate, u = i / n;
      const gravel = 2 * rand() - 1, breath = 2 * rand() - 1;
      const rough = flutter(), pull = motion();
      // An unvoiced intake opens onto two irregular glottal pulse trains.
      // Keep the lower register under the human vowel, even on small speakers.
      const hz = (behind ? 163 : caught ? 119 : cage ? 105 : 137)
        * (1 + .23 * Math.sin(u * 3.9) + .08 * pull + .036 * rough);
      cord += hz * jitter / rate;
      second += (.51 + .03 * pull) * hz / rate;
      if (cord >= 1) {
        cord -= 1;
        jitter = .84 + .32 * rand();
      }
      if (second >= 1) second -= 1;
      const fold = Math.exp(-cord * 23) - .24 * Math.exp(-cord * 4.8);
      const lower = Math.exp(-second * 31) - .16 * Math.exp(-second * 5);
      const effort = Math.min(1, t * 14) * Math.max(0, 1 - u*u);
      strain += (behind ? 388 : caught ? 302 : 266) * (1 + effort * .43 + .08 * rough + .09 * pull) / rate;
      if (strain >= 1) strain -= 1;
      const breakUp = Math.exp(-strain * 15) - .22 * Math.exp(-strain * 3.4);
      const air = .055 + .08 * Math.abs(rough);
      const excitation = fold + .79 * lower + breath * air + breakUp * effort * .54;
      const scream = tick(upper, breakUp) * effort;
      const body = tick(chest, excitation), vowel = tick(throat, excitation);
      const fray = tick(mouth, excitation), hiss = tick(edge, excitation);
      const scrape = tick(shear, gravel), crunch = tick(grit, gravel);
      const rasp = .54 * body + .65 * vowel + .49 * fray + .22 * hiss + .31 * scream;
      const clamp = caught && t > 15 / SCARE_FPS && t < 19 / SCARE_FPS;
      const torn = cage ? Math.max(0, (u - .54) * 2.1) : clamp ? .81 : .14;
      // Abrupt friction as the frame tears, then a single sustained cry.
      // The final image disintegrates into a wider band of crushed noise.
      fracture += (crunch - fracture) * (clamp ? .018 : .42);
      const crack = Math.exp(-42 * t) * (.71 * scrape + .74 * crunch);
      const jaw = Math.min(1, t * 38) * (1 - .3 * u) * (.95 + .14 * rough);
      const cry = Math.tanh(2.04 * rasp + .19 * fracture) * jaw * (1 - .55 * torn);
      const tear = (.38 * scrape + .51 * crunch) * (.045 + .58 * torn) * jaw;
      // The pressure wave blooms just after contact. A shorter second
      // harmonic carries its weight on speakers without a deep bass response.
      base += 2 * Math.PI * ((cage ? 43 : 51) + 27 * Math.exp(-t * 28)) / rate;
      const weight = (.74 * Math.sin(base) + .29 * Math.sin(2 * base + .35) + .27 * tick(sub, breath))
        * Math.min(1, t * 55) * (Math.exp(-5.2 * t) + .16);
      const release = Math.min(1, (n - 1 - i) / (rate * (caught ? .27 : cage ? .145 : .043)));
      const amp = Math.min(1, i / (.002 * rate)) * release * release * (3 - 2 * release);
      direct[i] = amp * tick(dc, Math.tanh(.75 * crack + weight + cry + tear));
    }
    yield end - start;
  }
  return yield* reflections(direct, rate);
}
