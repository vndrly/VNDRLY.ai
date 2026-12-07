using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
internal static class PackageUpdateTests {
 static int checks;
 static object Call(string method, params object[] args) { var m=typeof(Setup).GetMethod(method,BindingFlags.Static|BindingFlags.NonPublic); if(m==null)throw new Exception("Missing external package validation: "+method); return m.Invoke(null,args); }
 static void Assert(bool ok,string message){checks++;if(!ok)throw new Exception(message);}
 static void Reject(Action action,string message){bool failed=false;try{action();}catch(TargetInvocationException e){failed=e.InnerException is InvalidDataException || e.InnerException is IOException || e.InnerException is InvalidOperationException;}Assert(failed,message);}
 static string Hash(string path){using(var input=File.OpenRead(path))return (string)Call("Hash",input);}
 static string MakePackage(string root,string name,bool extra,bool corrupt) {
 var dir=Path.Combine(root,name);Directory.CreateDirectory(dir);var sums="";
 foreach(var file in new[]{"GlassWidget.exe","V-WIN-Media.exe","V-WIN-Uninstall.exe","V-WIN-Update.exe","V-WIN.ico","V-WIN-Update.ico","V-WIN-Uninstall.ico","Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.Wpf.dll","WebView2Loader.dll","VWinAdmin/VWinAdminNative.dll","VWinAdmin/Bundle/index.windows.bundle","VWinAdmin/runtime-proof.json"}) { var path=Path.Combine(dir,file);Directory.CreateDirectory(Path.GetDirectoryName(path));File.WriteAllText(path,"synthetic");sums+=(corrupt && file=="GlassWidget.exe" ? new string('0',64) : Hash(path))+"  "+file+"\n"; }
 File.WriteAllText(Path.Combine(dir,"SHA256SUMS"),sums);
 if(extra){Directory.CreateDirectory(Path.Combine(dir,"extra"));File.WriteAllText(Path.Combine(dir,"extra","SHA256SUMS"),"unverified");}
 var zip=Path.Combine(root,name+".zip");ZipFile.CreateFromDirectory(dir,zip);return zip;
 }
 static int Main(){var root=Path.Combine(Path.GetTempPath(),"vwin-package-tests-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(root);var zip=Path.Combine(root,"package.zip");
 using(var archive=ZipFile.Open(zip,ZipArchiveMode.Create)){var entry=archive.CreateEntry("../escaped.txt");using(var writer=new StreamWriter(entry.Open()))writer.Write("unsafe");}
 var bytes=new FileInfo(zip).Length;var hash=Hash(zip);
 Reject(()=>Call("ConfigureExternalPackage",zip,"bad/version",hash,bytes),"Reject unsafe version");
 Reject(()=>Call("ConfigureExternalPackage",zip,"2026.12.05.5",new string('0',64),bytes),"Reject hash mismatch");
 Reject(()=>Call("ConfigureExternalPackage",zip,"2026.12.05.5",hash,bytes+1),"Reject size mismatch");
 Call("ConfigureExternalPackage",zip,"2026.12.05.5",hash,bytes);
 Assert((string)Call("PackageVersion")=="2026.12.05.5","Use validated package version");
 Reject(()=>Call("Extract",Path.Combine(root,"stage")),"Reject ZIP traversal");Assert(!File.Exists(Path.Combine(root,"escaped.txt")),"No traversal write");
 Reject(()=>Call("ValidatePreviousApplication",Path.Combine(root,"GlassWidget.exe")),"Reject rollback outside installed root");
 var good=MakePackage(root,"good",false,false);Call("ConfigureExternalPackage",good,"2026.12.05.5",Hash(good),new FileInfo(good).Length);Call("Extract",Path.Combine(root,"good-stage"));Assert(File.Exists(Path.Combine(root,"good-stage","V-WIN-Update.exe")),"Extract complete verified external update");
 var bad=MakePackage(root,"corrupt",false,true);Call("ConfigureExternalPackage",bad,"2026.12.05.5",Hash(bad),new FileInfo(bad).Length);Reject(()=>Call("Extract",Path.Combine(root,"corrupt-stage")),"Reject internal checksum mismatch");
 var extra=MakePackage(root,"extra",true,false);Call("ConfigureExternalPackage",extra,"2026.12.05.5",Hash(extra),new FileInfo(extra).Length);Reject(()=>Call("Extract",Path.Combine(root,"extra-stage")),"Reject unmanifested nested SHA256SUMS");
 Reject(()=>Call("MatchesProcessStart",200L,100L,true),"Refuse replacement process start ticks without terminating it");
 Assert((bool)Call("MatchesProcessStart",100L,100L,true),"Accept exact process start identity");
 Assert(!(bool)Call("MatchesProcessStart",200L,100L,false),"Legacy wait ignores replacement identity");
 var signal=(string)Call("PackageReadyPath",good,123,456L);
 Assert(signal==Path.GetFullPath(good)+".ready-123-456","Ready signal bound to ZIP/PID/start time");
 Call("SignalPackageReady",good,123,456L,Hash(good));Assert(File.ReadAllText(signal)==Hash(good),"Ready signal contains exact checksum");
 Reject(()=>Call("SignalPackageReady",good,123,456L,Hash(good)),"Never overwrite existing ready signal");
 Reject(()=>Call("PackageReadyPath",good,0,456L),"Reject invalid ready identity");
 Console.WriteLine(checks+" package update checks passed; isolated fixtures: "+root);return 0; }
}
