param([Parameter(Mandatory=$true)][string]$AssemblyPath,[Parameter(Mandatory=$true)][string]$AdminRuntimeDirectory,[Parameter(Mandatory=$true)][string]$OutputDirectory,[string]$FixturesPath='', [switch]$CoLocateRuntime,[switch]$Layered,[switch]$ShellToolbar,[ValidateSet('auto','child','popup')][string]$Presentation='auto')
$ErrorActionPreference='Stop'
$output=[IO.Path]::GetFullPath($OutputDirectory)
$runtime=(Resolve-Path -LiteralPath $AdminRuntimeDirectory).Path
New-Item -ItemType Directory -Force -Path $output | Out-Null
$proof=Get-Content -LiteralPath (Join-Path $runtime 'runtime-proof.json') -Raw | ConvertFrom-Json
foreach($entry in $proof.files){$file=[IO.Path]::GetFullPath((Join-Path $runtime $entry.path));if(!$file.StartsWith($runtime.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)){throw 'Invalid runtime proof path.'};if((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -ne $entry.sha256){throw 'Native runtime hash mismatch.'}}
$destination=Join-Path $output 'VWinAdmin'
if(Test-Path -LiteralPath $destination){throw 'Use a fresh probe output directory.'}
Copy-Item -LiteralPath $runtime -Destination $destination -Recurse
$framework=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319'
$wpf=Join-Path $framework 'WPF'
$exe=Join-Path $output 'ReactNativeSurfaceProbe.exe'
$manifest=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../app/GlassWidget.manifest')).Path
$source=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot 'ReactNativeSurfaceProbe.cs')).Path
& (Join-Path $framework 'csc.exe') /nologo /target:winexe /platform:x64 "/out:$exe" "/win32manifest:$manifest" /reference:System.dll,System.Core.dll,System.Xaml.dll,System.Web.Extensions.dll "/reference:$wpf/PresentationFramework.dll" "/reference:$wpf/PresentationCore.dll" "/reference:$wpf/WindowsBase.dll" $source
if($LASTEXITCODE -ne 0){throw 'RNW isolated fixture probe compilation failed.'}
if($CoLocateRuntime){Get-ChildItem -LiteralPath $runtime | Copy-Item -Destination $output -Recurse -Force}
$assembly=(Resolve-Path -LiteralPath $AssemblyPath).Path
$logo=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../app/VndrlyLogo.png')).Path
$proofFolder=Join-Path $output 'proof'
$probeArguments=@(('"'+$assembly+'"'),('"'+$proofFolder+'"'),('"'+$logo+'"'));if($FixturesPath){$probeArguments+='"'+(Resolve-Path -LiteralPath $FixturesPath).Path+'"'}
if(!$FixturesPath){$probeArguments+='"'+(Join-Path $proofFolder 'api-fixtures.json')+'"'};$probeArguments+=$Presentation;if($Layered){$probeArguments+='layered'};if($ShellToolbar){$probeArguments+='toolbar'}
$process=Start-Process -FilePath $exe -ArgumentList $probeArguments -WindowStyle Hidden -PassThru
[ordered]@{probePid=$process.Id;runtimeCommit=$proof.sourceCommit;runtimeVersion=$proof.version;fixtureOnly=$true;productionSessionAccessed=$false;proofDirectory=$proofFolder;controlFile=(Join-Path $proofFolder 'probe-control.json')} | ConvertTo-Json | Set-Content (Join-Path $output 'probe-launch.json')
Get-Content (Join-Path $output 'probe-launch.json')
