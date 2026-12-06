using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
internal static class WorkerHandoffTests {
 static int checks;
 static object Call(string method,params object[] args){return typeof(Setup).GetMethod(method,BindingFlags.NonPublic|BindingFlags.Static).Invoke(null,args);}
 static void Assert(bool ok,string message){checks++;if(!ok)throw new Exception(message);}
 static void Reject(Action action,string message){bool refused=false;try{action();}catch(TargetInvocationException error){refused=error.InnerException is InvalidOperationException;}Assert(refused,message);}
 static int Main(string[] args){
 using(var owned=Process.Start(new ProcessStartInfo(Path.GetFullPath(args[0]),"600"){UseShellExecute=false,CreateNoWindow=true})){
  try {Reject(()=>Call("WaitForOldProcessCore",owned.Id,owned.StartTime.ToUniversalTime().Ticks,true,20),"Strict handoff refuses when app does not voluntarily exit");Assert(!owned.HasExited,"Strict timeout never stops parent");}
  finally{owned.WaitForExit(2000);}
 }
 var root=Path.Combine(Path.GetTempPath(),"vwin-cancel-tests-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(root);var zip=Path.Combine(root,"package.zip");File.WriteAllText(zip,"fixture");
 Call("ThrowIfPackageCancelled",zip);checks++;
 File.WriteAllText(zip+".cancelled","");Reject(()=>Call("ThrowIfPackageCancelled",zip),"Cancelled attempt cannot publish ready or install later");
 Console.WriteLine(checks+" strict handoff and cancellation checks passed");return 0;
 }
}
