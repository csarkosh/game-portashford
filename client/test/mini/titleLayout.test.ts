import { afterEach, describe, expect, it, vi } from "vitest";
import { installStandInDom, type StandInElement } from "@csarkosh/engine/testing/standInDom";
import { EPISODE_TITLE_STYLE } from "../../src/mini/titleLayout.js";
import { lobbyFor } from "../../src/mini/lobby.js";
import { screens } from "../../src/mini/screens.js";
import { NEW_GAME } from "../../src/game/words.js";
import { setLanguage } from "../../src/i18n/tr.js";
import type { Peer } from "../../src/mini/party.js";

// An episode's title: where its small pieces stand (the sheet read as text, as the browser would), and what a title is made of.

vi.mock("../../src/mini/events.js", () => ({ report: vi.fn(), membership() {} }));
// A title asks for its films and nothing more: no download, no screen, no video here.
vi.mock("../../src/mini/loading.js", () => ({
  loadingScreens: () => ({ prepare() {}, prepareFilm() {}, discardFilm() {}, open() {} }),
  stillLoadingFilm: () => true,
}));
// The party box's rows are the engine's, and nothing here reads them: the lobby finds none.
vi.mock("@csarkosh/engine/game/roster", () => ({
  createRoster: () => {
    document.body.append(Object.assign(document.createElement("div"), { querySelector: () => null }));
    return { setView() {}, setPendingProgress() {}, dispose() {} };
  },
}));

const sheet = EPISODE_TITLE_STYLE.replace(/\/\*[\s\S]*?\*\//g, "");

/** What every `@media` block of exactly this query holds, one after another. */
function media(query: string): string {
  const head = `@media ${query} {`;
  let held = "";
  for (let at = sheet.indexOf(head); at >= 0; at = sheet.indexOf(head, at + 1)) {
    let depth = 1, i = at + head.length;
    for (; depth > 0; i++) depth += sheet[i] === "{" ? 1 : sheet[i] === "}" ? -1 : 0;
    held += sheet.slice(at + head.length, i - 1);
  }
  return held;
}

/** The body of the first rule of `css` with exactly this selector. */
function rule(css: string, selector: string): string {
  const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(m => m[1]!.trim().replace(/\s+/g, " ") === selector);
  expect(found, selector).toBeDefined();
  return found![2]!;
}

describe("where the pieces at the bottom of a title stand", () => {
  it("puts the tokens line at the bottom middle, small, with its touch area under the warning and the party box", () => {
    const tokens = rule(sheet, ".episode-title .landing > .tokens");
    expect(tokens).toContain("left: 50%");
    expect(tokens).toContain("bottom: calc(10px + env(safe-area-inset-bottom, 0px))");
    expect(tokens).toContain("font-size: 12px");
    expect(tokens).toContain("line-height: 16px");
    expect(tokens).not.toMatch(/(^|[;\s])top\s*:/);
    // 16 px of line, 18 above and 10 below.
    expect(rule(sheet, ".episode-title .landing > .tokens::after")).toContain("inset: -18px -8px -10px");
    const layer = (selector: string) => Number(/z-index: (\d+)/.exec(rule(sheet, selector))![1]);
    expect(layer(".episode-title .landing .panel.home :is(.flashing, .controls)")).toBeGreaterThan(layer(".episode-title .landing > .tokens"));
    expect(layer(".db-lobby.db-framed")).toBeGreaterThan(layer(".episode-title .landing > .tokens"));
  });

  it("gives a finger 44 px of the line on a wide window, and on a narrow one the 36 px under the party box's foot", () => {
    const px = (css: string, pattern: RegExp) => Number(pattern.exec(css)![1]);
    const line = rule(sheet, ".episode-title .landing > .tokens");
    const reach = px(line, /bottom: calc\((\d+)px/) + px(line, /line-height: (\d+)px/)
      + px(rule(sheet, ".episode-title .landing > .tokens::after"), /inset: -(\d+)px/);
    const foot = px(rule(media("(max-width: 719px)"), ".episode-title, .db-lobby.db-framed"), /calc\((\d+)px/);
    // What reaches past the box's foot lies under the box.
    expect([reach, Math.min(reach, foot)]).toEqual([44, 36]);
  });

  it("takes the tokens line away with Settings and Credits, after a fade", () => {
    const leaving = rule(sheet, ".episode-title .landing:is(.show-settings, .show-credits) > .tokens");
    expect(leaving).toContain("opacity: 0; visibility: hidden;");
    expect(leaving).toContain("transition: opacity 150ms cubic-bezier(0.3, 0, 0.8, 0.15), visibility 0s linear 150ms;");
  });

  it("moves the warning and the party box up for the line where they would share its row", () => {
    const narrow = media("(max-width: 719px)");
    expect(rule(narrow, ".episode-title, .db-lobby.db-framed")).toContain("--title-bottom: calc(36px + env(safe-area-inset-bottom, 0px))");
  });

  it("stands the party box at the left of a narrow window, in the warning's column, 10 px under it", () => {
    const narrow = media("(max-width: 599px)");
    const box = rule(narrow, ".db-lobby.db-framed").replace(/\s+/g, " ");
    expect(box).toContain("right: auto; left: max(.75rem, env(safe-area-inset-left)); width: min(17rem, calc(100vw - 1.5rem));");
    expect(box).toContain("border-left: 2px solid #ede4cc59; border-right: none;");
    expect(rule(narrow, ".episode-title")).toContain("--party-clearance: calc(var(--roster-height, 0px) + 10px)");
  });
});

describe("the room for a party on a wide window", () => {
  it("shows an invite link and Leave party whole on the title, where a third of the height would cut them", () => {
    const wide = media("(min-width: 900px) and (min-height: 600px)");
    expect(rule(wide, ".episode-title > .db-lobby.db-framed")).toContain("max-height: max(33vh, 17.25rem)");
    expect(wide).not.toMatch(/(^|\})\s*\.db-lobby\.db-framed\s*\{/);
  });
});

describe("the room for a party on a narrow window", () => {
  const tall = () => media("(max-width: 599px) and (min-height: 730px)");

  it("leaves a tall phone's party box room for an invite link and Leave party, on the title alone", () => {
    expect(rule(tall(), ".episode-title > .db-lobby.db-framed")).toContain("max-height: max(33vh, 17.25rem)");
    // No rule of this block holds the box anywhere else: loading keeps the box's own third.
    expect(tall()).not.toMatch(/(^|\})\s*\.db-lobby\.db-framed\s*\{/);
  });

  it("hides a panel's spacers by rules a browser keeps", () => {
    // A pseudo-element inside :is(), :where() or :not() is invalid, and takes its whole rule with it.
    expect(sheet.match(/:(is|where|not)\([^)]*::/g)).toBeNull();
    for (const css of [tall(), media("(max-width: 599px) and (max-height: 640px)")]) {
      expect(css.replace(/\s+/g, " ")).toMatch(/\.panel\.home::before, [^{}]*\.panel\.home::after \{ display: none; \}/);
    }
  });

  it("stands a tall phone's warning in the scrolling panel, over the box, and cuts it under the sound button", () => {
    const panel = rule(tall(), ".episode-title.with-lobby .landing .panel.home");
    expect(panel).toContain("top: calc(112px + env(safe-area-inset-top, 0px))");
    expect(panel).toContain("bottom: calc(var(--title-bottom) + var(--party-clearance))");
    const warning = rule(tall(), ".episode-title.with-lobby .landing .panel.home .flashing");
    expect(warning).toContain("position: static");
    expect(warning).toContain("order: 1");
  });

  it("starts a short phone's series line clear of the sound button", () => {
    const short = media("(max-width: 599px) and (min-height: 481px) and (max-height: 729px)");
    expect(rule(short, ".episode-title.with-lobby .landing .panel.home")).toContain("padding-top: .375rem");
    const closed = media("(max-width: 599px) and (max-height: 640px)");
    expect(rule(closed, ".episode-title.with-lobby .landing .panel.home")).toContain("padding-top: .375rem");
  });

  it("closes up every narrow window up to 640 px tall, so that the warning is whole over the party box", () => {
    const compact = media("(max-width: 599px) and (max-height: 640px)");
    // A phone with its browser's bars showing is one of these: its name must not grow, and nothing is spent on spacers.
    expect(rule(compact, ".episode-title .landing h1 .title-name")).toContain("font-size: 1.55rem");
    expect(rule(compact, ".episode-title .landing .episode-series")).toContain("margin-bottom: .05rem");
    expect(rule(compact, ".episode-title .landing .panel.home .controls")).toContain("margin-top: 0");
    // The party box gives up its own air too, on the title and through loading alike.
    expect(rule(compact, ".db-lobby.db-framed")).toContain("padding-block: 0");
    expect(rule(compact, ".db-lobby.db-framed .db-roster .head")).toContain("margin-bottom: 0");
    // The box cuts what is outside it, and with no air a ring around Invite would be.
    expect(rule(compact, ".db-lobby.db-framed button:focus-visible")).toContain("outline-offset: -2px");
    // Not the narrowest phones alone.
    expect(sheet).not.toContain("max-width: 359px");
  });

  it("gives a low window's party box the column once it has a party or an error to show", () => {
    const low = media("(min-width: 560px) and (max-width: 599px) and (max-height: 480px)");
    expect(rule(low, ".episode-title > .db-lobby.db-framed")).toContain("max-height: 3.5rem");
    // Grown, it stands beside the buttons: the column is narrow enough for the longer German and Russian ones.
    expect(rule(low, ".episode-title")).toContain("--warning-width: min(17rem, calc(50vw - 6.5rem))");
    expect(rule(low, ".episode-title > .db-lobby.db-framed:has(.db-detail > *)"))
      .toContain("max-height: max(3.5rem, 100% - 112px - env(safe-area-inset-top, 0px) - var(--title-bottom) - 3.5rem - 10px)");
  });
});

/** A stand-in page with what a title and its party box use that the stand-in has not. */
function page(search = "") {
  const doc = installStandInDom();
  const create = doc.createElement.bind(doc);
  const styled = (el: StandInElement) => {
    const set = new Map<string, string>();
    Object.defineProperty(el, "style", { value: { setProperty: (n: string, v: string) => set.set(n, v), getPropertyValue: (n: string) => set.get(n) ?? "" } });
    return Object.assign(el, { dataset: {} });
  };
  doc.createElement = tag => styled(create(tag));
  Object.defineProperty(doc.body, "lastElementChild", { get: () => doc.body.children.at(-1) });
  Object.assign(doc, { head: create("head"), documentElement: doc.createElement("html"), getElementById: () => null });
  const elements = Object.getPrototypeOf(create("div")) as object;
  for (const [name, at] of [["firstElementChild", 0], ["lastElementChild", -1]] as const) {
    Object.defineProperty(elements, name, { configurable: true, get(this: StandInElement) { return this.children.at(at) ?? null; } });
  }
  Object.assign(doc.window, { setInterval, setTimeout });
  vi.stubGlobal("location", { protocol: "https:", host: "games.test", pathname: "/redhunt/", search, hash: "" });
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  // A title asks which its backdrop is.
  vi.stubGlobal("HTMLVideoElement", class {});
  vi.stubGlobal("HTMLImageElement", class {});
  return doc;
}

function episodeTitle() {
  const doc = page();
  const app = doc.createElement("div");
  doc.body.append(app);
  const logo = () => {
    const h = doc.createElement("h1");
    h.append(doc.createElement("span"), doc.createElement("strong"));
    return h as unknown as HTMLElement;
  };
  const { title } = screens({ title: "The Red Hunt", name: "The Red Hunt", session: "Trail", player: "Walker", storage: "redhunt", desktop: "RedHunt" },
    () => ({ layout: 0, update() {}, dispose() {} }), { thanks: "", failed: "" }, logo,
    () => ({ title: { still: "still.jpg" }, load: { still: "load.jpg" } }), "/redhunt", async () => ({ creditsEntries: () => [] }), "redhunt");
  const open = (back?: () => void) => title(app as unknown as HTMLElement, () => undefined, undefined, back);
  const landing = () => app.descendants().find(el => el.className === "landing")!;
  return { open, landing, all: (cls: string) => app.descendants().filter(el => el.classList.contains(cls)) };
}

describe("what an episode's title is made of", () => {
  afterEach(() => {
    setLanguage("en", null);
    vi.unstubAllGlobals();
  });

  it("comes to New Game before the tokens line, the way to all the games and the account's box", () => {
    const { open, landing } = episodeTitle();
    open();
    const reached = landing().descendants().filter(el => ["BUTTON", "A"].includes(el.tagName) || el.className === "acct-slot");
    expect(reached[0]!.textContent).toBe(NEW_GAME);
    expect(reached.slice(-3).map(el => el.className)).toEqual(["tokens", "games-link", "acct-slot"]);
    expect(landing().children.slice(-3)).toEqual(reached.slice(-3));
  });

  it("has its corners again, once, when it is come back to", () => {
    const { open, all } = episodeTitle();
    open().dispose();
    open(() => undefined);
    expect([all("games-link").length, all("acct-slot").length]).toEqual([1, 1]);
  });

  it("says Games in the language the page has changed to", () => {
    const { open, all } = episodeTitle();
    open();
    setLanguage("de", { words: { Games: "Spiele" } });
    expect(all("games-link")[0]!.textContent).toBe("Spiele");
  });
});

describe("a title as it leaves for play", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the party's rules on after New Game has taken the box out of it, so that nothing jumps during the fade", () => {
    const doc = page();
    const root = doc.createElement("main"), start = doc.createElement("button");
    doc.body.append(root);
    lobbyFor<Peer>({ key: "redhunt.playerName", prefix: "Walker" }, () => new Promise(() => {}))({
      root: root as unknown as HTMLElement, start: start as unknown as HTMLButtonElement, invitation: "", play() {},
    });
    expect(root.classList.contains("with-lobby")).toBe(true);
    (start as unknown as { onclick(): void }).onclick();
    expect(doc.body.children.some(el => el.classList.contains("db-lobby"))).toBe(true);
    expect(root.classList.contains("with-lobby")).toBe(true);
    // No rule may ask whether the box is still the title's child.
    expect(sheet).not.toContain(":has(> .db-lobby)");
  });
});

describe("the party box's height, for what must clear it", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is its whole height, the frame's padding included, and is said again when only that changes", () => {
    const doc = page();
    const observed: unknown[] = [];
    let say = () => {};
    vi.stubGlobal("ResizeObserver", class {
      constructor(changed: () => void) { say = changed; }
      observe(el: StandInElement, options: unknown) {
        Object.assign(el, { getBoundingClientRect: () => ({ height: 103 }) });
        observed.push([el.className, options]);
      }
      disconnect() {}
    });
    const root = doc.createElement("main"), start = doc.createElement("button");
    doc.body.append(root);
    lobbyFor<Peer>({ key: "redhunt.playerName", prefix: "Walker" }, () => new Promise(() => {}))({
      root: root as unknown as HTMLElement, start: start as unknown as HTMLButtonElement, invitation: "", play() {},
    });
    say();
    expect(observed).toEqual([["db-lobby db-framed", { box: "border-box" }]]);
    expect((root as unknown as HTMLElement).style.getPropertyValue("--roster-height")).toBe("103px");
  });
});
