import { describe, expect, it } from 'vitest';
import { greenParent, selectTests } from '../selection.mjs';

const entry = 'client/test/ui.test.ts';
const model = 'client/src/menu.ts';
const setup = 'client/test/setup/identity.ts';
const independent = 'client/test/terrain.test.ts';
const reader = 'client/test/source.test.ts';

function choose(changes, extra = {}) {
  const source = {
    [setup]: 'import "../../src/identity.js"',
    'client/src/identity.ts': 'export const name = "game"',
    [entry]: 'import "../src/view.js"',
    'client/src/view.ts': 'export * from "./menu.js"',
    [model]: 'import "./view.js"',
    [independent]: 'import { it } from "vitest"',
    [reader]: 'import { readFileSync } from "node:fs"',
    ...extra,
  };
  return selectTests(new Set(Object.keys(source)), changes, path => source[path])?.selected ?? null;
}

describe('reuse of passing client tests', () => {
  it('requires a completed success for this workflow, repository and parent', () => {
    const run = { head_sha: 'abc', head_repository: { full_name: 'repo' }, status: 'completed',
      path: '.github/workflows/test.yml', event: 'workflow_dispatch', conclusion: 'success' };
    expect(greenParent([run], 'repo', 'abc')).toBe(run);
    for (const field of Object.keys(run)) {
      expect(greenParent([{ ...run, [field]: null }], 'repo', 'abc'), field).toBeUndefined();
    }
    expect(greenParent([run], 'repo', 'different')).toBeUndefined();
    expect(greenParent([run], 'fork', 'abc')).toBeUndefined();
  });

  it('traces cycles and re-exports and reruns the tests that inspect sources', () => {
    expect(choose([['M', model]])).toEqual([reader, entry]);
    expect(choose([['M', independent]])).toEqual([reader, independent]);
  });

  it('includes new tests, dynamic literal imports and extensionless paths', () => {
    const added = 'client/test/new.test.ts';
    expect(choose([['A', added]], { [added]: '' })).toEqual([added, reader]);
    for (const code of ['import("../src/menu.js")', 'import "../src/menu"', 'import type { X } from "../src/menu.js"']) {
      expect(choose([['M', model]], { [entry]: code })).toEqual([reader, entry]);
    }
  });

  it('reruns the users of an untraceable input, including indirect reads', () => {
    for (const code of ['import(name)', 'import "./missing.js"', 'import.meta.glob("./*.ts")',
      'require("fs")', 'import {readFileSync} from "node:fs"', 'import * as fs from "node:fs"', 'import {x} from "other"']) {
      expect(choose([['M', 'README.md']], { [model]: code }), code).toEqual([reader, entry]);
    }
  });

  it('allows a statistics writer but still follows its imports', () => {
    const write = 'import {appendFileSync} from "node:fs"; import "./menu.js";';
    expect(choose([['M', 'README.md']], { 'client/src/view.ts': write })).toEqual([reader]);
    expect(choose([['M', model]], { 'client/src/view.ts': write })).toEqual([reader, entry]);
  });

  it('runs everything on a deletion, a setup dependency, config or a non-code change', () => {
    expect(choose([['D', model]])).toBeNull();
    for (const path of [setup, 'client/src/identity.ts', 'client/src/foo.d.ts', 'client/assets/car.glb',
      'client/test/setup/shards.ts', 'client/vite.config.ts', 'package-lock.json', '.github/workflows/test.yml']) {
      expect(choose([['M', path]], { [path]: '' }), path).toBeNull();
    }
  });
});
