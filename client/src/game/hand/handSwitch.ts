/**
 * The flashlight's switch for a player on foot. The game's sim has no lamp for a walker (the lamp bit only works the car's lights, from the
 * driver's seat: `carPressed`), and a walker's torch is nobody's business but the one who holds it: another player's screen never draws it. So the
 * switch is the screen's own and not on the wire: F (or the page's lamp button) flips it, and the renderer and the page's lamp button read it.
 * A mine bars the torch (`barTorch`, from the mine's part): while barred the torch is not lit and F does nothing, but the switch itself is not touched, so what is saved and what comes back when the bar goes is the player's own.
 * One record for the page, since there is one local player on a screen; `resetHand` puts it back when a session ends.
 */
import type { CommandSpec } from "@csarkosh/engine/game/commands";

export type HandSwitch = {
  /** The torch is on (the player's own, on foot). */
  on: boolean;
  /** The console's `hand on`: the hand is shown up whatever the lamp does, for looking at it. `hand off` puts it back to following the lamp. */
  forced: boolean;
  /** Whether the lamp bit was down at the last command, so a held key is one press. */
  down: boolean;
  /** The torch is barred (inside a mine): it is not lit and does not flip, and `on` is left as it was. */
  barred: boolean;
};

export const HAND_SWITCH: HandSwitch = { on: false, forced: false, down: false, barred: false };

/** Bars the torch (a mine is where the player is) or lets it be again. Never changes `on`. */
export function barTorch(on: boolean): void {
  HAND_SWITCH.barred = on;
}

/** Flips the torch (the page's lamp button calls this too); does nothing while it is barred. */
export function toggleTorch(): void {
  if (HAND_SWITCH.barred) return;
  HAND_SWITCH.on = !HAND_SWITCH.on;
}

/**
 * Reads a command's buttons: a lamp bit that was not down a command ago is a press, and a press on foot flips the torch. Returns whether it flipped.
 * A player in a car presses the car's lamps instead (the sim's), so the torch is left as it was. While the torch is barred a press is still seen (so a release of the bar is no phantom press) but flips nothing and returns false.
 */
export function pressLamp(buttons: number, lampBit: number, onFoot: boolean): boolean {
  const down = (buttons & lampBit) !== 0;
  const press = down && !HAND_SWITCH.down;
  HAND_SWITCH.down = down;
  if (!press || !onFoot || HAND_SWITCH.barred) return false;
  toggleTorch();
  return true;
}

/** Whether the torch is lit for a player: on foot with it on, and not barred. */
export function torchLit(onFoot: boolean): boolean {
  return onFoot && HAND_SWITCH.on && !HAND_SWITCH.barred;
}

/** Whether the hand is shown up: the torch is lit, or the console forced it. */
export function handWanted(lit: boolean): boolean {
  return HAND_SWITCH.forced || lit;
}

export function resetHand(): void {
  HAND_SWITCH.on = false;
  HAND_SWITCH.forced = false;
  HAND_SWITCH.down = false;
  HAND_SWITCH.barred = false;
}

/**
 * The console's `hand`, for looking at the hand and the light: `hand on` raises the hand and lights the torch (as F does), `hand up` raises the hand alone (the
 * lamp as it is), `hand off` lowers it and puts the torch out. Kept out of the address when it is `off`.
 */
export const HAND_COMMANDS: readonly CommandSpec[] = [
  {
    name: "hand",
    kind: "view",
    validate: (args) => (args.length === 0 || (args.length === 1 && (args[0] === "on" || args[0] === "off" || args[0] === "up")) ? null : "hand takes on, up or off"),
    scriptValue: (args) => (args[0] === "up" ? "up" : args[0] !== "off"),
    defaultValue: false,
  },
];

/** Applies the console's word: `on`, `up` or `off`. */
export function sayHand(word: string | undefined): void {
  if (word === "off") {
    HAND_SWITCH.forced = false;
    HAND_SWITCH.on = false;
    return;
  }
  HAND_SWITCH.forced = true;
  if (word !== "up") HAND_SWITCH.on = true;
}
