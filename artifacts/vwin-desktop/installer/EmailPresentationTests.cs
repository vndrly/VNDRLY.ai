using System;
using System.IO;
using System.Linq;
using System.Windows.Controls;
using System.Windows.Documents;
internal static class EmailPresentationTests
{
    static int checks;
    static void Check(bool ok,string name){checks++;if(!ok)throw new Exception(name);}
    [STAThread] static int Main(){try{
        var text=EmailPresentation.ReadableText("<style>x{}</style><p>Hello &amp; welcome</p><a href='https://example.test/contract?a=1&amp;b=2'>View contract</a><script>bad()</script><img src='https://tracking.test/pixel'>");
        Check(text.Contains("Hello & welcome"),"Readable HTML text");
        Check(text.Contains("https://example.test/contract?a=1&b=2"),"Preserve hidden anchor destination");
        Check(!text.Contains("bad()")&&!text.Contains("tracking.test")&&!text.Contains("x{}"),"Discard executable and remote content");
        Check(EmailPresentation.ReadableText("Send <person@example.test> a note") == "Send <person@example.test> a note","Plain text angle brackets survive");
        Uri uri;Check(!EmailPresentation.TryLink("javascript:alert(1)",out uri),"Reject executable schemes");
        Check(!EmailPresentation.TryLink("file:///C:/secret",out uri),"Reject local files");
        var view=EmailPresentation.Build("Open https://example.test/doc and mailto:help@example.test",u=>{});
        Check(view.IsReadOnly&&view.IsDocumentEnabled,"Selectable read-only message");
        view.SelectAll();
        Check(view.Selection.Text.Contains("Open https://example.test/doc"),"Email contents can be selected for copying, including link text");
        Check(view.IsHitTestVisible&&view.Focusable,"Mouse and keyboard can enter the email text view");
        Check(view.Document.Blocks.OfType<Paragraph>().SelectMany(p=>p.Inlines.OfType<Hyperlink>()).Count()==2,"Clickable web and email links");
        Check(EmailPresentation.AttachmentPath("a/b","m?x","part:1")=="connectors/accounts/a%2Fb/messages/m%3Fx/attachments/part%3A1","Encode attachment identifiers");
        Check(EmailPresentation.DecodeAttachment("JVBERi0=").SequenceEqual(new byte[]{37,80,68,70,45}),"Exact PDF bytes");
        Check(!EmailPresentation.SafeFileName("../bad\\contract.pdf").Contains("\\"),"No filename traversal");
        Check(EmailPresentation.SafeFileName("CON")=="attachment-CON","Reserved Windows names");
        EmailPresentation.CopyLink("https://example.test",x=>{throw new System.Runtime.InteropServices.ExternalException("busy");});
        Check(true,"Busy clipboard does not escape event handler");
        var balanced=EmailPresentation.Build("(https://example.test/a_(b))",u=>{});
        Check(balanced.Document.Blocks.OfType<Paragraph>().SelectMany(p=>p.Inlines.OfType<Hyperlink>()).Single().NavigateUri.AbsoluteUri=="https://example.test/a_(b)","Retain balanced URL parentheses");
        bool oversized=false;try{EmailPresentation.DecodeAttachment(new string('A',6990509));}catch(InvalidOperationException){oversized=true;}
        Check(oversized,"Bound decode before allocation");
        Check(EmailPresentation.SafeFileName(new string('x',300)+".pdf").Length<=180,"Bound filename length");
        Console.WriteLine("Email presentation: "+checks+" synthetic checks passed; no network access.");return 0;
    }catch(Exception e){Console.Error.WriteLine(e);return 1;}}
}
