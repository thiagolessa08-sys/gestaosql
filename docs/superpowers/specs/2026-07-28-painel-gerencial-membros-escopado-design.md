# Painel Gerencial para membros de projeto (escopado ao próprio usuário)

Data: 2026-07-28

## Objetivo

Permitir que **membros de projeto** acessem o **Painel Gerencial**
(`/painel-projetos`), vendo apenas **as atividades onde eles são o
responsável (assignee)**. **Admins** (Admin Total / Admin Projeto) continuam
vendo tudo, sem mudança. O **Painel Projetos TV** (`/painel`) continua
restrito a admins (fora de escopo).

## Contexto atual

- Perfis (`PerfilAcesso`): `MEMBRO_PROJETO`, `ADMIN_PROJETO`,
  `MEMBRO_COMERCIAL`, `ADMIN_COMERCIAL` (+ system admin via `isSystemAdmin`).
- `src/lib/acesso.ts`:
  - `podeVerProjetos(u)` = admin total OU `MEMBRO_PROJETO` OU `ADMIN_PROJETO`.
  - `podeVerPainelProjetos(u)` = admin total OU `ADMIN_PROJETO` — **guarda os
    dois painéis** hoje: `/painel` (TV) e `/painel-projetos` (Gerencial).
  - Precedente de escopo por usuário: `filtroPropriasOportunidades` (membro
    comercial vê só as próprias).
- Guardas que usam `podeVerPainelProjetos`:
  - `src/proxy.ts`: `/painel` (qPainelProjetos, linha 47) e `/painel-projetos`
    (qPainelGerencial, linha 48).
  - `src/components/layout/SidebarNav.tsx`: links "Painel Projetos TV"
    (`painelProjetos`, linha 53) e "Painel Gerencial" (`painelGerencial`,
    linha 54).
  - `src/app/(app)/painel-projetos/page.tsx`: guarda da página (linha 9).
- Dados: `getProjetosDashboard()` lê **todos** os cards (`archivedAt: null`),
  sem filtro por usuário. Renderizado por `GerencialView`.
- Modais "clique para ver cards": `getCardsPorUsuarioAction(usuarioId)` e
  `getCardsPorProjetoAction(projetoId)` em
  `src/server/actions/projetosDashboard.ts` — hoje só checam `getRequiredSession()`,
  sem escopo por usuário.

## Decisões (aprovadas)

1. "Suas atividades" = cards onde o usuário é **responsável** (`assigneeId`).
2. Liberar apenas o **Gerencial** para membros; o **TV** continua admin-only.
   Por isso, **helper novo dedicado** em vez de alterar `podeVerPainelProjetos`.
3. Sem mudança visual: o layout continua igual; para o membro, cada seção fica
   escopada aos cards dele (a tabela "por responsável" mostra só ele).

## Arquitetura

### 1. Acesso — `src/lib/acesso.ts`

Novo helper, com o mesmo conjunto de `podeVerProjetos`:

```ts
export const podeVerPainelGerencial = (u: UserAcesso) =>
  u.isSystemAdmin || u.perfil === "MEMBRO_PROJETO" || u.perfil === "ADMIN_PROJETO"
```

`podeVerPainelProjetos` (guarda do TV) permanece inalterado.

### 2. Guardas do Gerencial passam a usar `podeVerPainelGerencial`

- `src/proxy.ts`: a checagem de `qPainelGerencial` (`/painel-projetos`) usa
  `podeVerPainelGerencial`. A de `qPainelProjetos` (`/painel`, TV) continua com
  `podeVerPainelProjetos`.
- `src/components/layout/SidebarNav.tsx`: a visibilidade do link
  `painelGerencial` usa `podeVerPainelGerencial`; `painelProjetos` (TV)
  continua com `podeVerPainelProjetos`.
- `src/app/(app)/painel-projetos/page.tsx`: a guarda da página usa
  `podeVerPainelGerencial`.

### 3. Dados escopados — `getProjetosDashboard(scopeUserId?)`

Novo parâmetro opcional `scopeUserId?: string`. Quando presente, o `where` da
consulta de cards inclui `assigneeId: scopeUserId`; quando ausente, comporta-se
como hoje (todos os cards).

```ts
export async function getProjetosDashboard(scopeUserId?: string): Promise<ProjetosDashboardData> {
  // ...
  const cards = await db.card.findMany({
    where: { archivedAt: null, ...(scopeUserId ? { assigneeId: scopeUserId } : {}) },
    select: { /* inalterado */ },
  })
  // resto do agregado inalterado
}
```

A página calcula o escopo por perfil:

```ts
const scopeUserId = isAdminProjetos(session.user) ? undefined : session.user.id
const data = await getProjetosDashboard(scopeUserId)
```

Consequência: para um membro, todas as seções (KPIs, por responsável, por
projeto, status, prioridade, atrasadas) refletem apenas os cards dele; "por
responsável" terá uma linha (o próprio membro).

### 4. Modais escopados (segurança) — `src/server/actions/projetosDashboard.ts`

Para não vazar cards de outros ao clicar em "ver cards", quando o usuário for
membro (não admin) o filtro é forçado aos próprios cards.

```ts
import { isAdminProjetos } from "@/lib/acesso"

export async function getCardsPorUsuarioAction(usuarioId: string) {
  const session = await getRequiredSession()
  const soMinhas = !isAdminProjetos(session.user)
  const alvo = soMinhas ? session.user.id : usuarioId
  if (!soMinhas && usuarioId === "__sem_responsavel__") {
    return db.card.findMany({ where: { archivedAt: null, assigneeId: null }, include: includeCard, orderBy: { updatedAt: "desc" } })
  }
  return db.card.findMany({ where: { archivedAt: null, assigneeId: alvo }, include: includeCard, orderBy: { updatedAt: "desc" } })
}

export async function getCardsPorProjetoAction(projetoId: string) {
  const session = await getRequiredSession()
  const soMinhas = !isAdminProjetos(session.user)
  return db.card.findMany({
    where: { archivedAt: null, projectId: projetoId, ...(soMinhas ? { assigneeId: session.user.id } : {}) },
    include: includeCard,
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
  })
}
```

Nota: para membro, `getCardsPorUsuarioAction` ignora o `usuarioId` pedido e
retorna sempre os próprios (inclusive não expõe o balde "sem responsável").

## Fluxo de dados

```
Membro acessa /painel-projetos
  → guarda podeVerPainelGerencial permite
  → page calcula scopeUserId = session.user.id (não é admin)
  → getProjetosDashboard(scopeUserId) filtra cards por assigneeId
  → GerencialView renderiza (só os cards do membro)
  → clique em "ver cards" → action força assigneeId = membro
```

## Testes (vitest)

- `src/lib/acesso`: `podeVerPainelGerencial` — true para system admin,
  ADMIN_PROJETO e MEMBRO_PROJETO; false para perfis comerciais puros.
  `podeVerPainelProjetos` continua false para MEMBRO_PROJETO (TV segue
  admin-only).
- `getProjetosDashboard(scopeUserId)` (mock de `db.card.findMany`): sem arg →
  usa todos; com arg → passa `assigneeId` no `where` (verificar o argumento do
  findMany) e agrega só os cards retornados.
- `getCardsPorUsuarioAction`/`getCardsPorProjetoAction` (mock de sessão + db):
  membro recebe filtro `assigneeId = self` (mesmo pedindo outro id/projeto);
  admin recebe o comportamento atual.

## Fora de escopo (YAGNI)

- Painel Projetos TV (`/painel`) — continua admin-only.
- Painel Comercial e demais áreas.
- Qualquer mudança visual / ocultar seções do Gerencial.
- Filtro por "cards que criou" ou "cards dos projetos dele" (a decisão foi
  responsável/assignee).

## Observações

- Admin Total e Admin Projeto passam `scopeUserId = undefined` (veem tudo),
  preservando o comportamento atual do painel.
- A checagem de admin usa `isAdminProjetos` (já existente): system admin OU
  `ADMIN_PROJETO`.
