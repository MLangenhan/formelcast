import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export const MAX_DELAY = 120;
export const DEFAULT_RELAY_URL = "ws://localhost:8765";

export type ThemeId = "studio" | "telemetry" | "night";
export type FontId = "exo" | "saira" | "sora" | "classic";

export const THEMES: { id: ThemeId; label: string; hint: string }[] = [
  { id: "studio", label: "Studio", hint: "Ruhiges Graphit, Teamfarben tragen die Zeilen" },
  { id: "telemetry", label: "Telemetrie", hint: "Blauschwarz mit feinem Raster, Cyan-Akzent" },
  { id: "night", label: "Nachtrennen", hint: "Schwarz, Flutlicht-Glühen, kräftige Teamfarben" },
];

export const FONTS: { id: FontId; label: string; hint: string }[] = [
  { id: "exo", label: "Exo 2", hint: "weich, sportlich" },
  { id: "saira", label: "Saira", hint: "schmal, technisch" },
  { id: "sora", label: "Sora", hint: "rund, modern" },
  { id: "classic", label: "Klassisch", hint: "Barlow + JetBrains Mono" },
];

export interface SettingsState {
  theme: ThemeId;
  font: FontId;
  syncMode: boolean;
  setTheme(theme: ThemeId): void;
  setFont(font: FontId): void;
  setSyncMode(on: boolean): void;
  toggleSyncMode(): void;
  delay: number;
  relayUrl: string;
  compact: boolean;
  autoConnect: boolean;
  setDelay(delay: number): void;
  nudgeDelay(by: number): void;
  setRelayUrl(url: string): void;
  setCompact(compact: boolean): void;
  toggleCompact(): void;
  setAutoConnect(v: boolean): void;
}

export const clampDelay = (d: number) =>
  Math.round(Math.min(MAX_DELAY, Math.max(0, Number.isFinite(d) ? d : 0)) * 10) / 10;

const safeStorage = createJSONStorage(() => {
  try {
    const s = window.localStorage;
    const probe = "__pitwall_probe__";
    s.setItem(probe, "1");
    s.removeItem(probe);
    return s;
  } catch {
    const mem = new Map<string, string>();
    return {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    };
  }
});

export const useSettings = create<SettingsState>()(
  persist(
    (set, get) => ({
      theme: "studio",
      font: "exo",
      syncMode: false,
      setTheme: (theme) => set({ theme }),
      setFont: (font) => set({ font }),
      setSyncMode: (syncMode) => set({ syncMode }),
      toggleSyncMode: () => set({ syncMode: !get().syncMode }),
      delay: 0,
      relayUrl: DEFAULT_RELAY_URL,
      compact: false,
      autoConnect: true,
      setDelay: (delay) => set({ delay: clampDelay(delay) }),
      nudgeDelay: (by) => set({ delay: clampDelay(get().delay + by) }),
      setRelayUrl: (relayUrl) => set({ relayUrl: relayUrl.trim() || DEFAULT_RELAY_URL }),
      setCompact: (compact) => set({ compact }),
      toggleCompact: () => set({ compact: !get().compact }),
      setAutoConnect: (autoConnect) => set({ autoConnect }),
    }),
    {
      name: "pitwall.settings",
      storage: safeStorage,
      partialize: (s) => ({
        theme: s.theme,
        font: s.font,
        syncMode: s.syncMode,
        delay: s.delay,
        relayUrl: s.relayUrl,
        compact: s.compact,
        autoConnect: s.autoConnect,
      }),
    },
  ),
);
