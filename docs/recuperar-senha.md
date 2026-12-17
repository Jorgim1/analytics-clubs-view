# Recuperar senha

Fluxo de recuperação de senha das telas de login (`/admin/login` e `/club/login`), com Supabase Auth (PKCE).

## Como funciona

1. Nas telas de login, o link **Esqueci minha senha** leva a `/recuperar-senha?de=admin` ou `?de=club`.
2. O usuário informa o e-mail. O servidor chama `resetPasswordForEmail` com `redirectTo = <origem do site>/auth/callback`. A resposta é sempre a mesma ("Se este e-mail estiver cadastrado, enviamos um link de recuperação."), exista o e-mail ou não.
3. O e-mail traz um link do Supabase que redireciona para `/auth/callback?code=...`.
4. `/auth/callback` troca o `code` por uma sessão (cookies) e redireciona para `/redefinir-senha`. Se o link expirou, já foi usado ou foi aberto em outro navegador, redireciona para `/recuperar-senha?erro=link_invalido`.
5. Em `/redefinir-senha` o usuário informa a nova senha e a confirmação. Em caso de sucesso, a sessão de recuperação é encerrada e ele vai para o login da sua área (`/admin/login` para admin, `/club/login` para dono) com o aviso "Senha alterada. Entre com a nova senha."

Os dois logins também ganharam o link **Voltar para a página inicial** (leva a `/`).

## Rotas criadas

| Rota | Função |
|---|---|
| `/recuperar-senha` | Solicita o link de recuperação (`?de=admin\|club` opcional, `?erro=link_invalido` mostra aviso). |
| `/auth/callback` | GET. Troca o `code` por sessão. `next` só aceita `/redefinir-senha`. |
| `/redefinir-senha` | Define a nova senha. Exige a sessão criada pelo callback. |

Nenhuma dessas rotas passa pelo `middleware.ts` (o matcher cobre só `/admin/*` e `/club/*`), e a proteção das rotas existentes não mudou.

## Regra de senha

- Mínimo de 8 caracteres e máximo de 72 (limite do bcrypt usado pelo Supabase).
- Nova senha e confirmação devem ser iguais.
- O projeto não tinha regra anterior (as senhas provisórias dos donos são geradas com cerca de 28 caracteres). A validação roda no cliente (para avisar rápido) e no servidor (valendo). O Supabase ainda aplica o mínimo configurado no projeto (padrão 6).

## O que configurar no painel do Supabase

O fluxo **não funciona** sem estes passos.

### 1. URL Configuration

Em **Authentication > URL Configuration**:

1. **Site URL**: `https://analytics-clubs-view.vercel.app`
2. Em **Redirect URLs**, adicione:
   - `https://analytics-clubs-view.vercel.app/auth/callback`
   - `http://localhost:3000/auth/callback` (testes locais)
   - `http://localhost:3001/auth/callback` (se o dev server subir na porta 3001)

Se o `redirectTo` não estiver na lista, o Supabase usa a Site URL e o link não passará por `/auth/callback`. Deploys de preview da Vercel (URLs diferentes) também caem nesse caso, a menos que sejam adicionados à lista.

Opcional: a variável `NEXT_PUBLIC_SITE_URL` força a origem usada no link. Sem ela, a origem vem da requisição, então funciona em localhost e na Vercel sem configuração.

### 2. Template do e-mail

Em **Authentication > Emails > Templates > Reset Password**, confira o template. Pode traduzir para português, mantendo a variável `{{ .ConfirmationURL }}` no link.

### 3. Aviso sobre o envio de e-mails

O serviço de e-mail padrão do Supabase é limitado (poucos e-mails por hora no projeto inteiro) e serve só para testes. Para uso real, configure um SMTP próprio em **Authentication > Emails > SMTP Settings**. Opções com plano gratuito:

- **Resend**: plano gratuito com limite diário; exige verificar um domínio próprio.
- **Brevo**: plano gratuito com limite diário de envios; permite validar só um remetente.
- **SendGrid**: oferece teste gratuito; confira as condições atuais do plano.
- **Gmail** com senha de app (exige verificação em duas etapas): serve para volume baixo, com limite diário do Gmail.

Confira os limites atuais no site de cada serviço. Quando o limite do Supabase estoura, o usuário vê "Muitas solicitações. Aguarde alguns minutos e tente novamente."

## Como testar manualmente após o deploy

1. Faça as configurações do painel acima.
2. Abra `https://analytics-clubs-view.vercel.app/club/login` e confira o link "Voltar para a página inicial". Repita em `/admin/login`.
3. Clique em **Esqueci minha senha**, informe o e-mail de um usuário real seu e envie. Deve aparecer a mensagem genérica.
4. Repita com um e-mail inexistente: a mensagem deve ser idêntica.
5. Abra o e-mail **no mesmo navegador** em que fez o pedido e clique no link. Deve abrir `/redefinir-senha`.
6. Teste senha curta (menos de 8) e senhas diferentes: devem mostrar erro.
7. Defina uma senha válida. Deve ir ao login correto com "Senha alterada. Entre com a nova senha." e permitir entrar com a nova senha.
8. Clique no mesmo link do e-mail de novo: deve ir a `/recuperar-senha` com "O link expirou ou já foi usado. Solicite um novo."
9. Abra `/redefinir-senha` sem sessão: deve redirecionar a `/recuperar-senha`.

## Limitações conhecidas

- O link só funciona no navegador em que foi solicitado (o PKCE guarda o verificador em cookie). Em outro navegador ou dispositivo, aparece o aviso de link inválido e é preciso solicitar de novo.
- Alguns antivírus/leitores de e-mail abrem o link e o consomem. Nesse caso, solicite um novo link.
- Ao trocar a senha, as sessões do usuário em outros dispositivos são encerradas.
