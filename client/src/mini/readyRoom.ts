import type { Direction } from "./carousel.js";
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
  navigate?: (dir: Direction) => void) {
  let self = sanitiseName(initial), other = "", started = false, requested = false;
  const send = (value: string) => wire.sendEvent(new TextEncoder().encode(value).buffer);
  let leaving = false;
  function move(dir: Direction) {
    if (!navigate || !wire.open || started || leaving || !other) return;
    send((host ? "move:" : "request:") + dir);
    if (host) {
      leaving = true;
      navigate(dir);
    }
  }
  const start = () => {
    if (leaving || started || !other || !wire.open) return;
    started = true;
    if (host) send("start");
    launch(self, other);
  };
  wire.onEvent(data => {
    if (leaving || started || data.byteLength > 128) return;
    const message = new TextDecoder().decode(data);
    if (other && navigate) {
      if (host && (message === "request:1" || message === "request:-1")) return move(message === "request:1" ? 1 : -1);
      if (!host && (message === "move:1" || message === "move:-1")) {
        leaving = true;
        return navigate(message === "move:1" ? 1 : -1);
      }
    }
    if (message === "start" && !host) return start();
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
    move,
    start: () => { if (host) { requested = true; start(); } },
    rename(name: string) {
      self = sanitiseName(name);
      if (!started && wire.open) send("name:" + self);
    },
  };
}
