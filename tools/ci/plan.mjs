import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { greenParent, selectTests } from './selection.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd();
const { GITHUB_REPOSITORY: repo, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;

function plan() {
  if (process.env.FULL_SUITE === 'true') return null;
  const parent = git('rev-parse', 'HEAD^');
  const url = `repos/${repo}/actions/workflows/test.yml/runs?head_sha=${parent}&event=workflow_dispatch&status=success`;
  const { workflow_runs: runs } = JSON.parse(execFileSync('gh', ['api', url], { encoding: 'utf8', timeout: 15000 }));
  const baseline = greenParent(runs, repo, parent);
  if (!baseline) return null;

  if (git('ls-files', '--stage', 'client').split('\n').some(line => !line.startsWith('100'))) return null;
  const files = new Set(git('ls-files', 'client').split('\n'));
  const changes = git('diff', '--no-renames', '--name-status', parent, 'HEAD').split('\n').map(line => line.split('\t'));
  const selection = selectTests(files, changes, path => readFileSync(path, 'utf8'));
  if (!selection) return null;
  console.log('Reusing passing results for:\n' + selection.reused.join('\n'));
  return { ...selection, baseline };
}

let result;
try {
  result = plan();
} catch (error) {
  console.warn('Could not prove the baseline or inputs. Running all tests.', error.message);
}
const message = result
  ? `Running ${result.selected.length} of ${result.selected.length + result.reused.length} client files. Reusing ${result.reused.length} from [${result.baseline.head_sha}](${result.baseline.html_url}).`
  : 'Running the full client suite.';
console.log(message);
appendFileSync(GITHUB_STEP_SUMMARY, message + '\n');
const reused = result?.reused.map(path => path.slice('client/'.length)) ?? [];
const count = result ? Math.min(8, result.selected.length) : 8;
const shards = Array.from({ length: count }, (_, i) => i + 1);
appendFileSync(GITHUB_OUTPUT, `reused=${JSON.stringify(reused)}\nshards=${JSON.stringify(shards)}\n`);
