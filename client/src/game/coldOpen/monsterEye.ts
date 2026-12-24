/* The monster's attention as a small mark beside the hint line, in the game's ink: a flat-toned eye with a heavy dark outline, drawn once as SVG
   (`monsterEyeSvg`) and driven by two CSS variables on its wrapper (`--o` how far the lid is raised, 0 shut to 1 wide; `--r` how red, 0 to 1),
   nothing allocated per frame. It is the creature's, and plain, because at about 30 px a vein is a smudge. Pure: no clock, no random. */

/** The ink, and the lid's cut: a wide almond about the origin, 92 units across and about 48 high. */
export const INK = "#0b0204";
export const ALMOND = "M-46 3C-32 -27 27 -29 46 -1C30 25 -27 27 -46 3Z";

/** The mark's width in CSS pixels (its height is a little over half). */
export const MARK_WIDTH = 30;
/** The seconds the lid takes to settle on a new state (the ease's time constant is a third of it). */
export const MARK_EASE = .25;

export type MarkTarget = { open: number; red: number };

/** Where the lid should be: shut when it cannot see the player, half open while it could and rising with the spotting, wide and red once aggressive. */
export function markTarget(mode: string, sees: boolean, spotted: number): MarkTarget {
  if (mode === "aggressive") return { open: 1, red: 1 };
  if (mode !== "calm" || !sees) return { open: 0, red: 0 };
  return { open: .45 + .4 * Math.max(0, Math.min(1, spotted)), red: 0 };
}

/** One step of the ease, exponential, never past its target. */
export function ease(now: number, target: number, dt: number): number {
  const next = now + (target - now) * (1 - Math.exp(-dt / (MARK_EASE / 3)));
  return Math.abs(target - next) < .004 ? target : next;
}

/** The markup, built once. Lid travel: its lower edge, fully raised, clears the almond's top (a shift of 46 units). */
export function monsterEyeSvg(): string {
  const lid = "M-54 -40L54 -40L54 -1L46 -1C30 25 -27 27 -46 3L-54 3Z";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-52 -30 104 60" width="${MARK_WIDTH}" height="${Math.round(MARK_WIDTH * 60 / 104 * 10) / 10}" aria-hidden="true" focusable="false">`
    + `<defs><clipPath id="monster-eye-clip"><path d="${ALMOND}"/></clipPath></defs>`
    + `<path d="${ALMOND}" fill="#cfc58f"/><path d="${ALMOND}" fill="#a31616" style="opacity:var(--r)"/>`
    + `<g clip-path="url(#monster-eye-clip)">`
    + `<circle r="19" fill="#6e7d68"/><circle r="19" fill="#5a0b0b" style="opacity:var(--r)"/><circle r="12" fill="#a9b59a"/><circle r="12" fill="#d23a2a" style="opacity:var(--r)"/>`
    + `<circle r="19" fill="none" stroke="#1f2a22" stroke-width="3"/><ellipse rx="4" ry="9" fill="#020001"/><path d="M-9 -8l5 -3l2 3l-4 3z" fill="#fffaf0"/>`
    + `<g style="transform:translateY(calc(var(--o) * -46px))"><path d="${lid}" fill="#4a1c20" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/></g>`
    + `</g>`
    + `<path d="${ALMOND}" fill="none" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>`
    + `</svg>`;
}
