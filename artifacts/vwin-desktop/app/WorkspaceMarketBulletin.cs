using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;

internal sealed partial class WorkHubDesk
{
    private int marketBulletinVersion;
    private string MarketBulletinDismissalFile()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"VNDRLY","VWin","market-bulletin-"+WorkHubApi.Number(desktopSession,"userId")+"-"+WorkHubApi.Number(desktopSession,"vendorId")+"-"+WorkHubApi.Number(desktopSession,"partnerId")+".txt");
    }
    private bool MarketBulletinDismissed()
    {
        try{return File.Exists(MarketBulletinDismissalFile())&&File.ReadAllText(MarketBulletinDismissalFile())==DateTime.Today.ToString("yyyy-MM-dd");}
        catch(IOException){return false;}catch(UnauthorizedAccessException){return false;}
    }
    private void DismissMarketBulletin()
    {
        ++marketBulletinVersion;Find<Panel>("WorkspaceMarketBulletin").Children.Clear();
        try{var file=MarketBulletinDismissalFile();Directory.CreateDirectory(Path.GetDirectoryName(file));File.WriteAllText(file,DateTime.Today.ToString("yyyy-MM-dd"));}
        catch(IOException){}catch(UnauthorizedAccessException){}
    }
    private async void RefreshMarketBulletin(bool force=false)
    {
        var host=Find<Panel>("WorkspaceMarketBulletin");var version=++marketBulletinVersion;var session=desktopSession;
        host.Children.Clear();if(session==null||(!force&&MarketBulletinDismissed()))return;
        var content=new StackPanel{Margin=new Thickness(16)};
        var card=new Border{Child=content,CornerRadius=new CornerRadius(12),BorderThickness=new Thickness(1),Margin=new Thickness(0,0,0,12)};
        card.SetResourceReference(Border.BorderBrushProperty,"CompanyBrandBrush");card.SetResourceReference(Border.BackgroundProperty,"WindowControlsBackground");host.Children.Add(card);
        var header=new DockPanel();content.Children.Add(header);
        var close=BulletinIcon("M2,2 L14,14 M14,2 L2,14","Dismiss daily market bulletin",DismissMarketBulletin);DockPanel.SetDock(close,Dock.Right);header.Children.Add(close);
        var refresh=BulletinIcon("M14,6 A6,6 0 1 0 14,11 M10,6 H15 V1","Refresh daily market bulletin",()=>RefreshMarketBulletin(true));DockPanel.SetDock(refresh,Dock.Right);header.Children.Add(refresh);
        header.Children.Add(new TextBlock{Text="Daily market bulletin",FontSize=18,FontWeight=FontWeights.SemiBold,VerticalAlignment=VerticalAlignment.Center});
        content.Children.Add(new TextBlock{Text=DateTime.Today.ToString("dddd, MMMM d, yyyy"),Opacity=.75,Margin=new Thickness(0,4,0,12)});
        var quotes=new StackPanel();content.Children.Add(quotes);quotes.Children.Add(new TextBlock{Text="Loading market prices…"});
        try
        {
            var feed=await api.MarketBulletin();
            if(closed||version!=marketBulletinVersion||!ReferenceEquals(session,desktopSession))return;
            quotes.Children.Clear();
            var symbols=new[]{"DOW","NASDAQ","WTI","BRENT","WCS"};var labels=new[]{"DOW","NASDAQ","Light Sweet (WTI)","Brent","Heavy Crude (WCS)"};
            var rows=WorkHubApi.Rows(feed,"quotes").ToArray();
            for(var i=0;i<symbols.Length;i++)
            {
                var quote=rows.FirstOrDefault(row=>WorkHubApi.Text(row,"symbol")==symbols[i]);var line=new Grid{Margin=new Thickness(0,5,0,5)};
                line.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(170)});line.ColumnDefinitions.Add(new ColumnDefinition{Width=new GridLength(150)});line.ColumnDefinitions.Add(new ColumnDefinition());
                line.Children.Add(new TextBlock{Text=labels[i],FontWeight=FontWeights.SemiBold});
                var price=quote==null?null:WorkHubApi.Get(quote,"price");double number;var valid=price!=null&&double.TryParse(Convert.ToString(price,CultureInfo.InvariantCulture),NumberStyles.Float,CultureInfo.InvariantCulture,out number);
                var value=new TextBlock{Text=valid?(i<2?"":"$")+Convert.ToDouble(price,CultureInfo.InvariantCulture).ToString("N2",CultureInfo.GetCultureInfo("en-US"))+(i<2?"":"/bbl"):"Unavailable"};Grid.SetColumn(value,1);line.Children.Add(value);
                var change=quote==null?null:WorkHubApi.Get(quote,"change");var percent=quote==null?null:WorkHubApi.Get(quote,"percent");
                var details=new TextBlock{Text=(valid&&change!=null&&percent!=null?Convert.ToDouble(change).ToString("+0.00;-0.00;0.00",CultureInfo.InvariantCulture)+" ("+Convert.ToDouble(percent).ToString("+0.00;-0.00;0.00",CultureInfo.InvariantCulture)+"%) · ":"")+(quote==null?"Feed unavailable":WorkHubApi.Text(quote,"note"))+ (quote==null||WorkHubApi.Text(quote,"asOf")==""?"":" · "+WorkHubApi.Text(quote,"asOf")),TextWrapping=TextWrapping.Wrap,Opacity=.8};Grid.SetColumn(details,2);line.Children.Add(details);quotes.Children.Add(line);
            }
            content.Children.Add(new TextBlock{Text="Refreshed "+DateTime.Now.ToString("t")+" · Prices reflect each source’s available reporting period.",Opacity=.65,Margin=new Thickness(0,10,0,0),TextWrapping=TextWrapping.Wrap});
        }
        catch(Exception){if(version==marketBulletinVersion&&ReferenceEquals(session,desktopSession)){quotes.Children.Clear();quotes.Children.Add(new TextBlock{Text="Market prices unavailable. Refresh to try again."});}}
    }
    private Button BulletinIcon(string geometry,string label,Action action)
    {
        var button=new Button{Width=30,Height=30,ToolTip=label,Background=Brushes.Transparent,Foreground=Brushes.White,BorderThickness=new Thickness(0),Cursor=System.Windows.Input.Cursors.Hand};
        var icon=new System.Windows.Shapes.Path{Data=Geometry.Parse(geometry),Width=14,Height=14,Stretch=Stretch.Uniform,StrokeThickness=1.7};icon.SetBinding(System.Windows.Shapes.Shape.StrokeProperty,new System.Windows.Data.Binding("Foreground"){Source=button});button.Content=icon;
        var template=new ControlTemplate(typeof(Button));var presenter=new FrameworkElementFactory(typeof(ContentPresenter));presenter.SetValue(FrameworkElement.HorizontalAlignmentProperty,HorizontalAlignment.Center);presenter.SetValue(FrameworkElement.VerticalAlignmentProperty,VerticalAlignment.Center);template.VisualTree=presenter;button.Template=template;
        button.MouseEnter+=(s,e)=>button.SetResourceReference(Control.ForegroundProperty,"CompanyBrandBrush");button.MouseLeave+=(s,e)=>button.Foreground=Brushes.White;button.Click+=(s,e)=>action();System.Windows.Automation.AutomationProperties.SetName(button,label);return button;
    }
}
