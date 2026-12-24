/**
 * The Red Hunt's sound: the spoken lines and the score, as the live game mixes them (`wood/sound.ts`: its levels, its three reflections off the wood, its limiter, the thin tone of Mum's voice down the line), on the
 * engine's bus, so the mute, the volume and the output the player chose hold here as everywhere.
 *
 * - **No wind.** The engine's bus always has its wind, rain and wildlife beds on its world's bus; the owner wants none here, so that bus is shut the moment it is made and nothing of this scene is mixed into it.
 *   What is heard joins beside it (`SoundHost.scene`).
 * - **The voices** are the live recordings, one file cut by `wood/takes.json`: a line is spoken as its caption comes up (`speech.ts` says when), a newer one takes its place, and a capture cuts it. The shadows whisper
 *   the lines captioned as theirs, from the side the nearest of them is on, and breathe close by as the live crowd does.
 * - **The score** is `wood/music.ts`, on instruments rendered in a worker behind the loading screen (`prepareRedSound`): one part for the night, one for the hunt, and the guitar over the dawn. It keeps the game's
 *   time, not the page's: a pause holds it, and it takes up where it was.
 * - **The effects** are `redEffects.ts`'s: the ring, the bell and the chain's groan, the steps, the Sexton's bellow and feet, the shadows' rise, the sites' latches,
 *   the beds (mill water, drips, the swell under the hunt, the sites', the dawn's birds) and the capture's silence, strike and cut, which the capture is handed
 *   (`RedSound.scare`) on a bus outside the limiter. There is no wind bed.
 */
import { DEFAULT_VOLUME, WORLD_OPEN_HZ, createAmbientAudio, type AmbientAudio, type SoundGame, type SoundHost } from "@csarkosh/engine/game/ambientAudio";
import { CREATURE_LINES, creatureLineUrl } from "../coldOpen/creatureLines.js";
import voice from "../../../assets/audio/wood.voice.mp3?url";
import air from "../../../assets/audio/mine.air.mp3?url";
import rain from "../../../assets/audio/mine.drips.mp3?url";
import birds from "../../../../node_modules/@csarkosh/engine/assets/audio/ambience.forest_birds.mp3?url";
import flood from "../../../../node_modules/@csarkosh/engine/assets/audio/ambience.surf_cove.mp3?url";
import { createStage, ears, profiles } from "../../mini/deviceMix.js";
import { currentMix } from "../../mini/output.js";
import { woodMusic } from "../../wood/music.js";
import { smooth } from "../../wood/region.js";
import { script, spoken, whispers } from "../../wood/story.js";
import type { Run } from "../../wood/world/run.js";
import type { Stereo } from "../coldOpen/sound/dsp.js";
import { gameSound, type GameSoundApi } from "../sound.js";
import { createEffects, type Placing } from "./redEffects.js";
import { createScoreFeed } from "./scoreFeed.js";
import type { Said } from "./speech.js";
import { redLine } from "./words.js";

const bank: Record<string, AudioBuffer> = {};
let preparing: Promise<void> | undefined;

/** Renders the instruments and decodes the voices, once for the page: called as the loading screen goes up. A part that fails is said once and left out: the hunt goes on without it. */
export function prepareRedSound(): Promise<void> {
  if (typeof AudioContext === "undefined" || typeof OfflineAudioContext === "undefined") return Promise.resolve();
  return preparing ??= Promise.all([
    instruments().catch((error: unknown) => console.warn("The hunt's score could not be made.", error)),
    voices().catch((error: unknown) => console.warn("The hunt's voices could not be loaded.", error)),
  ]).then(() => undefined);
}

/** The recordings: the voices, and the beds' (the water, the drips, the lodge's rush, the birds). One that cannot be had is said once and left out. */
async function voices(): Promise<void> {
  const decoder = new OfflineAudioContext(2, 1, 44100);
  const calls:Record<string,string>={};
  for(const i of [2,4,6,7]){
    const url=creatureLineUrl(CREATURE_LINES[i-1]!.file);
    if(url)calls["sexton"+i]=url;
  }
  await Promise.all(Object.entries({ voice, air, rain, birds, flood, ...calls }).map(async ([name, url]) => {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error("status " + response.status);
      bank[name] = await decoder.decodeAudioData(await response.arrayBuffer());
    } catch (error) {
      console.warn("The hunt's " + name + " could not be loaded.", error);
    }
  }));
}

function instruments(): Promise<void> {
  const worker = new Worker(new URL("./instruments.worker.ts", import.meta.url), { type: "module" });
  return new Promise<void>((resolve, reject) => {
    worker.onerror = reject;
    worker.onmessage = ({ data }: MessageEvent<Record<string, Stereo>>) => {
      for (const [name, s] of Object.entries(data)) {
        const buffer = new AudioBuffer({ numberOfChannels: 2, length: s.left.length, sampleRate: s.sampleRate });
        buffer.copyToChannel(s.left as Float32Array<ArrayBuffer>, 0);
        buffer.copyToChannel(s.right as Float32Array<ArrayBuffer>, 1);
        bank[name] = buffer;
      }
      resolve();
    };
  }).finally(() => worker.terminate());
}

/** The live master's level, over the engine's own volume, which it is heard under here. */
const LEVEL = 0.62 / DEFAULT_VOLUME;
/** The wood's reflections: seconds late, pan and level. */
const REFLECTIONS = [[0.109, -0.62, 0.12], [0.257, 0.52, 0.084], [0.46, 0.65, 0.053]] as const;
/** A shadow's captioned line, and how far off (m) a shadow's breath is heard. */
const WHISPER = 0.5, BREATH = 0.29, BREATH_REACH = 10;

export type RedSound = {
  /** A frame of play: what was said in it, and what is on the caption now; `rang` that the phone began to ring in it (`speech.ts`). The run's cues are read, not taken. */
  feed(run: Run, said: readonly Said[], line: string | null, yaw: number, dt: number, rang?: boolean): void;
  /** What a capture's score calls: the whole ambience cut, the strike of the one that caught the player at a level, and the strike cut off. */
  scare: { silence(): void; strike(kind: "sexton" | "shadow", level: number): void; cut(): void };
  /** A frame that is not the player's (a pause, the loading cover): everything holds. */
  hold(): void;
};
export type RedSoundApi = { redHunt: RedSound };

type Speaking = { source: AudioBufferSourceNode; level: GainNode; into: AudioNode; gain: number; start: number; end: number; began: number };

function build(host: SoundHost): RedSound & { dispose(): void } {
  const { ctx } = host;
  const stage = createStage(ctx, host.master);
  const mix = (param: AudioParam, value: number, time = 0.24): void => { param.setTargetAtTime(value, ctx.currentTime, time); };
  const bus = (to: AudioNode, level = 1): GainNode => {
    const g = ctx.createGain();
    g.gain.value = level;
    g.connect(to);
    return g;
  };
  const out = bus(host.scene, LEVEL);
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.knee.value = 8;
  limiter.ratio.value = 9;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.19;
  limiter.connect(out);
  // The strike's own bus goes straight to the output: the limiter would round off its first milliseconds and pump on its cut.
  const struck = bus(out), impact = bus(struck);
  const woods = bus(limiter), returns = bus(woods), room = bus(woods);
  stage.follow(struck.gain, "impact");
  stage.follow(room.gain, "room");
  const soft = ctx.createBiquadFilter();
  soft.frequency.value = 2150;
  soft.Q.value = -3;
  soft.connect(impact);
  const quiet = bus(soft);
  for (const [time, pan, level] of REFLECTIONS) {
    const delay = ctx.createDelay(), tone = ctx.createBiquadFilter(), side = ctx.createStereoPanner();
    delay.delayTime.value = time;
    tone.frequency.value = 3100 - time * 4100;
    side.pan.value = pan;
    returns.connect(delay).connect(tone).connect(side).connect(bus(room, level));
  }

  // The voices' tones: a thought's highs taken down, Mum through the receiver, and both closer once the call is answered.
  const closing = ctx.createGain();
  closing.connect(bus(woods, 0.76));
  closing.connect(bus(returns, 0.24));
  const filter = (type: BiquadFilterType, hz: number, to: AudioNode): BiquadFilterNode => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.connect(to);
    return f;
  };
  const thought = filter("highshelf", 2900, returns), closingThought = filter("highshelf", 2900, closing);
  thought.gain.value = closingThought.gain.value = -3.6;
  const lowTone = filter("lowpass", 3300, closing), receiver = filter("highpass", 190, lowTone);
  lowTone.Q.value = receiver.Q.value = 0.6;

  const playing = new Set<AudioBufferSourceNode>();
  /** The beds, which a new life leaves sounding. */
  const loops: AudioBufferSourceNode[] = [];
  /** A sound with a place says how far `ahead` of the facing it is, and on headphones is heard there. */
  function play(name: string, level: number, rate: number, pan: number, delay: number, to: AudioNode, placing?: Placing): GainNode | null {
    const buffer = bank[name];
    if (buffer === undefined) return null;
    const source = ctx.createBufferSource(), side = ctx.createStereoPanner(), gain = bus(to, level);
    const loop = placing?.loop === true;
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate.value = rate;
    side.pan.value = pan;
    const there = placing?.ahead === undefined || loop ? undefined : ears(ctx, source, gain);
    there?.aim(pan, placing?.ahead);
    source.connect(side).connect(there === undefined ? gain : there.flat);
    if (loop && placing?.stopAfter === undefined) loops.push(source);
    else {
      playing.add(source);
      source.onended = () => {
        playing.delete(source);
        there?.stop();
        gain.disconnect();
      };
    }
    const at = ctx.currentTime + delay;
    if (placing?.start === undefined) source.start(at);
    else source.start(at, placing.start, placing.duration);
    if (placing?.stopAfter !== undefined) source.stop(at + placing.stopAfter);
    return gain;
  }

  // The score, on the game's own seconds.
  const parts = { night: bus(returns, 0), hunt: bus(returns, 0) };
  const music = woodMusic(
    (part, name, level, rate, pan, delay) => { play(name, level, rate, pan, delay, parts[part]); },
    (part, level, seconds) => mix(parts[part].gain, level, seconds),
  );
  const score = createScoreFeed();
  let clock = 0;

  // The line being spoken: kept, so that a pause can take it up where it was.
  let speaking: Speaking | null = null;
  function speak(into: AudioNode, gain: number, start: number, end: number, delay: number): void {
    if (bank.voice === undefined || end - start < 0.02) return;
    const source = ctx.createBufferSource(), level = bus(into, gain);
    source.buffer = bank.voice;
    source.connect(level);
    const line: Speaking = { source, level, into, gain, start, end, began: ctx.currentTime + delay };
    playing.add(source);
    source.onended = () => {
      playing.delete(source);
      level.disconnect();
      if (speaking === line) speaking = null;
    };
    source.start(line.began, start, end - start);
    speaking = line;
  }
  function hush(): void {
    if (speaking === null) return;
    mix(speaking.level.gain, 0, 0.012);
    speaking.source.stop(ctx.currentTime + 0.08);
    speaking = null;
  }

  // One breath a side whatever the crowd's size: it follows the nearest shadow on that side.
  const breaths: { pan: AudioParam; gain: AudioParam; source: AudioBufferSourceNode; range: number; x: number; was: number }[] = [];
  function breathe(): void {
    if (breaths.length > 0 || bank.voice === undefined || whispers.length === 0) return;
    const first = whispers[0]!, last = whispers.at(-1)!;
    for (let side = 0; side < 2; side++) {
      const source = ctx.createBufferSource(), pan = ctx.createStereoPanner(), level = bus(woods, 0);
      source.buffer = bank.voice;
      source.loop = true;
      source.loopStart = first.start;
      source.loopEnd = last.start + last.duration + 0.45;
      source.playbackRate.value = side ? 0.93 : 1.01;
      source.connect(pan).connect(level);
      source.start(ctx.currentTime, whispers[((known?.world.seed??0)+side*5)%whispers.length]!.start + (side ? 0.53 : 0));
      breaths.push({ pan: pan.pan, gain: level.gain, source, range: BREATH_REACH, x: 0, was: 0 });
    }
  }
  /** The nearest shadow each side, and the side (-1 to 1) of the nearest of all. */
  function crowd(run: Run, yaw: number): number {
    const live = run.phase === "walk" && run.bell.active;
    if (live) breathe();
    const left = breaths[0], right = breaths[1];
    let best = Infinity, from = 0;
    if (left !== undefined && right !== undefined) left.range = right.range = BREATH_REACH;
    if (live) {
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      for (const s of run.crowd) {
        const dx = s.x - run.player.x, dz = s.z - run.player.z, d = Math.hypot(dx, dz);
        const x = (dx * cos - dz * sin) / Math.max(0.1, d);
        if (d < best) { best = d; from = x; }
        const b = x < 0 ? left : right;
        if (b === undefined || d >= b.range) continue;
        b.range = d;
        b.x = x;
      }
    }
    for (const b of breaths) {
      const level = BREATH * (1 - smooth(0.45, BREATH_REACH, b.range)) ** 2;
      if (level < 0.002 && b.was === 0) continue;
      mix(b.pan, b.x * 0.89, 0.085);
      mix(b.gain, level, live ? 0.16 : 0.045);
      b.was = level < 0.002 ? 0 : level;
    }
    return from;
  }

  const effects = createEffects({ has: (name) => bank[name] !== undefined, play, mix, now: () => ctx.currentTime, woods, returns, impact, quiet });
  let known: Run | null = null;
  let cut = false;
  let held = false;
  /** A run not heard before: a new game, or the one a capture wakes the player in. Nothing of the last one is left sounding. */
  function meet(run: Run): void {
    if (known !== null) {
      for (const source of playing) source.stop();
      playing.clear();
      for (const source of loops) source.stop();
      loops.length = 0;
      speaking = null;
      const now = ctx.currentTime;
      for (const part of [parts.night, parts.hunt]) {
        part.gain.cancelScheduledValues(now);
        part.gain.setValueAtTime(0, now);
      }
      music.reset();
      // The cut and the silence a capture made are let go: the woods open again, the strike's bus is whole.
      woods.gain.cancelScheduledValues(now);
      woods.gain.setValueAtTime(0, now);
      mix(woods.gain, 1, 0.31);
    }
    effects.reset(run);
    known = run;
    cut = false;
  }

  return {
    scare: effects.scare,
    feed(run, said, line, yaw, dt, rang = false) {
      if (held) {
        held = false;
        mix(out.gain, LEVEL, 0.05);
        if (speaking !== null) {
          const { into, gain, start, end } = speaking;
          speaking = null;
          speak(into, gain, start, end, 0.05);
        }
      }
      if (run !== known) meet(run);
      clock += dt;
      const heard = score.read(run, line, rang), near = score.near(run);
      if (bank.piano !== undefined) music.update(heard, clock, near);
      const from = crowd(run, yaw);
      if (run.phase === "caught") {
        if (!cut) {
          cut = true;
          hush();
          mix(woods.gain, 0.24, 0.065);
        }
        return;
      }
      effects.frame(run, yaw, dt, near, heard.grip, rang);
      const speech = profiles[currentMix()].speech;
      for (const cue of said) {
        const {key}=cue;
        if(key==="sexton"){
          const dx=cue.x-run.player.x,dz=cue.z-run.player.z;
          const distance=Math.max(0.1,Math.hypot(dx,dz));
          const pan=(dx*Math.cos(yaw)-dz*Math.sin(yaw))/distance;
          const ahead=(dx*Math.sin(yaw)+dz*Math.cos(yaw))/distance;
          play("sexton"+cue.clip,speech*(0.78-0.42*smooth(4,30,distance)),1,pan,0,woods,{ahead});
          continue;
        }
        const text = script[key].text;
        if (script[key].speaker === "Shadows") {
          const take = whispers.find((w) => w.text === text);
          if (take !== undefined) play("voice", WHISPER * speech, 1, from * 0.89, 0, returns, take);
          continue;
        }
        const take = spoken.get(redLine(key));
        if (take === undefined) continue;
        hush();
        const into = take.phone ? receiver : run.phase === "won" ? closingThought : thought;
        speak(into, (take.phone ? 1.28 : 0.7) * speech, take.start, take.start + take.duration, run.phase === "won" ? 0 : music.speechDelay(clock));
      }
    },
    hold() {
      if (held) return;
      held = true;
      mix(out.gain, 0, 0.03);
      if (speaking === null) return;
      // Stopped, and kept with what of it is left to say.
      const line = speaking;
      line.source.onended = () => { playing.delete(line.source); line.level.disconnect(); };
      line.source.stop(ctx.currentTime + 0.12);
      const from = line.start + Math.max(0, ctx.currentTime - line.began);
      speaking = from < line.end ? { ...line, start: from } : null;
    },
    dispose() {
      for (const source of playing) source.stop();
      playing.clear();
      for (const b of breaths) b.source.stop();
      for (const source of loops) source.stop();
      loops.length = 0;
      stage.dispose();
    },
  };
}

/** The hunt's own sound as a side of the engine's bus. */
export function redSound(): { side: ReturnType<SoundGame<RedSoundApi>>["side"]; api: RedSoundApi } {
  let made: ReturnType<typeof build> | null = null;
  return {
    side: {
      unlocked(host) {
        // The engine's beds, the wind first of them, shut before a sample of them is heard.
        (host.world as GainNode).gain.value = 0;
        host.muffle(WORLD_OPEN_HZ, 0);
        made = build(host);
      },
      disposed() {
        made?.dispose();
        made = null;
      },
    },
    api: {
      redHunt: {
        feed: (run, said, line, yaw, dt, rang) => made?.feed(run, said, line, yaw, dt, rang),
        hold: () => made?.hold(),
        // The capture is made before the sound is unlocked: these reach the sound once it is.
        scare: {
          silence: () => made?.scare.silence(),
          strike: (kind, level) => made?.scare.strike(kind, level),
          cut: () => made?.scare.cut(),
        },
      },
    },
  };
}

/** The session's bus: the game's own sounds, which the shell's side is typed to have, with the hunt's beside them. */
export function redAudio(createCtx?: () => AudioContext): AmbientAudio & GameSoundApi & RedSoundApi {
  return createAmbientAudio<GameSoundApi & RedSoundApi>(() => {
    const game = gameSound(), red = redSound();
    return {
      side: {
        unlocked(host) {
          game.side.unlocked(host);
          red.side.unlocked(host);
        },
        disposed() {
          red.side.disposed();
          game.side.disposed();
        },
      },
      api: { ...game.api, ...red.api },
    };
  }, createCtx);
}

/** The hunt's sound on a session's bus; null where the bus is another's (a test's). */
export function redSoundOf(ambient: unknown): RedSound | null {
  return (ambient as Partial<RedSoundApi> | null | undefined)?.redHunt ?? null;
}
