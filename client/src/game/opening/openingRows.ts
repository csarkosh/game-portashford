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
 *   browser says (`heap`, `heapTotal`, as the engine's own rows carry them). It says what the black waited for, too: `last` (the stage that
 *   stood last, `stageReached`); `blackTown`, `blackEngine`, `blackSettle` and `blackRest` (the black spent waiting for the town, then for
 *   the engine's ready, of that after the engine's scenery mark, and what none of them explains); `blackBlockMs` and `blackBlockMax` (the
 *   main-thread blocks of 50 ms or more in the black, `blackBlocks.ts`); and `deviceKept` (the session started on the device the one before
 *   kept), each left out where its source does not say it. The server keeps 40 fields a row and the engine's context uses 4, so the row
 *   holds these and no more (a test pins the count with every stage standing); the engine's whole account goes in the next row.
 * - **`drive_why`**: told beside `drive_in`, at the same moment, so the same session joins them: `black` again and what the engine says of the
 *   session's wait, read from its `__engineReady()` at the engage (`engineFields`): `scenery`, `settled` (in ms from the card), `waitModules`,
 *   `waitPipelines`, `waitMakes`, `compiles`, `compileMs`, `compileMaxMs`, `compileLast`, `compileLastMs` (ms from the launch), `blockMs`,
 *   `blockMaxMs`, `settleBlockMs`, `blockBy`, `deviceKept`, `deviceKeptOff`, each left out where the engine in use does not say it; and the
 *   machine's three.
 * - **`drive_first`**: told once, 15 s after the cut's first engage (`FIRST_WATCH_MS`), or sooner where the session ends, the page is hidden or
 *   a new cold open starts, with what was watched: `ms` (how long), `blockMs` and `blockMax` (the main-thread blocks of 50 ms or more, their
 *   sum and the longest), `blockMaxAt` (when the longest began, in ms after the engage), `blocks250` (blocks of 250 ms or more),
 *   `first250At` (when the first began, left out where none did), `blockBy`; the machine's three and `deviceKept` where known. It says
 *   whether a frame the page lost fell after the cut.
 * - **`drive_handed`**: the same watch begun as the drive in hands the car to the player, told once 30 s later (`HANDED_WATCH_MS`) or sooner
 *   by the same ends: `drive_first`'s fields, with `at` (the hand-over in ms after the engage) and `modelsLeft` (the people's and the
 *   vehicles' models had not all been read by the cut, so the rest are read a little after the hand-over). It says whether a frame was lost
 *   as the player took the wheel, and whether the models' late reading was there to lose it.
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
import type { BlockDetail, BlockRead, BlockWatch } from "./blackBlocks.js";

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

const finite = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : undefined);

/**
 * What the engine says of the session's wait, from its `__engineReady()` as read at the engage (loosely typed: an engine without a field
 * does not give it, and it is left out). `scenery` and `settled` are the engine's scenery and settled marks in ms from the card: from its
 * `sceneryMs` and `settledMs` (from the launch, moved by `launched`, the page's ms the session launched at) or, where it has only the marks,
 * the page's ms of `marks.sceneryReady` and `marks.drawnSettled`.
 */
export function engineFields(record: unknown, card: number, launched: number | undefined): RowFields {
  const out: RowFields = {};
  const rec = obj(record);
  if (rec === undefined) return out;
  const put = (key: string, v: unknown): void => {
    const n = finite(v);
    if (n !== undefined) out[key] = Math.round(n);
  };
  const stall = obj(rec.stall);
  const waits = obj(obj(rec.settle)?.waits);
  const marks = obj(rec.marks);
  const device = obj(rec.device);
  const fromLaunch = (v: unknown): number | undefined => {
    const n = finite(v);
    return n === undefined || launched === undefined ? undefined : n + launched - card;
  };
  const fromMark = (v: unknown): number | undefined => {
    const n = finite(v);
    return n === undefined ? undefined : n - card;
  };
  put("scenery", fromLaunch(rec.sceneryMs) ?? fromMark(marks?.sceneryReady));
  put("settled", fromLaunch(rec.settledMs) ?? fromMark(marks?.drawnSettled));
  // The waits flat on the record, or under `settle.waits`.
  put("waitModules", rec.waitModules ?? waits?.modules);
  put("waitPipelines", rec.waitPipelines ?? waits?.pipelines);
  put("waitMakes", rec.waitMakes ?? waits?.makes);
  put("compiles", rec.compiles);
  for (const key of ["compileMs", "compileMaxMs", "compileLastMs", "blockMs", "blockMaxMs", "settleBlockMs"]) put(key, stall?.[key]);
  if (typeof stall?.blockBy === "string" && stall.blockBy !== "") out.blockBy = stall.blockBy.slice(0, 16);
  if (typeof stall?.compileLast === "string" && stall.compileLast !== "") out.compileLast = stall.compileLast.slice(0, 40);
  if (typeof device?.kept === "boolean") out.deviceKept = device.kept;
  else if (typeof rec.deviceKept === "boolean") out.deviceKept = rec.deviceKept;
  if (typeof device?.off === "string") out.deviceKeptOff = device.off;
  else if (typeof rec.deviceKeptOff === "string") out.deviceKeptOff = rec.deviceKeptOff;
  return out;
}

/**
 * What the black spent, from the stages' ms from the card (`town`, `engineReady`, `scenery`) and the black: `blackTown`, the black waiting
 * for the town; `blackEngine`, after the town until the engine's ready; `blackSettle`, of that the part after the engine's scenery mark;
 * `blackRest`, what neither explains. A part whose stage did not stand is left out, and counts nothing in `blackRest`.
 */
export function blackParts(at: { town?: number; engineReady?: number; scenery?: number }, black: number): RowFields {
  const out: RowFields = {};
  let town = 0;
  let engine = 0;
  if (at.town !== undefined) out.blackTown = town = Math.max(0, at.town - CARD_FIXED_MS);
  if (at.engineReady !== undefined) {
    const after = Math.max(at.town ?? 0, CARD_FIXED_MS);
    out.blackEngine = engine = Math.max(0, at.engineReady - after);
    if (at.scenery !== undefined) out.blackSettle = Math.max(0, at.engineReady - Math.max(at.scenery, after));
  }
  out.blackRest = black - town - engine;
  return out;
}

/**
 * `drive_in`'s fields at the cut's first `engage`, or null where the card or the engage has no mark. `hidMs`, the ms since the card the
 * page was hidden; `from`, when this cold open started (a stage marked before it stood in an earlier one, and is left out); `cutMs` is
 * added at the cut.
 */
export function driveInFields(
  marks: Marks,
  m: Machine,
  flags: {
    kept: KeptLook;
    drive: boolean;
    heap: { heap?: number; heapTotal?: number };
    hidMs: number;
    from: number | null;
    keep: KeepFields;
    /** The engine's `__engineReady()` as read at the engage, if it has one. */
    engine?: unknown;
    /** The main-thread blocks in the black (`blackBlocks.ts`), if a watch ran. */
    blocks?: BlockRead | null;
  },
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
  const engine = engineFields(flags.engine, card, marks.launched);
  out.last = stageReached(marks);
  const scenery = typeof engine.scenery === "number" ? engine.scenery : undefined;
  Object.assign(out, blackParts({ town: num(out.town), engineReady: num(out.engineReady), scenery }, out.black as number));
  if (flags.blocks) {
    out.blackBlockMs = flags.blocks.ms;
    out.blackBlockMax = flags.blocks.max;
  }
  if (engine.deviceKept !== undefined) out.deviceKept = engine.deviceKept;
  return out;
}

/**
 * `drive_why`'s fields, told beside `drive_in` at the same engage: `black` again, what the engine says of the session's wait (`engineFields`),
 * and the machine's three; or null where the card or the engage has no mark.
 */
export function driveWhyFields(marks: Marks, m: Machine, engine: unknown): RowFields | null {
  const card = marks.card;
  const engage = marks.engage;
  if (card === undefined || engage === undefined) return null;
  return { black: Math.round(engage - card - CARD_FIXED_MS), ...engineFields(engine, card, marks.launched), ...machineFields(m) };
}

/** How long after the cut's first engage `drive_first` watches (ms). */
export const FIRST_WATCH_MS = 15_000;

/**
 * `drive_first`'s fields: `ms` the time watched, what the watch read (none where the browser has no way to watch), the machine's three,
 * and `deviceKept` where it is known.
 */
export function driveFirstFields(read: BlockDetail | null, ms: number, m: Machine, deviceKept?: boolean): RowFields {
  const out: RowFields = { ms: Math.max(0, Math.round(ms)) };
  if (read !== null) {
    out.blockMs = read.ms;
    out.blockMax = read.max;
    out.blockMaxAt = read.maxAt;
    out.blocks250 = read.over250;
    if (read.first250At !== undefined) out.first250At = read.first250At;
    out.blockBy = read.by;
  }
  Object.assign(out, machineFields(m));
  if (deviceKept !== undefined) out.deviceKept = deviceKept;
  return out;
}

/** How long after the drive in's hand-over `drive_handed` watches (ms). */
export const HANDED_WATCH_MS = 30_000;

/** `drive_handed`'s fields: `drive_first`'s, `at` (the hand-over, ms after the engage) where the engage has a mark, and `modelsLeft`. */
export function driveHandedFields(read: BlockDetail | null, ms: number, m: Machine, more: { at?: number; modelsLeft: boolean; deviceKept?: boolean }): RowFields {
  const out = driveFirstFields(read, ms, m, more.deviceKept);
  if (more.at !== undefined) out.at = Math.max(0, Math.round(more.at));
  out.modelsLeft = more.modelsLeft;
  return out;
}

const num = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);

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
  /** The engine's `__engineReady()` for the session started last (`globalThis.__engineReady`), or undefined where the engine in use has none. */
  engineReady?(): unknown;
  /** The watch of the main thread's blocks in the black (`blackBlocks.ts`); with none, the row has no `blackBlockMs`. */
  blocks?: BlockWatch;
  /** A second watch of the same kind, for the half minute after the cut (`drive_first`); with none, no `drive_first`. */
  firstBlocks?: BlockWatch;
  /** A third watch of the same kind, for the half minute after the drive in's hand-over (`drive_handed`); with none, no `drive_handed`. */
  handedBlocks?: BlockWatch;
  /** Calls `fn` after `ms`; returns what cancels it. With none, `drive_first` and `drive_handed` are told only where their watches end sooner. */
  later?(ms: number, fn: () => void): () => void;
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
  /** The card's own time (`CARD_FIXED_MS`) is up: the black from here is watched for main-thread blocks, until the engage. Told again, it does nothing. */
  fixedUp(): void;
  /** The page was hidden: `drive_first` and `drive_handed` are told with what they have, and no block is counted more. */
  hidden(): void;
  /** The drive in handed the car to the player: `drive_handed`'s watch begins. Told again, or with no cut told, it does nothing. */
  handed(): void;
  /** The hand-off is over, by any road (the cut, a failure, the session's disposal, the page hidden for good): the black's blocks are counted no more. */
  stopBlocks(): void;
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
  /** The blocks' watch has been started for the first card. */
  let watched = false;
  /** `drive_first`'s watch: when it began (the page's ms), what ends it by time, and the `deviceKept` the row said. */
  let firstAt: number | null = null;
  let firstCancel: (() => void) | null = null;
  let firstKept: boolean | undefined;
  /** `drive_handed`'s watch: when it began, what ends it by time, and what its row says beside the watch's read. */
  let handedAt: number | null = null;
  let handedCancel: (() => void) | null = null;
  let handedMore: { at?: number; modelsLeft: boolean; deviceKept?: boolean } = { modelsLeft: false };
  let handedTold = false;
  /** `drive_in`'s fields at the first engage, sent at the cut. */
  let pending: RowFields | null = null;
  /** `drive_why`'s fields at the same engage, sent beside it. */
  let pendingWhy: RowFields | null = null;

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

  /** Ends `drive_first`'s watch, if it runs, and tells its row with what it has. */
  const endFirst = (): void => {
    if (firstAt === null) return;
    const began = firstAt;
    const cancel = firstCancel;
    firstAt = null;
    firstCancel = null;
    guard(() => cancel?.());
    guard(() => {
      let read: BlockDetail | null = null;
      try {
        read = deps.firstBlocks?.read() ?? null;
      } catch {
        read = null;
      }
      guard(() => deps.firstBlocks?.stop());
      told("drive_first", driveFirstFields(read, deps.now() - began, deps.machine(), firstKept), "beacon");
    });
  };

  /** Ends `drive_handed`'s watch, if it runs, and tells its row with what it has. */
  const endHanded = (): void => {
    if (handedAt === null) return;
    const began = handedAt;
    const cancel = handedCancel;
    handedAt = null;
    handedCancel = null;
    guard(() => cancel?.());
    guard(() => {
      let read: BlockDetail | null = null;
      try {
        read = deps.handedBlocks?.read() ?? null;
      } catch {
        read = null;
      }
      guard(() => deps.handedBlocks?.stop());
      told("drive_handed", driveHandedFields(read, deps.now() - began, deps.machine(), handedMore), "beacon");
    });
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
        guard(() => deps.blocks?.stop());
        endFirst();
        endHanded();
        told("cold_start", coldStartFields(deps.machine(), { ...flags, run: runs }, deps.keep(false)), "send");
      });
    },
    coldStopped() {
      coldRun = null;
      // A session stopping after the cut's engage is the drive in's going: what `drive_first` and `drive_handed` have is told.
      endFirst();
      endHanded();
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
    fixedUp() {
      guard(() => {
        if (!firstCard() || pending !== null || watched) return;
        watched = true;
        deps.blocks?.start();
      });
    },
    stopBlocks() {
      guard(() => deps.blocks?.stop());
    },
    hidden() {
      guard(() => deps.blocks?.stop());
      endFirst();
      endHanded();
    },
    handed() {
      guard(() => {
        // The first card's drive in only, once, and after its cut: a later session's hand-over is not the opening's.
        if (deps.handedBlocks === undefined || !driveTold || handedTold || handedAt !== null || cards !== 1) return;
        handedTold = true;
        const marks = deps.marks();
        const now = deps.now();
        const models = marks.models;
        handedMore = {
          ...(marks.engage === undefined ? {} : { at: now - marks.engage }),
          modelsLeft: models === undefined || (cardFrom !== null && models < cardFrom),
          ...(firstKept === undefined ? {} : { deviceKept: firstKept }),
        };
        deps.handedBlocks.start();
        handedAt = now;
        handedCancel = deps.later?.(HANDED_WATCH_MS, endHanded) ?? null;
      });
    },
    engaging(drive, hidMs) {
      guard(() => {
        if (!firstCard() || pending !== null) return;
        const marks = deps.marks();
        // What the engine and the watch say is a bonus to the row: either failing leaves the row without it.
        let blocks: BlockRead | null = null;
        let engine: unknown;
        try {
          blocks = deps.blocks?.read() ?? null;
        } catch {
          blocks = null;
        }
        guard(() => deps.blocks?.stop());
        try {
          engine = deps.engineReady?.();
        } catch {
          engine = undefined;
        }
        pending = driveInFields(marks, deps.machine(), { kept: keptLook(marks, deps.lastLook()), drive, heap: deps.heap(), hidMs, from: cardFrom, keep: deps.keep(true), engine, blocks });
        try {
          pendingWhy = driveWhyFields(marks, deps.machine(), engine);
        } catch {
          pendingWhy = null;
        }
        guard(() => {
          if (deps.firstBlocks === undefined || firstAt !== null) return;
          firstKept = typeof pending?.deviceKept === "boolean" ? pending.deviceKept : undefined;
          deps.firstBlocks.start();
          firstAt = deps.now();
          firstCancel = deps.later?.(FIRST_WATCH_MS, endFirst) ?? null;
        });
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
        const why = pendingWhy;
        pendingWhy = null;
        // `drive_why` beside it, at the same moment, one beacon for both; its own failure costs the game nothing and `drive_in` nothing.
        told("drive_in", fields, "no");
        if (why !== null) guard(() => deps.send("drive_why", why));
        deps.flush(true);
      });
    },
    failed(why) {
      guard(() => {
        if (!firstCard()) return;
        driveTold = true;
        pending = null;
        pendingWhy = null;
        guard(() => deps.blocks?.stop());
        told("drive_failed", driveFailedFields(deps.marks(), why, deps.now()), "beacon");
      });
    },
  };
}
