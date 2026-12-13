import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { syncReleaseCheckout } from '../release-sync-checkout.mjs';

test('release synchronization handles clean, already-current and staged incoming trees without reset', t => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'vndrly-release-sync-'));
  t.after(() => {
    const target = path.resolve(temp);
    assert.equal(path.dirname(target), path.resolve(os.tmpdir()));
    assert.ok(path.basename(target).startsWith('vndrly-release-sync-'));
    rmSync(target, { recursive: true, force: true });
  });
  const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const remote = path.join(temp, 'remote.git'), source = path.join(temp, 'source');
  execFileSync('git', ['init', '--bare', '--initial-branch=main', remote], { stdio: 'pipe', windowsHide: true });
  execFileSync('git', ['clone', remote, source], { stdio: 'pipe', windowsHide: true });
  git(source, 'config', 'user.email', 'test@example.invalid'); git(source, 'config', 'user.name', 'Release fixture');
  writeFileSync(path.join(source, 'page.txt'), 'before\n'); git(source, 'add', '.'); git(source, 'commit', '-m', 'before'); git(source, 'push', 'origin', 'main');
  const clones = ['clean', 'staged', 'unrelated', 'diverged'].map(name => {
    const root = path.join(temp, name); execFileSync('git', ['clone', remote, root], { stdio: 'pipe', windowsHide: true }); return root;
  });
  writeFileSync(path.join(source, 'page.txt'), 'after\n'); git(source, 'add', '.'); git(source, 'commit', '-m', 'after'); git(source, 'push', 'origin', 'main');
  const expected = git(source, 'rev-parse', 'HEAD');
  assert.equal(syncReleaseCheckout(clones[0], expected).commit, expected);
  assert.equal(syncReleaseCheckout(clones[0], expected).before, expected);
  writeFileSync(path.join(clones[1], 'page.txt'), 'after\n'); git(clones[1], 'add', 'page.txt');
  assert.equal(syncReleaseCheckout(clones[1], expected).stagedTreeAlreadyMatched, true);
  const original = git(clones[2], 'rev-parse', 'HEAD');
  writeFileSync(path.join(clones[2], 'unrelated.txt'), 'preserve me\n');
  assert.throws(() => syncReleaseCheckout(clones[2], expected), /Preserve untracked/);
  assert.equal(readFileSync(path.join(clones[2], 'unrelated.txt'), 'utf8'), 'preserve me\n');
  assert.equal(git(clones[2], 'rev-parse', 'HEAD'), original);
  git(clones[3], 'config', 'user.email', 'test@example.invalid'); git(clones[3], 'config', 'user.name', 'Release fixture');
  writeFileSync(path.join(clones[3], 'other.txt'), 'local commit\n'); git(clones[3], 'add', '.'); git(clones[3], 'commit', '-m', 'unrelated local history');
  const divergent = git(clones[3], 'rev-parse', 'HEAD');
  assert.throws(() => syncReleaseCheckout(clones[3], expected), /diverges/);
  assert.equal(git(clones[3], 'rev-parse', 'HEAD'), divergent);
});
