import { afterEach, describe, expect, it, vi } from "vitest";
import { asHtml, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { COLD_BARE_CLASS, COLD_BARE_STYLE, createColdChrome } from "../../src/game/coldOpen/coldChrome.js";

/** The scene's own style rule, scoped to a class on the body while the cold open or its card is up. */

describe("the cold open's style rule", () => {
  it("hides nothing: Pause and the mute show in the cold open on every device; the class stays, as a hook", () => {
    expect(COLD_BARE_STYLE).not.toContain(".pause");
    expect(COLD_BARE_STYLE).not.toContain(".mute");
    expect(COLD_BARE_STYLE).not.toContain("display: none");
    expect(COLD_BARE_STYLE.trim()).toBe("");
  });

  it("names the body's class, which is the scene's own", () => {
    expect(COLD_BARE_CLASS).toBe("cold-open-bare");
  });
});

describe("the class on the body", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is put on with its rule, and taken off with it, whatever the number of times either is called", () => {
    const doc = installStandInDom();
    const chrome = createColdChrome(doc as unknown as Document);
    expect(doc.body.classList.contains(COLD_BARE_CLASS)).toBe(false);
    chrome.on();
    chrome.on();
    expect(doc.body.classList.contains(COLD_BARE_CLASS)).toBe(true);
    expect(doc.body.children.filter((c) => c.tagName === "STYLE")).toHaveLength(1);
    expect(doc.body.children.find((c) => c.tagName === "STYLE")?.textContent).toBe(COLD_BARE_STYLE);
    chrome.off();
    chrome.off();
    expect(doc.body.classList.contains(COLD_BARE_CLASS)).toBe(false);
    expect(doc.body.children.filter((c) => c.tagName === "STYLE")).toHaveLength(0);
    chrome.on();
    expect(doc.body.classList.contains(COLD_BARE_CLASS)).toBe(true);
    asHtml(doc.body);
  });
});
