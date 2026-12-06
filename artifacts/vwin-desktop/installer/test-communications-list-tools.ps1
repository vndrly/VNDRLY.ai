param([Parameter(Mandatory=$true)][string]$AssemblyPath,[Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$framework=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319';$exe=Join-Path $OutputDirectory 'CommunicationsListToolsTests.exe'
& (Join-Path $framework 'csc.exe') /nologo /target:exe "/out:$exe" /reference:System.dll,System.Core.dll (Join-Path $PSScriptRoot 'CommunicationsListToolsTests.cs')
if($LASTEXITCODE -ne 0){throw 'Loaded communications test build failed'}
& $exe $AssemblyPath
if($LASTEXITCODE -ne 0){throw 'Loaded communications checks failed'}
