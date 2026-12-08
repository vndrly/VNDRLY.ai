using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Media;

internal sealed partial class WorkHubDesk
{
    private readonly Window assistantWindow;
    private readonly Action showAssistant, hideAssistant;
    private readonly StackPanel transcriptMessages;
    private readonly ScrollViewer transcriptScroll;
    private readonly TextBlock transcriptStatus;
    private readonly Button retryVoice;
    private readonly Image assistantLogo;
    private bool isTranscriptRequest;
    private string currentAskVQuestion;
    private readonly System.Collections.Generic.Queue<object> recentAskVTurns = new System.Collections.Generic.Queue<object>();
    private const int TurnHistoryLimit = 200;
    private static readonly Regex TranscriptLinks = new Regex(
        @"\[(?<label>[^\]\r\n]+)\]\((?<markdown>https?://[^\s)]+)\)|(?<plain>https?://[^\s<>]+)",
        RegexOptions.Compiled | RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    private void AddTranscript(string author, string message)
    {
        if (string.IsNullOrWhiteSpace(message) || closed || desktopSession == null)
            return;

        transcriptArchive.Add(author+Environment.NewLine+message);
        var follow = transcriptScroll.ScrollableHeight - transcriptScroll.VerticalOffset < 12;
        var heading = new TextBlock { Text = author, FontWeight = FontWeights.SemiBold,
            FontSize = 12, Margin = new Thickness(0, 0, 0, 4) };
        var body = new TextBlock { TextWrapping = TextWrapping.Wrap };
        var offset = 0;
        foreach (Match match in TranscriptLinks.Matches(message))
        {
            body.Inlines.Add(new Run(message.Substring(offset, match.Index - offset)));
            var markdown = match.Groups["markdown"];
            var address = markdown.Success ? markdown.Value : match.Value.TrimEnd('.', ',', ';', ')', '!', '?');
            Uri uri;
            if (Uri.TryCreate(address, UriKind.Absolute, out uri) &&
                (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp) && string.IsNullOrEmpty(uri.UserInfo))
            {
                var hyperlink = new Hyperlink(new Run(markdown.Success ? match.Groups["label"].Value : address))
                {
                    NavigateUri = uri, ToolTip = uri.AbsoluteUri
                };
                hyperlink.SetResourceReference(Hyperlink.ForegroundProperty, "ControlFocusBrush");
                AutomationProperties.SetHelpText(hyperlink, "Opens in your default Windows browser");
                hyperlink.Click += (sender, args) => OpenTranscriptLink(uri);
                body.Inlines.Add(hyperlink);
                if (!markdown.Success && match.Value.Length > address.Length)
                    body.Inlines.Add(new Run(match.Value.Substring(address.Length)));
            }
            else
                body.Inlines.Add(new Run(match.Value));
            offset = match.Index + match.Length;
        }
        body.Inlines.Add(new Run(message.Substring(offset)));

        var content = new StackPanel();
        content.Children.Add(heading);
        content.Children.Add(body);
        var fromUser = author.StartsWith("You", StringComparison.Ordinal);
        var card = new Border
        {
            CornerRadius = new CornerRadius(13), BorderThickness = new Thickness(1),
            Padding = new Thickness(12, 9, 12, 10),
            Margin = fromUser ? new Thickness(20, 0, 0, 7) : new Thickness(0, 0, 20, 7),
            Child = content
        };
        card.SetResourceReference(Border.BackgroundProperty,
            fromUser ? "TranscriptUserBrush" : "TranscriptAssistantBrush");
        card.SetResourceReference(Border.BorderBrushProperty, "ControlEdgeBrush");
        transcriptMessages.Children.Add(ConversationBubbleLayout.Wrap(card, fromUser));
        if (transcriptMessages.Children.Count > TurnHistoryLimit)
            transcriptMessages.Children.RemoveAt(0);
        if (follow)
            transcriptScroll.ScrollToEnd();
        PersistCurrentConversation();
    }

    private void OpenTranscriptLink(Uri uri)
    {
        try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
        catch (Win32Exception) { transcriptStatus.Text = "Windows couldn’t open the browser."; }
        catch (InvalidOperationException) { transcriptStatus.Text = "Windows couldn’t open the browser."; }
    }

    private void TranscriptReply(string message, bool spoken)
    {
        if (string.IsNullOrWhiteSpace(message) || closed || desktopSession == null)
            return;
        AddTranscript("AskV", message);
        if (!string.IsNullOrWhiteSpace(currentAskVQuestion))
        {
            recentAskVTurns.Enqueue(AskVNavigationIntent.Message("user", LimitAskVContext(currentAskVQuestion)));
            recentAskVTurns.Enqueue(AskVNavigationIntent.Message("assistant", LimitAskVContext(message)));
            while (recentAskVTurns.Count > 6) recentAskVTurns.Dequeue();
            currentAskVQuestion = null;
        }
        if (ResetCompletedGateTask()) PersistCurrentConversation();
        if (spoken) Speak(message);
    }

    private bool ResetCompletedGateTask()
    {
        if (!liveAskV.GateTaskCompleted) return false;
        recentAskVTurns.Clear();
        currentAskVQuestion = null;
        liveAskV = new AskVLiveWorkspace.Conversation();
        return true;
    }

    private static string LimitAskVContext(string text)
    {
        return text.Length > 2400 ? text.Substring(0, 2400) : text;
    }

    private void VoiceStatus(string message)
    {
        transcriptStatus.Text = message;
        deskStatus.Text = message;
    }
}

