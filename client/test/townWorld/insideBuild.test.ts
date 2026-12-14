/**
 * The room's geometry made off the page's thread (`insideBuild.ts`): what is posted to the worker must clone whole, and the arrays made from the clone must be the arrays made directly.
 */
import "../../src/terrain.js";

const mocks = vi.hoisted(() => ({ made: [] as { name: string; positions: Float32Array; normals: ArrayLike<number>; uvs: Float32Array; colors: ArrayLike<number>; indices: ArrayLike<number>; pluginVertexData: Float32Array | null; material: unknown }[] }));

vi.mock("@babylonjs/lite", async (original) => ({
  ...(await original<object>()),
  addToScene: vi.fn(),
  removeFromScene: vi.fn(),
  disposeMeshGpu: vi.fn(),
  setMeshVisible: vi.fn(),
  createMeshFromData: vi.fn((_e: unknown, name: string, positions: Float32Array, normals: ArrayLike<number>, indices: ArrayLike<number>, uvs: Float32Array, _a: unknown, _b: unknown, colors: ArrayLike<number>) => {
    const mesh = { name, positions, normals, uvs, colors, indices, pluginVertexData: null, material: null, renderOrder: 0 };
    mocks.made.push(mesh);
    return mesh;
  }),
}));
import { beforeEach, describe, expect, it, vi } from "vitest";
import { insideArrays, insideGeometry, insideWork } from "../../src/game/town/insideGeometry.js";
import type { MeshArrays } from "../../src/game/town/meshBuilder.js";
import { buildKey, serveBuild, serveMessage, transferOf, type BuildReply } from "../../src/game/town/insideBuild.js";
import { createInsideParts, BUILD_AFTER, PREBUILD_KEEP, PREBUILD_WAIT_MS, type BuildWorker, type InsideHost } from "../../src/game/town/insideParts.js";
import type { BuildMessage, BuildRequest } from "../../src/game/town/insideBuild.js";
import { roomDebug } from "../../src/game/town/roomDebug.js";
import { roomDrawn } from "../../src/game/insideReady.js";
import { DOOR_TICKS, GOING_IN, INSIDE, OUTSIDE, arriveOut, insideRooms, type Inside } from "../../src/sim/inside/rooms.js";
import { groundOf } from "./roomMeshes.js";
import { planeGround } from "../../src/game/town/villageBuildings.js";
import { roomOf } from "../../src/sim/inside/rooms.js";
import { shops } from "../inside/villageRoomsHelp.js";

function fnv(h: number, a: ArrayBufferView): number {
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ (b[i] as number), 16777619) >>> 0;
  return h;
}

/** The counts and the digest of one set of arrays, with its panes and its outside. */
export function digest(a: (MeshArrays & { through?: MeshArrays | null; outside?: MeshArrays | null }) | null | undefined): string {
  if (a === null || a === undefined) return "none";
  const one = (m: MeshArrays | null | undefined): string => {
    if (m === null || m === undefined) return "none";
    let h = 2166136261;
    for (const arr of [m.positions, m.normals, m.colors, m.uvs, m.surface, m.indices]) h = fnv(h, arr);
    return `${m.positions.length / 3}v ${m.indices.length / 3}t ${h.toString(16)}`;
  };
  return `${one(a)} | through ${one(a.through)} | outside ${one(a.outside)}`;
}

describe("a room's work is plain data", () => {
  it("clones whole, and the arrays made from the clone are the arrays made directly (every room of two seeds)", () => {
    for (const seed of [1175766972, 6]) {
      const g = groundOf(seed);
      for (const room of insideRooms(seed)) {
        const work = insideWork(g, room, "full", true);
        const clone = structuredClone(work);
        expect(clone, `${seed}:${room.id}`).toEqual(work);
        expect(digest(insideArrays(clone)), `${seed}:${room.id}:${room.name}`).toBe(digest(insideGeometry(g, room, "full", undefined, true)));
      }
    }
  });
});

describe("a village room's work is plain data too", () => {
  it("clones whole and gives the same arrays as made directly (the first shops of seed 20261121's villages)", () => {
    const seed = 20261121;
    let tried = 0;
    for (const shop of shops([seed])) {
      if (tried >= 3) break;
      const room = roomOf(seed, shop.place);
      if (room === undefined) continue;
      const g = planeGround(seed, shop.v);
      const work = insideWork(g, room, "full", true);
      const clone = structuredClone(work);
      expect(clone, shop.label).toEqual(work);
      expect(digest(insideArrays(clone)), shop.label).toBe(digest(insideGeometry(g, room, "full", undefined, true)));
      tried++;
    }
    expect(tried).toBeGreaterThan(0);
  }, 120000);
});

describe("serveBuild", () => {
  it("posts the arrays of the work with every typed array in the transfer list, and the same arrays as made directly", () => {
    const g = groundOf(6);
    const room = insideRooms(6)[1]!;
    const work = insideWork(g, room, "full", true);
    const posted: { reply: BuildReply; transfer: Transferable[] }[] = [];
    let t = 0;
    serveBuild({ op: "build", key: "k", work: structuredClone(work) }, (reply, transfer) => posted.push({ reply, transfer }), () => (t += 5));
    expect(posted).toHaveLength(1);
    const { reply, transfer } = posted[0]!;
    if (reply.op !== "built") throw new Error("not built");
    expect(reply.ms).toBe(5);
    expect(digest(reply.arrays)).toBe(digest(insideGeometry(g, room, "full", undefined, true)));
    expect(transfer).toEqual(transferOf(reply.arrays));
    expect(transfer.length).toBeGreaterThanOrEqual(6);
    expect(buildKey(6, room.id, "full", true)).not.toBe(buildKey(6, room.id, "full", false));
  });

  it("makes a grocery's nav in the same go when the room is posted, and hands its buffers over", () => {
    for (const seed of [1175766972, 6]) {
      const room = insideRooms(seed).find((r) => r.name === "grocery");
      if (room === undefined) continue;
      const g = groundOf(seed);
      const work = insideWork(g, room, "full", true);
      const posted: { reply: BuildReply; transfer: Transferable[] }[] = [];
      serveBuild(structuredClone({ op: "build" as const, key: "k", work, nav: room }), (reply, transfer) => posted.push({ reply, transfer }));
      const { reply, transfer } = posted[0]!;
      if (reply.op !== "built") throw new Error("not built");
      expect(reply.nav).not.toBeNull();
      const nav = reply.nav!;
      expect(transfer).toContain(nav.ok.buffer);
      expect(nav.routes.length).toBeGreaterThan(10);
      // A room asked for with no nav has none made.
      const plain: { reply: BuildReply; transfer: Transferable[] }[] = [];
      serveBuild({ op: "build", key: "k", work: structuredClone(work) }, (r, t) => plain.push({ reply: r, transfer: t }));
      expect((plain[0]!.reply as { nav?: unknown }).nav).toBeNull();
      return;
    }
    throw new Error("no grocery in the two seeds");
  });

  it("answers a hello with ready and nothing else", () => {
    const posted: BuildReply[] = [];
    serveMessage({ op: "hello" }, (r) => posted.push(r));
    expect(posted).toEqual([{ op: "ready" }]);
  });

  it("posts a failed reply, with the reason, when the work throws", () => {
    const posted: BuildReply[] = [];
    serveBuild({ op: "build", key: "k", work: { kind: "legacy", roomIn: null as never } }, (r) => posted.push(r), () => 0);
    expect(posted).toHaveLength(1);
    expect(posted[0]!.op).toBe("failed");
  });
});


// The rooms of seed 6: 1 bar, 2 cafe, 3 lodging.
const SEED = 6;
const BUILD_TICK = DOOR_TICKS - BUILD_AFTER;
const at = (phase: Inside["phase"], place: number, ticks = 0): Inside => ({ place, phase, ticks, spot: 0 });
const mainOf = (id: number) => mocks.made.filter((m) => m.name === `inside_${id}`);

/** A worker that does what the test tells it: it holds what is posted and serves it, or says what it is told, when asked. */
function fakeWorker() {
  const w = {
    posts: [] as BuildRequest[],
    hellos: 0,
    served: 0,
    onmessage: null as BuildWorker["onmessage"],
    onerror: null as BuildWorker["onerror"],
    post(m: BuildMessage) {
      if (m.op === "hello") w.hellos++;
      else w.posts.push(m);
    },
    /** The worker's script has loaded and answers its hello. */
    ready() {
      w.onmessage?.({ op: "ready" });
    },
    /** Serves the oldest post not yet served, as the real worker would (the request cloned, the reply as posted). */
    serve() {
      const m = w.posts[w.served++] as BuildRequest;
      serveBuild(structuredClone(m), (reply) => w.onmessage?.(reply));
    },
  };
  return w;
}

let now = 0;
function parts(worker: ReturnType<typeof fakeWorker> | null) {
  const host: InsideHost = {
    engine: {} as never, scene: {} as never, material: { name: "town" } as never, order: 1, textured: true, through: null, ground: groundOf(SEED), detail: "full",
    uploads: { count: vi.fn(), made: vi.fn(), dropped: vi.fn() } as never, interior: null,
    clock: () => now,
    ...(worker === null ? {} : { worker: () => worker as unknown as BuildWorker }),
  };
  return createInsideParts(host);
}

/** A digest of what a mesh was made of: the arrays it was given and its surface as packed. */
function meshDigest(m: (typeof mocks.made)[number]): string {
  let h = 2166136261;
  for (const a of [m.positions, m.normals, m.uvs, m.colors, m.indices, m.pluginVertexData]) h = fnv(h, a as unknown as ArrayBufferView);
  return `${m.positions.length / 3}v ${h.toString(16)}`;
}

/** The room built as it is without a worker, for comparison. */
function syncDigest(id: number): string {
  mocks.made.length = 0;
  const p = parts(null);
  p.frame(at(GOING_IN, id, BUILD_TICK));
  expect(p.built()).toBe(id);
  const d = meshDigest(mainOf(id)[0]!);
  p.dispose();
  mocks.made.length = 0;
  return d;
}

beforeEach(() => {
  mocks.made.length = 0;
  now = 0;
});

describe("a room made ahead by the worker", () => {
  /** A point `metres` from the room's street door, along the street. */
  const near = (id: number, metres: number): { x: number; z: number } => {
    const r = insideRooms(SEED).find((q) => q.id === id)!;
    const out = arriveOut(r);
    return { x: out.x + r.nx * -metres, z: out.z + r.nz * -metres };
  };

  it("is asked for once when the player is within 8 m of its door, and not at all from 30 m", () => {
    const w = fakeWorker();
    const p = parts(w);
    const far = near(2, 30);
    for (let i = 0; i < 40; i++) p.frame(at(OUTSIDE, 0), false, far.x, far.z);
    expect(w.posts).toHaveLength(0);
    const close = near(2, 5);
    for (let i = 0; i < 40; i++) p.frame(at(OUTSIDE, 0), false, close.x, close.z);
    expect(w.posts).toHaveLength(1);
    expect(w.posts[0]!.key.split(":")[1]).toBe("2");
    // Made: not asked for again, and the click finds it ready.
    w.serve();
    for (let i = 0; i < 40; i++) p.frame(at(OUTSIDE, 0), false, close.x, close.z);
    expect(w.posts).toHaveLength(1);
    p.frame(at(GOING_IN, 2, DOOR_TICKS));
    p.frame(at(GOING_IN, 2, BUILD_TICK));
    expect(p.built()).toBe(2);
    expect(roomDebug().last()).toMatchObject({ source: "worker", waitMs: 0 });
    expect(w.posts).toHaveLength(1);
  });

  it("is warmed on the first frame (one hello, no room asked for), and the read-out says whether it had answered before a build", () => {
    const w = fakeWorker();
    const p = parts(w);
    p.frame(at(OUTSIDE, 0));
    p.frame(at(OUTSIDE, 0));
    expect(w.hellos).toBe(1);
    expect(w.posts).toHaveLength(0);
    p.frame(at(GOING_IN, 2, DOOR_TICKS));
    w.serve();
    p.frame(at(GOING_IN, 2, BUILD_TICK));
    expect(roomDebug().last()).toMatchObject({ id: 2, source: "worker", ready: false });
    w.ready();
    p.frame(at(OUTSIDE, 0));
    p.frame(at(GOING_IN, 2, DOOR_TICKS));
    p.frame(at(GOING_IN, 2, BUILD_TICK));
    expect(roomDebug().last()).toMatchObject({ id: 2, source: "worker", ready: true });
  });

  it("waits for the worker for 1500 ms, not less", () => {
    expect(PREBUILD_WAIT_MS).toBe(1500);
  });

  it("goes next when the click is on a room while a speculative one is in flight: asked as soon as that reply comes, and built from the worker with no build on the page", () => {
    const w = fakeWorker();
    const p = parts(w);
    const a = near(2, 5);
    for (let i = 0; i < 20; i++) p.frame(at(OUTSIDE, 0), false, a.x, a.z);
    expect(w.posts).toHaveLength(1);
    // The click is on the bar while the cafe's is being made.
    p.frame(at(GOING_IN, 1, DOOR_TICKS));
    p.frame(at(GOING_IN, 1, BUILD_TICK));
    expect(w.posts).toHaveLength(1);
    expect(p.built()).toBe(0);
    now += 400;
    p.frame(at(GOING_IN, 1, BUILD_TICK - 1));
    expect(p.built()).toBe(0);
    w.serve();
    // At once, with no frame between: the bar's is posted.
    expect(w.posts.map((m) => m.key.split(":")[1])).toEqual(["2", "1"]);
    p.frame(at(GOING_IN, 1, BUILD_TICK - 2));
    expect(p.built()).toBe(0);
    w.serve();
    p.frame(at(GOING_IN, 1, BUILD_TICK - 3));
    expect(p.built()).toBe(1);
    expect(roomDebug().last()).toMatchObject({ id: 1, source: "worker", waitMs: 400 });
    // The cafe's finished into the cache: entering it takes no post.
    p.frame(at(OUTSIDE, 0));
    p.frame(at(GOING_IN, 2, DOOR_TICKS));
    p.frame(at(GOING_IN, 2, BUILD_TICK));
    expect(p.built()).toBe(2);
    expect(w.posts).toHaveLength(2);
  });

  it("makes one at a time: a nearer room waits for the one in flight, and is asked for after its reply", () => {
    const w = fakeWorker();
    const p = parts(w);
    const a = near(2, 5);
    for (let i = 0; i < 20; i++) p.frame(at(OUTSIDE, 0), false, a.x, a.z);
    const b = near(1, 5);
    for (let i = 0; i < 20; i++) p.frame(at(OUTSIDE, 0), false, b.x, b.z);
    expect(w.posts).toHaveLength(1);
    w.serve();
    for (let i = 0; i < 20; i++) p.frame(at(OUTSIDE, 0), false, b.x, b.z);
    expect(w.posts.map((m) => m.key.split(":")[1])).toEqual(["2", "1"]);
  });

  it("is built from the worker's arrays when they are there, with the same mesh as the page makes itself", () => {
    const want = syncDigest(2);
    const w = fakeWorker();
    const p = parts(w);
    p.frame(at(GOING_IN, 2, DOOR_TICKS));
    expect(w.posts).toHaveLength(1);
    w.serve();
    p.frame(at(GOING_IN, 2, BUILD_TICK));
    expect(p.built()).toBe(2);
    expect(meshDigest(mainOf(2)[0]!)).toBe(want);
    expect(roomDebug().last()).toMatchObject({ id: 2, source: "worker", waitMs: 0 });
    expect(roomDebug().last()!.workerMs).toBeGreaterThanOrEqual(0);
    expect(roomDebug().last()!.workerMs).toBeLessThan(5000);
  });

  it("puts the build off while the worker is making it, with the room not drawn, and builds on the frame after the reply", () => {
    const w = fakeWorker();
    const p = parts(w);
    p.frame(at(GOING_IN, 2, DOOR_TICKS));
    p.frame(at(GOING_IN, 2, BUILD_TICK));
    expect(p.built()).toBe(0);
    expect(mocks.made).toHaveLength(0);
    // A player put straight into the room is kept in the dark while it is made.
    now += 100;
    p.frame(at(INSIDE, 2));
    expect(p.built()).toBe(0);
    expect(roomDrawn()).toBe(false);
    w.serve();
    now += 20;
    p.frame(at(INSIDE, 2));
    expect(p.built()).toBe(2);
    expect(roomDrawn()).toBe(true);
    expect(roomDebug().last()).toMatchObject({ source: "worker", waitMs: 120 });
  });

  it("is built by the page once 250 ms have passed with no reply", () => {
    const w = fakeWorker();
    const p = parts(w);
    p.frame(at(GOING_IN, 2, DOOR_TICKS));
    p.frame(at(GOING_IN, 2, BUILD_TICK));
    now += PREBUILD_WAIT_MS - 1;
    p.frame(at(GOING_IN, 2, BUILD_TICK - 1));
    expect(p.built()).toBe(0);
    now += 1;
    p.frame(at(GOING_IN, 2, BUILD_TICK - 2));
    expect(p.built()).toBe(2);
    expect(roomDebug().last()).toMatchObject({ source: "sync", workerMs: 0, waitMs: PREBUILD_WAIT_MS });
    expect(w.posts).toHaveLength(1);
  });

  it("is built by the page on the frame after a failed reply", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const w = fakeWorker();
    const p = parts(w);
    p.frame(at(GOING_IN, 2, DOOR_TICKS));
    p.frame(at(GOING_IN, 2, BUILD_TICK));
    expect(p.built()).toBe(0);
    w.onmessage?.({ op: "failed", key: w.posts[0]!.key, why: "no" });
    p.frame(at(GOING_IN, 2, BUILD_TICK - 1));
    expect(p.built()).toBe(2);
    expect(roomDebug().last()).toMatchObject({ source: "sync" });
    // And it is not asked again for that room.
    p.frame(at(OUTSIDE, 0));
    p.frame(at(GOING_IN, 2, DOOR_TICKS));
    expect(w.posts).toHaveLength(1);
    warn.mockRestore();
  });

  it("drops a reply for a key nobody asked for", () => {
    const w = fakeWorker();
    const p = parts(w);
    p.frame(at(GOING_IN, 2, DOOR_TICKS));
    w.serve();
    const reply = { op: "failed" as const, key: "nobody", why: "x" };
    w.onmessage?.(reply);
    p.frame(at(GOING_IN, 2, BUILD_TICK));
    expect(roomDebug().last()).toMatchObject({ id: 2, source: "worker" });
  });

  it("is kept when the player leaves, so that walking back in is instant and gives the same mesh (the cache is pristine after the layers were laid)", () => {
    const w = fakeWorker();
    const p = parts(w);
    p.frame(at(GOING_IN, 2, DOOR_TICKS));
    w.serve();
    p.frame(at(GOING_IN, 2, BUILD_TICK));
    p.frame(at(INSIDE, 2));
    p.frame(at(OUTSIDE, 0));
    expect(p.built()).toBe(0);
    p.frame(at(GOING_IN, 2, DOOR_TICKS));
    p.frame(at(GOING_IN, 2, BUILD_TICK));
    expect(p.built()).toBe(2);
    expect(w.posts).toHaveLength(1);
    const made = mainOf(2);
    expect(made).toHaveLength(2);
    expect(meshDigest(made[1]!)).toBe(meshDigest(made[0]!));
    expect(roomDebug().last()).toMatchObject({ source: "worker", waitMs: 0 });
  });

  it("keeps the last two rooms and lets the oldest go", () => {
    expect(PREBUILD_KEEP).toBe(2);
    const w = fakeWorker();
    const p = parts(w);
    const enter = (id: number): void => {
      p.frame(at(OUTSIDE, 0));
      p.frame(at(GOING_IN, id, DOOR_TICKS));
      if (w.served < w.posts.length) w.serve();
      p.frame(at(GOING_IN, id, BUILD_TICK));
      expect(p.built()).toBe(id);
    };
    enter(1);
    enter(2);
    enter(3);
    expect(w.posts.map((m) => m.key.split(":")[1])).toEqual(["1", "2", "3"]);
    enter(2);
    expect(w.posts).toHaveLength(3);
    enter(1);
    expect(w.posts).toHaveLength(4);
    expect(roomDebug().last()).toMatchObject({ id: 1, source: "worker" });
  });

  it("is not tried where there is no worker: the page builds as it always did, and posts nothing", () => {
    expect(typeof Worker).toBe("undefined");
    const p = parts(null);
    p.frame(at(GOING_IN, 2, DOOR_TICKS));
    p.frame(at(GOING_IN, 2, BUILD_TICK));
    expect(p.built()).toBe(2);
    expect(roomDebug().last()).toMatchObject({ source: "sync", waitMs: 0, workerMs: 0 });
  });

  it("is built by the page when the worker cannot be made", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const host: InsideHost = {
      engine: {} as never, scene: {} as never, material: {} as never, order: 1, textured: true, through: null, ground: groundOf(SEED), detail: "full",
      uploads: { count: vi.fn(), made: vi.fn(), dropped: vi.fn() } as never, interior: null, clock: () => now,
      worker: () => {
        throw new Error("no workers here");
      },
    };
    const p = createInsideParts(host);
    p.frame(at(GOING_IN, 2, DOOR_TICKS));
    p.frame(at(GOING_IN, 2, BUILD_TICK));
    expect(p.built()).toBe(2);
    expect(roomDebug().last()).toMatchObject({ source: "sync" });
    warn.mockRestore();
  });
});
