# ORBITA — Gestão de Cronogramas (UnidaSul | Inteligência Comercial)

## 1. Supabase
1. Crie um projeto em supabase.com.
2. SQL Editor → execute `supabase/migrations/001_orbita.sql` (tabelas, RLS, triggers, histórico, Realtime).
3. Authentication → URL Configuration: defina **Site URL** = URL do Netlify e inclua-a em **Redirect URLs** (também `http://localhost:5173` para testes).
4. **Primeiro administrador**: Authentication → Users → *Add user* (e-mail e senha, marque auto-confirm). Depois, no SQL Editor:
   `update public.user_roles set role='admin' where user_id=(select id from auth.users where email='SEU@EMAIL');`
   (o gatilho cria o perfil como `viewer`; esse comando é executado com privilégio do SQL Editor).
5. Settings → API: copie URL, chave anon/publishable e service_role.

## 2. Local
`cp .env.example .env` (preencha VITE_*) → `npm install` → `npm run dev`.

## 3. Netlify
Importe o repositório. Build `npm run build`, publish `dist`, functions `netlify/functions` (já em `netlify.toml`, com fallback SPA).
Variáveis de ambiente: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (nunca com VITE_), `SITE_URL`.

## 4. Demais usuários
Administração → Convidar usuário (Netlify Function valida sessão e perfil admin). Entram como visualizador; o admin altera a função na mesma tela. Não é possível alterar a própria função nem remover/desativar o último admin.

## Checklist (o que falta executar por você)
- [ ] Rodar o SQL e conferir RLS com os 3 perfis
- [ ] Teste multiusuário (2 navegadores) e Realtime
- [ ] Recuperação de senha no domínio publicado
- [ ] Deploy e teste na URL do Netlify
atualizado
