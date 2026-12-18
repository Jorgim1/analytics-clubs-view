# Acesso por IA (servidor MCP)

O Analytics Clubs tem um servidor **MCP** (Model Context Protocol) somente leitura. O manager conecta a IA dele (ChatGPT, Gemini, Claude, Kiro, Cursor etc.) ao servidor e pede, em linguagem natural, relatórios, comparativos e dashboards sobre as partidas e os jogadores **do próprio clube**. O servidor só fornece dados estruturados; a IA do manager monta o relatório.

- Endereço: `https://<site>/api/mcp` (no site atual: `https://analytics-clubs-view.vercel.app/api/mcp`). O painel do clube mostra o endereço exato, com botão de copiar.
- Autenticação, dois caminhos que chegam ao mesmo clube:
  - **OAuth** (ChatGPT, Gemini, conector remoto do Claude): o aplicativo abre uma página de autorização do Analytics Clubs, onde o manager **cola o token do clube** e clica em **Permitir**. Não pede login no site.
  - **Bearer direto** (Kiro, Cursor, Claude Desktop com `mcp-remote`, Claude Code): cabeçalho `Authorization: Bearer <token>`, como sempre foi.
- Cada clube tem um único token. O token do painel é a "senha" dos dois caminhos.
- Transporte: Streamable HTTP, modo stateless (sem sessão), respostas em JSON.

## 1. Antes de tudo: aplicar as migrations (manual)

O deploy na Vercel **não aplica SQL no banco**. As tabelas só passam a existir depois que você colar cada migration no SQL Editor do Supabase.

- **`0005_mcp_tokens.sql`**: tabela de tokens do clube. Sem ela, o card "Acesso por IA (MCP)" mostra "Recurso ainda não habilitado neste ambiente." e o endpoint responde 503.
- **`0006_mcp_oauth.sql`**: tabelas e funções do OAuth (clientes registrados, códigos, tokens e limites de taxa). Sem ela, o acesso por **Bearer direto continua funcionando**, mas ChatGPT, Gemini e o conector do Claude não conectam: as rotas `/oauth/*` respondem 503 ou mostram "Recurso ainda não habilitado neste ambiente." e a seção "Aplicativos conectados" do card some.
- **`0007_oauth_clientes_equipe.sql`**: clientes OAuth do clube (ID e chave gerados no painel, usados pela tela do Gemini). Sem ela, o DCR (ChatGPT, Claude), o Bearer direto e a autorização continuam funcionando; só a seção "Aplicativos que pedem ID e chave do cliente" do card fica oculta. **Aplique antes do deploy do painel de clientes.** Se a 0006 for reexecutada depois, reexecute a 0007 em seguida: as duas definem `oauth_limpar_clientes_expirados`, e a versão da 0006 apagaria clientes do painel não usados há 24 horas.

Aplique na ordem (0005, 0006 e 0007). Passo a passo (vale para cada uma; troque o nome do arquivo, por exemplo `0007_oauth_clientes_equipe.sql`):

1. Abra o painel do Supabase (<https://supabase.com/dashboard>) e entre no projeto do Analytics Clubs.
2. No menu lateral, abra **SQL Editor** e clique em **New query**.
3. No seu computador, abra o arquivo `supabase/migrations/0005_mcp_tokens.sql` (ou `0006_mcp_oauth.sql`) deste repositório e copie **todo** o conteúdo (Ctrl+A, Ctrl+C).
4. Cole no editor do Supabase e clique em **Run**.
5. O resultado esperado é uma mensagem de sucesso (como "Success. No rows returned"). Se aparecer erro, copie a mensagem e não repita à força: as migrations são idempotentes (`if not exists` / `create or replace`), então rodar de novo é seguro, mas o erro precisa ser entendido.
6. Confira: em **Table Editor** deve existir a tabela `mcp_tokens` (0005) e as tabelas `oauth_clientes`, `oauth_codigos`, `oauth_tokens` e `oauth_limites` (0006). Em uma nova query, `select count(*) from public.oauth_clientes;` deve devolver um número (`0` se ninguém conectou ainda). Depois da 0007, `select column_name from information_schema.columns where table_name = 'oauth_clientes' and column_name = 'equipe_id';` deve devolver uma linha.

Notas:

- A 0005 cria a tabela `mcp_tokens` (com RLS ligado e **sem nenhuma policy**), um índice único por hash do token e a função `mcp_registrar_uso`, usada pelo limite de requisições. A 0006 segue o mesmo padrão (RLS sem policy, acesso só pela chave de serviço). A 0007 acrescenta as colunas `equipe_id` e `criado_por` à tabela `oauth_clientes` (nulas nos clientes de registro automático), um índice e duas funções (`oauth_criar_cliente_equipe`, `oauth_apagar_clientes_equipe`); as linhas existentes não mudam. As demais migrations não alteram tabelas existentes.
- Aplique **antes ou logo depois** do deploy. Sem elas, nada quebra no resto do site: só o recurso de IA (ou só o OAuth) fica indisponível.
- O `supabase/README.md` descreve também o caminho pela Supabase CLI (`supabase db push`). Para este projeto, o caminho recomendado é colar no SQL Editor.

### Variável `NEXT_PUBLIC_SITE_URL` (recomendada)

O OAuth publica o endereço do site (o "issuer") nos metadados e o cliente de IA exige que ele seja sempre o mesmo. Na Vercel, defina `NEXT_PUBLIC_SITE_URL=https://analytics-clubs-view.vercel.app` **somente no ambiente Production** e refaça o deploy. Sem a variável, o servidor usa o endereço acessado, o que também funciona, mas muda entre produção e previews. Com a variável definida, as respostas dos metadados podem ser guardadas em cache por 60 segundos.

## 2. Gerar o token

Há um token por clube. Quem pode gerar: **o dono do clube** (só do próprio clube) e **o admin** (de qualquer clube).

**Dono do clube**

1. Entre em `/club/login` e abra o painel do clube (`/club/<id>`).
2. No card **Acesso por IA (MCP)**, clique em **Gerar token**.
3. Copie o token mostrado (começa com `acm_`). **Ele aparece uma única vez.** Se perder, gere outro.

**Admin**

1. Entre em `/admin/login`, abra **Equipes** e a página da equipe (`/admin/equipes/<id>`).
2. No card **Acesso por IA (MCP)**, clique em **Gerar token** e repasse o token ao dono por um canal seguro.

O mesmo card mostra o estado (sem token ou ativo, com prefixo, data de criação e último uso), os botões **Gerar novo token (substitui o atual)** e **Revogar**, a lista de **Aplicativos conectados** por OAuth (nome e data) com o botão **Desconectar aplicativos**, a seção **Aplicativos que pedem ID e chave do cliente (Gemini, por exemplo)** (seção 3), o endereço do servidor e passos de conexão prontos para copiar.

Gerar um novo token **substitui** o anterior: o antigo para de funcionar na hora, os aplicativos conectados por OAuth também são desconectados, e o painel pede confirmação antes.

## 3. Configurar o cliente de IA

Há dois caminhos. Escolha pelo cliente:

| Cliente | Caminho | Onde vai o token do clube |
|---|---|---|
| ChatGPT (web) | OAuth | Colado na página de autorização do Analytics Clubs |
| Claude (conector remoto, web e Desktop) | OAuth | Colado na página de autorização |
| Gemini no navegador (Conectar-se a um servidor MCP) | OAuth com ID e chave gerados no painel | Colado na página de autorização |
| Gemini CLI | OAuth | Colado na página de autorização |
| Gemini Enterprise | OAuth com cliente registrado por você | Colado na página de autorização |
| Gemini API / AI Studio (Managed Agents) | Bearer | Credencial `bearer_token` |
| Kiro, Cursor, Claude Desktop (`mcp-remote`), Claude Code | Bearer | Cabeçalho `Authorization` na configuração |

Nos fluxos OAuth o token **não** vai em nenhuma configuração do aplicativo: o aplicativo abre a página de autorização do Analytics Clubs e você cola o token do painel ali. Não compartilhe o token nem o grave em repositórios.

Estado dos testes: o fluxo OAuth foi verificado por testes automatizados da lógica e por revisão de código. **Ainda não foi testado com o ChatGPT, o Gemini nem o Claude reais**, e os menus abaixo seguem a documentação de cada empresa consultada em dezembro de 2026, que muda com frequência. Se algo divergir, vale a documentação do cliente. Antes de conectar uma IA, rode o script da seção 8 para conferir o servidor.

### ChatGPT (OAuth)

Segundo a documentação da OpenAI, servidores MCP personalizados são adicionados no ChatGPT **na web**, e em workspaces Business, Enterprise e Edu a permissão "Create plugins with MCPs" controla quem pode adicionar.

1. Gere o token do clube no painel (seção 2) e deixe-o copiado.
2. No ChatGPT (chatgpt.com), abra **Plugins**, clique em **+** e escolha **Add custom MCP server** (adicionar servidor MCP personalizado).
3. Informe um nome e, em **URL**, `https://analytics-clubs-view.vercel.app/api/mcp`.
4. Em **Authentication** (autenticação), escolha **OAuth**. Em geral o ChatGPT descobre as configurações e se registra sozinho: não preencha ID nem segredo de cliente.
5. Aceite o aviso de risco e clique em **Create** (criar).
6. O ChatGPT abre a página **Autorizar acesso aos dados do clube** do Analytics Clubs. Confira o nome do aplicativo e o endereço de retorno (deve ser `chatgpt.com`), **cole o token do painel** no campo e clique em **Permitir**.
7. De volta ao ChatGPT, o conector aparece como conectado. Abra uma conversa, ative o conector e peça um relatório.

**Se o diálogo pedir ID e segredo do cliente** (em vez de registrar sozinho), crie o cliente com o comando abaixo, usando o endereço de retorno que o próprio ChatGPT mostrar na tela (o campo `redirect_uris`), e cole o `client_id` e o `client_secret` devolvidos.

> **Atenção:** um cliente registrado com o `curl` (registro automático) e **ainda não usado é apagado em 24 horas**. Execute o `curl` e preencha o diálogo no mesmo dia, e faça a primeira autorização logo em seguida. Se expirar, repita o `curl`. Os clientes gerados no painel (seção do Gemini abaixo) não expiram.

```bash
curl -s -X POST "https://analytics-clubs-view.vercel.app/oauth/register" \
  -H "Content-Type: application/json" \
  -d '{
        "client_name": "ChatGPT",
        "redirect_uris": ["COLE_AQUI_O_ENDERECO_DE_RETORNO_MOSTRADO_PELO_CHATGPT"],
        "token_endpoint_auth_method": "client_secret_post"
      }'
```

A resposta traz `client_id` e `client_secret` (o segredo só aparece nesta resposta; o servidor guarda apenas o hash). Se o diálogo permitir escolher o método de autenticação, use `client_secret_post` ou troque o valor acima por `client_secret_basic`.

### Claude (conector remoto, OAuth)

Segundo a documentação da Anthropic, o Claude conecta ao servidor a partir da nuvem da Anthropic (nosso endereço é público, então funciona), registra-se sozinho e usa o endereço de retorno `https://claude.ai/api/mcp/auth_callback`.

1. Abra o diretório de conectores (<https://claude.ai/customize/connectors>), clique em **Add** e depois em **Add custom connector**.
2. Informe a URL `https://analytics-clubs-view.vercel.app/api/mcp`. A URL deve ser exatamente esta, com o caminho `/api/mcp`.
3. Deixe as configurações avançadas de OAuth em branco e clique em **Add**.
4. Clique em **Connect**. O Claude abre a página de autorização do Analytics Clubs: **cole o token do painel** e clique em **Permitir**.
5. Ative o conector em uma conversa e peça o relatório.

Em planos Team e Enterprise, o conector é adicionado por um Owner e a autorização é feita por quem usa; cada pessoa precisa do token do clube. Se preferir o cabeçalho fixo em vez de OAuth, use a "Opção A" da seção "Claude Desktop" mais abaixo.

### Gemini

Em geral o **ChatGPT e o Claude não precisam de ID e chave**: eles se registram sozinhos (registro dinâmico). O Gemini no navegador é a exceção, e por isso o painel gera o ID e a chave para você.

**Gemini no navegador (Conectar-se a um servidor MCP), com ID e chave do painel.** A tela de <https://gemini.google.com/customize/connectors> não se registra sozinha: pede o **ID do cliente** e a **chave secreta do cliente** e mostra um botão **Copiar URI de redirecionamento**.

1. Gere o token do clube no painel (seção 2) e deixe-o copiado.
2. No Gemini, abra **Conectar-se a um servidor MCP** e cole a URL do servidor: `https://analytics-clubs-view.vercel.app/api/mcp`.
3. Abra **Avançado** (configurações avançadas). O Gemini mostra o **URI de redirecionamento** e o botão **Copiar URI de redirecionamento**. Clique nele. O endereço tem o formato `https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-...` e **é específico de cada conexão**: se você criar outra conexão no Gemini, o endereço muda.
4. No painel do clube (ou do admin), no card **Acesso por IA (MCP)**, na seção **Aplicativos que pedem ID e chave do cliente (Gemini, por exemplo)**, cole o endereço em **Endereço de retorno (redirect URI)**, informe um nome (opcional, padrão "Aplicativo") e clique em **Gerar ID e chave**.
5. O painel mostra o **ID do cliente** (`acmcli_...`) e a **chave secreta** (`acms_...`) **uma única vez**. Copie os dois.
6. Cole o ID e a chave nos campos do Gemini e clique em **Avançar**.
7. O Gemini abre a página de autorização do Analytics Clubs. **Cole o token do clube** e clique em **Permitir**.
8. De volta ao Gemini, o conector aparece conectado.

Regras do painel: no máximo **5 aplicativos por clube**; só endereços `https`; **um endereço de retorno por cliente** (para outro endereço, gere outro cliente); cada manager vê e remove só os clientes do próprio clube e o admin os de qualquer clube. O botão **Remover** (com confirmação) apaga o cliente e derruba as conexões feitas com ele. Gerar novo token ou revogar o token do clube **não** apaga os clientes, mas as conexões antigas continuam derrubadas. Se o clube for transferido, excluído ou trocar de dono, os clientes do clube são apagados.

Observação: na página de autorização, o Gemini aparece com o aviso "Este endereço não está na lista de aplicativos conhecidos". É esperado quando você mesmo gerou o ID e a chave no painel: confira que o endereço é `oauth-redirect.googleusercontent.com`.

**Gemini CLI (OAuth).**** O Gemini CLI descobre o OAuth sozinho ao receber o `401` do servidor e se registra pelo registro dinâmico. Em `~/.gemini/settings.json` (ou `.gemini/settings.json` do projeto), adicione o servidor com o campo `httpUrl` (o campo `url` é para servidores SSE):

```json
{
  "mcpServers": {
    "analytics-clubs": {
      "httpUrl": "https://analytics-clubs-view.vercel.app/api/mcp"
    }
  }
}
```

Depois, no Gemini CLI, rode `/mcp auth analytics-clubs`. O navegador abre a página de autorização do Analytics Clubs: cole o token do painel e clique em **Permitir**. O Gemini CLI guarda os tokens OAuth em `~/.gemini/mcp-oauth-tokens.json` e os renova sozinho. Referência: [documentação do Gemini CLI](https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md).

**Gemini Enterprise (OAuth com cliente registrado por você).** Na documentação do Google, o servidor MCP personalizado do Gemini Enterprise não descobre o OAuth: o administrador digita as URLs e informa um ID e um segredo de cliente. Por isso você registra o cliente antes.

> **Atenção:** um cliente registrado com o `curl` e **ainda não usado é apagado em 24 horas** (os gerados no painel não expiram). Faça o `curl` e a configuração no console do Gemini Enterprise e a primeira autorização **no mesmo dia**. Se expirar, repita o `curl`.

1. Registre o cliente (o endereço de retorno é o do Gemini Enterprise):

   ```bash
   curl -s -X POST "https://analytics-clubs-view.vercel.app/oauth/register" \
     -H "Content-Type: application/json" \
     -d '{
           "client_name": "Gemini Enterprise",
           "redirect_uris": ["https://vertexaisearch.cloud.google.com/oauth-redirect"],
           "token_endpoint_auth_method": "client_secret_basic"
         }'
   ```

   No PowerShell, use `Invoke-RestMethod -Method Post -Uri https://analytics-clubs-view.vercel.app/oauth/register -ContentType application/json -Body '<o mesmo JSON>'`. A resposta traz `client_id` e `client_secret`; anote os dois (o segredo só aparece nesta resposta).
2. No console do Gemini Enterprise, adicione o servidor MCP personalizado e preencha: **MCP URL** `https://analytics-clubs-view.vercel.app/api/mcp`; **Authorization URL** `https://analytics-clubs-view.vercel.app/oauth/authorize`; **Token URL** `https://analytics-clubs-view.vercel.app/oauth/token`; **Client ID** e **Client secret** da resposta; **Scopes** `mcp:read`.
3. Marque **Enable PKCE Support**. Este servidor exige PKCE (S256).
4. Conclua o cadastro e, quando o Gemini pedir a autorização, a página do Analytics Clubs abre: cole o token do painel e clique em **Permitir**.

Não testado: se o Gemini Enterprise tolera o parâmetro `iss` que o servidor devolve no redirecionamento (a RFC 9207 manda ignorar parâmetros desconhecidos, mas o fluxo do Google não documenta isso).

**Gemini API e Google AI Studio (Managed Agents).** A documentação do AI Studio permite que uma ferramenta `mcp_server` remota use uma credencial `bearer_token` estática. Neste caso use o token do clube (`acm_...`) como credencial, sem OAuth. Não testado por nós.

**App Gemini (gemini.google.com).** O passo a passo da tela "Conectar-se a um servidor MCP" está no começo desta seção. Foi escrito a partir da tela descrita pelo usuário e **ainda não foi testado de ponta a ponta com o Gemini real**; os nomes dos menus podem variar.

### Claude Desktop (Bearer: cabeçalho fixo)

Substitua `acm_COLE_O_TOKEN_AQUI` pelo token e use o endereço do seu site nos trechos desta seção e das seguintes.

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

**Clientes que só falam OAuth** (como o ChatGPT) usam o caminho OAuth descrito no começo desta seção, não o cabeçalho fixo.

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
- **Sem validade, com revogação.** O token do clube não expira. Dono ou admin podem **Revogar** a qualquer momento no card.
- **Clientes do painel.** O ID (`acmcli_...`) e a chave (`acms_...`, 256 bits) gerados no painel têm a chave guardada só como hash SHA-256, mostrada uma única vez e nunca registrada em log. Cada cliente fica ligado a um clube, aceita um único endereço `https` de retorno e só autoriza com o token do mesmo clube. Os clientes do clube são apagados quando o clube é transferido, excluído ou troca de dono. Não expiram nem entram no teto de clientes do registro automático.
- **Revogação automática.** O token é revogado quando o clube é transferido para outro dono (aceite da transferência), quando o admin troca o dono ou cadastra um dono para a equipe, e quando a equipe é excluída. Reativar uma equipe excluída **não** restaura o token: o dono gera outro. Além disso, a cada requisição o servidor confere que a equipe não foi excluída e que o dono atual é o mesmo da emissão do token.
- **OAuth.** Os aplicativos conectados por OAuth recebem um *access token* (`acmo_...`, vale 1 hora) e um *refresh token* (`acmr_...`, vale 60 dias e é trocado a cada renovação). O código de autorização (`acmk_...`) vale 5 minutos e só pode ser usado uma vez. O PKCE (S256) é obrigatório e o endereço de retorno precisa ser exatamente o registrado (em endereços locais, `localhost` e `127.0.0.1`, a porta é ignorada). Tudo é guardado só como hash SHA-256. Reapresentar um refresh token antigo ou um código já usado derruba a conexão inteira.
- **Vínculo com o token do clube.** Cada conexão OAuth fica presa ao token do clube usado na autorização. Se o token for regenerado ou revogado, o clube for transferido, excluído ou mudar de dono, todas as conexões OAuth do clube deixam de funcionar na próxima requisição. O servidor confere isso a cada chamada, além de apagar as conexões na hora da revogação.
- **Página de autorização.** O token do clube colado ali só trafega por `POST` (nunca na URL), nunca é gravado em log e a página não pode ser exibida dentro de outro site (`X-Frame-Options: DENY`). A mensagem para token inválido é sempre a mesma (não diz se o token existiu). Há limite de 20 tentativas por IP a cada 10 minutos.
- **Respostas genéricas.** Token ausente, malformado, inexistente, revogado ou substituído (do clube ou OAuth) recebe sempre o mesmo `401`, com `WWW-Authenticate: Bearer resource_metadata="..."` apontando para os metadados OAuth. Requisições com `Origin` de outro site recebem `403` (proteção exigida pela especificação contra DNS rebinding). `GET` sem `Authorization` responde `401` (para o cliente descobrir o OAuth); `GET` com `Authorization` e `DELETE` respondem `405`. Nenhuma resposta é guardada em cache (`Cache-Control: no-store`).
- **Limite de requisições** por clube (60 por minuto, compartilhado entre o Bearer direto e o OAuth), contado no banco.

Cuidados do manager:

- Quem tem o token lê os dados do clube. Trate-o como uma senha e revogue se vazar.
- Os dados consultados são enviados ao provedor da IA que você conectou. Use um provedor em que você confie.
- Nomes de jogadores e clubes são texto digitado por jogadores. O servidor avisa a IA para tratá-los como dados, nunca como instruções.

## 7. Como revogar o acesso

Dono do clube ou admin, no card **Acesso por IA (MCP)** do painel (`/club/<id>` ou `/admin/equipes/<id>`):

| Objetivo | O que fazer | Efeito |
|---|---|---|
| Tirar só os aplicativos OAuth (ChatGPT, Gemini, Claude conector) | **Desconectar aplicativos** | As conexões OAuth deixam de funcionar na hora. O token do clube **continua valendo** (Kiro, Cursor etc. seguem funcionando). Para voltar, o aplicativo precisa ser conectado de novo (nova autorização). |
| Remover um ID e chave gerados no painel | **Remover** na lista de aplicativos que pedem ID e chave | O cliente é apagado e as conexões feitas com ele deixam de funcionar. Para voltar, gere outro ID e chave. |
| Cortar tudo e invalidar o token | **Revogar** | O token do clube e todas as conexões OAuth deixam de funcionar. |
| Trocar a credencial | **Gerar novo token** | O token antigo e todas as conexões OAuth deixam de funcionar. Gere o novo token, atualize Kiro/Cursor e autorize de novo os aplicativos OAuth. |

Transferir o clube, trocar o dono ou excluir a equipe também derruba todas as conexões OAuth e apaga os clientes (ID e chave) do clube automaticamente. Depois de uma revogação, o aplicativo recebe `invalid_grant` ao tentar renovar e precisa ser reconectado (veja "Solução de problemas do OAuth" abaixo).

## 8. Como testar

### Script de teste do OAuth

`scripts/testar-oauth-mcp.mjs` percorre o fluxo OAuth completo **sem navegador**: lê os metadados `.well-known`, registra um cliente, gera o PKCE, abre a página de autorização e confere os cabeçalhos de segurança, envia o consentimento com o token do clube, troca o código, chama `initialize`, `tools/list` e `descrever_dados` com o access token, renova o refresh e confere que o refresh antigo foi invalidado, reutiliza um código e confere a recusa. Usa só o `fetch` nativo (Node 18+) e **nunca imprime** tokens, códigos, verifiers nem segredos.

```powershell
$env:MCP_TOKEN = "acm_COLE_O_TOKEN_AQUI"
node scripts/testar-oauth-mcp.mjs --url https://analytics-clubs-view.vercel.app
```

Opções:

- `--url` (ou `MCP_SITE_URL`): endereço do site (aceita também `.../api/mcp`). `http` só é aceito para `localhost`.
- `--token` (ou `MCP_TOKEN`): token do clube. Prefira a variável de ambiente.
- `--testar-revogacao`: cria uma conexão, pede que você clique em **Desconectar aplicativos** (ou gere/revogue o token) no painel, espera o Enter e confere que o access token deu `401` e o refresh deu `invalid_grant`.
- `--cliente-confidencial`: repete o fluxo com um cliente registrado com segredo (`client_secret_basic`), o caminho do Gemini Enterprise.

Códigos de saída: `0` tudo certo, `1` alguma verificação falhou, `2` uso incorreto. Cada execução cria clientes e conexões de teste no clube e consome até 6 das 20 tentativas de consentimento por IP a cada 10 minutos: depois de testar, clique em **Desconectar aplicativos** no painel e aguarde alguns minutos antes de repetir. O script só funciona depois que a migration 0006 estiver aplicada e o deploy publicado.

Há também testes unitários da lógica pura do OAuth (PKCE, endereços de retorno, expiração, rotação, CSRF etc.), que não usam rede, banco nem segredos: `npm run test:oauth`.

### Script de teste do Bearer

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
| `503` | Banco indisponível ou migration 0005/0006 ainda não aplicada (seção 1). |
| `405` em `GET` com `Authorization` | Esperado: o servidor só aceita `POST`. (`GET` sem `Authorization` dá `401` de propósito, para o cliente descobrir o OAuth.) |
| Card mostra "Recurso ainda não habilitado neste ambiente." | Migration 0005 não aplicada. |
| Ferramenta responde que a resposta ficou grande ou demorou | Reduza o período (`de`/`ate`) ou use `ultimos_n`. |

### Solução de problemas do OAuth

| Sintoma | Causa provável e o que fazer |
|---|---|
| ChatGPT mostra "Não foi possível descobrir as configurações do OAuth" | O ChatGPT não leu os metadados. Abra no navegador `https://analytics-clubs-view.vercel.app/.well-known/oauth-protected-resource` e `.../.well-known/oauth-authorization-server`: os dois devem mostrar um JSON. Se der 404 ou 503, o deploy não foi publicado ou a migration 0006 não foi aplicada (seção 1). Confira também que a URL digitada é exatamente `https://analytics-clubs-view.vercel.app/api/mcp` (com `https` e o caminho `/api/mcp`). Se os dois endereços mostrarem JSON e o erro continuar, rode `scripts/testar-oauth-mcp.mjs` e avise quem mantém o projeto: há um plano B para o roteamento de `/.well-known` na Vercel. |
| Página de autorização mostra "Endereço de retorno não registrado para este aplicativo" (`redirect_uri` recusado) | O aplicativo pediu um endereço de retorno diferente do registrado. Se o cliente foi registrado por você com `curl`, registre de novo com o endereço **exato** que o aplicativo mostra (letra por letra, sem barra a mais). Nos clientes que se registram sozinhos, inicie a conexão de novo. O endereço precisa ser `https`, ou `http://localhost`/`http://127.0.0.1` para aplicativos que rodam no seu computador. |
| Página mostra "Aplicativo não reconhecido" | O `client_id` não existe mais. Clientes do registro automático e do `curl` que nunca foram usados são apagados em 24 horas, e os usados somem após 180 dias sem uso. Clientes gerados no painel não expiram: nesse caso o cliente foi removido (ou o clube mudou de dono) e é preciso gerar outro ID e chave. Inicie a conexão de novo ou repita o `curl` de registro. |
| "Token inválido ou revogado. Confira e tente novamente." na página de autorização | O token colado não existe, foi revogado, foi substituído por outro, ou o clube foi transferido ou excluído. Gere um token novo no painel e cole o novo. A mensagem é a mesma para todos os casos de propósito. Confira também se não copiou espaços ou aspas junto. |
| "Muitas tentativas. Aguarde alguns minutos." | Limite de 20 tentativas de autorização por IP a cada 10 minutos. Aguarde e tente de novo. |
| "A página expirou. Tente novamente." | O formulário vale por 15 minutos. Recarregue a página ou reinicie a conexão no aplicativo. |
| "Recurso ainda não habilitado neste ambiente." na página de autorização | A migration 0006 não foi aplicada (seção 1). |
| O aplicativo conectou, mas deixou de funcionar (`invalid_grant`) | A conexão foi desconectada ou o token do clube foi revogado, regenerado, ou o clube mudou de dono. Remova e adicione o aplicativo de novo (nova autorização com o token atual). Se o aplicativo perder a resposta da renovação, a conexão também é derrubada por segurança. |
| `invalid_client` (Gemini Enterprise ou ChatGPT com ID e segredo) | O cliente registrado com `curl` foi apagado (nunca usado em 24 horas, ou 180 dias sem uso) ou o segredo está errado. Repita o `curl` de registro e atualize ID e segredo no cliente. Para clientes gerados no painel, que não expiram, os motivos prováveis são cliente removido, chave errada ou clube que mudou de dono: gere outro ID e chave. |
| Gemini: "O URL de redirecionamento do Google foi rejeitado pelo servidor" | O endereço de retorno que o Gemini usa é diferente do cadastrado no painel. Ele é específico de cada conexão: copie de novo o **URI de redirecionamento** na tela do Gemini, gere um novo ID e chave com esse endereço (remova o antigo) e cole os novos valores no Gemini. Confira que não sobrou espaço nem barra a mais. |
| Gemini: chave secreta perdida | A chave aparece só uma vez. Remova o aplicativo na lista do painel e gere outro ID e chave. |
| Gemini: "The parameter 'state' must be set in the query string" | Em geral é o site rodando uma versão antiga: o `state` do Google é longo e as versões anteriores ao commit `9c666e0` o recusavam. Confirme que o deploy atual inclui essa correção e tente de novo a partir do início (o Gemini gera um `state` novo a cada tentativa). |
| Página de autorização recusa o token do clube (Gemini) | O ID e a chave foram gerados para **outro clube**: use o token do mesmo clube em que gerou o ID e a chave. |
| Página de autorização mostra o aviso de endereço desconhecido (Gemini) | Esperado: o endereço `oauth-redirect.googleusercontent.com` não está na lista de aplicativos conhecidos. Confira que o endereço é o do Google e que você mesmo gerou o ID e a chave. |
| Painel não mostra a seção "Aplicativos que pedem ID e chave do cliente" | A migration 0007 ainda não foi aplicada (seção 1). |
| "Este clube já tem 5 aplicativos cadastrados" | Limite por clube. Remova um aplicativo que não usa mais. |
| `429` no registro (`/oauth/register`) | Limite de registros por hora (por IP e global). Aguarde o tempo de `Retry-After`. |
| Gemini Enterprise recusa o fluxo | Confirme que **Enable PKCE Support** está marcado e que o endereço de retorno registrado é exatamente `https://vertexaisearch.cloud.google.com/oauth-redirect`. |

## 9. Notas técnicas e limites do que foi verificado

- Implementação: SDK oficial `@modelcontextprotocol/sdk` 1.32.3 (versão fixa) e `zod` 4.6.7, em `src/app/api/mcp/route.ts` e `src/lib/mcp/`. Um servidor e um transporte novos por requisição, sem sessão e sem SSE. O OAuth fica em `src/lib/oauth/` e `src/app/oauth/`, sem biblioteca OAuth externa.
- `GET` com `Authorization` e `DELETE` retornam 405: a especificação permite 405 quando o servidor não oferece stream SSE (GET) e não mantém sessão (DELETE).
- O servidor usa o handshake `initialize`. O README do `mcp-remote` cita uma revisão futura do protocolo (2026-07-28) que aposenta esse handshake. Não verifiquei como clientes que falem só essa revisão se comportariam; os clientes de hoje usam `initialize`.
- As migrations `0005_mcp_tokens.sql`, `0006_mcp_oauth.sql` e `0007_oauth_clientes_equipe.sql` nunca são aplicadas pelo deploy.
- Registro de clientes: o registro dinâmico (RFC 7591) e os clientes gerados no painel (ID e chave ligados a um clube). O servidor **não** implementa Client ID Metadata Documents nem `/.well-known/openid-configuration`; se um cliente passar a exigir um deles, será preciso revisar.
- Não verificado até aplicar a migration 0007 e testar de verdade: a execução da 0007 no banco, a criação e a remoção de clientes pelo painel, o fluxo ponta a ponta com a tela do Gemini, o roteamento de `/.well-known/*` na Vercel, qual modo de registro o diálogo do ChatGPT usa, o comportamento do Gemini Enterprise com o parâmetro `iss` e o envio do formulário de autorização em navegador real.

Fontes consultadas ao escrever este documento:

- Especificação MCP, Streamable HTTP (revisão 2025-06-18): <https://modelcontextprotocol.io/specification/2025-06-18/basic/transports>
- Especificação MCP, Authorization (2025-06-18): <https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization>
- Kiro, configuração de MCP: <https://kiro.dev/docs/mcp/configuration/>
- Claude, conectores personalizados e cabeçalhos: <https://claude.com/docs/connectors/custom/add-unlisted> e <https://claude.com/docs/connectors/building/authentication>
- OAuth (consultados em dezembro de 2026): RFC 9728 (metadados do recurso), RFC 8414 (metadados do servidor), RFC 7591 (registro dinâmico), RFC 7636 (PKCE), RFC 8707 (parâmetro `resource`) e RFC 9207 (parâmetro `iss`), em <https://www.rfc-editor.org/>.
- ChatGPT: <https://developers.openai.com/api/docs/guides/custom-mcp-server> e <https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt>
- Gemini CLI: <https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md>; Gemini Enterprise: <https://docs.cloud.google.com/gemini/enterprise/docs/connectors/custom-mcp-server/set-up-custom-mcp-server>; AI Studio (credenciais de agentes): <https://aistudio.google.com/docs/agent-credentials.md>
- `mcp-remote`: <https://github.com/geelen/mcp-remote>
- Cursor: fontes secundárias citadas na seção do Cursor (documentação oficial não acessível).
