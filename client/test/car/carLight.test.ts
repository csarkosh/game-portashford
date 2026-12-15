import { expect, it } from "vitest";
import { carLightPlugin } from "../../src/game/car/carLight.js";
import { emptyLampList, MAX_LAMPS } from "../../src/game/town/lampLight.js";
import { emptyTownReady, writeLamps } from "../../src/game/town/townMaterial.js";

it("shares changing street lamps, torch and night exposure with the sedan at both lamp limits", () => {
  for (const count of [12, MAX_LAMPS]) {
    const town = emptyTownReady();
    const plugin = carLightPlugin(town, count);
    const fields = plugin.getUniforms?.().ubo ?? [];
    const offsets = new Map(fields.map(({ name }, i) => [name, 16 * i]));
    const data = new Float32Array(fields.length * 4);
    const read = (name: string, channel = 0) => data[offsets.get(name)! / 4 + channel];
    expect(offsets.has(`lampP${count}`)).toBe(false);
    const lamps = emptyLampList();
    lamps.count = count;
    lamps.pos.set([7, 9, -3, 24], 4 * (count - 1));
    lamps.col.set([1, 0.7, 0.4, 1], 4 * (count - 1));
    writeLamps(town, lamps, 0.5);
    town.townGlow[0] = 2.8;
    town.flashC![3] = 1;
    plugin.writeUbo?.(data, offsets);
    expect(read("townLamps")).toBe(count);
    expect(read(`lampP${count - 1}`, 1)).toBe(9);
    expect(read(`lampC${count - 1}`, 3)).toBe(0.5);
    expect(read("townGlow")).toBeCloseTo(2.8);
    expect(read("flashC", 3)).toBe(1);
    writeLamps(town, emptyLampList());
    town.flashC![3] = 0;
    plugin.writeUbo?.(data, offsets);
    expect(read("townLamps")).toBe(0);
    expect(read("flashC", 3)).toBe(0);
  }
});
