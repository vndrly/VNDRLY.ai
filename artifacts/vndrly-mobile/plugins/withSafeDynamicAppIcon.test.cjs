const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {installSafeIconModule} = require("./withSafeDynamicAppIcon");

function fixture(t, contents) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vndrly-safe-icon-"));
  const pkg = path.join(root, "node_modules", "expo-dynamic-app-icon");
  fs.mkdirSync(path.join(pkg, "ios"), {recursive: true});
  fs.writeFileSync(path.join(pkg, "package.json"), '{"name":"expo-dynamic-app-icon","version":"1.2.0"}');
  const file = path.join(pkg, "ios", "ExpoDynamicAppIconModule.swift");
  fs.writeFileSync(file, contents);
  t.after(() => {
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith("vndrly-safe-icon-"));
    fs.rmSync(root, {recursive: true, force: true});
  });
  return {root, file};
}

test("prebuild replaces the installed unsafe module with public main-queue UIKit calls", t => {
  const {root, file} = fixture(t, 'Name("ExpoDynamicAppIcon")\nunsafeBitCast(privateImplementation)');
  installSafeIconModule(root);
  const source = fs.readFileSync(file, "utf8");
  assert.match(source, /AsyncFunction\("setAppIconSafely"\)/);
  assert.match(source, /DispatchQueue\.main\.async/);
  assert.match(source, /app\.setAlternateIconName\(target\)/);
  assert.match(source, /name == "DEFAULT" \? nil : name/);
  assert.match(source, /app\.alternateIconName != target/);
  assert.match(source, /promise\.reject\("ERR_APP_ICON"/);
  assert.doesNotMatch(source, /unsafeBitCast|NSSelectorFromString|_setAlternateIconName/);
  installSafeIconModule(root);
  assert.equal(fs.readFileSync(file, "utf8"), source);
});

test("unrecognized native source is refused without overwriting it", t => {
  const {root, file} = fixture(t, "another native module");
  assert.throws(() => installSafeIconModule(root), /Unexpected native icon module/);
  assert.equal(fs.readFileSync(file, "utf8"), "another native module");
});
