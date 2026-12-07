param([Parameter(Mandatory=$true)][string]$AssemblyPath,[Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$framework=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319';$wpf=Join-Path $framework 'WPF';$exe=Join-Path $OutputDirectory 'CallsRowsIntegrationTests.exe'
Copy-Item -LiteralPath (Join-Path (Split-Path $AssemblyPath) 'V-WIN-Media.exe') -Destination $OutputDirectory
& "$framework/csc.exe" /nologo /target:exe /platform:x64 "/out:$exe" /reference:System.dll,System.Core.dll,System.Xaml.dll,System.Net.Http.dll,System.Web.Extensions.dll "/reference:$wpf/PresentationFramework.dll" "/reference:$wpf/PresentationCore.dll" "/reference:$wpf/WindowsBase.dll" (Join-Path $PSScriptRoot 'CallsRowsIntegrationTests.cs')
if($LASTEXITCODE -ne 0){throw 'Call rows test compilation failed'}
& $exe $AssemblyPath ([IO.Path]::GetFullPath($OutputDirectory))
if($LASTEXITCODE -ne 0){throw 'Call rows integration failed'}
