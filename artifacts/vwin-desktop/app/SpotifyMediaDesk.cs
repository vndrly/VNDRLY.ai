using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Web;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

internal sealed partial class WorkHubDesk
{
    private const string SpotifyCallback = "http://127.0.0.1:43865/spotify-callback/";
    private const string SpotifyPlayerPage = "https://vndrly.ai/vwin/spotify-player";
    private static readonly HttpClient SpotifyHttp = new HttpClient { Timeout = TimeSpan.FromSeconds(15) };
    private readonly JavaScriptSerializer spotifyJson = new JavaScriptSerializer();
    private SpotifyPane spotifyPane;

    private sealed class SpotifyPane
    {
        internal DockPanel View;
        internal Grid ContentHost;
        internal TextBlock Status;
        internal TextBlock Track;
        internal TextBlock Artist;
        internal Image Artwork;
        internal Slider Seek;
        internal TextBlock Elapsed;
        internal TextBlock Duration;
        internal Action<bool> SetArtworkLayout;
        internal Button PlayPause;
        internal bool Paused = true;
        internal ListBox Items;
        internal string ArtworkUrl;
        internal readonly Dictionary<string,string> PlaylistArtwork = new Dictionary<string,string>();
        internal string CurrentTrackUri;
        internal string ViewedPlaylist;
        internal string SelectedPlaylist;
        internal string PlayingPlaylist;
        internal int PlaylistItemsVersion;
        internal Button Connect;
        internal Button Playlists;
        internal ContextMenu PlaylistMenu;
        internal bool LoadingPlaylists;
        internal WebView2CompositionControl Browser;
        internal WebView2CompositionControl SignInBrowser;
        internal string AccessToken;
        internal string SessionFile;
        internal string RefreshToken;
        internal DateTime ExpiresAt;
        internal string Device;
        internal string PendingPlaylist;
        internal string PendingTrack;
        internal bool Connecting;
        internal HttpListener Listener;
    }

    private async Task<object> ControlSpotify(Dictionary<string,object> args)
    {
        var action = WorkHubApi.Text(args,"action");
        var playlist = WorkHubApi.Text(args,"playlist").Trim();
        if (action == "open" || action == "playlist")
        {
            if (action == "playlist" && (playlist.Length == 0 || playlist.Length > 200))
                return new { ok = false, message = "Which Spotify playlist should I play?" };
            var pane = spotifyPane ?? await OpenSpotifyPane();
            if (pane == null) return new { ok = false, message = "The Spotify pane could not load." };
            if (action == "open") return new { ok = true, message = pane.Device == null ? pane.Status.Text : "Spotify is open in Media." };
            if (pane.Device == null)
            {
                pane.PendingPlaylist = playlist;
                pane.PendingTrack = null;
                return new { ok = false, message = "Waiting for the Spotify player…" };
            }
            try
            {
                var outcome = await StartSpotifyPlaylist(pane,playlist);
                pane.Status.Text = outcome.Item2;
                return new { ok = outcome.Item1, message = outcome.Item2 };
            }
            catch (Exception ex)
            {
                if (!(ex is HttpRequestException || ex is TaskCanceledException)) throw;
                return new { ok = false, message = "Spotify could not start the playlist." };
            }
        }

        var player = spotifyPane;
        if (player == null || player.Device == null)
            return new { ok = false, message = "Open Spotify in Media and connect your account first." };
        if (action == "play" && player.SelectedPlaylist != null && player.SelectedPlaylist != player.PlayingPlaylist)
        {
            try
            {
                var selected = await StartSpotifyPlaylist(player,player.SelectedPlaylist);
                return new { ok = selected.Item1, message = selected.Item2 };
            }
            catch (HttpRequestException) { return new { ok = false, message = "Spotify could not start this playlist." }; }
            catch (TaskCanceledException) { return new { ok = false, message = "Spotify could not start this playlist." }; }
        }
        var method = action == "pause" ? "pause" : action == "play" ? "resume" :
            action == "next" ? "nextTrack" : action == "previous" ? "previousTrack" : null;
        if (method == null) return new { ok = false, message = "Spotify did not recognize that playback control." };
        var response = await player.Browser.CoreWebView2.ExecuteScriptAsync("window.vwinSpotify.control(" + spotifyJson.Serialize(method) + ")");
        return new { ok = response == "true", message = response == "true" ? "Sent the control to Spotify." : "Spotify is not ready for that control." };
    }

    private async Task<SpotifyPane> OpenSpotifyPane()
    {
        var pane = new SpotifyPane
        {
            View = new DockPanel(),
            SessionFile = SpotifySessionFile(),
            Status = new TextBlock { TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0,0,0,8) },
            Track = new TextBlock { TextWrapping = TextWrapping.Wrap },
            Browser = new WebView2CompositionControl { AllowExternalDrop = false, DefaultBackgroundColor = System.Drawing.Color.Transparent }
        };
        var header = new StackPanel();
        var source = new DockPanel { Margin = new Thickness(0,0,0,4) };
        pane.Connect = StaffButton("Connect Spotify",async () =>
        {
            if (string.IsNullOrEmpty(pane.RefreshToken) && string.IsNullOrEmpty(pane.AccessToken))
            {
                await ConnectSpotify(pane);
                return;
            }
            try
            {
                if (pane.SessionFile != null) System.IO.File.Delete(pane.SessionFile);
                pane.RefreshToken = null;
                if (spotifyPane == pane) CloseRightProjection();
            }
            catch (System.IO.IOException) { pane.Status.Text = "Windows could not forget this Spotify connection."; }
            catch (UnauthorizedAccessException) { pane.Status.Text = "Windows could not forget this Spotify connection."; }
        });
        DockPanel.SetDock(pane.Connect,Dock.Right);
        source.Children.Add(pane.Connect);
        var identity = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
        var icon = new System.Windows.Shapes.Path
        {
            Width = 18, Height = 18, Stretch = System.Windows.Media.Stretch.Uniform,
            Fill = System.Windows.Media.Brushes.MediumSpringGreen, Margin = new Thickness(0,0,6,0),
            Data = System.Windows.Media.Geometry.Parse(
                "F0 M12,0 A12,12 0 1 1 12,24 A12,12 0 1 1 12,0 Z " +
                "M4.9,8.6 C9.4,7.3 14.8,7.7 19.4,10.1 A1,1 0 0 0 20.3,8.3 C15.2,5.7 9.4,5.3 4.4,6.7 A1,1 0 0 0 4.9,8.6 Z " +
                "M6.2,12.4 C10.3,11.3 14.2,11.7 17.8,13.7 A0.85,0.85 0 0 0 18.6,12.2 C14.7,10 10.3,9.6 5.8,10.8 A0.85,0.85 0 0 0 6.2,12.4 Z " +
                "M7.1,15.8 C10.4,14.9 13.6,15.2 16.5,16.9 A0.7,0.7 0 0 0 17.2,15.7 C14,13.9 10.4,13.5 6.8,14.4 A0.7,0.7 0 0 0 7.1,15.8 Z")
        };
        identity.Children.Add(icon);
        identity.Children.Add(new TextBlock { Text = "Spotify", FontWeight = FontWeights.SemiBold, VerticalAlignment = VerticalAlignment.Center });
        source.Children.Add(identity);
        header.Children.Add(source);
        pane.Playlists = new Button { Margin = new Thickness(0,4,0,8), IsEnabled = false,
            HorizontalAlignment = HorizontalAlignment.Left };
        pane.Playlists.SetResourceReference(FrameworkElement.StyleProperty,"GlassButton");
        System.Windows.Automation.AutomationProperties.SetName(pane.Playlists,"Your Spotify playlists");
        pane.PlaylistMenu = CreateWorkspacePagesMenu(pane.Playlists);
        SetSpotifyPlaylistPlaceholder(pane,"Your playlists");
        pane.Playlists.Click += (sender,args) => pane.PlaylistMenu.IsOpen = true;
        var artworkMode = new Button { Content = "+", Width = 24, Height = 24,
            HorizontalAlignment = HorizontalAlignment.Right, VerticalAlignment = VerticalAlignment.Top };
        artworkMode.SetResourceReference(FrameworkElement.StyleProperty,"TitleBarButton");
        artworkMode.ToolTip = "Expand player card";
        System.Windows.Automation.AutomationProperties.SetName(artworkMode,"Expand player card");
        header.Children.Add(pane.Playlists);
        header.Children.Add(BuildSpotifyNowPlaying(pane,artworkMode));
        DockPanel.SetDock(header,Dock.Top);
        pane.View.Children.Add(header);
        pane.Browser.Visibility = Visibility.Hidden;
        pane.Items = new ListBox { Background = System.Windows.Media.Brushes.Transparent, BorderThickness = new Thickness(0),
            Foreground = System.Windows.Media.Brushes.White, Padding = new Thickness(0) };
        System.Windows.Automation.AutomationProperties.SetName(pane.Items,"Songs in the selected playlist");
        ScrollViewer.SetHorizontalScrollBarVisibility(pane.Items,ScrollBarVisibility.Disabled);
        pane.Items.SelectionChanged += async (sender,args) =>
        {
            var row = pane.Items.SelectedItem as ListBoxItem;
            if (row == null || spotifyPane != pane) return;
            pane.Items.SelectedItem = null;
            var track = row.Tag as string;
            var playlist = pane.ViewedPlaylist;
            if (playlist == null || string.IsNullOrEmpty(track)) return;
            if (string.IsNullOrEmpty(pane.Device))
            {
                pane.PendingPlaylist = playlist;
                pane.PendingTrack = track;
                pane.Status.Text = "Waiting for the Spotify player…";
                return;
            }
            await PlaySpotifySelection(pane,playlist,track);
        };
        var trackArea = new Grid();
        pane.ContentHost = trackArea;
        trackArea.Children.Add(pane.Items);
        trackArea.Children.Add(new Border
        {
            Child = pane.Browser, Width = 1, Height = 1, Opacity = 0, IsHitTestVisible = false,
            HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Top
        });
        pane.View.Children.Add(trackArea);
        Action toggleMiniplayer = null;
        var compactView = false;
        var expandedArtwork = false;
        Action<bool,bool> changeView = (compact,artwork) =>
        {
            if (spotifyPane != pane || pane.Connecting) return;
            pane.SetArtworkLayout(artwork);
            pane.Playlists.Visibility = pane.Items.Visibility = compact ? Visibility.Collapsed : Visibility.Visible;
            compactView = compact;
            workspaceWidget.SetRightPaneMiniplayer(toggleMiniplayer,compactView);
            expandedArtwork = artwork;
            artworkMode.Content = artwork ? "−" : "+";
            var label = artwork ? "Collapse player card" : "Expand player card";
            artworkMode.ToolTip = label;
            System.Windows.Automation.AutomationProperties.SetName(artworkMode,label);
        };
        toggleMiniplayer = () => changeView(!compactView,false);
        artworkMode.Click += (sender,args) => changeView(compactView,!expandedArtwork);
        ShowRightProjection("Media",null,pane.View,() =>
        {
            pane.PlaylistMenu.IsOpen = false;
            workspaceWidget.SetRightPaneMiniplayer(null);
            if (pane.Listener != null) pane.Listener.Close();
            CloseSpotifySignIn(pane);
            if (spotifyPane == pane) spotifyPane = null;
            pane.Browser.Dispose();
        });
        spotifyPane = pane;
        RefreshHeaderPaneActiveState();
        workspaceWidget.SetRightPaneMiniplayer(toggleMiniplayer);
        var configured = !string.IsNullOrWhiteSpace(SpotifyClientId());
        pane.Connect.IsEnabled = configured;
        pane.Status.Text = configured ? "Connect your Spotify Premium account." : "Spotify app registration has not been configured.";
        if (configured)
        {
            pane.RefreshToken = ReadSavedSpotifyToken(pane.SessionFile);
            if (!string.IsNullOrEmpty(pane.RefreshToken))
            {
                UpdateSpotifyConnectionButton(pane);
                try { await LoadSpotifyPlayer(pane); }
                catch (InvalidOperationException)
                {
                    if (spotifyPane == pane)
                    {
                        pane.Connect.IsEnabled = true;
                        pane.Status.Text = "Spotify could not reopen the player.";
                    }
                }
            }
        }
        return pane;
    }

    private static readonly byte[] SpotifyTokenPurpose = Encoding.UTF8.GetBytes("V/WIN Spotify refresh token");

    private string SpotifySessionFile()
    {
        var id = WorkHubApi.Number(desktopSession,"userId");
        var client = SpotifyClientId();
        if (id <= 0 || string.IsNullOrWhiteSpace(client)) return null;
        string file;
        using (var sha = SHA256.Create()) file = BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(id + "/" + client))).Replace("-","");
        return System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"VWIN","Spotify",file + ".dat");
    }

    private static string ReadSavedSpotifyToken(string path)
    {
        if (path == null || !System.IO.File.Exists(path)) return null;
        try
        {
            var bytes = ProtectedData.Unprotect(System.IO.File.ReadAllBytes(path),SpotifyTokenPurpose,DataProtectionScope.CurrentUser);
            try { return Encoding.UTF8.GetString(bytes); }
            finally { Array.Clear(bytes,0,bytes.Length); }
        }
        catch (CryptographicException) { return null; }
        catch (System.IO.IOException) { return null; }
        catch (UnauthorizedAccessException) { return null; }
    }

    private static void SaveSpotifyToken(string path,string token)
    {
        if (path == null) return;
        var bytes = Encoding.UTF8.GetBytes(token);
        var temporary = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            System.IO.Directory.CreateDirectory(System.IO.Path.GetDirectoryName(path));
            System.IO.File.WriteAllBytes(temporary,ProtectedData.Protect(bytes,SpotifyTokenPurpose,DataProtectionScope.CurrentUser));
            if (System.IO.File.Exists(path)) System.IO.File.Replace(temporary,path,null);
            else System.IO.File.Move(temporary,path);
        }
        catch (CryptographicException) { }
        catch (System.IO.IOException) { }
        catch (UnauthorizedAccessException) { }
        finally
        {
            Array.Clear(bytes,0,bytes.Length);
            try { System.IO.File.Delete(temporary); }
            catch (System.IO.IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }

    private static string SpotifyClientId()
    {
        return SpotifyClientConfiguration.Resolve(Environment.GetEnvironmentVariable("VWIN_SPOTIFY_CLIENT_ID"),
            Environment.GetEnvironmentVariable("VWIN_SPOTIFY_CLIENT_ID",EnvironmentVariableTarget.User));
    }

    private void UpdateSpotifyConnectionButton(SpotifyPane pane)
    {
        var connected = !string.IsNullOrEmpty(pane.RefreshToken) || !string.IsNullOrEmpty(pane.AccessToken);
        pane.Connect.Content = connected ? "Disconnect Spotify" : "Connect Spotify";
        pane.Connect.IsEnabled = !pane.Connecting && !string.IsNullOrWhiteSpace(SpotifyClientId());
    }

    private async Task ConnectSpotify(SpotifyPane pane)
    {
        if (spotifyPane != pane || pane.Connecting) return;
        pane.Connecting = true;
        pane.Connect.IsEnabled = false;
        try
        {
            var verifier = SpotifyNonce();
            var state = SpotifyNonce();
            string challenge;
            using (var sha = SHA256.Create()) challenge = SpotifyBase64(sha.ComputeHash(Encoding.ASCII.GetBytes(verifier)));
            var query = HttpUtility.ParseQueryString("");
            query["client_id"] = SpotifyClientId();
            query["response_type"] = "code";
            query["redirect_uri"] = SpotifyCallback;
            query["code_challenge_method"] = "S256";
            query["code_challenge"] = challenge;
            query["scope"] = "streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state playlist-read-private playlist-read-collaborative";
            query["state"] = state;

            using (var listener = new HttpListener())
            {
                pane.Listener = listener;
                listener.Prefixes.Add(SpotifyCallback);
                listener.Start();
                if (!await ShowSpotifySignIn(pane,"https://accounts.spotify.com/authorize?" + query)) return;
                var deadline = Task.Delay(TimeSpan.FromMinutes(3));
                var code = "";
                while (spotifyPane == pane)
                {
                    var pending = listener.GetContextAsync();
                    if (await Task.WhenAny(pending,deadline) != pending) break;
                    var callback = await pending;
                    var valid = callback.Request.HttpMethod == "GET" && callback.Request.QueryString["state"] == state;
                    code = valid ? callback.Request.QueryString["code"] : "";
                    var message = valid && !string.IsNullOrEmpty(code) ? "Return to V/WIN for your Spotify player." :
                        valid ? "Spotify connection was not granted." : "Invalid sign-in return.";
                    var bytes = Encoding.UTF8.GetBytes(message);
                    callback.Response.StatusCode = valid ? 200 : 400;
                    callback.Response.ContentType = "text/plain; charset=utf-8";
                    callback.Response.Close(bytes,false);
                    if (valid) break;
                }
                pane.Listener = null;
                if (spotifyPane != pane) return;
                if (string.IsNullOrEmpty(code))
                {
                    pane.Status.Text = "Spotify sign-in was not completed.";
                    return;
                }
                await RequestSpotifyToken(pane,new Dictionary<string,string>
                {
                    { "grant_type","authorization_code" }, { "code",code }, { "code_verifier",verifier }, { "redirect_uri",SpotifyCallback }
                });
            }
            CloseSpotifySignIn(pane);
            if (spotifyPane == pane) await LoadSpotifyPlayer(pane);
        }
        catch (Exception ex)
        {
            if (!(ex is HttpRequestException || ex is HttpListenerException || ex is TaskCanceledException ||
                ex is System.ComponentModel.Win32Exception || ex is InvalidOperationException)) throw;
            if (spotifyPane == pane) pane.Status.Text = "Spotify could not connect. Check the app registration and Premium access.";
        }
        finally
        {
            CloseSpotifySignIn(pane);
            pane.Listener = null;
            pane.Connecting = false;
            if (spotifyPane == pane) UpdateSpotifyConnectionButton(pane);
        }
    }


    private async Task<bool> ShowSpotifySignIn(SpotifyPane pane,string authorizationUrl)
    {
        var view = new WebView2CompositionControl { AllowExternalDrop = false, DefaultBackgroundColor = System.Drawing.Color.White };
        pane.SignInBrowser = view;
        pane.Items.Visibility = Visibility.Collapsed;
        pane.ContentHost.Children.Add(view);
        var environment = await SpotifyEnvironment();
        if (spotifyPane != pane || pane.SignInBrowser != view) return false;
        await view.EnsureCoreWebView2Async(environment);
        if (spotifyPane != pane || pane.SignInBrowser != view) return false;
        var browser = view.CoreWebView2;
        browser.Settings.AreHostObjectsAllowed = false;
        browser.Settings.IsWebMessageEnabled = false;
        browser.Settings.AreDevToolsEnabled = false;
        browser.Settings.AreDefaultContextMenusEnabled = false;
        browser.PermissionRequested += (sender,args) => args.State = CoreWebView2PermissionState.Deny;
        browser.NavigationStarting += (sender,args) =>
        {
            if (IsSpotifySignInDestination(args.Uri)) return;
            args.Cancel = true;
            pane.Status.Text = "Continue with your Spotify email in this pane.";
        };
        browser.NewWindowRequested += (sender,args) =>
        {
            args.Handled = true;
            if (IsSpotifySignInDestination(args.Uri)) browser.Navigate(args.Uri);
            else pane.Status.Text = "Continue with your Spotify email in this pane.";
        };
        pane.Status.Text = "Sign in on Spotify’s page in this pane.";
        browser.Navigate(authorizationUrl);
        return true;
    }

    private static bool IsSpotifySignInDestination(string url)
    {
        Uri uri;
        if (!Uri.TryCreate(url,UriKind.Absolute,out uri) || uri.UserInfo.Length != 0) return false;
        if (uri.GetLeftPart(UriPartial.Path) == SpotifyCallback) return true;
        return uri.Scheme == "https" && uri.IsDefaultPort &&
            (uri.Host == "accounts.spotify.com" || uri.Host == "login.spotify.com" ||
             uri.Host == "www.spotify.com" || uri.Host == "open.spotify.com");
    }

    private static void CloseSpotifySignIn(SpotifyPane pane)
    {
        var view = pane.SignInBrowser;
        if (view == null) return;
        pane.SignInBrowser = null;
        pane.ContentHost.Children.Remove(view);
        pane.Items.Visibility = Visibility.Visible;
        view.Dispose();
    }

    private static Task<CoreWebView2Environment> SpotifyEnvironment()
    {
        var profile = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"VWIN","Spotify");
        return CoreWebView2Environment.CreateAsync(null,profile);
    }
    private static string SpotifyNonce()
    {
        var bytes = new byte[32];
        using (var random = RandomNumberGenerator.Create()) random.GetBytes(bytes);
        return SpotifyBase64(bytes);
    }

    private static string SpotifyBase64(byte[] bytes)
    {
        return Convert.ToBase64String(bytes).TrimEnd('=').Replace('+','-').Replace('/','_');
    }

    private async Task RequestSpotifyToken(SpotifyPane pane,Dictionary<string,string> fields)
    {
        fields["client_id"] = SpotifyClientId();
        using (var response = await SpotifyHttp.PostAsync("https://accounts.spotify.com/api/token",new FormUrlEncodedContent(fields)))
        {
            response.EnsureSuccessStatusCode();
            var data = spotifyJson.Deserialize<Dictionary<string,object>>(await response.Content.ReadAsStringAsync());
            pane.AccessToken = WorkHubApi.Text(data,"access_token");
            var refresh = WorkHubApi.Text(data,"refresh_token");
            if (refresh.Length > 0 && spotifyPane == pane)
            {
                pane.RefreshToken = refresh;
                SaveSpotifyToken(pane.SessionFile,refresh);
                UpdateSpotifyConnectionButton(pane);
            }
            pane.ExpiresAt = DateTime.UtcNow.AddSeconds(WorkHubApi.Number(data,"expires_in") - 30);
        }
    }

    private async Task<string> SpotifyToken(SpotifyPane pane)
    {
        if (DateTime.UtcNow >= pane.ExpiresAt)
        {
            await RequestSpotifyToken(pane,new Dictionary<string,string>
            {
                { "grant_type","refresh_token" }, { "refresh_token",pane.RefreshToken }
            });
        }
        return pane.AccessToken;
    }

    private async Task LoadSpotifyPlayer(SpotifyPane pane)
    {
        if (pane.Browser.CoreWebView2 != null)
        {
            pane.Browser.CoreWebView2.Reload();
            return;
        }
        var profile = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"VWIN","Spotify");
        // Only the locked-down playback view uses the relaxed media gesture policy.
        var playerProfile = System.IO.Path.Combine(profile,"Player");
        var options = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required");
        var environment = await CoreWebView2Environment.CreateAsync(null,playerProfile,options);
        if (spotifyPane != pane) return;
        await pane.Browser.EnsureCoreWebView2Async(environment);
        if (spotifyPane != pane) return;
        var browser = pane.Browser.CoreWebView2;
        browser.Settings.AreHostObjectsAllowed = false;
        browser.Settings.AreDevToolsEnabled = false;
        browser.NavigationStarting += (sender,args) => args.Cancel = args.Uri != SpotifyPlayerPage;
        browser.NewWindowRequested += (sender,args) => args.Handled = true;
        browser.PermissionRequested += (sender,args) => args.State = CoreWebView2PermissionState.Deny;
        browser.AddWebResourceRequestedFilter(SpotifyPlayerPage,CoreWebView2WebResourceContext.Document);
        browser.WebResourceRequested += (sender,args) =>
        {
            if (args.Request.Uri != SpotifyPlayerPage) return;
            var body = new System.IO.MemoryStream(Encoding.UTF8.GetBytes(SpotifyPlayerHtml));
            args.Response = environment.CreateWebResourceResponse(body,200,"OK","Content-Type: text/html; charset=utf-8");
        };
        browser.WebMessageReceived += async (sender,args) =>
        {
            if (spotifyPane != pane || args.Source != SpotifyPlayerPage) return;
            try
            {
                var message = spotifyJson.Deserialize<Dictionary<string,object>>(args.WebMessageAsJson);
                switch (WorkHubApi.Text(message,"event"))
                {
                    case "token":
                        var token = await SpotifyToken(pane);
                        if (spotifyPane == pane)
                            browser.PostWebMessageAsJson(spotifyJson.Serialize(new { token }));
                        break;
                    case "ready":
                        pane.Device = WorkHubApi.Text(message,"device");
                        UpdateSpotifyConnectionButton(pane);
                        pane.Status.Text = "";
                        var playlist = pane.PendingPlaylist;
                        var track = pane.PendingTrack;
                        pane.PendingPlaylist = null;
                        pane.PendingTrack = null;
                        if (playlist != null) await PlaySpotifySelection(pane,playlist,track);
                        await PopulateSpotifyPlaylists(pane);
                        break;
                    case "track":
                        await UpdateSpotifyNowPlaying(pane,message);
                        break;
                    case "position":
                        var duration = Math.Max(0,WorkHubApi.Number(message,"duration"));
                        var position = Math.Max(0,Math.Min(duration,WorkHubApi.Number(message,"position")));
                        pane.Duration.Text = SpotifyTime(duration);
                        pane.Elapsed.Text = SpotifyTime(position);
                        pane.Seek.IsEnabled = duration > 0;
                        pane.Seek.Maximum = Math.Max(1,duration);
                        if (!pane.Seek.IsMouseCaptureWithin) pane.Seek.Value = position;
                        break;
                    case "offline":
                    case "error":
                        pane.Device = null;
                        UpdateSpotifyConnectionButton(pane);
                        pane.Status.Text = "Spotify playback is unavailable. Check Premium access and device support.";
                        break;
                    case "autoplay":
                        pane.Status.Text = "Spotify could not start audio in this pane.";
                        break;
                }
            }
            catch (Exception ex)
            {
                if (!(ex is HttpRequestException || ex is TaskCanceledException ||
                    ex is ArgumentException || ex is InvalidOperationException)) throw;
                if (spotifyPane == pane)
                {
                    pane.Status.Text = "Spotify could not complete the playback request.";
                    UpdateSpotifyConnectionButton(pane);
                }
            }
        };
        pane.Status.Text = "Connecting the Spotify player…";
        pane.Browser.Visibility = Visibility.Visible;
        browser.Navigate(SpotifyPlayerPage);
    }

    private async Task PlaySpotifySelection(SpotifyPane pane,string playlist,string track)
    {
        string status;
        try { status = (await StartSpotifyPlaylist(pane,playlist,track)).Item2; }
        catch (HttpRequestException) { status = "Spotify could not start playback."; }
        catch (TaskCanceledException) { status = "Spotify playback request timed out."; }
        if (spotifyPane == pane) pane.Status.Text = status;
    }

    private async Task<Tuple<bool,string>> StartSpotifyPlaylist(SpotifyPane pane,string requested,string track = null)
    {
        var token = await SpotifyToken(pane);
        var reference = SpotifyPlaylistReference(requested);
        var uri = reference;
        if (uri == null)
        {
            var playlists = await ReadSpotifyPlaylists(token);
            var matches = playlists.Where(item => item.Value.Equals(requested,StringComparison.OrdinalIgnoreCase)).ToArray();
            if (matches.Length != 1) return Tuple.Create(false,matches.Length == 0 ?
                "I could not find that playlist in your Spotify library." : "More than one playlist has that name. Use the dropdown or Spotify playlist link.");
            uri = matches[0].Key;
        }
        if (spotifyPane != pane || string.IsNullOrEmpty(pane.Device))
            return Tuple.Create(false,"The Spotify player was closed or disconnected.");
        using (var request = SpotifyRequest(HttpMethod.Put,"me/player/play?device_id=" + Uri.EscapeDataString(pane.Device),token))
        {
            var playback = new Dictionary<string,object> { { "context_uri",uri } };
            if (track != null) playback["offset"] = new { uri = track };
            request.Content = new StringContent(spotifyJson.Serialize(playback),Encoding.UTF8,"application/json");
            using (var response = await SpotifyHttp.SendAsync(request))
            {
                if (!response.IsSuccessStatusCode) return Tuple.Create(false,"Spotify declined playback on this device.");
            }
        }
        if (spotifyPane == pane)
        {
            pane.PlayingPlaylist = uri;
            if (pane.SelectedPlaylist != uri)
            {
                pane.SelectedPlaylist = uri;
                var entry = pane.PlaylistMenu.Items.OfType<MenuItem>().FirstOrDefault(item => Equals(item.Tag,uri));
                if (entry != null) SetSpotifyPlaylistCaption(pane,(string)entry.Header);
                await ShowSpotifyPlaylistItems(pane,uri);
            }
        }
        return Tuple.Create(true,track == null ? "Spotify accepted the playlist playback request." : "Spotify accepted the song playback request.");
    }



    private FrameworkElement BuildSpotifyNowPlaying(SpotifyPane pane,Button artworkMode)
    {
        var frame = new Border { CornerRadius = new CornerRadius(14), Padding = new Thickness(12),
            Margin = new Thickness(0,4,0,12),
            Background = new System.Windows.Media.SolidColorBrush(System.Windows.Media.Color.FromArgb(235,19,32,48)) };
        var shadow = new System.Windows.Media.Effects.DropShadowEffect
        {
            BlurRadius = 9, ShadowDepth = 2, Direction = 270, Opacity = .18
        };
        System.Windows.Data.BindingOperations.SetBinding(shadow,
            System.Windows.Media.Effects.DropShadowEffect.ColorProperty,
            new System.Windows.Data.Binding("Color") { Source = window.FindResource("SpotifyBrandBrush") });
        frame.Effect = shadow;
        System.Windows.Automation.AutomationProperties.SetName(frame,"Spotify Now Playing");
        var grid = new Grid();
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
        grid.ColumnDefinitions.Add(new ColumnDefinition());
        grid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        grid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
        frame.Child = grid;
        pane.Artwork = new Image { Width = 56, Height = 56, Stretch = System.Windows.Media.Stretch.Uniform,
            Margin = new Thickness(0,0,10,0) };
        grid.Children.Add(pane.Artwork);

        var details = new StackPanel();
        Grid.SetColumn(details,1);
        grid.Children.Add(details);
        pane.Track.Text = "Nothing playing";
        pane.Track.FontWeight = FontWeights.SemiBold;
        pane.Track.TextWrapping = TextWrapping.NoWrap;
        pane.Track.TextTrimming = TextTrimming.CharacterEllipsis;
        details.Children.Add(pane.Track);
        pane.Artist = new TextBlock { TextTrimming = TextTrimming.CharacterEllipsis, Margin = new Thickness(0,3,26,0) };
        pane.Track.Margin = new Thickness(0,0,26,0);
        details.Children.Add(pane.Artist);

        var timeline = new DockPanel { Margin = new Thickness(0,6,0,4) };
        pane.Elapsed = new TextBlock { Text = "0:00", Margin = new Thickness(0,0,5,0) };
        pane.Duration = new TextBlock { Text = "0:00", Margin = new Thickness(5,0,0,0) };
        DockPanel.SetDock(pane.Duration,Dock.Right);
        timeline.Children.Add(pane.Elapsed);
        timeline.Children.Add(pane.Duration);
        pane.Seek = SpotifySlider(pane,"Playback position","seek",1,0);
        pane.Seek.IsEnabled = false;
        timeline.Children.Add(pane.Seek);
        details.Children.Add(timeline);

        var transport = new DockPanel();
        var volume = SpotifySlider(pane,"Volume","setVolume",1,.5);
        DockPanel.SetDock(volume,Dock.Right);
        volume.Width = 56;
        volume.Margin = new Thickness(4,0,0,0);
        transport.Children.Add(volume);
        var buttons = new StackPanel { Orientation = Orientation.Horizontal };
        buttons.Children.Add(SpotifyTransportButton(pane,"Previous track",() => "previous",
            "M 2,3 H 4 V 13 H 2 Z M 13,3 L 5,8 L 13,13 Z"));
        pane.PlayPause = SpotifyTransportButton(pane,"Play",() => pane.Paused ? "play" : "pause",
            "M 4,2 L 14,8 L 4,14 Z");
        buttons.Children.Add(pane.PlayPause);
        buttons.Children.Add(SpotifyTransportButton(pane,"Next track",() => "next",
            "M 12,3 H 14 V 13 H 12 Z M 3,3 L 11,8 L 3,13 Z"));
        transport.Children.Add(buttons);
        details.Children.Add(transport);
        Grid.SetColumnSpan(artworkMode,2);
        grid.Children.Add(artworkMode);

        pane.SetArtworkLayout = large =>
        {
            pane.Track.Margin = new Thickness(0,0,large ? 0 : 26,0);
            pane.Artist.Margin = new Thickness(0,3,large ? 0 : 26,0);
            Grid.SetRow(details,large ? 1 : 0);
            Grid.SetColumn(details,large ? 0 : 1);
            Grid.SetColumnSpan(details,large ? 2 : 1);
            Grid.SetColumnSpan(pane.Artwork,large ? 2 : 1);
            pane.Artwork.Width = pane.Artwork.Height = large ? 225 : 56;
            pane.Artwork.HorizontalAlignment = large ? HorizontalAlignment.Center : HorizontalAlignment.Left;
            pane.Artwork.Margin = large ? new Thickness(0,0,0,12) : new Thickness(0,0,10,0);
        };
        return frame;
    }

    private Slider SpotifySlider(SpotifyPane pane,string label,string action,double maximum,double initial)
    {
        var slider = new Slider { Minimum = 0, Maximum = maximum, Value = initial,
            TickFrequency = action == "seek" ? 1000 : .05, SmallChange = action == "seek" ? 5000 : .05,
            VerticalAlignment = VerticalAlignment.Center, IsMoveToPointEnabled = true };
        slider.SetResourceReference(FrameworkElement.StyleProperty,"SpotifySlider");
        System.Windows.Automation.AutomationProperties.SetName(slider,label);
        Func<Task> commit = async () =>
        {
            if (spotifyPane != pane || pane.Device == null || pane.Browser.CoreWebView2 == null) return;
            var input = action == "seek" ? Math.Round(slider.Value) : slider.Value;
            try
            {
                await pane.Browser.CoreWebView2.ExecuteScriptAsync("window.vwinSpotify.adjust(" +
                    spotifyJson.Serialize(action) + "," + spotifyJson.Serialize(input) + ")");
            }
            catch (InvalidOperationException) { }
        };
        slider.PreviewMouseLeftButtonUp += async (sender,args) => await commit();
        slider.KeyUp += async (sender,args) =>
        {
            if (args.Key == System.Windows.Input.Key.Left || args.Key == System.Windows.Input.Key.Right ||
                args.Key == System.Windows.Input.Key.Up || args.Key == System.Windows.Input.Key.Down ||
                args.Key == System.Windows.Input.Key.Home || args.Key == System.Windows.Input.Key.End ||
                args.Key == System.Windows.Input.Key.PageUp || args.Key == System.Windows.Input.Key.PageDown) await commit();
        };
        return slider;
    }

    private static string SpotifyTime(int milliseconds)
    {
        var time = TimeSpan.FromMilliseconds(Math.Max(0,milliseconds));
        return ((int)time.TotalMinutes).ToString() + ":" + time.Seconds.ToString("00");
    }

    private Button SpotifyTransportButton(SpotifyPane pane,string label,Func<string> action,string geometry)
    {
        var button = StaffButton(label,async () =>
        {
            var result = await ControlSpotify(new Dictionary<string,object> { { "action",action() } });
            if (spotifyPane == pane)
                pane.Status.Text = WorkHubApi.Text(spotifyJson.Deserialize<Dictionary<string,object>>(spotifyJson.Serialize(result)),"message");
        });
        var primary = label == "Play";
        button.SetResourceReference(FrameworkElement.StyleProperty,primary ? "SpotifySphereButton" : "TitleBarButton");
        if (primary)
        {
            using (var stream = typeof(WorkHubDesk).Assembly.GetManifestResourceStream("VndrlySphereMask.png"))
            {
                var mask = new System.Windows.Media.Imaging.BitmapImage();
                mask.BeginInit();
                mask.CacheOption = System.Windows.Media.Imaging.BitmapCacheOption.OnLoad;
                mask.StreamSource = stream;
                mask.EndInit();
                button.Resources["VndrlySphereMask"] = new System.Windows.Media.ImageBrush(mask);
            }
        }
        button.Padding = new Thickness(0);
        button.Width = primary ? 36 : 31;
        button.Height = primary ? 36 : 34;
        button.MinHeight = 0;
        button.MinWidth = 0;
        button.Margin = new Thickness(2,0,2,0);
        SetSpotifyTransportIcon(button,label,geometry);
        return button;
    }

    private static void SetSpotifyTransportIcon(Button button,string label,string geometry)
    {
        var icon = new System.Windows.Shapes.Path { Width = 14, Height = 14,
            Data = System.Windows.Media.Geometry.Parse(geometry), Stretch = System.Windows.Media.Stretch.Uniform };
        if (label == "Play") icon.RenderTransform = new System.Windows.Media.TranslateTransform(2,0);
        icon.SetBinding(System.Windows.Shapes.Path.FillProperty,new System.Windows.Data.Binding("Foreground") { Source = button });
        button.Content = icon;
        button.ToolTip = label;
        System.Windows.Automation.AutomationProperties.SetName(button,label);
    }

    private async Task ShowSpotifyPlaylistItems(SpotifyPane pane,string reference)
    {
        if (pane.ViewedPlaylist == reference) return;
        pane.ViewedPlaylist = reference;
        var version = ++pane.PlaylistItemsVersion;
        pane.Items.Items.Clear();
        var playlistId = reference.Substring("spotify:playlist:".Length);
        try
        {
            var token = await SpotifyToken(pane);
            var songs = new List<Tuple<string,string,string>>();
            for (var offset = 0; ; offset += 50)
            {
                if (spotifyPane != pane || version != pane.PlaylistItemsVersion) return;
                using (var request = SpotifyRequest(HttpMethod.Get,"playlists/" + playlistId + "/items?limit=50&offset=" + offset,token))
                using (var response = await SpotifyHttp.SendAsync(request))
                {
                    if (response.StatusCode == HttpStatusCode.Forbidden)
                    {
                        return;
                    }
                    response.EnsureSuccessStatusCode();
                    var data = spotifyJson.Deserialize<Dictionary<string,object>>(await response.Content.ReadAsStringAsync());
                    foreach (var row in WorkHubApi.Rows(data,"items"))
                    {
                        var song = ObjectField(row,"item") ?? ObjectField(row,"track");
                        var title = WorkHubApi.Text(song,"name");
                        if (title.Length == 0) continue;
                        var artist = string.Join(", ",WorkHubApi.Rows(song,"artists").Select(a => WorkHubApi.Text(a,"name")).Where(a => a.Length > 0));
                        if (artist.Length == 0) artist = WorkHubApi.Text(ObjectField(song,"show"),"name");
                        var artwork = WorkHubApi.Rows(ObjectField(song,"album") ?? song,"images")
                            .Select(image => WorkHubApi.Text(image,"url")).FirstOrDefault();
                        songs.Add(Tuple.Create(WorkHubApi.Text(song,"uri"),artist.Length == 0 ? title : title + "\n" + artist,artwork));
                    }
                    if (WorkHubApi.Text(data,"next").Length == 0) break;
                }
            }
            if (spotifyPane != pane || version != pane.PlaylistItemsVersion) return;
            pane.PlaylistArtwork.Clear();
            foreach (var song in songs)
            {
                if (!string.IsNullOrEmpty(song.Item3)) pane.PlaylistArtwork[song.Item1] = song.Item3;
                var playable = song.Item1.StartsWith("spotify:track:",StringComparison.Ordinal) ||
                    song.Item1.StartsWith("spotify:episode:",StringComparison.Ordinal);
                var row = new ListBoxItem { Tag = song.Item1, IsEnabled = playable,
                    Content = new TextBlock { Text = song.Item2, TextWrapping = TextWrapping.Wrap, Padding = new Thickness(3,2,3,2) } };
                pane.Items.Items.Add(row);
            }
            HighlightSpotifyTrack(pane);
        }
        catch (Exception ex)
        {
            if (!(ex is HttpRequestException || ex is TaskCanceledException || ex is InvalidOperationException)) throw;
            if (spotifyPane == pane && version == pane.PlaylistItemsVersion)
            {
                pane.ViewedPlaylist = null;
            }
        }
    }

    private static void HighlightSpotifyTrack(SpotifyPane pane)
    {
        foreach (ListBoxItem row in pane.Items.Items)
        {
            if (!string.IsNullOrEmpty(pane.CurrentTrackUri) && Equals(row.Tag,pane.CurrentTrackUri))
                row.Background = new System.Windows.Media.SolidColorBrush(System.Windows.Media.Color.FromArgb(69,109,140,172));
            else row.ClearValue(Control.BackgroundProperty);
        }
    }

    private async Task UpdateSpotifyNowPlaying(SpotifyPane pane,Dictionary<string,object> message)
    {
        var paused = true.Equals(WorkHubApi.Get(message,"paused"));
        if (pane.Paused != paused)
        {
            pane.Paused = paused;
            SetSpotifyTransportIcon(pane.PlayPause,paused ? "Play" : "Pause",
                paused ? "M 4,2 L 14,8 L 4,14 Z" : "M 4,3 H 7 V 13 H 4 Z M 9,3 H 12 V 13 H 9 Z");
        }
        pane.Track.Text = WorkHubApi.Text(message,"name");
        pane.Artist.Text = WorkHubApi.Text(message,"artist");
        var key = WorkHubApi.Text(message,"uri");
        if (pane.CurrentTrackUri != key)
        {
            pane.CurrentTrackUri = key;
            HighlightSpotifyTrack(pane);
        }
        var artwork = WorkHubApi.Text(message,"artwork");
        string playlistArtwork;
        pane.PlaylistArtwork.TryGetValue(key,out playlistArtwork);
        var address = SpotifyArtworkAddress(artwork) ?? SpotifyArtworkAddress(playlistArtwork);
        var source = address == null ? null : address.AbsoluteUri;
        if (source == pane.ArtworkUrl) return;
        pane.ArtworkUrl = source;
        pane.Artwork.Source = null;
        pane.Artwork.Visibility = Visibility.Collapsed;
        if (address == null) return;
        try
        {
            var bytes = await SpotifyHttp.GetByteArrayAsync(address);
            using (var image = new System.IO.MemoryStream(bytes,false))
            {
                var bitmap = new System.Windows.Media.Imaging.BitmapImage();
                bitmap.BeginInit();
                bitmap.CacheOption = System.Windows.Media.Imaging.BitmapCacheOption.OnLoad;
                bitmap.StreamSource = image;
                bitmap.DecodePixelWidth = 480;
                bitmap.EndInit();
                if (spotifyPane != pane || pane.ArtworkUrl != source) return;
                pane.Artwork.Source = bitmap;
                pane.Artwork.Visibility = Visibility.Visible;
            }
        }
        catch (Exception ex)
        {
            if (!(ex is HttpRequestException || ex is TaskCanceledException || ex is InvalidOperationException ||
                ex is ArgumentException || ex is System.IO.IOException || ex is NotSupportedException)) throw;
        }
    }

    private static Uri SpotifyArtworkAddress(string url)
    {
        Uri address;
        if (!Uri.TryCreate(url,UriKind.Absolute,out address) || address.Scheme != "https" ||
            !address.IsDefaultPort || address.UserInfo.Length != 0) return null;
        return address.Host.EndsWith(".scdn.co",StringComparison.OrdinalIgnoreCase) ||
            address.Host.EndsWith(".spotifycdn.com",StringComparison.OrdinalIgnoreCase) ? address : null;
    }

    private static void SetSpotifyPlaylistPlaceholder(SpotifyPane pane,string text)
    {
        pane.PlaylistMenu.Items.Clear();
        SetSpotifyPlaylistCaption(pane,text);
    }

    private static void SetSpotifyPlaylistCaption(SpotifyPane pane,string caption)
    {
        pane.Playlists.Content = new TextBlock { Text = caption + " ▾", TextTrimming = TextTrimming.CharacterEllipsis };
    }

    private async Task PopulateSpotifyPlaylists(SpotifyPane pane)
    {
        if (pane.LoadingPlaylists || pane.Playlists.IsEnabled) return;
        pane.LoadingPlaylists = true;
        SetSpotifyPlaylistPlaceholder(pane,"Loading playlists…");
        try
        {
            var playlists = await ReadSpotifyPlaylists(await SpotifyToken(pane));
            if (spotifyPane != pane) return;
            SetSpotifyPlaylistPlaceholder(pane,playlists.Count == 0 ? "No playlists found" : "Choose a playlist");
            foreach (var playlist in playlists.OrderBy(item => item.Value,StringComparer.CurrentCultureIgnoreCase))
            {
                var entry = new MenuItem { Header = playlist.Value, Tag = playlist.Key,
                    Style = pane.PlaylistMenu.ItemContainerStyle };
                entry.Click += async (sender,args) =>
                {
                    if (spotifyPane != pane) return;
                    pane.SelectedPlaylist = (string)entry.Tag;
                    SetSpotifyPlaylistCaption(pane,(string)entry.Header);
                    await ShowSpotifyPlaylistItems(pane,pane.SelectedPlaylist);
                };
                pane.PlaylistMenu.Items.Add(entry);
                if (pane.SelectedPlaylist == playlist.Key) SetSpotifyPlaylistCaption(pane,playlist.Value);
            }
            pane.Playlists.IsEnabled = playlists.Count > 0;
        }
        catch (HttpRequestException) { if (spotifyPane == pane) SetSpotifyPlaylistPlaceholder(pane,"Playlists unavailable"); }
        catch (TaskCanceledException) { if (spotifyPane == pane) SetSpotifyPlaylistPlaceholder(pane,"Playlists unavailable"); }
        finally { pane.LoadingPlaylists = false; }
    }

    private async Task<Dictionary<string,string>> ReadSpotifyPlaylists(string token)
    {
        var playlists = new Dictionary<string,string>(StringComparer.Ordinal);
        for (var offset = 0; ; offset += 50)
        {
            using (var request = SpotifyRequest(HttpMethod.Get,"me/playlists?limit=50&offset=" + offset,token))
            using (var response = await SpotifyHttp.SendAsync(request))
            {
                response.EnsureSuccessStatusCode();
                var data = spotifyJson.Deserialize<Dictionary<string,object>>(await response.Content.ReadAsStringAsync());
                foreach (var playlist in WorkHubApi.Rows(data,"items"))
                {
                    var name = WorkHubApi.Text(playlist,"name");
                    var id = SpotifyPlaylistReference(WorkHubApi.Text(playlist,"uri"));
                    if (name.Length > 0 && id != null) playlists[id] = name;
                }
                if (WorkHubApi.Text(data,"next").Length == 0) return playlists;
            }
        }
    }

    private static HttpRequestMessage SpotifyRequest(HttpMethod method,string path,string token)
    {
        var request = new HttpRequestMessage(method,"https://api.spotify.com/v1/" + path);
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer",token);
        return request;
    }

    private static string SpotifyPlaylistReference(string value)
    {
        string id;
        Uri address;
        if (value.StartsWith("spotify:playlist:",StringComparison.Ordinal)) id = value.Substring("spotify:playlist:".Length);
        else if (Uri.TryCreate(value,UriKind.Absolute,out address) && address.Scheme == "https" && address.IsDefaultPort &&
                 address.UserInfo.Length == 0 && address.Host == "open.spotify.com" &&
                 address.AbsolutePath.StartsWith("/playlist/",StringComparison.Ordinal))
            id = address.AbsolutePath.Substring("/playlist/".Length);
        else return null;
        return System.Text.RegularExpressions.Regex.IsMatch(id,@"\A[a-zA-Z0-9]{22}\z") ? "spotify:playlist:" + id : null;
    }

    private const string SpotifyPlayerHtml = @"<!doctype html>
<html><head><meta charset='utf-8'><title>Spotify</title>
</head><body>
<script>
const send=(event,data={})=>chrome.webview.postMessage({event,...data});
let player,waitingForToken;
chrome.webview.addEventListener('message',e=>{
  if (e.data.token && waitingForToken) {
    const callback=waitingForToken; waitingForToken=null; callback(e.data.token);
  }
});
window.vwinSpotify={control:method=>{
  if (!player || !['pause','resume','nextTrack','previousTrack'].includes(method)) return false;
  player[method]().catch(()=>send('error')); return true;
},adjust:(method,value)=>{
  if (!player || !Number.isFinite(value) || !['seek','setVolume'].includes(method)) return false;
  player[method](value).catch(()=>{}); return true;
}};
window.onSpotifyWebPlaybackSDKReady=()=>{
  player=new Spotify.Player({name:'V/WIN Media',getOAuthToken:callback=>{
    waitingForToken=callback; send('token');
  }});
  player.addListener('ready',({device_id})=>send('ready',{device:device_id}));
  player.addListener('not_ready',()=>send('offline'));
  for (const event of ['authentication_error','account_error','initialization_error','playback_error'])
    player.addListener(event,()=>send('error'));
  player.addListener('autoplay_failed',()=>send('autoplay'));
  let previousTrack;
  const publishTrack=state=>{
    const track=state?.track_window?.current_track;
    if (!track) return;
    const metadata={paused:state.paused,uri:track.uri,name:track.name,artist:(track.artists || []).map(a=>a.name).join(', '),artwork:track.album?.images?.[0]?.url || ''};
    const snapshot=JSON.stringify(metadata);
    if (snapshot === previousTrack) return;
    previousTrack=snapshot;
    send('track',metadata);
  };
  player.addListener('player_state_changed',publishTrack);
  player.connect().then(ok=>{if(!ok)send('error');}).catch(()=>send('error'));
  window.setInterval(async ()=>{
    try {
      const state=await player.getCurrentState();
      if (state) { publishTrack(state); send('position',{position:state.position,duration:state.duration}); }
    } catch {}
  },1000);
};
</script><script src='https://sdk.scdn.co/spotify-player.js' onerror='send(&quot;error&quot;)'></script>
</body></html>";
}
