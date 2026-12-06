// Exercise the production WebView handshake against a synthetic registered adapter.
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = readFileSync(resolve(__dirname, '../app/WebWorkspaceDesk.cs'), 'utf8');
const script = source.match(/var start = @"([\s\S]*?)";/)[1].replace(/""/g, '"');
const input = { key: 'synthetic-exact-request', controlId: 'staff-profile-save', value: 'confirm:synthetic-token', page: 'https://vndrly.ai/field-employees' };
const tick = () => new Promise(resolve => setImmediate(resolve));
function start(bridge) {
  const window = {};
  if (bridge) window.__vndrlyAskVStaffControl = bridge;
  const context = vm.createContext({ window, location: { href: input.page }, Promise });
  const started = vm.runInContext(script.replace('JSONVALUE', JSON.stringify(input)), context);
  return { window, context, started };
}
(async () => {
  let finish, called;
  const pending = start((id, value) => { called = [id, value]; return new Promise(resolve => { finish = resolve; }); });
  assert.equal(pending.started, true);
  await tick();
  assert.deepEqual(called, [input.controlId, input.value]);
  assert.equal(pending.window[input.key].pending, true, 'a returned Promise is not a completed save');
  finish({ ok: true, message: 'Synthetic canonical profile and access verified' });
  await tick();
  assert.equal(pending.window[input.key].pending, false);
  assert.equal(pending.window[input.key].result.ok, true);
  const failed = start(async () => { throw new Error('synthetic delayed rejection'); });
  await tick();
  assert.equal(failed.window[input.key].result.ok, false);
  assert.match(failed.window[input.key].result.message, /not verified/);
  assert.equal(start(null).started, false, 'missing registered adapter cannot submit');
  let late;
  const moved = start(() => new Promise(resolve => { late = resolve; }));
  await tick();
  moved.context.location.href = 'https://vndrly.ai/profile';
  late({ ok: true });
  await tick();
  assert.equal(moved.window[input.key].pending, true, 'another page cannot publish success');
  assert.match(source, /webStaffControlRequest != request/);
  assert.match(source, /scope != StaffScope\(await api.Session\(\)\)/);
  const desk = readFileSync(resolve(__dirname, '../app/WorkHubDesk.cs'), 'utf8');
  assert.match(desk, /FocusWebControl\(WorkHubApi.Text\(arguments, "controlId"\), WorkHubApi.Text\(arguments, "value"\)\)/);
  console.log('PASS exact value forwarding; delayed completion/rejection; missing bridge; navigation refusal');
})().catch(error => { console.error(error); process.exitCode = 1; });
