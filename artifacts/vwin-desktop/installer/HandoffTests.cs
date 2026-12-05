using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;

internal static class HandoffTests
{
    static void Wait(int pid, long ticks)
    {
        typeof(Setup).GetMethod("WaitForOldProcess",BindingFlags.NonPublic|BindingFlags.Static).Invoke(null,new object[]{pid,ticks});
    }
    static int Main(string[] args)
    {
        var helper=Path.GetFullPath(args[0]);
        using(var old=Process.Start(new ProcessStartInfo(helper,"700") {UseShellExecute=false,CreateNoWindow=true})) {
            var started=old.StartTime.ToUniversalTime().Ticks;
            Wait(old.Id,started);
            if(!old.HasExited)throw new Exception("Installer returned before old app exited");
        }
        using(var unrelated=Process.Start(new ProcessStartInfo(helper,"10000") {UseShellExecute=false,CreateNoWindow=true})) {
            try {
                Wait(unrelated.Id,unrelated.StartTime.ToUniversalTime().Ticks+1);
                if(unrelated.HasExited)throw new Exception("Mismatched/reused PID must never be killed");
            } finally { if(!unrelated.HasExited)unrelated.Kill(); unrelated.WaitForExit(); }
        }
        using(var current=Process.GetCurrentProcess()) {
            try { Wait(current.Id,current.StartTime.ToUniversalTime().Ticks); throw new Exception("Wrong executable accepted"); }
            catch(TargetInvocationException error) { if(!(error.InnerException is InvalidOperationException))throw; }
        }
        Console.WriteLine("3 process handoff checks passed: wait for exit, reject reused PID, reject unrelated executable");return 0;
    }
}
