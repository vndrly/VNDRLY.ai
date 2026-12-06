param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$framework=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319'
$wpf=Join-Path $framework 'WPF'
$exe=Join-Path $OutputDirectory 'EmailPresentationTests.exe'
& (Join-Path $framework 'csc.exe') /nologo /target:exe "/out:$exe" /reference:System.dll,System.Core.dll,System.Web.dll,System.Xaml.dll "/reference:$wpf/PresentationFramework.dll" "/reference:$wpf/PresentationCore.dll" "/reference:$wpf/WindowsBase.dll" (Join-Path $PSScriptRoot 'EmailPresentationTests.cs') (Join-Path $PSScriptRoot '../app/EmailPresentation.cs')
if($LASTEXITCODE -ne 0){throw 'Email presentation test build failed'}
& $exe
if($LASTEXITCODE -ne 0){throw 'Email presentation regression failed'}
