# React Native for Windows Admin host

The .7 Admin conversion uses React Native for Windows 0.85 Fabric, React Native 0.85.3 and React 19.2.3. Admin is a real native RNW Win32 process embedded as an owned child HWND in the existing WPF workspace area. The WPF shell, Ask V, calls, media, Work Hub and Gate implementations remain in place. No Admin HTML/WebView or generic WPF property renderer is used.

## Build

`build-vwin-admin.yml` builds the RNW project on `windows-2025-vs2026` with .NET 10. Local VS2022 is insufficient for RNW 0.85. Run `artifacts/vwin-admin-native/scripts/build-windows.ps1` on that toolchain; it bundles the JavaScript, builds the unpackaged self-contained x64 child, and emits a fresh `dist/runtime-proof.json` containing source commit and hashes. It refuses a nonempty runtime destination to avoid stale files.

Build the WPF application with `artifacts/vwin-desktop/build.ps1 -AdminRuntimeDirectory <verified-dist>` and the existing dependency/output arguments. Every RNW runtime file is hash checked; unmanifested files are rejected. The existing installer includes the entire verified child runtime and requires its executable, bundle and proof in updates. The release version is 2026.12.06.7. This is preparation, not evidence of publication or installation.

## Bridge and session boundary

The `VWinAdminHost` attributed TurboModule communicates over a per-launch named pipe restricted to the current Windows SID. Both endpoints verify the opposing process ID against the owned parent/child, not a caller-provided token. Command line arguments contain only the random pipe name and window/process IDs. The existing bearer/DPAPI desktop session stays in WPF.

Bootstrap returns only display identity, safe membership summaries, brand, locale, route/context key and feature flags. API requests are same-origin `/api/` only, use the existing authenticated nonredirecting HTTP client, and preserve HTTP status/body envelopes. Only `Idempotency-Key`, `If-Match` and `X-Submission-Revision` caller headers are accepted. Auth RPC is restricted to GET `/api/auth/me`; login and company switching remain in the existing shell. Before commands, the host validates the captured session identity and current company again after the awaited server preflight. The backend still enforces every permission.

The host implements normal API requests, multipart upload, signed credential-free storage PUT to an exact server-issued URL, authenticated image resolution, GET and audited POST binary downloads, native file chooser/save/print dialogs, strict UTF-8 CSV reads (10 MB), normalized native image crop, Windows location, GUID operation IDs, and per-user DPAPI command journals with hashed scoped filenames. Redirects do not forward authentication. Native navigation accepts retained Admin routes and existing Work Hub/Gate/Fleet paths only.

The UI component is `VWinAdmin`; route/context event payloads are JSON strings. Closing Admin hides only its area. A company/session reset disposes the owned child normally with WM_CLOSE; the WPF application is never force killed. Existing user data and session stores are preserved.

## Verification at host handoff

- Entire WPF app compiled against .NET Framework with zero warnings after the RNW host changes.
- 50 isolated host boundary checks passed against that compiled assembly: request method/body/idempotency preservation, fixed host auth/client headers, caller header rejection, same-origin/path rejection, no auth RPC escape, 204, inspectable 403, bounded binary POST, redirect rejection, captured-session race guard, stale-context rejection, all retained Admin routes and unknown-route rejection. API fixtures use an in-memory HTTP handler; camera capability rewriting binds an unused loopback listener without sending traffic. No external network or database is used.
- Existing lock importers, package records and snapshots are all unchanged; only the RNW importer and new dependency records were added. Frozen filtered install passed. Evidence: `.local/vwin-rnw-lock-preservation-proof.json`.
- Host check output: `.local/vwin-rnw-host-boundary.log`.
- Metro Windows production bundle passed and copied all 120 image assets after adding explicit Babel runtime and export-namespace transform dependencies. Evidence: `.local/vwin-admin-metro-bundle-final.log`.
- First cloud candidate `243506b9738d59d34fe50e3ce2748eafda79eeac`, run `47698112504`, failed in Metro on an undeclared Babel runtime helper before C++ compilation. The local passing bundle verifies that fix.
- Native CameraCenter playback uses the already packaged FFmpeg decoder through an expiring, context-bound host service. Signed stream and key URLs stay in host memory behind opaque loopback capabilities; no account headers or remote stream URLs enter decoder arguments. This path still needs an authorized synthetic HLS playback check.
- Second cloud candidate `2cfc3c198d9ffe58ec6e1665a4effc8412eda523`, run `47699445974`, passed the first Babel boundary but failed resolving shared `zod/v4` in a clean filtered install. RNW now declares the existing catalog Zod dependency; frozen install passes. Evidence: `.local/vwin-rnw-cloud-second-failure.log`.
- Staged-file lifecycle is bounded by concurrent count/bytes and supports explicit `releaseSelection`. Intermediate crops release replaced derivatives; upload completion retains original and derived bytes until the UI releases them after the entire workflow commits or is discarded. A regression passed 24 choose/crop/release cycles without a lifetime quota. Optional brand fields are null when absent; primary uses the web fallback and bootstrap API origin comes from the actual host transport.
- The fixture-only `ReactNativeSurfaceProbe.cs` compiles and blocks all non-GET business requests. It is prepared for the first native artifact but has not been launched.
- RNW C++ compilation, actual embedded RNW rendering, focus/resize/DPI behavior and final installer execution still require the Windows runner artifact and runtime verification. Old .6 WPF page checks do not certify this architecture.

The running installed .6 application has not been closed, replaced or modified during this conversion.
