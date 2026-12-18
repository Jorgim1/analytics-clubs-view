import "server-only";
import { ErroInfraMcp } from "@/lib/mcp-token";
import { ehColunaAusente, ehTabelaAusente } from "@/lib/oauth/banco";
import type { ClienteLido } from "@/lib/oauth/autorizacao-core";
import { prepararCliente } from "@/lib/oauth/preparar-cliente";
import type { ClienteNormalizado } from "@/lib/oauth/registro-cliente";
import { CLIENT_ID_REGEX } from "@/lib/oauth/tokens";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * Clientes OAuth registrados por DCR (globais). So o hash do segredo e gravado.
 * Loga so o codigo do erro (nunca valores). Os clientes do clube (painel) ficam
 * em `clientes-painel.ts`.
 */
export const TETO_CLIENTES = 5000;

/** Teto de clientes atingido mesmo depois da purga sincrona. */
export class ErroTetoClientes extends Error {
  constructor() {
    super("Teto de clientes OAuth atingido.");
    this.name = "ErroTetoClientes";
  }
}

function falhaInfra(operacao: string, codigo: string | undefined): never {
  console.error(`[oauth] falha em ${operacao}`, {
    codigo: codigo ?? "desconhecido",
    semMigration: ehTabelaAusente(codigo),
  });
  throw new ErroInfraMcp(codigo ?? "desconhecido");
}

type LinhaCliente = {
  client_id: string;
  client_secret_hash: string | null;
  metodo_auth: string;
  client_name: string;
  redirect_uris: string[];
};

export async function lerCliente(
  clientId: string,
): Promise<
  (ClienteLido & { metodoAuth: string; segredoHash: string | null }) | null
> {
  if (!CLIENT_ID_REGEX.test(clientId)) return null;
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("oauth_clientes")
    .select("client_id, client_secret_hash, metodo_auth, client_name, redirect_uris")
    .eq("client_id", clientId)
    .maybeSingle();
  if (error) falhaInfra("leitura de cliente", error.code);
  if (!data) return null;
  const linha = data as unknown as LinhaCliente;
  return {
    clientId: linha.client_id,
    nome: linha.client_name,
    redirectUris: linha.redirect_uris,
    metodoAuth: linha.metodo_auth,
    segredoHash: linha.client_secret_hash,
  };
}

/**
 * Clube dono do cliente (criado no painel), ou null para cliente DCR, cliente
 * inexistente ou migration 0007 ainda nao aplicada (coluna ausente: nao ha
 * clientes do clube).
 */
export async function equipeDoCliente(clientId: string): Promise<string | null> {
  if (!CLIENT_ID_REGEX.test(clientId)) return null;
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("oauth_clientes")
    .select("equipe_id")
    .eq("client_id", clientId)
    .maybeSingle();
  if (error) {
    if (ehColunaAusente(error.code)) return null;
    falhaInfra("leitura do clube do cliente", error.code);
  }
  const equipeId = (data as { equipe_id?: string | null } | null)?.equipe_id;
  return equipeId ?? null;
}

/**
 * Conta so os clientes DCR (equipe_id nulo): os clientes do clube tem limite
 * proprio e nao consomem o teto do registro automatico. Sem a migration 0007
 * (coluna ausente) conta todos, que sao todos DCR.
 */
export async function contarClientes(): Promise<number> {
  const db = createSupabaseAdminClient();
  const { count, error } = await db
    .from("oauth_clientes")
    .select("client_id", { count: "exact", head: true })
    .is("equipe_id", null);
  if (error && ehColunaAusente(error.code)) {
    const semFiltro = await db
      .from("oauth_clientes")
      .select("client_id", { count: "exact", head: true });
    if (semFiltro.error) falhaInfra("contagem de clientes", semFiltro.error.code);
    return semFiltro.count ?? 0;
  }
  if (error) falhaInfra("contagem de clientes", error.code);
  return count ?? 0;
}

/** Apaga clientes vencidos (funcao SQL, lote de 500). Devolve quantos apagou. */
export async function purgarClientesExpirados(): Promise<number> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("oauth_limpar_clientes_expirados");
  if (error) falhaInfra("limpeza de clientes", error.code);
  return Number(data ?? 0);
}

/**
 * Registra o cliente. Ao atingir o teto, purga clientes vencidos de forma
 * sincrona e conta de novo uma unica vez; se ainda estiver no teto, lanca
 * ErroTetoClientes (a rota responde 503).
 */
export async function registrarCliente(
  c: ClienteNormalizado,
): Promise<{ clientId: string; clientSecret?: string }> {
  if ((await contarClientes()) >= TETO_CLIENTES) {
    await purgarClientesExpirados();
    if ((await contarClientes()) >= TETO_CLIENTES) throw new ErroTetoClientes();
  }
  // Funcao comum com o painel; a linha do DCR NAO envia equipe_id/criado_por
  // (continua valida antes da migration 0007).
  const { clientId, clientSecret, linha } = prepararCliente(c);
  const db = createSupabaseAdminClient();
  const { error } = await db.from("oauth_clientes").insert(linha);
  if (error) falhaInfra("registro de cliente", error.code);
  return clientSecret ? { clientId, clientSecret } : { clientId };
}
