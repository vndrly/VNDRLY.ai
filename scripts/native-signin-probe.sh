#!/bin/bash
set -euo pipefail
probe="$RUNNER_TEMP/native-probe"
node scripts/native-signin-proxy.mjs > "$probe/api-proxy.log" 2>&1 &
proxy_pid=$!
trap 'kill "$proxy_pid" 2>/dev/null || true' EXIT
device=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin); print(next(x["udid"] for rows in d["devices"].values() for x in rows if "iPhone" in x["name"]))')
xcrun simctl boot "$device" || xcrun simctl list devices booted | grep -q "$device"
xcrun simctl bootstatus "$device" -b
app=$(find "$probe/AppBuild/Build/Products/Release-iphonesimulator" -maxdepth 1 -name '*.app' -print -quit)
test -n "$app"
xcrun simctl install "$device" "$app"
xcrun simctl spawn "$device" log stream --level debug --style compact --predicate 'processImagePath CONTAINS "vndrly" OR processImagePath CONTAINS "VNDRLY" OR eventMessage CONTAINS "com.vndrly.field"' > "$probe/simulator.log" 2>&1 &
log_pid=$!
trap 'kill "$proxy_pid" "$log_pid" 2>/dev/null || true' EXIT
export NATIVE_PROBE_DIR="$probe"
ruby -rxcodeproj <<'RUBY'
root=ENV.fetch('NATIVE_PROBE_DIR')
project=Xcodeproj::Project.new(File.join(root,'NativeProbe.xcodeproj'))
target=project.new_target(:ui_test_bundle,'SignInProbe',:ios,'15.1')
target.add_file_references([project.main_group.new_file(File.join(ENV.fetch('GITHUB_WORKSPACE'),'scripts/NativeSignInProbe.swift'))])
target.build_configurations.each do |config|
  config.build_settings['PRODUCT_BUNDLE_IDENTIFIER']='com.vndrly.signinprobe'
  config.build_settings['GENERATE_INFOPLIST_FILE']='YES'
  config.build_settings['SWIFT_VERSION']='5.0'
  config.build_settings['CODE_SIGNING_ALLOWED']='NO'
end
project.save
scheme=Xcodeproj::XCScheme.new
scheme.add_build_target(target)
scheme.add_test_target(target)
scheme.save_as(project.path,'SignInProbe',true)
RUBY
xcodebuild build-for-testing -project "$probe/NativeProbe.xcodeproj" -scheme SignInProbe -sdk iphonesimulator -destination "id=$device" -derivedDataPath "$probe/TestBuild" CODE_SIGNING_ALLOWED=NO > "$probe/test-build.log" 2>&1
python3 <<'PY'
import os,pathlib,plistlib,re
root=pathlib.Path(os.environ['NATIVE_PROBE_DIR'])
row=next(x for x in pathlib.Path('docs/canonical-credentials.md').read_text().splitlines() if x.startswith('| `baker@vndrly.com`'))
values=re.findall(r'`([^`]+)`',row)
path=next((root/'TestBuild/Build/Products').glob('*.xctestrun'))
data=plistlib.loads(path.read_bytes())
def patch(value):
    if isinstance(value,dict):
        if 'TestBundlePath' in value:
            value.setdefault('EnvironmentVariables',{}).update(PROBE_USERNAME=values[0],PROBE_PASSWORD=values[1])
        for child in value.values():patch(child)
    elif isinstance(value,list):
        for child in value:patch(child)
patch(data)
path.write_bytes(plistlib.dumps(data))
PY
runfile=$(find "$probe/TestBuild/Build/Products" -name '*.xctestrun' -print -quit)
set +e
xcodebuild test-without-building -xctestrun "$runfile" -destination "id=$device" -resultBundlePath "$probe/SignIn.xcresult" > "$probe/signin-test.log" 2>&1
result=$?
xcrun simctl io "$device" screenshot "$probe/after-signin.png" > /dev/null 2>&1
xcrun simctl spawn "$device" launchctl list > "$probe/processes.log" 2>&1
set -e
python3 <<'PY'
import os,pathlib,re
root=pathlib.Path(os.environ['NATIVE_PROBE_DIR'])
row=next(x for x in pathlib.Path('docs/canonical-credentials.md').read_text().splitlines() if x.startswith('| `baker@vndrly.com`'))
password=re.findall(r'`([^`]+)`',row)[1]
for p in root.glob('*.log'):
    text=p.read_text(errors='replace').replace(password,'[REDACTED]')
    p.write_text(text)
PY
exit "$result"
