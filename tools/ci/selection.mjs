// Reuse a test only when its entire local import graph and the shared test
// environment are unchanged since a green run. This is deliberately narrower
// than Vitest's --changed: tests also read sources and assets directly.
import { posix } from 'node:path';
import ts from 'typescript';

const localModule = /^client\/(src|test)\/[\w./-]+\.ts$/;
const testFile = (path) => path.startsWith('client/test/') && path.endsWith('.test.ts');

// A branch name is not a baseline. Require the same repository, workflow
// and exact first parent, and never reuse a failed or cancelled run.
export function greenParent(runs, repo, parent) {
  return runs.find(run => run.head_sha === parent && run.head_repository?.full_name === repo &&
    run.path === '.github/workflows/test.yml' && run.event === 'workflow_dispatch' &&
    run.status === 'completed' && run.conclusion === 'success');
}

function inputs(path, source, files) {
  const tree = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const imports = [];
  let unknown = tree.parseDiagnostics.length !== 0;

  function dependency(specifier) {
    // npm ci pins these libraries. A manifest or lockfile change invalidates everything.
    if (specifier === 'vitest' || specifier === '@babylonjs/lite' ||
        /^@csarkosh\/engine\/(game|sim|net)\//.test(specifier) ||
        /^@csarkosh\/engine\/(identity|testing\/(timeLimit|standInDom|fakeAudio))$/.test(specifier)) return;
    if (!specifier.startsWith('./') && !specifier.startsWith('../')) {
      unknown = true; // Includes node:fs, child processes and unrecognised packages.
      return;
    }
    const raw = posix.join(posix.dirname(path), specifier.replace(/\?raw$/, ''));
    // Tracked data files cannot change on the incremental path.
    if (/\.(json|wgsl)$/.test(raw) && files.has(raw)) return;
    const target = posix.extname(raw) ? raw.replace(/\.js$/, '.ts') : raw + '.ts';
    if (!localModule.test(target) || !files.has(target)) unknown = true;
    else imports.push(target);
  }

  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      // Some simulation tests append optional statistics. A write-only
      // import does not read fixtures, unlike a general filesystem import.
      if (ts.isImportDeclaration(node) && node.moduleSpecifier.text === 'node:fs') {
        const bindings = node.importClause?.namedBindings;
        if (!node.importClause?.name && bindings && ts.isNamedImports(bindings) &&
            bindings.elements.every(item => (item.propertyName ?? item.name).text === 'appendFileSync')) return;
      }
      if (node.moduleSpecifier) dependency(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const arg = node.arguments[0];
      if (arg && ts.isStringLiteral(arg)) dependency(arg.text);
      else unknown = true;
    } else if (ts.isMetaProperty(node)) {
      // Only import.meta.env is covered by the unchanged workflow and config.
      if (!ts.isPropertyAccessExpression(node.parent) || node.parent.name.text !== 'env') unknown = true;
    } else if (ts.isImportEqualsDeclaration(node) ||
      (ts.isIdentifier(node) && ['require', 'eval', 'Function', 'fetch', 'getBuiltinModule', 'createRequire', 'importActual', 'importMock', 'doMock', 'mock'].includes(node.text))) {
      unknown = true; // Glob, URL, computed code or indirect file access.
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return { imports, unknown };
}

// All paths relative to the checkout. A null selection means the entire suite.
export function selectTests(files, changes, read) {
  const changed = new Set();
  for (const [status, path] of changes) {
    if (['ARCHITECTURE.md', 'README.md'].includes(path)) continue;
    if (!['A', 'M'].includes(status) || !localModule.test(path) || !files.has(path) ||
        path.startsWith('client/test/setup/') || path.endsWith('.d.ts')) return null;
    changed.add(path);
  }
  const tests = [...files].filter(testFile).sort();
  const dependents = new Map();
  const visited = new Set();
  function scan(path) {
    if (visited.has(path)) return;
    visited.add(path);
    const { imports, unknown } = inputs(path, read(path), files);
    if (unknown) changed.add(path);
    for (const input of imports) {
      if (!dependents.has(input)) dependents.set(input, []);
      dependents.get(input).push(path);
      scan(input);
    }
  }
  const setup = 'client/test/setup/identity.ts';
  if (!files.has(setup) || tests.some(path => !localModule.test(path))) return null;
  scan(setup);
  for (const path of tests) scan(path);
  // Set iteration visits newly added entries, including through cycles.
  for (const path of changed) {
    for (const parent of dependents.get(path) ?? []) changed.add(parent);
  }
  if (changed.has(setup)) return null;
  const selected = tests.filter((path) => changed.has(path));
  if (!selected.length || selected.length === tests.length) return null;
  return { selected, reused: tests.filter((path) => !changed.has(path)) };
}
