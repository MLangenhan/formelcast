import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A section without a box: accent-bar heading, content flows on the backdrop. */
export function Panel({
  title,
  right,
  children,
  className,
  bodyClassName,
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("flex min-h-0 flex-col", className)}>
      <header className="flex items-center justify-between gap-2 pb-1.5">
        <h2 className="section-title">{title}</h2>
        {right}
      </header>
      <div className={cn("min-h-0 flex-1", bodyClassName)}>{children}</div>
    </section>
  );
}
