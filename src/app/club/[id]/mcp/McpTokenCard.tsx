"use client";

import { useEffect, useState } from "react";
import { useFormState, useFormStatus } from "react-dom";

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import type { StatusTokenMcp } from "@/lib/mcp-token";
import type { AplicativosOauth } from "@/lib/oauth/aplicativos-core";
import {
  desconectarAplicativosMcp,
  gerarTokenMcp,
  revogarTokenMcp,
  type McpTokenState,
} from "./actions";

type Props = {
  equipeId: string;
  status: StatusTokenMcp;
  /** Aplicativos conectados por OAuth (ChatGPT, Claude, Gemini etc.). */
  aplicativos: AplicativosOauth;
  /** URL completa do servidor MCP (origem do site + /api/mcp), ou null. */
  mcpUrl: string | null;
};

const PLACEHOLDER_TOKEN = "COLE_O_TOKEN_AQUI";
const PLACEHOLDER_URL = "https://SEU-SITE/api/mcp";

const EXEMPLOS_PEDIDOS = [
  "Monte um relatório das últimas 10 partidas, com placar, gols e destaques.",
  "Compare os artilheiros e garçons dos últimos 20 jogos e faça um gráfico.",
  "Mostre a evolução do aproveitamento do time ao longo de dezembro.",
  "Como estamos contra o adversário X? Traga o histórico do confronto.",
];

const formatadorData = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  dateStyle: "short",
  timeStyle: "short",
});

function formatarData(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return formatadorData.format(d);
}

function BotaoEnviar({
  label,
  pendingLabel,
  perigo,
}: {
  label: string;
  pendingLabel: string;
  perigo?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="primary"
      disabled={pending}
      className={perigo ? "bg-red-500 text-white hover:bg-red-600" : undefined}
    >
      {pending ? pendingLabel : label}
    </Button>
  );
}

function BotaoCopiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setCopiado(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Button
        type="button"
        variant="secondary"
        onClick={copiar}
        aria-label={rotulo}
        className="px-3 py-1"
      >
        Copiar
      </Button>
      <span aria-live="polite" className="text-xs text-brand-3">
        {copiado ? "Copiado" : ""}
      </span>
    </span>
  );
}

function Guia({
  titulo,
  passos,
  url,
  rotuloCopiar,
}: {
  titulo: string;
  passos: string[];
  url: string | null;
  rotuloCopiar: string;
}) {
  return (
    <details className="rounded-md surface-2 border border-app px-3 py-2">
      <summary className="cursor-pointer text-sm text-brand-2">{titulo}</summary>
      <div className="mt-2 flex flex-col gap-2">
        <ol className="list-decimal pl-5 text-sm text-brand-2">
          {passos.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ol>
        {url ? (
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded-md border border-app px-3 py-2 text-xs text-brand-2">
              {url}
            </code>
            <BotaoCopiar texto={url} rotulo={rotuloCopiar} />
          </div>
        ) : null}
      </div>
    </details>
  );
}

function Trecho({
  titulo,
  codigo,
  rotuloCopiar,
}: {
  titulo: string;
  codigo: string;
  rotuloCopiar: string;
}) {
  return (
    <details className="rounded-md surface-2 border border-app px-3 py-2">
      <summary className="cursor-pointer text-sm text-brand-2">{titulo}</summary>
      <div className="mt-2 flex flex-col gap-2">
        <pre className="overflow-x-auto rounded-md border border-app p-3 text-xs text-brand-2">
          <code>{codigo}</code>
        </pre>
        <div>
          <BotaoCopiar texto={codigo} rotulo={rotuloCopiar} />
        </div>
      </div>
    </details>
  );
}

export function McpTokenCard({ equipeId, status, aplicativos, mcpUrl }: Props) {
  const [gerarState, gerarAction] = useFormState<McpTokenState, FormData>(
    gerarTokenMcp,
    {},
  );
  const [revogarState, revogarAction] = useFormState<McpTokenState, FormData>(
    revogarTokenMcp,
    {},
  );
  const [desconectarState, desconectarAction] = useFormState<
    McpTokenState,
    FormData
  >(desconectarAplicativosMcp, {});
  const [token, setToken] = useState<string | null>(null);
  const [confirmandoGerar, setConfirmandoGerar] = useState(false);
  const [confirmandoRevogar, setConfirmandoRevogar] = useState(false);
  const [confirmandoDesconectar, setConfirmandoDesconectar] = useState(false);

  // O token em claro vive só neste estado: some ao revogar, ao gerar outro ou
  // ao sair da página.
  // Se o servidor pedir confirmação (ex.: já existe token criado em outra
  // aba), o passo de confirmação aparece mesmo sem o clique prévio.
  useEffect(() => {
    if (gerarState.token) setToken(gerarState.token);
    setConfirmandoGerar(!!gerarState.precisaConfirmar);
  }, [gerarState]);

  useEffect(() => {
    if (revogarState.ok) setToken(null);
    setConfirmandoRevogar(!!revogarState.precisaConfirmar);
  }, [revogarState]);

  useEffect(() => {
    if (desconectarState.ok) setConfirmandoDesconectar(false);
    else if (desconectarState.precisaConfirmar) setConfirmandoDesconectar(true);
  }, [desconectarState]);

  const pedirConfirmacaoGerar = confirmandoGerar;
  const pedirConfirmacaoRevogar = confirmandoRevogar;

  const url = mcpUrl ?? PLACEHOLDER_URL;
  const valorToken = token ?? PLACEHOLDER_TOKEN;

  const trechoClaude = JSON.stringify(
    {
      mcpServers: {
        "analytics-clubs": {
          command: "npx",
          args: [
            "-y",
            "mcp-remote",
            url,
            "--header",
            "Authorization:${AUTH_HEADER}",
          ],
          env: { AUTH_HEADER: `Bearer ${valorToken}` },
        },
      },
    },
    null,
    2,
  );
  const trechoKiro = JSON.stringify(
    {
      mcpServers: {
        "analytics-clubs": {
          url,
          headers: { Authorization: `Bearer ${valorToken}` },
        },
      },
    },
    null,
    2,
  );
  const trechoCursor = trechoKiro;

  if (!status.disponivel) {
    return (
      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>Acesso por IA (MCP)</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted">
            Recurso ainda não habilitado neste ambiente.
          </p>
        </CardContent>
      </Card>
    );
  }

  const criadoEm = formatarData(status.criadoEm);
  const ultimoUso = formatarData(status.ultimoUsoEm);

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>Acesso por IA (MCP)</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted">
          Conecte a sua IA (Claude, ChatGPT, Gemini, Kiro, Cursor etc.) aos
          dados deste clube para pedir relatórios e análises em linguagem
          natural. O token dá acesso somente de leitura aos dados deste clube.
        </p>

        {/* Estado atual */}
        {status.ativo ? (
          <div className="flex flex-col gap-1 rounded-md surface-2 border border-app p-3 text-sm">
            <div className="flex items-center gap-2">
              <Badge variant="highlight">Ativo</Badge>
              <code className="text-brand-2">{status.prefixo ?? ""}…</code>
            </div>
            <p className="text-muted">
              Criado em: {criadoEm ?? "--"} · Último uso: {ultimoUso ?? "nunca"}
            </p>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm">
            <Badge>Sem token</Badge>
            <span className="text-muted">
              Nenhum token ativo para este clube.
            </span>
          </div>
        )}

        {/* Token exibido uma única vez */}
        {token ? (
          <div
            role="status"
            className="flex flex-col gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3"
          >
            <p className="text-sm text-amber-300">
              Guarde este token agora. Por segurança, ele não será exibido
              novamente.
            </p>
            <code className="break-all rounded-md surface-2 border border-app px-3 py-2 text-sm text-brand-2">
              {token}
            </code>
            <div>
              <BotaoCopiar texto={token} rotulo="Copiar token" />
            </div>
          </div>
        ) : null}

        {/* Ações */}
        <div className="flex flex-col gap-3">
          {pedirConfirmacaoGerar ? (
            <form action={gerarAction} className="flex flex-col gap-3">
              <input type="hidden" name="equipeId" value={equipeId} />
              <input type="hidden" name="confirmar" value="1" />
              <p className="text-sm text-brand-2">
                O token atual deixará de funcionar imediatamente e os aplicativos
                conectados por OAuth (ChatGPT, Claude, Gemini) serão
                desconectados. Quem usa a IA conectada com ele precisará
                configurar o novo token ou conectar o aplicativo de novo.
              </p>
              <div className="flex gap-2">
                <BotaoEnviar
                  label="Confirmar"
                  pendingLabel="Gerando..."
                  perigo
                />
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setConfirmandoGerar(false);
                  }}
                >
                  Cancelar
                </Button>
              </div>
            </form>
          ) : status.ativo ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="primary"
                onClick={() => setConfirmandoGerar(true)}
              >
                Gerar novo token (substitui o atual)
              </Button>
              {!pedirConfirmacaoRevogar ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setConfirmandoRevogar(true)}
                  className="text-red-400 hover:text-red-300"
                >
                  Revogar
                </Button>
              ) : null}
            </div>
          ) : (
            <form action={gerarAction}>
              <input type="hidden" name="equipeId" value={equipeId} />
              <BotaoEnviar label="Gerar token" pendingLabel="Gerando..." />
            </form>
          )}

          {pedirConfirmacaoRevogar ? (
            <form action={revogarAction} className="flex flex-col gap-3">
              <input type="hidden" name="equipeId" value={equipeId} />
              <input type="hidden" name="confirmar" value="1" />
              <p className="text-sm text-brand-2">
                Revogar o token? Quem usa a IA conectada perderá o acesso, e os
                aplicativos conectados por OAuth serão desconectados.
              </p>
              <div className="flex gap-2">
                <BotaoEnviar
                  label="Confirmar revogação"
                  pendingLabel="Revogando..."
                  perigo
                />
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setConfirmandoRevogar(false)}
                >
                  Cancelar
                </Button>
              </div>
            </form>
          ) : null}

          {gerarState.erro ? (
            <p role="alert" className="text-sm text-red-400">
              {gerarState.erro}
            </p>
          ) : null}
          {revogarState.erro ? (
            <p role="alert" className="text-sm text-red-400">
              {revogarState.erro}
            </p>
          ) : null}
          {revogarState.ok && !status.ativo ? (
            <p className="text-sm text-brand-3">Token revogado.</p>
          ) : null}
        </div>

        {/* Aplicativos conectados por OAuth */}
        {aplicativos.disponivel ? (
          <div className="flex flex-col gap-2">
            <h4 className="text-sm font-semibold text-brand-2">
              Aplicativos conectados
            </h4>
            {aplicativos.itens.length === 0 ? (
              <p className="text-sm text-muted">
                Nenhum aplicativo conectado por OAuth.
              </p>
            ) : (
              <>
                <p className="text-sm text-muted">
                  {aplicativos.maisDeVinte
                    ? "Mais de 20 aplicativos conectados por OAuth."
                    : aplicativos.itens.length === 1
                      ? "1 aplicativo conectado por OAuth."
                      : `${aplicativos.itens.length} aplicativos conectados por OAuth.`}
                </p>
                <ul className="flex flex-col gap-1 text-sm text-brand-2">
                  {aplicativos.itens.map((a, i) => (
                    <li key={`${a.clientId}-${a.conectadoEm}-${i}`}>
                      {a.nome}
                      <span className="text-muted">
                        {" "}
                        · Conectado em {formatarData(a.conectadoEm) ?? "--"}
                      </span>
                    </li>
                  ))}
                </ul>
                {aplicativos.maisDeVinte ? (
                  <p className="text-xs text-muted">e mais aplicativos</p>
                ) : null}
                {confirmandoDesconectar ? (
                  <form action={desconectarAction} className="flex flex-col gap-3">
                    <input type="hidden" name="equipeId" value={equipeId} />
                    <input type="hidden" name="confirmar" value="1" />
                    <p className="text-sm text-brand-2">
                      Desconectar todos os aplicativos? Eles perderão o acesso.
                      O token do clube continua valendo.
                    </p>
                    <div className="flex gap-2">
                      <BotaoEnviar
                        label="Confirmar desconexão"
                        pendingLabel="Desconectando..."
                        perigo
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setConfirmandoDesconectar(false)}
                      >
                        Cancelar
                      </Button>
                    </div>
                  </form>
                ) : (
                  <div>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setConfirmandoDesconectar(true)}
                      className="text-red-400 hover:text-red-300"
                    >
                      Desconectar aplicativos
                    </Button>
                  </div>
                )}
              </>
            )}
            {desconectarState.erro ? (
              <p role="alert" className="text-sm text-red-400">
                {desconectarState.erro}
              </p>
            ) : null}
            {desconectarState.ok && aplicativos.itens.length === 0 ? (
              <p className="text-sm text-brand-3">Aplicativos desconectados.</p>
            ) : null}
          </div>
        ) : null}

        {/* URL do servidor */}
        <div className="flex flex-col gap-1">
          <span className="text-sm text-muted">Endereço do servidor MCP</span>
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded-md surface-2 border border-app px-3 py-2 text-sm text-brand-2">
              {mcpUrl ?? "/api/mcp"}
            </code>
            {mcpUrl ? (
              <BotaoCopiar texto={mcpUrl} rotulo="Copiar endereço do servidor" />
            ) : null}
          </div>
          {!mcpUrl ? (
            <p className="text-xs text-muted">
              Use o endereço público do site seguido de /api/mcp.
            </p>
          ) : null}
        </div>

        {/* Como conectar */}
        <div className="flex flex-col gap-3">
          <h4 className="text-sm font-semibold text-brand-2">Como conectar</h4>
          <p className="text-xs text-muted">
            No ChatGPT, no Claude e no Gemini o token não vai em configuração:
            você o cola na página de autorização do Analytics Clubs quando o
            aplicativo pedir.
          </p>
          <Guia
            titulo="ChatGPT (servidor MCP personalizado)"
            passos={[
              "No ChatGPT (versão web, planos Business, Enterprise ou Edu), abra Plugins, clique em “+” e escolha adicionar um servidor MCP personalizado.",
              "Informe o endereço do servidor abaixo e, em Autenticação, escolha OAuth.",
              "Na página de autorização do Analytics Clubs, cole o token do clube e clique em Permitir.",
            ]}
            url={mcpUrl}
            rotuloCopiar="Copiar endereço do servidor para o ChatGPT"
          />
          <Guia
            titulo="Claude (conector remoto)"
            passos={[
              "No Claude, abra Configurações, Conectores, e adicione um conector personalizado.",
              "Informe o endereço do servidor abaixo e deixe em branco os campos opcionais de OAuth.",
              "Na página de autorização do Analytics Clubs, cole o token do clube e clique em Permitir.",
            ]}
            url={mcpUrl}
            rotuloCopiar="Copiar endereço do servidor para o Claude"
          />
          <Guia
            titulo="Gemini"
            passos={[
              "Gemini CLI: adicione o servidor no settings.json com o endereço abaixo no campo httpUrl e rode /mcp auth.",
              "Na página de autorização do Analytics Clubs que abrir, cole o token do clube e clique em Permitir.",
              "Gemini Enterprise: siga o passo a passo da documentação (docs/mcp.md), que usa um cliente OAuth registrado.",
            ]}
            url={mcpUrl}
            rotuloCopiar="Copiar endereço do servidor para o Gemini"
          />
          <p className="text-xs text-muted">
            Para Claude Desktop, Kiro e Cursor, substitua {PLACEHOLDER_TOKEN}{" "}
            pelo seu token
            {token ? " (já preenchido abaixo com o token gerado)" : ""}. Não
            compartilhe o token: ele dá acesso aos dados do clube.
          </p>
          <Trecho
            titulo="Claude Desktop (via mcp-remote)"
            codigo={trechoClaude}
            rotuloCopiar="Copiar configuração do Claude Desktop"
          />
          <Trecho
            titulo="Kiro (mcp.json)"
            codigo={trechoKiro}
            rotuloCopiar="Copiar configuração do Kiro"
          />
          <Trecho
            titulo="Cursor (mcp.json)"
            codigo={trechoCursor}
            rotuloCopiar="Copiar configuração do Cursor"
          />
          <div className="flex flex-col gap-1">
            <span className="text-sm text-muted">
              Exemplos de pedidos para a sua IA
            </span>
            <ul className="list-disc pl-5 text-sm text-brand-2">
              {EXEMPLOS_PEDIDOS.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
