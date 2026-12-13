import fs from 'node:fs';
import {execFileSync} from 'node:child_process';

// The updater pointer stays on the last verified package until publication succeeds.
const manifest=JSON.parse(fs.readFileSync('artifacts/vwin-desktop/release.json','utf8'));
fs.mkdirSync('.local/vwin-ci',{recursive:true});
fs.writeFileSync('.local/vwin-ci/seed-manifest.json',JSON.stringify(manifest,null,2));
const policyPath='artifacts/vwin-desktop/app/DesktopUpdatePolicy.cs';
let policy=fs.readFileSync(policyPath,'utf8');
const current=policy.match(/CurrentVersion = "([0-9.]+)"/)[1];
const compare=(a,b)=>{const aa=a.split('.').map(Number),bb=b.split('.').map(Number);for(let i=0;i<4;i++){if(aa[i]!==bb[i])return aa[i]-bb[i];}return 0;};
let version=current;
if(compare(current,manifest.version)<=0){
 const date=new Date().toISOString().slice(0,10).replaceAll('-','.');
 const previous=manifest.version.split('.');
 version=date+'.'+(previous.slice(0,3).map((v,i)=>i?String(Number(v)):v).join('.')===date.split('.').map((v,i)=>i?String(Number(v)):v).join('.')?Number(previous[3])+1:1);
 policy=policy.replace('CurrentVersion = "'+current+'"','CurrentVersion = "'+version+'"');
 fs.writeFileSync(policyPath,policy);
 const packagePath='artifacts/vwin-admin-native/package.json',pkg=JSON.parse(fs.readFileSync(packagePath));pkg.version=version;fs.writeFileSync(packagePath,JSON.stringify(pkg,null,2)+'\n');
 const installer='artifacts/vwin-desktop/installer/build.ps1';fs.writeFileSync(installer,fs.readFileSync(installer,'utf8').replace(/\[string\]\$Version = '[0-9.]+'/,"[string]$Version = '"+version+"'"));
 execFileSync('git',['add',policyPath,packagePath,installer]);
 execFileSync('git',['commit','-m','Prepare V/Win '+version+' [skip-vwin]']);
 execFileSync('git',['push','origin','HEAD:main'],{stdio:'inherit'});
}
const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,`version=${version}\nsource_commit=${commit}\n`);
console.log(JSON.stringify({version,sourceCommit:commit,seedVersion:manifest.version}));
