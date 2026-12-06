param([Parameter(Mandatory=$true)][string]$AssemblyPath,[Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$framework=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319';$wpf=Join-Path $framework 'WPF';$exe=Join-Path $OutputDirectory 'CommunicationsTranscriptIntegrationTests.exe'
& "$framework/csc.exe" /nologo /debug /platform:x64 "/out:$exe" /reference:System.dll,System.Core.dll,System.Xaml.dll,System.Net.Http.dll,System.Web.dll,System.Web.Extensions.dll "/reference:$wpf/PresentationFramework.dll" "/reference:$wpf/PresentationCore.dll" "/reference:$wpf/WindowsBase.dll" (Join-Path $PSScriptRoot 'CommunicationsTranscriptIntegrationTests.cs')
if($LASTEXITCODE -ne 0){throw 'Transcript native harness compilation failed'}
& $exe $AssemblyPath
if($LASTEXITCODE -ne 0){throw 'Transcript native integration checks failed'}
