param([Parameter(Mandatory=$true)][string]$OutputDirectory)
$ErrorActionPreference='Stop'
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null
$framework=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319'
$wpf=Join-Path $framework 'WPF'
$exe=Join-Path $OutputDirectory 'MailboxPagingIntegrationTests.exe'
& "$framework/csc.exe" /nologo "/out:$exe" /reference:System.dll,System.Core.dll,System.Xaml.dll "/reference:$wpf/PresentationFramework.dll" "/reference:$wpf/PresentationCore.dll" "/reference:$wpf/WindowsBase.dll" (Join-Path $PSScriptRoot 'MailboxPagingIntegrationTests.cs') (Join-Path $PSScriptRoot '../app/MailboxPagingSelection.cs') (Join-Path $PSScriptRoot '../app/MailboxPageState.cs') (Join-Path $PSScriptRoot '../app/InboxToolsPresentation.cs')
if($LASTEXITCODE -ne 0){throw 'Mailbox integration build failed'}
& $exe
if($LASTEXITCODE -ne 0){throw 'Mailbox integration regression failed'}
