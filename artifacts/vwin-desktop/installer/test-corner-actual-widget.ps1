param([Parameter(Mandatory=$true)][string]$AssemblyPath,[Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
$output=[IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Force -Path $output | Out-Null
$framework=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319'
$exe=Join-Path $output 'CornerActualWidgetTests.exe'
& (Join-Path $framework 'csc.exe') /nologo /target:exe "/out:$exe" "/lib:$framework/WPF" '/reference:PresentationFramework.dll,PresentationCore.dll,WindowsBase.dll,System.Xaml.dll,System.Drawing.dll' (Join-Path $PSScriptRoot 'CornerActualWidgetTests.cs')
if($LASTEXITCODE -ne 0){throw 'Actual widget corner test did not compile'}
# Loads GlassWidget constructors only. Never invokes application Main, WorkHubDesk,
# session restore/save, sign-in, networking, or the installed running V/WIN.
& $exe ([IO.Path]::GetFullPath($AssemblyPath)) $output
if($LASTEXITCODE -ne 0){throw 'Actual widget corner lifecycle tests failed'}
