using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Controls;

internal sealed partial class WorkHubDesk
{
    private Dictionary<string,object>[] RenderConversationMessages(Dictionary<string,object> result)
    {
        var messages=WorkHubApi.Rows(result,"items").Where(row=>WorkHubApi.Get(row,"deletedAt")==null).Reverse().ToArray();
        commsMessages.Children.Clear();
        commsBody.Text=messages.Length==0?"No messages yet.":"";
        commsBody.Visibility=messages.Length==0?Visibility.Visible:Visibility.Collapsed;
        foreach(var row in messages)commsMessages.Children.Add(BuildCommsMessageBubble(row,WorkHubApi.Number(desktopSession,"userId")));
        commsMessages.Visibility=messages.Length==0?Visibility.Collapsed:Visibility.Visible;
        return messages;
    }

    private static Grid BuildCommsMessageBubble(Dictionary<string,object> row, int currentUserId)
    {
        var mine = currentUserId > 0 && WorkHubApi.Number(row,"authorUserId") == currentUserId &&
            WorkHubApi.Text(row,"kind") != "askv_answer";
        var author = mine ? "You" : WorkHubApi.Text(row,"authorName");
        if (string.IsNullOrWhiteSpace(author)) author = "Unknown sender";
        var content = new StackPanel();
        content.Children.Add(new TextBlock { Text = author + " · " + ReadTime(row,"createdAt"),
            FontWeight = FontWeights.SemiBold, FontSize = 12, Margin = new Thickness(0,0,0,4),
            TextWrapping = TextWrapping.Wrap });
        content.Children.Add(new TextBlock { Text = WorkHubApi.Text(row,"body"), TextWrapping = TextWrapping.Wrap });
        var card = new Border { CornerRadius = new CornerRadius(13), BorderThickness = new Thickness(1),
            Padding = new Thickness(12,9,12,10), Child = content,
            HorizontalAlignment = mine ? HorizontalAlignment.Right : HorizontalAlignment.Left };
        card.SetResourceReference(Border.BackgroundProperty,mine ? "TranscriptUserBrush" : "CommsIncomingBrush");
        card.SetResourceReference(Border.BorderBrushProperty,"ControlEdgeBrush");
        return ConversationBubbleLayout.Wrap(card, mine);
    }
}
