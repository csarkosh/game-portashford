/**
 * The car's map made ahead of the drive-in's hand-over (`driveInSide.ts`): while `on`, the unit is up as the console's `map dash` puts it
 * (`../map/mapCommand.ts`) and the HUD keeps it out of sight and out of reach (`hud.ts`, `setMap`: the page's root wears `cape-map-ahead`).
 * Its first drawing, its text and the route to the lodging are then work done under the title card, and the hand-over finds them made.
 * One record for the page, as the one scene there can be; the scene sets it as it is made and clears it at the hand-over and on every way out.
 */
export const MAP_AHEAD = { on: false };
