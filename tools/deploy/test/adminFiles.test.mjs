import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

describe('the admin page', () => {
  it('is titled for the game and nothing of another game', () => {
    const page = read('client/admin/index.html');
    expect(page).toContain('<title>Port Ashford · Admin</title>');
    expect(page).not.toMatch(/Day Hike/);
  });

  it('is built under its own path on the admin host', () => {
    expect(read('client/vite.admin.config.ts')).toContain('"/game-portashford/"');
  });

  it('is uploaded to its own folder of the downloads bucket, and never to the one Day Hike owns', () => {
    const deploy = read('tools/deploy/admin.mjs');
    expect(deploy).toContain("const ADMIN_PREFIX = 'admin/portashford'");
    expect(deploy).not.toMatch(/ADMIN_PREFIX = 'admin\/latest'/);
  });

  it('has its scripts in the root package', () => {
    const scripts = JSON.parse(read('package.json')).scripts;
    expect(scripts['build:admin']).toContain('vite.admin.config.ts');
    expect(scripts['deploy:admin']).toBe('node tools/deploy/admin.mjs');
  });

  it('reads its routes under the game\'s name on the telemetry service', () => {
    expect(read('client/src/admin/source.ts')).toContain('/portashford');
  });
});
