import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@/server/db", () => {
  const findMany = vi.fn().mockResolvedValue([])
  return {
    db: { notification: { findMany } },
  }
})

import { findAvisosDePrazoDoDia } from "@/server/repositories/notifications"
import { db } from "@/server/db"

const INICIO_DO_DIA = new Date("2026-08-25T03:00:00Z")

describe("findAvisosDePrazoDoDia", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("não consulta o banco quando não há cards", async () => {
    const resultado = await findAvisosDePrazoDoDia([], INICIO_DO_DIA)

    expect(resultado).toEqual([])
    expect((db.notification.findMany as any)).not.toHaveBeenCalled()
  })

  it("busca só os dois tipos de aviso de prazo, dos cards informados, desde o início do dia", async () => {
    await findAvisosDePrazoDoDia(["card-1", "card-2"], INICIO_DO_DIA)

    const { where } = (db.notification.findMany as any).mock.calls[0][0]
    expect(where.type).toEqual({ in: ["CARD_DUE_SOON", "CARD_OVERDUE"] })
    expect(where.entityType).toBe("card")
    expect(where.entityId).toEqual({ in: ["card-1", "card-2"] })
    expect(where.createdAt).toEqual({ gte: INICIO_DO_DIA })
  })
})
