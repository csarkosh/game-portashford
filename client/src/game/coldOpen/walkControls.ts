import { MoveButton, type InputCommand } from "@csarkosh/engine/sim/core";

// Like the cave, a tap of C changes crouch and a hold goes prone.
export const PRONE_MS = 420;
const DROP = { stand: 0, crouch: .57, prone: 1.15 };

export class WalkControls {
  quickStealth = false;
  stance: keyof typeof DROP = "stand";
  drop = 0;
  private readonly shifts = new Set<string>();
  private press: { source: string; start: number; held: boolean } | null = null;
  // The touch stick's double tap and hold, as the engine's sampler reports it (the same gesture and release as Down Below's). `stuck` is a
  // sprint the stick still holds from before a cancel: it must be let go once before the next one counts.
  private stick = false;
  private stuck = false;

  get running(): boolean { return (this.shifts.size > 0 || this.stick) && this.stance === "stand"; }
  get lowering(): boolean { return this.press !== null; }

  // A release lost to the pause menu, another tab or the browser must
  // never turn into a sprint or a completed long press on resume.
  cancel(): void {
    this.shifts.clear();
    this.press = null;
    this.stick = false;
    this.stuck = true;
  }

  run(source: string, down: boolean): void {
    // A fresh sprint press leaves either low stance in one action. Holding
    // Shift before ducking must never pull the player back into a beam.
    if (down && this.quickStealth && !this.shifts.has(source)) {
      this.press = null;
      this.stance = "stand";
    }
    if (down) this.shifts.add(source);
    else this.shifts.delete(source);
  }

  posture(source: string, down: boolean, now: number): void {
    if (down) {
      this.press ??= { source, start:now, held:false };
    } else if (this.press?.source === source) {
      this.hold(now);
      if (!this.press.held) this.stance = this.stance === "crouch" ? "stand" : "crouch";
      this.press = null;
    }
  }

  private hold(now: number): void {
    if (this.press && now - this.press.start >= PRONE_MS) {
      this.press.held = true;
      this.stance = "prone";
    }
  }

  step(dt: number, now: number): void {
    this.hold(now);
    this.drop += Math.max(-3.1*dt, Math.min(3.1*dt, DROP[this.stance] - this.drop));
  }

  /** `stick`: the touch screen's double tap and hold on the movement stick is in the sample (a touch screen's sprint, as in Down Below). */
  move(out: InputCommand, final: boolean, stick = false): void {
    // Shift is read from the key events (`bind`), so the sampler's own sprint bit is taken off; the stick's double tap is the one thing of it kept.
    if (!stick) this.stuck = false;
    const held = stick && !this.stuck;
    // A fresh sprint on the stick leaves a low stance in one action, as a fresh Shift press does.
    if (held && !this.stick && this.quickStealth) {
      this.press = null;
      this.stance = "stand";
    }
    this.stick = held;
    out.buttons &= ~MoveButton.Sprint;
    if (this.running) out.buttons |= MoveButton.Sprint;
    if (this.stance !== "stand") out.buttons &= ~MoveButton.Jump;
    const pace = this.stance === "prone" ? (this.quickStealth ? .30 : .125) :
      this.stance === "crouch" ? (this.quickStealth ? .41 : .25) :
      this.running ? (final ? 1 : .82) : .52;
    const scale = pace / Math.max(1, Math.hypot(out.moveX, out.moveZ));
    out.moveX *= scale;
    out.moveZ *= scale;
  }

  bind(active: () => boolean): () => void {
    const reset = () => this.cancel();
    const key = (e: KeyboardEvent) => {
      const down = e.type === "keydown";
      if (!active() || document.hidden) return reset();
      // Reconcile a missing keyup even if the browser kept pointer lock.
      if (!e.shiftKey) {
        this.shifts.delete("ShiftLeft");
        this.shifts.delete("ShiftRight");
      }
      if (e.repeat || (down && (e.metaKey || e.altKey || e.ctrlKey))) return;
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") this.run(e.code, down);
      if (e.code === "KeyC") this.posture("C", down, performance.now());
    };
    const abort = new AbortController();
    const options = { signal:abort.signal };
    window.addEventListener("keydown", key, options);
    window.addEventListener("keyup", key, options);
    window.addEventListener("blur", reset, options);
    document.addEventListener("visibilitychange", reset, options);
    document.addEventListener("pointerlockchange", reset, options);
    return () => { abort.abort(); reset(); };
  }
}
