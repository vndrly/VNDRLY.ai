using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Speech.Recognition;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

internal sealed class GateMapCommand
{
    public string Action { get; private set; }
    public string Target { get; private set; }

    internal GateMapCommand() { }
    internal GateMapCommand(string action, string target) { Action = action; Target = target; }

    public static GateMapCommand Parse(string request, bool allowNamedShortcut = false)
    {
        var text = request.Trim().Replace('’', '\'').TrimEnd('.', '?', '!');
        text = Regex.Replace(text, @"^(?:(?:hey (?:ask\s*v|v)[, ]+)|(?:(?:can|could|would) you )|(?:please ))+", "", RegexOptions.IgnoreCase);
        if (GateStation.IsRequest(text))
            return new GateMapCommand { Action = "open" };
        var navigation = Regex.Match(text, @"^(?:show|open|pull up|focus on|center on|zoom to|zoom in on) (?:me )?(?:the )?(?:gate map (?:for|at) |site |gate )(?<target>.+)$", RegexOptions.IgnoreCase);
        if (navigation.Success)
            return new GateMapCommand { Action = "focus", Target = navigation.Groups["target"].Value };
        var people = Regex.Match(text, @"^(?:(?:show|tell) me )?(?:who(?:'s| is|s)\s+)?on (?<kind>site|watch)(?:\s+(?:at |for |on )?(?:site )?(?<target>.+))?$", RegexOptions.IgnoreCase);
        if (people.Success)
            return new GateMapCommand { Action = people.Groups["kind"].Value.ToLowerInvariant(), Target = people.Groups["target"].Value };
        var action = text.ToLowerInvariant();
        if (new[] { "zoom in", "zoom out", "pan left", "pan right", "pan up", "pan down", "fit all gates", "show satellite",
                    "show streets", "close map details", "show gate details", "show staff", "hide staff",
                    "show saved pins", "hide saved pins", "show tracked vehicles", "hide tracked vehicles", "show gate log", "show the gate log" }.Contains(action))
            return new GateMapCommand { Action = action == "show the gate log" ? "show gate log" : action };
        if (allowNamedShortcut)
        {
            var named = Regex.Match(text, @"^(?:show me|pull up|take me to|go to|what about|how about)\s+(?<target>.+)$", RegexOptions.IgnoreCase);
            if (named.Success)
                return new GateMapCommand { Action = "focus", Target = named.Groups["target"].Value };
        }
        return null;
    }
}

internal sealed partial class WorkHubDesk
{
    private readonly DispatcherTimer mapRefresh = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(260) };
    private readonly Dictionary<Button, Point> layerMarkers = new Dictionary<Button, Point>();
    private List<GateStation> mapGates = new List<GateStation>();
    private GateMapCamera mapCamera, imageCamera;
    private FrameworkElement mapViewport, mapCard;
    private TextBlock cardTitle, cardText;
    private Point? dragPosition;
    private int mapRevision, speechRevision, mapCardRevision;
    private bool satellite;
    private MediaPlayer askVPlayer;
    private string speechFile;
    private Point? cardAnchor;
    private Size MapViewportSize { get { return new Size(mapViewport.ActualWidth, mapViewport.ActualHeight); } }
    private string currentGrammarNames;

    private void RefreshNamedLocationGrammar()
    {
        var sites = mapGates.SelectMany(gate => new[] { gate.SiteName, gate.SiteName + " " + gate.Name })
            .SelectMany(name => new[] { name, SpokenGateName(name) })
            .Where(name => !string.IsNullOrWhiteSpace(name) && name.Length <= 100)
            .Distinct(StringComparer.OrdinalIgnoreCase).OrderBy(name => name).Take(80).ToArray();
        var names = string.Join("\n", sites);
        if (currentGrammarNames == names)
            return;
        if (namedLocationGrammar != null)
        {
            recognizer.UnloadGrammar(namedLocationGrammar);
            namedLocationGrammar = null;
        }
        if (sites.Length > 0)
        {
            var phrases = new GrammarBuilder { Culture = recognizer.RecognizerInfo.Culture };
            phrases.Append(new Choices("who's on site", "who is on site", "show me who's on site",
                                       "who's on watch at", "who is on watch at", "show me the gate map for",
                                       "open the gate map for", "zoom in on site", "show me", "go to", "take me to",
                                       "check gate status for", "check gate status", "check status of", "tell me the status of"));
            phrases.Append(new Choices(sites));
            namedLocationGrammar = new Grammar(phrases) { Priority = 25 };
            recognizer.LoadGrammar(namedLocationGrammar);
        }
        currentGrammarNames = names;
    }

    private void InitializeMapControls()
    {
        mapViewport = Find<FrameworkElement>("MapViewport");
        mapCard = Find<FrameworkElement>("MapCard");
        cardTitle = Find<TextBlock>("MapCardTitle");
        cardText = Find<TextBlock>("MapCardText");
        mapViewport.SizeChanged += (sender, args) =>
        {
            mapViewport.Clip = new RectangleGeometry(new Rect(args.NewSize), 13, 13);
            mapCard.Width = Math.Max(1, Math.Min(360, args.NewSize.Width - 24));
            if (mapCamera != null && args.NewSize.Width >= 1 && args.NewSize.Height >= 1)
            {
                mapCamera.Resize(args.NewSize);
                CameraChanged();
            }
        };
        mapCard.SizeChanged += (sender, args) => PositionMapCard();
        mapStation.SelectionChanged += async (sender, args) =>
        {
            SelectMapStation();
            var selected = mapStation.SelectedItem as GateStation;
            if (!busy && selected != null && selected.Position.HasValue && gateMapBody.IsVisible)
                await Run(async () => await FocusGate(selected));
        };
        Bind("MapZoomIn", () => ApplyMapControl("zoom in"));
        Bind("MapZoomOut", () => ApplyMapControl("zoom out"));
        Bind("MapFit", () => ApplyMapControl("fit all gates"));
        Bind("MapStyle", () => ApplyMapControl(satellite ? "show streets" : "show satellite"));
        Bind("MapSiteActivity", () => OpenWebWorkspace("/site-security#site-activity", "Gate"));
        Bind("MapOnWatch", () => ExecuteMapCommand(GateMapCommand.Parse("who's on watch")));
        Bind("MapOnSite", () => ExecuteMapCommand(GateMapCommand.Parse("who's on site")));
        Bind("MapGateLog", () => ApplyMapControl("show gate log"));
        Bind("MapStaff", () => ApplyMapControl("show staff"));
        Bind("MapSavedPins", () => ApplyMapControl("show saved pins"));
        Bind("MapVehicles", () => ApplyMapControl("show tracked vehicles"));
        Bind("MapHideOverlay", () => ApplyMapControl("hide staff"));
        Find<Button>("MapCloseCard").Click += (sender, args) => CloseMapDetails();
        mapRefresh.Tick += async (sender, args) =>
        {
            mapRefresh.Stop();
            await RefreshBasemap();
        };
        mapViewport.MouseWheel += (sender, args) =>
        {
            if (mapCamera == null)
                return;
            mapCamera.Zoom(args.Delta / 120.0, args.GetPosition(mapViewport));
            CameraChanged();
            args.Handled = true;
        };
        mapViewport.MouseLeftButtonDown += (sender, args) =>
        {
            if (mapCamera == null || !mapViewport.CaptureMouse())
                return;
            dragPosition = args.GetPosition(mapViewport);
            mapViewport.Cursor = Cursors.SizeAll;
            args.Handled = true;
        };
        mapViewport.MouseMove += (sender, args) =>
        {
            if (!dragPosition.HasValue || mapCamera == null)
                return;
            var location = args.GetPosition(mapViewport);
            var offset = location - dragPosition.Value;
            dragPosition = location;
            mapCamera.Pan(offset.X, offset.Y);
            CameraChanged();
        };
        mapViewport.MouseLeftButtonUp += (sender, args) => mapViewport.ReleaseMouseCapture();
        mapViewport.LostMouseCapture += (sender, args) =>
        {
            dragPosition = null;
            mapViewport.Cursor = Cursors.Arrow;
        };
        InitializeMapFeatures();
    }

    private async Task<string> ExecuteMapCommand(GateMapCommand command)
    {
        if (gateControls.IsVisible)
            HideGateControls();
        if (command.Action == "open" || !gateMapBody.IsVisible)
        {
            deskStatus.Text = "Opening the Gate Map…";
            var opened = await LoadGateMap();
            if (opened == null || command.Action == "open")
                return opened;
        }
        if (command.Action == "site" || command.Action == "watch" || command.Action == "focus")
        {
            bool wholeSite;
            var gate = ResolveGate(command.Target, out wholeSite);
            if (!string.IsNullOrWhiteSpace(command.Target) && gate == null)
            {
                OpenMapCard("Choose a site or gate", "I couldn’t match that to one authorized location.");
                return "Which gate or site did you mean?";
            }
            if (command.Action == "watch")
                return await ShowWatches(string.IsNullOrWhiteSpace(command.Target) ? null : gate, wholeSite);
            if (gate != null && command.Action == "site")
            {
                SelectGatePosition(gate);
                return await ShowGateRecords(gate, false);
            }
            if (gate != null)
                return await FocusGate(gate);
            OpenMapCard("Choose a site", "Select a gate or say the name of an authorized site.");
            return "Which site?";
        }
        return await ApplyMapControl(command.Action);
    }

    private async Task<string> ApplyMapControl(string action)
    {
        var selected = mapStation.SelectedItem as GateStation;
        switch (action)
        {
            case "close map details": CloseMapDetails(); return "Map details closed.";
            case "show gate details": return selected == null ? "Choose a gate first." : await ShowGateDetails(selected);
            case "show gate log": return selected == null ? "Choose a gate first." : await ShowGateRecords(selected, true);
            case "show staff": return await ShowLayer("staff");
            case "show saved pins": return await ShowLayer("pins");
            case "show tracked vehicles": return await ShowLayer("vehicles");
            case "hide staff": HideMapLayer("staff"); return "Staff layer hidden.";
            case "hide saved pins": HideMapLayer("pins"); return "Saved pins hidden.";
            case "hide tracked vehicles": HideMapLayer("vehicles"); return "Vehicles hidden.";
        }
        if (mapCamera == null)
            return "No saved gate coordinates are available.";
        switch (action)
        {
            case "zoom in": mapCamera.Zoom(1, mapCamera.CenterPoint); break;
            case "zoom out": mapCamera.Zoom(-1, mapCamera.CenterPoint); break;
            case "pan left": mapCamera.Pan(160, 0); break;
            case "pan right": mapCamera.Pan(-160, 0); break;
            case "pan up": mapCamera.Pan(0, 120); break;
            case "pan down": mapCamera.Pan(0, -120); break;
            case "fit all gates":
                mapCamera = new GateMapCamera(mapMarkers.Keys.Select(gate => gate.Position.Value), MapViewportSize);
                break;
            case "show satellite":
            case "show streets":
                satellite = action == "show satellite";
                Find<Button>("MapStyle").Content = satellite ? "Streets" : "Satellite";
                break;
        }
        CameraChanged();
        return action == "fit all gates" ? "Showing all mapped gates." : "Map updated.";
    }

    private GateStation ResolveGate(string target, out bool wholeSite)
    {
        wholeSite = false;
        if (string.IsNullOrWhiteSpace(target))
            return mapStation.SelectedItem as GateStation;
        var key = Regex.Replace(target.ToLowerInvariant(), @"[^\p{L}\p{N}]+", " ").Trim();
        if (key.Length == 0)
            return null;
        Func<string, string> normalize = value => Regex.Replace(value.ToLowerInvariant(), @"[^\p{L}\p{N}]+", " ").Trim();
        var exact = mapGates.Where(gate => normalize(gate.Label) == key || normalize(gate.Name) == key ||
            normalize(SpokenGateName(gate.Label)) == key || normalize(SpokenGateName(gate.Name)) == key).ToArray();
        if (exact.Length == 1)
            return exact[0];
        if (exact.Length > 1)
            return null;
        // Only suggest a typo correction for a read-only map action. Require a
        // unique gate, and never make approximate matches on numbered tokens.
        var approximate = mapGates.Where(gate => IsNearGateLabel(key, normalize(gate.Label))).ToArray();
        if (approximate.Length == 1)
            return approximate[0];
        if (approximate.Length > 1)
            return null;
        var requested = MapSearchWords(target);
        var partial = mapGates.Where(gate => GateLabelContains(gate.Label, requested)).ToArray();
        if (partial.Length == 1)
            return partial[0];
        if (partial.Length > 1)
        {
            wholeSite = partial.Select(gate => gate.SiteId).Distinct().Count() == 1 &&
                partial.All(gate => GateLabelContains(gate.SiteName, requested));
            return wholeSite ? partial[0] : null;
        }
        var sites = mapGates.Where(gate => normalize(gate.SiteName) == key ||
            normalize(SpokenGateName(gate.SiteName)) == key).ToArray();
        if (sites.Length == 0)
            sites = mapGates.Where(gate => normalize(gate.SiteName).Contains(key)).ToArray();
        wholeSite = sites.Length > 0 && sites.Select(gate => gate.SiteId).Distinct().Count() == 1;
        return wholeSite ? sites[0] : null;
    }

    private static string[] MapSearchWords(string value)
    {
        var normalized = Regex.Replace(GateWords(value),
            @"\b(?<head>one|two|three|four|for|five|six|seven|eight|nine|[1-9]) (?<tail>[1-9][0-9])\b",
            match =>
            {
                var head = match.Groups["head"].Value;
                if (head == "for") head = "four";
                var number = head.Length == 1 ? head : Array.IndexOf(SmallNumbers, head).ToString(CultureInfo.InvariantCulture);
                return number + match.Groups["tail"].Value;
            });
        return normalized.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries)
            .Where(word => word != "the" && word != "gate" && word != "site" && word != "at" && word != "please").ToArray();
    }

    private static bool GateLabelContains(string label, string[] requested)
    {
        if (requested.Length < 2)
            return false;
        return ContainsGateWords(MapSearchWords(label), requested) ||
            ContainsGateWords(MapSearchWords(SpokenGateName(label)), requested);
    }

    private static bool ContainsGateWords(string[] label, string[] requested)
    {
        var next = 0;
        foreach (var word in label)
        {
            if (word == requested[next] && ++next == requested.Length)
                return true;
        }
        return false;
    }

    private static readonly string[] SmallNumbers = { "zero", "one", "two", "three", "four", "five", "six", "seven",
        "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen" };
    private static readonly string[] Tens = { "", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety" };

    private static string SpokenGateName(string label)
    {
        return Regex.Replace(label, @"\b[1-9][0-9]{2}\b", match =>
        {
            var number = int.Parse(match.Value, CultureInfo.InvariantCulture);
            var tail = number % 100;
            var ending = tail >= 20 ? Tens[tail / 10] + (tail % 10 == 0 ? "" : " " + SmallNumbers[tail % 10])
                : (tail < 10 ? "oh " : "") + SmallNumbers[tail];
            return SmallNumbers[number / 100] + " " + ending;
        });
    }

    private static bool IsNearGateLabel(string target, string label)
    {
        var input = target.Split(' ');
        var expected = label.Split(' ');
        if (input.Length != expected.Length || input.Length < 2)
            return false;
        var different = Enumerable.Range(0, input.Length).Where(index => input[index] != expected[index]).ToArray();
        if (different.Length != 1)
            return false;
        var a = Regex.Replace(input[different[0]], @"(.)\1+", "$1");
        var b = Regex.Replace(expected[different[0]], @"(.)\1+", "$1");
        if (!Regex.IsMatch(a, @"^\p{L}{3,}$") || !Regex.IsMatch(b, @"^\p{L}{3,}$") || a[0] != b[0])
            return false;
        if (a == b)
            return true;
        if (a.Length == b.Length)
            return a.Where((letter, index) => letter != b[index]).Count() == 1;
        if (a.Length < b.Length)
        {
            var shorter = a;
            a = b;
            b = shorter;
        }
        return a.Length == b.Length + 1 && Enumerable.Range(0, a.Length).Any(index => a.Remove(index, 1) == b);
    }

    private void SelectGatePosition(GateStation gate)
    {
        mapStation.SelectedItem = gate;
        if (mapCamera != null && gate.Position.HasValue)
        {
            mapCamera.Focus(gate.Position.Value);
            CameraChanged();
        }
    }

    private Task<string> FocusGate(GateStation gate)
    {
        SelectGatePosition(gate);
        return ShowGateDetails(gate);
    }

    private void CameraChanged()
    {
        mapRevision++;
        foreach (var marker in mapMarkers)
            SetMarkerPosition(marker.Value, marker.Key.Position.Value);
        foreach (var marker in layerMarkers)
            SetMarkerPosition(marker.Key, marker.Value);
        SeparateDeviceMarkers();
        if (imageCamera != null && imageCamera.Viewport == mapCamera.Viewport)
        {
            var anchor = new Point(0, 0);
            var before = imageCamera.DrawPoint(anchor);
            var after = mapCamera.DrawPoint(anchor);
            var ratio = mapCamera.Scale / imageCamera.Scale;
            mapBackground.RenderTransform = new MatrixTransform(ratio, 0, 0, ratio,
                                                                 after.X - before.X * ratio, after.Y - before.Y * ratio);
        }
        else
            mapBackground.RenderTransform = Transform.Identity;
        PositionMapCard();
        mapRefresh.Stop();
        mapRefresh.Start();
    }

    private void SetMarkerPosition(Button marker, Point position)
    {
        var point = mapCamera.DrawPoint(position);
        Canvas.SetLeft(marker, point.X - marker.Width / 2);
        Canvas.SetTop(marker, point.Y - marker.Height / 2);
    }

    // Separate overlapping icons on screen while retaining their measured coordinates.
    private void SeparateDeviceMarkers()
    {
        if (mapCamera == null) return;
        var placed = new List<Point>();
        foreach (var marker in layerMarkers.Where(marker => Equals(marker.Key.Tag,"staff")))
        {
            var anchor = mapCamera.DrawPoint(marker.Value);
            var point = anchor;
            for (var attempt = 0; attempt < 80 && placed.Any(other => (other - point).Length < 40); attempt++)
            {
                var radius = 44 * (1 + attempt / 8);
                var angle = attempt * Math.PI / 4;
                point = new Point(anchor.X + Math.Cos(angle) * radius,anchor.Y + Math.Sin(angle) * radius);
            }
            placed.Add(point);
            Canvas.SetLeft(marker.Key,point.X-marker.Key.Width/2);
            Canvas.SetTop(marker.Key,point.Y-marker.Key.Height/2);
        }
    }

    private Button CreateMapMarker(string name, string glyph)
    {
        var marker = new Button { Style = (Style)window.FindResource("MapMarker"), ToolTip = name, Content = glyph };
        AutomationProperties.SetName(marker, name);
        if (glyph == "G")
        {
            var icon = new System.Windows.Shapes.Path
            {
                Data = Geometry.Parse("M 1,11 V 1 H 5 V 11 M 9,11 V 1 H 13 V 11 M 5,4 H 9 M 5,8 H 9"),
                Width = 15, Height = 14, Stretch = Stretch.Uniform, StrokeThickness = 1.7,
                Stroke = Brushes.White, StrokeStartLineCap = PenLineCap.Round, StrokeEndLineCap = PenLineCap.Round
            };
            marker.Content = icon;
        }
        return marker;
    }

    private async Task RefreshBasemap()
    {
        if (mapCamera == null || closed || !gateMapBody.IsVisible)
            return;
        var version = ++mapRevision;
        var requested = mapCamera.Copy();
        try
        {
            var image = await api.GateBasemap(requested.Request, satellite);
            if (image == null || version != mapRevision || !gateMapBody.IsVisible || closed)
                return;
            using (var stream = new MemoryStream(image))
            {
                var background = new BitmapImage();
                background.BeginInit();
                background.StreamSource = stream;
                background.CacheOption = BitmapCacheOption.OnLoad;
                background.EndInit();
                mapBackground.Source = background;
            }
            imageCamera = requested;
            mapBackground.RenderTransform = Transform.Identity;
        }
        catch (System.Net.Http.HttpRequestException) { }
        catch (WorkHubRequestException) { }
        catch (TaskCanceledException) { }
        catch (FileFormatException) { }
        catch (NotSupportedException) { }
    }

    private void ClearMapCamera()
    {
        mapRefresh.Stop();
        mapRevision++;
        mapCamera = imageCamera = null;
        mapBackground.RenderTransform = Transform.Identity;
        ClearLayers();
        CloseMapDetails();
    }

    private void OpenMapCard(string title, string content, Point? anchor = null)
    {
        mapCardRevision++;
        cardAnchor = anchor;
        cardTitle.Text = title;
        cardText.Text = content;
        mapCard.Visibility = Visibility.Visible;
        PositionMapCard();
    }

    private void PositionMapCard()
    {
        mapCard.RenderTransform = Transform.Identity;
        if (!cardAnchor.HasValue || mapCamera == null || !mapCard.IsVisible)
            return;
        var pin = mapCamera.DrawPoint(cardAnchor.Value);
        var size = MapViewportSize;
        if (pin.X < 0 || pin.Y < 0 || pin.X > size.Width || pin.Y > size.Height || mapCard.ActualHeight > size.Height - 20)
            return;
        var left = Math.Max(12, Math.Min(size.Width - mapCard.ActualWidth - 12, pin.X - mapCard.ActualWidth / 2));
        var height = mapCard.ActualHeight;
        var top = pin.Y - height - 22;
        if (top < 12)
            top = Math.Max(12, Math.Min(size.Height - height - 27, pin.Y + 22));
        mapCard.RenderTransform = new TranslateTransform(left - 12, top - (size.Height - height - 28));
    }

    private void CloseMapDetails()
    {
        if (mapRightDetail != null) CloseRightProjection();
        mapCardRevision++;
        mapCard.Visibility = Visibility.Collapsed;
        cardAnchor = null;
        cardTitle.Text = cardText.Text = "";
    }

    private async Task<T> ScopedMapRead<T>(Func<Task<T>> read) where T : class
    {
        var before = await api.Session();
        var response = await read();
        var after = await api.Session();
        if (SameCompany(before, after) && SameCompany(desktopSession, before))
            return response;
        ClearSession();
        authStatus.Text = "The active VNDRLY company changed. Sign in to continue.";
        return null;
    }

    private static Dictionary<string, object> ObjectField(Dictionary<string, object> row, string key)
    {
        return WorkHubApi.Get(row, key) as Dictionary<string, object>;
    }

    private static string ReadTime(Dictionary<string, object> row, string key)
    {
        DateTimeOffset instant;
        return DateTimeOffset.TryParse(WorkHubApi.Text(row, key), CultureInfo.InvariantCulture, DateTimeStyles.None, out instant)
            ? instant.LocalDateTime.ToString("MMM d, h:mm tt") : "";
    }

    private Task<string> ShowGateDetails(GateStation gate)
    {
        ShowMapObjectProperties(gate.Label, gate.LocationSource, gate.Position);
        if (gate.Id != Guid.Empty)
            LoadGateActivity(gate, ++mapCardRevision, desktopSession);
        return Task.FromResult("Showing " + gate.Label + ".");
    }

    private void ShowMapObjectProperties(string title, string text, Point? position)
    {
        var detail = new TextBlock { TextWrapping = TextWrapping.Wrap, Text = text };
        if (position.HasValue)
            detail.Text += "\n" + position.Value.Y.ToString("F5") + ", " + position.Value.X.ToString("F5");
        mapRightDetail = detail;
        var panel = new StackPanel();
        selectedMapActions = panel;
        panel.Children.Add(detail);
        if (position.HasValue)
        {
            var point = position.Value;
            var actions = new WrapPanel { Margin = new Thickness(0,12,0,0) };
            actions.Children.Add(StaffButton("Center on map",() =>
            {
                if (mapCamera != null) { mapCamera.Focus(point); CameraChanged(); }
                return Task.CompletedTask;
            }));
            actions.Children.Add(StaffButton("Copy coordinates",() =>
            {
                Clipboard.SetText(point.Y.ToString("F6",CultureInfo.InvariantCulture) + ", " + point.X.ToString("F6",CultureInfo.InvariantCulture));
                return Task.CompletedTask;
            }));
            panel.Children.Add(actions);
            AddMapDirections(panel,point);
        }
        ShowRightProjection("Map details", title, new ScrollViewer { Content = panel, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled }, () =>
        {
            if (mapRightDetail == detail) mapRightDetail = null;
            mapCardRevision++;
        });
    }

    private TextBlock mapRightDetail;

    private async void LoadGateActivity(GateStation gate, int revision, Dictionary<string, object> session)
    {
        Dictionary<string, object> activity = null;
        try
        {
            var response = await api.GateActivity(gate.Id);
            var current = await api.Session();
            if (SameCompany(session, current))
                activity = response;
        }
        catch (System.Net.Http.HttpRequestException) { }
        catch (WorkHubRequestException) { }
        catch (TaskCanceledException) { }
        catch (InvalidOperationException) { }
        if (closed || mapRightDetail == null || revision != mapCardRevision || !ReferenceEquals(session, desktopSession))
            return;
        if (activity == null)
        {
            mapRightDetail.Text += "\nGate activity is unavailable.";
            return;
        }
        var metrics = ObjectField(activity, "metrics");
        var report = string.Format("Check-ins: {0}   Check-outs: {1}\nPending admission: {2}   Items to review: {3}",
            WorkHubApi.Number(metrics, "checkIns"), WorkHubApi.Number(metrics, "checkOuts"),
            WorkHubApi.Number(metrics, "pendingAdmission"), WorkHubApi.Number(metrics, "itemsToReview"));
        var scope = WorkHubApi.Text(activity, "scope") == "linked_gates" ? "Linked gates" : "Gate-attributed activity";
        mapRightDetail.Text += "\n\n" + scope + "\n" + report + "\nUpdated " + ReadTime(activity, "generatedAt");
    }

    private async Task<string> ShowGateRecords(GateStation gate, bool log)
    {
        if (gate.Id == Guid.Empty)
            return "That gate has no saved station ID.";
        var data = await ScopedMapRead(() => api.GateState(gate.Id));
        if (data == null)
            return null;
        var snapshot = ObjectField(data, "snapshot");
        if (snapshot == null)
            throw new InvalidOperationException("VNDRLY did not return a Gate snapshot.");
        var recordKey = log ? "records" : "outstanding";
        if (!(WorkHubApi.Get(snapshot, recordKey) is System.Collections.IList))
            throw new InvalidOperationException("VNDRLY did not return the requested Gate records.");
        var rows = WorkHubApi.Rows(snapshot, recordKey);
        if (!log)
            rows = rows.Where(row => (WorkHubApi.Text(row, "kind") == "employee" || WorkHubApi.Text(row, "kind") == "visitor") &&
                                     (WorkHubApi.Number(row, "siteId") == gate.SiteId ||
                                      (WorkHubApi.Number(row, "siteId") == 0 && ObjectField(snapshot, "linkedScope") == null)));
        var people = rows.GroupBy(row => WorkHubApi.Text(row, "id")).Select(group => group.First()).ToArray();
        var lines = people.Select(row => string.Join(" · ", new[] { WorkHubApi.Text(row, "name"),
            WorkHubApi.Text(row, "company"), ReadTime(row, "checkIn") }.Where(value => value.Length > 0)));
        var summary = people.Length == 0 ? (log ? "No Gate Log records in this view." : "No people are currently recorded on site.")
            : people.Length + (log ? " Gate Log records." : " people recorded on site.");
        OpenMapCard((log ? "Gate Log · " : "Site Presence · ") + (log ? gate.Label : gate.SiteName),
                    summary + "\n" + string.Join("\n", lines) + "\nUpdated " + ReadTime(snapshot, "generatedAt"));
        return summary;
    }

    private async Task<string> ShowWatches(GateStation gate, bool wholeSite)
    {
        var result = await ScopedMapRead(api.GateWatches);
        if (result == null)
            return null;
        if (!(WorkHubApi.Get(result, "watches") is System.Collections.IList))
            throw new InvalidOperationException("VNDRLY did not return current watches.");
        var watches = WorkHubApi.Rows(result, "watches").Where(row => gate == null ||
            (WorkHubApi.Number(row, "siteId") == gate.SiteId && (wholeSite ||
             WorkHubApi.Text(row, "stationId").Equals(gate.Id.ToString(), StringComparison.OrdinalIgnoreCase)))).ToArray();
        var lines = watches.Select(row => WorkHubApi.Text(row, "name") + " · " + WorkHubApi.Text(row, "gateName") +
            " · " + (string.IsNullOrEmpty(WorkHubApi.Text(row, "watchId")) ? "On duty" : "On watch") + " since " + ReadTime(row, "startedAt") +
            (true.Equals(WorkHubApi.Get(row, "canManage")) ? " · Management available in Site Security" : ""));
        var summary = watches.Length == 0 ? "No active watch or duty was returned for this selection." :
            watches.Length + " active watch or duty " + (watches.Length == 1 ? "record." : "records.");
        OpenMapCard("On watch" + (gate == null ? "" : " · " + (wholeSite ? gate.SiteName : gate.Label)), summary + "\n" + string.Join("\n", lines));
        return summary;
    }

    private bool peopleCameraFitted;
    private bool staffLayerEnabled = true;

    private static Task<Dictionary<string,object>> ReadDesktopMapLocation()
    {
        return Task.Run(() => {
            using (var watcher = new System.Device.Location.GeoCoordinateWatcher(System.Device.Location.GeoPositionAccuracy.High))
            {
                if (!watcher.TryStart(false,TimeSpan.FromSeconds(8)) || watcher.Position.Location.IsUnknown) return null;
                var fix = watcher.Position;
                var point = fix.Location;
                var location = new Dictionary<string,object> {
                    {"latitude",point.Latitude},{"longitude",point.Longitude},
                    {"capturedAt",fix.Timestamp.UtcDateTime.ToString("o")}
                };
                var current = DateTime.UtcNow - fix.Timestamp.UtcDateTime <= TimeSpan.FromMinutes(2);
                return new Dictionary<string,object> {
                    {"name","V/WIN · This PC"},{"deviceName",Environment.MachineName},
                    {"assignment","Windows device location"},{"location",current ? location : null},
                    {"lastKnownLocation",current ? null : location},
                    {"locationReason",current ? "current" : "last_known_windows_location"}
                };
            }
        });
    }

    private async Task<string> ShowLayer(string layer,bool openPanel = true)
    {
        if (layer == "staff" && openPanel) staffLayerEnabled = true;
        var coverage = await ScopedMapRead(api.GateCoverage);
        if (coverage == null || mapCamera == null)
            return null;
        foreach (var existing in layerMarkers.Keys.Where(marker => Equals(marker.Tag,layer)).ToArray())
        {
            gatePins.Children.Remove(existing);
            layerMarkers.Remove(existing);
        }
        var count = 0;
        var people = new StackPanel();
        var rows = WorkHubApi.Rows(coverage,layer).ToList();
        if (layer == "staff")
        {
            rows = rows.SelectMany(person => {
                var devices = WorkHubApi.Rows(person,"deviceLocations").ToArray();
                if (devices.Length == 0) return new[] {person};
                return devices.Select(device => {
                    var row = new Dictionary<string,object>(person);
                    foreach (var field in device) row[field.Key] = field.Value;
                    row["name"] = WorkHubApi.Text(person,"name") + " · " + WorkHubApi.Text(device,"deviceName");
                    return row;
                });
            }).ToList();
            if (!mapHistoryInstant.HasValue)
            {
            var session = desktopSession;
            Dictionary<string,object> desktopLocation = null;
            try { desktopLocation = await ReadDesktopMapLocation(); }
            catch (System.Security.SecurityException) { }
            catch (InvalidOperationException) { }
            if (!ReferenceEquals(session,desktopSession) || mapCamera == null) return null;
            if (desktopLocation != null) rows.Add(desktopLocation);
            }
        }
        foreach (var row in rows)
        {
            var currentLocation = layer == "staff" ? ObjectField(row,"location") : row;
            var location = currentLocation ?? (layer == "staff" ? ObjectField(row,"lastKnownLocation") : null);
            var position = GateStation.ReadPosition(location);
            var lastKnown = layer == "staff" && currentLocation == null && position.HasValue;
            if (layer == "staff")
            {
                var personName = WorkHubApi.Text(row,"name");
                var state = position.HasValue ? lastKnown ? "Last known location" : "Current location" :
                    WorkHubApi.Text(row,"locationReason").Replace('_',' ');
                var person = StaffButton(personName + " · " + state,() =>
                {
                    ShowMapObjectProperties(personName,state + "\n" + WorkHubApi.Text(row,"assignment") +
                        "\n" + ReadTime(location,"capturedAt"),position);
                    if (position.HasValue && mapCamera != null) { mapCamera.Focus(position.Value); CameraChanged(); }
                    return Task.CompletedTask;
                });
                person.HorizontalContentAlignment = HorizontalAlignment.Left;
                person.Margin = new Thickness(0,0,0,6);
                people.Children.Add(person);
            }
            if (!position.HasValue) continue;
            var name = WorkHubApi.Text(row, layer == "staff" ? "name" : layer == "pins" ? "label" : "vehicleLabel");
            if (string.IsNullOrWhiteSpace(name))
                name = layer == "vehicles" ? "Tracked vehicle" : "Map object";
            var type = layer == "staff" ? lastKnown ? "Staff · last known location" : "Staff · current location" : layer == "pins" ? "Saved pin" : "Tracked vehicle";
            var detail = string.Join("\n", new[] { type, WorkHubApi.Text(row, "assignment"), WorkHubApi.Text(row, "notes"),
                WorkHubApi.Text(row, "driverName"), WorkHubApi.Text(row, "destinationName"),
                WorkHubApi.Text(row, "locationReason").Replace('_', ' '), ReadTime(location, "capturedAt"),
                ReadTime(row, "observedAt"), ReadTime(row, "createdAt") }.Where(value => value.Length > 0));
            var facts = new[] {
                Tuple.Create("Company","companyName"),Tuple.Create("Driver","driverName"),
                Tuple.Create("Run","title"),Tuple.Create("Ticket","ticketNumber"),Tuple.Create("Origin","originName"),
                Tuple.Create("Destination","destinationName"),Tuple.Create("Speed (mph)","speedMph"),
                Tuple.Create("ETA (minutes)","etaMinutes"),Tuple.Create("Heading (degrees)","headingDegrees"),
                Tuple.Create("GPS accuracy (meters)","accuracyMeters")
            }.Select(field => Tuple.Create(field.Item1,MapValue(row,field.Item2)))
                .Where(field => !string.IsNullOrEmpty(field.Item2)).Select(field => field.Item1 + ": " + field.Item2);
            detail = string.Join("\n",new[] { detail }.Concat(facts));
            var button = CreateMapMarker(name, type.Substring(0, 1));
            button.Tag = layer;
            Panel.SetZIndex(button,layer == "staff" ? 10 : 3);
            if (layer == "staff")
            {
                button.Content = new System.Windows.Shapes.Path
                {
                    Data = Geometry.Parse("M 8,1 A 3,3 0 1 1 8,7 A 3,3 0 1 1 8,1 M 2,15 C 2,8 14,8 14,15 Z"),
                    Width = 16, Height = 18, Stretch = Stretch.Uniform, Fill = Brushes.White
                };
                button.Width = button.Height = 36;
                button.BorderThickness = new Thickness(2);
            }
            button.ToolTip = name + "\n" + type + "\nClick for details";
            button.MouseEnter += (sender,args) => button.Opacity = .8;
            button.MouseLeave += (sender,args) => button.Opacity = 1;
            button.Background = lastKnown ? Brushes.SlateGray : layer == "staff" ? Brushes.Teal : Brushes.DarkSlateGray;
            button.Click += (sender, args) => {
                if (layer == "pins") ShowSavedPin(row,position.Value);
                else ShowMapObjectProperties(name,detail,position);
            };
            layerMarkers.Add(button, position.Value);
            gatePins.Children.Add(button);
            SetMarkerPosition(button, position.Value);
            count++;
        }
        if (layer == "staff" && count > 0 && (openPanel || !peopleCameraFitted))
        {
            peopleCameraFitted = true;
            mapCamera = new GateMapCamera(mapMarkers.Keys.Where(gate => gate.Position.HasValue).Select(gate => gate.Position.Value)
                .Concat(layerMarkers.Where(marker => Equals(marker.Key.Tag,"staff")).Select(marker => marker.Value)),MapViewportSize);
            CameraChanged();
        }
        var summary = count + " mapped " + (layer == "pins" ? "saved pins" : layer == "staff" ? "staff locations" : "vehicles") + ".";
        SeparateDeviceMarkers();
        if (openPanel && layer == "staff")
        {
            var panel = new StackPanel();
            panel.Children.Add(new TextBlock { Text = summary, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0,0,0,8) });
            panel.Children.Add(people);
            ShowRightProjection("People","People on the map",new ScrollViewer { Content = panel, VerticalScrollBarVisibility = ScrollBarVisibility.Auto });
        }
        else if (openPanel) OpenMapCard("Gate Map overlay", summary);
        return summary;
    }

    private void ClearLayers()
    {
        foreach (var marker in layerMarkers.Keys)
            gatePins.Children.Remove(marker);
        layerMarkers.Clear();
    }

    private async void Speak(string message)
    {
        StopSpeech();
        var version = speechRevision;
        try
        {
            var audio = await api.AskVSpeech(message);
            if (audio == null || closed || version != speechRevision)
                return;
            speechFile = Path.Combine(Path.GetTempPath(), "vwin-" + Guid.NewGuid().ToString("N") + ".mp3");
            File.WriteAllBytes(speechFile, audio);
            askVPlayer = new MediaPlayer();
            askVPlayer.MediaEnded += (sender, args) => StopSpeech();
            askVPlayer.MediaFailed += (sender, args) => StopSpeech();
            askVPlayer.Open(new Uri(speechFile));
            askVPlayer.Play();
        }
        catch (Exception)
        {
            if (version == speechRevision)
                StopSpeech();
        }
    }

    private void StopSpeech()
    {
        speechRevision++;
        if (askVPlayer != null)
        {
            askVPlayer.Close();
            askVPlayer = null;
        }
        if (speechFile == null)
            return;
        try { File.Delete(speechFile); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        speechFile = null;
    }
}


