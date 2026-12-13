# V/WIN Windows installer

The SiteCom navigation button downloads the last verified Windows desktop
package advertised by `release.json`, with its accompanying
voice, calling and video dependencies.
It does not replace the desktop app with the browser-only V/WIN route.

Run the published `VWIN-Setup-<version>.exe`, then choose **Install**. Setup places a verified
copy under `%LOCALAPPDATA%\Programs\VNDRLY\VWIN` and creates Desktop and Start menu
shortcuts for the current Windows user. Existing VNDRLY sign-in and settings are
kept in their existing locations and are not included in the download.

The RNW Admin build config targets Windows build 18362 (Windows 10 version 1903)
or newer, x64; the retained WPF shell requires .NET Framework 4.7.2 or newer.
This configured minimum is not a claim of runtime testing on the oldest Windows release. Internet access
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

## Automatic package publication

`publish-vwin.yml` runs on main when Windows app, installer, native Admin, media or shared runtime inputs change. It builds and publishes both the installer and in-place update ZIP. The native binary runtime is reused only when its tracked native inputs and dependency versions match the verified previous package; the Admin JavaScript bundle is always rebuilt from current source. Native changes use the established VS2026 builder.

The workflow verifies installer staging, upgrade layout, updater policy and public download hashes before advancing `release.json`. It then republishes the website's installer button. Failed builds or uploads leave installed clients pointing to the last verified package. The manual updater makes a fresh, cache-busting manifest request before choosing a package. Product-only hosted page changes arrive through the web publication without requiring a redundant native download.

Manual retry: dispatch **Publish VWin desktop**. Version preparation advances the desktop, Admin package and installer versions together; source and compiler provenance remain in the package receipts.

## Build and check

Build on Windows using the existing desktop distribution folder. Only explicitly
listed application files, `NativeVideo`, and the verified private `VWinAdmin` runtime are packaged; credentials,
session data, caches and previous executables are excluded.

First build the Admin DLL/bundle through `.github/workflows/build-vwin-admin.yml`
on its VS2026/.NET 10 Windows runner, or run
`artifacts/vwin-admin-native/scripts/build-windows.ps1` with that supported toolchain.
VS2022 cannot compile RNW 0.85. Download the matching runtime artifact and verify
its `runtime-proof.json`; preserve the compiler source commit and complete PRI tree.
Pass that fresh runtime directory to the WPF build below. The WPF shell still uses
its existing .NET Framework compiler; this does not require converting other sections.

The media worker is rebuilt from `NativeMedia` with Go 1.26.11 (existing worker
dependencies and provenance are recorded there). Pass `-GoExecutable` when Go
is outside PATH; the dependency folder supplies the existing WebView2/FFmpeg
runtime, icons and licenses.

```powershell
pwsh -File artifacts/vwin-desktop/build.ps1 `
  -DependencyDirectory C:\path\to\GlassWidget `
  -OutputDirectory .local\vwin-app `
  -AdminRuntimeDirectory C:\path\to\verified-rnw-runtime
pwsh -File artifacts/vwin-desktop/installer/build.ps1 `
  -ApplicationDirectory .local\vwin-app `
  -OutputDirectory .local\vwin-installer -Version 2026.12.13.1
```

The output includes an installer, SHA-256 sidecar and package manifest. Verify its
embedded payload into a new temporary directory without installing prerequisites,
writing shortcuts or launching the application:

```powershell
VWIN-Setup-2026.12.13.1.exe --verify-payload C:\temporary\new-folder
VWIN-Setup-2026.12.13.1.exe --verify-install-layout C:\temporary\new-install-root
```

The second command exercises the same verified staging and atomic directory
publication used by installation. Running it again checks the existing version.

Native routing regression harness: compile app/AskVNavigationIntent.cs together with installer/InspectAskVRoutingTests.cs using the command in that test file. It uses synthetic requests, requires no provider credentials or database, and does not run voice capture or the installed app.

Native Admin regression harness:

```powershell
pwsh -File artifacts/vwin-desktop/installer/test-react-native-surface.ps1 `
  -AssemblyPath C:\path\to\built\GlassWidget.exe `
  -AdminRuntimeDirectory C:\path\to\verified-rnw-runtime `
  -OutputDirectory .local\vwin-rnw-check `
  -FixturesPath C:\path\to\synthetic-api-fixtures.json `
  -Layered -Presentation auto -ShellToolbar
```

This loads the production native host and actual RNW DLL/bundle with a synthetic
RPC dispatcher. It never restores a real session, sends HTTP or permits business
mutations. The optional toolbar tests WPF menu/dialog ordering above the native
Admin body. Control/proof files support route, resize, move, minimize, visibility
and in-process dispose/reopen checks. Actual visual inspection is required; a
passing compile or fixture response alone does not prove rendered formatting.
The old .6 WPF page integration harness does not certify the RNW conversion.

## Native vendor Admin

The Admin dropdown matches the retained vendor web navigation. Dashboard,
Profile, Services & Rates Catalog, Employees, Mapping, Ticket Tracking,
Billing & Payroll, Analytics, Import & Export, and Reports use actual React Native
for Windows 0.85 Fabric cards and forms in the existing WPF shell. Authenticated
API requests remain in the WPF host; tokens are not exposed to JavaScript.
Subscriptions and Manage
Groups are under Employees; Flagged Tickets is at the bottom of Tracking.
Platform accounts must select an authorized vendor membership before opening
company pages. Work Hub, Gate, Ask V, voice and media retain their existing
implementations. See `docs/vwin-admin-modal-audit.md` and
`docs/vwin-react-native-admin-host.md` for coverage and observed verification.

## Communications and Ask V controls

Email has a draggable list/reading divider, an anchored search/selection header,
company-colored selection/favorite markers, and provider pagination. Mark all as
read traverses the selected inbox independently of its current search, paces
provider requests and retries rate limits; each changed message requires readback.
Partial or stopped operations do not claim the whole inbox was updated.

Calls, missed calls, voicemail and meetings have loaded-history filtering and
newest/oldest ordering. The scope label explicitly distinguishes loaded history
from provider-wide search. Outgoing call cards align right; incoming cards left.
New call searches the authorized VNDRLY directory, reviews the exact recipient
and keeps the same operation on an unconfirmed retry. Phone calling is a separate
validated telephone-link handoff to Windows' configured phone application. iPhone
calling through Phone Link requires Windows 11, Bluetooth and completed pairing.
No Phone Link incoming-call events or audio are embedded in V/WIN.

Available transcript viewing does not start capture or change policy. It shows
saved voicemail and permission-checked available call/meeting segments, with the
current user on the right. Call refresh is limited to an explicitly opened view
of the selected active native call. Separate policy-gated capture supports native microphone
transcription for authorized internal calls and meetings. It does not prove complete speaker coverage or access Phone Link audio. Native VPS processing remains unavailable until its existing capacity benchmark passes.

Ask V supports a fresh conversation, UTF-8 text export and the installed Microsoft
Print to PDF printer. New chat clears old recoverable voice audio and model history;
resolve a pending action review before starting over. Text export includes the
current in-memory conversation even when old bubbles have scrolled out of view.

The native administrator poll creator reuses canonical campaign APIs, with an
unsaved review and distinct draft-save/publish confirmations. Pending operations
are encrypted for the Windows user and bound to the authenticated company/actor;
uncertain replies retain the same create/publication operations and require
canonical readback. Previewing a poll sends no invitations.

Current chat text is retained in encrypted per-user/company local storage until New. Archive stores a separate read-only copy behind the Archive dropdown; PDF export is separate. Stored text never replays an action confirmation. Mailbox navigation includes standard/custom/nested folders and provider-verified folder creation.
