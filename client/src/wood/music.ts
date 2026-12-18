import type { Hunt } from "./hunt.js";
import type { woodInstruments } from "./timbres.js";

type Voice = keyof ReturnType<typeof woodInstruments>;
type Note = readonly [gap: number, semitones: number, weight: number];
type Line = { voice: Voice; delay: number; pan: number; notes: readonly Note[] };
type Part = "night" | "hunt";
export type PlayNote = (part: Part, voice: Voice, level: number, rate: number, pan: number, delay: number) => void;

// Intervals relative to E in each register. The old bell rings at E, G and B.
// Neither the bass nor the answer repeats on the piano's clock.
const night: Line[] = [
  {
    voice: "piano",
    delay: 0.08,
    pan: -0.28,
    notes: [
      [2.83, 0, 0.137],
      [1.84, 7, 0.086],
      [7.93, 3, 0.112],
      [3.6, 2, 0.096],
      [7.2, -5, 0.088],
      [1.88, -2, 0.12],
      [5.3, 3, 0.082],
      [3.28, 7, 0.095],
      [1.63, 0, 0.13],
      [8.7, 2, 0.079],
      [4.3, -5, 0.114],
      [2.68, -2, 0.079],
      [6.26, 0, 0.119],
    ],
  },
  {
    voice: "bass",
    delay: 0,
    pan: 0.02,
    notes: [
      [9, 0, 0.071],
      [12, -5, 0.054],
      [10, -2, 0.061],
      [8.6, -4, 0.058],
      [12, 0, 0.07],
      [10, 3, 0.05],
    ],
  },
  {
    voice: "bow",
    delay: 2.36,
    pan: 0.39,
    notes: [
      [9, 7, 0.027],
      [7, 3, 0.031],
      [11, 0, 0.036],
      [8.52, 2, 0.026],
      [9, -2, 0.029],
    ],
  },
];
// Compress the fifth to a tritone and let the lower strings slide underneath.
// Overlapping bows keep the pressure up without putting a beat under running.
const hunt: Line[] = [
  {
    voice: "strain",
    delay: 0.16,
    pan: 0.05,
    notes: [
      [3.9, 0, 0.25],
      [4.45, 1, 0.197],
      [3.45, -2, 0.235],
      [4.25, 0, 0.25],
      [3.7, -1, 0.213],
    ],
  },
  {
    voice: "bass",
    delay: 0,
    pan: -0.13,
    notes: [
      [6.2, -1, 0.108],
      [6.75, -5, 0.091],
      [7.38, 0, 0.097],
      [6.1, -3, 0.085],
    ],
  },
  {
    voice: "bow",
    delay: 0.54,
    pan: 0.36,
    notes: [
      [4.94, 6, 0.074],
      [4.67, 3, 0.067],
      [5.3, 1, 0.082],
      [5.12, 7, 0.074],
      [4.68, 0, 0.072],
    ],
  },
  {
    voice: "dread",
    delay: 0.25,
    pan: 0,
    notes: [
      [6.6, 0, 0.27],
      [5.9, -1, 0.25],
      [6.4, -3, 0.28],
      [5.7, 0, 0.26],
    ],
  },
  // A high desk answers from the other side of the listener. The narrow
  // intervals come apart as the low section bends away underneath.
  {
    voice: "bow",
    delay: 1.72,
    pan: -0.53,
    notes: [
      [3.91, 13, 0.065],
      [3.3, 12, 0.073],
      [3.13, 18, 0.065],
      [3.71, 18, 0.045],
      [4.16, 19, 0.05],
    ],
  },
  {
    voice: "piano",
    delay: 2.6,
    pan: -0.4,
    notes: [
      [2.04, -6, 0.078],
      [7.7, -9, 0.089],
      [2.7, -12, 0.127],
      [8.3, -11, 0.095],
    ],
  },
];

// Start a fresh phrase at each toll. Leave the bar we just heard behind
// on the next visit, even when several hunts last exactly the same time.
export function woodMusic(play: PlayNote, level: (part: Part, value: number, seconds: number) => void) {
  let current: Part | "caught" | "ending" | undefined;
  let events: { line: Line; next: number; index: number }[] = [];
  let lastAccent = -Infinity;
  let duckUntil = 0,
    previous = -1;

  function update(h: Hunt, now: number, near: number) {
    const part = h.phase === "caught" ? "caught" : h.phase === "won" ? "ending" : h.active ? "hunt" : "night";
    if (part !== current) {
      if (part === "ending") {
        // End both ambient buses, including any tail from a recent toll.
        level("night", 0, 0.105);
        level("hunt", 0, 0.105);
      } else if (current === "night" || current === "hunt") {
        level(current, 0, part === "caught" ? 0.035 : 0.78);
      }
      current = part;
      lastAccent = -Infinity;
      previous = -1;
      duckUntil = 0;
      events = [];
      if (part === "night" || part === "hunt") {
        const visit = h.active ? h.cycle - 1 : h.cycle;
        events = (h.active ? hunt : night).map((line) => ({
          line,
          next: now + line.delay,
          index: (Math.max(0, visit) * (line.voice === "piano" ? 3 : 1)) % line.notes.length,
        }));
      }
    }
    if (part === "caught" || part === "ending") return;
    for (const cue of h.cues) {
      if (cue === "phone" || cue === "rise" || cue === "connect" || cue === "receiver")
        duckUntil = Math.max(duckUntil, now + (cue === "phone" ? 1.3 : 0.78));
    }
    // The axle and the toll need their own space. Open the score behind
    // the decaying bronze and pull it down briefly for directional tells.
    const headroom = h.warned ? 0.32 : h.sinceRing < 0.65 ? 0.24 : now < duckUntil ? 0.54 : 1;
    const speech = h.active && h.objectiveThought ? 0.72 : 1;
    const gain = Math.min(headroom, speech) * (h.active ? 1 + 0.24 * near + 0.19 * h.grip : 1);
    if (Math.abs(previous - gain) > 0.009) {
      level(part, gain, previous < 0 && h.sinceRing > 1 ? 0.08 : previous > gain ? 0.067 : h.active ? 0.49 : 0.66);
      previous = gain;
    }
    for (const event of events) {
      if (event.next > now + 0.1) continue;
      const { voice, notes, pan } = event.line;
      const [gap, pitch, volume] = notes[event.index]!;
      const delay = Math.max(0, event.next - now);
      const base = voice === "bass" || voice === "bow" ? 2 : 0;
      const answer = part === "night" && voice === "bow" ? 1 + 0.34 * h.count : 1;
      play(part, voice, volume * answer, 2 ** ((pitch + base) / 12), pan, delay);
      if (voice === "piano" || voice === "strain") lastAccent = now + delay;
      event.next = now + delay + gap;
      event.index = (event.index + 1) % notes.length;
    }
  }
  return {
    update,
    // Slip into the decay of nearby attacks, never wait for a distant beat.
    speechDelay(now: number) {
      if (current !== "night" && current !== "hunt") return 0;
      const hunt = current === "hunt";
      let accent = lastAccent;
      for (const { line, next } of events)
        if ((line.voice === "strain" || line.voice === "piano") && next - now < (hunt ? 0.11 : 0.21))
          accent = Math.max(accent, next);
      return Math.max(hunt ? 0.045 : 0.1, accent - now + (hunt ? 0.13 : 0.26));
    },
    reset() {
      current = undefined;
      events = [];
    },
  };
}
