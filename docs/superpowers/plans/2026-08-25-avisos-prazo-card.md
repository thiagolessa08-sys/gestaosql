# Avisos de prazo de card por e-mail — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enviar um e-mail diário para cada responsável com seus cards que vencem amanhã e os que estão atrasados, e corrigir a notificação de atribuição na criação do card.

**Architecture:** Um job diário disparado por HTTP (`POST /api/cron/prazos`, protegido por `CRON_SECRET`) chama um service que classifica cards por prazo, descarta os já avisados hoje, agrupa por responsável e envia um único e-mail-resumo por pessoa. A idempotência vem da própria tabela `Notification`, sem estrutura nova. O agendamento fica num serviço cron do Railway que executa um `curl` versionado no repo.

**Tech Stack:** Next.js 16 (App Router, route handlers), Prisma 7 com adapter-pg, PostgreSQL 16, Resend + React Email, Vitest.

Spec: [`docs/superpowers/specs/2026-08-25-avisos-prazo-card-design.md`](../specs/2026-08-25-avisos-prazo-card-design.md)

## Global Constraints

- Linguagem do código: identificadores de domínio em português (o codebase mistura — siga o arquivo que estiver editando). Comentários e strings de UI em português com acentuação correta.
- Camadas: `repositories/` só fala com o Prisma; `services/` contém regra de negócio e não conhece HTTP; route handlers só validam entrada e delegam. Não pular camada.
- Falha de notificação nunca invalida a operação de negócio — `sendEmail` já registra em `EmailLog` e não relança.
- Migrations são SQL escrito à mão em `prisma/migrations/<timestamp>_<nome>/migration.sql`. O projeto **não** usa `prisma migrate dev` para gerar arquivos.
- `Card.dueDate` é `@db.Date` — o Prisma devolve `Date` em meia-noite **UTC**. Toda comparação de prazo é data-only e usa `getUTC*`.
- Fuso de referência do negócio: `America/Sao_Paulo` (UTC-3, sem horário de verão desde 2019).
- Testes com Vitest: `npm run test:run -- <caminho>`. **Não há Postgres local nesta máquina** (sem Docker) e o `DATABASE_URL` do `.env` aponta para o banco de produção no Railway: nenhum passo deste plano cria, altera ou lê dados nesse banco, e nenhum teste depende de banco. A regra de negócio é coberta por testes de service com repositórios mockados; as cláusulas `where` são verificadas por testes que mockam o Prisma e aserem a query construída (Task 4) — o que não executa SQL.
- Nenhuma dependência nova. Tudo já está no `package.json`.

---

### Task 1: Notificar o responsável quando o card é criado já atribuído

`updateCard` chama `notifyCardAssigned`, mas `createCard` aceita `assigneeId` e não avisa ninguém. Tarefa independente do resto do plano.

**Files:**
- Modify: `src/server/services/cards.ts:30-63` (`createCard`)
- Test: `src/server/services/__tests__/cards.test.ts` (criar)

**Interfaces:**
- Consumes: `notifyCardAssigned(input)` de `@/server/services/notifications` — já importado no arquivo (linha 14); `findProjectById(id)` de `@/server/repositories/projects` — já importado (linha 11).
- Produces: nada para tasks seguintes.

- [ ] **Step 1: Write the failing test**

Criar `src/server/services/__tests__/cards.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@/server/repositories/cards", () => ({
  findCardById: vi.fn(),
  createCard: vi.fn(),
  updateCard: vi.fn(),
  archiveCard: vi.fn(),
  updateCardStatus: vi.fn(),
  updateCardPosition: vi.fn(),
  countCardsByStatus: vi.fn().mockResolvedValue(0),
}))
vi.mock("@/server/repositories/projects", () => ({
  findProjectById: vi.fn(),
}))
vi.mock("@/server/repositories/tags", () => ({
  setCardTags: vi.fn(),
}))
vi.mock("@/server/services/audit", () => ({
  writeAudit: vi.fn(),
}))
vi.mock("@/server/services/notifications", () => ({
  notifyCardAssigned: vi.fn(),
}))
vi.mock("@/server/db", () => ({ db: {} }))

import { createCard } from "@/server/services/cards"
import { createCard as createCardRecord } from "@/server/repositories/cards"
import { findProjectById } from "@/server/repositories/projects"
import { notifyCardAssigned } from "@/server/services/notifications"

const projeto = { id: "proj-1", name: "Projeto X", slug: "projeto-x" }

function entradaBase() {
  return {
    projectId: "proj-1",
    sprintId: "sprint-1",
    title: "Ajustar relatório",
    priority: "MEDIUM" as const,
    createdById: "user-1",
  }
}

describe("createCard", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(findProjectById).mockResolvedValue(projeto as never)
  })

  it("notifica o responsável quando o card é criado já atribuído", async () => {
    vi.mocked(createCardRecord).mockResolvedValue({
      id: "card-1",
      title: "Ajustar relatório",
      sprintId: "sprint-1",
    } as never)

    await createCard({ ...entradaBase(), assigneeId: "user-2" })

    expect(notifyCardAssigned).toHaveBeenCalledWith(
      expect.objectContaining({
        assigneeId: "user-2",
        actorId: "user-1",
        cardId: "card-1",
        cardTitle: "Ajustar relatório",
        projectId: "proj-1",
        projectName: "Projeto X",
        projectSlug: "projeto-x",
        sprintId: "sprint-1",
      })
    )
  })

  it("não notifica quando o card é criado sem responsável", async () => {
    vi.mocked(createCardRecord).mockResolvedValue({
      id: "card-1",
      title: "Ajustar relatório",
      sprintId: null,
    } as never)

    await createCard(entradaBase())

    expect(notifyCardAssigned).not.toHaveBeenCalled()
  })

  it("devolve o card mesmo se a notificação falhar", async () => {
    vi.mocked(createCardRecord).mockResolvedValue({
      id: "card-1",
      title: "Ajustar relatório",
      sprintId: null,
    } as never)
    vi.mocked(notifyCardAssigned).mockRejectedValue(new Error("resend caiu"))

    const card = await createCard({ ...entradaBase(), assigneeId: "user-2" })

    expect(card).toMatchObject({ id: "card-1" })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm run test:run -- src/server/services/__tests__/cards.test.ts
```

Esperado: FALHA no primeiro teste — `notifyCardAssigned` não foi chamado (`Number of calls: 0`). O segundo e o terceiro passam, porque hoje nunca há notificação.

- [ ] **Step 3: Write minimal implementation**

Em `src/server/services/cards.ts`, dentro de `createCard`, inserir entre o `writeAudit(...)` e o `return card`:

```ts
  // Notifica o responsável quando o card já nasce atribuído a alguém
  if (input.assigneeId) {
    try {
      const project = await findProjectById(input.projectId)
      if (project) {
        await notifyCardAssigned({
          assigneeId: input.assigneeId,
          actorId: input.createdById,
          cardId: card.id,
          cardTitle: card.title,
          projectId: input.projectId,
          projectName: project.name,
          projectSlug: project.slug,
          sprintId: card.sprintId ?? null,
        })
      }
    } catch {
      // Falha de notificação não invalida a criação do card
    }
  }
```

`notifyCardAssigned` já ignora o caso `assigneeId === actorId` (auto-atribuição), então não é preciso repetir a checagem aqui.

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm run test:run -- src/server/services/__tests__/cards.test.ts
```

Esperado: 3 testes PASSAM.

- [ ] **Step 5: Commit**

```bash
git add src/server/services/cards.ts src/server/services/__tests__/cards.test.ts
git commit -m "fix: notificar responsável quando o card é criado já atribuído"
```

---

### Task 2: Migration — tipos de notificação de prazo

Adiciona `CARD_DUE_SOON` e `CARD_OVERDUE` ao enum, o índice que serve ao dedupe, e os rótulos na tela de preferências. Os três andam juntos: `NOTIFICATION_LABELS` é um `Record<NotificationType, ...>`, então o type-check quebra se o enum mudar sem a tela.

**Files:**
- Modify: `prisma/schema.prisma:50-58` (enum `NotificationType`) e `prisma/schema.prisma:377-392` (model `Notification`)
- Create: `prisma/migrations/20260825120000_avisos_prazo_card/migration.sql`
- Modify: `src/app/(app)/configuracoes/notificacoes/page.tsx:7-34` (`NOTIFICATION_LABELS`)

**Interfaces:**
- Produces: os valores `"CARD_DUE_SOON"` e `"CARD_OVERDUE"` do tipo `NotificationType` gerado pelo Prisma Client. Tasks 4, 5 e 6 dependem deles.

- [ ] **Step 1: Editar o enum no schema**

Em `prisma/schema.prisma`, o enum passa a ser:

```prisma
enum NotificationType {
  CARD_ASSIGNED
  CARD_COMMENTED
  MENTIONED
  SPRINT_STARTED
  SPRINT_ENDED
  ADDED_TO_PROJECT
  REMOVED_FROM_PROJECT
  CARD_DUE_SOON
  CARD_OVERDUE
}
```

- [ ] **Step 2: Adicionar o índice ao model Notification**

No model `Notification`, acrescentar a linha de índice imediatamente antes do `@@map`:

```prisma
  @@index([recipientId, type, entityId, createdAt])
  @@map("notifications")
```

- [ ] **Step 3: Escrever a migration**

Criar `prisma/migrations/20260825120000_avisos_prazo_card/migration.sql`:

```sql
-- Tipos de notificação para avisos de prazo de card
ALTER TYPE "NotificationType" ADD VALUE 'CARD_DUE_SOON';
ALTER TYPE "NotificationType" ADD VALUE 'CARD_OVERDUE';

-- Serve à consulta de dedupe diário (findAvisosDePrazoDoDia)
CREATE INDEX "notifications_recipient_id_type_entity_id_created_at_idx"
  ON "notifications" ("recipient_id", "type", "entity_id", "created_at");
```

Os dois valores novos não são usados nesta mesma migration, o que é exatamente a restrição do `ALTER TYPE ... ADD VALUE` dentro de transação no PostgreSQL — então rodar tudo num arquivo é seguro no PG 16.

- [ ] **Step 4: Aplicar a migration e regenerar o client**

Não há Postgres local nesta máquina: o `DATABASE_URL` do `.env` aponta para o banco
de **produção** no Railway. Aplicar ali foi uma decisão explícita do dono do projeto —
as duas operações são aditivas (dois valores novos de enum e um índice novo), nenhuma
reescreve ou remove dados. O `CREATE INDEX` bloqueia escritas em `notifications`
enquanto roda, o que em uma tabela desse tamanho leva milissegundos.

```bash
npx prisma migrate deploy && npx prisma generate
```

Esperado: `1 migration found` / `applied`, seguido de `Generated Prisma Client`.

Se o `migrate deploy` falhar, **pare e reporte** — não tente contornar editando o
banco à mão.

- [ ] **Step 5: Verificar que o type-check quebra na tela de preferências**

```bash
npx tsc --noEmit
```

Esperado: FALHA em `src/app/(app)/configuracoes/notificacoes/page.tsx` — o `Record<NotificationType, ...>` está incompleto (`Property 'CARD_DUE_SOON' is missing`). Isso confirma que a tela é obrigatória, não opcional.

- [ ] **Step 6: Adicionar os rótulos na tela de preferências**

Em `src/app/(app)/configuracoes/notificacoes/page.tsx`, acrescentar ao final do objeto `NOTIFICATION_LABELS`:

```ts
  CARD_DUE_SOON: {
    label: "Card vence amanhã",
    description: "Receba um email quando um card atribuído a você vencer no dia seguinte.",
  },
  CARD_OVERDUE: {
    label: "Card atrasado",
    description: "Receba um email diário enquanto houver card atribuído a você com prazo vencido.",
  },
```

- [ ] **Step 7: Verificar type-check e build**

```bash
npx tsc --noEmit
```

Esperado: sem erros.

- [ ] **Step 8: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/20260825120000_avisos_prazo_card "src/app/(app)/configuracoes/notificacoes/page.tsx"
git commit -m "feat: tipos de notificação CARD_DUE_SOON e CARD_OVERDUE"
```

---

### Task 3: Helpers de data e de URL de card

Duas peças pequenas de infraestrutura. `buildCardUrl` hoje é uma função privada em `services/notifications.ts`; com um segundo consumidor chegando, ela sai para `lib/urls.ts` em vez de ser duplicada.

**Files:**
- Create: `src/lib/dates.ts`
- Create: `src/lib/urls.ts`
- Modify: `src/server/services/notifications.ts:1-20` (remover a função local, importar de `@/lib/urls`)
- Test: `src/lib/__tests__/dates.test.ts` (criar)

**Interfaces:**
- Produces:
  - `hojeEmSaoPaulo(agora?: Date): Date` — meia-noite UTC do dia corrente em São Paulo
  - `amanhaEmSaoPaulo(agora?: Date): Date` — idem, dia seguinte
  - `inicioDoDiaEmSaoPaulo(agora?: Date): Date` — o instante UTC em que o dia corrente começou em São Paulo
  - `buildCardUrl(projectSlug: string, sprintId: string | null): string`
  - Tasks 4 e 5 consomem todas.

- [ ] **Step 1: Write the failing test**

Criar `src/lib/__tests__/dates.test.ts`:

```ts
import { describe, it, expect } from "vitest"
import { hojeEmSaoPaulo, amanhaEmSaoPaulo, inicioDoDiaEmSaoPaulo } from "@/lib/dates"

describe("hojeEmSaoPaulo", () => {
  it("devolve a data do dia em São Paulo como meia-noite UTC", () => {
    // 11:00 UTC = 08:00 em São Paulo, horário em que o cron roda
    const resultado = hojeEmSaoPaulo(new Date("2026-08-25T11:00:00Z"))
    expect(resultado.toISOString()).toBe("2026-08-25T00:00:00.000Z")
  })

  it("ainda considera o dia anterior às 23h de São Paulo", () => {
    // 02:00 UTC do dia 26 = 23:00 do dia 25 em São Paulo
    const resultado = hojeEmSaoPaulo(new Date("2026-08-26T02:00:00Z"))
    expect(resultado.toISOString()).toBe("2026-08-25T00:00:00.000Z")
  })

  it("vira o dia às 03:00 UTC", () => {
    const resultado = hojeEmSaoPaulo(new Date("2026-08-26T03:00:00Z"))
    expect(resultado.toISOString()).toBe("2026-08-26T00:00:00.000Z")
  })
})

describe("amanhaEmSaoPaulo", () => {
  it("devolve o dia seguinte como meia-noite UTC", () => {
    const resultado = amanhaEmSaoPaulo(new Date("2026-08-25T11:00:00Z"))
    expect(resultado.toISOString()).toBe("2026-08-26T00:00:00.000Z")
  })

  it("atravessa a virada de mês", () => {
    const resultado = amanhaEmSaoPaulo(new Date("2026-08-31T11:00:00Z"))
    expect(resultado.toISOString()).toBe("2026-09-01T00:00:00.000Z")
  })
})

describe("inicioDoDiaEmSaoPaulo", () => {
  it("devolve o instante UTC da meia-noite em São Paulo", () => {
    const resultado = inicioDoDiaEmSaoPaulo(new Date("2026-08-25T11:00:00Z"))
    expect(resultado.toISOString()).toBe("2026-08-25T03:00:00.000Z")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm run test:run -- src/lib/__tests__/dates.test.ts
```

Esperado: FALHA ao resolver o módulo — `Failed to load url @/lib/dates`.

- [ ] **Step 3: Implementar os helpers de data**

Criar `src/lib/dates.ts`:

```ts
const FUSO_NEGOCIO = "America/Sao_Paulo"

/** Diferença entre a meia-noite em São Paulo e a meia-noite UTC do mesmo dia. */
const HORAS_ATRAS_DE_UTC = 3 // UTC-3, sem horário de verão no Brasil desde 2019

/**
 * Data do dia corrente no fuso do negócio, normalizada em meia-noite UTC — o
 * mesmo formato em que o Prisma devolve colunas `@db.Date`, o que torna a
 * comparação com `Card.dueDate` direta.
 */
export function hojeEmSaoPaulo(agora: Date = new Date()): Date {
  // en-CA formata como YYYY-MM-DD
  const formatador = new Intl.DateTimeFormat("en-CA", {
    timeZone: FUSO_NEGOCIO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
  const [ano, mes, dia] = formatador.format(agora).split("-").map(Number)
  return new Date(Date.UTC(ano, mes - 1, dia))
}

/** Data do dia seguinte no fuso do negócio, em meia-noite UTC. */
export function amanhaEmSaoPaulo(agora: Date = new Date()): Date {
  const hoje = hojeEmSaoPaulo(agora)
  return new Date(hoje.getTime() + 24 * 60 * 60 * 1000)
}

/**
 * Instante UTC em que o dia corrente começou em São Paulo. Usado para saber
 * o que já foi notificado "hoje" na visão do usuário, não na do servidor.
 */
export function inicioDoDiaEmSaoPaulo(agora: Date = new Date()): Date {
  return new Date(hojeEmSaoPaulo(agora).getTime() + HORAS_ATRAS_DE_UTC * 60 * 60 * 1000)
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm run test:run -- src/lib/__tests__/dates.test.ts
```

Esperado: 6 testes PASSAM.

- [ ] **Step 5: Extrair buildCardUrl para lib/urls.ts**

Criar `src/lib/urls.ts`:

```ts
/**
 * URL onde o card é visualizado: o board da sprint quando ele está numa
 * sprint, o backlog do projeto quando não está.
 */
export function buildCardUrl(projectSlug: string, sprintId: string | null): string {
  const base = process.env.NEXTAUTH_URL ?? "http://localhost:3000"
  if (sprintId) {
    return `${base}/projetos/${projectSlug}/sprints/${sprintId}/board`
  }
  return `${base}/projetos/${projectSlug}/backlog`
}
```

Em `src/server/services/notifications.ts`, apagar a função `buildCardUrl` local (linhas 11-21) e acrescentar o import junto aos demais:

```ts
import { buildCardUrl } from "@/lib/urls"
```

O corpo é idêntico ao que estava lá, então nenhum comportamento muda.

- [ ] **Step 6: Verificar que os testes existentes de notificação seguem passando**

```bash
npm run test:run -- src/server/services/__tests__/notifications.test.ts && npx tsc --noEmit
```

Esperado: todos os testes PASSAM e nenhum erro de tipo.

- [ ] **Step 7: Commit**

```bash
git add src/lib/dates.ts src/lib/urls.ts src/lib/__tests__/dates.test.ts src/server/services/notifications.ts
git commit -m "feat: helpers de data no fuso do negócio e buildCardUrl compartilhado"
```

---

### Task 4: Consultas de repositório

Duas funções: a que encontra os candidatos a aviso e a que diz quem já foi avisado hoje. Verificadas por type-check e por uma execução real contra o banco local — repositórios não têm teste unitário neste projeto.

**Files:**
- Modify: `src/server/repositories/cards.ts` (acrescentar função ao final)
- Modify: `src/server/repositories/notifications.ts` (acrescentar função ao final)

**Interfaces:**
- Consumes: `db` de `@/server/db`, já importado nos dois arquivos.
- Produces:
  - `findCardsComPrazoAteAmanha(amanha: Date)` → array de `{ id, title, dueDate, sprintId, assigneeId, assignee: { id, name, email }, project: { id, name, slug } }`
  - `findAvisosDePrazoDoDia(cardIds: string[], inicioDoDia: Date)` → array de `{ type, entityId }`
  - Task 5 consome as duas.

- [ ] **Step 1: Implementar a busca de cards com prazo**

Acrescentar ao final de `src/server/repositories/cards.ts`:

```ts
/**
 * Cards candidatos a aviso de prazo: têm responsável, têm prazo até amanhã e
 * ainda estão vivos. A classificação entre "vence amanhã" e "atrasado" é do
 * service — aqui só se restringe o universo.
 */
export async function findCardsComPrazoAteAmanha(amanha: Date) {
  return db.card.findMany({
    where: {
      dueDate: { lte: amanha },
      assigneeId: { not: null },
      status: { not: "DONE" },
      archivedAt: null,
      project: { archivedAt: null },
    },
    select: {
      id: true,
      title: true,
      dueDate: true,
      sprintId: true,
      assigneeId: true,
      assignee: { select: { id: true, name: true, email: true } },
      project: { select: { id: true, name: true, slug: true } },
    },
    orderBy: { dueDate: "asc" },
  })
}
```

- [ ] **Step 2: Implementar a consulta de dedupe**

Acrescentar ao final de `src/server/repositories/notifications.ts`:

```ts
/**
 * Avisos de prazo já criados desde o início do dia, usados para não repetir
 * o mesmo aviso quando o job roda mais de uma vez.
 */
export async function findAvisosDePrazoDoDia(cardIds: string[], inicioDoDia: Date) {
  if (cardIds.length === 0) return []

  return db.notification.findMany({
    where: {
      type: { in: ["CARD_DUE_SOON", "CARD_OVERDUE"] },
      entityType: "card",
      entityId: { in: cardIds },
      createdAt: { gte: inicioDoDia },
    },
    select: { type: true, entityId: true },
  })
}
```

- [ ] **Step 3: Verificar type-check**

```bash
npx tsc --noEmit
```

Esperado: sem erros. Se aparecer erro nos literais `"CARD_DUE_SOON"`/`"CARD_OVERDUE"`, o Prisma Client não foi regenerado — rodar `npx prisma generate` (Task 2, Step 4).

- [ ] **Step 4: Escrever os testes de contrato da query**

Não há Postgres local nesta máquina, e o único banco acessível é o de produção — então os filtros são verificados por um teste que mocka o Prisma e assere a cláusula `where` construída. Isto **não** executa SQL: prova que os filtros exigidos estão presentes, não que o Prisma os traduz corretamente. A tradução fica coberta pelo primeiro deploy.

Criar `src/server/repositories/__tests__/cards.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest"

// vi.hoisted roda antes do hoisting do vi.mock: é o que permite declarar o
// mock aqui e usá-lo na factory e nas asserções. Um `const findMany` comum no
// escopo do módulo não funciona — o vi.mock é içado para cima dele.
const { findMany } = vi.hoisted(() => ({ findMany: vi.fn().mockResolvedValue([]) }))

vi.mock("@/server/db", () => ({
  db: { card: { findMany } },
}))

import { findCardsComPrazoAteAmanha } from "@/server/repositories/cards"

const AMANHA = new Date("2026-08-26T00:00:00Z")

describe("findCardsComPrazoAteAmanha", () => {
  beforeEach(() => vi.clearAllMocks())

  it("filtra por prazo até a data informada", async () => {
    await findCardsComPrazoAteAmanha(AMANHA)

    const { where } = findMany.mock.calls[0][0]
    expect(where.dueDate).toEqual({ lte: AMANHA })
  })

  it("exige card com responsável", async () => {
    await findCardsComPrazoAteAmanha(AMANHA)

    const { where } = findMany.mock.calls[0][0]
    expect(where.assigneeId).toEqual({ not: null })
  })

  it("exclui cards concluídos, arquivados e de projeto arquivado", async () => {
    await findCardsComPrazoAteAmanha(AMANHA)

    const { where } = findMany.mock.calls[0][0]
    expect(where.status).toEqual({ not: "DONE" })
    expect(where.archivedAt).toBeNull()
    expect(where.project).toEqual({ archivedAt: null })
  })

  it("traz responsável e projeto, necessários para montar o e-mail", async () => {
    await findCardsComPrazoAteAmanha(AMANHA)

    const { select } = findMany.mock.calls[0][0]
    expect(select.assignee).toEqual({ select: { id: true, name: true, email: true } })
    expect(select.project).toEqual({ select: { id: true, name: true, slug: true } })
    expect(select.dueDate).toBe(true)
    expect(select.sprintId).toBe(true)
  })
})
```

Criar `src/server/repositories/__tests__/notifications.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest"

// Mesmo padrão do arquivo anterior: vi.hoisted em vez de um const solto.
const { findMany } = vi.hoisted(() => ({ findMany: vi.fn().mockResolvedValue([]) }))

vi.mock("@/server/db", () => ({
  db: { notification: { findMany } },
}))

import { findAvisosDePrazoDoDia } from "@/server/repositories/notifications"

const INICIO_DO_DIA = new Date("2026-08-25T03:00:00Z")

describe("findAvisosDePrazoDoDia", () => {
  beforeEach(() => vi.clearAllMocks())

  it("não consulta o banco quando não há cards", async () => {
    const resultado = await findAvisosDePrazoDoDia([], INICIO_DO_DIA)

    expect(resultado).toEqual([])
    expect(findMany).not.toHaveBeenCalled()
  })

  it("busca só os dois tipos de aviso de prazo, dos cards informados, desde o início do dia", async () => {
    await findAvisosDePrazoDoDia(["card-1", "card-2"], INICIO_DO_DIA)

    const { where } = findMany.mock.calls[0][0]
    expect(where.type).toEqual({ in: ["CARD_DUE_SOON", "CARD_OVERDUE"] })
    expect(where.entityType).toBe("card")
    expect(where.entityId).toEqual({ in: ["card-1", "card-2"] })
    expect(where.createdAt).toEqual({ gte: INICIO_DO_DIA })
  })
})
```

- [ ] **Step 5: Run tests to verify they pass**

```bash
npm run test:run -- src/server/repositories/__tests__
```

Esperado: 6 testes PASSAM. (Os testes foram escritos depois da implementação nesta task porque asserem a forma da query, não comportamento observável — escrevê-los antes só produziria a mesma asserção contra um módulo inexistente.)

- [ ] **Step 6: Commit**

```bash
git add src/server/repositories/cards.ts src/server/repositories/notifications.ts src/server/repositories/__tests__
git commit -m "feat: consultas de cards com prazo e de avisos já enviados no dia"
```

---

### Task 5: Template do e-mail-resumo

Um e-mail com duas seções condicionais: "Atrasados" primeiro (é a informação mais urgente), "Vencem amanhã" depois.

**Files:**
- Create: `src/server/email/templates/card-due-digest.tsx`
- Test: `src/server/email/templates/__tests__/card-due-digest.test.tsx` (criar)

**Interfaces:**
- Produces:
  - `interface CardResumoEmail { cardId: string; titulo: string; projetoNome: string; prazo: string; url: string }` — `prazo` já formatado como `dd/mm/aaaa`, porque formatação de data é responsabilidade de quem monta o dado, não do template.
  - `CardDueDigestEmail(props: { recipientName: string; atrasados: CardResumoEmail[]; vencemAmanha: CardResumoEmail[] })`
  - Task 6 consome as duas.

- [ ] **Step 1: Write the failing test**

Criar `src/server/email/templates/__tests__/card-due-digest.test.tsx`:

```tsx
import { describe, it, expect } from "vitest"
import { render } from "@react-email/components"
import { CardDueDigestEmail, type CardResumoEmail } from "@/server/email/templates/card-due-digest"

const atrasado: CardResumoEmail = {
  cardId: "card-1",
  titulo: "Migrar relatório de vendas",
  projetoNome: "Projeto X",
  prazo: "20/08/2026",
  url: "https://gestao.sqltech.com.br/projetos/projeto-x/backlog",
}

const venceAmanha: CardResumoEmail = {
  cardId: "card-2",
  titulo: "Revisar contrato",
  projetoNome: "Projeto Y",
  prazo: "26/08/2026",
  url: "https://gestao.sqltech.com.br/projetos/projeto-y/sprints/s1/board",
}

describe("CardDueDigestEmail", () => {
  it("lista os cards atrasados com projeto, prazo e link", async () => {
    const html = await render(
      <CardDueDigestEmail recipientName="Ana" atrasados={[atrasado]} vencemAmanha={[]} />
    )
    expect(html).toContain("Ana")
    expect(html).toContain("Migrar relatório de vendas")
    expect(html).toContain("Projeto X")
    expect(html).toContain("20/08/2026")
    expect(html).toContain("projetos/projeto-x/backlog")
  })

  it("omite a seção de atrasados quando não há nenhum", async () => {
    const html = await render(
      <CardDueDigestEmail recipientName="Ana" atrasados={[]} vencemAmanha={[venceAmanha]} />
    )
    expect(html).not.toContain("Atrasados")
    expect(html).toContain("Vencem amanhã")
    expect(html).toContain("Revisar contrato")
  })

  it("omite a seção de vencimento quando não há nenhum", async () => {
    const html = await render(
      <CardDueDigestEmail recipientName="Ana" atrasados={[atrasado]} vencemAmanha={[]} />
    )
    expect(html).toContain("Atrasados")
    expect(html).not.toContain("Vencem amanhã")
  })

  it("mostra as duas seções quando há cards nas duas situações", async () => {
    const html = await render(
      <CardDueDigestEmail recipientName="Ana" atrasados={[atrasado]} vencemAmanha={[venceAmanha]} />
    )
    expect(html).toContain("Atrasados")
    expect(html).toContain("Vencem amanhã")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm run test:run -- src/server/email/templates/__tests__/card-due-digest.test.tsx
```

Esperado: FALHA ao resolver `@/server/email/templates/card-due-digest`.

- [ ] **Step 3: Implementar o template**

Criar `src/server/email/templates/card-due-digest.tsx`, seguindo o estilo inline dos templates existentes:

```tsx
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components"

export interface CardResumoEmail {
  cardId: string
  titulo: string
  projetoNome: string
  /** Já formatado como dd/mm/aaaa */
  prazo: string
  url: string
}

interface CardDueDigestEmailProps {
  recipientName: string
  atrasados: CardResumoEmail[]
  vencemAmanha: CardResumoEmail[]
}

function ListaDeCards({ cards, cor }: { cards: CardResumoEmail[]; cor: string }) {
  return (
    <>
      {cards.map((card) => (
        <Section
          key={card.cardId}
          style={{
            borderLeft: `4px solid ${cor}`,
            padding: "8px 0 8px 12px",
            marginBottom: "12px",
          }}
        >
          <Link
            href={card.url}
            style={{ color: "#1a1a2e", fontSize: "16px", fontWeight: "bold", textDecoration: "none" }}
          >
            {card.titulo}
          </Link>
          <Text style={{ color: "#666", fontSize: "13px", margin: "4px 0 0" }}>
            {card.projetoNome} — prazo {card.prazo}
          </Text>
        </Section>
      ))}
    </>
  )
}

export function CardDueDigestEmail({
  recipientName,
  atrasados,
  vencemAmanha,
}: CardDueDigestEmailProps) {
  const total = atrasados.length + vencemAmanha.length

  return (
    <Html>
      <Head />
      <Preview>
        {total === 1 ? "Você tem 1 card com prazo a acompanhar" : `Você tem ${total} cards com prazo a acompanhar`}
      </Preview>
      <Body style={{ backgroundColor: "#f6f9fc", fontFamily: "sans-serif" }}>
        <Container style={{ maxWidth: "600px", margin: "0 auto", padding: "40px 20px" }}>
          <Heading style={{ color: "#1a1a2e", fontSize: "24px" }}>Seus prazos</Heading>
          <Text style={{ color: "#444", fontSize: "16px" }}>
            Olá {recipientName}, estes são os cards atribuídos a você que precisam de atenção.
          </Text>

          {atrasados.length > 0 && (
            <>
              <Heading as="h2" style={{ color: "#b91c1c", fontSize: "18px", marginTop: "32px" }}>
                Atrasados
              </Heading>
              <ListaDeCards cards={atrasados} cor="#b91c1c" />
            </>
          )}

          {vencemAmanha.length > 0 && (
            <>
              <Heading as="h2" style={{ color: "#b45309", fontSize: "18px", marginTop: "32px" }}>
                Vencem amanhã
              </Heading>
              <ListaDeCards cards={vencemAmanha} cor="#b45309" />
            </>
          )}

          <Hr style={{ borderColor: "#e0e0e0", marginTop: "32px" }} />
          <Text style={{ color: "#aaa", fontSize: "12px" }}>
            SQLTech Gestão — Sistema de Gerenciamento de Sprints
          </Text>
        </Container>
      </Body>
    </Html>
  )
}

export default CardDueDigestEmail
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm run test:run -- src/server/email/templates/__tests__/card-due-digest.test.tsx
```

Esperado: 4 testes PASSAM.

- [ ] **Step 5: Commit**

```bash
git add src/server/email/templates/card-due-digest.tsx src/server/email/templates/__tests__/card-due-digest.test.tsx
git commit -m "feat: template do e-mail-resumo de prazos de card"
```

---

### Task 6: Service de avisos de prazo

O coração da feature: classifica, deduplica, agrupa por responsável e envia um e-mail por pessoa.

**Files:**
- Create: `src/server/services/due-dates.ts`
- Test: `src/server/services/__tests__/due-dates.test.ts` (criar)

**Interfaces:**
- Consumes: `findCardsComPrazoAteAmanha`, `findAvisosDePrazoDoDia`, `createNotification`, `getEmailPreference`, `sendEmail`, `CardDueDigestEmail` / `CardResumoEmail`, `hojeEmSaoPaulo` / `amanhaEmSaoPaulo` / `inicioDoDiaEmSaoPaulo`, `buildCardUrl` — todos definidos nas Tasks 3, 4 e 5.
- Produces:
  - `interface ResumoPrazos { cardsAvaliados: number; dueSoon: number; overdue: number; emailsEnviados: number; falhas: string[] }`
  - `notificarPrazos(agora?: Date): Promise<ResumoPrazos>`
  - Task 7 consome as duas.

- [ ] **Step 1: Write the failing test**

Criar `src/server/services/__tests__/due-dates.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@/server/repositories/cards", () => ({
  findCardsComPrazoAteAmanha: vi.fn(),
}))
vi.mock("@/server/repositories/notifications", () => ({
  createNotification: vi.fn().mockResolvedValue({ id: "notif-1" }),
  getEmailPreference: vi.fn().mockResolvedValue(true),
  findAvisosDePrazoDoDia: vi.fn().mockResolvedValue([]),
}))
vi.mock("@/server/email/send", () => ({
  sendEmail: vi.fn().mockResolvedValue(undefined),
}))

import { notificarPrazos } from "@/server/services/due-dates"
import { findCardsComPrazoAteAmanha } from "@/server/repositories/cards"
import {
  createNotification,
  getEmailPreference,
  findAvisosDePrazoDoDia,
} from "@/server/repositories/notifications"
import { sendEmail } from "@/server/email/send"

/** Momento fixo: 25/08/2026 às 08:00 de São Paulo. */
const AGORA = new Date("2026-08-25T11:00:00Z")

const ana = { id: "user-1", name: "Ana", email: "ana@test.com" }
const bob = { id: "user-2", name: "Bob", email: "bob@test.com" }
const projeto = { id: "proj-1", name: "Projeto X", slug: "projeto-x" }

function card(over: Record<string, unknown> = {}) {
  return {
    id: "card-1",
    title: "Ajustar relatório",
    dueDate: new Date("2026-08-26T00:00:00Z"), // amanhã
    sprintId: "sprint-1",
    assigneeId: ana.id,
    assignee: ana,
    project: projeto,
    ...over,
  }
}

function cardsMockados(cards: unknown[]) {
  vi.mocked(findCardsComPrazoAteAmanha).mockResolvedValue(cards as never)
}

describe("notificarPrazos — classificação", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(findAvisosDePrazoDoDia).mockResolvedValue([])
    vi.mocked(getEmailPreference).mockResolvedValue(true)
    vi.mocked(createNotification).mockResolvedValue({ id: "notif-1" } as never)
  })

  it("classifica prazo de amanhã como CARD_DUE_SOON", async () => {
    cardsMockados([card({ dueDate: new Date("2026-08-26T00:00:00Z") })])

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.dueSoon).toBe(1)
    expect(resumo.overdue).toBe(0)
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: ana.id,
        type: "CARD_DUE_SOON",
        entityType: "card",
        entityId: "card-1",
      })
    )
  })

  it("classifica prazo anterior a hoje como CARD_OVERDUE", async () => {
    cardsMockados([card({ dueDate: new Date("2026-08-20T00:00:00Z") })])

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.overdue).toBe(1)
    expect(resumo.dueSoon).toBe(0)
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ type: "CARD_OVERDUE" })
    )
  })

  it("não avisa card que vence hoje", async () => {
    cardsMockados([card({ dueDate: new Date("2026-08-25T00:00:00Z") })])

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.dueSoon).toBe(0)
    expect(resumo.overdue).toBe(0)
    expect(createNotification).not.toHaveBeenCalled()
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it("ignora card sem prazo que apareça na consulta", async () => {
    cardsMockados([card({ dueDate: null })])

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.dueSoon + resumo.overdue).toBe(0)
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it("conta todos os cards avaliados, mesmo os que não geram aviso", async () => {
    cardsMockados([
      card({ id: "card-1", dueDate: new Date("2026-08-25T00:00:00Z") }),
      card({ id: "card-2", dueDate: new Date("2026-08-26T00:00:00Z") }),
    ])

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.cardsAvaliados).toBe(2)
    expect(resumo.dueSoon).toBe(1)
  })
})

describe("notificarPrazos — dedupe", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getEmailPreference).mockResolvedValue(true)
    vi.mocked(createNotification).mockResolvedValue({ id: "notif-1" } as never)
  })

  it("descarta card que já recebeu o mesmo aviso hoje", async () => {
    cardsMockados([card({ dueDate: new Date("2026-08-20T00:00:00Z") })])
    vi.mocked(findAvisosDePrazoDoDia).mockResolvedValue([
      { type: "CARD_OVERDUE", entityId: "card-1" },
    ] as never)

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.overdue).toBe(0)
    expect(createNotification).not.toHaveBeenCalled()
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it("mantém o card quando o aviso de hoje foi de outro tipo", async () => {
    cardsMockados([card({ dueDate: new Date("2026-08-20T00:00:00Z") })])
    vi.mocked(findAvisosDePrazoDoDia).mockResolvedValue([
      { type: "CARD_DUE_SOON", entityId: "card-1" },
    ] as never)

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.overdue).toBe(1)
    expect(sendEmail).toHaveBeenCalledTimes(1)
  })
})

describe("notificarPrazos — agrupamento e preferências", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(findAvisosDePrazoDoDia).mockResolvedValue([])
    vi.mocked(getEmailPreference).mockResolvedValue(true)
    vi.mocked(createNotification).mockResolvedValue({ id: "notif-1" } as never)
  })

  it("envia um único e-mail por pessoa, com todos os cards dela", async () => {
    cardsMockados([
      card({ id: "card-1", dueDate: new Date("2026-08-20T00:00:00Z") }),
      card({ id: "card-2", dueDate: new Date("2026-08-26T00:00:00Z") }),
      card({ id: "card-3", dueDate: new Date("2026-08-21T00:00:00Z") }),
    ])

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.emailsEnviados).toBe(1)
    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: ana.email, recipientId: ana.id })
    )
  })

  it("não mistura cards de pessoas diferentes", async () => {
    cardsMockados([
      card({ id: "card-1", assigneeId: ana.id, assignee: ana }),
      card({ id: "card-2", assigneeId: bob.id, assignee: bob }),
    ])

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.emailsEnviados).toBe(2)
    const destinatarios = vi.mocked(sendEmail).mock.calls.map(([arg]) => arg.to).sort()
    expect(destinatarios).toEqual([ana.email, bob.email])
  })

  it("remove só a seção cujo toggle está desligado", async () => {
    cardsMockados([
      card({ id: "card-1", dueDate: new Date("2026-08-20T00:00:00Z") }),
      card({ id: "card-2", dueDate: new Date("2026-08-26T00:00:00Z") }),
    ])
    vi.mocked(getEmailPreference).mockImplementation(async (_userId, tipo) =>
      tipo === "CARD_OVERDUE"
    )

    await notificarPrazos(AGORA)

    expect(sendEmail).toHaveBeenCalledTimes(1)
    const { template } = vi.mocked(sendEmail).mock.calls[0][0]
    const props = template.props as { atrasados: unknown[]; vencemAmanha: unknown[] }
    expect(props.atrasados).toHaveLength(1)
    expect(props.vencemAmanha).toHaveLength(0)
  })

  it("cria as notificações mas não envia e-mail quando os dois toggles estão desligados", async () => {
    cardsMockados([card({ dueDate: new Date("2026-08-20T00:00:00Z") })])
    vi.mocked(getEmailPreference).mockResolvedValue(false)

    const resumo = await notificarPrazos(AGORA)

    expect(createNotification).toHaveBeenCalledTimes(1)
    expect(sendEmail).not.toHaveBeenCalled()
    expect(resumo.emailsEnviados).toBe(0)
  })
})

describe("notificarPrazos — falhas", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(findAvisosDePrazoDoDia).mockResolvedValue([])
    vi.mocked(getEmailPreference).mockResolvedValue(true)
  })

  it("uma pessoa com falha não impede as demais", async () => {
    cardsMockados([
      card({ id: "card-1", assigneeId: ana.id, assignee: ana }),
      card({ id: "card-2", assigneeId: bob.id, assignee: bob }),
    ])
    vi.mocked(createNotification).mockImplementation(async ({ recipientId }) => {
      if (recipientId === ana.id) throw new Error("banco fora")
      return { id: "notif-2" } as never
    })

    const resumo = await notificarPrazos(AGORA)

    expect(resumo.emailsEnviados).toBe(1)
    expect(resumo.falhas).toHaveLength(1)
    expect(resumo.falhas[0]).toContain(ana.id)
    expect(resumo.falhas[0]).toContain("banco fora")
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm run test:run -- src/server/services/__tests__/due-dates.test.ts
```

Esperado: FALHA ao resolver `@/server/services/due-dates`.

- [ ] **Step 3: Implementar o service**

Criar `src/server/services/due-dates.ts`:

```ts
import React from "react"
import type { NotificationType } from "@prisma/client"
import { findCardsComPrazoAteAmanha } from "@/server/repositories/cards"
import {
  createNotification,
  getEmailPreference,
  findAvisosDePrazoDoDia,
} from "@/server/repositories/notifications"
import { sendEmail } from "@/server/email/send"
import {
  CardDueDigestEmail,
  type CardResumoEmail,
} from "@/server/email/templates/card-due-digest"
import { hojeEmSaoPaulo, amanhaEmSaoPaulo, inicioDoDiaEmSaoPaulo } from "@/lib/dates"
import { buildCardUrl } from "@/lib/urls"

export interface ResumoPrazos {
  cardsAvaliados: number
  dueSoon: number
  overdue: number
  emailsEnviados: number
  falhas: string[]
}

type CardComPrazo = Awaited<ReturnType<typeof findCardsComPrazoAteAmanha>>[number]

type TipoDePrazo = Extract<NotificationType, "CARD_DUE_SOON" | "CARD_OVERDUE">

interface AvisoPendente {
  card: CardComPrazo
  tipo: TipoDePrazo
}

/** dd/mm/aaaa a partir de uma coluna `@db.Date`, que chega em meia-noite UTC. */
function formatarPrazo(data: Date): string {
  const dia = String(data.getUTCDate()).padStart(2, "0")
  const mes = String(data.getUTCMonth() + 1).padStart(2, "0")
  return `${dia}/${mes}/${data.getUTCFullYear()}`
}

function paraResumoEmail(card: CardComPrazo): CardResumoEmail {
  return {
    cardId: card.id,
    titulo: card.title,
    projetoNome: card.project.name,
    prazo: formatarPrazo(card.dueDate!),
    url: buildCardUrl(card.project.slug, card.sprintId),
  }
}

function montarAssunto(qtdAtrasados: number, qtdVencemAmanha: number): string {
  const partes: string[] = []
  if (qtdAtrasados > 0) {
    partes.push(qtdAtrasados === 1 ? "1 card atrasado" : `${qtdAtrasados} cards atrasados`)
  }
  if (qtdVencemAmanha > 0) {
    partes.push(
      qtdVencemAmanha === 1 ? "1 card vence amanhã" : `${qtdVencemAmanha} cards vencem amanhã`
    )
  }
  return `Seus prazos: ${partes.join(" e ")}`
}

/**
 * "Vence amanhã" e "atrasado" são as duas únicas situações avisadas. Card que
 * vence hoje fica de fora: o aviso de véspera já saiu ontem e o de atraso sai
 * amanhã.
 */
function classificar(card: CardComPrazo, hoje: Date, amanha: Date): TipoDePrazo | null {
  if (!card.dueDate || !card.assignee) return null
  const prazo = card.dueDate.getTime()
  if (prazo === amanha.getTime()) return "CARD_DUE_SOON"
  if (prazo < hoje.getTime()) return "CARD_OVERDUE"
  return null
}

async function notificarUsuario(itens: AvisoPendente[]): Promise<boolean> {
  const usuario = itens[0].card.assignee!

  for (const { card, tipo } of itens) {
    const ehVespera = tipo === "CARD_DUE_SOON"
    await createNotification({
      recipientId: usuario.id,
      type: tipo,
      title: ehVespera ? "Card vence amanhã" : "Card atrasado",
      body: ehVespera
        ? `O card "${card.title}" vence amanhã.`
        : `O card "${card.title}" está com o prazo vencido.`,
      entityType: "card",
      entityId: card.id,
    })
  }

  const [vesperaHabilitada, atrasoHabilitado] = await Promise.all([
    getEmailPreference(usuario.id, "CARD_DUE_SOON"),
    getEmailPreference(usuario.id, "CARD_OVERDUE"),
  ])

  const atrasados = atrasoHabilitado
    ? itens.filter((i) => i.tipo === "CARD_OVERDUE").map((i) => paraResumoEmail(i.card))
    : []
  const vencemAmanha = vesperaHabilitada
    ? itens.filter((i) => i.tipo === "CARD_DUE_SOON").map((i) => paraResumoEmail(i.card))
    : []

  if (atrasados.length === 0 && vencemAmanha.length === 0) return false

  // Sem notificationId: o e-mail cobre vários cards, então não há vínculo 1:1
  // com uma notificação. O EmailLog fica ligado só ao destinatário.
  await sendEmail({
    to: usuario.email,
    subject: montarAssunto(atrasados.length, vencemAmanha.length),
    template: React.createElement(CardDueDigestEmail, {
      recipientName: usuario.name,
      atrasados,
      vencemAmanha,
    }),
    recipientId: usuario.id,
  })

  return true
}

/**
 * Varre os cards com prazo e envia, para cada responsável, um único e-mail com
 * os seus cards atrasados e os que vencem amanhã. Idempotente por dia: cards
 * que já receberam o mesmo tipo de aviso desde a meia-noite de São Paulo são
 * descartados, então rodar o job duas vezes não duplica e-mail.
 */
export async function notificarPrazos(agora: Date = new Date()): Promise<ResumoPrazos> {
  const hoje = hojeEmSaoPaulo(agora)
  const amanha = amanhaEmSaoPaulo(agora)
  const inicioDoDia = inicioDoDiaEmSaoPaulo(agora)

  const cards = await findCardsComPrazoAteAmanha(amanha)

  const classificados: AvisoPendente[] = []
  for (const card of cards) {
    const tipo = classificar(card, hoje, amanha)
    if (tipo) classificados.push({ card, tipo })
  }

  const jaAvisados = await findAvisosDePrazoDoDia(
    classificados.map((c) => c.card.id),
    inicioDoDia
  )
  const chavesAvisadas = new Set(jaAvisados.map((n) => `${n.entityId}:${n.type}`))
  const pendentes = classificados.filter(
    (c) => !chavesAvisadas.has(`${c.card.id}:${c.tipo}`)
  )

  const porUsuario = new Map<string, AvisoPendente[]>()
  for (const item of pendentes) {
    const usuarioId = item.card.assignee!.id
    const lista = porUsuario.get(usuarioId) ?? []
    lista.push(item)
    porUsuario.set(usuarioId, lista)
  }

  const resumo: ResumoPrazos = {
    cardsAvaliados: cards.length,
    dueSoon: pendentes.filter((p) => p.tipo === "CARD_DUE_SOON").length,
    overdue: pendentes.filter((p) => p.tipo === "CARD_OVERDUE").length,
    emailsEnviados: 0,
    falhas: [],
  }

  // Sequencial e isolado por pessoa: falha de um destinatário não derruba os outros
  for (const [usuarioId, itens] of porUsuario) {
    try {
      const enviou = await notificarUsuario(itens)
      if (enviou) resumo.emailsEnviados += 1
    } catch (error) {
      resumo.falhas.push(
        `${usuarioId}: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  return resumo
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm run test:run -- src/server/services/__tests__/due-dates.test.ts
```

Esperado: 12 testes PASSAM.

- [ ] **Step 5: Rodar a suíte inteira e o type-check**

```bash
npm run test:run && npx tsc --noEmit
```

Esperado: tudo verde. Nada foi alterado em código existente nesta task, então qualquer quebra aqui é regressão das tasks anteriores.

- [ ] **Step 6: Commit**

```bash
git add src/server/services/due-dates.ts src/server/services/__tests__/due-dates.test.ts
git commit -m "feat: service de avisos de prazo com dedupe diário e e-mail por pessoa"
```

---

### Task 7: Rota do cron

**Files:**
- Create: `src/app/api/cron/prazos/route.ts`
- Test: `src/app/api/cron/prazos/__tests__/route.test.ts` (criar)

**Interfaces:**
- Consumes: `notificarPrazos(agora?: Date): Promise<ResumoPrazos>` de `@/server/services/due-dates` (Task 6).
- Produces: `POST /api/cron/prazos`. Consumido pelo script da Task 8.

- [ ] **Step 1: Write the failing test**

Criar `src/app/api/cron/prazos/__tests__/route.test.ts`:

```ts
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

vi.mock("@/server/services/due-dates", () => ({
  notificarPrazos: vi.fn(),
}))

import { POST } from "@/app/api/cron/prazos/route"
import { notificarPrazos } from "@/server/services/due-dates"

const SEGREDO = "segredo-de-teste"

function requisicao(authorization?: string) {
  return new Request("http://localhost:3000/api/cron/prazos", {
    method: "POST",
    headers: authorization ? { authorization } : {},
  })
}

const resumoVazio = {
  cardsAvaliados: 0,
  dueSoon: 0,
  overdue: 0,
  emailsEnviados: 0,
  falhas: [],
}

describe("POST /api/cron/prazos", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    process.env.CRON_SECRET = SEGREDO
    vi.mocked(notificarPrazos).mockResolvedValue(resumoVazio)
  })

  afterEach(() => {
    delete process.env.CRON_SECRET
  })

  it("responde 503 quando CRON_SECRET não está configurada", async () => {
    delete process.env.CRON_SECRET

    const res = await POST(requisicao(`Bearer ${SEGREDO}`))

    expect(res.status).toBe(503)
    expect(notificarPrazos).not.toHaveBeenCalled()
  })

  it("responde 401 sem header de autorização", async () => {
    const res = await POST(requisicao())

    expect(res.status).toBe(401)
    expect(notificarPrazos).not.toHaveBeenCalled()
  })

  it("responde 401 com segredo errado", async () => {
    const res = await POST(requisicao("Bearer errado"))

    expect(res.status).toBe(401)
    expect(notificarPrazos).not.toHaveBeenCalled()
  })

  it("responde 200 com o resumo quando o segredo está correto", async () => {
    vi.mocked(notificarPrazos).mockResolvedValue({
      cardsAvaliados: 5,
      dueSoon: 2,
      overdue: 1,
      emailsEnviados: 2,
      falhas: [],
    })

    const res = await POST(requisicao(`Bearer ${SEGREDO}`))

    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toMatchObject({
      ok: true,
      cardsAvaliados: 5,
      dueSoon: 2,
      overdue: 1,
      emailsEnviados: 2,
    })
    expect(notificarPrazos).toHaveBeenCalledTimes(1)
  })

  it("responde 500 quando o service falha", async () => {
    vi.mocked(notificarPrazos).mockRejectedValue(new Error("banco fora"))

    const res = await POST(requisicao(`Bearer ${SEGREDO}`))

    expect(res.status).toBe(500)
    await expect(res.json()).resolves.toMatchObject({ error: "banco fora" })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm run test:run -- src/app/api/cron/prazos/__tests__/route.test.ts
```

Esperado: FALHA ao resolver `@/app/api/cron/prazos/route`.

- [ ] **Step 3: Implementar a rota**

Criar `src/app/api/cron/prazos/route.ts`:

```ts
import { notificarPrazos } from "@/server/services/due-dates"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const segredo = process.env.CRON_SECRET
  if (!segredo) {
    // Falha alto: sem o segredo configurado, a rota ficaria aberta
    console.error("[cron/prazos] CRON_SECRET não configurada")
    return Response.json({ error: "CRON_SECRET não configurada" }, { status: 503 })
  }

  if (request.headers.get("authorization") !== `Bearer ${segredo}`) {
    return Response.json({ error: "Não autorizado" }, { status: 401 })
  }

  try {
    const resumo = await notificarPrazos()
    console.log("[cron/prazos] concluído:", resumo)
    return Response.json({ ok: true, ...resumo })
  } catch (error) {
    const mensagem = error instanceof Error ? error.message : String(error)
    console.error("[cron/prazos] falhou:", error)
    return Response.json({ error: mensagem }, { status: 500 })
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
npm run test:run -- src/app/api/cron/prazos/__tests__/route.test.ts
```

Esperado: 5 testes PASSAM.

- [ ] **Step 5: Commit**

```bash
git add src/app/api/cron/prazos
git commit -m "feat: rota POST /api/cron/prazos protegida por CRON_SECRET"
```

---

### Task 8: Script do cron, variável de ambiente e documentação de deploy

Fecha o ciclo: o comando que o Railway executa, a env nova e as instruções de configuração.

**Files:**
- Create: `scripts/cron-prazos.sh`
- Modify: `.env.example`
- Modify: `README.md` (seção de deploy)

**Interfaces:**
- Consumes: `POST /api/cron/prazos` (Task 7); envs `CRON_SECRET` e `CRON_TARGET_URL`/`NEXTAUTH_URL`.

- [ ] **Step 1: Escrever o script**

Criar `scripts/cron-prazos.sh`, no mesmo estilo defensivo de `scripts/start.sh`:

```sh
#!/bin/sh
set -e

if [ -z "$CRON_SECRET" ]; then
  echo "ERRO FATAL: CRON_SECRET não está definida."
  echo "Configure CRON_SECRET nas variáveis do serviço antes de agendar o cron."
  exit 1
fi

BASE_URL="${CRON_TARGET_URL:-$NEXTAUTH_URL}"

if [ -z "$BASE_URL" ]; then
  echo "ERRO FATAL: defina CRON_TARGET_URL (ou NEXTAUTH_URL) com a URL da aplicação."
  exit 1
fi

echo "=== Disparando avisos de prazo em $BASE_URL ==="

curl -fsS -X POST "$BASE_URL/api/cron/prazos" \
  -H "Authorization: Bearer $CRON_SECRET" \
  -w "\nHTTP %{http_code}\n"
```

- [ ] **Step 2: Tornar o script executável**

```bash
git update-index --chmod=+x scripts/cron-prazos.sh 2>/dev/null || chmod +x scripts/cron-prazos.sh
```

O teste ponta a ponta do script (subir o dev server e disparar o cron) não roda nesta máquina: não há Postgres local e o único banco acessível é o de produção — disparar contra ele enviaria e-mails reais. Essa verificação fica para o primeiro deploy, com a rota disparada à mão.

- [ ] **Step 3: Verificar que o script falha alto sem o segredo**

```bash
sh scripts/cron-prazos.sh
```

Esperado: `ERRO FATAL: CRON_SECRET não está definida.` e exit code 1 (`echo $?` → `1`).

- [ ] **Step 4: Documentar a env nova**

Acrescentar ao final de `.env.example`:

```
CRON_SECRET="gere-com-openssl-rand-base64-32"
```

- [ ] **Step 5: Documentar a configuração no Railway**

Acrescentar ao `README.md`, na seção de deploy:

````markdown
### Avisos de prazo (cron diário)

Os e-mails de "card vence amanhã" e "card atrasado" saem de um job diário.

1. Gere um segredo (`openssl rand -base64 32`) e configure `CRON_SECRET` **no
   serviço da aplicação** — é o que a rota `POST /api/cron/prazos` valida.
2. Crie um segundo serviço no Railway a partir do mesmo repositório:
   - Start command: `sh scripts/cron-prazos.sh`
   - Cron Schedule: `0 11 * * *` (08:00 de Brasília; o Railway agenda em UTC)
   - Variáveis: `CRON_SECRET` (o mesmo da aplicação) e `CRON_TARGET_URL`
     (ex.: `https://gestao.sqltech.com.br`)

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
````

- [ ] **Step 6: Rodar a suíte completa**

```bash
npm run test:run && npx tsc --noEmit && npm run lint
```

Esperado: tudo verde.

- [ ] **Step 7: Commit**

```bash
git add scripts/cron-prazos.sh .env.example README.md
git commit -m "feat: script e documentação do cron diário de avisos de prazo"
```

---

## Verificação final (após todas as tasks)

- [ ] `npm run test:run` — suíte inteira verde
- [ ] `npx tsc --noEmit` — sem erros de tipo
- [ ] `npm run lint` — sem erros
- [ ] Conferir os dois toggles novos em `/configuracoes/notificacoes` (requer app rodando)

## Verificação pós-deploy (não roda nesta máquina)

Sem Postgres local, estes passos ficam para o primeiro deploy da branch. A
migration é aplicada pelo `scripts/start.sh`, que já roda `prisma migrate deploy`.

- [ ] Criar um card atribuído a você, com prazo de ontem
- [ ] Disparar `POST /api/cron/prazos` com o `CRON_SECRET`
- [ ] Conferir a resposta: `overdue: 1`, `emailsEnviados: 1`
- [ ] Conferir o e-mail recebido (e o registro em `email_logs` com `status = SENT`)
- [ ] Disparar de novo: a resposta deve trazer `overdue: 0` e `emailsEnviados: 0`,
      provando o dedupe
- [ ] Conferir a notificação no sininho (o link **não** leva ao card — ver
      limitação abaixo)
- [ ] Criar um card com prazo de hoje e confirmar que **não** gera aviso

### Limitação pré-existente do sininho (não é bug desta feature)

`getNotificationLink`, em `src/components/shared/NotificationBell.tsx`, devolve
`/projetos` para todos os tipos de notificação — os `return` dos ramos são
idênticos. A notificação de prazo aparece e é clicável, mas leva à lista de
projetos, não ao card. Isso vale para todos os tipos de notificação do sistema,
é anterior a esta branch e está fora do seu escopo: quem verificar o deploy não
deve tratar isso como defeito dos avisos de prazo.

---

## Pendências conhecidas (não bloqueiam o merge)

Registradas na revisão final do branch e adjudicadas como diferidas.

**Decisões de produto em aberto:**

- **Aviso de véspera perdido numa queda do provedor.** As `Notification` são
  gravadas antes do e-mail sair. Se o Resend estiver fora às 08:00, o dedupe
  suprime aqueles cards no resto do dia; para `CARD_OVERDUE` custa um dia
  (amanhã sai de novo), mas para `CARD_DUE_SOON` o aviso é perdido para sempre
  — amanhã o card vence hoje (que não gera aviso) e depois já é atraso. O
  comportamento está comentado em `src/server/services/due-dates.ts`. Inverter
  para at-least-once (enviar antes de gravar) aceita e-mail duplicado num retry
  em troca de não perder a véspera.
- **Primeiro disparo varre todo o histórico.** A consulta não tem limite
  inferior de `dueDate` e a preferência de e-mail é `true` por omissão, então a
  primeira execução inclui todo card não-`DONE`, não arquivado, com responsável
  e prazo vencido — inclusive backlog antigo. Dispare a rota à mão uma vez e
  leia `cardsAvaliados`/`overdue` antes de agendar o cron.

**Itens técnicos diferidos:**

- O índice `(recipient_id, type, entity_id, created_at)` não é aproveitado por
  `findAvisosDePrazoDoDia`, que não filtra por `recipientId` no `where`. Custo
  marginal (a query já restringe por `entityId IN` de conjunto pequeno);
  fechar exigiria mudar a assinatura da função. O índice serve a
  `findNotificationsByUser`, que antes não tinha nenhum.
- `findCardsComPrazoAteAmanha` usa `lte: amanha` em meia-noite UTC. Se o driver
  passar a devolver `@db.Date` em meia-noite local, o card de amanhã sairia já
  na consulta — cenário hipotético, mas é a suposição menos testada da branch.
- `railway.cron.toml` não pôde ser validado contra a plataforma; só o primeiro
  deploy confirma. Com o script falhando em resposta diferente de 200, uma
  configuração errada aparece como cron vermelho, não como sucesso silencioso.
- `dueSoon`/`overdue` no resumo contam o que foi classificado e deduplicado, não
  o que foi efetivamente notificado; `emailsEnviados` e `falhas` cobrem o envio.
- Sem teste para `assignee` nulo (o caminho é garantido por `classificar`), sem
  teste de virada de ano nos helpers de data, e sem teste dedicado de
  `buildCardUrl` (código movido sem alteração).
- A comparação do `CRON_SECRET` não é constant-time.

**Limitação pré-existente, fora do escopo:** `getNotificationLink` em
`src/components/shared/NotificationBell.tsx` devolve `/projetos` em todos os
casos, então a notificação do sininho não leva ao card. Vale para todos os tipos
de notificação, não só os novos.
