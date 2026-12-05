# Mercado CTRL+PLAY

Loja online com retirada por token seguro. React 19 + Vite + Tailwind no front; Express + tRPC no servidor; **Supabase** (Auth e banco) e **Vercel** (hospedagem). Nenhum outro serviço externo.

## Comandos

- `pnpm dev`: servidor de desenvolvimento (porta 3000 ou `PORT`).
- `pnpm build` / `pnpm start`: gera `dist/` e serve `dist/index.js` + `dist/public/`.
- `pnpm check` / `pnpm test`: tipos e testes.

## Variáveis de ambiente

Veja `.env.public.example` e `.env.secrets.example`.

- **Na Vercel**: Settings > Environment Variables (ambiente *Production*), depois faça um novo deploy.
- **Local**: copie os modelos para `.env.public.local` e `.env.secrets.local` (ambos ignorados pelo Git).

Obrigatórias: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_SESSION_SECRET`, `PICKUP_TOKEN_SECRET`.
`GET /api/health` mostra `ready: true/false` e os NOMES (nunca os valores) do que estiver faltando.

Segredos ficam só no servidor. Nunca use prefixo `VITE_` neles.
