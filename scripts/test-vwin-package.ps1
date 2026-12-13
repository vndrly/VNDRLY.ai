param([Parameter(Mandatory=$true)][string]$ApplicationDirectory,[Parameter(Mandatory=$true)][string]$Dependencies,[Parameter(Mandatory=$true)][string]$Version,[Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
$repo=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$application=(Resolve-Path -LiteralPath $ApplicationDirectory).Path
$output=[IO.Path]::GetFullPath($OutputDirectory)
$tests=Join-Path $output 'tests';New-Item -ItemType Directory -Force -Path $tests|Out-Null
$compiler=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
& $compiler /nologo /target:exe /platform:x64 "/out:$(Join-Path $tests 'UpdateTests.exe')" /reference:System.Web.Extensions.dll (Join-Path $repo 'artifacts/vwin-desktop/app/DesktopUpdatePolicy.cs') (Join-Path $repo 'artifacts/vwin-desktop/installer/UpdateTests.cs')
if($LASTEXITCODE -ne 0){throw 'Updater policy fixture compilation failed.'}
& (Join-Path $tests 'UpdateTests.exe');if($LASTEXITCODE -ne 0){throw 'Updater policy validation failed.'}
& $compiler /nologo /target:exe /platform:x64 "/out:$(Join-Path $tests 'EmbeddedWorkspaceSessionTests.exe')" (Join-Path $repo 'artifacts/vwin-desktop/app/EmbeddedWorkspaceSession.cs') (Join-Path $repo 'artifacts/vwin-desktop/installer/EmbeddedWorkspaceSessionTests.cs')
if($LASTEXITCODE -ne 0){throw 'Embedded workspace session fixtures failed to compile.'}
& (Join-Path $tests 'EmbeddedWorkspaceSessionTests.exe');if($LASTEXITCODE -ne 0){throw 'Embedded workspace session routing failed.'}
node (Join-Path $repo 'artifacts/vwin-desktop/installer/EmbeddedWorkspaceSessionTests.cjs');if($LASTEXITCODE -ne 0){throw 'Embedded workspace session browser guard failed.'}
& (Join-Path $repo 'artifacts/vwin-desktop/installer/test-desktop-manual-update.ps1') -AssemblyPath (Join-Path $application 'GlassWidget.exe') -OutputDirectory $tests
& (Join-Path $repo 'artifacts/vwin-desktop/installer/test-sign-in-update.ps1') -AssemblyPath (Join-Path $application 'GlassWidget.exe') -OutputDirectory $tests
& (Join-Path $repo 'artifacts/vwin-desktop/installer/build.ps1') -ApplicationDirectory $application -OutputDirectory $output -Version $Version -WebViewBootstrapper (Join-Path $Dependencies 'MicrosoftEdgeWebview2Setup.exe')
if(!$?){throw 'Windows package build failed.'}
$installer=Join-Path $output "VWIN-Setup-$Version.exe"
foreach($mode in @('verify-payload','verify-install-layout')){
 $target=Join-Path $output ($mode+'-'+[Guid]::NewGuid().ToString('N'))
 $process=Start-Process -FilePath $installer -WindowStyle Hidden -ArgumentList @("--$mode",('"'+$target+'"')) -Wait -PassThru
 if($process.ExitCode -ne 0){throw "Windows $mode failed."}
}
Write-Output 'Verified installer payload and atomic in-place installation layout; no real settings, shortcuts, app process or database touched.'
