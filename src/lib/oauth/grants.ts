import "server-only";

import {
  APLICATIVOS_INDISPONIVEIS,
  LIMITE_APLICATIVOS,
  montarAplicativos,
  type AplicativosOauth,
} from "@/lib/oauth/aplicativos-core";
import { ehTabelaAusente } from "@/lib/oauth/banco";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * Grants OAuth de uma equipe: revogacao em cascata e lista para o painel.
 *
 * NAO importa `mcp-token.ts` (que importa este modulo): sem ciclo. NUNCA lanca:
 * toda falha vira `{ ok: false }` ou `disponivel: false`, e o log leva so o
 * `error.code`.
 */
export type { AplicativoOauth, AplicativosOauth } from "@/lib/oauth/aplicativos-core";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Revoga os grants OAuth da equipe PRESOS AO TOKEN do clube (funcao SQL
 * `oauth_revogar_equipe`): clientes DCR e, antes da 0008, clientes do clube. Com
 * a 0008, os grants sem token (clientes criados no painel) NAO sao tocados:
 * gerar outro token ou revogar o token nao os derruba; saem quando o cliente e
 * removido ou o clube muda de dono, e excluido ou transferido (ver
 * `apagarClientesOauthDaEquipe`). Idempotente. Migration 0006 ausente: no-op
 * com `ok: true` (nao ha grants).
 */
export async function revogarGrantsOauthDaEquipe(
  equipeId: string,
): Promise<{ ok: boolean }> {
  if (!UUID_REGEX.test(equipeId)) return { ok: false };
  try {
    const db = createSupabaseAdminClient();
    const { error } = await db.rpc("oauth_revogar_equipe", {
      p_equipe_id: equipeId,
    });
    if (error) {
      if (ehTabelaAusente(error.code)) return { ok: true };
      console.error("[oauth] falha ao revogar grants", { codigo: error.code });
      return { ok: false };
    }
    return { ok: true };
  } catch (e) {
    console.error("[oauth] falha ao revogar grants", {
      erro: e instanceof Error ? e.name : "desconhecido",
    });
    return { ok: false };
  }
}

/**
 * Apaga os clientes OAuth do clube (funcao SQL `oauth_apagar_clientes_equipe`);
 * as FKs em cascata apagam tambem os codigos e tokens deles. Usada quando o
 * clube muda de dono, e excluido ou transferido. Idempotente. Migration 0007
 * ausente: no-op com `ok: true` (nao ha clientes do clube).
 */
export async function apagarClientesOauthDaEquipe(
  equipeId: string,
): Promise<{ ok: boolean }> {
  if (!UUID_REGEX.test(equipeId)) return { ok: false };
  try {
    const db = createSupabaseAdminClient();
    const { error } = await db.rpc("oauth_apagar_clientes_equipe", {
      p_equipe_id: equipeId,
    });
    if (error) {
      if (ehTabelaAusente(error.code)) return { ok: true };
      console.error("[oauth] falha ao apagar clientes do clube", {
        codigo: error.code,
      });
      return { ok: false };
    }
    return { ok: true };
  } catch (e) {
    console.error("[oauth] falha ao apagar clientes do clube", {
      erro: e instanceof Error ? e.name : "desconhecido",
    });
    return { ok: false };
  }
}

type LinhaToken = { client_id: string; conectado_em: string };
type LinhaCliente = { client_id: string; client_name: string };

/**
 * Aplicativos conectados da equipe: uma linha por familia ativa (nao revogada,
 * par vigente, refresh nao expirado), da mais recente para a mais antiga. Le
 * ate 21 para saber se ha mais de 20.
 */
export async function listarAplicativosOauth(
  equipeId: string,
): Promise<AplicativosOauth> {
  if (!UUID_REGEX.test(equipeId)) return APLICATIVOS_INDISPONIVEIS;
  try {
    const db = createSupabaseAdminClient();
    const { data, error } = await db
      .from("oauth_tokens")
      .select("client_id, conectado_em")
      .eq("equipe_id", equipeId)
      // So os grants presos ao token (o "Desconectar aplicativos" os derruba);
      // as conexoes do painel (token_hash nulo) saem pelo "Remover" do cliente.
      .not("token_hash", "is", null)
      .is("revogado_em", null)
      .is("refresh_usado_em", null)
      .gt("refresh_expira_em", new Date().toISOString())
      .order("conectado_em", { ascending: false })
      .limit(LIMITE_APLICATIVOS + 1);
    if (error) {
      if (!ehTabelaAusente(error.code)) {
        console.error("[oauth] falha ao listar aplicativos", {
          codigo: error.code,
        });
      }
      return APLICATIVOS_INDISPONIVEIS;
    }
    const linhas = (data ?? []) as unknown as LinhaToken[];
    if (linhas.length === 0) return montarAplicativos([], new Map());

    const ids = Array.from(new Set(linhas.map((l) => l.client_id)));
    const { data: clientes, error: erroClientes } = await db
      .from("oauth_clientes")
      .select("client_id, client_name")
      .in("client_id", ids);
    if (erroClientes) {
      console.error("[oauth] falha ao ler nomes dos aplicativos", {
        codigo: erroClientes.code,
      });
    }
    const nomes = new Map<string, string>();
    for (const c of (clientes ?? []) as unknown as LinhaCliente[]) {
      nomes.set(c.client_id, c.client_name);
    }
    return montarAplicativos(linhas, nomes);
  } catch (e) {
    console.error("[oauth] falha ao listar aplicativos", {
      erro: e instanceof Error ? e.name : "desconhecido",
    });
    return APLICATIVOS_INDISPONIVEIS;
  }
}
