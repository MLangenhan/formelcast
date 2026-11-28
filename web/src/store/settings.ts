import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export const MAX_DELAY = 120;
export const DEFAULT_RELAY_URL = "ws://localhost:8765";

export interface SettingsState {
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
        delay: s.delay,
        relayUrl: s.relayUrl,
        compact: s.compact,
        autoConnect: s.autoConnect,
      }),
    },
  ),
);
