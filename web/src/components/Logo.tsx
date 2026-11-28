/** Pitwall wordmark: a stylised timing-screen chevron. Own branding, no F1 marks. */
export function Logo({ className }: { className?: string }) {
  return (
    <div className={className}>
      <div className="flex items-center gap-2">
        <svg viewBox="0 0 28 28" className="size-7" aria-hidden>
          <rect
            x="1"
            y="1"
            width="26"
            height="26"
            rx="5"
            className="fill-primary/15 stroke-primary"
            strokeWidth="1.5"
          />
          <path
            d="M8 20V8h7a4 4 0 0 1 0 8H8"
            className="stroke-primary"
            strokeWidth="2.4"
            fill="none"
            strokeLinejoin="round"
          />
          <path
            d="M17 20h4"
            className="stroke-foreground/60"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
        <span className="font-display text-xl font-bold tracking-[0.18em]">PITWALL</span>
      </div>
    </div>
  );
}
