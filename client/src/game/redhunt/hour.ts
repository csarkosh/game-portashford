/**
 * The hour the Red Hunt's sky was last given, as the renderer's scene can read it (the engine's render host does not carry it): the night's hour until
 * the ending moves it (`ending.ts`, `pushHour`). One holder, written by the side that pushes the sky and read by the scene each frame.
 */
import { RED_HOUR } from "./night.js";

export const redHour = { current: RED_HOUR };
