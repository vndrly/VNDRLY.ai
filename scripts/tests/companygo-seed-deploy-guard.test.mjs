import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { companyGoSeedRequired } from '../companygo-seed-deploy-guard.mjs';

test('only changed fixture/storage inputs replay against the last successful deployment, including retries', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'companygo-guard-'));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  function commit(file, content) {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    writeFileSync(join(cwd, file), content);
    git('add', '.'); git('-c', 'user.name=Guard Test', '-c', 'user.email=guard@example.invalid', 'commit', '-qm', 'fixture');
    return git('rev-parse', 'HEAD');
  }
  try {
    git('init', '-q');
    const baseline = commit('artifacts/api-server/scripts/seed-companygo-fleet-workflows.ts', 'initial');
    const map = commit('artifacts/api-server/src/services/gate-coverage-map.ts', 'map repair');
    assert.equal(companyGoSeedRequired(baseline, map, cwd), false);
    const fixture = commit('artifacts/api-server/scripts/seed-companygo-fleet-workflows.ts', 'updated');
    assert.equal(companyGoSeedRequired(baseline, fixture, cwd), true);
    // HEAD is already the failed deployment's target; retry still uses success.
    assert.equal(companyGoSeedRequired(baseline, fixture, cwd), true);
    assert.equal(companyGoSeedRequired(fixture, fixture, cwd), false);
    const storage = commit('artifacts/api-server/src/lib/objectStore.ts', 'storage changed');
    assert.equal(companyGoSeedRequired(fixture, storage, cwd), true);
    assert.equal(companyGoSeedRequired('', storage, cwd), true);
    assert.throws(() => companyGoSeedRequired('invalid', storage, cwd));
    assert.throws(() => companyGoSeedRequired('a'.repeat(40), storage, cwd));
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});
