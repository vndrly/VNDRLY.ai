# V/WIN Windows installer

The Gate Change Over navigation button downloads the complete Windows desktop
package from this repository's `vwin-2026.12.06.6` release, with its accompanying
voice, calling and video dependencies.
It does not replace the desktop app with the browser-only V/WIN route.

Run `VWIN-Setup-2026.12.06.6.exe`, then choose **Install**. Setup places a verified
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

The media worker is rebuilt from `NativeMedia` with Go 1.26.11 (existing worker
dependencies and provenance are recorded there). Pass `-GoExecutable` when Go
is outside PATH; the dependency folder supplies the existing WebView2/FFmpeg
runtime, icons and licenses.

```powershell
pwsh -File artifacts/vwin-desktop/build.ps1 `
  -DependencyDirectory C:\path\to\GlassWidget `
  -OutputDirectory .local\vwin-app
pwsh -File artifacts/vwin-desktop/installer/build.ps1 `
  -ApplicationDirectory .local\vwin-app `
  -OutputDirectory .local\vwin-installer -Version 2026.12.06.6
```

The output includes an installer, SHA-256 sidecar and package manifest. Verify its
embedded payload into a new temporary directory without installing prerequisites,
writing shortcuts or launching the application:

```powershell
VWIN-Setup-2026.12.06.6.exe --verify-payload C:\temporary\new-folder
VWIN-Setup-2026.12.06.6.exe --verify-install-layout C:\temporary\new-install-root
```

The second command exercises the same verified staging and atomic directory
publication used by installation. Running it again checks the existing version.

Native routing regression harness: compile app/AskVNavigationIntent.cs together with installer/InspectAskVRoutingTests.cs using the command in that test file. It uses synthetic requests, requires no provider credentials or database, and does not run voice capture or the installed app.

Native Admin regression harness:

```powershell
pwsh -File artifacts/vwin-desktop/installer/test-admin-pages-integration.ps1 `
  -AssemblyPath C:\path\to\built\GlassWidget.exe -OutputDirectory .local\vwin-admin-check
```

This loads the actual WPF application with an in-memory HTTP transport. It never
opens a network socket or writes to the shared database. Native page screenshots
are saved with the verification output.

## Native vendor Admin

The Admin dropdown matches the retained vendor web navigation. Dashboard,
Profile, Services & Rates Catalog, Employees, Mapping, Ticket Tracking,
Billing & Payroll, Analytics, Import & Export, and Reports use native WPF
cards and forms with authenticated API requests. Subscriptions and Manage
Groups are under Employees; Flagged Tickets is at the bottom of Tracking.
Platform accounts must select an authorized vendor membership before opening
company pages. See `docs/vwin-admin-modal-audit.md` for the page/form inventory
and the limits of the synthetic verification.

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
