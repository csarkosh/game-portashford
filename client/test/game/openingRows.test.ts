// What the page tells of the opening (`game/opening/openingRows.ts`): the rows' fields from the marks, and when each row is sent.
import { describe, expect, it } from "vitest";
import { CARD_BLACK_MS, CARD_MS } from "../../src/game/coldOpen/titleCard.js";
import {
  CARD_FIXED_MS,
  DRIVE_STAGES,
  coldLoadedFields,
  coldStartFields,
  createOpeningTell,
  driveFailedFields,
  driveInFields,
  keptLook,
  stageReached,
  titleCardFields,
  type KeepFields,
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
function telling(machine: Machine = PHONE) {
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
    expect(t.log).toEqual(["cold_start", "flush", "cold_loaded", "title_card", "beacon", "drive_in", "beacon"]);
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
    expect(t.log).toEqual(["cold_start", "flush", "title_card", "beacon", "drive_in", "beacon", "cold_start", "flush"]);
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
