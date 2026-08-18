import { describe, it, expect, vi, beforeEach } from "vitest"

// Mocks das dependências da action (evita carregar auth/db/email reais).
vi.mock("@/server/auth/config", () => ({ auth: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/server/db", () => ({ db: {} }))
vi.mock("@/server/repositories/cards", () => ({
  findCardById: vi.fn(),
  addCardToSprint: vi.fn(),
  findBacklogCards: vi.fn(),
}))
vi.mock("@/server/services/cards", () => ({
  updateCard: vi.fn(),
  createCard: vi.fn(),
  archiveCard: vi.fn(),
  moveCard: vi.fn(),
  reorderCard: vi.fn(),
}))
vi.mock("@/server/permissions", () => ({
  requirePermission: vi.fn(),
  canAccessProject: vi.fn(),
  getMemberRole: vi.fn(),
}))

import { updateCardAction } from "@/server/actions/cards"
import { auth } from "@/server/auth/config"
import * as cardsRepo from "@/server/repositories/cards"
import * as cardsService from "@/server/services/cards"
import * as permissions from "@/server/permissions"

function baseFormData(): FormData {
  const fd = new FormData()
  fd.set("title", "Card X")
  return fd
}

describe("updateCardAction — datas", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(auth).mockResolvedValue({ user: { id: "user-1" } } as never)
    vi.mocked(cardsRepo.findCardById).mockResolvedValue({ id: "card-1", projectId: "proj-1" } as never)
    vi.mocked(permissions.requirePermission).mockResolvedValue(undefined)
    vi.mocked(cardsService.updateCard).mockResolvedValue(undefined as never)
  })

  it("limpar as datas (string vazia) persiste como null", async () => {
    const fd = baseFormData()
    fd.set("dataInicio", "")
    fd.set("dueDate", "")

    const result = await updateCardAction("card-1", fd)

    expect(result.success).toBe(true)
    const arg = vi.mocked(cardsService.updateCard).mock.calls[0][0]
    expect(arg.data.dataInicio).toBeNull()
    expect(arg.data.dueDate).toBeNull()
  })

  it("definir uma data persiste como Date", async () => {
    const fd = baseFormData()
    fd.set("dataInicio", "2026-07-01")
    fd.set("dueDate", "2026-07-31")

    const result = await updateCardAction("card-1", fd)

    expect(result.success).toBe(true)
    const arg = vi.mocked(cardsService.updateCard).mock.calls[0][0]
    expect(arg.data.dataInicio).toBeInstanceOf(Date)
    expect(arg.data.dueDate).toBeInstanceOf(Date)
  })
})
