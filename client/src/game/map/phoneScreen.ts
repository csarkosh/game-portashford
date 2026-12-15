/** The pause map, its in-world clock, route controls and list of destinations. */
import { tr } from "../../i18n/tr.js";
import { MAP_CENTRE, MAP_PLACES, MAP_CLEAR, MAP_BUTTON_LABEL, MAP_ZOOM_IN, MAP_ZOOM_OUT, MAP_BAR, MAP_CAFE, MAP_GROCERY, MAP_LODGING, MAP_OFFICE, MAP_RESTAURANT, MAP_VILLAGE } from "../words.js";
import type { PlaceKind } from "./mapData.js";
import { SEARCH_GAP, sheetAfter, sheetHeight, type PhoneLayout, type Sheet } from "./phoneShape.js";

export const PHONE_CSS = `
.capephone {
  position: absolute; z-index: 19; display: none; box-sizing: border-box; background: #000; pointer-events: auto;
  font-family: system-ui, 'Segoe UI', sans-serif; color: var(--paper); user-select: none; -webkit-user-select: none;
  --paper: #ede4cc; --ink: #101415;
  box-shadow: 0 0 0 1px #ede4cc55, 0 12px 42px #0006;
  transition: opacity 180ms cubic-bezier(.2,0,0,1), visibility 0s;
}
.capephone.in { animation: phone-in 300ms cubic-bezier(.2,0,0,1); }
.capephone.out { animation: phone-out 200ms cubic-bezier(.3,0,1,1) forwards; pointer-events: none; }
@keyframes phone-in { from { transform: translateY(16px); opacity: 0; } }
@keyframes phone-out { to { transform: translateY(12px); opacity: 0; } }
.capephone .pscreen { position: absolute; inset: 0; background: #101415; overflow: hidden; border-radius: 3px; }
.capephone .pscreen canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; cursor: grab; }
.capephone .pscreen canvas.dragging { cursor: grabbing; }
.capephone .statusbar {
  position: absolute; inset: 0 0 auto; z-index: 5; padding: 0 14px; display: flex; align-items: center;
  justify-content: space-between; background: var(--ink); color: var(--paper);
  font: 600 13px ui-monospace, monospace; letter-spacing: .12em; text-transform: uppercase; pointer-events: none;
}
.capephone .search {
  position: absolute; left: 10px; right: 10px; z-index: 2; display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 12px; box-sizing: border-box;
  border: none; border-radius: 3px; background: var(--ink); color: var(--paper); font: 500 14px/1 system-ui, sans-serif; text-align: left; cursor: pointer;
}
.capephone .search svg { width: 16px; height: 16px; flex: none; opacity: 0.6; }
.capephone .search .n { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.capephone .search .d { flex: none; white-space: nowrap; opacity: 0.7; }
.capephone .search .x { flex: none; font-size: 17px; line-height: 1; opacity: 0.55; }
.capephone .search.empty { display: none; }
.capephone .floaters { position: absolute; right: 10px; z-index: 2; display: flex; flex-direction: column; gap: 8px; }
.capephone .floaters button {
  width: 44px; height: 44px; padding: 0; border: none; border-radius: 3px; background: var(--ink); color: var(--paper); cursor: pointer;
  font: 500 20px/1 system-ui, sans-serif; display: flex; align-items: center; justify-content: center; box-shadow: 0 1px 6px rgba(0, 0, 0, 0.3);
}
.capephone .floaters button svg { width: 18px; height: 18px; }
.capephone .floaters button:active, .capephone .search:active { filter: brightness(0.92); }
.capephone .sheet {
  position: absolute; left: 0; right: 0; bottom: 0; z-index: 2; box-sizing: border-box; background: var(--ink); color: var(--paper); max-height: calc(100% - 80px); display: flex; flex-direction: column;
  border-top: 1px solid #ede4cc60; box-shadow: 0 -2px 10px rgba(0, 0, 0, 0.25); transition: height 260ms cubic-bezier(.2,0,0,1);
}
.capephone .handle { display: block; width: 100%; flex: none; height: 36px; padding: 0 18px; text-align: left; color: var(--paper); font: 600 12px ui-monospace, monospace; text-transform: uppercase; letter-spacing: .1em; border: none; background: none; cursor: grab; position: relative; touch-action: none; }
.capephone .handle::after { content: ""; position: absolute; right: 20px; top: 14px; width: 8px; height: 8px; border: solid currentColor; border-width: 0 2px 2px 0; transform: rotate(45deg); transition: transform 220ms cubic-bezier(.2,0,0,1); }
.capephone .collapsed .handle::after { transform: rotate(225deg); }
.capephone .rows { padding: 0 8px 6px; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; }
.capephone .row {
  display: grid; grid-template-columns: 1fr auto; column-gap: 10px; align-items: center; width: 100%; height: 54px; box-sizing: border-box; padding: 6px 10px; margin: 0;
  border: none; border-radius: 10px; background: none; color: inherit; text-align: left; cursor: pointer; font: inherit;
}
.capephone .row .name { font-size: 14px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.capephone .row .dist { font-size: 13px; opacity: 0.7; }
.capephone .row .kind { grid-column: 1 / span 2; font-size: 11px; opacity: 0.8; letter-spacing: 0.04em; }
.capephone .row.chosen { background: #ede4cc30; }
.capephone .row:active { background: #ede4cc40; }
.capephone .row.village { display: none; }
.capephone .sheet:not(.collapsed) .row.village.on { display: grid; }
.capephone .sheet.collapsed .row { display: none; }
.capephone .sheet.collapsed .row.nearest { display: grid; }
.capephone .floaters { transition: opacity 150ms ease-out; }
.capephone:has(.sheet:not(.collapsed)) .floaters { visibility: hidden; opacity: 0; }
@media (max-height: 430px) {
  .capephone .floaters { flex-direction: row; }
}
@media (prefers-reduced-motion: reduce) {
  .capephone.in, .capephone.out, .capephone .sheet, .capephone .handle::after, .capephone .floaters { animation: none; transition: none; }
  .capephone.out { visibility: hidden; }
}
`;

/** What the phone asks of its owner when the player presses something on it. */
export type PhoneActions = {
  zoomIn(): void;
  zoomOut(): void;
  centre(): void;
  clear(): void;
  pick(id: number): void;
  /** A village of the sheet's second section is pressed: its place in the list. */
  pickVillage?(index: number): void;
};

/** How many villages the sheet lists at the most. */
export const VILLAGE_ROWS = 6;
/** The sheet's expanded height may take this share of the screen's: the villages listed are as many as fit (none where there is no room), so that the phone's layout on a narrow or short window is what it was. */
export const SHEET_SHARE = 0.7;

export type PhonePlace = { readonly id: number; readonly name: string; readonly kind: PlaceKind };

const KIND_WORD: Record<PlaceKind, string> = { bar: MAP_BAR, cafe: MAP_CAFE, lodging: MAP_LODGING, office: MAP_OFFICE, restaurant: MAP_RESTAURANT, grocery: MAP_GROCERY };
const NS = "http://www.w3.org/2000/svg";

function svg(doc: Document, view: string, parts: readonly { d: string; fill?: boolean; width?: number }[]): SVGSVGElement {
  const el = doc.createElementNS(NS, "svg");
  el.setAttribute("viewBox", view);
  el.setAttribute("aria-hidden", "true");
  el.setAttribute("fill", "none");
  el.setAttribute("stroke", "currentColor");
  el.setAttribute("stroke-linecap", "round");
  el.setAttribute("stroke-linejoin", "round");
  for (const p of parts) {
    const path = doc.createElementNS(NS, "path");
    path.setAttribute("d", p.d);
    if (p.fill === true) {
      path.setAttribute("fill", "currentColor");
      path.setAttribute("stroke", "none");
    } else path.setAttribute("stroke-width", String(p.width ?? 1.6));
    el.append(path);
  }
  return el;
}

export type Phone = {
  readonly root: HTMLElement;
  /** The screen's element: the map's canvas is put first in it. */
  readonly screen: HTMLElement;
  /** Lays the body out in the view and sizes the screen and what is laid on it. */
  place(layout: PhoneLayout): void;
  /** The clock in the status bar, and whether the phone is in its dark look. */
  setStatus(clock: string, night: boolean): void;
  /** What the search field holds: the destination's name and the distance left, or null for none. */
  setSearch(name: string | null, distance: string | null): void;
  /** The villages listed under the places (up to `VILLAGE_ROWS`, as many as the screen has room for): name and distance, nearest first. */
  setVillages(list: readonly { readonly name: string; readonly distance: string }[]): void;
  /** How many village rows the screen has room for. */
  villageRoom(): number;
  /** A place's row in the sheet: the distance, whether it is the nearest and whether it is the destination. */
  setRow(id: number, distance: string, nearest: boolean, chosen: boolean): void;
  sheet(): Sheet;
  setSheet(sheet: Sheet): void;
  /** The height the sheet has now, pixels (the floating buttons stand over it). */
  sheetHeightNow(): number;
  dispose(): void;
};

export function createPhone(doc: Document, places: readonly PhonePlace[], actions: PhoneActions, guard: <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => void): Phone {
  const root = doc.createElement("div");
  root.className = "capephone";
  const screen = doc.createElement("div");
  screen.className = "pscreen";
  const statusbar = doc.createElement("div");
  statusbar.className = "statusbar";
  const clock = doc.createElement("span");
  clock.className = "clock";
  const title = doc.createElement("span");
  title.textContent = tr(MAP_BUTTON_LABEL);
  statusbar.append(title, clock);
  const search = doc.createElement("button");
  search.type = "button";
  search.className = "search empty";
  search.setAttribute("aria-label", tr(MAP_CLEAR));
  const sName = doc.createElement("span");
  sName.className = "n";

  const sDist = doc.createElement("span");
  sDist.className = "d";
  const sX = doc.createElement("span");
  sX.className = "x";
  sX.textContent = "×";
  search.append(svg(doc, "0 0 24 24", [{ d: "M12 22S4 14 4 10a8 8 0 0 1 16 0c0 4-8 12-8 12ZM12 7a3 3 0 1 0 0 6 3 3 0 1 0 0-6", width: 2 }]), sName, sDist, sX);
  search.addEventListener("click", guard((e: Event) => {
    e.stopPropagation();
    actions.clear();
  }));
  const floaters = doc.createElement("div");
  floaters.className = "floaters";
  const round = (content: Node | string, label: string, on: () => void): HTMLButtonElement => {
    const b = doc.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", label);
    b.title = label;
    if (typeof content === "string") b.textContent = content;
    else b.append(content);
    b.addEventListener("click", guard((e: Event) => {
      e.stopPropagation();
      on();
    }));
    return b;
  };
  floaters.append(
    round("+", tr(MAP_ZOOM_IN), actions.zoomIn),
    round("−", tr(MAP_ZOOM_OUT), actions.zoomOut),
    round(svg(doc, "0 0 24 24", [{ d: "M12 4v3M12 17v3M4 12h3M17 12h3", width: 2 }, { d: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z", width: 2 }]), tr(MAP_CENTRE), actions.centre),
  );
  // The sheet: its handle, and a row for each place.
  const sheetEl = doc.createElement("div");
  sheetEl.className = "sheet collapsed";
  sheetEl.setAttribute("aria-label", tr(MAP_PLACES));
  const handle = doc.createElement("button");
  handle.type = "button";
  handle.className = "handle";
  handle.setAttribute("aria-label", tr(MAP_PLACES));
  handle.textContent = tr(MAP_PLACES);
  const rowsEl = doc.createElement("div");
  rowsEl.className = "rows";
  const rows = new Map<number, { row: HTMLElement; dist: HTMLElement }>();
  for (const p of places) {
    const row = doc.createElement("button");
    row.type = "button";
    row.className = "row";
    const name = doc.createElement("span");
    name.className = "name";
    // A place with no name of its own is called by a word of the game's (`MAP_BAR_NAME` and the rest), said in the player's language; a name stays a name.
    name.textContent = tr(p.name);
    const dist = doc.createElement("span");
    dist.className = "dist";
    const kind = doc.createElement("span");
    kind.className = "kind";
    kind.textContent = tr(KIND_WORD[p.kind]);
    row.append(name, dist, kind);
    row.addEventListener("click", guard((e: Event) => {
      e.stopPropagation();
      actions.pick(p.id);
    }));
    rowsEl.append(row);
    rows.set(p.id, { row, dist });
  }
  // The villages: a second section of rows, made once and shown as the list has them.
  const vrows: { row: HTMLElement; name: HTMLElement; dist: HTMLElement }[] = [];
  for (let i = 0; i < VILLAGE_ROWS; i++) {
    const row = doc.createElement("button");
    row.type = "button";
    row.className = "row village";
    const name = doc.createElement("span");
    name.className = "name";
    const dist = doc.createElement("span");
    dist.className = "dist";
    const kind = doc.createElement("span");
    kind.className = "kind";
    kind.textContent = tr(MAP_VILLAGE);
    row.append(name, dist, kind);
    row.addEventListener("click", guard((e: Event) => {
      e.stopPropagation();
      actions.pickVillage?.(i);
    }));
    rowsEl.append(row);
    vrows.push({ row, name, dist });
  }
  let shownVillages = 0;
  let room = 0;
  /** The list as last given: the rows are made from it alone, whenever it or the room for them changes. */
  let listed: readonly { readonly name: string; readonly distance: string }[] = [];
  const showVillages = (): void => {
    let n = 0;
    vrows.forEach((r, i) => {
      const v = listed[i];
      const on = i < room && v !== undefined && v.name !== "" && v.distance !== "";
      if (on) n = i + 1;
      r.row.classList.toggle("on", on);
      const name = on && v !== undefined ? v.name : "";
      const dist = on && v !== undefined ? v.distance : "";
      if (r.name.textContent !== name) r.name.textContent = name;
      if (r.dist.textContent !== dist) r.dist.textContent = dist;
    });
    shownVillages = n;
  };
  sheetEl.append(handle, rowsEl);
  screen.append(statusbar, search, floaters, sheetEl);
  root.append(screen);

  let sheet: Sheet = "collapsed";
  const applySheet = (): void => {
    handle.setAttribute("aria-expanded", String(sheet === "expanded"));
    sheetEl.classList.toggle("collapsed", sheet === "collapsed");
    const h = sheetHeight(sheet, places.length + shownVillages);
    sheetEl.style.height = `${h}px`;
    floaters.style.bottom = `${h + 12}px`;
  };
  // A press of the handle that goes up or down by enough moves the sheet; a short one is a tap and flips it.
  let pressY: number | null = null;
  handle.addEventListener("pointerdown", guard((e: Event) => {
    e.stopPropagation();
    pressY = (e as PointerEvent).clientY;
    (handle as HTMLElement & { setPointerCapture?(id: number): void }).setPointerCapture?.((e as PointerEvent).pointerId);
  }));
  handle.addEventListener("pointerup", guard((e: Event) => {
    e.stopPropagation();
    if (pressY === null) return;
    sheet = sheetAfter(sheet, (e as PointerEvent).clientY - pressY);
    pressY = null;
    applySheet();
  }));
  handle.addEventListener("pointercancel", () => {
    pressY = null;
  });
  // A keyboard's Enter on the handle is a click with no pointer: it flips the sheet.
  handle.addEventListener("click", guard((e: Event) => {
    e.stopPropagation();
    if ((e as MouseEvent).detail === 0) {
      sheet = sheet === "collapsed" ? "expanded" : "collapsed";
      applySheet();
    }
  }));
  applySheet();

  return {
    root,
    screen,
    place(l) {
      root.style.left = `${l.left}px`;
      root.style.top = `${l.top}px`;
      root.style.width = `${l.screenW}px`;
      root.style.height = `${l.screenH}px`;
      statusbar.style.height = `${l.statusH}px`;
      room = Math.max(0, Math.min(VILLAGE_ROWS, Math.floor((SHEET_SHARE * l.screenH - sheetHeight("expanded", places.length)) / 54)));
      // The rows shown are the list's own again (its first `room`): a row is on only with a name and a distance in it.
      showVillages();
      applySheet();
      search.style.top = `${l.statusH + SEARCH_GAP}px`;
    },
    setStatus(text, night) {
      if (clock.textContent !== text) clock.textContent = text;
      root.classList.toggle("night", night);
    },
    setSearch(name, distance) {
      const has = name !== null;
      search.classList.toggle("empty", !has);
      sName.textContent = has ? tr(name) : "";
      sDist.textContent = has && distance !== null ? ` · ${distance}` : "";
    },
    setVillages(list) {
      listed = list.slice();
      const before = shownVillages;
      showVillages();
      if (shownVillages !== before) applySheet();
    },
    villageRoom: () => room,
    setRow(id, distance, nearest, chosen) {
      const r = rows.get(id);
      if (r === undefined) return;
      if (r.dist.textContent !== distance) r.dist.textContent = distance;
      r.row.classList.toggle("nearest", nearest);
      r.row.classList.toggle("chosen", chosen);
    },
    sheet: () => sheet,
    setSheet(next) {
      sheet = next;
      applySheet();
    },
    sheetHeightNow: () => sheetHeight(sheet, places.length + shownVillages),
    dispose() {
      root.remove();
    },
  };
}

