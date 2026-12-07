using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;

internal static class CommunicationsListRules
{
    internal static bool IsCall(Dictionary<string,object> row) { return WorkHubApi.Get(row,"incoming") is bool; }
    internal static bool Outgoing(Dictionary<string,object> row) { return IsCall(row) && false.Equals(WorkHubApi.Get(row,"incoming")); }
    private static string Searchable(Dictionary<string,object> row)
    {
        if(row==null)return "";
        var values=new List<string>();
        foreach(var key in new[]{"title","subject","body","text","transcript","senderName","callerName","recipientName","hostName","agenda","status"})
            values.Add(WorkHubApi.Text(row,key));
        values.Add(Searchable(WorkHubApi.Get(row,"meeting") as Dictionary<string,object>));
        return string.Join(" ",values);
    }
    private static DateTimeOffset? Timestamp(Dictionary<string,object> row,string mode)
    {
        var source=mode=="meetings"?WorkHubApi.Get(row,"occurrence") as Dictionary<string,object>:row;
        var keys=mode=="meetings"?new[]{"startsAt"}:mode=="live meetings"?new[]{"startedAt","startsAt","createdAt"}:new[]{"createdAt"};
        foreach(var key in keys){DateTimeOffset value;if(DateTimeOffset.TryParse(WorkHubApi.Text(source,key),CultureInfo.InvariantCulture,DateTimeStyles.None,out value))return value;}
        return null;
    }
    internal static IEnumerable<Dictionary<string,object>> FilterAndOrder(IEnumerable<Dictionary<string,object>> rows,string query,bool oldest,string mode)
    {
        var text=(query??"").Trim();
        var filtered=rows.Where(row=>text.Length==0||Searchable(row).IndexOf(text,StringComparison.OrdinalIgnoreCase)>=0)
            .Select(row=>new{Row=row,At=Timestamp(row,mode)});
        return oldest?filtered.OrderBy(row=>!row.At.HasValue).ThenBy(row=>row.At).Select(row=>row.Row):
            filtered.OrderBy(row=>!row.At.HasValue).ThenByDescending(row=>row.At).Select(row=>row.Row);
    }
}

internal sealed partial class WorkHubDesk
{
    private FrameworkElement communicationsLoadedHeader;
    private TextBox communicationsLoadedSearch;
    private Button communicationsLoadedSort;
    private TextBlock communicationsLoadedScope;
    private List<CommsItem> communicationsLoadedItems=new List<CommsItem>();
    private string communicationsLoadedMode;
    private bool communicationsLoadedOldest,communicationsLoadedResetting;

    private void InitializeCommunicationsListTools()
    {
        communicationsLoadedHeader=Find<FrameworkElement>("CommsLoadedListHeader");
        communicationsLoadedSearch=Find<TextBox>("CommsLoadedListSearch");
        communicationsLoadedSort=Find<Button>("CommsLoadedListSort");
        communicationsLoadedScope=Find<TextBlock>("CommsLoadedListScope");
        communicationsLoadedSearch.MaxLength=500;
        ApplyButtonInputBackground(communicationsLoadedSearch);
        communicationsLoadedSearch.TextChanged+=(sender,args)=>{
            if(communicationsLoadedResetting||busy)return;
            if(PresentPendingMeetingCreation())return;
            RenderCommunicationsLoadedItems();
        };
        communicationsLoadedSort.Click+=(sender,args)=>{
            if(busy||PresentPendingMeetingCreation())return;
            communicationsLoadedOldest=!communicationsLoadedOldest;RenderCommunicationsLoadedItems();
        };
        ResetCommunicationsListTools();
    }

    private void ResetCommunicationsListTools()
    {
        communicationsLoadedItems.Clear();communicationsLoadedMode=null;communicationsLoadedOldest=false;
        if(communicationsLoadedHeader==null)return;
        communicationsLoadedResetting=true;communicationsLoadedSearch.Clear();communicationsLoadedResetting=false;
        communicationsLoadedHeader.Visibility=Visibility.Collapsed;
    }

    private bool CaptureCommunicationsListItems(List<CommsItem> items,string section)
    {
        bool supported=new[]{"calls","missed","voicemail","meetings","live meetings"}.Contains(commsMode);
        if(!supported){ResetCommunicationsListTools();return false;}
        if(communicationsLoadedMode!=commsMode){
            communicationsLoadedResetting=true;communicationsLoadedSearch.Clear();communicationsLoadedResetting=false;
            communicationsLoadedOldest=false;
        }
        communicationsLoadedMode=commsMode;communicationsLoadedItems=new List<CommsItem>(items);
        communicationsLoadedHeader.Visibility=Visibility.Visible;
        RenderCommunicationsLoadedItems();return true;
    }

    private void RenderCommunicationsLoadedItems()
    {
        if(communicationsLoadedMode!=commsMode||communicationsLoadedHeader==null)return;
        var fields=CommunicationsListRules.FilterAndOrder(communicationsLoadedItems.Select(row=>row.Fields),
            communicationsLoadedSearch.Text,communicationsLoadedOldest,commsMode).ToList();
        // Keep the original records, identity and selection handlers; only the
        // view changes. Filtering never reuses its previous filtered result.
        var lookup=communicationsLoadedItems.ToLookup(row=>row.Fields);
        var shown=fields.SelectMany(row=>lookup[row].Take(1)).ToList();
        if(IsCallRowsMode){RenderCallRows(shown);}
        var selected=commsList.SelectedItem as CommsItem;
        updatingComms=true;commsList.ItemsSource=shown;
        if(selected!=null&&shown.Contains(selected))commsList.SelectedItem=selected;
        updatingComms=false;
        if(selected!=null&&!shown.Contains(selected)){ResetCommunicationsDetail();AddMeetingCreationControls();}
        SetDateOrderIcon(communicationsLoadedSort,communicationsLoadedOldest);
        communicationsLoadedSort.ToolTip=communicationsLoadedOldest?"Oldest loaded items first":"Newest loaded items first";
        System.Windows.Automation.AutomationProperties.SetName(communicationsLoadedSort,Convert.ToString(communicationsLoadedSort.ToolTip));
        communicationsLoadedSearch.ToolTip="Filter names and content in loaded items only";
        string scope=commsMode=="meetings"?"loaded meetings in the displayed date range":"loaded "+commsMode;
        communicationsLoadedScope.Text=shown.Count+" of "+communicationsLoadedItems.Count+" "+scope;
        commsStatus.Text=communicationsLoadedScope.Text+". Filter and date order apply to loaded items only.";
    }

    private static void SetDateOrderIcon(Button button,bool oldest)
    {
        var icon=new System.Windows.Shapes.Path{Data=System.Windows.Media.Geometry.Parse(oldest?"M12,19 V5 M5,12 L12,5 19,12":"M12,5 V19 M5,12 L12,19 19,12"),Width=18,Height=18,Stretch=System.Windows.Media.Stretch.Uniform,StrokeThickness=1.8,StrokeStartLineCap=System.Windows.Media.PenLineCap.Round,StrokeEndLineCap=System.Windows.Media.PenLineCap.Round,StrokeLineJoin=System.Windows.Media.PenLineJoin.Round};
        icon.SetBinding(System.Windows.Shapes.Shape.StrokeProperty,new System.Windows.Data.Binding("Foreground"){Source=button});button.Content=icon;
        var style=new Style(typeof(Button));style.Setters.Add(new Setter(Control.ForegroundProperty,System.Windows.Media.Brushes.White));style.Setters.Add(new Setter(Control.BackgroundProperty,System.Windows.Media.Brushes.Transparent));style.Setters.Add(new Setter(Control.BorderThicknessProperty,new Thickness(0)));
        var hover=new Trigger{Property=UIElement.IsMouseOverProperty,Value=true};hover.Setters.Add(new Setter(Control.ForegroundProperty,button.FindResource("CompanyBrandBrush")));style.Triggers.Add(hover);button.Style=style;
        var template=new ControlTemplate(typeof(Button));var face=new FrameworkElementFactory(typeof(Border));face.SetValue(Border.BackgroundProperty,System.Windows.Media.Brushes.Transparent);var content=new FrameworkElementFactory(typeof(ContentPresenter));content.SetValue(FrameworkElement.HorizontalAlignmentProperty,HorizontalAlignment.Center);content.SetValue(FrameworkElement.VerticalAlignmentProperty,VerticalAlignment.Center);face.AppendChild(content);template.VisualTree=face;button.Template=template;
    }
}
