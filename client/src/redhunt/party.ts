import { connect as open, type LobbyEvents } from "../mini/party.js";
import { RedPair } from "./pair.js";
export function connect(invitation: string, self: string, ui: LobbyEvents<RedPair>, layout?: number) {
  return open(RedPair, "redhunt/3", import.meta.env.VITE_REDHUNT_SIGNALING_URL, invitation, self, ui, layout);
}
