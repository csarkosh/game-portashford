import { smooth } from "./region.js";
import { huntScale } from "./world/threats.js";
import { drawEcho, drawFalse, drawGap, drawLength, firstGapFloor, groan, ringLead, scriptCap, scriptFloor, thirdOf, type Beat, type Third } from "./director.js";

// The bell: when the demonic hunts come. A phone ring, a chain's groan, a toll, how long the hunt lasts, when it ends, and how two players stay in step.
export type BellRecord = {
  step: number;
  active: boolean;
  kind: "roam" | "script";
  remaining: number;
  real: boolean;
  lastThird: number;
  lastFalse: boolean;
  lastEcho: boolean;
  lastLength: number | null;
};
// A lone player's history from the attempt before, so the next attempt does not redraw the same timeline.
export type BellCarry = Pick<BellRecord, "step" | "lastThird" | "lastFalse" | "lastEcho" | "lastLength"> & { groaned: boolean };
// `partnerSafe` is null when no partner is in sight.
export type BellInput = { expedition?: boolean; dt: number; repairs: number; read: boolean; safe: boolean; partnerSafe: boolean | null };
export type BellEvent = "phone" | "chain" | "toll" | "clear";

export class Bell {
  active = false;
  warned = false;
  remaining = 36;
  sinceRing = 99;
  kind: "roam" | "script" = "roam"; // which sort of hunt is running or pending
  step = 0; // beats recorded so far: committed warnings, tolls and clearings (a settled false groan is a clearing)
  cycle = 0;
  paired = false; // a partner's wire is open
  armed = false; // idle until the receiver is first lifted
  everywhere = false; // a forced change counts down on church ground too
  pendingReal: boolean | null = null; // set by tollIn: whether the next groan is followed by a toll
  lastThird: Third | -1 = -1;
  lastFalse = false;
  lastEcho = false;
  lastLength = Infinity;
  committed = false; // a toll is already committed for this countdown, so its groan records nothing
  resume = false; // a restored hunt that is on has not yet started its pursuers
  groaned = false; // the first groan has happened
  realGroan = true; // the groan now sounding ends in a toll (or a clearing)
  clearedUnseen = false; // the last clearing was of a restored hunt that never started: no sound, no flash
  private outbox: Beat | null = null;
  constructor(
    private readonly seed: number,
    from?: { record?: BellRecord; carry?: BellCarry },
  ) {
    const d = from?.record;
    const carry = from?.carry;
    if (carry && !d) {
      this.step = carry.step;
      this.lastThird = carry.lastThird as Third | -1;
      this.lastFalse = carry.lastFalse;
      this.lastEcho = carry.lastEcho;
      this.lastLength = carry.lastLength ?? Infinity;
      this.groaned = carry.groaned;
    }
    if (d) {
      this.paired = true;
      this.step = d.step;
      this.active = d.active;
      this.kind = d.kind;
      this.remaining = d.remaining;
      this.realGroan = d.real;
      this.lastThird = d.lastThird as Third | -1;
      this.lastFalse = d.lastFalse;
      this.lastEcho = d.lastEcho;
      this.armed = true;
      this.groaned = d.step > 0;
      this.everywhere = d.active;
      this.lastLength = d.lastLength ?? Infinity;
      this.resume = d.active;
      if (d.active) this.sinceRing = 0; // a restored hunt is as old as the respawn
    }
  }
  get hell() {
    return this.active ? smooth(0, 0.58, this.sinceRing) : 1 - smooth(0, 1.3, this.sinceRing);
  }
  get record(): BellRecord {
    return {
      step: this.step,
      active: this.active,
      kind: this.kind,
      remaining: this.remaining,
      real: this.realGroan,
      lastThird: this.lastThird,
      lastFalse: this.lastFalse,
      lastEcho: this.lastEcho,
      lastLength: Number.isFinite(this.lastLength) ? this.lastLength : null,
    };
  }
  get carry(): BellCarry {
    return {
      step: this.step,
      lastThird: this.lastThird,
      lastFalse: this.lastFalse,
      lastEcho: this.lastEcho,
      lastLength: Number.isFinite(this.lastLength) ? this.lastLength : null,
      groaned: this.groaned,
    };
  }
  // First reading of the phone: the first gap.
  arm(repairs: number, expedition = false) {
    this.armed = true;
    this.remaining = Math.max(firstGapFloor, this.nextGap(repairs, false, expedition)) / (expedition ? huntScale(repairs) : 1);
  }
  private nextGap(repairs: number, echo: boolean, expedition = false) {
    const gap = drawGap(this.seed, this.step, expedition ? 0 : repairs, this.lastThird, echo);
    this.lastThird = gap.third;
    this.lastEcho = echo;
    this.everywhere = false;
    return gap.seconds;
  }
  // Entering the unpowered mill ends a chase or cancels a pending warning.
  // The quiet clock stays parked until the player leaves or splices the line.
  shelter(repairs:number):BellEvent[]{
    const wasActive=this.active;
    this.silence();
    this.kind="roam";
    this.resume=false;
    this.committed=false;
    this.pendingReal=null;
    this.outbox=null;
    this.remaining=this.nextGap(repairs,false,true)/huntScale(repairs);
    return wasActive ? ["clear"] : [];
  }

  // Force the next change after `seconds`, counting everywhere. `real` false makes it a groan that settles.
  tollIn(seconds: number, real = true) {
    this.armed = true;
    if (!this.active && !this.committed) {
      this.committed = true;
      this.step++;
      this.put("warn", seconds, real);
    }
    this.remaining = seconds;
    this.everywhere = true;
    // A forced value belongs to the groan this call decides: one already sounding takes it now,
    // otherwise it waits for the next groan. It never outlives that groan.
    if (this.warned) {
      this.realGroan = real;
      this.pendingReal = null;
    } else this.pendingReal = real;
  }
  // The local player's own repair rings the phone, groans and tolls. Never called for a partner's.
  splice(repairs: number): BellEvent[] {
    void repairs; // a splice draws nothing itself: the gap after the hunt is drawn at the clearing
    this.armed = true;
    this.kind = "script";
    this.everywhere = true;
    if (this.active) {
      // Already hunting: the same hunt becomes the scripted one, with no second toll.
      this.warned = false;
      this.remaining = this.lastLength = scriptCap;
      this.step++;
      this.put("hunt", scriptCap, true);
    } else if (this.warned) {
      // A groan already sounding, real or false, becomes real and keeps its own toll.
      this.realGroan = true;
      this.pendingReal = null;
      this.lastFalse = false;
      this.step++;
      this.put("warn", this.remaining, true);
    } else {
      this.remaining = ringLead + groan;
      this.pendingReal = true;
      this.committed = true;
      this.step++;
      this.put("warn", this.remaining, true);
      return ["phone"];
    }
    return [];
  }
  private put(phase: Beat["phase"], seconds: number, real: boolean) {
    this.outbox = { step: this.step, phase, script: this.kind === "script", real, seconds };
  }
  // The newest beat not yet sent, then null until the next change.
  takeBeat(): Beat | null {
    const beat = this.outbox;
    this.outbox = null;
    return beat;
  }
  private clear(): BellEvent {
    // A restored hunt that never started clears without a sound or a flash.
    const unseen = this.resume;
    this.resume = false;
    this.active = false;
    this.sinceRing = unseen ? 99 : 0;
    this.clearedUnseen = unseen;
    this.kind = "roam";
    return "clear";
  }
  private toll(seconds: number): BellEvent {
    this.active = true;
    this.warned = false;
    this.committed = false;
    this.sinceRing = 0;
    this.remaining = this.lastLength = seconds;
    this.everywhere = true;
    this.cycle++;
    return "toll";
  }
  // Takes a partner's beat. Never sent back, and never taken twice.
  // At an equal step a scripted beat wins over a roaming state: a repair is never lost to a groan that landed in the same latency.
  adopt(beat: Beat): BellEvent[] {
    const events: BellEvent[] = [];
    const tie = beat.step === this.step && beat.script && this.kind !== "script";
    if (beat.step <= this.step && !tie) return events;
    this.step = beat.step;
    this.armed = true;
    this.groaned = true;
    // Leave every director field as the game that recorded this beat holds it.
    if (beat.phase === "warn") {
      if (this.active) events.push(this.clear());
      this.kind = beat.script ? "script" : "roam";
      this.everywhere = true;
      this.committed = true;
      this.lastFalse = !beat.real;
      this.realGroan = beat.real;
      this.pendingReal = null;
      this.remaining = beat.seconds;
      if (beat.script && beat.seconds > groan) events.push("phone");
    } else if (beat.phase === "hunt") {
      this.kind = beat.script ? "script" : "roam";
      this.lastFalse = false;
      this.realGroan = true;
      this.pendingReal = null;
      this.everywhere = true;
      this.committed = false;
      if (this.active) {
        this.warned = false;
        this.remaining = this.lastLength = beat.seconds;
      } else events.push(this.toll(beat.seconds));
    } else {
      if (this.active) events.push(this.clear());
      this.kind = "roam";
      this.warned = false;
      this.committed = false;
      this.pendingReal = null;
      this.everywhere = false;
      this.lastFalse = !beat.real; // a settled false groan sends real = false
      this.realGroan = beat.real;
      this.lastThird = thirdOf(beat.seconds);
      this.lastEcho = thirdOf(beat.seconds) === -1;
      this.remaining = beat.seconds;
    }
    return events;
  }
  // A restored hunt that is on starts its pursuers: true when it did.
  startedRestored() {
    if (!this.resume) return false;
    this.resume = false;
    if (!this.active) return false;
    this.sinceRing = 0;
    return true;
  }
  // The hunt is over for good: the player has answered the phone.
  silence() {
    this.active = false;
    this.warned = false;
    this.sinceRing = 99;
  }
  // The present state as a beat, for a partner who has just paired. Records nothing: the step stays as it is.
  snapshot(): Beat {
    const script = this.kind === "script";
    if (this.active) return { step: this.step, phase: "hunt", script, real: true, seconds: Math.max(0, this.remaining) };
    if (this.warned || this.committed)
      return { step: this.step, phase: "warn", script, real: this.warned ? this.realGroan : (this.pendingReal ?? this.realGroan), seconds: Math.max(0, this.remaining) };
    return { step: this.step, phase: "quiet", script: false, real: !this.lastFalse, seconds: Math.max(0, this.remaining) };
  }
  // One tick. `restore` is called at the moment a restored hunt starts its pursuers, before the rest of the tick runs.
  tick(input: BellInput, restore?: () => void): BellEvent[] {
    const events: BellEvent[] = [];
    this.sinceRing += input.dt;
    if (!this.armed) {
      if (!input.read) return events;
      this.arm(input.repairs, input.expedition);
    }
    // On a paired game the partner's wire starts a restored hunt once it has applied any beat held for it.
    if (this.resume && !this.paired && this.startedRestored()) restore?.();
    const scale = input.expedition ? huntScale(input.repairs) : 1;
    const near = !input.safe || (input.partnerSafe !== null && !input.partnerSafe);
    if (this.active || this.warned || this.everywhere || near) this.remaining -= input.dt;
    if (!this.warned && this.remaining <= groan) {
      this.warned = true;
      if (this.active) this.realGroan = true;
      else if (this.committed) {
        this.realGroan = this.pendingReal ?? this.realGroan;
        this.lastFalse = !this.realGroan;
      } else {
        this.realGroan = !drawFalse(this.seed, this.step + 1, this.lastFalse, !this.groaned);
        this.lastFalse = !this.realGroan;
        this.committed = true;
        this.step++;
        this.put("warn", groan, this.realGroan);
      }
      this.pendingReal = null;
      this.groaned = true;
      events.push("chain");
    }
    if (this.active && this.kind === "script" && this.sinceRing >= scriptFloor && input.safe && (input.partnerSafe === null || input.partnerSafe))
      this.remaining = 0;
    if (this.remaining > 0) return events;
    this.warned = false;
    this.committed = false;
    if (!this.active && !this.realGroan) {
      // A false groan settles without a toll.
      this.step++;
      this.remaining = this.nextGap(input.repairs, false, input.expedition) / scale;
      this.put("quiet", this.remaining, false);
      return events;
    }
    if (!this.active) {
      this.step++;
      let seconds = this.kind === "script" ? scriptCap : drawLength(this.seed, this.step, input.repairs);
      if (input.expedition && this.kind !== "script") seconds = Math.max(15 + 4 * input.repairs, seconds + 5);
      this.put("hunt", seconds, true);
      events.push(this.toll(seconds));
    } else {
      this.step++;
      this.remaining = this.nextGap(input.repairs, drawEcho(this.seed, this.step, input.repairs, this.lastLength, this.lastEcho), input.expedition) / scale;
      this.put("quiet", this.remaining, true);
      events.push(this.clear());
    }
    return events;
  }
}
