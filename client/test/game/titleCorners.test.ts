import { afterEach, describe, expect, it, vi } from "vitest";
import { asHtml, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { sayGames, titleCorners, TITLE_CORNERS_STYLE, type AccountScript } from "../../src/game/titleCorners.js";
import { setLanguage } from "../../src/i18n/tr.js";

/** A stand-in page with a head, which the shared one has not. */
function page() {
  const doc = installStandInDom();
  const head = doc.createElement("head");
  Object.assign(doc, { head });
  return { doc, head };
}

/** Past the account script's arrival, and anything it did. */
const settled = (): Promise<unknown> => new Promise((r) => setTimeout(r));
const noScript = async (): Promise<null> => null;

describe("the way back to all the games", () => {
  afterEach(() => {
    setLanguage("en", null);
    vi.unstubAllGlobals();
  });

  it("leads to all the games, in the whole window, a chevron before the word", () => {
    page();
    const { games } = titleCorners("portashford", noScript);
    expect([games.tagName, games.getAttribute("href") ?? games.href, games.target]).toEqual(["A", "/", "_top"]);
    expect(games.className).toBe("games-link");
    expect(games.textContent).toBe("Games");
    expect(games.children[0]!.getAttribute("aria-hidden")).toBe("true");
  });

  it("says the word again in the language the page has changed to", () => {
    page();
    const { games } = titleCorners("portashford", noScript);
    const chevron = games.children[0];
    setLanguage("de", { words: { Games: "Spiele" } });
    sayGames(games);
    expect(games.textContent).toBe("Spiele");
    expect(games.children[0]).toBe(chevron);
  });

  it("starts a title afresh however it was left, when the page is brought back whole", () => {
    const { doc } = page();
    const reload = vi.fn();
    vi.stubGlobal("location", { reload });
    const show = (persisted: boolean): void => doc.window.fire({ type: "pageshow", persisted } as never);
    const root = doc.createElement("div");
    root.className = "landing";
    doc.body.append(root);
    // Two titles made, one listener: Games is not pressed, as for the browser's own Back.
    titleCorners("portashford", noScript);
    titleCorners("portashford", noScript);
    show(false);
    expect(reload).not.toHaveBeenCalled();
    show(true);
    expect(reload).toHaveBeenCalledTimes(1);
    // The title gone, in play: the game is not thrown away.
    root.remove();
    show(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("the account's circle", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("has the account's circle drawn in its box, under the title's own id", async () => {
    page();
    const mark = vi.fn<AccountScript["mark"]>();
    const { account } = titleCorners("redhunt", async () => ({ mark }));
    expect(account.className).toBe("acct-slot");
    await settled();
    expect(mark).toHaveBeenCalledExactlyOnceWith("redhunt", account);
  });

  // Safari and Firefox hold the page's load event back for a script asked for before it, and the title's film starts at that event.
  it("asks for the account's script only once the page has loaded", async () => {
    const { doc } = page();
    doc.readyState = "loading";
    const mark = vi.fn<AccountScript["mark"]>();
    const load = vi.fn(async () => ({ mark }));
    titleCorners("portashford", load);
    await settled();
    expect(load).not.toHaveBeenCalled();
    doc.window.fire({ type: "load" } as never);
    await settled();
    expect(load).toHaveBeenCalledTimes(1);
    expect(mark).toHaveBeenCalledTimes(1);
  });

  it("does not wait for the script: the box is there, empty, at once", () => {
    page();
    const { account } = titleCorners("ascentfromdarkness", () => new Promise<null>(() => undefined));
    expect(asHtml(account as never).children.length).toBe(0);
  });

  it("leaves the box empty, and says nothing, where the script does not come or fails", async () => {
    page();
    const said = vi.spyOn(console, "error");
    const failing: (() => Promise<AccountScript | null>)[] = [
      noScript,
      async () => {
        throw new Error("blocked");
      },
      async () => ({
        mark() {
          throw new Error("old browser");
        },
      }),
    ];
    for (const load of failing) {
      const { account } = titleCorners("downbelow", load);
      await settled(); // an unhandled rejection fails the run
      expect(account.children.length).toBe(0);
    }
    expect(said).not.toHaveBeenCalled();
    said.mockRestore();
  });
});

describe("the sheet the corners need", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("puts its sheet on the page once, however often a title is made", () => {
    const { head } = page();
    titleCorners("portashford", noScript);
    titleCorners("portashford", noScript);
    const sheets = head.children.filter((el) => el.tagName === "STYLE" && el.id === "title-corners");
    expect(sheets.map((el) => el.textContent)).toEqual([TITLE_CORNERS_STYLE]);
  });

  it("moves the sound button down on a title's home panel only", () => {
    expect(TITLE_CORNERS_STYLE).toContain("body:has(.landing:not(.show-settings, .show-credits) > .games-link) .mute { top: calc(68px + env(safe-area-inset-top, 0px)); }");
  });

  it("takes the link and the box away on Settings and Credits, after a fade, and moves nothing under reduced motion", () => {
    const leaving = TITLE_CORNERS_STYLE.slice(TITLE_CORNERS_STYLE.indexOf(".landing:is(.show-settings, .show-credits) > :is(.games-link, .acct-slot) {"));
    expect(leaving.slice(0, leaving.indexOf("}"))).toContain("opacity: 0; visibility: hidden;");
    expect(leaving.slice(0, leaving.indexOf("}"))).toContain("transition: opacity 150ms cubic-bezier(0.3, 0, 0.8, 0.15), visibility 0s linear 150ms;");
    const still = TITLE_CORNERS_STYLE.slice(TITLE_CORNERS_STYLE.indexOf("@media (prefers-reduced-motion: reduce) {"));
    expect(still).toContain(".landing > :is(.games-link, .acct-slot), .landing:is(.show-settings, .show-credits) > :is(.games-link, .acct-slot) { transition: none; }");
  });

  // The button's way between its two places crosses the link's.
  it("lets the sound button and the link pass each other unseen: the one waits for the other", () => {
    const sheet = TITLE_CORNERS_STYLE.replace(/\/\*[\s\S]*?\*\//g, "");
    const link = [...sheet.matchAll(/\.landing > \.games-link \{([^}]*)\}/g)].map((rule) => rule[1]).join("");
    expect(link).toContain("transition: opacity 200ms cubic-bezier(0.05, 0.7, 0.1, 1) 150ms, visibility 0s 150ms,");
    expect(link).toContain("animation: games-arrive 200ms cubic-bezier(0.05, 0.7, 0.1, 1) 150ms backwards;");
    expect(sheet).toContain("body:has(.landing:is(.show-settings, .show-credits) > .games-link) .mute { transition-delay: 150ms, 0s, 0s; }");
    expect(sheet.slice(sheet.indexOf("@media (prefers-reduced-motion: reduce) {"))).toContain("animation: none;");
  });

  it("lets no press into the box while it is empty", () => {
    expect(TITLE_CORNERS_STYLE).toContain(".landing > .acct-slot:empty { pointer-events: none; }");
  });
});
