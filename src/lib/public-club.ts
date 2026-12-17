import "server-only";

import { cache } from "react";

import { createSupabaseAnonClient } from "@/lib/supabase/server";
import type { ClubColors } from "@/lib/theme/contrast";

export type ClubePublico = {
  equipeId: string;
  clubId: number;
  nome: string;
  crestAssetId: number | null;
  escudoUrl: string | null;
  cores: Partial<ClubColors>;
};

export type ResolucaoClube =
  | { tipo: "ok"; clube: ClubePublico }
  | { tipo: "redirect"; clubIdAtual: number }
  | { tipo: "nao_encontrado" };

/** Primeiro hex valido dentre os candidatos (ou undefined). */
function primeiroHex(...valores: (string | null | undefined)[]): string | undefined {
  for (const v of valores) {
    if (v && /^#[0-9a-fA-F]{6}$/.test(v)) return v.toLowerCase();
  }
  return undefined;
}

type EquipePublicaRow = {
  id: string;
  club_id: number | null;
  nome_oficial: string | null;
  nome_cadastro: string | null;
  crest_asset_id: number | null;
  escudo_url: string | null;
  cor1: string | null;
  cor2: string | null;
  cor3: string | null;
  kit_color1: string | null;
  kit_color2: string | null;
  kit_color3: string | null;
};

/**
 * Resolve a rota publica /{clubId}. Cacheado por request (React.cache) para
 * o layout e a page nao consultarem o banco duas vezes.
 *
 * - Valida que o parametro e numerico.
 * - Busca o clube identificado/ativo na view publica (equipes_publicas).
 * - Se nao achar, tenta o historico (equipe_club_ids): se o clubId informado
 *   pertence a uma equipe que hoje usa outro clubId, sinaliza redirect (CA4).
 * - Caso contrario, nao encontrado (CA3).
 */
export const resolverClubePublico = cache(
  async (clubIdParam: string): Promise<ResolucaoClube> => {
    if (!/^\d+$/.test(clubIdParam)) return { tipo: "nao_encontrado" };
    const clubId = Number(clubIdParam);
    const db = createSupabaseAnonClient();

    // 1) Clube ativo e identificado na view publica.
    const { data: atual } = await db
      .from("equipes_publicas")
      .select(
        "id, club_id, nome_oficial, nome_cadastro, crest_asset_id, escudo_url, cor1, cor2, cor3, kit_color1, kit_color2, kit_color3",
      )
      .eq("club_id", clubId)
      .maybeSingle();

    if (atual) {
      const row = atual as EquipePublicaRow;
      return {
        tipo: "ok",
        clube: {
          equipeId: row.id,
          clubId,
          nome: row.nome_oficial ?? row.nome_cadastro ?? `Clube ${clubId}`,
          crestAssetId: row.crest_asset_id ?? null,
          escudoUrl: row.escudo_url ?? null,
          cores: {
            cor1: primeiroHex(row.cor1, row.kit_color1),
            cor2: primeiroHex(row.cor2, row.kit_color2),
            cor3: primeiroHex(row.cor3, row.kit_color3),
          },
        },
      };
    }

    // 2) clubId antigo -> redireciona para o clubId atual da equipe (CA4).
    const { data: historico } = await db
      .from("equipe_club_ids")
      .select("equipe_id")
      .eq("club_id", clubId)
      .maybeSingle();

    if (historico) {
      const equipeId = (historico as { equipe_id: string }).equipe_id;
      const { data: equipeAtual } = await db
        .from("equipes_publicas")
        .select("club_id")
        .eq("id", equipeId)
        .maybeSingle();
      const clubIdAtual = (equipeAtual as { club_id: number | null } | null)
        ?.club_id;
      if (clubIdAtual && clubIdAtual !== clubId) {
        return { tipo: "redirect", clubIdAtual };
      }
    }

    return { tipo: "nao_encontrado" };
  },
);
