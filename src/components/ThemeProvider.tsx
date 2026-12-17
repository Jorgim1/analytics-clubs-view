import type { CSSProperties, ReactNode } from "react";

import { themeCssVars, type ClubColors } from "@/lib/theme/contrast";
import { DEFAULT_THEME } from "@/lib/theme/palette";

type ThemeProviderProps = {
  /** Cores do clube (hex). Ausentes ou invalidas caem na paleta padrao. */
  colors?: Partial<ClubColors>;
  children: ReactNode;
  className?: string;
};

/**
 * Aplica o tema (tokens de cor + cor de texto de contraste) a um escopo.
 *
 * As CSS variables sao injetadas via style inline, entao os componentes que
 * usam brand-1/2/3 e on-1/2/3 mudam de aparencia so trocando as cores (CA2).
 * Sem cores validas, usa a paleta padrao do site (CA4).
 */
export function ThemeProvider({
  colors,
  children,
  className,
}: ThemeProviderProps) {
  const merged: ClubColors = {
    cor1: colors?.cor1 ?? DEFAULT_THEME.cor1,
    cor2: colors?.cor2 ?? DEFAULT_THEME.cor2,
    cor3: colors?.cor3 ?? DEFAULT_THEME.cor3,
  };
  const style = themeCssVars(merged, DEFAULT_THEME) as CSSProperties;
  return (
    <div style={style} className={className}>
      {children}
    </div>
  );
}
