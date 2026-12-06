# V/WIN Windows installer

The Gate Change Over navigation button downloads the complete Windows desktop
package from this repository's `vwin-2026.12.05.8` release, with its accompanying
voice, calling and video dependencies.
It does not replace the desktop app with the browser-only V/WIN route.

Run `VWIN-Setup-2026.12.05.8.exe`, then choose **Install**. Setup places a verified
copy under `%LOCALAPPDATA%\Programs\VNDRLY\VWIN` and creates Desktop and Start menu
shortcuts for the current Windows user. Existing VNDRLY sign-in and settings are
kept in their existing locations and are not included in the download.

Requirements: Windows 10 version 1809 or newer / Windows 11 x64 with .NET Framework 4.7.2 or newer. Internet access
is required for VNDRLY and, if missing, installation of Microsoft WebView2 Runtime.
Setup bundles Microsoft's signed WebView2 bootstrapper and checks for an existing
runtime before running it. The V/WIN setup executable itself is currently unsigned;
Windows may show a publisher or SmartScreen warning. Setup does not change Windows
security settings.

The Ask V panel has a round update control centered above the talk button. Its
neutral inset state remains clickable to check now; the branded state offers a
verified update and restart. The control is twenty percent transparent. The app
checks the public `release.json` on startup and every four hours. Local edits do
not notify users: publish and verify the installer and app-update ZIP first, then
commit their version, exact URLs, sizes and SHA-256 values to the manifest. Keep
the app's CurrentVersion and package versions identical. Never point the manifest
at draft or unverified downloads.

Update downloads complete and verify before the app closes. Worker-equipped
clients download the application ZIP, not the full installer. The small installed
worker verifies it again, stages it before stopping the exact requesting process,
activates the replacement under the existing install root, refreshes shortcuts
and Windows Installed apps registration, and reopens V/WIN. Version folders keep
the previous application available for rollback; user settings stay in their
existing location. Older clients use the installer once to acquire the worker.
The package worker never installs prerequisites; missing WebView2 requires the
normal installer. A per-user/session mutex prevents duplicate app instances.

Minimize is beside Fullscreen. AskV and YouTube text fields share the regular
button background. The larger white waveform and listening ring are appearance changes;
existing capture, automatic end-of-speech and optional manual finish are preserved.
The sign-in screen and top-left V/WIN header include the canonical VNDRLY logo.
The header places Ask V, YouTube and Spotify beside the company label, with
equal pill widths six pixels wider than the widest previous button and equally
sized icons. Conversation and normal Media panes share a 390-DIP default width.
Anchored Media shares the workspace owner stack;
detached Media stays independent without enabling global Topmost.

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
  -OutputDirectory .local\vwin-installer -Version 2026.12.05.8
```

The output includes an installer, SHA-256 sidecar and package manifest. Verify its
embedded payload into a new temporary directory without installing prerequisites,
writing shortcuts or launching the application:

```powershell
VWIN-Setup-2026.12.05.8.exe --verify-payload C:\temporary\new-folder
VWIN-Setup-2026.12.05.8.exe --verify-install-layout C:\temporary\new-install-root
```

The second command exercises the same verified staging and atomic directory
publication used by installation. Running it again checks the existing version.

Native routing regression harness: compile app/AskVNavigationIntent.cs together with installer/InspectAskVRoutingTests.cs using the command in that test file. It uses synthetic requests, requires no provider credentials or database, and does not run voice capture or the installed app.
