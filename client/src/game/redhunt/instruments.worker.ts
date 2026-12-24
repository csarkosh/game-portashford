// The score's instruments, the effects and the ending's guitar, rendered off the page's thread as the live game renders them (`wood/instruments.worker.ts`).
import { woodInstruments } from "../../wood/timbres.js";
import { renderGuitar } from "../driveIn/sound/guitar.js";
import type { Stereo } from "../coldOpen/sound/dsp.js";
import { redEffects } from "./redInstruments.js";

const bank: Record<string, Stereo> = { ...redEffects(), home: renderGuitar(82), ...woodInstruments() };
self.postMessage(bank, { transfer: Object.values(bank).flatMap((s) => [s.left.buffer, s.right.buffer]) });
