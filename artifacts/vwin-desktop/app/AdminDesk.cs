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


    private string adminPath;
    private int adminGeneration;


    private bool AdminIsOpen { get { return adminSurface != null && adminSurface.Visibility == Visibility.Visible; } }
    private static string NativeWorkspaceAlias(string path)
    {
        switch(path)
        {
            case "/groups":case "/admin/subscriptions":case "/work-hub/subscriptions":return "/field-employees";
            case "/flagged":return "/flagged-tickets";
            case "/gate-log":case "/visitors":return "/gate/history";
            case "/work-hub/managed-crews":case "/work-hub/tasks-forms":return "/admin/tasks-crews";
            case "/work-hub/search":case "/work-hub/askv":case "/work-hub/calendar":return "/work-hub";
            default:return path;
        }
    }
    private bool NativeAdminPath(string path)
    {
        var vendor=WorkHubApi.Number(desktopSession,"vendorId");
        return path == "/" || path == "/field-employees" || path == "/vendor-catalog" || path == "/mapping" || System.Text.RegularExpressions.Regex.IsMatch(path,"^/mapping/(sites/[1-9][0-9]*(/cameras)?|crew/[1-9][0-9]*)$") ||
            path == "/tickets" || System.Text.RegularExpressions.Regex.IsMatch(path,"^/tickets/[1-9][0-9]*$") || path == "/invoices" || System.Text.RegularExpressions.Regex.IsMatch(path,"^/invoices/[1-9][0-9]*$") || path == "/flagged-tickets" || path == "/reports" || path == "/vendors/"+vendor ||
            path == "/analytics/vendor/"+vendor || path == "/admin/billing-payroll" || path == "/admin/tasks-crews" || path == "/admin/import-export";
    }
    private string NormalizeNativeAdminRoute(string route)
    {
        Uri uri;
        if(string.IsNullOrEmpty(route)||!route.StartsWith("/",StringComparison.Ordinal)||route.StartsWith("//",StringComparison.Ordinal)||route.Contains("\\")||!Uri.TryCreate(WebOrigin,route,out uri)||!IsVndrlyWebUri(uri))return null;
        var path=NativeWorkspaceAlias(uri.AbsolutePath);
        return NativeAdminPath(path)?path+uri.Query+uri.Fragment:null;
    }
    private bool NativeAdminNavigationPath(string path)
    {
        return NativeAdminPath(path)||System.Text.RegularExpressions.Regex.IsMatch(path,"^/visits/[1-9][0-9]*$")||path=="/safety-report"||path=="/work-hub"||path.StartsWith("/work-hub/",StringComparison.Ordinal)||path=="/gate"||path.StartsWith("/gate/",StringComparison.Ordinal)||path=="/fleet"||path.StartsWith("/fleet/",StringComparison.Ordinal);
    }
    private void CloseAdmin()
    {
        ++adminGeneration;
        if (adminSurface != null) adminSurface.Visibility = Visibility.Collapsed;
        HideTicketVisitMap();
        RestoreWorkspaceAfterAdmin();
    }
    private void ShowAdminMenu(Button anchor)
    {
        var menu = CreateWorkspacePagesMenu(anchor);
        var vendor = WorkHubApi.Number(desktopSession,"vendorId");
        AddWorkspacePage(menu,"Work Hub","/work-hub","Work Hub");
        AddWorkspacePage(menu,"SiteCom","/site-security","Gate");
        AddWorkspacePage(menu,"Vendor Dashboard","/","Admin");
        AddWorkspacePage(menu,"Vendor Profile","/vendors/"+vendor,"Admin");
        AddWorkspacePage(menu,"Services & Rates","/vendor-catalog","Admin");
        AddWorkspacePage(menu,"Employees","/field-employees","Admin");
        AddWorkspacePage(menu,"Mapping","/mapping","Admin");
        AddWorkspacePage(menu,"Ticket Tracking","/tickets","Admin");
        AddWorkspacePage(menu,"Tasks & Crews","/admin/tasks-crews","Admin");
        AddWorkspacePage(menu,"Billing & Payroll","/admin/billing-payroll","Admin");
        AddWorkspacePage(menu,"Analytics","/analytics/vendor/"+vendor,"Admin");
        AddWorkspacePage(menu,"Import & Export","/admin/import-export","Admin");
        AddWorkspacePage(menu,"Reports","/reports","Admin");
        var logout = new MenuItem { Header="Sign Out", Style=menu.ItemContainerStyle };
        logout.Click += async (sender,args)=>await Run(SignOut);
        menu.Items.Add(logout);
        anchor.ContextMenu=menu; menu.IsOpen=true;
    }
}
