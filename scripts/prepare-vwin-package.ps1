param([Parameter(Mandatory=$true)][string]$SeedManifest,[Parameter(Mandatory=$true)][string]$OutputDirectory,[string]$SeedZip)
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$root=[IO.Path]::GetFullPath($OutputDirectory)
if(Test-Path -LiteralPath $root){throw 'Use a fresh package preparation directory.'}
New-Item -ItemType Directory -Path $root | Out-Null
$manifest=Get-Content -LiteralPath $SeedManifest -Raw | ConvertFrom-Json
if(!$SeedZip){$SeedZip=Join-Path $root 'seed.zip';Invoke-WebRequest -Uri $manifest.updateUrl -OutFile $SeedZip}
if((Get-FileHash -LiteralPath $SeedZip -Algorithm SHA256).Hash.ToLowerInvariant() -ne $manifest.updateSha256){throw 'Published seed package checksum mismatch.'}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$seed=Join-Path $root 'seed'
$archive=[IO.Compression.ZipFile]::OpenRead($SeedZip)
try{foreach($entry in $archive.Entries){$target=[IO.Path]::GetFullPath((Join-Path $seed $entry.FullName));if(!$target.StartsWith($seed.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe seed ZIP entry.'}}}finally{$archive.Dispose()}
[IO.Compression.ZipFile]::ExtractToDirectory($SeedZip,$seed)
foreach($line in Get-Content -LiteralPath (Join-Path $seed 'SHA256SUMS')){
 if($line -notmatch '^([0-9a-f]{64})  (.+)$'){throw 'Invalid seed hash manifest.'}
 $expected=$Matches[1];$candidate=[IO.Path]::GetFullPath((Join-Path $seed $Matches[2]))
 if(!$candidate.StartsWith($seed+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Unsafe seed hash path.'}
 if((Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected){throw 'Seed file hash mismatch.'}
}
$dependencies=Join-Path $root 'dependencies';New-Item -ItemType Directory -Path $dependencies | Out-Null
foreach($name in @('V-WIN.ico','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll','WebView2Loader.dll','MicrosoftEdgeWebview2Setup.exe','NativeVideo')){Copy-Item -LiteralPath (Join-Path $seed $name) -Destination $dependencies -Recurse}
$sdkZip=Join-Path $root 'webview-sdk.zip'
Invoke-WebRequest -Uri 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3179.45/microsoft.web.webview2.1.0.3179.45.nupkg' -OutFile $sdkZip
[IO.Compression.ZipFile]::ExtractToDirectory($sdkZip,(Join-Path $dependencies 'WebView2Sdk'))
foreach($name in @('Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll')){
 if((Get-FileHash -LiteralPath (Join-Path $dependencies $name) -Algorithm SHA256).Hash -ne (Get-FileHash -LiteralPath (Join-Path $dependencies ('WebView2Sdk/lib/net462/'+$name)) -Algorithm SHA256).Hash){throw 'SDK binary does not match the verified installed dependency.'}
}
$seedRuntime=Join-Path $seed 'VWinAdmin';$proof=Get-Content (Join-Path $seedRuntime 'runtime-proof.json') -Raw | ConvertFrom-Json
$inputs=Get-Content (Join-Path $seedRuntime 'build-input-manifest.json') -Raw | ConvertFrom-Json
$nativeInputs=@($inputs.files | Where-Object {$_.path.StartsWith('artifacts/vwin-admin-native/windows/') -or $_.path -in @('pnpm-lock.yaml','package.json')})
$tracked=@(& git -C $repo ls-files -- artifacts/vwin-admin-native/windows) | Where-Object {$_ -notmatch '(\.test\.[^/]+$|/README\.md$|/\.gitignore$)'}
$reuse=$nativeInputs.Count -gt 0
# Git blob identity avoids treating checkout-only CRLF changes as native changes.
& git -C $repo diff --quiet $inputs.sourceCommit HEAD -- artifacts/vwin-admin-native/windows package.json pnpm-lock.yaml
if($LASTEXITCODE -ne 0){$reuse=$false}
& git -C $repo diff --quiet HEAD -- artifacts/vwin-admin-native/windows package.json pnpm-lock.yaml
if($LASTEXITCODE -ne 0){$reuse=$false}
foreach($file in $tracked){if($file -notin @($nativeInputs.path)){$reuse=$false}}
# Dependency versions must also match; a package-version bump alone does not rebuild C++.
$oldPackage=& git -C $repo show ($inputs.sourceCommit+':artifacts/vwin-admin-native/package.json')
if($LASTEXITCODE -ne 0){$reuse=$false}else{
 $old=$oldPackage | ConvertFrom-Json;$new=Get-Content (Join-Path $repo 'artifacts/vwin-admin-native/package.json') -Raw|ConvertFrom-Json
 if(($old.dependencies|ConvertTo-Json -Compress) -ne ($new.dependencies|ConvertTo-Json -Compress)){$reuse=$false}
}
$runtime=Join-Path $root 'runtime'
if(!$reuse){
 & (Join-Path $repo 'artifacts/vwin-admin-native/scripts/build-windows.ps1') -OutputDirectory $runtime
 if(!$?){throw 'Fresh native runtime build failed.'}
}else{
 New-Item -ItemType Directory -Path $runtime | Out-Null
 Get-ChildItem -LiteralPath $seedRuntime | Where-Object {$_.Name -notin @('Bundle','runtime-proof.json','bundle-input-manifest.json')} | Copy-Item -Destination $runtime -Recurse
 New-Item -ItemType Directory -Path (Join-Path $runtime 'Bundle') | Out-Null
 Push-Location (Join-Path $repo 'artifacts/vwin-admin-native')
 try{& corepack pnpm exec react-native bundle --platform windows --dev false --entry-file index.js --bundle-output (Join-Path $runtime 'Bundle/index.windows.bundle') --assets-dest (Join-Path $runtime 'Bundle') --max-workers 2;if($LASTEXITCODE -ne 0){throw 'Fresh Windows JS bundle failed.'}}finally{Pop-Location}
 $commit=(& git -C $repo rev-parse HEAD).Trim()
 $bundleInputs=@(& git -C $repo ls-files -- artifacts/vwin-admin-native/src artifacts/vwin-admin-native/index.js artifacts/vwin-admin-native/metro.config.js lib/form1099/src)
 $bundleProof=@($bundleInputs|ForEach-Object{[ordered]@{path=$_;sha256=(Get-FileHash -LiteralPath (Join-Path $repo $_) -Algorithm SHA256).Hash.ToLowerInvariant()}})
 [ordered]@{sourceCommit=$commit;files=$bundleProof;nativeInputsVerifiedUnchanged=$nativeInputs}|ConvertTo-Json -Depth 6|Set-Content (Join-Path $runtime 'bundle-input-manifest.json')
 $files=@(Get-ChildItem -LiteralPath $runtime -Recurse -File|ForEach-Object{[ordered]@{path=[IO.Path]::GetRelativePath($runtime,$_.FullName);sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()}})
 $compilerCommit=if($proof.nativeCompilerSourceCommit){$proof.nativeCompilerSourceCommit}else{$proof.sourceCommit}
 [ordered]@{version=$new.version;runtime=$proof.runtime;windowsSdk=$proof.windowsSdk;reactNative=$proof.reactNative;sourceCommit=$commit;bundleSourceCommit=$commit;nativeCompilerSourceCommit=$compilerCommit;nativeInputsVerifiedUnchanged=$true;seedPackageSha256=$manifest.updateSha256;files=$files}|ConvertTo-Json -Depth 6|Set-Content (Join-Path $runtime 'runtime-proof.json')
}
[ordered]@{dependencies=$dependencies;runtime=$runtime;reusedNativeBinaries=$reuse;seedVersion=$manifest.version}|ConvertTo-Json|Set-Content (Join-Path $root 'preparation-proof.json')
Write-Output "Prepared verified Windows dependencies and current Admin bundle; reused unchanged native binaries: $reuse"
