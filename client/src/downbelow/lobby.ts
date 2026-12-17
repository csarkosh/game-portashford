import { lobbyFor, type Lobby as Run } from "../mini/lobby.js";
import type { MinePair } from "../game/forest/mineInside/pair.js";
export type Lobby = Run<MinePair>;
export const createLobby = lobbyFor<MinePair>(
  { key: "downbelow.playerName", prefix: "Miner" }, () => import("./party.js"));
