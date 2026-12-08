import React from 'react';
import {Text as NativeText, type TextStyle, type ViewStyle} from 'react-native';

// Match WorkspaceMarketBulletin.cs and GlassWindow.xaml. WPF uses AARRGGBB;
// React Native uses RRGGBBAA, so #AF19273B becomes #19273baf here.
export const cardSurface = {
  backgroundColor: '#19273baf',
  borderWidth: 1,
  borderRadius: 12,
  padding: 16,
} satisfies ViewStyle;

const body = {fontFamily: 'Segoe UI', fontSize: 14, color: '#f1f7ff'} satisfies TextStyle;
export const typography = {
  body,
  title: {...body, fontSize: 18, fontWeight: '600'} satisfies TextStyle,
  label: {...body, fontWeight: '600'} satisfies TextStyle,
  muted: {...body, opacity: 0.75},
};

// React Native text does not inherit through Views. Apply the bulletin's base
// type to every Admin text run, including page-specific card contents.
export function Text({style, ...props}: React.ComponentProps<typeof NativeText>) {
  return <NativeText {...props} style={[typography.body, style]}/>;
}
