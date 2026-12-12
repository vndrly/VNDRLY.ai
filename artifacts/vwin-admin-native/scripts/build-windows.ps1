param([string]$OutputDirectory = '', [ValidateSet('Debug','Release')][string]$Configuration='Release')
$ErrorActionPreference='Stop'
$appRoot=Split-Path $PSScriptRoot -Parent
$packageVersion=(Get-Content -LiteralPath (Join-Path $appRoot 'package.json') -Raw|ConvertFrom-Json).version
if($packageVersion -notmatch '^\d{4}\.\d{1,2}\.\d{1,2}\.\d+$'){throw 'A four-part native package version is required.'}
$vswhere=Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio/Installer/vswhere.exe'
$visualStudio=& $vswhere -latest -products '*' -version '[18.0,19.0)' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if(-not $visualStudio){throw 'RNW 0.85 requires Visual Studio 2026 with C++ tools; use the build-vwin-admin Windows runner.'}
if(-not (& dotnet --list-sdks | Select-String '^10\.')){throw 'RNW 0.85 requires .NET 10 SDK.'}
$msbuild=Join-Path $visualStudio 'MSBuild/Current/Bin/MSBuild.exe'
$kits=Join-Path ${env:ProgramFiles(x86)} 'Windows Kits/10'
$windowsSdk=Get-ChildItem -LiteralPath (Join-Path $kits 'Include') -Directory | Where-Object {$_.Name -match '^10\.0\.[0-9]+\.0$' -and [version]$_.Name -ge [version]'10.0.22621.0' -and (Test-Path -LiteralPath (Join-Path $_.FullName 'um/Windows.h')) -and (Test-Path -LiteralPath (Join-Path $kits ('Lib/'+$_.Name+'/um/x64/kernel32.lib')))} | Sort-Object {[version]$_.Name} -Descending | Select-Object -First 1
if(-not $windowsSdk){throw 'RNW Fabric requires a complete installed Windows SDK 10.0.22621.0 or newer.'}
$windowsSdkVersion=$windowsSdk.Name
Write-Output "Building RNW with Windows SDK $windowsSdkVersion and Visual Studio $visualStudio"

Push-Location $appRoot
try {
  & corepack pnpm exec react-native autolink-windows --sln windows/VWinAdmin.sln --proj windows/VWinAdmin/VWinAdmin.vcxproj
  if($LASTEXITCODE -ne 0){throw 'Official RNW autolinking failed.'}
  & git diff --exit-code -- windows/VWinAdmin/AutolinkedNativeModules.g.cpp windows/VWinAdmin/AutolinkedNativeModules.g.h windows/VWinAdmin/AutolinkedNativeModules.g.props windows/VWinAdmin/AutolinkedNativeModules.g.targets windows/VWinAdmin.sln
  if($LASTEXITCODE -ne 0){throw 'Commit the official generated autolink changes before building a provenance-verified runtime.'}
  New-Item -ItemType Directory -Force windows/Bundle | Out-Null
  & corepack pnpm run bundle:windows
  if($LASTEXITCODE -ne 0){throw 'Admin JavaScript bundle failed.'}
  # MSBuild's npx fallback can resolve pnpm shims relative to the wrong directory.
  $cliPackage=& node -p "require.resolve('@react-native-community/cli/package.json')"
  if($LASTEXITCODE -ne 0){throw 'Installed React Native CLI could not be resolved.'}
  $cliEntry=Join-Path (Split-Path $cliPackage -Parent) 'build/bin.js'
  if(-not (Test-Path -LiteralPath $cliEntry)){throw 'Installed React Native CLI entry point is missing.'}
  & $msbuild windows/VWinAdmin.sln /restore /m:2 "/p:Configuration=$Configuration" /p:Platform=x64 /p:Bundle=true /p:AppxPackage=false /p:WindowsPackageType=None /p:WindowsAppSDKSelfContained=true "/p:WindowsTargetPlatformVersion=$windowsSdkVersion" "/p:BundleCommandWorkingDir=$appRoot" "/p:BundleCliCommand=node %22$cliEntry%22 bundle" "/p:AutolinkCommandWorkingDir=$appRoot" "/p:AutolinkCommand=node %22$cliEntry%22 autolink-windows" "/p:CodegenCommandWorkingDir=$appRoot" "/p:CodegenCommand=node %22$cliEntry%22 codegen-windows"
  if($LASTEXITCODE -ne 0){throw 'React Native Windows Admin build failed.'}
  if(-not $OutputDirectory){$OutputDirectory=Join-Path $appRoot 'dist'}
  $built=Get-ChildItem windows -Filter VWinAdminNative.dll -Recurse -File | Where-Object {$_.FullName -notmatch '\\obj\\'} | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if(-not $built){throw 'The native Admin executable was not produced.'}
  $OutputDirectory=[IO.Path]::GetFullPath($OutputDirectory)
  if((Test-Path -LiteralPath $OutputDirectory) -and (Get-ChildItem -LiteralPath $OutputDirectory -Force | Select-Object -First 1)){throw 'Use a fresh Admin runtime output directory to prevent stale packaged files.'}
  New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
  Get-ChildItem -LiteralPath $built.DirectoryName | Where-Object {$_.Name -notmatch '\.(pdb|lib|exp|ilk|obj|tlog)$'} | Copy-Item -Destination $OutputDirectory -Recurse -Force
  Copy-Item windows/Bundle -Destination $OutputDirectory -Recurse -Force
  Copy-Item (Join-Path $appRoot 'node_modules/react-native-windows/LICENSE') (Join-Path $OutputDirectory 'ReactNativeWindows-LICENSE.txt')
  Copy-Item (Join-Path $appRoot 'node_modules/react-native/LICENSE') (Join-Path $OutputDirectory 'ReactNative-LICENSE.txt')
  $repoRoot=(Resolve-Path -LiteralPath (Join-Path $appRoot '../..')).Path
  $inputScopes=@('artifacts/vwin-admin-native','artifacts/vwin-desktop/app','artifacts/vwin-desktop/build.ps1','artifacts/vwin-desktop/installer/build.ps1','artifacts/vwin-desktop/installer/Setup.cs','.github/workflows/build-vwin-admin.yml','package.json','pnpm-lock.yaml','pnpm-workspace.yaml','lib/form1099/src','lib/db/src/sales-tax','lib/db/src/ticket-tax-preview.ts','lib/ticket-nudge-ui/src','lib/api-zod/src/ticket-labor-finalization.ts','lib/platform-eula/src','artifacts/vndrly/src/lib/csv.ts','artifacts/vndrly/src/lib/gps-timeline-csv.ts','artifacts/vndrly/src/lib/proof-packet.ts')
  $inputFiles=@(& git -C $repoRoot ls-files -- @inputScopes) | Where-Object {$_ -notmatch '(\.test\.[^/]+$|/README\.md$|/\.gitignore$)' } | Sort-Object -Unique
  $inputs=@($inputFiles | ForEach-Object {[ordered]@{path=$_;sha256=(Get-FileHash -LiteralPath (Join-Path $repoRoot $_) -Algorithm SHA256).Hash.ToLowerInvariant()}})
  $inputJson=ConvertTo-Json -InputObject $inputs -Depth 4 -Compress
  $algorithm=[Security.Cryptography.SHA256]::Create()
  try{$inputHash=[BitConverter]::ToString($algorithm.ComputeHash([Text.Encoding]::UTF8.GetBytes($inputJson))).Replace('-','').ToLowerInvariant()}finally{$algorithm.Dispose()}
  [ordered]@{sourceCommit=(& git -C $repoRoot rev-parse HEAD);manifestHash=$inputHash;files=$inputs;windowsSdk=$windowsSdkVersion;visualStudio=(& $vswhere -latest -products '*' -version '[18.0,19.0)' -property installationVersion);dotnet=(& dotnet --version)} | ConvertTo-Json -Depth 6 | Set-Content (Join-Path $OutputDirectory 'build-input-manifest.json')
  $sourceProof=Get-ChildItem $OutputDirectory -File -Recurse | ForEach-Object {[ordered]@{path=[IO.Path]::GetRelativePath($OutputDirectory,$_.FullName);sha256=(Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()}}
  [ordered]@{version=$packageVersion;runtime='react-native-windows@0.85.0';windowsSdk=$windowsSdkVersion;reactNative='0.85.3';sourceCommit=(& git rev-parse HEAD);files=$sourceProof} | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $OutputDirectory 'runtime-proof.json')
  $diagnostics=Join-Path $appRoot 'diagnostics'
  if(Test-Path -LiteralPath $diagnostics){throw 'Use a fresh diagnostics output directory.'}
  New-Item -ItemType Directory -Path $diagnostics | Out-Null
  Get-ChildItem -LiteralPath $OutputDirectory -File -Recurse | Where-Object {$_.Name -eq 'VWinAdminNative.dll' -or $_.Extension -notin @('.dll','.winmd')} | ForEach-Object {$relative=[IO.Path]::GetRelativePath($OutputDirectory,$_.FullName);$destination=Join-Path $diagnostics $relative;New-Item -ItemType Directory -Force -Path (Split-Path $destination -Parent) | Out-Null;Copy-Item -LiteralPath $_.FullName -Destination $destination}
  Copy-Item -LiteralPath (Join-Path $built.DirectoryName 'VWinAdminNative.pdb') -Destination $diagnostics
  $mt=Join-Path $kits ('bin/'+$windowsSdkVersion+'/x64/mt.exe')
  $embeddedManifest=Join-Path $diagnostics 'native-component.manifest'
  & $mt ("-inputresource:"+$built.FullName+';#2') ("-out:"+$embeddedManifest) -nologo
  if($LASTEXITCODE -ne 0){throw 'The native DLL must embed its WinRT activation manifest in resource 2.'}
  $manifestText=Get-Content -LiteralPath $embeddedManifest -Raw
  foreach($requiredClass in @('Microsoft.UI.Dispatching.DispatcherQueueController','Microsoft.UI.Composition.Compositor')){if(!$manifestText.Contains($requiredClass)){throw ('Missing native activation registration: '+$requiredClass)}}
} finally {Pop-Location}
