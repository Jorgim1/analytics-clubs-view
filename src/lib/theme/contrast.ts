/**
 * Utilitarios de cor e contraste (WCAG 2.1).
 *
 * Funcoes puras (sem efeitos), faceis de testar. Usadas pelo ThemeProvider
 * para calcular a cor de texto de melhor contraste sobre cada token (CA5) e
 * para montar as CSS variables do tema do clube (HT009).
 */

export type Rgb = { r: number; g: number; b: number };

const BLACK: Rgb = { r: 10, g: 10, b: 10 };
const WHITE: Rgb = { r: 245, g: 245, b: 245 };

/** Converte um hex (#RGB ou #RRGGBB, com ou sem #) para RGB. */
export function hexToRgb(hex: string): Rgb | null {
  if (typeof hex !== "string") return null;
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) {
    h = h
      .split("")
      .map((c) => c + c)
      .join("");
  }
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

/** Valida um codigo de cor hexadecimal (#RGB ou #RRGGBB). */
export function isValidHex(hex: string): boolean {
  return hexToRgb(hex) !== null;
}

/** Formata um RGB como "r g b" (formato das CSS variables com <alpha-value>). */
export function rgbToCssTriplet({ r, g, b }: Rgb): string {
  return `${r} ${g} ${b}`;
}

function channelLuminance(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Luminancia relativa (WCAG 2.1), de 0 (preto) a 1 (branco). */
export function relativeLuminance(rgb: Rgb): number {
  return (
    0.2126 * channelLuminance(rgb.r) +
    0.7152 * channelLuminance(rgb.g) +
    0.0722 * channelLuminance(rgb.b)
  );
}

/** Razao de contraste (WCAG), de 1:1 a 21:1. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Escolhe a cor de texto (claro ou escuro) de melhor contraste sobre `bg`.
 * Deterministico: retorna o que tiver maior razao de contraste.
 */
export function bestTextColor(bg: Rgb): Rgb {
  return contrastRatio(WHITE, bg) >= contrastRatio(BLACK, bg) ? WHITE : BLACK;
}

/** Meta minima de contraste para texto normal (WCAG 2.1 AA). */
export const WCAG_AA_NORMAL = 4.5;

/** True se o par de cores atinge WCAG 2.1 AA para texto normal. */
export function meetsAaNormal(fg: Rgb, bg: Rgb): boolean {
  return contrastRatio(fg, bg) >= WCAG_AA_NORMAL;
}

export type ClubColors = {
  cor1: string;
  cor2: string;
  cor3: string;
};

/**
 * Monta o objeto de CSS variables do tema a partir de 3 cores hex.
 * Cada token recebe seu triplet e a cor de texto (--on-color-*) de melhor
 * contraste. Cores invalidas caem no fallback informado (paleta padrao).
 */
export function themeCssVars(
  colors: ClubColors,
  fallback: ClubColors,
): Record<string, string> {
  const c1 = hexToRgb(colors.cor1) ?? hexToRgb(fallback.cor1)!;
  const c2 = hexToRgb(colors.cor2) ?? hexToRgb(fallback.cor2)!;
  const c3 = hexToRgb(colors.cor3) ?? hexToRgb(fallback.cor3)!;
  return {
    "--color-1": rgbToCssTriplet(c1),
    "--color-2": rgbToCssTriplet(c2),
    "--color-3": rgbToCssTriplet(c3),
    "--on-color-1": rgbToCssTriplet(bestTextColor(c1)),
    "--on-color-2": rgbToCssTriplet(bestTextColor(c2)),
    "--on-color-3": rgbToCssTriplet(bestTextColor(c3)),
  };
}
