import "server-only";

import type { ContextoMcp } from "@/lib/mcp/contexto";
import {
  RATE_LIMIT_POR_MINUTO,
  compararHashes,
  gerarTokenBruto,
  hashToken,
  TOKEN_REGEX,
} from "@/lib/mcp/token-core";
import {
  apagarClientesOauthDaEquipe,
  revogarGrantsOauthDaEquipe,
} from "@/lib/oauth/grants";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

/**
 * Tokens de acesso do servidor MCP (um por clube). Guarda so o hash SHA-256.
 *
 * Nunca registrar em log o token, o hash, o cabecalho Authorization nem o
 * objeto de erro do Supabase inteiro (o `details` de uma violacao de unique
 * inclui o valor do hash): logar so `error.code` e texto fixo.
 */

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Intervalo minimo entre gravacoes de ultimo_uso_em. */
const INTERVALO_ULTIMO_USO_MS = 60_000;

/** Tabela/funcao inexistente: migration 0005 ainda nao aplicada. */
const CODIGOS_SEM_MIGRATION = new Set(["42P01", "PGRST205", "PGRST202"]);

/** Falha de infraestrutura (banco fora, migration pendente): nao e "token ruim". */
export class ErroInfraMcp extends Error {
  readonly codigo: string;
  constructor(codigo: string) {
    super("Falha de infraestrutura do MCP.");
    this.name = "ErroInfraMcp";
    this.codigo = codigo;
  }
}

export type StatusTokenMcp = {
  /** false quando a migration 0005 ainda nao foi aplicada. */
  disponivel: boolean;
  ativo: boolean;
  prefixo: string | null;
  criadoEm: string | null;
  ultimoUsoEm: string | null;
};

const STATUS_SEM_TOKEN: StatusTokenMcp = {
  disponivel: true,
  ativo: false,
  prefixo: null,
  criadoEm: null,
  ultimoUsoEm: null,
};

type EquipeEmbutida = {
  club_id: number | null;
  nome_oficial: string | null;
  nome_cadastro: string | null;
  excluida: boolean;
  dono_id: string | null;
};

type LinhaToken = {
  equipe_id: string;
  token_hash: string;
  token_prefixo: string | null;
  criado_em: string | null;
  ultimo_uso_em: string | null;
  revogado_em: string | null;
  dono_id_emissao: string | null;
  equipes: EquipeEmbutida | EquipeEmbutida[] | null;
};

const COLUNAS_TOKEN =
  "equipe_id, token_hash, token_prefixo, criado_em, ultimo_uso_em, revogado_em, dono_id_emissao, " +
  "equipes!inner(club_id, nome_oficial, nome_cadastro, excluida, dono_id)";

function equipeDe(linha: LinhaToken): EquipeEmbutida | null {
  const e = linha.equipes;
  if (!e) return null;
  return Array.isArray(e) ? (e[0] ?? null) : e;
}

/** Regras de validade comuns ao endpoint e ao painel. */
function tokenValeParaEquipe(linha: LinhaToken): boolean {
  if (linha.revogado_em) return false;
  const equipe = equipeDe(linha);
  if (!equipe || equipe.excluida) return false;
  // Dono atual diferente do dono da emissao: o token nao e herdado.
  return (equipe.dono_id ?? null) === (linha.dono_id_emissao ?? null);
}

function semMigration(codigo: string | undefined): boolean {
  return !!codigo && CODIGOS_SEM_MIGRATION.has(codigo);
}

/**
 * Estado do token para o painel. Aplica as mesmas regras de validade do
 * endpoint, para o painel nunca mostrar "ativo" um token que o endpoint rejeita.
 */
export async function buscarStatusTokenMcp(
  equipeId: string,
): Promise<StatusTokenMcp> {
  if (!UUID_REGEX.test(equipeId)) return STATUS_SEM_TOKEN;
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("mcp_tokens")
    .select(COLUNAS_TOKEN)
    .eq("equipe_id", equipeId)
    .maybeSingle();

  if (error) {
    if (semMigration(error.code)) {
      return { ...STATUS_SEM_TOKEN, disponivel: false };
    }
    console.error("[mcp] falha ao ler status do token", { codigo: error.code });
    return STATUS_SEM_TOKEN;
  }
  if (!data) return STATUS_SEM_TOKEN;

  const linha = data as unknown as LinhaToken;
  if (!tokenValeParaEquipe(linha)) return STATUS_SEM_TOKEN;
  return {
    disponivel: true,
    ativo: true,
    prefixo: linha.token_prefixo,
    criadoEm: linha.criado_em,
    ultimoUsoEm: linha.ultimo_uso_em,
  };
}

export type ResultadoEmitirTokenMcp =
  | { ok: true; token: string; status: StatusTokenMcp }
  | { ok: false; erro: string };

/**
 * Gera um novo token para a equipe e substitui o anterior (upsert por
 * equipe_id, revogado_em = null). `papel` e `criadoPor` vem da action ja
 * autorizada. O token em claro existe so no retorno desta funcao.
 */
export async function emitirTokenMcp(
  equipeId: string,
  criadoPor: string,
  papel: "dono" | "admin",
): Promise<ResultadoEmitirTokenMcp> {
  if (!UUID_REGEX.test(equipeId)) return { ok: false, erro: "Clube inválido." };

  const db = createSupabaseAdminClient();
  const { data: equipe, error: erroEquipe } = await db
    .from("equipes")
    .select("id, dono_id, excluida")
    .eq("id", equipeId)
    .maybeSingle();
  if (erroEquipe) {
    console.error("[mcp] falha ao ler equipe", { codigo: erroEquipe.code });
    return { ok: false, erro: "Não foi possível gerar o token agora." };
  }
  if (!equipe || equipe.excluida) {
    return { ok: false, erro: "Clube não encontrado." };
  }

  // Dono: o proprio usuario que a action acabou de autorizar. Admin: o dono
  // lido agora. Se o dono mudar depois, o token deixa de valer.
  const donoEmissao =
    papel === "dono" ? criadoPor : ((equipe.dono_id as string | null) ?? null);

  const { token, hash, prefixo } = gerarTokenBruto();
  const agora = new Date().toISOString();
  const { error } = await db.from("mcp_tokens").upsert(
    {
      equipe_id: equipeId,
      token_hash: hash,
      token_prefixo: prefixo,
      dono_id_emissao: donoEmissao,
      criado_em: agora,
      criado_por: criadoPor,
      ultimo_uso_em: null,
      revogado_em: null,
      janela_inicio: null,
      janela_contagem: 0,
    },
    { onConflict: "equipe_id" },
  );
  if (error) {
    console.error("[mcp] falha ao gravar token", { codigo: error.code });
    return {
      ok: false,
      erro: semMigration(error.code)
        ? "O acesso por IA ainda não foi habilitado neste ambiente."
        : "Não foi possível gerar o token agora.",
    };
  }

  // Token novo: os acessos OAuth presos a geracao anterior (clientes DCR) deixam
  // de valer. A validacao em tempo de requisicao ja os derruba; a cascata os
  // remove do painel. As conexoes de clientes do clube (sem token) nao sao afetadas.
  await revogarGrantsOauthDaEquipe(equipeId);

  return {
    ok: true,
    token,
    status: {
      disponivel: true,
      ativo: true,
      prefixo,
      criadoEm: agora,
      ultimoUsoEm: null,
    },
  };
}

export type ResultadoRevogarTokenMcp =
  | { ok: true; revogou: boolean }
  | { ok: false };

async function revogar(
  equipeId: string,
  tolerarSemMigration: boolean,
): Promise<ResultadoRevogarTokenMcp> {
  if (!UUID_REGEX.test(equipeId)) return { ok: false };
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("mcp_tokens")
    .update({ revogado_em: new Date().toISOString() })
    .eq("equipe_id", equipeId)
    .is("revogado_em", null)
    .select("equipe_id");
  if (error) {
    if (tolerarSemMigration && semMigration(error.code)) {
      return { ok: true, revogou: false };
    }
    console.error("[mcp] falha ao revogar token", { codigo: error.code });
    return { ok: false };
  }
  // Cascata: derruba tambem os grants OAuth presos ao token (sempre,
  // idempotente); os de clientes do clube (sem token) permanecem. Falha da
  // cascata nao muda o resultado: a validacao em requisicao ja nega os grants
  // quando o token do clube deixa de valer.
  await revogarGrantsOauthDaEquipe(equipeId);
  return { ok: true, revogou: (data ?? []).length > 0 };
}

/** Revoga o token da equipe (acao explicita "Revogar"). Idempotente. */
export async function revogarTokenMcpDaEquipe(
  equipeId: string,
): Promise<ResultadoRevogarTokenMcp> {
  return revogar(equipeId, false);
}

/**
 * Revoga o token antes de mudar o dono ou excluir a equipe e APAGA os clientes
 * OAuth do clube (ID e chave gerados no painel; seus codigos e tokens caem em
 * cascata). Tolera migration ainda nao aplicada (nao ha token nem clientes a
 * revogar) e falha fechada em qualquer outro erro: quem chama deve abortar a
 * mudanca. So esta funcao apaga clientes: "Gerar novo token" e "Revogar" nao.
 */
export async function revogarTokenMcpAoMudarDono(
  equipeId: string,
): Promise<ResultadoRevogarTokenMcp> {
  const r = await revogar(equipeId, true);
  if (!r.ok) return r;
  const clientes = await apagarClientesOauthDaEquipe(equipeId);
  return clientes.ok ? r : { ok: false };
}

export type TokenValidado = {
  ctx: ContextoMcp;
  /**
   * Hash validado; so a rota o usa (para a cota). Nao entra no ctx. `null` no
   * grant OAuth de cliente do clube (sem token): a cota e por clube.
   */
  tokenHash: string | null;
};

/**
 * Valida o token bruto recebido no cabecalho Authorization. Retorna null para
 * qualquer motivo de rejeicao (inexistente, revogado, equipe excluida, dono
 * trocado), sem distinguir. Lanca ErroInfraMcp so em falha de infraestrutura.
 */
export async function validarTokenMcp(
  tokenBruto: string,
): Promise<TokenValidado | null> {
  if (!TOKEN_REGEX.test(tokenBruto)) return null;
  const hash = hashToken(tokenBruto);

  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("mcp_tokens")
    .select(COLUNAS_TOKEN)
    .eq("token_hash", hash)
    .maybeSingle();
  if (error) {
    console.error("[mcp] falha ao validar token", { codigo: error.code });
    throw new ErroInfraMcp(error.code ?? "desconhecido");
  }
  if (!data) return null;

  const linha = data as unknown as LinhaToken;
  if (!compararHashes(hash, linha.token_hash)) return null;
  if (!tokenValeParaEquipe(linha)) return null;
  const equipe = equipeDe(linha);
  if (!equipe) return null;

  await registrarUltimoUso(linha.equipe_id, hash, linha.ultimo_uso_em);

  return {
    ctx: Object.freeze({
      equipeId: linha.equipe_id,
      clubId: equipe.club_id ?? null,
      nomeClube: equipe.nome_oficial ?? equipe.nome_cadastro ?? "",
    }),
    tokenHash: hash,
  };
}

/** Atualiza ultimo_uso_em no maximo uma vez por minuto (melhor esforco). */
async function registrarUltimoUso(
  equipeId: string,
  hash: string,
  ultimoUsoEm: string | null,
): Promise<void> {
  const agora = Date.now();
  if (ultimoUsoEm) {
    const anterior = Date.parse(ultimoUsoEm);
    if (Number.isFinite(anterior) && agora - anterior < INTERVALO_ULTIMO_USO_MS) {
      return;
    }
  }
  const db = createSupabaseAdminClient();
  const limite = new Date(agora - INTERVALO_ULTIMO_USO_MS).toISOString();
  const { error } = await db
    .from("mcp_tokens")
    .update({ ultimo_uso_em: new Date(agora).toISOString() })
    .eq("equipe_id", equipeId)
    .eq("token_hash", hash)
    .is("revogado_em", null)
    .or(`ultimo_uso_em.is.null,ultimo_uso_em.lt.${limite}`);
  if (error) {
    // Nao bloqueia a requisicao: ultimo_uso_em e informativo.
    console.warn("[mcp] falha ao gravar ultimo uso", { codigo: error.code });
  }
}

export type CotaMcp = {
  permitido: boolean;
  restantes: number;
  retryAfterSeg: number;
};

/**
 * Registra uma requisicao na janela de 1 minuto do token JA validado.
 * permitido = false com retryAfterSeg = 0 significa token revogado ou
 * substituido entre a validacao e o uso (a rota responde 401).
 */
export async function consumirCotaMcp(
  equipeId: string,
  tokenHash: string,
): Promise<CotaMcp> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db.rpc("mcp_registrar_uso", {
    p_equipe_id: equipeId,
    p_token_hash: tokenHash,
    p_limite: RATE_LIMIT_POR_MINUTO,
  });
  const linha = Array.isArray(data) ? data[0] : data;
  if (error || !linha) {
    const codigo = error?.code ?? "sem_resposta";
    console.error("[mcp] falha ao registrar uso", { codigo });
    throw new ErroInfraMcp(codigo);
  }
  return {
    permitido: Boolean(linha.permitido),
    restantes: Number(linha.restantes ?? 0),
    retryAfterSeg: Number(linha.retry_after_seg ?? 0),
  };
}

function contextoDe(linha: LinhaToken, equipe: EquipeEmbutida): ContextoMcp {
  return Object.freeze({
    equipeId: linha.equipe_id,
    clubId: equipe.club_id ?? null,
    nomeClube: equipe.nome_oficial ?? equipe.nome_cadastro ?? "",
  });
}

/**
 * Mesmas consulta e regras de `validarTokenMcp`, SEM gravar `ultimo_uso_em`.
 * Usada pela pagina de consentimento OAuth para saber a que clube pertence o
 * token colado. Retorna null por qualquer motivo de rejeicao (sem distinguir);
 * lanca ErroInfraMcp so em falha de infraestrutura. Nunca loga o token.
 */
export async function resolverTokenClubeBruto(
  tokenBruto: string,
): Promise<TokenValidado | null> {
  if (!TOKEN_REGEX.test(tokenBruto)) return null;
  const hash = hashToken(tokenBruto);

  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("mcp_tokens")
    .select(COLUNAS_TOKEN)
    .eq("token_hash", hash)
    .maybeSingle();
  if (error) {
    console.error("[mcp] falha ao resolver token", { codigo: error.code });
    throw new ErroInfraMcp(error.code ?? "desconhecido");
  }
  if (!data) return null;

  const linha = data as unknown as LinhaToken;
  if (!compararHashes(hash, linha.token_hash)) return null;
  if (!tokenValeParaEquipe(linha)) return null;
  const equipe = equipeDe(linha);
  if (!equipe) return null;
  return { ctx: contextoDe(linha, equipe), tokenHash: hash };
}

/**
 * Verifica, em tempo de requisicao, que a geracao do token do clube gravada no
 * grant OAuth continua valendo: mesmo `token_hash` em `mcp_tokens`, nao
 * revogado, equipe nao excluida e mesmo dono da emissao. Devolve o mesmo
 * `ContextoMcp` do Bearer direto; null se a geracao morreu. Lanca
 * ErroInfraMcp so em falha de infraestrutura.
 */
export async function lerGeracaoDoTokenClube(
  equipeId: string,
  tokenHashDoGrant: string,
): Promise<TokenValidado | null> {
  if (!UUID_REGEX.test(equipeId)) return null;
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("mcp_tokens")
    .select(COLUNAS_TOKEN)
    .eq("equipe_id", equipeId)
    .maybeSingle();
  if (error) {
    console.error("[mcp] falha ao ler geracao do token", { codigo: error.code });
    throw new ErroInfraMcp(error.code ?? "desconhecido");
  }
  if (!data) return null;

  const linha = data as unknown as LinhaToken;
  if (!compararHashes(tokenHashDoGrant, linha.token_hash)) return null;
  if (!tokenValeParaEquipe(linha)) return null;
  const equipe = equipeDe(linha);
  if (!equipe) return null;
  return { ctx: contextoDe(linha, equipe), tokenHash: tokenHashDoGrant };
}