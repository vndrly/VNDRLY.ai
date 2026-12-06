param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$framework=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319'
$wpf=Join-Path $framework 'WPF'
$exe=Join-Path $OutputDirectory 'MeetingCreationTests.exe'
& (Join-Path $framework 'csc.exe') /nologo /target:exe /define:VWIN_MEETING_RULES_ONLY "/out:$exe" /reference:System.dll,System.Core.dll "/reference:$wpf/PresentationFramework.dll" "/reference:$wpf/PresentationCore.dll" "/reference:$wpf/WindowsBase.dll" (Join-Path $PSScriptRoot 'MeetingCreationTests.cs') (Join-Path $PSScriptRoot '../app/MeetingCreationPresentation.cs')
if($LASTEXITCODE -ne 0){throw 'Meeting creation test build failed'}
& $exe
if($LASTEXITCODE -ne 0){throw 'Meeting creation regression failed'}
