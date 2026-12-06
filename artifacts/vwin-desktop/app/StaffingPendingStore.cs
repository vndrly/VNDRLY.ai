using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;

// Uses the existing desktop session-store DPAPI/current-user convention.
// No bearer token or credentials are written in an operation checkpoint.
internal static class StaffingPendingStore
{
    private static readonly byte[] Purpose = Encoding.UTF8.GetBytes("V/WIN exact pending staff save");
    private static string Location(string key)
    {
#if VWIN_TEST
        var directory = Environment.GetEnvironmentVariable("VWIN_TEST_STAFF_DIRECTORY");
        if (string.IsNullOrWhiteSpace(directory)) throw new InvalidOperationException("An isolated staff checkpoint directory is required.");
#else
        var directory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VWIN");
#endif
        using (var hash = SHA256.Create())
            return Path.Combine(directory, "staff-pending-" + BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(key))).Replace("-", "") + ".dat");
    }
    internal static string Load(string key)
    {
        var file = Location(key);
        if (!File.Exists(file)) return null;
        var bytes = ProtectedData.Unprotect(File.ReadAllBytes(file), Purpose, DataProtectionScope.CurrentUser);
        try { return Encoding.UTF8.GetString(bytes); }
        finally { Array.Clear(bytes, 0, bytes.Length); }
    }
    internal static void Save(string key, string checkpoint)
    {
        var file = Location(key);
        Directory.CreateDirectory(Path.GetDirectoryName(file));
        var temporary = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
        var bytes = Encoding.UTF8.GetBytes(checkpoint);
        try
        {
            var encrypted = ProtectedData.Protect(bytes, Purpose, DataProtectionScope.CurrentUser);
            using (var output = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            { output.Write(encrypted, 0, encrypted.Length); output.Flush(true); }
            if (File.Exists(file)) File.Replace(temporary, file, null);
            else File.Move(temporary, file);
        }
        finally { Array.Clear(bytes, 0, bytes.Length); File.Delete(temporary); }
    }
    internal static void Clear(string key) { File.Delete(Location(key)); }
}
