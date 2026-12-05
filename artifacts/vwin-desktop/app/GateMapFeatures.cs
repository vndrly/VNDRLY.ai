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
    private DateTimeOffset? mapHistoryInstant;
    private static string MapValue(Dictionary<string,object> row,string key) { return Convert.ToString(WorkHubApi.Get(row,key),CultureInfo.InvariantCulture) ?? ""; }
    private async Task<Dictionary<string,object>> SaveMapPin(string id,string action,object body) {
        var before=await api.Session(); if(!SameCompany(desktopSession,before)) throw new InvalidOperationException("Active company changed. Reopen the pin.");
        var response=await api.MapPinAction(id,action,body);var after=await api.Session();if(!SameCompany(before,after)||!SameCompany(desktopSession,after)){ClearSession();throw new InvalidOperationException("Active company changed. Sign in again.");}return response;
    }
    private StackPanel selectedMapActions;
    private TextBlock mapTimeStatus;
    private void InitializeMapFeatures()
    {
        Bind("MapEquipment", async () => await RevealEquipment());
        Bind("MapTime", () => { ShowMapTime(); return Task.FromResult("Map time controls opened."); });
        Bind("MapLocation", async () => {
            var report = await ReadDesktopMapLocation();
            var location = ObjectField(report,"location") ?? ObjectField(report,"lastKnownLocation");
            var point = GateStation.ReadPosition(location);
            if (!point.HasValue) throw new InvalidOperationException("Windows location is unavailable. Check Windows location permission.");
            mapCamera.Focus(point.Value); CameraChanged();
            ShowMapObjectProperties("This PC",ReadTime(location,"capturedAt"),point);
            return;
        });
    }
    private void AddMapDirections(StackPanel panel, Point point)
    {
        selectedMapActions = panel;
        panel.Children.Add(StaffButton("Directions",async () => {
            var directions=new StackPanel();
            var destination=point.Y.ToString("F6",CultureInfo.InvariantCulture)+", "+point.X.ToString("F6",CultureInfo.InvariantCulture);
            directions.Children.Add(new TextBlock{Text="Destination: "+destination,TextWrapping=TextWrapping.Wrap});
            var report=await ReadDesktopMapLocation();var origin=GateStation.ReadPosition(ObjectField(report,"location"));
            if(origin.HasValue){
                var a=origin.Value.Y*Math.PI/180;var b=point.Y*Math.PI/180;var dlat=b-a;var dlon=(point.X-origin.Value.X)*Math.PI/180;
                var h=Math.Sin(dlat/2)*Math.Sin(dlat/2)+Math.Cos(a)*Math.Cos(b)*Math.Sin(dlon/2)*Math.Sin(dlon/2);
                var miles=3958.7613*2*Math.Atan2(Math.Sqrt(h),Math.Sqrt(Math.Max(0,1-h)));
                directions.Children.Add(new TextBlock{Text="Straight-line distance from this PC: "+miles.ToString("F1")+" miles. This is not a driving route.",TextWrapping=TextWrapping.Wrap});
            }
            directions.Children.Add(new TextBlock{Text="Copy a directions link to open in your preferred navigation app. No browser is opened here.",TextWrapping=TextWrapping.Wrap,Margin=new Thickness(0,10,0,10)});
            directions.Children.Add(StaffButton("Copy directions link",()=>{Clipboard.SetText("https://www.google.com/maps/dir/?api=1&destination="+Uri.EscapeDataString(destination));return Task.CompletedTask;}));
            directions.Children.Add(StaffButton("Center destination",()=>{mapCamera.Focus(point);CameraChanged();return Task.CompletedTask;}));
            ShowRightProjection("Directions","Destination and navigation",directions);
        }));
    }
    private void HideMapLayer(string layer)
    {
        if(layer=="staff")staffLayerEnabled=false;
        foreach (var marker in layerMarkers.Keys.Where(item => Equals(item.Tag,layer)).ToArray()) { gatePins.Children.Remove(marker); layerMarkers.Remove(marker); }
    }
    private async Task<string> RevealEquipment()
    {
        if (mapHistoryInstant.HasValue) return "Choose Live for equipment locations. Equipment history is in Inventory.";
        var data = await ScopedMapRead(api.MapEquipment);
        if (data == null || mapCamera == null) return null;
        HideMapLayer("equipment");
        var panel = new StackPanel(); var count = 0;
        panel.Children.Add(StaffButton("Hide equipment locations",() => { HideMapLayer("equipment"); return Task.CompletedTask; }));
        foreach (var item in WorkHubApi.Rows(data,"equipment"))
        {
            var profile = ObjectField(item,"profile");
            if (!true.Equals(WorkHubApi.Get(profile,"trackOnMap")) || new[]{"retired","merged"}.Contains(MapValue(item,"status"))) continue;
            var location = ObjectField(item,"location"); var point = GateStation.ReadPosition(location);
            var name = MapValue(item,"name");
            Func<Task> show = () => {
                var facts = new List<string>();
                foreach (var key in new[]{"equipmentType","activity","ticketId","taskId","parentAssetId"}) { var value = MapValue(profile,key); if(value.Length>0)facts.Add(key+": "+value); }
                foreach (var key in new[]{"currentHolderDisplayName","status"}) { var value=MapValue(item,key);if(value.Length>0)facts.Add(key+": "+value); }
                foreach(var key in new[]{"freshness","source","label"}) {var value=MapValue(location,key);if(value.Length>0)facts.Add(key+": "+value);}
                facts.Add(point.HasValue ? ReadTime(location,"observedAt") : "Location unavailable");
                ShowMapObjectProperties(name,string.Join("\n",facts),point);
                if(selectedMapActions!=null)selectedMapActions.Children.Add(StaffButton("Open equipment / history",async()=>{await OpenWebWorkspace("/work-hub/assets?equipmentId="+Uri.EscapeDataString(MapValue(item,"id")));}));
                return Task.CompletedTask;
            };
            panel.Children.Add(StaffButton(name + (point.HasValue ? "" : " · Location unavailable"),show));
            if(!point.HasValue)continue;
            var marker=CreateMapMarker(name,"E");marker.Tag="equipment";marker.Background=MapValue(location,"freshness")=="last_known"?Brushes.Gray:Brushes.DarkOrange;
            marker.ToolTip=name+"\n"+MapValue(location,"freshness")+"\n"+ReadTime(location,"observedAt");
            marker.Click+=async(sender,args)=>await show();layerMarkers.Add(marker,point.Value);gatePins.Children.Add(marker);SetMarkerPosition(marker,point.Value);count++;
        }
        ShowRightProjection("Equipment","Equipment locations",new ScrollViewer {Content=panel,VerticalScrollBarVisibility=ScrollBarVisibility.Auto});
        return count+" equipment locations mapped.";
    }
    private Dictionary<string,object> PinInput(Dictionary<string,object> row)
    {
        var input=new Dictionary<string,object>();foreach(var key in new[]{"id","siteId","label","notes","latitude","longitude"})input[key]=WorkHubApi.Get(row,key);return input;
    }
    private void ShowSavedPin(Dictionary<string,object> row,Point point)
    {
        ShowMapObjectProperties(MapValue(row,"label"),MapValue(row,"notes")+"\nCreated "+ReadTime(row,"createdAt"),point);
        if(selectedMapActions==null || mapHistoryInstant.HasValue)return;
        var panel=selectedMapActions;
        if(true.Equals(WorkHubApi.Get(desktopSession,"publicDemo")) || MapValue(desktopSession,"realm")=="demo")return;
        panel.Children.Add(StaffButton("Edit / move pin",()=>{ EditSavedPin(row);return Task.CompletedTask;}));
        panel.Children.Add(StaffButton("Share with company",async()=>{ await ShareSavedPin(row); }));
        panel.Children.Add(StaffButton("Remove pin",()=>{ ConfirmRemovePin(row);return Task.CompletedTask;}));
        panel.Children.Add(StaffButton("Hide saved pins",()=>{HideMapLayer("pins");return Task.CompletedTask;}));
    }
    private TextBox MapField(StackPanel panel,string label,string value)
    {
        panel.Children.Add(new TextBlock{Text=label,Margin=new Thickness(0,9,0,3)});var field=new TextBox{Text=value};panel.Children.Add(field);return field;
    }
    private void EditSavedPin(Dictionary<string,object> row)
    {
        var panel=new StackPanel();var label=MapField(panel,"Label",MapValue(row,"label"));var notes=MapField(panel,"Notes",MapValue(row,"notes"));
        var latitude=MapField(panel,"Latitude",MapValue(row,"latitude"));var longitude=MapField(panel,"Longitude",MapValue(row,"longitude"));
        var status=new TextBlock{TextWrapping=TextWrapping.Wrap};panel.Children.Add(status);
        panel.Children.Add(StaffButton("Save pin changes",async()=>{
            double lat,lon;if(!double.TryParse(latitude.Text,NumberStyles.Float,CultureInfo.InvariantCulture,out lat)||!double.TryParse(longitude.Text,NumberStyles.Float,CultureInfo.InvariantCulture,out lon)||lat < -90||lat>90||lon < -180||lon>180||string.IsNullOrWhiteSpace(label.Text)||label.Text.Length>100||notes.Text.Length>2000){status.Text="Enter a label (up to 100 characters), notes (up to 2000) and valid coordinates.";return;}
            var before=await api.Session();if(!SameCompany(desktopSession,before))throw new InvalidOperationException("Active company changed.");
            var changes=PinInput(row);changes["label"]=label.Text.Trim();changes["notes"]=notes.Text.Trim();changes["latitude"]=lat;changes["longitude"]=lon;
            var result=await SaveMapPin(MapValue(row,"id"),"edit",new{expected=PinInput(row),changes});
            var saved=ObjectField(result,"pin");await ShowLayer("pins",false);if(saved!=null)ShowSavedPin(saved,new Point(lon,lat));
        }));
        ShowRightProjection("Saved pin","Edit / move saved pin",new ScrollViewer{Content=panel,VerticalScrollBarVisibility=ScrollBarVisibility.Auto});
    }
    private void ConfirmRemovePin(Dictionary<string,object> row)
    {
        var panel=new StackPanel();panel.Children.Add(new TextBlock{Text="Remove "+MapValue(row,"label")+"?",TextWrapping=TextWrapping.Wrap});
        panel.Children.Add(StaffButton("Confirm remove",async()=>{await SaveMapPin(MapValue(row,"id"),"removal",new{removed=true});await ShowLayer("pins",false);panel.Children.Clear();panel.Children.Add(new TextBlock{Text="Pin removed."});panel.Children.Add(StaffButton("Undo removal",async()=>{await SaveMapPin(MapValue(row,"id"),"removal",new{removed=false});await ShowLayer("pins",false);ShowSavedPin(row,GateStation.ReadPosition(row).Value);}));}));
        ShowRightProjection("Saved pin","Remove saved pin",panel);
    }
    private async Task ShareSavedPin(Dictionary<string,object> row)
    {
        var options=await ScopedMapRead(()=>api.MapPinOptions(MapValue(row,"id")));if(options==null)return;
        var panel=new StackPanel();var choices=new List<Tuple<CheckBox,int>>();
        foreach(var person in WorkHubApi.Rows(options,"people")){var check=new CheckBox{Content=MapValue(person,"name"),Margin=new Thickness(0,4,0,4)};choices.Add(Tuple.Create(check,Convert.ToInt32(WorkHubApi.Get(person,"userId"))));panel.Children.Add(check);}
        var operation=Guid.NewGuid().ToString();var sent=false;
        panel.Children.Add(StaffButton("Share with selected people",async()=>{if(sent)return;var ids=choices.Where(c=>c.Item1.IsChecked==true).Select(c=>c.Item2).ToArray();if(ids.Length==0)return;var result=await SaveMapPin(MapValue(row,"id"),"share",new{operationId=operation,audience="individuals",userIds=ids});sent=true;panel.Children.Add(new TextBlock{Text="Shared with "+MapValue(result,"notifiedCount")+" people."});}));
        panel.Children.Add(StaffButton("Share with everyone in company",async()=>{if(sent)return;var result=await SaveMapPin(MapValue(row,"id"),"share",new{operationId=operation,audience="all",userIds=new int[0]});sent=true;panel.Children.Add(new TextBlock{Text="Shared with "+MapValue(result,"notifiedCount")+" people."});}));
        foreach(var group in WorkHubApi.Rows(options,"groups"))
        {
            panel.Children.Add(StaffButton("Share with group: "+MapValue(group,"name"),async()=>{if(sent)return;var result=await SaveMapPin(MapValue(row,"id"),"share",new{operationId=operation,audience="group",groupId=MapValue(group,"id"),userIds=new int[0]});sent=true;panel.Children.Add(new TextBlock{Text="Shared with "+MapValue(result,"notifiedCount")+" people."});}));
        }
        ShowRightProjection("Saved pin","Share "+MapValue(row,"label"),new ScrollViewer{Content=panel,VerticalScrollBarVisibility=ScrollBarVisibility.Auto});
    }
    private void ShowMapTime()
    {
        var panel=new StackPanel();var time=MapField(panel,"Local date and time (past year)",DateTime.Now.AddHours(-1).ToString("yyyy-MM-dd HH:mm"));
        panel.Children.Add(new TextBlock{Text="Historical view uses recorded staff, duty and pin data, with current gate reference positions. Equipment is available in Live. Pin changes are disabled in history.",TextWrapping=TextWrapping.Wrap});
        panel.Children.Add(StaffButton("Show recorded coverage",async()=>{DateTime value;if(!DateTime.TryParse(time.Text,CultureInfo.CurrentCulture,DateTimeStyles.AssumeLocal,out value)||value>DateTime.Now||value<DateTime.Now.AddYears(-1))throw new InvalidOperationException("Choose a valid time in the past year.");mapHistoryInstant=new DateTimeOffset(value);api.MapHistoryAt=mapHistoryInstant;if(mapTimeStatus!=null)mapTimeStatus.Text="Recorded coverage at "+value.ToString();HideMapLayer("equipment");await ShowLayer("staff",false);await ShowLayer("vehicles",false);await ShowLayer("pins",false);}));
        panel.Children.Add(StaffButton("Live",async()=>{mapHistoryInstant=null;api.MapHistoryAt=null;if(mapTimeStatus!=null)mapTimeStatus.Text="Live coverage";await ShowLayer("staff",false);await ShowLayer("vehicles",false);await ShowLayer("pins",false);}));
        mapTimeStatus=new TextBlock{Text=mapHistoryInstant.HasValue?"Recorded coverage at "+mapHistoryInstant.Value.LocalDateTime.ToString():"Live coverage",TextWrapping=TextWrapping.Wrap};panel.Children.Insert(0,mapTimeStatus);
        ShowRightProjection("Map time", "Live / recorded coverage",panel);
    }
}







