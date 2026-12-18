import { bandPass, finish, seeded, smoothNoise, tick, whole, type Stereo } from "../game/coldOpen/sound/dsp.js";
import { voice } from "../game/forest/mineScare/voices.js";

const rate = 22050;

// One felted E4. Two strings drift against a quieter third. Stiffness
// stretches the upper modes, which die well before the sounding board.
function upright(): Stereo {
  const l = new Float64Array(8 * rate),
    r = new Float64Array(l.length);
  const random = seeded(1461);
  for (const cents of [-2.6, 0, 1.7]) {
    for (let n = 1; n <= 10; n++) {
      const f = 329.628 * 2 ** (cents / 1200) * n * Math.sqrt(1 + 0.00031 * n * n);
      const advance = (2 * Math.PI * f) / rate;
      const phase = random() * 0.44;
      const fall = Math.exp(-(0.54 + 0.115 * n + 0.022 * n * n) / rate);
      let strength = (Math.sin(n * 0.43) / n ** 1.38) * (cents === 0 ? 1 : 0.69);
      for (let i = 0; i < l.length && Math.abs(strength) > 0.00001; i++) {
        const v = strength * Math.sin(phase + advance * i);
        l[i]! += v * (1 + cents * 0.06);
        r[i]! += v * (1 - cents * 0.06);
        strength *= fall;
      }
    }
  }
  const wood = bandPass(284, 1.7, rate);
  let peak = 0;
  for (let i = 0; i < l.length; i++) {
    const t = i / rate;
    const hammer = 0.43 * tick(wood, random() * 2 - 1) * Math.exp(-22 * t);
    const attack = Math.min(1, t * 49) * Math.min(1, (l.length - i - 1) / rate);
    l[i] = attack * (l[i]! + hammer + 0.29 * (r[i - 1117] ?? 0) + 0.26 * (l[i - 2953] ?? 0));
    r[i] = attack * (r[i]! + hammer + 0.34 * (l[i - 1621] ?? 0) - 0.21 * (r[i - 3323] ?? 0));
    peak = Math.max(peak, Math.abs(l[i]!), Math.abs(r[i]!));
  }
  return finish(l, r, 0.74 / peak, rate);
}

// A section bowing close to the bridge. Desks pull apart from the same E,
// bending by different distances. No repeated attacks beneath the footsteps.
function strain(): Stereo {
  const l = new Float64Array(8 * rate),
    r = new Float64Array(l.length);
  const random = seeded(819);
  for (const [pitch, bend, pan] of [
    [82.407, -0.052, -0.17],
    [82.68, 0.019, 0.18],
    [164.41, 0.066, -0.67],
    [247.4, -0.041, 0.64],
    [329.1, 0.094, 0.31],
  ] as const) {
    const drift = smoothNoise(random, 3.1, rate),
      pressure = smoothNoise(random, 1.8, rate);
    const bridge = bandPass(1250 + random() * 840, 3.5, rate);
    let a = random() * Math.PI;
    for (let i = 0; i < l.length; i++) {
      const t = i / rate,
        u = i / l.length,
        wear = pressure();
      a += ((2 * Math.PI * pitch) / rate) * (1 + bend * u * u + 0.003 * drift());
      const contact = 0.58 + 0.24 * wear + 0.16 * Math.sin(2.9 * t + pan * 4);
      const v =
        ((Math.sin(a) +
          0.47 * Math.sin(2 * a) +
          contact *
            (0.56 * Math.sin(3 * a) +
              0.27 * Math.sin(5 * a) +
              0.15 * Math.sin(8 * a) +
              0.53 * tick(bridge, random() * 2 - 1))) *
          contact *
          82) /
        pitch;
      l[i]! += v * (1 - pan);
      r[i]! += v * (1 + pan);
    }
  }
  let peak = 0;
  for (let i = 0; i < l.length; i++) {
    const amp = Math.min(1, i / (rate * 0.68), (l.length - 1 - i) / (rate * 1.7));
    l[i]! *= amp;
    r[i]! *= amp;
    peak = Math.max(peak, Math.abs(l[i]!), Math.abs(r[i]!));
  }
  return finish(l, r, 0.8 / peak, rate);
}

// A bowed low cluster. A narrow E/F rub sits under the tritone, with
// irregular pressure changes and scraped upper partials.
function dread(): Stereo {
  const l = new Float64Array(11 * rate);
  const r = new Float64Array(l.length);
  const random = seeded(1892);
  for (const [frequency, weight, pan, bend] of [
    [41.204, 1, 0.04, -0.027],
    [43.65, 0.58, -0.22, 0.022],
    [58.27, 0.39, 0.35, -0.042],
  ] as const) {
    const rub = smoothNoise(random, 2.6, rate);
    const bow = bandPass(770 + random() * 390, 1.35, rate);
    let phase = random() * Math.PI * 2;
    for (let i = 0; i < l.length; i++) {
      const t = i / rate;
      const pressure = 0.65 + rub() * 0.27;
      const sag = 1 + bend * (t / 11) + 0.004 * Math.sin(t * 1.9 + pan);
      phase += ((2 * Math.PI * frequency) / rate) * sag;
      const edge = tick(bow, 2 * random() - 1) * 0.22;
      const signal =
        weight *
        pressure *
        (Math.sin(phase) +
          0.6 * Math.sin(2 * phase) +
          0.27 * Math.sin(3 * phase) +
          pressure * (0.18 * Math.sin(5 * phase) + 0.12 * Math.sin(7 * phase) + edge));
      l[i]! += signal * (1 - pan);
      r[i]! += signal * (1 + pan);
    }
  }
  let peak = 0;
  for (let i = 0; i < l.length; i++) {
    const swell = Math.min(1, i / (rate * 1.1), (l.length - 1 - i) / (rate * 2.4));
    l[i]! *= swell;
    r[i]! *= swell;
    peak = Math.max(peak, Math.abs(l[i]!), Math.abs(r[i]!));
  }
  return finish(l, r, 0.77 / peak, rate);
}

export function woodInstruments() {
  return { piano: upright(), strain: strain(), dread: dread(), bass: whole(voice("foundation")), bow: whole(voice("bow")) };
}
