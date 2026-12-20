// Unmodified web indicator colors for the exact native ticket rendering.
export const TICKET_STATUS_HEX={
  "grey": "#9CA3AF",
  "tan": "#B89463",
  "amber": "#F59E0B",
  "orange": "#F59E0B",
  "red": "#DC2626",
  "darkRed": "#991B1B",
  "hotPink": "#DB2777",
  "pink": "#EC4899",
  "purple": "#7C3AED",
  "indigo": "#4F46E5",
  "navy": "#1D4ED8",
  "blue": "#3260CD",
  "babyBlue": "#38BDF8",
  "teal": "#0D9488",
  "green": "#15803D",
  "darkGreen": "#166534",
  "lime": "#65A30D"
} as const;
export const INDICATOR_COLORS = {
  amber: "#FBBF24", blue: "#60A5FA", green: "#4ADE80", red: "#F87171", grey: "#CBD5E1",
} as const;
const readableColors: Record<string, string> = {
  "#f59e0b": INDICATOR_COLORS.amber, "#dc2626": INDICATOR_COLORS.red,
  "#991b1b": "#FB7185", "#15803d": INDICATOR_COLORS.green, "#16a34a": INDICATOR_COLORS.green,
  "#166534": INDICATOR_COLORS.green, "#3260cd": INDICATOR_COLORS.blue,
  "#1d4ed8": INDICATOR_COLORS.blue, "#4f46e5": "#A5B4FC", "#7c3aed": "#C084FC",
  "#0d9488": "#2DD4BF", "#9ca3af": INDICATOR_COLORS.grey,
  "#db2777": "#F472B6", "#ec4899": "#F472B6", "#b89463": "#E7C693",
};
export function readableIndicatorColor(color: string) { return readableColors[color.toLowerCase()] ?? color; }
