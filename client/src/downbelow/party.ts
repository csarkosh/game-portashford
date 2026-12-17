import { connect as open, type LobbyEvents } from "../mini/party.js";
import { MinePair } from "../game/forest/mineInside/pair.js";
export function connect(invitation: string, self: string, ui: LobbyEvents<MinePair>, layout?: number) {
  return open(MinePair, "downbelow/3", import.meta.env.VITE_DOWNBELOW_SIGNALING_URL, invitation, self, ui, layout);
}
