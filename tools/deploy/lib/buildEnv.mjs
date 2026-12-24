// What the production client build bakes in, as data: the base it is served under, the address of
// the site (invites are built on it), the commit it is of and, once the game has a server, the
// address of its signaling, and the address of the telemetry service the page sends its rows to. Pure: `preconditions.mjs` reads the files and git, this decides.

/** Vite's `base` for a site URL: its path with a trailing slash (`https://games.csarko.sh/portashford` is `/portashford/`). */
export function baseOf(siteUrl) {
  return `${new URL(siteUrl).pathname.replace(/\/+$/, '')}/`;
}

/** The path the game owns on the shared site, without a trailing slash (`/portashford`). */
export function sitePathOf(siteUrl) {
  return new URL(siteUrl).pathname.replace(/\/+$/, '');
}

/**
 * The commit a build is of, as a tag: the short sha, with `-dirty` where the tree has uncommitted
 * changes, so an untested local change is never mistaken for a committed one.
 */
export function buildTagOf(sha, dirty) {
  return dirty ? `${sha}-dirty` : sha;
}

/**
 * The client's WebSocket address for the signaling service Cloud Run reports as https: the
 * WebSocket scheme and the path the server binds.
 */
export function signalingWsUrl(signalingUrl) {
  return `${signalingUrl.replace(/\/+$/, '').replace(/^https:/, 'wss:')}/ws`;
}

/**
 * The address the page sends its telemetry batches to: the service's, with the route it takes them on (the engine's
 * `TELEMETRY_PATH`, `/t`).
 */
export function telemetryPostUrl(telemetryUrl) {
  return `${telemetryUrl.replace(/\/+$/, '')}/t`;
}

/**
 * Every value the bundle bakes in. There is no signaling address until `production.json` has a
 * `signaling_url` (the game has no server deployed): then none is passed, the build cannot play,
 * and its title page says it is in development (`client/src/game/landingModel.ts`). Where `production.json` has a
 * `telemetry_url`, the page sends its rows there (`VITE_TELEMETRY_URL`, read by the engine's `telemetryUrl`); with none,
 * its telemetry is off.
 *
 * @param {{ site_url: string, signaling_url?: string, downbelow_signaling_url?: string, ascent_look_signaling_url?: string, mine_look_signaling_url?: string, telemetry_url?: string }} production
 * @param {string | null} channel Firebase preview channel, null for live
 * @param {string} tag the build tag (`buildTagOf`)
 * @returns {Record<string, string>}
 */
export function productionEnv(production, tag, channel = null) {
  /** @type {Record<string, string>} */
  const env = {
    PORTASHTON_BASE: baseOf(production.site_url),
    VITE_WEB_BASE: production.site_url,
    VITE_BUILD_SHA: tag,
  };
  if (env.PORTASHTON_BASE === '/downbelow/') {
    // The shared service accepts the live site. Only mine-look uses the
    // isolated preview service, whose allowed origin is that channel alone.
    const endpoint = channel === 'mine-look' ? production.mine_look_signaling_url : production.downbelow_signaling_url;
    if (endpoint) env.VITE_DOWNBELOW_SIGNALING_URL = signalingWsUrl(endpoint);
  }
  if (env.PORTASHTON_BASE === '/ascentfromdarkness/') {
    if (channel === 'ascent-look') env.VITE_ASCENT_PREVIEW = '1';
    const endpoint = channel === 'ascent-look' ? production.ascent_look_signaling_url : production.downbelow_signaling_url;
    if (endpoint) env.VITE_ASCENT_SIGNALING_URL = signalingWsUrl(endpoint);
  }
  if (env.PORTASHTON_BASE === "/redhunt/" && production.downbelow_signaling_url) {
    env.VITE_REDHUNT_SIGNALING_URL = signalingWsUrl(production.downbelow_signaling_url);
  }
  if (production.signaling_url) env.VITE_SIGNALING_URL = signalingWsUrl(production.signaling_url);
  if (production.telemetry_url && !env.VITE_ASCENT_PREVIEW) env.VITE_TELEMETRY_URL = telemetryPostUrl(production.telemetry_url);
  return env;
}

/**
 * The arguments of `npm` for the client build: the plain `npm run build`, or with a vite `--mode` passed through (the title film's
 * build, `--mode film`, adds its page, `client/vite.config.ts`). Named for the client workspace, so npm does not read `--mode` itself.
 *
 * @param {string | null} mode
 * @returns {string[]}
 */
export function buildArgs(mode) {
  return mode === null ? ['run', 'build'] : ['run', 'build', '-w', 'client', '--', '--mode', mode];
}

/**
 * The arguments of `npm` for the build a deploy publishes at `base`. Production and preview both use the shared shell.
 *
 * @param {string} base the path the build is served under, with both slashes (`PORTASHTON_BASE`)
 * @param {string | null} mode
 * @returns {string[]}
 */
export function clientBuildArgs(base, mode) {
  return base === '/redhunt/' && mode === null ? ['run', 'build:redhunt'] : buildArgs(mode);
}
