/**
 * The cold open's side wired on a host that stands in for the engine's, for the tests that drive it frame by frame (`visitSide.test.ts`,
 * `openingSide.test.ts`): the input's sampler keeps a look the side may set (`setLook`) and the mouse moves, a command is the side's filter
 * of a sample, the HUD and the scene's sound log what they are asked, and the camera stands at her eye facing her look.
 */
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { WALK_SIDE } from "../../src/game.js";
import { coldSoundCues, type ColdBeat, type SceneBeat } from "../../src/game/coldOpen/coldCues.js";
import { COLD_MIX } from "../../src/game/coldOpen/coldMix.js";
import { CREATURE_LINES } from "../../src/game/coldOpen/creatureLines.js";
import { createColdOpenSide, type SceneDirector } from "../../src/game/coldOpen/coldSide.js";
import { herParts } from "../../src/game/coldOpen/herVoice.js";
import type { ColdOpening } from "../../src/game/coldOpen/coldWorld.js";
import { emptyStage, pinholeView } from "../../src/game/coldOpen/director.js";
import { HER_LINES } from "../../src/game/coldOpen/herLines.js";
import type { LookTarget } from "../../src/game/coldOpen/lookSteer.js";
import type { VisitBeat } from "../../src/game/coldOpen/visits.js";
import { newRide } from "../../src/sim/car/rules.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { newInside } from "../../src/sim/inside/rooms.js";
import type { WalkState, Walker } from "../../src/sim.js";
import { TITLE_LOOK } from "../../src/titleLook.js";

export const FPS = 60;
export const DT = 1 / FPS;
export const EYE = 1.6;
export const ASPECT = 16 / 9;

export type Log = string[];

/** The creature's files ring on after their peak at this share of it, as its room does. */
export const RING = 0.3;

/** One of her files as the engine's decoder gives it: `seconds` long, peaking at `peak`. */
export function voiceBuffer(seconds: number, peak: number, ring = 0): AudioBuffer {
  const data = new Float32Array(Math.round(seconds * 100));
  data[Math.floor(data.length / 2)] = peak;
  for (let i = Math.floor(data.length / 2) + 1; i < data.length; i++) data[i] = peak * ring;
  return { numberOfChannels: 1, length: data.length, sampleRate: 100, duration: seconds, getChannelData: () => data } as unknown as AudioBuffer;
}

/**
 * The side on a host that stands in for the engine's: the input's sampler (its look, set by `setLook`, moved by the mouse), the HUD, the
 * scene's sound (its beats, her voice and the bar's), and a camera at her eye facing her look. `scene` is what steps the scene.
 */
export function sideOn(director: SceneDirector, opts: { opening?: ColdOpening | null; peak?: number; start?: { x: number; z: number; yaw: number }; scare?: (deps: unknown) => unknown; party?: () => boolean; tier?: string } = {}) {
  const log: Log = [];
  /** The joints' snaps as the side asks the scene's sound for them: their level, where they are heard, how long after now, and the frame. */
  const snaps: { level: number; pan: number; after: number; frame: number }[] = [];
  const live = { engaged: true, suppressed: false };
  /** The input's own look, as the engine's sampler keeps it: what a sample reads, and what the mouse moves. */
  const sampler = { yaw: opts.start?.yaw ?? 0, pitch: 0 };
  const start = opts.start ?? { x: 0, z: 0, yaw: 0 };
  const me: Walker = { id: 1, pos: { x: start.x, y: 0.9, z: start.z }, vel: { x: 0, y: 0, z: 0 }, yaw: start.yaw, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside: newInside(), order: { item: -1, ticks: 0 }, key: false };
  const eye = (): { x: number; y: number; z: number } => ({ x: me.pos.x, y: EYE, z: me.pos.z });
  const looks: LookTarget[] = [];
  const no = (): void => undefined;
  const host = {
    base: { hour: 18, weather: TITLE_LOOK.weather }, appliedHour: 18, appliedWeather: TITLE_LOOK.weather, debugOn: false, seed: 1, tier: opts.tier ?? "medium",
    canvas: { clientWidth: 1280, clientHeight: 720, width: 1280, height: 720 },
    renderer: {
      setView: no,
      setMist: () => 0,
      setAirLights: no,
      cameraPosition: eye,
      // The camera's projection, as a pinhole at her eye facing her look (the engine's pitch, positive down).
      project: (p: { x: number; y: number; z: number }) => {
        const view = pinholeView(eye(), me.yaw, -me.pitch, GAME_FOV, ASPECT);
        const e = eye();
        for (const m of [0]) if (!view.inFrame(p.x, p.y, p.z, m)) {
          const dx = p.x - e.x;
          const dz = p.z - e.z;
          if (dx * Math.sin(me.yaw) + dz * Math.cos(me.yaw) <= 0) return null;
          return { x: -1e6, y: -1e6 };
        }
        return { x: 640, y: 360 };
      },
    },
    hud: {
      setPrompt: no, setMap: no, setLampKind: no, setReveal: no, setSpeech: no, setDark: no, flash: no,
      setHeard: (w: string | null) => void log.push(`caption ${w === null ? "none" : w.slice(0, 12)}`),
      setHeardThey: (w: string | null) => void log.push(`theirs ${w === null ? "none" : w.slice(0, 12)}`),
    },
    input: {
      get engaged() {
        return live.engaged;
      },
      get suppressed() {
        return live.suppressed;
      },
      setSuppressed: (on: boolean) => {
        live.suppressed = on;
        log.push(`suppressed ${on}`);
      },
      setLook: (yaw: number, pitch: number) => {
        sampler.yaw = yaw;
        sampler.pitch = pitch;
        looks.push({ yaw, pitch });
      },
    },
    ambient: {
      thud: no, car: no, horn: no, setHush: no, prepareMotif: no, motif: no, cutMotif: no, unlock: no, fadeWorld: no,
      indoor: (level: number, voices: number) => void log.push(`indoor ${level.toFixed(3)} ${voices}`),
      door: () => void log.push("door"),
      speak: (b: AudioBuffer, level: number) => void log.push(`speak ${b.duration} ${level}`),
      cutSpeech: () => void log.push("cutSpeech"),
      // The scene's sound, as far as the side and its cues reach it.
      coldStart: no, coldUnlocked: () => false, coldPrepare: () => false, coldReady: () => false, coldGutterAt: no, coldFrame: no,
      coldBeat: (b: ColdBeat) => void log.push(b.kind === "voice" ? `voice ${b.n}` : `beat ${b.kind}`),
      coldMix: () => ({ ...COLD_MIX }), coldMaster: () => null, coldEnd: no, coldZip: no,
      coldSwell: () => void log.push("swell"),
      coldHoldBreath: (seconds: number) => void log.push(`holdBreath ${seconds.toFixed(3)}`),
      coldSnap: (level: number, pan: number, after = 0) => void snaps.push({ level, pan, after, frame: tick }),
      // The creature's own voice, on the scene's bus: logged as speech is (its buffers three seconds long tell it from hers).
      coldVoice: (b: AudioBuffer, level: number) => void log.push(`speak ${b.duration} ${level}`),
      coldVoiceTo: (level: number) => void log.push(`voiceTo ${level}`),
      coldVoiceCut: () => void log.push("cutVoice"),
    },
  };
  const heard: ColdBeat[] = [];
  const buffers = HER_LINES.map((l, i) => voiceBuffer(i === 0 ? 12 : 2, i === 7 ? (opts.peak ?? 1) : (opts.peak ?? 0.9)));
  /** The creature's, three seconds each (as speech they are told from hers by it), peaking as hers. */
  const creature = CREATURE_LINES.map(() => voiceBuffer(3, opts.peak ?? 0.9, RING));
  // The opening cut at its parts, as `loadHerLines` cuts it.
  const parts = (herParts() ?? []).map((p) => voiceBuffer(p.seconds, 0.9));
  const hooks = { catchBegun: no, end: no, endBare: no, party: opts.party ?? (() => false), started: no, stopped: no };
  const side = createColdOpenSide(host as never, WALK_SIDE, hooks, {
    director: () => director,
    listeners: [(b) => void heard.push(b), coldSoundCues(host.ambient as never, null)],
    ...(opts.opening === undefined ? {} : { opening: () => opts.opening ?? null }),
    voice: () => Promise.resolve({ lines: buffers, parts, creature }),
    ...(opts.scare === undefined ? {} : { scare: opts.scare as never }),
  }, () => () => undefined);
  let tick = 0;
  const state = (): WalkState => ({ tick, players: new Map([[1, me]]), nextEntityId: 2, rngSeed: 1, cars: [], clockShift: 0 });
  /** What the engine's sample says this frame: the sampler's look and the player's keys. */
  const keys = { moveX: 0, moveZ: 1, buttons: 8 | 2 };
  let lastCmd: InputCommand | null = null;
  /**
   * A frame of `dt` seconds: the mouse moved by `mouse` radians (as the engine's, whenever the pointer is locked, held or not), one tick's
   * command through the side (her look and, where `walk`, her place following it), the sync's two halves.
   */
  const frame = (mouse = 0, walk: ((cmd: InputCommand) => void) | null = null, dt = DT): InputCommand => {
    tick++;
    if (live.engaged) sampler.yaw += mouse;
    const sample: InputCommand = live.suppressed ? { seq: tick, moveX: 0, moveZ: 0, yaw: sampler.yaw, pitch: sampler.pitch, buttons: 0 } : { seq: tick, ...keys, yaw: sampler.yaw, pitch: sampler.pitch };
    const cmd = side.command(sample, me, undefined as never);
    me.yaw = cmd.yaw;
    me.pitch = cmd.pitch;
    walk?.(cmd);
    lastCmd = cmd;
    log.push(`frame ${tick}`);
    side.beforeSync(undefined as never, state(), 1, dt);
    side.afterSync(undefined as never, state(), 1, me, cmd);
    return cmd;
  };
  side.atRest();
  return { side, log, live, sampler, me, eye, looks, heard, frame, last: () => lastCmd, stageOf: () => director.stage, snaps };
}

/** A scene that brings the beats it is given at the frames asked (counted from 1), on a stage of its own. */
export function scripted(at: Record<number, SceneBeat[]>): SceneDirector {
  let frame = 0;
  const stage = emptyStage();
  return {
    stage,
    step: () => at[++frame] ?? [],
    state: () => ({ phase: "wait", played: 0, visits: 0, on: null, distance: null, fade: 0, searching: null, how: null, record: [], calm: false }),
    next: () => undefined,
  };
}

export const visitBeat = (n: number, head: { x: number; y: number; z: number }, turn: number): VisitBeat => ({ kind: "visit", n, x: head.x, y: 0, z: head.z, head, distance: Math.hypot(head.x, head.z), turn });
export const angle = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
/** The frames from `log`'s entries, each with what was logged in it. */
export const frames = (log: Log): string[][] => {
  const out: string[][] = [];
  for (const l of log) {
    if (l.startsWith("frame ")) out.push([]);
    else out.at(-1)?.push(l);
  }
  return out;
};
/** Lets her lines' files arrive (a promise the side awaits). */
export const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
