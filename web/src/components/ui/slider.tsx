import { Slider as SliderPrimitive } from "radix-ui";
import * as React from "react";
import { cn } from "@/lib/utils";

function Slider({ className, ...props }: React.ComponentProps<typeof SliderPrimitive.Root>) {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      className={cn(
        "relative flex w-full touch-none items-center select-none data-[disabled]:opacity-50",
        className,
      )}
      {...props}
    >
      <SliderPrimitive.Track className="bg-muted relative h-1 w-full grow overflow-hidden rounded-full">
        <SliderPrimitive.Range className="bg-primary absolute h-full" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label="Wert"
        className="border-primary bg-background hover:ring-primary/25 focus-visible:ring-primary/40 block size-3.5 shrink-0 rounded-full border-2 shadow transition-[box-shadow] outline-none hover:ring-4 focus-visible:ring-4"
      />
    </SliderPrimitive.Root>
  );
}

export { Slider };
