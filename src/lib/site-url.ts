import "server-only";

import { headers } from "next/headers";

const HOST_RE = /^[a-z0-9.-]+(:\d+)?$/i;

/** Aceita so http/https e devolve a origin normalizada, ou null. */
function origemValida(valor: string | null | undefined): string | null {
  if (!valor) return null;
  try {
    const url = new URL(valor);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Origem publica do site para montar links de callback. Ordem: env opcional
 * NEXT_PUBLIC_SITE_URL, header origin, x-forwarded-host/host. Retorna null se
 * nada for confiavel. O Supabase ainda confere o redirectTo contra a allowlist
 * de Redirect URLs do painel.
 */
export function getSiteOrigin(): string | null {
  const daEnv = origemValida(process.env.NEXT_PUBLIC_SITE_URL);
  if (daEnv) return daEnv;

  const h = headers();
  const doHeader = origemValida(h.get("origin"));
  if (doHeader) return doHeader;

  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "")
    .split(",")[0]
    .trim();
  if (!host || !HOST_RE.test(host)) return null;
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host);
  const proto = local
    ? "http"
    : (h.get("x-forwarded-proto") ?? "https").split(",")[0].trim();
  return origemValida(`${proto}://${host}`);
}
