/**
 * The car's headlights: the engine has one lamp, the walker's own, and while the local player is seated in a car with its lights on that
 * lamp is moved to the car's nose. Its direction is a unit vector (`dx, dy, dz`), as the engine's camera forward is: (sin yaw cos pitch, -sin pitch,
 * cos yaw cos pitch), so a heading of (hx, hz) is a yaw of atan2(hx, hz).
 */
import { LAMP_INTENSITY, type LampState } from "@csarkosh/engine/game/lampParams";
import type { RenderLamp } from "@csarkosh/engine/game/lite/renderGame";
import { SEATED, type Ride } from "../../sim/car/types.js";

/** How far ahead of the car's centre the lamp stands, how far above the car's wheels' plane, how far the beam points down (rise per metre along), and how far it reaches, metres. */
export const HEADLIGHT_AHEAD = 2.3, HEADLIGHT_UP = 0.88, HEADLIGHT_DROP = 0.032, HEADLIGHT_RANGE = 105;

/** The engine's full spotlight angle and the horizontal growth of each
 * low beam per metre on the asphalt and in the air, respectively. */
export const HEADLIGHT_ANGLE = 1.88;
export const BEAM_SPREAD = 0.235;

// Keep the near field under control. The flatter, longer lobes on the
// pavement are filled separately in the town material at grazing angles.
export const HEADLIGHT_GAIN = 10;
export const HEADLIGHT_STATE: LampState = Object.freeze({
  intensity: LAMP_INTENSITY * HEADLIGHT_GAIN,
  colour: Object.freeze({ r: 1, g: 0.95, b: 0.84 }),
});

type BeamPose = { x: number; y: number; z: number; hx: number; hz: number; matrix?: Float32Array };

/** First column of the car's matrix is its nose on the wheel contact plane. */
export function roadPitch(pose: BeamPose): number {
  const rise = pose.matrix?.[1] ?? 0;
  return rise / Math.sqrt(Math.max(0.01, 1 - rise * rise));
}

/** Opposing pedal input brakes until the gearbox engages reverse (car/step).
 * Keep the running lights soft while coasting and backing up. */
export function tailGain(lights: boolean, speed: number, throttle: number): number {
  const braking = speed > 0.5 ? -throttle : speed <= -0.5 ? throttle : 0;
  return (lights ? 0.17 : 0) + Math.max(0, braking) * 0.93;
}

/** Places the lamp at the car's nose as the car is drawn, pointing along its heading and a little down. */
export function placeHeadlights(pose: BeamPose, at: RenderLamp["at"]): void {
  const pitch = roadPitch(pose);
  const aim = pitch - HEADLIGHT_DROP;
  const norm = 1 / Math.hypot(1, aim);
  at.x = pose.x + pose.hx * HEADLIGHT_AHEAD;
  at.y = pose.y + HEADLIGHT_UP + pitch * HEADLIGHT_AHEAD;
  at.z = pose.z + pose.hz * HEADLIGHT_AHEAD;
  at.dx = pose.hx * norm;
  at.dy = aim * norm;
  at.dz = pose.hz * norm;
  at.range = HEADLIGHT_RANGE;
  at.angle = HEADLIGHT_ANGLE;
}

/** Lights the headlights: the lamp placed at the nose (`placeHeadlights`) and handed the headlights' own brightness and colour in place of the walker lamp's. */
export function lightHeadlights(lamp: RenderLamp, pose: BeamPose): void {
  placeHeadlights(pose, lamp.at);
  lamp.lit.state = HEADLIGHT_STATE;
}

/**
 * The frame's lamp, once the engine has placed it: where the lamp is lit (the engine's own `lampOn`, which is the car's lights for a seated player) and the
 * local player is seated in a car that is drawn (driver or passenger), it becomes the headlights. Otherwise the lamp is left exactly as the engine placed it.
 */
export function headlightsFor(lamp: RenderLamp, ride: Ride | undefined, pose: BeamPose | null): void {
  if (!lamp.lit.on || ride === undefined || ride.phase !== SEATED || pose === null) return;
  lightHeadlights(lamp, pose);
}

/** Whether the lamp is the car's, and lit: the player is seated in a car (any seat) whose lights are on. */
export function litFor(ride: Ride | undefined, car: { lights: boolean } | null): boolean {
  return ride !== undefined && ride.phase === SEATED && car !== null && car.lights;
}
