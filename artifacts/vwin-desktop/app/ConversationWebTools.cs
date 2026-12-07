using System;
using System.IO;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Media;
using Shape=System.Windows.Shapes.Shape;
using IconPath=System.Windows.Shapes.Path;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

internal sealed partial class WorkHubDesk
{
    private WebView2CompositionControl conversationWebTools;
    private int conversationWebGeneration;

    private void InitializeConversationWebTools()
    {
        var toolbar=Find<WrapPanel>("CommsConversationTools");
        var names=new[]{"Back to chat", "People", "Download transcript (.txt)", "Files", "Notes", "Receipts"};
        var tools=new[]{"back", "people", "transcript", "shared", "notes", "receipts"};
        var paths=new[]{"M10,2 L2,10 10,18 M2,10 H22","M8,3 A3,3 0 1 1 8,9 A3,3 0 1 1 8,3 M2,17 V15 Q2,11 8,11 Q14,11 14,15 V17 M14,4 Q20,7 15,10 M17,12 Q21,13 21,17", "M10,2 V14 M5,9 L10,14 15,9 M2,15 V20 H18 V15", "M1,5 H8 L10,8 H21 V20 H1 Z", "M3,2 H18 V21 H3 Z M6,7 H15 M6,11 H15 M6,15 H13", "M4,2 L6,4 8,2 10,4 12,2 14,4 16,2 18,4 V22 L16,20 14,22 12,20 10,22 8,20 6,22 4,20 Z M7,8 H15 M7,12 H15 M7,16 H12"};
        for(var i=0;i<names.Length;i++)
        {
            var tool=tools[i];
            var icon=new IconPath {Data=Geometry.Parse(paths[i]),StrokeThickness=1.5,Width=18,Height=18,Stretch=Stretch.Uniform};
            icon.Stroke=Brushes.LightGray;
            var button=new Button {Content=icon,ToolTip=names[i],Width=28,Height=28,MinHeight=0,Padding=new Thickness(0),Margin=new Thickness(0,0,4,4),Cursor=System.Windows.Input.Cursors.Hand};
            var template=new ControlTemplate(typeof(Button));
            var face=new FrameworkElementFactory(typeof(Border));face.SetValue(Border.BackgroundProperty,Brushes.Transparent);
            var presenter=new FrameworkElementFactory(typeof(ContentPresenter));presenter.SetValue(FrameworkElement.HorizontalAlignmentProperty,HorizontalAlignment.Center);presenter.SetValue(FrameworkElement.VerticalAlignmentProperty,VerticalAlignment.Center);
            face.AppendChild(presenter);template.VisualTree=face;button.Template=template;
            AutomationProperties.SetName(button,names[i]);
            button.Click+=async(sender,args)=>await Run(async()=>{if(tool=="back"){CloseConversationWebTools();var selected=commsList.SelectedItem as CommsItem;if(selected!=null)await LoadCommunicationsItem(selected);}else if(tool=="people")await OpenNativeConversationPeople();else if(tool=="shared")await OpenNativeConversationLibrary();else await OpenConversationWebTools(tool);});
            toolbar.Children.Add(button);
        }
        Bind("CommsAddAttachment",()=>OpenConversationWebTools("attachment"));
    }

    private void CloseConversationWebTools()
    {
        ++conversationWebGeneration;
        if(conversationWebTools==null)return;
        Find<Grid>("CommsDetailHost").Children.Remove(conversationWebTools);
        conversationWebTools.Dispose();conversationWebTools=null;
        Find<FrameworkElement>("CommsNativeDetailHeader").Visibility=Visibility.Visible;
        Find<FrameworkElement>("CommsNativeDetailScroll").Visibility=Visibility.Visible;
        Find<WrapPanel>("CommsConversationTools").Visibility=ConversationMode?Visibility.Visible:Visibility.Collapsed;
    }

    private async Task OpenConversationWebTools(string tool)
    {
        var item=commsList.SelectedItem as CommsItem;
        var session=desktopSession;
        if(!ConversationMode || item==null || session==null || !IsId(item.Id))return;
        if(conversationSubmissions.ContainsKey(GateOperationJournal.Scope(session)+":"+item.Id))
        { commsStatus.Text="Retry the pending Submit before opening conversation tools.";return; }
        CloseConversationWebTools();
        var generation=conversationWebGeneration;
        var view=new WebView2CompositionControl {AllowExternalDrop=false,DefaultBackgroundColor=System.Drawing.Color.Transparent,Visibility=Visibility.Hidden};
        conversationWebTools=view;
        Grid.SetRowSpan(view,2);Panel.SetZIndex(view,10);
        Find<Grid>("CommsDetailHost").Children.Add(view);
        try
        {
            var folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"VNDRLY","VWIN-WebWorkspace");
#if VWIN_TEST
            folder=Path.Combine(Environment.GetEnvironmentVariable("VWIN_TEST_SESSION_DIRECTORY"),"WebWorkspace");
#endif
            var environment=await CoreWebView2Environment.CreateAsync(null,folder);
            await view.EnsureCoreWebView2Async(environment);
            if(generation!=conversationWebGeneration || !ReferenceEquals(session,desktopSession))return;
            var browser=view.CoreWebView2;
            browser.Settings.AreDevToolsEnabled=false;browser.Settings.AreHostObjectsAllowed=false;
            browser.NewWindowRequested+=(sender,args)=>args.Handled=true;
            browser.NavigationStarting+=(sender,args)=>
            {
                Uri destination;
                if(!Uri.TryCreate(args.Uri,UriKind.Absolute,out destination) || !IsVndrlyWebUri(destination)){args.Cancel=true;return;}
                if(destination.AbsolutePath=="/work-hub/chat")
                {
                    args.Cancel=true;
                    browser.Navigate(new Uri(WebOrigin,"/work-hub/conversation-bridge"+destination.Query).AbsoluteUri);
                }
                else if(destination.AbsolutePath!="/work-hub/conversation-bridge" && !destination.AbsolutePath.StartsWith("/api/work-hub/",StringComparison.Ordinal))args.Cancel=true;
            };
            var controlBrush=window.TryFindResource("GlassButtonBackground") as SolidColorBrush;
            var controlColor=controlBrush==null?System.Windows.Media.Color.FromArgb(128,39,70,95):controlBrush.Color;
            var cssColor=string.Format(System.Globalization.CultureInfo.InvariantCulture,"rgba({0},{1},{2},{3})",controlColor.R,controlColor.G,controlColor.B,controlColor.A/255.0);
            await browser.AddScriptToExecuteOnDocumentCreatedAsync(ConversationDesktopPresentation.Script.Replace("rgba(39,70,95,.5)",cssColor));
            var cookie=browser.CookieManager.CreateCookie("vndrly_session",api.EmbeddedSessionToken,WebOrigin.Host,"/");
            cookie.IsHttpOnly=true;cookie.IsSecure=WebOrigin.Scheme=="https";browser.CookieManager.AddOrUpdateCookie(cookie);
            var ready=new TaskCompletionSource<bool>();
            browser.WebMessageReceived+=(sender,args)=>
            {
                Uri source;
                if(generation!=conversationWebGeneration || !ReferenceEquals(session,desktopSession) || !Uri.TryCreate(args.Source,UriKind.Absolute,out source) || !IsVndrlyWebUri(source) || source.AbsolutePath!="/work-hub/conversation-bridge")return;
                try
                {
                    var message=new JavaScriptSerializer().DeserializeObject(args.WebMessageAsJson) as System.Collections.Generic.Dictionary<string,object>;
                    if(WorkHubApi.Text(message,"channel")!=item.Id)return;
                    if(WorkHubApi.Text(message,"type")=="conversation-close")
                    { window.Dispatcher.InvokeAsync((Action)(async()=>{CloseConversationWebTools();await LoadCommunicationsItem(item);})); }
                    else if(WorkHubApi.Text(message,"type")=="conversation-native-tool")
                    {var target=WorkHubApi.Text(message,"tool");window.Dispatcher.InvokeAsync((Action)(async()=>{if(target=="people")await Run(OpenNativeConversationPeople);else if(target=="shared")await Run(OpenNativeConversationLibrary);}));}
                    else if(WorkHubApi.Text(message,"type")=="conversation-ready")
                    {
                        browser.PostWebMessageAsJson(new JavaScriptSerializer().Serialize(new {type="conversation-draft",channel=item.Id,body=commsDraft.Text}));
                        ready.TrySetResult(true);
                    }
                    else if(WorkHubApi.Text(message,"type")=="conversation-draft-changed")commsDraft.Text=WorkHubApi.Text(message,"body");
                    else if(WorkHubApi.Text(message,"type")=="conversation-title-changed")
                    {
                        var name=WorkHubApi.Text(message,"name");
                        if(!string.IsNullOrWhiteSpace(name) && name.Length<=120)
                        {item.Title=name;item.Fields["name"]=name;commsTitle.Text=name;}
                    }
                }
                catch(ArgumentException){}
            };
            browser.Navigate(new Uri(WebOrigin,"/work-hub/conversation-bridge?channel="+Uri.EscapeDataString(item.Id)+"&conversationTool="+Uri.EscapeDataString(tool)).AbsoluteUri);
            if(await Task.WhenAny(ready.Task,Task.Delay(TimeSpan.FromSeconds(20)))!=ready.Task)throw new InvalidOperationException("Conversation tools did not load. Your native history and draft remain available.");
            if(generation!=conversationWebGeneration || !ReferenceEquals(session,desktopSession) || commsList.SelectedItem!=item)return;
            view.Visibility=Visibility.Visible;
            Find<FrameworkElement>("CommsNativeDetailHeader").Visibility=Visibility.Collapsed;
            Find<FrameworkElement>("CommsNativeDetailScroll").Visibility=Visibility.Collapsed;
            Find<WrapPanel>("CommsConversationTools").Visibility=Visibility.Collapsed;
            commsCompose.Visibility=reviewComms.Visibility=Visibility.Collapsed;
            commsStatus.Text="";
        }
        catch(Exception)
        {
            if(generation!=conversationWebGeneration)return;
            CloseConversationWebTools();
            commsStatus.Text="Conversation tools could not load. Your native history and draft remain available. Try again.";
        }
    }
}
