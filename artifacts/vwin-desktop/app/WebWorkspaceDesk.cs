using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Automation;
using System.Windows.Media;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

internal sealed partial class WorkHubDesk
{
    private WebView2CompositionControl webView;
    private Border webSurface;
    private string webArea;
    private string webPreviousTitle, webPreviousStatus;
    private string webGateControlRequest;
    private bool WebWorkspaceOpen { get { return webSurface != null && webSurface.IsVisible && !loadingWorkHubPages; } }
    private string WebWorkspacePath { get { return WebWorkspaceOpen && webView.Source != null ? webView.Source.AbsolutePath : null; } }
#if VWIN_TEST
    private static readonly Uri WebOrigin = new Uri("http://127.0.0.1:17643");
#else
    private static readonly Uri WebOrigin = new Uri("https://vndrly.ai");
#endif
    private static bool IsVndrlyWebUri(Uri uri)
    {
        return uri != null && uri.IsAbsoluteUri && uri.GetLeftPart(UriPartial.Authority) ==
            WebOrigin.GetLeftPart(UriPartial.Authority) && uri.UserInfo.Length == 0;
    }
    private static string NativeCommunicationsMode(string path)
    {
        var parts = path.Split(new[] { '/' }, StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length < 2 || parts[0] != "work-hub") return null;
        switch (parts[1])
        {
            case "chat": return "chats";
            case "channels": return "channels";
            case "meeting": case "meetings": return "meetings";
            case "calls": return "calls";
            case "email": return "email";
            case "polls": return "polls";
            default: return null;
        }
    }
    private async Task<object> OpenWebWorkspace(string path, string area = null, bool loadMenuOnly = false)
    {
        Uri url;
        if (!path.StartsWith("/", StringComparison.Ordinal) || !Uri.TryCreate(WebOrigin, path, out url) ||
            !IsVndrlyWebUri(url)) return new { ok = false, message = "VNDRLY did not supply an internal page." };
        var resolvedPath = NativeWorkspaceAlias(url.AbsolutePath);
        if (resolvedPath != url.AbsolutePath) url = new Uri(WebOrigin, resolvedPath + url.Query + url.Fragment);
        if (!loadMenuOnly && url.AbsolutePath == "/gate/history" && url.Query.Length == 0)
        {
            if (await LoadGateMap() == null) return new {ok=false,message="VNDRLY did not open the Gate Map."};
            var station = mapStation.SelectedItem as GateStation ?? mapGates.FirstOrDefault();
            if (station == null) return new {ok=false,message="No authorized gate station is available for Gate Log."};
            var log = await ShowGateRecords(station, true);
            return new {ok=log!=null,message=log};
        }
        // Admin uses the controlled web pages, including their exact cards and workflows.
        if (!loadMenuOnly && NativeAdminPath(url.AbsolutePath)) area = "Admin";
        if (!loadMenuOnly) CloseAdmin();
        var nativeMode = NativeCommunicationsMode(url.AbsolutePath);
        if (nativeMode != null)
        {
            CloseWebWorkspace();
            await OpenCommunications(nativeMode);
            return new { ok = communicationsPanel.IsVisible, message = commsStatus.Text };
        }
        var session = desktopSession;
        if (session == null) return new { ok = false, message = "Sign in to VNDRLY." };
        if (EmbeddedWorkspaceSession.ReturnsHome(url.AbsolutePath))
        {
            await OpenTrestleBoard();
            return new { ok = true, message = "Returned to Workspace." };
        }
        if (!loadMenuOnly && CanOpenAdminWorkspace() && VendorDashboardWebPath(resolvedPath))
            return await OpenNativeAdmin("/");
        if (!loadMenuOnly && CanOpenAdminWorkspace() && NativeTicketPageRoute(resolvedPath) != null)
            return await OpenNativeAdmin(resolvedPath);
        if (!loadMenuOnly && StaffingIsOpen) CloseStaffing();
        if (webSurface == null)
        {
            webView = new WebView2CompositionControl { AllowExternalDrop = false, DefaultBackgroundColor = System.Drawing.Color.Transparent };
            webSurface = new Border { Child = webView, Padding = new Thickness(8),
                Background = Brushes.Transparent,
                CornerRadius = new CornerRadius(14), Visibility = Visibility.Collapsed };
            Grid.SetRow(webSurface,2); Grid.SetRowSpan(webSurface,2); Panel.SetZIndex(webSurface,25);
            ((Grid)calendarPanel).Children.Add(webSurface);
        }
        if (loadMenuOnly)
        {
            webSurface.Opacity = 0;
            webSurface.IsHitTestVisible = false;
            webSurface.Visibility = Visibility.Visible;
        }
        else
        {
            if (!WebWorkspaceOpen) { webPreviousTitle = deskTitle.Text; webPreviousStatus = deskStatus.Text; }
            webArea = area ?? AreaForPath(url.AbsolutePath);
            deskTitle.Text = webArea == "Gate" ? "SiteCom" : webArea;
            webSurface.Visibility = Visibility.Visible;
            UpdateWorkspaceShortcuts();
        }
        try
        {
            if (webView.CoreWebView2 == null)
            {
                var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"VNDRLY","VWIN-WebWorkspace");
#if VWIN_TEST
                folder = Path.Combine(Environment.GetEnvironmentVariable("VWIN_TEST_SESSION_DIRECTORY"), "WebWorkspace");
#endif
                var environment = await CoreWebView2Environment.CreateAsync(null, folder);
                await webView.EnsureCoreWebView2Async(environment);
                var browser = webView.CoreWebView2;
                browser.Settings.AreDevToolsEnabled = false;
                browser.Settings.AreHostObjectsAllowed = false;
                browser.NavigationStarting += (sender, args) =>
                {
                    webStaffControlRequest = null;
                    Uri destination;
                    if (!Uri.TryCreate(args.Uri, UriKind.Absolute, out destination) || !IsVndrlyWebUri(destination)) { args.Cancel = true; return; }
                    if (EmbeddedWorkspaceSession.ReturnsHome(destination.AbsolutePath))
                    {
                        args.Cancel = true;
                        ReturnFromEmbeddedSignIn();
                        return;
                    }
                    var mode = NativeCommunicationsMode(destination.AbsolutePath);
                    if (mode != null)
                    {
                        args.Cancel = true;
                        window.Dispatcher.InvokeAsync(async () => await Run(async () =>
                        {
                            CloseWebWorkspace();
                            await OpenCommunications(mode);
                        }));
                    }
                };
                browser.AddWebResourceRequestedFilter(WebOrigin.AbsoluteUri + "api/*", CoreWebView2WebResourceContext.All);
                browser.WebResourceRequested += (sender, args) =>
                {
                    Uri request;
                    if (!Uri.TryCreate(args.Request.Uri, UriKind.Absolute, out request) || !IsVndrlyWebUri(request)) return;
                    if (EmbeddedWorkspaceSession.IsLogoutRequest(request.AbsolutePath))
                    {
                        args.Response = environment.CreateWebResourceResponse(new MemoryStream(System.Text.Encoding.UTF8.GetBytes("{\"ok\":true}")), 200, "OK", "Content-Type: application/json");
                        ReturnFromEmbeddedSignIn();
                        return;
                    }
                    // Use the same server-validated session as the native desktop client.
                    if (desktopSession != null && !string.IsNullOrEmpty(api.EmbeddedSessionToken))
                        args.Request.Headers.SetHeader("Authorization", "Bearer " + api.EmbeddedSessionToken);
                };
                browser.WebMessageReceived += (sender, args) =>
                {
                    Uri source;
                    if (!Uri.TryCreate(args.Source, UriKind.Absolute, out source) || !IsVndrlyWebUri(source)) return;
                    if (args.WebMessageAsJson == "\"vwin-workspace-home\"") ReturnFromEmbeddedSignIn();
                };
                using (var stream = typeof(WorkHubDesk).Assembly.GetManifestResourceStream("EmbeddedWorkspaceSession.js"))
                using (var reader = new StreamReader(stream))
                    await browser.AddScriptToExecuteOnDocumentCreatedAsync(reader.ReadToEnd().Replace("__VNDRLY_WEB_ORIGIN__", new JavaScriptSerializer().Serialize(WebOrigin.GetLeftPart(UriPartial.Authority))));
                browser.SourceChanged += (sender, args) =>
                {
                    RecordEmbeddedNavigation();
                    window.Dispatcher.BeginInvoke(new Action(async () =>
                    {
                        try { await SyncTicketStatusBesideWeb(); }
                        catch (Exception error) { deskStatus.Text = error.Message; }
                    }));
                };
                browser.NewWindowRequested += (sender, args) => { args.Handled = true; };
                browser.PermissionRequested += (sender, args) =>
                {
                    if (args.PermissionKind == CoreWebView2PermissionKind.Microphone)
                        args.State = CoreWebView2PermissionState.Deny;
                };
                // Reuse the exact same host brushes supplied to native Admin cards.
                var webTheme = new JavaScriptSerializer().Serialize(new { card = AdminThemeColor("WindowControlsBackground"), border = AdminThemeColor("CompanyBrandBrush") });
                var workspaceScript = @"addEventListener('DOMContentLoaded',()=>{if(location.origin!=='https://vndrly.ai')return;
                      document.documentElement.setAttribute('data-vwin-embedded','true');
                      document.documentElement.setAttribute('data-vwin-admin','true');
                      const theme=" + webTheme + @";
                      if(/^#[0-9a-f]{8}$/i.test(theme.card||''))document.documentElement.style.setProperty('--vwin-card-background',theme.card);
                      if(/^#[0-9a-f]{8}$/i.test(theme.border||''))document.documentElement.style.setProperty('--vwin-card-border',theme.border);
                      const s=document.createElement('style');s.textContent=
                      'html[data-vwin-embedded],html[data-vwin-embedded] body,html[data-vwin-embedded] body #root,html[data-vwin-embedded] body #root .portal-layout,html[data-vwin-embedded] body #root .portal-layout-content,html[data-vwin-embedded] body #root .portal-layout main.portal-phone-main{background:transparent!important}' +
                      'html[data-vwin-admin=true] .ticket-comments .ticket-log-surface{background:rgba(39,70,95,.5)!important;border:2px solid var(--brand-primary)!important;border-radius:12px!important;color:#ececec}' +
                      'html[data-vwin-admin=true] .ticket-comments .ticket-log-input-row textarea{min-height:80px!important;height:auto!important;padding:8px 44px!important;border-radius:12px!important;background:#293f59!important;border:1px solid var(--brand-primary)!important;color:#ececec!important}' +
                      'html[data-vwin-admin=true] .ticket-comments .ticket-log-input-row>button{width:30px!important;height:30px!important;min-height:30px!important;padding:5px!important;border:0!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;color:#fff!important}' +
                      '[data-testid=safety-report-page]{display:flex;flex-direction:column;gap:16px;width:min(100%,720px);max-width:100%;min-width:0}' +
                      '[data-testid=safety-report-page] [data-slot=card]{width:100%;background:var(--vwin-card-background,#19273baf)!important;border:1px solid var(--brand-primary)!important;border-radius:14px!important;color:#ececec}' +
                      '[data-testid=safety-report-page] [data-slot=card-content]{display:flex;flex-direction:column;gap:12px}' +
                      '[data-testid=safety-report-page] [data-slot=card-content]>.space-y-2{display:grid;gap:6px;min-width:0}' +
                      '[data-testid=safety-report-page] [data-slot=card-content]>.flex.flex-wrap{display:flex;flex-wrap:wrap;gap:8px}' +
                      '[data-testid=safety-report-page] [data-slot=card-content]>.flex.items-center{display:flex;align-items:center;gap:8px}' +
                      '[data-testid=safety-report-page] :is(input:not([type=checkbox]):not([type=radio]),textarea,select){width:100%;box-sizing:border-box;background:#293f59!important;border:1px solid var(--brand-primary)!important;color:#ececec!important}' +
                      '[data-testid=safety-report-page] :is(input:not([type=checkbox]):not([type=radio]),select){height:30px;min-height:30px;border-radius:16px;padding:4px 12px}' +
                      '[data-testid=safety-report-page] textarea{height:auto;min-height:80px;border-radius:12px;padding:8px 12px}' +
                      '[data-testid=safety-report-page] [data-modal-pill-action]{display:inline-flex!important;align-items:center;min-height:30px!important;height:auto!important;width:auto!important;padding:4px 12px!important;border:1px solid var(--brand-primary)!important;border-radius:16px!important;background:#293f59!important;color:#fff!important}' +
                      '[data-testid=safety-report-page] [data-modal-pill-action][aria-pressed=true]{background:color-mix(in srgb,var(--brand-primary) 28%,#293f59)!important}' +
                      '[data-testid=safety-report-page] [data-pill-background]{display:none!important}' +
                      '[data-testid=safety-report-page] [data-modal-pill-action]>span{position:static!important;width:auto!important;height:auto!important;padding:0!important;color:#fff!important;font:14px/20px sans-serif!important;filter:none!important;text-shadow:none!important}' +
                      'html[data-vwin-embedded] main:has([data-testid=safety-report-page]){background:transparent!important}' +
                      '[data-testid=askv-pane],.portal-phone-sidebar,.portal-sidebar-scrim,.portal-mobile-footer,.portal-condensed-navigation{display:none!important}' +
                      '.portal-layout .portal-layout-content{margin-inline-start:0!important;border-inline-start:0!important}' +
                      '.portal-layout .portal-phone-main{padding-block-end:24px!important}';document.head.append(s);});";
                if (GlassWidget.GlassPreview("red"))
                    workspaceScript = workspaceScript.Replace("rgba(91,119,139", "rgba(139,91,91").Replace("rgba(18,39,63", "rgba(63,18,18").Replace("rgba(39,70,95", "rgba(95,39,39").Replace("rgba(58,86,110", "rgba(110,58,58");
                else if (GlassWidget.GlassPreview("smoke"))
                    workspaceScript = workspaceScript.Replace("rgba(91,119,139", "rgba(113,113,113").Replace("rgba(18,39,63", "rgba(36,36,36").Replace("rgba(39,70,95", "rgba(62,62,62").Replace("rgba(58,86,110", "rgba(80,80,80");
                await browser.AddScriptToExecuteOnDocumentCreatedAsync(workspaceScript);
                var preview = LocalBrandPreview();
                if (preview != null)
                    await browser.AddScriptToExecuteOnDocumentCreatedAsync(
                        "addEventListener('DOMContentLoaded',()=>{if(location.origin!=='https://vndrly.ai')return;const color=" + new JavaScriptSerializer().Serialize(preview) + @";
                          const s=document.createElement('style');s.textContent=
                          'html[data-vwin-admin=true] body *{--brand-primary:'+color+'!important;--primary:357 85% 51%!important}' +
                          'html[data-vwin-admin=true] body [style*=""color: rgb(15, 176, 199)""],html[data-vwin-admin=true] body [style*=""color: #0fb0c7""]{color:'+color+'!important}';document.head.append(s);});");
            }
            if (!ReferenceEquals(session,desktopSession)) { CloseWebWorkspace(); return new { ok = false, message = "Company changed." }; }
            var web = webView.CoreWebView2;
            var cookie = web.CookieManager.CreateCookie("vndrly_session",api.EmbeddedSessionToken,WebOrigin.Host,"/");
            cookie.IsHttpOnly = true; cookie.IsSecure = WebOrigin.Scheme == "https";
            web.CookieManager.AddOrUpdateCookie(cookie);
            var completed = new TaskCompletionSource<bool>();
            EventHandler<CoreWebView2NavigationCompletedEventArgs> handler = (sender, args) => completed.TrySetResult(args.IsSuccess);
            web.NavigationCompleted += handler;
            try
            {
                webReview = null;
                web.Navigate(url.AbsoluteUri);
                if (await Task.WhenAny(completed.Task,Task.Delay(TimeSpan.FromSeconds(16))) != completed.Task ||
                    !await completed.Task || !IsVndrlyWebUri(webView.Source) || webView.Source.AbsolutePath == "/login")
                { CloseWebWorkspace(); return new { ok = false, message = "The embedded VNDRLY page could not be verified." }; }
            }
            finally { web.NavigationCompleted -= handler; }
            if (loadMenuOnly) return new { ok = true };
            webArea = area ?? AreaForPath(webView.Source.AbsolutePath);
            deskTitle.Text = webArea == "Gate" ? "SiteCom" : webArea;
            UpdateWorkspaceShortcuts();
            await SyncTicketStatusBesideWeb();
            return new { ok = true, message = "Opened " + webArea + " in V/WIN.", path = webView.Source.AbsolutePath };
        }
        catch (Exception) { CloseWebWorkspace(); return new { ok = false, message = "The WebView2 workspace could not start." }; }
    }
    private string AreaForPath(string path)
    {
        if (NativeAdminPath(path)) return "Admin";
        if (path.StartsWith("/work-hub", StringComparison.Ordinal)) return "Work Hub";
        if (path == "/site-security" || path.StartsWith("/gate", StringComparison.Ordinal)) return "Gate";
        if (path.StartsWith("/admin/", StringComparison.Ordinal) || path == "/payroll" || path == "/field-employees") return "Admin";
        if (path.StartsWith("/fleet", StringComparison.Ordinal)) return "Fleet";
        return "VNDRLY Workspace";
    }

    private string CurrentPagesArea()
    {
        if (AdminIsOpen) return "Admin";
        if (WebWorkspaceOpen) return webArea;
        if (StaffingIsOpen) return "Admin";
        if (gateMapBody.Visibility == Visibility.Visible) return "Gate";
        return "Work Hub";
    }

    private async Task OpenNativeWorkHubPages()
    {
        if (busy || loadingWorkHubPages || desktopSession == null) return;
        var area = CurrentPagesArea();
        if (area == "Admin") { ShowAdminMenu(workHubPages); return; }
        if (area == "Work Hub")
        {
            ShowImmediateWorkHubPages(workHubPages);
            return;
        }
        var path = area == "Gate" ? "/site-security" : "/";
        var source = webView == null ? null : webView.Source;
        if (!WebWorkspaceOpen && (!IsVndrlyWebUri(source) ||
            (AreaForPath(source.AbsolutePath) != area && source.AbsolutePath != path)))
        {
            loadingWorkHubPages = true;
            try { await Run(() => OpenWebWorkspace(path, area, true)); }
            finally
            {
                if (webSurface != null)
                {
                    webSurface.Visibility = Visibility.Collapsed;
                    webSurface.Opacity = 1;
                    webSurface.IsHitTestVisible = true;
                }
                loadingWorkHubPages = false;
            }
        }
        if (workHubPages.IsVisible && desktopSession != null && CurrentPagesArea() == area)
            await ShowWorkspacePages(workHubPages, area);
    }

    private bool loadingWorkHubPages;

    private ContextMenu CreateWorkspacePagesMenu(Button anchor)
    {
        var menu = new ContextMenu { PlacementTarget = anchor, Placement = PlacementMode.Bottom,
            Style = (Style)window.FindResource("WorkspacePagesMenu"), BorderBrush = (Brush)window.FindResource("ControlEdgeBrush") };
        menu.Resources["ControlEdgeBrush"] = window.FindResource("ControlEdgeBrush");
        menu.Resources["SelectionBrush"] = window.FindResource("SelectionBrush");
        menu.ItemContainerStyle = (Style)window.FindResource("WorkspacePagesMenuItem");
        return menu;
    }

    private void ShowImmediateWorkHubPages(Button anchor)
    {
        var menu = CreateWorkspacePagesMenu(anchor);
        AddWorkspacePage(menu,"Work Hub","/work-hub","Work Hub");
        AddWorkspacePage(menu,"Profile","/work-hub/profile","Work Hub");
        AddWorkspacePage(menu,"Calendar","/work-hub/calendar","Work Hub");
        AddWorkspacePage(menu,"Communications","/work-hub/chat","Work Hub");
        if (CanOpenAdminWorkspace())
        {
            AddWorkspacePage(menu,"Tasks & Crews","/work-hub/managed-crews","Work Hub");
            AddWorkspacePage(menu,"Inventory","/work-hub/assets","Work Hub");
        }
        AddWorkspacePage(menu,"File Library","/work-hub/files","Work Hub");
        if (CanOpenAdminWorkspace()) AddWorkspacePage(menu,"Search","/work-hub/search","Work Hub");
        AddWorkspacePage(menu,"AskV","/work-hub/askv","Work Hub");
        AddWorkspacePage(menu,"VNDRLY/U","/work-hub/library","Work Hub");
        anchor.ContextMenu = menu;
        menu.IsOpen = true;
    }

    private void AddWorkspacePage(ContextMenu menu, string label, string path, string area)
    {
        var item = new MenuItem { Header = label, Style = menu.ItemContainerStyle };
        item.Click += async (sender, args) => await Run(async () =>
        {
            var page = path.Split('?', '#')[0];
            if (page == "/work-hub/calendar") await LoadCalendar(displayedRange);
            else if (page == "/work-hub/askv") showAssistant();
            else if (page == "/gate/map") await LoadGateMap();
            else await OpenWebWorkspace(path, area);
        });
        menu.Items.Add(item);
    }

    private async Task ShowWorkspacePages(Button anchor, string area)
    {
        var startingPage = webView == null ? null : webView.Source;
        var session = desktopSession;
        var menu = CreateWorkspacePagesMenu(anchor);
        if (IsVndrlyWebUri(startingPage))
        {
            try
            {
                for (var attempt = 0; attempt < 10 && anchor.IsVisible; attempt++)
                {
                    if (!ReferenceEquals(session, desktopSession) || webView == null || webView.Source != startingPage) return;
                    var raw = await webView.ExecuteScriptAsync(@"(()=>Array.from(document.querySelectorAll(
                      '[aria-label=""Work Hub navigation""] a[href],.portal-sidebar-navigation a[href],.portal-mobile-footer a[href],nav a[href]')).flatMap(link=>{
                        const path=new URL(link.href,location.href);
                        if(path.origin!==location.origin||path.pathname==='/login'||link.closest('[aria-hidden=true],[inert]'))return [];
                        const name=(link.getAttribute('aria-label')||link.textContent||'').trim().replace(/\s+/g,' ');
                        return name?[{name,path:path.pathname+path.search+path.hash}]:[];
                    }))()");
                    var rows = new JavaScriptSerializer().DeserializeObject(raw) as System.Collections.IEnumerable;
                    var entries = (rows ?? new object[0]).OfType<Dictionary<string,object>>()
                        .GroupBy(row => WorkHubApi.Text(row,"path"), StringComparer.OrdinalIgnoreCase)
                        .Select(group => group.First());
                    foreach (var entry in entries)
                    {
                        var path = WorkHubApi.Text(entry, "path");
                        if (AreaForPath(path.Split('?', '#')[0]) != area) continue;
                        AddWorkspacePage(menu,WorkHubApi.Text(entry,"name"),path,area);
                    }
                    if (menu.Items.Count != 0) break;
                    await Task.Delay(200);
                }
            }
            catch (InvalidOperationException) { }
        }
        if (!ReferenceEquals(session, desktopSession) || !anchor.IsVisible) return;
        if (menu.Items.Count == 0) menu.Items.Add(new MenuItem { Header = "No page links available here", IsEnabled = false });
        anchor.ContextMenu = menu;
        menu.IsOpen = true;
    }

    private void CloseWebWorkspace()
    {
        HideTicketStatusBesideWeb();
        if (webGateControlRequest != null && webView != null && webView.CoreWebView2 != null)
            ForgetWebStaffReceipt(webGateControlRequest);
        webGateControlRequest = null;
        webStaffControlRequest = null;
        webReview = null;
        if (webSurface == null || webSurface.Visibility != Visibility.Visible) return;
        webSurface.Visibility = Visibility.Collapsed;
        UpdateWorkspaceShortcuts();
        deskTitle.Text = webPreviousTitle;
        deskStatus.Text = webPreviousStatus;
    }
    private void ReturnFromEmbeddedSignIn()
    {
        window.Dispatcher.InvokeAsync(async () =>
        {
            if (closed || desktopSession == null) return;
            CloseWebWorkspace();
            await OpenTrestleBoard();
        });
    }
    private void ResetWebWorkspace(bool clearSession = true)
    {
        CloseWebWorkspace();
        if (webView == null) return;
        if (clearSession && webView.CoreWebView2 != null) webView.CoreWebView2.CookieManager.DeleteAllCookies();
        webView.Dispose();
        ((Grid)calendarPanel).Children.Remove(webSurface);
        webSurface = null; webView = null;
    }
    private sealed class WebReview
    {
        internal string Action, Label, Value, Scope, Stamp, Summary;
        internal DateTime Expires;
        internal bool Presented;
    }
    private WebReview webReview;
    private string webStaffControlRequest;
    private bool webStaffControlBusy;
    private static readonly string webControls = ReadWebControls();
    private static string ReadWebControls()
    {
        using (var stream = typeof(WorkHubDesk).Assembly.GetManifestResourceStream("WorkspaceControls.js"))
        using (var reader = new StreamReader(stream))
            return reader.ReadToEnd();
    }
    private async Task<string> ConfirmWebReview()
    {
        var pending = webReview;
        webReview = null;
        if (pending == null || !pending.Presented || pending.Expires <= DateTime.UtcNow || !WebWorkspaceOpen)
            return "There is no current workspace review to confirm.";
        var page = WebWorkspacePath;
        var before = await ReadWebControlMessages();
        var result = await InvokeWebControl(pending.Action, pending.Label, pending.Scope, pending.Value, pending.Stamp);
        if (true.Equals(WorkHubApi.Get(result, "invoked")))
        {
            for (int attempt = 0; attempt < 8 && WebWorkspaceOpen && WebWorkspacePath == page; attempt++)
            {
                await Task.Delay(250);
                var messages = await ReadWebControlMessages();
                var update = messages.Except(before).ToArray();
                if (update.Length > 0) return string.Join("\n", update);
            }
        }
        return WorkHubApi.Text(result,"message");
    }
    private async Task<string[]> ReadWebControlMessages()
    {
        var report = await InvokeWebControl("status", "", "", "");
        var raw = WorkHubApi.Get(report, "messages") as System.Collections.IEnumerable;
        return raw == null ? new string[0] : raw.OfType<string>().ToArray();
    }
    private async Task<Dictionary<string, object>> InvokeWebControl(string action, string label, string scope, string value, string approval = null)
    {
        if (!WebWorkspaceOpen || !IsVndrlyWebUri(webView.Source))
            return new Dictionary<string, object> { { "ok", false }, { "message", "Open the relevant VNDRLY page first." } };
        var json = new JavaScriptSerializer();
        var input = json.Serialize(new { action, label, scope, value, approval });
        var raw = await webView.ExecuteScriptAsync(webControls.Replace("JSONVALUE",input));
        return json.DeserializeObject(raw) as Dictionary<string, object> ?? new Dictionary<string,object>();
    }
    private async Task<object> OperateWebWorkspace(Dictionary<string, object> arguments)
    {
        var action = WorkHubApi.Text(arguments,"action");
        var label = WorkHubApi.Text(arguments,"label");
        var scope = WorkHubApi.Text(arguments,"scope");
        var value = WorkHubApi.Text(arguments,"value");
        if (label.Length > 300 || scope.Length > 150 || value.Length > 4000)
            return new { ok = false, message = "The workspace instruction is too long." };
        var result = await InvokeWebControl(action,label,scope,value);
        string path = WorkHubApi.Text(result,"path");
        if (path.Length > 0) return await OpenWebWorkspace(path);
        if (!true.Equals(WorkHubApi.Get(result,"needsReview"))) return result;
        var stamp = WorkHubApi.Text(result,"stamp");
        if (stamp.Length == 0) return new { ok = false, message = "The page could not prepare a review." };
        var details = WorkHubApi.Rows(result,"fields").Select(row => WorkHubApi.Text(row,"label") + ": " +
            Convert.ToString(WorkHubApi.Get(row,"value"),System.Globalization.CultureInfo.CurrentCulture)).ToArray();
        var summary = action == "set" ? "Enter “" + value + "” into " + label + "." : "Activate “" + label + "” on the current VNDRLY page.";
        if (action != "set" && details.Length != 0) summary += "\nCurrent values: " + string.Join(" · ",details);
        webReview = new WebReview { Action = action, Label = label, Scope = scope, Value = value, Stamp = stamp,
            Summary = summary, Expires = DateTime.UtcNow.AddMinutes(3) };
        return new { ok = false, needsConfirmation = true, message = summary + "\nReview the page and confirm if this is correct." };
    }

    private async Task<object> FocusWebControl(string controlId, string value)
    {
        if (!WebWorkspaceOpen || !IsVndrlyWebUri(webView.Source))
            return new { ok = false, message = "Open the relevant VNDRLY workspace page first." };
        if (value.Length > 0 || controlId.StartsWith("staff-", StringComparison.Ordinal) || controlId.StartsWith("employee-site-", StringComparison.Ordinal))
            return await InvokeRegisteredStaffControl(controlId, value);
        var json = new JavaScriptSerializer();
        string script = @"(id=>{const e=document.getElementById(id)||Array.from(document.querySelectorAll('[data-testid]')).find(x=>x.getAttribute('data-testid')===id);
            if(!(e instanceof HTMLElement)||!e.getClientRects().length||e.matches(':disabled'))return false;
            e.scrollIntoView({block:'center'});e.focus();return document.activeElement===e;})(JSONVALUE)";
        string result = await webView.ExecuteScriptAsync(script.Replace("JSONVALUE",json.Serialize(controlId)));
        return new { ok = result == "true", message = result == "true" ? "Focused the requested control." : "That control was not available." };
    }
    // ExecuteScriptAsync returns immediately for a JS Promise. Store and poll one exact
    // same-page receipt so native Ask V awaits the registered handler's canonical readback.
    private async Task<object> InvokeRegisteredStaffControl(string controlId, string value)
    {
        if (webStaffControlBusy) return new { ok = false, message = "A reviewed staff control is still in progress." };
        if (controlId.Length > 300 || value.Length > 4000) return new { ok = false, message = "The staff control instruction is too long." };
        var session = desktopSession;
        var scope = StaffScope(session);
        var page = webView.Source.AbsoluteUri;
        var request = "__vndrlyNativeStaffResult_" + Guid.NewGuid().ToString("N");
        var json = new JavaScriptSerializer();
        webStaffControlBusy = true;
        webStaffControlRequest = request;
        try
        {
            if (scope != StaffScope(await api.Session()) || !ReferenceEquals(session, desktopSession))
                return new { ok = false, message = "The active account or company changed. Review again." };
            var input = json.Serialize(new { key = request, controlId, value, page });
            var start = @"(i=>{
                if(location.href!==i.page||typeof window.__vndrlyAskVStaffControl!=='function')return false;
                window[i.key]={pending:true};
                Promise.resolve().then(()=>window.__vndrlyAskVStaffControl(i.controlId,i.value)).then(result=>{
                    if(location.href===i.page&&window[i.key])window[i.key]={pending:false,result};
                },()=>{if(location.href===i.page&&window[i.key])window[i.key]={pending:false,result:{ok:false,message:'The registered staff control failed. The save result was not verified.'}};});
                return true;
            })(JSONVALUE)";
            if (await webView.ExecuteScriptAsync(start.Replace("JSONVALUE", input)) != "true")
                return new { ok = false, message = "No current registered staff control is available. Nothing was invoked." };
            for (int attempt = 0; attempt < 300; attempt++)
            {
                if (closed || webStaffControlRequest != request || !WebWorkspaceOpen || !IsVndrlyWebUri(webView.Source) ||
                    webView.Source.AbsoluteUri != page || !ReferenceEquals(session, desktopSession) || scope != StaffScope(desktopSession))
                    return new { ok = false, message = "The workspace or company changed. The staff save result was not verified." };
                var receipt = await webView.ExecuteScriptAsync("window[" + json.Serialize(request) + "]||null");
                var parsed = json.DeserializeObject(receipt) as Dictionary<string, object>;
                if (parsed != null && false.Equals(WorkHubApi.Get(parsed, "pending")))
                {
                    if (scope != StaffScope(await api.Session()) || webStaffControlRequest != request || !WebWorkspaceOpen || webView.Source.AbsoluteUri != page)
                        return new { ok = false, message = "The account or workspace changed before completion was verified." };
                    return WorkHubApi.Get(parsed, "result") ?? new { ok = false, message = "The staff control returned no verified result." };
                }
                await Task.Delay(100);
            }
            return new { ok = false, pending = true, message = "The staff control is still pending or its receipt was lost. The save result is unknown; inspect the staff profile before retrying." };
        }
        finally
        {
            if (webStaffControlRequest == request) webStaffControlRequest = null;
            if (WebWorkspaceOpen && webView.Source.AbsoluteUri == page)
                ForgetWebStaffReceipt(request);
            webStaffControlBusy = false;
        }
    }

    private async Task<object> ApplyWebGateIntent(Dictionary<string, object> intent)
    {
        var session = desktopSession;
        var scope = StaffScope(session);
        var json = new JavaScriptSerializer();
        var name = WorkHubApi.Text(intent, "name");
        var target = name == "prefill_gate_visit" ? "/site-security" : name == "focus_control" ? WebWorkspacePath : "/gate/map";
        if (name == "open_screen")
        {
            var arguments = WorkHubApi.Get(intent, "arguments") as Dictionary<string, object>;
            var requested = WorkHubApi.Text(arguments, "path");
            if (requested.StartsWith("/gate/map?", StringComparison.Ordinal)) target = requested;
        }
        if (WebWorkspacePath != target)
        {
            var opened = json.Deserialize<Dictionary<string, object>>(json.Serialize(await OpenWebWorkspace(target)));
            if (!true.Equals(WorkHubApi.Get(opened, "ok"))) return opened;
        }
        var request = "__vndrlyNativeGateResult_" + Guid.NewGuid().ToString("N");
        var page = webView.Source.AbsoluteUri;
        if (webGateControlRequest != null) ForgetWebStaffReceipt(webGateControlRequest);
        webGateControlRequest = request;
        try
        {
            var input = json.Serialize(new { key = request, intent, page });
            var script = @"(i=>{
                const pending={pending:true};
                window[i.key]=pending;
                const current=()=>location.href===i.page&&window[i.key]===pending;
                const readScope=()=>typeof window.__vndrlyAskVGateScope==='function'?window.__vndrlyAskVGateScope():null;
                let scope=readScope();
                const sameScope=()=>{
                    const next=readScope();
                    if(scope!==null&&next!==scope)throw new Error('The Gate account or destination changed');
                    if(next!==null)scope=next;
                };
                (async()=>{
                    for(let n=0;n<100;n++){
                        if(!current())return;
                        sameScope();
                        if(typeof window.__vndrlyAskVClientIntent==='function'){
                            if(!current())return;
                            sameScope();
                            const result=await window.__vndrlyAskVClientIntent(i.intent);
                            if(current())window[i.key]={pending:false,result};
                            return;
                        }
                        await new Promise(resolve=>setTimeout(resolve,100));
                    }
                    throw new Error('The canonical Gate form bridge is unavailable');
                })().catch(()=>{if(current())window[i.key]={pending:false,result:{ok:false,message:'The canonical Gate form did not verify the action. Nothing is confirmed saved.'}};});
                return true;
            })(JSONVALUE)";
            if (scope != StaffScope(await api.Session()) || !ReferenceEquals(session, desktopSession))
                return new { ok = false, message = "The active account or company changed. Review again." };
            await webView.ExecuteScriptAsync(script.Replace("JSONVALUE", input));
            for (int attempt = 0; attempt < 300; attempt++)
            {
                if (closed || webGateControlRequest != request || !WebWorkspaceOpen || !IsVndrlyWebUri(webView.Source) || webView.Source.AbsoluteUri != page ||
                    !ReferenceEquals(session, desktopSession) || scope != StaffScope(desktopSession))
                    return new { ok = false, message = "The Gate workspace or company changed. The result was not verified." };
                var receipt = json.DeserializeObject(await webView.ExecuteScriptAsync("window[" + json.Serialize(request) + "]||null")) as Dictionary<string, object>;
                if (receipt != null && false.Equals(WorkHubApi.Get(receipt, "pending")))
                {
                    if (scope != StaffScope(await api.Session())) return new { ok = false, message = "The active company changed before verification." };
                    var result = WorkHubApi.Get(receipt, "result") as Dictionary<string, object>;
                    if (GateTaskCompletion.Verified(result)) liveAskV.GateTaskCompleted = true;
                    return (object)result ?? new { ok = false, message = "No canonical Gate receipt was returned." };
                }
                await Task.Delay(100);
            }
            return new { ok = false, pending = true, message = "The Gate action has no verified receipt yet. Inspect the form before retrying a save." };
        }
        finally
        {
            if (webGateControlRequest == request) webGateControlRequest = null;
            if (webView != null && webView.CoreWebView2 != null && webView.Source != null && webView.Source.AbsoluteUri == page)
                ForgetWebStaffReceipt(request);
        }
    }

    private void ForgetWebStaffReceipt(string request)
    {
        try { webView.ExecuteScriptAsync("delete window[" + new JavaScriptSerializer().Serialize(request) + "]").ContinueWith(task => { var ignored = task.Exception; }, TaskContinuationOptions.OnlyOnFaulted); }
        catch (InvalidOperationException) { }
        catch (System.Runtime.InteropServices.COMException) { }
    }

}

