// The production client build: the real `npm run build`, under the production base and with the
// addresses the bundle bakes in (`buildEnv.mjs`).
import { fileURLToPath } from 'node:url';
import { buildArgs, productionEnv } from './buildEnv.mjs';
import { buildTag, production, runLoud } from './preconditions.mjs';

/** Builds the client, in vite's `mode` where one is given; returns the environment it was built with. */
export function buildClient(mode = null, target = production(), channel = null) {
  const env = productionEnv(target, buildTag(), channel);
  for (const [k, v] of Object.entries(env)) console.log(`→ ${k.padEnd(18)} ${v}`);
  if (!env.VITE_SIGNALING_URL && !env.VITE_DOWNBELOW_SIGNALING_URL && !env.VITE_ASCENT_SIGNALING_URL && !env.VITE_REDHUNT_SIGNALING_URL) console.log('→ no signaling address, multiplayer is unavailable');
  if (env.VITE_TELEMETRY_URL === undefined) console.log('→ no telemetry address: this build sends no rows');
  runLoud('npm', env.PORTASHTON_BASE === '/redhunt/' ? ['run', 'build:redhunt'] : buildArgs(mode), { env: { ...process.env, ...env } });
  return env;
}

/** Where the admin page's build lands (`client/vite.admin.config.ts`). */
export const ADMIN_DIST = fileURLToPath(new URL('../../../client/dist-admin/', import.meta.url)).replace(/\/$/, '');

/**
 * The admin page's build, for the shared admin host (`tools/deploy/admin.mjs`): the page reads the admin routes on the
 * telemetry service, whose address it takes from `production.json` as the game's build does, and names the build it is of.
 * Its base is the host's path for this app, which the config sets; nothing of the game's LFS files is in it.
 */
export function buildAdmin() {
  const all = productionEnv(production(), buildTag());
  if (all.VITE_TELEMETRY_URL === undefined) throw new Error('tools/deploy/production.json has no telemetry_url: the admin page would have no routes to read.');
  const env = { VITE_TELEMETRY_URL: all.VITE_TELEMETRY_URL, VITE_BUILD_SHA: all.VITE_BUILD_SHA };
  for (const [k, v] of Object.entries(env)) console.log(`→ ${k.padEnd(18)} ${v}`);
  runLoud('npm', ['run', 'build:admin'], { env: { ...process.env, ...env } });
  return env;
}
