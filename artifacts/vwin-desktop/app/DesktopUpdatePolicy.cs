using System;
using System.IO;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

internal sealed class DesktopRelease
{
    public string version { get; set; }
    public string url { get; set; }
    public string sha256 { get; set; }
    public long bytes { get; set; }
}

internal static class DesktopUpdatePolicy
{
    internal const string CurrentVersion = "2026.12.05.1";
    internal const string ManifestUrl = "https://raw.githubusercontent.com/vndrly/VNDRLY.ai/main/artifacts/vwin-desktop/release.json";
    internal static DesktopRelease NewerRelease(string json, string current)
    {
        try {
            var release = new JavaScriptSerializer().Deserialize<DesktopRelease>(json);
            Version installed, published;
            if (release == null || !Version.TryParse(current, out installed) ||
                !Version.TryParse(release.version, out published) || published <= installed ||
                !Regex.IsMatch(release.version, @"^\d{4}\.\d{1,2}\.\d{1,2}\.\d+$") ||
                release.bytes < 1 || release.bytes > 250L * 1024 * 1024 ||
                release.sha256 == null || !Regex.IsMatch(release.sha256, @"\A[0-9a-fA-F]{64}\z")) return null;
            var expected = "https://github.com/vndrly/VNDRLY.ai/releases/download/vwin-" + release.version + "/VWIN-Setup-" + release.version + ".exe";
            return String.Equals(release.url, expected, StringComparison.Ordinal) ? release : null;
        } catch (ArgumentException) { return null; }
          catch (InvalidOperationException) { return null; }
    }
    internal static bool Verify(string file, DesktopRelease release)
    {
        if (!File.Exists(file) || new FileInfo(file).Length != release.bytes) return false;
        using (var input = File.OpenRead(file))
        using (var sha = SHA256.Create())
            return String.Equals(BitConverter.ToString(sha.ComputeHash(input)).Replace("-", ""), release.sha256, StringComparison.OrdinalIgnoreCase);
    }
}
