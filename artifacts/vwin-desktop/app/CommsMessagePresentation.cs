using System.Collections.Generic;
using System.Windows;
using System.Windows.Controls;

internal sealed partial class WorkHubDesk
{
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
        var line = new Grid { Margin = new Thickness(0,0,0,7) };
        line.ColumnDefinitions.Add(new ColumnDefinition { Width = mine ? new GridLength(20) : new GridLength(1,GridUnitType.Star) });
        line.ColumnDefinitions.Add(new ColumnDefinition { Width = mine ? new GridLength(1,GridUnitType.Star) : new GridLength(20) });
        Grid.SetColumn(card,mine ? 1 : 0);
        line.Children.Add(card);
        return line;
    }
}
