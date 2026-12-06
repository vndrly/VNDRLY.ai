param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$source=Get-Content (Join-Path $PSScriptRoot '../app/InboxToolsPresentation.cs') -Raw
$match=[regex]::Match($source,'(?s)internal static class InboxToolsContract.*?\r?\n}')
if(!$match.Success){throw 'Inbox query contract missing'}
$entry=Join-Path $OutputDirectory 'InboxToolsContract.cs'
[IO.File]::WriteAllText($entry,"using System;`nusing System.Collections.Generic;`nusing System.Globalization;`n"+$match.Value)
$exe=Join-Path $OutputDirectory 'InboxToolsPresentationTests.exe'
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo "/out:$exe" (Join-Path $PSScriptRoot 'InboxToolsPresentationTests.cs') $entry
if($LASTEXITCODE -ne 0){throw 'Inbox contract build failed'}
& $exe
if($LASTEXITCODE -ne 0){throw 'Inbox contract regression failed'}
