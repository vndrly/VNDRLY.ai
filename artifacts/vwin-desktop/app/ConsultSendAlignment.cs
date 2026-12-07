using System;
using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;

internal sealed partial class WorkHubDesk
{
    private static void CenterOriginalSendText(DependencyObject parent)
    {
        for(var i=0;i<VisualTreeHelper.GetChildrenCount(parent);i++)
        {
            var child=VisualTreeHelper.GetChild(parent,i);var label=child as TextBlock;
            if(label==null){CenterOriginalSendText(child);continue;}
            if(label.Text!="Send")continue;
            var text=new FormattedText(label.Text,CultureInfo.CurrentUICulture,label.FlowDirection,new Typeface(label.FontFamily,label.FontStyle,label.FontWeight,label.FontStretch),label.FontSize,Brushes.White);
            var ink=text.BuildGeometry(new Point(0,0)).Bounds;
            label.RenderTransform=new TranslateTransform((label.ActualWidth-ink.Width)/2-ink.Left,(label.ActualHeight-ink.Height)/2-ink.Top);
        }
    }
}
