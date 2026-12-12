// What the page tells of the opening (`game/opening/openingRows.ts`): the rows' fields from the marks, and when each row is sent.
import { describe, expect, it } from "vitest";
import type { BlockDetail, BlockWatch } from "../../src/game/opening/blackBlocks.js";
import { CARD_BLACK_MS, CARD_MS } from "../../src/game/coldOpen/titleCard.js";
import {
  CARD_FIXED_MS,
  DRIVE_STAGES,
  blackParts,
  coldLoadedFields,
  coldStartFields,
  createOpeningTell,
  driveFailedFields,
  driveFirstFields,
  driveHandedFields,
  FIRST_WATCH_MS,
  HANDED_WATCH_MS,
  driveInFields,
  driveWhyFields,
  engineFields,
  keptLook,
  stageReached,
  titleCardFields,
  type KeepFields,
  type OpeningTellDeps,
  type Machine,
  type RowFields,
} from "../../src/game/opening/openingRows.js";

/** The server's rules for a row (the engine's server, `telemetry.ts`): its name, its keys, its values, and how many fields it may carry. */
const EVENT_NAME = /^[a-z][a-z0-9_]{0,31}$/;
const FIELD_KEY = /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/;
const MAX_FIELDS = 40;
/** What the engine adds to an event while a match runs (`context`): the match, its world, its seed, and the lobby. */
const CONTEXT_FIELDS = 4;

function expectAdmitted(name: string, fields: RowFields): void {
  expect(name).toMatch(EVENT_NAME);
  expect(Object.keys(fields).length + CONTEXT_FIELDS).toBeLessThanOrEqual(MAX_FIELDS);
  for (const [key, value] of Object.entries(fields)) {
    expect(key).toMatch(FIELD_KEY);
    if (typeof value === "number") expect(Number.isFinite(value)).toBe(true);
    else expect(["string", "boolean"]).toContain(typeof value);
  }
}

const PHONE: Machine = { tier: "low", finger: true };
/** The keep's fields: a phone that kept, and a machine with no phone keep and nothing turning it off. */
const PHONE_KEPT: KeepFields = { keepPhone: true, keepOff: "none" };
const NO_PHONE: KeepFields = { keepPhone: false, keepOff: "none" };
const DESKTOP: Machine = { tier: "high", finger: false };

/** A drive in whose card went up at 10 s into the page, and every stage stood after it, the cut 12 s past the card's own time. */
const CARD_AT = 10_000;
const ALL_MARKS: Record<string, number> = {
  reset: 2_000,
  imagesAheadIn: 4_000,
  imagesKept: 9_000,
  card: CARD_AT,
  launched: CARD_AT + 400,
  roadWaitOver: CARD_AT + 1_500,
  built: CARD_AT + 6_000,
  meshes: CARD_AT + 6_100,
  town: CARD_AT + 6_200,
  textures: CARD_AT + 8_000,
  carMade: CARD_AT + 2_000,
  car: CARD_AT + 2_100,
  models: CARD_AT + 15_000,
  engineReady: CARD_AT + 14_000,
  stands: CARD_AT + 18_900,
  due: CARD_AT + CARD_FIXED_MS,
  engage: CARD_AT + CARD_FIXED_MS + 12_000,
};

describe("the card's own time", () => {
  it("is the title on the card and the least of black after it: the cut to the game is due then, at the soonest", () => {
    expect(CARD_FIXED_MS).toBe(CARD_MS + CARD_BLACK_MS);
    expect(CARD_FIXED_MS).toBe(7050);
  });
});

describe("the rows' fields", () => {
  it("cold_start says the machine, whether the town is kept for the drive, whether it plays alone, and the phone's keep", () => {
    const fields = coldStartFields(PHONE, { keeps: false, alone: true, run: 1 }, { keepPhone: false, keepOff: "switch" });
    expect(fields).toEqual({ tier: "low", low: true, finger: true, keeps: false, alone: true, run: 1, keepPhone: false, keepOff: "switch" });
    expectAdmitted("cold_start", fields);
    expect(coldStartFields({ tier: null, finger: false }, { keeps: true, alone: true, run: 2 }, NO_PHONE)).toMatchObject({ tier: "unknown", low: false, keepPhone: false, keepOff: "none" });
  });

  it("cold_loaded says how long from Play the loading screen stood, how long past the engine's ready, and why it went", () => {
    const fields = coldLoadedFields({ played: 1_000, ready: 21_000, gone: 33_400.6, end: "items", run: 1 });
    expect(fields).toEqual({ ms: 32_401, held: 12_401, end: "items", run: 1 });
    expectAdmitted("cold_loaded", fields);
    // A session no Play on this page started has no time from Play.
    expect(coldLoadedFields({ played: null, ready: 5, gone: 5, end: "none", run: 1 })).toEqual({ held: 0, end: "none", run: 1 });
  });

  it("title_card says when the card was cut in, from Play", () => {
    const fields = titleCardFields({ card: CARD_AT }, DESKTOP, 1_000);
    expect(fields).toEqual({ ms: 9_000, tier: "high", low: false, finger: false });
    expectAdmitted("title_card", fields);
  });

  it("drive_in says the black past the card's own time and each stage in ms from the card", () => {
    const fields = driveInFields(ALL_MARKS, PHONE, { kept: "built", drive: true, heap: { heap: 412, heapTotal: 530 }, hidMs: 0, from: null, keep: PHONE_KEPT })!;
    expect(fields.black).toBe(12_000);
    expect(fields).toMatchObject({
      hidMs: 0,
      launched: 400,
      roadWaitOver: 1_500,
      built: 6_000,
      town: 6_200,
      textures: 8_000,
      car: 2_100,
      models: 15_000,
      engineReady: 14_000,
      stands: 18_900,
      // Decoded ahead under the cold open: before the card, so less than nothing from it.
      imagesAheadIn: -6_000,
      imagesKept: -1_000,
      bound: false,
      kept: "built",
      drive: true,
      tier: "low",
      low: true,
      finger: true,
      heap: 412,
      heapTotal: 530,
      keepPhone: true,
      keepOff: "none",
    });
    for (const stage of DRIVE_STAGES) expect(fields[stage]).toBeTypeOf("number");
    // Marks that are not stages are not sent.
    expect(fields).not.toHaveProperty("reset");
    expect(fields).not.toHaveProperty("due");
    expectAdmitted("drive_in", fields);
  });

  it("drive_in leaves out a stage that had not stood, says the bound where it came, and leaves out a heap the browser does not say", () => {
    const marks = Object.fromEntries(Object.entries(ALL_MARKS).filter(([name]) => !["textures", "models", "stands"].includes(name)));
    const fields = driveInFields({ ...marks, bound: CARD_AT + 32_000 }, DESKTOP, { kept: "hit", drive: true, heap: {}, hidMs: 0, from: null, keep: NO_PHONE })!;
    expect(fields).not.toHaveProperty("textures");
    expect(fields).not.toHaveProperty("models");
    expect(fields).not.toHaveProperty("stands");
    expect(fields).not.toHaveProperty("heap");
    expect(fields).not.toHaveProperty("heapTotal");
    expect(fields.bound).toBe(true);
  });

  it("drive_in is nothing without a card or an engage", () => {
    expect(driveInFields({ card: 1 }, PHONE, { kept: "none", drive: true, heap: {}, hidMs: 0, from: null, keep: NO_PHONE })).toBeNull();
    expect(driveInFields({ engage: 1 }, PHONE, { kept: "none", drive: true, heap: {}, hidMs: 0, from: null, keep: NO_PHONE })).toBeNull();
  });

  it("drive_in says how long the page was hidden since the card, and leaves out a stage marked before this cold open started", () => {
    const fields = driveInFields(ALL_MARKS, PHONE, { kept: "hit", drive: true, heap: {}, hidMs: 90_000.4, from: 5_000, keep: NO_PHONE })!;
    expect(fields.hidMs).toBe(90_000);
    // Black stays the wall clock's: engage less the card less the card's own time.
    expect(fields.black).toBe(12_000);
    // Decoded ahead in an earlier, abandoned cold open (before 5 s): not this one's.
    expect(fields).not.toHaveProperty("imagesAheadIn");
    expect(fields.imagesKept).toBe(-1_000);
    expect(fields.launched).toBe(400);
  });

  it("the kept town's look is the drive in's only once its build has looked, after the road's wait", () => {
    expect(keptLook({}, { outcome: "built" })).toBe("none");
    expect(keptLook({ roadWaitOver: 5 }, { outcome: "hit" })).toBe("hit");
    expect(keptLook({ roadWaitOver: 5 }, null)).toBe("none");
  });

  it("drive_failed says why and the last stage that stood since the card", () => {
    expect(stageReached({ card: 100 })).toBe("card");
    expect(stageReached({ imagesKept: 50, card: 100 })).toBe("card");
    expect(stageReached({ card: 100, launched: 120, carMade: 900, roadWaitOver: 400 })).toBe("carMade");
    const fields = driveFailedFields({ card: 100, launched: 120 }, "town", 5_100);
    expect(fields).toEqual({ why: "town", stage: "launched", ms: 5_000 });
    expectAdmitted("drive_failed", fields);
  });
});

/** The tell on a clock the test moves, with the marks it reads and what it sent and flushed. */
function telling(machine: Machine = PHONE, extra: Partial<Pick<OpeningTellDeps, "engineReady" | "blocks" | "firstBlocks" | "handedBlocks" | "later">> = {}) {
  let now = 0;
  const marks: Record<string, number> = {};
  const log: string[] = [];
  const rows: { name: string; fields: RowFields }[] = [];
  let look: { outcome: "hit" | "miss" | "built" } | null = null;
  const keepAsked: boolean[] = [];
  const tell = createOpeningTell({
    send: (name, fields) => {
      rows.push({ name, fields });
      log.push(name);
    },
    flush: (beacon) => void log.push(beacon ? "beacon" : "flush"),
    now: () => now,
    marks: () => marks,
    machine: () => machine,
    lastLook: () => look,
    heap: () => ({ heap: 300 }),
    keep: (built) => {
      keepAsked.push(built);
      return built ? { keepPhone: true, keepOff: "budget" } : PHONE_KEPT;
    },
    ...extra,
  });
  return {
    tell,
    log,
    rows,
    marks,
    keepAsked,
    at: (ms: number) => void (now = ms),
    mark: (name: string) => void (marks[name] ??= now),
    look: (next: typeof look) => void (look = next),
    row: (name: string) => rows.find((r) => r.name === name)?.fields,
  };
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

describe("when the rows are sent", () => {
  it("sends the opening's rows in order through a cold open and its drive in, flushing after the start, the card and the cut", async () => {
    const t = telling();
    t.at(1_000);
    t.tell.played();
    t.at(3_000);
    t.tell.coldStarted({ keeps: false, alone: true });
    // The engine's ready at 20 s, the cold open's own loading still under way: the screen holds until it is done.
    t.at(20_000);
    let done!: () => void;
    const more = t.tell.held(new Promise<void>((resolve) => (done = resolve)));
    t.at(26_000);
    t.tell.loadMark("loadingEnd");
    t.tell.loadMark("loadingEndItems");
    done();
    await more;
    await settle();
    expect(t.row("cold_loaded")).toEqual({ ms: 25_000, held: 6_000, end: "items", run: 1 });
    // The scene, then the card.
    t.at(90_000);
    t.mark("card");
    t.tell.card();
    t.at(90_400);
    t.mark("launched");
    t.at(91_500);
    t.mark("roadWaitOver");
    t.look({ outcome: "built" });
    t.at(98_000);
    t.mark("stands");
    t.at(90_000 + CARD_FIXED_MS + 3_000);
    t.mark("engage");
    t.tell.engaging(true, 0);
    // The row waits for the cut, which comes at once where the controls took the mouse.
    expect(t.log).toEqual(["cold_start", "flush", "cold_loaded", "title_card", "beacon"]);
    t.tell.cut(false);
    expect(t.log).toEqual(["cold_start", "flush", "cold_loaded", "title_card", "beacon", "drive_in", "drive_why", "beacon"]);
    expect(t.row("title_card")).toEqual({ ms: 89_000, tier: "low", low: true, finger: true });
    expect(t.row("drive_in")).toMatchObject({ black: 3_000, hidMs: 0, cutMs: 0, launched: 400, roadWaitOver: 1_500, stands: 8_000, kept: "built", drive: true, heap: 300 });
    // The phone's keep: the cold open's start says it before any town was offered to the keep, the drive in's with the budget known.
    expect(t.row("cold_start")).toMatchObject({ keepPhone: true, keepOff: "none" });
    expect(t.row("drive_in")).toMatchObject({ keepPhone: true, keepOff: "budget" });
    expect(t.keepAsked).toEqual([false, true]);
    // Another ask for the mouse, or another cut, sends nothing more, nor does a failure after the cut.
    t.tell.engaging(true, 0);
    t.tell.cut(false);
    t.tell.failed("start");
    expect(t.log.filter((n) => n === "drive_in" || n === "drive_failed")).toEqual(["drive_in"]);
    for (const { name, fields } of t.rows) expectAdmitted(name, fields);
  });

  it("tells the loading screen's going at once where nothing is held, and why the hold ended where it was bound or the session went", async () => {
    const t = telling();
    t.tell.played();
    t.tell.coldStarted({ keeps: true, alone: true });
    t.tell.loadMark("loadingEndItems");
    expect(t.tell.held(null)).toBeNull();
    expect(t.row("cold_loaded")).toMatchObject({ end: "items", held: 0 });

    const bound = telling();
    bound.tell.coldStarted({ keeps: true, alone: true });
    const boundMore = bound.tell.held(Promise.resolve());
    bound.tell.loadMark("loadingEndBound");
    await boundMore;
    expect(bound.row("cold_loaded")).toMatchObject({ end: "bound" });

    const gone = telling();
    gone.tell.coldStarted({ keeps: true, alone: true });
    let drop!: () => void;
    const goneMore = gone.tell.held(new Promise<void>((resolve) => (drop = resolve)));
    gone.tell.coldStopped();
    drop();
    await goneMore;
    expect(gone.row("cold_loaded")).toMatchObject({ end: "gone" });
  });

  it("tells nothing of the loading screen for a session that is not the cold open's, and hands its hold back as it was", () => {
    const t = telling();
    expect(t.tell.held(null)).toBeNull();
    const more = Promise.resolve();
    expect(t.tell.held(more)).toBe(more);
    t.tell.coldStarted({ keeps: true, alone: true });
    t.tell.coldStopped();
    expect(t.tell.held(more)).toBe(more);
    expect(t.log).toEqual(["cold_start", "flush"]);
  });

  it("sends drive_failed once, with the stage reached, where the hand-off's session does not come", () => {
    const t = telling();
    t.at(50_000);
    t.mark("card");
    t.tell.card();
    t.at(50_300);
    t.mark("launched");
    t.at(60_000);
    t.tell.failed("start");
    t.tell.failed("town");
    t.mark("engage");
    t.tell.engaging(false, 0);
    t.tell.cut(false);
    expect(t.log).toEqual(["title_card", "beacon", "drive_failed", "beacon"]);
    expect(t.row("drive_failed")).toEqual({ why: "start", stage: "launched", ms: 10_000 });
  });

  it("sends the card's and the drive's rows for the page's first card only: the marks they read are the first in the page's life", () => {
    const t = telling(DESKTOP);
    t.mark("card");
    t.tell.coldStarted({ keeps: true, alone: true });
    t.tell.card();
    t.mark("engage");
    t.tell.engaging(true, 0);
    t.tell.cut(false);
    // The opening played again from Settings: a new cold open is told, its card and cut are not.
    t.tell.coldStarted({ keeps: true, alone: true });
    t.tell.card();
    t.tell.engaging(true, 0);
    t.tell.cut(false);
    t.tell.failed("start");
    expect(t.log).toEqual(["cold_start", "flush", "title_card", "beacon", "drive_in", "drive_why", "beacon", "cold_start", "flush"]);
    expect(t.rows.filter((r) => r.name === "cold_start").map((r) => r.fields.run)).toEqual([1, 2]);
  });

  it("says the click's wait at the cut where the controls were refused the mouse, and the time the page was hidden", () => {
    const t = telling();
    t.at(10_000);
    t.mark("card");
    t.tell.card();
    t.at(10_000 + CARD_FIXED_MS + 2_000);
    t.mark("engage");
    t.tell.engaging(true, 1_500);
    // Refused: the click asks again, and the fields stay those of the first ask.
    t.at(10_000 + CARD_FIXED_MS + 5_000);
    t.mark("engage");
    t.tell.engaging(true, 9_999);
    t.tell.cut(true);
    expect(t.row("drive_in")).toMatchObject({ black: 2_000, hidMs: 1_500, cutMs: 3_000 });
    expectAdmitted("drive_in", t.row("drive_in")!);
  });

  it("sends drive_failed in place of a drive_in still waiting for its cut", () => {
    const t = telling();
    t.mark("card");
    t.tell.card();
    t.mark("engage");
    t.tell.engaging(true, 0);
    t.tell.failed("town");
    t.tell.cut(false);
    expect(t.log).toEqual(["title_card", "beacon", "drive_failed", "beacon"]);
  });

  it("leaves out the marks of an abandoned cold open: a second Play on the page reports only this run's", () => {
    const t = telling();
    t.at(1_000);
    t.tell.coldStarted({ keeps: true, alone: true });
    t.at(4_000);
    t.mark("imagesAheadIn");
    // Back to the title before the catch, then Play again.
    t.tell.coldStopped();
    t.at(30_000);
    t.tell.coldStarted({ keeps: true, alone: true });
    t.at(40_000);
    t.mark("card");
    t.tell.card();
    t.at(40_000 + CARD_FIXED_MS);
    t.mark("engage");
    t.tell.engaging(true, 0);
    t.tell.cut(false);
    expect(t.row("drive_in")).not.toHaveProperty("imagesAheadIn");
    expect(t.row("drive_in")).toMatchObject({ black: 0 });
  });
});

describe("the tell never stops the game", () => {
  /** A tell whose every dependency throws. */
  function broken() {
    const boom = (): never => {
      throw new Error("telemetry");
    };
    return createOpeningTell({ send: boom, flush: boom, now: boom, marks: boom, machine: boom, lastLook: boom, heap: boom, keep: boom });
  }

  it("catches what each call throws", () => {
    const tell = broken();
    expect(() => {
      tell.played();
      tell.coldStarted({ keeps: true, alone: true });
      tell.loadMark("loadingEndItems");
      tell.held(null);
      tell.card();
      tell.engaging(true, 0);
      tell.cut(true);
      tell.failed("start");
      tell.coldStopped();
    }).not.toThrow();
  });

  it("hands the loading screen's hold back as it came, whatever the row does", async () => {
    let fail = false;
    const tell = createOpeningTell({
      send: () => {
        if (fail) throw new Error("telemetry");
      },
      flush: () => undefined,
      now: () => 0,
      marks: () => ({}),
      machine: () => PHONE,
      lastLook: () => null,
      heap: () => ({}),
      keep: () => NO_PHONE,
    });
    tell.coldStarted({ keeps: true, alone: true });
    fail = true;
    const more = Promise.resolve();
    expect(tell.held(more)).toBe(more);
    await more;
    await settle();
    // A hold that fails is handed back failing, as it came: the row adds no failure of its own.
    tell.coldStopped();
    tell.coldStarted({ keeps: true, alone: true });
    const failing = Promise.reject(new Error("hold"));
    expect(tell.held(failing)).toBe(failing);
    await expect(failing).rejects.toThrow("hold");
  });
});

/** What `__engineReady()` says (the engine's marks in the page's ms, its wait's counts and the stall's sums), for a session launched at CARD_AT + 400. */
const ENGINE = {
  marks: { sceneryReady: CARD_AT + 9_000, drawnSettled: CARD_AT + 9_300 },
  settle: { tries: 20, waits: { modules: 2, pipelines: 5, makes: 3 }, last: "makes" },
  compiles: 61,
  device: { kept: false, off: "unasked", maps: 0 },
  stall: { compileMs: 1_320, compileMaxMs: 240, compileLast: "x".repeat(60), compileLastMs: 9_100, blockMs: 900, blockMaxMs: 300, settleBlockMs: 120, blockBy: "longtask" },
};

describe("what the engine says of the wait", () => {
  it("reads the counts, the stall's sums and the device, the marks as ms from the card, and cuts the pipeline's label to 40 characters", () => {
    const fields = engineFields(ENGINE, CARD_AT, CARD_AT + 400);
    expect(fields).toEqual({
      scenery: 9_000,
      settled: 9_300,
      waitModules: 2,
      waitPipelines: 5,
      waitMakes: 3,
      compiles: 61,
      compileMs: 1_320,
      compileMaxMs: 240,
      compileLastMs: 9_100,
      blockBy: "longtask",
      blockMs: 900,
      blockMaxMs: 300,
      settleBlockMs: 120,
      compileLast: "x".repeat(40),
      deviceKept: false,
      deviceKeptOff: "unasked",
    });
  });

  it("moves the engine's launch-relative scenery and settled to ms from the card by the launched mark", () => {
    const fields = engineFields({ sceneryMs: 8_000, settledMs: 8_500 }, CARD_AT, CARD_AT + 400);
    expect(fields).toEqual({ scenery: 8_400, settled: 8_900 });
    // Without a launched mark there is nothing to move them by.
    expect(engineFields({ sceneryMs: 8_000 }, CARD_AT, undefined)).toEqual({});
  });

  it("gives nothing for an engine without the fields, or no engine, or a record of the wrong kind", () => {
    expect(engineFields(undefined, CARD_AT, 1)).toEqual({});
    expect(engineFields(null, CARD_AT, 1)).toEqual({});
    expect(engineFields("record", CARD_AT, 1)).toEqual({});
    expect(engineFields({ marks: { sceneryReady: null }, compiles: "many", stall: { compileMs: NaN, compileLast: "" } }, CARD_AT, 1)).toEqual({});
  });
});

describe("what the black spent", () => {
  it("is the phone's: town 7399, engine ready 9142, the card's 7050, a black of 2092", () => {
    expect(blackParts({ town: 7_399, engineReady: 9_142, scenery: 9_000 }, 2_092)).toEqual({ blackTown: 349, blackEngine: 1_743, blackSettle: 142, blackRest: 0 });
  });

  it("counts a town standing before the card's time as no black, and the engine's wait from the card's time then", () => {
    expect(blackParts({ town: 5_000, engineReady: 9_000, scenery: 2_000 }, 1_950)).toEqual({ blackTown: 0, blackEngine: 1_950, blackSettle: 1_950, blackRest: 0 });
  });

  it("leaves what no stage says to the rest, and a part whose stage did not stand out", () => {
    expect(blackParts({ town: 8_000 }, 3_000)).toEqual({ blackTown: 950, blackRest: 2_050 });
    expect(blackParts({ engineReady: 9_000 }, 2_500)).toEqual({ blackEngine: 1_950, blackRest: 550 });
    expect(blackParts({}, 100)).toEqual({ blackRest: 100 });
  });
});

describe("drive_in says what the black waited for, and drive_why the engine's account", () => {
  const flags = { kept: "hit", drive: true, heap: {}, hidMs: 0, from: null, keep: NO_PHONE } as const;
  const marks = { ...ALL_MARKS, town: CARD_AT + 7_399, engineReady: CARD_AT + 9_142, engage: CARD_AT + CARD_FIXED_MS + 2_092 };

  it("carries the derived parts, the last stage, the black's blocks and whether the device was kept", () => {
    const fields = driveInFields(marks, DESKTOP, { ...flags, engine: ENGINE, blocks: { ms: 340, max: 210, by: "longtask" } })!;
    expect(fields).toMatchObject({ black: 2_092, last: "stands", blackTown: 349, blackEngine: 1_743, blackSettle: 142, blackRest: 0, blackBlockMs: 340, blackBlockMax: 210, deviceKept: false });
    // The engine's account is the other row's.
    for (const key of ["scenery", "compiles", "compileMs", "blockMs", "waitPipelines"]) expect(fields).not.toHaveProperty(key);
    expectAdmitted("drive_in", { ...fields, cutMs: 0 });
  });

  it("fits the server's 40 fields with every stage standing, the heap, the engine's 4 of context and cutMs", () => {
    const fields = driveInFields(ALL_MARKS, PHONE, { ...flags, heap: { heap: 1, heapTotal: 2 }, engine: ENGINE, blocks: { ms: 1, max: 1, by: "frames" }, keep: PHONE_KEPT })!;
    fields.cutMs = 0;
    // Pinned: a field added to the row must fit under the server's limit.
    expect(Object.keys(fields)).toHaveLength(34);
    expect(Object.keys(fields).length + CONTEXT_FIELDS).toBeLessThanOrEqual(MAX_FIELDS);
    for (const key of ["last", "blackTown", "blackEngine", "blackSettle", "blackRest", "blackBlockMs", "blackBlockMax", "deviceKept"]) expect(fields, key).toHaveProperty(key);
  });

  it("leaves the engine's and the blocks' fields out for an engine and a browser that say none", () => {
    const fields = driveInFields(marks, DESKTOP, flags)!;
    for (const key of ["blackSettle", "blackBlockMs", "blackBlockMax", "deviceKept"]) expect(fields).not.toHaveProperty(key);
    expect(fields).toMatchObject({ blackTown: 349, blackEngine: 1_743, last: "stands" });
    expect(driveInFields(marks, DESKTOP, { ...flags, blocks: null })).not.toHaveProperty("blackBlockMs");
  });

  it("drive_why says the black again, every field the engine gives, and the machine, within the limit", () => {
    const fields = driveWhyFields(marks, PHONE, { ...ENGINE, stall: { ...ENGINE.stall, blockBy: "longtask" } })!;
    expect(fields).toEqual({
      black: 2_092,
      scenery: 9_000,
      settled: 9_300,
      waitModules: 2,
      waitPipelines: 5,
      waitMakes: 3,
      compiles: 61,
      compileMs: 1_320,
      compileMaxMs: 240,
      compileLastMs: 9_100,
      blockMs: 900,
      blockMaxMs: 300,
      settleBlockMs: 120,
      blockBy: "longtask",
      compileLast: "x".repeat(40),
      deviceKept: false,
      deviceKeptOff: "unasked",
      tier: "low",
      low: true,
      finger: true,
    });
    expect(Object.keys(fields).length + CONTEXT_FIELDS).toBeLessThanOrEqual(MAX_FIELDS);
    expectAdmitted("drive_why", fields);
  });

  it("drive_why with an engine that says nothing is the black and the machine, and is nothing without a card or an engage", () => {
    expect(driveWhyFields(marks, DESKTOP, undefined)).toEqual({ black: 2_092, tier: "high", low: false, finger: false });
    expect(driveWhyFields({ card: 1 }, DESKTOP, ENGINE)).toBeNull();
    expect(driveWhyFields({ engage: 1 }, DESKTOP, ENGINE)).toBeNull();
  });

  it("reads the waits flat on the record as well as under settle.waits", () => {
    expect(engineFields({ waitModules: 4, waitPipelines: 1, waitMakes: 0, deviceKept: true, deviceKeptOff: "lost" }, CARD_AT, undefined)).toEqual({
      waitModules: 4,
      waitPipelines: 1,
      waitMakes: 0,
      deviceKept: true,
      deviceKeptOff: "lost",
    });
  });
});

describe("the tell and the black's blocks", () => {
  it("starts the watch when the card's time is up, reads and stops it at the engage, and puts what it read and the engine's account in the row", () => {
    const calls: string[] = [];
    const blocks: BlockWatch = {
      start: () => void calls.push("start"),
      read: () => (calls.push("read"), { ms: 400, max: 250, by: "frames", maxAt: 0, over250: 1, first250At: 0 }),
      stop: () => void calls.push("stop"),
    };
    const t = telling(PHONE, { engineReady: () => ENGINE, blocks });
    t.mark("card");
    t.tell.card();
    t.tell.fixedUp();
    t.tell.fixedUp();
    t.mark("engage");
    t.tell.engaging(true, 0);
    t.tell.cut(false);
    expect(calls).toEqual(["start", "read", "stop"]);
    expect(t.row("drive_in")).toMatchObject({ blackBlockMs: 400, blackBlockMax: 250, deviceKept: false });
    expect(t.row("drive_why")).toMatchObject({ compiles: 61, compileMs: 1_320 });
  });

  it("still sends the row where the engine or the watch throws, without what they would have said", () => {
    const blocks: BlockWatch = {
      start: () => undefined,
      read: () => {
        throw new Error("no");
      },
      stop: () => undefined,
    };
    const t = telling(PHONE, {
      engineReady: () => {
        throw new Error("no");
      },
      blocks,
    });
    t.mark("card");
    t.tell.card();
    t.mark("engage");
    t.tell.engaging(true, 0);
    t.tell.cut(false);
    expect(t.log).toEqual(["title_card", "beacon", "drive_in", "drive_why", "beacon"]);
    expect(t.row("drive_why")).toEqual({ black: expect.any(Number), tier: "low", low: true, finger: true });
    expect(t.row("drive_in")).not.toHaveProperty("deviceKept");
    expect(t.row("drive_in")).not.toHaveProperty("blackBlockMs");
  });

  it("stops the watch where the drive's session does not come", () => {
    const calls: string[] = [];
    const blocks: BlockWatch = { start: () => void calls.push("start"), read: () => null, stop: () => void calls.push("stop") };
    const t = telling(PHONE, { blocks });
    t.mark("card");
    t.tell.card();
    t.tell.fixedUp();
    t.tell.failed("town");
    expect(calls).toEqual(["start", "stop"]);
  });

  it("stops the watch when the hand-off is over by any road, and where a new cold open starts, and counts no more after it", () => {
    const calls: string[] = [];
    const blocks: BlockWatch = { start: () => void calls.push("start"), read: () => null, stop: () => void calls.push("stop") };
    const t = telling(PHONE, { blocks });
    t.mark("card");
    t.tell.card();
    t.tell.fixedUp();
    t.tell.stopBlocks();
    // Not started again after: the page was hidden, or the hand-off ended.
    t.tell.fixedUp();
    expect(calls).toEqual(["start", "stop"]);
    t.tell.coldStarted({ keeps: true, alone: true });
    expect(calls).toEqual(["start", "stop", "stop"]);
  });

  it("does not let a watch that throws on stop reach the game", () => {
    const blocks: BlockWatch = {
      start: () => undefined,
      read: () => null,
      stop: () => {
        throw new Error("no");
      },
    };
    const t = telling(PHONE, { blocks });
    expect(() => t.tell.stopBlocks()).not.toThrow();
    expect(() => t.tell.coldStarted({ keeps: true, alone: true })).not.toThrow();
  });

});

describe("drive_first", () => {
  const READ: BlockDetail = { ms: 2_100, max: 1_970, by: "longtask", maxAt: 4_200, over250: 2, first250At: 4_200 };

  it("says the time watched, the blocks, when the longest and the first stall began, the machine and where the device was kept", () => {
    const fields = driveFirstFields(READ, 15_000.4, PHONE, true);
    expect(fields).toEqual({ ms: 15_000, blockMs: 2_100, blockMax: 1_970, blockMaxAt: 4_200, blocks250: 2, first250At: 4_200, blockBy: "longtask", tier: "low", low: true, finger: true, deviceKept: true });
    expectAdmitted("drive_first", fields);
  });

  it("leaves out the first stall where none, the blocks where nothing could watch, and deviceKept where unknown", () => {
    expect(driveFirstFields({ ms: 0, max: 0, by: "frames", maxAt: 0, over250: 0 }, 900, DESKTOP)).toEqual({
      ms: 900,
      blockMs: 0,
      blockMax: 0,
      blockMaxAt: 0,
      blocks250: 0,
      blockBy: "frames",
      tier: "high",
      low: false,
      finger: false,
    });
    expect(driveFirstFields(null, -5, DESKTOP)).toEqual({ ms: 0, tier: "high", low: false, finger: false });
  });

  /** A tell with a fake second watch and timer, whose card was cut at the engage. */
  function watching() {
    const calls: string[] = [];
    let fire: (() => void) | null = null;
    let cancelled = 0;
    const firstBlocks: BlockWatch = {
      start: () => void calls.push("start"),
      read: () => (calls.push("read"), READ),
      stop: () => void calls.push("stop"),
    };
    const t = telling(PHONE, {
      firstBlocks,
      later: (ms, fn) => {
        calls.push(`later ${ms}`);
        fire = fn;
        return () => void cancelled++;
      },
    });
    t.at(1_000);
    t.mark("card");
    t.tell.card();
    t.at(1_000 + CARD_FIXED_MS + 100);
    t.mark("engage");
    t.tell.engaging(true, 0);
    t.tell.cut(false);
    return { t, calls, fire: () => fire?.(), cancelled: () => cancelled };
  }

  it("is told 15 s after the engage, once, beside the cut's rows", () => {
    const w = watching();
    expect(w.calls).toEqual(["start", `later ${FIRST_WATCH_MS}`]);
    expect(w.t.log).not.toContain("drive_first");
    w.t.at(1_000 + CARD_FIXED_MS + 100 + FIRST_WATCH_MS);
    w.fire();
    expect(w.t.row("drive_first")).toMatchObject({ ms: 15_000, blockMs: 2_100, blocks250: 2, tier: "low" });
    expect(w.calls).toEqual(["start", `later ${FIRST_WATCH_MS}`, "read", "stop"]);
    // Nothing more once told, whatever ends later.
    w.t.tell.coldStopped();
    w.t.tell.hidden();
    w.t.tell.coldStarted({ keeps: true, alone: true });
    expect(w.t.log.filter((n) => n === "drive_first")).toHaveLength(1);
  });

  for (const [name, end] of [
    ["the session ends", (t: ReturnType<typeof telling>) => t.tell.coldStopped()],
    ["the page is hidden", (t: ReturnType<typeof telling>) => t.tell.hidden()],
    ["a new cold open starts", (t: ReturnType<typeof telling>) => t.tell.coldStarted({ keeps: true, alone: true })],
  ] as const) {
    it(`is told sooner, with the time it watched, where ${name}`, () => {
      const w = watching();
      w.t.at(1_000 + CARD_FIXED_MS + 100 + 4_000);
      end(w.t);
      expect(w.t.row("drive_first")).toMatchObject({ ms: 4_000, blockMs: 2_100 });
      expect(w.cancelled()).toBe(1);
      expect(w.t.log.filter((n) => n === "drive_first")).toHaveLength(1);
    });
  }

  it("is not told where nothing watches, and never throws into the game", () => {
    const quiet = telling(PHONE);
    quiet.mark("card");
    quiet.tell.card();
    quiet.mark("engage");
    quiet.tell.engaging(true, 0);
    quiet.tell.hidden();
    expect(quiet.log).not.toContain("drive_first");

    const bad = telling(PHONE, {
      firstBlocks: {
        start: () => undefined,
        read: () => {
          throw new Error("no");
        },
        stop: () => {
          throw new Error("no");
        },
      },
      later: () => () => {
        throw new Error("no");
      },
    });
    bad.mark("card");
    bad.tell.card();
    bad.mark("engage");
    bad.tell.engaging(true, 0);
    expect(() => bad.tell.hidden()).not.toThrow();
    expect(bad.row("drive_first")).toMatchObject({ ms: 0 });
  });
});

describe("drive_handed", () => {
  const READ: BlockDetail = { ms: 900, max: 320, by: "longtask", maxAt: 3_400, over250: 2, first250At: 60 };

  it("says drive_first's fields, when the hand-over came after the engage, and whether models were left to read", () => {
    const fields = driveHandedFields(READ, 30_000.2, PHONE, { at: 36_730.4, modelsLeft: true, deviceKept: false });
    expect(fields).toEqual({ ms: 30_000, blockMs: 900, blockMax: 320, blockMaxAt: 3_400, blocks250: 2, first250At: 60, blockBy: "longtask", tier: "low", low: true, finger: true, deviceKept: false, at: 36_730, modelsLeft: true });
    expectAdmitted("drive_handed", fields);
    expect(driveHandedFields(null, 10, DESKTOP, { modelsLeft: false })).toEqual({ ms: 10, tier: "high", low: false, finger: false, modelsLeft: false });
  });

  const ENGAGE = 1_000 + CARD_FIXED_MS + 100;

  /** A tell with a fake third watch and timer; `models`, the models' mark stands before the engage; `cut`, the cut is told. */
  function handing(o: { models?: boolean; cut?: boolean } = {}) {
    const calls: string[] = [];
    let fire: (() => void) | null = null;
    let cancelled = 0;
    const handedBlocks: BlockWatch = {
      start: () => void calls.push("start"),
      read: () => (calls.push("read"), READ),
      stop: () => void calls.push("stop"),
    };
    const t = telling(PHONE, {
      handedBlocks,
      later: (ms, fn) => {
        calls.push(`later ${ms}`);
        fire = fn;
        return () => void cancelled++;
      },
    });
    t.at(500);
    t.tell.coldStarted({ keeps: true, alone: true });
    t.at(1_000);
    t.mark("card");
    t.tell.card();
    if (o.models === true) {
      t.at(4_000);
      t.mark("models");
    }
    t.at(ENGAGE);
    t.mark("engage");
    t.tell.engaging(true, 0);
    if (o.cut !== false) t.tell.cut(false);
    return { t, calls, fire: () => fire?.(), cancelled: () => cancelled };
  }

  it("watches from the hand-over and is told 30 s later, once", () => {
    const w = handing();
    expect(w.calls).toEqual([]);
    w.t.at(ENGAGE + 36_730);
    w.t.tell.handed();
    expect(w.calls).toEqual(["start", `later ${HANDED_WATCH_MS}`]);
    expect(w.t.log).not.toContain("drive_handed");
    w.t.at(ENGAGE + 36_730 + HANDED_WATCH_MS);
    w.fire();
    expect(w.t.row("drive_handed")).toMatchObject({ ms: 30_000, at: 36_730, modelsLeft: true, blockMax: 320, blocks250: 2, tier: "low" });
    expect(w.calls).toEqual(["start", `later ${HANDED_WATCH_MS}`, "read", "stop"]);
    // A second hand-over, and every end after the row, tell nothing more.
    w.t.tell.handed();
    w.t.tell.hidden();
    w.t.tell.coldStopped();
    expect(w.t.log.filter((n) => n === "drive_handed")).toHaveLength(1);
    expect(w.calls).toHaveLength(4);
  });

  it("says no models were left where all were read since this cold open started", () => {
    const w = handing({ models: true });
    w.t.at(ENGAGE + 36_730);
    w.t.tell.handed();
    w.t.tell.hidden();
    expect(w.t.row("drive_handed")).toMatchObject({ modelsLeft: false });
  });

  for (const [name, end] of [
    ["the session ends", (t: ReturnType<typeof telling>) => t.tell.coldStopped()],
    ["the page is hidden", (t: ReturnType<typeof telling>) => t.tell.hidden()],
    ["a new cold open starts", (t: ReturnType<typeof telling>) => t.tell.coldStarted({ keeps: true, alone: true })],
  ] as const) {
    it(`is told sooner, with the time it watched, where ${name}`, () => {
      const w = handing();
      w.t.at(ENGAGE + 36_730);
      w.t.tell.handed();
      w.t.at(ENGAGE + 36_730 + 5_000);
      end(w.t);
      expect(w.t.row("drive_handed")).toMatchObject({ ms: 5_000, blockMs: 900 });
      expect(w.cancelled()).toBe(1);
      expect(w.t.log.filter((n) => n === "drive_handed")).toHaveLength(1);
    });
  }

  it("watches nothing before the cut is told, nor where nothing watches, and never throws into the game", () => {
    const early = handing({ cut: false });
    early.t.tell.handed();
    expect(early.calls).toEqual([]);

    const quiet = telling(PHONE);
    quiet.mark("card");
    quiet.tell.card();
    quiet.mark("engage");
    quiet.tell.engaging(true, 0);
    quiet.tell.cut(false);
    quiet.tell.handed();
    quiet.tell.hidden();
    expect(quiet.log).not.toContain("drive_handed");

    const bad = telling(PHONE, {
      handedBlocks: {
        start: () => undefined,
        read: () => {
          throw new Error("no");
        },
        stop: () => {
          throw new Error("no");
        },
      },
      later: () => () => {
        throw new Error("no");
      },
    });
    bad.mark("card");
    bad.tell.card();
    bad.mark("engage");
    bad.tell.engaging(true, 0);
    bad.tell.cut(false);
    expect(() => bad.tell.handed()).not.toThrow();
    expect(() => bad.tell.hidden()).not.toThrow();
    expect(bad.row("drive_handed")).toMatchObject({ ms: 0, modelsLeft: true });
  });
});
