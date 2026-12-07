param([Parameter(Mandatory=$true)][string]$AssemblyPath,[Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$framework=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$exe=Join-Path ([IO.Path]::GetFullPath($OutputDirectory)) 'GateIntentRoutingTests.exe'
& (Join-Path $framework 'csc.exe') /nologo /target:exe "/out:$exe" (Join-Path $PSScriptRoot 'GateIntentRoutingTests.cs')
if($LASTEXITCODE -ne 0){throw 'Gate intent routing harness build failed'}
& $exe ([IO.Path]::GetFullPath($AssemblyPath))
if($LASTEXITCODE -ne 0){throw 'Gate intent routing checks failed'}
& node (Join-Path $PSScriptRoot 'GateIntentBridgeTests.cjs')
if($LASTEXITCODE -ne 0){throw 'Gate bridge script checks failed'}
