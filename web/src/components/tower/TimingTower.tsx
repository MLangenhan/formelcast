import { ChevronDown, ChevronUp, Pin } from "lucide-react";
import { motion } from "motion/react";
import { memo, useEffect, useRef, useState, type CSSProperties } from "react";
import { TyreIcon } from "@/components/Tyre";
import { useMediaQuery, useTowerRows } from "@/hooks";
import type { SessionMeta, TowerRow } from "@/lib/derive";
import { DESK_QUERY } from "@/lib/layout";
import { compoundInfo } from "@/lib/tyres";
import { cn } from "@/lib/utils";
import { useSettings } from "@/store/settings";
import { useUi } from "@/store/ui";
import { MiniSectors } from "./MiniSectors";
import { TimeValue } from "./TimeValue";

type Col = { key: string; label: string; width: string; className?: string; compact: boolean };

const COLUMNS: Col[] = [
  { key: "pos", label: "Pos", width: "3rem", compact: true, className: "justify-center" },
  { key: "driver", label: "Fahrer", width: "minmax(8rem,10rem)", compact: true },
  { key: "gap", label: "Gap", width: "6rem", compact: true, className: "justify-end" },
  { key: "int", label: "Int", width: "6rem", compact: true, className: "justify-end" },
  { key: "last", label: "Letzte", width: "6.75rem", compact: true, className: "justify-end" },
  { key: "best", label: "Beste", width: "6.75rem", compact: false, className: "justify-end" },
  { key: "s1", label: "S1", width: "5.25rem", compact: false, className: "justify-end" },
  { key: "s2", label: "S2", width: "5.25rem", compact: false, className: "justify-end" },
  { key: "s3", label: "S3", width: "5.25rem", compact: false, className: "justify-end" },
  { key: "mini", label: "Minisektoren", width: "minmax(7rem,1fr)", compact: true },
  { key: "tyre", label: "Reifen", width: "4.5rem", compact: true },
  { key: "stops", label: "Stops", width: "3rem", compact: false, className: "justify-center" },
  { key: "status", label: "", width: "3.75rem", compact: true, className: "justify-center" },
];

const NARROW_HIDDEN = new Set(["s1", "s2", "s3", "stops"]);

function columnsFor(compact: boolean, wide: boolean, meta: SessionMeta): Col[] {
  return COLUMNS.filter((c) => (compact ? c.compact : wide || !NARROW_HIDDEN.has(c.key))).map(
    (c) => {
      if (c.key === "gap") return { ...c, label: meta.kind === "race" ? "Gap" : "Pole" };
      if (c.key === "stops" && meta.kind !== "race") return { ...c, label: "Rd." };
      return c;
    },
  );
}

export function TimingTower() {
  const { rows, meta } = useTowerRows();
  const compact = useSettings((s) => s.compact);
  const wide = useMediaQuery("(min-width: 1180px)");
  const fill = useMediaQuery(DESK_QUERY);
  const cols = columnsFor(compact, wide, meta);
  const template = cols.map((c) => c.width).join(" ");

  return (
    <div className="flex min-h-0 min-w-0 flex-col overflow-x-auto">
      <div
        className="label-caps border-row-line text-muted-foreground grid shrink-0 items-center gap-x-3 border-b px-3 pb-2 text-[11px]"
        style={{ gridTemplateColumns: template }}
      >
        {cols.map((c) => (
          <div key={c.key} className={cn("flex", c.className)}>
            {c.label}
          </div>
        ))}
      </div>
      <div
        className="grid min-h-0 flex-1"
        style={{
          gridTemplateRows:
            fill && rows.length ? `repeat(${rows.length}, minmax(1.9rem, 1fr))` : undefined,
          gridAutoRows: fill ? undefined : "2.6rem",
        }}
      >
        {rows.map((row, i) => (
          <Row
            key={row.num}
            row={row}
            cols={cols}
            template={template}
            compact={compact}
            meta={meta}
            cutoff={meta.advance != null && i + 1 === meta.advance && rows.length > meta.advance}
          />
        ))}
        {rows.length === 0 && (
          <div className="text-muted-foreground p-10 text-center text-sm">
            Warte auf Timing-Daten…
          </div>
        )}
      </div>
    </div>
  );
}

interface RowProps {
  row: TowerRow;
  cols: Col[];
  template: string;
  compact: boolean;
  meta: SessionMeta;
  cutoff: boolean;
}

function rowEqual(a: RowProps, b: RowProps): boolean {
  return (
    a.template === b.template &&
    a.compact === b.compact &&
    a.meta === b.meta &&
    a.cutoff === b.cutoff &&
    JSON.stringify(a.row) === JSON.stringify(b.row)
  );
}

const Row = memo(function Row({ row, cols, template, compact, meta, cutoff }: RowProps) {
  const select = useUi((s) => s.select);
  const pinned = useUi((s) => s.pinned.includes(row.num));
  const move = usePositionChange(row.position);

  return (
    <motion.div
      layout="position"
      transition={{ type: "spring", stiffness: 420, damping: 42, mass: 0.9 }}
      onClick={() => select(row.num)}
      className={cn(
        "tw-row group border-row-line hover:bg-row-hover relative grid min-h-0 cursor-pointer items-center gap-x-3 border-b px-3 transition-colors",
        compact ? "text-[14px]" : "text-[15px]",
        row.danger && "bg-t-red/[0.06]",
        row.dim && "opacity-45",
        pinned && "bg-primary/[0.08]",
        cutoff && "border-b-t-red/70 border-b-2",
      )}
      style={
        {
          gridTemplateColumns: template,
          "--team": row.color,
          backgroundImage:
            "linear-gradient(90deg, color-mix(in oklch, var(--team) var(--team-fade), transparent), transparent var(--team-fade-end))",
        } as CSSProperties
      }
    >
      {cols.map((c) => (
        <div key={c.key} className={cn("flex min-w-0 items-center", c.className)}>
          <Cell col={c.key} row={row} compact={compact} meta={meta} move={move} pinned={pinned} />
        </div>
      ))}
      {cutoff && (
        <span className="label-caps bg-background text-t-red absolute right-3 -bottom-2 z-10 rounded-sm px-1.5 text-[9px] leading-4">
          Ausscheide-Zone Q{meta.part}
        </span>
      )}
    </motion.div>
  );
}, rowEqual);

/** +1 when the car gained places, −1 when it lost places (for ~2.5 s). */
function usePositionChange(position: number | null): { dir: number; key: number } {
  const prev = useRef(position);
  const [state, setState] = useState({ dir: 0, key: 0 });
  useEffect(() => {
    const before = prev.current;
    prev.current = position;
    if (before == null || position == null || before === position) return;
    setState((s) => ({ dir: position < before ? 1 : -1, key: s.key + 1 }));
    const id = setTimeout(() => setState((s) => ({ ...s, dir: 0 })), 2500);
    return () => clearTimeout(id);
  }, [position]);
  return state;
}

function Cell({
  col,
  row,
  compact,
  meta,
  move,
  pinned,
}: {
  col: string;
  row: TowerRow;
  compact: boolean;
  meta: SessionMeta;
  move: { dir: number; key: number };
  pinned: boolean;
}) {
  switch (col) {
    case "pos":
      return (
        <span
          key={move.key}
          className={cn(
            "tw-pos font-timing relative flex w-full items-center justify-center rounded-sm text-[17px] font-semibold",
            move.dir > 0 && "animate-flash-up",
            move.dir < 0 && "animate-flash-down",
          )}
        >
          {row.position ?? "–"}
          {move.dir !== 0 && (
            <span
              className={cn("absolute -right-1.5", move.dir > 0 ? "text-t-green" : "text-t-red")}
            >
              {move.dir > 0 ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
            </span>
          )}
        </span>
      );
    case "driver":
      return (
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="h-[60%] min-h-4 w-1 shrink-0 rounded-full"
            style={{ backgroundColor: row.color }}
          />
          <span className="tw-tla font-display text-[19px] leading-none font-bold tracking-wide">
            {row.tla}
          </span>
          <span className="font-timing text-muted-foreground text-[11px]">{row.num}</span>
          {pinned && <Pin className="text-primary size-3" />}
          {row.pushing && (
            <span
              className="label-caps text-t-purple flex items-center gap-1 text-[10px]"
              title="Vermutlich auf einer schnellen Runde"
            >
              <span className="bg-t-purple size-1.5 animate-pulse rounded-full" />
              {!compact && "Push"}
            </span>
          )}
        </div>
      );
    case "gap":
      return (
        <span
          className={cn(
            "font-timing",
            row.gap === "Leader" ? "label-caps text-muted-foreground text-xs" : "",
          )}
        >
          {row.gap}
        </span>
      );
    case "int":
      return (
        <span
          className={cn("font-timing", row.catching ? "text-t-green" : "text-muted-foreground")}
        >
          {row.interval}
        </span>
      );
    case "last":
      return <TimeValue value={row.last.value} color={row.last.color} />;
    case "best":
      return <TimeValue value={row.best.value} color={row.best.color} />;
    case "s1":
    case "s2":
    case "s3": {
      const cell = row.sectors[Number(col[1]) - 1]!;
      return <TimeValue value={cell.value} color={cell.color} stale={cell.stale} />;
    }
    case "mini":
      return <MiniSectors segments={row.segments} compact={compact} />;
    case "tyre":
      return row.tyre ? (
        <div
          className="flex items-center gap-2"
          title={`${compoundInfo(row.tyre.compound).label}, ${row.tyre.isNew ? "neuer" : "gebrauchter"} Satz: ${
            row.tyre.age ?? "?"
          } Runden auf diesem Satz (inkl. früherer Runs)`}
        >
          <TyreIcon compound={row.tyre.compound} size={compact ? "sm" : "md"} />
          <span className="font-timing text-muted-foreground text-sm">
            {row.tyre.age ?? ""}
            {!row.tyre.isNew && <sup className="ml-px text-[9px]">U</sup>}
          </span>
        </div>
      ) : null;
    case "stops":
      return (
        <span className="font-timing text-muted-foreground text-sm">
          {meta.kind === "race" ? row.stops || "" : row.laps || ""}
        </span>
      );
    case "status":
      return row.status ? <StatusBadge status={row.status} /> : null;
    default:
      return null;
  }
}

function StatusBadge({ status }: { status: NonNullable<TowerRow["status"]> }) {
  const cls: Record<string, string> = {
    BOX: "bg-t-pit/20 text-foreground",
    OUT: "bg-t-green/15 text-t-green",
    DNF: "bg-t-red/20 text-t-red",
    STOP: "bg-t-red/20 text-t-red",
    ELIM: "text-muted-foreground",
  };
  return (
    <motion.span
      initial={{ opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn("label-caps rounded px-1.5 py-0.5 text-[10px] leading-none", cls[status])}
    >
      {status}
    </motion.span>
  );
}
