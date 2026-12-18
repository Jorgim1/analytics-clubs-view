/** Escopos do OAuth do MCP. */
export const ESCOPO_LEITURA = "mcp:read";
export const ESCOPO_OFFLINE = "offline_access";

/**
 * Resolve o escopo pedido. Ausente ou vazio vira `mcp:read`; `mcp:read` esta
 * sempre incluido; qualquer escopo desconhecido recusa o pedido. O resultado e
 * canonico: `mcp:read` e, se pedido, `offline_access`, nessa ordem.
 */
export function resolverEscopo(
  solicitado: string | null | undefined,
): { ok: true; escopo: string } | { ok: false } {
  const texto = (solicitado ?? "").trim();
  if (!texto) return { ok: true, escopo: ESCOPO_LEITURA };
  const itens = texto.split(/ +/);
  let offline = false;
  for (const item of itens) {
    if (item === ESCOPO_OFFLINE) offline = true;
    else if (item !== ESCOPO_LEITURA) return { ok: false };
  }
  return {
    ok: true,
    escopo: offline ? `${ESCOPO_LEITURA} ${ESCOPO_OFFLINE}` : ESCOPO_LEITURA,
  };
}

export function escopoTemLeitura(escopo: string): boolean {
  return escopo.split(" ").includes(ESCOPO_LEITURA);
}
