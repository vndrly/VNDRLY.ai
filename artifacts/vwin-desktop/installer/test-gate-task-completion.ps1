param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$exe=Join-Path ([IO.Path]::GetFullPath($OutputDirectory)) 'GateTaskCompletionTests.exe'
& (Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe') /nologo /target:exe "/out:$exe" (Join-Path $PSScriptRoot '../app/GateTaskCompletion.cs') (Join-Path $PSScriptRoot 'GateTaskCompletionTests.cs')
if($LASTEXITCODE -ne 0){throw 'Gate completion harness build failed'}
& $exe
if($LASTEXITCODE -ne 0){throw 'Gate completion receipt checks failed'}
