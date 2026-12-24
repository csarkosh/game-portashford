import { lobbyFor, type Lobby as Run } from "../mini/lobby.js";
import { RED_PAIRED, RED_TOGETHER } from "../game/redhunt/words.js";
import { newRun } from "../game/redhunt/link.js";
import type { RedPair } from "./pair.js";
export type Lobby = Run<RedPair>;
// A new run's layout, the seed its wood is made from, is `newRun` (`?run=`, a scene's seed, or random); a pair's replaces it (`mini/lobby.ts`).
export const createLobby = lobbyFor<RedPair>(
  { key: "redhunt.playerName", prefix: "Walker" }, () => import("./party.js"),
  { paired: RED_PAIRED, together: RED_TOGETHER }, () => newRun());
