import { connect as open, type LobbyEvents } from "../mini/party.js";
import { AscentPair } from "./pair.js";
export function connect(invitation: string, self: string, ui: LobbyEvents<AscentPair>, layout?: number) {
  return open(AscentPair, "ascentfromdarkness/2", import.meta.env.VITE_ASCENT_SIGNALING_URL, invitation, self, ui, layout);
}
