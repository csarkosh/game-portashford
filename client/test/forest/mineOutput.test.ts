import { afterEach, describe, expect, it, vi } from "vitest";
import { chooseOutput, currentMix, identify, isOutput, monitorOutput, refreshOutput } from "../../src/downbelow/output.js";
import { layout, rearShare } from "../../src/downbelow/mix.js";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Down Below output profiles", () => {
  it("uses an anonymous stereo fallback and rejects invalid stored preferences", () => {
    expect(isOutput("loud")).toBe(false);
    expect(identify("", 2)).toBe("balanced");
    expect(identify("Bluetooth", 2)).toBe("balanced");
    expect(identify("MacBook Air Speakers", 2)).toBe("speakers");
    expect(identify("AirPods Pro", 2)).toBe("headphones");
    expect(identify("USB Headset", 8)).toBe("headphones");
    expect(identify("HDMI soundbar", 2)).toBe("surround");
    expect(identify("", 6)).toBe("surround");
  });
  it("never forces 5.1 onto a stereo endpoint and recovers from a rejected layout", () => {
    const dest = { channelCount: 2, maxChannelCount: 8 } as AudioDestinationNode;
    expect(layout(dest, "surround")).toBe(true);
    expect(dest.channelCount).toBe(6);
    expect(layout(dest, "headphones")).toBe(false);
    expect(dest.channelCount).toBe(2);
    expect(layout(Object.freeze(dest), "surround")).toBe(false);
    expect(layout({ channelCount: 2, maxChannelCount: 2 } as AudioDestinationNode, "surround")).toBe(false);
  });
  it("routes a cue behind the player to the rear pair only on discrete output", () => {
    expect(rearShare(-1, false)).toBe(0);
    expect(rearShare(-1, true)).toBe(1);
    expect(rearShare(0, true)).toBeCloseTo(1/3);
    expect(rearShare(1, true)).toBe(0);
  });
  it("follows the active route, keeps a manual override and disposes listeners", async () => {
    vi.useFakeTimers();
    const devices = Object.assign(new EventTarget(), { enumerateDevices: vi.fn(async () => [
      { deviceId: "other", kind: "audiooutput", label: "AirPods" },
      { deviceId: "default", kind: "audiooutput", label: "Internal speakers" },
    ]) });
    vi.stubGlobal("navigator", { mediaDevices: devices });
    vi.stubGlobal("window", Object.assign(new EventTarget(), { setTimeout, clearTimeout }));
    vi.stubGlobal("document", new EventTarget());
    const ctx = Object.assign(new EventTarget(), { sinkId: "", destination: { maxChannelCount: 2 } });
    const release = monitorOutput(ctx as unknown as AudioContext);
    await refreshOutput();
    expect(currentMix()).toBe("speakers");
    ctx.sinkId = "other";
    ctx.dispatchEvent(new Event("sinkchange"));
    await vi.advanceTimersByTimeAsync(200);
    expect(currentMix()).toBe("headphones");
    chooseOutput("surround");
    ctx.sinkId = "";
    devices.dispatchEvent(new Event("devicechange"));
    await vi.advanceTimersByTimeAsync(200);
    expect(currentMix()).toBe("surround");
    chooseOutput("auto");
    expect(currentMix()).toBe("speakers");
    devices.enumerateDevices.mockRejectedValueOnce(new Error("blocked"));
    await refreshOutput();
    expect(currentMix()).toBe("balanced");
    release();
    devices.enumerateDevices.mockClear();
    devices.dispatchEvent(new Event("devicechange"));
    await vi.advanceTimersByTimeAsync(200);
    expect(devices.enumerateDevices).not.toHaveBeenCalled();
  });
});
