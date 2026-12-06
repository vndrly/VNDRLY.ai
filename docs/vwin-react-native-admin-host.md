# React Native for Windows Admin host

The .7 Admin conversion uses React Native for Windows 0.85 Fabric, React Native 0.85.3 and React 19.2.3. The real RNW surface lives in `VWinAdminNative.dll`, loaded in the existing WPF process on its owning UI thread. Admin cards and forms are React Native controls. The WPF shell, Ask V, calls, media, Work Hub and Gate remain in place; the global glass window treatment is preserved.

## Hosting and lifecycle

The DLL uses public `ReactNativeIsland` and `DesktopChildSiteBridge` APIs with the existing WPF USER32 message loop. It creates a child HWND for an ordinary window. For the actual transparent WPF shell, it creates an owned tool-window popup anchored to the Admin placeholder’s screen bounds. The popup has no caption, taskbar entry or topmost flag; initial showing does not activate it. Move, resize, DPI, visibility and minimize notifications refresh the anchor, with a timer fallback. This remains one continuous native Admin pane.

The dispatcher, compositor, activation context and native module remain pinned for the WPF process lifetime. Closing a surface asynchronously unloads React, detaches the island and bridge, disconnects the pipe, then releases session ownership on the owning managed dispatcher. Reopening waits for that completion. An unconfirmed teardown retains its module/session and requires an app restart instead of reusing unsafe native state. Native callbacks verify their owned HWND, including clearing ownership on `WM_NCDESTROY`.

The self-contained SDK stays in the private `VWinAdmin` directory with its complete PRI tree. Required runtime components are loaded by absolute path with safe loader flags. The DLL’s manifest resource2 is activated with that directory for its assembly resolution. Existing managed WebView2 wrappers are not overwritten by the SDK’s similarly named native WinRT DLL.

## Build and packaging

`build-vwin-admin.yml` uses the Windows VS2026 runner and .NET setup; the build proof records the actual selected compiler/SDK/tool versions. Local VS2022 cannot compile RNW0.85. `artifacts/vwin-admin-native/scripts/build-windows.ps1` generates/checks official autolink files, bundles production JavaScript/assets, compiles the self-contained x64 DLL, and verifies required activatable classes in manifest resource2.

A fresh output contains `runtime-proof.json` with the actual compiler source commit and every runtime file’s SHA256, plus a build-input manifest covering native/config/pins, TS/bundle assets, WPF and relevant shared inputs. The build refuses stale output. WPF build and installer scripts verify and include the entire private runtime, DLL, bundle and proof. Final release metadata may follow the compiler commit only when exact runtime inputs remain unchanged; the compiler source commit must never be relabeled. Version2026.12.06.7 remains preparation until its assets are actually published and installed.

## Bridge and session boundary

The attributed `VWinAdminHost` TurboModule uses a per-session named pipe restricted to the current Windows SID. Both endpoints verify the current WPF process PID. No bearer token or desktop credential enters JS, command-line arguments or plaintext settings. The pipe uses true overlapped duplex I/O with independent events/OVERLAPPED structures. A stop event cancels and drains operations; writer completion and reader join precede handle closure and reconnect.

Bootstrap returns safe display identity/membership summaries, brand, locale, exact route/query/hash, actual API origin, context nonce and feature flags. Authenticated requests stay in WPF, use same-origin API routes and nonredirecting transport, and preserve status/body envelopes. Caller headers are restricted to `Idempotency-Key`, `If-Match` and `X-Submission-Revision`. Login and company switching remain in the shell; auth RPC only permits canonical GET `/api/auth/me`. Writes recheck captured local-session identity and fresh server company context. Backend permissions remain authoritative.

The host implements multipart and signed credential-free storage uploads, bounded authenticated images, binary GET/audited POST downloads, native file/save/print dialogs, strict UTF-8 CSV reads, normalized image crop, Windows location, operation GUIDs and per-user DPAPI command journals. Selection handles have concurrent/byte/idle bounds and explicit release; bytes remain available through uncertain multi-step uploads. Camera playback reuses the existing packaged native decoder through expiring context-bound opaque loopback capabilities; signed URLs and credentials stay out of process arguments. Structured printing supports invoice/report text/tables/totals and actual QR images without Admin HTML.

## Observed verification

Candidate10 `aa2e7bf1ec1e7551d88f680eed836ba755ccd7bd`, workflow47710755218, successfully compiled the DLL. All439 runtime-proof entries matched before isolated fixture launch (332 new files and107 byte-identical reused files). These are fixture observations, not production/provider transaction evidence.

- Actual Sky inspection by the release coordinator confirmed the native Vendor Profile cards and Edit dialog. Profile loaded seven fixture GET responses with zero HTTP requests and no business mutations. Visual alignment/modal sizing refinements were identified for the next bundle.
- Ordinary probe22512 disposed Admin inside the still-running WPF process. Diagnostics observed instance-destroyed, island detach and session-closed; ownership returned to1 with restartRequired=false. Reopen in the same PID/UI thread loaded another seven fixture GETs through a new native surface. A second dispose also completed.
- Resizing the ordinary shell to980x700 produced a964x661 client pane. Hiding it made every native child invisible. These observations were at96DPI; cross-monitor DPI and popup ordering/minimize checks remain separate pending runtime checks.
- After native initialization, loading the existing managed `Microsoft.Web.WebView2.Core` v1.0.3179.45 and resolving `CoreWebView2Environment` succeeded. No WebView or network request was opened.
- Candidate10 transparent-shell probe34820 hid and restored Admin with an open native Edit dialog: every owned HWND became invisible, then the same pane/dialog returned with retained bounds. Evidence is `hidden-modal-state.json` and `restored-modal-state.json` in `.local/vwin-rnw-probe-candidate10-auto-layered/proof/`. No visibility patch was needed.
- Candidate9 separately demonstrated actual native loading text/spinner in a matching `AllowsTransparency=true` shell with an owned popup and exact1180x820 bounds. Candidate10 popup/page/form census is ongoing; this does not certify all ten pages or dialog ordering yet.

Evidence: `.local/vwin-rnw-candidate10-reuse-proof.json`, `.local/vwin-rnw-probe-candidate10-child/proof/` (disposed/reopened/resized/hidden/final-disposed states, managed-wrapper proof and native log). The synchronous-duplex deadlock was reproduced by `.local/rnw-native-duplex-test.cs`; an exact StreamReader experiment ruled out buffered-read filling. The overlapped correction passed independent focused cancellation/lifetime review before candidate10.

Host-boundary tests, lock preservation and page-specific TS tests are recorded separately. Old .6 WPF page integration checks do not certify this architecture. Final all-page/modal visual checks, popup ordering/hide/focus/DPI checks, final installer execution and publication are not claimed here. The running installed .6 application has not been closed, replaced or modified during this conversion.