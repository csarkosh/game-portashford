/**
 * One click does a thing. The rules (`wood/world/run.ts`) want the use held for most of a second, which the live game says at its prompt and this one does not: a player who clicks at "Lift the phone" and lets go
 * would see nothing happen. So a press at a thing within reach is kept down for the player until the run has done it, and let go then, or as soon as the thing is no longer the one in reach (they walked off, or
 * another came nearer). Holding the button works as before. Pure: no DOM, nothing allocated a frame.
 */

/** The thing in reach, as `progress.ts`' `Action` names it. */
export type Reach = { readonly area: number; readonly kind: string; readonly part: number };

export type Press = {
  /** A press made and let go between two frames (a trackpad's tap), which the command never shows: counted at the next `step`. */
  tap(): void;
  /**
   * The use the rules are given this frame. `down`: the command's interact bit. `live`: the controls are the player's (a press made on the pause screen or to take the mouse is not one at the thing in reach: it is
   * waited out). `at`: the thing in reach, null for none. `done`: the run's count of things done (`Run.lines`), whose change ends the press.
   */
  step(down: boolean, live: boolean, at: Reach | null, done: number): boolean;
};

export function createPress(): Press {
  let wasDown = true;
  let tapped = false;
  let kept = false;
  let since = 0;
  let area = -1, kind = "", part = -1;
  return {
    tap() {
      tapped = true;
    },
    step(down, live, at, done) {
      const pressed = live && (tapped || (down && !wasDown));
      // While play does not have the controls the button counts as down, so one still held as it comes back must be let go first.
      wasDown = !live || down;
      tapped = false;
      if (!live) {
        kept = false;
        return false;
      }
      if (kept && (at === null || done !== since || at.area !== area || at.kind !== kind || at.part !== part)) kept = false;
      if (pressed && at !== null) {
        kept = true;
        since = done;
        area = at.area; kind = at.kind; part = at.part;
      }
      return kept || down;
    },
  };
}
