import {
  issuerFixoPorAmbiente,
  resolverIssuer,
} from "@/lib/oauth/issuer";

/**
 * Respostas HTTP dos endpoints publicos do OAuth (parte pura: so Web APIs).
 * CORS aberto e SEM credenciais: nunca `Access-Control-Allow-Credentials` e
 * nenhum cookie e lido. Vale so para metadados, /oauth/register e /oauth/token.
 * Nada aqui registra corpo, segredo ou token em log.
 */
export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, MCP-Protocol-Version",
  "Access-Control-Max-Age": "86400",
} as const;

/** Preflight: 204 com os metodos do endpoint. */
export function respostaOptions(metodos: string): Response {
  return new Response(null, {
    status: 204,
    headers: { ...CORS, "Access-Control-Allow-Methods": metodos },
  });
}

/** JSON do OAuth com `no-store`/`no-cache` e CORS (registro, token e erros). */
export function jsonOauth(
  status: number,
  corpo: unknown,
  extras?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      Pragma: "no-cache",
      ...CORS,
      ...extras,
    },
  });
}

/** Erro no formato da RFC 6749 (5.2): `error` e `error_description`. */
export function erroOauth(
  status: number,
  error: string,
  descricao?: string,
  extras?: Record<string, string>,
): Response {
  const corpo: Record<string, string> = { error };
  if (descricao) corpo.error_description = descricao;
  return jsonOauth(status, corpo, extras);
}

/** 405 com `Allow` (metodos nao exportados pela rota). */
export function metodoNaoPermitido(allow: string): Response {
  return erroOauth(405, "invalid_request", "Método não permitido.", {
    Allow: allow,
  });
}

/** 429/503 com `Retry-After` (em segundos, no minimo 1). */
export function respostaTemporaria(
  status: 429 | 503,
  retryAfterSeg?: number,
): Response {
  const extras =
    retryAfterSeg === undefined
      ? undefined
      : { "Retry-After": String(Math.max(1, Math.ceil(retryAfterSeg))) };
  return erroOauth(
    status,
    "temporarily_unavailable",
    status === 429
      ? "Muitas solicitações. Tente novamente em instantes."
      : "Serviço indisponível. Tente novamente em instantes.",
    extras,
  );
}

/**
 * Issuer da requisicao: `NEXT_PUBLIC_SITE_URL` quando definida e valida, senao
 * o host encaminhado. O cabecalho `Origin` nunca e usado.
 */
export function issuerDaRequisicao(h: { get(nome: string): string | null }): string | null {
  return resolverIssuer({
    siteUrlEnv: process.env.NEXT_PUBLIC_SITE_URL,
    host: h.get("host"),
    forwardedHost: h.get("x-forwarded-host"),
    forwardedProto: h.get("x-forwarded-proto"),
  });
}

/**
 * Metadados (GET): cache publico de 60 s so quando o issuer e fixo por
 * ambiente; senao `no-store`, para nenhum cache compartilhado servir um
 * issuer de outro host.
 */
export function jsonMetadados(corpo: unknown, issuerFixo: boolean): Response {
  return new Response(JSON.stringify(corpo), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": issuerFixo ? "public, max-age=60" : "no-store",
      ...CORS,
    },
  });
}

/** Handler comum dos tres documentos de metadados. */
export function responderMetadados(
  req: Request,
  montar: (issuer: string) => Record<string, unknown>,
): Response {
  const issuer = issuerDaRequisicao(req.headers);
  if (!issuer) {
    console.error("[oauth] issuer indeterminado");
    return erroOauth(500, "server_error");
  }
  return jsonMetadados(
    montar(issuer),
    issuerFixoPorAmbiente(process.env.NEXT_PUBLIC_SITE_URL),
  );
}
