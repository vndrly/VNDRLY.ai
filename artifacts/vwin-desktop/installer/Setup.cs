using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class Setup
{
    const string RuntimeKey = @"Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";

    [STAThread]
    static int Main(string[] args)
    {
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
        var form = new Form { Text = "Install V/WIN", Width = 510, Height = 280,
            StartPosition = FormStartPosition.CenterScreen, FormBorderStyle = FormBorderStyle.FixedDialog,
            MaximizeBox = false, MinimizeBox = false };
        var label = new Label { Left = 24, Top = 24, Width = 450, Height = 110,
            Text = "V/WIN for Windows\r\n\r\nInstalls the complete desktop app, voice and video helpers, and shortcuts for your Windows account. Microsoft WebView2 will be installed if missing (internet required).\r\n\r\nYour existing sign-in and settings are preserved." };
        var install = new Button { Text = "Install", Left = 274, Top = 175, Width = 95 };
        var cancel = new Button { Text = "Cancel", Left = 379, Top = 175, Width = 95 };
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
        form.Controls.AddRange(new Control[] { label, install, cancel });
        Application.Run(form);
        return installed ? 0 : 1;
    }

    static string Install()
    {
        if (!Environment.Is64BitOperatingSystem) throw new InvalidOperationException("V/WIN requires 64-bit Windows 10 or 11.");
        var root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "VNDRLY", "VWIN");
        var destination = PrepareApplication(root);
        if (!HasRuntime())
        {
            var setup = Path.Combine(destination, "MicrosoftEdgeWebview2Setup.exe");
            using (var process = Process.Start(new ProcessStartInfo(setup, "/silent /install") { UseShellExecute = false, CreateNoWindow = true }))
            {
                if (!process.WaitForExit(600000)) throw new InvalidOperationException("WebView2 setup is taking longer than expected. Let it finish, then run V/WIN setup again.");
                if (process.ExitCode != 0 && process.ExitCode != 3010) throw new InvalidOperationException("Microsoft WebView2 could not be installed. Check your internet connection and run setup again.");
            }
            if (!HasRuntime()) throw new InvalidOperationException("WebView2 is not ready yet. Restart Windows if requested, then run setup again.");
        }
        var app = Path.Combine(destination, "GlassWidget.exe");
        Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "V-WIN.lnk"), app);
        var menu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "VNDRLY");
        Directory.CreateDirectory(menu);
        Shortcut(Path.Combine(menu, "V-WIN.lnk"), app);
        return app;
    }

    static void Shortcut(string path, string app)
    {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic shortcut = shell.CreateShortcut(path);
        shortcut.TargetPath = app; shortcut.WorkingDirectory = Path.GetDirectoryName(app);
        shortcut.Description = "V/WIN — VNDRLY desktop workspace";
        shortcut.IconLocation = Path.Combine(Path.GetDirectoryName(app), "V-WIN.ico");
        shortcut.Save();
    }

    static string PrepareApplication(string root)
    {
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

    static void WaitForOldProcess(int pid, long started)
    {
        Process old;
        try { old = Process.GetProcessById(pid); }
        catch (ArgumentException) { return; } // Already exited; never act on a replacement PID.
        using (old)
        {
            if (old.HasExited) return;
            if (old.StartTime.ToUniversalTime().Ticks != started) return;
            if (old.Id == Process.GetCurrentProcess().Id || old.ProcessName != "GlassWidget" ||
                old.SessionId != Process.GetCurrentProcess().SessionId)
                throw new InvalidOperationException("The update could not identify the previous V/WIN process.");
            if (old.WaitForExit(60000)) return;
            old.CloseMainWindow();
            if (old.WaitForExit(10000)) return;
            // Only the exact PID/start time from the app that requested this update.
            old.Kill();
            if (!old.WaitForExit(10000)) throw new InvalidOperationException("The previous V/WIN instance is still running.");
        }
    }

    static string PackageVersion()
    {
        using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("version.txt"))
        using (var reader = new StreamReader(stream))
        {
            var version = reader.ReadToEnd().Trim();
            Version parsed;
            if (!Version.TryParse(version, out parsed)) throw new InvalidDataException("Invalid package version.");
            return version;
        }
    }

    static Stream Payload() { return Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"); }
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
        foreach (var line in File.ReadAllLines(Path.Combine(directory, "SHA256SUMS")))
        {
            if (String.IsNullOrWhiteSpace(line)) continue;
            var name = line.Substring(66);
            var prefix = Path.GetFullPath(directory).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            var file = Path.GetFullPath(Path.Combine(directory, name));
            if (!file.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("Invalid manifest path.");
            using (var input = File.OpenRead(file))
                if (!String.Equals(line.Substring(0, 64), Hash(input), StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("Package file did not verify: " + name);
        }
    }
}
