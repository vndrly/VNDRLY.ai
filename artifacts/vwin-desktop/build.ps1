param(
    [Parameter(Mandatory=$true)][string]$DependencyDirectory,
    [Parameter(Mandatory=$true)][string]$OutputDirectory
)
$ErrorActionPreference = 'Stop'
$dependencies = (Resolve-Path -LiteralPath $DependencyDirectory).Path
$output = [IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Force -Path $output | Out-Null
$source = Join-Path $PSScriptRoot 'app'
$framework = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319'
$sdk = Join-Path $dependencies 'WebView2Sdk/lib/net462'
$references = @('PresentationFramework.dll','PresentationCore.dll','WindowsBase.dll','System.Xaml.dll',
    'System.Printing.dll','ReachFramework.dll','System.Windows.Forms.dll','System.Drawing.dll','UIAutomationTypes.dll','System.Net.Http.dll',
    'System.Web.Extensions.dll','System.Speech.dll','System.Security.dll','System.Device.dll',
    'System.Runtime.dll','System.Runtime.WindowsRuntime.dll','System.Numerics.dll','System.Numerics.Vectors.dll',
    (Join-Path $env:WINDIR 'System32/WinMetadata/Windows.UI.winmd'),
    (Join-Path $env:WINDIR 'System32/WinMetadata/Windows.Foundation.winmd'),
    (Join-Path $sdk 'Microsoft.Web.WebView2.Core.dll'), (Join-Path $sdk 'Microsoft.Web.WebView2.Wpf.dll'))
$arguments = @('/nologo','/target:winexe','/platform:x64',"/out:$(Join-Path $output 'GlassWidget.exe')",
    "/lib:$(Join-Path $framework 'WPF')", "/win32manifest:$(Join-Path $source 'GlassWidget.manifest')",
    "/win32icon:$(Join-Path $source 'V-WIN.ico')")
foreach ($reference in $references) { $arguments += "/reference:$reference" }
foreach ($resource in @('AskV_Colorize.png','GlassWindow.xaml','VndrlySphereMask.png','VndrlyLogo.png','WorkspaceControls.js')) {
    $arguments += "/resource:$(Join-Path $source $resource),$resource"
}
$arguments += @(Get-ChildItem -LiteralPath $source -Filter '*.cs' -File | ForEach-Object FullName)
& (Join-Path $framework 'csc.exe') @arguments
if ($LASTEXITCODE -ne 0) { throw 'V/WIN desktop build failed.' }
foreach ($file in @('V-WIN-Media.exe','V-WIN.ico','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll','WebView2Loader.dll')) {
    Copy-Item -LiteralPath (Join-Path $dependencies $file) -Destination $output
}
if (!(Test-Path -LiteralPath (Join-Path $output 'NativeVideo'))) { Copy-Item -LiteralPath (Join-Path $dependencies 'NativeVideo') -Destination $output -Recurse }
New-Item -ItemType Directory -Force -Path (Join-Path $output 'WebView2Sdk') | Out-Null
Copy-Item -LiteralPath (Join-Path $dependencies 'WebView2Sdk/LICENSE.txt') -Destination (Join-Path $output 'WebView2Sdk/LICENSE.txt')
Write-Output "Built V/WIN desktop distribution: $output"
