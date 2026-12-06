using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Interop;

// Owns one RNW Fabric process. WPF remains the only credential holder.
internal sealed class ReactNativeAdminSurface : HwndHost
{
    private readonly Func<string,string[],Task<object>> dispatch;
    private readonly Action<string> failed;
    private readonly JavaScriptSerializer json=new JavaScriptSerializer {MaxJsonLength=24*1024*1024};
    private readonly SemaphoreSlim writes=new SemaphoreSlim(1,1);
    private NamedPipeServerStream pipe;
    private StreamWriter output;
    private Process child;
    private IntPtr container;
    private bool disposed,bridgeFailed;
    internal bool IsAlive {get {try{return !disposed&&!bridgeFailed&&(child==null||!child.HasExited);}catch{return false;}}}
    private readonly char[] readBuffer=new char[8192];
    private int readOffset,readCount;
    private readonly TaskCompletionSource<bool> started=new TaskCompletionSource<bool>();
    internal ReactNativeAdminSurface(Func<string,string[],Task<object>> dispatch,Action<string> failed)
    {this.dispatch=dispatch;this.failed=failed;}
    protected override HandleRef BuildWindowCore(HandleRef parent)
    {
        container=CreateWindowEx(0,"static","VNDRLY React Native Admin",0x40000000|0x10000000|0x02000000|0x04000000,0,0,1,1,parent.Handle,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero);
        if(container==IntPtr.Zero)throw new InvalidOperationException("The Admin host window could not start.");
        var executable=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"VWinAdmin","VWinAdmin.exe");
        if(!File.Exists(executable))throw new FileNotFoundException("React Native Admin is missing. Install the complete V/Win update.",executable);
        var name="VWinAdmin-"+Process.GetCurrentProcess().Id+"-"+Guid.NewGuid().ToString("N");
        var security=new PipeSecurity();var owner=WindowsIdentity.GetCurrent().User;
        security.SetOwner(owner);security.SetAccessRuleProtection(true,false);
        security.AddAccessRule(new PipeAccessRule(owner,PipeAccessRights.FullControl,AccessControlType.Allow));
        pipe=new NamedPipeServerStream(name,PipeDirection.InOut,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,65536,65536,security);
        var serving=Serve();
        child=Process.Start(new ProcessStartInfo(executable,"--pipe "+name+" --parent "+container.ToInt64()+" --host-pid "+Process.GetCurrentProcess().Id) {UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden,WorkingDirectory=Path.GetDirectoryName(executable)});
        if(child==null)throw new InvalidOperationException("React Native Admin did not start.");
        child.EnableRaisingEvents=true;child.Exited+=(s,e)=>{if(!disposed)Dispatcher.BeginInvoke(new Action(()=>failed("React Native Admin stopped. Reopen Admin to reconnect.")));};
        started.TrySetResult(true);
        return new HandleRef(this,container);
    }
    private async Task Serve()
    {
        try
        {
            await pipe.WaitForConnectionAsync();await started.Task;
            uint pid;if(!GetNamedPipeClientProcessId(pipe.SafePipeHandle.DangerousGetHandle(),out pid)||child==null||pid!=(uint)child.Id)throw new InvalidOperationException("The Admin child identity did not match.");
            using(var input=new StreamReader(pipe,new UTF8Encoding(false,true),false,8192,true))
            using(output=new StreamWriter(pipe,new UTF8Encoding(false),8192,true){AutoFlush=true})
            {
                while(!disposed)
                {
                    var line=await ReadBoundedLine(input);if(line==null){bridgeFailed=true;break;}
                    var message=json.DeserializeObject(line) as Dictionary<string,object>;if(message==null)throw new InvalidDataException();
                    var id=WorkHubApi.Text(message,"id");if(id.Length==0||id.Length>80)throw new InvalidDataException();
                    object reply;
                    try
                    {
                        var method=WorkHubApi.Text(message,"method");
                        var args=(WorkHubApi.Get(message,"args") as IEnumerable ?? new object[0]).Cast<object>().Select(item=>item as string ?? "").ToArray();
                        var operation=await Dispatcher.InvokeAsync(()=>dispatch(method,args));var value=await operation;
                        reply=new {type="reply",id,ok=true,value=value==null?"null":value is string?(string)value:json.Serialize(value)};
                    }
                    catch {reply=new {type="reply",id,ok=false,value="The Admin action could not be completed. Refresh the current company and review before retrying."};}
                    await Send(reply);
                }
            }
        }
        catch {bridgeFailed=true;if(!disposed){var notification=Dispatcher.BeginInvoke(new Action(()=>failed("The secure Admin bridge disconnected. Reopen Admin to reconnect.")));}}
    }
    private async Task<string> ReadBoundedLine(StreamReader input)
    {
        var builder=new StringBuilder();
        while(true)
        {
            if(readOffset==readCount){readCount=await input.ReadAsync(readBuffer,0,readBuffer.Length);readOffset=0;if(readCount==0)return builder.Length==0?null:builder.ToString();}
            var end=readOffset;while(end<readCount&&readBuffer[end]!='\n')end++;
            if(builder.Length+end-readOffset>24*1024*1024)throw new InvalidDataException("Admin request is too large.");
            builder.Append(readBuffer,readOffset,end-readOffset);readOffset=end;
            if(readOffset<readCount){readOffset++;return builder.ToString();}
        }
    }
    private async Task Send(object message)
    {
        await writes.WaitAsync();try{if(output!=null&&!disposed)await output.WriteLineAsync(json.Serialize(message));}finally{writes.Release();}
    }
    internal Task Notify(string name,string payload)
    {return Send(new {type="event",name,payload});}
    protected override void DestroyWindowCore(HandleRef handle)
    {
        disposed=true;if(pipe!=null)pipe.Dispose();
        // WM_CLOSE unloads RN normally. Never close or kill the surrounding WPF app.
        if(child!=null&&!child.HasExited){EnumChildWindows(container,(hwnd,lparam)=>{uint pid;GetWindowThreadProcessId(hwnd,out pid);if(GetParent(hwnd)==container&&pid==(uint)child.Id)PostMessage(hwnd,0x0010,IntPtr.Zero,IntPtr.Zero);return true;},IntPtr.Zero);}
        DestroyWindow(handle.Handle);container=IntPtr.Zero;
    }
    [DllImport("kernel32.dll",SetLastError=true)]private static extern bool GetNamedPipeClientProcessId(IntPtr pipe,out uint processId);
    [DllImport("user32.dll",CharSet=CharSet.Unicode,SetLastError=true)]private static extern IntPtr CreateWindowEx(int ex,string cls,string title,int style,int x,int y,int width,int height,IntPtr parent,IntPtr menu,IntPtr instance,IntPtr data);
    [DllImport("user32.dll")]private static extern IntPtr GetParent(IntPtr hwnd);
    [DllImport("user32.dll")]private static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint processId);
    [DllImport("user32.dll")]private static extern bool DestroyWindow(IntPtr hwnd);
    [DllImport("user32.dll")]private static extern bool PostMessage(IntPtr hwnd,uint message,IntPtr wparam,IntPtr lparam);
    private delegate bool EnumWindow(IntPtr hwnd,IntPtr lparam);
    [DllImport("user32.dll")]private static extern bool EnumChildWindows(IntPtr parent,EnumWindow callback,IntPtr lparam);
}
