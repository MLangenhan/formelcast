import { create } from "zustand";

export type InfoTab = "track" | "weather";

export interface UiState {
  selected: string | null;
  pinned: string[];
  syncOpen: boolean;
  syncPressedAt: number | null;
  settingsOpen: boolean;
  infoOpen: boolean;
  infoTab: InfoTab;
  openInfo(tab?: InfoTab): void;
  closeInfo(): void;
  select(num: string | null): void;
  togglePin(num: string): void;
  openSync(): void;
  closeSync(): void;
  setSettingsOpen(open: boolean): void;
}

export const useUi = create<UiState>()((set, get) => ({
  selected: null,
  pinned: [],
  syncOpen: false,
  syncPressedAt: null,
  settingsOpen: false,
  infoOpen: false,
  infoTab: "track",
  openInfo: (tab) => set((s) => ({ infoOpen: true, infoTab: tab ?? s.infoTab })),
  closeInfo: () => set({ infoOpen: false }),
  select: (selected) => set({ selected }),
  togglePin: (num) => {
    const pinned = get().pinned;
    if (pinned.includes(num)) set({ pinned: pinned.filter((p) => p !== num) });
    else set({ pinned: [...pinned, num].slice(-2) });
  },
  openSync: () => set({ syncOpen: true, syncPressedAt: Date.now() }),
  closeSync: () => set({ syncOpen: false }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
}));
