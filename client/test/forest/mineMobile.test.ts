import { claimTouch, gameAudio } from "../../src/downbelow/mobile.js";
import { describe, it, expect, vi } from "vitest";
import { mobileMineSurface } from "../../src/downbelow/mobileSurface.js";
import { emptyTownReady, townSurfacePlugin, TOWN_UNPACK } from "../../src/game/town/townMaterial.js";

describe("Down Below on mobile Low", () => {
  it("retains the mine's surface inputs without the town's alpha cutouts", () => {
    const town = townSurfacePlugin({color: {} as never, data: {} as never}, emptyTownReady(), true, undefined, false, undefined, true);
    const mine = mobileMineSurface(town);
    expect(mine.getVertexAttributes?.()).toEqual(town.getVertexAttributes?.());
    expect(mine.getSamplers?.()).toEqual(town.getSamplers?.());
    expect(mine.getVaryings?.()).toEqual(town.getVaryings?.());
    expect(mine.getCustomCode?.("vertex")?.CUSTOM_VERTEX_MAIN_BEGIN).toBe(TOWN_UNPACK);
    const fragment = Object.values(mine.getCustomCode?.("fragment") ?? {}).join(" ");
    for (const input of ["townColor","townData","townGlowC","vTownTint","vTownWear","vTownSurface"]) expect(fragment).toContain(input);
    expect(fragment).not.toContain("discard");
  });
});

describe("Down Below on touch screens", () => {
  it("consumes the native gesture on both taps without stopping pointer events", () => {
    const preventDefault = vi.fn();
    const event = { cancelable: true, preventDefault } as unknown as TouchEvent;
    claimTouch(event);
    claimTouch(event);
    expect(preventDefault).toHaveBeenCalledTimes(2);
  });

  it("requests media playback before unlock and restores the route on mute and exit", () => {
    const session = { type: "auto" };
    const bus = { unlock: vi.fn(() => session.type), setMuted: vi.fn(), dispose: vi.fn() };
    const game = gameAudio(bus, session);
    game.setMuted(false);
    expect(session.type).toBe("auto");
    game.unlock();
    expect(bus.unlock).toHaveReturnedWith("playback");
    game.setMuted(true);
    expect(session.type).toBe("auto");
    game.setMuted(false);
    expect(session.type).toBe("playback");
    game.dispose();
    expect(session.type).toBe("auto");
    expect(bus.dispose).toHaveBeenCalledOnce();
  });

  it("respects a saved mute and still works if the browser refuses a change", () => {
    const session = Object.freeze({ type: "auto" });
    const bus = { unlock: vi.fn(), setMuted: vi.fn(), dispose: vi.fn() };
    const game = gameAudio(bus, session);
    game.setMuted(true);
    game.unlock();
    expect(bus.unlock).toHaveBeenCalledOnce();
    expect(bus.setMuted).toHaveBeenCalledWith(true);
    game.setMuted(false);
    expect(bus.setMuted).toHaveBeenCalledWith(false);
    expect(session.type).toBe("auto");
  });
});
