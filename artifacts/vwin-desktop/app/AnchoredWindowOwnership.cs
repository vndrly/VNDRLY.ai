using System.Windows;
using System.Windows.Interop;

internal static class AnchoredWindowOwnership
{
    internal static void Apply(Window pane, Window workspace, bool anchored)
    {
        // WPF rejects an owner whose native window has not been initialized.
        // Placement runs again once the workspace is shown. Detached windows
        // deliberately remain independent; no global Topmost state is changed.
        var owner = anchored && new WindowInteropHelper(workspace).Handle != System.IntPtr.Zero ? workspace : null;
        if (!object.ReferenceEquals(pane.Owner, owner)) pane.Owner = owner;
    }
}
