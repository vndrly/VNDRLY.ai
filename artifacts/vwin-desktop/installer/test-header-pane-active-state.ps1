param([Parameter(Mandatory=$true)][string]$AssemblyPath,[Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$framework=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319';$wpf=Join-Path $framework 'WPF';$exe=Join-Path $OutputDirectory 'HeaderPaneActiveStateTests.exe'
& (Join-Path $framework 'csc.exe') /nologo /target:exe /platform:x64 "/out:$exe" /reference:System.dll,System.Core.dll,System.Xaml.dll "/reference:$wpf/PresentationFramework.dll" "/reference:$wpf/PresentationCore.dll" "/reference:$wpf/WindowsBase.dll" (Join-Path $PSScriptRoot 'HeaderPaneActiveStateTests.cs')
if($LASTEXITCODE -ne 0){throw 'Header pane active-state harness build failed'}
& $exe $AssemblyPath
if($LASTEXITCODE -ne 0){throw 'Header pane active-state checks failed'}
