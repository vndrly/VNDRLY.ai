using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;

internal sealed partial class WorkHubDesk
{
    private int adminAnalyticsDays=30;
    private void RenderAdminCompanyContext(Dictionary<string,object> session)
    {
        deskTitle.Text="Admin";var card=AdminCard(adminContents,"Choose a vendor company");
        adminStatus.Text="The current platform context has no active vendor company. Select an authorized company membership to open its native Admin pages.";
        var memberships=WorkHubApi.Rows(session,"availableMemberships").Where(row=>WorkHubApi.Text(row,"orgType")=="vendor"&&WorkHubApi.Number(row,"orgId")>0).ToArray();
        if(memberships.Length==0)
        {
            card.Children.Add(new TextBlock {Text="No vendor memberships are available in this account context.",TextWrapping=TextWrapping.Wrap});return;
        }
        var choice=AdminSelect(card,"Company",memberships.Select(row=>new KeyValuePair<string,string>(Convert.ToString(WorkHubApi.Get(row,"id")),WorkHubApi.Text(row,"companyName").Length>0?WorkHubApi.Text(row,"companyName"):WorkHubApi.Text(row,"orgName"))),"");
        card.Children.Add(StaffButton("Open selected company",async()=>
        {
            int id;if(!int.TryParse(Convert.ToString(choice.SelectedValue),out id))return;
            if(!ReferenceEquals(session,desktopSession)||!SameCompany(session,await api.Session())||!ReferenceEquals(session,desktopSession))throw new InvalidOperationException("Company changed.");
            await api.SwitchCompany(id);var next=await api.Session();
            if(WorkHubApi.Number(next,"activeMembershipId")!=id||WorkHubApi.Number(next,"vendorId")<=0)throw new InvalidOperationException("The selected company could not be verified.");
            await ShowSession(next,true);await OpenNativeAdmin("/");
        }));
    }
    private void AdminMetric(Panel panel,string label,object value,string path=null)
    {
        var card=AdminCard(panel,label);
        card.Children.Add(new TextBlock {Text=AdminValue(value),FontSize=26,FontWeight=FontWeights.SemiBold,Margin=new Thickness(0,0,0,6)});
        if(path!=null)card.Children.Add(StaffButton("Open "+label,async()=>{await OpenNativeAdmin(path);}));
    }
    private void RenderAdminDashboard(Dictionary<string,object> data)
    {
        AdminMetric(adminContents,"Active tickets",WorkHubApi.Get(data,"activeTickets"),"/tickets");
        AdminMetric(adminContents,"Pending approval",WorkHubApi.Get(data,"pendingApproval"),"/tickets");
        AdminMetric(adminContents,"Approved this month",WorkHubApi.Get(data,"approvedThisMonth"),"/tickets");
        AdminMetric(adminContents,"Total tickets",WorkHubApi.Get(data,"totalTickets"),"/tickets");
        AdminMetric(adminContents,"Site locations",WorkHubApi.Get(data,"totalSiteLocations"),"/mapping");
        var tools=AdminCard(adminContents,"Company administration");
        foreach(var pair in new[]{new[]{"Employees","/field-employees"},new[]{"Services & Rates","/vendor-catalog"},new[]{"Billing & Payroll","/admin/billing-payroll"},new[]{"Reports","/reports"}})
        {var path=pair[1];tools.Children.Add(StaffButton(pair[0],async()=>{await OpenNativeAdmin(path);}));}
    }
    private static decimal AdminDecimal(Dictionary<string,object> data,string key)
    {decimal value;return decimal.TryParse(Convert.ToString(WorkHubApi.Get(data,key),CultureInfo.InvariantCulture),NumberStyles.Any,CultureInfo.InvariantCulture,out value)?value:0;}
    private static string AdminMoney(Dictionary<string,object> data,string key)
    {return AdminDecimal(data,key).ToString("C2",CultureInfo.GetCultureInfo("en-US"));}
    private void RenderAdminAnalytics(Dictionary<string,object> data,int vendor)
    {
        var days=AdminSelect(adminContents,"Period",new[]{new KeyValuePair<string,string>("30","Last 30 days"),new KeyValuePair<string,string>("90","Last 90 days"),new KeyValuePair<string,string>("365","Last year"),new KeyValuePair<string,string>("0","All time")},adminAnalyticsDays.ToString());
        days.SelectionChanged+=async(sender,args)=>
        {
            await Task.Yield();
            int selected;if(!int.TryParse(Convert.ToString(days.SelectedValue),out selected)||selected==adminAnalyticsDays)return;
            adminAnalyticsDays=selected;await Run(async()=>{await OpenNativeAdmin("/analytics/vendor/"+vendor);});
        };
        var queue=AdminObject(data,"queue");var cash=AdminObject(data,"cash");var delivery=AdminObject(data,"delivery");
        AdminMetric(adminContents,"Awaiting review",WorkHubApi.Get(AdminObject(queue,"review"),"count"),"/tickets");
        AdminMetric(adminContents,"Overdue receivables",AdminMoney(cash,"overdue"),"/admin/billing-payroll");
        AdminMetric(adminContents,"Work closed",WorkHubApi.Get(delivery,"closedTickets"));
        AdminMetric(adminContents,"Paid invoices",AdminMoney(cash,"paidInPeriod"),"/admin/billing-payroll");
        var attention=AdminCard(adminContents,"Needs attention now");
        var pending=WorkHubApi.Rows(data,"attention").ToArray();
        if(pending.Length==0)attention.Children.Add(new TextBlock {Text="No review backlog, corrections, or overdue invoices recorded.",TextWrapping=TextWrapping.Wrap});
        foreach(var row in pending)
        {
            var card=AdminCard(attention,WorkHubApi.Text(row,"label"));
            card.Children.Add(new TextBlock {Text=WorkHubApi.Text(row,"customer")+" · "+AdminValue(WorkHubApi.Get(row,"ageDays"))+" days · "+AdminMoney(row,"amount"),TextWrapping=TextWrapping.Wrap});
            var path=WorkHubApi.Text(row,"kind")=="invoice"?"/admin/billing-payroll":"/tickets/"+WorkHubApi.Get(row,"id");
            card.Children.Add(StaffButton("Open record",async()=>{await OpenNativeAdmin(path);}));
        }
        var states=AdminCard(adminContents,"Where work stands");
        foreach(var pair in new[]{new[]{"Offers awaiting acceptance","awaitingAcceptance"},new[]{"Accepted / not started","ready"},new[]{"Working","working"}})
            states.Children.Add(new TextBlock {Text=pair[0]+": "+AdminValue(WorkHubApi.Get(queue,pair[1])),Margin=new Thickness(0,3,0,5)});
        foreach(var pair in new[]{new[]{"Awaiting review","review"},new[]{"Returned for correction","corrections"},new[]{"Approved / awaiting payment","approved"}})
            states.Children.Add(new TextBlock {Text=pair[0]+": "+AdminValue(WorkHubApi.Get(AdminObject(queue,pair[1]),"count")),Margin=new Thickness(0,3,0,5)});
        var invoices=AdminCard(adminContents,"Invoice collection");
        invoices.Children.Add(new TextBlock {Text="Open balance: "+AdminMoney(cash,"open"),FontWeight=FontWeights.SemiBold});
        foreach(var bucket in WorkHubApi.Rows(cash,"buckets"))AdminChartBar(invoices,WorkHubApi.Text(bucket,"label"),AdminDecimal(bucket,"amount"),Math.Max(1,AdminDecimal(cash,"open")),AdminMoney(bucket,"amount"));
        var trend=AdminCard(adminContents,"Work arriving & closing");
        var trends=WorkHubApi.Rows(data,"trend").ToArray();var max=trends.SelectMany(row=>new[]{AdminDecimal(row,"tickets"),AdminDecimal(row,"closed")}).DefaultIfEmpty(1).Max();
        foreach(var row in trends)
        {
            AdminChartBar(trend,WorkHubApi.Text(row,"month")+" · Created",AdminDecimal(row,"tickets"),Math.Max(1,max),AdminValue(WorkHubApi.Get(row,"tickets")));
            AdminChartBar(trend,WorkHubApi.Text(row,"month")+" · Closed",AdminDecimal(row,"closed"),Math.Max(1,max),AdminValue(WorkHubApi.Get(row,"closed")));
        }
        if(trends.Length==0)trend.Children.Add(new TextBlock {Text="No recorded activity in this period."});
        var mix=AdminCard(adminContents,"Customers, sites & services");
        var group=AdminSelect(mix,"Group work by",new[]{"customers","sites","services"},"customers");
        var table=new StackPanel();mix.Children.Add(table);
        Action render=()=>
        {
            table.Children.Clear();
            foreach(var row in WorkHubApi.Rows(data,Convert.ToString(group.SelectedValue)))
            {
                var entry=AdminCard(table,WorkHubApi.Text(row,"name"));
                entry.Children.Add(new TextBlock {Text=AdminValue(WorkHubApi.Get(row,"tickets"))+" tickets · "+AdminMoney(row,"charges")+" in ticket charges",TextWrapping=TextWrapping.Wrap});
            }
        };
        group.SelectionChanged+=async(s,e)=>{await Task.Yield();render();};render();
        var evidence=AdminCard(adminContents,"Delivery evidence");
        foreach(var pair in new[]{new[]{"Recorded hours","recordedHours"},new[]{"Completed sessions","completedSessions"},new[]{"Active people","activePeople"},new[]{"GPS observed","gpsObserved"},new[]{"Reviewed tickets","reviewedTickets"},new[]{"Returned tickets","returnedTickets"}})
            evidence.Children.Add(new TextBlock {Text=pair[0]+": "+AdminValue(WorkHubApi.Get(delivery,pair[1])),Margin=new Thickness(0,3,0,5)});
        AdminExport(adminContents,data,"Analytics");
    }
    private void AdminChartBar(Panel panel,string label,decimal value,decimal maximum,string display)
    {
        panel.Children.Add(new TextBlock {Text=label+" · "+display,TextWrapping=TextWrapping.Wrap,Margin=new Thickness(0,8,0,3)});
        panel.Children.Add(new ProgressBar {Minimum=0,Maximum=(double)maximum,Value=(double)Math.Max(0,value),Height=10,Margin=new Thickness(0,0,0,5)});
    }
}
