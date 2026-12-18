import "server-only";
import { ErroInfraMcp } from "@/lib/mcp-token";
import { ehTabelaAusente } from "@/lib/oauth/banco";
import type { ClienteLido } from "@/lib/oauth/autorizacao-core";
import type { ClienteNormalizado } from "@/lib/oauth/registro-cliente";
import {
  CLIENT_ID_REGEX,
  gerarClientId,
  gerarClientSecret,
} from "@/lib/oauth/tokens";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * Clientes OAuth registrados por DCR. So o hash do segredo e gravado. Loga so
 * o codigo do erro (nunca valores).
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

export async function contarClientes(): Promise<number> {
  const db = createSupabaseAdminClient();
  const { count, error } = await db
    .from("oauth_clientes")
    .select("client_id", { count: "exact", head: true });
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
  const clientId = gerarClientId();
  const segredo = c.metodoAuth === "none" ? null : gerarClientSecret();
  const db = createSupabaseAdminClient();
  const { error } = await db.from("oauth_clientes").insert({
    client_id: clientId,
    client_secret_hash: segredo ? segredo.hash : null,
    metodo_auth: c.metodoAuth,
    client_name: c.clientName,
    redirect_uris: c.redirectUris,
  });
  if (error) falhaInfra("registro de cliente", error.code);
  return segredo
    ? { clientId, clientSecret: segredo.valor }
    : { clientId };
}
