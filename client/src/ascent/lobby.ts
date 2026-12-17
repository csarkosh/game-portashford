import { newNight } from "./night.js";
import { lobbyFor, type Lobby as Run } from "../mini/lobby.js";
import type { AscentPair } from "./pair.js";
export type Lobby = Run<AscentPair>;
export const createLobby = lobbyFor<AscentPair>(
  { key: "ascentfromdarkness.playerName", prefix: "Walker" }, () => import("./party.js"),
  { paired: "Together now. Reach the door to bring both of you home.", together: "Invite a friend. Share the lights and find your way home together." }, newNight);
