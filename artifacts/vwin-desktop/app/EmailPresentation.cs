using System;
using System.IO;
using System.Net;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Media;

// No browser/HTML engine: message content cannot run scripts or request remote images.
internal static class EmailPresentation
{
    private static string Replace(string value,string pattern,MatchEvaluator evaluator)
    { return Regex.Replace(value,pattern,evaluator,RegexOptions.IgnoreCase|RegexOptions.Singleline,TimeSpan.FromSeconds(2)); }

    internal static string ReadableText(string source)
    {
        source=source??"";
        // Only treat recognizable HTML as markup; retain ordinary <address> text.
        if(!Regex.IsMatch(source,@"</?(?:html|body|div|p|br|a|table|span|script|style)\b",RegexOptions.IgnoreCase))return source;
        source=Replace(source,@"<(script|style|head|iframe|object)\b[^>]*>.*?</\1\s*>",m=>"");
        source=Replace(source,@"<a\b[^>]*\bhref\s*=\s*(?:""([^""]*)""|'([^']*)'|([^\s>]+))[^>]*>(.*?)</a\s*>",m=>{
            var target=WebUtility.HtmlDecode(m.Groups[1].Success?m.Groups[1].Value:m.Groups[2].Success?m.Groups[2].Value:m.Groups[3].Value);
            var label=Replace(m.Groups[4].Value,@"<[^>]*>",x=>"");
            Uri link;return TryLink(target,out link)?label+" ("+target+")":label;
        });
        source=Replace(source,@"</(?:p|div|li|tr|h[1-6])\s*>|<br\s*/?>",m=>"\n");
        source=Replace(source,@"<[^>]*>",m=>"");
        return WebUtility.HtmlDecode(source).Replace('\u00a0',' ');
    }

    internal static bool TryLink(string text,out Uri uri)
    {
        if(!Uri.TryCreate(text,UriKind.Absolute,out uri))return false;
        return ((uri.Scheme=="https"||uri.Scheme=="http")&&!string.IsNullOrEmpty(uri.Host)&&string.IsNullOrEmpty(uri.UserInfo))||
            (uri.Scheme=="mailto"&&!text.Contains("\r")&&!text.Contains("\n"));
    }

    internal static void CopyLink(string target,Action<string> copy)
    { try { copy(target); } catch(System.Runtime.InteropServices.ExternalException) { } }

    private static int Count(string text,char value) { int count=0;foreach(var c in text)if(c==value)count++;return count; }

    internal static RichTextBox Build(string body,Action<Uri> openLink)
    {
        var text=ReadableText(body);
        var paragraph=new Paragraph { Margin=new Thickness(0) };
        int offset=0;
        foreach(Match match in Regex.Matches(text,@"(?:https?://|mailto:)[^\s<>""']+",RegexOptions.IgnoreCase,TimeSpan.FromSeconds(2)))
        {
            var target=match.Value.TrimEnd('.',',',';');
            foreach(var pair in new[]{new[]{'(',')'},new[]{'[',']'},new[]{'{','}'}})
                while(target.EndsWith(pair[1].ToString(),StringComparison.Ordinal) &&
                    Count(target,pair[1])>Count(target,pair[0]))target=target.Substring(0,target.Length-1);
            Uri uri;if(!TryLink(target,out uri))continue;
            paragraph.Inlines.Add(new Run(text.Substring(offset,match.Index-offset)));
            var hyperlink=new Hyperlink(new Run(target)) { NavigateUri=uri,ToolTip=target };
            hyperlink.RequestNavigate+=(sender,args)=>{args.Handled=true;if(openLink!=null)openLink(args.Uri);};
            var menu=new ContextMenu();
            var copy=new MenuItem { Header="Copy link" };
            copy.Click+=(sender,args)=>CopyLink(target,Clipboard.SetText);
            menu.Items.Add(copy);hyperlink.ContextMenu=menu;
            paragraph.Inlines.Add(hyperlink);offset=match.Index+target.Length;
        }
        paragraph.Inlines.Add(new Run(text.Substring(offset)));
        var view=new RichTextBox { IsReadOnly=true,IsDocumentEnabled=true,BorderThickness=new Thickness(0),
            Background=Brushes.Transparent,Padding=new Thickness(0),Document=new FlowDocument(paragraph) { PagePadding=new Thickness(0) },
            VerticalScrollBarVisibility=ScrollBarVisibility.Auto,HorizontalScrollBarVisibility=ScrollBarVisibility.Disabled };
        view.Foreground=Brushes.White;
        return view;
    }

    internal static string AttachmentPath(string account,string message,string attachment)
    {
        if(string.IsNullOrWhiteSpace(account)||string.IsNullOrWhiteSpace(message)||string.IsNullOrWhiteSpace(attachment))
            throw new ArgumentException("Attachment identifiers are required.");
        return "connectors/accounts/"+Uri.EscapeDataString(account)+"/messages/"+Uri.EscapeDataString(message)+"/attachments/"+Uri.EscapeDataString(attachment);
    }

    internal static byte[] DecodeAttachment(string data)
    {
        if(data!=null && data.Length>6990508)throw new InvalidOperationException("Attachments must be 5 MB or smaller.");
        if(string.IsNullOrEmpty(data))throw new InvalidOperationException("This attachment is empty or unavailable.");
        var bytes=Convert.FromBase64String(data);
        if(bytes.Length>5*1024*1024)throw new InvalidOperationException("Attachments must be 5 MB or smaller.");
        return bytes;
    }

    internal static string SafeFileName(string name)
    {
        name=name??"attachment";
        foreach(var c in Path.GetInvalidFileNameChars())name=name.Replace(c,'_');
        name=name.Trim().TrimEnd('.');
        if(name.Length==0)name="attachment";
        if(Regex.IsMatch(name,@"^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)",RegexOptions.IgnoreCase))name="attachment-"+name;
        var extension=Path.GetExtension(name);
        if(extension.Length>20)extension="";
        return name.Length>180?name.Substring(0,180-extension.Length)+extension:name;
    }
}
