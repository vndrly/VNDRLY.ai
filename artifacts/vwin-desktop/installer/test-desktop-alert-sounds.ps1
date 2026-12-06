param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force $OutputDirectory | Out-Null
$exe=Join-Path $OutputDirectory 'DesktopAlertSoundsTests.exe'
$framework=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319'
& "$framework/csc.exe" /nologo "/out:$exe" (Join-Path $PSScriptRoot 'DesktopAlertSoundsTests.cs') (Join-Path $PSScriptRoot '../app/DesktopAlertSounds.cs')
if($LASTEXITCODE -ne 0){throw 'Desktop alert tests build failed'}
& $exe
if($LASTEXITCODE -ne 0){throw 'Desktop alert tests failed'}
$messages=Join-Path $OutputDirectory 'DesktopMessageAlertsTests.exe'
& "$framework/csc.exe" /nologo /reference:System.Net.Http.dll "/out:$messages" (Join-Path $PSScriptRoot 'DesktopMessageAlertsTests.cs') (Join-Path $PSScriptRoot '../app/DesktopAlertSounds.cs') (Join-Path $PSScriptRoot '../app/MessageAlertsDesk.cs')
if($LASTEXITCODE -ne 0){throw 'Desktop message alert tests build failed'}
& $messages
if($LASTEXITCODE -ne 0){throw 'Desktop message alert tests failed'}
