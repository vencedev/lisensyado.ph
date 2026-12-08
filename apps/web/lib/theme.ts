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
    canvas: "#F1F8EE",
    sidebar: "#FFFFFF",
    surfaceSoft: "#E8FFD7",
    toggleBtn: "#FFFFFF",
    headerPillBg: "#FFFFFF",
    headerPillBorder: "rgba(62, 95, 68, 0.14)",
    textPrimary: "#1B2E20",
    textSecondary: "#4B6B53",
    textMuted: "#6C8A74",
    accent: "#3E5F44",
    accentHover: "#2F4934",
    accentSoft: "#5E936C",
    border: "rgba(62, 95, 68, 0.14)",
    shadow:
      "0 24px 60px -15px rgba(27, 46, 32, 0.10), 0 4px 16px -4px rgba(27, 46, 32, 0.04)",
    hoverShadow:
      "0 22px 44px -12px rgba(27, 46, 32, 0.18), 0 4px 16px -4px rgba(62, 95, 68, 0.12)",
    popoutBg: "#1B2E20",
    popoutText: "#E8FFD7",
    leafBg: "#FFFFFF",
  },
  dark: {
    canvas: "#0D1410",
    sidebar: "#1D2D23",
    surfaceSoft: "#283E30",
    toggleBtn: "#283E30",
    headerPillBg: "#1D2D23",
    headerPillBorder: "rgba(147, 218, 151, 0.28)",
    textPrimary: "#E8FFD7",
    textSecondary: "#93DA97",
    textMuted: "#7EB587",
    accent: "#5E936C",
    accentHover: "#4C7B58",
    accentSoft: "#93DA97",
    border: "rgba(147, 218, 151, 0.26)",
    shadow:
      "0 20px 50px -12px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(147, 218, 151, 0.14)",
    hoverShadow:
      "0 24px 48px -12px rgba(0, 0, 0, 0.72), 0 0 0 1px rgba(147, 218, 151, 0.28)",
    popoutBg: "#283E30",
    popoutText: "#E8FFD7",
    leafBg: "#142019",
  },
};
