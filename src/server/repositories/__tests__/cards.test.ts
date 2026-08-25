import { describe, it, expect, vi, beforeEach } from "vitest"

// vi.hoisted roda antes do hoisting do vi.mock, então o mock pode ser
// declarado aqui e usado tanto na factory quanto nas asserções — sem `as any`
// e sem importar `db` só para alcançá-lo.
const { findMany } = vi.hoisted(() => ({ findMany: vi.fn().mockResolvedValue([]) }))

vi.mock("@/server/db", () => ({
  db: { card: { findMany } },
}))

import { findCardsComPrazoAteAmanha } from "@/server/repositories/cards"

const AMANHA = new Date("2026-08-26T00:00:00Z")

describe("findCardsComPrazoAteAmanha", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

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

  it("não filtra por sprint, então card de backlog e card em VALIDATION entram", async () => {
    await findCardsComPrazoAteAmanha(AMANHA)

    const { where } = findMany.mock.calls[0][0]
    // Decisão de produto: prazo vale em qualquer coluna viva e também no
    // backlog. Um filtro de sprint aqui excluiria silenciosamente os cards sem
    // sprint; DONE é a única exclusão por status, o que mantém VALIDATION.
    expect(where).not.toHaveProperty("sprintId")
    expect(where.status).toEqual({ not: "DONE" })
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
