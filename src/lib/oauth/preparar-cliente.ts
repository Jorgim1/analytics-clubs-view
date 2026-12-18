import type { ClienteNormalizado } from "@/lib/oauth/registro-cliente";
import { gerarClientId, gerarClientSecret } from "@/lib/oauth/tokens";

/**
 * Credenciais e linha de `oauth_clientes` de um cliente novo (parte pura: sem
 * banco). Funcao COMUM do registro automatico (DCR) e do painel do clube: o
 * `client_id` (acmcli_...), o segredo (acms_..., 256 bits) e o hash saem daqui.
 */
export type LinhaNovoCliente = {
  client_id: string;
  client_secret_hash: string | null;
  metodo_auth: ClienteNormalizado["metodoAuth"];
  client_name: string;
  redirect_uris: string[];
};

export type ClientePreparado = {
  clientId: string;
  /** Em claro: so existe aqui, para a resposta que o entrega uma vez. */
  clientSecret: string | null;
  /** Linha para gravar: nunca contem o segredo em claro. */
  linha: LinhaNovoCliente;
};

export function prepararCliente(c: ClienteNormalizado): ClientePreparado {
  const clientId = gerarClientId();
  const segredo = c.metodoAuth === "none" ? null : gerarClientSecret();
  return {
    clientId,
    clientSecret: segredo ? segredo.valor : null,
    linha: {
      client_id: clientId,
      client_secret_hash: segredo ? segredo.hash : null,
      metodo_auth: c.metodoAuth,
      client_name: c.clientName,
      redirect_uris: c.redirectUris,
    },
  };
}
