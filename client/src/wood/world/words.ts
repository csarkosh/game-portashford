// Every line the player reads about the phone line and its three breaks. Plain, short, and about mending a
// cable: nothing here talks about switches or machinery.

const ORDINALS = ["first", "second", "third", "fourth", "fifth"];
const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five"];
const nth = (n: number): string => ORDINALS[n] ?? "next";
const count = (n: number): string => NUMBERS[n] ?? String(n);

const TOOL_NAMES = ["the bolt cutters", "the iron key"];
const toolName = (k: number): string => TOOL_NAMES[k] ?? "the tool";

// The phone under the bell.
export const PHONE_LIFT = "The old phone is dead. The line to it is broken.";
export const PHONE_ANSWER = "The phone is ringing. The line is whole.";
export const phoneDead = (spans: number): string =>
  spans === 1
    ? "One span of the line is still dead."
    : count(spans) + " spans of the line are still dead.";
export const PHONE_LABEL_LIFT = "Lift the phone";
export const PHONE_LABEL_LISTEN = "Listen to the phone";
export const PHONE_LABEL_ANSWER = "Answer the phone";

// What the player is trying to do.
export const GOAL_LIFT = "Lift the dead phone";
export const GOAL_ANSWER = "Answer the phone";
export const goalMend = (mended: number): string =>
  "Mend the line · " + mended + " / 3";

// The records: each one names the fault.
export const sluiceFault = (n: number): string =>
  "The gauge shows the race is flooded. The " +
  nth(n) +
  " sluice is jammed open. Free it first, then set the rest in turn.";
export const pawlFault = (n: number): string =>
  "A note is nailed to the well. The " +
  nth(n) +
  " pawl is stuck. The drum will not turn until it is freed.";
export const traceLine = (n: number): string =>
  "The keeper's ledger marks the " + nth(n) + " run as the phone line.";
const RECORD_LABELS = ["Read the gauge", "Read the note", "Read the ledger"];
export const recordLabel = (area: number): string =>
  RECORD_LABELS[area] ?? "Read the record";

// Work.
export const sluiceSet = (n: number, left: number): string =>
  "You set the " +
  nth(n) +
  " sluice." +
  (left > 0 ? " " + count(left) + " to go." : " The water drops.");
export const SLUICE_WAIT = "That sluice has to wait. Take them in turn.";
export const sluiceLabel = (n: number): string => "Set the " + nth(n) + " sluice";
export const PAWL_FREED = "You free the pawl. The drum can turn.";
export const pawlWrong = (n: number): string =>
  "The " + nth(n) + " pawl is not the stuck one.";
export const pawlLabel = (n: number): string => "Free the " + nth(n) + " pawl";
export const drumWound = (done: number, turns: number): string =>
  done < turns
    ? "You wind the drum. " + done + " of " + turns + " turns."
    : "You wind the drum. The cable comes up out of the shaft.";
export const DRUM_LABEL = "Wind the drum";
export const runPicked = (n: number): string =>
  "You trace the " + nth(n) + " run to the break. It is the phone line.";
export const runWrong = (n: number): string =>
  "The " + nth(n) + " run goes somewhere else.";
export const runLabel = (n: number): string => "Trace the " + nth(n) + " run";

// The splice.
export const SPLICE_LABEL = "Splice the line";
const SPLICES = [
  "You splice the cable above the race. This span is whole.",
  "You splice the cable at the well. This span is whole.",
  "You splice the cable at the lodge. This span is whole.",
];
export const spliceDone = (area: number): string =>
  SPLICES[area] ?? "This span is whole.";

// Tools and gates.
export const toolTaken = (k: number): string => "You take " + toolName(k) + ".";
export const toolLabel = (k: number): string => "Take " + toolName(k);
export const gateOpened = (k: number): string =>
  k === 0
    ? "The bolt cutters bite through the chain. The gate swings open."
    : "The iron key turns. The gate swings open.";
export const gateLabel = (k: number): string =>
  "Open the gate with " + toolName(k);

// An action that is not allowed now.
export const NOT_NOW = "Nothing happens.";
