/**
 * The hour of day as the local player's world has it, written each frame by the needs' side (`needsSide.ts`) for the lines that must agree with the host about a shop's hours (`doors.ts`: no "Click to buy" at a store that has
 * shut). NaN until a frame has written it: a line that needs the hour then says what it would with the shop open (the host decides).
 */
export const STORE_CLOCK = { hour: Number.NaN };

/** The line the counter's service has for the screen now (`seated.ts` writes it; `needsSide.ts` shows it last, over the room's murmur's caption, which the car's side sets each frame), or null. */
export const STORE_LINE: { text: string | null } = { text: null };
