"use client";

import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui";
import type { ClientesOauthPainel } from "@/lib/oauth/clientes-painel-core";
import { criarClienteOauth, removerClienteOauth } from "./actions";
import { BotaoCopiar } from "./BotaoCopiar";
import { formatarData } from "./formatar-data";

type Props = {
  equipeId: string;
  clientes: ClientesOauthPainel;
  /** URL completa do servidor MCP, ou null. */
  mcpUrl: string | null;
};

type Credenciais = { clientId: string; clientSecret: string; nome: string };

const ERRO_CRIAR = "Não foi possível gerar o ID e a chave agora. Tente novamente.";
const ERRO_REMOVER =
  "Não foi possível remover o aplicativo agora. Tente novamente.";

const CLASSE_CAMPO =
  "rounded-md surface-2 border border-app px-3 py-2 text-brand-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-3";

/**
 * Clientes OAuth do clube (ID e chave para aplicativos que não se registram
 * sozinhos, como a tela do Gemini). A chave em claro vive só no estado deste
 * componente: nunca vai para URL, armazenamento do navegador nem props.
 */
export function ClientesOauthSecao({ equipeId, clientes, mcpUrl }: Props) {
  const [redirectUri, setRedirectUri] = useState("");
  const [nome, setNome] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erroCriar, setErroCriar] = useState<string | null>(null);
  const [credenciais, setCredenciais] = useState<Credenciais | null>(null);

  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [removendo, setRemovendo] = useState(false);
  const [erroRemover, setErroRemover] = useState<string | null>(null);
  const [removido, setRemovido] = useState(false);

  const noLimite = clientes.itens.length >= clientes.limite;

  async function aoEnviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (enviando || noLimite) return;
    setEnviando(true);
    setErroCriar(null);
    setRemovido(false);
    try {
      const r = await criarClienteOauth(equipeId, redirectUri, nome);
      if (r.erro || !r.credenciais) {
        setErroCriar(r.erro ?? ERRO_CRIAR);
      } else {
        setCredenciais(r.credenciais);
        setRedirectUri("");
        setNome("");
      }
    } catch {
      setErroCriar(ERRO_CRIAR);
    } finally {
      setEnviando(false);
    }
  }

  async function confirmarRemocao(clientId: string) {
    if (removendo) return;
    setRemovendo(true);
    setErroRemover(null);
    setRemovido(false);
    try {
      const r = await removerClienteOauth(equipeId, clientId);
      if (r.erro) {
        setErroRemover(r.erro);
      } else {
        setRemovido(true);
      }
      setConfirmando(null);
    } catch {
      setErroRemover(ERRO_REMOVER);
    } finally {
      setRemovendo(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <h4 className="text-sm font-semibold text-brand-2">
        Aplicativos que pedem ID e chave do cliente (Gemini, por exemplo)
      </h4>
      <p className="text-sm text-muted">
        O Gemini e alguns outros aplicativos não se registram sozinhos: pedem
        um ID e uma chave de cliente. Gere aqui. ChatGPT e Claude normalmente
        não precisam disso. Estes são cadastros; os aplicativos que já
        conectaram aparecem em &ldquo;Aplicativos conectados&rdquo;.
      </p>
      <p className="text-xs text-muted">
        O endereço de retorno do Google é específico de cada conexão. Se criar
        outra conexão no Gemini, gere outro ID e chave.
      </p>

      <details className="rounded-md surface-2 border border-app px-3 py-2">
        <summary className="cursor-pointer text-sm text-brand-2">
          Como conectar o Gemini
        </summary>
        <ol className="mt-2 list-decimal pl-5 text-sm text-brand-2">
          <li>
            No Gemini (gemini.google.com/customize/connectors), abra
            &ldquo;Conectar-se a um servidor MCP&rdquo; e cole o endereço do
            servidor{mcpUrl ? ` (${mcpUrl})` : ""}.
          </li>
          <li>Abra &ldquo;Avançado&rdquo; (configurações avançadas).</li>
          <li>
            Clique em &ldquo;Copiar URI de redirecionamento&rdquo; e cole no
            campo abaixo.
          </li>
          <li>Clique em &ldquo;Gerar ID e chave&rdquo; e copie os dois valores.</li>
          <li>Cole o ID e a chave do cliente no Gemini e clique em Avançar.</li>
          <li>
            Na página de autorização do Analytics Clubs, cole o token do clube
            e clique em Permitir. O aviso de endereço desconhecido é esperado
            quando você mesmo gerou o ID e a chave.
          </li>
        </ol>
      </details>

      {credenciais ? (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3"
        >
          <p className="text-sm text-amber-300">
            Guarde o ID e a chave agora. Por segurança, a chave não será exibida
            novamente. Se perder, remova o aplicativo e gere outro.
          </p>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted">
              ID do cliente ({credenciais.nome})
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <code className="break-all rounded-md surface-2 border border-app px-3 py-2 text-sm text-brand-2">
                {credenciais.clientId}
              </code>
              <BotaoCopiar
                texto={credenciais.clientId}
                rotulo="Copiar ID do cliente"
              />
            </div>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-xs text-muted">Chave secreta do cliente</span>
            <div className="flex flex-wrap items-center gap-2">
              <code className="break-all rounded-md surface-2 border border-app px-3 py-2 text-sm text-brand-2">
                {credenciais.clientSecret}
              </code>
              <BotaoCopiar
                texto={credenciais.clientSecret}
                rotulo="Copiar chave do cliente"
              />
            </div>
          </div>
          <div>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCredenciais(null)}
            >
              Já guardei
            </Button>
          </div>
        </div>
      ) : null}

      <form onSubmit={aoEnviar} className="flex flex-col gap-3">
        <label
          htmlFor={`cliente-redirect-${equipeId}`}
          className="flex flex-col gap-1 text-sm text-muted"
        >
          Endereço de retorno (redirect URI)
          <input
            id={`cliente-redirect-${equipeId}`}
            type="url"
            name="redirectUri"
            required
            maxLength={512}
            autoComplete="off"
            spellCheck={false}
            value={redirectUri}
            onChange={(e) => setRedirectUri(e.target.value)}
            aria-describedby={`cliente-redirect-ajuda-${equipeId}`}
            placeholder="https://oauth-redirect.googleusercontent.com/r/..."
            className={CLASSE_CAMPO}
          />
        </label>
        <p id={`cliente-redirect-ajuda-${equipeId}`} className="text-xs text-muted">
          No Gemini, clique em &lsquo;Copiar URI de redirecionamento&rsquo; e
          cole aqui.
        </p>
        <label
          htmlFor={`cliente-nome-${equipeId}`}
          className="flex flex-col gap-1 text-sm text-muted"
        >
          Nome (opcional)
          <input
            id={`cliente-nome-${equipeId}`}
            type="text"
            name="nome"
            maxLength={100}
            autoComplete="off"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Aplicativo"
            className={CLASSE_CAMPO}
          />
        </label>
        {noLimite ? (
          <p className="text-xs text-muted">
            Limite de {clientes.limite} aplicativos por clube atingido. Remova
            um para gerar outro.
          </p>
        ) : null}
        {erroCriar ? (
          <p role="alert" className="text-sm text-red-400">
            {erroCriar}
          </p>
        ) : null}
        <div>
          <Button type="submit" variant="primary" disabled={enviando || noLimite}>
            {enviando ? "Gerando..." : "Gerar ID e chave"}
          </Button>
        </div>
      </form>

      <div className="flex flex-col gap-2">
        <span className="text-sm text-muted">
          Aplicativos cadastrados ({clientes.itens.length} de {clientes.limite})
        </span>
        {clientes.itens.length === 0 ? (
          <p className="text-sm text-muted">Nenhum aplicativo cadastrado.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm text-brand-2">
            {clientes.itens.map((c) => (
              <li
                key={c.clientId}
                className="flex flex-col gap-1 rounded-md surface-2 border border-app p-3"
              >
                <div>
                  <span className="font-medium">{c.nome}</span>{" "}
                  <code className="text-xs text-muted">{c.prefixo}…</code>
                </div>
                <p className="text-xs text-muted">
                  {c.hostRetorno ? `Retorno: ${c.hostRetorno} · ` : ""}
                  Criado em {formatarData(c.criadoEm) ?? "--"} · Último uso:{" "}
                  {formatarData(c.ultimoUsoEm) ?? "nunca"}
                </p>
                {confirmando === c.clientId ? (
                  <div className="flex flex-col gap-2">
                    <p className="text-sm text-brand-2">
                      Remover este aplicativo? As conexões feitas com ele serão
                      derrubadas.
                    </p>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="primary"
                        disabled={removendo}
                        onClick={() => confirmarRemocao(c.clientId)}
                        className="bg-red-500 text-white hover:bg-red-600"
                      >
                        {removendo ? "Removendo..." : "Confirmar remoção"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={removendo}
                        onClick={() => setConfirmando(null)}
                      >
                        Cancelar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <Button
                      type="button"
                      variant="ghost"
                      aria-label={`Remover o aplicativo ${c.nome} (${c.prefixo})`}
                      onClick={() => {
                        setErroRemover(null);
                        setRemovido(false);
                        setConfirmando(c.clientId);
                      }}
                      className="px-3 py-1 text-red-400 hover:text-red-300"
                    >
                      Remover
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {erroRemover ? (
          <p role="alert" className="text-sm text-red-400">
            {erroRemover}
          </p>
        ) : null}
        <p aria-live="polite" className="text-sm text-brand-3">
          {removido ? "Aplicativo removido." : ""}
        </p>
      </div>
    </div>
  );
}
