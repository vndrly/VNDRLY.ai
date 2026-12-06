using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Media;
using System.Printing;
using Microsoft.Win32;

internal sealed partial class WorkHubDesk
{
    private readonly List<string> transcriptArchive=new List<string>();
    private void InitializeTranscriptTools()
    {
        ((Button)assistantWindow.FindName("AskVNewConversation")).Click+=(s,e)=>StartNewAskVConversation();
        ((Button)assistantWindow.FindName("AskVArchive")).Click+=(s,e)=>ArchiveCurrentConversation();
        InitializeConversationArchives();
        ((Button)assistantWindow.FindName("AskVSavePdf")).Click+=(s,e)=>SaveAskVPdf();
    }
    private void ClearTranscriptArchive(){transcriptArchive.Clear();transcriptMessages.Children.Clear();}
    private string AskVTranscriptText(){return "Ask V conversation — VNDRLY.ai"+Environment.NewLine+Environment.NewLine+string.Join(Environment.NewLine+Environment.NewLine,transcriptArchive);}
    private void StartNewAskVConversation()
    {
        if(desktopSession==null)return;
        if(busy||listening||awaitingRecognition){transcriptStatus.Text="Finish the current request or recording before starting a new chat.";return;}
        if(gateReview!=null||staffingReview!=null||webReview!=null||commsReview!=null||liveAskV.Pending!=null||meetingCreationAttempt!=null||callCreationReview!=null||pollCreationAttempt!=null){transcriptStatus.Text="Finish or cancel the pending action review before starting a new chat. Unconfirmed saves must be resolved first.";return;}
        if(!SaveNewConversation())return;
        StopSpeech();ClearRecoverableRecording();ClearTranscriptArchive();recentAskVTurns.Clear();liveAskV=new AskVLiveWorkspace.Conversation();currentAskVQuestion=null;askText.Clear();
        transcriptStatus.Text="New conversation started. Save a conversation before starting over to keep a copy.";
    }
    private void DownloadAskVText()
    {
        if(desktopSession==null||transcriptArchive.Count==0){transcriptStatus.Text="There is no conversation to download yet.";return;}
        var session=desktopSession;var contents=AskVTranscriptText();
        var dialog=new SaveFileDialog {Title="Download Ask V conversation",Filter="Text document (*.txt)|*.txt",DefaultExt=".txt",FileName="AskV-conversation-"+DateTime.Now.ToString("yyyyMMdd-HHmm")+".txt"};
        if(dialog.ShowDialog(assistantWindow)!=true||!ReferenceEquals(session,desktopSession))return;
        try{File.WriteAllText(dialog.FileName,contents,new UTF8Encoding(false));transcriptStatus.Text="Conversation downloaded as text.";}
        catch(Exception error){if(!(error is IOException)&&!(error is UnauthorizedAccessException))throw;transcriptStatus.Text="The conversation could not be saved. Choose another location.";}
    }
    private void SaveAskVPdf()
    {
        if(desktopSession==null||transcriptArchive.Count==0){transcriptStatus.Text="There is no conversation to save yet.";return;}
        var session=desktopSession;var contents=AskVTranscriptText();
        try{
            var dialog=new PrintDialog();
            using(var server=new LocalPrintServer()){
                PrintQueue pdf=null;
                foreach(var queue in server.GetPrintQueues())if(queue.Name=="Microsoft Print to PDF"){pdf=queue;break;}
                if(pdf==null){transcriptStatus.Text="Microsoft Print to PDF is unavailable. Enable Microsoft Print to PDF to save a PDF copy.";return;}
                dialog.PrintQueue=pdf;
                if(dialog.ShowDialog()!=true||!ReferenceEquals(session,desktopSession))return;
                var document=new FlowDocument(new Paragraph(new Run(contents))) {FontFamily=new FontFamily("Segoe UI"),FontSize=12,PagePadding=new Thickness(48),PageWidth=dialog.PrintableAreaWidth,PageHeight=dialog.PrintableAreaHeight,ColumnWidth=dialog.PrintableAreaWidth};
                dialog.PrintDocument(((IDocumentPaginatorSource)document).DocumentPaginator,"Ask V conversation — VNDRLY.ai");
                transcriptStatus.Text="Conversation sent to the selected PDF printer. Finish saving in its dialog.";
            }
        }catch(Exception){transcriptStatus.Text="The PDF printer could not be opened. Enable Microsoft Print to PDF to save a PDF copy.";}
    }
}
