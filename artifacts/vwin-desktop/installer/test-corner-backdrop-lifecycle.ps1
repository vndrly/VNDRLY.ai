param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
$output=[IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Force -Path $output | Out-Null
$framework=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319'
$exe=Join-Path $output 'CornerBackdropLifecycleTests.exe'
& (Join-Path $framework 'csc.exe') /nologo /target:exe "/out:$exe" "/lib:$framework/WPF" '/reference:PresentationFramework.dll,PresentationCore.dll,WindowsBase.dll,System.Xaml.dll,System.Drawing.dll,System.Runtime.dll,System.Runtime.WindowsRuntime.dll,System.Numerics.dll,System.Numerics.Vectors.dll' "/reference:$env:WINDIR/System32/WinMetadata/Windows.UI.winmd" "/reference:$env:WINDIR/System32/WinMetadata/Windows.Foundation.winmd" (Join-Path $PSScriptRoot 'CornerBackdropLifecycleTests.cs') (Join-Path $PSScriptRoot '../app/ClippedGlassBackdrop.cs')
if($LASTEXITCODE -ne 0){throw 'Composition corner probe did not compile'}
& $exe $output
if($LASTEXITCODE -ne 0){throw 'Composition corner probe failed'}


& (Join-Path $PSScriptRoot 'test-corner-production-captures.ps1') -OutputDirectory $output
