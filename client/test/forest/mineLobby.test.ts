import { describe, it, expect, vi } from "vitest";
import type { Transport } from "@csarkosh/engine/net/transport";
import { invitationOf, inviteLink, readyRoom } from "../../src/downbelow/readyRoom.js";

const base = new URL("https://games.csarko.sh/downbelow/");
const room = "07b64fed-ce97-4cb0-9b3d-4a170e73d1c2";

function transport() {
  let receive: (buf: ArrayBuffer) => void = () => {};
  const wire: Transport = {
    open: true, sendState() {}, sendEvent() {}, close() {}, onState() {},
    onEvent(handler) { receive = handler; },
  };
  return { wire, deliver(b: ArrayBuffer) { receive(b); } };
}

describe("Down Below title lobby", () => {
  it("uses a single room link on both origins and rejects old manual offers", () => {
    for (const origin of [base.origin,"https://fps-csarko--mine-look-jdqhb7t8.web.app"]) {
      const url = new URL(inviteLink(new URL("/downbelow/?mineLayout=123#stale",origin),room));
      expect(url.href).toBe(origin+"/downbelow/#join="+room);
      const value = new URLSearchParams(url.hash.slice(1)).get("join")!;
      expect(invitationOf(value)).toBe(room);
    }
    expect(invitationOf("")).toBeNull();
    expect(invitationOf("rtc3.321."+room+".YWJj")).toBeNull();
    expect(invitationOf("https://other.invalid/#join="+room)).toBeNull();
  });

  it("automatically admits a late arrival to an already playing host once", () => {
    const a = transport(), b = transport(), hostLaunch = vi.fn(), guestLaunch = vi.fn();
    a.wire.sendEvent = b.deliver;
    b.wire.sendEvent = a.deliver;
    const host = readyRoom(a.wire,true,"Hazel",vi.fn(),hostLaunch);
    host.start();
    expect(hostLaunch).not.toHaveBeenCalled();
    readyRoom(b.wire,false,"River",vi.fn(),guestLaunch);
    host.start();
    expect(hostLaunch).toHaveBeenCalledExactlyOnceWith("Hazel","River");
    expect(guestLaunch).toHaveBeenCalledExactlyOnceWith("River","Hazel");
  });

  it("waits for the host, shares both names and starts both peers just once", () => {
    const a = transport(), b = transport();
    a.wire.sendEvent = b.deliver;
    b.wire.sendEvent = a.deliver;
    const hostLaunch = vi.fn(), guestLaunch = vi.fn(), hostSaw = vi.fn(), guestSaw = vi.fn();
    const host = readyRoom(a.wire,true,"Hazel",hostSaw,hostLaunch);
    const guest = readyRoom(b.wire,false," River ",guestSaw,guestLaunch);
    expect(hostSaw).toHaveBeenCalledWith("River");
    expect(guestSaw).toHaveBeenCalledWith("Hazel");
    guest.start();
    b.wire.sendEvent(new TextEncoder().encode("start").buffer);
    expect(hostLaunch).not.toHaveBeenCalled();
    expect(guestLaunch).not.toHaveBeenCalled();
    guest.rename("R".repeat(30));
    host.rename("Pine");
    expect(hostSaw).toHaveBeenLastCalledWith("R".repeat(24));
    expect(guestSaw).toHaveBeenLastCalledWith("Pine");
    host.start();
    host.start();
    expect(hostLaunch).toHaveBeenCalledExactlyOnceWith("Pine","R".repeat(24));
    expect(guestLaunch).toHaveBeenCalledExactlyOnceWith("R".repeat(24),"Pine");
  });
  it.each([true, false])("coordinates one game change (initiated by host: %s)", fromHost => {
    const a = transport(), b = transport();
    a.wire.sendEvent = b.deliver;
    b.wire.sendEvent = a.deliver;
    const play = vi.fn(), hostMoved = vi.fn(), guestMoved = vi.fn();
    const host = readyRoom(a.wire, true, "Hazel", vi.fn(), play, hostMoved);
    const guest = readyRoom(b.wire, false, "River", vi.fn(), play, guestMoved);
    // The guest cannot issue a command on behalf of the host.
    b.wire.sendEvent(new TextEncoder().encode("move:1").buffer);
    expect(hostMoved).not.toHaveBeenCalled();
    (fromHost ? host : guest).move(-1);
    guest.move(1);
    host.start();
    expect(hostMoved).toHaveBeenCalledExactlyOnceWith(-1);
    expect(guestMoved).toHaveBeenCalledExactlyOnceWith(-1);
    expect(play).not.toHaveBeenCalled();
  });
  it("keeps both channels across slides, delayed arrival and a second game", () => {
    const a = transport(), b = transport(), hostMove = vi.fn(), guestMove = vi.fn();
    const hostPlay = vi.fn(), guestPlay = vi.fn(), order: string[] = [];
    a.wire.sendEvent = data => {
      const msg = new TextDecoder().decode(data);
      if (msg === "start") order.push("start");
      b.deliver(data);
    };
    b.wire.sendEvent = a.deliver;
    const host = readyRoom(a.wire, true, "Hazel", vi.fn(), hostPlay, hostMove, () => order.push("layout"));
    const guest = readyRoom(b.wire, false, "River", vi.fn(), guestPlay, guestMove);
    guest.move(1);
    guest.mounted();
    host.mounted();
    host.move(-1);
    host.mounted();
    host.start();
    expect(hostPlay).not.toHaveBeenCalled();
    guest.mounted();
    expect(hostPlay).toHaveBeenCalledExactlyOnceWith("Hazel", "River");
    expect(guestPlay).toHaveBeenCalledExactlyOnceWith("River", "Hazel");
    guest.mounted();
    host.mounted();
    guest.rename("Brook");
    guest.move(1);
    host.mounted();
    guest.mounted();
    host.start();
    expect(hostPlay).toHaveBeenLastCalledWith("Hazel", "Brook");
    expect(guestPlay).toHaveBeenCalledTimes(2);
    expect(order).toEqual(["layout", "start", "layout", "start"]);
    expect(hostMove.mock.calls).toEqual([[1], [-1], [1]]);
    expect(guestMove.mock.calls).toEqual(hostMove.mock.calls);
  });
});
