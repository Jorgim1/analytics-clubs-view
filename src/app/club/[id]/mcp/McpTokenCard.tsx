"use client";

import { useEffect, useState, type ReactNode } from "react";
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
import type { ClientesOauthPainel } from "@/lib/oauth/clientes-painel-core";
import {
  desconectarAplicativosMcp,
  gerarTokenMcp,
  revogarTokenMcp,
  type McpTokenState,
} from "./actions";
import { BotaoCopiar } from "./BotaoCopiar";
import { ClientesOauthSecao } from "./ClientesOauthSecao";
import { formatarData } from "./formatar-data";

type Props = {
  equipeId: string;
  status: StatusTokenMcp;
  /** Aplicativos OAuth registrados automaticamente (presos ao token do clube). */
  aplicativos: AplicativosOauth;
  /** Conexões OAuth do clube (ID e chave gerados no painel). */
  clientesOauth: ClientesOauthPainel;
  /** URL completa do servidor MCP (origem do site + /api/mcp), ou null. */
  mcpUrl: string | null;
};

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

function Passo({
  numero,
  titulo,
  children,
}: {
  numero: number;
  titulo: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h4 className="text-sm font-semibold text-brand-2">
        {numero}. {titulo}
      </h4>
      {children}
    </section>
  );
}

export function McpTokenCard({
  equipeId,
  status,
  aplicativos,
  clientesOauth,
  mcpUrl,
}: Props) {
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
  // As conexões do passo 3 só sobrevivem à troca do token com a 0008 aplicada.
  const conexoesOauthPreservadas =
    clientesOauth.disponivel && clientesOauth.semToken;
  const qtdAplicativos = aplicativos.disponivel ? aplicativos.itens.length : 0;

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>Acesso por IA (MCP)</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {/* Passo 1 */}
        <Passo numero={1} titulo="Endereço do servidor">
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
        </Passo>

        {/* Passo 2 */}
        <Passo numero={2} titulo="Token">
          {status.ativo ? (
            <div className="flex flex-col gap-1 rounded-md surface-2 border border-app p-3 text-sm">
              <div className="flex items-center gap-2">
                <Badge variant="highlight">Ativo</Badge>
                <code className="text-brand-2">{status.prefixo ?? ""}…</code>
              </div>
              <p className="text-muted">
                Criado em: {criadoEm ?? "--"} · Último uso:{" "}
                {ultimoUso ?? "nunca"}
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
                Copie agora: o token não será exibido de novo.
              </p>
              <code className="break-all rounded-md surface-2 border border-app px-3 py-2 text-sm text-brand-2">
                {token}
              </code>
              <div>
                <BotaoCopiar texto={token} rotulo="Copiar token" />
              </div>
            </div>
          ) : null}

          <div className="flex flex-col gap-3">
            {confirmandoGerar ? (
              <form action={gerarAction} className="flex flex-col gap-3">
                <input type="hidden" name="equipeId" value={equipeId} />
                <input type="hidden" name="confirmar" value="1" />
                <p className="text-sm text-brand-2">
                  O token atual deixa de funcionar na hora. As conexões por token
                  direto (Kiro, Cursor, Claude Desktop) e os aplicativos OAuth
                  registrados automaticamente (ChatGPT, Claude) serão
                  desconectados.
                  {conexoesOauthPreservadas
                    ? " As conexões OAuth do passo 3 não são afetadas."
                    : ""}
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
                    onClick={() => setConfirmandoGerar(false)}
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
                {!confirmandoRevogar ? (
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

            {confirmandoRevogar ? (
              <form action={revogarAction} className="flex flex-col gap-3">
                <input type="hidden" name="equipeId" value={equipeId} />
                <input type="hidden" name="confirmar" value="1" />
                <p className="text-sm text-brand-2">
                  Revogar o token? As conexões por token direto e os aplicativos
                  OAuth registrados automaticamente perdem o acesso.
                  {conexoesOauthPreservadas
                    ? " As conexões OAuth do passo 3 não são afetadas."
                    : ""}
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

          <p className="text-xs text-muted">
            Guarde o token: ele só aparece uma vez. Se perder, gere outro e
            troque em todas as conexões sem OAuth.
          </p>
          <p className="text-xs text-muted">
            Se o aplicativo não pedir ID e chave do cliente, use este token na
            página de autorização.
          </p>

          {/* Aplicativos OAuth registrados automaticamente */}
          {qtdAplicativos > 0 ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted">
                {aplicativos.disponivel && aplicativos.maisDeVinte
                  ? "Mais de 20 aplicativos registrados automaticamente."
                  : qtdAplicativos === 1
                    ? "1 aplicativo registrado automaticamente."
                    : `${qtdAplicativos} aplicativos registrados automaticamente.`}
              </p>
              {confirmandoDesconectar ? (
                <form action={desconectarAction} className="flex flex-col gap-3">
                  <input type="hidden" name="equipeId" value={equipeId} />
                  <input type="hidden" name="confirmar" value="1" />
                  <p className="text-sm text-brand-2">
                    Desconectar esses aplicativos? Eles perdem o acesso. O token
                    do clube continua valendo.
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
            </div>
          ) : null}
          {desconectarState.erro ? (
            <p role="alert" className="text-sm text-red-400">
              {desconectarState.erro}
            </p>
          ) : null}
          {desconectarState.ok && qtdAplicativos === 0 ? (
            <p className="text-sm text-brand-3">Aplicativos desconectados.</p>
          ) : null}
        </Passo>

        {/* Passo 3 */}
        {clientesOauth.disponivel ? (
          <Passo numero={3} titulo="Conexão OAuth">
            <ClientesOauthSecao equipeId={equipeId} clientes={clientesOauth} />
          </Passo>
        ) : null}
      </CardContent>
    </Card>
  );
}
