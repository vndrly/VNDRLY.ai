import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
export const REPAIR_BASE='d18c2ae39eee5666e14231b5018b24aadddc7247';
export const PRIOR_RUN=47459751023, PRIOR_JOB=145482075897;
export const REPAIR_FILES=['gate-recovery-availability','gate-watch-admin','gate-watch-release'].map(name=>`artifacts/api-server/src/services/${name}.test.ts`);
const allowed=new Set([...REPAIR_FILES,'.github/workflows/coverage-release-check.yml','scripts/fullship-api-repair-proof.mjs','scripts/tests/fullship-api-repair-proof.test.mjs','scripts/tests/coverage-fullship-workflow.test.mjs']);
export function validateRepairProof({run,job,logs,changed}){
 assert.equal(run.id,PRIOR_RUN);assert.equal(run.head_sha,REPAIR_BASE);assert.equal(run.status,'completed');assert.equal(run.conclusion,'failure');
 assert.equal(job.id,PRIOR_JOB);assert.equal(job.run_id,PRIOR_RUN);assert.equal(job.head_sha,REPAIR_BASE);assert.equal(job.status,'completed');assert.equal(job.conclusion,'failure');
 const names=['1/4 Typechecks - libraries, website, iPhone, API','2/4 Unit tests - libraries, website, iPhone','3/4 Isolated API suite including Gate check-in and check-out'];
 const stages=names.map(name=>{const found=job.steps.filter(step=>step.name===name);assert.equal(found.length,1,`Missing unique prior stage: ${name}`);return found[0];});
 assert.equal(stages[0].conclusion,'success');assert.equal(stages[1].conclusion,'success');assert.equal(stages[2].conclusion,'failure');assert.ok(stages[0].number<stages[1].number&&stages[1].number<stages[2].number);
 const clean=logs.replace(/\x1b\[[0-9;]*m/g,'');
 const failed=[...new Set([...clean.matchAll(/\bFAIL\s+(src\/[^\s]+\.test\.[jt]sx?)(?=\s|$)/g)].map(match=>'artifacts/api-server/'+match[1]))].sort();
 assert.deepEqual(failed,[...REPAIR_FILES].sort(),'Prior failures must be exactly the three repaired API suites');
 assert.match(clean,/Test Files\s+3 failed\b/);assert.match(clean,/Tests\s+11 failed\s*\|\s*7084 passed\s*\|\s*50 skipped\b/);
 assert.match(clean,/✓\s+src\/routes\/visits\.test\.ts \(122 tests\)/);
 assert.match(clean,/✓\s+src\/services\/gate-change-over\.database\.test\.ts \(18 tests\)/);
 assert.ok(changed.length);for(const file of changed)assert.ok(allowed.has(file),`Refusing reuse after unrelated change: ${file}`);
 for(const file of REPAIR_FILES)assert.ok(changed.includes(file),`Missing repaired fixture: ${file}`);
 return {reusedRun:PRIOR_RUN,reusedJob:PRIOR_JOB,reusedCommit:REPAIR_BASE,reusedStages:stages.slice(0,2).map(step=>({name:step.name,conclusion:step.conclusion})),priorApiResult:'11 failed, 7084 passed, 50 skipped; repaired cases must pass separately',repairedFiles:REPAIR_FILES,changedFiles:changed};
}
export function validateRepairedJson(report){
 assert.equal(report.success,true);
 for(const [field,value] of Object.entries({numTotalTestSuites:3,numPassedTestSuites:3,numFailedTestSuites:0,numPendingTestSuites:0,numTotalTests:14,numPassedTests:14,numFailedTests:0,numPendingTests:0,numTodoTests:0}))assert.equal(report[field],value,field);
 // Vitest 4 does not emit runtime-error counts. Its process must also exit 0
 // under pipefail; reject any such fields if a reporter version supplies them.
 for(const field of ['numRuntimeErrorTestSuites','numRuntimeErrors','runtimeErrors'])if(field in report)assert.ok(Array.isArray(report[field])?report[field].length===0:report[field]===0,field);
 assert.ok(Array.isArray(report.testResults));assert.equal(report.testResults.length,3);
 const counts=new Map(REPAIR_FILES.map((file,index)=>[file,[3,7,4][index]])),seen=new Set();
 for(const suite of report.testResults){
  assert.equal(typeof suite.name,'string');const name=suite.name.replace(/\\/g,'/');
  const file=REPAIR_FILES.find(file=>name===file||name.endsWith('/'+file));
  assert.ok(file,`Unexpected repaired suite: ${name}`);assert.ok(!seen.has(file),`Duplicate repaired suite: ${file}`);seen.add(file);
  assert.equal(suite.status,'passed');assert.equal(suite.message,'');assert.ok(Array.isArray(suite.assertionResults));assert.equal(suite.assertionResults.length,counts.get(file));
  for(const assertion of suite.assertionResults){assert.equal(assertion.status,'passed');assert.deepEqual(assertion.failureMessages,[]);}
 }
 assert.equal(seen.size,3);
 return {files:3,passed:14,failed:0,skipped:0};
}
async function main(){
 if(process.argv[2]==='--check-repaired-json'){
  const {readFile}=await import('node:fs/promises');
  const result=validateRepairedJson(JSON.parse(await readFile(process.argv[3],'utf8')));
  await writeFile('.local/fullship-validation/repaired-api-result.json',JSON.stringify({...result,commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),observedAt:new Date().toISOString()},null,2));
  console.log(JSON.stringify(result));return;
 }
 const token=process.env.GH_TOKEN,repo=process.env.GITHUB_REPOSITORY;assert.ok(token&&repo,'GitHub read token and repository required');
 const directory='.local/fullship-validation';await mkdir(directory,{recursive:true});
 const get=async(path,json=true)=>{const response=await fetch(`https://api.github.com/repos/${repo}${path}`,{headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});assert.ok(response.ok,`GitHub proof request failed: ${response.status}`);return json?response.json():response.text();};
 const [run,job,logs]=await Promise.all([get(`/actions/runs/${PRIOR_RUN}`),get(`/actions/jobs/${PRIOR_JOB}`),get(`/actions/jobs/${PRIOR_JOB}/logs`,false)]);
 await Promise.all([writeFile(`${directory}/prior-run.json`,JSON.stringify(run,null,2)),writeFile(`${directory}/prior-job.json`,JSON.stringify(job,null,2)),writeFile(`${directory}/prior-job.log`,logs)]);
 const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
 assert.equal(git('status','--porcelain','--untracked-files=all'),'','Source checkout must be clean');
 execFileSync('git',['merge-base','--is-ancestor',REPAIR_BASE,'HEAD']);
 const changed=git('diff','--name-only','--no-renames',REPAIR_BASE,'HEAD').split('\n').filter(Boolean);
 const proof=validateRepairProof({run,job,logs,changed});
 proof.commit=git('rev-parse','HEAD');proof.tree=git('rev-parse','HEAD^{tree}');proof.observedAt=new Date().toISOString();
 await writeFile(`${directory}/repair-proof.json`,JSON.stringify(proof,null,2));
 await writeFile(`${directory}/repair-diff.patch`,execFileSync('git',['diff','--no-ext-diff','--no-renames',REPAIR_BASE,'HEAD'],{maxBuffer:8*1024*1024}));
 console.log(JSON.stringify(proof,null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
