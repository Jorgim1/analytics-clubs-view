import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { ThemeProvider } from "@/components/ThemeProvider";
import { Button, Card, CardContent, CardHeader, CardTitle } from "@/components/ui";
import { validarPedidoComCliente } from "@/lib/oauth/autorizacao";
import { vinculoDoCliente } from "@/lib/oauth/clientes";
import { gerarCsrfDoPedido } from "@/lib/oauth/csrf-servidor";
import { issuerDaRequisicao } from "@/lib/oauth/http";
import {
  ehRedirectLoopback,
  hostDoRedirect,
  hostReconhecido,
  montarUrlRedirect,
} from "@/lib/oauth/redirect-uri";
import { variantePagina, type VariantePagina } from "@/lib/oauth/vinculo-core";

/**
 * Pagina de consentimento OAuth. Cliente criado no painel do clube: mostra o
 * clube e o aplicativo e so pede Permitir ou Cancelar (a chave do cliente e
 * exigida na troca do code). Demais clientes: o manager cola o token do clube.
 * Os cabecalhos de seguranca (no-store, X-Frame-Options, frame-ancestors,
 * Referrer-Policy) vem de `next.config.mjs`. Erros de client_id/redirect_uri
 * NUNCA redirecionam; os demais voltam ao cliente com `error`, `state` e `iss`.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Autorizar acesso | Analytics Clubs",
  robots: { index: false, follow: false },
};

type SearchParams = Record<string, string | string[] | undefined>;

const MENSAGENS_ERRO: Record<string, string> = {
  token: "Token inválido ou revogado. Confira e tente novamente.",
  limite: "Muitas tentativas. Aguarde alguns minutos.",
  sessao: "A página expirou. Tente novamente.",
  indisponivel: "Recurso ainda não habilitado neste ambiente.",
};

const CAUSAS_ERRO_PAGINA: Record<string, string> = {
  client_desconhecido: "Aplicativo não reconhecido.",
  redirect_invalido: "Endereço de retorno não registrado para este aplicativo.",
};

function Moldura({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider className="text-brand-2">
      <main className="flex min-h-screen items-center justify-center bg-brand-1 p-6">
        <div className="flex w-full max-w-md flex-col gap-3">{children}</div>
      </main>
    </ThemeProvider>
  );
}

function PaginaErro({ causa }: { causa: string }) {
  return (
    <Moldura>
      <Card data-erro-autorizacao="true">
        <CardHeader>
          <CardTitle>Não foi possível processar esta solicitação de autorização</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <p className="text-sm text-muted">{causa}</p>
          <p className="text-sm text-muted">
            Volte ao aplicativo e inicie a conexão novamente.
          </p>
        </CardContent>
      </Card>
    </Moldura>
  );
}

function valorUnico(v: string | string[] | undefined): string | undefined {
  return typeof v === "string" ? v : undefined;
}

export default async function AutorizarPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const issuer = issuerDaRequisicao(headers());
  if (!issuer) {
    console.error("[oauth] issuer indeterminado");
    return <PaginaErro causa="Servidor sem endereço público configurado." />;
  }

  let avaliado: Awaited<ReturnType<typeof validarPedidoComCliente>> | null = null;
  try {
    avaliado = await validarPedidoComCliente(searchParams, issuer);
  } catch {
    // Banco fora ou migration 0006 ausente (as camadas de baixo ja logaram o codigo).
    avaliado = null;
  }
  if (!avaliado) {
    return <PaginaErro causa="Recurso ainda não habilitado neste ambiente." />;
  }

  const { resultado, cliente } = avaliado;
  if (resultado.tipo === "erro_pagina") {
    console.warn("[oauth] pedido de autorização recusado", {
      motivo: resultado.motivo,
    });
    return (
      <PaginaErro
        causa={
          CAUSAS_ERRO_PAGINA[resultado.motivo] ??
          "Solicitação incompleta ou com parâmetros repetidos."
        }
      />
    );
  }
  if (resultado.tipo === "erro_redirect") {
    // redirect() lanca: fica fora de qualquer try/catch.
    redirect(
      montarUrlRedirect(resultado.redirectUri, {
        error: resultado.error,
        state: resultado.state ?? undefined,
        iss: issuer,
      }),
    );
  }

  const pedido = resultado.pedido;
  const csrf = gerarCsrfDoPedido(pedido);
  if (!csrf || !cliente) {
    return <PaginaErro causa="Recurso ainda não habilitado neste ambiente." />;
  }

  // A variante vem so do vinculo do cliente cadastrado (nunca de parametro do
  // pedido). Falha do banco: mesma pagina de recurso indisponivel.
  let variante: VariantePagina;
  try {
    variante = variantePagina(await vinculoDoCliente(pedido.clientId));
  } catch {
    return <PaginaErro causa="Recurso ainda não habilitado neste ambiente." />;
  }
  if (variante.tipo === "indisponivel") {
    return (
      <PaginaErro causa="Esta conexão não está mais disponível. Gere outra no painel do clube." />
    );
  }
  const semToken = variante.tipo === "sem_token";

  const codigoErro = valorUnico(searchParams.erro);
  const mensagemErro = codigoErro ? MENSAGENS_ERRO[codigoErro] : undefined;
  const host = hostDoRedirect(pedido.redirectUri);
  const loopback = ehRedirectLoopback(pedido.redirectUri);
  const conhecido = hostReconhecido(pedido.redirectUri);

  return (
    <Moldura>
      <Card>
        <CardHeader>
          <CardTitle>Autorizar acesso aos dados do clube</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1 text-sm">
            {variante.tipo === "sem_token" ? (
              <>
                <p className="text-muted">
                  Clube:{" "}
                  <strong className="text-brand-2">{variante.nomeClube}</strong>
                </p>
                <p className="text-muted">
                  Aplicativo:{" "}
                  <strong className="text-brand-2">{cliente.nome}</strong>
                </p>
              </>
            ) : (
              <p className="text-muted">
                Aplicativo (nome informado por ele):{" "}
                <strong className="text-brand-2">{cliente.nome}</strong>
              </p>
            )}
            <p className="text-muted">
              Volta para o endereço:{" "}
              <strong className="break-all text-brand-2">{host}</strong>
            </p>
          </div>

          {loopback ? (
            <p
              role="note"
              className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-300"
            >
              Este aplicativo recebe a resposta no seu próprio computador
              (endereço local). Continue só se foi você quem iniciou a conexão.
            </p>
          ) : !semToken && !conhecido ? (
            <p
              role="note"
              className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-300"
            >
              Este endereço não está na lista de aplicativos conhecidos
              (ChatGPT, Claude e Gemini). Continue só se você reconhece o
              aplicativo e foi quem iniciou a conexão.
            </p>
          ) : null}

          <div className="flex flex-col gap-1 text-sm">
            <span className="text-muted">O que será permitido</span>
            <p className="text-brand-2">
              Ler os dados do seu clube: partidas, jogadores e estatísticas.
              Somente leitura.
            </p>
          </div>

          {mensagemErro ? (
            <p role="alert" className="text-sm text-red-400">
              {mensagemErro}
            </p>
          ) : null}

          <form
            method="post"
            action="/oauth/authorize/decidir"
            className="flex flex-col gap-4"
          >
            <input type="hidden" name="client_id" value={pedido.clientId} />
            <input type="hidden" name="redirect_uri" value={pedido.redirectUri} />
            <input type="hidden" name="code_challenge" value={pedido.codeChallenge} />
            <input type="hidden" name="state" value={pedido.state ?? ""} />
            <input type="hidden" name="scope" value={pedido.escopo} />
            <input type="hidden" name="resource" value={pedido.recurso ?? ""} />
            <input type="hidden" name="csrf" value={csrf} />

            {semToken ? null : (
              <>
                <label className="flex flex-col gap-1 text-sm text-muted">
                  Token do clube (começa com acm_)
                  <input
                    type="password"
                    name="token"
                    required
                    autoComplete="off"
                    spellCheck={false}
                    autoCapitalize="off"
                    autoCorrect="off"
                    maxLength={64}
                    className="rounded-md surface-2 border border-app px-3 py-2 text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3"
                  />
                </label>
                <p className="text-xs text-muted">
                  Gere o token em &ldquo;Acesso por IA (MCP)&rdquo; no painel
                  do clube e cole aqui. O token não é guardado nesta página.
                </p>
              </>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="submit" name="acao" value="permitir" variant="primary">
                Permitir
              </Button>
              <Button
                type="submit"
                name="acao"
                value="cancelar"
                variant="ghost"
                formNoValidate
              >
                Cancelar
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </Moldura>
  );
}
