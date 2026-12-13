import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const git = (root, ...args) => execFileSync('git', ['-C', root, ...args], {
  encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
}).trim();
const succeeds = (root, ...args) => {
  try { git(root, ...args); return true; } catch { return false; }
};

// Synchronization only. No reset, stash, clean, receipt rewriting, or publishing.
export function syncReleaseCheckout(root, expectedCommit) {
  if (!/^[a-f0-9]{40}$/i.test(expectedCommit ?? '')) throw new Error('An exact release commit SHA is required.');
  if (git(root, 'branch', '--show-current') !== 'main') throw new Error('Select the canonical main branch before synchronization; no branch was changed.');
  if (git(root, 'ls-files', '--others', '--exclude-standard', '-z')) throw new Error('Preserve untracked work before synchronization; no source files were changed.');
  if (!succeeds(root, 'diff', '--quiet')) throw new Error('Preserve unstaged work before synchronization; no source files were changed.');
  const staged = !succeeds(root, 'diff', '--cached', '--quiet');
  git(root, 'fetch', 'origin', 'main');
  const remoteMain = git(root, 'rev-parse', 'refs/remotes/origin/main');
  if (remoteMain !== expectedCommit) throw new Error('Remote main differs from the intended release; inspect it before proceeding.');
  const before = git(root, 'rev-parse', 'HEAD');
  if (!succeeds(root, 'merge-base', '--is-ancestor', before, expectedCommit)) throw new Error('Local main diverges from the release; preserve and reconcile it without resetting history.');
  if (staged && !succeeds(root, 'diff', '--cached', '--quiet', expectedCommit)) throw new Error('Staged work differs from the published release; preserve it before synchronization.');
  // Git supports a fast-forward when an existing staged tree already equals
  // the incoming release. This handles the case previously attempted by reset.
  git(root, 'merge', '--ff-only', expectedCommit);
  const commit = git(root, 'rev-parse', 'HEAD');
  if (commit !== expectedCommit || git(root, 'status', '--porcelain', '--untracked-files=all')) throw new Error('Post-sync verification failed; inspect the checkout before restarting services.');
  return { checkout: path.resolve(root), before, commit, remoteMain, stagedTreeAlreadyMatched: staged, clean: true, observedAt: new Date().toISOString() };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node scripts/release-sync-checkout.mjs <release-commit-sha>');
    console.log(JSON.stringify(syncReleaseCheckout(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), process.argv[2]), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
