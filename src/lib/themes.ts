export type ThemeId = "crimson" | "brown" | "emerald" | "ocean" | "rose";

export interface ChatTheme {
  id: ThemeId;
  name: string;
  swatch: string;
  bg: string;
  sidebar: string;
  header: string;
  surface: string;
  hover: string;
  border: string;
  wallpaperBg: string;
  wallpaperStroke: string;
  bubbleOutFrom: string;
  bubbleOutTo: string;
  bubbleOutBorder: string;
  bubbleIn: string;
  bubbleInBorder: string;
  accent: string;
  accentDark: string;
  accentText: string;
  text: string;
  muted: string;
  subtle: string;
}

export const CHAT_THEMES: Record<ThemeId, ChatTheme> = {
  crimson: {
    id: "crimson",
    name: "Crimson Noir",
    swatch: "#DC2626",
    bg: "#111111",
    sidebar: "#141414",
    header: "#181818",
    surface: "#242424",
    hover: "#222222",
    border: "#262626",
    wallpaperBg: "#111111",
    wallpaperStroke: "%23DC2626",
    bubbleOutFrom: "#C81E1E",
    bubbleOutTo: "#991B1B",
    bubbleOutBorder: "rgba(239,68,68,0.35)",
    bubbleIn: "#222222",
    bubbleInBorder: "#2E2E2E",
    accent: "#DC2626",
    accentDark: "#991B1B",
    accentText: "#FFFFFF",
    text: "#F5F5F5",
    muted: "#A1A1AA",
    subtle: "#71717A",
  },
  brown: {
    id: "brown",
    name: "Espresso Brown",
    swatch: "#C68B59",
    bg: "#140F0C",
    sidebar: "#1D1612",
    header: "#261D17",
    surface: "#2D221C",
    hover: "#33261E",
    border: "#3B2C23",
    wallpaperBg: "#17110D",
    wallpaperStroke: "%23C68B59",
    bubbleOutFrom: "#6B442A",
    bubbleOutTo: "#52331F",
    bubbleOutBorder: "rgba(139,94,60,0.45)",
    bubbleIn: "#29201A",
    bubbleInBorder: "#3D2E25",
    accent: "#C68B59",
    accentDark: "#9E6538",
    accentText: "#140F0C",
    text: "#F6EDE6",
    muted: "#B79F8E",
    subtle: "#8A7263",
  },
  emerald: {
    id: "emerald",
    name: "WhatsApp Emerald",
    swatch: "#00A884",
    bg: "#0B141A",
    sidebar: "#111B21",
    header: "#202C33",
    surface: "#2A3942",
    hover: "#233138",
    border: "#2A3942",
    wallpaperBg: "#0B141A",
    wallpaperStroke: "%2300A884",
    bubbleOutFrom: "#005C4B",
    bubbleOutTo: "#004D3F",
    bubbleOutBorder: "rgba(0,168,132,0.35)",
    bubbleIn: "#202C33",
    bubbleInBorder: "#2A3942",
    accent: "#00A884",
    accentDark: "#008069",
    accentText: "#0B141A",
    text: "#E9EDEF",
    muted: "#8696A0",
    subtle: "#667781",
  },
  ocean: {
    id: "ocean",
    name: "Midnight Ocean",
    swatch: "#38BDF8",
    bg: "#0B1120",
    sidebar: "#0F172A",
    header: "#162033",
    surface: "#1E293B",
    hover: "#243247",
    border: "#283548",
    wallpaperBg: "#0C1322",
    wallpaperStroke: "%2338BDF8",
    bubbleOutFrom: "#1D4ED8",
    bubbleOutTo: "#1E3A8A",
    bubbleOutBorder: "rgba(56,189,248,0.35)",
    bubbleIn: "#1E293B",
    bubbleInBorder: "#334155",
    accent: "#38BDF8",
    accentDark: "#0284C7",
    accentText: "#0B1120",
    text: "#F1F5F9",
    muted: "#94A3B8",
    subtle: "#64748B",
  },
  rose: {
    id: "rose",
    name: "Velvet Rose",
    swatch: "#E899A8",
    bg: "#170E13",
    sidebar: "#21141B",
    header: "#2B1A23",
    surface: "#35202B",
    hover: "#3E2633",
    border: "#4A2D3C",
    wallpaperBg: "#1A1016",
    wallpaperStroke: "%23E899A8",
    bubbleOutFrom: "#7A344E",
    bubbleOutTo: "#5E253B",
    bubbleOutBorder: "rgba(232,153,168,0.38)",
    bubbleIn: "#2B1A23",
    bubbleInBorder: "#442837",
    accent: "#E899A8",
    accentDark: "#C06C7E",
    accentText: "#170E13",
    text: "#FCEEF1",
    muted: "#C4A3AC",
    subtle: "#96747E",
  },
};

export function makeWallpaper(strokeHexEncoded: string): string {
  return `url("data:image/svg+xml,%3Csvg width='80' height='80' viewBox='0 0 80 80' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='${strokeHexEncoded}' stroke-opacity='0.05' stroke-width='1.1'%3E%3Cpath d='M15 20c5-6 14-6 19 0s5 14 0 19-14 5-19 0-5-13 0-19z'/%3E%3Cpath d='M52 14l10 6-4 11-11-3z'/%3E%3Ccircle cx='58' cy='58' r='9'/%3E%3Cpath d='M14 60h16M22 52v16'/%3E%3C/g%3E%3C/svg%3E")`;
}
