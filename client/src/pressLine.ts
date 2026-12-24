/**
 * A line of text on the screen that can be pressed, without taking the finger from the camera.
 *
 * The line itself takes no pointer (its style says `pointer-events: none`), so a finger that goes down on it reaches the
 * canvas as it would anywhere else and turns the view. This watches the same finger from the window: one that lifts
 * without having moved is a tap of the line, one that stays put is a hold of it, and one that moves is only turning the
 * view, and lets go of the line if it had it.
 */
const HOLD_MS = 160;
const TAP_MS = 110;
/** How far a finger may wander and still be pressing, in CSS pixels. */
const SLOP = 14;
/** The line is pressed this far above and below its words. */
const REACH = 10;

export type Press = { down(): void; up(): void };

/** `press` gives what a press of the line does now, or null while it cannot be pressed. `release` lets go of a press that is held. */
export function pressLine(el: HTMLElement, press: () => Press | null): { release(): void } {
  let finger: { id: number; x: number; y: number; what: Press; timer: ReturnType<typeof setTimeout> | null } | null = null;
  let held: Press | null = null;
  const letGo = (): void => {
    const was = held;
    held = null;
    was?.up();
  };
  const release = (): void => {
    if (finger?.timer != null) clearTimeout(finger.timer);
    finger = null;
    letGo();
  };
  // No window, no pointers: a page made where there is none (a test's) has a line that is never pressed.
  if (typeof window === "undefined") return { release };
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (finger !== null || held !== null) return;
      const what = press();
      if (what === null) return;
      // A button or a menu over the line is what was pressed, not the line.
      const over = e.target instanceof Element && e.target !== el ? e.target.closest("button, a, input, select, .menu") : null;
      if (over !== null) return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top - REACH || e.clientY > r.bottom + REACH) return;
      const mine = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        what,
        timer: setTimeout(() => {
          if (finger !== mine) return;
          mine.timer = null;
          held = what;
          what.down();
        }, HOLD_MS) as ReturnType<typeof setTimeout> | null,
      };
      finger = mine;
    },
    true,
  );
  window.addEventListener(
    "pointermove",
    (e) => {
      if (finger === null || e.pointerId !== finger.id) return;
      const dx = e.clientX - finger.x,
        dy = e.clientY - finger.y;
      if (dx * dx + dy * dy > SLOP * SLOP) release();
    },
    true,
  );
  window.addEventListener(
    "pointerup",
    (e) => {
      if (finger === null || e.pointerId !== finger.id) return;
      const { what, timer } = finger;
      if (timer === null) return release();
      // Lifted before it was a hold: a tap, which is a short press.
      clearTimeout(timer);
      finger = null;
      held = what;
      what.down();
      setTimeout(() => {
        if (held === what) letGo();
      }, TAP_MS);
    },
    true,
  );
  window.addEventListener(
    "pointercancel",
    (e) => {
      if (finger !== null && e.pointerId === finger.id) release();
    },
    true,
  );
  return { release };
}
