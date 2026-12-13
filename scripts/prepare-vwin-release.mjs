import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const manifest=JSON.parse(fs.readFileSync('artifacts/vwin-desktop/release.json','utf8'));
fs.mkdirSync('.local/vwin-ci',{recursive:true});
fs.writeFileSync('.local/vwin-ci/seed-manifest.json',JSON.stringify(manifest,null,2));
const policyPath='artifacts/vwin-desktop/app/DesktopUpdatePolicy.cs',packagePath='artifacts/vwin-admin-native/package.json',installer='artifacts/vwin-desktop/installer/build.ps1';
let policy=fs.readFileSync(policyPath,'utf8');
const current=policy.match(/CurrentVersion = "([0-9.]+)"/)[1],head=git('rev-parse','HEAD');
const compare=(a,b)=>{const aa=a.split('.').map(Number),bb=b.split('.').map(Number);for(let i=0;i<4;i++)if(aa[i]!==bb[i])return aa[i]-bb[i];return 0;};
let latest=manifest.version;
const token=process.env.GH_TOKEN??process.env.GITHUB_TOKEN;
if(token){
 const response=await fetch('https://api.github.com/repos/vndrly/VNDRLY.ai/releases?per_page=100',{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw Error('Could not read Windows publication versions');
 for(const release of await response.json()){
  const version=release.tag_name.match(/^vwin-(\d{4}\.\d{1,2}\.\d{1,2}\.\d+)$/)?.[1];
  if(version&&!(version===current&&release.target_commitish===head&&compare(current,manifest.version)>0)&&compare(version,latest)>0)latest=version;
 }
}
let version=current;
if(compare(current,latest)<=0){
 const today=new Date().toISOString().slice(0,10).split('-').map(Number),previous=latest.split('.').map(Number);
 const prefix=compare(today.join('.')+'.0',previous.slice(0,3).join('.')+'.0')>=0?today:previous.slice(0,3);
 version=prefix.join('.')+'.'+(prefix.join('.')===previous.slice(0,3).join('.')?previous[3]+1:1);
}
policy=policy.replace('CurrentVersion = "'+current+'"','CurrentVersion = "'+version+'"');fs.writeFileSync(policyPath,policy);
const pkg=JSON.parse(fs.readFileSync(packagePath));pkg.version=version;fs.writeFileSync(packagePath,JSON.stringify(pkg,null,2)+'\n');
fs.writeFileSync(installer,fs.readFileSync(installer,'utf8').replace(/\[string\]\$Version = '[0-9.]+'/,"[string]$Version = '"+version+"'"));
let changed=false;try{git('diff','--exit-code','--',policyPath,packagePath,installer);}catch{changed=true;}
if(changed){git('add',policyPath,packagePath,installer);git('commit','-m','Prepare V/Win '+version+' [skip-vwin]');execFileSync('git',['push','origin','HEAD:main'],{stdio:'inherit'});}
const commit=git('rev-parse','HEAD');
if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,`version=${version}\nsource_commit=${commit}\n`);
console.log(JSON.stringify({version,sourceCommit:commit,seedVersion:manifest.version}));
