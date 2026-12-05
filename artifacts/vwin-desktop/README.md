# V/WIN Windows installer

The Gate Change Over navigation button downloads the complete Windows desktop
package from this repository's `vwin-2026.12.04` release. This is the December 4
desktop executable, with its accompanying voice, calling and video dependencies.
It does not replace the desktop app with the browser-only V/WIN route.

Run `VWIN-Setup-2026.12.04.exe`, then choose **Install**. Setup places a verified
copy under `%LOCALAPPDATA%\Programs\VNDRLY\VWIN` and creates Desktop and Start menu
shortcuts for the current Windows user. Existing VNDRLY sign-in and settings are
kept in their existing locations and are not included in the download.

Requirements: Windows 10/11 x64 with the Windows .NET Framework. Internet access
is required for VNDRLY and, if missing, installation of Microsoft WebView2 Runtime.
Setup bundles Microsoft's signed WebView2 bootstrapper and checks for an existing
runtime before running it. The V/WIN setup executable itself is currently unsigned;
Windows may show a publisher or SmartScreen warning. Setup does not change Windows
security settings.

The package includes WebView2 SDK license text and the FFmpeg LGPL license beside
the separately loaded FFmpeg executable and DLLs. See the included README for
upstream source references.

## Build and check

Build on Windows using the existing desktop distribution folder. Only explicitly
listed application files and the `NativeVideo` directory are packaged; credentials,
session data, caches and previous executables are excluded.

```powershell
pwsh -File artifacts/vwin-desktop/installer/build.ps1 `
  -ApplicationDirectory C:\path\to\GlassWidget `
  -OutputDirectory .local\vwin-installer
```

The output includes an installer, SHA-256 sidecar and package manifest. Verify its
embedded payload into a new temporary directory without installing prerequisites,
writing shortcuts or launching the application:

```powershell
VWIN-Setup-2026.12.04.exe --verify-payload C:\temporary\new-folder
VWIN-Setup-2026.12.04.exe --verify-install-layout C:\temporary\new-install-root
```

The second command exercises the same verified staging and atomic directory
publication used by installation. Running it again checks the existing version.
