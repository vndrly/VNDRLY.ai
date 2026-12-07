import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = path.resolve('integrations/chatgpt-plugin');
const identity = 'vndrly-ai';
const manifests = ['plugin.json', '.codex-plugin/plugin.json', '.codex-plugin/.codex-plugin/plugin.json'].map(p => JSON.parse(fs.readFileSync(path.join(root,p),'utf8')));
for (const [index, manifest] of manifests.entries()) {
  assert.equal(manifest.name, index === 0 ? identity : 'dev-6ac4f61e0aac8191b7f7b4fbbc5822b0', 'Preserve the publisher and Codex package identities separately');
  assert.equal(manifest.version, manifests[0].version, 'Manifest versions must agree');
}
assert.equal(JSON.parse(fs.readFileSync(path.join(root,'.app.json'),'utf8')).apps['vndrly-assistant'].id,'asdk_app_6ac4f61e0aac8191b7f7b4fbbc5822b0');

const installed = fs.readdirSync(path.join(root,'skills')).filter(id=>fs.existsSync(path.join(root,'skills',id,'SKILL.md')));
const expected = new Map(installed.map(id=>[id,JSON.parse(fs.readFileSync(path.join(root,'skills',id,'agents/openai.yaml'),'utf8').match(/display_name: (".*")/)[1])]));
assert(expected.size > 0);
for (const manifest of manifests) assert.equal((manifest.interface || manifest.extensions['com.openai'].interface).developerName, 'VNDRLY.ai');
for (const [id,label] of expected) {
  assert(new RegExp('^VNDRLY/[a-z][a-z ]*$').test(label));
  const dir = path.join(root,'skills',id);
  const skill = fs.readFileSync(path.join(dir,'SKILL.md'),'utf8').replace(/\r\n/g,'\n');
  const metadata = fs.readFileSync(path.join(dir,'agents/openai.yaml'),'utf8');
  assert(skill.startsWith(`---\nname: ${id}\n`));
  assert(skill.includes(`# ${label}\n`));
  assert(metadata.includes(`display_name: ${JSON.stringify(label)}`), `Exact user label: ${label}`);
  assert(metadata.includes(`$${id}`));
  assert(!skill.includes('V — VNDRLY workday'));
  assert(fs.statSync(path.join(dir,'references/operations.md')).size > 0);
}

assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'mcp.json'),'utf8')).mcpServers, {'vndrly-assistant':{url:'https://vndrly.ai/api/assistant-connection/mcp',type:'streamable-http'}});
assert.equal(manifests[0].extensions['com.openai'].apps, undefined, 'Publisher root keeps its existing URL-based MCP contract');

assert(manifests[0].extensions['com.openai'].interface.shortDescription.length <= 30);
assert(manifests[0].extensions['com.openai'].interface.defaultPrompt.length <= 3);


console.log(JSON.stringify({version:manifests[0].version,identity,skills:[...expected.values()],result:'passed'}));
