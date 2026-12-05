using System;
using System.IO;

internal static class UpdateTests
{
    static int count;
    static void Assert(bool condition, string message) { count++; if (!condition) throw new Exception(message); }
    static string Manifest(string version, string url, string sha, long bytes)
    {
        return new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(new {version=version,url=url,sha256=sha,bytes=bytes});
    }
    static int Main()
    {
        var url="https://github.com/vndrly/VNDRLY.ai/releases/download/vwin-2026.12.06.1/VWIN-Setup-2026.12.06.1.exe";
        var sha=new string('a',64);
        Assert(DesktopUpdatePolicy.NewerRelease(Manifest("2026.12.06.1",url,sha,100),"2026.12.05.1")!=null,"Published newer version must enable update");
        Assert(DesktopUpdatePolicy.NewerRelease(Manifest("2026.12.06.1",url,sha,100),"2026.12.06.1")==null,"Same version must stay current");
        Assert(DesktopUpdatePolicy.NewerRelease(Manifest("2026.12.06.1",url,sha,100),"2026.12.07.1")==null,"Never downgrade");
        foreach(var unsafeUrl in new[]{url.Replace("https:","http:"),url.Replace("github.com/","github.com.evil.invalid/"),url.Replace("vndrly/VNDRLY.ai","someone/other"),url+"?redirect=other",url.Replace(".exe",".zip")})
            Assert(DesktopUpdatePolicy.NewerRelease(Manifest("2026.12.06.1",unsafeUrl,sha,100),"2026.12.05.1")==null,"Reject untrusted installer address");
        Assert(DesktopUpdatePolicy.NewerRelease(Manifest("2026.12.06.1",url,"wrong",100),"2026.12.05.1")==null,"Require SHA256");
        Assert(DesktopUpdatePolicy.NewerRelease(Manifest("2026.12.06.1",url,sha,0),"2026.12.05.1")==null,"Require positive download size");
        Assert(DesktopUpdatePolicy.NewerRelease(Manifest("2026.12.06.1",url,sha,999999999),"2026.12.05.1")==null,"Bound download size");
        Assert(DesktopUpdatePolicy.NewerRelease("not json","2026.12.05.1")==null,"Malformed release must not offer update");
        var file=Path.GetTempFileName();
        try {
            File.WriteAllText(file,"abc",new System.Text.UTF8Encoding(false));
            var release=new DesktopRelease {bytes=3,sha256="ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"};
            Assert(DesktopUpdatePolicy.Verify(file,release),"Accept exact installer bytes and SHA256");
            File.WriteAllText(file,"abd",new System.Text.UTF8Encoding(false));
            Assert(!DesktopUpdatePolicy.Verify(file,release),"Reject corrupted installer");
            release.bytes=4;
            Assert(!DesktopUpdatePolicy.Verify(file,release),"Reject size mismatch");
        } finally { File.Delete(file); }
        Console.WriteLine(count+" update policy checks passed"); return 0;
    }
}
