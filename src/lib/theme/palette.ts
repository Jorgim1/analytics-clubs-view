import type { ClubColors } from "@/lib/theme/contrast";

/**
 * Paleta padrao do site: identidade inspirada no EA SPORTS FC 27 - fundo preto
 * (com leve tom esverdeado), conteudo branco e destaque em verde-limao.
 * Referencia para a identidade padrao usada na pagina inicial, nos paineis e
 * em clubes sem cores configuradas (HT003 CA3/CA4).
 */
export const PALETTE = {
  // Pretos / grafites (leve tom esverdeado)
  black: "#0b0e0c",
  graphite: "#141815",
  darkGray: "#1f2420",
  // Brancos / claros
  white: "#f5f7f5",
  lightGray: "#c4ccc6",
  // Verdes (destaque FC)
  green: "#3be37a",
  greenDark: "#1fb85b",
  greenLight: "#71f5a0",
} as const;

/** Tema padrao: os 3 tokens quando o clube nao definiu cores (CA3/CA4). */
export const DEFAULT_THEME: ClubColors = {
  cor1: PALETTE.black,
  cor2: PALETTE.white,
  cor3: PALETTE.green,
};
