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
        var packageUrl=url.Replace("VWIN-Setup-","VWIN-Update-").Replace(".exe",".zip");
        var serializer=new System.Web.Script.Serialization.JavaScriptSerializer();
        Func<string,string,long,string> packageManifest=(address,hash,size)=>serializer.Serialize(new {version="2026.12.06.1",url=url,sha256=sha,bytes=100,updateUrl=address,updateSha256=hash,updateBytes=size});
        var package=DesktopUpdatePolicy.NewerPackage(packageManifest(packageUrl,sha,123),"2026.12.05.4");
        Assert(package!=null && package.isPackage && package.url==packageUrl && package.sha256==sha && package.bytes==123,"Normalize newer package descriptor");
        Assert(!DesktopUpdatePolicy.NewerRelease(packageManifest(packageUrl,sha,123),"2026.12.05.4").isPackage,"Legacy selection remains installer");
        Assert(DesktopUpdatePolicy.NewerPackage(packageManifest(packageUrl,sha,123),"2026.12.06.1")==null,"No same-version package");
        Assert(DesktopUpdatePolicy.NewerPackage(packageManifest(packageUrl,sha,123),"2026.12.07.1")==null,"No package downgrade");
        Assert(DesktopUpdatePolicy.NewerPackage(Manifest("2026.12.06.1",url,sha,100),"2026.12.05.4")==null,"Old manifest has no package");
        foreach(var bad in new[]{packageUrl.Replace("https:","http:"),packageUrl.Replace("github.com/","github.com.evil.invalid/"),packageUrl.Replace("vndrly/VNDRLY.ai","someone/other"),packageUrl+"?redirect=other",packageUrl+"#fragment",packageUrl.Replace("/VWIN-Update-","/../VWIN-Update-"),packageUrl.Replace("/VWIN-Update-","/%2e%2e/VWIN-Update-"),packageUrl.Replace(".zip",".exe"),packageUrl.Replace("vwin-2026.12.06.1/","vwin-2026.12.05.4/")})
            Assert(DesktopUpdatePolicy.NewerPackage(packageManifest(bad,sha,123),"2026.12.05.4")==null,"Reject spoofed package path or URL");
        foreach(var hash in new[]{(string)null,"wrong",sha+"\n",new string('z',64)})
            Assert(DesktopUpdatePolicy.NewerPackage(packageManifest(packageUrl,hash,123),"2026.12.05.4")==null,"Require exact package SHA256");
        foreach(var size in new long[]{0,-1,250L*1024*1024+1})
            Assert(DesktopUpdatePolicy.NewerPackage(packageManifest(packageUrl,sha,size),"2026.12.05.4")==null,"Reject incomplete/unbounded package size");
        Assert(DesktopUpdatePolicy.NewerPackage(packageManifest(null,sha,123),"2026.12.05.4")==null,"Reject missing package URL");
        Assert(DesktopUpdatePolicy.NewerPackage("not json","2026.12.05.4")==null,"Reject malformed package manifest");
        Assert(DesktopUpdatePolicy.NewerPackage(packageManifest(packageUrl,sha,123).Replace(url,"https://evil.invalid/setup.exe"),"2026.12.05.4")==null,"Require trusted legacy manifest fields too");
        var legacy=Manifest("2026.12.06.1",url,sha,100);
        Assert(!DesktopUpdatePolicy.SelectRelease(legacy,"2026.12.05.4",false).isPackage,"Migration without worker selects installer");
        Assert(!DesktopUpdatePolicy.SelectRelease(legacy,"2026.12.05.4",true).isPackage,"Legacy manifest with worker selects installer");
        Assert(!DesktopUpdatePolicy.SelectRelease(packageManifest(packageUrl,sha,123),"2026.12.05.4",false).isPackage,"No worker selects installer even with package");
        Assert(DesktopUpdatePolicy.SelectRelease(packageManifest(packageUrl,sha,123),"2026.12.05.4",true).isPackage,"Worker selects valid package");
        Assert(DesktopUpdatePolicy.SelectRelease(packageManifest(packageUrl,sha,123),"2026.12.07.1",true)==null,"Selection cannot downgrade");
        Assert(DesktopUpdatePolicy.SelectRelease("not json","2026.12.05.4",true)==null,"Invalid base selection returns null");
        foreach(var broken in new[]{packageManifest(null,sha,123),packageManifest(packageUrl,null,123),packageManifest(packageUrl,sha,0),legacy.TrimEnd('}')+",\"updateUrl\":null}",legacy.TrimEnd('}')+",\"updateBytes\":\"not a size\"}",legacy.TrimEnd('}')+",\"updateSha256\":\"wrong\"}"}) {
            bool refused=false;
            try { DesktopUpdatePolicy.SelectRelease(broken,"2026.12.05.4",true); } catch(InvalidDataException) {refused=true;}
            Assert(refused,"Partial or malformed package must report check failure");
            Assert(!DesktopUpdatePolicy.SelectRelease(broken,"2026.12.05.4",false).isPackage,"Migration installer ignores malformed package metadata");
        }
        var file=Path.GetTempFileName();
        try {
            File.WriteAllText(file,"abc",new System.Text.UTF8Encoding(false));
            var release=new DesktopRelease {bytes=3,sha256="ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"};
            Assert(DesktopUpdatePolicy.Verify(file,release),"Accept exact installer bytes and SHA256");
            release.isPackage=true;
            Assert(DesktopUpdatePolicy.Verify(file,release),"Accept exact normalized package bytes and SHA256");
            File.WriteAllText(file,"abd",new System.Text.UTF8Encoding(false));
            Assert(!DesktopUpdatePolicy.Verify(file,release),"Reject corrupted installer");
            release.bytes=4;
            Assert(!DesktopUpdatePolicy.Verify(file,release),"Reject size mismatch");
        } finally { File.Delete(file); }
        Console.WriteLine(count+" update policy checks passed"); return 0;
    }
}
