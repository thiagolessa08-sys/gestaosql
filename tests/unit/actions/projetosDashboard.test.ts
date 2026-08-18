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

  it("membro chamando sem_responsavel não alcança balde de não-atribuídos", async () => {
    setUser("u1", false, "MEMBRO_PROJETO")
    await getCardsPorUsuarioAction("__sem_responsavel__")
    expect(findMany.mock.calls[0][0].where).toEqual({ archivedAt: null, assigneeId: "u1" })
  })
})
