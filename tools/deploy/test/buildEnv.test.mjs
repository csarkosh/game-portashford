import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildArgs, clientBuildArgs, baseOf, buildTagOf, productionEnv, signalingWsUrl, sitePathOf, telemetryPostUrl } from '../lib/buildEnv.mjs';

const SITE = 'https://games.csarko.sh/portashford';

describe('the base and the path', () => {
  it("are the site URL's path, with and without the trailing slash", () => {
    expect(baseOf(SITE)).toBe('/portashford/');
    expect(baseOf(`${SITE}/`)).toBe('/portashford/');
    expect(sitePathOf(SITE)).toBe('/portashford');
    expect(sitePathOf(`${SITE}/`)).toBe('/portashford');
  });
});

describe('buildTagOf', () => {
  it('is the sha, and the sha with -dirty where the tree was', () => {
    expect(buildTagOf('abc1234', false)).toBe('abc1234');
    expect(buildTagOf('abc1234', true)).toBe('abc1234-dirty');
  });
});

describe('signalingWsUrl', () => {
  it('turns the service address into the WebSocket address the server binds', () => {
    expect(signalingWsUrl('https://signal.example.invalid')).toBe('wss://signal.example.invalid/ws');
    expect(signalingWsUrl('https://signal.example.invalid/')).toBe('wss://signal.example.invalid/ws');
  });
});

describe('telemetryPostUrl', () => {
  it("is the service's address with the route it takes batches on", () => {
    expect(telemetryPostUrl('https://telemetry.example.invalid')).toBe('https://telemetry.example.invalid/t');
    expect(telemetryPostUrl('https://telemetry.example.invalid/')).toBe('https://telemetry.example.invalid/t');
  });
});

describe('productionEnv', () => {
  it('builds under the game\'s path, names the site and the commit, and passes NO signaling or telemetry address while there is none', () => {
    const env = productionEnv({ site_url: SITE }, 'abc1234');
    expect(env).toEqual({ PORTASHTON_BASE: '/portashford/', VITE_WEB_BASE: SITE, VITE_BUILD_SHA: 'abc1234' });
    expect('VITE_SIGNALING_URL' in env).toBe(false);
    expect('VITE_TELEMETRY_URL' in env).toBe(false);
    expect(productionEnv({ site_url: SITE, telemetry_url: '' }, 'abc1234').VITE_TELEMETRY_URL).toBeUndefined();
    expect(productionEnv({ site_url: SITE, signaling_url: '' }, 'abc1234').VITE_SIGNALING_URL).toBeUndefined();
  });

  it('passes the signaling address as a WebSocket address once production.json has one', () => {
    const env = productionEnv({ site_url: SITE, signaling_url: 'https://signal.example.invalid' }, 'abc1234-dirty');
    expect(env).toEqual({
      PORTASHTON_BASE: '/portashford/',
      VITE_WEB_BASE: SITE,
      VITE_BUILD_SHA: 'abc1234-dirty',
      VITE_SIGNALING_URL: 'wss://signal.example.invalid/ws',
    });
  });
});

describe('the telemetry address', () => {
  it("is passed with its route where production.json has one, beside whatever else the build is given", () => {
    const env = productionEnv({ site_url: SITE, telemetry_url: 'https://telemetry.example.invalid' }, 'abc1234');
    expect(env).toEqual({
      PORTASHTON_BASE: '/portashford/',
      VITE_WEB_BASE: SITE,
      VITE_BUILD_SHA: 'abc1234',
      VITE_TELEMETRY_URL: 'https://telemetry.example.invalid/t',
    });
  });

  it('is the committed file\'s service, so a production build sends its rows', () => {
    const file = JSON.parse(readFileSync(new URL('../production.json', import.meta.url), 'utf8'));
    expect(productionEnv(file, 'abc1234').VITE_TELEMETRY_URL).toBe(`${file.telemetry_url}/t`);
  });
});

describe('buildArgs', () => {
  it('is the plain production build with no mode, and passes --mode through to vite when asked', () => {
    expect(buildArgs(null)).toEqual(['run', 'build']);
    expect(buildArgs('film')).toEqual(['run', 'build', '-w', 'client', '--', '--mode', 'film']);
  });
});

describe('clientBuildArgs', () => {
  it('builds the live Red Hunt page for production and the shell page for a preview in a mode', () => {
    expect(clientBuildArgs('/redhunt/', null)).toEqual(['run', 'build:redhunt']);
    expect(clientBuildArgs('/redhunt/', 'preview')).toEqual(['run', 'build', '-w', 'client', '--', '--mode', 'preview']);
  });

  it('is the plain client build for every other path', () => {
    expect(clientBuildArgs('/portashton/', null)).toEqual(['run', 'build']);
    expect(clientBuildArgs('/downbelow/', 'film')).toEqual(['run', 'build', '-w', 'client', '--', '--mode', 'film']);
  });
});

it('only supplies the two-player signaling endpoint to Down Below', () => {
  const shared = { downbelow_signaling_url: 'https://signal.example.invalid', mine_look_signaling_url: 'https://preview.example.invalid' };
  const env = productionEnv({ ...shared, site_url: 'https://games.csarko.sh/downbelow' }, 'test');
  expect(env.VITE_DOWNBELOW_SIGNALING_URL).toBe('wss://signal.example.invalid/ws');
  const preview = productionEnv({ ...shared, site_url: 'https://games.csarko.sh/downbelow' }, 'test', 'mine-look');
  expect(preview.VITE_DOWNBELOW_SIGNALING_URL).toBe('wss://preview.example.invalid/ws');
  expect(productionEnv({ ...shared, site_url: SITE }, 'test', 'mine-look').VITE_DOWNBELOW_SIGNALING_URL).toBeUndefined();
  expect(env.VITE_SIGNALING_URL).toBeUndefined();
  expect(productionEnv({ ...shared, site_url: SITE }, 'test').VITE_DOWNBELOW_SIGNALING_URL).toBeUndefined();
});

it('isolates the Ascent preview lobby and does not send preview telemetry to production', () => {
  const config = { site_url: 'https://games.csarko.sh/ascentfromdarkness',
    downbelow_signaling_url: 'https://live.invalid', ascent_look_signaling_url: 'https://preview.invalid',
    telemetry_url: 'https://events.invalid' };
  const preview = productionEnv(config, 'test', 'ascent-look');
  expect(preview.VITE_ASCENT_SIGNALING_URL).toBe('wss://preview.invalid/ws');
  expect(preview.VITE_TELEMETRY_URL).toBeUndefined();
  expect(preview.VITE_DOWNBELOW_SIGNALING_URL).toBeUndefined();
  const live = productionEnv(config, 'test');
  expect(live.VITE_ASCENT_SIGNALING_URL).toBe('wss://live.invalid/ws');
  expect(live.VITE_TELEMETRY_URL).toBe('https://events.invalid/t');
  expect(live.VITE_ASCENT_PREVIEW).toBeUndefined();
});
