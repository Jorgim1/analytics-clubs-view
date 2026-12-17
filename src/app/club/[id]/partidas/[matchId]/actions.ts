"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { equipeEhDoDono } from "@/lib/owner";
import { getPapel, getSessionUser } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export type CorrigirState = { erro?: string; ok?: boolean };
export type RemoverState = { erro?: string; precisaConfirmar?: boolean };

/** Le um inteiro >= 0 de um campo do form. Retorna null se invalido (CA4). */
function inteiroNaoNegativo(valor: FormDataEntryValue | null): number | null {
  const s = String(valor ?? "").trim();
  if (s.length === 0) return null;
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isInteger(n) || n < 0) return null;
  return n;
}

/** Recalcula o resultado do clube a partir do placar (CA1). */
function calcularResultado(gols: number, golsContra: number): "V" | "E" | "D" {
  if (gols > golsContra) return "V";
  if (gols < golsContra) return "D";
  return "E";
}

/**
 * Destino de retorno seguro: aceita apenas caminho relativo iniciado por '/'
 * (evita open redirect). Caso contrario, usa a lista de partidas do dono.
 */
function destinoRetorno(
  valor: FormDataEntryValue | null,
  equipeId: string,
): string {
  const s = String(valor ?? "").trim();
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  return `/club/${equipeId}/partidas`;
}

/**
 * Autoriza a acao sobre a partida: exige dono (com posse da equipe) ou admin.
 * Retorna o papel ou uma mensagem de erro.
 */
async function autorizarAcaoPartida(
  equipeId: string,
): Promise<{ papel: "dono" | "admin" } | { erro: string }> {
  const user = await getSessionUser();
  if (!user) return { erro: "Sessao expirada. Entre novamente." };

  const papel = await getPapel();
  if (papel !== "dono" && papel !== "admin") {
    return { erro: "Sem permissao para gerenciar partidas." };
  }
  if (papel === "dono") {
    const ehDoDono = await equipeEhDoDono(equipeId, user.id);
    if (!ehDoDono) return { erro: "Sem permissao para gerenciar partidas." };
  }
  return { papel };
}

/**
 * Corrige placar e gols/assistencias dos jogadores de uma partida (HU007).
 * Dono so altera clubes dele; admin altera qualquer clube (RN03 / HU024).
 */
export async function corrigirPartida(
  _prev: CorrigirState,
  formData: FormData,
): Promise<CorrigirState> {
  const equipeId = String(formData.get("equipeId") ?? "");
  const matchId = String(formData.get("matchId") ?? "");
  if (equipeId.length === 0 || matchId.length === 0) {
    return { erro: "Partida invalida." };
  }

  const auth = await autorizarAcaoPartida(equipeId);
  if ("erro" in auth) return { erro: auth.erro };
  const { papel } = auth;

  // Placar (CA1/CA4)
  const gols = inteiroNaoNegativo(formData.get("gols"));
  const golsContra = inteiroNaoNegativo(formData.get("golsContra"));
  if (gols === null || golsContra === null) {
    return { erro: "O placar deve conter numeros inteiros nao negativos." };
  }

  // Jogadores: personaIds vem numa lista; cada um tem gols e assist (CA2/CA4)
  const personaIds = formData.getAll("personaId").map((v) => String(v));
  const jogadores: { personaId: string; gols: number; assist: number }[] = [];
  for (const personaId of personaIds) {
    const g = inteiroNaoNegativo(formData.get(`gols_${personaId}`));
    const a = inteiroNaoNegativo(formData.get(`assist_${personaId}`));
    if (g === null || a === null) {
      return {
        erro:
          "Gols e assistencias dos jogadores devem ser numeros inteiros nao negativos.",
      };
    }
    jogadores.push({ personaId, gols: g, assist: a });
  }

  const db = createSupabaseAdminClient();

  // Confirma que a partida existe para a equipe e nao esta removida (RN01/RN02)
  const { data: atual } = await db
    .from("partida_clube")
    .select("match_id, status_abandono")
    .eq("equipe_id", equipeId)
    .eq("match_id", matchId)
    .eq("removido", false)
    .maybeSingle();
  if (!atual) return { erro: "Partida nao encontrada." };

  const agora = new Date().toISOString();
  const resultado = calcularResultado(gols, golsContra);
  // Se estava com abandono pendente, salvar a correcao confirma (CA5)
  const novoStatusAbandono =
    (atual.status_abandono as string) === "pendente"
      ? "confirmada"
      : (atual.status_abandono as string);

  // Atualiza o placar do clube. Nao mexe em raw_clube (original preservado, CA5).
  const { error: upErr } = await db
    .from("partida_clube")
    .update({
      gols,
      gols_contra: golsContra,
      resultado,
      editado: true,
      status_abandono: novoStatusAbandono,
      autor_ultima_alteracao: papel,
      alterado_em: agora,
    })
    .eq("equipe_id", equipeId)
    .eq("match_id", matchId);
  if (upErr) {
    return { erro: `Nao foi possivel salvar o placar: ${upErr.message}` };
  }

  // Atualiza gols/assist de cada jogador. Nao limita ao placar (CA3/RN04)
  // e nao mexe em raw_jogador (original preservado, CA5).
  for (const j of jogadores) {
    const { error: jErr } = await db
      .from("partida_jogador")
      .update({
        gols: j.gols,
        assistencias: j.assist,
        editado: true,
      })
      .eq("equipe_id", equipeId)
      .eq("match_id", matchId)
      .eq("persona_id", j.personaId);
    if (jErr) {
      return { erro: `Nao foi possivel salvar um jogador: ${jErr.message}` };
    }
  }

  revalidatePath(`/club/${equipeId}/partidas`);
  revalidatePath(`/club/${equipeId}/partidas/${matchId}`);
  revalidatePath(`/admin/equipes/${equipeId}/partidas`);
  revalidatePath(`/admin/equipes/${equipeId}/partidas/${matchId}`);
  return { ok: true };
}

/**
 * Confirma uma partida com indicio de abandono (HU023). A partida passa a
 * contar como esta, sem edicao do placar. Dono (dono do clube) ou admin.
 */
export async function confirmarAbandono(
  _prev: CorrigirState,
  formData: FormData,
): Promise<CorrigirState> {
  const equipeId = String(formData.get("equipeId") ?? "");
  const matchId = String(formData.get("matchId") ?? "");
  if (equipeId.length === 0 || matchId.length === 0) {
    return { erro: "Partida invalida." };
  }

  const auth = await autorizarAcaoPartida(equipeId);
  if ("erro" in auth) return { erro: auth.erro };
  const { papel } = auth;

  const db = createSupabaseAdminClient();

  // So confirma partida existente, nao removida e efetivamente pendente (RN02)
  const { data: atual } = await db
    .from("partida_clube")
    .select("match_id, status_abandono")
    .eq("equipe_id", equipeId)
    .eq("match_id", matchId)
    .eq("removido", false)
    .maybeSingle();
  if (!atual) return { erro: "Partida nao encontrada." };
  if ((atual.status_abandono as string) !== "pendente") {
    return { erro: "Esta partida nao esta com abandono pendente." };
  }

  // Confirma: conta como esta, sem editar placar (CA2). Registra autor/data (CA4).
  const { error } = await db
    .from("partida_clube")
    .update({
      status_abandono: "confirmada",
      autor_ultima_alteracao: papel,
      alterado_em: new Date().toISOString(),
    })
    .eq("equipe_id", equipeId)
    .eq("match_id", matchId);
  if (error) {
    return { erro: `Nao foi possivel confirmar: ${error.message}` };
  }

  revalidatePath(`/club/${equipeId}/partidas`);
  revalidatePath(`/club/${equipeId}/partidas/${matchId}`);
  revalidatePath(`/admin/equipes/${equipeId}/partidas`);
  revalidatePath(`/admin/equipes/${equipeId}/partidas/${matchId}`);
  return { ok: true };
}

/**
 * Remove uma partida do clube (HU008). Exclusao logica (removido=true, RN02).
 * Exige confirmacao (CA1). Dono so remove clubes dele; admin qualquer (CA4).
 * A partida some da lista, do detalhe e dos calculos; a coleta nao a reinsere
 * (a linha em 'partidas' permanece, entao ela nunca e tratada como nova - CA3).
 */
export async function removerPartida(
  _prev: RemoverState,
  formData: FormData,
): Promise<RemoverState> {
  const equipeId = String(formData.get("equipeId") ?? "");
  const matchId = String(formData.get("matchId") ?? "");
  const confirmar = String(formData.get("confirmar") ?? "") === "1";
  if (equipeId.length === 0 || matchId.length === 0) {
    return { erro: "Partida invalida." };
  }

  const auth = await autorizarAcaoPartida(equipeId);
  if ("erro" in auth) return { erro: auth.erro };
  const { papel } = auth;

  // CA1: sem confirmacao explicita, pede confirmacao.
  if (!confirmar) {
    return { precisaConfirmar: true };
  }

  const db = createSupabaseAdminClient();

  // Partida precisa existir para a equipe e ainda nao estar removida.
  const { data: atual } = await db
    .from("partida_clube")
    .select("match_id")
    .eq("equipe_id", equipeId)
    .eq("match_id", matchId)
    .eq("removido", false)
    .maybeSingle();
  if (!atual) return { erro: "Partida nao encontrada." };

  const agora = new Date().toISOString();

  // Exclusao logica do clube na partida (RN02).
  const { error: upErr } = await db
    .from("partida_clube")
    .update({
      removido: true,
      autor_ultima_alteracao: papel,
      alterado_em: agora,
    })
    .eq("equipe_id", equipeId)
    .eq("match_id", matchId);
  if (upErr) {
    return { erro: `Nao foi possivel remover: ${upErr.message}` };
  }

  // Marca tambem os jogadores da equipe nesta partida, por consistencia.
  await db
    .from("partida_jogador")
    .update({ removido: true })
    .eq("equipe_id", equipeId)
    .eq("match_id", matchId);

  const destino = destinoRetorno(formData.get("retorno"), equipeId);
  revalidatePath(`/club/${equipeId}/partidas`);
  revalidatePath(`/admin/equipes/${equipeId}/partidas`);
  // O detalhe deixa de existir (buscarPartidaDoClube retornaria null): volta a lista.
  redirect(destino);
}
