#!/usr/bin/env node
// Build the client and publish it to its path on the shared site.
//
// On the shared site (games.csarko.sh, Firebase Hosting site `fps-csarko`), csarko.sh's repository
// owns the root and Day Hike's owns `_infra/` and the domain. This game owns only its own paths,
// such as `/portashford/` and its rules
// (`site.rules.json`), and ships them with the engine's `tools/site/deploy.mjs`, which merges this
// game's files and rules into the live site, skips source maps and dotfiles, leaves every other
// game's files alone, and refuses to release if any other game's file would change. So neither
// game's deploy touches the other's.
//
// Usage: npm run deploy:client [-- --channel <name>] [-- --dry-run] [-- --mode <name>]
//   --channel <name>  a Firebase Hosting preview channel, not production (a dirty tree may go); `live`, the production channel, is refused
//   --dry-run         everything but the release (a dirty tree may go)
//   --mode <name>     vite's build mode; `film` adds the title film's page (title.html), for a named preview channel only (--mode needs --channel, even with --dry-run)
//                     With --redhunt, a mode enables scene links for preview: `--redhunt --channel <name> --mode preview`

import { existsSync } from 'node:fs';
import { parseDeployArgs, USAGE } from './lib/args.mjs';
import { sitePathOf } from './lib/buildEnv.mjs';
import { buildClient } from './lib/buildClient.mjs';
import { lfsPointersUnder } from './lib/lfsPointers.mjs';
import { fail, production, requireCommand, requireGcloudProject, runLoud, treeIsDirty } from './lib/preconditions.mjs';
import { deployRefusal, SITE_TOOL, SITE_TOOL_MISSING, siteDeployArgs } from './lib/siteDeploy.mjs';

const redhunt = process.argv[2] === "--redhunt";
const ascent = process.argv[2] === "--ascent";
const below = process.argv[2] === "--downbelow";
const args = parseDeployArgs(process.argv.slice(ascent || below || redhunt ? 3 : 2));
if ('error' in args) fail(`${args.error}. ${USAGE}`);
const { channel, dryRun, mode } = args;

requireCommand('npm', 'Install Node 22 or later.');
const prod = production();
if (redhunt || ascent || below) {
  prod.site_url = redhunt ? 'https://game.csarko.sh/redhunt' : new URL(ascent ? '/ascentfromdarkness' : '/downbelow', prod.site_url).href;
  delete prod.signaling_url;
}
requireGcloudProject(prod.gcp_project_id);

const refusal = deployRefusal({ dirty: treeIsDirty(), channel, dryRun, mode });
if (refusal !== null) fail(refusal);

// Before the build, which takes a while: the tool that ships it must be there.
if (!existsSync(SITE_TOOL)) fail(SITE_TOOL_MISSING);

// The textures are Git LFS objects. Unfetched, the build would ship their pointer files as if they were images.
if (existsSync('client/assets')) {
  const pointers = lfsPointersUnder('client/assets');
  if (pointers.length > 0) fail(`${pointers.length} file(s) under client/assets are Git LFS pointers, not the files (the first: ${pointers[0]}). Run: git lfs install && git lfs pull`);
}

console.log(`→ site      ${prod.hosting_site_id} (project ${prod.gcp_project_id}), path ${sitePathOf(prod.site_url)}`);
if (channel !== null) console.log(`→ channel   ${channel}`);
if (mode !== null) console.log(`→ mode      ${mode}`);
if (dryRun) console.log('→ dry run: nothing will be released');

const env = buildClient(mode, prod, channel);

runLoud(
  'node',
  [
    SITE_TOOL,
    ...siteDeployArgs({
      project: prod.gcp_project_id,
      site: prod.hosting_site_id,
      path: sitePathOf(prod.site_url),
      tag: env.VITE_BUILD_SHA,
      channel,
      dryRun,
    }),
  ],
);

console.log(dryRun ? '\n✓ dry run done; nothing was released' : channel !== null ? `\n✓ client published to channel ${channel}` : '\n✓ client published');
if (!dryRun && channel === null) console.log('  Next: npm run deploy:verify');
