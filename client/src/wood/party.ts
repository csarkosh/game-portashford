import { connect as open, type LobbyEvents } from "../mini/party.js";
import { WoodPair } from "./pair.js";

export function connect(invitation: string, self: string, ui: LobbyEvents<WoodPair>, layout: number) {
  const url = import.meta.env.VITE_REDHUNT_SIGNALING_URL ?? import.meta.env.VITE_WOOD_SIGNALING_URL ?? import.meta.env.VITE_SIGNALING_URL ??
    (location.hostname === "games.csarko.sh" ? "wss://fps-signaling-5pogqa5sqq-uw.a.run.app/ws" : undefined);
  return open(WoodPair, "redhunt/1", url, invitation, self, ui, layout);
}
