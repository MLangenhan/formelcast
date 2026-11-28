import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Panel({
  title,
  right,
  children,
  className,
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn("border-border bg-card/60 flex min-h-0 flex-col rounded-lg border", className)}
    >
      <header className="border-border flex items-center justify-between gap-2 border-b px-3 py-2">
        <h2 className="label-caps text-muted-foreground text-xs">{title}</h2>
        {right}
      </header>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}
