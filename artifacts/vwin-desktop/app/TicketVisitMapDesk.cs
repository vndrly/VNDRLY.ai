using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Interop;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

internal sealed partial class WorkHubDesk
{
    private Window ticketMapWindow;
    private WebView2 ticketMapView;
    private bool ticketMapExpanded, ticketMapReady, ticketMapStarting;
    private string ticketMapJson;
    private Rect ticketMapHole;
    private void HideTicketVisitMap()
    {
        ticketMapExpanded=false;ticketMapReady=false;ticketMapJson=null;ticketMapHole=Rect.Empty;
        if(ticketMapWindow!=null){ticketMapWindow.Close();ticketMapWindow=null;ticketMapView=null;}
    }
    private static double TicketMapNumber(Dictionary<string,object> payload,string key)
    {
        var value=WorkHubApi.Get(payload,key);
        if(value==null)return 0;
        return Convert.ToDouble(value,CultureInfo.InvariantCulture);
    }
    private Rect TicketMapScreenRect(double x,double y,double width,double height)
    {
        if(adminSurface==null||adminSurface.Visibility!=Visibility.Visible||width<2||height<2)return Rect.Empty;
        var origin=adminSurface.PointToScreen(new Point(0,0));
        var hole=new Rect(origin.X+x,origin.Y+y,width,height);
        var surface=new Rect(origin.X,origin.Y,adminSurface.ActualWidth,adminSurface.ActualHeight);
        hole.Intersect(surface);
        if(hole.IsEmpty||hole.Width<2||hole.Height<2)return Rect.Empty;
        hole.Inflate(-1,-1);
        return hole.Width<2||hole.Height<2?Rect.Empty:hole;
    }
    private void PlaceTicketVisitMap(string json)
    {
        var payload=rnAdminJson.DeserializeObject(string.IsNullOrEmpty(json)?"{}":json) as Dictionary<string,object> ?? new Dictionary<string,object>();
        var visible=WorkHubApi.Get(payload,"visible") as bool?;
        if(visible!=true){HideTicketVisitMap();return;}
        ticketMapHole=TicketMapScreenRect(TicketMapNumber(payload,"x"),TicketMapNumber(payload,"y"),TicketMapNumber(payload,"width"),TicketMapNumber(payload,"height"));
        ticketMapJson=rnAdminJson.Serialize(payload);
        if(ticketMapHole.IsEmpty&&!ticketMapExpanded){if(ticketMapWindow!=null)ticketMapWindow.Hide();return;}
        EnsureTicketVisitMap();
        MoveTicketVisitMap();
        PushTicketVisitMap();
    }
    private void EnsureTicketVisitMap()
    {
        if(ticketMapWindow!=null||ticketMapStarting)return;
        ticketMapStarting=true;
        var ignored=StartTicketVisitMap();
    }
    private async Task StartTicketVisitMap()
    {
        try
        {
            var folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"VNDRLY","VWIN","ticket-map");
            Directory.CreateDirectory(folder);
            var environment=await CoreWebView2Environment.CreateAsync(null,folder);
            if(ticketMapJson==null||ticketMapWindow!=null)return;
            ticketMapView=new WebView2{DefaultBackgroundColor=System.Drawing.Color.FromArgb(32,50,71)};
            ticketMapWindow=new Window{Owner=window,WindowStyle=WindowStyle.None,ResizeMode=ResizeMode.NoResize,ShowInTaskbar=false,ShowActivated=false,Background=new System.Windows.Media.SolidColorBrush(System.Windows.Media.Color.FromRgb(32,50,71)),Content=ticketMapView,Width=Math.Max(2,ticketMapHole.Width),Height=Math.Max(2,ticketMapHole.Height),Left=ticketMapHole.X,Top=ticketMapHole.Y};
            ticketMapWindow.SourceInitialized+=(sender,args)=>ClipTicketVisitMap();
            ticketMapWindow.Show();
            await ticketMapView.EnsureCoreWebView2Async(environment);
            if(ticketMapWindow==null)return;
            ConfigureTicketVisitMap();
            MoveTicketVisitMap();
        }
        catch{HideTicketVisitMap();}
        finally{ticketMapStarting=false;}
    }
    private void ConfigureTicketVisitMap()
    {
        var browser=ticketMapView.CoreWebView2;
        browser.Settings.AreDevToolsEnabled=false;browser.Settings.AreDefaultContextMenusEnabled=false;browser.Settings.IsStatusBarEnabled=false;
        var pageFolder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"VNDRLY","VWIN","ticket-map","site");
        Directory.CreateDirectory(pageFolder);
        File.WriteAllText(Path.Combine(pageFolder,"index.html"),TicketVisitMapHtml(),new UTF8Encoding(false));
        browser.SetVirtualHostNameToFolderMapping("ticket-map.vwin.local",pageFolder,CoreWebView2HostResourceAccessKind.Deny);
        browser.NavigationStarting+=(sender,args)=>
        {
            Uri uri;if(!Uri.TryCreate(args.Uri,UriKind.Absolute,out uri)){args.Cancel=true;return;}
            if(uri.Scheme=="about"||uri.Scheme=="blob"||uri.Scheme=="data")return;
            var host=uri.Host;
            if(host!="ticket-map.vwin.local"&&host!="api.mapbox.com"&&!host.EndsWith(".mapbox.com",StringComparison.OrdinalIgnoreCase)&&!host.EndsWith(".tiles.mapbox.com",StringComparison.OrdinalIgnoreCase))args.Cancel=true;
        };
        browser.NewWindowRequested+=(sender,args)=>args.Handled=true;
        browser.PermissionRequested+=(sender,args)=>{args.State=args.PermissionKind==CoreWebView2PermissionKind.Geolocation?CoreWebView2PermissionState.Allow:CoreWebView2PermissionState.Deny;};
        browser.WebMessageReceived+=(sender,args)=>
        {
            var message=args.TryGetWebMessageAsString();
            ticketMapExpanded=message=="expand";
            MoveTicketVisitMap();
        };
        browser.NavigationCompleted+=(sender,args)=>{ticketMapReady=args.IsSuccess;PushTicketVisitMap();};
        browser.Navigate("https://ticket-map.vwin.local/index.html");
    }
    private void MoveTicketVisitMap()
    {
        if(ticketMapWindow==null)return;
        var hole=ticketMapExpanded&&adminSurface!=null?TicketMapScreenRect(8,8,Math.Max(0,adminSurface.ActualWidth-16),Math.Max(0,adminSurface.ActualHeight-16)):ticketMapHole;
        if(hole.IsEmpty){ticketMapWindow.Hide();return;}
        ticketMapWindow.Left=hole.X;ticketMapWindow.Top=hole.Y;ticketMapWindow.Width=hole.Width;ticketMapWindow.Height=hole.Height;
        if(!ticketMapWindow.IsVisible)ticketMapWindow.Show();
        ClipTicketVisitMap();
    }
    private void ClipTicketVisitMap()
    {
        if(ticketMapWindow==null)return;
        var hwnd=new WindowInteropHelper(ticketMapWindow).Handle;
        if(hwnd==IntPtr.Zero)return;
        var source=PresentationSource.FromVisual(ticketMapWindow);
        var scale=source==null?1:source.CompositionTarget.TransformToDevice.M11;
        var width=Math.Max(1,(int)Math.Round(ticketMapWindow.Width*scale));
        var height=Math.Max(1,(int)Math.Round(ticketMapWindow.Height*scale));
        var radius=Math.Max(1,(int)Math.Round((ticketMapExpanded?0:10)*scale));
        SetWindowRgn(hwnd,CreateRoundRectRgn(0,0,width+1,height+1,radius*2,radius*2),true);
    }
    private void PushTicketVisitMap()
    {
        if(!ticketMapReady||ticketMapView==null||ticketMapView.CoreWebView2==null||string.IsNullOrEmpty(ticketMapJson))return;
        var script="window.vwinTicketMap&&window.vwinTicketMap.update("+ticketMapJson.Replace("<","\\u003c")+");";
        var ignored=ticketMapView.CoreWebView2.ExecuteScriptAsync(script);
    }
    private static string TicketVisitMapHtml()
    {
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("TicketVisitMap.html"))
        using(var reader=new StreamReader(stream,Encoding.UTF8))return reader.ReadToEnd();
    }
    [DllImport("gdi32.dll")] private static extern IntPtr CreateRoundRectRgn(int left,int top,int right,int bottom,int width,int height);
    [DllImport("user32.dll")] private static extern int SetWindowRgn(IntPtr window,IntPtr region,bool redraw);
}
