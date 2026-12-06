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
    private void RenderAdminTicketDetail(Dictionary<string,object> data)
    {
        AdminData(adminContents,data,0);
        var id=WorkHubApi.Get(data,"id");
        var path="tickets/"+id;
        var status=WorkHubApi.Text(data,"status");
        var edit=AdminCard(adminContents,"Ticket details");
        var description=AdminField(edit,"Description",WorkHubApi.Text(data,"description"));
        var notes=AdminField(edit,"Notes",WorkHubApi.Text(data,"notes"));
        edit.Children.Add(StaffButton("Save details",async()=>{await AdminSave(path,new{description=description.Text,notes=notes.Text},new HttpMethod("PATCH"),async()=>{await OpenNativeAdmin("/"+path);});}));
        var note=AdminField(edit,"Add note","");
        edit.Children.Add(StaffButton("Add note",async()=>
        {
            if(note.Text.Trim().Length==0){adminStatus.Text="Enter a note.";return;}
            await AdminSave(path+"/note-logs",new{content=note.Text.Trim()},HttpMethod.Post,async()=>{await OpenNativeAdmin("/"+path);});
        }));
        var flags=AdminCard(adminContents,"Flag ticket");
        var reason=AdminField(flags,"Reason","",500);
        flags.Children.Add(StaffButton("Flag for attention",async()=>{await AdminSave(path+"/flag",new{reason=reason.Text.Trim()},HttpMethod.Post,async()=>{await OpenNativeAdmin("/"+path);});}));
        flags.Children.Add(StaffButton("Clear flag",async()=>{await AdminSave(path+"/flag",new{},HttpMethod.Delete,async()=>{await OpenNativeAdmin("/"+path);});}));
        var actions=AdminCard(adminContents,"Workflow");
        var actionReason=AdminField(actions,"Decision reason", "",2000);
        Action<string,string> action=(label,operation)=>actions.Children.Add(StaffButton(label,async()=>
        {
            if(new[]{"deny","kickback","reject-submission","cancel"}.Contains(operation)&&actionReason.Text.Trim().Length==0){adminStatus.Text="Enter a decision reason.";return;}
            if(MessageBox.Show(window,label+" ticket "+id+"?","Review ticket action",MessageBoxButton.YesNo,MessageBoxImage.Question)!=MessageBoxResult.Yes)return;
            await AdminSave(path+"/"+operation,new{reason=actionReason.Text.Trim()},HttpMethod.Post,async()=>{await OpenNativeAdmin("/"+path);});
        }));
        if(status=="awaiting_acceptance"){action("Accept invitation","accept");action("Deny invitation","deny");}
        if(status=="denied")action("Reinvite","reinvite");
        if(status=="pending_review"||status=="kicked_back")action("Submit for review","submit");
        if(status=="submitted" && new[]{"admin","partner"}.Contains(WorkHubApi.Text(desktopSession,"role")))
        {action("Approve","approve");action("Request corrections","kickback");action("Reject submission","reject-submission");}
        if(status=="cancelled")action("Reactivate ticket","reactivate");
        else if(!new[]{"funds_dispersed","awaiting_acceptance","denied"}.Contains(status))action("Cancel ticket","cancel");
        if(new[]{"initiated","in_progress","pending_review","kicked_back"}.Contains(status))
        {
            var line=AdminCard(adminContents,"Add charge");
            var type=AdminSelect(line,"Charge type",new[]{"part","labor","equipment","other"},"labor");
            var label=AdminField(line,"Description","",500);
            var quantity=AdminField(line,"Quantity","1",30);
            var price=AdminField(line,"Unit price","0",30);
            var taxable=AdminSelect(line,"Tax treatment",new[]{"default","taxable","exempt"},"default");
            line.Children.Add(StaffButton("Add charge",async()=>
            {
                decimal q,p;
                if(label.Text.Trim().Length==0||!decimal.TryParse(quantity.Text,NumberStyles.Number,CultureInfo.InvariantCulture,out q)||q<=0||!decimal.TryParse(price.Text,NumberStyles.Number,CultureInfo.InvariantCulture,out p)||p<0){adminStatus.Text="Enter a description, positive quantity, and nonnegative price.";return;}
                await AdminSave(path+"/line-items",new{type=type.SelectedValue,description=label.Text.Trim(),quantity=quantity.Text.Trim(),unitPrice=price.Text.Trim(),taxableOverride=Convert.ToString(taxable.SelectedValue)=="default"?(bool?)null:Convert.ToString(taxable.SelectedValue)=="taxable"},HttpMethod.Post,async()=>{await OpenNativeAdmin("/"+path);});
            }));
        }
    }
    private async Task RenderAdminCreateTicket()
    {
        var vendor=WorkHubApi.Number(desktopSession,"vendorId");
        var sites=await api.StaffingRead("site-locations?vendorId="+vendor);
        var employees=await api.StaffingRead("field-employees?vendorId="+vendor);
        var panel=AdminCard(adminContents,"Create ticket");
        var site=AdminSelect(panel,"Site",WorkHubApi.Rows(sites,"items").Select(row=>new KeyValuePair<string,string>(Convert.ToString(WorkHubApi.Get(row,"id")),AdminRecordTitle(row))),"");
        var work=AdminSelect(panel,"Assigned service",new string[0],"");
        site.SelectionChanged+=async(sender,args)=>
        {
            await Task.Yield();
            if(site.SelectedValue==null)return;
            var selected=Convert.ToString(site.SelectedValue);
            try
            {
                var detail=await api.StaffingRead("site-locations/"+selected);
                if(Convert.ToString(site.SelectedValue)!=selected)return;
                var assignments=WorkHubApi.Rows(detail,"workAssignments").Concat(WorkHubApi.Rows(detail,"assignments")).Where(row=>WorkHubApi.Number(row,"vendorId")==vendor).ToArray();
                work.ItemsSource=assignments.Select(row=>new KeyValuePair<string,string>(Convert.ToString(WorkHubApi.Get(row,"workTypeId")),WorkHubApi.Text(row,"workTypeName"))).GroupBy(row=>row.Key).Select(g=>g.First()).ToArray();
            }
            catch{adminStatus.Text="Could not load the site's assigned services.";}
        };
        var employee=AdminSelect(panel,"Employee",new[]{new KeyValuePair<string,string>("","Unassigned")}.Concat(WorkHubApi.Rows(employees,"items").Select(row=>new KeyValuePair<string,string>(Convert.ToString(WorkHubApi.Get(row,"id")),(WorkHubApi.Text(row,"firstName")+" "+WorkHubApi.Text(row,"lastName")).Trim()))),"");
        var description=AdminField(panel,"Description","");
        panel.Children.Add(StaffButton("Create ticket",async()=>
        {
            int siteId,workId,employeeId;
            if(!int.TryParse(Convert.ToString(site.SelectedValue),out siteId)||!int.TryParse(Convert.ToString(work.SelectedValue),out workId)){adminStatus.Text="Select a site and an assigned service.";return;}
            int.TryParse(Convert.ToString(employee.SelectedValue),out employeeId);
            var payload=new{siteLocationId=siteId,vendorId=vendor,workTypeId=workId,fieldEmployeeId=employeeId>0?(int?)employeeId:null,description=description.Text.Trim(),initialState="pending_arrival"};
            await AdminSave("tickets",payload,HttpMethod.Post,async()=>{await OpenNativeAdmin("/tickets");});
        }));
    }
}
