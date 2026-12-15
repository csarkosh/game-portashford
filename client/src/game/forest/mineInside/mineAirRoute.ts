/**
 * The way from the mine's renderer part to the game's sound: the audio context and the bus play's sounds join (`world`, under the page's volume and mute), each null until the browser unlocks audio and again once the bus is let go.
 * The forest's own side of the sound bus writes it (`forest/placeSound.ts`, at its unlock and its disposal) and the mine's part reads it (`parts.ts`), so neither the renderer nor the town's parts need be handed anything of the sound.
 */
export const MINE_AIR_ROUTE: { ctx: AudioContext | null; out: AudioNode | null } = { ctx: null, out: null };

/** The route as the mine's air takes it. */
export const mineAirRoute = { ctx: (): AudioContext | null => MINE_AIR_ROUTE.ctx, out: (): AudioNode | null => MINE_AIR_ROUTE.out };
