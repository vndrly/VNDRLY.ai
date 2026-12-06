using System;
using System.IO;
using System.Reflection;
internal static class InstallerSafetyTests
{
    static int checks;
    static void Assert(bool ok, string message) { checks++; if (!ok) throw new Exception(message); }
    static void Invoke(string method, string path) { typeof(Setup).GetMethod(method, BindingFlags.NonPublic | BindingFlags.Static).Invoke(null, new object[] { path }); }
    static void Reject(string method, string path) {
        bool rejected = false;
        try { Invoke(method, path); } catch (TargetInvocationException e) { rejected = e.InnerException is IOException || e.InnerException is InvalidDataException; }
        Assert(rejected, "Reject unsafe " + method);
    }
    static int Main(string[] args) {
        // Fixture root and junction are supplied by the isolated verification runner.
        var root = Path.GetFullPath(args[0]);
        if (!Path.GetFileName(root).StartsWith("vwin-installer-safety-")) throw new Exception("Expected isolated fixture root");
        var version = Path.Combine(root, "version"); Directory.CreateDirectory(version);
        File.WriteAllText(Path.Combine(version, "app.exe"), "package");
        File.WriteAllText(Path.Combine(version, "personal.txt"), "keep");
        File.WriteAllText(Path.Combine(version, "SHA256SUMS"), new string('a',64) + "  app.exe\n");
        Invoke("RemoveVersion", version);
        Assert(!File.Exists(Path.Combine(version,"app.exe")), "Remove packaged file");
        Assert(File.ReadAllText(Path.Combine(version,"personal.txt")) == "keep", "Preserve unknown personal file");
        Assert(Directory.Exists(version), "Keep nonempty version directory");
        File.WriteAllText(Path.Combine(version,"SHA256SUMS"), new string('a',64) + "  ../outside.txt\n");
        File.WriteAllText(Path.Combine(root,"outside.txt"), "safe");
        Reject("RemoveVersion", version);
        Assert(File.ReadAllText(Path.Combine(root,"outside.txt")) == "safe", "Reject manifest traversal before deleting");
        Reject("VerifyNoLinks", Path.Combine(root,"linked"));
        Reject("VerifyPathHasNoLinks", Path.Combine(root,"linked","jump","child"));
        var policy = typeof(Setup).GetMethod("IsInstalledProcessPath", BindingFlags.NonPublic | BindingFlags.Static);
        Func<string,string,int,bool> permitted = (exe,name,session) => (bool)policy.Invoke(null,new object[]{root,exe,name,session,7});
        Assert(permitted(Path.Combine(root,"version","GlassWidget.exe"),"GlassWidget",7), "Allow installed app in current session");
        Assert(permitted(Path.Combine(root,"version","NativeVideo","ffmpeg.exe"),"ffmpeg",7), "Allow installed helper");
        Assert(!permitted(Path.Combine(root + "-other","GlassWidget.exe"),"GlassWidget",7), "Reject sibling prefix");
        Assert(!permitted(Path.Combine(root,"GlassWidget.exe"),"GlassWidget",8), "Reject other session");
        Assert(!permitted(Path.Combine(root,"other.exe"),"GlassWidget",7), "Reject mismatched executable name");
        Assert(!permitted(Path.Combine(root,"cmd.exe"),"cmd",7), "Reject unowned process name");
        Console.WriteLine(checks + " installer safety checks passed"); return 0;
    }
}
