import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installStandInDom, type StandInDocument } from "@csarkosh/engine/testing/standInDom";
import { lobbyFor } from "../../src/mini/lobby.js";
import { connect, type Peer } from "../../src/mini/party.js";
import { MINE_WORDS as W } from "../../src/game/forest/mineInside/words.js";

// There is one way from a title to another game: the page that lists them all. A party does not follow along.

const key = "07b64fed-ce97-4cb0-9b3d-4a170e73d1c2";
/** What the party handed the network to call. */
const net = vi.hoisted(() => ({}) as {
  signal(from: string, payload: unknown): void;
  receive(data: ArrayBuffer): void;
});
const report = vi.hoisted(() => vi.fn());
vi.mock("../../src/mini/events.js", () => ({ report, membership() {} }));
vi.mock("@csarkosh/engine/net/signaling", () => ({
  createSignalingClient: () => ({
    onOpen() {}, setRole() {}, send() {}, leave() {},
    onSignal(handler: typeof net.signal) { net.signal = handler; },
    join: async () => ({ role: "client", hostId: "host" }),
  }),
}));
vi.mock("@csarkosh/engine/net/peer", () => ({
  acceptAsHost: async () => undefined,
  connectAsClient: async () => ({
    open: true, sendState() {}, sendEvent() {}, close() {}, onState() {},
    onEvent(handler: typeof net.receive) { net.receive = handler; },
  }),
}));
// The party box's rows are the engine's, and nothing here reads them.
vi.mock("@csarkosh/engine/game/roster", () => ({
  createRoster: () => {
    document.body.append(document.createElement("div"));
    return { setView() {}, setPendingProgress() {}, dispose() {} };
  },
}));

class Pair implements Peer {
  readonly host = false;
  readonly lobby = "";
  readonly layout = 0;
  closed = false;
  close() {}
}

/** A title opened from an invitation, with the real lobby and party under it. */
async function invited() {
  vi.useFakeTimers();
  const doc = installStandInDom();
  // What the lobby uses that the stand-in has not: `dataset`, the body's last child, and a roster it can search.
  const create = doc.createElement.bind(doc);
  doc.createElement = tag => Object.assign(create(tag), { dataset: {}, querySelector: () => null });
  Object.defineProperty(doc.body, "lastElementChild", { get: () => doc.body.children.at(-1) });
  Object.assign(doc.window, { setInterval, setTimeout });
  const replace = vi.fn(), play = vi.fn();
  vi.stubGlobal("location", { protocol: "https:", host: "games.test", pathname: "/redhunt/", search: "", replace });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const root = doc.createElement("main"), start = doc.createElement("button");
  root.append(start);
  doc.body.append(root);
  lobbyFor<Pair>({ key: "redhunt.playerName", prefix: "Walker" }, async () => ({
    connect: (invitation, self, ui, layout) => connect(Pair, "redhunt/1", undefined, invitation, self, ui, layout),
  }))({ root: root as unknown as HTMLElement, start: start as unknown as HTMLButtonElement, invitation: key, play });
  await vi.advanceTimersByTimeAsync(0);
  return {
    replace, play, start,
    newGame: () => (start as unknown as { onclick(): void }).onclick(),
    error: () => doc.body.descendants().find(el => el.className === "db-error")!.textContent,
    retry: () => doc.body.descendants().find(el => el.tagName === "BUTTON" && el.textContent === "Retry"),
    leave: () => (doc.body.descendants().find(el => el.tagName === "BUTTON" && el.textContent === W.leaveParty) as unknown as { onclick(): void }).onclick(),
  };
}

describe("a party when a player goes to another game", () => {
  afterEach(() => {
    // The page's party is left behind, as a page that is unloaded leaves it.
    (window as unknown as StandInDocument["window"]).fire({ type: "pagehide" } as never);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("follows an invitation to another episode to that episode's own address", async () => {
    const title = await invited();
    net.signal("host", { full: true, redirect: "downbelow" });
    expect(title.replace).toHaveBeenCalledExactlyOnceWith("/downbelow/#join=" + key);
    // On the way there, a connection that closes says nothing.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(title.error()).toBe("");
    expect(title.retry()).toBeUndefined();
    // Nor does New Game start a game, even after Leave party has ended the guest's wait.
    title.leave();
    title.newGame();
    expect(title.play).not.toHaveBeenCalled();
  });

  it("says the party has ended, with Retry, when a partner on an older version moves both on", async () => {
    const title = await invited();
    net.signal("host", { accept: "redhunt/1/persistent-1", lobby: key });
    await vi.advanceTimersByTimeAsync(0);
    const hear = (text: string) => net.receive(new TextEncoder().encode(text).buffer);
    hear("name:Hazel");
    expect(title.start.hidden).toBe(true);
    hear("move:1");
    expect(title.error()).toBe(W.failedJoin);
    expect(title.retry()).toBeDefined();
    expect(title.start.hidden).toBe(false);
    expect(title.replace).not.toHaveBeenCalled();
    expect(title.play).not.toHaveBeenCalled();
    // Not counted as a network failure.
    expect(report).toHaveBeenCalledWith("lobby_error", expect.objectContaining({ code: "partner_left" }));
  });
});

describe("the arrows between the episodes", () => {
  const client = new URL("../../", import.meta.url);
  const sources = (dir: string): string[] => readdirSync(new URL(dir, client), { withFileTypes: true })
    .flatMap(entry => entry.isDirectory() ? sources(dir + entry.name + "/") : [dir + entry.name]);

  it("are named nowhere in the game's sources", () => {
    const files = [...sources("src/"), ...readdirSync(client).filter(name => name.endsWith(".ts"))];
    expect(files).toContain("vite.config.ts");
    const naming = files.filter(file => /carousel|titleSlide|renderBlocking|episode-switch|data-ashford-game/
      .test(readFileSync(new URL(file, client), "utf8")));
    expect(naming).toEqual([]);
  });
});
