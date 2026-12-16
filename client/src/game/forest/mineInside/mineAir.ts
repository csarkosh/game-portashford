/**
 * The sound of the inside of a mine: the lamps' electrical hum, dripping water and an optional third loop (`mineAirFiles.ts` names the files).
 *
 * - **When.** Only while the local player is in a mine. Nothing is fetched or decoded before the first frame in one; each file that is in the build is then fetched, decoded and started as a loop on a gain of its own, into the bus the game gives (`out`). A file
 *   that is absent, a fetch or decode that fails, or no context, leaves that loop silent and throws nothing.
 * - **The seam.** Each loop is two sources of the same buffer half a buffer apart. Each is under a window (a half sine over one buffer, looped in step with it) that is zero at its own seam and full half a buffer away, so the pair's gains swell and fall in equal power and
 *   the seam is never heard.
 * - **Levels** (linear). The hum is 0.5 of the lamps' mean level, at 0.35 away from a lamp and full under one; the drips are 0.45 and the air 0.55; all of them times the share `quiet` leaves and 0 outside a mine. A level is written only when it has moved by
 *   more than 0.01 since the last write, eased (0.05 s; 0.4 s for going in or out; 20 ms for `quiet`).
 * - **Leaving** fades the loops out, then stops and lets go of the sources `RELEASE_S` later; going back in starts them again from the decoded buffers, which are kept until `dispose`.
 * - **A frame** allocates nothing.
 */
import { CASE } from "./case.js";
import type { MineAirUrls } from "./mineAirFiles.js";

/** The route to sound the game gives: the context and the bus the mine's loops join, each null while there is none (audio not yet unlocked). */
export type MineAirDeps = {
  ctx(): AudioContext | null;
  out(): AudioNode | null;
  urls: MineAirUrls;
  fetch?: typeof fetch;
};

export type MineAir = {
  /** Once a frame: whether the player is in a mine, the lamps' mean level (0 to 1) and how near the nearest lamp is overhead (1 under it, 0 four metres or more away). */
  frame(inMine: boolean, lit: number, underLamp: number): void;
  /** The share, 0 to 1, of the mine's sound that is let through: 0 silences all of it within 20 ms. */
  quiet(share: number): void;
  /** Stops everything at once and lets the buffers go. */
  dispose(): void;
  /** What a measuring tool may read: for the hum, the drips and the air in turn, whether its file is there, how far its loading has come (0 not asked for, 1 loading, 2 decoded, 3 failed), whether it sounds, and the level last written. A copy. */
  seen(): { file: boolean; state: number; sounding: boolean; level: number }[];
};

/** How long after leaving the loops are stopped and let go (s). */
export const RELEASE_S = 1.5;
/** The time constants of a level's easing (s): an ordinary change, going in or out, and `quiet`. */
const EASE_S = 0.05;
const FADE_S = 0.4;
const QUIET_S = 0.004;
/** The smallest move of a level that is written. */
const STEP = 0.01;
/** The points in the window's table. */
const WINDOW_POINTS = 1024;

/** A loop: its file, its decoded buffer, and while it plays its nodes. */
type Bed = {
  url: string | undefined;
  /** 0 not asked for, 1 loading, 2 decoded, 3 failed. */
  state: number;
  buffer: AudioBuffer | null;
  gain: GainNode | null;
  sources: AudioBufferSourceNode[];
  seams: GainNode[];
  windows: AudioBufferSourceNode[];
  written: number;
};

const HUM = 0;
const BEDS = 3;

export function createMineAir(deps: MineAirDeps): MineAir {
  const beds: Bed[] = [deps.urls.hum, deps.urls.drips, deps.urls.air].map((url) => ({ url, state: 0, buffer: null, gain: null, sources: [], seams: [], windows: [], written: 0 }));
  let inside = false;
  let lastLit = 1;
  let lastUnder = 0;
  let share = 1;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let playing = false;
  let gone = false;
  let table: AudioBuffer | null = null;

  const targetOf = (i: number): number => {
    if (!inside) return 0;
    // The case has its own discrete acoustic events. Neither continuous
    // recording (including the room noise under the drips) belongs in it.
    if (CASE.visit) return 0;
    if (i === HUM) return 0.5 * lastLit * (0.35 + 0.65 * lastUnder) * share;
    return (i === 1 ? 0.45 : 0.55) * share;
  };

  /** Writes the levels that have moved, each eased over `ease` seconds. */
  const apply = (ease: number): void => {
    if (!playing) return;
    for (let i = 0; i < BEDS; i++) {
      const bed = beds[i] as Bed;
      const g = bed.gain;
      if (g === null) continue;
      const target = targetOf(i);
      const d = target - bed.written;
      if (d > STEP || d < -STEP || (target === 0 && bed.written !== 0)) {
        bed.written = target;
        const c = deps.ctx();
        if (c !== null) g.gain.setTargetAtTime(target, c.currentTime, ease);
      }
    }
  };

  const silence = (bed: Bed): void => {
    for (const n of bed.sources) {
      try {
        n.stop();
      } catch {
        /* never started */
      }
      n.disconnect();
    }
    for (const n of bed.windows) {
      try {
        n.stop();
      } catch {
        /* never started */
      }
      n.disconnect();
    }
    for (const n of bed.seams) n.disconnect();
    bed.gain?.disconnect();
    bed.sources = [];
    bed.windows = [];
    bed.seams = [];
    bed.gain = null;
    bed.written = 0;
  };

  /** The half sine of the window, once. */
  const windowOf = (c: AudioContext): AudioBuffer => {
    if (table === null) {
      table = c.createBuffer(1, WINDOW_POINTS, c.sampleRate);
      const data = table.getChannelData(0);
      for (let k = 0; k < WINDOW_POINTS; k++) data[k] = Math.sin((Math.PI * k) / WINDOW_POINTS);
    }
    return table;
  };

  /** Starts a decoded bed as two half-buffer-apart sources under their windows. */
  const play = (bed: Bed, c: AudioContext, out: AudioNode): void => {
    const buffer = bed.buffer;
    if (buffer === null || bed.gain !== null) return;
    const whole = buffer.duration;
    const gain = c.createGain();
    gain.gain.value = 0;
    gain.connect(out);
    bed.gain = gain;
    const win = windowOf(c);
    const t0 = c.currentTime + 0.05;
    for (let h = 0; h < 2; h++) {
      const seam = c.createGain();
      seam.gain.value = 0;
      seam.connect(gain);
      const src = c.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(seam);
      const w = c.createBufferSource();
      w.buffer = win;
      w.loop = true;
      w.playbackRate.value = win.duration / whole;
      w.connect(seam.gain);
      src.start(t0, h * 0.5 * whole);
      w.start(t0, h * 0.5 * win.duration);
      bed.sources.push(src);
      bed.windows.push(w);
      bed.seams.push(seam);
    }
  };

  /** Fetches and decodes a bed, then starts it if the player is still in the mine. */
  const load = (bed: Bed, c: AudioContext): void => {
    const url = bed.url;
    if (url === undefined) {
      bed.state = 3;
      return;
    }
    bed.state = 1;
    const get = deps.fetch ?? globalThis.fetch;
    void (async (): Promise<void> => {
      try {
        const res = await get(url);
        if (!res.ok) throw new Error("not found");
        const buffer = await c.decodeAudioData(await res.arrayBuffer());
        if (gone) return;
        bed.buffer = buffer;
        bed.state = 2;
        const out = deps.out();
        if (inside && playing && out !== null) {
          play(bed, c, out);
          apply(FADE_S);
        }
      } catch {
        bed.state = 3;
      }
    })();
  };

  /** Starts what is decoded and asks for what is not; false where there is no context or bus yet. */
  const begin = (): void => {
    const c = deps.ctx();
    const out = deps.out();
    if (c === null || out === null) return;
    playing = true;
    for (let i = 0; i < BEDS; i++) {
      const bed = beds[i] as Bed;
      if (bed.state === 0) load(bed, c);
      else if (bed.state === 2) play(bed, c, out);
    }
  };

  const release = (): void => {
    timer = null;
    if (inside) return;
    playing = false;
    for (let i = 0; i < BEDS; i++) silence(beds[i] as Bed);
  };

  /** The player went in (true) or out (false): the pending stop is cancelled or set. */
  const cross = (now: boolean): void => {
    inside = now;
    if (now) {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      begin();
    } else if (playing && timer === null) timer = setTimeout(release, RELEASE_S * 1000);
  };

  function frame(inMine: boolean, lit: number, underLamp: number): void {
    if (gone) return;
    lastLit = lit;
    lastUnder = underLamp;
    inMine = inMine && !CASE.visit;
    if (inMine !== inside) {
      cross(inMine);
      apply(FADE_S);
    } else if (inMine) {
      if (!playing) begin();
      apply(EASE_S);
    }
  }

  return {
    frame,
    seen: () => beds.map((bed) => ({ file: bed.url !== undefined, state: bed.state, sounding: bed.sources.length > 0, level: bed.written })),
    quiet(value) {
      share = value;
      apply(QUIET_S);
    },
    dispose() {
      gone = true;
      inside = false;
      playing = false;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      for (let i = 0; i < BEDS; i++) {
        const bed = beds[i] as Bed;
        silence(bed);
        bed.buffer = null;
      }
      table = null;
    },
  };
}
