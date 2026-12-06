param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
$output=[IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Force -Path $output | Out-Null
$compiler=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$framework=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/WPF'
$executable=Join-Path $output 'CornerBackdropProbe.exe'
$source=Join-Path $PSScriptRoot 'CornerBackdropProbe.cs'
& $compiler /nologo /target:exe "/out:$executable" "/lib:$framework" '/reference:PresentationFramework.dll,PresentationCore.dll,WindowsBase.dll,System.Xaml.dll,System.Drawing.dll' $source
if($LASTEXITCODE -ne 0){throw 'Corner backdrop probe did not compile'}
# Creates and closes only its own checkerboard and glass probe windows.
# Modes: current, reversed initialization, explicit DWM blur region,
# nonlayered extended glass, acrylic, host backdrop.
& $executable $output
if($LASTEXITCODE -ne 0){throw 'Corner backdrop probe failed'}
