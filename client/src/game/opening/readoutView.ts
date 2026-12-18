/**
 * The engine's readout (`loadReadout.ts`) painted as style A, film captions: typewritten lines at the bottom left in
 * the title's cream, one a step, the current one marked by a small red light, and one thin bar under them for the
 * whole load. The styles are `OPENING_STYLE` (`../landing.ts`). Built with DOM calls and `textContent`, as the title
 * page is.
 */
import type { Readout, ReadoutInput, ReadoutLine } from "@csarkosh/engine/game/loadReadout";
import { tr, trf } from "../../i18n/tr.js";
import { LOAD_WORDS } from "./openingWords.js";

/** A line as painted: the engine's, or the game's own (`settle`: the session's own loading the screen holds for, `opening.ts`). */
export type ShownLine = Omit<ReadoutLine, "step"> & { step: ReadoutLine["step"] | "settle" };

/** What is painted: the engine's readout, with the game's own lines among its own. */
export type ShownReadout = { lines: readonly ShownLine[]; bar: number } | Readout;

export type PhaseProgress = {
  download?: ReadoutInput["download"];
  graphics?: number;
  build?: number;
};

export type ReadoutView = {
  /** The readout's box, for the opening to place and fade. */
  readonly root: HTMLElement;
  /** Shows `readout`: its lines in order, and the bar's fill. */
  paint(readout: ShownReadout, phases?: PhaseProgress): void;
};

// Keep unknown engine formats intact. A translation can put the total first.
function progressText(detail: string): string {
  const count = /^([\d.]+) of ([\d.]+)( MB)?$/.exec(detail);
  if (count) return trf(count[3] ? LOAD_WORDS.size : LOAD_WORDS.progress, { done: count[1]!, total: count[2]! });
  const prepared = /^(\d+) prepared$/.exec(detail);
  return prepared ? trf(LOAD_WORDS.compiled, { done: prepared[1]! }) : detail;
}

/** `waiting` is the word a step yet to start shows where the engine gives it no count of its own. */
export function createReadoutView(words: { waiting: string }, doc: Document = document, stageBars = false): ReadoutView {
  const root = doc.createElement("div");
  root.className = "opening-readout";
  const lines = doc.createElement("div");
  lines.className = "opening-lines";
  const bar = doc.createElement("div");
  bar.className = "opening-bar";
  const fill = doc.createElement("div");
  fill.className = "opening-fill";
  bar.append(fill);
  root.append(lines);
  if (!stageBars) root.append(bar);
  let shown = "";
  return {
    root,
    paint(readout, phases) {
      // The bar on the compositor: a scale, never a width, so a paint costs no layout.
      if (!stageBars) fill.style.transform = `scaleX(${Math.min(1, Math.max(0, readout.bar)).toFixed(4)})`;
      // The lines are rebuilt only when what they say changed.
      const said = JSON.stringify([readout.lines, phases]);
      if (said === shown) return;
      shown = said;
      lines.replaceChildren(
        ...readout.lines.map((line) => {
          const row = doc.createElement("div");
          row.className = `opening-line ${line.step} ${line.state}`;
          const light = doc.createElement("span");
          light.className = "light";
          light.setAttribute("aria-hidden", "true");
          const label = doc.createElement("span");
          label.className = "label";
          label.textContent = line.step === "build" && line.label.startsWith("Building ")
            ? trf(LOAD_WORDS.build, { name: line.label.slice("Building ".length) })
            : tr(line.label);
          const detail = doc.createElement("span");
          detail.className = "detail";
          detail.textContent = line.detail !== "" ? progressText(line.detail) : line.state === "waiting" ? words.waiting : "";
          row.append(light, label, detail);
          if (phases && line.step !== "settle" && line.step !== "check") {
            const progress = doc.createElement("progress");
            progress.className = "opening-phase";
            progress.max = 100;
            progress.setAttribute("aria-label", label.textContent ?? "");
            if (line.step === "download") {
              const download = phases.download;
              if (download && download.total > 0) {
                progress.max = download.total;
                progress.value = download.loaded;
                progress.setAttribute("aria-valuetext", detail.textContent ?? "");
              }
            } else {
              const percent = phases[line.step];
              if (percent !== undefined) {
                progress.value = percent;
                detail.textContent = `${percent}%`;
                detail.title = progressText(line.detail);
              }
            }
            row.append(progress);
          }
          return row;
        }),
      );
    },
  };
}
