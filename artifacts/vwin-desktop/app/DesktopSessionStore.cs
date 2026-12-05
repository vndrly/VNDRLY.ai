using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;

internal sealed class DesktopSession
{
    public string Token { get; set; }
    public string Scope { get; set; }
}

internal static class DesktopSessionStore
{
    private static readonly byte[] Purpose = Encoding.UTF8.GetBytes("V/WIN VNDRLY desktop sign-in");
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();

    private static string Location
    {
        get
        {
#if VWIN_TEST
            var directory = Environment.GetEnvironmentVariable("VWIN_TEST_SESSION_DIRECTORY");
            if (string.IsNullOrWhiteSpace(directory))
                return null;
#else
            var directory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "VWIN");
#endif
            return Path.Combine(directory, "desktop-session.dat");
        }
    }

    public static DesktopSession Load()
    {
        var file = Location;
        if (file == null || !File.Exists(file))
            return null;
        try
        {
            var bytes = ProtectedData.Unprotect(File.ReadAllBytes(file), Purpose, DataProtectionScope.CurrentUser);
            try
            {
                return Json.Deserialize<DesktopSession>(Encoding.UTF8.GetString(bytes));
            }
            finally { Array.Clear(bytes, 0, bytes.Length); }
        }
        catch (CryptographicException) { return null; }
        catch (ArgumentException) { return null; }
        catch (InvalidOperationException) { return null; }
    }

    public static void Save(string token, string scope)
    {
        var file = Location;
        if (file == null)
            return;
        Directory.CreateDirectory(Path.GetDirectoryName(file));
        var temporary = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
        var bytes = Encoding.UTF8.GetBytes(Json.Serialize(new DesktopSession { Token = token, Scope = scope }));
        try
        {
            var encrypted = ProtectedData.Protect(bytes, Purpose, DataProtectionScope.CurrentUser);
            using (var output = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                output.Write(encrypted, 0, encrypted.Length);
                output.Flush(true);
            }
            if (File.Exists(file))
                File.Replace(temporary, file, null);
            else
                File.Move(temporary, file);
        }
        finally
        {
            Array.Clear(bytes, 0, bytes.Length);
            File.Delete(temporary);
        }
    }

    public static void Forget(string token)
    {
        var file = Location;
        var saved = Load();
        if (file != null && saved != null && saved.Token == token)
            File.Delete(file);
    }
}
