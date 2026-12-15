import { afterEach, describe, expect, it, vi } from "vitest";
import { StandInElement, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { screenToWorld, worldToScreen, largeView } from "../../src/game/map/mapView.js";
import { PHONE_CSS, createPhone } from "../../src/game/map/phoneScreen.js";
import { NARROW_WINDOW, SHEET_DRAG, SLIDE_SECONDS, phoneLayout, pointerOnCanvas, sheetAfter, sheetHeight } from "../../src/game/map/phoneShape.js";

afterEach(() => vi.unstubAllGlobals());

describe("the pause map", () => {
  it("leaves space for the controls and uses a side column in short landscape windows", () => {
    for (const [w, h] of [[568, 320], [667, 375], [844, 390]] as const) {
      const l = phoneLayout(w, h);
      expect(l.place).toBe("side");
      expect(l.left).toBeGreaterThanOrEqual(208);
      expect(l.screenW).toBeGreaterThan(w / 2);
      expect(l.screenH + l.top).toBeLessThan(h);
    }
  });

  it("fits the view at 16:10, 16:9, 4:3 and a narrow window, at the right of the middle on a wide one and at the bottom on a narrow one", () => {
    for (const [w, h] of [[1280, 800], [1920, 1080], [1024, 768], [1440, 900]] as const) {
      const l = phoneLayout(w, h);
      const where = `${w}x${h}`;
      expect(l.place, where).toBe("side");
      expect(l.left, where).toBeGreaterThanOrEqual(w * 0.4);
      expect(l.left + l.screenW, where).toBeLessThanOrEqual(w);
      expect(l.top, where).toBeGreaterThanOrEqual(0);
      expect(l.top + l.screenH, where).toBeLessThanOrEqual(h);
      expect(l.screenH / h, where).toBeGreaterThanOrEqual(0.86);
      expect(l.screenH / h, where).toBeLessThanOrEqual(0.9);
      expect((l.left + l.screenW / 2) / w, where).toBeGreaterThanOrEqual(0.67);
      expect((l.left + l.screenW / 2) / w, where).toBeLessThanOrEqual(0.70);
    }
    for (const [w, h] of [[390, 844], [400, 800], [320, 568], [719, 900]] as const) {
      const l = phoneLayout(w, h);
      const where = `${w}x${h}`;
      expect(w < NARROW_WINDOW).toBe(true);
      expect(l.place, where).toBe("bottom");
      expect(l.left, where).toBeGreaterThanOrEqual(0);
      expect(l.left + l.screenW, where).toBeLessThanOrEqual(w);
      expect(l.top, where).toBeGreaterThanOrEqual(0);
      expect(l.top + l.screenH, where).toBeLessThanOrEqual(h);
      expect(l.left + l.screenW / 2, where).toBeCloseTo(w / 2, 6);
      // The pause panel has the top part of the window.
      expect(l.top, where).toBeGreaterThanOrEqual(224);
    }
  });
});

describe("a pointer on the phone's screen", () => {
  it("lands on the map point drawn there, through the phone's transform (a slide, a scale), within a pixel", () => {
    const w = 367, h = 779;
    const view = largeView({ look: 0, lookGoal: 0, night: 0, nightGoal: 0, lcx: -250, lcz: 80, lmpp: 1.3 }, w, h);
    // The canvas on the page: slid down 40 px and drawn at 0.8 of its size.
    for (const rect of [{ left: 600, top: 60, width: w, height: h }, { left: 600, top: 100, width: w * 0.8, height: h * 0.8 }, { left: 10, top: 5, width: w * 1.25, height: h * 1.25 }]) {
      for (const [px, pz] of [[-250, 80], [-180, 140], [-330, 20], [-200, 60]] as const) {
        const drawn = worldToScreen(view, px, pz, { x: 0, y: 0 });
        // Where the page shows that point: through the rectangle.
        const client = { x: rect.left + (drawn.x * rect.width) / w, y: rect.top + (drawn.y * rect.height) / h };
        const on = pointerOnCanvas(rect, w, h, client.x, client.y);
        expect(Math.abs(on.x - drawn.x)).toBeLessThan(1);
        expect(Math.abs(on.y - drawn.y)).toBeLessThan(1);
        const world = screenToWorld(view, on.x, on.y, { x: 0, z: 0 });
        expect(Math.abs(world.x - px) / view.mpp).toBeLessThan(1);
        expect(Math.abs(world.z - pz) / view.mpp).toBeLessThan(1);
      }
    }
  });
});

describe("the bottom sheet", () => {
  it("opens on a tap or a drag up of 18 px, closes on a drag down of that much, and a short move is a tap", () => {
    expect(sheetAfter("collapsed", 0)).toBe("expanded");
    expect(sheetAfter("expanded", 0)).toBe("collapsed");
    expect(sheetAfter("collapsed", -SHEET_DRAG)).toBe("expanded");
    expect(sheetAfter("expanded", -SHEET_DRAG - 40)).toBe("expanded");
    expect(sheetAfter("expanded", SHEET_DRAG)).toBe("collapsed");
    expect(sheetAfter("collapsed", SHEET_DRAG + 60)).toBe("collapsed");
    expect(sheetAfter("collapsed", 5)).toBe("expanded");
    expect(sheetHeight("collapsed", 4)).toBeLessThan(sheetHeight("expanded", 4));
    expect(sheetHeight("collapsed", 4)).toBe(22 + 54 + 20);
    expect(sheetHeight("expanded", 4)).toBe(22 + 4 * 54 + 20);
  });

  it("is moved by presses of its handle, and shows only the nearest place while collapsed", () => {
    const doc = installStandInDom();
    const calls: string[] = [];
    const places = [{ id: 1, name: "A", kind: "bar" as const }, { id: 2, name: "B", kind: "cafe" as const }];
    const phone = createPhone(doc as unknown as Document, places, { zoomIn: () => calls.push("in"), zoomOut: () => calls.push("out"), centre: () => calls.push("centre"), clear: () => calls.push("clear"), pick: (id) => calls.push(`pick ${id}`) }, (fn) => fn);
    const root = phone.root as unknown as StandInElement;
    const handle = root.querySelector("button.handle") as StandInElement;
    const sheet = root.querySelector("div.sheet") as StandInElement;
    const stop = { stopPropagation: () => undefined };
    expect(phone.sheet()).toBe("collapsed");
    expect(sheet.classList.contains("collapsed")).toBe(true);
    const press = (from: number, to: number): void => {
      handle.dispatch("pointerdown", { ...stop, clientY: from, pointerId: 1 } as never);
      handle.dispatch("pointerup", { ...stop, clientY: to, pointerId: 1 } as never);
    };
    press(500, 500);
    expect(phone.sheet()).toBe("expanded");
    expect(sheet.classList.contains("collapsed")).toBe(false);
    expect(Number.parseFloat(sheet.style.height as string)).toBe(sheetHeight("expanded", 2));
    press(500, 540);
    expect(phone.sheet()).toBe("collapsed");
    press(500, 470);
    expect(phone.sheet()).toBe("expanded");
    // The floating buttons stand over the sheet, and its rows act.
    phone.setSheet("collapsed");
    expect(Number.parseFloat((root.querySelector("div.floaters") as StandInElement).style.bottom as string)).toBe(sheetHeight("collapsed", 2) + 12);
    (root.querySelectorAll("button").find((b) => b.classList.contains("row")) as StandInElement).dispatch("click", stop as never);
    expect(calls).toEqual(["pick 1"]);
  });
});

describe("the villages in the phone's list", () => {
  const places = [1, 2, 3, 4, 5].map((id) => ({ id, name: `P${id}`, kind: "bar" as const }));
  const list = [1, 2, 3, 4, 5, 6].map((i) => ({ name: `Village ${i}`, distance: `${i}.0 km` }));
  function phoneAt(w: number, h: number) {
    const doc = installStandInDom();
    const picks: number[] = [];
    const phone = createPhone(doc as unknown as Document, places, { zoomIn: () => undefined, zoomOut: () => undefined, centre: () => undefined, clear: () => undefined, pick: () => undefined, pickVillage: (i) => picks.push(i) }, (fn) => fn);
    const layout = phoneLayout(w, h);
    phone.place(layout);
    const root = phone.root as unknown as StandInElement;
    const rows = (): StandInElement[] => root.querySelectorAll("button").filter((b) => b.classList.contains("row"));
    return { phone, root, picks, layout, rows };
  }

  it("follows the five places with a second section of up to six villages, nearest first, as many as the screen has room for", () => {
    const { phone, rows, layout } = phoneAt(1440, 900);
    const room = Math.max(0, Math.min(6, Math.floor((0.7 * layout.screenH - sheetHeight("expanded", 5)) / 54)));
    expect(room).toBeGreaterThan(0);
    expect(phone.villageRoom()).toBe(room);
    phone.setVillages(list);
    const all = rows();
    expect(all.filter((r) => !r.classList.contains("village"))).toHaveLength(5);
    expect(all.slice(0, 5).every((r) => !r.classList.contains("village"))).toBe(true);
    const shown = all.filter((r) => r.classList.contains("village") && r.classList.contains("on"));
    expect(shown).toHaveLength(room);
    expect(shown[0]!.querySelector("span.name")?.textContent).toBe("Village 1");
    expect(shown[0]!.querySelector("span.dist")?.textContent).toBe("1.0 km");
    expect(shown[0]!.querySelector("span.kind")?.textContent).toBe("Village");
    // The sheet, expanded, is as tall as the places and the villages shown need.
    expect(phone.sheetHeightNow()).toBe(sheetHeight("collapsed", 5 + room));
    phone.setSheet("expanded");
    expect(phone.sheetHeightNow()).toBe(sheetHeight("expanded", 5 + room));
    expect(sheetHeight("expanded", 5 + room)).toBeLessThanOrEqual(0.7 * layout.screenH + 1e-9);
    // Fewer villages in the list: fewer rows.
    phone.setVillages(list.slice(0, 1));
    expect(rows().filter((r) => r.classList.contains("on"))).toHaveLength(1);
    phone.setVillages([]);
    expect(rows().filter((r) => r.classList.contains("on"))).toHaveLength(0);
    expect(phone.sheetHeightNow()).toBe(sheetHeight("expanded", 5));
  });

  it("chooses a village on a tap on its row, by its place in the list", () => {
    const { phone, rows, picks } = phoneAt(1440, 900);
    phone.setVillages(list);
    const shown = rows().filter((r) => r.classList.contains("on"));
    shown[1]!.dispatch("click", { stopPropagation: () => undefined } as never);
    expect(picks).toEqual([1]);
  });

  it("shows them only with the sheet expanded: collapsed it is the nearest place alone", () => {
    expect(PHONE_CSS).toMatch(/\.capephone \.row\.village \{ display: none; \}/);
    expect(PHONE_CSS).toMatch(/\.capephone \.sheet:not\(\.collapsed\) \.row\.village\.on \{ display: grid; \}/);
  });

  it("lists none where the screen has no room, so that a narrow or short window's phone is as it was", () => {
    for (const [w, h] of [[390, 844], [320, 568], [400, 800]] as const) {
      const { phone, layout, rows } = phoneAt(w, h);
      const room = Math.max(0, Math.min(6, Math.floor((0.7 * layout.screenH - sheetHeight("expanded", 5)) / 54)));
      expect(phone.villageRoom(), `${w}x${h}`).toBe(room);
      phone.setVillages(list);
      expect(rows().filter((r) => r.classList.contains("on")), `${w}x${h}`).toHaveLength(room);
      expect(phone.sheetHeightNow()).toBe(sheetHeight("collapsed", 5 + room));
    }
  });
});

describe("the field map", () => {
  it("uses short motion and respects reduced motion", () => {
    expect(SLIDE_SECONDS).toBe(0.3);
    expect(PHONE_CSS).toContain("animation: phone-in 300ms");
    expect(PHONE_CSS).toContain("animation: phone-out 200ms");
    expect(PHONE_CSS).toMatch(/prefers-reduced-motion: reduce[\s\S]*animation: none; transition: none/);
  });

  it("keeps the clock, route controls and scrollable places without device chrome", () => {
    const doc = installStandInDom();
    const phone = createPhone(doc as unknown as Document, [], { zoomIn: () => undefined, zoomOut: () => undefined, centre: () => undefined, clear: () => undefined, pick: () => undefined }, (fn) => fn);
    const screen = phone.screen as unknown as StandInElement;
    phone.setStatus("09:41", false);
    expect(screen.querySelector("span.clock")?.textContent).toBe("09:41");
    expect(screen.querySelector("div.cutout")).toBeNull();
    expect(screen.querySelector("div.homebar")).toBeNull();
    expect(screen.querySelector("button.search")?.getAttribute("aria-label")).toBe("Clear destination");
    expect(PHONE_CSS).toMatch(/\.capephone \.rows \{[^}]*overflow-y: auto/);
    phone.setSheet("expanded");
    expect(screen.querySelector("button.handle")?.getAttribute("aria-expanded")).toBe("true");
  });
});
