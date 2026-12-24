import { createScareLayers } from "../game/scare/layers.js";
import { createScarePlayer, type ScarePlayer } from "../game/scare/player.js";
import { score } from "./score.js";
import type { Hunt } from "./hunt.js";
import beak from "../../assets/video/wood.beak.png?url";
import faces from "../../assets/video/wood.faces.png?url";

// Decode once. Each portrait is isolated on a black 16:9 plate for the
// shared screen blend. Feather the edges so adjacent faces never leak in.
export async function plates() {
  const sheet = new Image(),
    skull = new Image();
  skull.src = beak;
  sheet.src = faces;
  try {
    await Promise.all([sheet.decode(), skull.decode()]);
  } catch {
    return null;
  }
  return (["sexton", "shadow"] as const).map((kind) => {
    const plate = document.createElement("canvas");
    plate.width = 1280;
    plate.height = 720;
    const c = plate.getContext("2d")!;
    const width = sheet.naturalWidth / 3;
    c.fillStyle = "#000";
    c.fillRect(0, 0, 1280, 720);
    if (kind === "sexton") {
      c.drawImage(skull, 204, -2, 872, 872);
      return { kind, plate };
    }
    c.drawImage(sheet, 2 * width + 3, 0, width - 6, sheet.naturalHeight, 421, -22, 438, 876);
    const mask = c.createLinearGradient(421, 0, 859, 0);
    for (const [x, color] of [
      [0, "#000"],
      [0.13, "#0000"],
      [0.87, "#0000"],
      [1, "#000"],
    ] as const)
      mask.addColorStop(x, color);
    c.fillStyle = mask;
    c.fillRect(420, 0, 440, 720);
    return { kind, plate };
  });
}

export async function intrusion(canvas: HTMLCanvasElement) {
  const portraits = await plates();
  const layers = createScareLayers(document, 17, {
    image: () => canvas,
    get width() {
      return canvas.width;
    },
    get height() {
      return canvas.height;
    },
  });
  layers.size(1280, 720);
  layers.warm(true);
  layers.warm(false);
  let player: ScarePlayer | undefined;
  let now = 0;
  function reset() {
    player?.release();
    player = undefined;
    layers.clear();
  }
  return {
    reset,
    frame(
      h: Hunt,
      kind: NonNullable<Hunt["killer"]>["kind"],
      reduced: boolean,
      sounds: Record<string, (level: number) => void>,
    ) {
      layers.fit();
      if (!player) {
        now = 0;
        const plate = portraits?.find((p) => p.kind === kind)?.plate;
        // With a missing plate keep the live hunter visible on the strike.
        player = createScarePlayer({
          clock: () => now,
          score: () => score,
          calm: () => reduced,
          layers,
          images: { count: 1, image: () => plate ?? canvas },
          sounds,
        });
        player.anchor("catch");
      }
      now = h.elapsed;
      player.frame();
    },
  };
}
