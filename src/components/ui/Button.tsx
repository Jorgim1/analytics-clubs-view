import type { ButtonHTMLAttributes } from "react";

import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
};

const variantClasses: Record<Variant, string> = {
  // Destaque: fundo cor-3, texto de contraste sobre cor-3
  primary: "bg-brand-3 text-on-3 hover:opacity-90",
  // Conteudo sobre superficie derivada do fundo
  secondary: "surface-2 text-brand-2 border border-app hover:opacity-90",
  // Apenas contorno/tinta, sem preenchimento
  ghost: "bg-transparent text-brand-2 hover:surface",
};

export function Button({
  variant = "primary",
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium",
        "transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3",
        "disabled:cursor-not-allowed disabled:opacity-50",
        variantClasses[variant],
        className,
      )}
      {...props}
    />
  );
}
