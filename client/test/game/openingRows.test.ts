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
  it("cold_start says the machine, whether the town is kept for the drive and whether it plays alone", () => {
    const fields = coldStartFields(PHONE, { keeps: false, alone: true, run: 1 });
    expect(fields).toEqual({ tier: "low", low: true, finger: true, keeps: false, alone: true, run: 1 });
    expectAdmitted("cold_start", fields);
    expect(coldStartFields({ tier: null, finger: false }, { keeps: true, alone: true, run: 2 })).toMatchObject({ tier: "unknown", low: false });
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
    const fields = driveInFields(ALL_MARKS, PHONE, { kept: "built", drive: true, heap: { heap: 412, heapTotal: 530 } })!;
    expect(fields.black).toBe(12_000);
    expect(fields).toMatchObject({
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
    });
    for (const stage of DRIVE_STAGES) expect(fields[stage]).toBeTypeOf("number");
    // Marks that are not stages are not sent.
    expect(fields).not.toHaveProperty("reset");
    expect(fields).not.toHaveProperty("due");
    expectAdmitted("drive_in", fields);
  });

  it("drive_in leaves out a stage that had not stood, says the bound where it came, and leaves out a heap the browser does not say", () => {
    const marks = Object.fromEntries(Object.entries(ALL_MARKS).filter(([name]) => !["textures", "models", "stands"].includes(name)));
    const fields = driveInFields({ ...marks, bound: CARD_AT + 32_000 }, DESKTOP, { kept: "hit", drive: true, heap: {} })!;
    expect(fields).not.toHaveProperty("textures");
    expect(fields).not.toHaveProperty("models");
    expect(fields).not.toHaveProperty("stands");
    expect(fields).not.toHaveProperty("heap");
    expect(fields).not.toHaveProperty("heapTotal");
    expect(fields.bound).toBe(true);
  });

  it("drive_in is nothing without a card or an engage", () => {
    expect(driveInFields({ card: 1 }, PHONE, { kept: "none", drive: true, heap: {} })).toBeNull();
    expect(driveInFields({ engage: 1 }, PHONE, { kept: "none", drive: true, heap: {} })).toBeNull();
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
  const tell = createOpeningTell({
    send: (name, fields) => {
      rows.push({ name, fields });
      log.push(name);
    },
    flush: () => void log.push("flush"),
    now: () => now,
    marks: () => marks,
    machine: () => machine,
    lastLook: () => look,
    heap: () => ({ heap: 300 }),
  });
  return {
    tell,
    log,
    rows,
    marks,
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
    t.tell.engaging(true);
    expect(t.log).toEqual(["cold_start", "flush", "cold_loaded", "title_card", "flush", "drive_in", "flush"]);
    expect(t.row("title_card")).toEqual({ ms: 89_000, tier: "low", low: true, finger: true });
    expect(t.row("drive_in")).toMatchObject({ black: 3_000, launched: 400, roadWaitOver: 1_500, stands: 8_000, kept: "built", drive: true, heap: 300 });
    // A second ask for the mouse (a refused lock, then a click) sends nothing more, nor does a failure after the cut.
    t.tell.engaging(true);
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
    t.tell.engaging(false);
    expect(t.log).toEqual(["title_card", "flush", "drive_failed", "flush"]);
    expect(t.row("drive_failed")).toEqual({ why: "start", stage: "launched", ms: 10_000 });
  });

  it("sends the card's and the drive's rows for the page's first card only: the marks they read are the first in the page's life", () => {
    const t = telling(DESKTOP);
    t.mark("card");
    t.tell.coldStarted({ keeps: true, alone: true });
    t.tell.card();
    t.mark("engage");
    t.tell.engaging(true);
    // The opening played again from Settings: a new cold open is told, its card and cut are not.
    t.tell.coldStarted({ keeps: true, alone: true });
    t.tell.card();
    t.tell.engaging(true);
    t.tell.failed("start");
    expect(t.log).toEqual(["cold_start", "flush", "title_card", "flush", "drive_in", "flush", "cold_start", "flush"]);
    expect(t.rows.filter((r) => r.name === "cold_start").map((r) => r.fields.run)).toEqual([1, 2]);
  });
});
