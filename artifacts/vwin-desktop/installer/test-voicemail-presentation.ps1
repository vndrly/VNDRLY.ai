param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$state=Join-Path $OutputDirectory 'VoicemailPlaybackState.cs'
$text=Get-Content (Join-Path $PSScriptRoot '../app/VoicemailPresentation.cs') -Raw
$match=[regex]::Match($text,'(?s)internal sealed class VoicemailPlaybackState.*?\r?\n}')
if(!$match.Success){throw 'Inline playback state missing'}
[IO.File]::WriteAllText($state,"using System;`n"+$match.Value)
$exe=Join-Path $OutputDirectory 'VoicemailPresentationTests.exe'
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo "/out:$exe" (Join-Path $PSScriptRoot 'VoicemailPresentationTests.cs') $state (Join-Path $PSScriptRoot '../app/VoicemailDraftState.cs')
if($LASTEXITCODE -ne 0){throw 'Test compilation failed'}
& $exe (Join-Path $PSScriptRoot '../app/CallDesk.cs')
if($LASTEXITCODE -ne 0){throw 'Voicemail presentation regression failed'}
