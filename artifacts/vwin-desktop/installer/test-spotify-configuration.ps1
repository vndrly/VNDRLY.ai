param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
$output=[IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Path $output -Force | Out-Null
$source=Join-Path $PSScriptRoot '../app'
$text=Get-Content -LiteralPath (Join-Path $source 'SpotifyMediaDesk.cs') -Raw
$match=[regex]::Match($text,'(?s)private static string SpotifyClientId\(\)\s*\{.*?\r?\n    \}')
if(!$match.Success){throw 'Spotify configuration entry point was not found'}
$method=$match.Value.Replace('Environment.GetEnvironmentVariable','TestSpotifyEnvironment.GetEnvironmentVariable')
$entry=Join-Path $output 'SpotifyConfigurationEntry.cs'
[IO.File]::WriteAllText($entry,"using System;`ninternal sealed partial class WorkHubDesk {`n$method`n}")
$files=@((Join-Path $PSScriptRoot 'SpotifyConfigurationTests.cs'),$entry)
$configuration=Join-Path $source 'SpotifyClientConfiguration.cs'
if(Test-Path -LiteralPath $configuration){$files+=$configuration}
$testExe=Join-Path $output 'SpotifyConfigurationTests.exe'
& (Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe') /nologo /target:exe "/out:$testExe" $files
if($LASTEXITCODE -ne 0){throw 'Spotify configuration test build failed'}
& $testExe
if($LASTEXITCODE -ne 0){throw 'Spotify configuration regression failed'}
