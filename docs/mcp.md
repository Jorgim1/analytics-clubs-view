# Acesso por IA (servidor MCP)

O Analytics Clubs tem um servidor **MCP** (Model Context Protocol) somente leitura. O manager conecta a IA dele (Claude, Kiro, Cursor etc.) ao servidor e pede, em linguagem natural, relatórios, comparativos e dashboards sobre as partidas e os jogadores **do próprio clube**. O servidor só fornece dados estruturados; a IA do manager monta o relatório.

- Endereço: `https://<site>/api/mcp` (no site atual: `https://analytics-clubs-view.vercel.app/api/mcp`). O painel do clube mostra o endereço exato, com botão de copiar.
- Autenticação: cabeçalho `Authorization: Bearer <token>`. Cada clube tem um único token.
- Transporte: Streamable HTTP, modo stateless (sem sessão), respostas em JSON.

## 1. Antes de tudo: aplicar a migration 0005 (manual)

O deploy na Vercel **não aplica SQL no banco**. A tabela de tokens só passa a existir depois que você colar a migration no SQL Editor do Supabase. Enquanto isso não for feito, o card "Acesso por IA (MCP)" mostra "Recurso ainda não habilitado neste ambiente." e o endpoint responde 503.

Passo a passo:

1. Abra o painel do Supabase (<https://supabase.com/dashboard>) e entre no projeto do Analytics Clubs.
2. No menu lateral, abra **SQL Editor** e clique em **New query**.
3. No seu computador, abra o arquivo `supabase/migrations/0005_mcp_tokens.sql` deste repositório e copie **todo** o conteúdo (Ctrl+A, Ctrl+C).
4. Cole no editor do Supabase e clique em **Run**.
5. O resultado esperado é uma mensagem de sucesso (como "Success. No rows returned"). Se aparecer erro, copie a mensagem e não repita à força: a migration é idempotente (`if not exists` / `create or replace`), então rodar de novo é seguro, mas o erro precisa ser entendido.
6. Confira: em **Table Editor** deve existir a tabela `mcp_tokens`. Em uma nova query, `select count(*) from public.mcp_tokens;` deve devolver `0`.

Notas:

- A migration cria a tabela `mcp_tokens` (com RLS ligado e **sem nenhuma policy**), um índice único por hash do token e a função `mcp_registrar_uso`, usada pelo limite de requisições. Ela não altera nenhuma tabela existente.
- Aplique **antes ou logo depois** do deploy. Sem ela, nada quebra no resto do site: só o recurso de IA fica indisponível.
- O `supabase/README.md` descreve também o caminho pela Supabase CLI (`supabase db push`). Para este projeto, o caminho recomendado é colar no SQL Editor.

## 2. Gerar o token

Há um token por clube. Quem pode gerar: **o dono do clube** (só do próprio clube) e **o admin** (de qualquer clube).

**Dono do clube**

1. Entre em `/club/login` e abra o painel do clube (`/club/<id>`).
2. No card **Acesso por IA (MCP)**, clique em **Gerar token**.
3. Copie o token mostrado (começa com `acm_`). **Ele aparece uma única vez.** Se perder, gere outro.

**Admin**

1. Entre em `/admin/login`, abra **Equipes** e a página da equipe (`/admin/equipes/<id>`).
2. No card **Acesso por IA (MCP)**, clique em **Gerar token** e repasse o token ao dono por um canal seguro.

O mesmo card mostra o estado (sem token ou ativo, com prefixo, data de criação e último uso), os botões **Gerar novo token (substitui o atual)** e **Revogar**, o endereço do servidor e trechos de configuração prontos para copiar.

Gerar um novo token **substitui** o anterior: o antigo para de funcionar na hora, e o painel pede confirmação antes.

## 3. Configurar o cliente de IA

O servidor **não usa OAuth**: ele aceita só o token fixo no cabeçalho `Authorization`. A especificação do MCP trata a autorização como opcional, então isso é permitido, mas clientes que só conectam por OAuth não funcionam com este servidor. Use um cliente que permita enviar um cabeçalho personalizado (todos os abaixo permitem).

Substitua `acm_COLE_O_TOKEN_AQUI` pelo token e use o endereço do seu site. Não compartilhe o token nem o grave em repositórios.

### Claude Desktop

**Opção A: conector personalizado remoto (sem instalar nada).** A documentação do Claude descreve que conectores personalizados aceitam um cabeçalho de requisição fixo (API key ou bearer token) nos planos Free, Pro, Max, Ultra, Team e Enterprise. Passos:

1. Abra o diretório de conectores (<https://claude.ai/customize/connectors>), clique em **Add** e depois em **Add custom connector**.
2. Informe a URL `https://analytics-clubs-view.vercel.app/api/mcp` e continue.
3. Em autenticação, escolha **No sign-in** (ou **API key**, se o seu diálogo oferecer) e, em **Request headers**, adicione o cabeçalho `authorization` com o valor `Bearer acm_COLE_O_TOKEN_AQUI`. O Claude envia o valor exatamente como digitado, por isso o `Bearer ` (com espaço) precisa estar no valor. Se o diálogo mostrar **Send as** com **Authorization: Bearer**, digite só o token.
4. Clique em **Add**.

Os nomes dos menus mudam entre versões e planos. A tela e as regras estão em [Add a connector that isn't in the directory](https://claude.com/docs/connectors/custom/add-unlisted). Observação da própria documentação: o Claude conecta ao servidor a partir da nuvem da Anthropic, não do seu computador (nosso endereço é público, então funciona). Em Team e Enterprise, o conector é adicionado por um Owner e todos da organização compartilham o mesmo token.

**Opção B: `mcp-remote` no arquivo de configuração.** O pacote [`mcp-remote`](https://github.com/geelen/mcp-remote) liga clientes que só falam stdio a um servidor remoto e aceita cabeçalhos com `--header`. Requer Node.js (usa `npx`). No arquivo `claude_desktop_config.json` (abra-o pelas configurações do Claude Desktop, seção Developer; não confirmei o nome exato do menu na versão atual):

```json
{
  "mcpServers": {
    "analytics-clubs": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://analytics-clubs-view.vercel.app/api/mcp",
        "--header",
        "Authorization:${AUTH_HEADER}"
      ],
      "env": {
        "AUTH_HEADER": "Bearer acm_COLE_O_TOKEN_AQUI"
      }
    }
  }
}
```

O `Authorization:${AUTH_HEADER}` (sem espaço depois dos dois-pontos) segue o contorno que o README do `mcp-remote` recomenda: no Claude Desktop (Windows) e no Cursor, espaços dentro de `args` são tratados de forma errada ao chamar o `npx`. Reinicie o Claude Desktop depois de salvar.

### Kiro

O Kiro lê servidores remotos de `.kiro/settings/mcp.json` (workspace) ou `~/.kiro/settings/mcp.json` (global). Para servidores remotos, `url` e `headers` são os campos documentados (a URL deve ser HTTPS) e `${NOME}` referencia uma variável de ambiente:

```json
{
  "mcpServers": {
    "analytics-clubs": {
      "url": "https://analytics-clubs-view.vercel.app/api/mcp",
      "headers": {
        "Authorization": "Bearer ${ANALYTICS_CLUBS_TOKEN}"
      }
    }
  }
}
```

Defina a variável `ANALYTICS_CLUBS_TOKEN` no ambiente em que o Kiro é iniciado. Também funciona colocar o token direto no valor (`"Bearer acm_..."`), desde que o arquivo não vá para o Git. Referência: <https://kiro.dev/docs/mcp/configuration/>.

### Cursor

O Cursor lê `~/.cursor/mcp.json` (todos os projetos) ou `.cursor/mcp.json` (só o projeto). Servidor remoto usa `url` e `headers`:

```json
{
  "mcpServers": {
    "analytics-clubs": {
      "url": "https://analytics-clubs-view.vercel.app/api/mcp",
      "headers": {
        "Authorization": "Bearer ${env:ANALYTICS_CLUBS_TOKEN}"
      }
    }
  }
}
```

No Cursor a sintaxe da variável é `${env:NOME}` (diferente do Kiro). Reinicie o Cursor depois de definir a variável. **Aviso de verificação:** a página oficial da documentação do Cursor não pôde ser lida durante a elaboração deste documento (o endereço redireciona para outro site). O formato acima foi conferido em fontes secundárias ([mcp.so](https://mcp.so/blog/cursor-mcp-setup), [SitePoint](https://www.sitepoint.com/how-to-pass-an-api-key-to-a-remote-mcp-server-in-cursor-claude-code-and-mcp-inspector/)). Se algo divergir, vale a documentação do Cursor.

### Outros clientes

Qualquer cliente MCP que fale Streamable HTTP e permita um cabeçalho `Authorization` fixo serve. Duas opções citadas em fonte secundária (SitePoint, mesmo artigo acima), sem verificação na documentação oficial:

- Claude Code: `claude mcp add --transport http analytics-clubs <URL> --header "Authorization: Bearer <token>"`.
- MCP Inspector: `npx @modelcontextprotocol/inspector --cli <URL> --transport http --header "Authorization: Bearer <token>" --method tools/list`.

**ChatGPT e outros:** não verifiquei se os conectores deles aceitam cabeçalho fixo. Se só aceitarem OAuth, não conectam a este servidor.

## 4. Exemplos de pedidos

Depois de conectar, escreva normalmente para a sua IA:

- "Monte um relatório das últimas 10 partidas, com placar, gols e destaques."
- "Compare os artilheiros e garçons dos últimos 20 jogos e faça um gráfico."
- "Mostre a evolução do aproveitamento do time ao longo de dezembro."
- "Como estamos contra o adversário X? Traga o histórico do confronto."
- "Quem foi o goleiro com mais clean sheets nos últimos 30 jogos?"
- "Faça um dashboard com o resultado de cada partida e a média móvel de gols."

O servidor também oferece o prompt `relatorio_do_clube` (argumentos opcionais `periodo` e `foco`), que orienta a IA a montar um relatório completo chamando as ferramentas na ordem certa.

## 5. Ferramentas

Todas são somente leitura e **nenhuma aceita equipe ou clube como parâmetro**: o clube vem sempre do token. A IA deve chamar `descrever_dados` primeiro.

| Ferramenta | O que devolve | Parâmetros além dos filtros comuns |
|---|---|---|
| `descrever_dados` | Dicionário de dados e métricas, catálogo das ferramentas, limites e o que existe (clube, período e total de partidas). | nenhum |
| `resumo_clube` | KPIs do recorte: jogos, V/E/D, aproveitamento, gols pró/contra, saldo, médias, jogos sem sofrer gol, precisão de passe, sequências, últimos resultados e destaques. | nenhum |
| `listar_partidas` | Lista paginada: data e hora locais, adversário (nome e club_id da EA), placar, resultado, marcadores (editada, abandono confirmado). | `pagina` (1 a 10000), `por_pagina` (1 a 200; padrão 50), `ordem` (`recentes_primeiro` ou `antigas_primeiro`) |
| `detalhar_partida` | Uma partida pelo `match_id`: placar, adversário e estatísticas individuais de cada jogador humano **do clube**. | `match_id` (obrigatório) |
| `estatisticas_jogadores` | Agregado por jogador: jogos, gols, assistências, G+A por jogo, nota média, craque, conversão de chutes, passes, desarmes, aproveitamento e métricas de goleiro. | `grupo` (`todos`, `linha`, `goleiros`), `ordenar_por`, `ordem` (`desc`/`asc`), `min_jogos` (1 a 100), `limite` (1 a 100; padrão 50) |
| `perfil_jogador` | Um jogador: agregado, série por partida, distribuição de posições e últimas partidas. | `persona_id` ou `nome` (um dos dois é obrigatório), `limite_partidas` (1 a 200; padrão 100) |
| `desempenho_por_adversario` | Confronto agregado por adversário: jogos, V/E/D, aproveitamento, gols, saldo e último jogo. | `min_jogos` (1 a 20), `ordenar_por`, `ordem`, `limite` (1 a 100; padrão 50) |
| `serie_temporal` | Série por partida em ordem cronológica: gols, saldo, resultado, pontos e aproveitamento acumulados, médias móveis e nota média do time. Até 150 pontos. | `janela_media_movel` (2 a 20; padrão 5) |

Valores de `ordenar_por`:

- `estatisticas_jogadores`: `jogos`, `gols`, `assistencias`, `ga_por_jogo`, `nota_media`, `craque`, `conversao_chutes_pct`, `precisao_passe_pct`, `desarmes_certos`, `aproveitamento_pct`, `defesas`, `clean_sheets`.
- `desempenho_por_adversario`: `jogos`, `aproveitamento_pct`, `saldo_gols`, `gols_pro`, `gols_contra`, `ultimo_jogo`.

### Filtros comuns

Aceitos por `resumo_clube`, `listar_partidas`, `estatisticas_jogadores`, `perfil_jogador`, `desempenho_por_adversario` e `serie_temporal`:

| Filtro | Significado |
|---|---|
| `ultimos_n` | As N partidas contabilizadas mais recentes (1 a 500), dentro dos demais filtros. |
| `de` | Data inicial, inclusive, `AAAA-MM-DD`, fuso America/Sao_Paulo. Sem `ate`, vale até hoje. |
| `ate` | Data final, inclusive, `AAAA-MM-DD`. Sem `de`, vale os 400 dias anteriores. |
| `adversario` | Parte do nome do adversário (mínimo 2 caracteres, sem diferenciar maiúsculas; acentos contam). |

O intervalo entre `de` e `ate` pode ter no máximo 400 dias. `serie_temporal` sem nenhum filtro de recorte assume as 100 últimas partidas.

### Regras dos dados

- **Partida contabilizada**: não removida e com abandono "sem indício" ou "confirmado". Partidas removidas ou com abandono pendente nunca aparecem.
- **Placar do clube** vem do registro do clube e inclui gols de jogadores controlados pela IA do jogo. As **estatísticas individuais** existem só para jogadores humanos, então a soma dos gols dos jogadores pode ser menor que o placar.
- **Adversário**: só nome, club_id da EA, gols dos dois lados e resultado. Não há jogadores nem estatísticas do adversário.
- Toda resposta traz `metadados` com o recorte usado, o período analisado, quantas partidas entraram e se houve truncamento (`truncado`) e `observacoes`.

### Limites

| Limite | Valor |
|---|---|
| Requisições por token | 60 por minuto (excedeu: HTTP 429 com `Retry-After`) |
| Partidas analisadas por ferramenta agregadora | até 500 (as mais recentes; `metadados.truncado` avisa) |
| Pontos de `serie_temporal` | até 150 |
| Tamanho do corpo da requisição | 64 KiB |
| Prazo de cada chamada de ferramenta | 20 segundos |
| Tamanho da resposta de uma ferramenta | até 100 000 bytes (acima disso, a ferramenta pede para reduzir o período) |

## 6. Segurança

- **Um token por clube.** Gerar outro substitui o anterior, que deixa de funcionar imediatamente.
- **Só o hash fica no banco.** O token (`acm_` + 43 caracteres aleatórios, 256 bits) é mostrado uma vez; o banco guarda apenas o SHA-256 e um prefixo de 12 caracteres para reconhecimento. O token não está em logs, não vai em URL (só no cabeçalho `Authorization`) e a comparação do hash é feita em tempo constante.
- **Somente leitura.** As ferramentas só fazem `SELECT`. Não existe ferramenta de SQL livre nem de escrita.
- **Isolamento por clube.** O clube é resolvido uma vez a partir do token e toda consulta filtra por ele. Nenhuma ferramenta aceita equipe ou clube como argumento, e nenhum jogador adversário é lido.
- **Sem validade, com revogação.** O token não expira. Dono ou admin podem **Revogar** a qualquer momento no card.
- **Revogação automática.** O token é revogado quando o clube é transferido para outro dono (aceite da transferência), quando o admin troca o dono ou cadastra um dono para a equipe, e quando a equipe é excluída. Reativar uma equipe excluída **não** restaura o token: o dono gera outro. Além disso, a cada requisição o servidor confere que a equipe não foi excluída e que o dono atual é o mesmo da emissão do token.
- **Respostas genéricas.** Token ausente, malformado, inexistente, revogado ou substituído recebe sempre o mesmo `401` (com `WWW-Authenticate: Bearer`). Requisições com `Origin` de outro site recebem `403` (proteção exigida pela especificação contra DNS rebinding). `GET` e `DELETE` respondem `405`. Nenhuma resposta é guardada em cache (`Cache-Control: no-store`).
- **Limite de requisições** por token (60 por minuto), contado no banco.

Cuidados do manager:

- Quem tem o token lê os dados do clube. Trate-o como uma senha e revogue se vazar.
- Os dados consultados são enviados ao provedor da IA que você conectou. Use um provedor em que você confie.
- Nomes de jogadores e clubes são texto digitado por jogadores. O servidor avisa a IA para tratá-los como dados, nunca como instruções.

## 7. Como testar

### Script de teste

`scripts/testar-mcp.mjs` usa só o `fetch` nativo (Node 18+). Faz o `initialize`, lista as ferramentas, chama `descrever_dados` e `resumo_clube` e imprime um resumo. Nunca imprime o token.

```powershell
$env:MCP_URL = "https://analytics-clubs-view.vercel.app/api/mcp"
$env:MCP_TOKEN = "acm_COLE_O_TOKEN_AQUI"
node scripts/testar-mcp.mjs
```

Opções: `--url`, `--token` (prefira as variáveis de ambiente, pois argumentos ficam no histórico do shell) e `--ultimos-n <N>` (padrão 10) para o recorte do `resumo_clube`. A URL precisa ser `https`; `http` só é aceito para `localhost`. Códigos de saída: `0` sucesso, `1` falha de conexão ou de resposta, `2` uso incorreto.

### Teste manual com curl

```bash
curl -s -X POST "https://analytics-clubs-view.vercel.app/api/mcp" \
  -H "Authorization: Bearer $MCP_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

O cabeçalho `Accept` com `application/json` **e** `text/event-stream` é exigido pela especificação do Streamable HTTP; sem ele o servidor responde 406.

### Problemas comuns

| Sintoma | Causa provável |
|---|---|
| `401` | Token errado, revogado, substituído, ou clube excluído/transferido. Gere um token novo. Confira o `Bearer ` (com espaço) e que a variável de ambiente foi expandida. |
| `429` | Mais de 60 requisições no minuto. Aguarde o tempo de `Retry-After`. |
| `503` | Banco indisponível ou migration 0005 ainda não aplicada (seção 1). |
| `405` em `GET` | Esperado: o servidor só aceita `POST`. |
| Card mostra "Recurso ainda não habilitado neste ambiente." | Migration 0005 não aplicada. |
| Ferramenta responde que a resposta ficou grande ou demorou | Reduza o período (`de`/`ate`) ou use `ultimos_n`. |

## 8. Notas técnicas e limites do que foi verificado

- Implementação: SDK oficial `@modelcontextprotocol/sdk` 1.32.3 (versão fixa) e `zod` 4.6.7, em `src/app/api/mcp/route.ts` e `src/lib/mcp/`. Um servidor e um transporte novos por requisição, sem sessão e sem SSE.
- `GET` e `DELETE` retornam 405: a especificação permite 405 quando o servidor não oferece stream SSE (GET) e não mantém sessão (DELETE).
- O servidor usa o handshake `initialize`. O README do `mcp-remote` cita uma revisão futura do protocolo (2026-07-28) que aposenta esse handshake. Não verifiquei como clientes que falem só essa revisão se comportariam; os clientes de hoje usam `initialize`.
- A migration `0005_mcp_tokens.sql` nunca é aplicada pelo deploy.

Fontes consultadas ao escrever este documento:

- Especificação MCP, Streamable HTTP (revisão 2025-06-18): <https://modelcontextprotocol.io/specification/2025-06-18/basic/transports>
- Especificação MCP, Authorization (2025-06-18): <https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization>
- Kiro, configuração de MCP: <https://kiro.dev/docs/mcp/configuration/>
- Claude, conectores personalizados e cabeçalhos: <https://claude.com/docs/connectors/custom/add-unlisted> e <https://claude.com/docs/connectors/building/authentication>
- `mcp-remote`: <https://github.com/geelen/mcp-remote>
- Cursor: fontes secundárias citadas na seção do Cursor (documentação oficial não acessível).
