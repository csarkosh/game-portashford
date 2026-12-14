import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { engineFile } from "@csarkosh/engine/testing/engineFiles";
import { installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { CHROME_STYLE, installChrome, LOADING_CLASS } from "../../src/game/chrome.js";

describe("the page's buttons as the game places them", () => {
  it("moves the engine's mute down under the Back button while loading, above the veil, with standard easing", () => {
    // The class the rules name is still the engine's button's.
    expect(readFileSync(engineFile("src/game/muteButton.ts"), "utf8")).toContain('button.className = "mute"');
    expect(CHROME_STYLE).toContain(`body.${LOADING_CLASS} .mute`);
    expect(CHROME_STYLE).toContain("z-index: 110");
    expect(CHROME_STYLE).toContain("top 300ms cubic-bezier(0.2, 0, 0, 1)");
    expect(CHROME_STYLE).not.toContain("display: none");
  });

  it("puts its rules on the page", () => {
    const doc = installStandInDom();
    installChrome(doc as unknown as Document);
    expect(doc.body.children.find((c) => c.tagName === "STYLE")?.textContent).toBe(CHROME_STYLE);
  });
});
