import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useTiming } from "@/store/timing";

export function ConnectionBadge() {
  const source = useTiming((s) => s.source);
  const conn = useTiming((s) => s.connection);
  const relay = useTiming((s) => s.relay);

  let tone = "bg-muted-foreground";
  let label = "Offline";
  let detail = "Keine Datenquelle verbunden.";
  if (source === "demo") {
    tone = "bg-primary";
    label = "Demo";
    detail = `Synthetische Session im Browser (${relay.source ?? ""}).`;
  } else if (source === "relay") {
    if (conn.state === "open") {
      const feedOk = relay.feed === "connected";
      tone = feedOk ? "bg-t-green" : relay.feed === "ended" ? "bg-muted-foreground" : "bg-t-yellow";
      label =
        relay.mode === "live"
          ? "Live"
          : relay.mode === "replay"
            ? "Replay"
            : relay.mode === "fake"
              ? "Fake"
              : "Relay";
      detail = `Relay verbunden. Feed: ${relay.feed ?? "?"} ${relay.detail ?? ""}`;
    } else {
      tone = "bg-t-red";
      label = conn.state === "connecting" ? "Verbinde…" : "Getrennt";
      detail = conn.error
        ? `Relay nicht erreichbar (${conn.error}). Neuer Versuch ${conn.retryInMs ? `in ${Math.round(conn.retryInMs / 1000)} s` : "gleich"}.`
        : "Verbinde mit dem Relay…";
    }
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="label-caps border-border flex cursor-default items-center gap-1.5 rounded border px-2 py-1 text-[11px] leading-none">
          <span
            className={cn(
              "size-2 rounded-full",
              tone,
              conn.state === "connecting" && "animate-pulse",
            )}
          />
          {label}
        </span>
      </TooltipTrigger>
      <TooltipContent>{detail}</TooltipContent>
    </Tooltip>
  );
}
