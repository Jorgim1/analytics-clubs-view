import { calcularExpiracoes, expirou, TTL_ACCESS_SEG } from "@/lib/oauth/expiracao";
import { verificarPkceS256 } from "@/lib/oauth/pkce";
import {
  CODE_REGEX,
  gerarAccessToken,
  gerarRefreshToken,
  hashSegredo,
  REFRESH_REGEX,
} from "@/lib/oauth/tokens";

/**
 * Orquestracao pura do token endpoint (troca de code e rotacao de refresh).
 * As transicoes atomicas (consumir o code, rotacionar o refresh) ficam no
 * `Armazenamento` injetado: em producao sao as funcoes SQL; nos testes, um
 * armazenamento em memoria com a mesma semantica. Nenhuma sequencia
 * "le e depois grava" acontece aqui para essas transicoes.
 */

export type ResultadoAtomico = {
  resultado: "ok" | "reuso" | "invalido";
  equipeId?: string;
  clientId?: string;
  familiaId?: string;
  escopo?: string;
  recurso?: string;
};

export type LinhaCodigo = {
  codeHash: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  expiraEm: string;
  usadoEm: string | null;
};

export type Armazenamento = {
  buscarCodigo(codeHash: string): Promise<LinhaCodigo | null>;
  consumirCodigo(a: {
    codeHash: string;
    accessHash: string;
    refreshHash: string;
    accessExpira: string;
    refreshExpira: string;
  }): Promise<ResultadoAtomico>;
  rotarRefresh(a: {
    refreshHash: string;
    clientId: string;
    novoAccessHash: string;
    novoRefreshHash: string;
    accessExpira: string;
    refreshExpira: string;
  }): Promise<ResultadoAtomico>;
};

export type RespostaToken = {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
};

export type ErroToken = {
  status: 400 | 401;
  error:
    | "invalid_request"
    | "invalid_client"
    | "invalid_grant"
    | "invalid_scope"
    | "unsupported_grant_type"
    | "invalid_target";
  error_description: string;
};

export type FalhaToken = {
  ok: false;
  erro: ErroToken;
  /** Presente quando a causa foi reuso de code/refresh (a rota registra so a familia). */
  reuso?: { familiaId: string | null };
};

type ResultadoToken = { ok: true; resposta: RespostaToken } | FalhaToken;

const ESCOPO_PADRAO = "mcp:read";

function invalidGrant(): ErroToken {
  return {
    status: 400,
    error: "invalid_grant",
    error_description: "Autorizacao invalida, expirada ou revogada.",
  };
}

function falha(): FalhaToken {
  return { ok: false, erro: invalidGrant() };
}

/** Troca de authorization code (com PKCE S256) por access + refresh token. */
export async function trocarCodigoPorTokens(
  e: { clientId: string; code: string; redirectUri: string; codeVerifier: string },
  arm: Armazenamento,
  agoraMs: number,
): Promise<ResultadoToken> {
  if (!CODE_REGEX.test(e.code)) return falha();
  const codeHash = hashSegredo(e.code);
  const linha = await arm.buscarCodigo(codeHash);
  if (!linha) return falha();
  if (linha.clientId !== e.clientId) return falha();

  const access = gerarAccessToken();
  const refresh = gerarRefreshToken();
  const exp = calcularExpiracoes(agoraMs);
  const atomico = {
    codeHash,
    accessHash: access.hash,
    refreshHash: refresh.hash,
    accessExpira: exp.accessExpiraEm,
    refreshExpira: exp.refreshExpiraEm,
  };

  if (linha.usadoEm !== null) {
    // Reuso do code: a funcao atomica revoga o que nasceu dele.
    const r = await arm.consumirCodigo(atomico);
    return r.resultado === "reuso"
      ? { ...falha(), reuso: { familiaId: r.familiaId ?? null } }
      : falha();
  }
  if (linha.redirectUri !== e.redirectUri) return falha();
  if (expirou(linha.expiraEm, agoraMs)) return falha();
  // PKCE errado NAO consome o code: sem o verifier ele e inutil para quem o interceptou.
  if (!verificarPkceS256(e.codeVerifier, linha.codeChallenge)) return falha();

  const r = await arm.consumirCodigo(atomico);
  if (r.resultado === "ok") {
    return {
      ok: true,
      resposta: {
        access_token: access.valor,
        token_type: "Bearer",
        expires_in: TTL_ACCESS_SEG,
        refresh_token: refresh.valor,
        scope: r.escopo ?? ESCOPO_PADRAO,
      },
    };
  }
  return r.resultado === "reuso"
    ? { ...falha(), reuso: { familiaId: r.familiaId ?? null } }
    : falha();
}

/** Renovacao com rotacao: cada uso emite um par novo e invalida o anterior. */
export async function renovarTokens(
  e: { clientId: string; refreshToken: string },
  arm: Armazenamento,
  agoraMs: number,
): Promise<ResultadoToken> {
  if (!REFRESH_REGEX.test(e.refreshToken)) return falha();
  const access = gerarAccessToken();
  const refresh = gerarRefreshToken();
  const exp = calcularExpiracoes(agoraMs);
  const r = await arm.rotarRefresh({
    refreshHash: hashSegredo(e.refreshToken),
    clientId: e.clientId,
    novoAccessHash: access.hash,
    novoRefreshHash: refresh.hash,
    accessExpira: exp.accessExpiraEm,
    refreshExpira: exp.refreshExpiraEm,
  });
  if (r.resultado === "ok") {
    return {
      ok: true,
      resposta: {
        access_token: access.valor,
        token_type: "Bearer",
        expires_in: TTL_ACCESS_SEG,
        refresh_token: refresh.valor,
        scope: r.escopo ?? ESCOPO_PADRAO,
      },
    };
  }
  return r.resultado === "reuso"
    ? { ...falha(), reuso: { familiaId: r.familiaId ?? null } }
    : falha();
}
