using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;
using System.Drawing;

internal static class Setup
{
    const string RuntimeKey = @"Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
    const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\VNDRLY.VWIN";
    static string InstallRoot() { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "VNDRLY", "VWIN"); }

    static FileStream externalPayload;
    static string externalVersion;
    static bool packageRegistrationTouched;

    [STAThread]
    static int Main(string[] args)
    {
        if (!CommandAllowed(args)) return 1;
        if (args.Length == 8 && args[0] == "--apply-package") return ApplyPackage(args);
        if (args.Length == 1 && args[0] == "--uninstall") {
            var copy = Path.Combine(Path.GetTempPath(), "VWIN-Uninstall-" + Guid.NewGuid().ToString("N") + ".exe");
            File.Copy(Assembly.GetExecutingAssembly().Location, copy);
            Process.Start(new ProcessStartInfo(copy, "--uninstall-files") { UseShellExecute = true }); return 0;
        }
        if (args.Length == 1 && args[0] == "--uninstall-files") return Uninstall();
        if (args.Length == 3 && args[0] == "--verify-update-wait")
        {
            try { WaitForOldProcess(Int32.Parse(args[1]), Int64.Parse(args[2])); return 0; }
            catch { return 1; }
        }
        if (args.Length == 4 && args[0] == "--update")
        {
            var previous = Path.GetFullPath(args[3]);
            bool stopped = false;
            try {
                if (!String.Equals(Path.GetFileName(previous), "GlassWidget.exe", StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("Unexpected V/WIN executable.");
                WaitForOldProcess(Int32.Parse(args[1]), Int64.Parse(args[2]));
                stopped = true;
                var updated = Install();
                Process.Start(new ProcessStartInfo(updated) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(updated) });
                return 0;
            } catch (Exception error) {
                // An installation failure must leave the previous version usable.
                if (stopped && File.Exists(previous))
                    Process.Start(new ProcessStartInfo(previous) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(previous) });
                MessageBox.Show("V/WIN could not finish the update. " + error.Message, "V/WIN update", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
        }
        // Verification extracts only into a new directory. It never installs runtimes,
        // writes shortcuts, starts the application, or touches sign-in information.
        if (args.Length == 2 && (args[0] == "--verify-payload" || args[0] == "--verify-install-layout"))
        {
            try {
                if (args[0] == "--verify-payload") Extract(Path.GetFullPath(args[1]));
                else PrepareApplication(Path.GetFullPath(args[1]));
                return 0;
            }
            catch (Exception error) { File.WriteAllText(args[1] + ".error.txt", error.Message); return 1; }
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var form = new Form { Text = "V/WIN for VNDRLY.ai", Width = 580, Height = 355,
            StartPosition = FormStartPosition.CenterScreen, FormBorderStyle = FormBorderStyle.FixedDialog,
            MaximizeBox = false, MinimizeBox = false, BackColor = Color.FromArgb(38, 62, 84), ForeColor = Color.White,
            Font = new Font("Segoe UI", 10) };
        var logo = new PictureBox { Left = 24, Top = 24, Width = 48, Height = 48, SizeMode = PictureBoxSizeMode.Zoom };
        using (var resource = Assembly.GetExecutingAssembly().GetManifestResourceStream("VndrlyLogo.png"))
        using (var image = Image.FromStream(resource)) logo.Image = new Bitmap(image);
        var heading = new Label { Left = 86, Top = 30, Width = 450, Height = 42, Text = "V/WIN for VNDRLY.ai", Font = new Font("Segoe UI", 18, FontStyle.Bold) };
        var label = new Label { Left = 24, Top = 93, Width = 520, Height = 145,
            Text = "Your VNDRLY workspace for Windows\r\n\r\nInstalls V-WIN, voice and video helpers, and Desktop and Start menu shortcuts. Microsoft WebView2 is installed if needed (internet required).\r\n\r\nYour existing sign-in and settings are preserved." };
        var install = new Button { Text = "Install", Left = 320, Top = 260, Width = 105, Height = 34 };
        var cancel = new Button { Text = "Cancel", Left = 437, Top = 260, Width = 105, Height = 34 };
        foreach (var button in new[] { install, cancel }) { button.FlatStyle = FlatStyle.Flat; button.BackColor = Color.FromArgb(48, 84, 113); button.ForeColor = Color.White; button.FlatAppearance.BorderColor = Color.FromArgb(64, 172, 192); }
        bool installed = false, busy = false;
        string appPath = null;
        cancel.Click += delegate { form.Close(); };
        form.FormClosing += delegate(object sender, FormClosingEventArgs e) { if (busy) e.Cancel = true; };
        install.Click += async delegate {
            if (installed) { Process.Start(new ProcessStartInfo(appPath) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(appPath) }); form.Close(); return; }
            busy = true; install.Enabled = false; cancel.Enabled = false;
            label.Text = "Installing V/WIN…\r\n\r\nChecking files and required Windows components.";
            try
            {
                appPath = await Task.Run(() => Install());
                installed = true;
                label.Text = "V/WIN is installed.\r\n\r\nUse the V/WIN shortcut on your Desktop or Start menu.\r\n\r\n" + Path.GetDirectoryName(appPath);
                install.Text = "Open V/WIN"; cancel.Text = "Finish";
            }
            catch (Exception error) { label.Text = "Installation did not finish.\r\n\r\n" + error.Message; }
            finally { busy = false; install.Enabled = true; cancel.Enabled = true; }
        };
        form.Controls.AddRange(new Control[] { logo, heading, label, install, cancel });
        Application.Run(form);
        return installed ? 0 : 1;
    }

    static bool CommandAllowed(string[] args)
    {
#if UPDATER_ONLY && UNINSTALLER_ONLY
        return false;
#elif UPDATER_ONLY
        return args.Length == 8 && args[0] == "--apply-package";
#elif UNINSTALLER_ONLY
        return args.Length == 1 && (args[0] == "--uninstall" || args[0] == "--uninstall-files");
#else
        return true;
#endif
    }

    static void ConfigureExternalPackage(string path, string version, string sha, long bytes)
    {
        Version parsed;
        if (!System.Text.RegularExpressions.Regex.IsMatch(version, @"^\d{4}\.\d{1,2}\.\d{1,2}\.\d+$") || !Version.TryParse(version, out parsed)) throw new InvalidDataException("Invalid update version.");
        if (bytes <= 0 || bytes > 400000000 || !System.Text.RegularExpressions.Regex.IsMatch(sha, @"^[a-fA-F0-9]{64}$")) throw new InvalidDataException("Invalid update integrity information.");
        VerifyPathHasNoLinks(path);
        var input = new FileStream(Path.GetFullPath(path), FileMode.Open, FileAccess.Read, FileShare.Read);
        try {
            if (input.Length != bytes || !String.Equals(Hash(input), sha, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("The app update did not verify.");
            if (externalPayload != null) externalPayload.Dispose();
            externalPayload = input; externalVersion = version;
        } catch { input.Dispose(); throw; }
    }

    static void ValidatePreviousApplication(string previous)
    {
        if (!IsInstalledProcessPath(InstallRoot(), previous, "GlassWidget", 0, 0)) throw new InvalidDataException("Unexpected previous V/WIN installation.");
        var directory = Path.GetDirectoryName(Path.GetFullPath(previous));
        if (!String.Equals(Path.GetDirectoryName(directory), Path.GetFullPath(InstallRoot()), StringComparison.OrdinalIgnoreCase) || !System.Text.RegularExpressions.Regex.IsMatch(Path.GetFileName(directory), @"^\d{4}\.\d{1,2}\.\d{1,2}\.\d+-[a-f0-9]{12}$")) throw new InvalidDataException("Unexpected previous version directory.");
        VerifyPathHasNoLinks(previous);
        if (!File.Exists(previous)) throw new InvalidDataException("Previous V/WIN application is missing.");
    }

    static void ValidateUpdateProcess(int pid, long ticks, string previous)
    {
        Process process;
        try { process = Process.GetProcessById(pid); } catch (ArgumentException) { return; }
        using (process) {
            if (process.HasExited) return;
            MatchesProcessStart(process.StartTime.ToUniversalTime().Ticks, ticks, true);
            if (process.SessionId != Process.GetCurrentProcess().SessionId || !String.Equals(Path.GetFullPath(process.MainModule.FileName), previous, StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("The update process does not match the installed app.");
        }
    }

    static void ThrowIfPackageCancelled(string zip)
    {
        if (File.Exists(Path.GetFullPath(zip) + ".cancelled")) throw new InvalidOperationException("This update attempt was cancelled. V/WIN was not changed.");
    }

    static string PackageReadyPath(string zip, int pid, long ticks)
    {
        if (pid <= 0 || ticks <= 0) throw new InvalidDataException("Invalid update process identity.");
        return Path.GetFullPath(zip) + ".ready-" + pid.ToString(System.Globalization.CultureInfo.InvariantCulture) + "-" + ticks.ToString(System.Globalization.CultureInfo.InvariantCulture);
    }

    static void SignalPackageReady(string zip, int pid, long ticks, string sha)
    {
        var path = PackageReadyPath(zip, pid, ticks);
        VerifyPathHasNoLinks(path);
        // Never replace a preexisting signal or follow a link. The app clears
        // only this exact cache signal before dispatching its update worker.
        using (var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.Read)) {
            var bytes = new System.Text.UTF8Encoding(false).GetBytes(sha);
            output.Write(bytes, 0, bytes.Length); output.Flush(true);
        }
    }

    static int ApplyPackage(string[] args)
    {
        string previous = null;
        bool previousValidated = false, oldExited = false;
        try {
            previous = Path.GetFullPath(args[7]);
            ValidatePreviousApplication(previous);
            previousValidated = true;
            ConfigureExternalPackage(args[1], args[2], args[3], Int64.Parse(args[4]));
            if (!HasRuntime()) throw new InvalidOperationException("Microsoft WebView2 is missing. Run V/WIN setup to repair it.");
            // Validate and atomically stage all files while the previous app is
            // still running. A malformed package never interrupts that app.
            PrepareApplication(InstallRoot());
            ValidateUpdateProcess(Int32.Parse(args[5]), Int64.Parse(args[6]), previous);
            ThrowIfPackageCancelled(args[1]);
            SignalPackageReady(args[1], Int32.Parse(args[5]), Int64.Parse(args[6]), args[3]);
            WaitForOldProcessCore(Int32.Parse(args[5]), Int64.Parse(args[6]), true);
            oldExited = true;
            ThrowIfPackageCancelled(args[1]);
            EnsureNoRunningInstalledApplication();
            var updated = Install();
            Process.Start(new ProcessStartInfo(updated) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(updated) });
            return 0;
        } catch (Exception error) {
            // A late cancelled worker must not undo registration from a retry.
            if (File.Exists(args[1] + ".cancelled")) return 1;
            if (previousValidated && oldExited && previous != null && File.Exists(previous)) {
                try {
                    if (packageRegistrationTouched) {
                        var directory = Path.GetDirectoryName(previous);
                        RegisterApplication(InstallRoot(), directory, Path.GetFileName(directory).Split('-')[0]);
                    }
                } catch { /* A shortcut error must not prevent reopening the old app. */ }
                try { Process.Start(new ProcessStartInfo(previous) { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(previous) }); } catch { }
            }
            MessageBox.Show("V/WIN could not apply the app update. " + error.Message, "V/WIN update", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        } finally { packageRegistrationTouched = false; if (externalPayload != null) { externalPayload.Dispose(); externalPayload = null; externalVersion = null; } }
    }

    static string Install()
    {
        if (!Environment.Is64BitOperatingSystem) throw new InvalidOperationException("V/WIN requires 64-bit Windows 10 or 11.");
        if (externalPayload != null) ThrowIfPackageCancelled(externalPayload.Name);
        if (externalPayload != null && !HasRuntime()) throw new InvalidOperationException("Run V/WIN setup to repair Microsoft WebView2.");
        var root = InstallRoot();
        var destination = PrepareApplication(root);
        if (!HasRuntime())
        {
            if (externalPayload != null) throw new InvalidOperationException("App updates never install WebView2. Run V/WIN setup to repair it.");
            var setup = Path.Combine(destination, "MicrosoftEdgeWebview2Setup.exe");
            using (var process = Process.Start(new ProcessStartInfo(setup, "/silent /install") { UseShellExecute = false, CreateNoWindow = true }))
            {
                if (!process.WaitForExit(600000)) throw new InvalidOperationException("WebView2 setup is taking longer than expected. Let it finish, then run V/WIN setup again.");
                if (process.ExitCode != 0 && process.ExitCode != 3010) throw new InvalidOperationException("Microsoft WebView2 could not be installed. Check your internet connection and run setup again.");
            }
            if (!HasRuntime()) throw new InvalidOperationException("WebView2 is not ready yet. Restart Windows if requested, then run setup again.");
        }
        if (externalPayload != null) ThrowIfPackageCancelled(externalPayload.Name);
        var app = RegisterApplication(root, destination, PackageVersion());
        if (externalPayload == null) StopInstalledProcesses(root);
        return app;
    }

    static string RegisterApplication(string root, string destination, string version)
    {
        if (externalPayload != null) packageRegistrationTouched = true;
        var app = Path.Combine(destination, "GlassWidget.exe");
        Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "V-WIN.lnk"), app);
        var menu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "V-WIN");
        Directory.CreateDirectory(menu);
        Shortcut(Path.Combine(menu, "V-WIN.lnk"), app);
        var uninstaller = Path.Combine(destination, "V-WIN-Uninstall.exe");
        Shortcut(Path.Combine(menu, "V-WIN Update.lnk"), app, "--check-update", Path.Combine(destination, "V-WIN-Update.ico"));
        Shortcut(Path.Combine(menu, "Uninstall V-WIN.lnk"), uninstaller, "--uninstall", Path.Combine(destination, "V-WIN-Uninstall.ico"));
        using (var key = Registry.CurrentUser.CreateSubKey(UninstallKey)) {
            key.SetValue("DisplayName", "V/WIN for VNDRLY.ai"); key.SetValue("Publisher", "VNDRLY.ai");
            key.SetValue("DisplayVersion", version); key.SetValue("InstallLocation", root);
            key.SetValue("DisplayIcon", Path.Combine(destination, "V-WIN.ico"));
            key.SetValue("UninstallString", "\"" + uninstaller + "\" --uninstall");
            key.SetValue("NoModify", 1, RegistryValueKind.DWord); key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        }
        return app;
    }

    static bool IsInstalledProcessPath(string root, string executable, string processName, int session, int currentSession)
    {
        if (session != currentSession || Array.IndexOf(new[] { "GlassWidget", "V-WIN-Media", "ffmpeg", "ffprobe" }, processName) < 0) return false;
        var prefix = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        return Path.GetFullPath(executable).StartsWith(prefix, StringComparison.OrdinalIgnoreCase)
            && String.Equals(Path.GetFileName(executable), processName + ".exe", StringComparison.OrdinalIgnoreCase);
    }

    static void StopInstalledProcesses(string root)
    {
        VerifyPathHasNoLinks(root);
        foreach (var processName in new[] { "GlassWidget", "V-WIN-Media", "ffmpeg", "ffprobe" })
        foreach (var process in Process.GetProcessesByName(processName)) {
            try {
                // Retain the OS handle before inspection so exit/PID reuse cannot
                // redirect Close/Wait/Kill to a later process with the same PID.
                var handle = process.Handle;
                if (process.HasExited || process.Id == Process.GetCurrentProcess().Id) continue;
                var started = process.StartTime.ToUniversalTime().Ticks;
                var executable = process.MainModule.FileName;
                if (!IsInstalledProcessPath(root, executable, processName, process.SessionId, Process.GetCurrentProcess().SessionId)) continue;
                VerifyPathHasNoLinks(executable);
                if (process.HasExited || process.StartTime.ToUniversalTime().Ticks != started) continue;
                process.CloseMainWindow();
                if (process.WaitForExit(10000)) continue;
                if (process.StartTime.ToUniversalTime().Ticks != started) throw new IOException("V-WIN process identity changed.");
                process.Kill();
                if (!process.WaitForExit(10000)) throw new IOException("V-WIN is still running.");
            } catch (InvalidOperationException) { /* Process exited during inspection. */ }
            catch (System.ComponentModel.Win32Exception) {
                // Another user's inaccessible process is outside this installation.
                // Never guess its identity or terminate it.
                if (!process.HasExited && process.SessionId == Process.GetCurrentProcess().SessionId)
                    throw new IOException("A V-WIN process could not be inspected. Close V-WIN and retry.");
            } finally { process.Dispose(); }
        }
    }

    static void Shortcut(string path, string app, string arguments = "", string icon = null)
    {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic shortcut = shell.CreateShortcut(path);
        shortcut.TargetPath = app; shortcut.WorkingDirectory = Path.GetDirectoryName(app);
        shortcut.Arguments = arguments;
        shortcut.Description = "V/WIN — VNDRLY desktop workspace";
        shortcut.IconLocation = icon ?? Path.Combine(Path.GetDirectoryName(app), "V-WIN.ico");
        shortcut.Save();
    }

    static int Uninstall()
    {
        Application.EnableVisualStyles();
        if (MessageBox.Show("Uninstall V-WIN? Your saved sign-in and personal settings will be kept.", "V/WIN for VNDRLY.ai", MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return 0;
        try {
            var root = Path.GetFullPath(InstallRoot());
            VerifyPathHasNoLinks(root);
            VerifyNoLinks(root);
            var prefix = root.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            StopInstalledProcesses(root);
            foreach (var folder in new[] { Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "V-WIN"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "VNDRLY") })
            foreach (var name in new[] { "V-WIN.lnk", "V-WIN Update.lnk", "Uninstall V-WIN.lnk" }) {
                var link = Path.Combine(folder, name);
                if (!File.Exists(link)) continue;
                VerifyPathHasNoLinks(link);
                dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
                dynamic shortcut = shell.CreateShortcut(link);
                if (Path.GetFullPath((string)shortcut.TargetPath).StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) File.Delete(link);
            }
            // Remove only known version directories; never traverse junctions or user-data directories.
            foreach (var directory in Directory.GetDirectories(root)) {
                if ((File.GetAttributes(directory) & FileAttributes.ReparsePoint) != 0) throw new IOException("An unexpected installation link was found.");
                var name = Path.GetFileName(directory);
                if (!System.Text.RegularExpressions.Regex.IsMatch(name, @"^\d{4}\.\d{1,2}\.\d{1,2}\.\d+-[a-f0-9]{12}$")) continue;
                VerifyNoLinks(directory);
                RemoveVersion(directory);
            }
            foreach (var menu in new[] { Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "V-WIN"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "VNDRLY") })
                if (Directory.Exists(menu) && Directory.GetFileSystemEntries(menu).Length == 0) Directory.Delete(menu);
            Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false);
            var setup = Path.Combine(root, "V-WIN-Setup.exe");
            if (File.Exists(setup)) File.Delete(setup);
            if (Directory.GetFileSystemEntries(root).Length == 0) Directory.Delete(root);
            MessageBox.Show("V-WIN has been uninstalled. Your personal settings have been kept.", "V/WIN for VNDRLY.ai");
            return 0;
        } catch (Exception error) { MessageBox.Show("Uninstall could not finish. " + error.Message, "V/WIN for VNDRLY.ai"); return 1; }
    }

    // Only packaged files are removed. Unexpected files (including user-created
    // files in an application version) keep their containing directories intact.
    static void RemoveVersion(string directory)
    {
        VerifyPathHasNoLinks(directory);
        VerifyNoLinks(directory);
        var manifest = Path.Combine(directory, "SHA256SUMS");
        if (!File.Exists(manifest)) return;
        var prefix = Path.GetFullPath(directory).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        var files = new System.Collections.Generic.List<string>();
        foreach (var line in File.ReadAllLines(manifest)) {
            if (String.IsNullOrWhiteSpace(line)) continue;
            if (line.Length < 68 || !System.Text.RegularExpressions.Regex.IsMatch(line, @"^[a-fA-F0-9]{64}  ")) throw new InvalidDataException("Invalid installed manifest.");
            var file = Path.GetFullPath(Path.Combine(directory, line.Substring(66)));
            if (!file.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("Invalid installed manifest path.");
            files.Add(file);
        }
        foreach (var file in files) if (File.Exists(file)) File.Delete(file);
        File.Delete(manifest);
        RemoveEmptyDirectories(directory);
    }

    static void RemoveEmptyDirectories(string directory)
    {
        foreach (var child in Directory.GetDirectories(directory)) RemoveEmptyDirectories(child);
        if (Directory.GetFileSystemEntries(directory).Length == 0) Directory.Delete(directory);
    }

    static void VerifyNoLinks(string directory)
    {
        foreach (var child in Directory.GetFileSystemEntries(directory)) {
            var attributes = File.GetAttributes(child);
            if ((attributes & FileAttributes.ReparsePoint) != 0) throw new IOException("An unexpected installation link was found.");
            if ((attributes & FileAttributes.Directory) != 0) VerifyNoLinks(child);
        }
    }

    static void VerifyPathHasNoLinks(string path)
    {
        for (var current = Path.GetFullPath(path); !String.IsNullOrEmpty(current); current = Path.GetDirectoryName(current))
            if ((Directory.Exists(current) || File.Exists(current)) && (File.GetAttributes(current) & FileAttributes.ReparsePoint) != 0)
                throw new IOException("An unexpected installation link was found.");
    }

    static string PrepareApplication(string root)
    {
        VerifyPathHasNoLinks(root);
        Directory.CreateDirectory(root);
        var destination = Path.Combine(root, PackageVersion() + "-" + PayloadHash().Substring(0, 12));
        if (!Directory.Exists(destination))
        {
            // Only publish a complete, verified directory. A power loss or failed
            // extraction leaves the final path absent so the next attempt can retry.
            var staging = Path.Combine(root, ".install-" + Guid.NewGuid().ToString("N"));
            Extract(staging);
            try { Directory.Move(staging, destination); }
            catch (IOException) { if (!Directory.Exists(destination)) throw; }
        }
        VerifyPathHasNoLinks(destination);
        VerifyNoLinks(destination);
        Verify(destination);
        return destination;
    }

    static bool HasRuntime()
    {
        foreach (var hive in new[] { RegistryHive.LocalMachine, RegistryHive.CurrentUser })
        foreach (var view in new[] { RegistryView.Registry32, RegistryView.Registry64 })
            using (var root = RegistryKey.OpenBaseKey(hive, view))
            using (var key = root.OpenSubKey(RuntimeKey))
            {
                Version version;
                if (key != null && Version.TryParse(Convert.ToString(key.GetValue("pv")), out version) && version > new Version(0, 0, 0, 0)) return true;
            }
        return false;
    }

    static bool MatchesProcessStart(long actual, long expected, bool strict)
    {
        if (actual != expected && strict) throw new InvalidOperationException("The update process identity changed. V/WIN was not stopped.");
        return actual == expected;
    }

    static void EnsureNoRunningInstalledApplication()
    {
        foreach (var process in Process.GetProcessesByName("GlassWidget"))
            using (process) {
                if (!process.HasExited && process.SessionId == Process.GetCurrentProcess().SessionId && IsInstalledProcessPath(InstallRoot(), process.MainModule.FileName, "GlassWidget", process.SessionId, Process.GetCurrentProcess().SessionId))
                    throw new InvalidOperationException("Another V/WIN instance opened during the update. Close it before retrying.");
            }
    }

    static void WaitForOldProcess(int pid, long started) { WaitForOldProcessCore(pid, started, false); }

    static void WaitForOldProcessCore(int pid, long started, bool strict, int gracefulTimeout = 60000)
    {
        Process old;
        try { old = Process.GetProcessById(pid); }
        catch (ArgumentException) { return; } // Already exited; never act on a replacement PID.
        using (old)
        {
            if (old.HasExited) return;
            if (!MatchesProcessStart(old.StartTime.ToUniversalTime().Ticks, started, strict)) return;
            if (old.Id == Process.GetCurrentProcess().Id || old.ProcessName != "GlassWidget" ||
                old.SessionId != Process.GetCurrentProcess().SessionId)
                throw new InvalidOperationException("The update could not identify the previous V/WIN process.");
            if (old.WaitForExit(gracefulTimeout)) return;
            if (strict) throw new InvalidOperationException("V/WIN did not voluntarily exit. This package update was refused.");
            old.CloseMainWindow();
            if (old.WaitForExit(10000)) return;
            // Only the exact PID/start time from the app that requested this update.
            old.Kill();
            if (!old.WaitForExit(10000)) throw new InvalidOperationException("The previous V/WIN instance is still running.");
        }
    }

    static string PackageVersion()
    {
        if (externalPayload != null) return externalVersion;
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("version.txt"))
        using (var reader = new StreamReader(stream))
        {
            var version = reader.ReadToEnd().Trim();
            Version parsed;
            if (!Version.TryParse(version, out parsed)) throw new InvalidDataException("Invalid package version.");
            return version;
        }
    }

    static Stream Payload() { return externalPayload != null ? File.OpenRead(externalPayload.Name) : Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"); }
    static string Hash(Stream stream)
    {
        using (var sha = SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
    }
    static string PayloadHash() { using (var stream = Payload()) return Hash(stream); }

    static void Extract(string destination)
    {
        if (Directory.Exists(destination) || File.Exists(destination)) throw new IOException("The extraction folder must not already exist.");
        Directory.CreateDirectory(destination);
        var prefix = Path.GetFullPath(destination).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        using (var stream = Payload())
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Read))
            foreach (var entry in zip.Entries)
            {
                if (entry.FullName.Contains(":") || Path.IsPathRooted(entry.FullName)) throw new InvalidDataException("Invalid package path.");
                var file = Path.GetFullPath(Path.Combine(destination, entry.FullName));
                if (!file.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("Invalid package path.");
                if (String.IsNullOrEmpty(entry.Name)) { Directory.CreateDirectory(file); continue; }
                Directory.CreateDirectory(Path.GetDirectoryName(file));
                using (var input = entry.Open())
                using (var output = new FileStream(file, FileMode.CreateNew, FileAccess.Write)) input.CopyTo(output);
            }
        Verify(destination);
    }

    static void Verify(string directory)
    {
        var manifested = new System.Collections.Generic.HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var line in File.ReadAllLines(Path.Combine(directory, "SHA256SUMS")))
        {
            if (String.IsNullOrWhiteSpace(line)) continue;
            if (line.Length < 67 || !System.Text.RegularExpressions.Regex.IsMatch(line, @"^[a-fA-F0-9]{64}  ")) throw new InvalidDataException("Invalid package manifest.");
            var name = line.Substring(66);
            if (name.Contains(":") || Path.IsPathRooted(name)) throw new InvalidDataException("Invalid manifest path.");
            var prefix = Path.GetFullPath(directory).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            var file = Path.GetFullPath(Path.Combine(directory, name));
            if (!file.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("Invalid manifest path.");
            if (!manifested.Add(file)) throw new InvalidDataException("Duplicate manifest path.");
            using (var input = File.OpenRead(file))
                if (!String.Equals(line.Substring(0, 64), Hash(input), StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("Package file did not verify: " + name);
        }
        if (externalPayload != null) {
            foreach (var required in new[] { "GlassWidget.exe", "V-WIN-Media.exe", "V-WIN-Uninstall.exe", "V-WIN-Update.exe", "V-WIN.ico", "V-WIN-Update.ico", "V-WIN-Uninstall.ico", "Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.Wpf.dll", "WebView2Loader.dll", "VWinAdmin/VWinAdminNative.dll", "VWinAdmin/Bundle/index.windows.bundle", "VWinAdmin/runtime-proof.json" })
                if (!manifested.Contains(Path.GetFullPath(Path.Combine(directory, required)))) throw new InvalidDataException("Incomplete app update: " + required);
            foreach (var file in Directory.GetFiles(directory, "*", SearchOption.AllDirectories))
                if (!String.Equals(Path.GetFullPath(file), Path.GetFullPath(Path.Combine(directory, "SHA256SUMS")), StringComparison.OrdinalIgnoreCase) && !manifested.Contains(Path.GetFullPath(file))) throw new InvalidDataException("Unverified update file.");
        }
    }
}
