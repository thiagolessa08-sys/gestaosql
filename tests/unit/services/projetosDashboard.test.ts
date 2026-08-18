import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@/server/db", () => ({ db: { card: { findMany: vi.fn() } } }))

import { getProjetosDashboard } from "@/server/services/projetosDashboard"
import { db } from "@/server/db"

const findMany = db.card.findMany as unknown as ReturnType<typeof vi.fn>

const PASSADO = new Date("2000-01-01")
const FUTURO = new Date("2999-01-01")

function card(over: Record<string, unknown>) {
  return {
    id: "c1",
    title: "Card",
    status: "DOING",
    priority: "MEDIUM",
    dueDate: null,
    assigneeId: "u1",
    projectId: "p1",
    sprintId: null,
    assignee: { id: "u1", name: "Fulano" },
    project: { id: "p1", name: "Projeto 1", slug: "projeto-1" },
    sprint: null,
    ...over,
  }
}

describe("getProjetosDashboard — atrasadas por projeto e link", () => {
  beforeEach(() => vi.clearAllMocks())

  it("conta atrasadas por projeto (prazo vencido e não concluído)", async () => {
    findMany.mockResolvedValue([
      card({ id: "a", dueDate: PASSADO, status: "DOING" }),            // atrasada
      card({ id: "b", dueDate: PASSADO, status: "DONE" }),             // vencida mas DONE → não conta
      card({ id: "c", dueDate: FUTURO, status: "DOING" }),             // no prazo
      card({ id: "d", dueDate: null, status: "BACKLOG" }),             // sem prazo
    ])

    const data = await getProjetosDashboard()
    const p1 = data.porProjeto.find(p => p.projetoId === "p1")!
    expect(p1.total).toBe(4)
    expect(p1.atrasadas).toBe(1)
  })

  it("cada item atrasado carrega projetoSlug e sprintId para montar o link", async () => {
    findMany.mockResolvedValue([
      card({ id: "comSprint", dueDate: PASSADO, status: "DOING", sprintId: "s9", sprint: { name: "Sprint 9" } }),
      card({ id: "semSprint", dueDate: PASSADO, status: "VALIDATION", sprintId: null, sprint: null }),
    ])

    const data = await getProjetosDashboard()
    const comSprint = data.atrasadas.find(a => a.id === "comSprint")!
    const semSprint = data.atrasadas.find(a => a.id === "semSprint")!

    expect(comSprint.projetoSlug).toBe("projeto-1")
    expect(comSprint.sprintId).toBe("s9")
    expect(semSprint.projetoSlug).toBe("projeto-1")
    expect(semSprint.sprintId).toBeNull()
  })
})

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
