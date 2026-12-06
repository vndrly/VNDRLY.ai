using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Media;

internal sealed partial class WorkHubDesk
{
    private Border adminSurface;
    private StackPanel adminContents;
    private TextBlock adminStatus;
    private string adminPath;
    private int adminGeneration;
    private int adminTicketOffset;
    private bool adminTicketHistory;
    private bool AdminIsOpen { get { return adminSurface != null && adminSurface.Visibility == Visibility.Visible; } }
    private static string NativeWorkspaceAlias(string path)
    {
        switch(path)
        {
            case "/groups":case "/admin/subscriptions":case "/work-hub/subscriptions":return "/field-employees";
            case "/flagged":return "/flagged-tickets";
            case "/gate-log":case "/visitors":return "/gate/history";
            default:return path;
        }
    }
    private bool NativeAdminPath(string path)
    {
        var vendor=WorkHubApi.Number(desktopSession,"vendorId");
        return path == "/" || path == "/field-employees" || path == "/vendor-catalog" || path == "/mapping" ||
            path == "/tickets" || System.Text.RegularExpressions.Regex.IsMatch(path,"^/tickets/[1-9][0-9]*$") || path == "/flagged-tickets" || path == "/reports" || path == "/vendors/"+vendor ||
            path == "/analytics/vendor/"+vendor || path == "/admin/billing-payroll" || path == "/admin/import-export";
    }
    private void CloseAdmin()
    {
        ++adminGeneration;
        if (adminSurface != null) adminSurface.Visibility = Visibility.Collapsed;
    }
    private void ShowAdminMenu(Button anchor)
    {
        var menu = CreateWorkspacePagesMenu(anchor);
        var vendor = WorkHubApi.Number(desktopSession,"vendorId");
        AddWorkspacePage(menu,"Work Hub","/work-hub","Work Hub");
        AddWorkspacePage(menu,"Gate Ops","/gate/change-over","Gate");
        AddWorkspacePage(menu,"Vendor Dashboard","/","Admin");
        AddWorkspacePage(menu,"Vendor Profile","/vendors/"+vendor,"Admin");
        AddWorkspacePage(menu,"Services & Rates","/vendor-catalog","Admin");
        AddWorkspacePage(menu,"Employees","/field-employees","Admin");
        AddWorkspacePage(menu,"Mapping","/mapping","Admin");
        AddWorkspacePage(menu,"Ticket Tracking","/tickets","Admin");
        AddWorkspacePage(menu,"Billing & Payroll","/admin/billing-payroll","Admin");
        AddWorkspacePage(menu,"Analytics","/analytics/vendor/"+vendor,"Admin");
        AddWorkspacePage(menu,"Import & Export","/admin/import-export","Admin");
        AddWorkspacePage(menu,"Reports","/reports","Admin");
        var logout = new MenuItem { Header="Sign Out", Style=menu.ItemContainerStyle };
        logout.Click += async (sender,args)=>await Run(SignOut);
        menu.Items.Add(logout);
        anchor.ContextMenu=menu; menu.IsOpen=true;
    }
    private async Task<object> OpenNativeAdmin(string path)
    {
        path=NativeWorkspaceAlias(path);
        if(!NativeAdminPath(path))return new {ok=false,message="This page has no native Admin route."};
        if (!CanOpenAdminWorkspace()) return new {ok=false,message="Administrator access is required."};
        CloseWebWorkspace(); CloseAdmin();
        if (StaffingIsOpen) CloseStaffing();
        if (adminSurface == null)
        {
            var layout = new DockPanel { Margin=new Thickness(14) };
            var bar = new WrapPanel { Margin=new Thickness(0,0,0,10) };
            bar.Children.Add(StaffButton("Admin pages",()=>{ShowAdminMenu(workHubPages);return Task.CompletedTask;}));
            bar.Children.Add(StaffButton("Refresh",async()=>{await OpenNativeAdmin(adminPath);}));
            bar.Children.Add(StaffButton("Close",()=>{CloseAdmin();UpdateWorkspaceShortcuts();return OpenTrestleBoard();}));
            DockPanel.SetDock(bar,Dock.Top);layout.Children.Add(bar);
            adminStatus=new TextBlock {TextWrapping=TextWrapping.Wrap,Margin=new Thickness(0,8,0,0)};
            AutomationProperties.SetAutomationId(adminStatus,"NativeAdminStatus");
            DockPanel.SetDock(adminStatus,Dock.Bottom);layout.Children.Add(adminStatus);
            adminContents=new StackPanel();
            layout.Children.Add(new ScrollViewer {Content=adminContents,VerticalScrollBarVisibility=ScrollBarVisibility.Auto,HorizontalScrollBarVisibility=ScrollBarVisibility.Disabled});
            adminSurface=new Border {Child=layout,CornerRadius=new CornerRadius(15),BorderThickness=new Thickness(1),Background=new SolidColorBrush(Color.FromRgb(24,37,55))};
            adminSurface.SetResourceReference(Border.BorderBrushProperty,"ControlEdgeBrush");
            ApplyAdminFormTheme(adminSurface);
            AutomationProperties.SetAutomationId(adminSurface,"NativeAdminCard");
            Grid.SetRow(adminSurface,2);Grid.SetRowSpan(adminSurface,2);Panel.SetZIndex(adminSurface,24);
            ((Grid)calendarPanel).Children.Add(adminSurface);
        }
        adminPath=path; adminContents.Children.Clear();adminStatus.Text="Loading…";
        adminSurface.Visibility=Visibility.Visible;UpdateWorkspaceShortcuts();
        var session=desktopSession;var generation=++adminGeneration;
        var vendor=WorkHubApi.Number(session,"vendorId");
        if (vendor<=0) {RenderAdminCompanyContext(session);return new {ok=false,message=adminStatus.Text};}
        try
        {
            string endpoint, title;
            switch(path)
            {
                case "/":title="Vendor Dashboard";endpoint="dashboard/summary";break;
                case "/vendor-catalog":title="Services & Rates Catalog";endpoint="vendors/"+vendor+"/work-types";break;
                case "/field-employees":title="Employees";endpoint="vendor-contacts?vendorId="+vendor;break;
                case "/mapping":title="Mapping";endpoint="site-locations?vendorId="+vendor;break;
                case "/tickets":case "/flagged-tickets":title="Ticket Tracking";endpoint="tickets?vendorId="+vendor+"&limit=100&offset="+adminTicketOffset+(adminTicketHistory?"&allHistory=true":"");break;
                case "/admin/billing-payroll":title="Billing & Payroll";endpoint="work-hub/finance?orgType=vendor&orgId="+vendor;break;
                case "/admin/import-export":title="Import & Export";endpoint="work-hub/transfers";break;
                case "/reports":title="Reports";endpoint="reports/vendor/"+vendor+"/aging";break;
                default:
                    if(path.StartsWith("/tickets/",StringComparison.Ordinal)){title="Ticket Tracking";endpoint=path.TrimStart('/');}
                    else if(path.StartsWith("/analytics/",StringComparison.Ordinal)){title="Analytics";endpoint="analytics/vendor/"+vendor+"?view=operating&days="+(adminAnalyticsDays==0?"all":adminAnalyticsDays.ToString(CultureInfo.InvariantCulture));}
                    else {title="Vendor Profile";endpoint="vendors/"+vendor;}
                    break;
            }
            deskTitle.Text=title;AdminHeading(adminContents,title);
            var data=await api.StaffingRead(endpoint);
            if(!ReferenceEquals(session,desktopSession)||generation!=adminGeneration)return new {ok=false};
            adminStatus.Text="Updated "+DateTime.Now.ToString("t");
            if(path=="/field-employees")await RenderAdminEmployees(data,vendor,generation,session);
            else if(path=="/vendor-catalog"){RenderAdminCatalog(data,vendor);await RenderAdminMarketplace(vendor);}
            else if(path.StartsWith("/vendors/",StringComparison.Ordinal))RenderAdminProfile(data,vendor);
            else if(path=="/tickets"||path=="/flagged-tickets")await RenderAdminTickets(data,path=="/flagged-tickets");
            else if(path.StartsWith("/tickets/",StringComparison.Ordinal))RenderAdminTicketDetail(data);
            else if(path=="/mapping")await RenderAdminMapping(data);
            else if(path=="/admin/billing-payroll")RenderAdminFinance(data,vendor);
            else if(path=="/admin/import-export")RenderAdminImportExport(data,vendor);
            else if(path=="/reports")RenderAdminReports(data,vendor);
            else if(path=="/")RenderAdminDashboard(data);
            else if(path.StartsWith("/analytics/",StringComparison.Ordinal))RenderAdminAnalytics(data,vendor);
            return new {ok=true,message="Opened native "+title+"."};
        }
        catch(Exception error)
        {
            if(generation==adminGeneration)adminStatus.Text=error is WorkHubRequestException ? "This page could not load. Check your permissions and refresh." : "This page could not load. Refresh to retry.";
            return new {ok=false,message=adminStatus.Text};
        }
    }
    private static string AdminLabel(string key)
    {
        var label=System.Text.RegularExpressions.Regex.Replace(key ?? "","([a-z0-9])([A-Z])","$1 $2").Replace('_',' ');
        return label.Length==0?label:char.ToUpperInvariant(label[0])+label.Substring(1);
    }
    private static string AdminValue(object value)
    {
        if(value==null)return "—";
        if(value is bool)return (bool)value?"Yes":"No";
        return Convert.ToString(value,CultureInfo.CurrentCulture);
    }
    private void AdminHeading(Panel panel,string title)
    {
        panel.Children.Add(new TextBlock {Text=title,FontSize=17,FontWeight=FontWeights.SemiBold,Margin=new Thickness(0,8,0,10),TextWrapping=TextWrapping.Wrap});
    }
    private StackPanel AdminCard(Panel parent,string title)
    {
        var content=new StackPanel();AdminHeading(content,title);
        var border=new Border {Child=content,CornerRadius=new CornerRadius(12),Padding=new Thickness(12),Margin=new Thickness(0,0,0,10),BorderThickness=new Thickness(1)};
        border.SetResourceReference(Border.BorderBrushProperty,"ControlEdgeBrush");parent.Children.Add(border);return content;
    }
    private void AdminData(Panel parent,Dictionary<string,object> data,int depth)
    {
        if(data==null)return;
        foreach(var pair in data)
        {
            if(new[]{"id","vendorId","userId","orgId","operationId","version","ownerOrgId","ownerOrgType"}.Contains(pair.Key))continue;
            var nested=pair.Value as Dictionary<string,object>;
            if(nested!=null){if(depth<4)AdminData(AdminCard(parent,AdminLabel(pair.Key)),nested,depth+1);continue;}
            var list=pair.Value as IEnumerable;
            if(list!=null && !(pair.Value is string))
            {
                var rows=list.OfType<Dictionary<string,object>>().ToArray();
                if(rows.Length>0){AdminHeading(parent,AdminLabel(pair.Key));foreach(var row in rows.Take(100))AdminData(AdminCard(parent,AdminRecordTitle(row)),row,depth+1);}
                continue;
            }
            parent.Children.Add(new TextBlock {Text=AdminLabel(pair.Key)+": "+AdminValue(pair.Value),TextWrapping=TextWrapping.Wrap,Margin=new Thickness(0,2,0,4)});
        }
    }
    private static string AdminRecordTitle(Dictionary<string,object> row)
    {
        foreach(var field in new[]{"name","displayName","title","invoiceNumber","ticketNumber","employeeName","siteName"})
        {var value=WorkHubApi.Text(row,field);if(value.Length>0)return value;}
        return "Record "+AdminValue(WorkHubApi.Get(row,"id"));
    }
    private TextBox AdminField(Panel panel,string label,string value,int max=2000)
    {
        panel.Children.Add(new TextBlock {Text=label,Margin=new Thickness(0,7,0,3)});
        var input=new TextBox {Text=value ?? "",MaxLength=max,MinHeight=40,Padding=new Thickness(10,3,10,3),TextWrapping=TextWrapping.Wrap,Margin=new Thickness(0,0,0,5)};
        input.SetResourceReference(FrameworkElement.StyleProperty,"GlassInput");AutomationProperties.SetName(input,label);panel.Children.Add(input);return input;
    }
    private ComboBox AdminSelect(Panel panel,string label,IEnumerable<KeyValuePair<string,string>> options,string selected)
    {
        panel.Children.Add(new TextBlock {Text=label,Margin=new Thickness(0,7,0,3)});
        var input=new ComboBox {MinHeight=40,Margin=new Thickness(0,0,0,5),ItemsSource=options.ToArray(),DisplayMemberPath="Value",SelectedValuePath="Key",SelectedValue=selected};
        input.SetResourceReference(FrameworkElement.StyleProperty,"MapChoice");AutomationProperties.SetName(input,label);panel.Children.Add(input);return input;
    }
    private ComboBox AdminSelect(Panel panel,string label,string[] options,string selected)
    {return AdminSelect(panel,label,options.Select(x=>new KeyValuePair<string,string>(x,AdminLabel(x))),selected);}
    private async Task AdminSave(string path,object payload,HttpMethod method,Func<Task> reload)
    {
        var session=desktopSession;
        if(!SameCompany(session,await api.Session())||!ReferenceEquals(session,desktopSession))throw new InvalidOperationException("Company changed");
        adminStatus.Text="Saving…";
        try {await api.StaffingSave(path,payload,method);if(ReferenceEquals(session,desktopSession)){await reload();adminStatus.Text="Saved and refreshed.";}}
        catch {adminStatus.Text="Save was not verified. Refresh and inspect the record before retrying.";throw;}
    }
    private void RenderAdminProfile(Dictionary<string,object> data,int vendor)
    {
        AdminData(adminContents,data,0);
        var form=AdminCard(adminContents,"Edit company contact and details");
        var fields=new Dictionary<string,TextBox>();
        foreach(var key in new[]{"name","contactName","contactEmail","contactPhone","physicalAddress","billingAddress","stateTaxId","federalTaxId","businessPhone","hoursOfOperation","blurb","brandPrimaryColor","brandAccentColor"})fields[key]=AdminField(form,AdminLabel(key),WorkHubApi.Text(data,key));
        form.Children.Add(StaffButton("Save profile",async()=>
        {
            var body=fields.ToDictionary(x=>x.Key,x=>(object)x.Value.Text.Trim());
            if(fields["name"].Text.Trim().Length==0){adminStatus.Text="Enter the company name.";return;}
            if(WorkHubApi.Text(desktopSession,"role")=="admin"&&fields["name"].Text.Trim()!=WorkHubApi.Text(data,"name"))
            {
                var matches=await api.StaffingRead("vendors/match?name="+Uri.EscapeDataString(fields["name"].Text.Trim()));
                var others=WorkHubApi.Rows(matches,"matches").Where(row=>WorkHubApi.Number(row,"id")!=vendor).ToArray();
                if(others.Length>0&&MessageBox.Show(window,"Similar vendor names: "+string.Join(", ",others.Select(row=>WorkHubApi.Text(row,"name")))+". Confirm this is a different vendor?","Review vendor name",MessageBoxButton.YesNo,MessageBoxImage.Question)!=MessageBoxResult.Yes)return;
            }
            foreach(var key in new[]{"brandPrimaryColor","brandAccentColor"})
            {
                var value=Convert.ToString(body[key]);
                if(value.Length>0&&!System.Text.RegularExpressions.Regex.IsMatch(value,"^#[0-9a-fA-F]{6}$")){adminStatus.Text="Use a six-digit hex brand color, such as #1f7ae0.";return;}
                if(value.Length==0)body[key]=null;
            }
            await AdminSave("vendors/"+vendor,body,new HttpMethod("PATCH"),async()=>{await OpenNativeAdmin(adminPath);});
        }));
        foreach(var square in new[]{false,true})
        {
            var isSquare=square;var key=square?"logoSquareUrl":"logoUrl";
            form.Children.Add(StaffButton(square?"Upload square logo":"Upload logo",async()=>
            {
                var picker=new Microsoft.Win32.OpenFileDialog {Filter="Images|*.png;*.jpg;*.jpeg;*.bmp",Title="Choose company logo"};if(picker.ShowDialog(window)!=true)return;
                var session=desktopSession;
                var image=new System.Windows.Media.Imaging.BitmapImage();image.BeginInit();image.CacheOption=System.Windows.Media.Imaging.BitmapCacheOption.OnLoad;image.UriSource=new Uri(picker.FileName);image.DecodePixelWidth=1024;image.EndInit();image.Freeze();
                var width=isSquare?512:Math.Min(1024,image.PixelWidth);var height=isSquare?512:Math.Max(1,(int)((double)width*image.PixelHeight/image.PixelWidth));
                var scale=Math.Min((double)width/image.PixelWidth,(double)height/image.PixelHeight);
                var visual=new DrawingVisual();using(var drawing=visual.RenderOpen())drawing.DrawImage(image,new Rect((width-image.PixelWidth*scale)/2,(height-image.PixelHeight*scale)/2,image.PixelWidth*scale,image.PixelHeight*scale));
                var bitmap=new System.Windows.Media.Imaging.RenderTargetBitmap(width,height,96,96,PixelFormats.Pbgra32);bitmap.Render(visual);
                var encoder=new System.Windows.Media.Imaging.PngBitmapEncoder();encoder.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(bitmap));byte[] bytes;using(var memory=new System.IO.MemoryStream()){encoder.Save(memory);bytes=memory.ToArray();}
                if(!ReferenceEquals(session,desktopSession)||!SameCompany(session,await api.Session())||!ReferenceEquals(session,desktopSession))throw new InvalidOperationException("Company changed.");
                var url=await api.AdminUploadImage("company-logo.png",bytes);
                if(!ReferenceEquals(session,desktopSession))throw new InvalidOperationException("Company changed.");
                await AdminSave("vendors/"+vendor,new Dictionary<string,object>{{key,url}},new HttpMethod("PATCH"),async()=>{await OpenNativeAdmin("/vendors/"+vendor);});
            }));
            form.Children.Add(StaffButton(square?"Remove square logo":"Remove logo",async()=>
            {
                if(MessageBox.Show(window,"Remove this company logo?","Remove logo",MessageBoxButton.YesNo,MessageBoxImage.Question)!=MessageBoxResult.Yes)return;
                await AdminSave("vendors/"+vendor,new Dictionary<string,object>{{key,null}},new HttpMethod("PATCH"),async()=>{await OpenNativeAdmin("/vendors/"+vendor);});
            }));
        }
    }
    private void RenderAdminCatalog(Dictionary<string,object> data,int vendor)
    {
        var rows=WorkHubApi.Rows(data,"items").ToArray();
        var drafts=new List<Func<Dictionary<string,object>>>();
        var filter=AdminField(adminContents,"Search services", "",160);
        var cards=new List<KeyValuePair<FrameworkElement,string>>();
        foreach(var row in rows)
        {
            var card=AdminCard(adminContents,AdminRecordTitle(row));
            cards.Add(new KeyValuePair<FrameworkElement,string>((FrameworkElement)card.Parent,AdminRecordTitle(row)));
            var selected=new CheckBox {Content="Offer this service",IsChecked=true.Equals(WorkHubApi.Get(row,"selected")),Margin=new Thickness(0,4,0,8)};card.Children.Add(selected);
            var price=AdminField(card,"Unit price",AdminValue(WorkHubApi.Get(row,"unitPrice")).Replace("—",""),30);
            var unit=AdminSelect(card,"Unit",new[]{"","per_hour","per_day","per_job","lump_sum"},WorkHubApi.Text(row,"unit"));
            var currency=AdminField(card,"Currency",WorkHubApi.Text(row,"currency").Length==0?"USD":WorkHubApi.Text(row,"currency"),3);
            var notes=AdminField(card,"Notes",WorkHubApi.Text(row,"notes"));
            drafts.Add(()=>selected.IsChecked!=true?null:new Dictionary<string,object>{{"workTypeId",WorkHubApi.Get(row,"id")},{"unitPrice",price.Text.Trim().Length==0?null:price.Text.Trim()},{"unit",Convert.ToString(unit.SelectedValue).Length==0?null:unit.SelectedValue},{"currency",currency.Text.Trim().ToUpperInvariant()},{"notes",notes.Text.Trim().Length==0?null:notes.Text.Trim()}});
        }
        filter.TextChanged+=(s,e)=>{foreach(var card in cards)card.Key.Visibility=card.Value.IndexOf(filter.Text,StringComparison.OrdinalIgnoreCase)>=0?Visibility.Visible:Visibility.Collapsed;};
        adminContents.Children.Add(StaffButton("Save services and rates",async()=>
        {
            foreach(var draft in drafts.Select(x=>x()).Where(x=>x!=null))
            {decimal price;if(draft["unitPrice"]!=null&&(!decimal.TryParse(Convert.ToString(draft["unitPrice"]),NumberStyles.Number,CultureInfo.InvariantCulture,out price)||price<0)){adminStatus.Text="Enter a nonnegative unit price.";return;}}
            await AdminSave("vendors/"+vendor+"/work-types",new{items=drafts.Select(x=>x()).Where(x=>x!=null).ToArray()},HttpMethod.Put,async()=>{await OpenNativeAdmin(adminPath);});
        }));
    }
    private async Task RenderAdminMapping(Dictionary<string,object> data)
    {
        adminContents.Children.Add(StaffButton("Open interactive native map",async()=>{CloseAdmin();await LoadGateMap();}));
        AdminData(adminContents,data,0);
        await RenderAdminGateManagement();
    }
    private async Task RenderAdminTickets(Dictionary<string,object> data,bool flaggedOnly)
    {
        var rows=WorkHubApi.Rows(data,"items").ToArray();
        var flagData=await api.StaffingRead("tickets/flagged");
        var flagged=WorkHubApi.Rows(flagData,"tickets").ToArray();
        adminContents.Children.Add(StaffButton("Create ticket",RenderAdminCreateTicket));
        if(!flaggedOnly)
        {
            var history=AdminSelect(adminContents,"Ticket records",new[]{new KeyValuePair<string,string>("current","Current tickets"),new KeyValuePair<string,string>("history","All history")},adminTicketHistory?"history":"current");
            history.SelectionChanged+=async(s,e)=>{await Task.Yield();var selected=Convert.ToString(history.SelectedValue)=="history";if(selected==adminTicketHistory)return;adminTicketHistory=selected;adminTicketOffset=0;await Run(async()=>{await OpenNativeAdmin("/tickets");});};
            var total=WorkHubApi.Number(data,"total");
            adminContents.Children.Add(new TextBlock {Text="Showing "+(rows.Length==0?0:adminTicketOffset+1)+"–"+(adminTicketOffset+rows.Length)+" of "+total+" tickets",Margin=new Thickness(0,5,0,8)});
            var paging=new WrapPanel();adminContents.Children.Add(paging);
            if(adminTicketOffset>0)paging.Children.Add(StaffButton("Previous tickets",async()=>{adminTicketOffset=Math.Max(0,adminTicketOffset-100);await OpenNativeAdmin("/tickets");}));
            if(adminTicketOffset+rows.Length<total)paging.Children.Add(StaffButton("Next tickets",async()=>{adminTicketOffset+=100;await OpenNativeAdmin("/tickets");}));
        }
        var search=AdminField(adminContents,"Search loaded tickets","",160);
        var list=new StackPanel();adminContents.Children.Add(list);
        Action render=()=>{list.Children.Clear();foreach(var row in (flaggedOnly?flagged:rows).Where(r=>string.Join(" ",r.Values.Select(AdminValue)).IndexOf(search.Text,StringComparison.OrdinalIgnoreCase)>=0)){var card=AdminCard(list,AdminRecordTitle(row));AdminData(card,row,0);var id=WorkHubApi.Get(row,"id")??WorkHubApi.Get(row,"ticketId");card.Children.Add(StaffButton("Open ticket",async()=>{await OpenNativeAdmin("/tickets/"+id);}));}};
        search.TextChanged+=(s,e)=>render();render();
        adminContents.Children.Add(StaffButton("Flagged Tickets ("+flagged.Length+")",async()=>{await OpenNativeAdmin(flaggedOnly?"/tickets":"/flagged-tickets");}));
        AdminExport(adminContents,data,"Tickets");
    }
    private void AdminExport(Panel panel,Dictionary<string,object> data,string title)
    {
        panel.Children.Add(StaffButton("Export loaded records to CSV",()=>
        {
            var dialog=new Microsoft.Win32.SaveFileDialog {FileName=title+".csv",Filter="CSV (*.csv)|*.csv"};
            if(dialog.ShowDialog(window)==true)
            {
                var rows=data.Values.OfType<IEnumerable>().Where(x=>!(x is string)).SelectMany(x=>x.OfType<Dictionary<string,object>>()).ToArray();
                if(rows.Length==0)rows=new[]{data};
                var keys=rows.SelectMany(r=>r.Keys).Distinct().ToArray();
                Func<object,string> quote=value=>"\""+AdminValue(value).Replace("\"","\"\"")+"\"";
                var lines=new[]{string.Join(",",keys.Select(k=>quote(AdminLabel(k))))}.Concat(rows.Select(row=>string.Join(",",keys.Select(k=>quote(WorkHubApi.Get(row,k))))));
                System.IO.File.WriteAllLines(dialog.FileName,lines,new System.Text.UTF8Encoding(true));adminStatus.Text="Exported loaded records.";
            }
            return Task.CompletedTask;
        }));
    }
}
