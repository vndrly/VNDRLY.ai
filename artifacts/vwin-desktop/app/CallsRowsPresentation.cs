using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;

internal sealed partial class WorkHubDesk
{
    private ScrollViewer callRowsScroll;
    private StackPanel callRowsPanel;
    private readonly Dictionary<string,StackPanel> callRowDetails=new Dictionary<string,StackPanel>();
    private readonly List<Tuple<CommsItem,Border>> callRowPulses=new List<Tuple<CommsItem,Border>>();
    private readonly Dictionary<int,List<Polygon>> callFavoriteStars=new Dictionary<int,List<Polygon>>();
    private readonly HashSet<int> callFavorites=new HashSet<int>();
    private string expandedCallRow;
    private bool callFavoritesReady,callFavoriteSaving,callRowsCreation;
    private bool IsCallRowsMode {get{return !callRowsCreation&&(commsMode=="calls"||commsMode=="missed"||commsMode=="voicemail");}}
    private int CallContact(CommsItem item){return item.IsVoicemailItem?WorkHubApi.Number(item.Fields,"senderUserId"):WorkHubApi.Number(item.Fields,item.IsOutgoingCall?"recipientUserId":"callerUserId");}
    private string CallKind(CommsItem item){return item.IsVoicemailItem?"Voicemail":WorkHubApi.Text(item.Fields,"status")=="voicemail"?"Voicemail":item.IsOutgoingCall?"Outgoing":new[]{"missed","declined","busy","unavailable"}.Contains(WorkHubApi.Text(item.Fields,"status"))?"Missed":"Incoming";}

    private void ConfigureCallRowsLayout(bool creation=false)
    {
        callRowsCreation=creation;var pane=Find<Grid>("CommsListPane");var calls=IsCallRowsMode;
        if(callRowsScroll==null){callRowsPanel=new StackPanel();callRowsScroll=new ScrollViewer{Content=callRowsPanel,VerticalScrollBarVisibility=ScrollBarVisibility.Auto,HorizontalScrollBarVisibility=ScrollBarVisibility.Disabled};AutomationProperties.SetName(callRowsScroll,"Call log");Grid.SetRow(callRowsScroll,1);pane.Children.Add(callRowsScroll);}
        Grid.SetColumnSpan(pane,calls?3:1);pane.Margin=new Thickness(0,0,calls?0:8,0);
        commsList.Visibility=calls?Visibility.Collapsed:Visibility.Visible;callRowsScroll.Visibility=calls?Visibility.Visible:Visibility.Collapsed;
        Find<Grid>("CommsDetailHost").Visibility=calls?Visibility.Collapsed:Visibility.Visible;
        Find<GridSplitter>("CommsDivider").Visibility=calls?Visibility.Collapsed:Visibility.Visible;
        if(!calls){expandedCallRow=null;callRowPulses.Clear();}
    }

    private async Task ReadCallRowFavorites()
    {
        var session=desktopSession;callFavoritesReady=false;callFavorites.Clear();
        try{var settings=await api.CommunicationsRead("calls/settings");if(!ReferenceEquals(session,desktopSession))return;SetCallFavorites(settings);}
        catch(HttpRequestException){}catch(WorkHubRequestException){}catch(InvalidOperationException){}
    }
    private void SetCallFavorites(Dictionary<string,object> settings)
    {
        callFavorites.Clear();var rows=WorkHubApi.Get(settings,"speedDial") as IEnumerable;
        if(rows!=null)foreach(var entry in rows){int id;if(int.TryParse(Convert.ToString(entry),out id)&&id>0)callFavorites.Add(id);}
        callFavoritesReady=true;
    }
    private Button CallRowAction(string name,string geometry,Func<Task> action)
    {
        var icon=new Path{Data=Geometry.Parse(geometry),Width=18,Height=18,Stretch=Stretch.Uniform,StrokeThickness=1.7,StrokeStartLineCap=PenLineCap.Round,StrokeEndLineCap=PenLineCap.Round,StrokeLineJoin=PenLineJoin.Round};icon.SetResourceReference(Shape.StrokeProperty,"CompanyBrandBrush");
        var button=CallRowPlainButton(icon,name);button.Width=30;button.Height=30;
        button.Click+=async(sender,args)=>{args.Handled=true;await Run(action);};return button;
    }
    private Button CallRowPlainButton(object content,string name)
    {
        var button=new Button{Content=content,ToolTip=name,Cursor=Cursors.Hand,Padding=new Thickness(0),MinHeight=0,Background=Brushes.Transparent,Foreground=commsList.Foreground,HorizontalContentAlignment=HorizontalAlignment.Left,VerticalContentAlignment=VerticalAlignment.Center};
        var template=new ControlTemplate(typeof(Button));var face=new FrameworkElementFactory(typeof(Border));face.SetValue(Border.BackgroundProperty,Brushes.Transparent);var presenter=new FrameworkElementFactory(typeof(ContentPresenter));presenter.SetValue(FrameworkElement.VerticalAlignmentProperty,VerticalAlignment.Center);face.AppendChild(presenter);template.VisualTree=face;button.Template=template;AutomationProperties.SetName(button,name);return button;
    }

    private void RenderCallRows(List<CommsItem> items)
    {
        if(callRowsPanel==null)return;StopVoicemail();ClearAvailableTranscript();expandedCallRow=null;callRowsPanel.Children.Clear();callRowDetails.Clear();callRowPulses.Clear();callFavoriteStars.Clear();
        foreach(var item in items){
            var card=new StackPanel();var row=new Grid{MinHeight=42,Margin=new Thickness(8,0,8,0)};
            foreach(var width in new[]{new GridLength(90),new GridLength(28),new GridLength(1,GridUnitType.Star),GridLength.Auto,new GridLength(30),new GridLength(30),new GridLength(30)})row.ColumnDefinitions.Add(new ColumnDefinition{Width=width});
            var kind=new TextBlock{Text=CallKind(item),VerticalAlignment=VerticalAlignment.Center,FontWeight=FontWeights.SemiBold};row.Children.Add(kind);
            var contact=CallContact(item);var star=new Polygon{Points=new PointCollection(new[]{new Point(12,2),new Point(15,8.5),new Point(22,9.5),new Point(17,14.5),new Point(18,22),new Point(12,18.5),new Point(6,22),new Point(7,14.5),new Point(2,9.5),new Point(9,8.5)}),Width=16,Height=16,Stretch=Stretch.Uniform,StrokeThickness=1.5};star.SetResourceReference(Shape.StrokeProperty,"CompanyBrandBrush");star.Fill=callFavorites.Contains(contact)?(Brush)window.FindResource("CompanyBrandBrush"):Brushes.Transparent;
            List<Polygon> stars;if(!callFavoriteStars.TryGetValue(contact,out stars)){stars=new List<Polygon>();callFavoriteStars[contact]=stars;}stars.Add(star);
            var favorite=CallRowPlainButton(star,"Favorite "+item.Title);favorite.Width=24;favorite.Height=30;favorite.IsEnabled=contact>0&&callFavoritesReady;Grid.SetColumn(favorite,1);row.Children.Add(favorite);
            favorite.Click+=async(sender,args)=>{args.Handled=true;if(callFavoriteSaving)return;var session=desktopSession;var saved=!callFavorites.Contains(contact);callFavoriteSaving=true;try{var settings=await api.StaffingSave("work-hub/calls/settings",new{speedDialContact=new{id=contact,saved}},HttpMethod.Put);if(!ReferenceEquals(session,desktopSession))return;SetCallFavorites(settings);foreach(var pair in callFavoriteStars)foreach(var shape in pair.Value)shape.Fill=callFavorites.Contains(pair.Key)?(Brush)window.FindResource("CompanyBrandBrush"):Brushes.Transparent;}catch(Exception error){commsStatus.Text="Favorite was not saved. "+error.Message;}finally{callFavoriteSaving=false;}};
            var name=CallRowPlainButton(new TextBlock{Text=item.Title,FontWeight=FontWeights.SemiBold,TextTrimming=TextTrimming.CharacterEllipsis},"Call history with "+item.Title);name.Margin=new Thickness(4,0,12,0);Grid.SetColumn(name,2);row.Children.Add(name);name.Click+=(sender,args)=>{args.Handled=true;ExpandCallRow(item,null);};
            var date=new TextBlock{Text=ReadTime(item.Fields,"createdAt"),FontSize=12,Foreground=new SolidColorBrush(Color.FromRgb(196,208,222)),VerticalAlignment=VerticalAlignment.Center,Margin=new Thickness(0,0,14,0)};Grid.SetColumn(date,3);row.Children.Add(date);
            if(item.IsVoicemailItem){var play=CallRowAction("Listen to voicemail from "+item.Title,"M5,3 L19,12 5,21 Z",()=>{ExpandCallRow(item,item);return Task.FromResult(false);});Grid.SetColumn(play,4);row.Children.Add(play);}
            var callback=CallRowAction("Call back "+item.Title,"M4,2 L8,2 10,7 7,9 Q10,15 15,17 L17,14 22,16 22,20 Q10,24 2,8 Z M14,2 H22 V10 M22,2 L14,10",async()=>{ExpandCallRow(item,null);StopVoicemail();await DialNativeCall(item.Title,contact);});callback.IsEnabled=contact>0;Grid.SetColumn(callback,5);row.Children.Add(callback);
            var leave=CallRowAction("Leave voicemail for "+item.Title,"M8,3 A4,4 0 0 1 16,3 V11 A4,4 0 0 1 8,11 Z M5,10 V12 A7,7 0 0 0 19,12 V10 M12,19 V23 M8,23 H16",()=>OpenCallVoicemail(item,contact));leave.IsEnabled=contact>0;Grid.SetColumn(leave,6);row.Children.Add(leave);
            card.Children.Add(row);var details=new StackPanel{Visibility=Visibility.Collapsed,Margin=new Thickness(18,0,12,10)};card.Children.Add(details);callRowDetails[item.Id]=details;
            var border=new Border{Child=card,BorderThickness=new Thickness(0,0,0,1),BorderBrush=new SolidColorBrush(Color.FromArgb(65,196,208,222))};callRowsPanel.Children.Add(border);if(item.IsVoicemailItem)callRowPulses.Add(Tuple.Create(item,border));
        }
        if(items.Count==0)callRowsPanel.Children.Add(new TextBlock{Text="No calls in this view.",Margin=new Thickness(12)});
    }

    private void ExpandCallRow(CommsItem row,CommsItem voicemail)
    {
        ConfigureCallRowsLayout();StackPanel panel;if(!callRowDetails.TryGetValue(row.Id,out panel))return;
        bool closing=expandedCallRow==row.Id&&voicemail==null&&panel.IsVisible;StopVoicemail();ClearAvailableTranscript();
        foreach(var details in callRowDetails.Values){details.Children.Clear();details.Visibility=Visibility.Collapsed;}expandedCallRow=closing?null:row.Id;if(closing)return;
        panel.Visibility=Visibility.Visible;updatingComms=true;commsList.SelectedItem=voicemail??row;updatingComms=false;
        if(voicemail!=null){BuildVoicemailPresentation(voicemail,panel);AddAvailableTranscriptControls(voicemail,panel);}
        if(nativeCallId!=null)AddCallLogActions(row,panel);
        var history=new StackPanel();var contact=CallContact(row);
        foreach(var entry in communicationsLoadedItems.Where(x=>CallContact(x)==contact).OrderByDescending(x=>{DateTimeOffset at;return DateTimeOffset.TryParse(WorkHubApi.Text(x.Fields,"createdAt"),out at)?at:DateTimeOffset.MinValue;})){
            var line=new DockPanel{MinHeight=35,LastChildFill=true};var date=new TextBlock{Text=ReadTime(entry.Fields,"createdAt"),FontSize=12,VerticalAlignment=VerticalAlignment.Center,HorizontalAlignment=HorizontalAlignment.Right};DockPanel.SetDock(date,Dock.Right);line.Children.Add(date);
            if(entry.IsVoicemailItem){var play=CallRowAction("Listen to voicemail from "+entry.Title,"M5,3 L19,12 5,21 Z",()=>{ExpandCallRow(row,entry);return Task.FromResult(false);});DockPanel.SetDock(play,Dock.Right);line.Children.Add(play);}
            line.Children.Add(new TextBlock{Text=CallKind(entry),VerticalAlignment=VerticalAlignment.Center});history.Children.Add(new Border{Child=line,BorderThickness=new Thickness(0,0,0,1),BorderBrush=new SolidColorBrush(Color.FromArgb(45,196,208,222))});
        }
        panel.Children.Add(new ScrollViewer{Content=history,MaxHeight=240,VerticalScrollBarVisibility=ScrollBarVisibility.Auto});
    }
    private void PulseCallRowsUnread(){if(IsCallRowsMode)foreach(var pair in callRowPulses)if(string.IsNullOrEmpty(WorkHubApi.Text(pair.Item1.Fields,"readAt")))PulseUnreadControl(pair.Item2);}
}
