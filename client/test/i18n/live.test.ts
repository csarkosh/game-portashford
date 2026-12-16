import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { savedLanguage, useLanguage } from "../../src/i18n/load.js";
import { currentLanguage, onLanguageChange, setLanguage, tr } from "../../src/i18n/tr.js";

describe("changing language during play", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    vi.stubGlobal("document", { documentElement: { lang: "en" } });
    vi.stubGlobal("location", new URL("https://example.test/downbelow/game/qabtrmqem?lang=en&mineLayout=437#join=abc"));
    vi.stubGlobal("history", { state: { room: 1 }, replaceState: vi.fn() });
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    setLanguage("en", null);
    vi.unstubAllGlobals();
  });

  it("persists a successful pick and retains the room and preview options", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ words: { Pause: "Pausa" } }));
    await useLanguage("es", true);
    expect(tr("Pause")).toBe("Pausa");
    expect(document.documentElement.lang).toBe("es");
    expect(savedLanguage()).toBe("es");
    expect(history.replaceState).toHaveBeenCalledWith(history.state, "",
      new URL("https://example.test/downbelow/game/qabtrmqem?lang=es&mineLayout=437#join=abc"));
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(useLanguage("fr", true)).rejects.toThrow();
    expect(tr("Pause")).toBe("Pausa");
    expect(document.documentElement.lang).toBe("es");
    expect(savedLanguage()).toBe("es");
    expect(history.replaceState).toHaveBeenCalledTimes(1);
  });

  it("keeps the newest pick if a previous download finishes later", async () => {
    let finish!: (table: Response) => void;
    vi.mocked(fetch).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const paint = vi.fn();
    const stop = onLanguageChange(paint);
    const first = useLanguage("es", true);
    await useLanguage("en", true);
    finish(Response.json({ words: { Pause: "Pausa" } }));
    await first;
    expect(currentLanguage()).toBe("en");
    expect(savedLanguage()).toBe("en");
    expect(paint).toHaveBeenCalledTimes(1);
    stop();
    await useLanguage("en", true);
    expect(paint).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
