param(
    [Parameter(Mandatory=$true)][string]$ApplicationDirectory,
    [Parameter(Mandatory=$true)][string]$OutputDirectory,
    [string]$Version = '2026.12.15.1',
    [string]$WebViewBootstrapper
)
$ErrorActionPreference = 'Stop'
if ($Version -notmatch '^\d{4}\.\d{1,2}\.\d{1,2}\.\d+$') { throw 'A four-part release version is required.' }
$application = (Resolve-Path -LiteralPath $ApplicationDirectory).Path
$output = [IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Force -Path $output | Out-Null
$stage = Join-Path $output ('payload-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
# Explicit allowlist: never package session files, credentials, caches or backups.
$files = @('GlassWidget.exe','V-WIN-Media.exe','Microsoft.Web.WebView2.Core.dll',
    'Microsoft.Web.WebView2.Wpf.dll','WebView2Loader.dll','V-WIN.ico')
foreach ($name in $files) { Copy-Item -LiteralPath (Join-Path $application $name) -Destination $stage }
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
& $compiler /nologo /target:winexe /platform:x64 /define:UNINSTALLER_ONLY "/out:$(Join-Path $stage 'V-WIN-Uninstall.exe')" "/win32icon:$(Join-Path $application 'V-WIN.ico')" /reference:System.Windows.Forms.dll,System.Drawing.dll,System.IO.Compression.dll,System.IO.Compression.FileSystem.dll,Microsoft.CSharp.dll (Join-Path $PSScriptRoot 'Setup.cs')
if ($LASTEXITCODE -ne 0) { throw 'Uninstaller compilation failed.' }
& $compiler /nologo /target:winexe /platform:x64 /define:UPDATER_ONLY "/out:$(Join-Path $stage 'V-WIN-Update.exe')" "/win32icon:$(Join-Path $application 'V-WIN.ico')" /reference:System.Windows.Forms.dll,System.Drawing.dll,System.IO.Compression.dll,System.IO.Compression.FileSystem.dll,Microsoft.CSharp.dll (Join-Path $PSScriptRoot 'Setup.cs')
if ($LASTEXITCODE -ne 0) { throw 'App updater compilation failed.' }

# Distinct action icons share the V mark, with blue for update and red for uninstall.
Add-Type -AssemblyName System.Drawing
foreach ($action in @(@('Update',50,96,205),@('Uninstall',190,61,64))) {
    $bitmap = [Drawing.Bitmap]::new(64,64)
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $brush = [Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Point]::new(0,0),[Drawing.Point]::new(0,64),[Drawing.Color]::FromArgb(255,[int]$action[1],[int]$action[2],[int]$action[3]),[Drawing.Color]::FromArgb(255,[int]($action[1]*.55),[int]($action[2]*.55),[int]($action[3]*.55)))
    $graphics.FillEllipse($brush,2,2,60,60)
    $font = [Drawing.Font]::new('Segoe UI',35,[Drawing.FontStyle]::Bold,[Drawing.GraphicsUnit]::Pixel)
    $graphics.DrawString('V',$font,[Drawing.Brushes]::White,15,8)
    $stream = [IO.File]::Create((Join-Path $stage ("V-WIN-"+$action[0]+'.ico')))
    $icon = [Drawing.Icon]::FromHandle($bitmap.GetHicon())
    $icon.Save($stream)
    $stream.Dispose(); $icon.Dispose(); $font.Dispose(); $brush.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
}
Copy-Item -LiteralPath (Join-Path $application 'NativeVideo') -Destination $stage -Recurse
if(!(Test-Path -LiteralPath (Join-Path $application 'VWinAdmin/VWinAdminNative.dll')) -or !(Test-Path -LiteralPath (Join-Path $application 'VWinAdmin/Bundle/index.windows.bundle'))){throw 'The React Native Admin runtime and production bundle are required.'}
Copy-Item -LiteralPath (Join-Path $application 'VWinAdmin') -Destination $stage -Recurse
Copy-Item -LiteralPath (Join-Path $application 'WebView2Sdk/LICENSE.txt') -Destination (Join-Path $stage 'WebView2-LICENSE.txt')
$bootstrapper = Join-Path $stage 'MicrosoftEdgeWebview2Setup.exe'
if ($WebViewBootstrapper) { Copy-Item -LiteralPath (Resolve-Path -LiteralPath $WebViewBootstrapper).Path -Destination $bootstrapper }
else { Invoke-WebRequest -Uri 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $bootstrapper }
$signature = Get-AuthenticodeSignature -LiteralPath $bootstrapper
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') {
    throw 'Microsoft WebView2 bootstrapper signature did not verify.'
}
@'
V/WIN desktop — Windows 10/11 x64
This package contains the desktop executable, WebView2 SDK components, the native
voice/call helper and its FFmpeg video files. WebView2 Runtime is installed only
if missing, using Microsoft's signed online installer. Internet is required for
that prerequisite and for VNDRLY services. No saved credentials are distributed.
FFmpeg is a separate dynamically linked program licensed under LGPL v3; see
NativeVideo/LICENSE.txt. Build/source: https://github.com/BtbN/FFmpeg-Builds
FFmpeg upstream source revision dda796fddf: https://github.com/FFmpeg/FFmpeg
WebView2 SDK: Microsoft.Web.WebView2 1.0.3179.45; see WebView2-LICENSE.txt.
'@ | Set-Content -LiteralPath (Join-Path $stage 'README.txt') -Encoding utf8
$sums = Get-ChildItem -LiteralPath $stage -File -Recurse | Sort-Object FullName | ForEach-Object {
    $relative = [IO.Path]::GetRelativePath($stage, $_.FullName).Replace('\','/')
    (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant() + '  ' + $relative
}
[IO.File]::WriteAllLines((Join-Path $stage 'SHA256SUMS'), $sums, [Text.UTF8Encoding]::new($false))
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = Join-Path $output ('payload-' + [Guid]::NewGuid().ToString('N') + '.zip')
[IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip, [IO.Compression.CompressionLevel]::Optimal, $false)
# Routine updates use the application ZIP, never launch the full installer.
$updateFile = Join-Path $output "VWIN-Update-$Version.zip"
Copy-Item -LiteralPath $zip -Destination $updateFile
$updateSha256 = (Get-FileHash -LiteralPath $updateFile -Algorithm SHA256).Hash.ToLowerInvariant()
$updateBytes = (Get-Item -LiteralPath $updateFile).Length
[IO.File]::WriteAllText("$updateFile.sha256", "$updateSha256  $([IO.Path]::GetFileName($updateFile))`n")
$installer = Join-Path $output "VWIN-Setup-$Version.exe"
$versionFile = Join-Path $output 'version.txt'
[IO.File]::WriteAllText($versionFile, $Version)
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
& $compiler /nologo /target:winexe /platform:x64 "/out:$installer" "/win32icon:$(Join-Path $application 'V-WIN.ico')" "/resource:$zip,payload.zip" "/resource:$versionFile,version.txt" "/resource:$(Join-Path $PSScriptRoot '../app/VndrlyLogo.png'),VndrlyLogo.png" /reference:System.Windows.Forms.dll,System.Drawing.dll,System.IO.Compression.dll,System.IO.Compression.FileSystem.dll,Microsoft.CSharp.dll (Join-Path $PSScriptRoot 'Setup.cs')
if ($LASTEXITCODE -ne 0) { throw 'Installer compilation failed.' }
$hash = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText("$installer.sha256", "$hash  $([IO.Path]::GetFileName($installer))`n")
$proof = [ordered]@{ version=$Version; sourceCommit=(& git -C (Join-Path $PSScriptRoot '../../..') rev-parse HEAD).Trim(); installer=$installer; sha256=$hash; bytes=(Get-Item -LiteralPath $installer).Length; payload=$stage; updateFile=$updateFile; updateSha256=$updateSha256; updateBytes=$updateBytes; bootstrapperSignature=$signature.Status.ToString(); files=$sums }
$proof | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $output 'package-proof.json')
[pscustomobject]$proof | Select-Object installer,sha256,bytes,bootstrapperSignature | ConvertTo-Json
