# Supabase - Analytics Clubs

Schema e migracoes versionadas do banco. O mesmo banco e usado pelo app web
(chave anon, sob RLS) e pela rotina de coleta local (service role).

## Estrutura

```
supabase/
  config.toml                    # config do Supabase CLI
  seed_admin.sql                 # promove o primeiro admin (rodar manualmente)
  migrations/
    0001_initial_schema.sql      # tabelas, chaves, indices e RLS habilitado
    0002_auth_perfis.sql         # trigger de perfil no signup + is_admin()
    0003_rls_policies.sql        # policies RLS + view publica (HT008)
    0004_escudo.sql              # escudo do clube (coluna, view publica e bucket)
    0005_mcp_tokens.sql          # tokens do acesso por IA (MCP), sem policies
    0006_mcp_oauth.sql           # OAuth 2.1 do MCP (clientes, codigos, tokens, limites), sem policies
    0007_oauth_clientes_equipe.sql # clientes OAuth do clube (ID e chave gerados no painel), sem policies
    0008_oauth_conexao_sem_token.sql # conexoes OAuth do painel sem token do clube (token_hash opcional, dono da emissao), sem policies
```

## Como aplicar

### Opcao A - Supabase CLI (recomendado)

1. Instale a CLI: https://supabase.com/docs/guides/cli
2. Login e vinculo:

   ```bash
   supabase login
   supabase link --project-ref <SEU_PROJECT_REF>
   supabase db push
   ```

### Opcao B - SQL Editor do dashboard

Cole o conteudo de cada arquivo de `migrations/` na ordem:
`0001_initial_schema.sql`, `0002_auth_perfis.sql`, `0003_rls_policies.sql`,
`0004_escudo.sql`, `0005_mcp_tokens.sql`, `0006_mcp_oauth.sql`,
`0007_oauth_clientes_equipe.sql` e `0008_oauth_conexao_sem_token.sql`. As migracoes
sao idempotentes: rodar de novo um arquivo ja aplicado e seguro (a 0005 e a 0006 nao
alteram nenhuma tabela existente; a 0007 so acrescenta colunas a `oauth_clientes`; a
0008 acrescenta uma coluna a `oauth_clientes`, torna `token_hash` opcional em
`oauth_codigos` e `oauth_tokens` e redefine funcoes, sem apagar dados). A 0006 precisa estar aplicada antes do
deploy que ativa o OAuth do MCP; sem ela o acesso por token do clube continua
funcionando e as rotas OAuth respondem 503. A 0007 precisa estar aplicada antes do
deploy do painel de clientes OAuth (ID e chave do cliente); sem ela o registro
automatico (DCR) e o acesso por token continuam funcionando e a secao de clientes do
painel fica oculta. A 0007 redefine `oauth_limpar_clientes_expirados` (a 0006 tambem a
define): se a 0006 for reexecutada, reexecute a 0007 em seguida.

A 0008 precisa estar aplicada **antes do deploy** que deixa as conexoes OAuth do
painel autorizarem sem token; sem ela o painel continua pedindo o token na pagina de
autorizacao e nada quebra. Aplique depois da 0007.

**Aviso de ordem (0006, 0007 e 0008).** A 0006 define `oauth_consumir_codigo`,
`oauth_rotar_refresh` e `oauth_revogar_equipe`; a 0007 define
`oauth_criar_cliente_equipe`; a 0008 redefine essas quatro funcoes. Aplique sempre na
ordem 0005, 0006, 0007, 0008. **Se reexecutar a 0006, reexecute a 0007 e a 0008 em
seguida; se reexecutar a 0007, reexecute a 0008.** Esquecer isso falha fechado: as
conexoes sem token deixam de trocar e renovar, e clientes criados nesse intervalo
ficam sem dono da emissao e nunca validam (gere-os de novo).

## Autenticacao e perfis (migracao 0002)

- Todo usuario criado no Supabase Auth ganha um registro em `perfis` (papel
  `dono`) via trigger.
- `is_admin()` e `papel_do_usuario()` sao usadas nas policies e no app.
- Promova o primeiro admin com `seed_admin.sql` (troque o email).

## Seguranca / RLS (migracao 0003 - HT008)

Modelo de acesso por papel:

- **Visitante (anon):** le apenas dados publicos e contabilizados - clubes
  identificados (via view `equipes_publicas`), partidas nao removidas e com
  abandono `sem_indicio`/`confirmada`, jogadores dessas partidas, snapshots e
  ranking. **Nao** acessa e-mails, donos, partidas removidas nem pendentes.
- **Dono (autenticado):** le tudo dos clubes dele e escreve apenas neles
  (funcao `dono_da_equipe`). Nao altera dados de outro clube.
- **Admin:** le e altera tudo (`is_admin()`).
- **Service role (coleta):** ignora RLS - grava sem policy.

### View publica `equipes_publicas`

Expoe apenas colunas seguras do clube (id, club_id, nome, escudo, cores,
status), **sem** `dono_id`, e-mail ou motivo de pendencia. As paginas publicas
(`/club-id`, Fase 5) consomem esta view; a tabela `equipes` fica com leitura
restrita a dono/admin.

### Como testar a autorizacao

Com a chave `anon` (visitante) e um usuario dono autenticado, verifique:

- visitante le `equipes_publicas` e partidas contabilizadas, mas nao le
  `perfis` nem partidas removidas/pendentes;
- dono A nao consegue dar UPDATE em `partida_clube` de um clube do dono B
  (retorna erro/0 linhas);
- admin altera qualquer clube; a coleta (service role) grava normalmente.

## Modelo de dados

| Tabela | Papel |
|---|---|
| `perfis` | Usuarios (admin/dono), espelham `auth.users` |
| `equipes` | Clubes cadastrados; `club_id` nulo ate a identificacao; dono unico |
| `equipe_club_ids` | Historico de `club_id` da equipe (redireciona `/club-id`) |
| `partidas` | Uma linha por `match_id` (unico) + JSON bruto da EA |
| `partida_clube` | Dados de cada clube na partida; flags `editado`/`removido`, abandono |
| `partida_jogador` | Estatisticas por jogador humano dos dois times |
| `transferencias` | Passagem de equipe entre donos |
| `snapshot_clube` | Snapshot diario (skill rating, divisao) |
| `snapshot_ranking` | Snapshot diario do top 100 (temporada/historico) |
| `mcp_tokens` | Token do acesso por IA (MCP) de cada clube; so o hash SHA-256 (0005) |
| `oauth_clientes` | Clientes OAuth: registrados por DCR (globais) e do clube com `equipe_id` (ID e chave gerados no painel, 0007); segredo so como hash (0006); `dono_id_emissao` guarda o dono que criou a conexao do clube (0008) |
| `oauth_codigos` | Codigos de autorizacao OAuth (5 min, uso unico, so o hash) (0006); `token_hash` e NULL nas conexoes do painel (0008) |
| `oauth_tokens` | Access/refresh tokens OAuth do MCP (so hashes), com familia de rotacao e geracao do token do clube (0006); `token_hash` e NULL nas conexoes do painel (0008) |
| `oauth_limites` | Contadores de limite de taxa dos endpoints OAuth (0006) |
