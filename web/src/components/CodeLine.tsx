import { Check, Copy } from "lucide-react";
import { useState } from "react";

export function CodeLine({ children }: { children: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="group border-border bg-background/80 flex items-center gap-2 rounded-md border px-3 py-2">
      <code className="font-timing text-foreground min-w-0 flex-1 overflow-x-auto text-[12px] whitespace-pre">
        {children}
      </code>
      <button
        type="button"
        aria-label="Kopieren"
        className="text-muted-foreground hover:text-foreground shrink-0 rounded p-1"
        onClick={() => {
          void navigator.clipboard?.writeText(children).then(
            () => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            },
            () => undefined,
          );
        }}
      >
        {copied ? <Check className="text-t-green size-3.5" /> : <Copy className="size-3.5" />}
      </button>
    </div>
  );
}
