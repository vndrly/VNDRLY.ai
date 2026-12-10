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

// Hosts RNW Fabric on the owning WPF UI/USER32 loop. WPF retains credentials.
internal sealed class ReactNativeAdminSurface : HwndHost
{
    private readonly Func<string,string[],Task<object>> dispatch;
    private readonly Action<string> failed;
    private readonly JavaScriptSerializer json=new JavaScriptSerializer {MaxJsonLength=24*1024*1024};
    private readonly SemaphoreSlim writes=new SemaphoreSlim(1,1);
    private readonly SemaphoreSlim calls=new SemaphoreSlim(8,8);
    private NamedPipeServerStream pipe;
    private StreamWriter output;
    private static readonly SemaphoreSlim nativeOwnership=new SemaphoreSlim(1,1);
    private static readonly object runtimeLock=new object();
    private static volatile bool restartRequired;
    private static readonly Dictionary<string,IntPtr> runtimeModules=new Dictionary<string,IntPtr>();private static IntPtr nativePinnedModule;private static string runtimeDirectory;
    private IntPtr nativeModule,nativeSession;private bool ownsNative,nativeStarting,cleanupStarted;
    [UnmanagedFunctionPointer(CallingConvention.Cdecl,CharSet=CharSet.Unicode)]private delegate IntPtr CreateNative(IntPtr parent,[MarshalAs(UnmanagedType.LPWStr)]string pipe,uint ownerPid,int presentation);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]private delegate int StatusNative(IntPtr session);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]private delegate void CloseNative(IntPtr session);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]private delegate int WaitNative(IntPtr session,uint milliseconds);
    private CreateNative createNative;private StatusNative statusNative;private CloseNative closeNative;private WaitNative waitNative;
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]private delegate int ReleaseNative(IntPtr session);
    private ReleaseNative releaseNative;
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]private delegate void RefreshNative(IntPtr session);
    private RefreshNative refreshNative;internal int PresentationMode=-1;private System.Windows.Window nativeOwner;private HwndSource ownerSource;
    private IntPtr container;
    private bool disposed,bridgeFailed;
    internal bool IsAlive {get {try{return !disposed&&!bridgeFailed&&(nativeSession==IntPtr.Zero||statusNative==null||statusNative(nativeSession)==1);}catch{return false;}}}
    private readonly char[] readBuffer=new char[8192];
    private int readOffset,readCount;
    private readonly TaskCompletionSource<bool> started=new TaskCompletionSource<bool>();
    internal ReactNativeAdminSurface(Func<string,string[],Task<object>> dispatch,Action<string> failed)
    {this.dispatch=dispatch;this.failed=failed;Loaded+=(s,e)=>HookOwner();IsVisibleChanged+=(s,e)=>RefreshBounds();}
    protected override HandleRef BuildWindowCore(HandleRef parent)
    {
        container=CreateWindowEx(0,"static","VNDRLY React Native Admin",0x40000000|0x10000000|0x02000000|0x04000000,0,0,1,1,parent.Handle,IntPtr.Zero,IntPtr.Zero,IntPtr.Zero);
        if(container==IntPtr.Zero)throw new InvalidOperationException("The Admin host window could not start.");
        var directory=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"VWinAdmin");
        var library=Path.Combine(directory,"VWinAdminNative.dll");
        if(!File.Exists(library))throw new FileNotFoundException("React Native Admin is missing. Install the complete V/Win update.",library);
        var name="VWinAdmin-"+Process.GetCurrentProcess().Id+"-"+Guid.NewGuid().ToString("N");
        var security=new PipeSecurity();var owner=WindowsIdentity.GetCurrent().User;
        security.SetOwner(owner);security.SetAccessRuleProtection(true,false);
        security.AddAccessRule(new PipeAccessRule(owner,PipeAccessRights.FullControl,AccessControlType.Allow));
        pipe=new NamedPipeServerStream(name,PipeDirection.InOut,1,PipeTransmissionMode.Byte,PipeOptions.Asynchronous,65536,65536,security);
        var serving=Serve();
        var loading=StartNative(library,name);
        return new HandleRef(this,container);
    }
    private static T NativeExport<T>(IntPtr module,string name) where T:class
    {var address=GetProcAddress(module,name);if(address==IntPtr.Zero)throw new InvalidOperationException("The native Admin component is incompatible.");return Marshal.GetDelegateForFunctionPointer(address,typeof(T)) as T;}
    private async Task StartNative(string library,string name)
    {
        nativeStarting=true;
        try
        {
            if(restartRequired)throw new InvalidOperationException("Restart V/Win before reopening native Admin.");while(!await nativeOwnership.WaitAsync(250)){if(disposed)return;if(restartRequired)throw new InvalidOperationException("Restart V/Win before reopening native Admin.");}ownsNative=true;if(disposed)return;
            var directory=Path.GetDirectoryName(library);
            lock(runtimeLock)
            {
                if(runtimeDirectory==null)runtimeDirectory=directory;else if(!string.Equals(runtimeDirectory,directory,StringComparison.OrdinalIgnoreCase))throw new InvalidOperationException("Restart V/Win before loading a different native Admin runtime.");
                foreach(var componentName in new[]{"Microsoft.WindowsAppRuntime.dll","dcompi.dll","Microsoft.UI.Input.dll","Microsoft.ReactNative.dll"})if(!runtimeModules.ContainsKey(componentName)){var module=LoadLibraryEx(Path.Combine(directory,componentName),IntPtr.Zero,0x00000100|0x00001000);if(module==IntPtr.Zero)throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());runtimeModules[componentName]=module;}
                if(nativePinnedModule==IntPtr.Zero){nativePinnedModule=LoadLibraryEx(library,IntPtr.Zero,0x00000100|0x00001000);if(nativePinnedModule==IntPtr.Zero)throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());}
                nativeModule=nativePinnedModule;
            }
            createNative=NativeExport<CreateNative>(nativeModule,"VWinAdminCreate");statusNative=NativeExport<StatusNative>(nativeModule,"VWinAdminStatus");closeNative=NativeExport<CloseNative>(nativeModule,"VWinAdminClose");waitNative=NativeExport<WaitNative>(nativeModule,"VWinAdminWaitAndRelease");releaseNative=NativeExport<ReleaseNative>(nativeModule,"VWinAdminRelease");refreshNative=NativeExport<RefreshNative>(nativeModule,"VWinAdminRefresh");
            var owner=(uint)Process.GetCurrentProcess().Id;var parent=container;
            nativeSession=createNative(parent,name,owner,PresentationMode);
            if(nativeSession!=IntPtr.Zero&&statusNative(nativeSession)==-2)restartRequired=true;
            if(nativeSession==IntPtr.Zero||statusNative(nativeSession)!=1)throw new InvalidOperationException("The native Admin island could not start. Reopen Admin to retry.");
            HookOwner();RefreshBounds();started.TrySetResult(true);
        }
        catch{bridgeFailed=true;started.TrySetResult(false);if(!disposed)failed(restartRequired?"Native Admin could not finish closing safely. Restart V/Win before reopening Admin.":"The native Admin island could not start. Reopen Admin to retry.");}
        finally{nativeStarting=false;if(disposed||bridgeFailed)CleanupNative();}
    }
    private void CleanupNative()
    {
        if(cleanupStarted||nativeStarting)return;cleanupStarted=true;
        var session=nativeSession;var module=nativeModule;var close=closeNative;var wait=waitNative;var release=releaseNative;var releaseOwnership=ownsNative;
        nativeSession=IntPtr.Zero;nativeModule=IntPtr.Zero;ownsNative=false;
        if(session!=IntPtr.Zero&&close!=null)close(session);
        var cleanup=Task.Run(async ()=>{var stopped=session==IntPtr.Zero;if(session!=IntPtr.Zero&&wait!=null)stopped=wait(session,uint.MaxValue)!=0;if(!stopped){restartRequired=true;return;}await Dispatcher.InvokeAsync(()=>{if(session!=IntPtr.Zero&&(release==null||release(session)==0)){restartRequired=true;return;}if(releaseOwnership)nativeOwnership.Release();});});
    }
    private void RefreshBounds(){if(!disposed&&nativeSession!=IntPtr.Zero&&refreshNative!=null)refreshNative(nativeSession);}
    private void OwnerGeometryChanged(object sender,EventArgs args){RefreshBounds();}
    private void OwnerVisibilityChanged(object sender,System.Windows.DependencyPropertyChangedEventArgs args){RefreshBounds();}
    private IntPtr OwnerMessage(IntPtr hwnd,int message,IntPtr wparam,IntPtr lparam,ref bool handled){if(message==0x02E0&&!disposed){var update=Dispatcher.BeginInvoke(System.Windows.Threading.DispatcherPriority.Loaded,new Action(RefreshBounds));}return IntPtr.Zero;}
    private void HookOwner()
    {
        var owner=System.Windows.Window.GetWindow(this);if(owner==null||owner==nativeOwner)return;UnhookOwner();nativeOwner=owner;owner.LocationChanged+=OwnerGeometryChanged;owner.SizeChanged+=OwnerGeometryChanged;owner.StateChanged+=OwnerGeometryChanged;owner.IsVisibleChanged+=OwnerVisibilityChanged;ownerSource=HwndSource.FromHwnd(new WindowInteropHelper(owner).Handle);if(ownerSource!=null)ownerSource.AddHook(OwnerMessage);
    }
    private void UnhookOwner(){if(ownerSource!=null){ownerSource.RemoveHook(OwnerMessage);ownerSource=null;}if(nativeOwner!=null){nativeOwner.LocationChanged-=OwnerGeometryChanged;nativeOwner.SizeChanged-=OwnerGeometryChanged;nativeOwner.StateChanged-=OwnerGeometryChanged;nativeOwner.IsVisibleChanged-=OwnerVisibilityChanged;nativeOwner=null;}}
    protected override void OnWindowPositionChanged(System.Windows.Rect bounds){base.OnWindowPositionChanged(bounds);RefreshBounds();}
    private async Task Serve()
    {
        try
        {
            await pipe.WaitForConnectionAsync();if(!await started.Task)return;
            uint pid;if(!GetNamedPipeClientProcessId(pipe.SafePipeHandle.DangerousGetHandle(),out pid)||pid!=(uint)Process.GetCurrentProcess().Id)throw new InvalidOperationException("The native Admin loader identity did not match.");
            using(var input=new StreamReader(pipe,new UTF8Encoding(false,true),false,8192,true))
            using(output=new StreamWriter(pipe,new UTF8Encoding(false),8192,true){AutoFlush=true})
            {
                while(!disposed)
                {
                    var line=await ReadBoundedLine(input);if(line==null){bridgeFailed=true;break;}
                    Dictionary<string,object> message;lock(json){message=json.DeserializeObject(line) as Dictionary<string,object>;}
                    if(message==null)throw new InvalidDataException();
                    var id=WorkHubApi.Text(message,"id");if(id.Length==0||id.Length>80)throw new InvalidDataException();
                    var method=WorkHubApi.Text(message,"method");
                    var args=(WorkHubApi.Get(message,"args") as IEnumerable ?? new object[0]).Cast<object>().Select(item=>item as string ?? "").ToArray();
                    HandleAdminCall(method,args,id).ContinueWith(task=>task.Exception,TaskContinuationOptions.OnlyOnFaulted);
                }
            }
            if(!disposed){bridgeFailed=true;failed("The native Admin island closed. Reopen Admin to reconnect.");CleanupNative();}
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
    private async Task HandleAdminCall(string method,string[] args,string id)
    {
        try
        {
            await calls.WaitAsync();
            object reply;
            try
            {
                var operation=await Dispatcher.InvokeAsync(()=>dispatch(method,args));var value=await operation;
                string encoded=null;if(value!=null&&!(value is string))lock(json){encoded=json.Serialize(value);}
                reply=new {type="reply",id,ok=true,value=value==null?"null":value is string?(string)value:encoded};
            }
            catch {reply=new {type="reply",id,ok=false,value="The Admin action could not be completed. Refresh the current company and review before retrying."};}
            finally{calls.Release();}
            await Send(reply);
        }
        catch { }
    }
    private async Task Send(object message)
    {
        string encoded;lock(json){encoded=json.Serialize(message);}
        await writes.WaitAsync();try{if(output!=null&&!disposed)await output.WriteLineAsync(encoded);}finally{writes.Release();}
    }
    internal Task Notify(string name,string payload)
    {return Send(new {type="event",name,payload});}
    protected override void DestroyWindowCore(HandleRef handle)
    {
        disposed=true;UnhookOwner();if(pipe!=null)pipe.Dispose();
        // React unloads asynchronously on the owning WPF UI loop before session release.
        // The SDK dispatcher, compositor and native code stay pinned for this app lifetime.
        // Only the owned island is closed; internal ContentIsland HWNDs stay under RNW lifecycle control.
        CleanupNative();
        DestroyWindow(handle.Handle);container=IntPtr.Zero;
    }
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]private static extern IntPtr LoadLibraryEx(string path,IntPtr file,uint flags);
    [DllImport("kernel32.dll",CharSet=CharSet.Ansi,ExactSpelling=true)]private static extern IntPtr GetProcAddress(IntPtr module,string name);
    [DllImport("kernel32.dll")]private static extern bool FreeLibrary(IntPtr module);
    [DllImport("kernel32.dll",SetLastError=true)]private static extern bool GetNamedPipeClientProcessId(IntPtr pipe,out uint processId);
    [DllImport("user32.dll",CharSet=CharSet.Unicode,SetLastError=true)]private static extern IntPtr CreateWindowEx(int ex,string cls,string title,int style,int x,int y,int width,int height,IntPtr parent,IntPtr menu,IntPtr instance,IntPtr data);
    [DllImport("user32.dll")]private static extern bool DestroyWindow(IntPtr hwnd);
    [DllImport("user32.dll")]private static extern bool PostMessage(IntPtr hwnd,uint message,IntPtr wparam,IntPtr lparam);
    private delegate bool EnumWindow(IntPtr hwnd,IntPtr lparam);
    [DllImport("user32.dll")]private static extern bool EnumChildWindows(IntPtr parent,EnumWindow callback,IntPtr lparam);
}
