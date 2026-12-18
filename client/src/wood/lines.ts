import { script } from "./story.js";
import { clamp, distance, localPoint, sitePoint, stations, tower, type Point } from "./region.js";

export type Save = {
  lit: number;
  last: number;
  seed?: number;
  read?: boolean;
  stages?: number[];
  gates?: number;
  checkpoint?: Point;
  seen?: number;
  director?: {
    step: number;
    active: boolean;
    kind: "roam" | "script";
    remaining: number;
    real: boolean;
    lastThird: number;
    lastFalse: boolean;
    lastEcho: boolean;
    lastLength?: number | null; // the hunt's length for the next echo draw; null when none has run
  };
};
export const tools = ["block and tackle", "bolt cutters", "valve handle"];
export const entrances = [
  [
    { tool: 1, label: "Cut loading chain" },
    { tool: 2, label: "Drain race hatch" },
  ],
  [
    { tool: 0, label: "Lift iron gate" },
    { tool: 2, label: "Open crypt drain" },
  ],
  [
    { tool: 0, label: "Raise pump door" },
    { tool: 1, label: "Cut spillway fence" },
  ],
];
export const gateCenters = [-3.65, 3.65, 0];
export const gateHalf = 1.18;
export const gateDepth = -5.3;
export const wall = 6.6;
export const rear = 6.25;
export const siteLabels = [
  ["BYPASS", "INTAKE"],
  ["WILLOW", "THORN"],
  ["WEST DRUM", "EAST DRUM"],
];
export const keepsakes = [script.mill.text, script.churchyard.text, script.well.text];
export const markers = stations.map((station, i) => ({
  desk: { ...station, name: ["Mill gauge", "Keeper’s ledger", "Pump log"][i]! },
  work: [-1, 1].map((s, k) => ({ ...sitePoint(i, s * 3.65, i === 1 ? 3.6 : 0.45), name: siteLabels[i]![k]! })),
  doors: gateCenters.map((u, k) => ({ ...sitePoint(i, u, gateDepth), name: k === 2 ? "Return path" : stations[i]!.name })),
}));
export type Action = { site: number; kind: "phone" | "gate" | "desk" | "work"; part: number; label: string; short: string };
export type Change = { line: string; cue: "latch" | "wrong" | "connect" | "receiver" | "answer" };

// A seed encodes one of three barred yards and one fault bit per yard.
// Both tools that can open a barred yard come from accessible places.
export class Lines {
  readonly seed: number;
  readonly blocked: number;
  readonly debris: Point[];
  stages: number[];
  gates: number;
  read: boolean;
  seen: number;
  checkpoint?: Point;
  lit: number;
  last: number;
  constructor(save: Save) {
    this.seed = save.seed ?? 17;
    this.blocked = Math.floor((this.seed - 1) / 8);
    this.debris = [sitePoint(1, this.fault(1) ? -4.95 : 4.95, -1.81), sitePoint(2, this.fault(2) ? -2.24 : 2.24, 3.19)];
    this.read = save.read ?? !!save.lit;
    this.lit = save.lit;
    this.last = save.last;
    this.stages = save.stages?.slice() ?? stations.map((_, i) => (this.complete(i) ? this.end(i) : 0));
    this.gates = save.gates ?? 0;
    this.checkpoint = save.checkpoint;
    this.seen = save.seen ?? 0;
  }
  get save(): Save {
    return {
      seed: this.seed,
      lit: this.lit,
      last: this.last,
      stages: this.stages.slice(),
      gates: this.gates,
      read: this.read,
      seen: this.seen,
      checkpoint: this.checkpoint,
    };
  }
  complete(i: number) {
    return !!(this.lit & (1 << i));
  }
  fault(i: number) {
    return ((this.seed - 1) >> i) & 1;
  }
  end(i: number) {
    return [4, 3, 6][i]!;
  }
  open(i: number, k: number) {
    if (k === 2) return this.complete(i);
    return i !== this.blocked || !!(this.gates & (1 << k));
  }
  available(i: number) {
    return i !== this.blocked || this.lit !== 0;
  }
  inside(i: number, p: Point) {
    const { u, v } = localPoint(i, p);
    return Math.abs(u) < wall && v > gateDepth && v < rear;
  }
  clue(i: number) {
    if (!this.read) return "Read Dad’s diagram at the tower.";
    if (this.complete(i)) return keepsakes[i]!;
    if (!this.open(i, 0) && !this.open(i, 1))
      return (
        "Use the " +
        entrances[i]!.map((e) => tools[e.tool] + " from the " + stations[e.tool]!.name.toLowerCase()).join(" or the ") +
        "."
      );
    const stage = this.stages[i]!,
      flip = this.fault(i);
    if (!stage)
      return [
        "Check the water gauge at the mill post.",
        "Read the ledger beside the churchyard lamp.",
        "Check the pump log beside the well.",
      ][i]!;
    if (stage === this.end(i) - 1)
      return [
        "Engage the clutch at the mill post.",
        "Bridge the line at the keeper’s post.",
        "Splice the cable at the pump post.",
      ][i]!;
    if (i === 0)
      return stage === 1
        ? "Set the dry sluice first. The gauge points to the fault."
        : flip
          ? "Now close the bypass."
          : "Now lift the intake screen.";
    if (i === 1)
      return flip
        ? "The keeper drew a branch with thorns. Trace the line behind its grave."
        : "The keeper drew drooping willow branches. Find that grave.";
    if (stage === 1)
      return flip ? "The cable is crossed. Free the drum that shudders." : "A weight is jammed. Free the drum that shudders.";
    return "Wind the loaded drum. " + (stage - 2) + " of 3 catches held.";
  }
  // The bearing leads to a usable opening, then the clue. Keep the
  // choice between the two mechanisms with the player.
  guide(i: number, p: Point) {
    for (let j = 0; j < 3; j++) {
      if (j === i || !this.inside(j, p)) continue;
      const exit = this.complete(j) ? 2 : this.open(j, 0) ? 0 : 1;
      return { ...sitePoint(j, gateCenters[exit]!, gateDepth - 0.9), name: exit === 2 ? "Return path" : "Side gate" };
    }
    if (i < 0 || !this.read || this.lit === 7) return tower;
    const m = markers[i]!;
    if (!this.inside(i, p)) {
      const doors = m.doors.slice(0, 2).filter((_, k) => this.open(i, k) || this.complete(entrances[i]![k]!.tool));
      const options = doors.length ? doors : m.doors.slice(0, 2);
      const door = options.reduce((a, b) => (distance(a, p) < distance(b, p) ? a : b));
      const { u, v } = localPoint(i, p);
      if (v > gateDepth - 0.65 && (Math.abs(u) > wall || v > rear)) {
        const corner = sitePoint(
          i,
          Math.sign(u || 1) * (wall + 1),
          v > rear && Math.abs(u) < wall + 0.55 ? rear + 1 : gateDepth - 1.5,
        );
        return { ...corner, name: door.name };
      }
      const k = m.doors.indexOf(door);
      return this.open(i, k) ? { ...sitePoint(i, gateCenters[k]!, gateDepth + 0.7), name: door.name } : door;
    }
    if (this.stages[i] === 0 || this.stages[i] === this.end(i) - 1) {
      const { u, v } = localPoint(i, p);
      if (i === 1 && v > 1.8 && Math.abs(u) > 1.41) return { ...sitePoint(i, 0, 2.5), name: m.desk.name };
      if (i === 0 && v < -2.55 && Math.abs(u) > 2.4) return { ...sitePoint(i, Math.sign(u) * 3.48, -1.31), name: m.desk.name };
      return m.desk;
    }
    if (i === 1 && localPoint(i, p).v < 1.7) {
      const { u, v } = localPoint(i, p);
      return { ...sitePoint(i, v < 0.65 ? (u < 0 ? -1 : 1) : 0, 2.17), name: "Graves" };
    }
    const next = m.work.filter((_, k) =>
      i === 0 && this.stages[i] === 2 ? k !== this.fault(i) : i === 2 && this.stages[i]! > 1 ? k === this.fault(i) : true,
    );
    return next.length === 1
      ? next[0]!
      : {
          compare: true,
          ...next.reduce((a, b) => (distance(a, p) < distance(b, p) ? a : b)),
          name: ["Sluices", "Graves", "Winches"][i]!,
        };
  }
  action(p: Point): Action | null {
    if (distance(p, tower) < 2.55 && (!this.read || this.lit === 7))
      return { site: 3, part: 0, kind: "phone", label: this.read ? "Answer Mum" : "Lift receiver", short: "Phone" };
    if (!this.read) return null;
    for (const [i, m] of markers.entries()) {
      if (distance(p, m.desk) > 10) continue;
      const inside = this.inside(i, p);
      for (let k = 0; k < 2; k++) {
        if (this.open(i, k) || distance(p, m.doors[k]!) > 1.83) continue;
        const entry = entrances[i]![k]!;
        const usable = this.complete(entry.tool);
        return {
          site: i,
          part: k,
          kind: "gate",
          label: usable ? entry.label : inside ? "Unbar from inside" : "Inspect lock",
          short: usable || inside ? "Open" : "Inspect",
        };
      }
      if (!inside || this.complete(i)) continue;
      const stage = this.stages[i]!;
      if (distance(p, m.desk) < 1.77 && (stage === 0 || stage === this.end(i) - 1)) {
        const finish = stage > 0;
        return {
          site: i,
          part: 0,
          kind: "desk",
          label: finish ? ["Engage clutch", "Bridge cable", "Splice cable"][i]! : "Read " + m.desk.name.toLowerCase(),
          short: finish ? "Repair" : "Read",
        };
      }
      if (stage > 0 && stage < this.end(i) - 1) {
        const k = m.work.findIndex((w) => distance(p, w) < 1.85);
        if (k < 0 || (i === 0 && stage === 2 && k === this.fault(0))) continue;
        const label =
          i === 0
            ? k
              ? "Lift screen"
              : "Close bypass"
            : i === 1
              ? "Trace " + (k ? "thorn" : "willow") + " cable"
              : (stage === 1 ? "Free " : "Wind ") + (k ? "east" : "west") + " drum";
        return { site: i, part: k, kind: "work", label, short: i === 2 && stage > 1 ? "Wind" : "Use" };
      }
    }
    return null;
  }
  apply(a: Action, p: Point): Change {
    const i = a.site,
      k = a.part;
    let cue: Change["cue"] = "latch";
    if (a.kind === "phone") {
      if (this.lit === 7) return { cue: "answer", line: "" };
      this.read = true;
      this.checkpoint = { ...p };
      return {
        cue: "receiver",
        line: [script.millLocked, script.yardLocked, script.wellLocked][this.blocked]!.text,
      };
    }
    if (a.kind === "gate") {
      const entry = entrances[i]![k]!;
      this.seen |= 1 << i;
      if (!this.complete(entry.tool) && !this.inside(i, p))
        return {
          cue: "wrong",
          line: "I need the " + tools[entry.tool] + " from the " + stations[entry.tool]!.name.toLowerCase() + ".",
        };
      this.gates |= 1 << k;
    } else {
      const stage = this.stages[i]!;
      if (a.kind === "work") {
        const expected = this.fault(i) ^ (i === 0 && stage === 2 ? 1 : 0);
        if (k !== expected)
          return {
            cue: "wrong",
            line:
              ["The wheel’s still dry.", "Dead line.", "That rope is slack."][i]! +
              " Try the " +
              siteLabels[i]![expected]!.toLowerCase() +
              (i === 1 ? " grave." : "."),
          };
      }
      this.stages[i] = stage + 1;
      if (this.stages[i] === this.end(i)) {
        this.lit |= 1 << i;
        this.last = i;
        cue = "connect";
      }
    }
    this.checkpoint = { ...p };
    return { cue, line: cue === "connect" ? keepsakes[i]! : this.clue(i) };
  }
  // Continuous walls with two service openings and a separate shortcut.
  // Resolve in yard coordinates so the collision follows every door.
  constrain(p: Point, previous: Point) {
    for (let i = 0; i < 3; i++) {
      const q = localPoint(i, p);
      if (Math.abs(q.u) > wall + 0.6 || q.v < gateDepth - 0.6 || q.v > rear + 0.6) continue;
      const old = localPoint(i, previous);
      const margin = 0.4;
      if (q.v > gateDepth - margin && q.v < rear + margin && Math.abs(Math.abs(q.u) - wall) < margin)
        q.u = Math.sign(q.u) * (wall + (Math.abs(old.u) > wall ? margin : -margin));
      if (Math.abs(q.u) <= wall + margin) {
        if (Math.abs(q.v - rear) < margin) q.v = rear + (old.v > rear ? margin : -margin);
        if (Math.abs(q.v - gateDepth) < margin) {
          const gap = gateCenters.findIndex((u, k) => Math.abs(q.u - u) < gateHalf && this.open(i, k));
          if (gap === -1) q.v = gateDepth + (old.v < gateDepth ? -margin : margin);
          else {
            const u = gateCenters[gap]!;
            q.u = clamp(q.u, u - gateHalf + margin, u + gateHalf - margin);
          }
        }
      }
      Object.assign(p, sitePoint(i, q.u, q.v));
    }
  }
}
