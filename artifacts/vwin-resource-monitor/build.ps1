$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$output = Join-Path $root 'bin'
New-Item -ItemType Directory -Force -Path $output | Out-Null
$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$vwin = Get-ChildItem (Join-Path $env:LOCALAPPDATA 'Programs\VNDRLY\VWIN') -Directory |
    Where-Object { Test-Path (Join-Path $_.FullName 'WebView2Loader.dll') } |
    Sort-Object Name -Descending |
    Select-Object -First 1
if (-not $vwin) { throw 'WebView2Loader.dll was not found beside an installed V/WIN.' }
$references = @(
    'PresentationFramework.dll', 'PresentationCore.dll', 'WindowsBase.dll', 'System.Xaml.dll',
    'System.Windows.Forms.dll', 'System.Drawing.dll',
    'System.Runtime.dll', 'System.Runtime.WindowsRuntime.dll', 'System.Numerics.dll', 'System.Numerics.Vectors.dll',
    (Join-Path $env:WINDIR 'System32\WinMetadata\Windows.UI.winmd'),
    (Join-Path $env:WINDIR 'System32\WinMetadata\Windows.Foundation.winmd'),
    (Join-Path $vwin.FullName 'Microsoft.Web.WebView2.Core.dll'),
    (Join-Path $vwin.FullName 'Microsoft.Web.WebView2.Wpf.dll')
)
$arguments = @(
    '/nologo', '/target:winexe', '/platform:x64',
    "/out:$(Join-Path $output 'VWinResourceMonitor.exe')",
    "/lib:$(Join-Path $framework 'WPF')",
    "/win32manifest:$(Join-Path $root 'app.manifest')"
)
foreach ($reference in $references) { $arguments += "/reference:$reference" }
$arguments += (Join-Path $root 'Program.cs')
$arguments += (Join-Path $root 'GlassBackdrop.cs')
& (Join-Path $framework 'csc.exe') @arguments
if ($LASTEXITCODE -ne 0) { throw 'Resource monitor build failed.' }
foreach ($file in @('Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.Wpf.dll', 'WebView2Loader.dll')) {
    Copy-Item -LiteralPath (Join-Path $vwin.FullName $file) -Destination (Join-Path $output $file) -Force
}
Copy-Item -LiteralPath (Join-Path $root 'Window.xaml') -Destination (Join-Path $output 'Window.xaml') -Force
Copy-Item -LiteralPath (Join-Path $root 'www') -Destination (Join-Path $output 'www') -Recurse -Force
Write-Output (Join-Path $output 'VWinResourceMonitor.exe')
