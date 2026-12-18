/**
 * Contexto imutavel da requisicao MCP: a equipe dona do token, resolvida uma
 * unica vez na autenticacao. Nenhuma ferramenta recebe equipe/clube por
 * argumento: tudo vem daqui.
 */
export type ContextoMcp = Readonly<{
  equipeId: string;
  clubId: number | null;
  nomeClube: string;
}>;
