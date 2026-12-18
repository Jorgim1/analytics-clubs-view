import "server-only";

import {
  avaliarPedido,
  type ClienteLido,
  type ResultadoPedido,
} from "@/lib/oauth/autorizacao-core";
import { lerCliente } from "@/lib/oauth/clientes";
import { CLIENT_ID_REGEX } from "@/lib/oauth/tokens";

type Params = Record<string, string | string[] | undefined>;

/**
 * Le o cliente no banco e delega a `avaliarPedido` (pura). Compartilhado pela
 * pagina (GET) e pelo POST de consentimento, para os dois aplicarem a mesma
 * validacao. Devolve tambem o cliente lido (a pagina mostra o nome). Lanca
 * ErroInfraMcp em falha do banco (inclui migration ausente).
 */
export async function validarPedidoComCliente(
  params: Params,
  issuer: string,
): Promise<{ resultado: ResultadoPedido; cliente: ClienteLido | null }> {
  const bruto = params.client_id;
  const clientId = typeof bruto === "string" ? bruto : null;
  const cliente =
    clientId && CLIENT_ID_REGEX.test(clientId) ? await lerCliente(clientId) : null;
  return { resultado: avaliarPedido(params, cliente, issuer), cliente };
}

export async function validarPedidoAutorizacao(
  params: Params,
  issuer: string,
): Promise<ResultadoPedido> {
  return (await validarPedidoComCliente(params, issuer)).resultado;
}
