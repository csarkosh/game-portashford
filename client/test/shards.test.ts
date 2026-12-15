import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { TestSpecification, Vitest } from "vitest/node";
import { FILE_SECONDS, ShardSequencer, dealShards, weightOf } from "./setup/shards.js";

const listed = Object.keys(FILE_SECONDS);
const paths = [...listed, ...Array.from({ length: 230 }, (_, i) => `test/other/file${i}.test.ts`)];
const seconds = (shard: readonly string[]) => shard.reduce((sum, path) => sum + weightOf(path), 0);

describe("the cloud's shards", () => {
  it("runs every file in exactly one shard, listed or not", () => {
    for (const count of [1, 2, 3, 4, 7, 8]) {
      const shards = dealShards(paths, count);
      expect(shards).toHaveLength(count);
      expect(shards.flat().sort()).toEqual([...paths].sort());
    }
  });

  it("omits only verified paths and runs every other file once across eight runners", async () => {
    const root = resolve("client");
    const files = paths.map((path) => ({ moduleId: resolve(root, path) } as TestSpecification));
    const reused = [paths[0], paths[1], "test/absent.test.ts"];
    try {
      for (const verified of [reused, []]) {
        vi.stubEnv("PORT_REUSED_TESTS", JSON.stringify(verified));
        const run: string[] = [];
        for (let index = 1; index <= 8; index++) {
          const context = { config: { root, shard: { index, count: 8 } } } as Vitest;
          const sequencer = new ShardSequencer(context);
          const batch = await sequencer.shard(files);
          expect(batch.length).toBeGreaterThan(0);
          run.push(...batch.map((spec) => spec.moduleId));
        }
        const expected = paths.filter((path) => !verified.includes(path)).map((path) => resolve(root, path));
        expect(run.sort()).toEqual(expected.sort());
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("deals the same shards whatever order the files are found in", () => {
    expect(dealShards([...paths].reverse(), 3)).toEqual(dealShards(paths, 3));
  });

  it("puts the three heaviest files in different shards and starts each shard on its heaviest", () => {
    const shards = dealShards(paths, 3);
    const heaviest = [...listed].sort((a, b) => weightOf(b) - weightOf(a)).slice(0, 3);
    expect(shards.map((shard) => shard[0]).sort()).toEqual(heaviest.sort());
  });

  it("leaves the shards within a twentieth of each other", () => {
    const totals = dealShards(paths, 3).map(seconds);
    expect(Math.max(...totals) / Math.min(...totals)).toBeLessThan(1.05);
  });
});
