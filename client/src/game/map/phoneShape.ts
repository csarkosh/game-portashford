/** The pause map and its destination sheet, in CSS pixels. */
export const NARROW_WINDOW = 720;
export const SLIDE_SECONDS = 0.3;

export type PhoneLayout = {
  readonly left: number;
  readonly top: number;
  readonly screenW: number;
  readonly screenH: number;
  readonly statusH: number;
  readonly place: "side" | "bottom";
};

/** Leave a column for the actions in landscape, or a stack above the map in portrait. */
export function phoneLayout(vw: number, vh: number): PhoneLayout {
  const side = vw >= NARROW_WINDOW || (vw >= 480 && vw > vh);
  const margin = side ? Math.min(0.06 * vh, 0.05 * vw) : 12;
  const left = side ? Math.max(208, vw * 0.4) : margin;
  const top = side ? margin : Math.min(vh * 0.55, Math.max(224, vh * 0.33));
  return {
    left, top, screenW: vw - left - margin, screenH: Math.max(0, vh - top - margin),
    statusH: 32, place: side ? "side" : "bottom",
  };
}

/** The bottom sheet: collapsed to a handle and the nearest place, or open to all of them. */
export type Sheet = "collapsed" | "expanded";

/** How far a drag of the handle must go to move the sheet, pixels. */
export const SHEET_DRAG = 18;

/**
 * What the sheet becomes after the handle is pressed and let go: a drag up of `SHEET_DRAG` or more opens it, a drag down of that much closes it, a short move is a tap and flips it.
 * `dy` is how far the pointer went down the screen (negative is up).
 */
export function sheetAfter(sheet: Sheet, dy: number): Sheet {
  if (dy <= -SHEET_DRAG) return "expanded";
  if (dy >= SHEET_DRAG) return "collapsed";
  return sheet === "collapsed" ? "expanded" : "collapsed";
}

/** Where the search field stands under the status bar (its top, below `statusH`, and its height), pixels: `phoneScreen.ts` lays it by these. */
export const SEARCH_GAP = 4, SEARCH_H = 38;
/** The room under the search field the map's own text and pins keep clear of, pixels. */
export const SEARCH_AIR = 6;

/**
 * Where the map's own text and pins may stand on the phone's screen: not above the search field's bottom and `SEARCH_AIR` more, nor under the bottom sheet at its collapsed height (a handle and one row). In the screen's own pixels, as the large map's view is.
 */
export function phoneInsets(statusH: number): { readonly top: number; readonly bottom: number } {
  return { top: statusH + SEARCH_GAP + SEARCH_H + SEARCH_AIR, bottom: sheetHeight("collapsed", 1) };
}

/** The sheet's height in pixels: a handle, the rows it shows, and bottom padding. */
export function sheetHeight(sheet: Sheet, rows: number): number {
  return 22 + (sheet === "collapsed" ? Math.min(1, rows) : rows) * 54 + 20;
}

/**
 * Where a pointer at (`clientX`, `clientY`) is on a canvas whose css size is `w` by `h` and which the page shows in `rect` (its bounding box now, which carries the phone's
 * transform, as a slide or a scale): in the canvas's own pixels.
 */
export function pointerOnCanvas(rect: { left: number; top: number; width: number; height: number }, w: number, h: number, clientX: number, clientY: number): { x: number; y: number } {
  return { x: ((clientX - rect.left) * w) / (rect.width > 0 ? rect.width : w), y: ((clientY - rect.top) * h) / (rect.height > 0 ? rect.height : h) };
}
