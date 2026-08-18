# Painel Gerencial para membros (escopado) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Liberar o Painel Gerencial (`/painel-projetos`) para membros de projeto, mostrando apenas as atividades onde eles são responsáveis; admins continuam vendo tudo; o Painel TV (`/painel`) segue admin-only.

**Architecture:** Um helper de acesso dedicado (`podeVerPainelGerencial`) libera o Gerencial sem tocar no helper que guarda o TV. O agregado do painel (`getProjetosDashboard`) ganha um filtro opcional por `assigneeId`; a página passa o id do usuário quando ele não é admin. As actions dos modais forçam o filtro aos próprios cards para membros.

**Tech Stack:** Next.js 16.2, React 19.2, TypeScript, Prisma, vitest.

## Global Constraints

- Textos de UI/erro em **pt-BR** com acentuação correta.
- "Suas atividades" = cards onde o usuário é **responsável** (`assigneeId`).
- **Não** alterar `podeVerPainelProjetos` (guarda do Painel TV, que segue admin-only).
- Admin = `isAdminProjetos(u)` (system admin OU `ADMIN_PROJETO`); admin passa `scopeUserId = undefined` (vê tudo).
- Escopo: apenas o Painel Gerencial. TV, Comercial e visual do painel ficam fora.

---

## File Structure

- **Modify** `src/lib/acesso.ts` — novo helper `podeVerPainelGerencial`.
- **Modify** `src/proxy.ts` — guarda de `/painel-projetos` usa o helper novo.
- **Modify** `src/components/layout/SidebarNav.tsx` — link "Painel Gerencial" usa o helper novo.
- **Modify** `src/app/(app)/painel-projetos/page.tsx` — guarda usa o helper novo; passa `scopeUserId` ao dashboard.
- **Modify** `src/server/services/projetosDashboard.ts` — `getProjetosDashboard(scopeUserId?)` filtra por `assigneeId`.
- **Modify** `src/server/actions/projetosDashboard.ts` — modais escopados para membros.
- **Create** `tests/unit/lib/acesso.test.ts`
- **Modify** `tests/unit/services/projetosDashboard.test.ts` (já existe)
- **Create** `tests/unit/actions/projetosDashboard.test.ts`

---

## Task 1: Acesso — helper `podeVerPainelGerencial` e guardas

**Files:**
- Modify: `src/lib/acesso.ts`
- Modify: `src/proxy.ts`
- Modify: `src/components/layout/SidebarNav.tsx`
- Modify: `src/app/(app)/painel-projetos/page.tsx`
- Test: `tests/unit/lib/acesso.test.ts`

**Interfaces:**
- Consumes: `UserAcesso` (já em `acesso.ts`), `podeVerProjetos` (referência).
- Produces: `podeVerPainelGerencial(u: UserAcesso): boolean` — admin total OU `MEMBRO_PROJETO` OU `ADMIN_PROJETO`.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/lib/acesso.test.ts`:

```ts
import { describe, it, expect } from "vitest"
import type { UserAcesso } from "@/lib/acesso"
import { podeVerPainelGerencial, podeVerPainelProjetos } from "@/lib/acesso"

const u = (isSystemAdmin: boolean, perfil: string): UserAcesso =>
  ({ isSystemAdmin, perfil: perfil as UserAcesso["perfil"] })

describe("podeVerPainelGerencial", () => {
  it("permite system admin", () => expect(podeVerPainelGerencial(u(true, "MEMBRO_COMERCIAL"))).toBe(true))
  it("permite ADMIN_PROJETO", () => expect(podeVerPainelGerencial(u(false, "ADMIN_PROJETO"))).toBe(true))
  it("permite MEMBRO_PROJETO", () => expect(podeVerPainelGerencial(u(false, "MEMBRO_PROJETO"))).toBe(true))
  it("nega MEMBRO_COMERCIAL", () => expect(podeVerPainelGerencial(u(false, "MEMBRO_COMERCIAL"))).toBe(false))
})

describe("podeVerPainelProjetos (TV) segue admin-only", () => {
  it("nega MEMBRO_PROJETO", () => expect(podeVerPainelProjetos(u(false, "MEMBRO_PROJETO"))).toBe(false))
  it("permite ADMIN_PROJETO", () => expect(podeVerPainelProjetos(u(false, "ADMIN_PROJETO"))).toBe(true))
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/lib/acesso.test.ts`
Expected: FAIL (`podeVerPainelGerencial` não existe).

- [ ] **Step 3: Implementar o helper e ligar as guardas**

Em `src/lib/acesso.ts`, logo após a linha de `podeVerPainelProjetos`, adicionar:

```ts
export const podeVerPainelGerencial = (u: UserAcesso) => u.isSystemAdmin || u.perfil === "MEMBRO_PROJETO" || u.perfil === "ADMIN_PROJETO"
```

Em `src/proxy.ts`, no import de `@/lib/acesso`, adicionar `podeVerPainelGerencial` à lista. Depois trocar a linha da guarda do gerencial:

```ts
    if (qPainelGerencial && !podeVerPainelGerencial(u))  return NextResponse.redirect(new URL(areaPadrao(u), req.url))
```

(A linha de `qPainelProjetos` — Painel TV — continua com `podeVerPainelProjetos`.)

Em `src/components/layout/SidebarNav.tsx`, adicionar `podeVerPainelGerencial` ao import de `@/lib/acesso` e trocar a linha do gerencial:

```ts
    if (key === "painelGerencial") return podeVerPainelGerencial(u)
```

(A linha `painelProjetos` — TV — continua com `podeVerPainelProjetos`.)

Em `src/app/(app)/painel-projetos/page.tsx`, trocar o import
`import { podeVerPainelProjetos, areaPadrao } from "@/lib/acesso"` por
`import { podeVerPainelGerencial, areaPadrao } from "@/lib/acesso"` e a guarda:

```tsx
  if (!podeVerPainelGerencial(session.user)) {
    redirect(areaPadrao(session.user))
  }
```

- [ ] **Step 4: Run test + typecheck**

Run: `npx vitest run tests/unit/lib/acesso.test.ts`
Expected: PASS (6 testes).

Run: `npx tsc --noEmit`
Expected: sem erros (nenhuma referência órfã a `podeVerPainelProjetos` na page).

- [ ] **Step 5: Commit**

```bash
git add src/lib/acesso.ts src/proxy.ts src/components/layout/SidebarNav.tsx "src/app/(app)/painel-projetos/page.tsx" tests/unit/lib/acesso.test.ts
git commit -m "feat: membros de projeto acessam o Painel Gerencial (helper dedicado)"
```

---

## Task 2: Escopar os dados do painel por usuário

**Files:**
- Modify: `src/server/services/projetosDashboard.ts`
- Modify: `src/app/(app)/painel-projetos/page.tsx`
- Test: `tests/unit/services/projetosDashboard.test.ts` (já existe)

**Interfaces:**
- Consumes: `isAdminProjetos` de `@/lib/acesso`.
- Produces: `getProjetosDashboard(scopeUserId?: string)` — com `scopeUserId`, o `where` da consulta inclui `assigneeId: scopeUserId`; sem ele, comportamento atual.

- [ ] **Step 1: Write the failing test**

Adicionar ao `tests/unit/services/projetosDashboard.test.ts` um novo bloco (o mock de `@/server/db` e a referência `findMany` já existem no arquivo):

```ts
describe("getProjetosDashboard — escopo por usuário", () => {
  beforeEach(() => vi.clearAllMocks())

  it("sem scopeUserId, não filtra por assigneeId", async () => {
    findMany.mockResolvedValue([])
    await getProjetosDashboard()
    expect(findMany.mock.calls[0][0].where).toEqual({ archivedAt: null })
  })

  it("com scopeUserId, filtra por assigneeId", async () => {
    findMany.mockResolvedValue([])
    await getProjetosDashboard("u9")
    expect(findMany.mock.calls[0][0].where).toEqual({ archivedAt: null, assigneeId: "u9" })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/services/projetosDashboard.test.ts`
Expected: FAIL (o `where` atual é `{ archivedAt: null }` mesmo com arg; e a função ainda não aceita o parâmetro).

- [ ] **Step 3: Implementar o filtro e passar o escopo na página**

Em `src/server/services/projetosDashboard.ts`, alterar a assinatura e o `where` da consulta:

```ts
export async function getProjetosDashboard(scopeUserId?: string): Promise<ProjetosDashboardData> {
  const hoje = new Date()
  hoje.setHours(0, 0, 0, 0)

  const cards = await db.card.findMany({
    where: { archivedAt: null, ...(scopeUserId ? { assigneeId: scopeUserId } : {}) },
    select: {
```

(O restante do `select` e toda a agregação seguem inalterados.)

Em `src/app/(app)/painel-projetos/page.tsx`, adicionar `isAdminProjetos` ao import de `@/lib/acesso` e calcular o escopo:

```tsx
  const scopeUserId = isAdminProjetos(session.user) ? undefined : session.user.id
  const data = await getProjetosDashboard(scopeUserId)
```

- [ ] **Step 4: Run test + typecheck**

Run: `npx vitest run tests/unit/services/projetosDashboard.test.ts`
Expected: PASS (todos, incluindo os 2 novos).

Run: `npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 5: Commit**

```bash
git add src/server/services/projetosDashboard.ts "src/app/(app)/painel-projetos/page.tsx" tests/unit/services/projetosDashboard.test.ts
git commit -m "feat: painel gerencial escopa dados ao próprio usuário quando membro"
```

---

## Task 3: Escopar os modais "ver cards" (segurança)

**Files:**
- Modify: `src/server/actions/projetosDashboard.ts`
- Test: `tests/unit/actions/projetosDashboard.test.ts`

**Interfaces:**
- Consumes: `isAdminProjetos` de `@/lib/acesso`, `getRequiredSession`.
- Produces: `getCardsPorUsuarioAction`/`getCardsPorProjetoAction` que, para membro (não admin), filtram por `assigneeId = session.user.id`; para admin, comportamento atual.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/actions/projetosDashboard.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@/server/auth/helpers", () => ({ getRequiredSession: vi.fn() }))
vi.mock("@/server/db", () => ({ db: { card: { findMany: vi.fn() } } }))

import { getCardsPorUsuarioAction, getCardsPorProjetoAction } from "@/server/actions/projetosDashboard"
import { getRequiredSession } from "@/server/auth/helpers"
import { db } from "@/server/db"

const findMany = db.card.findMany as unknown as ReturnType<typeof vi.fn>
const setUser = (id: string, isSystemAdmin: boolean, perfil: string) =>
  vi.mocked(getRequiredSession).mockResolvedValue({ user: { id, isSystemAdmin, perfil } } as never)

describe("modais do painel — escopo por membro", () => {
  beforeEach(() => { vi.clearAllMocks(); findMany.mockResolvedValue([]) })

  it("membro em getCardsPorProjeto filtra pelos próprios cards", async () => {
    setUser("u1", false, "MEMBRO_PROJETO")
    await getCardsPorProjetoAction("proj-1")
    expect(findMany.mock.calls[0][0].where).toEqual({ archivedAt: null, projectId: "proj-1", assigneeId: "u1" })
  })

  it("admin em getCardsPorProjeto vê todos do projeto", async () => {
    setUser("adm", false, "ADMIN_PROJETO")
    await getCardsPorProjetoAction("proj-1")
    expect(findMany.mock.calls[0][0].where).toEqual({ archivedAt: null, projectId: "proj-1" })
  })

  it("membro em getCardsPorUsuario ignora o id pedido e usa o próprio", async () => {
    setUser("u1", false, "MEMBRO_PROJETO")
    await getCardsPorUsuarioAction("outro-usuario")
    expect(findMany.mock.calls[0][0].where).toEqual({ archivedAt: null, assigneeId: "u1" })
  })

  it("admin em getCardsPorUsuario usa o id pedido", async () => {
    setUser("adm", true, "MEMBRO_COMERCIAL")
    await getCardsPorUsuarioAction("u2")
    expect(findMany.mock.calls[0][0].where).toEqual({ archivedAt: null, assigneeId: "u2" })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/actions/projetosDashboard.test.ts`
Expected: FAIL (as actions ainda não escopam por membro).

- [ ] **Step 3: Implementar o escopo nas actions**

Substituir o conteúdo de `src/server/actions/projetosDashboard.ts` por:

```ts
"use server"

import { getRequiredSession } from "@/server/auth/helpers"
import { isAdminProjetos } from "@/lib/acesso"
import { db } from "@/server/db"

const includeCard = {
  project: { select: { name: true, slug: true } },
  sprint: { select: { name: true } },
  assignee: { select: { id: true, name: true } },
} as const

export async function getCardsPorUsuarioAction(usuarioId: string) {
  const session = await getRequiredSession()
  const soMinhas = !isAdminProjetos(session.user)

  if (!soMinhas && usuarioId === "__sem_responsavel__") {
    return db.card.findMany({
      where: { archivedAt: null, assigneeId: null },
      include: includeCard,
      orderBy: { updatedAt: "desc" },
    })
  }

  const alvo = soMinhas ? session.user.id : usuarioId
  return db.card.findMany({
    where: { archivedAt: null, assigneeId: alvo },
    include: includeCard,
    orderBy: { updatedAt: "desc" },
  })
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

- [ ] **Step 4: Run test + suíte completa + typecheck**

Run: `npx vitest run tests/unit/actions/projetosDashboard.test.ts`
Expected: PASS (4 testes).

Run: `npx tsc --noEmit`
Expected: sem erros.

Run: `npx vitest run`
Expected: PASS em toda a suíte.

- [ ] **Step 5: Commit**

```bash
git add src/server/actions/projetosDashboard.ts tests/unit/actions/projetosDashboard.test.ts
git commit -m "fix: modais do painel gerencial escopam cards ao membro (não vaza de outros)"
```

---

## Verificação manual (após todas as tasks)

1. Logar como **membro de projeto** (perfil `MEMBRO_PROJETO`): o link "Painel Gerencial" aparece no menu e a rota `/painel-projetos` abre. O painel mostra só os cards dele (KPIs, por projeto, atrasadas), e "por responsável" tem uma linha (ele). "Painel Projetos TV" **não** aparece.
2. Clicar em "ver cards" (projeto ou a própria linha): o modal lista só os cards dele.
3. Logar como **admin** (system admin ou `ADMIN_PROJETO`): painel inalterado (todos os cards, todas as pessoas).

---

## Self-Review (feito pelo autor do plano)

- **Cobertura do spec:** helper dedicado (Task 1) ✓; guardas nos 3 lugares — proxy, sidebar, página (Task 1) ✓; TV segue admin-only (não toca `podeVerPainelProjetos`) ✓; dados escopados por `assigneeId` via `getProjetosDashboard(scopeUserId)` e a página passa `undefined` para admin / id para membro (Task 2) ✓; modais escopados para membro (Task 3) ✓; testes de acesso, dashboard e actions ✓.
- **Placeholders:** nenhum; todo passo tem código concreto.
- **Consistência de tipos:** `podeVerPainelGerencial(u: UserAcesso): boolean` usado igual em proxy/sidebar/página; `getProjetosDashboard(scopeUserId?: string)` consistente entre serviço, página e teste; `isAdminProjetos(session.user)` usado igual na página e nas actions.
- **Nota:** `page.tsx` é tocado nas Tasks 1 e 2 (guarda e escopo) — execução sequencial do SDD evita conflito.
```
