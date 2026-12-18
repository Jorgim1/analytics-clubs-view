import "server-only";

import {
  derivarChaveCsrf,
  gerarTokenFormulario,
  verificarTokenFormulario,
  type ParametrosForm,
} from "@/lib/oauth/csrf";
import type { PedidoAutorizacao } from "@/lib/oauth/autorizacao-core";

/**
 * Token de formulario (CSRF) da pagina de consentimento. A chave e derivada
 * (HKDF) de SUPABASE_SERVICE_ROLE_KEY; a chave de servico nao e usada direto.
 * Sem a variavel, devolve null e quem chama trata como "indisponivel".
 */
let chaveEmCache: { base: string; chave: Buffer } | null = null;

function chave(): Buffer | null {
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base) return null;
  if (!chaveEmCache || chaveEmCache.base !== base) {
    chaveEmCache = { base, chave: derivarChaveCsrf(base) };
  }
  return chaveEmCache.chave;
}

/** O `PedidoAutorizacao` normalizado e exatamente o que o HMAC cobre. */
function parametros(p: PedidoAutorizacao): ParametrosForm {
  return {
    clientId: p.clientId,
    redirectUri: p.redirectUri,
    codeChallenge: p.codeChallenge,
    state: p.state,
    escopo: p.escopo,
    recurso: p.recurso,
  };
}

export function gerarCsrfDoPedido(p: PedidoAutorizacao): string | null {
  const k = chave();
  if (!k) return null;
  return gerarTokenFormulario(k, parametros(p), Date.now());
}

export function verificarCsrfDoPedido(
  p: PedidoAutorizacao,
  token: string,
): boolean {
  const k = chave();
  if (!k) return false;
  return verificarTokenFormulario(k, token, parametros(p), Date.now());
}
