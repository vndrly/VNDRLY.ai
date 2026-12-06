param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Force $OutputDirectory | Out-Null
$exe=Join-Path $OutputDirectory 'NativeTranscriptionTests.exe'
$implementation=Join-Path $PSScriptRoot '../app/NativeTranscriptionStream.cs'
$sources=@((Join-Path $PSScriptRoot 'NativeTranscriptionTests.cs'))
if(Test-Path $implementation){$sources+=$implementation}
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo "/out:$exe" @sources
if($LASTEXITCODE -ne 0){throw 'Native transcription tests build failed'}
& $exe
if($LASTEXITCODE -ne 0){throw 'Native transcription tests failed'}
