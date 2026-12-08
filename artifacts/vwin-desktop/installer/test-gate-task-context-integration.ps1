param([Parameter(Mandatory=$true)][string]$AssemblyPath,[Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$exe=Join-Path ([IO.Path]::GetFullPath($OutputDirectory)) 'GateTaskContextIntegrationTests.exe'
& (Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe') /nologo /target:exe /platform:x64 "/out:$exe" (Join-Path $PSScriptRoot 'GateTaskContextIntegrationTests.cs')
if($LASTEXITCODE -ne 0){throw 'Gate context integration harness build failed'}
& $exe ([IO.Path]::GetFullPath($AssemblyPath))
if($LASTEXITCODE -ne 0){throw 'Native Gate task context checks failed'}
