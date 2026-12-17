"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import { ThemeProvider } from "@/components/ThemeProvider";
import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const acessoNegado = params.get("erro") === "acesso";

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
      setErro("Credenciais invalidas. Verifique o e-mail e a senha.");
      setCarregando(false);
      return;
    }
    // Sessao criada; o middleware valida o papel admin ao entrar em /admin.
    router.push("/admin");
    router.refresh();
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-brand-1 p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Painel do administrador</CardTitle>
        </CardHeader>
        <CardContent>
          {acessoNegado ? (
            <p className="mb-4 rounded-md surface-2 p-3 text-sm text-brand-2">
              Acesso restrito a administradores.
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
