import { COLD_MIX, FINISH_SPAN, dbGain, finishCurve } from "../game/coldOpen/coldMix.js";
import { renderAir } from "../game/coldOpen/sound/air.js";
import { BLAST_JOIN, renderBlast } from "../game/coldOpen/sound/blast.js";
import { renderCrack } from "../game/coldOpen/sound/crack.js";
import { whole, type Stereo } from "../game/coldOpen/sound/dsp.js";
import { renderRoar } from "../game/coldOpen/sound/roar.js";
import { renderShriek } from "../game/coldOpen/sound/shriek.js";
import { renderHit } from "../game/coldOpen/sound/sting.js";
import { intrusion } from "../game/forest/mineScare/intrusion.js";

// Print both episodes' instruments into one stereo buffer in the worker.
// Every layer starts on the same sample, even on a late picture frame.
export function renderStrike(kind: "sexton" | "shadow"): Stereo {
  const crowd = kind === "shadow";
  const seed = crowd ? 7357 : 9981;
  const rate = 48000;
  const mix = COLD_MIX;
  const crack = renderCrack(rate, seed);
  const hit = renderHit(rate, seed);
  const roar = renderRoar(rate, seed);
  const air = renderAir(rate, seed);
  const shriek = renderShriek(rate, seed);
  const blast = renderBlast(rate, seed);
  // Stretch the mine's direct pressure wave and its scattered return
  // together. The Sexton's lower register hangs on after the picture tears.
  const field = whole(intrusion(crowd ? "rush" : "caught", crowd ? 56000 : 68000));
  const curve = finishCurve();
  const drive = dbGain(mix.finishDrive) / FINISH_SPAN;
  const gain = {
    crack: dbGain(mix.crack),
    hit: dbGain(mix.hit + mix.hitUnderRoar),
    roar: dbGain(mix.roarIn),
    air: dbGain(mix.air),
    shriek: dbGain(mix.shriek - (crowd ? 0 : 3)),
    blast: dbGain(mix.blast),
  };
  const join = Math.round(rate * (1 - BLAST_JOIN));
  function channel(ear: "left" | "right") {
    const out = new Float32Array(rate * 1.5);
    for (let i = 0; i < out.length; i++) {
      const source =
        (crack[ear][i] ?? 0) * gain.crack +
        (hit[ear][i] ?? 0) * gain.hit +
        (roar[ear][i] ?? 0) * gain.roar +
        (air[ear][i] ?? 0) * gain.air +
        (shriek[ear][i] ?? 0) * gain.shriek +
        (field.direct[i] ?? 0) * 0.49 +
        (field[ear][i] ?? 0) * 0.17 +
        (blast[ear][i - join] ?? 0) * gain.blast;
      // Same transfer curve as the cold open. Leave space at the end
      // for the hard cut to black, with no second strike or echo taps.
      const index = (0.5 + 0.5 * Math.max(-1, Math.min(1, source * drive))) * (curve.length - 1);
      const a = Math.min(Math.floor(index), curve.length - 2);
      const shaped = curve[a]! + (curve[a + 1]! - curve[a]!) * (index - a);
      const release = Math.min(1, (out.length - 1 - i) / (rate * 0.26));
      out[i] = shaped * release * release;
    }
    return out;
  }
  return { left: channel("left"), right: channel("right"), sampleRate: rate };
}
