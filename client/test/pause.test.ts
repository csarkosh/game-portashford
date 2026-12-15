import { afterEach, expect, it, vi } from "vitest";
import { asHtml, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { layoutPauseSettings } from "../src/game/pause.js";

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
