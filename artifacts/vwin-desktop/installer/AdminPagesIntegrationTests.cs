// Exercises the actual native Admin controls with an in-memory HTTP handler.
// No network socket, production session, invitation, or database is used.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Threading;
internal sealed class SyntheticAdmin : HttpMessageHandler
{
    internal readonly List<string> Writes=new List<string>();
    internal readonly List<string> Reads=new List<string>();
    internal string LastBody;
    internal readonly List<string> ReadUrls=new List<string>();
    internal Action BeforeSessionReply;
    internal bool FailNextFinance;
    internal object Profile=new{name="Fixture Company",contactName="Fixture Contact",contactEmail="fixture@example.test"};
    internal Dictionary<string,object> Session=new Dictionary<string,object>{{"userId",2000000001},{"activeMembershipId",2000000002},{"vendorId",2000000003},{"partnerId",0},{"role","vendor"},{"vendorRole","office"}};
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken cancel)
    {
        var path=request.RequestUri.AbsolutePath;object value=new{};
        if(request.Method!=HttpMethod.Get){Writes.Add(request.Method+" "+path);LastBody=await request.Content.ReadAsStringAsync();value=new{id="fixture-saved"};
            if(request.Method==HttpMethod.Delete&&path.EndsWith("/flag"))return new HttpResponseMessage(HttpStatusCode.NoContent);
            if(FailNextFinance&&path.Contains("/finance/")){FailNextFinance=false;return new HttpResponseMessage(HttpStatusCode.ServiceUnavailable){Content=new StringContent("{}")};}
        }
        else
        {
            Reads.Add(path);ReadUrls.Add(request.RequestUri.PathAndQuery);
            if(path=="/api/auth/me"){value=Session;if(BeforeSessionReply!=null){var callback=BeforeSessionReply;BeforeSessionReply=null;callback();}}
            else if(path=="/api/dashboard/summary")value=new{openTickets=3};
            else if(path.EndsWith("/work-types"))value=new{items=new[]{new{id=1,name="Fixture Service",selected=true,unitPrice="25.00",unit="per_hour",currency="USD",notes=""}}};
            else if(path=="/api/implementation-a/subscriptions")value=new{canManage=true,employees=new[]{new{key="person:1",name="Fixture Worker"}},subscriptions=new object[0]};
            else if(path=="/api/work-hub/crews"||path=="/api/work-hub/people")value=new object[0];
            else if(path=="/api/gate-change-over/station-management/sites")value=new{sites=new[]{new{id=1,name="Fixture site"}}};
            else if(path=="/api/gate-change-over/station-management/stations")value=new{stations=new object[0]};
            else if(path=="/api/site-locations/1")value=new{workAssignments=new[]{new{vendorId=2000000003,workTypeId=7,workTypeName="Assigned fixture service"}}};
            else if(path=="/api/work-hub/finance")value=new{permissions=new{billing=true,payrollView=true,payrollPrepare=true,administer=true},members=new[]{new{userId=11,displayName="First fixture member",role="vendor"},new{userId=12,displayName="Second fixture member",role="vendor"}},invoices=new object[0],payroll=new object[0],grants=new[]{new{id="grant-11",data=new{userId=11,roles=new[]{"billing_manager"}}},new{id="grant-12",data=new{userId=12,roles=new[]{"payroll_viewer"}}}},canonicalInvoices=new object[0],providers=new{message="Synthetic providers"},fee=new{basisPoints=50,capCents=(int?)null}};
            else if(path=="/api/work-hub/transfers")value=new{batches=new object[0],items=new object[0]};
            else if(path=="/api/tickets/flagged")value=new{tickets=new[]{new{ticketId=1,trackingNumber="0001",reason="Fixture flag"}}};
            else if(path=="/api/tickets/1")value=new{id=1,status="initiated",description="Fixture ticket",notes=""};
            else if(path=="/api/tickets")value=new{items=new[]{new{id=1,status="initiated",description="Fixture ticket"}},total=1};
            else if(path=="/api/site-locations")value=new{items=new[]{new{id=1,name="Fixture Site"}},total=1};
            else if(path=="/api/vendor-contacts")value=new{items=new object[0]};
            else if(path=="/api/analytics/vendor/2000000003")value=new{asOf="2026-12-06",queue=new{review=new{count=2,amount="25"}}};
            else if(path.EndsWith("/quickbooks-export-preview")&&!request.RequestUri.Query.Contains("format=iif")&&!request.RequestUri.Query.Contains("format=zip"))return new HttpResponseMessage(HttpStatusCode.BadRequest){Content=new StringContent("{\"code\":\"report.invalid_format\"}")};
            else if(path.StartsWith("/api/reports/"))value=new{rows=new object[0],totals=new{current="0"}};
            else if(path=="/api/vendors/2000000003")value=Profile;
            else value=new{items=new object[0]};
        }
        return new HttpResponseMessage(HttpStatusCode.OK){Content=new StringContent(new JavaScriptSerializer().Serialize(value),Encoding.UTF8,"application/json")};
    }
}
internal static class AdminPagesIntegrationTests
{
    private static readonly BindingFlags F=BindingFlags.Instance|BindingFlags.NonPublic;
    private static Type type;private static object desk;private static Window window;private static int checks;
    private static object Get(string name){return type.GetField(name,F).GetValue(desk);}
    private static void Set(string name,object value){type.GetField(name,F).SetValue(desk,value);}
    private static object Invoke(string name,params object[] args){return type.GetMethod(name,F).Invoke(desk,args);}
    private static void Pump(){var frame=new DispatcherFrame();Dispatcher.CurrentDispatcher.BeginInvoke(DispatcherPriority.Background,new Action(()=>frame.Continue=false));Dispatcher.PushFrame(frame);}
    private static void Call(string name,params object[] args){var task=Invoke(name,args) as Task;if(task!=null){while(!task.IsCompleted)Pump();task.GetAwaiter().GetResult();}window.UpdateLayout();}
    private static void Check(bool condition,string label){if(!condition)throw new Exception(label);Console.WriteLine("PASS "+label);checks++;}
    private static IEnumerable<DependencyObject> Descendants(DependencyObject item)
    {
        yield return item;
        var count=System.Windows.Media.VisualTreeHelper.GetChildrenCount(item);
        for(var i=0;i<count;i++)foreach(var child in Descendants(System.Windows.Media.VisualTreeHelper.GetChild(item,i)))yield return child;
    }
    private static void Click(string label)
    {
        var button=Descendants((DependencyObject)Get("adminSurface")).OfType<Button>().First(b=>Convert.ToString(b.Content)==label);
        button.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));for(var i=0;i<30;i++)Pump();window.UpdateLayout();
    }
    [STAThread] public static int Main(string[] args)
    {
        var app=new Application{ShutdownMode=ShutdownMode.OnExplicitShutdown};SynchronizationContext.SetSynchronizationContext(new DispatcherSynchronizationContext(Dispatcher.CurrentDispatcher));
        var assembly=Assembly.LoadFrom(args[0]);var widget=assembly.GetType("GlassWidget");
        var root=Activator.CreateInstance(widget,F,null,new object[]{false},null);var side=Activator.CreateInstance(widget,F,null,new object[]{true},null);
        window=(Window)widget.GetField("window",F).GetValue(root);var assistant=(Window)widget.GetField("window",F).GetValue(side);
        type=assembly.GetType("WorkHubDesk");desk=Activator.CreateInstance(type,new object[]{window,assistant,(Action)Delegate.CreateDelegate(typeof(Action),root,widget.GetMethod("ShowAssistant",F)),(Action)Delegate.CreateDelegate(typeof(Action),root,widget.GetMethod("HideAssistant",F)),root});
        window.Loaded-=(RoutedEventHandler)Delegate.CreateDelegate(typeof(RoutedEventHandler),desk,type.GetMethod("RestoreLastSignIn",F));
        var api=Get("api");var transport=new SyntheticAdmin();var client=new HttpClient(transport){BaseAddress=new Uri("https://synthetic.invalid")};
        ((HttpClient)api.GetType().GetField("client",F).GetValue(api)).Dispose();api.GetType().GetField("client",F).SetValue(api,client);api.GetType().GetField("token",F).SetValue(api,"synthetic-only");
        Set("desktopSession",transport.Session);((FrameworkElement)Get("authScroll")).Visibility=Visibility.Collapsed;
        window.Show();((FrameworkElement)Get("calendarPanel")).Visibility=Visibility.Visible;
        foreach(var path in new[]{"/","/vendors/2000000003","/vendor-catalog","/field-employees","/mapping","/tickets","/tickets/1","/admin/billing-payroll","/analytics/vendor/2000000003","/admin/import-export","/reports"})
        {
            Call("OpenNativeAdmin",path);
            Check(((FrameworkElement)Get("adminSurface")).Visibility==Visibility.Visible,"Native surface opened "+path);
            Check(Get("webSurface")==null,"No WebView created for "+path);
            Check(!((TextBlock)Get("adminStatus")).Text.Contains("could not load"),"Synthetic API loaded "+path);
            if(args.Length>1)
            {
                var view=(FrameworkElement)Get("adminSurface");view.UpdateLayout();
                var bitmap=new System.Windows.Media.Imaging.RenderTargetBitmap(Math.Max(1,(int)view.ActualWidth),Math.Max(1,(int)view.ActualHeight),96,96,System.Windows.Media.PixelFormats.Pbgra32);bitmap.Render(view);
                var encoder=new System.Windows.Media.Imaging.PngBitmapEncoder();encoder.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(bitmap));
                System.IO.Directory.CreateDirectory(args[1]);
                using(var file=System.IO.File.Create(System.IO.Path.Combine(args[1],(path=="/"?"dashboard":path.Trim('/').Replace('/','-'))+".png")))encoder.Save(file);
            }
        }
        Check(transport.Writes.Count==0,"Opening all Admin pages never saves");
        Check(!(bool)Invoke("NativeAdminPath","/admin/unknown")&&!(bool)Invoke("NativeAdminPath","/admin/settings"),"Unknown Admin paths retain their original workspace fallback");
        Check(!(bool)Invoke("NativeAdminPath","/vendors/other")&&!(bool)Invoke("NativeAdminPath","/tickets/flagged"),"Unsupported nested routes are not replaced by another native page");
        var alias=type.GetMethod("NativeWorkspaceAlias",BindingFlags.Static|BindingFlags.NonPublic);
        foreach(var legacy in new[]{"/groups","/admin/subscriptions","/work-hub/subscriptions"})Check((string)alias.Invoke(null,new object[]{legacy})=="/field-employees","Legacy employee section alias "+legacy);
        Check((string)alias.Invoke(null,new object[]{"/flagged"})=="/flagged-tickets","Legacy flagged route opens native tracking flags");
        foreach(var legacy in new[]{"/gate-log","/visitors"})Check((string)alias.Invoke(null,new object[]{legacy})=="/gate/history","Legacy Gate history alias "+legacy);
        var profileReads=transport.Reads.Count(path=>path=="/api/vendors/2000000003");Call("OpenNativeAdmin","/admin/unknown");
        Check(transport.Reads.Count(path=>path=="/api/vendors/2000000003")==profileReads,"Unknown native route never reads or renders Vendor Profile");
        Call("ShowAdminMenu",Get("workHubPages"));
        var menu=((Button)Get("workHubPages")).ContextMenu;
        Check(menu.Items.OfType<MenuItem>().Select(x=>Convert.ToString(x.Header)).SequenceEqual(new[]{"Work Hub","Gate Ops","Vendor Dashboard","Vendor Profile","Services & Rates","Employees","Mapping","Ticket Tracking","Billing & Payroll","Analytics","Import & Export","Reports","Sign Out"}),"Admin dropdown matches retained web order");menu.IsOpen=false;
        Call("OpenNativeAdmin","/vendor-catalog");
        Click("Save services and rates");
        Check(transport.Writes.Last()=="PUT /api/vendors/2000000003/work-types"&&transport.LastBody.Contains("per_hour")&&transport.LastBody.Contains("25.00"),"Native service save preserves selected service and valid unit");
        Call("OpenNativeAdmin","/field-employees");Click("Add subscription");
        Check(Descendants((DependencyObject)Get("adminSurface")).OfType<TextBox>().Any(x=>System.Windows.Automation.AutomationProperties.GetName(x)=="Amount (cents)"),"Subscription form renders native labeled fields");
        Check(transport.Writes.Count==1,"Subscription draft has no write");
        Call("OpenNativeAdmin","/tickets");
        Check(Descendants((DependencyObject)Get("adminSurface")).OfType<Button>().Any(x=>Convert.ToString(x.Content)=="Flagged Tickets (1)"),"Flagged count uses canonical flag endpoint");
        Call("OpenNativeAdmin","/tickets/1");Click("Clear flag");
        Check(transport.Writes.Last()=="DELETE /api/tickets/1/flag"&&((TextBlock)Get("adminStatus")).Text=="Saved and refreshed.","204 clear-flag success refreshes without a parse failure");
        var writes=transport.Writes.Count;
        transport.BeforeSessionReply=()=>Set("desktopSession",new Dictionary<string,object>(transport.Session));
        try{Call("AdminSave","vendors/2000000003",new{contactName="Should not save"},new HttpMethod("PATCH"),(Func<Task>)(()=>Task.CompletedTask));throw new Exception("Stale local session was accepted");}catch(InvalidOperationException){}
        Check(transport.Writes.Count==writes,"Company switch during preflight prevents captured payload write");Set("desktopSession",transport.Session);
        Call("OpenNativeAdmin","/admin/billing-payroll");
        var financeMember=Descendants((DependencyObject)Get("adminSurface")).OfType<ComboBox>().First(c=>System.Windows.Automation.AutomationProperties.GetName(c)=="Company member");
        financeMember.SelectedValue="11";Pump();
        Check(Descendants((DependencyObject)Get("adminSurface")).OfType<CheckBox>().Any(c=>string.Equals(Convert.ToString(c.Content),"billing manager",StringComparison.OrdinalIgnoreCase)&&c.IsChecked==true),"Selecting first finance member loads their existing roles");
        financeMember.SelectedValue="12";Pump();
        Check(Descendants((DependencyObject)Get("adminSurface")).OfType<CheckBox>().Any(c=>string.Equals(Convert.ToString(c.Content),"payroll viewer",StringComparison.OrdinalIgnoreCase)&&c.IsChecked==true)&&Descendants((DependencyObject)Get("adminSurface")).OfType<CheckBox>().Any(c=>string.Equals(Convert.ToString(c.Content),"billing manager",StringComparison.OrdinalIgnoreCase)&&c.IsChecked==false),"Changing finance member replaces role choices with selected member grants");
        var payment=new Dictionary<string,object>{{"id","00000000-0000-4000-8000-000000000001"},{"amountCents",1000},{"method","bank"},{"reference","Original"}};
        transport.FailNextFinance=true;
        try{Call("AdminFinanceAction",2000000003,"payment",payment);throw new Exception("Synthetic finance failure was accepted");}catch(Exception error){if(error.Message=="Synthetic finance failure was accepted")throw;}
        var frozen=transport.LastBody;var attempts=transport.Writes.Count;payment["amountCents"]=2000;payment["reference"]="Changed";
        try{Call("AdminFinanceAction",2000000003,"payment",payment);throw new Exception("Changed finance command was accepted");}catch(InvalidOperationException){}
        Check(transport.Writes.Count==attempts,"Uncertain finance operation blocks changed command");
        Click("Retry retained finance action");Check(transport.LastBody==frozen,"Finance retry retains original payload and operation ID");
        Check(((StackPanel)Get("adminFinanceBody")).IsEnabled,"Finance forms unlock after retained retry succeeds");
        var refund=new Dictionary<string,object>{{"id","00000000-0000-4000-8000-000000000001"},{"paymentId","00000000-0000-4000-8000-000000000002"},{"amountCents",500}};
        transport.FailNextFinance=true;
        try{Call("AdminFinanceAction",2000000003,"refund",refund);throw new Exception("Synthetic refund failure was accepted");}catch(Exception error){if(error.Message=="Synthetic refund failure was accepted")throw;}
        frozen=transport.LastBody;attempts=transport.Writes.Count;refund["amountCents"]=1000;
        Call("OpenNativeAdmin","/admin/billing-payroll");
        Check(!((StackPanel)Get("adminFinanceBody")).IsEnabled,"Unresolved refund remains locked after finance refresh");
        try{Call("AdminFinanceAction",2000000003,"refund",refund);throw new Exception("Changed refund command was accepted");}catch(InvalidOperationException){}
        Check(transport.Writes.Count==attempts,"Uncertain refund blocks changed payload without another write");
        Click("Retry retained finance action");Check(transport.LastBody==frozen&&transport.Writes.Last()=="POST /api/work-hub/finance/refund","Refund retry keeps exact payload and operation ID");
        Check(((StackPanel)Get("adminFinanceBody")).IsEnabled,"Refund fields unlock only after retained result resolves");
        Call("OpenNativeAdmin","/reports");
        var report=Descendants((DependencyObject)Get("adminSurface")).OfType<ComboBox>().First(c=>System.Windows.Automation.AutomationProperties.GetName(c)=="Report");
        report.SelectedValue="quickbooks-export-preview";Pump();
        var previewFormat=Descendants((DependencyObject)Get("adminSurface")).OfType<ComboBox>().First(c=>System.Windows.Automation.AutomationProperties.GetName(c)=="QuickBooks preview format");
        Click("Load report");
        Check(transport.ReadUrls.Last().Contains("/quickbooks-export-preview?")&&transport.ReadUrls.Last().Contains("format=iif")&&!((TextBlock)Get("adminStatus")).Text.Contains("not verified"),"QuickBooks preview requests supported IIF format and receives JSON");
        previewFormat.SelectedValue="zip";Click("Load report");
        Check(transport.ReadUrls.Last().Contains("format=zip"),"QuickBooks preview supports ZIP selection");
        Check(Descendants((DependencyObject)Get("adminSurface")).OfType<Button>().Where(b=>new[]{"Download CSV","Download PDF"}.Contains(Convert.ToString(b.Content))).All(b=>b.Visibility==Visibility.Collapsed),"QuickBooks preview hides generic binary downloads");
        report.SelectedValue="quickbooks-export-summary";Pump();Click("Load report");
        Check(transport.ReadUrls.Last().Contains("quickbooks-export-summary")&&Descendants((DependencyObject)Get("adminSurface")).OfType<Button>().Where(b=>new[]{"Download CSV","Download PDF"}.Contains(Convert.ToString(b.Content))).All(b=>b.Visibility==Visibility.Collapsed),"QuickBooks summary remains JSON-only without generic downloads");
        report.SelectedValue="aging";Pump();
        Check(Descendants((DependencyObject)Get("adminSurface")).OfType<Button>().Where(b=>new[]{"Download CSV","Download PDF"}.Contains(Convert.ToString(b.Content))).All(b=>b.Visibility==Visibility.Visible),"Normal reports retain CSV and PDF downloads");
        Click("Load account mappings");Check(transport.ReadUrls.Last()=="/api/reports/vendor/2000000003/qb-account-mapping","Vendor office mapping reads self-service endpoint");
        foreach(var field in Descendants((DependencyObject)Get("adminSurface")).OfType<TextBox>()){var name=System.Windows.Automation.AutomationProperties.GetName(field);if(name=="Line type")field.Text="labor";if(name=="Account name")field.Text="Fixture Income";}
        Click("Save account mapping");
        Check(transport.Writes.Last()=="PUT /api/reports/vendor/2000000003/qb-account-mapping"&&transport.LastBody.Contains("Fixture Income")&&!transport.LastBody.Contains("vendorId"),"Vendor office mapping writes scoped body without admin endpoint");
        Check(!Descendants((DependencyObject)Get("adminSurface")).OfType<Button>().Any(b=>new[]{"Export mappings CSV","Preview mapping CSV","Apply mapping to this vendor","Load mapping bulk history"}.Contains(Convert.ToString(b.Content))),"Vendor office does not expose platform-only mapping tools");
        var countBeforePickers=transport.Writes.Count;
        Call("OpenNativeAdmin","/tickets");Call("RenderAdminCreateTicket");
        var ticketSite=Descendants((DependencyObject)Get("adminSurface")).OfType<ComboBox>().First(c=>System.Windows.Automation.AutomationProperties.GetName(c)=="Site");
        ticketSite.SelectedValue="1";for(var i=0;i<10;i++)Pump();
        Check(transport.ReadUrls.Any(u=>u=="/api/site-locations/1")&&Descendants((DependencyObject)Get("adminSurface")).OfType<ComboBox>().Any(c=>System.Windows.Automation.AutomationProperties.GetName(c)=="Assigned service"&&c.Items.Count==1),"Create ticket site picker loads that site's assigned services");
        Call("OpenNativeAdmin","/mapping");for(var i=0;i<10;i++)Pump();
        Check(transport.ReadUrls.Any(u=>u=="/api/gate-change-over/station-management/stations?siteId=1")&&Descendants((DependencyObject)Get("adminSurface")).OfType<Button>().Any(b=>Convert.ToString(b.Content)=="Create gate"),"Gate administration site picker loads native gate management controls");
        Check(transport.Writes.Count==countBeforePickers,"Selecting native site pickers does not save");
        var countBeforeContext=transport.Writes.Count;
        Set("desktopSession",new Dictionary<string,object>{{"userId",2000000001},{"vendorId",0},{"partnerId",0},{"role","admin"},{"availableMemberships",new object[]{new Dictionary<string,object>{{"id",9},{"orgType","vendor"},{"orgId",2000000003},{"orgName","Fixture company"},{"role","admin"}}}}});
        Call("OpenNativeAdmin","/");
        Check(Descendants((DependencyObject)Get("adminSurface")).OfType<ComboBox>().Any(c=>System.Windows.Automation.AutomationProperties.GetName(c)=="Company"&&c.Items.Count==1),"Vendorless admin receives membership-based company chooser");
        Check(transport.Writes.Count==countBeforeContext,"Rendering company chooser never switches or saves");Set("desktopSession",transport.Session);
        Call("OpenTrestleBoard");Check(((FrameworkElement)Get("adminSurface")).Visibility==Visibility.Collapsed,"Closing Admin clears native overlay");
        widget.GetField("closingWorkspace",F).SetValue(root,true);assistant.Close();window.Close();client.Dispose();app.Shutdown();
        Console.WriteLine("Native Admin: "+checks+" checks passed with synthetic HTTP only.");return 0;
    }
}
