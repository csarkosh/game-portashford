import { it, expect, vi } from "vitest";
vi.mock("../../src/downbelow/screens.js", () => ({ logo: vi.fn() }));
vi.mock("../../src/mini/screens.js", () => ({ element: vi.fn() }));
import { CARD_AT, END_AT, victoryLine, Victory } from "../../src/downbelow/victory.js";

it("gives the breath and both answers room before the card", () => {
  expect([0, 2, 3.9, 4.4, 6.49, 7.2, 9.25, 10, 12, CARD_AT, END_AT].map(victoryLine)).toEqual([
    "",
    "I did it.",
    "",
    "I always knew you would.",
    "",
    "You believed in me?",
    "",
    "I'm here for you",
    "",
    "",
    "",
  ]);
  expect(END_AT - CARD_AT).toBeGreaterThan(5);
});

it("only downloads the chosen recording once, and cancels it when leaving", () => {
  const fetch = vi.fn().mockResolvedValue({ ok: false });
  vi.stubGlobal("fetch", fetch);
  try {
    const ending = new Victory();
    ending.prepare(null);
    expect(fetch).not.toHaveBeenCalled();
    const ctx = {} as AudioContext;
    ending.prepare(ctx);
    ending.prepare(ctx);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toContain("below.light.mp3");
    ending.dispose();
    expect(fetch.mock.calls[0]![1].signal.aborted).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});
