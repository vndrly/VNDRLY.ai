using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;

internal sealed partial class WorkHubDesk
{
    private async Task RenderAdminEmployees(Dictionary<string,object> data,int vendor,int generation,Dictionary<string,object> session)
    {
        var roster=AdminCard(adminContents,"Company roster");
        roster.Children.Add(StaffButton("Add or manage employees",async()=>{CloseAdmin();await OpenStaffing();}));
        AdminData(roster,data,0);
        var subscriptions=await api.StaffingRead("implementation-a/subscriptions");
        var groups=await api.CommunicationsRead("crews");
        var directory=await api.CommunicationsRead("people");
        if(generation!=adminGeneration||!ReferenceEquals(session,desktopSession))return;
        RenderAdminSubscriptions(subscriptions);
        RenderAdminGroups(groups,directory,vendor);
    }
    private void RenderAdminSubscriptions(Dictionary<string,object> data)
    {
        var card=AdminCard(adminContents,"Subscriptions");
        foreach(var row in WorkHubApi.Rows(data,"subscriptions"))
        {
            var entry=AdminCard(card,AdminRecordTitle(row));
            entry.Children.Add(new TextBlock {Text=WorkHubApi.Text(row,"employeeName")+" · "+WorkHubApi.Text(row,"status")+" · "+AdminValue(WorkHubApi.Get(row,"amountCents"))+" cents / "+WorkHubApi.Text(row,"billingInterval"),TextWrapping=TextWrapping.Wrap});
            if(true.Equals(WorkHubApi.Get(data,"canManage")))entry.Children.Add(StaffButton("Edit subscription",()=>{RenderSubscriptionForm(card,data,row);return Task.CompletedTask;}));
        }
        if(true.Equals(WorkHubApi.Get(data,"canManage")))card.Children.Add(StaffButton("Add subscription",()=>{RenderSubscriptionForm(card,data,null);return Task.CompletedTask;}));
    }
    private void RenderSubscriptionForm(Panel parent,Dictionary<string,object> source,Dictionary<string,object> row)
    {
        var form=AdminCard(parent,row==null?"Add subscription":"Edit subscription");
        var name=AdminField(form,"Name",WorkHubApi.Text(row,"name"),160);
        var employee=AdminSelect(form,"Assigned employee",WorkHubApi.Rows(source,"employees").Select(person=>new KeyValuePair<string,string>(WorkHubApi.Text(person,"key"),WorkHubApi.Text(person,"name"))),WorkHubApi.Text(row,"employeeKey"));
        var amount=AdminField(form,"Amount (cents)",row==null?"0":AdminValue(WorkHubApi.Get(row,"amountCents")),12);
        var currency=AdminField(form,"Currency",row==null?"USD":WorkHubApi.Text(row,"currency"),3);
        var interval=AdminSelect(form,"Billing interval",new[]{"week","month","quarter","year","one_time"},row==null?"month":WorkHubApi.Text(row,"billingInterval"));
        var category=AdminField(form,"Category",WorkHubApi.Text(row,"category"),80);
        var purpose=AdminField(form,"Purpose",WorkHubApi.Text(row,"purpose"),2000);
        var renewal=AdminField(form,"Renewal date (YYYY-MM-DD)",WorkHubApi.Text(row,"renewalDate"),10);
        var status=AdminSelect(form,"Status",new[]{"active","paused","cancelled"},row==null?"active":WorkHubApi.Text(row,"status"));
        var operationId=Guid.NewGuid().ToString();
        form.Children.Add(StaffButton("Save subscription",async()=>
        {
            int cents;DateTime date;
            if(name.Text.Trim().Length==0||employee.SelectedValue==null||!int.TryParse(amount.Text,out cents)||cents<0||cents>1000000000||currency.Text.Trim().Length!=3||
                (renewal.Text.Length>0&&!DateTime.TryParseExact(renewal.Text,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out date)))
            {adminStatus.Text="Enter a name, employee, valid amount, currency, and renewal date.";return;}
            var payload=new Dictionary<string,object>{{"name",name.Text.Trim()},{"employeeKey",employee.SelectedValue},{"amountCents",cents},{"currency",currency.Text.Trim().ToUpperInvariant()},{"billingInterval",interval.SelectedValue},{"category",category.Text.Trim()},{"purpose",purpose.Text.Trim()},{"renewalDate",renewal.Text.Trim().Length==0?null:renewal.Text.Trim()},{"status",status.SelectedValue}};
            payload.Add(row==null?"operationId":"expectedVersion",row==null?(object)operationId:WorkHubApi.Get(row,"version"));
            await AdminSave("implementation-a/subscriptions"+(row==null?"":"/"+WorkHubApi.Text(row,"id")),payload,row==null?HttpMethod.Post:HttpMethod.Put,async()=>{await OpenNativeAdmin("/field-employees");});
        }));
        form.Children.Add(StaffButton("Cancel",()=>{parent.Children.Remove((UIElement)form.Parent);return Task.CompletedTask;}));
    }
    private void RenderAdminGroups(Dictionary<string,object> groups,Dictionary<string,object> directory,int vendor)
    {
        var section=AdminCard(adminContents,"Manage Groups");
        var newName=AdminField(section,"New group name","",160);
        var operationId=Guid.NewGuid().ToString();
        section.Children.Add(StaffButton("Create group",async()=>
        {
            if(newName.Text.Trim().Length==0){adminStatus.Text="Enter a group name.";return;}
            await AdminSave("work-hub/crews",new{owner=new{type="vendor",id=vendor},name=newName.Text.Trim(),operationId},HttpMethod.Post,async()=>{await OpenNativeAdmin("/field-employees");});
        }));
        foreach(var group in WorkHubApi.Rows(groups,"items"))
        {
            var card=AdminCard(section,AdminRecordTitle(group));
            var id=WorkHubApi.Text(group,"id");
            var name=AdminField(card,"Group name",WorkHubApi.Text(group,"name"),160);
            var editable=new[]{"admin","owner"}.Contains(WorkHubApi.Text(group,"role"));
            if(editable)card.Children.Add(StaffButton("Save group name",async()=>{await AdminSave("work-hub/crews/"+Uri.EscapeDataString(id),new{name=name.Text.Trim()},new HttpMethod("PATCH"),async()=>{await OpenNativeAdmin("/field-employees");});}));
            card.Children.Add(StaffButton("Manage members",async()=>
            {
                var members=await api.CommunicationsRead("crews/"+Uri.EscapeDataString(id)+"/members");
                var memberPanel=AdminCard(card,"Members");
                foreach(var member in WorkHubApi.Rows(members,"items"))
                {
                    var item=AdminCard(memberPanel,AdminRecordTitle(member));
                    item.Children.Add(new TextBlock {Text=WorkHubApi.Text(member,"mode")});
                    if(!editable)continue;
                    var user=WorkHubApi.Get(member,"userId");
                    var role=AdminSelect(item,"Role",new[]{"member","owner"},WorkHubApi.Text(member,"mode"));
                    item.Children.Add(StaffButton("Save role",async()=>{await AdminSave("work-hub/crews/"+Uri.EscapeDataString(id)+"/members",new{userId=user,mode=role.SelectedValue},HttpMethod.Post,async()=>{await OpenNativeAdmin("/field-employees");});}));
                    item.Children.Add(StaffButton("Remove member",async()=>{await AdminSave("work-hub/crews/"+Uri.EscapeDataString(id)+"/members/"+user,new{},HttpMethod.Delete,async()=>{await OpenNativeAdmin("/field-employees");});}));
                }
                if(!editable)return;
                var people=WorkHubApi.Rows(directory,"items").ToArray();
                var person=AdminSelect(memberPanel,"Employee",people.Select(p=>new KeyValuePair<string,string>(Convert.ToString(WorkHubApi.Get(p,"userId")??WorkHubApi.Get(p,"id")),AdminRecordTitle(p))),"");
                var memberRole=AdminSelect(memberPanel,"Role",new[]{"member","owner"},"member");
                memberPanel.Children.Add(StaffButton("Add member",async()=>
                {
                    int user;if(!int.TryParse(Convert.ToString(person.SelectedValue),out user)||user<=0){adminStatus.Text="Select an employee.";return;}
                    await AdminSave("work-hub/crews/"+Uri.EscapeDataString(id)+"/members",new{userId=user,mode=memberRole.SelectedValue},HttpMethod.Post,async()=>{await OpenNativeAdmin("/field-employees");});
                }));
            }));
            if(WorkHubApi.Text(group,"role")=="admin")
            {
                card.Children.Add(StaffButton("Archive group",async()=>{await AdminSave("work-hub/crews/"+Uri.EscapeDataString(id)+"/archive",new{},HttpMethod.Post,async()=>{await OpenNativeAdmin("/field-employees");});}));
                card.Children.Add(StaffButton("Delete group",async()=>
                {
                    if(MessageBox.Show(window,"Delete "+WorkHubApi.Text(group,"name")+"? Audit history is retained.","Delete group",MessageBoxButton.YesNo,MessageBoxImage.Question)!=MessageBoxResult.Yes)return;
                    await AdminSave("work-hub/crews/"+Uri.EscapeDataString(id),new{},HttpMethod.Delete,async()=>{await OpenNativeAdmin("/field-employees");});
                }));
            }
        }
    }
}
