import { afterEach, describe, expect, it } from "vitest";
import { bindKey, keyLabel, padStyleOf, useKeys, usePad } from "@csarkosh/engine/game/inputDevice";
import { shown } from "../../src/mini/padWords.js";
import { setLanguage } from "../../src/i18n/tr.js";

afterEach(() => {
  useKeys();
  setLanguage("en", null);
});

describe("a hint for the device in use (spike)", () => {
  it("tells a PlayStation controller from another by its name", () => {
    expect(padStyleOf("DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)")).toBe("playstation");
    expect(padStyleOf("Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)")).toBe("xbox");
  });

  it("reads a key as the key for a keyboard and as the button for a controller, in its style", () => {
    expect(keyLabel("C")).toBe("C");
    usePad("DualSense Wireless Controller");
    expect(keyLabel("C")).toBe("○");
    expect(keyLabel("Space")).toBe("✕");
    expect(keyLabel("F")).toBe("△");
    expect(keyLabel("Shift")).toBe("L3");
    expect(keyLabel("Esc")).toBe("☰");
    // No button for it: the cap is not shown.
    expect(keyLabel("M")).toBe("");
    usePad("Xbox Wireless Controller");
    expect(keyLabel("C")).toBe("B");
    expect(keyLabel("Shift")).toBe("LS");
    useKeys();
    expect(keyLabel("Esc")).toBe("Esc");
  });

  it("leaves a keyboard's lines as they are", () => {
    expect(shown("Tap C to crouch")).toBe("Tap C to crouch");
    expect(shown("Click to take the gear")).toBe("Click to take the gear");
  });

  it("names the controller's buttons in English lines", () => {
    usePad("DualSense Wireless Controller");
    expect(shown("Tap C to crouch")).toBe("Tap ○ to crouch");
    expect(shown("Tap C to crouch  ·  Hold C to go prone")).toBe("Tap ○ to crouch  ·  Hold ○ to go prone");
    expect(shown("Hold Shift to sprint")).toBe("Press L3 to sprint");
    expect(shown("WASD · Move")).toBe("Left stick · Move");
    expect(shown("Move the mouse to look")).toBe("Right stick to look");
    expect(shown("Click to take the gear")).toBe("Press R2 to take the gear");
    expect(shown("Follow the rails to the cage  ·  Click to leave")).toBe("Follow the rails to the cage  ·  Press R2 to leave");
    expect(shown("Stay out of sight")).toBe("Stay out of sight");
  });

  it("swaps only the key's name in a translated line, and leaves a mouse line as translated", () => {
    setLanguage("de", { words: {
      "Tap C to crouch": "C antippen zum Ducken",
      "Hold Shift to sprint": "Zum Sprinten Shift gedrückt halten",
      "Click to take the gear": "Klicken, um das Zahnrad zu nehmen",
    } });
    usePad("DualSense Wireless Controller");
    expect(shown("Tap C to crouch")).toBe("○ antippen zum Ducken");
    expect(shown("Hold Shift to sprint")).toBe("Zum Sprinten L3 gedrückt halten");
    expect(shown("Click to take the gear")).toBe("Klicken, um das Zahnrad zu nehmen");
  });

  it("does not take a letter before an apostrophe for the key", () => {
    setLanguage("fr", { words: { "Tap C to crouch": "C'est C pour s'accroupir" } });
    usePad("DualSense Wireless Controller");
    expect(shown("Tap C to crouch")).toBe("C'est ○ pour s'accroupir");
  });

  it("is safe to bind with no page", () => {
    expect(typeof bindKey).toBe("function");
  });
});
