using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Threading;
using System.Threading.Tasks;

internal sealed class DesktopUpdates : IDisposable
{
    readonly Button[] buttons;
    readonly HttpClient client = new HttpClient { Timeout = TimeSpan.FromMinutes(10) };
    readonly DispatcherTimer timer = new DispatcherTimer { Interval = TimeSpan.FromHours(4) };
    DesktopRelease available;
    bool checking, downloading, disposed, lastCheckSucceeded, manualAction;
    Func<Task> installReady;

    internal DesktopUpdates(Window window, Button button) : this(window,button,null) {}
    internal DesktopUpdates(Window window, Button button, Button signInButton)
    {
        if(button==null)throw new ArgumentNullException("button");
        buttons=signInButton==null||ReferenceEquals(button,signInButton)?new[]{button}:new[]{button,signInButton};
        client.DefaultRequestHeaders.UserAgent.ParseAdd("VWIN/" + DesktopUpdatePolicy.CurrentVersion);
        Current("Checking for published updates…");
        installReady=DownloadAndInstall;
        foreach(var control in buttons)control.Click += async (sender, args) => await ManualCheckAndInstall();
        window.Loaded += async (sender, args) => await Check();
        timer.Tick += async (sender, args) => await Check();
        timer.Start();
    }

    async Task ManualCheckAndInstall()
    {
        if(checking||downloading||disposed||manualAction)return;
        manualAction=true;
        try {
            await Check();
            if(lastCheckSucceeded&&available!=null&&!disposed)await installReady();
        } finally { manualAction=false; }
    }

    void Current(string description)
    {
        foreach(var button in buttons) {
            button.IsEnabled = !downloading;
            button.Opacity = .8;
            button.SetResourceReference(Control.BackgroundProperty, "WindowControlsBackground");
            button.ToolTip = description;
            AutomationProperties.SetName(button, description);
        }
    }

    internal async Task Check()
    {
        if (checking || downloading || disposed) return;
        checking = true;lastCheckSucceeded=false;
        try {
            // The manifest advances only after both immutable packages verify.
            // A fresh query also avoids a stale CDN pointer after a snap release.
            using (var request = new HttpRequestMessage(HttpMethod.Get, DesktopUpdatePolicy.ManifestUrl + "?check=" + DateTime.UtcNow.Ticks))
            {
                request.Headers.CacheControl = new System.Net.Http.Headers.CacheControlHeaderValue { NoCache = true };
                using (var response = await client.SendAsync(request)) {
                    response.EnsureSuccessStatusCode();
                    var json = await response.Content.ReadAsStringAsync();
                    if (disposed) return;
                    var worker = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "V-WIN-Update.exe");
                    available = DesktopUpdatePolicy.SelectRelease(json, DesktopUpdatePolicy.CurrentVersion, File.Exists(worker));
                }
            }
            lastCheckSucceeded=true;RenderRelease(available);
        } catch (Exception) {
            if (!disposed && available == null) Current("Could not check for updates. Will retry automatically.");
        } finally { checking = false; }
    }

    void RenderRelease(DesktopRelease release)
    {
        available = release;
        if (release == null) { Current("V/WIN " + DesktopUpdatePolicy.CurrentVersion + " — up to date. Click to check again"); return; }
        foreach(var button in buttons) {
            button.IsEnabled = true;
            button.Opacity = 1;
            button.SetResourceReference(Control.BackgroundProperty, "ControlFocusBrush");
            button.ToolTip = "Install V/WIN " + release.version + " and restart";
            AutomationProperties.SetName(button, "Update V/WIN and restart");
        }
    }

    void Failed(Exception error)
    {
        foreach(var button in buttons) {
            button.IsEnabled = true;
            button.Opacity = 1;
            button.SetResourceReference(Control.BackgroundProperty, "ControlFocusBrush");
            button.ToolTip = "Update failed; V/WIN is still open. Click to retry. " + error.Message;
            AutomationProperties.SetName(button, "Retry V/WIN update");
        }
    }

    async Task DownloadAndInstall()
    {
        if (downloading || available == null || disposed) return;
        downloading = true;
        var release = available;
        string packageAttempt = null;
        Current("Downloading V/WIN update…");
        try {
            var directory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VWIN", "updates");
            Directory.CreateDirectory(directory);
            var installer = Path.Combine(directory, (release.isPackage ? "VWIN-Update-" : "VWIN-Setup-") + release.version + "-" + release.sha256.Substring(0, 12) + (release.isPackage ? ".zip" : ".exe"));
            if (!DesktopUpdatePolicy.Verify(installer, release))
            {
                var partial = installer + "." + Guid.NewGuid().ToString("N") + ".partial";
                using (var response = await client.GetAsync(release.url, HttpCompletionOption.ResponseHeadersRead))
                {
                    response.EnsureSuccessStatusCode();
                    if (response.Content.Headers.ContentLength.HasValue && response.Content.Headers.ContentLength.Value != release.bytes)
                        throw new InvalidDataException("The installer download size did not match the published release.");
                    using (var input = await response.Content.ReadAsStreamAsync())
                    using (var output = new FileStream(partial, FileMode.CreateNew, FileAccess.Write))
                    {
                        var buffer = new byte[81920]; long total = 0; int read;
                        while ((read = await input.ReadAsync(buffer, 0, buffer.Length)) > 0)
                        {
                            total += read;
                            if (total > release.bytes) throw new InvalidDataException("The installer download exceeded its published size.");
                            await output.WriteAsync(buffer, 0, read);
                        }
                    }
                }
                if (!DesktopUpdatePolicy.Verify(partial, release)) throw new InvalidDataException("The installer did not match the published checksum. V/WIN has stayed open.");
                // This path is our version/hash-specific updater cache, never application data.
                if (File.Exists(installer)) File.Delete(installer);
                File.Move(partial, installer);
            }
            if (disposed) return;
            using (var current = Process.GetCurrentProcess())
            {
                if (release.isPackage) {
                    var worker = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "V-WIN-Update.exe");
                    if (!File.Exists(worker)) throw new FileNotFoundException("The installed update worker is missing. V/WIN has stayed open.");
                    var attemptDirectory = Path.Combine(directory, "attempt-" + Guid.NewGuid().ToString("N"));
                    Directory.CreateDirectory(attemptDirectory);
                    packageAttempt = Path.Combine(attemptDirectory, "package.zip");
                    File.Copy(installer, packageAttempt);
                    var ticks = current.StartTime.ToUniversalTime().Ticks;
                    var ready = packageAttempt + ".ready-" + current.Id + "-" + ticks;
                    var arguments = "--apply-package \"" + packageAttempt + "\" " + release.version + " " + release.sha256 + " " + release.bytes + " " + current.Id + " " + ticks + " \"" + current.MainModule.FileName + "\"";
                    using (var handoff = Process.Start(new ProcessStartInfo(worker, arguments) { UseShellExecute = true, WorkingDirectory = directory })) {
                        Current("Preparing the V/WIN app update…");
                        await WaitForPackageReady(handoff, ready, release.sha256, 120000);
                    }
                } else {
                    var arguments = "--update " + current.Id + " " + current.StartTime.ToUniversalTime().Ticks + " \"" + current.MainModule.FileName + "\"";
                    Process.Start(new ProcessStartInfo(installer, arguments) { UseShellExecute = true, WorkingDirectory = directory });
                }
            }
            // Shutdown raises the existing cleanup handlers for media, calls and voice.
            Application.Current.Shutdown();
        } catch (Exception error) {
            if (packageAttempt != null) {
                try { File.WriteAllText(packageAttempt + ".cancelled", release.sha256); }
                catch (IOException) { /* The exact worker still refuses to force-close this app. */ }
                catch (UnauthorizedAccessException) { /* Preserve the original update failure and keep the app open. */ }
            }
            if (!disposed) Failed(error);
        } finally { downloading = false; }
    }

    private static async Task WaitForPackageReady(Process worker, string ready, string expectedHash, int timeoutMilliseconds)
    {
        if (worker == null) throw new InvalidOperationException("The update worker could not start. V/WIN has stayed open.");
        var watch = Stopwatch.StartNew();
        while (watch.ElapsedMilliseconds < timeoutMilliseconds) {
            try { if (File.Exists(ready) && String.Equals(File.ReadAllText(ready).Trim(), expectedHash, StringComparison.OrdinalIgnoreCase)) return; }
            catch (IOException) { /* The worker may still be finishing its atomic acknowledgement. */ }
            if (worker.HasExited) throw new InvalidOperationException("The app update could not be prepared. V/WIN has stayed open.");
            await Task.Delay(100);
        }
        throw new TimeoutException("The app update was not ready in time. V/WIN has stayed open.");
    }

    public void Dispose() { disposed = true; timer.Stop(); client.Dispose(); }
}
