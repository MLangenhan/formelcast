import { compoundInfo } from "@/lib/tyres";
import { cn } from "@/lib/utils";

export function TyreIcon({
  compound,
  size = "md",
  className,
}: {
  compound: string | null | undefined;
  size?: "sm" | "md";
  className?: string;
}) {
  const info = compoundInfo(compound);
  return (
    <span
      title={info.label}
      className={cn(
        "font-display inline-grid shrink-0 place-items-center rounded-full border-2 leading-none font-bold",
        size === "md" ? "size-5 text-[11px]" : "size-4 text-[9px]",
        info.cls,
        className,
      )}
    >
      {info.letter}
    </span>
  );
}
