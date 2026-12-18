import "server-only";
import { ErroInfraMcp } from "@/lib/mcp-token";
import { ehTabelaAusente } from "@/lib/oauth/banco";
import type {
  Armazenamento,
  LinhaCodigo,
  ResultadoAtomico,
} from "@/lib/oauth/fluxo";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * Armazenamento do token endpoint sobre o Supabase. Consumir o code e rotacionar
 * o refresh sao SEMPRE uma chamada a funcao SQL atomica (nenhum "le e depois
 * grava" aqui). Loga so o codigo do erro.
 */
function falhaInfra(operacao: string, codigo: string | undefined): never {
  console.error(`[oauth] falha em ${operacao}`, {
    codigo: codigo ?? "desconhecido",
    semMigration: ehTabelaAusente(codigo),
  });
  throw new ErroInfraMcp(codigo ?? "desconhecido");
}

const RESULTADOS = new Set(["ok", "reuso", "invalido"]);

function lerResultado(operacao: string, data: unknown): ResultadoAtomico {
  const j = (Array.isArray(data) ? data[0] : data) as
    | Record<string, unknown>
    | null
    | undefined;
  const resultado = j && typeof j === "object" ? j.resultado : undefined;
  if (typeof resultado !== "string" || !RESULTADOS.has(resultado)) {
    return falhaInfra(operacao, "resposta_invalida");
  }
  const texto = (v: unknown): string | undefined =>
    typeof v === "string" ? v : undefined;
  return {
    resultado: resultado as ResultadoAtomico["resultado"],
    equipeId: texto(j?.equipe_id),
    clientId: texto(j?.client_id),
    familiaId: texto(j?.familia_id),
    escopo: texto(j?.escopo),
    recurso: texto(j?.recurso),
  };
}

type LinhaCodigoBanco = {
  code_hash: string;
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  expira_em: string;
  usado_em: string | null;
};

export const armazenamentoSupabase: Armazenamento = {
  async buscarCodigo(codeHash: string): Promise<LinhaCodigo | null> {
    const db = createSupabaseAdminClient();
    const { data, error } = await db
      .from("oauth_codigos")
      .select("code_hash, client_id, redirect_uri, code_challenge, expira_em, usado_em")
      .eq("code_hash", codeHash)
      .maybeSingle();
    if (error) falhaInfra("leitura de code", error.code);
    if (!data) return null;
    const l = data as unknown as LinhaCodigoBanco;
    return {
      codeHash: l.code_hash,
      clientId: l.client_id,
      redirectUri: l.redirect_uri,
      codeChallenge: l.code_challenge,
      expiraEm: l.expira_em,
      usadoEm: l.usado_em,
    };
  },

  async consumirCodigo(a) {
    const db = createSupabaseAdminClient();
    const { data, error } = await db.rpc("oauth_consumir_codigo", {
      p_code_hash: a.codeHash,
      p_access_hash: a.accessHash,
      p_refresh_hash: a.refreshHash,
      p_access_expira: a.accessExpira,
      p_refresh_expira: a.refreshExpira,
    });
    if (error) falhaInfra("troca de code", error.code);
    return lerResultado("troca de code", data);
  },

  async rotarRefresh(a) {
    const db = createSupabaseAdminClient();
    const { data, error } = await db.rpc("oauth_rotar_refresh", {
      p_refresh_hash: a.refreshHash,
      p_client_id: a.clientId,
      p_novo_access_hash: a.novoAccessHash,
      p_novo_refresh_hash: a.novoRefreshHash,
      p_access_expira: a.accessExpira,
      p_refresh_expira: a.refreshExpira,
    });
    if (error) falhaInfra("rotação de refresh", error.code);
    return lerResultado("rotação de refresh", data);
  },
};
