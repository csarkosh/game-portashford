/** The minimap's whole page, as `screen.test.ts` makes it (a stand-in document and window, a recording context), for the tests that need a page and a window of their own: `extra` adds to the env the map is given (the villages' index, the villages at hand). */
import { StandInDocument, StandInElement, asHtml, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { WATCH_SEEN } from "../../src/game/hand/watchSeen.js";
import type { MapFrame } from "../../src/game/map/mapFeed.js";
import { createMinimap, type Minimap, type MinimapEnv } from "../../src/game/map/minimap.js";
import { phoneLayout } from "../../src/game/map/phoneShape.js";
import { RecordingCtx } from "./fakes.js";

export const SEED = 20261121;

type Listener = (e: Record<string, unknown>) => void;

export function page(width: number, height: number, dpr = 2, spread = false, extra: Partial<MinimapEnv> = {}) {
  const doc: StandInDocument = installStandInDom();
  const container = doc.createElement("div");
  doc.body.append(container);
  const keys: Listener[] = [];
  const win = {
    innerWidth: width, innerHeight: height, devicePixelRatio: dpr,
    addEventListener: (type: string, fn: Listener) => { if (type === "keydown") keys.push(fn); },
    removeEventListener: (type: string, fn: Listener) => { if (type === "keydown") keys.splice(keys.indexOf(fn), 1); },
  };
  const ctx = new RecordingCtx();
  // These tests are of the corner screen, which is a car's (M switches it); the watch's own are below.
  WATCH_SEEN.on = true;
  let roster: StandInElement | null = null;
  const vars: Record<string, string> = {};
  let now = 100;
  const logs: unknown[][] = [];
  let canvas: StandInElement | null = null;
  // The canvas of the phone's screen is as large as the phone's screen on this window.
  const L0 = phoneLayout(width, height);
  const bigBox = { w: L0.screenW, h: L0.screenH };
  const env: MinimapEnv = {
    doc: {
      createElementNS: (ns: string, tag: string) => doc.createElementNS(ns, tag),
      createElement(tag: string) {
        const el = doc.createElement(tag);
        // The stand-in has no `prepend`.
        Object.assign(el, { prepend(node: StandInElement) { node.remove(); node.parent = el; el.children.unshift(node); } });
        if (tag === "canvas") {
          canvas = el;
          Object.assign(el, { width: 300, height: 150, setPointerCapture: () => undefined, getBoundingClientRect: () => ({ left: 0, top: 0, width: el.parent !== null && el.parent.className === "pscreen" ? bigBox.w : Number((el.style.width ?? "0").replace("px", "")), height: el.parent !== null && el.parent.className === "pscreen" ? bigBox.h : 0 }) });
        }
        return el;
      },
      querySelector: (sel: string) => (sel === ".roster" ? roster : null),
      body: doc.body,
      documentElement: { style: { setProperty: (k: string, v: string) => { vars[k] = v; }, removeProperty: (k: string) => { delete vars[k]; } } },
    } as unknown as Document,
    win: win as never,
    now: () => now,
    clock: () => now * 1000,
    context: () => ctx,
    log: (...a) => logs.push(a),
    spread,
    ...extra,
  };
  const calls = { pause: 0 };
  const map: Minimap = createMinimap(asHtml(container), { onPause: () => calls.pause++ }, env);
  const frame = (over: Partial<MapFrame> = {}): MapFrame => ({ seed: SEED, x: -254.7, z: 83.5, heading: 0, driving: true, place: 0, hour: 12, engaged: true, touch: false, rtt: null, ...over });
  return {
    doc, container, win, ctx, map, calls, logs, frame,
    tick: (seconds: number) => { now += seconds; },
    /** Frames until all the map makes beforehand is made. */
    settle: (over: Partial<MapFrame> = {}) => {
      for (let i = 0; !map.info().ready; i++) {
        if (i > 1000) throw new Error("the map is never ready");
        now += 0.1;
        map.frame(frame(over));
      }
      now += 0.1;
      map.frame(frame(over));
    },
    canvas: () => canvas as StandInElement,
    setRoster: (r: StandInElement | null) => { roster = r; },
    vars,
    body: doc.body,
    key: (code: string, extra: Record<string, unknown> = {}) => { const e = { code, repeat: false, defaultPrevented: false, preventDefault() { e.defaultPrevented = true; }, ...extra }; for (const k of [...keys]) k(e); return e; },
    big: () => undefined,
    root: () => map.info().root as unknown as StandInElement,
  };
}
