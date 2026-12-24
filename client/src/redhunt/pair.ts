import type { Transport } from "@csarkosh/engine/net/transport";
import type { Peer } from "../mini/party.js";

/** A stub: one player only for now. It holds the wire and shares nothing yet. */
export class RedPair implements Peer {
  names?: { self: string; other: string };
  closed = false;
  constructor(readonly wire: Transport, readonly host: boolean, readonly layout: number, readonly lobby: string) {}
  close() {
    this.closed = true;
    this.wire.close();
  }
}
