import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
const workflow = (await readFile(new URL('../../.github/workflows/coverage-release-check.yml',import.meta.url),'utf8')).replace(/\r/g,'');
test('full ship branch runs types, units, isolated API tests and rebuild in order',()=>{
 const job=workflow.split('\n  fullship-ordered-checks:\n')[1];
 assert.ok(job,'dedicated ordered validation job exists');
 const steps=['pnpm run typecheck:libs','pnpm --filter @workspace/vndrly run typecheck','pnpm --filter @workspace/vndrly-mobile run typecheck','pnpm --filter @workspace/api-server run typecheck','pnpm run test:libs','pnpm run test:web','pnpm run test:mobile','Start isolated runner database','pnpm run test:api','pnpm --filter @workspace/api-server run build'];
 let cursor=-1;
 for(const step of steps){const next=job.indexOf(step);assert.ok(next>cursor,`${step} follows previous stage`);cursor=next;}
 assert.match(job,/VNDRLY_TEST_DB_MODE: fresh-local/);
 assert.match(job,/VNDRLY_LOAD_ENV_LOCAL: '0'/);
 assert.match(job,/version: 9\.15\.9/);
 assert.match(job,/node-version: 24/);
 assert.match(job,/actions\/upload-artifact@v4/);
 assert.match(job,/if: always\(\)/);
 assert.doesNotMatch(job,/continue-on-error/);
});
test('full ship branch does not also launch parallel validation matrix',()=>{
 const matrix=workflow.split('\n  required-checks:\n')[1]?.split('\n    name:')[0];
 assert.match(matrix,/!startsWith\(github\.ref, 'refs\/heads\/release\/coverage-fullship-'\)/);
});

test('fixture continuation is exclusive and must prove safe reuse before API validation',()=>{
 const normal=workflow.split('\n  fullship-ordered-checks:\n')[1].split('\n  fullship-api-repair:')[0];
 assert.match(normal,/!endsWith\(github.ref, '-api-repair'\)/);
 const job=workflow.split('\n  fullship-api-repair:\n')[1];
 assert.match(job,/endsWith\(github.ref, '-api-repair'\)/);
 assert.match(job,/actions: read/);assert.match(job,/fetch-depth: 0/);
 const sequence=['node scripts/fullship-api-repair-proof.mjs','pnpm install --frozen-lockfile','pnpm exec tsc --build --noCheck','pnpm --filter @workspace/api-server run typecheck','Start new isolated runner database','tsx scripts/run-with-test-db.ts','--check-repaired-json','pnpm --filter @workspace/api-server run build'];
 let previous=-1;for(const step of sequence){const at=job.indexOf(step);assert.ok(at>previous,step);previous=at;}
 assert.match(job,/--reporter=default --reporter=json --outputFile\.json=\.\.\/\.\.\/\.local\/fullship-validation\/repaired-api-vitest\.json/);
 assert.doesNotMatch(job,/pnpm run (?:test:libs|test:web|test:mobile|test:api|typecheck:libs)/);
 assert.match(job,/VNDRLY_TEST_DB_MODE: fresh-local/);assert.match(job,/VNDRLY_LOAD_ENV_LOCAL: '0'/);
 assert.match(job,/api-artifacts.sha256/);assert.match(job,/if: always\(\)/);assert.doesNotMatch(job,/continue-on-error/);
});
