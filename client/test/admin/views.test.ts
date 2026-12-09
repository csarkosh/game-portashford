import { describe, it, expect } from "vitest";
import type { Row } from "../../src/admin/source.js";
import { fpsVerdict, funnelSentence, gpuName, loadVerdict, osName, placeName, placesSentence, playerVerdict, reachOf } from "../../src/admin/views.js";


describe("funnelSentence", () => {
  const all = { build: "all", landed: 120, pressed_play: 80, loaded: 70, carded: 64, driven: 58, failed: 3, turned_away: 6 };
  it("walks the stages with each share of the one before, then the failed and the turned away", () => {
    expect(funnelSentence(all)).toBe("120 landed → 80 pressed Play (67%) → 70 loading done (88%) → 64 title card (91%) → 58 drive (91%) · 3 failed · 6 turned away");
  });
  it("leaves out the failed and the turned away where the query has no such columns", () => {
    expect(funnelSentence({ build: "all", landed: 10, pressed_play: 5, loaded: 4, carded: 2, driven: 1 })).toBe("10 landed → 5 pressed Play (50%) → 4 loading done (80%) → 2 title card (50%) → 1 drive (50%)");
  });
  it("reads the stages by their other names, and a stage after an empty one is 0%", () => {
    expect(funnelSentence({ landed: 4, played: 0, title_card: 2, drive: 1 })).toBe("4 landed → 0 pressed Play (0%) → 0 loading done (0%) → 2 title card (0%) → 1 drive (50%)");
  });
  it("says so when nobody landed, and parses string counts", () => {
    expect(funnelSentence({ build: "all", landed: 0 })).toBe("No sessions in this range.");
    expect(funnelSentence({ build: "all", landed: "120", pressed_play: "80", loaded: "70", carded: "64", driven: "58" })).toContain("80 pressed Play (67%)");
  });
});

describe("placesSentence", () => {
  const city = (name: string, visits: number | string, country: string): Row => ({ city: name, country, visits });
  it("names the top four of the placed cities and how many more", () => {
    const cities = ["US", "GB", "CA", "DE", "FR", "JP"];
    const rows = [city("New York", 30, "US"), city("London", 12, "GB"), city("Toronto", 8, "CA"), city("Berlin", 5, "DE")];
    for (let i = 0; i < 10; i += 1) rows.push(city(`Town ${i}`, 1, cities[i % 6]!));
    expect(placesSentence(rows)).toBe("From 14 places in 6 countries: New York 30, London 12, Toronto 8, Berlin 5, and 10 more");
  });
  it("says one country, and no 'more' when all are named", () => {
    expect(placesSentence([city("Austin", "4", "US")])).toBe("From 1 place in 1 country: Austin 4");
  });
  it("says so with no rows", () => {
    expect(placesSentence([])).toBe("No visits in this range.");
  });
});

describe("a player's load and frame rate", () => {
  it("calls a load good to 15 s, slow to 30 s and bad past it", () => {
    expect([loadVerdict(9_000), loadVerdict(15_000), loadVerdict(15_001), loadVerdict(30_000), loadVerdict(30_001), loadVerdict(null)]).toEqual(["good", "good", "slow", "slow", "bad", null]);
  });

  it("calls a frame rate good from 50 fps, slow from 30 and bad under it", () => {
    expect([fpsVerdict(60), fpsVerdict(50), fpsVerdict(49.9), fpsVerdict(30), fpsVerdict(29.9), fpsVerdict(null)]).toEqual(["good", "good", "slow", "slow", "bad", null]);
  });

  it("gives a player the worse of the two, and none to a player who has neither", () => {
    expect(playerVerdict({ load_ms: 9_000, fps: 60 })).toBe("good");
    expect(playerVerdict({ load_ms: 9_000, fps: 24 })).toBe("bad");
    expect(playerVerdict({ load_ms: 22_000, fps: 60 })).toBe("slow");
    // BigQuery hands numbers back as strings, and a player who left before the world was in has nulls.
    expect(playerVerdict({ load_ms: "40000", fps: null })).toBe("bad");
    expect(playerVerdict({ load_ms: null, fps: null })).toBeNull();
  });

  it("names a GPU as people say it, without ANGLE's wrapping", () => {
    expect(gpuName("ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe("NVIDIA GeForce RTX 3060");
    expect(gpuName("ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)")).toBe("Intel(R) UHD Graphics 620");
    expect(gpuName("ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)")).toBe("Apple M3 Max");
    expect(gpuName("ANGLE (ARM, Mali-G52 MC2, OpenGL ES 3.2)")).toBe("Mali-G52 MC2");
    expect(gpuName("ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 4060 Laptop GPU/PCIe/SSE2, OpenGL 4.5.0)")).toBe("NVIDIA GeForce RTX 4060 Laptop GPU");
    // The machines query trims a device id and the driver text, leaving the ANGLE string unterminated.
    expect(gpuName("ANGLE (NVIDIA, NVIDIA GeForce RTX 3060")).toBe("NVIDIA GeForce RTX 3060");
    expect(gpuName("ANGLE (Intel, Intel(R) UHD Graphics 620")).toBe("Intel(R) UHD Graphics 620");
    expect(gpuName("Apple M2")).toBe("Apple M2");
    expect(gpuName("")).toBe("");
  });
});

describe("a player's row", () => {
  it("says how far they got: reached the drive, pressed Play, or only looked", () => {
    expect(reachOf({ played: 4, driven: 2 })).toBe("drove");
    expect(reachOf({ played: "1", driven: "0" })).toBe("played");
    expect(reachOf({ played: 0, driven: 0 })).toBe("looked");
  });

  it("names the place as people say it, leaving out what the database did not know", () => {
    expect(placeName({ city: "Port Angeles", region: "Washington", country: "US" })).toBe("Port Angeles, Washington · US");
    expect(placeName({ city: "Berlin", region: "Berlin", country: "DE" })).toBe("Berlin · DE");
    expect(placeName({ city: null, region: null, country: "GB" })).toBe("United Kingdom");
    expect(placeName({ city: null, region: null, country: null })).toBe("");
  });

  it("names the operating system", () => {
    expect([osName("darwin-arm64"), osName("win32-x64"), osName("android-arm64"), osName("other"), osName("")]).toEqual(["macOS", "Windows", "Android", "Other", ""]);
  });
});
