import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

type HeaderProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Slot opcional a esquerda do titulo (ex.: escudo do clube). */
  leading?: ReactNode;
  className?: string;
};

export function Header({
  title,
  subtitle,
  actions,
  leading,
  className,
}: HeaderProps) {
  return (
    <header
      className={cn(
        "surface border-b border-app px-4 py-3 flex items-center justify-between gap-4",
        className,
      )}
    >
      <div className="flex items-center gap-3">
        {leading ? <div className="flex items-center">{leading}</div> : null}
        <div className="flex flex-col">
          <span className="text-lg font-bold text-brand-2">{title}</span>
          {subtitle ? (
            <span className="text-sm text-muted">{subtitle}</span>
          ) : null}
        </div>
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </header>
  );
}
