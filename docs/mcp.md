# Acesso por IA (servidor MCP)

O Analytics Clubs tem um servidor **MCP** (Model Context Protocol) somente leitura. O manager conecta a IA dele (ChatGPT, Gemini, Claude, Kiro, Cursor etc.) ao servidor e pede, em linguagem natural, relatórios, comparativos e dashboards sobre as partidas e os jogadores **do próprio clube**. O servidor só fornece dados estruturados; a IA do manager monta o relatório.

- Endereço: `https://<site>/api/mcp` (no site atual: `https://analytics-clubs-view.vercel.app/api/mcp`). O painel do clube mostra o endereço exato, com botão de copiar.
- Autenticação, três caminhos que chegam ao mesmo clube. O card **Acesso por IA (MCP)** do painel os organiza em 3 passos: **1. Endereço do servidor**, **2. Token** e **3. Conexão OAuth**.
  - **Conexão OAuth com ID e chave, sem token** (Gemini, ChatGPT e qualquer aplicativo que aceite "cliente OAuth definido pelo usuário"): o manager gera o ID e a chave no passo 3 do painel e cola no aplicativo. Na página de autorização do Analytics Clubs ele só confere o clube e clica em **Permitir**: **não cola token**. Exige a migration 0008.
  - **Bearer direto** (Kiro, Cursor, Claude Desktop com `mcp-remote`, Claude Code): cabeçalho `Authorization: Bearer <token>`, com o token do passo 2.
  - **OAuth com registro automático** (conector remoto do Claude, ChatGPT sem ID e chave, Gemini CLI): o aplicativo se registra sozinho e abre a página de autorização, onde o manager **cola o token do passo 2** e clica em **Permitir**.
- Cada clube tem um único token (passo 2), usado nas conexões que não são OAuth e nos aplicativos que se registram sozinhos. As conexões do passo 3 não dependem dele.
- Transporte: Streamable HTTP, modo stateless (sem sessão), respostas em JSON.

## 1. Antes de tudo: aplicar as migrations (manual)

O deploy na Vercel **não aplica SQL no banco**. As tabelas só passam a existir depois que você colar cada migration no SQL Editor do Supabase.

- **`0005_mcp_tokens.sql`**: tabela de tokens do clube. Sem ela, o card "Acesso por IA (MCP)" mostra "Recurso ainda não habilitado neste ambiente." e o endpoint responde 503.
- **`0006_mcp_oauth.sql`**: tabelas e funções do OAuth (clientes registrados, códigos, tokens e limites de taxa). Sem ela, o acesso por **Bearer direto continua funcionando**, mas ChatGPT, Gemini e o conector do Claude não conectam: as rotas `/oauth/*` respondem 503 ou mostram "Recurso ainda não habilitado neste ambiente." e a contagem de aplicativos registrados automaticamente some do passo 2 do card.
- **`0007_oauth_clientes_equipe.sql`**: clientes OAuth do clube (ID e chave gerados no painel, usados pela tela do Gemini). Sem ela, o DCR (ChatGPT, Claude), o Bearer direto e a autorização continuam funcionando; só o passo 3 (**Conexão OAuth**) do card fica oculto. Se a 0006 for reexecutada depois, reexecute a 0007 em seguida: as duas definem `oauth_limpar_clientes_expirados`, e a versão da 0006 apagaria clientes do painel não usados há 24 horas.
- **`0008_oauth_conexao_sem_token.sql`**: conexões OAuth do painel sem token. Torna `token_hash` opcional em `oauth_codigos` e `oauth_tokens`, grava o dono da emissão no cliente (`oauth_clientes.dono_id_emissao`) e redefine as funções de troca do código, de renovação e de revogação. **Aplique no SQL Editor antes de publicar o deploy que usa o passo 3 sem token.** Sem a 0008, tudo continua funcionando como antes: o card mostra no passo 3 o aviso de que o token do clube deve ser colado na página de autorização, e nenhum grant sem token é emitido. Os grants atuais continuam válidos.

**Aviso de ordem.** A 0006 define `oauth_consumir_codigo`, `oauth_rotar_refresh` e `oauth_revogar_equipe`; a 0007 define `oauth_criar_cliente_equipe`; a 0008 redefine essas quatro funções. Aplique sempre na ordem 0005, 0006, 0007, 0008. **Se reexecutar a 0006, reexecute a 0007 e a 0008 em seguida; se reexecutar a 0007, reexecute a 0008.** Esquecer isso não abre acesso (falha fechada): as versões antigas fazem as conexões sem token pararem de trocar e renovar, e os clientes criados nesse intervalo ficam sem dono da emissão e nunca validam; gere-os de novo depois de reaplicar a 0008.

Passo a passo (vale para cada migration; troque o nome do arquivo, por exemplo `0008_oauth_conexao_sem_token.sql`):

1. Abra o painel do Supabase (<https://supabase.com/dashboard>) e entre no projeto do Analytics Clubs.
2. No menu lateral, abra **SQL Editor** e clique em **New query**.
3. No seu computador, abra o arquivo da migration em `supabase/migrations/` deste repositório e copie **todo** o conteúdo (Ctrl+A, Ctrl+C).
4. Cole no editor do Supabase e clique em **Run**.
5. O resultado esperado é uma mensagem de sucesso (como "Success. No rows returned"). Se aparecer erro, copie a mensagem e não repita à força: as migrations são idempotentes (`if not exists` / `create or replace`), então rodar de novo é seguro, mas o erro precisa ser entendido.
6. Confira: em **Table Editor** deve existir a tabela `mcp_tokens` (0005) e as tabelas `oauth_clientes`, `oauth_codigos`, `oauth_tokens` e `oauth_limites` (0006). Em uma nova query, `select count(*) from public.oauth_clientes;` deve devolver um número (`0` se ninguém conectou ainda). Depois da 0007, `select column_name from information_schema.columns where table_name = 'oauth_clientes' and column_name = 'equipe_id';` deve devolver uma linha. Depois da 0008, a mesma consulta com `column_name = 'dono_id_emissao'` também deve devolver uma linha.

Notas:

- A 0005 cria a tabela `mcp_tokens` (com RLS ligado e **sem nenhuma policy**), um índice único por hash do token e a função `mcp_registrar_uso`, usada pelo limite de requisições. A 0006 segue o mesmo padrão (RLS sem policy, acesso só pela chave de serviço). A 0007 acrescenta as colunas `equipe_id` e `criado_por` à tabela `oauth_clientes` (nulas nos clientes de registro automático), um índice e duas funções (`oauth_criar_cliente_equipe`, `oauth_apagar_clientes_equipe`); as linhas existentes não mudam. A 0008 acrescenta a coluna `dono_id_emissao` a `oauth_clientes` (preenchida uma vez nos clientes existentes), torna `token_hash` opcional e cria `oauth_grant_valido`; os grants existentes continuam válidos.
- Aplique a 0008 **antes** do deploy que a usa. As demais podem ser aplicadas antes ou logo depois. Sem elas, nada quebra no resto do site: só o recurso de IA (ou só o OAuth) fica indisponível.
- O `supabase/README.md` descreve também o caminho pela Supabase CLI (`supabase db push`). Para este projeto, o caminho recomendado é colar no SQL Editor.

### Variável `NEXT_PUBLIC_SITE_URL` (recomendada)

O OAuth publica o endereço do site (o "issuer") nos metadados e o cliente de IA exige que ele seja sempre o mesmo. Na Vercel, defina `NEXT_PUBLIC_SITE_URL=https://analytics-clubs-view.vercel.app` **somente no ambiente Production** e refaça o deploy. Sem a variável, o servidor usa o endereço acessado, o que também funciona, mas muda entre produção e previews. Com a variável definida, as respostas dos metadados podem ser guardadas em cache por 60 segundos.

## 2. Passos do card (endereço, token e conexão OAuth)

O card **Acesso por IA (MCP)** tem 3 passos. Quem pode usar: **o dono do clube** (só do próprio clube, em `/club/<id>`) e **o admin** (de qualquer clube, em `/admin/equipes/<id>`). O componente é o mesmo nos dois painéis.

**Passo 1, Endereço do servidor.** Mostra a URL do MCP (`<site>/api/mcp`) com botão **Copiar**.

**Passo 2, Token.** Há um único token por clube, para conexões que **não** são OAuth (Kiro, Cursor, Claude Desktop) e para aplicativos OAuth que se registram sozinhos e não pedem ID e chave.

1. Clique em **Gerar token** (ou em **Gerar novo token (substitui o atual)**, que pede confirmação).
2. Copie o token mostrado (começa com `acm_`). **Ele aparece uma única vez**, e o servidor guarda só o hash: não há como mostrá-lo de novo. Se perder, gere outro e troque em todas as conexões sem OAuth.
3. **Revogar** (com confirmação) apaga o token.

Gerar um novo token ou revogar **derruba** as conexões por token direto e os aplicativos OAuth registrados automaticamente (ChatGPT e Claude sem ID e chave). As conexões OAuth do passo 3 **não são afetadas**. Com aplicativos registrados automaticamente, o card mostra a contagem e o botão **Desconectar aplicativos**, que derruba só esses aplicativos e mantém o token.

**Passo 3, Conexão OAuth.** Para aplicativos que pedem **ID e chave do cliente** (Gemini no navegador, ChatGPT com cliente OAuth definido pelo usuário):

1. Preencha **Nome da conexão** (opcional) e **Endereço de retorno (redirect URI)**, que o próprio aplicativo mostra, e clique em **Gerar**.
2. O card mostra o **ID do cliente** (`acmcli_...`) e a **Chave do cliente** (`acms_...`), cada um com **Copiar**. A chave aparece **uma única vez**. Se perder, remova a conexão e gere outra.
3. Abaixo ficam as conexões do clube: nome, ID abreviado, data de criação e **último uso**. **Remover** (com confirmação) apaga a conexão e derruba o acesso na hora.

O **último uso** vem de `oauth_clientes.ultimo_uso_em`, que o servidor atualiza na troca do código e em cada renovação (no máximo uma vez por dia). Como o access token vale 1 hora, a data acompanha o uso real com precisão de um dia: o card mostra só a data, ou "nunca".

Regras: no máximo **5 conexões por clube**; só endereços `https`; **um endereço de retorno por conexão** (para outro endereço, gere outra conexão). O dono vê e remove só as conexões do próprio clube; o admin, as de qualquer clube.

## 3. Configurar o cliente de IA

Escolha pelo cliente:

| Cliente | Caminho | O que colar onde |
|---|---|---|
| Gemini no navegador (Conectar-se a um servidor MCP) | OAuth com ID e chave do passo 3 | ID e chave no Gemini. **Sem token.** |
| ChatGPT (web), quando oferece cliente OAuth definido pelo usuário | OAuth com ID e chave do passo 3 | ID e chave no ChatGPT. **Sem token.** |
| ChatGPT (web), registro automático | OAuth | Token do passo 2 colado na página de autorização |
| Claude (conector remoto, web e Desktop) | OAuth, registro automático | Token do passo 2 colado na página de autorização |
| Gemini CLI | OAuth, registro automático | Token do passo 2 colado na página de autorização |
| Gemini Enterprise | OAuth com cliente registrado por você (`curl`) | Token do passo 2 colado na página de autorização |
| Gemini API / AI Studio (Managed Agents) | Bearer | Credencial `bearer_token` |
| Kiro, Cursor, Claude Desktop (`mcp-remote`), Claude Code | Bearer | Cabeçalho `Authorization` na configuração |

Regra geral: se o aplicativo pede **ID e chave do cliente**, gere uma conexão no passo 3 e não use token. Se **não** pede, ele se registra sozinho e a página de autorização pede o token do passo 2. O token nunca vai em configuração de aplicativo OAuth. Não compartilhe o token nem a chave e não os grave em repositórios.

Na página de autorização de uma conexão do passo 3, o Analytics Clubs mostra o nome do clube e o nome da conexão, o que será permitido (somente leitura) e os botões **Permitir** e **Cancelar**. Quem abre esse link sem a chave do cliente não obtém acesso: a chave é exigida na troca do código.

Estado dos testes: o fluxo OAuth foi verificado por testes automatizados da lógica e por revisão de código; o fluxo do Gemini com ID e chave foi testado de ponta a ponta com o token. **O fluxo sem token ainda precisa ser testado com o Gemini e o ChatGPT reais depois que a 0008 for aplicada e o deploy publicado.** Os menus abaixo seguem a documentação de cada empresa e mudam com frequência: se algo divergir, vale a documentação do cliente. Antes de conectar uma IA, rode o script da seção 8 para conferir o servidor.

### Gemini no navegador (cliente OAuth do painel, sem token)

A tela de <https://gemini.google.com/customize/connectors> não se registra sozinha: pede o **ID do cliente** e a **chave secreta do cliente** e mostra um botão **Copiar URI de redirecionamento**.

1. No painel, copie o endereço do servidor (passo 1).
2. No Gemini, abra **Conectar-se a um servidor MCP** e cole a URL: `https://analytics-clubs-view.vercel.app/api/mcp`.
3. Abra **Avançado** e clique em **Copiar URI de redirecionamento**. O endereço tem o formato `https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-...` e **é específico de cada conexão**: se criar outra conexão no Gemini, o endereço muda e é preciso gerar outro ID e chave.
4. No painel, passo 3, cole o endereço em **Endereço de retorno (redirect URI)**, informe o nome (opcional) e clique em **Gerar**.
5. Copie o **ID do cliente** e a **Chave do cliente**, cole nos campos do Gemini e clique em **Avançar**.
6. O Gemini abre a página de autorização do Analytics Clubs. Confira o clube e clique em **Permitir**. Não há campo de token.
7. De volta ao Gemini, o conector aparece conectado.

### ChatGPT

Segundo a documentação da OpenAI, servidores MCP personalizados são adicionados no ChatGPT **na web**, e em workspaces Business, Enterprise e Edu a permissão "Create plugins with MCPs" controla quem pode adicionar.

**Com ID e chave (cliente OAuth definido pelo usuário), sem token.**

1. No ChatGPT (chatgpt.com), abra **Plugins**, clique em **+** e escolha **Add custom MCP server**. Informe um nome e, em **URL**, `https://analytics-clubs-view.vercel.app/api/mcp`.
2. Em **Authentication**, escolha **OAuth** e, nas opções avançadas, o cliente OAuth **definido pelo usuário**.
3. No passo 3 do painel, cole o endereço de retorno que o ChatGPT mostrar, clique em **Gerar** e cole o ID e a chave no ChatGPT.
4. Na página de autorização do Analytics Clubs, confira o clube e clique em **Permitir**.

**Com registro automático (usa o token).** Se o ChatGPT descobrir as configurações e se registrar sozinho, não preencha ID nem chave. Na página de autorização, **cole o token do passo 2** e clique em **Permitir**.

### Claude (conector remoto, registro automático)

Segundo a documentação da Anthropic, o Claude conecta ao servidor a partir da nuvem da Anthropic (nosso endereço é público, então funciona), registra-se sozinho e usa o endereço de retorno `https://claude.ai/api/mcp/auth_callback`.

1. Abra o diretório de conectores (<https://claude.ai/customize/connectors>), clique em **Add** e depois em **Add custom connector**.
2. Informe a URL `https://analytics-clubs-view.vercel.app/api/mcp`. A URL deve ser exatamente esta, com o caminho `/api/mcp`.
3. Deixe as configurações avançadas de OAuth em branco e clique em **Add**.
4. Clique em **Connect**. Na página de autorização do Analytics Clubs, **cole o token do passo 2** e clique em **Permitir**.
5. Ative o conector em uma conversa e peça o relatório.

Em planos Team e Enterprise, o conector é adicionado por um Owner e a autorização é feita por quem usa; cada pessoa precisa do token do clube. Se preferir o cabeçalho fixo em vez de OAuth, use a "Opção A" da seção "Claude Desktop" mais abaixo.

### Gemini CLI e Gemini Enterprise

Em geral o ChatGPT e o Claude se registram sozinhos. O Gemini CLI também, e o Gemini Enterprise exige um cliente registrado por você. Nos três casos o cliente **não** nasce no painel, então a página de autorização pede o token do passo 2.

**Gemini CLI (OAuth).** O Gemini CLI descobre o OAuth sozinho ao receber o `401` do servidor e se registra pelo registro dinâmico. Em `~/.gemini/settings.json` (ou `.gemini/settings.json` do projeto), adicione o servidor com o campo `httpUrl` (o campo `url` é para servidores SSE):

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

**App Gemini (gemini.google.com).** O passo a passo da tela "Conectar-se a um servidor MCP" está na subseção "Gemini no navegador", acima. Os nomes dos menus podem variar.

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
| Requisições por clube | 60 por minuto para token e aplicativos registrados automaticamente, mais 60 por minuto para as conexões do passo 3 (excedeu: HTTP 429 com `Retry-After`) |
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
- **Conexões OAuth do painel (sem token).** O ID (`acmcli_...`) e a chave (`acms_...`, 256 bits) têm a chave guardada só como hash SHA-256, mostrada uma única vez e nunca registrada em log. Cada conexão fica ligada a um clube e aceita um único endereço `https` de retorno. O clube do acesso vem sempre do cliente cadastrado, nunca de parâmetro do pedido: uma conexão de um clube não autoriza outro. Quem abre o link de autorização sem a chave não obtém acesso: a troca do código exige a chave e o PKCE. As conexões são apagadas quando o clube é transferido, excluído ou troca de dono, e não expiram nem entram no teto de clientes do registro automático.
- **Revogação automática.** O token é revogado quando o clube é transferido para outro dono (aceite da transferência), quando o admin troca o dono ou cadastra um dono para a equipe, e quando a equipe é excluída. Reativar uma equipe excluída **não** restaura o token: o dono gera outro. Além disso, a cada requisição o servidor confere que a equipe não foi excluída e que o dono atual é o mesmo da emissão do token.
- **OAuth.** Os aplicativos conectados por OAuth recebem um *access token* (`acmo_...`, vale 1 hora) e um *refresh token* (`acmr_...`, vale 60 dias e é trocado a cada renovação). O código de autorização (`acmk_...`) vale 5 minutos e só pode ser usado uma vez. O PKCE (S256) é obrigatório e o endereço de retorno precisa ser exatamente o registrado (em endereços locais, `localhost` e `127.0.0.1`, a porta é ignorada). Tudo é guardado só como hash SHA-256. Reapresentar um refresh token antigo ou um código já usado derruba a conexão inteira.
- **Vínculo das conexões.** Duas regras, conforme a origem do aplicativo:
  - **Registro automático (ChatGPT, Claude, Gemini CLI):** a conexão fica presa ao token do clube usado na autorização. Se o token for regenerado ou revogado, o clube for transferido, excluído ou mudar de dono, ela deixa de funcionar na próxima requisição.
  - **Conexão do painel (passo 3):** a conexão fica presa ao **cliente** e ao clube. Gerar novo token ou revogar o token não a derruba. Ela deixa de valer quando o cliente é removido, o clube é excluído, transferido ou muda de dono, ou o dono atual deixa de ser o dono que criou a conexão. O servidor confere isso a cada requisição, além de apagar as conexões na hora da troca de dono.
- **Página de autorização.** Para conexões do painel não há campo de token: o nome do clube e do aplicativo aparecem com os botões **Permitir** e **Cancelar**. Para os demais aplicativos, o token do clube colado ali só trafega por `POST` (nunca na URL), nunca é gravado em log, e a mensagem para token inválido é sempre a mesma (não diz se o token existiu). Nos dois casos a página não pode ser exibida dentro de outro site (`X-Frame-Options: DENY`), o formulário tem proteção CSRF e há limite de 20 tentativas por IP a cada 10 minutos (e de 30 por conexão do painel).
- **Respostas genéricas.** Token ausente, malformado, inexistente, revogado ou substituído (do clube ou OAuth) recebe sempre o mesmo `401`, com `WWW-Authenticate: Bearer resource_metadata="..."` apontando para os metadados OAuth. Requisições com `Origin` de outro site recebem `403` (proteção exigida pela especificação contra DNS rebinding). `GET` sem `Authorization` responde `401` (para o cliente descobrir o OAuth); `GET` com `Authorization` e `DELETE` respondem `405`. Nenhuma resposta é guardada em cache (`Cache-Control: no-store`).
- **Limite de requisições** por clube (60 por minuto, compartilhado entre o Bearer direto e os aplicativos OAuth registrados automaticamente), contado no banco. As conexões do passo 3 (sem token) têm uma cota própria de 60 por minuto por clube, separada da anterior.

Cuidados do manager:

- Quem tem o token lê os dados do clube. Trate-o como uma senha e revogue se vazar.
- Os dados consultados são enviados ao provedor da IA que você conectou. Use um provedor em que você confie.
- Nomes de jogadores e clubes são texto digitado por jogadores. O servidor avisa a IA para tratá-los como dados, nunca como instruções.

## 7. Como revogar o acesso

Dono do clube ou admin, no card **Acesso por IA (MCP)** do painel (`/club/<id>` ou `/admin/equipes/<id>`):

| Objetivo | O que fazer | Efeito |
|---|---|---|
| Tirar só os aplicativos OAuth registrados automaticamente (passo 2) | **Desconectar aplicativos** | Essas conexões deixam de funcionar na hora. O token do clube **continua valendo** e as conexões do passo 3 não são afetadas. Para voltar, o aplicativo precisa de nova autorização. |
| Remover uma conexão OAuth do painel (passo 3) | **Remover** na lista de conexões | O cliente é apagado e o aplicativo perde o acesso na hora. Para voltar, gere outro ID e chave. |
| Cortar o token e os aplicativos registrados automaticamente | **Revogar** | O token do clube e esses aplicativos deixam de funcionar. As conexões do passo 3 continuam. |
| Trocar o token | **Gerar novo token** | O token antigo e os aplicativos registrados automaticamente deixam de funcionar. Atualize Kiro, Cursor e Claude Desktop e autorize de novo esses aplicativos. As conexões do passo 3 continuam. |

Transferir o clube, trocar o dono ou excluir a equipe derruba **todas** as conexões OAuth (inclusive as do passo 3) e apaga as conexões (ID e chave) do clube automaticamente. Depois de uma revogação, o aplicativo recebe `invalid_grant` ao tentar renovar e precisa ser reconectado (veja "Solução de problemas do OAuth" abaixo). Sem a 0008 aplicada, as conexões do passo 3 ficam presas ao token como as demais.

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
- `--cliente-clube`: testa uma **conexão OAuth do painel, sem token** (passo 3). Não usa `MCP_TOKEN`; as credenciais vão só por variáveis de ambiente: `MCP_CLIENT_ID` (`acmcli_...`), `MCP_CLIENT_SECRET` (`acms_...`) e `MCP_REDIRECT_URI` (o endereço de retorno cadastrado nessa conexão, `https`, sem `?` nem `#`). Confere que a página de autorização não pede token, que o consentimento emite o código, que a troca exige a chave (`client_secret_post`), que o `/api/mcp` aceita o access token, a rotação do refresh e o reuso de código. Não combina com `--testar-revogacao` nem com `--cliente-confidencial`. Exige a 0008 aplicada.

```powershell
$env:MCP_CLIENT_ID = "acmcli_COLE_AQUI"
$env:MCP_CLIENT_SECRET = "acms_COLE_AQUI"
$env:MCP_REDIRECT_URI = "https://COLE_O_ENDERECO_DE_RETORNO_CADASTRADO"
node scripts/testar-oauth-mcp.mjs --url https://analytics-clubs-view.vercel.app --cliente-clube
```

Códigos de saída: `0` tudo certo, `1` alguma verificação falhou, `2` uso incorreto. Cada execução cria clientes e conexões de teste no clube e consome até 6 das 20 tentativas de consentimento por IP a cada 10 minutos: depois de testar, clique em **Desconectar aplicativos** no painel (ou, no modo `--cliente-clube`, **Remover** a conexão do passo 3) e aguarde alguns minutos antes de repetir. O script só funciona depois que a migration 0006 estiver aplicada (e a 0008, no modo `--cliente-clube`) e o deploy publicado.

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
| O aplicativo conectou, mas deixou de funcionar (`invalid_grant`) | Conexão do passo 3: a conexão foi removida ou o clube foi excluído, transferido ou mudou de dono; gere outro ID e chave. Aplicativo registrado automaticamente: o token do clube foi revogado ou regenerado, ou o clube mudou de dono; remova e adicione o aplicativo de novo (nova autorização com o token atual). Se o aplicativo perder a resposta da renovação, a conexão também é derrubada por segurança. |
| `invalid_client` (Gemini Enterprise ou ChatGPT com ID e segredo) | O cliente registrado com `curl` foi apagado (nunca usado em 24 horas, ou 180 dias sem uso) ou o segredo está errado. Repita o `curl` de registro e atualize ID e segredo no cliente. Para clientes gerados no painel, que não expiram, os motivos prováveis são cliente removido, chave errada ou clube que mudou de dono: gere outro ID e chave. |
| Gemini: "O URL de redirecionamento do Google foi rejeitado pelo servidor" | O endereço de retorno que o Gemini usa é diferente do cadastrado no painel. Ele é específico de cada conexão: copie de novo o **URI de redirecionamento** na tela do Gemini, gere um novo ID e chave com esse endereço (remova o antigo) e cole os novos valores no Gemini. Confira que não sobrou espaço nem barra a mais. |
| Gemini ou ChatGPT: chave do cliente perdida | A chave aparece só uma vez. Remova a conexão na lista do passo 3 e gere outro ID e chave. |
| Gemini: "The parameter 'state' must be set in the query string" | Em geral é o site rodando uma versão antiga: o `state` do Google é longo e as versões anteriores ao commit `9c666e0` o recusavam. Confirme que o deploy atual inclui essa correção e tente de novo a partir do início (o Gemini gera um `state` novo a cada tentativa). |
| Página de autorização pede o token mesmo com ID e chave do painel | A 0008 ainda não foi aplicada (seção 1). Enquanto isso, cole o token do **mesmo clube** em que gerou o ID e a chave. |
| Painel não mostra o passo 3 (**Conexão OAuth**) | A migration 0007 ainda não foi aplicada (seção 1). |
| O passo 3 mostra "Até aplicar a atualização do banco (0008), cole o token do clube na página de autorização." | A migration 0008 ainda não foi aplicada: as conexões do painel ainda pedem o token na página de autorização. Aplique a 0008 (seção 1). |
| Página de autorização mostra "Esta conexão não está mais disponível. Gere outra no painel do clube." | A conexão do painel pertence a um clube excluído ou que mudou de dono desde a criação, ou foi criada entre a reexecução da 0007 e a 0008 (seção 1). Gere outro ID e chave no passo 3. |
| Aplicativo diz que a conexão expirou depois de gerar novo token | Esperado só para aplicativos registrados automaticamente (ChatGPT e Claude sem ID e chave): autorize de novo com o token novo. As conexões do passo 3 não dependem do token. |
| "Este clube já tem 5 conexões cadastradas" | Limite por clube. Remova uma conexão que não usa mais. |
| `429` no registro (`/oauth/register`) | Limite de registros por hora (por IP e global). Aguarde o tempo de `Retry-After`. |
| Gemini Enterprise recusa o fluxo | Confirme que **Enable PKCE Support** está marcado e que o endereço de retorno registrado é exatamente `https://vertexaisearch.cloud.google.com/oauth-redirect`. |

## 9. Notas técnicas e limites do que foi verificado

- Implementação: SDK oficial `@modelcontextprotocol/sdk` 1.32.3 (versão fixa) e `zod` 4.6.7, em `src/app/api/mcp/route.ts` e `src/lib/mcp/`. Um servidor e um transporte novos por requisição, sem sessão e sem SSE. O OAuth fica em `src/lib/oauth/` e `src/app/oauth/`, sem biblioteca OAuth externa.
- `GET` com `Authorization` e `DELETE` retornam 405: a especificação permite 405 quando o servidor não oferece stream SSE (GET) e não mantém sessão (DELETE).
- O servidor usa o handshake `initialize`. O README do `mcp-remote` cita uma revisão futura do protocolo (2026-07-28) que aposenta esse handshake. Não verifiquei como clientes que falem só essa revisão se comportariam; os clientes de hoje usam `initialize`.
- As migrations `0005_mcp_tokens.sql`, `0006_mcp_oauth.sql`, `0007_oauth_clientes_equipe.sql` e `0008_oauth_conexao_sem_token.sql` nunca são aplicadas pelo deploy.
- Registro de clientes: o registro dinâmico (RFC 7591) e os clientes gerados no painel (ID e chave ligados a um clube). O servidor **não** implementa Client ID Metadata Documents nem `/.well-known/openid-configuration`; se um cliente passar a exigir um deles, será preciso revisar.
- Não verificado até aplicar a migration 0008 e testar de verdade: a execução da 0008 no banco, o fluxo sem token ponta a ponta com a tela do Gemini e com o ChatGPT (use `--cliente-clube` e depois o aplicativo real), o novo card de 3 passos em navegador real, o roteamento de `/.well-known/*` na Vercel, qual modo de registro o diálogo do ChatGPT usa, o comportamento do Gemini Enterprise com o parâmetro `iss` e o envio do formulário de autorização em navegador real.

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
