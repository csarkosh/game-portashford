import type { Direction } from "./carousel.js";
import { acceptAsHost, connectAsClient } from "@csarkosh/engine/net/peer";
import { createSignalingClient } from "@csarkosh/engine/net/signaling";
import { signalingUrl } from "@csarkosh/engine/net/signalingUrl";
import type { Transport } from "@csarkosh/engine/net/transport";
import { createLobbyId } from "@csarkosh/engine/game/router";
import { inviteLink, readyRoom } from "./readyRoom.js";
import { partyTab } from "./partyTab.js";
import { report } from "./events.js";

export interface Peer {
  readonly host: boolean;
  readonly lobby: string;
  readonly layout: number;
  names?: { self: string; other: string };
  closed: boolean;
  close(): void;
}
export type LobbyEvents<P extends Peer> = {
  navigate(dir: Direction, destination?: string): void;
  opened(): void;
  prepared(text: string): void;
  member(name: string): void;
  failed(): void;
  play(pair: P): void;
};
type Screen = Omit<LobbyEvents<Peer>, "play"> & {
  protocol: string;
  layout: number;
  play(wire: Transport, host: boolean, layout: number, lobby: string, self: string, other: string): void;
};

export function connect<P extends Peer>(
  Pair: new (wire: Transport, host: boolean, layout: number, lobby: string) => P,
  protocol: string, url: string | undefined, invitation: string, self: string, ui: LobbyEvents<P>, hostLayout?: number) {
  const tab = partyTab();
  // Even an invite made after switching games must be owned by the tab,
  // not by the short-lived game that displayed the Invite button.
  tab.open ??= openConnection;
  const screen: Screen = {
    ...ui, protocol: protocol + "/persistent-1", layout: hostLayout ?? crypto.getRandomValues(new Uint32Array(1))[0]!,
    play(wire, host, layout, lobby, local, other) {
      const pair = new Pair(wire, host, layout, lobby);
      pair.names = { self: local, other };
      ui.play(pair);
    },
  };
  if (tab.connection) {
    tab.connection.attach(screen);
    return tab.connection;
  }
  return tab.connection = tab.open(url, invitation, self, screen);
}

const id = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
type Receive = (data: ArrayBuffer) => void;

export function openConnection(url: string | undefined, invitation: string, self: string, initial: Screen) {
  const host = !invitation, kind = host ? "invite" : "join";
  const signal = createSignalingClient(signalingUrl({ VITE_SIGNALING_URL: url }, location));
  const room = invitation || createLobbyId();
  let lobby = createLobbyId(), screen: Screen | undefined = initial;
  let selected = "", busy = false, stopped = false, playing = false;
  let other = "", advertised = false, layout = initial.layout;
  let protocol = initial.protocol;
  let wire: Transport | undefined;
  let ready: ReturnType<typeof readyRoom> | undefined;
  const started = performance.now();
  const elapsed = () => Math.round(performance.now()-started);
  let timer = window.setTimeout(() => fail("timeout"), 25000);
  let receiveState: Receive | undefined, receiveEvent: Receive | undefined;
  let game: Transport | undefined;
  const invite = () => inviteLink(new URL("/" + protocol.split("/")[0] + "/", location.href), room);
  const control = {
    host, invitation,
    get self() { return self; },
    get other() { return other; },
    get share() { return advertised && !other ? invite() : ""; },
    attach(next: Screen) {
      screen = next;
      protocol = next.protocol;
      if (host) layout = next.layout;
      if (other) next.member(other);
      else if (advertised) next.prepared(invite());
      ready?.mounted();
    },
    detach() {
      screen = undefined;
      playing = false;
      game?.close();
    },
    move(dir: Direction) { ready?.move(dir); },
    rename(name: string) { self = name; ready?.rename(name); },
    start() { playing = true; ready?.start(); },
    dispose() {
      if (!stopped) report("lobby_end", { reason: "cancel", members: other ? 2 : 1 });
      stop();
    },
  };
  function stop() {
    if (stopped) return;
    stopped = true;
    const tab = partyTab();
    if (tab.connection === control) delete tab.connection;
    clearTimeout(timer);
    game?.close();
    wire?.close();
    signal.leave();
    window.removeEventListener("pagehide", stop);
  }
  function fail(code: string) {
    if (stopped) return;
    const wasPlaying = !!game;
    stop();
    if (wasPlaying) {
      report("lobby_change", { members: 1, joined: 0, left: 1 });
      report("continue_offline");
    } else report("lobby_error", { kind, code, ms: elapsed() });
    screen?.failed();
  }
  function lost() { fail("ice_failed"); }

  // Games replace their packet handlers and close their own channel when
  // returning to the title. Neither action tears down the party transport.
  function gameChannel(transport: Transport): Transport {
    const channel: Transport = {
      get open() { return game === channel && transport.open; },
      onState(handler) { receiveState = handler; },
      onEvent(handler) { receiveEvent = handler; },
      sendState(data) { if (channel.open) transport.sendState(data); },
      sendEvent(data) {
        if (!channel.open) return;
        const packet = new Uint8Array(data.byteLength + 1);
        packet.set(new Uint8Array(data), 1);
        transport.sendEvent(packet.buffer);
      },
      close() {
        if (game !== channel) return;
        receiveState = receiveEvent = game = undefined;
      },
    };
    return channel;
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
    transport.onState(data => receiveState?.(data));
    let command: Receive | undefined;
    transport.onEvent(data => {
      const bytes = new Uint8Array(data);
      if (bytes[0] === 0) return receiveEvent?.(data.slice(1));
      // The host selects a fresh layout in the destination game's domain.
      // Deliver it before Start on the same ordered data channel.
      if (bytes[0] === 1 && bytes.length === 5 && !host) {
        layout = new DataView(data).getUint32(1);
        return;
      }
      command?.(data);
    });
    ready = readyRoom({
      ...transport,
      get open() { return transport.open; },
      onEvent(handler) { command = handler; },
    }, host, self, name => {
      if (!other) {
        clearTimeout(timer);
        if (host) report("lobby_change", { lobby, members: 2, joined: 1, left: 0 });
        else report("lobby_joined", { lobby, kind, members: 2, role: "client", ms: elapsed() });
      }
      other = name;
      screen?.member(name);
    }, (local, remote) => {
      game = gameChannel(transport);
      screen?.play(game, host, layout, lobby, local, remote);
    }, dir => screen?.navigate(dir), () => {
      const packet = new DataView(new ArrayBuffer(5));
      packet.setUint8(0, 1);
      packet.setUint32(1, layout);
      transport.sendEvent(packet.buffer);
    });
    if (playing) ready.start();
  }

  report(kind);
  window.addEventListener("pagehide", stop);
  signal.onOpen(() => screen?.opened());
  signal.setRole(host ? "host" : "client");
  signal.onSignal((from, payload) => {
    if (stopped || busy || !payload || typeof payload !== "object") return;
    const msg = payload as { hello?: string; redirect?: string; accept?: string; lobby?: string; sdp?: RTCSessionDescriptionInit; full?: boolean };
    if (host && msg.hello) {
      if (selected) return signal.send(from, { full: true });
      if (msg.hello !== protocol) return signal.send(from, { full: true, redirect: protocol.split("/")[0] });
      selected = from;
      clearTimeout(timer);
      timer = window.setTimeout(() => fail("timeout"), 25000);
      signal.send(from, { accept: protocol, lobby });
    } else if (from === selected && selected) {
      if (host && msg.sdp?.type === "offer") {
        busy = true;
        void acceptAsHost(signal, from, msg.sdp, lost).then(begin, lost);
      } else if (!host && msg.full) {
        if (typeof msg.redirect === "string" && ["redhunt","downbelow","ascentfromdarkness"].includes(msg.redirect)
          && msg.redirect !== protocol.split("/")[0]) screen?.navigate(1, msg.redirect);
        else fail("full");
      } else if (!host && msg.accept === protocol && msg.lobby && id.test(msg.lobby)) {
        busy = true;
        lobby = msg.lobby;
        void connectAsClient(signal, from, lost).then(begin, lost);
      }
    }
  });
  void signal[host ? "create" : "join"](room, createLobbyId()).then(info => {
    if (stopped) return;
    if (info.role !== (host ? "host" : "client")) return fail("role");
    if (host) {
      clearTimeout(timer);
      advertised = true;
      report("lobby_joined", { lobby, kind, members: 1, role: "host", ms: elapsed() });
      screen?.prepared(invite());
    } else {
      selected = info.hostId;
      signal.send(selected, { hello: protocol });
    }
  }).catch(() => fail("unavailable"));
  return control;
}
