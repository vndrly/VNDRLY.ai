using System;
using System.Collections.Generic;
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
    public string updateUrl { get; set; }
    public string updateSha256 { get; set; }
    public long updateBytes { get; set; }
    public bool isPackage { get; set; }
}

internal static class DesktopUpdatePolicy
{
    internal const string CurrentVersion = "2026.12.10.1";
    internal const string ManifestUrl = "https://raw.githubusercontent.com/vndrly/VNDRLY.ai/main/artifacts/vwin-desktop/release.json";
    internal static DesktopRelease NewerRelease(string json, string current)
    {
        try {
            var release = new JavaScriptSerializer().Deserialize<DesktopRelease>(json);
            Version installed, published;
            if (release == null || !Version.TryParse(current, out installed) ||
                !Version.TryParse(release.version, out published) || published <= installed ||
                !Regex.IsMatch(release.version, @"\A\d{4}\.\d{1,2}\.\d{1,2}\.\d+\z") ||
                release.bytes < 1 || release.bytes > 250L * 1024 * 1024 ||
                release.sha256 == null || !Regex.IsMatch(release.sha256, @"\A[0-9a-fA-F]{64}\z")) return null;
            var expected = "https://github.com/vndrly/VNDRLY.ai/releases/download/vwin-" + release.version + "/VWIN-Setup-" + release.version + ".exe";
            if (!String.Equals(release.url, expected, StringComparison.Ordinal)) return null;
            release.isPackage = false;
            return release;
        } catch (ArgumentException) { return null; }
          catch (InvalidOperationException) { return null; }
          catch (FormatException) { return null; }
          catch (OverflowException) { return null; }
          catch (Exception error) {
              // Framework numeric converters wrap malformed JSON numeric strings.
              if (error.InnerException is FormatException || error.InnerException is OverflowException) return null;
              throw;
          }
    }
    // Package selection is explicit: callers require the installed package worker.
    // Retain the valid installer fields for older installed clients and website downloads.
    internal static DesktopRelease NewerPackage(string json, string current)
    {
        var release = NewerRelease(json, current);
        if (release == null || release.updateBytes < 1 || release.updateBytes > 250L * 1024 * 1024 ||
            release.updateSha256 == null || !Regex.IsMatch(release.updateSha256, @"\A[0-9a-fA-F]{64}\z")) return null;
        var expected = "https://github.com/vndrly/VNDRLY.ai/releases/download/vwin-" + release.version + "/VWIN-Update-" + release.version + ".zip";
        if (!String.Equals(release.updateUrl, expected, StringComparison.Ordinal)) return null;
        return new DesktopRelease { version = release.version, url = release.updateUrl,
            sha256 = release.updateSha256, bytes = release.updateBytes, isPackage = true };
    }
    internal static DesktopRelease SelectRelease(string json, string current, bool packageWorkerAvailable)
    {
        var serializer = new JavaScriptSerializer();
        Dictionary<string, object> manifest;
        try { manifest = serializer.Deserialize<Dictionary<string, object>>(json); }
        catch (ArgumentException) { return null; }
        catch (InvalidOperationException) { return null; }
        if (manifest == null) return null;
        // Validate legacy fields independently: malformed optional package fields must
        // become an explicit package check failure, not hide a valid newer release.
        var installer = new Dictionary<string, object>();
        foreach (var field in new[] { "version", "url", "sha256", "bytes" }) {
            object value;
            if (manifest.TryGetValue(field, out value)) installer[field] = value;
        }
        var release = NewerRelease(serializer.Serialize(installer), current);
        if (release == null || !packageWorkerAvailable) return release;
        var hasPackage = manifest.ContainsKey("updateUrl") || manifest.ContainsKey("updateSha256") || manifest.ContainsKey("updateBytes");
        if (!hasPackage) return release;
        var package = NewerPackage(json, current);
        if (package == null) throw new InvalidDataException("The published app update package metadata is incomplete or invalid.");
        return package;
    }
    internal static bool Verify(string file, DesktopRelease release)
    {
        if (!File.Exists(file) || new FileInfo(file).Length != release.bytes) return false;
        using (var input = File.OpenRead(file))
        using (var sha = SHA256.Create())
            return String.Equals(BitConverter.ToString(sha.ComputeHash(input)).Replace("-", ""), release.sha256, StringComparison.OrdinalIgnoreCase);
    }
}

