param([Parameter(Mandatory=$true)][string]$AssemblyPath,[Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force -Path $OutputDirectory|Out-Null
$framework=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319';$wpf=Join-Path $framework 'WPF';$exe=Join-Path ([IO.Path]::GetFullPath($OutputDirectory)) 'SignInUpdateTests.exe'
& (Join-Path $framework 'csc.exe') /nologo /target:exe /platform:x64 "/out:$exe" /reference:System.dll,System.Core.dll,System.Net.Http.dll,System.Xaml.dll "/reference:$wpf/PresentationFramework.dll" "/reference:$wpf/PresentationCore.dll" "/reference:$wpf/WindowsBase.dll" (Join-Path $PSScriptRoot 'SignInUpdateTests.cs')
if($LASTEXITCODE -ne 0){throw 'Sign-in update fixture compilation failed'}
& $exe (Resolve-Path -LiteralPath $AssemblyPath).Path
if($LASTEXITCODE -ne 0){throw 'Sign-in update fixture checks failed'}
