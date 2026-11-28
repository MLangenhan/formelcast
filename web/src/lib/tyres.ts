const COMPOUNDS: Record<string, { letter: string; cls: string; label: string }> = {
  SOFT: { letter: "S", cls: "text-tyre-soft border-tyre-soft", label: "Soft" },
  MEDIUM: { letter: "M", cls: "text-tyre-medium border-tyre-medium", label: "Medium" },
  HARD: { letter: "H", cls: "text-tyre-hard border-tyre-hard", label: "Hard" },
  INTERMEDIATE: { letter: "I", cls: "text-tyre-inter border-tyre-inter", label: "Intermediate" },
  WET: { letter: "W", cls: "text-tyre-wet border-tyre-wet", label: "Wet" },
};

export function compoundInfo(compound: string | null | undefined) {
  return (
    COMPOUNDS[(compound ?? "").toUpperCase()] ?? {
      letter: "?",
      cls: "text-muted-foreground border-muted-foreground",
      label: compound || "Unbekannt",
    }
  );
}
