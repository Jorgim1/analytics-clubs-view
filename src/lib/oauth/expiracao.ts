/** Tempos de vida (aplicados no servidor; o SQL confere de novo). */
export const TTL_ACCESS_SEG = 3600;
/** 60 dias, deslizante: cada rotacao emite um refresh novo com 60 dias. */
export const TTL_REFRESH_SEG = 5_184_000;
export const TTL_CODIGO_SEG = 300;

function somar(agoraMs: number, segundos: number): string {
  return new Date(agoraMs + segundos * 1000).toISOString();
}

export function calcularExpiracoes(agoraMs: number): {
  accessExpiraEm: string;
  refreshExpiraEm: string;
} {
  return {
    accessExpiraEm: somar(agoraMs, TTL_ACCESS_SEG),
    refreshExpiraEm: somar(agoraMs, TTL_REFRESH_SEG),
  };
}

export function calcularExpiraCodigo(agoraMs: number): string {
  return somar(agoraMs, TTL_CODIGO_SEG);
}

/** Vale ate o instante exato da expiracao (expira_em > agora). Data invalida expira. */
export function expirou(iso: string, agoraMs: number): boolean {
  const limite = Date.parse(iso);
  if (Number.isNaN(limite)) return true;
  return limite <= agoraMs;
}
