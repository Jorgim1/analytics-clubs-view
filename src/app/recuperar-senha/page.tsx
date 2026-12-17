import { ThemeProvider } from "@/components/ThemeProvider";
import { VoltarInicioLink } from "@/components/auth/VoltarInicioLink";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { normalizarDe } from "@/lib/auth-rules";
import { SolicitarForm } from "./SolicitarForm";

export const dynamic = "force-dynamic";

type SearchParams = { de?: string | string[]; erro?: string | string[] };

export default function RecuperarSenhaPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const de = normalizarDe(searchParams.de);
  const loginHref = de === "admin" ? "/admin/login" : "/club/login";
  const linkInvalido = searchParams.erro === "link_invalido";

  return (
    <ThemeProvider className="text-brand-2">
      <main className="flex min-h-screen items-center justify-center bg-brand-1 p-6">
        <div className="flex w-full max-w-sm flex-col gap-3">
          <VoltarInicioLink />
          <Card>
            <CardHeader>
              <CardTitle>Recuperar senha</CardTitle>
            </CardHeader>
            <CardContent>
              {linkInvalido ? (
                <p
                  role="alert"
                  className="mb-4 rounded-md surface-2 p-3 text-sm text-brand-2"
                >
                  O link expirou ou já foi usado. Solicite um novo.
                </p>
              ) : null}
              <p className="mb-4 text-sm text-muted">
                Informe o e-mail da sua conta para receber um link de redefinição
                de senha.
              </p>
              <SolicitarForm loginHref={loginHref} />
            </CardContent>
          </Card>
        </div>
      </main>
    </ThemeProvider>
  );
}
