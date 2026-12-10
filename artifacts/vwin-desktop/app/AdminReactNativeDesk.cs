using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Media;
using System.Windows.Media.Imaging;

internal sealed partial class WorkHubDesk
{
    private ReactNativeAdminSurface rnAdmin;
    private Grid ticketStatusCompare;
    private int ticketStatusGeneration;
    private Dictionary<string,object> rnAdminSession;
    private string rnAdminContextKey;
    private readonly JavaScriptSerializer rnAdminJson=new JavaScriptSerializer {MaxJsonLength=24*1024*1024};
    private sealed class AdminSelection {internal string Name,Mime,Context,OriginalId;internal byte[] Bytes;internal DateTime Accessed=DateTime.UtcNow;}
    private readonly Dictionary<string,AdminSelection> rnAdminFiles=new Dictionary<string,AdminSelection>();
    private readonly Dictionary<string,string> rnAdminUploadUrls=new Dictionary<string,string>();
    private bool adminHidWorkspace;
    private Visibility adminSavedTrestle,adminSavedCalendar,adminSavedNavigation,adminSavedMap,adminSavedComms;
    private void HideWorkspaceForAdmin()
    {
        if(adminHidWorkspace)return;
        var trestle=Find<FrameworkElement>("TrestleBoard");
        var video=Find<FrameworkElement>("WorkspaceVideoResults");
        adminSavedTrestle=trestle.Visibility;adminSavedCalendar=calendarBody.Visibility;adminSavedNavigation=calendarNavigation.Visibility;adminSavedMap=gateMapBody.Visibility;adminSavedComms=communicationsPanel.Visibility;
        trestle.Visibility=calendarBody.Visibility=calendarNavigation.Visibility=gateMapBody.Visibility=communicationsPanel.Visibility=Visibility.Collapsed;
        if(video!=null)video.Visibility=Visibility.Collapsed;
        adminHidWorkspace=true;
    }
    private void RestoreWorkspaceAfterAdmin()
    {
        if(!adminHidWorkspace)return;
        Find<FrameworkElement>("TrestleBoard").Visibility=adminSavedTrestle;
        calendarBody.Visibility=adminSavedCalendar;calendarNavigation.Visibility=adminSavedNavigation;gateMapBody.Visibility=adminSavedMap;communicationsPanel.Visibility=adminSavedComms;
        adminHidWorkspace=false;
    }
    private async Task<object> OpenNativeAdmin(string path)
    {
        path=NormalizeNativeAdminRoute(path);
        if(path!=null)
        {
            var bare=path.Split('?')[0].Split('#')[0];
            var ticketPage=NativeTicketPageRoute(bare);
            if(ticketPage!=null)path=ticketPage;
        }
        if(path==null||!CanOpenAdminWorkspace())return new{ok=false,message="This Admin route is unavailable in the current company."};
        var previousWorkspace=CaptureWorkspace();
        if(WebTicketPageKey(previousWorkspace==null?null:previousWorkspace.Key))
            previousWorkspace=lastWorkspace!=null&&!WebTicketPageKey(lastWorkspace.Key)?lastWorkspace:null;
        CloseWebWorkspace();HideTicketStatusBesideWeb();if(StaffingIsOpen)CloseStaffing();
        if(rnAdmin!=null&&(!ReferenceEquals(rnAdminSession,desktopSession)||!rnAdmin.IsAlive))ResetAdmin();
        if(rnAdmin==null)
        {
            rnAdminSession=desktopSession;rnAdminContextKey=Guid.NewGuid().ToString("N");
            rnAdmin=new ReactNativeAdminSurface(DispatchAdmin,(message)=>deskStatus.Text=message);
            rnAdmin.PresentationMode=0;
            adminSurface=new Border {Child=rnAdmin,Background=Brushes.Transparent,Visibility=Visibility.Collapsed,ClipToBounds=true,VerticalAlignment=VerticalAlignment.Stretch,HorizontalAlignment=HorizontalAlignment.Stretch};
            Grid.SetRow(adminSurface,2);Grid.SetRowSpan(adminSurface,1);Panel.SetZIndex(adminSurface,24);
            ((Grid)calendarPanel).Children.Add(adminSurface);
        }
        if(adminSurface.Parent==null){Grid.SetRow(adminSurface,2);Grid.SetRowSpan(adminSurface,1);Panel.SetZIndex(adminSurface,24);((Grid)calendarPanel).Children.Add(adminSurface);}
        Grid.SetRow(adminSurface,2);Grid.SetRowSpan(adminSurface,1);
        HideWorkspaceForAdmin();
        adminPath=path;adminSurface.Background=Brushes.Transparent;adminSurface.Visibility=Visibility.Visible;deskTitle.Text="Admin";UpdateWorkspaceShortcuts();
        if(!restoringWorkspace)RecordWorkspaceVisit(previousWorkspace,new WorkspaceVisit{Key="native:"+path,Restore=()=>OpenNativeAdmin(path)});
        lastWorkspace=new WorkspaceVisit{Key="native:"+path,Restore=()=>OpenNativeAdmin(path)};
        workspaceBack.IsEnabled=workspaceHistory.Count>0;
        await rnAdmin.Notify("VWinAdminRouteChanged",rnAdminJson.Serialize(await AdminBootstrap()));
        return new{ok=true,message="Opened React Native Admin."};
    }
    private static bool VendorDashboardWebPath(string path)
    {
        if(string.IsNullOrWhiteSpace(path))return false;
        var value=path.TrimEnd('/');
        if(value.Length==0)value="/";
        return value=="/"||value.Equals("/dashboard",StringComparison.OrdinalIgnoreCase)||value.Equals("/vendor-dashboard",StringComparison.OrdinalIgnoreCase);
    }
    private static bool WebTicketPageKey(string key)
    {
        if(key==null||!key.StartsWith("web:/tickets/",StringComparison.Ordinal))return false;
        var path=key.Substring(4);
        var cut=path.IndexOfAny(new[]{'?','#'});
        if(cut>=0)path=path.Substring(0,cut);
        return NativeTicketPageRoute(path)!=null;
    }
    private static string NativeTicketPageRoute(string path)
    {
        var ticket=System.Text.RegularExpressions.Regex.Match(path??"",@"^/tickets/([1-9][0-9]*)$");
        return ticket.Success?"/vwin/tickets/"+ticket.Groups[1].Value:null;
    }
    private static string NativeCompareRoute(string path)
    {
        if(VendorDashboardWebPath(path))return "/vwin/ticket-status";
        return null;
    }
    private async Task SyncTicketStatusBesideWeb()
    {
        var generation=++ticketStatusGeneration;
        var path=webView==null||webView.Source==null?null:webView.Source.AbsolutePath;
        if(NativeTicketPageRoute(path)!=null&&CanOpenAdminWorkspace()&&webSurface!=null&&webSurface.IsVisible)
        {
            if(generation!=ticketStatusGeneration)return;
            await OpenNativeAdmin(path);
            return;
        }
        var route=NativeCompareRoute(path);
        if(webSurface==null||webSurface.Opacity==0||!webSurface.IsVisible||!CanOpenAdminWorkspace()||route==null)
        {
            HideTicketStatusBesideWeb();
            return;
        }
        if(ticketStatusCompare!=null&&adminSurface!=null&&adminSurface.Parent==ticketStatusCompare&&adminSurface.Visibility==Visibility.Visible&&adminPath==route)return;
        try
        {
            if(rnAdmin!=null&&(!ReferenceEquals(rnAdminSession,desktopSession)||!rnAdmin.IsAlive))
            {
                if(generation!=ticketStatusGeneration)return;
                ResetAdmin();
            }
            if(generation!=ticketStatusGeneration)return;
            if(rnAdmin==null)
            {
                rnAdminSession=desktopSession;rnAdminContextKey=Guid.NewGuid().ToString("N");
                rnAdmin=new ReactNativeAdminSurface(DispatchAdmin,(message)=>deskStatus.Text=message);
                adminSurface=new Border{Child=rnAdmin,Background=Brushes.Transparent,Padding=new Thickness(8),Visibility=Visibility.Collapsed};
            }
            adminPath=route;
            if(ticketStatusCompare==null)
            {
                var compare=new Grid();
                compare.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(1,GridUnitType.Star)});
                compare.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(520)});
                Grid.SetRow(compare,2);Grid.SetRowSpan(compare,2);Panel.SetZIndex(compare,25);
                ((Grid)calendarPanel).Children.Add(compare);
                ticketStatusCompare=compare;
            }
            PlaceBesideWeb(webSurface,0);
            PlaceBesideWeb(adminSurface,1);
            webSurface.Visibility=Visibility.Visible;adminSurface.Visibility=Visibility.Visible;
            if(generation!=ticketStatusGeneration)return;
            await rnAdmin.Notify("VWinAdminRouteChanged",rnAdminJson.Serialize(await AdminBootstrap()));
            if(generation!=ticketStatusGeneration)return;
            deskStatus.Text="Native card is on the right for comparison.";
        }
        catch(Exception error)
        {
            if(generation==ticketStatusGeneration){HideTicketStatusBesideWeb();deskStatus.Text=error.Message;}
        }
    }
    private void PlaceBesideWeb(FrameworkElement element,int column)
    {
        var parent=element.Parent as Panel;
        if(parent!=null&&parent!=ticketStatusCompare)parent.Children.Remove(element);
        if(element.Parent==null)ticketStatusCompare.Children.Add(element);
        Grid.SetColumn(element,column);Grid.SetRow(element,0);Grid.SetRowSpan(element,1);
    }
    private void HideTicketStatusBesideWeb()
    {
        if(ticketStatusCompare==null)return;
        ++ticketStatusGeneration;
        if(webSurface!=null&&ticketStatusCompare.Children.Contains(webSurface))
        {
            ticketStatusCompare.Children.Remove(webSurface);
            Grid.SetColumn(webSurface,0);Grid.SetRow(webSurface,2);Grid.SetRowSpan(webSurface,2);Panel.SetZIndex(webSurface,25);
            if(!((Grid)calendarPanel).Children.Contains(webSurface))((Grid)calendarPanel).Children.Add(webSurface);
        }
        if(adminSurface!=null&&ticketStatusCompare.Children.Contains(adminSurface))
        {
            ticketStatusCompare.Children.Remove(adminSurface);
            adminSurface.Visibility=Visibility.Collapsed;
        }
        ((Grid)calendarPanel).Children.Remove(ticketStatusCompare);
        ticketStatusCompare=null;
    }
    private void ResetAdmin()
    {
        StopAdminCamera();HideTicketStatusBesideWeb();CloseAdmin();rnAdminFiles.Clear();rnAdminUploadUrls.Clear();
        if(rnAdmin!=null){rnAdmin.Dispose();rnAdmin=null;}
        if(adminSurface!=null){var parent=adminSurface.Parent as Panel;if(parent!=null)parent.Children.Remove(adminSurface);adminSurface=null;}
        rnAdminSession=null;rnAdminContextKey=null;adminSessionFlight=null;
    }
    private Task<Dictionary<string,object>> adminSessionFlight;
    private DateTime adminSessionFlightStarted;
    private async Task<Dictionary<string,object>> AdminSession()
    {
        var flight=adminSessionFlight;
        if(flight!=null&&!flight.IsCompleted&&DateTime.UtcNow-adminSessionFlightStarted<TimeSpan.FromMilliseconds(500))return await flight;
        var next=api.Session();adminSessionFlight=next;adminSessionFlightStarted=DateTime.UtcNow;
        try{return await next;}finally{if(ReferenceEquals(adminSessionFlight,next))adminSessionFlight=null;}
    }
    private async Task EnsureAdminContext(string key)
    {
        var captured=rnAdminSession;
        if(captured==null||!ReferenceEquals(captured,desktopSession)||key!=rnAdminContextKey)throw new InvalidOperationException("Company changed.");
        if(!SameCompany(captured,await AdminSession())||!ReferenceEquals(captured,desktopSession)||key!=rnAdminContextKey)throw new InvalidOperationException("Company changed.");
    }
    private string AdminThemeColor(string resource)
    {
        var brush=window.TryFindResource(resource) as SolidColorBrush;
        if(brush==null)return null;
        var color=brush.Color;var alpha=(byte)Math.Max(0,Math.Min(255,Math.Round(color.A*brush.Opacity)));
        // WPF is #AARRGGBB; React Native is #RRGGBBAA. Preserve brush opacity.
        return string.Format(CultureInfo.InvariantCulture,"#{0:x2}{1:x2}{2:x2}{3:x2}",color.R,color.G,color.B,alpha);
    }
    private async Task<object> AdminBootstrap()
    {
        await EnsureAdminContext(rnAdminContextKey);
        var current=await api.Session();await EnsureAdminContext(rnAdminContextKey);
        var memberships=WorkHubApi.Rows(current,"availableMemberships").Select(member=>new{id=WorkHubApi.Number(member,"id"),orgType=WorkHubApi.Text(member,"orgType"),orgId=WorkHubApi.Number(member,"orgId"),orgName=WorkHubApi.Text(member,"orgName"),role=WorkHubApi.Text(member,"role")}).ToArray();
        var vendor=WorkHubApi.Number(rnAdminSession,"vendorId");var partner=WorkHubApi.Number(rnAdminSession,"partnerId");
        var brand=vendor>0||partner>0?await api.Brand(vendor,partner):new Dictionary<string,object>();
        await EnsureAdminContext(rnAdminContextKey);
        return new{route=adminPath,contextKey=rnAdminContextKey,apiBaseUrl=api.NativeAdminOrigin,identity=new{userId=WorkHubApi.Number(rnAdminSession,"userId"),role=WorkHubApi.Text(current,"role"),membershipRole=WorkHubApi.Text(current,"membershipRole"),displayName=WorkHubApi.Text(current,"displayName"),availableMemberships=memberships,vendorId=vendor,partnerId=partner,activeMembershipId=WorkHubApi.Get(rnAdminSession,"activeMembershipId"),orgName=companyName.Text},brand=new{primary=AdminOptionalText(brand,"brandPrimaryColor")??"#e6ac00",accent=AdminOptionalText(brand,"brandAccentColor"),companyLogoUrl=AdminOptionalText(brand,"logoUrl"),squareLogoUrl=AdminOptionalText(brand,"logoSquareUrl")},theme=new{cardBackground=AdminThemeColor("WindowControlsBackground"),cardBorder=AdminThemeColor("CompanyBrandBrush")},locale="en",features=new{semanticServiceMarketplaceEnabled=true,accountingEnabled=false,taxReportingEnabled=false}};
    }
    private static string AdminOptionalText(Dictionary<string,object> value,string key){var text=WorkHubApi.Text(value,key);return string.IsNullOrWhiteSpace(text)?null:text;}
    private async Task<object> DispatchAdmin(string method,string[] args)
    {
        if(!ReferenceEquals(rnAdminSession,desktopSession))throw new InvalidOperationException("Company changed.");
        Func<int,string> arg=index=>index<args.Length?args[index]:"";
        switch(method)
        {
            case "playCamera":return await PlayAdminCamera(arg(0),arg(1),arg(2));
            case "getBootstrap":return await AdminBootstrap();
            case "navigate":
            {
                var route=arg(0);
                if(route=="/vwin/back"){await GoBackInWorkspace();return true;}
                Uri target;
                if(!route.StartsWith("/",StringComparison.Ordinal)||route.StartsWith("//",StringComparison.Ordinal)||route.Contains("\\")||!Uri.TryCreate(WebOrigin,route,out target)||!IsVndrlyWebUri(target))throw new InvalidOperationException("Choose an internal VNDRLY page.");
                var path=NativeWorkspaceAlias(target.AbsolutePath);
                if(!NativeAdminNavigationPath(path))throw new InvalidOperationException("This destination is unavailable from Admin.");
                await EnsureAdminContext(rnAdminContextKey);await OpenWebWorkspace(route);return true;
            }
            case "createOperationId":return Guid.NewGuid().ToString();
            case "request":
            {
                if(arg(0).Equals("POST",StringComparison.OrdinalIgnoreCase)&&arg(1)=="/api/vwin/ticket-map")
                {
                    if(arg(3)!=rnAdminContextKey||!ReferenceEquals(rnAdminSession,desktopSession))throw new InvalidOperationException("Company changed.");
                    PlaceTicketVisitMap(arg(2));
                    return new Dictionary<string,object>{{"status",204},{"body",null}};
                }
                await EnsureAdminContext(arg(3));
                var headers=rnAdminJson.DeserializeObject(arg(4).Length==0?"{}":arg(4)) as Dictionary<string,object>;
                var result=await api.NativeAdminRequest(arg(0).ToUpperInvariant(),arg(1),arg(2),headers);
                await EnsureAdminContext(arg(3));
                var body=WorkHubApi.Get(result,"body") as Dictionary<string,object>;
                var upload=WorkHubApi.Text(body,"uploadURL");
                if(upload.Length>0&&arg(1).Split('?')[0]=="/api/storage/uploads/request-url")rnAdminUploadUrls[upload]=rnAdminContextKey;
                return result;
            }
            case "pickFile":return AdminPickFile(arg(0));
            case "releaseSelection":AdminReleaseSelection(arg(0));return true;
            case "readFile":return new UTF8Encoding(false,true).GetString(AdminSelectedFile(arg(0)).Bytes).TrimStart('\ufeff');
            case "cropImage":return AdminCropImage(arg(0),arg(1));
            case "getCurrentLocation":
            {
                var fix=await ReadDesktopMapLocation();var location=WorkHubApi.Get(fix,"location") as Dictionary<string,object>;
                if(location==null)throw new InvalidOperationException("A current Windows location is unavailable.");return location;
            }
            case "upload":
            {
                await EnsureAdminContext(arg(3));var file=AdminSelectedFile(arg(2));
                var fields=rnAdminJson.DeserializeObject(arg(1).Length==0?"{}":arg(1)) as Dictionary<string,object> ?? new Dictionary<string,object>();
                string issued;Uri uri;Dictionary<string,object> result;
                if(rnAdminUploadUrls.TryGetValue(arg(0),out issued)&&issued==rnAdminContextKey&&Uri.TryCreate(arg(0),UriKind.Absolute,out uri)&&uri.Scheme=="https")
                {
                    // Signed storage uploads use a credential-free, nonredirecting client.
                    using(var anonymous=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(60)})
                    using(var bytes=new ByteArrayContent(file.Bytes))
                    {bytes.Headers.ContentType=new System.Net.Http.Headers.MediaTypeHeaderValue(file.Mime);using(var response=await anonymous.PutAsync(uri,bytes))result=new Dictionary<string,object>{{"status",(int)response.StatusCode},{"body",null}};}
                }
                else result=await api.NativeAdminUpload(arg(0),fields,file.Bytes,file.Name,file.Mime);
                await EnsureAdminContext(arg(3));return result;
            }
            case "resolveImage":
            {
                await EnsureAdminContext(arg(1));var bytes=await api.NativeAdminDownload(arg(0),10*1024*1024);
                await EnsureAdminContext(arg(1));return "data:"+AdminImageMime(bytes)+";base64,"+Convert.ToBase64String(bytes);
            }
            case "download":
            {
                await EnsureAdminContext(arg(2));var dialog=new Microsoft.Win32.SaveFileDialog{FileName=Path.GetFileName(arg(1)),Filter="Export files|*.*"};if(dialog.ShowDialog(window)!=true)return false;
                await EnsureAdminContext(arg(2));var bytes=await api.NativeAdminDownload(arg(0));await EnsureAdminContext(arg(2));File.WriteAllBytes(dialog.FileName,bytes);return true;
            }
            case "downloadRequest":
            {
                await EnsureAdminContext(arg(4));var dialog=new Microsoft.Win32.SaveFileDialog{FileName=Path.GetFileName(arg(3)),Filter="Export files|*.*"};if(dialog.ShowDialog(window)!=true)return false;
                await EnsureAdminContext(arg(4));
                var headers=rnAdminJson.DeserializeObject(arg(5).Length==0?"{}":arg(5)) as Dictionary<string,object>;
                var bytes=await api.NativeAdminDownloadRequest(arg(0).ToUpperInvariant(),arg(1),arg(2),headers);
                await EnsureAdminContext(arg(4));File.WriteAllBytes(dialog.FileName,bytes);return true;
            }
            case "saveFile":
            {
                var bytes=Convert.FromBase64String(arg(1));if(bytes.Length>64*1024*1024)throw new InvalidOperationException("Export is too large.");
                var dialog=new Microsoft.Win32.SaveFileDialog{FileName=Path.GetFileName(arg(0)),Filter="Export files|*.*"};if(dialog.ShowDialog(window)!=true)return false;File.WriteAllBytes(dialog.FileName,bytes);return true;
            }
            case "openExternal":
            {
                Uri uri;if(!Uri.TryCreate(arg(0),UriKind.Absolute,out uri)||uri.Scheme!="https"||uri.UserInfo.Length>0)throw new InvalidOperationException("A secure external URL is required.");
                System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(uri.AbsoluteUri){UseShellExecute=true});return true;
            }
            case "getSecureValue":return AdminSecureRead(arg(0));
            case "setSecureValue":AdminSecureWrite(arg(0),arg(1));return true;
            case "removeSecureValue":var secure=AdminSecurePath(arg(0));if(File.Exists(secure))File.Delete(secure);return true;
            case "printDocument":return AdminPrint(arg(0),arg(1));
            case "close":CloseAdmin();await OpenTrestleBoard();return true;
            default:throw new InvalidOperationException("Unsupported native Admin method.");
        }
    }
    private object AdminPickFile(string kind)
    {
        var dialog=new Microsoft.Win32.OpenFileDialog{Multiselect=false,Filter=kind=="image"?"Images|*.png;*.jpg;*.jpeg;*.bmp;*.webp;*.gif":"CSV and text|*.csv;*.txt|All files|*.*"};
        if(dialog.ShowDialog(window)!=true)return null;
        var info=new FileInfo(dialog.FileName);if(info.Length>10*1024*1024)throw new InvalidOperationException("Choose a file smaller than 10 MB.");
        var bytes=File.ReadAllBytes(dialog.FileName);var mime=kind=="image"?AdminImageMime(bytes):Path.GetExtension(dialog.FileName).Equals(".csv",StringComparison.OrdinalIgnoreCase)?"text/csv":"text/plain";
        return AdminStageSelection(Path.GetFileName(dialog.FileName),mime,bytes,null);
    }
    private object AdminStageSelection(string name,string mime,byte[] bytes,string original)
    {
        foreach(var expired in rnAdminFiles.Where(item=>DateTime.UtcNow-item.Value.Accessed>TimeSpan.FromMinutes(30)).Select(item=>item.Key).ToArray())AdminReleaseSelection(expired);
        if(bytes.Length>10*1024*1024||rnAdminFiles.Count>=16||rnAdminFiles.Values.Sum(item=>(long)item.Bytes.Length)+bytes.Length>64*1024*1024)throw new InvalidOperationException("Too many files are open. Close an unused file form before choosing another.");
        var id=Guid.NewGuid().ToString("N");rnAdminFiles[id]=new AdminSelection{Name=name,Mime=mime,Bytes=bytes,Context=rnAdminContextKey,OriginalId=original};
        return new{selectionId=id,name,mimeType=mime,size=bytes.Length,previewUri=mime.StartsWith("image/",StringComparison.Ordinal)?"data:"+mime+";base64,"+Convert.ToBase64String(bytes):null};
    }
    private void AdminReleaseSelection(string id)
    {
        foreach(var child in rnAdminFiles.Where(item=>item.Value.OriginalId==id).Select(item=>item.Key).ToArray())rnAdminFiles.Remove(child);
        rnAdminFiles.Remove(id);
    }
    private AdminSelection AdminSelectedFile(string id)
    {AdminSelection selected;if(!rnAdminFiles.TryGetValue(id,out selected)||selected.Context!=rnAdminContextKey)throw new InvalidOperationException("Choose the file again in the current company.");selected.Accessed=DateTime.UtcNow;return selected;}
    private object AdminCropImage(string id,string rectJson)
    {
        var file=AdminSelectedFile(id);var rect=rnAdminJson.DeserializeObject(rectJson) as Dictionary<string,object>;
        Func<string,double> number=key=>Convert.ToDouble(WorkHubApi.Get(rect,key),CultureInfo.InvariantCulture);
        var x=number("x");var y=number("y");var width=number("width");var height=number("height");
        if(double.IsNaN(x)||double.IsNaN(y)||double.IsNaN(width)||double.IsNaN(height)||x<0||y<0||width<=0||height<=0||x+width>1.00001||y+height>1.00001)throw new InvalidOperationException("Choose a crop inside the image.");
        BitmapFrame source;using(var input=new MemoryStream(file.Bytes)){source=BitmapFrame.Create(input,BitmapCreateOptions.PreservePixelFormat,BitmapCacheOption.OnLoad);source.Freeze();}
        var crop=new CroppedBitmap(source,new Int32Rect((int)(source.PixelWidth*x),(int)(source.PixelHeight*y),Math.Max(1,(int)(source.PixelWidth*width)),Math.Max(1,(int)(source.PixelHeight*height))));
        var scaled=new TransformedBitmap(crop,new ScaleTransform(Math.Min(1,1024d/crop.PixelWidth),Math.Min(1,1024d/crop.PixelWidth)));
        var encoder=new PngBitmapEncoder();encoder.Frames.Add(BitmapFrame.Create(scaled));byte[] bytes;using(var output=new MemoryStream()){encoder.Save(output);bytes=output.ToArray();}
        var result=AdminStageSelection(Path.GetFileNameWithoutExtension(file.Name)+".png","image/png",bytes,file.OriginalId??id);
        if(file.OriginalId!=null)rnAdminFiles.Remove(id);return result;
    }
    private static string AdminImageMime(byte[] bytes)
    {
        if(bytes.Length>8&&bytes[0]==137&&bytes[1]==80&&bytes[2]==78&&bytes[3]==71)return "image/png";
        if(bytes.Length>3&&bytes[0]==255&&bytes[1]==216&&bytes[2]==255)return "image/jpeg";
        if(bytes.Length>6&&Encoding.ASCII.GetString(bytes,0,3)=="GIF")return "image/gif";
        if(bytes.Length>12&&Encoding.ASCII.GetString(bytes,0,4)=="RIFF"&&Encoding.ASCII.GetString(bytes,8,4)=="WEBP")return "image/webp";
        if(bytes.Length>2&&bytes[0]==66&&bytes[1]==77)return "image/bmp";
        throw new InvalidOperationException("Choose a supported image file.");
    }
    private string AdminSecurePath(string key)
    {
        if(string.IsNullOrEmpty(key)||key.Length>500)throw new ArgumentException("Invalid secure value key.");
        var scope=string.Join(":",new[]{"userId","vendorId","partnerId","activeMembershipId"}.Select(field=>Convert.ToString(WorkHubApi.Get(rnAdminSession,field),CultureInfo.InvariantCulture)));
        string hash;using(var sha=SHA256.Create())hash=BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(scope+":"+key))).Replace("-","").ToLowerInvariant();
        var folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"VNDRLY","VWIN","AdminSecure");
        if(!Directory.Exists(folder)){Directory.CreateDirectory(folder);var security=new DirectorySecurity();var sid=WindowsIdentity.GetCurrent().User;security.SetOwner(sid);security.SetAccessRuleProtection(true,false);security.AddAccessRule(new FileSystemAccessRule(sid,FileSystemRights.FullControl,InheritanceFlags.ContainerInherit|InheritanceFlags.ObjectInherit,PropagationFlags.None,AccessControlType.Allow));Directory.SetAccessControl(folder,security);}
        return Path.Combine(folder,hash+".bin");
    }
    private string AdminSecureRead(string key)
    {var path=AdminSecurePath(key);return File.Exists(path)?Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(path),Encoding.UTF8.GetBytes("VNDRLY-RNW-Admin-v1"),DataProtectionScope.CurrentUser)):null;}
    private void AdminSecureWrite(string key,string value)
    {
        if(value.Length>2*1024*1024)throw new InvalidOperationException("Secure value is too large.");
        var path=AdminSecurePath(key);var bytes=ProtectedData.Protect(Encoding.UTF8.GetBytes(value),Encoding.UTF8.GetBytes("VNDRLY-RNW-Admin-v1"),DataProtectionScope.CurrentUser);var staging=path+"."+Guid.NewGuid().ToString("N")+".tmp";File.WriteAllBytes(staging,bytes);if(File.Exists(path))File.Replace(staging,path,null);else File.Move(staging,path);
    }
    private bool AdminPrint(string title,string documentJson)
    {
        var data=rnAdminJson.DeserializeObject(documentJson) as Dictionary<string,object> ?? new Dictionary<string,object>();var print=new PrintDialog();if(print.ShowDialog()!=true)return false;
        var document=new FlowDocument{PagePadding=new Thickness(40),FontFamily=new FontFamily("Segoe UI"),FontSize=12,ColumnWidth=double.PositiveInfinity};
        document.Blocks.Add(new Paragraph(new Run(WorkHubApi.Text(data,"heading").Length>0?WorkHubApi.Text(data,"heading"):title)){FontSize=22,FontWeight=FontWeights.Bold});
        document.Blocks.Add(new Paragraph(new Run(WorkHubApi.Text(data,"subtitle"))));
        foreach(var paragraph in (WorkHubApi.Get(data,"paragraphs") as IEnumerable ?? new object[0]).Cast<object>())document.Blocks.Add(new Paragraph(new Run(Convert.ToString(paragraph))));
        var imageUri=WorkHubApi.Text(data,"imageUri");
        if(imageUri.Length>0)
        {
            var comma=imageUri.IndexOf(',');if(!imageUri.StartsWith("data:image/",StringComparison.Ordinal)||comma<0||!imageUri.Substring(0,comma).EndsWith(";base64",StringComparison.Ordinal))throw new InvalidOperationException("Resolve the printable image in the current company first.");
            var bytes=Convert.FromBase64String(imageUri.Substring(comma+1));if(bytes.Length>10*1024*1024)throw new InvalidOperationException("Printable image is too large.");AdminImageMime(bytes);
            BitmapFrame image;using(var input=new MemoryStream(bytes)){image=BitmapFrame.Create(input,BitmapCreateOptions.PreservePixelFormat,BitmapCacheOption.OnLoad);image.Freeze();}
            document.Blocks.Add(new BlockUIContainer(new Image{Source=image,Width=260,Height=260,Stretch=Stretch.Uniform}));
        }
        var table=new Table{CellSpacing=0};var group=new TableRowGroup();table.RowGroups.Add(group);
        foreach(var values in new[]{WorkHubApi.Get(data,"columns")}.Concat((WorkHubApi.Get(data,"rows") as IEnumerable ?? new object[0]).Cast<object>()))
        {var cells=values as IEnumerable;if(cells==null)continue;var row=new TableRow();foreach(var value in cells.Cast<object>())row.Cells.Add(new TableCell(new Paragraph(new Run(Convert.ToString(value)))){Padding=new Thickness(5),BorderThickness=new Thickness(0,0,0,1),BorderBrush=Brushes.LightGray});group.Rows.Add(row);}
        document.Blocks.Add(table);
        foreach(var total in WorkHubApi.Rows(data,"totals"))document.Blocks.Add(new Paragraph(new Run(WorkHubApi.Text(total,"label")+": "+WorkHubApi.Text(total,"value"))){FontWeight=FontWeights.Bold});
        document.Blocks.Add(new Paragraph(new Run(WorkHubApi.Text(data,"footer"))));print.PrintDocument(((IDocumentPaginatorSource)document).DocumentPaginator,title);return true;
    }
}
