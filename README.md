# Analytics Clubs - Web

Aplicacao Next.js (App Router + TypeScript + Tailwind) que exibe estatisticas e
historico de clubes do Modo Clubs do EA FC 27. E o unico projeto publicado na
Vercel.

> A rotina de coleta roda em um projeto separado (`analytics-clubs-collector`),
> na maquina local, e NAO faz parte deste repositorio nem do deploy na Vercel.
> Os dois projetos compartilham apenas o banco Supabase.

## Requisitos

- Node.js 18.18+ (ou 20+)
- Um projeto Supabase (plano gratuito)

## Configuracao local

1. Instale as dependencias:

   ```bash
   npm install
   ```

2. Copie o arquivo de exemplo de variaveis de ambiente e preencha com os
   valores do seu projeto Supabase:

   ```bash
   cp .env.example .env.local
   ```

   | Variavel | Escopo | Descricao |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Publica | URL do projeto Supabase |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Publica | Chave anon (protegida por RLS) |
   | `SUPABASE_SERVICE_ROLE_KEY` | Server-only | Chave service role (NUNCA prefixar com `NEXT_PUBLIC_`) |

   O `.env.local` esta no `.gitignore` e nunca deve ser versionado.

3. Rode o servidor de desenvolvimento:

   ```bash
   npm run dev
   ```

   Abra http://localhost:3000.

## Seguranca das credenciais

- As chaves publicas (`NEXT_PUBLIC_*`) podem chegar ao navegador; sao protegidas
  por Row Level Security no Supabase.
- A `SUPABASE_SERVICE_ROLE_KEY` e lida apenas em `src/lib/supabase/server.ts`,
  que comeca com `import "server-only"`. Qualquer tentativa de importar esse
  modulo em um componente de cliente quebra o build, impedindo o vazamento da
  chave para o bundle do navegador.

## Deploy na Vercel

1. Faca push deste projeto para um repositorio Git (apenas a pasta
   `analytics-clubs-web`).
2. Na Vercel, importe o repositorio. O framework Next.js e detectado
   automaticamente.
3. Em Project Settings > Environment Variables, cadastre as tres variaveis
   acima (a service role apenas como variavel de servidor).
4. A partir dai, cada push na branch principal gera um deploy automatico.

## Scripts

| Script | Descricao |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Build de producao |
| `npm run start` | Sobe o build de producao |
| `npm run lint` | Lint (next lint) |
