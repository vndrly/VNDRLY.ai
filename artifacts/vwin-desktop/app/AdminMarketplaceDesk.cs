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
    private async Task RenderAdminMarketplace(int vendor)
    {
        var session=desktopSession;var generation=adminGeneration;
        var prefix="service-marketplace/vendors/"+vendor;
        var capabilities=await api.StaffingRead(prefix+"/capabilities");
        if(!ReferenceEquals(session,desktopSession)||generation!=adminGeneration)return;
        var section=AdminCard(adminContents,"Marketplace services");
        section.Children.Add(StaffButton("Add capability",()=>{RenderAdminCapability(section,vendor,null);return Task.CompletedTask;}));
        foreach(var capability in WorkHubApi.Rows(capabilities,"items"))
        {
            var card=AdminCard(section,AdminRecordTitle(capability));
            AdminNote(card,WorkHubApi.Text(capability,"description"));
            AdminNote(card,"Capacity: "+AdminValue(WorkHubApi.Get(capability,"capacity"))+" · "+(true.Equals(WorkHubApi.Get(capability,"active"))?"Active":"Inactive"));
            card.Children.Add(StaffButton("Edit capability",()=>{RenderAdminCapability(card,vendor,capability);return Task.CompletedTask;}));
            card.Children.Add(StaffButton("Matching partner demand",async()=>
            {
                var result=await api.StaffingRead(prefix+"/matching-demand?limit=100&offset=0");
                if(!ReferenceEquals(session,desktopSession)||generation!=adminGeneration)return;
                foreach(var demand in WorkHubApi.Rows(result,"items").Where(row=>Equals(WorkHubApi.Get(row,"capabilityId"),WorkHubApi.Get(capability,"id"))))RenderAdminPartnerRate(card,vendor,capability,demand);
            }));
        }
        var coverage=AdminCard(section,"Company service area");
        var radius=AdminField(coverage,"Service radius (miles)","",12);
        coverage.Children.Add(StaffButton("Save company service radius",async()=>
        {
            decimal miles;if(!decimal.TryParse(radius.Text,NumberStyles.Number,CultureInfo.InvariantCulture,out miles)||miles<=0||miles>20000){adminStatus.Text="Enter a valid positive radius.";return;}
            await AdminSave(prefix+"/service-areas",new{vendorCapabilityId=(int?)null,radiusMiles=miles},HttpMethod.Put,async()=>{await OpenNativeAdmin("/vendor-catalog");});
        }));
        var inbox=await api.StaffingRead(prefix+"/job-offers");
        if(!ReferenceEquals(session,desktopSession)||generation!=adminGeneration)return;
        var offers=AdminCard(adminContents,"Job offers");
        foreach(var offer in WorkHubApi.Rows(inbox,"items"))
        {
            var card=AdminCard(offers,"Offer "+AdminValue(WorkHubApi.Get(offer,"id")));AdminData(card,offer,0);
            var id=WorkHubApi.Get(offer,"id");var version=WorkHubApi.Get(offer,"version");
            if(!new[]{"offered","vendor_reviewing"}.Contains(WorkHubApi.Text(offer,"status")))continue;
            DateTimeOffset expires;if(!DateTimeOffset.TryParse(WorkHubApi.Text(offer,"expiresAt"),out expires)||expires<=DateTimeOffset.UtcNow)continue;
            card.Children.Add(StaffButton("Review offer",async()=>
            {
                await AdminSave("service-marketplace/job-offers/"+id+"/review",new{version},HttpMethod.Post,async()=>{await OpenNativeAdmin("/vendor-catalog");});
            }));
            card.Children.Add(StaffButton("Decline offer",async()=>
            {
                if(MessageBox.Show(window,"Decline offer "+id+"?","Review offer decision",MessageBoxButton.YesNo,MessageBoxImage.Question)!=MessageBoxResult.Yes)return;
                await AdminSave("service-marketplace/job-offers/"+id+"/decline",new{version},HttpMethod.Post,async()=>{await OpenNativeAdmin("/vendor-catalog");});
            }));
            var operationId=Guid.NewGuid().ToString();
            card.Children.Add(StaffButton("Accept offer",async()=>
            {
                if(MessageBox.Show(window,"Accept the reviewed commercial terms for offer "+id+"?","Review offer acceptance",MessageBoxButton.YesNo,MessageBoxImage.Question)!=MessageBoxResult.Yes)return;
                if(!SameCompany(session,await api.Session())||!ReferenceEquals(session,desktopSession))throw new InvalidOperationException("Company changed.");
                var accepted=await api.AdminAcceptOffer(Convert.ToString(id),version,operationId);
                if(!ReferenceEquals(session,desktopSession))throw new InvalidOperationException("Company changed.");
                await OpenNativeAdmin("/tickets/"+WorkHubApi.Get(accepted,"ticketId"));
            }));
        }
    }
    private void RenderAdminCapability(Panel parent,int vendor,Dictionary<string,object> capability)
    {
        var form=AdminCard(parent,capability==null?"New capability":"Edit capability");
        var name=AdminField(form,"Service name",WorkHubApi.Text(capability,"name"),200);
        var description=AdminField(form,"Description",WorkHubApi.Text(capability,"description"),4000);
        var capacity=AdminField(form,"Capacity",capability==null?"1":AdminValue(WorkHubApi.Get(capability,"capacity")),8);
        var qualifications=AdminField(form,"Qualifications",WorkHubApi.Text(AdminObject(capability,"qualifications"),"description"));
        var rates=AdminObject(capability,"defaultRateCard");
        var price=AdminField(form,"Default unit price",capability==null?"":AdminValue(WorkHubApi.Get(rates,"unitPrice")).Replace("—",""),30);
        var currentUnit=WorkHubApi.Text(rates,"unit").Length>0?WorkHubApi.Text(rates,"unit"):WorkHubApi.Text(capability,"defaultUnit");
        if(currentUnit.Length==0)currentUnit="per_hour";
        var unit=AdminSelect(form,"Unit",new[]{"per_hour","per_day","per_job","lump_sum",currentUnit}.Distinct().ToArray(),currentUnit);
        var currency=AdminField(form,"Currency",WorkHubApi.Text(rates,"currency").Length==0?"USD":WorkHubApi.Text(rates,"currency"),3);
        var active=new CheckBox {Content="Active service",IsChecked=capability==null||true.Equals(WorkHubApi.Get(capability,"active")),Margin=new Thickness(0,5,0,8)};form.Children.Add(active);
        var preview=new StackPanel();form.Children.Add(preview);string previewStamp=null;
        form.Children.Add(StaffButton("Preview service matching",async()=>
        {
            var session=desktopSession;
            if(!ReferenceEquals(session,desktopSession)||!SameCompany(session,await api.Session())||!ReferenceEquals(session,desktopSession))throw new InvalidOperationException("Company changed.");
            var result=await api.StaffingSave("service-marketplace/vendors/"+vendor+"/capabilities/preview",new{name=name.Text.Trim(),description=description.Text.Trim().Length==0?null:description.Text.Trim()},HttpMethod.Post);
            preview.Children.Clear();AdminData(preview,result,0);previewStamp=name.Text.Trim()+"\n"+description.Text.Trim();
        }));
        form.Children.Add(StaffButton("Save capability",async()=>
        {
            int crews;decimal amount;
            if(name.Text.Trim().Length==0||!int.TryParse(capacity.Text,out crews)||crews<1||crews>100000||currency.Text.Length!=3||(price.Text.Length>0&&(!decimal.TryParse(price.Text,NumberStyles.Number,CultureInfo.InvariantCulture,out amount)||amount<0))){adminStatus.Text="Check the service name, capacity, price and currency.";return;}
            if(capability==null&&previewStamp!=name.Text.Trim()+"\n"+description.Text.Trim()){adminStatus.Text="Preview the current service wording before creating it.";return;}
            var preserved=new Dictionary<string,object>(AdminObject(capability,"qualifications"));preserved["description"]=qualifications.Text.Trim();
            var payload=new{name=name.Text.Trim(),description=description.Text.Trim(),capacity=crews,defaultUnit=unit.SelectedValue,defaultRateCard=price.Text.Length==0?null:(object)new{unitPrice=decimal.Parse(price.Text,CultureInfo.InvariantCulture),unit=unit.SelectedValue,currency=currency.Text.Trim().ToUpperInvariant()},qualifications=preserved,active=active.IsChecked==true};
            await AdminSave("service-marketplace/vendors/"+vendor+"/capabilities"+(capability==null?"":"/"+WorkHubApi.Get(capability,"id")),payload,capability==null?HttpMethod.Post:new HttpMethod("PATCH"),async()=>{await OpenNativeAdmin("/vendor-catalog");});
        }));
        if(capability!=null)
        {
            var radius=AdminField(form,"Service-specific radius (miles)","",12);
            form.Children.Add(StaffButton("Save service radius override",async()=>
            {
                decimal miles;if(!decimal.TryParse(radius.Text,NumberStyles.Number,CultureInfo.InvariantCulture,out miles)||miles<=0){adminStatus.Text="Enter a valid radius.";return;}
                await AdminSave("service-marketplace/vendors/"+vendor+"/service-areas",new{vendorCapabilityId=WorkHubApi.Get(capability,"id"),radiusMiles=miles},HttpMethod.Put,async()=>{await OpenNativeAdmin("/vendor-catalog");});
            }));
            form.Children.Add(StaffButton("Use company radius",async()=>{await AdminSave("service-marketplace/vendors/"+vendor+"/service-areas/capabilities/"+WorkHubApi.Get(capability,"id"),new{},HttpMethod.Delete,async()=>{await OpenNativeAdmin("/vendor-catalog");});}));
        }
        form.Children.Add(StaffButton("Cancel",()=>{parent.Children.Remove((UIElement)form.Parent);return Task.CompletedTask;}));
    }
    private void RenderAdminPartnerRate(Panel parent,int vendor,Dictionary<string,object> capability,Dictionary<string,object> demand)
    {
        var card=AdminCard(parent,WorkHubApi.Text(demand,"partnerName")+" · "+WorkHubApi.Text(demand,"name"));
        var offer=AdminObject(demand,"ownOffer");
        var price=AdminField(card,"Partner unit price",WorkHubApi.Text(offer,"unitPrice"),30);
        var currentUnit=WorkHubApi.Text(offer,"unit").Length>0?WorkHubApi.Text(offer,"unit"):"per_hour";
        var unit=AdminSelect(card,"Unit",new[]{"per_hour","per_day","per_job","lump_sum",currentUnit}.Distinct().ToArray(),currentUnit);
        var currency=AdminField(card,"Currency",WorkHubApi.Text(offer,"currency").Length>0?WorkHubApi.Text(offer,"currency"):"USD",3);
        var notes=AdminField(card,"Notes",WorkHubApi.Text(offer,"notes"));var terms=AdminField(card,"Commercial conditions",WorkHubApi.Text(offer,"commercialConditions"));
        var capacity=AdminField(card,"Capacity",AdminValue(WorkHubApi.Get(capability,"capacity")),8);
        var available=new CheckBox {Content="Available",IsChecked=!false.Equals(WorkHubApi.Get(AdminObject(offer,"availability"),"available")),Margin=new Thickness(0,5,0,8)};card.Children.Add(available);
        card.Children.Add(StaffButton("Save partner terms",async()=>
        {
            decimal amount;int crews;if(!decimal.TryParse(price.Text,NumberStyles.Number,CultureInfo.InvariantCulture,out amount)||amount<0||!int.TryParse(capacity.Text,out crews)||crews<1){adminStatus.Text="Enter a nonnegative price and positive capacity.";return;}
            var payload=new Dictionary<string,object>{{"vendorCapabilityId",WorkHubApi.Get(capability,"id")},{"workTypeId",WorkHubApi.Get(demand,"workTypeId")},{"unitPrice",amount},{"unit",unit.SelectedValue},{"currency",currency.Text.Trim().ToUpperInvariant()},{"notes",notes.Text.Trim()},{"commercialConditions",terms.Text.Trim()},{"capacity",crews},{"availability",new{available=available.IsChecked==true}},{"active",true}};
            if(WorkHubApi.Get(offer,"rateComponents")!=null)payload["rateComponents"]=WorkHubApi.Get(offer,"rateComponents");
            await AdminSave("service-marketplace/vendors/"+vendor+"/partner-rates",payload,HttpMethod.Put,async()=>{await OpenNativeAdmin("/vendor-catalog");});
        }));
    }
}
