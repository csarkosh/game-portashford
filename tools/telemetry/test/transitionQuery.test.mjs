import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (relative) => readFileSync(fileURLToPath(new URL(`../../../${relative}`, import.meta.url)), 'utf8');

describe('tools/telemetry/queries/transition.sql', () => {
  const sql = read('tools/telemetry/queries/transition.sql');
  const rows = read('client/src/game/opening/openingRows.ts');

  it("reads every stage the page's drive_in row sends, and its black", () => {
    const list = /export const DRIVE_STAGES = \[([^\]]*)\]/.exec(rows);
    expect(list).not.toBeNull();
    const stages = [...list[1].matchAll(/"([A-Za-z]+)"/g)].map((m) => m[1]);
    expect(stages.length).toBeGreaterThan(10);
    for (const field of ['black', 'bound', 'kept', ...stages]) expect(sql, field).toContain(`json_payload.${field})`);
  });

  it("reads only Port Ashford's rows, by the page's path, over a range the admin routes can set", () => {
    expect(sql).toContain("STARTS_WITH(IFNULL(JSON_VALUE(json_payload.path), ''), '/portashford')");
    expect(sql).toMatch(/INTERVAL 30 DAY\), 'America\/New_York'\) -- range/);
    for (const name of ['title_card', 'drive_in', 'drive_failed', 'visibility']) expect(sql).toContain(`'${name}'`);
  });

  it("leaves out what is not real play, as every query over Day Hike's table does", () => {
    for (const rule of ["!= 'verify'", "tester), '') != 'true'", "NOT LIKE '%SwiftShader%'", "NOT LIKE '%HeadlessChrome%'", "wd), '') != 'true'", "= 'cmd'"]) {
      expect(sql).toContain(rule);
    }
  });
});
