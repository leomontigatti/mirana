/**
 * Each state's colours, the same in an alert, a toast and a badge: the border, the tint and
 * the text (its `-foreground`, which keeps 4.5:1 on the tint), then the icon, on it (`icon`)
 * or on the icons within (`icons`).
 */
export const tones = {
  destructive: {
    surface:
      "border-destructive/15 bg-destructive/10 text-destructive-foreground dark:border-destructive/25 dark:bg-destructive/15",
    icon: "text-destructive",
    icons: "[&_svg]:text-destructive",
  },
  info: {
    surface: "border-info/15 bg-info/10 text-info-foreground dark:border-info/25 dark:bg-info/15",
    icon: "text-info",
    icons: "[&_svg]:text-info",
  },
  success: {
    surface:
      "border-success/15 bg-success/10 text-success-foreground dark:border-success/25 dark:bg-success/15",
    icon: "text-success",
    icons: "[&_svg]:text-success",
  },
  warning: {
    surface:
      "border-warning/15 bg-warning/10 text-warning-foreground dark:border-warning/25 dark:bg-warning/15",
    icon: "text-warning",
    icons: "[&_svg]:text-warning",
  },
};
