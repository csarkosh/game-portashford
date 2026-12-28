import { sanitiseName } from "@csarkosh/engine/net/lobby";
import { isValidLobbyId } from "@csarkosh/engine/game/router";
import type { Transport } from "@csarkosh/engine/net/transport";

// Keep the private room in the fragment, out of requests and referrers.
// Signaling exchanges connection details after the friend opens the URL.
export function inviteLink(base: URL, room: string): string {
  const url = new URL(base);
  url.search = "";
  url.hash = "join=" + room;
  return url.href;
}

export function invitationOf(value: string): string | null {
  return isValidLobbyId(value) ? value.toLowerCase() : null;
}

// A host may press Play before the invite is opened. Remember that choice
// until the name exchange is complete, then release the guest once.
// The first hello can precede the other side installing its handler. Each
// hello therefore gets one reply, even if we already know the other name.
export function readyRoom(wire: Transport, host: boolean, initial: string,
  member: (name: string) => void, launch: (self: string, other: string) => void,
  beforeStart?: () => void, partnerLeft?: () => void) {
  let self = sanitiseName(initial), other = "", started = false, requested = false;
  const send = (value: string) => wire.sendEvent(new TextEncoder().encode(value).buffer);
  let localReady = true, remoteReady = true;
  function start() {
    if (started || !localReady || !remoteReady || !other || !wire.open) return;
    started = true;
    localReady = remoteReady = false;
    if (host) {
      beforeStart?.();
      send("start");
    }
    launch(self, other);
  }
  wire.onEvent(data => {
    if (data.byteLength > 128) return;
    const message = new TextDecoder().decode(data);
    // Ordered with start. An arrival can precede our own title being
    // ready, including when one player returns from gameplay first.
    if (message === "arrived") {
      remoteReady = true;
      if (requested) start();
      return;
    }
    if (started || !localReady) return;
    if (message === "start" && !host) return start();
    // A host on an older version moves both to another game. This page does not follow, so the party is over.
    if (!host && other && (message === "move:1" || message === "move:-1")) {
      localReady = remoteReady = false;
      return partnerLeft?.();
    }
    if (!message.startsWith("hello") && !message.startsWith("name:")) return;
    if (message.startsWith("hello")) send("name:" + self);
    const next = sanitiseName(message.slice(5));
    if (other !== next) {
      other = next;
      member(other);
      if (host && requested) start();
    }
  });
  send("hello" + self);
  return {
    mounted() {
      if (localReady) return;
      started = requested = false;
      localReady = true;
      send("arrived");
      send("name:" + self);
    },
    start: () => { if (host && localReady) { requested = true; start(); } },
    rename(name: string) {
      self = sanitiseName(name);
      if (!started && wire.open) send("name:" + self);
    },
  };
}
