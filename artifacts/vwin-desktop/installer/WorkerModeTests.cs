using System;
using System.Reflection;
internal static class WorkerModeTests {
 [STAThread] static int Main(string[] args) {
 var method=typeof(Setup).GetMethod("CommandAllowed",BindingFlags.NonPublic|BindingFlags.Static);
 if(method==null)throw new Exception("Standalone command guards must precede all dispatch");
 string[][] refused={new string[0],new[]{"--verify-payload","unused"},new[]{"--verify-install-layout","unused"},new[]{"--verify-update-wait","0","0"},new[]{"--update","0","0","unused"},new[]{"--unknown"}};
 int count=0;foreach(var command in refused){if((bool)method.Invoke(null,new object[]{command}))throw new Exception("Unexpected command allowed");count++;}
 var worker=new[]{"--apply-package","unused","invalid","bad","0","0","0","unused"};
#if UNINSTALLER_ONLY
 if((bool)method.Invoke(null,new object[]{worker}))throw new Exception("Uninstaller must refuse update dispatch");count++;
#else
 foreach(var command in new[]{new[]{"--uninstall"},new[]{"--uninstall-files"},new[]{"--apply-package"}}){if((bool)method.Invoke(null,new object[]{command}))throw new Exception("Updater must refuse nonworker modes");count++;}
 if(!(bool)method.Invoke(null,new object[]{worker}))throw new Exception("Updater must allow worker argument format");count++;
#endif
 Console.WriteLine(count+" standalone mode guards passed");return 0;
 }
}
