/**
 * What the page tells of the opening (the cold open, its title card and the black after it, and the drive in's cut), as the engine's telemetry
 * rows (`@csarkosh/engine/net/telemetry`, reached as `PageHost.telemetry`). The engine already sends a session's `ready` (the launch to the
 * world's ready, with Play to it and where the wait was) and `pace` (the load under the cover's film) for every session, the cold open's and
 * the drive in's among them; these rows say what only the game knows: when the loading screen went, when the card was cut in, and where the
 * drive in's town stood when the cut to it came.
 *
 * - **`cold_start`**: the cold open's session starts. `tier`, `low`, `finger` (the page's main pointer is a finger), `keeps` (the town is kept
 *   for the session after it, `keepsHere`), `alone` (no party), `run` (the cold opens this page has started), and the keep's two
 *   (`KeepFields`): `keepPhone` and `keepOff`.
 * - **`cold_loaded`**: the loading screen went, the cold open's session under it. `ms` from Play, `held` (ms the screen stood past the
 *   engine's ready for the session's own loading, `loadHold.ts`), `end` (why it went: `items`, its loading done; `bound`, the hold's bound;
 *   `gone`, the session went; `none`, nothing was held), `run`.
 * - **`title_card`**: the card is cut in. `ms` from Play, `tier`, `low`, `finger`.
 * - **`drive_in`**: the cut to the game, as its fields stood when the session's controls first asked for the mouse at it (`engage`).
 *   `black`, the ms of black from the card to that ask past the card's own time (`CARD_FIXED_MS`); `hidMs`, the ms of that the page was
 *   hidden (or stood still: the hand-off's wait did not count them as shown); `cutMs`, the ms from that ask to the cut where the controls
 *   were refused the mouse and the cut waited for a click, else 0; each stage the black waits for (`DRIVE_STAGES`, `away.ts`) in ms from
 *   the card where it stood since this cold open started, a stage not yet standing (or standing only in an earlier, abandoned cold
 *   open of the page) left out; `bound` (the wait's bound came: the road and the car were enough); `kept` (how the session's town found the one the
 *   cold open kept: `hit`, `miss`, `built`, or `none` where its build had not looked); `drive` (the session is the drive in's, not the
 *   detective's a failed town put in its place); `tier`, `low`, `finger`; `keepPhone` and `keepOff` (`KeepFields`); the JS heap where the
 *   browser says (`heap`, `heapTotal`, as the engine's own rows carry them).
 * - **`drive_failed`**: the hand-off's session did not come: `why` (`start`, its launch failed; `town`, its town's making threw and the
 *   detective's session was started in its place), `stage` (the last stage that stood, or `card`), `ms` from the card.
 *
 * The cold open's rows are sent for every cold open; the card's and the drive's only for the page's first card, since the stages' marks
 * (`AWAY_TIMES`) are each the first in the page's life, and once each. The telemetry is flushed after `cold_start`, and sent by beacon
 * after `title_card` and `drive_in` (a beacon is sent whatever batch is in flight), so a page the browser kills on the black has still sent
 * its `title_card`: a `title_card` with no `drive_in`, `drive_failed` or hidden `visibility` after it is a page lost in the black.
 *
 * Nothing here may stop the game: every call of the tell catches what it throws, and the loading screen's hold is handed back as it came,
 * the row told beside it.
 *
 * The rows' fields are made by pure functions of the marks and a few flags, and `createOpeningTell` is pure over its dependencies: tested
 * under Node with no page.
 */
import { CARD_BLACK_MS, CARD_MS } from "../coldOpen/titleCard.js";

/** A row's fields, of the kinds the engine's telemetry carries. */
export type RowFields = Record<string, string | number | boolean>;

/** The card's own time: the title on it, then the least of black after it, before the cut to the game is due (`handOff.ts`). */
export const CARD_FIXED_MS = CARD_MS + CARD_BLACK_MS;

/** The stages the black waits for, as `drive_in` reports them, in ms from the card: the names `away.ts` marks them by. */
export const DRIVE_STAGES = [
  "launched",
  "engineReady",
  "roadWaitOver",
  "built",
  "meshes",
  "town",
  "textures",
  "carMade",
  "car",
  "models",
  "stands",
  "imagesAheadIn",
  "imagesKept",
] as const;

/** The marks as `away.ts` keeps them: each name's first time in the page's life, in the page's ms. */
export type Marks = Readonly<Record<string, number>>;

/** What the machine is, as the rows say it: the tier the sessions run at (null before it is decided), and whether the main pointer is a finger. */
export type Machine = { readonly tier: string | null; readonly finger: boolean };

/** How the drive in's town found the kept one (`keptTown.ts`), or `none` where its build had not looked. */
export type KeptLook = "hit" | "miss" | "built" | "none";

/**
 * What the rows say of the keep (`keptTown.ts`, `keepRow`): `keepPhone`, the low tier's or a finger's keep was in force (which kept nothing
 * before); `keepOff`, what turned it, or only its town, off: `switch` (the address's `keep=0`), `memory` (the browser says less than 4 GiB),
 * `budget` (the town was over the phone's budget, its images kept), `party`, or `none`.
 */
export type KeepFields = { readonly keepPhone: boolean; readonly keepOff: string };

/** Why the loading screen went. */
export type LoadEnd = "items" | "bound" | "gone" | "none";

const machineFields = (m: Machine): RowFields => ({ tier: m.tier ?? "unknown", low: m.tier === "low", finger: m.finger });

const since = (from: number | null, at: number): RowFields => (from === null ? {} : { ms: Math.round(at - from) });

/** `cold_start`'s fields. */
export function coldStartFields(m: Machine, flags: { keeps: boolean; alone: boolean; run: number }, keep: KeepFields): RowFields {
  return { ...machineFields(m), keeps: flags.keeps, alone: flags.alone, run: flags.run, keepPhone: keep.keepPhone, keepOff: keep.keepOff };
}

/** `cold_loaded`'s fields: Play, the engine's ready and the screen's going in the page's ms. */
export function coldLoadedFields(t: { played: number | null; ready: number; gone: number; end: LoadEnd; run: number }): RowFields {
  return { ...since(t.played, t.gone), held: Math.max(0, Math.round(t.gone - t.ready)), end: t.end, run: t.run };
}

/** `title_card`'s fields, at the card's mark. */
export function titleCardFields(marks: Marks, m: Machine, played: number | null): RowFields {
  const card = marks.card;
  return { ...(card === undefined ? {} : since(played, card)), ...machineFields(m) };
}

/** How the drive in's town found the kept one: its build looks once its road's wait is over (`townParts.ts`), and not before. */
export function keptLook(marks: Marks, last: { outcome: "hit" | "miss" | "built" } | null): KeptLook {
  return marks.roadWaitOver === undefined || last === null ? "none" : last.outcome;
}

/**
 * `drive_in`'s fields at the cut's first `engage`, or null where the card or the engage has no mark. `hidMs`, the ms since the card the
 * page was hidden; `from`, when this cold open started (a stage marked before it stood in an earlier one, and is left out); `cutMs` is
 * added at the cut.
 */
export function driveInFields(
  marks: Marks,
  m: Machine,
  flags: { kept: KeptLook; drive: boolean; heap: { heap?: number; heapTotal?: number }; hidMs: number; from: number | null; keep: KeepFields },
): RowFields | null {
  const card = marks.card;
  const engage = marks.engage;
  if (card === undefined || engage === undefined) return null;
  const out: RowFields = { black: Math.round(engage - card - CARD_FIXED_MS), hidMs: Math.max(0, Math.round(flags.hidMs)) };
  for (const stage of DRIVE_STAGES) {
    const at = marks[stage];
    if (at !== undefined && (flags.from === null || at >= flags.from)) out[stage] = Math.round(at - card);
  }
  out.bound = marks.bound !== undefined;
  out.kept = flags.kept;
  out.drive = flags.drive;
  Object.assign(out, machineFields(m));
  out.keepPhone = flags.keep.keepPhone;
  out.keepOff = flags.keep.keepOff;
  if (flags.heap.heap !== undefined) out.heap = flags.heap.heap;
  if (flags.heap.heapTotal !== undefined) out.heapTotal = flags.heap.heapTotal;
  return out;
}

/** The last of the stages to stand at or after the card, by its mark, or `card` where none has. */
export function stageReached(marks: Marks): string {
  const card = marks.card;
  let reached = "card";
  let at = card ?? -Infinity;
  for (const stage of DRIVE_STAGES) {
    const t = marks[stage];
    if (t !== undefined && t >= at && (card === undefined || t >= card)) {
      reached = stage;
      at = t;
    }
  }
  return reached;
}

/** `drive_failed`'s fields. */
export function driveFailedFields(marks: Marks, why: "start" | "town", now: number): RowFields {
  const card = marks.card;
  return { why, stage: stageReached(marks), ...(card === undefined ? {} : { ms: Math.round(now - card) }) };
}

export type OpeningTellDeps = {
  /** The engine's telemetry: a row, and a send of what is queued. */
  send(name: string, fields: RowFields): void;
  /** `beacon`: fire and forget, whatever batch is in flight (`Telemetry.flush({ beacon: true })`). */
  flush(beacon: boolean): void;
  /** The page's clock (ms, `performance.now`). */
  now(): number;
  marks(): Marks;
  machine(): Machine;
  /** How the last town build found the kept one (`keptTown.ts`'s debug record), or null. */
  lastLook(): { outcome: "hit" | "miss" | "built" } | null;
  /** The JS heap where the browser says (`memoryFields`). */
  heap(): { heap?: number; heapTotal?: number };
  /** The keep's fields (`keptTown.ts`, `keepRow`); `built`, a town has been offered to the keep since the cold open started, so its budget is known. */
  keep(built: boolean): KeepFields;
};

/** What the page tells, called at the opening's transitions. */
export type OpeningTell = {
  /** Play (or Resume) was pressed. */
  played(): void;
  /** The cold open's session starts. */
  coldStarted(flags: { keeps: boolean; alone: boolean }): void;
  /** The cold open's session has gone. */
  coldStopped(): void;
  /** The loading screen's hold, as `loadHold.ts` marks it: `loadingEndItems` or `loadingEndBound`. */
  loadMark(name: string): void;
  /** At the engine's ready, what the screen still waits for (`LoadHold.after`): handed back, the screen's going told when it settles. */
  held(more: Promise<void> | null): Promise<void> | null;
  /** The title card is up. */
  card(): void;
  /**
   * The session's controls ask for the mouse at the cut; `drive` whether that session is the drive in's, `hidMs` the ms since the card the
   * page was hidden. The row waits for the cut.
   */
  engaging(drive: boolean, hidMs: number): void;
  /** The cut to the game; `clicked`, it waited for a click after the controls were refused the mouse. */
  cut(clicked: boolean): void;
  /** The hand-off's session did not come. */
  failed(why: "start" | "town"): void;
};

export function createOpeningTell(deps: OpeningTellDeps): OpeningTell {
  let playedAt: number | null = null;
  let runs = 0;
  /** The cold open whose session stands (its run), and the last run whose loading screen's going was told. */
  let coldRun: number | null = null;
  let loadedRun = 0;
  let end: LoadEnd = "none";
  /** When the last cold open started, and when the one whose card is up did. */
  let coldAt: number | null = null;
  let cardFrom: number | null = null;
  let cards = 0;
  let driveTold = false;
  /** `drive_in`'s fields at the first engage, sent at the cut. */
  let pending: RowFields | null = null;

  const told = (name: string, fields: RowFields, flush: "no" | "send" | "beacon"): void => {
    deps.send(name, fields);
    if (flush !== "no") deps.flush(flush === "beacon");
  };

  /** Runs one call of the tell, whatever it throws kept from the game. */
  const guard = (fn: () => void): void => {
    try {
      fn();
    } catch {
      // A row lost; the game goes on.
    }
  };

  /** The first card's rows only, and each once: the marks they read are each the first in the page's life. */
  const firstCard = (): boolean => cards === 1 && !driveTold;

  return {
    played() {
      guard(() => {
        playedAt = deps.now();
      });
    },
    coldStarted(flags) {
      guard(() => {
        runs += 1;
        coldRun = runs;
        coldAt = deps.now();
        end = "none";
        told("cold_start", coldStartFields(deps.machine(), { ...flags, run: runs }, deps.keep(false)), "send");
      });
    },
    coldStopped() {
      coldRun = null;
    },
    loadMark(name) {
      if (name === "loadingEndItems") end = "items";
      else if (name === "loadingEndBound") end = "bound";
    },
    held(more) {
      // The hold is handed back as it came: the screen never waits on the row, nor fails by it.
      guard(() => {
        if (coldRun === null || loadedRun === coldRun) return;
        const ready = deps.now();
        const run = coldRun;
        // Told once a run, and still where the session went meanwhile (its hold settles as it goes).
        const tell = (why: LoadEnd): void =>
          guard(() => {
            if (loadedRun === run) return;
            loadedRun = run;
            told("cold_loaded", coldLoadedFields({ played: playedAt, ready, gone: deps.now(), end: why, run }), "no");
          });
        if (more === null) tell(end);
        else
          more.then(
            () => tell(end === "none" ? "gone" : end),
            () => undefined,
          );
      });
      return more;
    },
    card() {
      guard(() => {
        cards += 1;
        if (cards !== 1) return;
        cardFrom = coldAt;
        told("title_card", titleCardFields(deps.marks(), deps.machine(), playedAt), "beacon");
      });
    },
    engaging(drive, hidMs) {
      guard(() => {
        if (!firstCard() || pending !== null) return;
        const marks = deps.marks();
        pending = driveInFields(marks, deps.machine(), { kept: keptLook(marks, deps.lastLook()), drive, heap: deps.heap(), hidMs, from: cardFrom, keep: deps.keep(true) });
      });
    },
    cut(clicked) {
      guard(() => {
        if (!firstCard() || pending === null) return;
        const fields = pending;
        pending = null;
        driveTold = true;
        const engage = deps.marks().engage;
        fields.cutMs = clicked && engage !== undefined ? Math.max(0, Math.round(deps.now() - engage)) : 0;
        told("drive_in", fields, "beacon");
      });
    },
    failed(why) {
      guard(() => {
        if (!firstCard()) return;
        driveTold = true;
        pending = null;
        told("drive_failed", driveFailedFields(deps.marks(), why, deps.now()), "beacon");
      });
    },
  };
}
