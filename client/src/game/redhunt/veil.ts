/**
 * The hunt's two veils over the picture, the live game's (`wood/main.ts`, `wood/hud.css`): the dark that closes from the edges while a shadow's hand holds the player, deeper as the grip closes and beating
 * a little (steady in the calm mode), and the red at the edges as a Sexton comes near. Each is one element laid right over the game's canvas, under the HUD; nothing is drawn while neither shows.
 */

/** How dark the grasp is: held at all, how far the grip has closed (0 to 1), the seconds played, and the calm mode. 0 to 1. */
export function graspVeil(held: boolean, grip: number, time: number, calm: boolean): number {
  if (!held) return 0;
  const pulse = calm ? 0 : Math.sin(7.3 * time + grip * 1.4) * 0.14;
  return Math.min(1, Math.max(0, 0.44 + grip * 0.49 + pulse));
}

/** How red the edges are with the nearest Sexton `close` metres off (Infinity: none): nothing from 9 m out, all of it within 1 m. */
export function dangerVeil(close: number): number {
  const t = Math.min(1, Math.max(0, (close - 1) / 8));
  return 1 - t * t * (3 - 2 * t);
}

export type Veil = { show(grasp: number, danger: number): void; dispose(): void };

export function createVeil(canvas: HTMLCanvasElement): Veil {
  const layer = (background: string): HTMLDivElement => {
    const el = document.createElement("div");
    el.style.cssText = `position:fixed;inset:0;pointer-events:none;opacity:0;display:none;background:${background}`;
    canvas.insertAdjacentElement("afterend", el);
    return el;
  };
  const grasp = layer("radial-gradient(circle at 50% 46%, rgba(1,2,6,.24) 0%, rgba(0,1,5,.83) 47%, #000 80%)");
  const danger = layer("radial-gradient(circle at 50% 50%, transparent 34%, #6a000064 83%, #260000 100%)");
  const shown = [-1, -1];
  const put = (el: HTMLDivElement, i: number, v: number): void => {
    const q = Math.round(v * 100) / 100;
    if (q === shown[i]) return;
    shown[i] = q;
    el.style.display = q > 0 ? "block" : "none";
    el.style.opacity = String(q);
  };
  return {
    show(g, d) {
      put(grasp, 0, g);
      put(danger, 1, d);
    },
    dispose() {
      grasp.remove();
      danger.remove();
    },
  };
}
