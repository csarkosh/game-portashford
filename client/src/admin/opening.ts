/**
 * The Opening and transition card: the black between the title card and the drive, from
 * `transition.sql`. One line a kind of machine (`device`: phone or desktop, by whether the main
 * input is touch) and tier (`low`: the session ran on the low tier), and a line `all`. The card
 * leads with one plain number a device, the median black after the title, then says how many
 * sessions that card reached were cut to the drive, failed, were put in the background or were
 * lost in the black, and what each stage the black waits for took (median and 90th percentile,
 * in seconds from the card). Pure over the rows, so the shaping is tested without a page.
 *
 * Its figures arrive as BigQuery sends them, numbers possibly as strings, and a figure no row of
 * a line had is null.
 */

import { card } from "./views.js";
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

const DEVICES = ["phone", "desktop"] as const;
const num = (v: unknown): number => present(v) ?? 0;
const text = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
const seconds = (v: number | null): string => (v === null ? "–" : `${v.toFixed(1)} s`);
const isAllTiers = (low: unknown): boolean => text(low) === "all";

/** One line's name: "Phone, low tier", "Desktop, other tiers", "Phone" for a device over every tier, "All sessions". */
export function lineName(row: Row): string {
  const device = text(row.device);
  if (device === "all") return "All sessions";
  const name = device.charAt(0).toUpperCase() + device.slice(1);
  const low = text(row.low);
  return low === "true" ? `${name}, low tier` : low === "false" ? `${name}, other tiers` : name;
}

/**
 * The line that speaks for a device: its row over every tier where the query has one, else the
 * row with the most cuts (its `drives`), which the caller names with `lineName`.
 */
export function deviceRow(rows: Row[], device: string): Row | null {
  const own = rows.filter((r) => text(r.device) === device);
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
  bound: number;
  kept: { hit: number; built: number; miss: number };
  stages: { key: string; words: string; median: number | null; p90: number | null }[];
};

/** The query's lines in the order the card shows them: all, then phone before desktop, the low tier first within a device. */
export function openingLines(rows: Row[]): OpeningLine[] {
  const order = (r: Row): number => (text(r.device) === "all" ? 0 : text(r.device) === "phone" ? 1 : 2) * 10 + (isAllTiers(r.low) ? 0 : text(r.low) === "true" ? 1 : 2);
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
      bound: num(r.bound),
      kept: { hit: num(r.kept_hit), built: num(r.kept_built), miss: num(r.kept_miss) },
      stages: OPENING_STAGES.map((s) => ({ ...s, median: present(r[`${s.key}_s_median`]), p90: present(r[`${s.key}_s_p90`]) })),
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
  const sub = "The black between the title card and the drive, in seconds past the card's own time, phone against desktop";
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
  ];
  const stageCols: Column[] = [
    { key: "words", label: "Stage, seconds from the card" },
    ...lines.map((line, i) => ({ key: `line${i}`, label: `${line.name} (median / 90th)`, num: true })),
  ];
  const stageRows = OPENING_STAGES.map((s, i) => {
    const row: Record<string, unknown> = { words: s.words };
    lines.forEach((line, j) => {
      const stage = line.stages[i]!;
      row[`line${j}`] = stage.median === null && stage.p90 === null ? "–" : `${seconds(stage.median)} / ${seconds(stage.p90)}`;
    });
    return row;
  }).filter((row) => lines.some((_l, j) => row[`line${j}`] !== "–"));
  const kept = lines.filter((l) => l.kept.hit + l.kept.built + l.kept.miss > 0 || l.bound > 0);
  return card(
    "Opening and transition",
    sub,
    "opening",
    leadTiles(rows),
    table(outcomeCols, lines as unknown as Record<string, unknown>[], "No title card was reached in this range."),
    el("h3", {}, "What the black waited for"),
    table(stageCols, stageRows, "No cut to the drive in this range."),
    ...(kept.length === 0
      ? []
      : [el("p", { class: "faint" }, kept.map((l) => `${l.name}: ${l.bound} cut by the wait's bound; the kept town ${l.kept.hit} found, ${l.kept.built} built, ${l.kept.miss} missed`).join(". ") + ".")]),
  );
}
