import { afterEach, expect, it, vi } from "vitest";
import { asHtml, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { layoutPauseSettings, PLAY_LAYERS, PLAY_WORDS } from "../src/game/pause.js";

afterEach(() => vi.unstubAllGlobals());

it("keeps both pause actions outside the scrolling settings, including the last language control", () => {
  const doc = installStandInDom();
  const panel = doc.createElement("div");
  const heading = doc.createElement("h2");
  const graphics = doc.createElement("select");
  const apply = doc.createElement("button");
  apply.className = "apply";
  const language = doc.createElement("select");
  const back = doc.createElement("button");
  panel.append(heading, graphics, apply, language, back);
  layoutPauseSettings(asHtml(panel), asHtml(back));
  expect(panel.querySelector("div.options")?.children).toEqual([heading, graphics, language]);
  expect(panel.querySelector("div.actions")?.children).toEqual([apply, back]);
  expect(panel.querySelector("style")?.textContent).toContain("overflow-y: auto");
});

it("puts the layers of play that stack at the pause menu's level under the menu while it is open", () => {
  const doc = installStandInDom();
  const panel = doc.createElement("div");
  const back = doc.createElement("button");
  panel.append(back);
  layoutPauseSettings(asHtml(panel), asHtml(back));
  // The engine's pause menu is at 18: a scare's picture, the mine's thought and dawn, a title card and an episode's words are at or over it.
  for (const layer of ["[data-scare]", ".play-layer", ".cold-card", ".walk-hud .mine-thought", ".walk-hud .mine-dawn"]) expect(PLAY_LAYERS).toContain(layer);
  expect(panel.querySelector("style")?.textContent).toContain(`body:has(.pausemenu.open) :is(${PLAY_LAYERS}) { z-index: 17 !important; }`);
  // Under a ground the world shows through, words would still be read across the menu's buttons: they are not shown at all.
  for (const words of [".walk-hud .mine-thought", ".walk-hud .heards", ".walk-hud .speech", ".walk-hud .line.prompt", ".play-layer"]) expect(PLAY_WORDS).toContain(words);
  expect(panel.querySelector("style")?.textContent).toContain(`body:has(.pausemenu.open) :is(${PLAY_WORDS}) { visibility: hidden !important; }`);
});
