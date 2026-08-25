import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@/server/db", () => {
  const findMany = vi.fn().mockResolvedValue([])
  return {
    db: { card: { findMany } },
  }
})

import { findCardsComPrazoAteAmanha } from "@/server/repositories/cards"
import { db } from "@/server/db"

const AMANHA = new Date("2026-08-26T00:00:00Z")

describe("findCardsComPrazoAteAmanha", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("filtra por prazo até a data informada", async () => {
    await findCardsComPrazoAteAmanha(AMANHA)

    const { where } = (db.card.findMany as any).mock.calls[0][0]
    expect(where.dueDate).toEqual({ lte: AMANHA })
  })

  it("exige card com responsável", async () => {
    await findCardsComPrazoAteAmanha(AMANHA)

    const { where } = (db.card.findMany as any).mock.calls[0][0]
    expect(where.assigneeId).toEqual({ not: null })
  })

  it("exclui cards concluídos, arquivados e de projeto arquivado", async () => {
    await findCardsComPrazoAteAmanha(AMANHA)

    const { where } = (db.card.findMany as any).mock.calls[0][0]
    expect(where.status).toEqual({ not: "DONE" })
    expect(where.archivedAt).toBeNull()
    expect(where.project).toEqual({ archivedAt: null })
  })

  it("traz responsável e projeto, necessários para montar o e-mail", async () => {
    await findCardsComPrazoAteAmanha(AMANHA)

    const { select } = (db.card.findMany as any).mock.calls[0][0]
    expect(select.assignee).toEqual({ select: { id: true, name: true, email: true } })
    expect(select.project).toEqual({ select: { id: true, name: true, slug: true } })
    expect(select.dueDate).toBe(true)
    expect(select.sprintId).toBe(true)
  })
})
