import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

// Read-only evidence. This never moves refs, edits the index, rewrites test
// receipts, or decides that a changed source tree has passed validation.
const [testedCommit, candidateCommit] = process.argv.slice(2);
if (process.argv.length !== 4 || ![testedCommit, candidateCommit].every(value => /^[a-f0-9]{40}$/i.test(value ?? ''))) {
  console.error('Usage: node scripts/release-source-comparison.mjs <tested-commit-sha> <candidate-commit-sha>');
  process.exit(1);
}
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
function tree(commit) {
  git('cat-file', '-e', `${commit}^{commit}`);
  const treeSha = git('rev-parse', `${commit}^{tree}`).trim();
  const entries = new Map(git('ls-tree', '-r', '-z', '--full-tree', treeSha).split('\0').filter(Boolean).map(record => {
    const tab = record.indexOf('\t');
    return [record.slice(tab + 1), record.slice(0, tab)];
  }));
  return { treeSha, entries };
}
const tested = tree(testedCommit), candidate = tree(candidateCommit);
const paths = [...new Set([...tested.entries.keys(), ...candidate.entries.keys()])].sort();
const changedFiles = paths.filter(path => tested.entries.get(path) !== candidate.entries.get(path)).map(path => ({
  path, testedEntry: tested.entries.get(path) ?? null, candidateEntry: candidate.entries.get(path) ?? null,
}));
const unchangedEntries = paths.filter(path => tested.entries.get(path) === candidate.entries.get(path)).map(path => [path, tested.entries.get(path)]);
console.log(JSON.stringify({
  observedAt: new Date().toISOString(), testedCommit, candidateCommit,
  testedTree: tested.treeSha, candidateTree: candidate.treeSha,
  identicalTrees: tested.treeSha === candidate.treeSha, changedFiles,
  unchangedEntryCount: unchangedEntries.length,
  unchangedEntriesSha256: createHash('sha256').update(JSON.stringify(unchangedEntries)).digest('hex'),
  note: 'Source comparison only; no tests were run and no release evidence was modified. Inspect every changed file and rerun affected checks before recording reuse.',
}, null, 2));
