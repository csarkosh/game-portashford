/**
 * The Opening and transition card: the black between the title card and the drive, from
 * `transition.sql`. One line a kind of machine (`device`: phone or desktop, by whether the main
 * input is touch) and tier (`low`: the session ran on the low tier, `all` every tier), and a line
 * `all`; each for the players and for your own sessions (`who`: `players` or `you`). The card
 * leads with one plain number a device, the players' median black after the title, then says how
 * many sessions that card reached were cut to the drive, failed, were put in the background or were
 * lost in the black, how many drives were hidden on the black (whose black is left out of the
 * medians) and how long the cut waited for a click, and what each stage the black waits for took
 * (median and 90th percentile, in seconds from the card). Under that it says where the time went (`OPENING_WHY`): the black split
 * into its waits, the pipelines the session compiled, whether the graphics device was kept, and the stalls of the drive's first
 * seconds and of the half minute after the player takes the wheel. Your own lines are named "Your sessions".
 * Pure over the rows, so the shaping is tested without a page.
 *
 * Its figures arrive as BigQuery sends them, numbers possibly as strings, and a figure no row of
 * a line had is null.
 */

import { card, yours } from "./views.js";
import { el, table, tile, type Column } from "./charts.js";
import { present } from "./verdicts.js";
import type { Row } from "./source.js";

/** The stages the black waits for, in the order they stand, by the query's column stem. Before the card (below zero) come last. */
export const OPENING_STAGES: { key: string; words: string }[] = [
  { key: "launched", words: "Session launched" },
  { key: "engine_ready", words: "Engine ready" },
  { key: "road_wait_over", words: "Road and car wait over" },
  { key: "built", words: "Town made" },
  { key: "meshes", words: "Meshes" },
  { key: "town", words: "Town in" },
  { key: "textures", words: "Textures" },
  { key: "car_made", words: "Car made" },
  { key: "car", words: "Car" },
  { key: "models", words: "Models" },
  { key: "stands", words: "Standing" },
  { key: "images_ahead_in", words: "Images ahead in (before the card)" },
  { key: "images_kept", words: "Images kept (before the card)" },
];

/**
 * Where the time went, a row a figure of the query: `pair`, a median and a 90th percentile in seconds (`<key>_s_median`, `<key>_s_p90`);
 * `counts`, the same of a count (`<key>_median`, `<key>_p90`); `seconds`, one median (`<key>`); `share`, a share of the drives
 * (`<key>`, 0 to 1); `text`, the most common word (`<key>`).
 */
export const OPENING_WHY: { key: string; words: string; kind: "pair" | "counts" | "seconds" | "share" | "text" }[] = [
  { key: "black_town", words: "Black: waiting for the town", kind: "pair" },
  { key: "black_engine", words: "Black: after the town, until the engine was ready", kind: "pair" },
  { key: "black_settle", words: "Of that, after the scenery stood", kind: "pair" },
  { key: "black_rest", words: "Black: neither of those", kind: "pair" },
  { key: "black_block", words: "Black: the page's thread blocked", kind: "pair" },
  { key: "compiles", words: "Pipelines compiled", kind: "counts" },
  { key: "compile_s", words: "Their compiling, summed", kind: "pair" },
  { key: "wait_pipelines", words: "Frames that waited on a pipeline", kind: "counts" },
  { key: "device_kept_share", words: "Graphics device kept from the cold open", kind: "share" },
  { key: "last", words: "Last to stand before the cut, most often", kind: "text" },
  { key: "compile_last", words: "Last pipeline compiled, most often", kind: "text" },
  { key: "first_block_s_median", words: "First 15 s of the drive: blocked in all, median", kind: "seconds" },
  { key: "first_block_max_s_median", words: "First 15 s of the drive: longest block, median", kind: "seconds" },
  { key: "first_stall_share", words: "First 15 s of the drive: drives with a stall of 0.25 s or more", kind: "share" },
  { key: "handed_block_max_s_median", words: "30 s after taking the wheel: longest block, median", kind: "seconds" },
  { key: "handed_stall_share", words: "30 s after taking the wheel: drives with a stall of 0.25 s or more", kind: "share" },
  { key: "models_left_share", words: "Models still to be read after taking the wheel", kind: "share" },
];

const DEVICES = ["phone", "desktop"] as const;
const num = (v: unknown): number => present(v) ?? 0;
const text = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
const seconds = (v: number | null): string => (v === null ? "–" : `${v.toFixed(1)} s`);
const isAllTiers = (low: unknown): boolean => text(low) === "all";
const NONE = "–";
const count = (v: number | null): string => (v === null ? NONE : String(Math.round(v)));
/** A pair as the card writes it, or the dash where the line has neither. */
const pairOf = (a: number | null, b: number | null, say: (v: number | null) => string): string => (a === null && b === null ? NONE : `${say(a)} / ${say(b)}`);

/** What a line says for each row of `OPENING_WHY`, as the card writes it; the dash where the line's rows did not say. */
export function whyOf(row: Row): string[] {
  return OPENING_WHY.map(({ key, kind }) => {
    if (kind === "pair") {
      // `compile_s` is the stem already: its columns are `compile_s_median` and `compile_s_p90`.
      const stem = key.endsWith("_s") ? key : `${key}_s`;
      return pairOf(present(row[`${stem}_median`]), present(row[`${stem}_p90`]), (v) => (v === null ? NONE : `${v.toFixed(2)} s`));
    }
    if (kind === "counts") return pairOf(present(row[`${key}_median`]), present(row[`${key}_p90`]), count);
    if (kind === "seconds") {
      const v = present(row[key]);
      return v === null ? NONE : `${v.toFixed(2)} s`;
    }
    if (kind === "share") {
      const v = present(row[key]);
      return v === null ? NONE : `${Math.round(v * 100)}%`;
    }
    return text(row[key]) === "" ? NONE : text(row[key]);
  });
}

/**
 * One line's name: "Phone, low tier", "Desktop, other tiers", "Phone" for a device over every tier,
 * "All sessions"; your own, "Your sessions" over everything and "Your sessions: Phone, low tier".
 */
export function lineName(row: Row): string {
  const device = text(row.device);
  const low = text(row.low);
  const name = device.charAt(0).toUpperCase() + device.slice(1);
  const machine = device === "all" ? "" : low === "true" ? `${name}, low tier` : low === "false" ? `${name}, other tiers` : name;
  if (yours(row)) return machine === "" ? "Your sessions" : `Your sessions: ${machine}`;
  return machine === "" ? "All sessions" : machine;
}

/** The players' rows, without your own. */
export const playersOf = (rows: Row[]): Row[] => rows.filter((r) => !yours(r));

/**
 * The line that speaks for a device, of the players' rows: its row over every tier (`low = 'all'`)
 * where the query has one, else the row with the most cuts (its `drives`), which the caller names
 * with `lineName`.
 */
export function deviceRow(rows: Row[], device: string): Row | null {
  const own = playersOf(rows).filter((r) => text(r.device) === device);
  return own.find((r) => isAllTiers(r.low)) ?? own.reduce<Row | null>((best, r) => (best === null || num(r.drives) > num(best.drives) ? r : best), null);
}

/** The black's median, in seconds, of a line (null where none was cut). */
export const blackOf = (row: Row | null): number | null => (row === null ? null : present(row.black_s_median));

export type OpeningLine = {
  name: string;
  carded: number;
  cut: number;
  failed: number;
  hidden: number;
  lost: number;
  median: number | null;
  p90: number | null;
  hiddenDrives: number;
  hidMedian: number | null;
  cutMedian: number | null;
  cutP90: number | null;
  bound: number;
  kept: { hit: number; built: number; miss: number };
  stages: { key: string; words: string; median: number | null; p90: number | null }[];
  /** `whyOf` the line, a word a row of `OPENING_WHY`. */
  why: string[];
};

/**
 * The query's lines in the order the card shows them: the players' first, then your own; within
 * each, all, then phone before desktop, the device over every tier first, then the low tier.
 */
export function openingLines(rows: Row[]): OpeningLine[] {
  const order = (r: Row): number =>
    (yours(r) ? 100 : 0) + (text(r.device) === "all" ? 0 : text(r.device) === "phone" ? 1 : 2) * 10 + (isAllTiers(r.low) ? 0 : text(r.low) === "true" ? 1 : 2);
  return [...rows]
    .sort((a, b) => order(a) - order(b))
    .map((r) => ({
      name: lineName(r),
      carded: num(r.carded),
      cut: num(r.cut),
      failed: num(r.failed),
      hidden: num(r.hidden),
      lost: num(r.lost),
      median: present(r.black_s_median),
      p90: present(r.black_s_p90),
      hiddenDrives: num(r.hidden_drives),
      hidMedian: present(r.hid_s_median),
      cutMedian: present(r.cut_s_median),
      cutP90: present(r.cut_s_p90),
      bound: num(r.bound),
      kept: { hit: num(r.kept_hit), built: num(r.kept_built), miss: num(r.kept_miss) },
      stages: OPENING_STAGES.map((s) => ({ ...s, median: present(r[`${s.key}_s_median`]), p90: present(r[`${s.key}_s_p90`]) })),
      why: whyOf(r),
    }));
}

/** The lead tiles: for each device, its black after the title, the median, and how many cuts it is over. */
function leadTiles(rows: Row[]): HTMLElement {
  return el(
    "div",
    { class: "tiles" },
    ...DEVICES.map((device) => {
      const row = deviceRow(rows, device);
      const cuts = row === null ? 0 : num(row.drives);
      const label = `${device === "phone" ? "Phone" : "Desktop"}: black after the title, median`;
      const scope = row === null || isAllTiers(row.low) ? "" : ` (${lineName(row).replace(/^[A-Za-z]+, /, "")} only)`;
      return tile(label, seconds(blackOf(row)), { text: row === null ? "no drive in this range" : `${cuts} cut${cuts === 1 ? "" : "s"} to the drive${scope}` });
    }),
  );
}

export function openingView(rows: Row[]): HTMLElement {
  const lines = openingLines(rows);
  // The stages' table is the players' lines and your own over everything: every one of your lines would make it too wide to read.
  const staged = lines.filter((l) => !l.name.startsWith("Your sessions:"));
  const sub =
    "The black between the title card and the drive, in seconds past the card's own time, phone against desktop; the black and the stages leave out drives whose page was hidden on it";
  if (lines.length === 0) return card("Opening and transition", sub, "opening", el("div", { class: "empty" }, "No title card was reached in this range."));
  const outcomeCols: Column[] = [
    { key: "name", label: "Machine" },
    { key: "carded", label: "Reached the card", num: true },
    { key: "cut", label: "Cut to the drive", num: true },
    { key: "failed", label: "Failed", num: true },
    { key: "hidden", label: "Left in the background", num: true },
    { key: "lost", label: "Lost in the black", num: true },
    { key: "median", label: "Black, median", num: true, render: (v) => seconds(present(v)) },
    { key: "p90", label: "Black, 90th percentile", num: true, render: (v) => seconds(present(v)) },
    { key: "hiddenDrives", label: "Hidden on the black", num: true, render: (v, row) => (num(v) === 0 ? "0" : `${num(v)} (median ${seconds(present(row.hidMedian))})`) },
    { key: "cutMedian", label: "Click wait, median / 90th", num: true, render: (v, row) => `${seconds(present(v))} / ${seconds(present(row.cutP90))}` },
  ];
  const stageCols: Column[] = [
    { key: "words", label: "Stage, seconds from the card" },
    ...staged.map((line, i) => ({ key: `line${i}`, label: `${line.name} (median / 90th)`, num: true })),
  ];
  const stageRows = OPENING_STAGES.map((s, i) => {
    const row: Record<string, unknown> = { words: s.words };
    staged.forEach((line, j) => {
      const stage = line.stages[i]!;
      row[`line${j}`] = stage.median === null && stage.p90 === null ? "–" : `${seconds(stage.median)} / ${seconds(stage.p90)}`;
    });
    return row;
  }).filter((row) => staged.some((_l, j) => row[`line${j}`] !== "–"));
  const whyCols: Column[] = [{ key: "words", label: "Where the time went (median / 90th where two)" }, ...staged.map((line, i) => ({ key: `line${i}`, label: line.name, num: true }))];
  const whyRows = OPENING_WHY.map((w, i) => {
    const row: Record<string, unknown> = { words: w.words };
    staged.forEach((line, j) => {
      row[`line${j}`] = line.why[i]!;
    });
    return row;
  }).filter((row) => staged.some((_l, j) => row[`line${j}`] !== NONE));
  const kept = lines.filter((l) => l.kept.hit + l.kept.built + l.kept.miss > 0 || l.bound > 0);
  return card(
    "Opening and transition",
    sub,
    "opening",
    leadTiles(rows),
    table(outcomeCols, lines as unknown as Record<string, unknown>[], "No title card was reached in this range."),
    el("h3", {}, "What the black waited for"),
    table(stageCols, stageRows, "No cut to the drive in this range."),
    el("h3", {}, "Where the time went, and the stalls after the cut"),
    table(whyCols, whyRows, "No drive in this range said; drives from before these figures were told have none."),
    ...(kept.length === 0
      ? []
      : [el("p", { class: "faint" }, kept.map((l) => `${l.name}: ${l.bound} cut by the wait's bound; the kept town ${l.kept.hit} found, ${l.kept.built} built, ${l.kept.miss} missed`).join(". ") + ".")]),
  );
}
