param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$exe=Join-Path $OutputDirectory 'CallCreationPresentationTests.exe'
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo "/out:$exe" (Join-Path $PSScriptRoot 'CallCreationPresentationTests.cs') (Join-Path $PSScriptRoot '../app/CallCreationState.cs')
if($LASTEXITCODE -ne 0){throw 'Call creation test compile failed'}
& $exe
if($LASTEXITCODE -ne 0){throw 'Call creation regression failed'}
