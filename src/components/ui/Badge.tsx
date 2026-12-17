import type { HTMLAttributes } from "react";

import { cn } from "@/lib/cn";

type Variant = "neutral" | "highlight";

type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  variant?: Variant;
};

const variantClasses: Record<Variant, string> = {
  neutral: "surface-2 text-muted border border-app",
  highlight: "bg-brand-3 text-on-3",
};

export function Badge({
  variant = "neutral",
  className,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  );
}
