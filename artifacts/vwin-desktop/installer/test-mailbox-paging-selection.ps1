param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$exe=Join-Path $OutputDirectory 'MailboxPagingSelectionTests.exe'
& "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe" /nologo "/out:$exe" (Join-Path $PSScriptRoot 'MailboxPagingSelectionTests.cs') (Join-Path $PSScriptRoot '../app/MailboxPageState.cs')
if($LASTEXITCODE -ne 0){throw 'Mailbox test build failed'}
& $exe
if($LASTEXITCODE -ne 0){throw 'Mailbox regression failed'}
