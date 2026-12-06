param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$source=Get-Content (Join-Path $PSScriptRoot '../app/CommunicationsTranscriptPresentation.cs') -Raw -ErrorAction Stop
$projection=[regex]::Match($source,'(?s)internal static class AvailableTranscriptProjection.*?\r?\n}')
if(!$projection.Success){throw 'Transcript projection missing'}
$entry=Join-Path $OutputDirectory 'AvailableTranscriptProjection.cs'
[IO.File]::WriteAllText($entry,"using System;`nusing System.Collections.Generic;`nusing System.Linq;`n"+$projection.Value)
$exe=Join-Path $OutputDirectory 'CommunicationsTranscriptProjectionTests.exe'
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo "/out:$exe" (Join-Path $PSScriptRoot 'CommunicationsTranscriptProjectionTests.cs') $entry
if($LASTEXITCODE -ne 0){throw 'Transcript projection build failed'}
& $exe
if($LASTEXITCODE -ne 0){throw 'Transcript projection regression failed'}
