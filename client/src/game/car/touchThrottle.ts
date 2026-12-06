/**
 * A touch driver's stick as the car's pedal. The engine's stick (`touchControls.ts`) reads the thumb's offset as two axes, and
 * `moveZ` is only the vertical one, so a thumb pushed straight right or left steered fully and gave the car no throttle at all.
 * The pedal is the stick's whole push while the thumb is not pulled back, and the vertical axis alone from there on: forward
 * is as it was, the stick back is the brake or the reverse as it was, and a stick pushed sideways keeps accelerating.
 */
export function stickThrottle(moveX: number, moveZ: number): number {
  return moveZ >= 0 ? Math.min(1, Math.hypot(moveX, moveZ)) : moveZ;
}
