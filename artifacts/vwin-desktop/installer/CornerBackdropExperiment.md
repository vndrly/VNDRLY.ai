# V/WIN outside-corner backdrop experiment

These isolated harnesses do not change V/WIN, settings, login, storage, or services. They create, capture, and close their own local checkerboard/glass windows only.

## Findings

On Windows 10 Pro 22H2 build 19045.6456, the existing accent State=3 compositor backdrop remains rectangular even when GetWindowRgn confirms a rounded complex region and excludes (0,0), before and after Show. Reversing initialization, adding an explicit legacy DWM blur region, removing WPF layering/extending glass, and using acrylic State=4 did not remove outside blur. State=5 alone removed interior blur too, so it is not a fix.

A separate native WS_EX_NOREDIRECTIONBITMAP popup with a Windows.UI.Composition DesktopWindowTarget, HostBackdropBrush on a SpriteVisual, and a CompositionGeometricClip using rounded-rectangle geometry DOES clip the actual backdrop to radius32. On this Windows10 machine, accent State=5 enables sampling for that host. An owned, transparent WPF content window above this host renders text successfully without reintroducing square blur.

## Reproduce

Run `probe-corner-backdrop.ps1 -OutputDirectory <absolute-output>` for the six failing alternatives. Run `probe-corner-composition.ps1 -OutputDirectory <absolute-output>` for the successful OS-composition proof, then `test-corner-composition-captures.ps1 -OutputDirectory <same-output>`.

Composition capture modes:

- 0: clipping exists, but host sampling is not enabled; interior is black (negative control).
- 1: host sampling enabled; radius32, live white/black background, WPF text overlay.
- 2: same host/overlay; background changes to red/black and interior blur updates.
- 3: same host resized400x300 to480x340; radius32 remains aligned.
- 4: radius48 geometry, simulating scaled corner size; NOT a real monitor/DPI transition.
- 5: radius0 geometry, simulating fullscreen shape; NOT actual application fullscreen/docking.
- 6: restore400x300 and radius32.

Five capture checks pass: all four outside-corner patches keep high checkerboard contrast, interior contrast stays low (blurred), and live red/white sampling differs correctly. The same check rejects the original approach at its first outside corner: contrast1 versus required150. Manual images confirm radius0, rounded48, restore, and WPF text.

## Prerequisites and limits

No dependencies, packages, SDKs, or runtime were installed. Compilation used the existing .NET Framework csc, WPF assemblies, System.Runtime/WindowsRuntime/Numerics assemblies, and OS System32/WinMetadata Windows.UI and Windows.Foundation metadata.

Microsoft's WPF visual-layer guidance specifies .NET Framework4.7.2+, Windows10 version1803+, and build-time SDK references (the experiment used already-present OS metadata instead). GeometricClip raises the API floor to Windows10 version1809/build17763. Modern Windows10/11 has these OS APIs, but only this Windows10 machine has been exercised. Windows10 host enable State5 remains an undocumented accent value; Windows11 provides documented DWMWA_USE_HOSTBACKDROPBRUSH (attribute17) starting build22000, which has NOT been exercised here. OS transparency/power policies may substitute opaque material.

This is proof of a different backdrop host, not a production repair. Adoption needs owned-window lifecycle, hit-testing, z-order, focus, minimize/restore, all three anchored panels, resizing, actual per-monitor DPI, actual fullscreen/docking, and cross-PC testing. It preserves native live blur without wallpaper screenshots, opaque outside corners, or disabling blur.

Primary documentation:

- https://learn.microsoft.com/en-us/windows/uwp/composition/using-the-visual-layer-with-wpf
- https://learn.microsoft.com/en-us/uwp/api/windows.ui.composition.compositor.createhostbackdropbrush
- https://learn.microsoft.com/en-us/uwp/api/windows.ui.composition.compositor.creategeometricclip
- https://learn.microsoft.com/en-us/windows/win32/api/dwmapi/ne-dwmapi-dwmwindowattribute
- https://learn.microsoft.com/en-us/windows/apps/desktop/modernize/ui/apply-rounded-corners
- https://learn.microsoft.com/en-us/windows/win32/api/dwmapi/nf-dwmapi-dwmenableblurbehindwindow

## Production integration and observed validation

The user subsequently authorized implementation. `app/ClippedGlassBackdrop.cs` now owns a noactivate/input-transparent/tool native host behind each existing WPF panel; `GlassWidget.cs` updates physical bounds, scaled corner geometry, visibility, native owner and topmost band, and disposes on close. Existing WPF ownership and docking behavior remain in charge. A Windows11 documented attribute17 opt-in is attempted first, with the tested Windows10 State5 path when unavailable.

`test-corner-backdrop-lifecycle.ps1` exercises the actual production helper against three independent/owned WPF panels: 24 lifecycle assertions plus3 image checks pass. `test-corner-actual-widget.ps1 -AssemblyPath <staged-GlassWidget.exe> -OutputDirectory <output>` loads actual GlassWidget constructors and actual embedded XAML without Main/WorkHubDesk. It passes42 checks of native bounds/z-order, real fullscreen docking/restoration, Conversation detach/reanchor, side maximize/restore, minimize/restore, schedule detach/reanchor, and destruction of all3 native backdrops. The actual rounded/restored screenshots show crisp checkerboard in both inter-panel gaps. No installed app, login, user settings, or business services are involved.

These are focused validation results on this Windows10 machine. Real cross-monitor DPI transitions, other PCs, and Windows11 host enablement remain untested. The implementation keeps live OS backdrop sampling and does not capture wallpaper for rendering.
