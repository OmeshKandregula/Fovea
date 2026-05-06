import * as React from "react";

import { cn } from "@/lib/utils";

type SliderProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "type" | "value" | "defaultValue" | "onChange"
> & {
  value?: number[];
  defaultValue?: number[];
  onValueChange?: (value: number[]) => void;
};

const Slider = React.forwardRef<HTMLInputElement, SliderProps>(
  ({ className, value, defaultValue, min = 0, max = 100, step = 1, onValueChange, disabled, ...props }, ref) => {
    const rawValue = value?.[0] ?? defaultValue?.[0] ?? Number(min);
    const numericMin = Number(min);
    const numericMax = Number(max);
    const numericValue = Number(rawValue);
    const percent = numericMax === numericMin
      ? 0
      : Math.min(100, Math.max(0, ((numericValue - numericMin) / (numericMax - numericMin)) * 100));

    return (
      <span
        className={cn(
          "relative flex h-5 w-full touch-none select-none items-center",
          disabled && "opacity-50",
          className,
        )}
      >
        <span className="absolute left-0 right-0 h-2 overflow-hidden rounded-full bg-secondary">
          <span className="block h-full bg-primary" style={{ width: `${percent}%` }} />
        </span>
        <span
          className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 rounded-full border-2 border-primary bg-background shadow-sm ring-offset-background transition-colors"
          style={{ left: `${percent}%` }}
        />
        <input
          ref={ref}
          type="range"
          min={min}
          max={max}
          step={step}
          value={numericValue}
          disabled={disabled}
          onChange={(event) => onValueChange?.([event.currentTarget.valueAsNumber])}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:pointer-events-none"
          {...props}
        />
      </span>
    );
  },
);
Slider.displayName = "Slider";

export { Slider };
