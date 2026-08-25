# SQLTech Gestão

Sprint management system built with Next.js 15, Prisma, Auth.js v5, and shadcn/ui.

## Prerequisites

- Node.js 20+
- PostgreSQL 16+ (or Docker)
- A [Resend](https://resend.com) account for email

## Getting started

### 1. Clone and install

```bash
git clone <repo-url>
cd sqltech-gestao
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env.local` and fill in:

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `NEXTAUTH_SECRET` | Random secret (run: `openssl rand -base64 32`) |
| `NEXTAUTH_URL` | App URL (e.g. `http://localhost:3000`) |
| `RESEND_API_KEY` | Resend API key |
| `RESEND_FROM` | Sender address (e.g. `SQLTech Gestão <noreply@yourdomain.com>`) |
| `ADMIN_BOOTSTRAP_EMAIL` | Email for the initial admin user |
| `ADMIN_BOOTSTRAP_PASSWORD` | Password for the initial admin user |
| `ATTACHMENT_STORAGE_PATH` | Local directory for file uploads |
| `CRON_SECRET` | Shared secret for `POST /api/cron/prazos`. Required on the **app service** (the route returns `503` without it) and on the **cron service** (same value) |
| `CRON_TARGET_URL` | App base URL used by the cron service (e.g. `https://gestao.sqltech.com.br`). Required on the **cron service** only; falls back to `NEXTAUTH_URL` |

### 3. Run the database

```bash
# With Docker:
docker compose up -d

# Or use an existing PostgreSQL instance
```

### 4. Run migrations and seed

```bash
npx prisma migrate deploy
npx prisma db seed
```

### 5. Start development

```bash
npm run dev
```

The app is available at [http://localhost:3000](http://localhost:3000).

Log in with the `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` you configured.

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start development server |
| `npm run build` | Build for production |
| `npm start` | Start production server |
| `npm run test` | Run unit tests in watch mode (Vitest) |
| `npm run test:run` | Run unit tests once (Vitest) |
| `npm run test:e2e` | Run E2E tests (Playwright) |
| `npm run db:seed` | Seed the database |

## Tech stack

- **Framework:** Next.js 15 (App Router)
- **Database:** PostgreSQL + Prisma ORM
- **Auth:** Auth.js v5 (Credentials provider)
- **UI:** shadcn/ui + Tailwind CSS v4
- **Email:** Resend + React Email
- **Drag & drop:** @dnd-kit
- **Tests:** Vitest (unit) + Playwright (E2E)

## Deployment (Railway)

1. Create a new Railway project
2. Add a PostgreSQL service
3. Set all environment variables from the table above
4. Deploy — Railway auto-detects `railway.toml` and runs migrations on build

### Avisos de prazo (cron diário)

Os e-mails de "card vence amanhã" e "card atrasado" saem de um job diário.

1. Gere um segredo (`openssl rand -base64 32`) e configure `CRON_SECRET` **no
   serviço da aplicação** — é o que a rota `POST /api/cron/prazos` valida.
2. Crie um segundo serviço no Railway a partir do mesmo repositório:
   - **Config-as-code path: `railway.cron.toml`** — obrigatório. No Railway a
     configuração em código tem precedência sobre o dashboard, então sem isso o
     serviço de cron herdaria o `railway.toml` da aplicação e rodaria
     `scripts/start.sh` (migrações, seed e `npm start`) em vez do `curl`, com um
     healthcheck que um job de segundos nunca satisfaz. O `railway.cron.toml` já
     traz o start command (`sh scripts/cron-prazos.sh`) e não define healthcheck.
   - Cron Schedule: `0 11 * * *` (08:00 de Brasília; o Railway agenda em UTC)
   - Variáveis: `CRON_SECRET` (o mesmo da aplicação) e `CRON_TARGET_URL`
     (ex.: `https://gestao.sqltech.com.br`)

   O script falha com exit code diferente de zero em qualquer resposta que não
   seja HTTP 200 — inclusive redirect (3xx) e 204 —, então uma execução quebrada
   aparece como falha no Railway em vez de ficar verde.

O serviço extra existe porque o cron do Railway executa um comando, não chama
uma URL — ele sobe, faz o `curl` e encerra em segundos.

Para disparar à mão:

```bash
curl -X POST https://gestao.sqltech.com.br/api/cron/prazos \
  -H "Authorization: Bearer $CRON_SECRET"
```

A resposta traz o resumo da execução (`cardsAvaliados`, `dueSoon`, `overdue`,
`emailsEnviados`, `falhas`). Disparar duas vezes no mesmo dia não duplica
e-mail: o job descarta cards que já receberam o aviso desde a meia-noite.
