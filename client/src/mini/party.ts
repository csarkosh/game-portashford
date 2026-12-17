import { acceptAsHost, connectAsClient } from "@csarkosh/engine/net/peer";
import { createSignalingClient } from "@csarkosh/engine/net/signaling";
import { signalingUrl } from "@csarkosh/engine/net/signalingUrl";
import type { Transport } from "@csarkosh/engine/net/transport";
import { createLobbyId } from "@csarkosh/engine/game/router";

import { inviteLink, readyRoom } from "./readyRoom.js";
import { report } from "./events.js";

export interface Peer {
  readonly host: boolean;
  readonly lobby: string;
  readonly layout: number;
  names?: { self: string; other: string };
  closed: boolean;
  close(): void;
}
const id = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export type LobbyEvents<P extends Peer> = {
  opened(): void;
  prepared(text: string): void;
  member(name: string): void;
  failed(): void;
  play(pair: P): void;
};
export function connect<P extends Peer>(
  Pair: new (wire: Transport, host: boolean, layout: number, lobby: string) => P,
  protocol: string, url: string | undefined, invitation: string, self: string, ui: LobbyEvents<P>, hostLayout?: number) {
  const host = !invitation, kind = host ? "invite" : "join";
  const signal = createSignalingClient(signalingUrl({ VITE_SIGNALING_URL: url }, location));
  const room = invitation || createLobbyId();
  // The analytics join key is unrelated to the private invitation.
  let lobby = createLobbyId(), layout = hostLayout ?? crypto.getRandomValues(new Uint32Array(1))[0]!;
  let selected = "", busy = false, stopped = false, playing = false;
  let pair: P | undefined;
  const started = performance.now();
  const elapsed = () => Math.round(performance.now()-started);
  let wire: Transport | undefined;
  let ready: ReturnType<typeof readyRoom> | undefined;
  const control = {
    rename(name: string) { self = name; ready?.rename(name); },
    start() { playing = true; ready?.start(); },
    dispose() {
      if (!stopped && !pair) report("lobby_end", { reason: "cancel", members: ready ? 2 : 1 });
      stop();
    },
  };
  report(kind);
  let timer = window.setTimeout(() => fail("timeout"), 25000);
  function stop() {
    if (stopped || pair) return;
    stopped = true;
    wire?.close();
    clearTimeout(timer);
    signal.leave();
    window.removeEventListener("pagehide", stop);
  }
  function fail(code: string) {
    if (stopped || pair) return;
    stop();
    report("lobby_error", { kind, code, ms: elapsed() });
    ui.failed();
  }
  function lost() {
    if (!pair) return fail("ice_failed");
    if (!pair.closed) {
      report("lobby_change", { members: 1, joined: 0, left: 1 });
      report("lobby_end", { reason: "peer_left", members: 1 });
      pair.close();
      report("continue_offline");
    }
  }
  function begin(transport: Transport) {
    if (stopped || wire || !transport.open) {
      transport.close();
      fail("closed");
      return;
    }
    wire = transport;
    clearTimeout(timer);
    timer = window.setTimeout(() => fail("timeout"), 15000);
    signal.leave();
    let joined = false;
    ready = readyRoom(transport, host, self, name => {
      if (!joined) {
        joined = true;
        clearTimeout(timer);
        if (host) report("lobby_change", { lobby, members: 2, joined: 1, left: 0 });
        else report("lobby_joined", { lobby, kind, members: 2, role: "client", ms: elapsed() });
      }
      ui.member(name);
    }, (local, remote) => {
      window.removeEventListener("pagehide", stop);
      pair = new Pair(transport, host, layout, lobby);
      pair.names = { self: local, other: remote };
      ui.play(pair);
    });
    if (playing) ready.start();
  }
  window.addEventListener("pagehide", stop);
  signal.onOpen(ui.opened);
  signal.setRole(host ? "host" : "client");
  signal.onSignal((from, payload) => {
    if (stopped || busy || !payload || typeof payload !== "object") return;
    const msg = payload as { hello?: string; accept?: string; lobby?: string; layout?: number; sdp?: RTCSessionDescriptionInit; full?: boolean };
    if (host && msg.hello) {
      if (selected || msg.hello !== protocol) return signal.send(from, { full: true });
      selected = from;
      clearTimeout(timer);
      timer = window.setTimeout(() => fail("timeout"), 25000);
      signal.send(from, { accept: protocol, layout, lobby });
    } else if (from === selected && selected) {
      if (host && msg.sdp?.type === "offer") {
        busy = true;
        void acceptAsHost(signal, from, msg.sdp, lost).then(begin, () => fail("ice_failed"));
      } else if (!host && msg.full) fail("full");
      else if (!host && msg.accept === protocol && msg.lobby && id.test(msg.lobby)
        && typeof msg.layout === "number" && (msg.layout >>> 0) === msg.layout) {
        busy = true;
        lobby = msg.lobby;
        layout = msg.layout;
        void connectAsClient(signal, from, lost).then(begin, () => fail("ice_failed"));
      }
    }
  });
  if (!id.test(room)) fail("invalid");
  else void signal[host ? "create" : "join"](room, createLobbyId()).then(info => {
    if (stopped) return;
    if (info.role !== (host ? "host" : "client")) return fail("role");
    if (host) {
      clearTimeout(timer);
      report("lobby_joined", { lobby, kind, members: 1, role: "host", ms: elapsed() });
      ui.prepared(inviteLink(new URL(import.meta.env.BASE_URL, location.href), room));
    } else {
      selected = info.hostId;
      signal.send(selected, { hello: protocol });
    }
  }).catch(() => fail("unavailable"));
  return control;
}
