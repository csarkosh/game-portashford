import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LANDING_STYLE, OPENING_STYLE, TITLE_CREAM, TITLE_RED } from "../../src/game/landing.js";
import { TITLE, TITLE_LEAD, TITLE_NAME } from "../../src/game/words.js";

const SOURCE = readFileSync(fileURLToPath(new URL("../../src/game/landing.ts", import.meta.url)), "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/^\s*\/\/.*$/gm, "");

/** The declarations of the first rule whose selector is exactly `selector`, within `css`. */
const rule = (css: string, selector: string): string => {
  const at = css.indexOf(`${selector} {`);
  if (at < 0) return "";
  return css.slice(at, css.indexOf("}", at));
};

describe("the title page's title", () => {
  it("is set as the poster's headline: the heaviest wide sans, italic, capitals, tight, in red", () => {
    expect(TITLE_RED).toBe("#bc0708");
    const h1 = rule(LANDING_STYLE, ".landing h1");
    expect(h1).toContain(`color: ${TITLE_RED}`);
    expect(h1).toContain('font-family: "Arial Black"');
    expect(h1).toContain("font-weight: 900");
    expect(h1).toContain("font-style: italic");
    expect(h1).toContain("line-height: 0.88");
    expect(h1).toContain("text-transform: uppercase");
    expect(h1).toContain("flex-direction: column");
    // No font is fetched for it: nothing is loaded before Play but the title's still and film.
    expect(LANDING_STYLE).not.toMatch(/@font-face|@import|fonts\.googleapis/);
  });

  it("puts the lead small on one line above a very large name, both letter-spaced tight", () => {
    const lead = rule(LANDING_STYLE, ".landing h1 .title-lead");
    expect(lead).toContain("white-space: nowrap");
    expect(lead).toContain("letter-spacing: -0.03em");
    const name = rule(LANDING_STYLE, ".landing h1 .title-name");
    expect(name).toContain("font-size: clamp(2.6rem, 9vw, 6rem)");
    expect(name).toContain("letter-spacing: -0.05em");
    expect(name).toContain("overflow-wrap: anywhere");
    expect(name).toContain("transform: scaleY(2)");
    // The transform leaves the layout box as it is: the margins are (2 - 1) / 2 of the 0.88em line above and below.
    expect(name).toContain("margin: 0.44em 0");
  });

  it("keeps its size on a phone: the home panel's sides narrower, the name nearly edge to edge", () => {
    const phone = LANDING_STYLE.slice(LANDING_STYLE.indexOf("max-width: 480px"));
    expect(rule(phone, "    .landing h1 .title-name")).toContain("font-size: clamp(2rem, 11.25vw, 3.6rem)");
    expect(rule(phone, "    .landing h1 .title-lead")).toContain("font-size: clamp(0.9rem, 5.3vw, 1.5rem)");
    expect(rule(phone, "    .landing .panel.home")).toContain("padding-left: 0.5rem; padding-right: 0.5rem");
  });
});

describe("the title page's controls", () => {
  it("are Play a slab of solid cream with a dark label, and the others dark slabs with cream labels", () => {
    expect(TITLE_CREAM).toBe("#ede4cc");
    expect(LANDING_STYLE).toContain("--btn-solid: rgb(237, 228, 204)");
    expect(LANDING_STYLE).toContain("--btn-dark: rgb(12, 15, 17)");
    expect(LANDING_STYLE).not.toMatch(/198, 222, 222|214, 234, 234|#eaf1f1/);
    const button = rule(LANDING_STYLE, ".landing button");
    expect(button).toContain("background-color: var(--btn-solid)");
    expect(button).toContain("color: #0c0f11");
    const secondary = rule(LANDING_STYLE, ".landing button.secondary");
    expect(secondary).toContain("background-color: var(--btn-dark)");
    expect(secondary).toContain(`color: ${TITLE_CREAM}`);
  });
});

describe("the title page's controls under the title", () => {
  it("stand 4rem under the title, say nothing of the game being in development, and space Play to Settings as Settings to Credits", () => {
    expect(rule(LANDING_STYLE, ".landing .home .controls")).toContain("margin-top: 2rem");
    expect(SOURCE).not.toMatch(/developing/);
    expect(LANDING_STYLE).not.toContain(".developing");
    // Settings and Credits are both secondary: the same margin, and nothing of Settings' own.
    expect(LANDING_STYLE).not.toContain("button.secondary.settings");
  });
});

describe("the title page on a small window", () => {
  /** The rules of the media block that begins `@media <query> {`. */
  const block = (query: string): string => {
    const at = LANDING_STYLE.indexOf(`@media ${query} {`);
    return at < 0 ? "" : LANDING_STYLE.slice(at, LANDING_STYLE.indexOf("\n  }\n", at));
  };

  it("begins the home panel of a short phone under the sound button and ends it over the party box, the warning in its flow", () => {
    const short = block("(max-width: 599px) and (min-height: 481px) and (max-height: 729px)");
    expect(short).toContain("top: calc(112px + env(safe-area-inset-top, 0px)); bottom: calc(var(--roster-height, 0px) + 0.75rem + 10px);");
    expect(short).toContain(".panel.home .flashing { position: static;");
  });

  it("starts the name under the sound button wherever it reaches that far left", () => {
    expect(block("(max-width: 759px) and (min-height: 481px)")).toContain(".panel.home::before { min-height: calc(5.5rem + env(safe-area-inset-top, 0px)); }");
  });

  it("ends Settings and Credits over the party box on a low window with no room beside them", () => {
    expect(block("(min-width: 481px) and (max-width: 599px) and (max-height: 480px)")).toContain(".landing:has(> .games-link) .panel:is(.settings, .credits) { bottom: calc(var(--roster-height, 0px) + 0.75rem); }");
  });

  it("leaves the party box out of sight and out of the keyboard's reach under the loading screen", () => {
    expect(OPENING_STYLE).toContain("body.opening-up > .roster { visibility: hidden; }");
  });

  it("sizes the name of a low window to stand between the corners", () => {
    expect(block("(max-height: 480px)")).toContain("calc((100vw - 244px - env(safe-area-inset-left, 0px) - env(safe-area-inset-right, 0px)) / 8.4)");
  });
});

describe("the title page's content", () => {
  it("sets the h1 to the title's two parts, with a space between, and carries no blurb", () => {
    expect(SOURCE).toContain("lead.textContent = TITLE_LEAD");
    expect(SOURCE).toContain("name.textContent = TITLE_NAME");
    expect(SOURCE).toContain('title.append(lead, " ", name)');
    expect(SOURCE).not.toMatch(/BLURB|dread/);
    expect(LANDING_STYLE).not.toContain("dread");
    expect(`${TITLE_LEAD} ${TITLE_NAME}`).toBe(TITLE);
    expect(TITLE).toBe("There’s something haunting Port Ashford");
  });
});
