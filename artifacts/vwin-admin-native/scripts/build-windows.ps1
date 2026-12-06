param([string]$OutputDirectory = '', [ValidateSet('Debug','Release')][string]$Configuration='Release')
$ErrorActionPreference='Stop'
$appRoot=Split-Path $PSScriptRoot -Parent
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
  New-Item -ItemType Directory -Force windows/Bundle | Out-Null
  & corepack pnpm run bundle:windows
  if($LASTEXITCODE -ne 0){throw 'Admin JavaScript bundle failed.'}
  & $msbuild windows/VWinAdmin.sln /restore /m:2 "/p:Configuration=$Configuration" /p:Platform=x64 /p:Bundle=true /p:AppxPackage=false /p:WindowsPackageType=None /p:WindowsAppSDKSelfContained=true "/p:WindowsTargetPlatformVersion=$windowsSdkVersion"
  if($LASTEXITCODE -ne 0){throw 'React Native Windows Admin build failed.'}
  if(-not $OutputDirectory){$OutputDirectory=Join-Path $appRoot 'dist'}
  $built=Get-ChildItem windows -Filter VWinAdmin.exe -Recurse -File | Where-Object {$_.FullName -notmatch '\\obj\\'} | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if(-not $built){throw 'The native Admin executable was not produced.'}
  $OutputDirectory=[IO.Path]::GetFullPath($OutputDirectory)
  if((Test-Path -LiteralPath $OutputDirectory) -and (Get-ChildItem -LiteralPath $OutputDirectory -Force | Select-Object -First 1)){throw 'Use a fresh Admin runtime output directory to prevent stale packaged files.'}
  New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
  Get-ChildItem -LiteralPath $built.DirectoryName | Where-Object {$_.Name -notmatch '\.(pdb|lib|exp|ilk|obj|tlog)$'} | Copy-Item -Destination $OutputDirectory -Recurse -Force
  Copy-Item windows/Bundle -Destination $OutputDirectory -Recurse -Force
  Copy-Item (Join-Path $appRoot 'node_modules/react-native-windows/LICENSE') (Join-Path $OutputDirectory 'ReactNativeWindows-LICENSE.txt')
  Copy-Item (Join-Path $appRoot 'node_modules/react-native/LICENSE') (Join-Path $OutputDirectory 'ReactNative-LICENSE.txt')
  $sourceProof=Get-ChildItem $OutputDirectory -File -Recurse | ForEach-Object {[ordered]@{path=[IO.Path]::GetRelativePath($OutputDirectory,$_.FullName);sha256=(Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()}}
  [ordered]@{version='2026.12.06.7';runtime='react-native-windows@0.85.0';windowsSdk=$windowsSdkVersion;reactNative='0.85.3';sourceCommit=(& git rev-parse HEAD);files=$sourceProof} | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $OutputDirectory 'runtime-proof.json')
} finally {Pop-Location}
