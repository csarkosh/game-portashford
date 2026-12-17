import { describe, expect, it, vi } from "vitest";
import { createColdOpen, type ColdOpenHooks } from "../../src/game/coldOpen/coldOpen.js";

function setup() {
  const later: (() => void)[] = [];
  const title = vi.fn();
  const restart = vi.fn();
  const campaign = (): never => { throw new Error("Touched the campaign from the mini game"); };
  let hooks!: ColdOpenHooks;
  const scene = createColdOpen({
    cold(h) { hooks = h; return "dock"; },
    flag: { seen: () => true, mark: campaign, clear: campaign },
    party: () => false,
    chrome: { on: vi.fn(), off: vi.fn() },
    handOff: campaign,
    detective: "town",
    get driveIn(): string { return campaign(); },
    restart, returnToTitle: title,
    later: fn => later.push(fn),
  });
  return { scene, hooks, title, restart, paint: () => later.splice(0).forEach(fn => fn()) };
}

describe("standalone Cold Open", () => {
  it("returns to the title once, then replays even with an existing campaign", () => {
    const { scene, hooks, title, restart, paint } = setup();
    for (let run = 1; run <= 2; run++) {
      expect(scene.played()).toBe(true);
      expect(scene.opening()).toBeNull();
      expect(scene.game()).toBe("dock");
      expect(scene.offer()).toBeNull();
      hooks.catchBegun();
      hooks.end();
      hooks.end();
      paint();
      expect(title).toHaveBeenCalledTimes(run);
      expect(restart).not.toHaveBeenCalled();
      scene.left();
    }
  });

  it("cancels a pending title return on Back", () => {
    const { scene, hooks, title, restart, paint } = setup();
    scene.played();
    expect(restart).not.toHaveBeenCalled();
    expect(scene.game()).toBe("dock");
    hooks.end();
    scene.left();
    paint();
    expect(title).not.toHaveBeenCalled();
  });
});
