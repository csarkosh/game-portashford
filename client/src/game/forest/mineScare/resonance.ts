import { bandPass, GRAIN, highPass, large, resonator, ring, seeded, smoothNoise, tick, type Work } from "../../coldOpen/sound/dsp.js";
import { reflections, type Field } from "./mineAcoustics.js";

export const SOUNDS = ["chain", "key", "step", "strain", "fall", "draw", "seep", "runoff", "timber", "splash", "wade", "drain", "splashB", "wadeB"] as const;
export type Sound = (typeof SOUNDS)[number];

const DURATION: Record<Sound, number> = {
  chain: 2.57, key: 1.75, step: 1.51, strain: 3.14, fall: 2.83, draw: 2.22, seep: 2.74, runoff: 6.75, timber: 4.36,
  splash: 1.22, wade: 1.57, drain: 1.12, splashB: 1.22, wadeB: 1.57,
};

// Ease into the displacement and let the water settle past the next
// footfall. Unit peak and a flat start, with no sudden change of slope.
function swell(seconds: number, peak: number): number {
  const x = seconds / peak;
  return x * x * Math.exp(2 - 2 * x);
}

export function* resonance(sound: Sound, rate: number): Work<Field> {
  const key = sound === "key", step = sound === "step", timber = sound === "timber";
  const seconds = DURATION[sound];
  const length = Math.floor(rate * seconds);
  yield* large(length);
  const source = new Float32Array(length);
  const rand = seeded(7951 + SOUNDS.indexOf(sound));
  const slow = smoothNoise(rand, 2.3, rate), rough = smoothNoise(rand, 32, rate);
  const rock = bandPass(step ? 124 : 92, 2.1, rate);
  const grain = bandPass(sound === "draw" ? 890 : 687, 1.6, rate);
  const air = bandPass(3390, 1.4, rate);
  const shell = bandPass(key ? 1980 : 282, 3.7, rate);
  const throat = bandPass(468, 3.2, rate);
  const bassCut = highPass(38, .76, rate);
  // Uneven, coupled modes. A small piece of brass sheds its energy much
  // faster than the steel frame around it. Avoid a pitched three-note chime.
  const modes = (key ? [1140, 1914, 2491, 3288, 3701, 4910, 6102, 6747]
    : [127, 231, 356, 495, 824, 1031, 1713, 2094, 3328, 4225]).map((hz, i) =>
    resonator(hz, (key ? .31 : .65) / (1 + .18 * i), 1 / (1 + i * .19), rate));
  // Modes of a loaded wooden beam.
  const body = resonator(127, .44, 1, rate);
  const hollow = resonator(319, .23, .56, rate);
  const edge = resonator(711, .064, .28, rate);
  let next = 0;
  // Overlapping bubbles from a trickle falling into water. Smaller ones
  // have shorter lives and higher pitches. All three voices are reused.
  const deep = sound === "wade" || sound === "wadeB", drain = sound === "drain";
  const alternate = sound === "splashB" || sound === "wadeB";
  const boot = deep || drain || alternate || sound === "splash";
  const drops = boot || sound === "runoff" ? new Float64Array(boot ? 32 : 12) : null;
  const softness = 1 - Math.exp(-2 * Math.PI * (deep ? 1250 : 1750) / rate);
  let softened = 0;
  let drop = 0;
  let contact = 0;
  for (let start = 0; start < length; start += GRAIN) {
    const end = Math.min(length, start + GRAIN);
    for (let i = start; i < end; i++) {
      const t = i / rate;
      const white = 2 * rand() - 1;
      const low = tick(rock, white),
        mid = tick(grain, white),
        high = tick(air, white);
      const drift = slow(),
        graininess = rough();
      let dry = 0;
      if (drops) {
        // A low pressure pulse, a broken sheet around the leg, then
        // droplets falling back as the heel lifts. Deep steps displace
        // a slower, heavier mass. Only droplets follow onto dry stone.
        const lift = Math.max(0, t - (deep ? .18 : drain ? 0 : .125) - (alternate ? .035 : 0));
        const push = boot && !drain ? swell(t, (deep ? .135 : .09) + (alternate ? .016 : 0)) : 0;
        const wash = boot ? swell(lift, deep ? .164 : .125) : 0;
        const flow = boot ? .52 * push + .36 * wash : .74 + .14 * drift + .09 * graininess;
        if (i >= next && flow > .01) {
          const hz = boot ? (deep ? 210 : 330) + (deep ? 1210 : 2010)*rand()**2 : 420 + 3380 * rand() ** 2;
          drops[drop] = 0;
          drops[drop + 1] = (.15 + rand() ** 2) * flow;
          drops[drop + 2] = (2 * Math.PI * hz) / rate;
          drops[drop + 3] = Math.exp(-(boot ? 51 + .037*hz : 95 + .057*hz) / rate);
          drop = (drop + 4) % drops.length;
          const gap = boot ? .00085 + .0047*rand()**2 : .0023 + .018*rand()**2;
          next = i + Math.ceil(rate * gap / Math.max(.14, flow));
        }
        let spray = 0;
        for (let j = 0; j < drops.length; j += 4) {
          const amplitude = drops[j + 1]!;
          const angle = drops[j]!;
          dry += amplitude * Math.sin(angle) * Math.min(1, angle * .19);
          spray += amplitude;
          drops[j] = angle + drops[j + 2]! * (boot ? 1.21 - .34*amplitude : 1.14 - .16*amplitude);
          drops[j + 1] = amplitude * drops[j + 3]!;
        }
        if (boot) {
          const pressure = (low * (deep ? .85 : .47) + tick(shell, white) * .45) * push;
          const sheet = (mid * .49 + high * (deep ? .14 : .21)) * (1 + .22 * graininess);
          const water = pressure + sheet * (push + .72 * wash + spray * .12) + dry * (drain ? .54 : .38);
          // Dampen the sharp spray before the room reflections are baked.
          softened += softness * (water - softened);
          dry = softened;
        } else {
          dry += (.33 * mid + .18 * high) * (.19 * flow + spray);
          dry *= Math.min(1, t * 1.8, (seconds - t) * .7);
        }
      } else if (timber) {
        let impulse = 0;
        if (i >= next) {
          // Load, slip, catch. One long bend answered by two shorter cracks.
          const a = t < 1.61 ? t : t < 2.23 ? t - 1.61 : t - 2.23;
          const load = t < 1.61 ? Math.sin(Math.PI * t / 1.61) ** 3 : .84 * Math.exp(-a * 7);
          impulse = load * (.12 + rand() ** 3) * (rand() < .5 ? -1 : 1);
          next = i + Math.ceil(rate * (.008 + .06 * rand() * (1.2 - load)));
        }
        const b = ring(body, impulse), h = ring(hollow, impulse), e = ring(edge, impulse);
        dry = b + h + e + .12 * mid * Math.abs(h);
      } else if (key || sound === "chain") {
        let impact = 0;
        if (i >= next && t < (key ? .134 : .64)) {
          impact = (i === 0 ? 1 : (.23 + .68 * rand()) * Math.exp(-t * (key ? 21 : 3.2)));
          contact = impact;
          next = i + Math.round(rate * (key ? .014 + rand() * .028 : .012 + rand() ** 2 * .106));
        }
        let metal = 0;
        for (let j = 0; j < modes.length; j++) metal += ring(modes[j]!, impact * (j % 3 ? 1 : -.85));
        contact *= Math.exp(-(key ? 247 : 94) / rate);
        const chips = contact * (.66 * high + .48 * mid + .68 * tick(shell, white));
        const frame = key ? 0 : (.59 * low + .21 * mid) * Math.exp(-t * 6.3);
        dry = .16 * metal + chips + frame;
      } else if (step || sound === "fall") {
        // A compressed heel, then a separate grit drag. The fall has a
        // wider scatter of debris with no second copy of the main impact.
        const press = Math.min(1, t * (step ? 82 : 195)) * Math.exp(-t * (step ? 17 : 9.2));
        const drag = Math.max(0, t - (step ? .076 : .135));
        const shale = Math.min(1, drag * 38) * Math.exp(-drag * (step ? 12 : 4.6));
        const dirt = .15 + .73 * Math.max(0, graininess);
        dry = (low * 1.18 + .43 * tick(shell, white) + .15 * mid) * press
          + (.31 * mid + .103 * high + .24 * low) * dirt * shale;
      } else if (sound === "seep") {
        // A sheet of displaced water breaks up into spatter.
        const spray = Math.min(1, 56 * t) * Math.exp(-t * 3.84);
        dry = spray * (.84 * tick(shell, white) + .39 * mid + .29 * high * (.88 + .36 * graininess));
      } else if (sound === "draw") {
        // Close, uneven inhalation through a constricted throat.
        const pull = Math.min(1, t / .81);
        const gasp = Math.sin(pull * Math.PI) ** 1.74 * (.74 + .17 * drift + .12 * graininess);
        dry = gasp * (.79 * tick(throat, white) + .41 * mid + .27 * low + .11 * high);
      } else {
        // The cage under tension. Irregular rub and strain transmitted
        // through the frame, with no free-running pitched oscillator.
        const stress = Math.sin(Math.PI * Math.min(1, t / 1.87)) ** 2;
        let slip = 0;
        if (i >= next) {
          slip = (.16 + .84 * rand()) * stress;
          next = i + Math.round(rate * (.003 + rand() * .012) * (1.23 - .57 * stress));
        }
        dry = ring(body, slip) + .72 * ring(hollow, slip) + .33 * ring(edge, slip)
          + stress * (.51 * low + .18 * mid + .052 * high) * (.68 + .25 * graininess);
      }
      const fade = Math.min(1, i / (rate * .00045), (length - 1 - i) / (rate * .14));
      source[i] = fade * tick(bassCut, dry);
    }
    yield end - start;
  }
  return yield* reflections(source, rate);
}
