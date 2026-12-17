"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

import { ThemeProvider } from "@/components/ThemeProvider";
import { VoltarInicioLink } from "@/components/auth/VoltarInicioLink";
import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const acessoNegado = params.get("erro") === "acesso";
  const senhaAlterada = params.get("senha") === "alterada";

  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setCarregando(true);
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password: senha,
    });
    if (error) {
      setErro("Credenciais inválidas. Verifique o e-mail e a senha.");
      setCarregando(false);
      return;
    }
    // Sessao criada; o middleware valida o papel admin ao entrar em /admin.
    router.push("/admin");
    router.refresh();
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-brand-1 p-6">
      <div className="flex w-full max-w-sm flex-col gap-3">
        <VoltarInicioLink />
        <Card>
          <CardHeader>
            <CardTitle>Painel do administrador</CardTitle>
          </CardHeader>
          <CardContent>
            {acessoNegado ? (
              <p className="mb-4 rounded-md surface-2 p-3 text-sm text-brand-2">
                Acesso restrito a administradores.
              </p>
            ) : null}
            {senhaAlterada ? (
              <p role="status" className="mb-4 rounded-md surface-2 p-3 text-sm text-brand-2">
                Senha alterada. Entre com a nova senha.
              </p>
            ) : null}
            <form onSubmit={onSubmit} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1 text-sm text-muted">
                E-mail
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="rounded-md surface-2 border border-app px-3 py-2 text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
                />
              </label>
              <label className="flex flex-col gap-1 text-sm text-muted">
                Senha
                <input
                  type="password"
                  required
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  className="rounded-md surface-2 border border-app px-3 py-2 text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
                />
              </label>
              <Link
                href="/recuperar-senha?de=admin"
                className="self-end rounded-md text-sm text-muted underline-offset-4 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
              >
                Esqueci minha senha
              </Link>
              {erro ? (
                <p role="alert" className="text-sm text-brand-3">
                  {erro}
                </p>
              ) : null}
              <Button type="submit" variant="primary" disabled={carregando}>
                {carregando ? "Entrando..." : "Entrar"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export default function AdminLoginPage() {
  return (
    <ThemeProvider className="text-brand-2">
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    </ThemeProvider>
  );
}
