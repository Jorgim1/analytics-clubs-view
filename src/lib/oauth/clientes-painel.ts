import "server-only";

import { ehColunaAusente, ehTabelaAusente } from "@/lib/oauth/banco";
import {
  CLIENTES_INDISPONIVEIS,
  LIMITE_CLIENTES_POR_CLUBE,
  montarClientesPainel,
  type ClientesOauthPainel,
  type LinhaListagem,
} from "@/lib/oauth/clientes-painel-core";
import { prepararCliente } from "@/lib/oauth/preparar-cliente";
import type { ClienteNormalizado } from "@/lib/oauth/registro-cliente";
import { CLIENT_ID_REGEX } from "@/lib/oauth/tokens";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * Clientes OAuth do clube (ID e chave gerados no painel). So o hash do segredo
 * e gravado; o valor em claro existe apenas no retorno de `criarClienteDoClube`.
 *
 * NAO importa `mcp-token.ts` (como `grants.ts`): sem ciclo. NUNCA lanca: toda
 * falha vira resultado. O log leva so o `error.code` ou texto fixo (nunca
 * segredo, hash, redirect URI nem nome).
 */
export type {
  ClienteOauthItem,
  ClientesOauthPainel,
} from "@/lib/oauth/clientes-painel-core";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MotivoFalhaCriarCliente =
  | "limite"
  | "equipe_invalida"
  | "sem_permissao"
  | "indisponivel"
  | "erro";

export type ResultadoCriarCliente =
  | { ok: true; clientId: string; clientSecret: string; nome: string }
  | { ok: false; motivo: MotivoFalhaCriarCliente };

/**
 * Cria o cliente do clube pela funcao SQL `oauth_criar_cliente_equipe`, que
 * trava a linha do clube, confere a posse (dono), aplica o limite e insere
 * tudo numa unica chamada. `papel` e `userId` vem da action ja autorizada.
 */
export async function criarClienteDoClube(a: {
  equipeId: string;
  userId: string;
  papel: "dono" | "admin";
  cliente: ClienteNormalizado;
}): Promise<ResultadoCriarCliente> {
  if (!UUID_REGEX.test(a.equipeId)) return { ok: false, motivo: "equipe_invalida" };
  try {
    const { clientId, clientSecret, linha } = prepararCliente(a.cliente);
    // Defesa em profundidade: o painel so cria clientes confidenciais.
    if (!clientSecret || !linha.client_secret_hash) {
      return { ok: false, motivo: "erro" };
    }
    const db = createSupabaseAdminClient();
    const { data, error } = await db.rpc("oauth_criar_cliente_equipe", {
      p_equipe_id: a.equipeId,
      p_dono_esperado: a.papel === "dono" ? a.userId : null,
      p_criado_por: a.userId,
      p_client_id: linha.client_id,
      p_segredo_hash: linha.client_secret_hash,
      p_nome: linha.client_name,
      p_redirect_uri: linha.redirect_uris[0],
      p_limite: LIMITE_CLIENTES_POR_CLUBE,
    });
    if (error) {
      if (ehTabelaAusente(error.code) || ehColunaAusente(error.code)) {
        return { ok: false, motivo: "indisponivel" };
      }
      console.error("[oauth] falha ao criar cliente do clube", {
        codigo: error.code,
      });
      return { ok: false, motivo: "erro" };
    }
    const resultado = (data as { resultado?: unknown } | null)?.resultado;
    switch (resultado) {
      case "ok":
        return { ok: true, clientId, clientSecret, nome: linha.client_name };
      case "limite":
      case "equipe_invalida":
      case "sem_permissao":
        return { ok: false, motivo: resultado };
      default:
        console.error("[oauth] resposta inesperada ao criar cliente do clube");
        return { ok: false, motivo: "erro" };
    }
  } catch (e) {
    console.error("[oauth] falha ao criar cliente do clube", {
      erro: e instanceof Error ? e.name : "desconhecido",
    });
    return { ok: false, motivo: "erro" };
  }
}

/**
 * Clientes cadastrados do clube, do mais recente para o mais antigo. NUNCA
 * seleciona `client_secret_hash`. Migration 0007 ausente: `disponivel: false`.
 */
export async function listarClientesDoClube(
  equipeId: string,
): Promise<ClientesOauthPainel> {
  if (!UUID_REGEX.test(equipeId)) return CLIENTES_INDISPONIVEIS;
  try {
    const db = createSupabaseAdminClient();
    const colunas = "client_id, client_name, redirect_uris, criado_em, ultimo_uso_em";
    const consultar = (cols: string) =>
      db
        .from("oauth_clientes")
        .select(cols)
        .eq("equipe_id", equipeId)
        .order("criado_em", { ascending: false })
        .limit(50);
    // A coluna dono_id_emissao (0008) so serve para saber se a 0008 esta
    // aplicada (o valor nao e usado nem exposto): sem ela, repete a leitura antiga.
    let { data, error } = await consultar(`${colunas}, dono_id_emissao`);
    let semToken = true;
    if (error && ehColunaAusente(error.code)) {
      semToken = false;
      ({ data, error } = await consultar(colunas));
    }
    if (error) {
      if (!ehTabelaAusente(error.code) && !ehColunaAusente(error.code)) {
        console.error("[oauth] falha ao listar clientes do clube", {
          codigo: error.code,
        });
      }
      return CLIENTES_INDISPONIVEIS;
    }
    return montarClientesPainel(
      (data ?? []) as unknown as LinhaListagem[],
      semToken,
    );
  } catch (e) {
    console.error("[oauth] falha ao listar clientes do clube", {
      erro: e instanceof Error ? e.name : "desconhecido",
    });
    return CLIENTES_INDISPONIVEIS;
  }
}

/**
 * Remove o cliente do clube. So apaga com o par (client_id, equipe_id)
 * coincidente: o `clientId` sozinho nunca basta. Os codigos e tokens do
 * cliente caem em cascata (FK on delete cascade).
 */
export async function removerClienteDoClube(
  equipeId: string,
  clientId: string,
): Promise<{ ok: true; removido: boolean } | { ok: false }> {
  if (!UUID_REGEX.test(equipeId) || !CLIENT_ID_REGEX.test(clientId)) {
    return { ok: false };
  }
  try {
    const db = createSupabaseAdminClient();
    const { data, error } = await db
      .from("oauth_clientes")
      .delete()
      .eq("client_id", clientId)
      .eq("equipe_id", equipeId)
      .select("client_id");
    if (error) {
      console.error("[oauth] falha ao remover cliente do clube", {
        codigo: error.code,
      });
      return { ok: false };
    }
    return { ok: true, removido: (data ?? []).length > 0 };
  } catch (e) {
    console.error("[oauth] falha ao remover cliente do clube", {
      erro: e instanceof Error ? e.name : "desconhecido",
    });
    return { ok: false };
  }
}
