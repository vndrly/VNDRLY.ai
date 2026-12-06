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
    private async Task RenderAdminGateManagement()
    {
        var sites=await api.StaffingRead("gate-change-over/station-management/sites");
        var card=AdminCard(adminContents,"Gate administration");
        var site=AdminSelect(card,"Site",WorkHubApi.Rows(sites,"sites").Select(row=>new KeyValuePair<string,string>(Convert.ToString(WorkHubApi.Get(row,"id")),AdminRecordTitle(row))),"");
        var body=new StackPanel();card.Children.Add(body);
        site.SelectionChanged+=async(sender,args)=>
        {
            await Task.Yield();
            var selected=Convert.ToString(site.SelectedValue);int siteId;
            if(!int.TryParse(selected,out siteId))return;
            try
            {
                var gates=await api.StaffingRead("gate-change-over/station-management/stations?siteId="+siteId);
                if(!AdminIsOpen||Convert.ToString(site.SelectedValue)!=selected)return;
                body.Children.Clear();
                body.Children.Add(StaffButton("Create gate",()=>{RenderAdminGateForm(body,siteId,null,gates);return Task.CompletedTask;}));
                foreach(var gate in WorkHubApi.Rows(gates,"stations"))
                {
                    var item=AdminCard(body,AdminRecordTitle(gate));AdminData(item,gate,0);
                    item.Children.Add(StaffButton("Edit gate",()=>{RenderAdminGateForm(body,siteId,gate,gates);return Task.CompletedTask;}));
                }
            }
            catch{adminStatus.Text="Gate administration could not load. Refresh to retry.";}
        };
        if(site.Items.Count>0)site.SelectedIndex=0;
    }
    private void RenderAdminGateForm(Panel parent,int siteId,Dictionary<string,object> gate,Dictionary<string,object> gates)
    {
        var form=AdminCard(parent,gate==null?"Create gate":"Edit gate");
        var name=AdminField(form,"Gate name",WorkHubApi.Text(gate,"name"),80);
        var location=WorkHubApi.Get(gate,"location") as Dictionary<string,object> ?? gate;
        var lat=AdminField(form,"Latitude",gate==null?"":AdminValue(WorkHubApi.Get(location,"latitude")),24);
        var lng=AdminField(form,"Longitude",gate==null?"":AdminValue(WorkHubApi.Get(location,"longitude")),24);
        form.Children.Add(StaffButton("Use this PC location",async()=>
        {
            var fix=await ReadDesktopMapLocation();
            var point=WorkHubApi.Get(fix,"location") as Dictionary<string,object>;
            if(point==null){adminStatus.Text="A current Windows location is unavailable. Enter coordinates.";return;}
            lat.Text=Convert.ToString(WorkHubApi.Get(point,"latitude"),CultureInfo.InvariantCulture);
            lng.Text=Convert.ToString(WorkHubApi.Get(point,"longitude"),CultureInfo.InvariantCulture);
        }));
        var topology=WorkHubApi.Get(gate,"topology") as Dictionary<string,object> ?? new Dictionary<string,object>();
        var relation=AdminSelect(form,"Relationship",new[]{"independent","parallel","series"},WorkHubApi.Text(topology,"kind").Length>0?WorkHubApi.Text(topology,"kind"):"independent");
        var area=AdminField(form,"Area",WorkHubApi.Text(topology,"area"),100);
        var gateId=WorkHubApi.Text(gate,"id");
        var choices=new[]{new KeyValuePair<string,string>("","None")}.Concat(WorkHubApi.Rows(gates,"stations").Where(g=>WorkHubApi.Text(g,"id")!=gateId).Select(g=>new KeyValuePair<string,string>(WorkHubApi.Text(g,"id"),AdminRecordTitle(g)))).ToArray();
        var parentGate=AdminSelect(form,"Parent gate",choices,WorkHubApi.Text(topology,"parentGateId"));
        var parallelGate=AdminSelect(form,"Parallel gate",choices,WorkHubApi.Text(topology,"parallelGateId"));
        var destinations=WorkHubApi.Rows(topology,"destinations").Select(row=>new Dictionary<string,object>(row)).ToList();
        var destinationPanel=AdminCard(form,"Destinations");
        Action renderDestinations=null;
        renderDestinations=()=>
        {
            destinationPanel.Children.Clear();AdminHeading(destinationPanel,"Destinations");
            foreach(var destination in destinations.ToArray())
            {
                var entry=AdminCard(destinationPanel,WorkHubApi.Text(destination,"name"));
                var label=AdminField(entry,"Destination name",WorkHubApi.Text(destination,"name"),100);
                var target=AdminSelect(entry,"Destination gate",choices,WorkHubApi.Text(destination,"gateId"));
                var active=new CheckBox {Content="Active destination",IsChecked=!false.Equals(WorkHubApi.Get(destination,"active")),Margin=new Thickness(0,5,0,8)};entry.Children.Add(active);
                label.TextChanged+=(s,e)=>destination["name"]=label.Text.Trim();
                target.SelectionChanged+=async(s,e)=>{await Task.Yield();destination["gateId"]=Convert.ToString(target.SelectedValue).Length==0?null:target.SelectedValue;};
                active.Checked+=(s,e)=>destination["active"]=true;active.Unchecked+=(s,e)=>destination["active"]=false;
                entry.Children.Add(StaffButton("Remove destination",()=>{destinations.Remove(destination);renderDestinations();return Task.CompletedTask;}));
            }
            destinationPanel.Children.Add(StaffButton("Add destination",()=>{destinations.Add(new Dictionary<string,object>{{"id",Guid.NewGuid().ToString()},{"name","New destination"},{"gateId",null},{"active",true}});renderDestinations();return Task.CompletedTask;}));
        };
        renderDestinations();
        var operationId=Guid.NewGuid().ToString();
        form.Children.Add(StaffButton(gate==null?"Create gate":"Save location",async()=>
        {
            double latitude,longitude;
            if(name.Text.Trim().Length==0||!double.TryParse(lat.Text,NumberStyles.Float,CultureInfo.InvariantCulture,out latitude)||!double.TryParse(lng.Text,NumberStyles.Float,CultureInfo.InvariantCulture,out longitude)||double.IsNaN(latitude)||double.IsNaN(longitude)||Math.Abs(latitude)>90||Math.Abs(longitude)>180){adminStatus.Text="Enter a name and valid latitude/longitude.";return;}
            var body=new Dictionary<string,object>{{"siteId",siteId},{"name",name.Text.Trim()},{"location",new{latitude,longitude}}};
            if(gate!=null){body["expectedVersion"]=WorkHubApi.Get(gate,"version");body["operationId"]=operationId;}
            else body["topology"]=AdminGateTopology(relation,area,parentGate,parallelGate,destinations,topology);
            await AdminSave("gate-change-over/stations"+(gate==null?"":"/"+gateId+"/location"),body,HttpMethod.Post,async()=>{await OpenNativeAdmin("/mapping");});
        }));
        if(gate!=null)
        {
            form.Children.Add(StaffButton("Save gate relationship and destinations",async()=>
            {
                if(destinations.Any(d=>WorkHubApi.Text(d,"name").Trim().Length==0)){adminStatus.Text="Every destination needs a name.";return;}
                await AdminSave("gate-change-over/stations/"+gateId+"/topology",new{siteId,expectedVersion=WorkHubApi.Get(gate,"version"),topology=AdminGateTopology(relation,area,parentGate,parallelGate,destinations,topology)},HttpMethod.Post,async()=>{await OpenNativeAdmin("/mapping");});
            }));
            var retireOperation=Guid.NewGuid().ToString();
            form.Children.Add(StaffButton("Remove gate",async()=>
            {
                if(MessageBox.Show(window,"Remove "+WorkHubApi.Text(gate,"name")+"? Existing activity is retained.","Remove gate",MessageBoxButton.YesNo,MessageBoxImage.Question)!=MessageBoxResult.Yes)return;
                await AdminSave("gate-change-over/stations/"+gateId+"/retire",new{siteId,expectedVersion=WorkHubApi.Get(gate,"version"),operationId=retireOperation},HttpMethod.Post,async()=>{await OpenNativeAdmin("/mapping");});
            }));
        }
        form.Children.Add(StaffButton("Cancel",()=>{parent.Children.Remove((UIElement)form.Parent);return Task.CompletedTask;}));
    }
    private Dictionary<string,object> AdminGateTopology(ComboBox kind,TextBox area,ComboBox parent,ComboBox parallel,List<Dictionary<string,object>> destinations,Dictionary<string,object> original)
    {
        var result=new Dictionary<string,object>(original);
        result["kind"]=kind.SelectedValue;result["area"]=area.Text.Trim();
        result["parentGateId"]=Convert.ToString(parent.SelectedValue).Length==0?null:parent.SelectedValue;
        result["parallelGateId"]=Convert.ToString(parallel.SelectedValue).Length==0?null:parallel.SelectedValue;
        result["destinations"]=destinations;
        if(result.ContainsKey("defaultDestinationId")&&!destinations.Any(d=>Equals(WorkHubApi.Get(d,"id"),result["defaultDestinationId"])))result["defaultDestinationId"]=null;
        return result;
    }
}
