# Como rodar o servidor na sua máquina (Windows / PowerShell)

Guia rápido para subir o **analytics-clubs-web** (Next.js) localmente.

> Rode os comandos dentro da pasta do projeto web:
> `c:\Users\jorgi\workspace\stats-clubs\analytics-clubs-web`

---

## 1. Pré-requisitos

- **Node.js 18.18+** (ou 20+). Confira a versão:

  ```powershell
  node -v
  ```

- Dependências instaladas. Na primeira vez (ou após mudar o `package.json`):

  ```powershell
  npm install
  ```

---

## 2. Variáveis de ambiente (`.env.local`)

O projeto **não sobe** sem as variáveis obrigatórias do Supabase — ele lança
um erro `Variavel de ambiente ausente: ...`.

Se ainda não existe o `.env.local`, copie o exemplo e preencha:

```powershell
Copy-Item .env.example .env.local
```

Variáveis necessárias no `.env.local`:

| Variável | Obrigatória | Descrição |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Sim | URL do projeto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Sim | Chave anon (protegida por RLS) |
| `NEXT_PUBLIC_WHATSAPP_ADMIN` | Não | WhatsApp do admin (só dígitos). Padrão: `5531995358993` |
| `SUPABASE_SERVICE_ROLE_KEY` | Sim (server) | Chave service role — **nunca** prefixar com `NEXT_PUBLIC_` |

---

## 3. Rodar em desenvolvimento

```powershell
npm run dev
```

Abra: http://localhost:3000

> O `dev` tem hot-reload: salvou o arquivo, a página atualiza sozinha.

---

## 4. Rodar a versão de produção (opcional)

Para testar igual vai pra Vercel:

```powershell
npm run build
npm run start
```

Abra: http://localhost:3000

---

## 5. Resolvendo os erros mais comuns

### "Port 3000 is in use" (porta ocupada)

Já tem um servidor rodando na porta 3000. O Next tenta a 3001 sozinho, mas se
quiser liberar a 3000:

```powershell
# Ver o que está usando a porta 3000
Get-NetTCPConnection -LocalPort 3000 | Select-Object OwningProcess

# Encerrar esse processo específico (troque <PID> pelo OwningProcess acima)
Stop-Process -Id <PID> -Force
```

Ou, se não tiver outro Node importante aberto, encerre todos de uma vez:

```powershell
Get-Process -Name node -ErrorAction SilentlyContinue | Stop-Process -Force
```

Também dá pra escolher outra porta direto:

```powershell
npm run dev -- -p 3002
```

### "Variavel de ambiente ausente: NEXT_PUBLIC_SUPABASE_URL" (ou ANON_KEY)

Falta preencher o `.env.local`. Veja a seção 2. Depois de editar o
`.env.local`, **pare e suba o servidor de novo** (o Next só lê o env ao iniciar).

### Erros estranhos após muitas edições (cache do `.next`)

Limpe o cache de build e suba de novo:

```powershell
Remove-Item -Recurse -Force .next
npm run dev
```

### Dependências quebradas / erro no `npm install`

Reinstale do zero:

```powershell
Remove-Item -Recurse -Force node_modules
Remove-Item -Force package-lock.json
npm install
```

---

## 6. Resumo rápido

```powershell
# a partir da pasta analytics-clubs-web
npm install          # 1ª vez
npm run dev          # subir em desenvolvimento -> http://localhost:3000
```
