/**
 * The capture: the killer the camera is dragged to face, and the scare that plays over the game while the player is held. The scare is the
 * shell's own (`game/scare/`: its layers and player) on The Red Hunt's own score and portraits (`wood/score.ts`, `wood/scare.ts`'s `plates`),
 * played from the seconds since the catch rather than from a `Hunt`. A section's sound names are looked up in the table the host hands in (the side's: `silence`,
 * `strike`, `cut`), and a name the table lacks is nothing.
 */
import { createScareLayers, SCARE_Z, type ScareSurface } from "../scare/layers.js";
import { createScarePlayer, type ScarePlayer } from "../scare/player.js";
import type { Point } from "../../wood/region.js";
import type { Run } from "../../wood/world/run.js";
import { plates } from "../../wood/scare.js";
import { GRIP_DEATH } from "../../wood/world/pursuit.js";
import { retryAfter, score } from "../../wood/score.js";

export type Killer = Point & { kind: "shadow" | "sexton" };

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * Who has the player: the shadow whose hand holds them once its grip is complete (`GRIP_DEATH`); otherwise the Sexton nearest them (a Sexton
 * can catch while a shadow's grip is only part built); with no Sexton, the shadow whose hand is on them; else nobody.
 */
export function killerOf(run: Run): Killer | null {
  const pulling = run.pulling;
  const gripped = pulling !== null && run.exposure > 0;
  if (gripped && run.exposure >= GRIP_DEATH) return { x: pulling.x, z: pulling.z, kind: "shadow" };
  let best: Killer | null = null;
  let bestD = Infinity;
  for (const s of run.monsters) {
    const d = dist(s, run.player);
    if (d < bestD) {
      bestD = d;
      best = { x: s.x, z: s.z, kind: "sexton" };
    }
  }
  if (best !== null) return best;
  return gripped ? { x: pulling.x, z: pulling.z, kind: "shadow" } : null;
}

/** Seconds the camera takes to be dragged round to the killer. */
export const TURN_SECONDS = 0.4;
const TWO_PI = Math.PI * 2;

/**
 * The camera `t` seconds after the catch: dragged from `from` (where it looked as it began; none: already there) round the short way to
 * face the killer (yaw as `atan2(dx, dz)`), level, eased. At `t >= TURN_SECONDS` it faces the killer exactly.
 */
export function faceKiller(self: Point, killer: Point, t: number, from?: { yaw: number; pitch: number }): { yaw: number; pitch: number } {
  const yaw = Math.atan2(killer.x - self.x, killer.z - self.z);
  if (from === undefined || t >= TURN_SECONDS) return { yaw, pitch: 0 };
  const k = Math.max(0, t) / TURN_SECONDS;
  const e = k * k * (3 - 2 * k);
  let d = (yaw - from.yaw) % TWO_PI;
  if (d > Math.PI) d -= TWO_PI;
  else if (d < -Math.PI) d += TWO_PI;
  return { yaw: from.yaw + d * e, pitch: from.pitch * (1 - e) };
}

/** What the capture needs of the page. `layers` and `plates` stand in for the page's own, for a test. */
export type CaptureHost = {
  canvas: HTMLCanvasElement;
  /** Whether to play the calm variant: read once, as the scare begins, by the shared scare player (not again each frame). */
  calm(): boolean;
  /** The scene's sounds by name. */
  sounds?: Readonly<Record<string, (level: number) => void>>;
  layers?: ScareSurface;
  plates?: Promise<{ kind: string; plate: CanvasImageSource }[] | null>;
};

/** The two portraits, decoded once per page: started by `preparePortraits` (as the side is made) and shared by every capture. */
let shared: Promise<Awaited<NonNullable<CaptureHost["plates"]>>> | undefined;
export function preparePortraits() {
  if (shared === undefined) {
    // A rejected decode is not kept: the next scare tries again rather than going without its pictures for the rest of the page.
    const made = plates();
    shared = made;
    made.catch(() => {
      if (shared === made) shared = undefined;
    });
  }
  return shared;
}

export type Capture = {
  /** Begins the scare for the run as it stands (its killer). */
  start(): void;
  /** Advances by `dt` seconds of play; done once the scare has run its course. */
  frame(dt: number): { done: boolean };
  /** Lets the scare go: its layers cleared, the sound given back (the capture may start again). */
  stop(): void;
  /** The killer the scare began on, null before `start` or where nobody was found. */
  killer(): Killer | null;
  dispose(): void;
};

/** `runOf` reads the hunt's run through its holder as the scare starts, never a copy. */
export function createCapture(host: CaptureHost, runOf: () => Run | null): Capture {
  const canvas = host.canvas;
  const layers = host.layers ?? createScareLayers(document, SCARE_Z, {
    image: () => canvas,
    get width() { return canvas.width; },
    get height() { return canvas.height; },
  }, { under: canvas });
  layers.size(1280, 720);
  layers.warm(true);
  layers.warm(false);
  let portraits: Awaited<NonNullable<CaptureHost["plates"]>> = null;
  void (host.plates ?? preparePortraits()).then((made) => { portraits = made; }, () => undefined);
  let player: ScarePlayer | undefined;
  let now = 0;
  let found: Killer | null = null;
  const end = (): void => {
    player?.release();
    player = undefined;
    layers.clear();
  };
  return {
    start() {
      end();
      const run = runOf();
      found = run === null ? null : killerOf(run);
      now = 0;
      // A portrait not yet decoded is left out: the scare plays without its picture layer rather than showing the game's canvas.
      const plate = portraits?.find((p) => p.kind === (found?.kind ?? "shadow"))?.plate;
      player = createScarePlayer({
        clock: () => now,
        score: () => score,
        calm: host.calm,
        layers,
        images: plate === undefined ? null : { count: 1, image: () => plate },
        sounds: host.sounds ?? {},
      });
      player.anchor("catch");
    },
    frame(dt) {
      if (player === undefined) return { done: true };
      now += dt;
      layers.fit();
      player.frame();
      return { done: now > retryAfter };
    },
    killer: () => found,
    stop: end,
    dispose() {
      end();
      layers.dispose();
    },
  };
}
