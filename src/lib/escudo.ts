import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/server";

const BUCKET = "escudos";
const TIPOS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};
const TAMANHO_MAX = 2 * 1024 * 1024; // 2 MB

export type ResultadoEscudo = { url: string } | { erro: string };

/** URL do escudo atual da equipe (ou null). Server-only. */
export async function escudoAtualDaEquipe(
  equipeId: string,
): Promise<string | null> {
  const db = createSupabaseAdminClient();
  const { data } = await db
    .from("equipes")
    .select("escudo_url")
    .eq("id", equipeId)
    .maybeSingle();
  return (data?.escudo_url as string | null) ?? null;
}

/**
 * Sobe o escudo da equipe para o Storage e grava a URL publica em
 * equipes.escudo_url. Usa service role (ignora RLS). O chamador deve validar
 * papel/posse antes. Caminho deterministico por equipe (sobrescreve o anterior).
 */
export async function salvarEscudo(
  equipeId: string,
  file: File,
): Promise<ResultadoEscudo> {
  const ext = TIPOS[file.type];
  if (!ext) {
    return { erro: "Formato invalido. Envie PNG, JPG ou WebP." };
  }
  if (file.size > TAMANHO_MAX) {
    return { erro: "Imagem muito grande. Limite de 2 MB." };
  }

  const db = createSupabaseAdminClient();
  const caminho = `escudo-${equipeId}.${ext}`;
  const bytes = new Uint8Array(await file.arrayBuffer());

  const { error: upErr } = await db.storage
    .from(BUCKET)
    .upload(caminho, bytes, {
      contentType: file.type,
      upsert: true,
    });
  if (upErr) {
    return { erro: `Nao foi possivel enviar o escudo: ${upErr.message}` };
  }

  const { data: pub } = db.storage.from(BUCKET).getPublicUrl(caminho);
  // Cache-bust para o navegador buscar a nova imagem apos substituir.
  const url = `${pub.publicUrl}?v=${Date.now()}`;

  const { error: dbErr } = await db
    .from("equipes")
    .update({ escudo_url: url, atualizado_em: new Date().toISOString() })
    .eq("id", equipeId);
  if (dbErr) {
    return { erro: `Escudo enviado, mas nao foi possivel salvar: ${dbErr.message}` };
  }

  return { url };
}
