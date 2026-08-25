import { describe, it, expect, vi, beforeEach } from "vitest"

// vi.hoisted roda antes do hoisting do vi.mock, então o mock pode ser
// declarado aqui e usado tanto na factory quanto nas asserções — sem `as any`
// e sem importar `db` só para alcançá-lo.
const { findMany } = vi.hoisted(() => ({ findMany: vi.fn().mockResolvedValue([]) }))

vi.mock("@/server/db", () => ({
  db: { notification: { findMany } },
}))

import { findAvisosDePrazoDoDia } from "@/server/repositories/notifications"

const INICIO_DO_DIA = new Date("2026-08-25T03:00:00Z")

describe("findAvisosDePrazoDoDia", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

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

  it("devolve o destinatário, porque o dedupe é por pessoa e não só por card", async () => {
    await findAvisosDePrazoDoDia(["card-1"], INICIO_DO_DIA)

    const { select } = findMany.mock.calls[0][0]
    expect(select.recipientId).toBe(true)
    expect(select.type).toBe(true)
    expect(select.entityId).toBe(true)
  })
})
