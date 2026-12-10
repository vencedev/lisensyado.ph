export type ThemeTokens = {
  canvas: string;
  sidebar: string;
  surfaceSoft: string;
  toggleBtn: string;
  headerPillBg: string;
  headerPillBorder: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentHover: string;
  accentSoft: string;
  border: string;
  shadow: string;
  hoverShadow: string;
  popoutBg: string;
  popoutText: string;
  leafBg: string;
};

export const THEMES: Record<"light" | "dark", ThemeTokens> = {
  light: {
    canvas: "var(--bg-canvas)",
    sidebar: "var(--bg-surface)",
    surfaceSoft: "var(--bg-surface-soft)",
    toggleBtn: "var(--bg-toggle-button)",
    headerPillBg: "var(--bg-surface)",
    headerPillBorder: "var(--border-subtle)",
    textPrimary: "var(--text-primary)",
    textSecondary: "var(--text-secondary)",
    textMuted: "var(--text-muted)",
    accent: "var(--accent)",
    accentHover: "var(--accent-hover)",
    accentSoft: "var(--accent-soft)",
    border: "var(--border-subtle)",
    shadow: "var(--shadow-panel)",
    hoverShadow: "var(--shadow-panel-hover)",
    popoutBg: "var(--bg-popout)",
    popoutText: "var(--text-popout)",
    leafBg: "var(--bg-leaf)",
  },
  dark: {
    canvas: "var(--bg-canvas)",
    sidebar: "var(--bg-surface)",
    surfaceSoft: "var(--bg-surface-soft)",
    toggleBtn: "var(--bg-toggle-button)",
    headerPillBg: "var(--bg-surface)",
    headerPillBorder: "var(--border-subtle)",
    textPrimary: "var(--text-primary)",
    textSecondary: "var(--text-secondary)",
    textMuted: "var(--text-muted)",
    accent: "var(--accent)",
    accentHover: "var(--accent-hover)",
    accentSoft: "var(--accent-soft)",
    border: "var(--border-subtle)",
    shadow: "var(--shadow-panel)",
    hoverShadow: "var(--shadow-panel-hover)",
    popoutBg: "var(--bg-popout)",
    popoutText: "var(--text-popout)",
    leafBg: "var(--bg-leaf)",
  },
};
