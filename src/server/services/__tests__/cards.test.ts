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

// Backlog e board escopam a visão do membro simples aos cards atribuídos a ele.
// Sem responsável, o card que ele cria desaparece da própria vista — no board a
// criação rápida nem tem campo de responsável para preencher.
describe("createCard — membro criador vira responsável", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(findProjectById).mockResolvedValue(projeto as never)
    vi.mocked(createCardRecord).mockResolvedValue({
      id: "card-1",
      title: "Ajustar relatório",
      sprintId: "sprint-1",
    } as never)
  })

  it("atribui ao criador quando ele é membro simples e não informou responsável", async () => {
    await createCard({ ...entradaBase(), criadorEhMembroSimples: true })

    expect(createCardRecord).toHaveBeenCalledWith(
      expect.objectContaining({ assigneeId: "user-1" })
    )
  })

  it("respeita o responsável informado, mesmo sendo membro simples", async () => {
    await createCard({
      ...entradaBase(),
      assigneeId: "user-2",
      criadorEhMembroSimples: true,
    })

    expect(createCardRecord).toHaveBeenCalledWith(
      expect.objectContaining({ assigneeId: "user-2" })
    )
  })

  it("não atribui quando o criador não é membro simples", async () => {
    await createCard({ ...entradaBase(), criadorEhMembroSimples: false })

    expect(createCardRecord).toHaveBeenCalledWith(
      expect.objectContaining({ assigneeId: undefined })
    )
  })

  it("não atribui quando a informação de papel não vem", async () => {
    await createCard(entradaBase())

    expect(createCardRecord).toHaveBeenCalledWith(
      expect.objectContaining({ assigneeId: undefined })
    )
  })

  it("não notifica: o criador é o próprio responsável", async () => {
    await createCard({ ...entradaBase(), criadorEhMembroSimples: true })

    // notifyCardAssigned ignora auto-atribuição, mas o service nem deve chamá-lo:
    // ninguém precisa ser avisado do que acabou de fazer.
    expect(notifyCardAssigned).not.toHaveBeenCalled()
  })
})
