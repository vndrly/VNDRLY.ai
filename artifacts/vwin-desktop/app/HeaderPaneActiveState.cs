using System.Windows;
using System.Windows.Controls;

internal static class HeaderPaneActiveState
{
    internal static readonly DependencyProperty IsActiveProperty = DependencyProperty.RegisterAttached(
        "IsActive", typeof(bool), typeof(HeaderPaneActiveState), new PropertyMetadata(false));

    internal static bool IsDisplayed(FrameworkElement content)
    {
        if (content == null || !content.IsVisible) return false;
        var host = Window.GetWindow(content);
        return host != null && host.IsVisible && host.WindowState != WindowState.Minimized;
    }

    internal static void Apply(Button button, bool active)
    {
        if (button == null) return;
        button.SetValue(IsActiveProperty, active);
        button.SetResourceReference(Control.BackgroundProperty, active ? "SelectionBrush" : "GlassButtonBackground");
        button.ApplyTemplate();
        var face = button.Template == null ? null : button.Template.FindName("Face",button) as Border;
        if (face == null) return;
        // Reuse the current brand brushes; resetting the local value restores
        // the existing neutral/hover/focus template behavior.
        if (active) face.SetResourceReference(Border.BorderBrushProperty,"ControlFocusBrush");
        else face.ClearValue(Border.BorderBrushProperty);
    }
}

internal sealed partial class WorkHubDesk
{
    private bool headerPaneStateInitialized;
    private FrameworkElement headerObservedMedia;
    private Window headerObservedMediaHost;

    private void InitializeHeaderPaneActiveState()
    {
        if (headerPaneStateInitialized) return;
        headerPaneStateInitialized = true;
        assistantWindow.IsVisibleChanged += HeaderPaneVisibilityChanged;
        assistantWindow.StateChanged += HeaderPaneWindowStateChanged;
        window.IsVisibleChanged += HeaderPaneVisibilityChanged;
        window.StateChanged += HeaderPaneWindowStateChanged;
        Find<FrameworkElement>("AssistantDock").IsVisibleChanged += HeaderPaneVisibilityChanged;
        calendarScheduleContent.IsVisibleChanged += HeaderPaneVisibilityChanged;
        foreach (var name in new[]{"ShowAssistant","WorkspaceYouTube","WorkspaceSpotify"})
            Find<Button>(name).Loaded += (sender,args) => RefreshHeaderPaneActiveState();
        window.Closed += (sender,args) => {
            if (headerObservedMedia != null) headerObservedMedia.IsVisibleChanged -= HeaderPaneVisibilityChanged;
            if (headerObservedMediaHost != null) headerObservedMediaHost.StateChanged -= HeaderPaneWindowStateChanged;
            headerObservedMedia = null; headerObservedMediaHost = null;
        };
        RefreshHeaderPaneActiveState();
    }

    private void HeaderPaneVisibilityChanged(object sender, DependencyPropertyChangedEventArgs args) { RefreshHeaderPaneActiveState(); }
    private void HeaderPaneWindowStateChanged(object sender, System.EventArgs args) { RefreshHeaderPaneActiveState(); }

    // Provider assignment and right-projection selection call this once; all
    // subsequent show/hide/minimize updates follow native visibility events.
    private void RefreshHeaderPaneActiveState()
    {
        if (!headerPaneStateInitialized) return;
        if (!object.ReferenceEquals(headerObservedMedia,rightProjection))
        {
            if (headerObservedMedia != null) headerObservedMedia.IsVisibleChanged -= HeaderPaneVisibilityChanged;
            headerObservedMedia = rightProjection;
            if (headerObservedMedia != null) headerObservedMedia.IsVisibleChanged += HeaderPaneVisibilityChanged;
        }
        var mediaHost = workspaceWidget.DayScheduleHost;
        if (!object.ReferenceEquals(headerObservedMediaHost,mediaHost))
        {
            if (headerObservedMediaHost != null) headerObservedMediaHost.StateChanged -= HeaderPaneWindowStateChanged;
            headerObservedMediaHost = mediaHost;
            if (headerObservedMediaHost != null) headerObservedMediaHost.StateChanged += HeaderPaneWindowStateChanged;
        }
        bool assistant = HeaderPaneActiveState.IsDisplayed(assistantWindow) || HeaderPaneActiveState.IsDisplayed(Find<FrameworkElement>("AssistantDock"));
        bool media = HeaderPaneActiveState.IsDisplayed(rightProjection);
        HeaderPaneActiveState.Apply(Find<Button>("ShowAssistant"),assistant);
        HeaderPaneActiveState.Apply(Find<Button>("WorkspaceYouTube"),media && youtubeMedia != null && object.ReferenceEquals(rightProjection,youtubeMedia.View));
        HeaderPaneActiveState.Apply(Find<Button>("WorkspaceSpotify"),media && spotifyPane != null && object.ReferenceEquals(rightProjection,spotifyPane.View));
    }
}
