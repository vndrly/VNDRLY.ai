using System.Windows;
using System.Windows.Controls;

internal static class ConversationBubbleLayout
{
    internal static Grid Wrap(Border card, bool mine)
    {
        card.Margin = new Thickness(0);
        card.HorizontalAlignment = HorizontalAlignment.Stretch;
        var line = new Grid { Margin = new Thickness(0,0,0,7), HorizontalAlignment = HorizontalAlignment.Stretch };
        line.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(mine ? 1 : 4, GridUnitType.Star) });
        line.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(mine ? 4 : 1, GridUnitType.Star) });
        Grid.SetColumn(card, mine ? 1 : 0);
        line.Children.Add(card);
        return line;
    }
}
