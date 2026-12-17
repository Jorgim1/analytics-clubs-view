"use server";

import { redirect } from "next/navigation";

import { getPapel, getSessionUser } from "@/lib/auth";
import { loginPorPapel, validarNovaSenha } from "@/lib/auth-rules";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type RedefinirState = { erro?: string };

const SEM_SESSAO = "/recuperar-senha?erro=link_invalido";

export async function redefinirSenha(
  _prev: RedefinirState,
  formData: FormData,
): Promise<RedefinirState> {
  const senha = formData.get("senha");
  const confirmacao = formData.get("confirmacao");
  const erroValidacao = validarNovaSenha(senha, confirmacao);
  if (erroValidacao) return { erro: erroValidacao };

  const user = await getSessionUser();
  if (!user) redirect(SEM_SESSAO);

  const supabase = createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: senha as string });
  if (error) {
    const code = error.code ?? "";
    if (
      error.status === 401 ||
      code === "session_not_found" ||
      code === "user_not_found"
    ) {
      redirect(SEM_SESSAO);
    }
    if (code === "same_password") {
      return { erro: "A nova senha deve ser diferente da atual." };
    }
    if (code === "weak_password") {
      return { erro: "Senha muito fraca. Use uma senha mais forte." };
    }
    console.error("[redefinir-senha] falha ao atualizar", error.status, code);
    return { erro: "Não foi possível alterar a senha. Tente novamente." };
  }

  // Papel lido com a sessao de recuperacao, antes do signOut.
  const papel = await getPapel();
  const { error: erroSaida } = await supabase.auth.signOut();
  if (erroSaida) {
    console.warn("[redefinir-senha] signOut falhou", erroSaida.status, erroSaida.code);
  }

  redirect(`${loginPorPapel(papel)}?senha=alterada`);
}
