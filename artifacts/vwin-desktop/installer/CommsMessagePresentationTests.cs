using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Runtime.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;

internal static class CommsMessagePresentationTests
{
    static int checks;
    static void Require(bool pass,string message){checks++;if(!pass)throw new Exception(message);}
    [STAThread]
    static int Main(string[] args)
    {
        try {
            var assembly=Assembly.LoadFrom(Path.GetFullPath(args[0]));
            Window window;
            using(var stream=assembly.GetManifestResourceStream("GlassWindow.xaml"))window=(Window)XamlReader.Load(stream);
            var messages=window.FindName("CommsMessages") as StackPanel;
            Require(messages!=null,"Chats and channels need individual message cards, not a flattened text transcript.");
            var brand=new SolidColorBrush(Color.FromRgb(16,174,184));
            window.Resources["TranscriptUserBrush"]=brand;
            var method=assembly.GetType("WorkHubDesk").GetMethod("BuildCommsMessageBubble",BindingFlags.Static|BindingFlags.NonPublic);
            Require(method!=null,"Message presentation entry point exists.");
            foreach(var sample in new[]{new{Author=7,Name="Me",Kind="text",Mine=true},new{Author=8,Name="You",Kind="text",Mine=false},new{Author=7,Name="V",Kind="askv_answer",Mine=false}}){
                var row=new Dictionary<string,object>{{"authorUserId",sample.Author},{"authorName",sample.Name},{"kind",sample.Kind},{"body","Synthetic message"},{"createdAt","2026-12-05T12:00:00Z"}};
                var grid=(Grid)method.Invoke(null,new object[]{row,7});messages.Children.Add(grid);
                var card=(Border)grid.Children[0];
                Require(Grid.GetColumn(card)==(sample.Mine?1:0),"Cards reserve the opposite-side inset.");
                Require(card.HorizontalAlignment==HorizontalAlignment.Stretch,"Bubbles fill their allotted width.");
                Require(grid.ColumnDefinitions[sample.Mine?0:1].Width.IsStar&&grid.ColumnDefinitions[sample.Mine?0:1].Width.Value==1&&grid.ColumnDefinitions[sample.Mine?1:0].Width.Value==4,"Both sides use an 80 percent bubble and 20 percent opposite-side indent.");
                Require(sample.Mine?ReferenceEquals(card.Background,brand):!ReferenceEquals(card.Background,brand),"Own cards use current branding and incoming cards use the neutral surface.");
                Require(((TextBlock)((StackPanel)card.Child).Children[1]).Text=="Synthetic message","Body text is retained.");
            }
            messages.Children.Clear();
            var deskType=assembly.GetType("WorkHubDesk");
            var flags=BindingFlags.Instance|BindingFlags.NonPublic;
            var desk=FormatterServices.GetUninitializedObject(deskType);
            deskType.GetField("window",flags).SetValue(desk,window);
            deskType.GetField("commsMessages",flags).SetValue(desk,messages);
            var choices=new StackPanel();
            deskType.GetField("commsChoices",flags).SetValue(desk,choices);
            var itemType=deskType.GetNestedType("CommsItem",BindingFlags.NonPublic);
            var mail=Activator.CreateInstance(itemType,true);
            var account=Activator.CreateInstance(itemType,true);
            var sampleMail=new Dictionary<string,object>{{"text","Synthetic contract https://example.test/contract"},{"attachments",new object[]{new Dictionary<string,object>{{"id","part-1"},{"name","contract.pdf"}}}}};
            deskType.GetMethod("BuildEmailPresentation",flags).Invoke(desk,new object[]{mail,account,sampleMail});
            Require(messages.Visibility==Visibility.Visible,"Actual email detail integration displays the selectable message view.");
            var email=messages.Children[0] as RichTextBox;
            Require(email!=null&&email.IsReadOnly&&email.IsDocumentEnabled,"Email integration uses selectable text with enabled links.");
            email.SelectAll();
            Require(email.Selection.Text.Contains("Synthetic contract"),"Rendered email content can be highlighted for copying.");
            Require(((Button)window.FindName("CommsMessageAttachments")).Visibility==Visibility.Visible,"Email attachment download is exposed in the anchored message header.");
            var selector=(ComboBox)window.FindName("CommsAccount");
            Require(ReferenceEquals(selector.Style,window.FindResource("EmailAccountChoice")),"Email account selector uses its Work Hub themed style.");
            Console.WriteLine("Communications presentation: "+checks+" checks passed; no messages sent or attachments downloaded.");return 0;
        }catch(Exception error){Console.Error.WriteLine(error.InnerException==null?error.Message:error.InnerException.Message);return 1;}
    }
}
