/**
 * Auxiliares HTTP do endpoint MCP (parte pura, sem server-only). Toda resposta
 * do endpoint sai com `Cache-Control: no-store`: os dados sao privados por
 * clube e nao podem ser guardados por CDN ou proxy.
 */

export function responder(
  status: number,
  corpo: unknown,
  headersExtras?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headersExtras,
    },
  });
}

/** Recria a resposta com `Cache-Control: no-store`, mantendo corpo e headers. */
export function semCache(res: Response): Response {
  const headers = new Headers(res.headers);
  headers.set("Cache-Control", "no-store");
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

/**
 * Requisicoes com `Origin` de outro host sao recusadas (protecao contra
 * DNS rebinding exigida pela especificacao). Clientes MCP que nao sao
 * navegadores nao enviam `Origin`.
 */
export function origemPermitida(headers: Headers): boolean {
  const origem = headers.get("origin");
  if (!origem) return true;
  const hostRequisicao = (
    headers.get("x-forwarded-host") ??
    headers.get("host") ??
    ""
  )
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (!hostRequisicao) return false;
  try {
    return new URL(origem).host.toLowerCase() === hostRequisicao;
  } catch {
    return false;
  }
}

export const RESPOSTA_401 = { error: "Não autorizado." } as const;

/**
 * 401 sempre igual (sem token, token malformado, invalido, expirado ou
 * revogado: nunca revela o motivo). Com `urlMetadados`, o desafio anuncia o
 * OAuth (RFC 9728): a URL vem de `resolverIssuer`, nunca de entrada do cliente.
 */
export function responder401(urlMetadados?: string): Response {
  return responder(401, RESPOSTA_401, {
    "WWW-Authenticate": urlMetadados
      ? `Bearer resource_metadata="${urlMetadados}", scope="mcp:read"`
      : "Bearer",
  });
}

export function responder405(): Response {
  return responder(
    405,
    { error: "Método não permitido. Use POST." },
    { Allow: "POST" },
  );
}

export function responder403(): Response {
  return responder(403, { error: "Origem não permitida." });
}

export function responder503(): Response {
  return responder(503, {
    error: "Serviço indisponível. Tente novamente em instantes.",
  });
}

function erroJsonRpc(status: number, codigo: number, mensagem: string, extras?: Record<string, string>) {
  return responder(
    status,
    { jsonrpc: "2.0", error: { code: codigo, message: mensagem }, id: null },
    extras,
  );
}

export function responder429(retryAfterSeg: number): Response {
  const seg = Math.max(1, Math.floor(retryAfterSeg));
  return erroJsonRpc(
    429,
    -32000,
    `Limite de requisições por minuto atingido. Tente novamente em ${seg} s.`,
    { "Retry-After": String(seg) },
  );
}

export function responder500(): Response {
  return erroJsonRpc(500, -32603, "Erro interno do servidor.");
}
