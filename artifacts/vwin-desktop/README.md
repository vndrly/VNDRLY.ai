# V/WIN Windows installer

The Gate Change Over navigation button downloads the complete Windows desktop
package from this repository's `vwin-2026.12.05.3` release, with its accompanying
voice, calling and video dependencies.
It does not replace the desktop app with the browser-only V/WIN route.

Run `VWIN-Setup-2026.12.05.3.exe`, then choose **Install**. Setup places a verified
copy under `%LOCALAPPDATA%\Programs\VNDRLY\VWIN` and creates Desktop and Start menu
shortcuts for the current Windows user. Existing VNDRLY sign-in and settings are
kept in their existing locations and are not included in the download.

Requirements: Windows 10/11 x64 with the Windows .NET Framework. Internet access
is required for VNDRLY and, if missing, installation of Microsoft WebView2 Runtime.
Setup bundles Microsoft's signed WebView2 bootstrapper and checks for an existing
runtime before running it. The V/WIN setup executable itself is currently unsigned;
Windows may show a publisher or SmartScreen warning. Setup does not change Windows
security settings.

The AskV panel has a round update control above its input. Gray means no published
newer version is available; blue offers a verified update and restart. The app
checks the public `release.json` on startup and every four hours. Local edits do
not notify users: publish the installer first, then commit its version, exact URL,
size and SHA-256 to the manifest. Keep the app's CurrentVersion and installer
version identical. Never point the manifest at a draft or unverified installer.

Update downloads complete and verify before the app closes. The installer waits
for the requesting V/WIN process to exit, installs into a separate verified version
directory, refreshes Desktop/Start menu shortcuts and starts the replacement. An
installation failure attempts to reopen the previous version. A per-user/session
mutex prevents later copies from creating duplicate app instances.

Minimize is beside Fullscreen. AskV and YouTube text fields share the regular
button background. The round microphone and listening ring are appearance changes;
existing capture, automatic end-of-speech and optional manual finish are preserved.
The sign-in screen and top-left V/WIN header include the canonical VNDRLY logo.

The package includes WebView2 SDK license text and the FFmpeg LGPL license beside
the separately loaded FFmpeg executable and DLLs. See the included README for
upstream source references.

## Build and check

Build on Windows using the existing desktop distribution folder. Only explicitly
listed application files and the `NativeVideo` directory are packaged; credentials,
session data, caches and previous executables are excluded.

```powershell
pwsh -File artifacts/vwin-desktop/build.ps1 `
  -DependencyDirectory C:\path\to\GlassWidget `
  -OutputDirectory .local\vwin-app
pwsh -File artifacts/vwin-desktop/installer/build.ps1 `
  -ApplicationDirectory .local\vwin-app `
  -OutputDirectory .local\vwin-installer -Version 2026.12.05.3
```

The output includes an installer, SHA-256 sidecar and package manifest. Verify its
embedded payload into a new temporary directory without installing prerequisites,
writing shortcuts or launching the application:

```powershell
VWIN-Setup-2026.12.05.3.exe --verify-payload C:\temporary\new-folder
VWIN-Setup-2026.12.05.3.exe --verify-install-layout C:\temporary\new-install-root
```

The second command exercises the same verified staging and atomic directory
publication used by installation. Running it again checks the existing version.

Native routing regression harness: compile app/AskVNavigationIntent.cs together with installer/InspectAskVRoutingTests.cs using the command in that test file. It uses synthetic requests, requires no provider credentials or database, and does not run voice capture or the installed app.
